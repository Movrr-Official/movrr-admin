import { expect, it } from "vitest";
import { getPageRequiredCapabilities } from "@/features/authorization/dashboardRegistry";
import { registrationState, riderConversions } from "@/lib/waitlistConversion";

it("counts verified registrations separately from approvals and other audiences", () => {
  const signup = { audience: "rider", source: "movrr_website" } as const;
  const manual = { ...signup, converted_to_user: true, status: "approved" };
  expect(riderConversions([manual, { ...signup, rider_registered_at: "2026-12-17" },
    { audience: null, source: null }, { ...signup, audience: "brand" },
    { ...signup, audience: "partner" }, { ...signup, audience: null }]))
    .toEqual({ total: 3, registered: 1, rate: 33.3 });
  expect(riderConversions([]).rate).toBe(0);
});

it("preserves the audience access boundary for both URLs", () => {
  for (const path of ["/audience", "/waitlist"]) {
    expect(getPageRequiredCapabilities(path)).toEqual(["waitlist.manage"]);
  }
});

it("keeps historical rider contacts distinct from unclassified website contacts", () => {
  expect(registrationState({ audience: null, source: null })).toBe("waiting");
  expect(registrationState({ audience: null, source: "movrr_website" })).toBe("excluded");
  expect(registrationState({ audience: "brand", source: null, rider_registered_at: "2026-12-17" })).toBe("excluded");
  expect(registrationState({ audience: "rider", source: null, rider_registered_at: "2026-12-17" })).toBe("registered");
});
