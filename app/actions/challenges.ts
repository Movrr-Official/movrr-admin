"use server";
import { requireCapability } from "@/lib/admin";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { assumptions, forecast } from "@/features/challenges/economics";
import { z } from "zod";
import { command, spec } from "@/features/challenges/model";
export async function manageChallenges(
  action: string,
  id?: string,
  revision?: number,
  input?: unknown,
) {
  const cmd = command.parse(action);
  const auth = await requireCapability("rewards.manage", {
    mutation: cmd !== "list" && cmd !== "history",
  });
  const existing = !["list", "create", "history", "forecast"].includes(cmd);
  const scenario = cmd === "forecast" ? assumptions.parse(input) : null;
  if (scenario) forecast(scenario);
  const { data, error } = await createSupabaseAdminClient().rpc(
    "challenge_admin",
    {
      actor: auth.authUser.id,
      cmd,
      target: existing ? z.uuid().parse(id) : null,
      rev: existing ? z.number().int().positive().parse(revision) : null,
      payload:
        cmd === "edit" || cmd === "create" ? spec.parse(input) : scenario,
    },
  );
  if (error) throw Error("Challenges unavailable or stale revision");
  return data;
}
