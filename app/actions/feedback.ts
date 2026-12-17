"use server";
import { requireCapability } from "@/lib/admin";
import { getCapabilitiesForRole } from "@/lib/authPermissions";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { RESEND_API_KEY, SYSTEM_EMAIL } from "@/lib/env";
import { feedbackReplyContent } from "@/emails/feedback-reply";
import { Resend } from "resend";
import { z } from "zod";
import {
  query,
  update,
  pageSize,
  type Ticket,
  type Activity,
  type Trend,
  type Reply,
} from "@/app/feedback/model";

const capability = "feedback.manage";
async function team() {
  const { data, error } = await createSupabaseAdminClient()
    .from("admin_users")
    .select("user_id,email,role");
  if (error) throw Error("Team unavailable");
  return (data ?? [])
    .filter((row) => getCapabilitiesForRole(row.role).includes(capability))
    .map((row) => ({ id: String(row.user_id), name: String(row.email) }));
}
export async function listFeedback(input: unknown) {
  const auth = await requireCapability(capability);
  const q = query.parse(input);
  const db = createSupabaseAdminClient();
  let request = db
    .from("website_feedback")
    .select(
      "id,origin,created_at,status,category,priority,assignee,message,rating,locale",
      { count: "exact" },
    );
  if (q.search) {
    if (z.uuid().safeParse(q.search).success)
      request = request.eq("id", q.search);
    else
      request = request.ilike(
        "message",
        "%" + q.search.replace(/[\\%_]/g, "\\$&") + "%",
      );
  }
  if (q.status) request = request.eq("status", q.status);
  if (q.priority) request = request.eq("priority", q.priority);
  if (q.category) request = request.eq("category", q.category);
  if (q.owner === "mine") request = request.eq("assignee", auth.authUser.id);
  if (q.owner === "unassigned") request = request.is("assignee", null);
  const [rows, trends, members] = await Promise.all([
    request
      .order("created_at", { ascending: false })
      .order("id")
      .range(q.page * pageSize, (q.page + 1) * pageSize - 1),
    db.rpc("feedback_trends"),
    team(),
  ]);
  if (rows.error || trends.error) throw Error("Feedback unavailable");
  return {
    rows: rows.data as Omit<Ticket, "email" | "duplicate_of" | "revision">[],
    count: rows.count ?? 0,
    trends: trends.data as Trend[],
    members,
  };
}

export async function feedbackDetails(id: string) {
  await requireCapability(capability);
  const db = createSupabaseAdminClient();
  const { data, error } = await db
    .from("website_feedback")
    .select("*")
    .eq("id", z.uuid().parse(id))
    .single();
  if (error || !data) throw Error("Feedback unavailable");
  const mobile =
    data.origin && data.origin !== "website"
      ? await db
          .from("mobile_feedback")
          .select("diagnostics,screenshot")
          .eq("feedback_id", id)
          .single()
      : null;
  if (mobile?.error) throw Error("Feedback details unavailable");
  const [matches, log, reply] = await Promise.all([
    db
      .from("website_feedback")
      .select("id,created_at")
      .eq("fingerprint", data.fingerprint)
      .neq("id", id)
      .is("duplicate_of", null)
      .order("created_at")
      .limit(5),
    db
      .from("feedback_activity")
      .select("*")
      .eq("feedback_id", id)
      .order("created_at", { ascending: false })
      .limit(50),
    db
      .from("feedback_replies")
      .select("actor,body,created_at,sent_at")
      .eq("feedback_id", id)
      .maybeSingle(),
  ]);
  if (matches.error || log.error || reply.error)
    throw Error("History unavailable");
  return {
    ticket: data as Ticket,
    mobile: mobile?.data as
      | {
          diagnostics: {
            platform: string;
            os: string;
            version: string;
            build: string;
          } | null;
          screenshot: string | null;
        }
      | undefined,
    matches: matches.data as { id: string; created_at: string }[],
    log: log.data as Activity[],
    reply: reply.data as Reply | null,
  };
}

export async function saveFeedback(input: unknown) {
  const auth = await requireCapability(capability, { mutation: true });
  const v = update.parse(input);
  if (v.assignee && !(await team()).some((m) => m.id === v.assignee))
    throw Error("Invalid assignee");
  const { data, error } = await createSupabaseAdminClient().rpc(
    "triage_feedback",
    {
      p_actor: auth.authUser.id,
      p_id: v.id,
      p_revision: v.revision,
      p_priority: v.priority,
      p_status: v.status,
      p_assignee: v.assignee,
      p_duplicate: v.duplicate,
      p_note: v.note,
    },
  );
  if (error) throw Error("Could not save");
  return data === true;
}

export async function replyToFeedback(id: string, body: string) {
  const auth = await requireCapability(capability, { mutation: true });
  const db = createSupabaseAdminClient();
  const message = z.string().trim().min(1).max(3000).parse(body);
  const { data: ticket, error } = await db
    .from("website_feedback")
    .select("email,status,locale")
    .eq("id", z.uuid().parse(id))
    .single();
  if (
    error ||
    !ticket ||
    ticket.status === "spam" ||
    !z.email().safeParse(ticket.email).success ||
    !RESEND_API_KEY
  )
    throw Error("Reply unavailable");
  // Reserve immutable content before dispatch. Retry only the same message inside the provider's idempotency window.
  const { error: insert } = await db
    .from("feedback_replies")
    .insert({ feedback_id: id, actor: auth.authUser.id, body: message });
  if (insert) {
    if (insert.code !== "23505") throw Error("Reply unavailable");
    const { data: prior } = await db
      .from("feedback_replies")
      .select("*")
      .eq("feedback_id", id)
      .single();
    if (
      !prior ||
      prior.sent_at ||
      prior.provider_id ||
      !Number.isFinite(Date.parse(prior.created_at)) ||
      prior.actor !== auth.authUser.id ||
      prior.body !== message ||
      Date.now() - Date.parse(prior.created_at) > 23 * 3600000
    )
      throw Error("Check delivery history");
  }
  const { data, error: sendError } = await new Resend(
    RESEND_API_KEY,
  ).emails.send(
    {
      from: `MOVRR <${SYSTEM_EMAIL}>`,
      replyTo: "hello@movrr.nl",
      to: ticket.email,
      ...feedbackReplyContent({
        locale: ticket.locale === "nl" ? "nl" : "en",
        message,
      }),
    },
    { idempotencyKey: "feedback/" + id },
  );
  if (sendError || !data?.id) throw Error("Check delivery history");
  const result = await db
    .from("feedback_replies")
    .update({ sent_at: new Date().toISOString(), provider_id: data.id })
    .eq("feedback_id", id)
    .select("feedback_id")
    .single();
  if (result.error) throw Error("Check delivery history");
}
