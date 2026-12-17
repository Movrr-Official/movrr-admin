import AuthWrapper from "@/components/auth/AuthWrapper";
import Inbox from "./Inbox";

export default function Page() {
  return (
    <AuthWrapper capability="feedback.manage">
      <Inbox />
    </AuthWrapper>
  );
}
