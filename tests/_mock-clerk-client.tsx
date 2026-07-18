"use client";

import React from "react";

function completeMockAuthentication() {
  document.cookie = "mock_user=test_playwright_user; path=/";
  window.location.href = "/dashboard";
}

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
  return (
    <button onClick={completeMockAuthentication} className="min-h-11 rounded-lg px-4 text-sm font-medium text-muted hover:bg-surface-hover hover:text-foreground">
      Sign in
    </button>
  );
}

export function SignUpButton() {
  return (
    <button onClick={completeMockAuthentication} className="min-h-11 rounded-lg border border-brand/80 bg-brand px-5 text-sm font-medium text-white hover:bg-brand-strong">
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
      <span className="text-xs font-medium text-muted">Playwright Tester</span>
      <button
        onClick={handleSignOut}
        className="min-h-9 rounded-lg border border-ui bg-surface-raised px-3 text-xs text-muted transition-colors hover:bg-surface-hover hover:text-foreground"
      >
        Sign out
      </button>
    </div>
  );
}

export function UserProfile() {
  return (
    <div className="p-6 text-sm">
      <p className="font-semibold text-foreground">Mock Clerk Settings Control</p>
      <p className="mt-1 text-muted">Clerk self-service profile settings are stubbed out during integration testing.</p>
    </div>
  );
}

function MockAuthCard({ mode }: { mode: "sign-in" | "sign-up" }) {
  const signingIn = mode === "sign-in";
  return (
    <div className="w-full rounded-lg border border-ui bg-surface p-6" data-testid="clerk-auth-mock">
      <h1 className="font-brand text-xl font-semibold text-foreground">
        {signingIn ? "Welcome back" : "Create your account"}
      </h1>
      <p className="mt-2 text-sm leading-6 text-muted">
        {signingIn ? "Sign in to continue to Talent Launch." : "Create an account to start your Talent Launch workspace."}
      </p>
      <button
        onClick={completeMockAuthentication}
        className="mt-6 min-h-11 w-full rounded-lg border border-brand/80 bg-brand px-5 text-sm font-medium text-white transition-colors hover:bg-brand-strong focus-visible:ring-2 focus-visible:ring-brand/55"
      >
        {signingIn ? "Sign in" : "Create your account"}
      </button>
      <p className="mt-4 text-center text-xs text-subtle">Secure authentication control</p>
    </div>
  );
}

export function SignIn() {
  return <MockAuthCard mode="sign-in" />;
}

export function SignUp() {
  return <MockAuthCard mode="sign-up" />;
}
