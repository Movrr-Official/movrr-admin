"use server";

import { canRecoverEmployee, clearRecoveryCookies, recoveryClient } from "@/lib/password-recovery";
import { redirect } from "next/navigation";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase-server";
import { logger } from "@/lib/logger";

const ALLOWED_OTP_TYPES = new Set<string>([
  "recovery",
  "signup",
  "invite",
  "email_change",
  "magiclink",
]);

/**
 * Verify a token_hash OTP (recovery, signup, invite, etc.)
 *
 * Called from /auth/confirm ONLY after the user explicitly clicks "Continue".
 * Deferring token consumption to deliberate user interaction protects against
 * email scanners (SafeLinks, Proofpoint, Google Safe Browsing) that follow
 * links automatically and would otherwise consume the one-time token.
 */
export async function confirmOtp({
  tokenHash,
  type,
  next,
}: {
  tokenHash: string;
  type: string;
  next: string;
}): Promise<never> {
  if (!tokenHash || !type || !ALLOWED_OTP_TYPES.has(type)) {
    logger.warn("[confirmOtp] Invalid params", {
      type,
      hasToken: Boolean(tokenHash),
    });
    redirect("/auth/signin?error=invalid_link");
  }

  if (type === "recovery" && !/^[A-Za-z0-9_-]{20,512}$/.test(tokenHash)) {
    redirect("/auth/forgot-password?error=invalid");
  }
  const supabase = type === "recovery" ? await recoveryClient() : await createSupabaseServerClient();

  const { data, error } = await supabase.auth.verifyOtp({
    token_hash: tokenHash,
    type: type as EmailOtpType,
  });

  if (type === "recovery") {
    if (error || !data.session?.user?.id) redirect("/auth/forgot-password?error=expired");
    if (!(await canRecoverEmployee(supabase, data.session.user.id))) {
      await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
      await clearRecoveryCookies();
      redirect("/auth/forgot-password?error=staff");
    }
    redirect("/auth/reset-password");
  }
  if (error) {
    logger.error("[confirmOtp] verifyOtp failed", {
      message: error.message,
      type,
    });
    redirect("/auth/signin?error=token_invalid");
  }

  logger.info("[confirmOtp] OTP verified successfully", { type });

  // Guard against open redirects: only allow relative paths on same origin.
  const safePath =
    next.startsWith("/") && !next.startsWith("//") && !next.includes("\\") ? next : "/";
  redirect(safePath);
}

export async function finishRecovery(expectedUser: string, password: string, confirmation: string) {
  if (typeof password !== "string" || password.length < 8 || password !== confirmation) {
    return "Enter matching passwords of at least eight characters.";
  }
  const client = await recoveryClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user || user.id !== expectedUser) redirect("/auth/forgot-password?error=expired");

  if (!(await canRecoverEmployee(client, user.id))) {
    await clearRecoveryCookies();
    redirect("/auth/forgot-password?error=staff");
  }
  const result = await client.auth.updateUser({ password });
  if (result.error) {
    if (result.error.status === 401) redirect("/auth/forgot-password?error=expired");
    if (result.error.code === "same_password") return "Choose a password you haven’t used before.";
    if (result.error.code === "weak_password") return "Choose a stronger password and try again.";
    return "We couldn’t update your password. Please try again.";
  }
  await client.auth.signOut({ scope: "local" }).catch(() => undefined);
  await clearRecoveryCookies();
  redirect("/auth/reset-password/complete");
}
