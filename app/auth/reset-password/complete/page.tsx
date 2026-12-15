import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata = { robots: { index: false, follow: false } };

export default function PasswordUpdated() {
  return (
    <Card className="border-0 bg-transparent text-center shadow-none">
      <CardHeader>
        <CardTitle className="text-2xl font-semibold tracking-tight">Password updated</CardTitle>
        <CardDescription className="text-base">
          Sign in to MOVRR Admin with your new password.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button asChild className="w-full">
          <Link href="/auth/signin">Go to sign in</Link>
        </Button>
      </CardContent>
    </Card>
  );
}
