import { platformRoute } from "@/lib/http/platformRoute";
import { productionAuthDeps } from "@/features/platform/infrastructure/productionPlatformApi";
import { checkDistributedRateLimit } from "@/lib/distributedRateLimit";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { fail, ok } from "@/lib/result/ApplicationResult";
import { z } from "zod";
async function route(request: Request) {
  const response = await platformRoute({
    request,
    capability: "rewards.catalog.read",
    authDeps: productionAuthDeps,
    handle: async ({ principal }) => {
      if (principal.type !== "rider")
        return fail("permission_denied", "Rider required");
      const join = request.method === "POST";
      const limit = await checkDistributedRateLimit(
        "cycling:" + request.method + principal.riderId,
        { max: join ? 12 : 90, windowMs: 60000 },
      );
      if (!limit.allowed) return fail("rate_limited", "Try again later");
      let enroll: string | null = null;
      let selected_group: string | null = null;
      if (join) {
        const input = z
          .strictObject({ id: z.uuid(), groupId: z.uuid().optional() })
          .safeParse(await request.json().catch(() => null));
        if (!input.success) return fail("validation", "Invalid challenge");
        enroll = input.data.id;
        selected_group = input.data.groupId ?? null;
      }
      const { data, error } = await createSupabaseAdminClient(
        async () => principal.userId,
      ).rpc("rider_challenges", {
        owner_id: principal.userId,
        member: principal.riderId,
        enroll,
        selected_group,
      });
      if (error || !Array.isArray(data))
        return fail("unavailable", "Refresh challenges");
      return ok(data);
    },
  });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
export { route as GET, route as POST };
