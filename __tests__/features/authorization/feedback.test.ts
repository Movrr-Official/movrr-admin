import { render } from "@react-email/render";
import { beforeEach, expect, it, vi } from "vitest";
import { getCapabilitiesForRole } from "@/lib/authPermissions";
import {
  feedbackDetails,
  listFeedback,
  saveFeedback,
  replyToFeedback,
} from "@/app/actions/feedback";
import { update } from "@/app/feedback/model";
const mocks = vi.hoisted(() => ({
  guard: vi.fn(),
  db: vi.fn(),
  send: vi.fn(),
}));
vi.mock("@/lib/admin", () => ({ requireCapability: mocks.guard }));
vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: mocks.db,
}));
vi.mock("@/lib/env", () => ({
  RESEND_API_KEY: "fixture",
  SYSTEM_EMAIL: "system@example.org",
}));
vi.mock("resend", () => ({
  Resend: class {
    emails = { send: mocks.send };
  },
}));
const id = "923c038a-68e9-4c26-ad05-b3de81892dfa";
beforeEach(() => vi.resetAllMocks());
it("limits access to the operations and support leads and super admins", () => {
  for (const r of ["support_lead", "super_admin", "operations_manager"])
    expect(getCapabilitiesForRole(r)).toContain("feedback.manage");
  for (const r of [
    "rider",
    "advertiser",
    "support_agent",
    "executive_viewer",
    "unknown",
  ])
    expect(getCapabilitiesForRole(r)).not.toContain("feedback.manage");
});
it("checks access before reading, modifying or emailing", async () => {
  mocks.guard.mockRejectedValue(Error("Forbidden"));
  for (const f of [
    () => listFeedback({}),
    () => feedbackDetails(id),
    () => saveFeedback({}),
    () => replyToFeedback(id, "Hello"),
  ])
    await expect(f()).rejects.toThrow("Forbidden");
  expect(mocks.guard.mock.calls.map((c) => c[0])).toEqual(
    Array(4).fill("feedback.manage"),
  );
  expect(mocks.db).not.toHaveBeenCalled();
  expect(mocks.send).not.toHaveBeenCalled();
});
it("rejects self-links and missing originals", () => {
  const base = {
    id,
    status: "duplicate",
    priority: "low",
    note: "",
    revision: 0,
    assignee: null,
  };
  expect(update.safeParse({ ...base, duplicate: id }).success).toBe(false);
  expect(update.safeParse({ ...base, duplicate: null }).success).toBe(false);
});
it.each([
  { email: null, status: "new" },
  { email: "sample@example.org", status: "spam" },
])("does not reply to anonymous or spam feedback", async (row) => {
  mocks.guard.mockResolvedValue({ authUser: { id } });
  const db = {
    from: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    single: async () => ({ data: row }),
  };
  mocks.db.mockReturnValue(db);
  await expect(replyToFeedback(id, "Hello")).rejects.toThrow();
  expect(mocks.send).not.toHaveBeenCalled();
});
it("routes replies only to the stored email, without internal notes", async () => {
  mocks.guard.mockResolvedValue({ authUser: { id } });
  const db = {
    from: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    insert: vi.fn().mockResolvedValue({ error: null }),
    update: vi.fn().mockReturnThis(),
    single: async () => ({
      data: {
        email: "rider@example.org",
        locale: "nl",
        status: "reviewing",
        note: "private",
      },
    }),
  };
  mocks.db.mockReturnValue(db);
  mocks.send.mockResolvedValue({ data: { id: "stub" } });
  await replyToFeedback(id, "Bedankt!");
  expect(mocks.send).toHaveBeenCalledWith(
    {
      from: "MOVRR <system@example.org>",
      replyTo: "hello@movrr.nl",
      to: "rider@example.org",
      subject: "Je feedback over MOVRR",
      text: expect.stringContaining("Bedankt!"),
      react: expect.anything(),
    },
    { idempotencyKey: "feedback/" + id },
  );
  const email = mocks.send.mock.calls[0][0];
  const html = await render(email.react);
  expect(html).toContain("Bedankt!");
  expect(html).toContain("Je feedback over MOVRR");
  expect(html).toContain("https://movrr.nl/logo/icon-no-bg-white.png");
  expect(html + email.text).not.toContain("private");
});

it.each([
  { sent_at: new Date().toISOString() },
  { provider_id: "accepted" },
  { created_at: "invalid" },
  { created_at: "2020-01-01T00:00:00Z" },
  { actor: "different-reviewer" },
  { body: "different reply" },
])("blocks unsafe duplicate sends for %o", async (changes) => {
  mocks.guard.mockResolvedValue({ authUser: { id } });
  mocks.db.mockReturnValue({
    from: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    insert: vi.fn().mockResolvedValue({ error: { code: "23505" } }),
    single: vi
      .fn()
      .mockResolvedValueOnce({
        data: { email: "rider@example.org", locale: "en", status: "new" },
      })
      .mockResolvedValueOnce({
        data: {
          actor: id,
          body: "Hello",
          created_at: new Date().toISOString(),
          ...changes,
        },
      }),
  });
  await expect(replyToFeedback(id, "Hello")).rejects.toThrow(
    "Check delivery history",
  );
  expect(mocks.send).not.toHaveBeenCalled();
});
