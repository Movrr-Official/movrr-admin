import { z } from "zod";
const label = z.string().trim().min(2).max(64);
const base = z.strictObject({
  en: label,
  nl: label,
  rules: z.string().trim().min(5).max(300),
  regels: z.string().trim().min(5).max(300),
  art: z.enum([
    "moves",
    "city",
    "days",
    "weekend",
    "century",
    "together",
    "founder",
  ]),
  kind: z.enum([
    "rides",
    "days",
    "distance",
    "weekend",
    "community",
    "founder",
  ]),
  start: z.iso.datetime(),
  end: z.iso.datetime(),
  optIn: z.boolean(),
  goal: z.number().int().positive().max(10000000),
  capacity: z.number().int().positive().max(1000000),
  points: z.number().int().min(0).max(10000),
  budget: z.number().int().min(0).max(10000000000),
});
export const spec = base.refine(
  (v) =>
    Date.parse(v.end) > Date.parse(v.start) &&
    Date.parse(v.end) - Date.parse(v.start) <= 366 * 86400000 &&
    v.points * v.capacity <= v.budget &&
    (v.kind !== "community" || v.optIn) &&
    (v.kind !== "founder" || (!v.optIn && v.goal === 1)) &&
    templates.some((t) => t.art === v.art && t.kind === v.kind),
);
export type Spec = z.infer<typeof base>;
export const templates: Spec[] = [
  {
    en: "First Moves",
    nl: "Eerste ritten",
    rules: "Complete three rides.",
    regels: "Voltooi drie ritten.",
    art: "moves",
    kind: "rides",
    goal: 3,
    capacity: 1000,
    points: 0,
    budget: 0,
    optIn: false,
    start: "",
    end: "",
  },
  {
    en: "City Explorer",
    nl: "Stadsverkenner",
    rules: "Ride 25 km in total.",
    regels: "Fiets in totaal 25 km.",
    art: "city",
    kind: "distance",
    goal: 25000,
    capacity: 1000,
    points: 0,
    budget: 0,
    optIn: false,
    start: "",
    end: "",
  },
  {
    en: "Keep Moving",
    nl: "Blijf bewegen",
    rules: "Ride on five different days.",
    regels: "Fiets op vijf verschillende dagen.",
    art: "days",
    kind: "days",
    goal: 5,
    capacity: 1000,
    points: 0,
    budget: 0,
    optIn: false,
    start: "",
    end: "",
  },
  {
    en: "Weekend Rider",
    nl: "Weekendfietser",
    rules: "Start two rides on Saturday or Sunday.",
    regels: "Start twee ritten op zaterdag of zondag.",
    art: "weekend",
    kind: "weekend",
    goal: 2,
    capacity: 1000,
    points: 0,
    budget: 0,
    optIn: false,
    start: "",
    end: "",
  },
  {
    en: "The Century",
    nl: "De honderd",
    rules: "Ride 100 km in total.",
    regels: "Fiets in totaal 100 km.",
    art: "century",
    kind: "distance",
    goal: 100000,
    capacity: 1000,
    points: 0,
    budget: 0,
    optIn: true,
    start: "",
    end: "",
  },
  {
    en: "Together We Ride",
    nl: "Samen op pad",
    rules: "Complete one Community Ride.",
    regels: "Voltooi één groepsrit.",
    art: "together",
    kind: "community",
    goal: 1,
    capacity: 1000,
    points: 0,
    budget: 0,
    optIn: true,
    start: "",
    end: "",
  },
  {
    en: "Founding Rider",
    nl: "Rijder van het eerste uur",
    rules: "Complete your first ride. Earlier verified rides count.",
    regels: "Voltooi je eerste rit. Eerdere geverifieerde ritten tellen mee.",
    art: "founder",
    kind: "founder",
    goal: 1,
    capacity: 1000,
    points: 0,
    budget: 0,
    optIn: false,
    start: "",
    end: "",
  },
];
export type EventRow = {
  id: string;
  state: string;
  revision: number;
  spec: Spec;
  participants: number;
  completions: number;
  paid: number;
  reversed: number;
};
export type Overview = {
  control: {
    rollout: string;
    awards: boolean;
    founding: boolean;
    community: boolean;
  };
  events: EventRow[];
  failures: number;
};
export const command = z.enum([
  "list",
  "create",
  "edit",
  "publish",
  "pause",
  "resume",
  "cancel",
  "history",
  "forecast",
  "archive",
]);

export function draftEffect(cmd: z.infer<typeof command>, editingId: string | undefined,
  targetId: string | undefined, dirty: boolean) {
  if (cmd === "create" || cmd === "edit") return "reset";
  if (!editingId || editingId !== targetId || cmd === "list") return "preserve";
  return dirty ? "block" : "reset";
}
