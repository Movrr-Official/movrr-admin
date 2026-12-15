import { it, expect } from "vitest";
import { renderSupabaseRecovery } from "@/emails/supabase-recovery";

it("renders the MOVRR reset template for Supabase without preview values", async () => {
  const html = await renderSupabaseRecovery();
  expect(html).toContain("https://movrr.nl/logo/icon-no-bg-white.png");
  expect(html).not.toMatch(/PLACEHOLDER|Ada|ConfirmationURL/);
  expect(html.match(/{{ .TokenHash }}/g)).toHaveLength(3);
  expect(html).toContain('if eq .RedirectTo "https://admin.movrr.nl/auth/confirm"');
});
