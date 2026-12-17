import { render } from "@react-email/render";
import { BaseEmail, Paragraph } from "./_components/base-email";

const support = "If you didn’t make this change, contact us straight away at hello@movrr.nl.";
const ignore = "If you didn’t request this, you can ignore this email.";
const changed = "If this wasn’t you, reset your password immediately and contact us at hello@movrr.nl.";

type Message = {
  subject: string;
  title: string;
  intro: string;
  action?: string;
  code?: boolean;
  advice: string;
};

export const authentication = {
  "confirm-sign-up": {
    subject: "Confirm your MOVRR email address", title: "Welcome to MOVRR",
    intro: "Confirm your email address to finish setting up your account.",
    action: "Confirm email address", advice: "If you didn’t create a MOVRR account, you can ignore this email.",
  },
  "invite-user": {
    subject: "You’re invited to MOVRR", title: "Join MOVRR",
    intro: "You’ve been invited to set up a MOVRR account.",
    action: "Accept invitation", advice: "Only accept this invitation if you were expecting it.",
  },
  "magic-link-or-otp": {
    subject: "Your MOVRR sign-in link", title: "Sign in to MOVRR",
    intro: "Use this link to sign in to your account.",
    action: "Sign in", advice: "Keep this link private. " + ignore,
  },
  "change-email-address": {
    subject: "Confirm your new MOVRR email address", title: "Confirm your email change",
    intro: "You asked to change your MOVRR email address from {{ .Email }} to {{ .NewEmail }}.",
    action: "Confirm change", advice: "If you didn’t request this, don’t confirm the change. Contact us at hello@movrr.nl.",
  },
  reauthentication: {
    subject: "Your MOVRR verification code", title: "Confirm it’s you",
    intro: "Enter this code in MOVRR to continue.", code: true,
    advice: "Never share this code with anyone, including the MOVRR team. " + ignore,
  },
  "password-changed": {
    subject: "Your MOVRR password was changed", title: "Password changed",
    intro: "The password for your MOVRR account ({{ .Email }}) has changed.", advice: changed,
  },
  "email-address-changed": {
    subject: "Your MOVRR email address changed", title: "Email address changed",
    intro: "Your MOVRR email address changed from {{ .OldEmail }} to {{ .Email }}.", advice: support,
  },
  "phone-number-changed": {
    subject: "Your MOVRR phone number changed", title: "Phone number changed",
    intro: "The phone number for {{ .Email }} changed from {{ .OldPhone }} to {{ .Phone }}.", advice: support,
  },
  "sign-in-method-linked": {
    subject: "A new way to sign in to MOVRR", title: "Sign-in method added",
    intro: "You can now use {{ .Provider }} to sign in to MOVRR with {{ .Email }}.", advice: support,
  },
  "sign-in-method-removed": {
    subject: "A MOVRR sign-in method was removed", title: "Sign-in method removed",
    intro: "You can no longer use {{ .Provider }} to sign in to MOVRR with {{ .Email }}.", advice: support,
  },
  "mfa-method-added": {
    subject: "A MOVRR verification method was added", title: "Verification method added",
    intro: "You added {{ .FactorType }} as a second verification step for {{ .Email }}.", advice: support,
  },
  "mfa-method-removed": {
    subject: "A MOVRR verification method was removed", title: "Verification method removed",
    intro: "You removed {{ .FactorType }} as a second verification step for {{ .Email }}.", advice: support,
  },
} satisfies Record<string, Message>;

async function renderMessage({ subject, title, intro, action, code, advice }: Message) {
  const marker = "https://movrr.nl/CONFIRMATION_PLACEHOLDER";
  const html = await render(
    <BaseEmail previewText={subject} title={title} intro={intro}
      actionLabel={action} actionUrl={action ? marker : undefined}
      footerNote="You’re receiving this email about your MOVRR account.">
      {code && <Paragraph><strong style={{ fontSize: 24, letterSpacing: 3 }}>{"{{ .Token }}"}</strong></Paragraph>}
      <Paragraph>{advice}</Paragraph>
    </BaseEmail>,
  );
  return { subject, html: html.replaceAll(marker, "{{ .ConfirmationURL }}") };
}

export function renderAuthentication(key: keyof typeof authentication) {
  return renderMessage(authentication[key]);
}

export async function renderDashboardPasswordChanged() {
  const message = { ...authentication["password-changed"], intro: "Your MOVRR password has changed." };
  return { ...await renderMessage(message), text: message.intro + "\n\n" + message.advice };
}
