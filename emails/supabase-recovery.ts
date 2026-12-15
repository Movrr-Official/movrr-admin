import { render } from "@react-email/render";
import PasswordResetEmail from "./password-reset";

// Supabase renders these Go template variables on delivery. Restrict the
// destination to the two trusted hosts, even for requests from older apps.
export async function renderSupabaseRecovery() {
  const marker = "https://app.movrr.nl/auth/confirm?token_hash=RECOVERY_PLACEHOLDER";
  const html = await render(PasswordResetEmail({ name: "", accountLabel: "MOVRR", resetUrl: marker }));
  const target = '{{ if eq .RedirectTo "https://admin.movrr.nl/auth/confirm" }}admin{{ else }}app{{ end }}';
  return html.replaceAll(marker, `https://${target}.movrr.nl/auth/confirm?token_hash={{ .TokenHash }}&amp;type=recovery`);
}
