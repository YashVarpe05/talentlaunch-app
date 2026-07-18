import { SignIn } from "@clerk/nextjs";
import type { Metadata } from "next";

import { AUTH_APPEARANCE, AuthFormSkeleton, AuthShell } from "@/components/auth/auth-shell";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to your secure Talent Launch career workspace.",
};

export default function SignInPage() {
  return (
    <AuthShell mode="sign-in">
      <SignIn appearance={AUTH_APPEARANCE} fallback={<AuthFormSkeleton />} />
    </AuthShell>
  );
}
