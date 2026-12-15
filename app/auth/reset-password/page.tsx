import { redirect } from "next/navigation";
import { canRecoverEmployee, recoveryClient } from "@/lib/password-recovery";
import { ResetPasswordForm } from "./ResetPasswordForm";

export default async function ResetPasswordPage() {
  const client = await recoveryClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user) redirect("/auth/forgot-password?error=expired");
  if (!(await canRecoverEmployee(client, user.id))) redirect("/auth/forgot-password?error=staff");
  return <ResetPasswordForm userId={user.id} />;
}
