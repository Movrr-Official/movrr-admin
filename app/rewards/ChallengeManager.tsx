"use client";
import Image from "next/image";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCapabilityState } from "@/hooks/useAdminUser";
import { manageChallenges } from "@/app/actions/challenges";
import {
  templates,
  draftEffect,
  command,
  spec,
  type EventRow,
  type Overview,
} from "@/features/challenges/model";
export function ChallengeManager() {
  const { allowed } = useCapabilityState("rewards.manage");
  const [data, set] = useState<Overview>();
  const [editing, select] = useState<EventRow>();
  const [draft, change] = useState(templates[0]);
  const [busy, working] = useState(false);
  const [error, warn] = useState("");
  if (!allowed) return null;
  const dirty = editing ? draft !== editing.spec : !templates.includes(draft);
  function canReplaceDraft() {
    return !dirty || window.confirm("Discard your unsaved challenge changes?");
  }
  async function run(cmd = "list", item?: EventRow) {
    if (busy) return;
    const effect = draftEffect(command.parse(cmd), editing?.id, item?.id, dirty);
    if (effect === "block") {
      warn("Save or discard your draft changes before changing its status.");
      return;
    }
    if (
      ["publish", "cancel", "archive"].includes(cmd) &&
      !window.confirm(
        cmd.toUpperCase() +
          " · " +
          item?.spec.en +
          " · " +
          (item ? item.spec.capacity * item.spec.points : 0) +
          " points maximum?",
      )
    )
      return;
    working(true);
    warn("");
    try {
      if (cmd !== "list") {
        await manageChallenges(cmd, item?.id, item?.revision, draft);
        if (effect === "reset") {
          select(undefined);
          change(templates[0]);
        }
      }
      set((await manageChallenges("list")) as Overview);
    } catch {
      warn(
        "Could not confirm changes. Refresh before retrying. Check launch controls, dates and budget.",
      );
    } finally {
      working(false);
    }
  }
  return (
    <details
      className="rounded-2xl border bg-card p-5"
      onToggle={(e) => {
        if (e.currentTarget.open && !data && !busy) void run();
      }}
    >
      <summary className="cursor-pointer font-semibold">
        Cycling challenges
      </summary>
      {error && <p role="alert">{error}</p>}
      <Button disabled={busy} variant="outline" onClick={() => run()}>
        Refresh
      </Button>
      {data && (
        <fieldset disabled={busy} className="space-y-4 py-4">
          <p>
            Access · {data.control.rollout} / Payouts ·{" "}
            {data.control.awards ? "enabled" : "off"} / Failed evaluations ·{" "}
            {data.failures}
          </p>
          {data.events.map((row) => (
            <article key={row.id} className="border-t py-3 space-y-2">
              <strong>
                <Image
                  className="inline-block mr-2"
                  alt=""
                  width={42}
                  height={42}
                  src={`/challenges/${row.spec.art}.png`}
                />
                {row.spec.en} · {row.state}
              </strong>
              <p>
                {row.spec.start} – {row.spec.end}
              </p>
              <p>
                {row.participants} enrolled · {row.completions} finished ·{" "}
                {(row.paid - row.reversed) * row.spec.points} points issued
                after corrections · {row.spec.budget} budget
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  onClick={() => {
                    if (!canReplaceDraft()) return;
                    select(undefined);
                    change({ ...row.spec, start: "", end: "" });
                  }}
                >
                  Duplicate
                </Button>
                {row.state === "draft" && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      if (!canReplaceDraft()) return;
                      select(row);
                      change(row.spec);
                    }}
                  >
                    Edit
                  </Button>
                )}
                {(
                  {
                    draft: ["publish", "cancel"],
                    published: [
                      "pause",
                      "cancel",
                      ...(Date.parse(row.spec.end) < Date.now() - 604800000
                        ? ["archive"]
                        : []),
                    ],
                    paused: ["resume", "cancel"],
                    cancelled: ["archive"],
                  } as Record<string, string[]>
                )[row.state]?.map((cmd) => (
                  <Button
                    key={cmd}
                    className="capitalize"
                    onClick={() => run(cmd, row)}
                  >
                    {cmd}
                  </Button>
                ))}
              </div>
            </article>
          ))}
          <h3>{editing ? "Edit draft" : "New challenge"}</h3>
          {(editing || dirty) && (
            <Button variant="outline" onClick={() => {
              if (!canReplaceDraft()) return;
              select(undefined);
              change(templates[0]);
              warn("");
            }}>
              {dirty ? "Discard changes" : "Stop editing"}
            </Button>
          )}
          <Image
            alt={draft.en}
            width={88}
            height={88}
            src={`/challenges/${draft.art}.png`}
          />
          <select
            aria-label="Challenge template"
            className="bg-card border rounded-lg p-2"
            value={draft.art}
            onChange={(e) => {
              if (canReplaceDraft())
                change(templates.find((t) => t.art === e.target.value)!);
            }}
          >
            {templates.map((t) => (
              <option key={t.art} value={t.art}>
                {t.en}
              </option>
            ))}
          </select>
          {draft.kind === "community" && (
            <p>
              Riders must link a joined, approved ride before departure. Use a
              meeting point and a distance of 1–500 km. Only mark the group
              completed after the ride ends. Verified riders must cover at least
              80% of the listed distance.
            </p>
          )}
          <div className="grid gap-3 md:grid-cols-2">
            {(["en", "nl", "rules", "regels"] as const).map((k) => (
              <label key={k}>
                {
                  {
                    en: "Title",
                    nl: "Titel",
                    rules: "Rules",
                    regels: "Spelregels",
                  }[k]
                }
                <Input
                  value={draft[k]}
                  onChange={(e) => change({ ...draft, [k]: e.target.value })}
                />
              </label>
            ))}
            {(["start", "end"] as const).map((k) => (
              <label key={k}>
                {k} · UTC
                <Input
                  type="datetime-local"
                  value={draft[k].slice(0, 16)}
                  onChange={(e) =>
                    change({
                      ...draft,
                      [k]: e.target.value ? e.target.value + ":00.000Z" : "",
                    })
                  }
                />
              </label>
            ))}
            {(["goal", "capacity", "points", "budget"] as const).map((k) => (
              <label key={k}>
                {
                  {
                    goal:
                      "Target · " +
                      (draft.kind === "distance" ? "metres" : draft.kind),
                    capacity: "Rider limit",
                    points: "Points per finish",
                    budget: "Total points budget",
                  }[k]
                }
                <Input
                  type="number"
                  value={Number.isNaN(draft[k]) ? "" : draft[k]}
                  onChange={(e) =>
                    change({ ...draft, [k]: e.target.valueAsNumber })
                  }
                />
              </label>
            ))}
          </div>
          <label>
            <input
              type="checkbox"
              checked={draft.optIn}
              disabled={["founder", "community"].includes(draft.kind)}
              onChange={(e) => change({ ...draft, optIn: e.target.checked })}
            />{" "}
            Require joining before riding
          </label>
          <p>
            Day boundaries use Amsterdam time. Update both descriptions if
            changing the goal. Publishing locks the rules.
          </p>
          {spec.safeParse(draft).success ? (
            <Button onClick={() => run(editing ? "edit" : "create", editing)}>
              Save draft
            </Button>
          ) : (
            <p>
              Complete both dates, descriptions and cover the full participant
              limit with your budget.
            </p>
          )}
        </fieldset>
      )}
    </details>
  );
}
