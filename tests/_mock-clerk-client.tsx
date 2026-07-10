"use client";

import React from "react";

export function ClerkProvider({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

export function useAuth() {
  return {
    getToken: async () => "playwright-session-token",
    isLoaded: true,
    isSignedIn: true,
  };
}

export function SignInButton() {
  const handler = () => {
    document.cookie = "mock_user=test_playwright_user; path=/";
    window.location.href = "/dashboard";
  };

  return (
    <button onClick={handler} className="rounded-full px-4 py-2 text-foreground/70 hover:text-foreground">
      Sign in
    </button>
  );
}

export function SignUpButton() {
  const handler = () => {
    document.cookie = "mock_user=test_playwright_user; path=/";
    window.location.href = "/dashboard";
  };

  return (
    <button onClick={handler} className="rounded-full bg-brand px-6 py-3 font-medium text-white hover:bg-brand/90">
      Create your account
    </button>
  );
}

export function UserButton() {
  const handleSignOut = () => {
    document.cookie = "mock_user=; path=/; expires=Thu, 01 Jan 1970 00:00:01 GMT";
    window.location.href = "/";
  };

  return (
    <div className="flex items-center gap-3">
      <span className="text-xs text-foreground/60 font-medium">Playwright Tester</span>
      <button
        onClick={handleSignOut}
        className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-foreground/80 hover:bg-white/10 hover:text-white transition-colors"
      >
        Sign out
      </button>
    </div>
  );
}

export function UserProfile() {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.01] p-6 text-sm">
      <p className="font-semibold text-foreground/80">Mock Clerk Settings Control</p>
      <p className="mt-1 text-foreground/50">Clerk self-service profile settings are stubbed out during integration testing.</p>
    </div>
  );
}

export function SignIn() {
  return <SignInButton />;
}

export function SignUp() {
  return <SignUpButton />;
}
