import { expect, it } from "vitest";
import { authentication, renderAuthentication, renderDashboardPasswordChanged } from "@/emails/authentication";

for (const key of Object.keys(authentication) as Array<keyof typeof authentication>) {
  it("preserves MOVRR branding and required authentication fields for " + key, async () => {
    const { subject, html } = await renderAuthentication(key);
    expect(subject).toContain("MOVRR");
    expect(html).toContain("https://movrr.nl/logo/icon-no-bg-white.png");
    expect(html).toContain("Movement that earns.");
    expect(html).toContain("prefers-color-scheme");
    expect(html).not.toMatch(/PLACEHOLDER|\.RedirectTo|\.Data/);
    const link = ["confirm-sign-up", "invite-user", "magic-link-or-otp", "change-email-address"].includes(key);
    expect(html.match(/{{ .ConfirmationURL }}/g) ?? []).toHaveLength(link ? 3 : 0);
    expect(html.match(/{{ .Token }}/g) ?? []).toHaveLength(key === "reauthentication" ? 1 : 0);
    if (link) expect(html).toContain('href="{{ .ConfirmationURL }}"');
    if (key === "change-email-address") expect(html).toContain("{{ .NewEmail }}");
    if (key.startsWith("mfa-")) expect(html).toContain("{{ .FactorType }}");
    if (key.startsWith("sign-in-")) expect(html).toContain("{{ .Provider }}");
  });
}

it("does not leave Supabase variables in dashboard mail", async () => {
  const { html, text } = await renderDashboardPasswordChanged();
  expect(html + text).not.toContain("{{");
  expect(html).toContain("hello@movrr.nl");
  expect(text).toContain("hello@movrr.nl");
});
