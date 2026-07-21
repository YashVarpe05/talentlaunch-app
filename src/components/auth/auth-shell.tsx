import { ArrowLeft, Check, ShieldCheck } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { Logo } from "@/components/logo";
import { Skeleton } from "@/components/ui/feedback";

export const AUTH_APPEARANCE = {
  variables: {
    colorPrimary: "#5b9be6",
    colorBackground: "#0b0f18",
    colorForeground: "#eef3f9",
    colorMuted: "#121927",
    colorMutedForeground: "#a8b0bf",
    colorNeutral: "#66748c",
    colorDanger: "#ef4444",
    colorSuccess: "#10b981",
    borderRadius: "0.5rem",
    fontFamily: "var(--font-inter), system-ui, sans-serif",
  },
  elements: {
    rootBox: "w-full",
    cardBox: "w-full max-w-none shadow-none",
    card: "w-full max-w-none rounded-lg border border-ui bg-surface shadow-none",
    header: "px-6 pt-6 text-left",
    headerTitle: "font-brand text-xl font-semibold text-foreground",
    headerSubtitle: "mt-1 text-sm leading-6 text-muted",
    main: "gap-4 px-6",
    socialButtonsBlockButton: "min-h-11 rounded-lg border-ui bg-surface-raised text-foreground shadow-none transition-colors duration-150 hover:bg-surface-hover motion-reduce:transition-none",
    socialButtonsBlockButtonText: "text-sm font-medium text-foreground",
    dividerLine: "bg-ui",
    dividerText: "text-xs text-subtle",
    formFieldLabel: "text-sm font-medium text-foreground",
    formFieldInput: "min-h-11 rounded-lg border-ui bg-control text-foreground shadow-none focus:border-brand focus:ring-2 focus:ring-brand/25",
    formFieldErrorText: "text-xs text-danger-light",
    formButtonPrimary: "min-h-11 rounded-lg border border-brand/80 bg-brand text-sm font-medium text-white shadow-none transition-colors duration-150 hover:bg-brand-strong motion-reduce:transition-none",
    identityPreview: "rounded-lg border border-ui bg-surface-raised",
    identityPreviewText: "text-sm text-foreground",
    alert: "rounded-lg border border-danger/25 bg-danger/5 text-danger-light",
    footer: "px-6 pb-6",
    footerActionText: "text-sm text-muted",
    footerActionLink: "text-sm font-medium text-brand-light hover:text-foreground",
  },
} as const;

const COPY = {
  "sign-in": {
    label: "Secure career workspace",
    heading: "Return to the work that moves your application forward.",
    description: "Continue from your saved career evidence, tailored applications, and reviewable recommendations.",
    mobileDescription: "Sign in to continue from your saved career workspace.",
  },
  "sign-up": {
    label: "Candidate-owned workspace",
    heading: "Build an application that is grounded in your real evidence.",
    description: "Create one secure workspace for your Base Resume, job context, and every change you choose to approve.",
    mobileDescription: "Create your secure Talent Launch career workspace.",
  },
} as const;

const PRINCIPLES = [
  "Evidence comes before claims",
  "You approve every meaningful change",
  "Your Base Resume remains protected",
] as const;

export function AuthShell({ mode, children }: { mode: keyof typeof COPY; children: ReactNode }) {
  const copy = COPY[mode];

  return (
    <main id="main-content" className="relative min-h-dvh bg-background" data-testid="auth-shell" data-mode={mode}>
      <div className="app-aurora" aria-hidden="true" />
      <div className="relative z-10 mx-auto grid min-h-dvh w-full max-w-[1600px] lg:grid-cols-[minmax(0,1.05fr)_minmax(430px,0.95fr)]">
        <section
          className="hidden min-h-dvh flex-col justify-between border-r border-ui bg-surface/70 px-10 py-8 backdrop-blur-sm lg:flex xl:px-16 xl:py-10"
          aria-labelledby="auth-context-heading"
          data-testid="auth-brand-panel"
        >
          <Logo variant="signal" />

          <div className="max-w-2xl py-10 xl:py-14">
            <p className="flex items-center gap-2 font-mono text-xs text-brand-light">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              {copy.label}
            </p>
            <h2 id="auth-context-heading" className="text-gradient-brand mt-5 max-w-[17ch] font-brand text-4xl font-semibold leading-tight text-balance xl:text-5xl">
              {copy.heading}
            </h2>
            <p className="mt-5 max-w-xl text-base leading-7 text-muted text-pretty">
              {copy.description}
            </p>

            <ul className="mt-9 border-y border-ui" aria-label="Talent Launch trust principles">
              {PRINCIPLES.map((principle) => (
                <li key={principle} className="flex min-h-12 items-center gap-3 border-b border-ui py-3 text-sm text-foreground last:border-b-0">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-brand/25 bg-brand/10 text-brand-light" aria-hidden="true">
                    <Check className="h-3.5 w-3.5" />
                  </span>
                  {principle}
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ui pt-5 text-xs text-subtle">
            <span>Candidate-owned career evidence</span>
            <span>Private by default</span>
          </div>
        </section>

        <section className="flex min-h-dvh min-w-0 flex-col px-5 py-5 sm:px-8 sm:py-7 lg:px-12" aria-label="Talent Launch account access">
          <header className="mx-auto flex w-full max-w-md items-center justify-between gap-4">
            <div className="lg:hidden">
              <Logo variant="signal" />
            </div>
            <Link
              href="/"
              className="ml-auto inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm text-muted transition-colors duration-150 hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/55 motion-reduce:transition-none"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back home
            </Link>
          </header>

          <div className="flex flex-1 items-start justify-center pb-7 pt-12 sm:items-center sm:py-10">
            <div className="w-full max-w-md">
              <div className="mb-5 lg:hidden">
                <p className="text-sm font-medium text-brand-light">{copy.label}</p>
                <p className="mt-1 text-sm leading-6 text-muted">{copy.mobileDescription}</p>
              </div>
              {children}
              <p className="mx-auto mt-5 max-w-sm text-center text-xs leading-5 text-subtle">
                Talent Launch provides decision support, not hiring guarantees.
              </p>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}

export function AuthFormSkeleton() {
  return (
    <div className="w-full rounded-lg border border-ui bg-surface p-6" role="status" aria-busy="true" aria-label="Loading secure account form">
      <Skeleton className="h-6 w-40" />
      <Skeleton className="mt-3 h-4 w-64 max-w-full" />
      <Skeleton className="mt-7 h-11 w-full" />
      <div className="my-5 flex items-center gap-3">
        <span className="h-px flex-1 bg-ui" />
        <Skeleton className="h-3 w-12" />
        <span className="h-px flex-1 bg-ui" />
      </div>
      <Skeleton className="h-4 w-24" />
      <Skeleton className="mt-2 h-11 w-full" />
      <Skeleton className="mt-5 h-11 w-full" />
    </div>
  );
}
