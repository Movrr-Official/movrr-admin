"use client";

import { useState, type FormEvent } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase-client";
import { NEXT_PUBLIC_APP_URL } from "@/lib/env";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function RecoveryRequest() {
  const [state, setState] = useState<"idle" | "sending" | "sent" | "retry">("idle");
  async function request(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state === "sending") return;
    const email = String(new FormData(event.currentTarget).get("email")).trim().toLowerCase();
    setState("sending");
    try {
      // Use Supabase's public, rate-limited endpoint directly from the visitor's browser.
      const { error } = await createSupabaseBrowserClient().auth.resetPasswordForEmail(email, {
        redirectTo: new URL("/auth/confirm", NEXT_PUBLIC_APP_URL).href,
      });
      setState(error && (!error.status || error.status >= 500 || error.status === 429) ? "retry" : "sent");
    } catch {
      setState("retry");
    }
  }

  if (state === "sent") return (
    <p role="status" className="text-center text-sm">
      If an account exists, check your inbox and spam folder. Open the newest link and select Continue to choose a new password.
    </p>
  );
  return (
    <form method="post" onSubmit={request} className="space-y-4">
      <div className="space-y-2">
        <label htmlFor="email" className="text-sm font-medium">Email address</label>
        <Input id="email" name="email" type="email" autoComplete="email" required maxLength={254} />
      </div>
      {state === "retry" && <p role="alert">We couldn’t send a link. Please wait a minute and try again.</p>}
      <Button className="w-full" type="submit" disabled={state === "sending"}>
        {state === "sending" ? "Sending…" : "Send reset link"}
      </Button>
    </form>
  );
}
