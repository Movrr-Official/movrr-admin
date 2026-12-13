"use server";

import { z } from "zod";
import { requireCapability } from "@/lib/admin";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";

const id = z.string().uuid();
const terms = z.string().regex(/^[a-f0-9]{64}$/);
const overview = z.object({
  rewards: z.array(
    z.object({
      id,
      title: z.string(),
      sku: z.string().nullable(),
      terms,
      points: z.number().int().nonnegative(),
    }),
  ),
  invitations: z.array(
    z.object({
      id,
      rider: id,
      reward: z.string(),
      expires: z.string(),
      status: z.enum([
        "Invited",
        "Blocked",
        "Ended",
        "Expired",
        "Revoked",
        "Claimed",
      ]),
    }),
  ),
});
export type PilotOverview = z.infer<typeof overview>;

const common = { id, reason: z.string().trim().min(1).max(1000) };
const command = z.discriminatedUnion("action", [
  z
    .object({
      ...common,
      action: z.literal("invite"),
      rider: id,
      reward: id,
      terms,
      expires: z.string().datetime(),
      version: z.number().int().nonnegative(),
      price: z.number().int().nonnegative(),
    })
    .strict(),
  z.object({ ...common, action: z.literal("revoke") }).strict(),
]);
export type PilotCommand = z.infer<typeof command>;

export async function getShopPilot(): Promise<{
  data?: PilotOverview;
  error?: string;
}> {
  try {
    const auth = await requireCapability("settings.security");
    const { data, error } = await createSupabaseAdminClient().rpc(
      "shop_pilot_overview",
      { p_actor: auth.authUser.id },
    );
    if (!error) return { data: overview.parse(data) };
  } catch {
    /* Do not expose internal access or migration errors. */
  }
  return {
    error:
      "Pilot controls unavailable. Check your permissions and the pilot migration.",
  };
}

export async function manageShopPilot(
  input: PilotCommand,
): Promise<{ error?: string }> {
  try {
    const auth = await requireCapability("settings.security", {
      mutation: true,
    });
    const parsed = command.safeParse(input);
    if (!parsed.success)
      return { error: "Check the rider ID, reward, expiry and reason." };
    const p = parsed.data;
    const grant = p.action === "invite" ? p : null;
    const { error } = await createSupabaseAdminClient().rpc(
      "shop_manage_pilot",
      {
        p_actor: auth.authUser.id,
        p_id: p.id,
        p_reason: p.reason,
        p_revoke: !grant,
        p_rider: grant?.rider ?? null,
        p_catalog: grant?.reward ?? null,
        p_expires: grant?.expires ?? null,
        p_version: grant?.version ?? null,
        p_price: grant?.price ?? null,
        p_terms: grant?.terms ?? null,
      },
    );
    if (!error) return {};
    if (error.code === "40001")
      return {
        error:
          "The reward or invitation changed. Close this review and check the refreshed details.",
      };
    if (error.code === "23505")
      return { error: "This rider already has an invitation for that reward." };
    if (error.code === "22023")
      return {
        error: "Use a valid rider ID and a different account from your own.",
      };
    if (error.code === "55000")
      return {
        error:
          "Check the reward, inventory, release state and seven-day expiry limit.",
      };
  } catch {
    /* Outcome may be unknown. Retry with the original operation ID. */
  }
  return {
    error:
      "Pilot change not confirmed. Refresh the invitation list before trying again.",
  };
}
