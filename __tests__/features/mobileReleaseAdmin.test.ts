import { beforeEach, expect, it, vi } from "vitest";
import { updateSettingsSection } from "@/app/actions/settings";

const { authorize, update, audit, filter, saved } = vi.hoisted(() => ({
  authorize: vi.fn(), update: vi.fn(), audit: vi.fn(), filter: vi.fn(), saved: vi.fn(),
}));
const revision = "2026-12-01T10:00:00.000Z";
vi.mock("@/lib/admin", () => ({ requireCapability: authorize }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn(), warn: vi.fn() } }));
vi.mock("@/lib/env", () => ({
  ADMIN_EMAIL: "", ADMIN_EMAILS: "", SUPPORT_EMAIL: "support@movrr.nl", FROM_EMAIL: "",
  APP_URL: "", NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME: "", NEXT_PUBLIC_MAP_STYLE_URL: "",
  NEXT_PUBLIC_SUPABASE_ADVERTISER_LOGO_BUCKET: "", RESEND_API_KEY: "", ROUTE_OPTIMIZER_URL: "",
}));
vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({
    from: (name: string) => ({
      select() { return this; },
      in: () => ({ data: [{ key: "mobileReleases", value: {}, updated_at: revision }] }),
      eq: filter.mockReturnThis(),
      order() { return this; },
      limit: () => ({ data: [] }),
      update: update.mockReturnThis(),
      maybeSingle: saved,
      insert: name === "audit_log" ? audit : vi.fn(),
    }),
  }),
}));

const input = {
  section: "mobileReleases" as const, revision, confirmedRiskyChanges: true,
  data: { iosPublished: true, iosBuild: 12, iosEn: "New photos", iosNl: "Nieuwe foto’s" },
};

beforeEach(() => {
  vi.clearAllMocks();
  authorize.mockResolvedValue({ authUser: { id: "actor" }, adminUser: { email: "admin@example.org", role: "admin" } });
  audit.mockResolvedValue({});
  saved.mockResolvedValue({ data: { key: "mobileReleases" } });
});

it("requires a settings manager, both translations and explicit confirmation", async () => {
  authorize.mockRejectedValueOnce(Error("denied"));
  expect((await updateSettingsSection(input)).success).toBe(false);
  expect(authorize).toHaveBeenCalledWith("settings.manage", { mutation: true });
  expect((await updateSettingsSection({ ...input, data: { ...input.data, iosNl: "" } })).success).toBe(false);
  const review = await updateSettingsSection({ ...input, confirmedRiskyChanges: false });
  expect(review.requiresConfirmation).toBe(true);
  expect(review.riskyChanges).toContain("iosPublished");
  expect(update).not.toHaveBeenCalled();
});

it("rejects stale reviews and a race at write time without recording a false success", async () => {
  expect((await updateSettingsSection({ ...input, revision: null })).success).toBe(false);
  expect(update).not.toHaveBeenCalled();
  saved.mockResolvedValueOnce({ data: null });
  expect((await updateSettingsSection(input)).success).toBe(false);
  expect(filter).toHaveBeenCalledWith("updated_at", revision);
  expect(audit).not.toHaveBeenCalled();
});

it("records the approved release with the actor and retains the other platform", async () => {
  expect(await updateSettingsSection(input)).toEqual({ success: true });
  expect(update).toHaveBeenCalledWith(expect.objectContaining({
    value: expect.objectContaining({ ...input.data, androidPublished: false }),
  }));
  expect(audit).toHaveBeenCalledWith(expect.objectContaining({
    performed_by: expect.objectContaining({ id: "actor" }), resource_id: "mobileReleases",
  }));
});
