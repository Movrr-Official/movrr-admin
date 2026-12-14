"use server";
import { z } from "zod";
import { requireCapability } from "@/lib/admin";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { instant, type Entry } from "@/app/events/model";
const line = z.string().trim().min(1).max(110);
const details = z.string().trim().min(1).max(4000);
const input = z.object({
  slug: z
    .string()
    .max(90)
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  title_en: line,
  title_nl: line,
  city: line,
  meeting: line.max(240),
  host: line,
  description_en: details,
  description_nl: details,
  starts_at: z.string(),
  ends_at: z.string(),
  capacity: z.coerce.number().int().min(1).max(500),
  status: z.enum(["draft", "published", "cancelled"]),
  category: z.enum(["ride", "meetup", "partner", "workshop"]),
  photo: z.enum(["group", "cafe", "lane", "rotterdam", "stop"]),
});
export async function listEvents() {
  await requireCapability("community.manage");
  const { data, error } = await createSupabaseAdminClient()
    .from("city_event")
    .select("*,city_event_guest(count)")
    .order("starts_at", { ascending: false });
  if (error) throw Error("Events unavailable");
  return data as Entry[];
}
export async function guests(event: string) {
  await requireCapability("community.manage");
  const { data, error } = await createSupabaseAdminClient()
    .from("city_event_guest")
    .select("id,name,email")
    .eq("event_id", z.string().uuid().parse(event))
    .order("created_at");
  if (error) throw Error("Guest list unavailable");
  return data;
}
export async function removeGuest(event: string, guest: string) {
  const actor = await requireCapability("community.manage", { mutation: true });
  const { error } = await createSupabaseAdminClient().rpc(
    "remove_city_event_guest",
    {
      p_event: z.string().uuid().parse(event),
      p_guest: z.string().uuid().parse(guest),
      p_actor: actor.authUser.id,
    },
  );
  if (error) throw Error("Could not remove guest");
}
export async function saveEvent(form: FormData, id?: string, version?: number) {
  const actor = await requireCapability("community.manage", { mutation: true });
  const parsed = input.safeParse(Object.fromEntries(form));
  if (!parsed.success) return "Check the required fields, URL and capacity.";
  const v = parsed.data;
  try {
    v.starts_at = instant(v.starts_at);
    v.ends_at = instant(v.ends_at);
  } catch {
    return "Check the Amsterdam times, including daylight saving changes.";
  }
  if (
    v.ends_at <= v.starts_at ||
    (v.status === "published" && Date.parse(v.starts_at) <= Date.now())
  )
    return "Check the start and end times. Published events must start in the future.";
  if (!id && v.status === "cancelled") return "Save a draft first.";
  const table = createSupabaseAdminClient().from("city_event");
  const row = { ...v, updated_by: actor.authUser.id };
  const query = id
    ? table
        .update(row)
        .eq("id", z.string().uuid().parse(id))
        .eq("version", z.number().int().positive().parse(version))
    : table.insert(row);
  const { data, error } = await query.select("id").single();
  if (error || !data)
    return error?.code === "23505"
      ? "This URL is taken."
      : "Could not save. Refresh and check capacity and existing bookings.";
  return null;
}
