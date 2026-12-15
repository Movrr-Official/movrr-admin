import {
  BaseEmail,
  Paragraph,
  SupportingText,
} from "./_components/base-email";

interface PasswordResetEmailProps {
  name: string;
  resetUrl: string;
  locale?: string;
  accountLabel?: string;
}

export default function PasswordResetEmail({
  name = "Ada",
  resetUrl = "https://admin.movrr.nl/reset?token=preview",
  locale = "en-US",
  accountLabel = "MOVRR Admin",
}: PasswordResetEmailProps = { name: "Ada", resetUrl: "https://admin.movrr.nl/reset?token=preview" }) {
  return (
    <BaseEmail
      locale={locale}
      contextLabel={accountLabel}
      previewText={`Use this secure link to reset your ${accountLabel} password.`}
      title={name ? `Reset your password, ${name}` : "Reset your password"}
      intro={`We received a request to reset the password for your ${accountLabel} account.`}
      actionLabel="Reset password"
      actionUrl={resetUrl}
      actionAriaLabel={`Reset your ${accountLabel} password`}
      footerNote={`This is a transactional security email from ${accountLabel}.`}
    >
      <Paragraph>
        Open this one-time link in your browser and choose Continue. After saving
        your new password, return to MOVRR to sign in. The link expires automatically.
      </Paragraph>
      <SupportingText>
        If you did not request this reset, you can safely ignore this email.
      </SupportingText>
    </BaseEmail>
  );
}

PasswordResetEmail.PreviewProps = {
  name: "Ada",
  resetUrl: "https://admin.movrr.nl/reset?token=preview",
} satisfies PasswordResetEmailProps;

export function passwordResetText({ name, resetUrl, accountLabel = "MOVRR Admin" }: PasswordResetEmailProps) {
  return [
    `Reset your ${accountLabel} password${name ? ", " + name : ""}`,
    "",
    `We received a request to reset the password for your ${accountLabel} account.`,
    "",
    `Reset password: ${resetUrl}`,
    "",
    "This link expires according to the current security policy.",
    "If you did not request this reset, you can safely ignore this email.",
  ].join("\n");
}
