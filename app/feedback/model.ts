import { z } from "zod";
export const statuses = [
  "new",
  "reviewing",
  "planned",
  "resolved",
  "duplicate",
  "spam",
] as const;
export const priorities = ["low", "normal", "high", "urgent"] as const;
export const topics = {
  general: "General",
  idea: "Feature idea",
  issue: "Issue",
  other: "Other",
};
export const query = z.object({
  search: z.string().trim().max(120),
  page: z.number().int().min(0).max(100000),
  status: z.enum(statuses).or(z.literal("")),
  priority: z.enum(priorities).or(z.literal("")),
  category: z.enum(["general", "idea", "issue", "other", ""]),
  owner: z.enum(["", "mine", "unassigned"]),
});
export type Query = z.infer<typeof query>;
export const pageSize = 20;
export const update = z
  .object({
    id: z.uuid(),
    revision: z.number().int().nonnegative(),
    status: z.enum(statuses),
    priority: z.enum(priorities),
    assignee: z.uuid().nullable(),
    duplicate: z.uuid().nullable(),
    note: z.string().trim().max(2000),
  })
  .refine(
    (v) =>
      (v.status === "duplicate") === (v.duplicate !== null) &&
      v.id !== v.duplicate,
  );
export type Ticket = {
  origin: "account" | "ride_summary" | "website";
  id: string;
  created_at: string;
  rating: number | null;
  locale: string;
  message: string;
  category: keyof typeof topics;
  email: string | null;
  priority: string;
  status: string;
  assignee: string | null;
  duplicate_of: string | null;
  revision: number;
};
export type Activity = {
  id: number;
  actor: string;
  created_at: string;
  changes: {
    status: string;
    priority: string;
    assignee: string | null;
    duplicate: string | null;
  };
  note: string | null;
};
export type Trend = {
  month: string;
  responses: number;
  rated: number;
  average_rating: number | null;
};
export type Reply = {
  actor: string;
  body: string;
  created_at: string;
  sent_at: string | null;
};
