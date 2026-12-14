import AuthWrapper from "@/components/auth/AuthWrapper";
import Editor from "./Editor";
export default function Page() {
  return (
    <AuthWrapper capability="community.manage">
      <Editor />
    </AuthWrapper>
  );
}
