"use client";
import { useEffect, useState, useRef } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Inbox as InboxIcon,
  Search,
  Star,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  listFeedback,
  feedbackDetails,
  replyToFeedback,
  saveFeedback,
} from "@/app/actions/feedback";
import { statuses, priorities, topics, pageSize, type Query } from "./model";

const primary =
  "min-h-11 rounded-xl bg-[var(--movrr-green)] text-white hover:bg-[var(--movrr-green-light)] dark:bg-primary dark:text-[var(--movrr-green-ink)] dark:hover:bg-primary/90";
const control =
  "min-h-10 rounded-xl border bg-background px-3 py-2 text-sm font-normal";
const label = "grid gap-2 text-sm font-medium";
const initial: Query = {
  page: 0,
  status: "",
  category: "",
  owner: "",
  priority: "",
  search: "",
};
const date = (v: string) =>
  new Date(v).toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  });
type List = Awaited<ReturnType<typeof listFeedback>>;
type Detail = Awaited<ReturnType<typeof feedbackDetails>>;

function Trends({ trends }: { trends: List["trends"] }) {
  return (
    <Card className="gap-3 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">Monthly satisfaction</h2>
        <p className="text-xs text-muted-foreground">
          Last six months · All feedback except spam and duplicates
        </p>
      </div>
      <div className="flex flex-wrap gap-6">
        {trends.length === 0 && (
          <p className="text-sm text-muted-foreground">No responses yet.</p>
        )}
        {trends.map((t) => (
          <div key={t.month} className="min-w-28">
            <div className="text-sm text-muted-foreground">
              {new Date(t.month).toLocaleDateString("en-GB", {
                month: "short",
                year: "numeric",
                timeZone: "UTC",
              })}
            </div>
            <div className="my-1 text-xl font-semibold tabular-nums">
              {t.average_rating === null
                ? "Unrated"
                : Number(t.average_rating).toFixed(1) + " / 5"}
            </div>
            <div className="text-xs">
              {t.rated} rated · {t.responses} total
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

export default function Inbox() {
  const [reset, setReset] = useState(0);
  const [query, setQuery] = useState(initial);
  const [list, setList] = useState<List>();
  const [selected, select] = useState<string>();
  const [fault, setFault] = useState(false);
  const [refresh, reload] = useState(0);
  useEffect(() => {
    let current = true;
    listFeedback(query)
      .then((rows) => {
        if (current) setList(rows);
      })
      .catch(() => {
        if (current) setFault(true);
      });
    return () => {
      current = false;
    };
  }, [query, refresh]);
  function load(q: Query) {
    setList(undefined);
    setFault(false);
    setQuery(q);
    reload((n) => n + 1);
  }
  if (selected && list)
    return (
      <Review
        id={selected}
        members={list.members}
        back={() => {
          select(undefined);
          load(query);
        }}
      />
    );
  return (
    <main className="mx-auto max-w-6xl space-y-6 p-4 md:p-8">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Feedback</h1>
        <p className="mt-1 text-muted-foreground">
          Feedback from the MOVRR app and website.
        </p>
      </div>
      {list && <Trends trends={list.trends} />}
      <form
        key={reset}
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          load({ ...initial, ...Object.fromEntries(f) } as Query);
        }}
      >
        <label className={label + " flex-1"}>
          Search
          <input
            className={control}
            name="search"
            defaultValue={query.search}
            maxLength={120}
            placeholder="Message or full ID"
          />
        </label>
        {(
          [
            ["category", "Topic", Object.entries(topics)],
            ["status", "Status", statuses.map((s) => [s, s])],
            ["priority", "Priority", priorities.map((s) => [s, s])],
            [
              "owner",
              "Assigned to",
              [
                ["mine", "Me"],
                ["unassigned", "Unassigned"],
              ],
            ],
          ] as const
        ).map(([field, title, options]) => (
          <label key={field} className={label}>
            {title}
            <select
              className={control + " capitalize"}
              name={field}
              defaultValue={query[field]}
            >
              <option value="">All</option>
              {options.map(([value, name]) => (
                <option key={value} value={value}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        ))}
        <Button className={primary}>
          <Search />
          Filter
        </Button>
        <Button
          variant="ghost"
          type="button"
          onClick={() => {
            load({ ...initial });
            setReset((n) => n + 1);
          }}
        >
          Reset
        </Button>
      </form>
      {fault ? (
        <p role="alert">
          Couldn’t load feedback.{" "}
          <button className="underline" onClick={() => load(query)}>
            Try again
          </button>
        </p>
      ) : !list ? (
        <p role="status">Loading feedback…</p>
      ) : (
        <>
          <Card className="divide-y gap-0 overflow-hidden py-0">
            {!list.rows.length && (
              <div className="p-12 text-center">
                <InboxIcon className="mx-auto mb-3" />
                No feedback here yet.
              </div>
            )}
            {list.rows.map((r) => (
              <button
                key={r.id}
                onClick={() => select(r.id)}
                className="flex flex-wrap items-center justify-between gap-3 p-5 text-left hover:bg-muted/60 focus-visible:outline-offset-[-3px]"
              >
                <div className="min-w-0 flex-1 basis-64">
                  <div className="flex items-center gap-3 text-xs text-muted-foreground">
                    <strong className="text-foreground">
                      {topics[r.category]}
                      {r.origin && r.origin !== "website" ? " · App" : ""}
                    </strong>
                    {date(r.created_at)}{" "}
                    {r.rating && (
                      <span className="flex items-center gap-1">
                        <Star size={13} />
                        {r.rating}/5
                      </span>
                    )}
                  </div>
                  <p className="mt-2 line-clamp-2 break-words">{r.message}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {list.members.find((m) => m.id === r.assignee)?.name ??
                      (r.assignee ? "Former team member" : "Unassigned")}
                  </p>
                </div>
                <span
                  className={
                    ["urgent", "high"].includes(r.priority)
                      ? "font-semibold text-destructive"
                      : "text-muted-foreground"
                  }
                >
                  {r.priority}
                </span>
                <span className="rounded-full bg-primary/10 px-3 py-1 text-sm font-medium capitalize">
                  {r.status}
                </span>
                <ArrowRight size={16} />
              </button>
            ))}
          </Card>
          <div className="flex items-center justify-between">
            <Button
              variant="outline"
              disabled={!query.page}
              onClick={() => load({ ...query, page: query.page - 1 })}
            >
              Previous
            </Button>
            <span className="text-sm">
              {list.count} total · Page {query.page + 1}
            </span>
            <Button
              variant="outline"
              disabled={(query.page + 1) * pageSize >= list.count}
              onClick={() => load({ ...query, page: query.page + 1 })}
            >
              Next
            </Button>
          </div>
        </>
      )}
    </main>
  );
}

function Review({
  id,
  members,
  back,
}: {
  id: string;
  members: List["members"];
  back: () => void;
}) {
  const [detail, set] = useState<Detail>();
  const [notice, tell] = useState("");
  const [busy, lock] = useState(false);
  const pending = useRef(false);
  useEffect(() => {
    let active = true;
    feedbackDetails(id)
      .then((d) => {
        if (active) set(d);
      })
      .catch(() => {
        if (active) tell("Couldn’t load this message.");
      });
    return () => {
      active = false;
    };
  }, [id]);
  const member = (value: string | null) =>
    members.find((m) => m.id === value)?.name ??
    (value ? "Former team member" : "Unassigned");
  async function run(action: () => Promise<boolean>, reply = false) {
    if (pending.current) return;
    pending.current = true;
    lock(true);
    tell("");
    try {
      if (!(await action())) {
        tell(
          "This ticket changed or the duplicate link is invalid. Check the original ID or reload before saving.",
        );
        return;
      }
      set(await feedbackDetails(id));
      tell(reply ? "Reply accepted by the email provider." : "Changes saved.");
    } catch {
      if (reply) {
        // A provider timeout can leave an immutable, retryable reservation.
        const latest = await feedbackDetails(id).catch(() => null);
        if (latest) set(latest);
      }
      tell(
        reply
          ? "Couldn’t confirm delivery. Check the reply history before retrying."
          : "Couldn’t confirm the update. Please reopen this message.",
      );
    } finally {
      pending.current = false;
      lock(false);
    }
  }
  return (
    <main className="mx-auto max-w-5xl space-y-5 p-4 md:p-8">
      <Button variant="ghost" disabled={busy} onClick={back}>
        <ArrowLeft />
        Feedback
      </Button>
      <p role="status" className="text-sm empty:hidden">
        {notice || (!detail ? "Loading message…" : "")}
      </p>
      {detail && (
        <div className="grid items-start gap-5 lg:grid-cols-[1.4fr_1fr]">
          <div className="min-w-0 space-y-5">
            <Card className="gap-3 p-6">
              <h1 className="text-2xl font-semibold">
                {topics[detail.ticket.category]} ·{" "}
                {detail.ticket.rating ? detail.ticket.rating + "/5" : "Unrated"}
              </h1>
              <p className="text-sm text-muted-foreground">
                {date(detail.ticket.created_at)} ·{" "}
                {detail.ticket.locale.toUpperCase()}
              </p>
              <p className="break-all font-mono text-xs">{id}</p>
              <p className="whitespace-pre-wrap break-words text-lg">
                {detail.ticket.message}
              </p>
              <p className="break-all text-sm font-medium">
                {detail.ticket.email ||
                  (detail.mobile
                    ? "No reply requested"
                    : "Anonymous · No reply requested")}
              </p>
              {detail.mobile && (
                <>
                  <p className="text-sm">
                    MOVRR app ·{" "}
                    {detail.ticket.origin === "ride_summary"
                      ? "Ride Summary"
                      : "Account"}
                  </p>
                  {detail.mobile.diagnostics && (
                    <p className="text-sm text-muted-foreground">
                      {detail.mobile.diagnostics.platform}{" "}
                      {detail.mobile.diagnostics.os} · MOVRR{" "}
                      {detail.mobile.diagnostics.version} (
                      {detail.mobile.diagnostics.build})
                    </p>
                  )}
                  {detail.mobile.screenshot && (
                    <details>
                      <summary className="cursor-pointer">
                        View rider screenshot
                      </summary>
                      {/* Private inline image. Keep out of the public image optimizer. */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        className="mt-3 max-w-full rounded-xl"
                        src={
                          "data:image/jpeg;base64," + detail.mobile.screenshot
                        }
                        alt="Screenshot shared by the rider"
                      />
                    </details>
                  )}
                  <p className="text-xs text-muted-foreground">
                    Marking genuine feedback as planned or resolved awards
                    Feedback Hero once. No points are issued.
                  </p>
                </>
              )}
            </Card>
            {detail.ticket.email && detail.ticket.status !== "spam" && (
              <Card className="gap-3 p-6">
                <h2 className="font-semibold">Email follow-up</h2>
                {detail.reply && (
                  <div>
                    <p className="text-sm">
                      {member(detail.reply.actor)} ·{" "}
                      {detail.reply.sent_at
                        ? "Sent " + date(detail.reply.sent_at)
                        : "Delivery unconfirmed. Verify with Resend."}
                    </p>
                    <p className="whitespace-pre-wrap break-words">
                      {detail.reply.body}
                    </p>
                  </div>
                )}
                {!detail.reply?.sent_at && (
                  <form
                    className="grid gap-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const message = String(
                        new FormData(e.currentTarget).get("reply"),
                      );
                      if (
                        window.confirm(
                          "Send this reply to " + detail.ticket.email + "?",
                        )
                      )
                        void run(async () => {
                          await replyToFeedback(id, message);
                          return true;
                        }, true);
                    }}
                  >
                    <label className={label}>
                      Message to sender
                      <textarea
                        className={control}
                        required
                        rows={5}
                        name="reply"
                        maxLength={3000}
                        readOnly={!!detail.reply}
                        key={detail.reply?.created_at ?? "draft"}
                        defaultValue={detail.reply?.body}
                      />
                    </label>
                    <p className="text-xs">
                      One initial reply. Further replies go to hello@movrr.nl.
                    </p>
                    <Button className={primary} disabled={busy}>
                      {detail.reply ? "Retry same reply" : "Send reply"}
                    </Button>
                  </form>
                )}
              </Card>
            )}
            <Card className="gap-3 p-6">
              <h2 className="font-semibold">Activity</h2>
              {detail.log.length === 0 && (
                <p className="text-sm">No changes yet.</p>
              )}
              {detail.log.map((entry) => (
                <div
                  key={entry.id}
                  className="break-words border-t pt-3 text-sm"
                >
                  <p>
                    {member(entry.actor)} · {date(entry.created_at)}
                  </p>
                  <p className="text-muted-foreground">
                    {entry.changes.status} · {entry.changes.priority} ·{" "}
                    {member(entry.changes.assignee)} {entry.changes.duplicate}
                  </p>
                  <p className="mt-2 whitespace-pre-wrap">{entry.note}</p>
                </div>
              ))}
            </Card>
          </div>
          <ReviewForm
            key={detail.ticket.revision}
            detail={detail}
            members={members}
            busy={busy}
            save={(input) => run(() => saveFeedback(input))}
          />
        </div>
      )}
    </main>
  );
}

function ReviewForm({
  detail,
  members,
  busy,
  save,
}: {
  detail: Detail;
  members: List["members"];
  busy: boolean;
  save: (v: unknown) => void;
}) {
  const t = detail.ticket;
  const [status, change] = useState(t.status);
  return (
    <Card className="min-w-0 p-6">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          save({
            id: t.id,
            revision: t.revision,
            status,
            priority: data.get("priority"),
            assignee: data.get("assignee") || null,
            duplicate: data.get("duplicate") || null,
            note: data.get("note"),
          });
        }}
      >
        <fieldset disabled={busy} className="grid min-w-0 gap-4">
          <label className={label}>
            Status
            <select
              className={control + " capitalize"}
              value={status}
              onChange={(e) => change(e.target.value)}
            >
              {statuses.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          {detail.matches.length > 0 && (
            <p className="text-xs">
              {detail.matches.length} other matching message(s). Check before
              linking.
            </p>
          )}
          {status === "duplicate" && (
            <label className={label}>
              Original feedback ID
              <input
                className={control}
                list="matches"
                name="duplicate"
                defaultValue={t.duplicate_of ?? ""}
                required
                pattern="[a-fA-F0-9]{8}(-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}"
              />
              <datalist id="matches">
                {detail.matches.map((m) => (
                  <option key={m.id} value={m.id}>
                    {date(m.created_at)}
                  </option>
                ))}
              </datalist>
            </label>
          )}
          <label className={label}>
            Priority
            <select
              className={control + " capitalize"}
              name="priority"
              defaultValue={t.priority}
            >
              {priorities.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
          <label className={label}>
            Assign to
            <select
              name="assignee"
              className={control + " min-w-0 w-full"}
              defaultValue={t.assignee ?? ""}
            >
              <option value="">Unassigned</option>
              {members.map((m) => (
                <option value={m.id} key={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          <label className={label}>
            Internal note
            <textarea
              name="note"
              className={control}
              rows={4}
              maxLength={2000}
            />
          </label>
          <Button className={primary}>
            {busy ? "Working…" : "Save changes"}
          </Button>
        </fieldset>
      </form>
    </Card>
  );
}
