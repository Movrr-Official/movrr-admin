import { mobileReleasesSchema } from "@/schemas/settings";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const os = new URL(request.url).searchParams.get("platform");
  if (os !== "android" && os !== "ios") return new Response(null, { status: 400 });

  try {
    const { data, error } = await createSupabaseAdminClient()
      .from("platform_settings")
      .select("value")
      .eq("key", "mobileReleases")
      .maybeSingle();
    if (error) throw error;
    const settings = mobileReleasesSchema.parse(data?.value ?? {});
    const headers = { "Cache-Control": "no-store" };
    if (!settings[`${os}Published`]) return new Response(null, { status: 204, headers });

    return Response.json({
      event: "app_update",
      platform: os,
      build: settings[`${os}Build`],
      notes: { en: settings[`${os}En`], nl: settings[`${os}Nl`] },
    }, { headers });
  } catch {
    return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
