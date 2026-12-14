"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  listEvents,
  saveEvent,
  guests,
  removeGuest,
} from "@/app/actions/events";
import { categories, photos, fields, localTime, type Entry } from "./model";

const control =
  "mt-2 block w-full rounded-md border bg-background p-3 font-normal";
export default function Editor() {
  const [rows, setRows] = useState<Entry[]>();
  const [selected, setSelected] = useState<Entry | null>();
  const [people, setPeople] = useState<Awaited<ReturnType<typeof guests>>>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try {
      await fn();
    } catch {
      setMessage(
        "Events unavailable. Check your access and the Events migration, then retry.",
      );
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void run(async () => setRows(await listEvents()));
  }, []);
  const e = selected;
  return (
    <div className="page-canvas space-y-6">
      <Link href="/community-rides" className="text-sm underline">
        Community rides
      </Link>
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-3xl font-semibold tracking-tight">
          Website events
        </h1>
        <Button
          disabled={busy}
          variant={e === undefined ? "default" : "outline"}
          onClick={() => {
            setSelected(e === undefined ? null : undefined);
            setPeople(undefined);
            setMessage("");
          }}
        >
          {e === undefined ? "New event" : "Back to events"}
        </Button>
      </div>
      {e === undefined ? (
        <div className="divide-y rounded-xl border bg-card">
          {rows?.map((row) => (
            <button
              key={row.id}
              disabled={busy}
              onClick={() => {
                setSelected(row);
                setMessage("");
              }}
              className="flex w-full flex-wrap justify-between gap-4 p-5 text-left hover:bg-muted"
            >
              <span className="font-semibold">
                {row.title_en}
                <small className="mt-1 block font-normal">
                  {row.city} · {localTime(row.starts_at).replace("T", " ")}
                </small>
              </span>
              <span className="text-sm">
                {row.city_event_guest[0].count} / {row.capacity} guests ·{" "}
                {row.status}
              </span>
            </button>
          ))}
          {!rows?.length && (
            <p className="p-6">
              {busy
                ? "Loading…"
                : rows
                  ? "Create your first free meetup, ride or workshop."
                  : "No data available."}
            </p>
          )}
        </div>
      ) : (
        <>
          <form
            key={e?.id ?? "new"}
            onSubmit={(ev) => {
              ev.preventDefault();
              const form = new FormData(ev.currentTarget);
              if (
                form.get("status") === "cancelled" &&
                !confirm(
                  "Cancel permanently? Notify guests directly. No automatic email is sent.",
                )
              )
                return;
              void run(async () => {
                const result = await saveEvent(form, e?.id, e?.version);
                if (result) {
                  setMessage(result);
                  return;
                }
                setSelected(undefined);
                setPeople(undefined);
                setRows(await listEvents());
                setMessage("Event saved.");
              });
            }}
          >
            <fieldset
              disabled={busy || e?.status === "cancelled"}
              className="grid gap-5 rounded-xl border bg-card p-6 text-sm font-medium md:grid-cols-2"
            >
              <p className="md:col-span-2">
                Free events · Amsterdam time. Include pace, distance, access and
                what to bring in both descriptions. Tell guests directly about
                changes.
              </p>
              {Object.entries(fields).map(([key, label]) => (
                <label key={key}>
                  {label}
                  {key.startsWith("description") ? (
                    <textarea
                      className={control}
                      required
                      rows={7}
                      name={key}
                      maxLength={4000}
                      defaultValue={e?.[key as keyof typeof fields]}
                    />
                  ) : (
                    <input
                      className={control}
                      required
                      name={key}
                      maxLength={key === "meeting" ? 240 : 110}
                      defaultValue={e?.[key as keyof typeof fields]}
                    />
                  )}
                </label>
              ))}
              <label>
                URL after /events/ (permanent)
                <input
                  className={control}
                  required
                  name="slug"
                  readOnly={!!e}
                  defaultValue={e?.slug}
                  maxLength={90}
                  pattern="[a-z0-9]+(-[a-z0-9]+)*"
                  placeholder="coffee-ride-utrecht"
                />
              </label>
              <label>
                Capacity
                <input
                  className={control}
                  required
                  name="capacity"
                  type="number"
                  min={Math.max(1, e?.city_event_guest[0].count ?? 0)}
                  max={500}
                  defaultValue={e?.capacity ?? 20}
                />
              </label>
              {(["starts_at", "ends_at"] as const).map((key) => (
                <label key={key}>
                  {key === "starts_at" ? "Start" : "End"}
                  <input
                    name={key}
                    required
                    type="datetime-local"
                    className={control}
                    defaultValue={e ? localTime(e[key]) : undefined}
                  />
                </label>
              ))}
              <label>
                Type
                <select
                  className={control}
                  name="category"
                  defaultValue={e?.category}
                >
                  {Object.entries(categories).map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Photography
                <select
                  className={control}
                  name="photo"
                  defaultValue={e?.photo}
                >
                  {Object.entries(photos).map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Visibility
                <select
                  name="status"
                  className={control}
                  defaultValue={e?.status ?? "draft"}
                >
                  <option value="draft">Draft</option>
                  <option value="published">Published</option>
                  {e && (
                    <option value="cancelled">Cancelled (permanent)</option>
                  )}
                </select>
              </label>
              <Button className="self-end" type="submit">
                Save event
              </Button>
            </fieldset>
          </form>
          {e && (
            <section className="space-y-4 rounded-xl border p-6">
              <Button
                variant="outline"
                disabled={busy}
                onClick={() =>
                  void run(async () => setPeople(await guests(e.id)))
                }
              >
                View guests ({e.city_event_guest[0].count})
              </Button>
              {people?.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-3 break-all text-sm"
                >
                  {p.name} · {p.email}
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      if (confirm("Remove this booking and release the place?"))
                        void run(async () => {
                          await removeGuest(e.id, p.id);
                          setPeople(await guests(e.id));
                          const fresh = await listEvents();
                          setRows(fresh);
                          const current = fresh.find((r) => r.id === e.id);
                          if (current)
                            setSelected({
                              ...e,
                              city_event_guest: current.city_event_guest,
                            });
                        });
                    }}
                  >
                    Remove
                  </Button>
                </div>
              ))}
            </section>
          )}
        </>
      )}
      <p role="status">{message}</p>
    </div>
  );
}
