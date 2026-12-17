import { redirect } from "next/navigation";

export default async function LegacyWaitlistPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (value === undefined || key === "status" || key === "display_status") continue;
    for (const item of Array.isArray(value) ? value : [value]) params.append(key, item);
  }
  redirect(params.size ? `/audience?${params}` : "/audience");
}
