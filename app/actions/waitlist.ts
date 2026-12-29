"use server";

import { registrationState } from "@/lib/waitlistConversion";
import { requireCapability } from "@/lib/admin";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { createSupabaseServerClient } from "@/supabase/server";
import { WaitlistEntry } from "@/types/types";

type AlertHealth = {
  kind: "city" | "account";
  pending: number;
  overdue: number;
  delivered: number;
  review: number;
  latest_issue: string | null;
};

export async function getSignupAlertHealth(): Promise<AlertHealth[]> {
  await requireCapability("waitlist.manage", { mutation: true });
  const { data, error } = await createSupabaseAdminClient().rpc("signup_alert_health");
  if (error || !Array.isArray(data)) throw new Error("Signup alert status unavailable");
  return data;
}

export async function getWaitlistData(
  searchValue?: string,
): Promise<WaitlistEntry[]> {
  await requireCapability("waitlist.manage", { mutation: true });
  const supabase = await createSupabaseServerClient();

  try {
    // Build the query
    let query = supabase
      .from("waitlist")
      .select("id,name,email,city,rider_registered_at,bike_ownership,audience,source,acquisition_channel,country_code,geo_city,created_at")
      .order("created_at", { ascending: false })
      .order("id");

    // Apply search filter if searchValue exists
    const term = searchValue?.trim().slice(0, 100).replace(/[,%_()"*\\]/g, " ");
    if (term?.trim()) {
      query = query.or(
        `name.ilike.%${term}%,email.ilike.%${term}%,city.ilike.%${term}%`,
      );
    }

    const entries: WaitlistEntry[] = [];
    const size = 500;
    for (let start = 0; ; start += size) {
      const { data, error } = await query.range(start, start + size - 1);
      if (error) throw new Error("Failed to fetch waitlist data");
      for (const entry of data) {
        entries.push({
          ...entry,
          audience: entry.audience ?? (entry.source === null ? "rider" : null),
          source: entry.source ?? (entry.audience === null ? "movrr_waitlist" : null),
          registration: registrationState(entry),
        });
      }
      if (data.length < size) return entries;
    }
  } catch (error) {
    console.error("Error in getWaitlistData:", error);
    throw new Error("Failed to fetch waitlist data");
  }
}
