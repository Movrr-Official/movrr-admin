import { getPlatformSecurityPolicy } from "@/lib/platformSettings";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { RecoveryRequest } from "./RecoveryRequest";

export default async function ForgotPassword({ searchParams }: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { allowPasswordResetLinks } = await getPlatformSecurityPolicy();
  const { error } = await searchParams;
  return (
    <Card className="border-0 bg-transparent shadow-none">
      <CardHeader className="pb-6 text-center">
        <CardTitle className="text-2xl font-semibold tracking-tight text-movrr-text-heading md:text-3xl">
          Reset your password
        </CardTitle>
        <CardDescription className="text-base text-movrr-text-secondary">
          {allowPasswordResetLinks === false ? "Please contact the MOVRR platform owner to recover access."
            : error === "staff" ? "This page is for MOVRR staff. Riders can request a new link from the MOVRR app."
            : error === "invalid" ? "This link is incomplete. Request a new one below."
            : error === "expired" ? "This link has expired or was already used. Request a fresh link."
            : "Enter your MOVRR Admin email to get a one-time reset link."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {allowPasswordResetLinks !== false && <RecoveryRequest />}
        <Link href="/auth/signin" className="block text-center text-sm font-medium underline underline-offset-4">Back to sign in</Link>
      </CardContent>
    </Card>
  );
}
