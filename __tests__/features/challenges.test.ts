import { it, expect } from "vitest";
import { draftEffect, spec, templates } from "@/features/challenges/model";
import { isPlatformBearerApiPath, isRiderOwnedApiPath } from "@/lib/pathMatch";
const dates = {
  start: "2027-01-01T00:00:00.000Z",
  end: "2027-01-08T00:00:00.000Z",
};
it("preserves unrelated drafts and blocks publishing stale edits", () => {
  expect(draftEffect("pause", "a", "b", true)).toBe("preserve");
  expect(draftEffect("cancel", undefined, "b", true)).toBe("preserve");
  expect(draftEffect("publish", "a", "a", true)).toBe("block");
  expect(draftEffect("publish", "a", "a", false)).toBe("reset");
  expect(draftEffect("edit", "a", "a", true)).toBe("reset");
});
it("accepts each bilingual draft and issues no default points", () => {
  expect(templates).toHaveLength(7);
  for (const draft of templates)
    expect(spec.parse({ ...draft, ...dates }).points).toBe(0);
});
it("requires a funded, bounded and consistent challenge", () => {
  const draft = { ...templates[0], ...dates };
  for (const change of [
    { end: dates.start },
    { points: 1, budget: 999 },
    { capacity: 0 },
    { points: 0.1 },
    { goal: 0 },
    { art: "founder" },
    { rider_id: "spoof" },
    { nl: "" },
  ])
    expect(spec.safeParse({ ...draft, ...change }).success).toBe(false);
  expect(spec.safeParse({ ...draft, points: 1, budget: 1000 }).success).toBe(
    true,
  );
  expect(
    spec.safeParse({ ...templates[5], ...dates, optIn: false }).success,
  ).toBe(false);
});
it("only exposes the exact rider endpoint through bearer authentication", () => {
  const path = "/api/v1/riders/me/challenges";
  expect(isPlatformBearerApiPath(path) && isRiderOwnedApiPath(path)).toBe(true);
  expect(isPlatformBearerApiPath(path + "/admin")).toBe(false);
});
