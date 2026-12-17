import type { WaitlistEntry } from "@/types/types";

type Entry = Pick<WaitlistEntry, "audience" | "source" | "rider_registered_at">;

export function registrationState(entry: Entry) {
  // Before audience tracking, the original waitlist was rider-only.
  const rider = entry.audience === "rider" ||
    (entry.audience === null && entry.source === null);
  if (!rider) return "excluded";
  return entry.rider_registered_at ? "registered" : "waiting";
}

export function riderConversions(entries: Entry[]) {
  let total = 0;
  let registered = 0;
  for (const entry of entries) {
    const state = registrationState(entry);
    if (state !== "excluded") total++;
    if (state === "registered") registered++;
  }
  return { total, registered, rate: total ? Math.round(1000 * registered / total) / 10 : 0 };
}
