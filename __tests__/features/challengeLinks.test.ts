import { expect, it, vi } from "vitest";
import { POST } from "@/app/api/v1/riders/me/challenges/route";
import { readFileSync } from "node:fs";
import { templates } from "@/features/challenges/model";
vi.mock("@/features/platform/infrastructure/productionPlatformApi", () => ({
  productionAuthDeps: {},
}));
vi.mock("@/lib/distributedRateLimit", () => ({
  checkDistributedRateLimit: async () => ({ allowed: true }),
}));
const rpc = vi.hoisted(() => vi.fn().mockResolvedValue({ data: [] }));
vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({ rpc }),
}));
vi.mock("@/lib/http/platformRoute", () => ({
  platformRoute: async ({
    handle,
  }: {
    handle: (ctx: unknown) => Promise<unknown>;
  }) =>
    Response.json(
      await handle({
        principal: { type: "rider", userId: "owner", riderId: "rider" },
      }),
    ),
}));
const id = "c962f82c-4c8f-4102-9009-6401cf7c0889";
const groupId = "0ed39cb1-6f83-4124-b8a4-cd38cbcb8583";
const post = (body: unknown) =>
  POST(
    new Request("https://admin.movrr.nl/api/v1/riders/me/challenges", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  );
it("binds links to the authenticated rider and rejects spoofed owner and GPS data", async () => {
  await post({ id, groupId, member: "other" });
  await post({ id, groupId, lat: 52 });
  await post({ id, groupId: "bad" });
  expect(rpc).not.toHaveBeenCalled();
  const response = await post({ id, groupId });
  expect(response.headers.get("Cache-Control")).toContain("no-store");
  expect(rpc).toHaveBeenCalledWith("rider_challenges", {
    owner_id: "owner",
    member: "rider",
    enroll: id,
    selected_group: groupId,
  });
});
it("ships a distinct 2x medal for every template", () => {
  const assets = templates.map((t) =>
    readFileSync("public/challenges/" + t.art + ".png"),
  );
  for (const b of assets)
    expect([b.readUInt32BE(16), b.readUInt32BE(20)]).toEqual([256, 256]);
  expect(new Set(assets.map((b) => b.toString("base64"))).size).toBe(
    assets.length,
  );
});
