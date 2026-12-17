// Run from Admin with the local esbuild binary, --bundle --platform=node
// --packages=external --outfile=.tmp/auth-mail/render.cjs, then run that file.
// Copy templates.ts to movrr-app/lib/email. No credentials or network needed.
import { mkdirSync, writeFileSync } from "node:fs";
import { authentication, renderAuthentication, renderDashboardPasswordChanged } from "../emails/authentication";
import { renderSupabaseRecovery } from "../emails/supabase-recovery";

async function main() {
  const dir = ".tmp/auth-mail";
  mkdirSync(dir, { recursive: true });
  for (const key of Object.keys(authentication) as Array<keyof typeof authentication>) {
    const { html, subject } = await renderAuthentication(key);
    writeFileSync(dir + "/" + key + ".html", html);
    console.log(key, subject);
  }
  writeFileSync(dir + "/reset-password.html", await renderSupabaseRecovery());
  const message = await renderDashboardPasswordChanged();
  writeFileSync(dir + "/templates.ts",
    "// Generated from movrr-admin/scripts/render-auth-emails.ts. Edit the source in Admin.\n" +
    "export function passwordChangedEmail() {\n  return " + JSON.stringify(message, null, 2).replaceAll("\n", "\n  ") + ";\n}\n");
}
void main();
