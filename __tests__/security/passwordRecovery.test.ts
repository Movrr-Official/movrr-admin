import { beforeEach, expect, it, vi } from "vitest";
import { finishRecovery, confirmOtp } from "@/app/actions/authActions";

const auth = vi.hoisted(() => ({
  employee: vi.fn(), clear: vi.fn(), verifyOtp: vi.fn(), getUser: vi.fn(), updateUser: vi.fn(), signOut: vi.fn(),
}));
vi.mock("@/lib/password-recovery", () => ({ canRecoverEmployee: auth.employee, clearRecoveryCookies: auth.clear, recoveryClient: async () => ({ auth }) }));
vi.mock("@/lib/supabase-server", () => ({ createSupabaseServerClient: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(path); } }));
vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn() } }));
const token = "pkce_" + "a".repeat(56);
const confirm = (value: string) => confirmOtp({ tokenHash: value, type: "recovery", next: "/" });
beforeEach(() => {
  vi.resetAllMocks();
  auth.employee.mockResolvedValue(true);
  auth.getUser.mockResolvedValue({ data: { user: { id: "employee" } } });
  auth.updateUser.mockResolvedValue({ error: null });
  auth.signOut.mockResolvedValue({ error: null });
});
it("only accepts a confirmed recovery session and rejects replay", async () => {
  await expect(confirm("bad")).rejects.toThrow("error=invalid");
  expect(auth.verifyOtp).not.toHaveBeenCalled();
  auth.verifyOtp.mockResolvedValueOnce({ data: { session: {user:{id:"employee"}} } }).mockResolvedValueOnce({ error: { status: 403 } });
  await expect(confirm(token)).rejects.toThrow("/auth/reset-password");
  expect(auth.verifyOtp).toHaveBeenCalledWith({ token_hash: token, type: "recovery" });
  await expect(confirm(token)).rejects.toThrow("error=expired");
});
it("blocks stale tabs and mismatched passwords", async () => {
  await expect(finishRecovery("other", "example-one", "example-one")).rejects.toThrow("error=expired");
  expect(await finishRecovery("employee", "example-one", "example-two")).toContain("matching");
  expect(auth.updateUser).not.toHaveBeenCalled();
});
it("ends the recovery session only after a successful update", async () => {
  auth.updateUser.mockResolvedValueOnce({ error: { code: "weak_password" } });
  expect(await finishRecovery("employee", "example-one", "example-one")).toContain("stronger");
  expect(auth.signOut).not.toHaveBeenCalled();
  auth.signOut.mockRejectedValueOnce(new Error("offline"));
  await expect(finishRecovery("employee", "example-two", "example-two")).rejects.toThrow("/auth/reset-password/complete");
  expect(auth.clear).toHaveBeenCalledOnce();
  expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
});

it("denies a non-employee after verification and a revoked employee before saving", async () => {
  auth.employee.mockResolvedValue(false);
  auth.verifyOtp.mockResolvedValue({ data: { session: { user: { id: "rider" } } } });
  await expect(confirm(token)).rejects.toThrow("error=staff");
  expect(auth.clear).toHaveBeenCalledOnce();
  await expect(finishRecovery("employee", "example-one", "example-one")).rejects.toThrow("error=staff");
  expect(auth.updateUser).not.toHaveBeenCalled();
});
