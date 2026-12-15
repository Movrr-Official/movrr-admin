import { expect, it, vi } from "vitest";
import { canRecoverEmployee, recoveryClient } from "@/lib/password-recovery";

const jar = vi.hoisted(() => new Map<string, {value: string; options: Record<string, unknown>}>());
vi.mock("@/lib/platformSettings", () => ({ getPlatformSecurityPolicy: async () => ({ allowPasswordResetLinks: true }) }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({
  NEXT_PUBLIC_SUPABASE_URL: "https://example.invalid", NEXT_PUBLIC_SUPABASE_ANON_KEY: "fixture",
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => Array.from(jar, ([name, { value }]) => ({ name, value })),
    set: (name: string, value: string, options: Record<string, unknown>) => jar.set(name, { value, options }),
  }),
}));

it("isolates the one-time session across confirmation, reset and sign-out", async () => {
  const user = { id: "fixture", email: "rider@example.invalid" };
  const session = { access_token: "mock", refresh_token: "mock", expires_in: 3600, token_type: "bearer", user };
  const request = vi.fn(async (url: string) => {
    const path = new URL(url).pathname;
    if (path === "/auth/v1/verify") return Response.json(session);
    if (path === "/auth/v1/user") return Response.json(user);
    if (path === "/auth/v1/logout") return new Response(null, { status: 204 });
    throw new Error("Unexpected request");
  });
  vi.stubGlobal("fetch", request);
  try {
    jar.set("sb-example-auth-token", { value: "unrelated", options: {} });
    const first = await recoveryClient();
    expect((await first.auth.verifyOtp({ type: "recovery", token_hash: "fixture" })).error).toBeNull();
    const entry = jar.get("movrr-admin-recovery-session");
    expect(entry?.options).toMatchObject({ httpOnly: true, sameSite: "lax", maxAge: 900, path: "/auth/reset-password" });
    const second = await recoveryClient();
    expect((await second.auth.getUser()).data.user?.id).toBe(user.id);
    expect((await second.auth.updateUser({ password: "example-only" })).error).toBeNull();
    await second.auth.signOut({ scope: "local" });
    expect(jar.get("movrr-admin-recovery-session")?.options.maxAge).toBe(0);
    expect(jar.get("sb-example-auth-token")?.value).toBe("unrelated");
  } finally {
    vi.unstubAllGlobals();
  }
});

it.each([[null, false], ["rider", false], ["support_agent", true]] as const)("checks the staff grant %s", async (role, expected) => {
  const maybeSingle = async () => ({ data: role ? { role } : null, error: null });
  const eq = vi.fn(() => ({ maybeSingle }));
  const from = vi.fn(() => ({ select: () => ({ eq }) }));
  expect(await canRecoverEmployee({ from } as unknown as Awaited<ReturnType<typeof recoveryClient>>, "fixture")).toBe(expected);
  expect(from).toHaveBeenCalledWith("admin_users");
  expect(eq).toHaveBeenCalledWith("user_id", "fixture");
});
