"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  getShopPilot,
  manageShopPilot,
  type PilotOverview,
  type PilotCommand,
} from "@/app/actions/shopPilot";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";

export function ShopPilot({
  version,
  disabled,
}: {
  version: number;
  disabled: boolean;
}) {
  const [data, setData] = useState<PilotOverview>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [rider, setRider] = useState("");
  const [rewardId, setRewardId] = useState("");
  const [expires, setExpires] = useState("");
  const [review, setReview] = useState<{
    command: PilotCommand;
    summary: string;
  }>();
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++generation.current;
    try {
      const result = await getShopPilot();
      if (request !== generation.current) return;
      setData(result.data);
      setError(result.error ?? "");
    } catch {
      if (request === generation.current) {
        setData(undefined);
        setError("Could not load invitations.");
      }
    }
  }, []);
  const reviewing = !!review;
  const staleReview =
    review?.command.action === "invite" &&
    (!disabled || review.command.version !== version);
  useEffect(() => {
    if (reviewing) return;
    void refresh();
    const timer = setInterval(() => void refresh(), 30000);
    return () => {
      ++generation.current;
      clearInterval(timer);
    };
  }, [refresh, reviewing, version]);

  const reward = data?.rewards.find((r) => r.id === rewardId);
  function invite() {
    if (!reward) return;
    const deadline = new Date(expires);
    const duration = deadline.getTime() - Date.now();
    if (!(duration > 0 && duration <= 7 * 86400000)) {
      setError("Choose an expiry within the next seven days.");
      return;
    }
    setError("");
    setReview({
      command: {
        action: "invite",
        id: crypto.randomUUID(),
        rider: rider.trim(),
        reward: reward.id,
        price: reward.points,
        terms: reward.terms,
        version,
        expires: deadline.toISOString(),
        reason: "",
      },
      summary: `${rider.trim()} · ${reward.title} (${reward.sku || reward.id}) · ${reward.points} points · expires ${deadline.toLocaleString()}`,
    });
  }
  async function confirm() {
    if (!review || pending || staleReview) return;
    setPending(true);
    try {
      const result = await manageShopPilot(review.command);
      if (result.error) {
        setError(result.error);
        return;
      }
      setReview(undefined);
      setError("");
      setRider("");
      setRewardId("");
      setExpires("");
    } catch {
      setError(
        "No confirmation received. Check the invitation list before retrying.",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="space-y-3 rounded-xl border p-4 text-sm">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-semibold">Private redemption pilot</h3>
        <Button variant="outline" size="sm" onClick={() => void refresh()}>
          Refresh
        </Button>
      </div>
      <p>
        Each invitation allows one real claim in the app. Changing the shop
        state ends all open invitations.
      </p>
      {!disabled ? (
        <p>Invitations require public redemption to be disabled.</p>
      ) : (
        data &&
        (data.rewards.length ? (
          <div className="grid gap-3 md:grid-cols-2">
            <Label className="grid gap-2">
              Rider ID
              <Input
                value={rider}
                onChange={(e) => setRider(e.target.value)}
                placeholder="Rider UUID"
              />
            </Label>
            <Label className="grid gap-2">
              Approved reward
              <select
                className="h-10 w-full rounded-md border bg-background px-2"
                value={rewardId}
                onChange={(e) => setRewardId(e.target.value)}
              >
                <option value="">Select a reward</option>
                {data.rewards.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title} · {r.sku || r.id} · {r.points} points
                  </option>
                ))}
              </select>
            </Label>
            <Label className="grid gap-2">
              Expires in your local time (within 7 days)
              <Input
                type="datetime-local"
                value={expires}
                onChange={(e) => setExpires(e.target.value)}
              />
            </Label>
            <Button
              className="self-end"
              disabled={!reward || !rider.trim() || !expires}
              onClick={invite}
            >
              Review invitation
            </Button>
          </div>
        ) : (
          <p className="text-muted-foreground">
            No eligible rewards. Publish an approved reward with valid partner
            inventory. Demo codes and unsupported regional rules cannot be used.
          </p>
        ))
      )}
      {data && (
        <ul className="divide-y">
          {data.invitations.map((i) => (
            <li
              key={i.id}
              className="flex flex-wrap items-center justify-between gap-2 py-3"
            >
              <div className="min-w-0 break-words">
                <strong>
                  {i.reward} · {i.status}
                </strong>
                <p>{i.rider}</p>
                <p className="text-muted-foreground">
                  Expiry · {new Date(i.expires).toLocaleString()}
                </p>
              </div>
              {["Invited", "Blocked"].includes(i.status) && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setError("");
                    setReview({
                      command: { action: "revoke", id: i.id, reason: "" },
                      summary: i.rider + " · " + i.reward,
                    });
                  }}
                >
                  Revoke
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!review && error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <Dialog
        open={!!review}
        onOpenChange={(open) => {
          if (!open && !pending) setReview(undefined);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {review?.command.action === "invite"
                ? "Allow one real claim?"
                : "Revoke this invitation?"}
            </DialogTitle>
            <DialogDescription className="break-words">
              {review?.summary}
            </DialogDescription>
          </DialogHeader>
          {review && (
            <Label className="grid gap-2">
              Reason for the audit log
              <Textarea
                disabled={pending}
                maxLength={1000}
                value={review.command.reason}
                onChange={(e) =>
                  setReview({
                    ...review,
                    command: { ...review.command, reason: e.target.value },
                  })
                }
              />
            </Label>
          )}
          {staleReview && (
            <p role="alert" className="text-destructive">
              The shop state changed. Close this review and check the new
              status.
            </p>
          )}
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => setReview(undefined)}
            >
              Cancel
            </Button>
            <Button
              disabled={
                pending || staleReview || !review?.command.reason.trim()
              }
              onClick={confirm}
            >
              {pending ? "Saving…" : "Confirm"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
