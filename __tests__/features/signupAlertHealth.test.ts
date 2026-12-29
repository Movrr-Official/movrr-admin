import { beforeEach, expect, it, vi } from "vitest";
import { getSignupAlertHealth } from "@/app/actions/waitlist";

const { authorize, rpc } = vi.hoisted(() => ({authorize: vi.fn(), rpc: vi.fn()}));
vi.mock("@/lib/admin", () => ({ requireCapability: authorize }));
vi.mock("@/supabase/server", () => ({ createSupabaseServerClient: vi.fn() }));
vi.mock("@/lib/supabase-admin", () => ({ createSupabaseAdminClient: () => ({ rpc }) }));

beforeEach(() => vi.resetAllMocks());

it("rejects unauthorized users before accessing delivery status", async () => {
  authorize.mockRejectedValue(new Error("Denied"));
  await expect(getSignupAlertHealth()).rejects.toThrow("Denied");
  expect(authorize).toHaveBeenCalledWith("waitlist.manage", {mutation: true});
  expect(rpc).not.toHaveBeenCalled();
});
it("loads aggregate delivery status and distinguishes unavailable data from an empty queue", async () => {
  rpc.mockResolvedValueOnce({data: []}).mockResolvedValueOnce({error: {message: "private"}});
  await expect(getSignupAlertHealth()).resolves.toEqual([]);
  expect(rpc).toHaveBeenCalledWith("signup_alert_health");
  await expect(getSignupAlertHealth()).rejects.toThrow("Signup alert status unavailable");
});
