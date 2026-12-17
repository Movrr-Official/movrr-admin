import { beforeEach, expect, it, vi } from "vitest";
import sharp from "sharp";
import { submitMobileFeedback } from "@/features/riders/application/mobileFeedback";
import { isPlatformBearerApiPath, isRiderOwnedApiPath } from "@/lib/pathMatch";
import type { RequestContext } from "@/features/identity/domain/Principal";
vi.mock("server-only", () => ({}));
const throttle = vi.hoisted(() => vi.fn().mockResolvedValue({ allowed: true }));
vi.mock("@/lib/distributedRateLimit", () => ({
  checkDistributedRateLimit: throttle,
}));
const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({ rpc }),
}));
const path = "/api/v1/riders/me/feedback";
const ctx = {
  principal: { type: "rider", userId: "u", riderId: "r" },
} as RequestContext;
const body = {
  message: "  Please show more routes.  ",
  requestId: "0ed39cb1-6f83-4124-b8a4-cd38cbcb8583",
  origin: "account",
  category: "idea",
  reply: false,
  rating: null,
  locale: "nl",
  diagnostics: null,
  screenshot: null,
};
const request = (extra = {}) =>
  new Request("https://admin.movrr.nl" + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...body, ...extra }),
  });
beforeEach(() => rpc.mockReset().mockResolvedValue({ data: "ok" }));
it("requires the rider's own authenticated principal", async () => {
  expect(isPlatformBearerApiPath(path)).toBe(true);
  expect(isPlatformBearerApiPath(path + "/admin")).toBe(false);
  expect(isRiderOwnedApiPath(path)).toBe(true);
  expect(
    await submitMobileFeedback(
      { principal: { type: "admin" } } as RequestContext,
      request(),
    ),
  ).toMatchObject({ ok: false, kind: "permission_denied" });
  expect(rpc).not.toHaveBeenCalled();
  expect(await submitMobileFeedback(ctx, request())).toMatchObject({
    ok: true,
    value: { accepted: true },
  });
  expect(rpc).toHaveBeenCalledWith(
    "submit_mobile_feedback",
    expect.objectContaining({
      p_rider: "r",
      p_user: "u",
      p_message: "Please show more routes.",
      p_reply: false,
      p_diagnostics: null,
      p_screenshot: null,
    }),
  );
});
it("refuses client identity, arbitrary diagnostics, unsafe attachments and invalid messages", async () => {
  for (const bad of [
    { email: "a@b.c" },
    { riderId: "r" },
    { rating: 6 },
    { message: "tiny" },
    { message: "x".repeat(3001) },
    { diagnostics: { gps: "x" } },
    { screenshot: "PHN2Zy8+" },
    { screenshot: "a".repeat(2850001) },
  ]) {
    expect(await submitMobileFeedback(ctx, request(bad))).toMatchObject({
      ok: false,
      kind: "validation",
    });
  }
  expect(rpc).not.toHaveBeenCalled();
});
it("strips image metadata and bounds output dimensions", async () => {
  const screenshot = (
    await sharp({
      create: { width: 1500, height: 800, channels: 3, background: "green" },
    })
      .withMetadata()
      .png()
      .toBuffer()
  ).toString("base64");
  expect(
    await submitMobileFeedback(ctx, request({ screenshot })),
  ).toMatchObject({ ok: true });
  const result = await sharp(
    Buffer.from(rpc.mock.calls[0][1].p_screenshot, "base64"),
  ).metadata();
  expect(result.format).toBe("jpeg");
  expect(result.width).toBe(1280);
  expect(result.exif).toBeUndefined();
});
it("handles duplicates, throttling and failed saves without false confirmations", async () => {
  rpc
    .mockResolvedValueOnce({ data: "duplicate" })
    .mockResolvedValueOnce({ data: "limited" })
    .mockResolvedValueOnce({ error: true })
    .mockRejectedValueOnce(Error("offline"));
  expect(await submitMobileFeedback(ctx, request())).toMatchObject({
    ok: true,
    value: { duplicate: true },
  });
  for (const kind of ["rate_limited", "unavailable", "unavailable"])
    expect(await submitMobileFeedback(ctx, request())).toMatchObject({
      ok: false,
      kind,
    });
});

it("throttles before reading the attachment", async () => {
  throttle.mockResolvedValueOnce({ allowed: false });
  const req = request();
  expect(await submitMobileFeedback(ctx, req)).toMatchObject({
    ok: false,
    kind: "rate_limited",
  });
  expect(req.bodyUsed).toBe(false);
  expect(rpc).not.toHaveBeenCalled();
});
