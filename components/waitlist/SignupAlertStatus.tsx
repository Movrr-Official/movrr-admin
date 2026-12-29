"use client";

import { useQuery } from "@tanstack/react-query";
import { getSignupAlertHealth } from "@/app/actions/waitlist";
import { Button } from "@/components/ui/button";

export function SignupAlertStatus() {
  const { data, isError, isFetching, refetch } = useQuery({
    queryKey: ["signup-alert-health"],
    queryFn: getSignupAlertHealth,
    refetchInterval: 60_000,
    retry: 1,
  });

  return (
    <section aria-label="Signup email alerts" className="rounded-xl border bg-card p-4 text-sm">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold">Signup email alerts</h2>
        <Button size="sm" variant="ghost" disabled={isFetching} onClick={() => refetch()}>
          {isFetching ? "Checking…" : "Refresh"}
        </Button>
      </div>
      {isError ? <p role="alert">Delivery status unavailable. Check the signup worker.</p> :
        data && (["city", "account"] as const).map(kind => {
          const row = data.find(item => item.kind === kind);
          return (
            <div key={kind} className="flex flex-wrap items-baseline gap-x-5 gap-y-1 border-t py-2">
              <span className="font-medium sm:w-40">{kind === "city" ? "City Updates" : "Verified riders"}</span>
              <span>{row?.delivered ?? 0} delivered in 7 days</span>
              <span>{row?.pending ?? 0} pending</span>
              {!!row?.overdue && <span role="alert" className="text-destructive">{row.overdue} pending over 30 min</span>}
              {!!row?.review && <span role="alert" className="text-destructive">
                {row.review} need review · {row.latest_issue?.replaceAll("_", " ")}. Check Resend.
              </span>}
            </div>
          );
        })}
    </section>
  );
}
