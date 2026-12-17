import "server-only";
import { createHash } from "node:crypto";
import { checkDistributedRateLimit } from "@/lib/distributedRateLimit";
import sharp from "sharp";
import { z } from "zod";
import type { RequestContext } from "@/features/identity/domain/Principal";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { fail, ok } from "@/lib/result/ApplicationResult";

const version = z.string().regex(/^[A-Za-z0-9._-]{1,32}$/);
const input = z.strictObject({
  requestId: z.uuid(),
  origin: z.enum(["account", "ride_summary"]),
  category: z.enum(["general", "idea", "issue", "other"]),
  locale: z.enum(["en", "nl"]),
  rating: z.number().int().min(1).max(5).nullable(),
  message: z
    .string()
    .trim()
    .min(10)
    .max(3000)
    .refine((s) => !s.includes("\0")),
  reply: z.boolean(),
  diagnostics: z
    .strictObject({
      platform: z.enum(["ios", "android"]),
      os: version,
      version,
      build: version,
    })
    .nullable(),
  screenshot: z
    .string()
    .min(4)
    .max(2800000)
    .regex(/^[A-Za-z0-9+/]+={0,2}$/)
    .nullable(),
});

async function parse(request: Request) {
  const max = 2850000;
  if (
    request.headers.get("content-type")?.split(";")[0].trim() !==
      "application/json" ||
    Number(request.headers.get("content-length")) > max ||
    !request.body
  )
    return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const data = input.parse(JSON.parse(Buffer.concat(chunks).toString("utf8")));
  if (data.screenshot) {
    // Decode raster images only. Re-encoding removes EXIF, location and other metadata.
    const bytes = Buffer.from(data.screenshot, "base64");
    if (
      !bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255])) &&
      !bytes
        .subarray(0, 8)
        .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    )
      return null;
    const image = sharp(bytes, {
      limitInputPixels: 16000000,
      failOn: "warning",
    });
    if (!["png", "jpeg"].includes((await image.metadata()).format)) return null;
    data.screenshot = (
      await image
        .rotate()
        .resize({
          width: 1280,
          height: 1920,
          fit: "inside",
          withoutEnlargement: true,
        })
        .jpeg({ quality: 80 })
        .toBuffer()
    ).toString("base64");
    if (data.screenshot.length > 700000) return null;
  }
  return data;
}

export async function submitMobileFeedback(
  { principal }: RequestContext,
  request: Request,
) {
  if (principal.type !== "rider")
    return fail("permission_denied", "Rider required");
  // Bound image decoding and malformed requests before reading the body.
  // The database separately enforces a durable limit for accepted submissions.
  const key = createHash("sha256").update(principal.riderId).digest("hex");
  const limit = await checkDistributedRateLimit("mobile-feedback:" + key, {
    max: 12,
    windowMs: 60_000,
  });
  if (!limit.allowed) return fail("rate_limited", "Try again later");
  const data = await parse(request).catch(() => null);
  if (!data) return fail("validation", "Check your message and attachment");
  try {
    const db = createSupabaseAdminClient(async () => principal.userId);
    const { data: result, error } = await db.rpc("submit_mobile_feedback", {
      p_user: principal.userId,
      p_rider: principal.riderId,
      p_request: data.requestId,
      p_locale: data.locale,
      p_origin: data.origin,
      p_message: data.message,
      p_category: data.category,
      p_rating: data.rating,
      p_reply: data.reply,
      p_diagnostics: data.diagnostics,
      p_screenshot: data.screenshot,
    });
    if (!error) {
      if (result === "ok" || result === "duplicate")
        return ok({ accepted: true, duplicate: result === "duplicate" });
      if (result === "limited") return fail("rate_limited", "Try again later");
      if (result === "denied")
        return fail("permission_denied", "Active rider required");
      if (result === "invalid") return fail("validation", "Check your message");
    }
  } catch {
    // Never log a rider's message, screenshot or request.
  }
  return fail("unavailable", "Feedback temporarily unavailable");
}
