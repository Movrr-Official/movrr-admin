export const categories = {
  ride: "Community ride",
  meetup: "Meetup",
  workshop: "Workshop",
  partner: "Partner event",
};
export const photos = {
  group: "Group ride",
  cafe: "Café",
  lane: "Cycle lane",
  rotterdam: "Rotterdam",
  stop: "After the ride",
};
export const fields = {
  title_en: "Title in English",
  title_nl: "Title in Dutch",
  city: "City",
  meeting: "Meeting point and address",
  host: "Hosted by",
  description_en: "Details in English",
  description_nl: "Details in Dutch",
};
export type Entry = Record<keyof typeof fields, string> & {
  id: string;
  slug: string;
  version: number;
  status: "draft" | "published" | "cancelled";
  starts_at: string;
  ends_at: string;
  capacity: number;
  category: keyof typeof categories;
  photo: keyof typeof photos;
  city_event_guest: { count: number }[];
};
export function localTime(iso: string) {
  const parts = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Amsterdam",
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(iso));
  return parts.replace(" ", "T");
}
// Amsterdam has two possible UTC offsets. Reject ambiguous or skipped local minutes.
export function instant(value: string) {
  const choices = ["+01:00", "+02:00"]
    .map((offset) => value + offset)
    .filter(
      (iso) => Number.isFinite(Date.parse(iso)) && localTime(iso) === value,
    );
  if (choices.length !== 1)
    throw Error("Choose an unambiguous time in Amsterdam.");
  return new Date(choices[0]).toISOString();
}
