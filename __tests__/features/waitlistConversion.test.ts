import { expect, it } from "vitest";
import { riderConversions } from "@/lib/waitlistConversion";

it("counts verified registrations separately from approvals and other audiences", () => {
  const signup = { audience: "rider", source: "movrr_website" } as const;
  const manual = { ...signup, converted_to_user: true, status: "approved" };
  expect(riderConversions([manual, { ...signup, rider_registered_at: "2026-12-17" },
    { audience: null, source: null }, { ...signup, audience: "brand" },
    { ...signup, audience: "partner" }, { ...signup, audience: null }]))
    .toEqual({ total: 3, registered: 1, rate: 33.3 });
  expect(riderConversions([]).rate).toBe(0);
});
