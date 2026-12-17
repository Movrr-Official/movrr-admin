import AuthWrapper from "@/components/auth/AuthWrapper";
import WaitlistManagement from "../waitlist/WaitlistManagement";

export default function AudiencePage() {
  return (
    <AuthWrapper capability="waitlist.manage">
      <WaitlistManagement />
    </AuthWrapper>
  );
}
