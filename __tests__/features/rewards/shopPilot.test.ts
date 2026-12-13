import { beforeEach, expect, it, vi } from "vitest";
import { getShopPilot, manageShopPilot } from "@/app/actions/shopPilot";

const { requireCapability, rpc } = vi.hoisted(() => ({
  requireCapability: vi.fn(),
  rpc: vi.fn(),
}));
vi.mock("@/lib/admin", () => ({ requireCapability }));
vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({ rpc }),
}));

const invite = {
  action: "invite" as const,
  id: "00000000-0000-4000-8000-000000000001",
  rider: "00000000-0000-4000-8000-000000000002",
  reward: "00000000-0000-4000-8000-000000000003",
  reason: "Controlled test",
  expires: "2027-01-01T10:00:00.000Z",
  version: 3,
  price: 90,
  terms: "a".repeat(64),
};
beforeEach(() => {
  vi.clearAllMocks();
  requireCapability.mockResolvedValue({ authUser: { id: "controller" } });
  rpc.mockResolvedValue({
    data: { rewards: [], invitations: [] },
    error: null,
  });
});

it("requires a security controller to read and to invite", async () => {
  requireCapability.mockRejectedValue(new Error("denied"));
  expect(await getShopPilot()).toHaveProperty("error");
  expect(await manageShopPilot(invite)).toHaveProperty("error");
  expect(rpc).not.toHaveBeenCalled();
});
it("binds grants to the signed-in controller and reviewed reward, version and price", async () => {
  expect(await manageShopPilot(invite)).toEqual({});
  expect(requireCapability).toHaveBeenCalledWith("settings.security", {
    mutation: true,
  });
  expect(rpc).toHaveBeenCalledWith("shop_manage_pilot", {
    p_actor: "controller",
    p_id: invite.id,
    p_revoke: false,
    p_reason: invite.reason,
    p_rider: invite.rider,
    p_catalog: invite.reward,
    p_version: 3,
    p_expires: invite.expires,
    p_price: 90,
    p_terms: invite.terms,
  });
});
it("rejects extra authority fields and missing reasons", async () => {
  const unexpected = { ...invite, actor: "different" };
  expect(await manageShopPilot(unexpected)).toHaveProperty("error");
  expect(await manageShopPilot({ ...invite, reason: " " })).toHaveProperty(
    "error",
  );
  expect(rpc).not.toHaveBeenCalled();
});
it("revokes only the identified invitation without changing public settings", async () => {
  await manageShopPilot({
    action: "revoke",
    id: invite.id,
    reason: "End test",
  });
  expect(rpc).toHaveBeenCalledTimes(1);
  expect(rpc).toHaveBeenCalledWith(
    "shop_manage_pilot",
    expect.objectContaining({ p_id: invite.id, p_revoke: true, p_rider: null }),
  );
});
