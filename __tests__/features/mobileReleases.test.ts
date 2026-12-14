import { expect, it, vi } from "vitest";
import { mobileReleasesSchema } from "@/schemas/settings";
import { GET } from "@/app/api/public/mobile-release/route";

const read = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: read }) }) }),
  }),
}));

const request = (platform: string) => GET(new Request("https://example.test/api/public/mobile-release?platform=" + platform));
const android = { androidPublished: true, androidBuild: "10", androidEn: "Photo", androidNl: "Foto" };

it("requires a native build and both translations when publishing", () => {
  for (const changes of [{ androidBuild: true }, { androidBuild: "1e3" }, { androidBuild: 0 }, { androidBuild: 2.5 }, { androidNl: " " },
    { androidEn: "a".repeat(361) }, { iosPublished: true }]) {
    expect(mobileReleasesSchema.safeParse({ ...android, ...changes }).success).toBe(false);
  }
  expect(mobileReleasesSchema.parse({}).iosPublished).toBe(false);
});

it("exposes only the requested published platform and never caches withdrawn notes", async () => {
  read.mockResolvedValue({ data: { value: { ...android, iosEn: "draft", private: "hidden" } } });
  const result = await request("android");
  expect(result.headers.get("cache-control")).toBe("no-store");
  expect(await result.json()).toEqual({ event: "app_update", platform: "android", build: 10,
    notes: { en: "Photo", nl: "Foto" } });
  expect((await request("ios")).status).toBe(204);
  read.mockResolvedValueOnce({ data: null });
  expect((await request("android")).status).toBe(204);
  read.mockResolvedValueOnce({ error: Error("internal") });
  expect((await request("android")).status).toBe(503);
  expect((await request("other")).status).toBe(400);
});
