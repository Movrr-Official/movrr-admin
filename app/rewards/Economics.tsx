"use client";
import { useState } from "react";
import { forecast, type Assumptions } from "@/features/challenges/economics";
import { manageChallenges } from "@/app/actions/challenges";
import { useCapabilityState } from "@/hooks/useAdminUser";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
const defaults: Assumptions = {
  points: 1000,
  face: 500,
  cost: 400,
  redemption: 80,
  riders: 1000,
  completion: 40,
  bonus: 50,
  outstanding: 0,
  funding: 0,
};
const fields: Record<keyof Assumptions, string> = {
  points: "Reward price · points",
  face: "Reward value · cents",
  cost: "Fulfilment cost · cents",
  redemption: "Redemption %",
  riders: "Participant limit",
  completion: "Completion %",
  bonus: "Points per completion",
  outstanding: "Outstanding points",
  funding: "Partner funding · cents",
};
const eur = (n: number) =>
  new Intl.NumberFormat("en-NL", { style: "currency", currency: "EUR" }).format(
    n / 100,
  );
export function Economics() {
  const [values, set] = useState({ ...defaults, convert: 1000, euros: 500 });
  const { convert, euros, ...input } = values;
  const { allowed } = useCapabilityState("rewards.manage");
  const [history, show] = useState<
    { id: number; at: string; details: Assumptions }[]
  >([]);
  const [notice, report] = useState("");
  const [saving, pending] = useState(false);
  async function load(save: boolean) {
    pending(true);
    try {
      const data = await manageChallenges(
        save ? "forecast" : "history",
        undefined,
        undefined,
        save ? input : undefined,
      );
      show(data);
      report(
        save
          ? "Scenario saved."
          : data.length
            ? "Your last 20 scenarios."
            : "No saved scenarios yet.",
      );
    } catch {
      report("Could not confirm your history. Refresh before saving again.");
    } finally {
      pending(false);
    }
  }
  if (!allowed) return null;
  let results;
  try {
    const f = forecast(input);
    results = [
      ["Points to value", eur(f.toCents(convert))],
      ["Value to points", f.toPoints(euros)],
      ["Expected points", f.issued],
      ["Maximum points", f.maximum],
      ["Expected cost", eur(f.expected)],
      ["Maximum cost", eur(f.worst)],
      ["Outstanding exposure", eur(f.exposure)],
      ["Funding less expected cost", eur(f.margin)],
    ];
  } catch {
    results = null;
  }
  return (
    <details className="rounded-2xl border bg-card p-5">
      <summary className="cursor-pointer font-semibold">
        Reward economics
      </summary>
      <p className="my-3 text-sm text-muted-foreground">
        Internal scenario only. Replace the sample values with partner terms.
        All money inputs are in euro cents. This does not change wallet balances
        or redemption.
      </p>
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {Object.entries({
          ...fields,
          convert: "Convert points",
          euros: "Convert cents",
        }).map(([k, label]) => {
          const key = k as keyof typeof values;
          return (
            <label className="text-sm" key={key}>
              {label}
              <Input
                type="number"
                step={1}
                min={0}
                value={Number.isNaN(values[key]) ? "" : values[key]}
                onChange={(e) =>
                  set({ ...values, [key]: e.target.valueAsNumber })
                }
              />
            </label>
          );
        })}
      </div>
      {results ? (
        <dl className="mt-5 grid gap-3 sm:grid-cols-4">
          {results.map(([key, n]) => (
            <div key={key}>
              <dt className="text-xs text-muted-foreground">{key}</dt>
              <dd className="text-xl font-semibold">{n}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p role="alert">
          Use whole non-negative numbers, positive reward prices and participant
          limits, and percentages from 0 to 100. Reduce exceptionally large
          forecasts.
        </p>
      )}
      <div className="flex flex-wrap gap-2 my-3">
        <Button disabled={!results || saving} onClick={() => load(true)}>
          Save scenario
        </Button>
        <Button disabled={saving} variant="outline" onClick={() => load(false)}>
          View history
        </Button>
      </div>
      <p role="status">{notice}</p>
      {history.map((h) => (
        <button
          type="button"
          className="block text-left py-2 underline"
          key={h.id}
          onClick={() =>
            set({
              ...h.details,
              convert: h.details.points,
              euros: h.details.face,
            })
          }
        >
          {new Date(h.at).toLocaleString()} · {h.details.riders} riders ·{" "}
          {h.details.bonus} pts · {eur(h.details.cost)} cost
        </button>
      ))}
    </details>
  );
}
