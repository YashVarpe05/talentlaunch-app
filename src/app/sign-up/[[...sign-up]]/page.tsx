import { SignUp } from "@clerk/nextjs";
import type { Metadata } from "next";

import { AUTH_APPEARANCE, AuthFormSkeleton, AuthShell } from "@/components/auth/auth-shell";

export const metadata: Metadata = {
  title: "Create account",
  description: "Create your secure Talent Launch career workspace.",
};

export default function SignUpPage() {
  return (
    <AuthShell mode="sign-up">
      <SignUp appearance={AUTH_APPEARANCE} fallback={<AuthFormSkeleton />} />
    </AuthShell>
  );
}
