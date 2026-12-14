import { expect, it, vi } from "vitest";
import { listCommunityRides } from "@/features/community/application/communityPlatformService";

vi.mock("server-only", () => ({}));

it("hides overdue upcoming rides between expiry runs and retains active rides", async () => {
  const past = "2020-05-01T10:00:00Z";
  const data = [
    { status: "upcoming", scheduled_at: past },
    { status: "active", scheduled_at: past },
    { status: "upcoming", scheduled_at: "2099-05-01T10:00:00Z" },
  ];
  const query = {
    from: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    range: async () => ({ data, error: null }),
  };
  const result = await listCommunityRides(
    { principal: { type: "rider", userId: "user", riderId: "rider" } } as Parameters<typeof listCommunityRides>[0],
    query as unknown as Parameters<typeof listCommunityRides>[1],
  );
  expect(query.in).toHaveBeenCalledWith("status", ["upcoming", "active"]);
  expect(result).toMatchObject({ ok: true, value: data.slice(1) });
});
