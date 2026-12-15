import "server-only";
import { isEmployeeRole } from "@/features/organisations/domain/employeeRoleTemplates";
import { getPlatformSecurityPolicy } from "@/lib/platformSettings";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NEXT_PUBLIC_SUPABASE_ANON_KEY, NEXT_PUBLIC_SUPABASE_URL } from "@/lib/env";

// Keep recovery credentials out of the ordinary dashboard session, even when
// the link opens in a browser signed into a different account.
const name = "movrr-admin-recovery-session";
const path = "/auth/reset-password";
const matches = (key: string) => key === name || key.startsWith(name + ".");

export async function recoveryClient() {
  const jar = await cookies();
  return createServerClient(NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookieOptions: { name },
    cookies: {
      getAll: () => jar.getAll().filter(c => matches(c.name)),
      setAll: entries => {
        for (const entry of entries) {
          jar.set(entry.name, entry.value, {
            httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production",
            path, maxAge: entry.value ? 900 : 0,
          });
        }
      },
    },
  });
}

// An unavailable logout endpoint must not leave the recovery cookies on a shared device.
export async function clearRecoveryCookies() {
  const jar = await cookies();
  for (const cookie of jar.getAll()) {
    if (matches(cookie.name)) {
      jar.set(cookie.name, "", { path, maxAge: 0, httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" });
    }
  }
}

export async function canRecoverEmployee(client: Awaited<ReturnType<typeof recoveryClient>>, userId: string) {
  const policy = await getPlatformSecurityPolicy();
  if (policy.allowPasswordResetLinks === false) return false;
  const { data, error } = await client.from("admin_users").select("role").eq("user_id", userId).maybeSingle();
  return !error && isEmployeeRole(data?.role);
}
