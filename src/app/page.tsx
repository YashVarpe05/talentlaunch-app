import Link from "next/link";
import type { ReactNode } from "react";
import { auth } from "@clerk/nextjs/server";
import { SignInButton, SignUpButton } from "@clerk/nextjs";
import { ArrowRight, Check, Code2, Contact, FileCheck2 } from "lucide-react";
import { Logo } from "@/components/logo";
import { PoweredByDorkLab } from "@/components/powered-by-dorklab";
import { buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { choosePlanPrice, formatPlanMoney, listSubscriptionPlans } from "@/lib/pricing";
import { isLocalPlaywrightRuntime } from "@/lib/runtime-mode";

function TestAuthButton({
  children,
  className,
}: {
  children: ReactNode;
  className: string;
}) {
  return (
    <form action="/api/test-auth/sign-in" method="post">
      <button type="submit" className={className}>
        {children}
      </button>
    </form>
  );
}

function SignInCta({
  children,
  className,
}: {
  children: ReactNode;
  className: string;
}) {
  if (isLocalPlaywrightRuntime()) {
    return <TestAuthButton className={className}>{children}</TestAuthButton>;
  }
  return (
    <SignInButton mode="modal">
      <button className={className}>{children}</button>
    </SignInButton>
  );
}

function SignUpCta({
  children,
  className,
}: {
  children: ReactNode;
  className: string;
}) {
  if (isLocalPlaywrightRuntime()) {
    return <TestAuthButton className={className}>{children}</TestAuthButton>;
  }
  return (
    <SignUpButton mode="modal">
      <button className={className}>{children}</button>
    </SignUpButton>
  );
}

export default async function Home() {
  const [{ userId }, configuredPlans] = await Promise.all([auth(), listSubscriptionPlans()]);
  const signedIn = Boolean(userId);
  const pricingPlans = configuredPlans.filter((plan) => plan.id !== "free");

  return (
    <main className="flex min-h-screen flex-col">
      {/* ─── Header ─── */}
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-6 py-5">
        <Logo />
        <div className="flex items-center gap-3 text-sm">
          {signedIn ? (
            <Link
              href="/dashboard"
              className={buttonStyles({ variant: "primary" })}
            >
              Go to dashboard
            </Link>
          ) : (
            <>
              <SignInCta className={buttonStyles({ variant: "ghost" })}>
                Sign in
              </SignInCta>
              <SignUpCta className={buttonStyles({ variant: "primary" })}>
                Get started
              </SignUpCta>
            </>
          )}
        </div>
      </header>

      {/* ─── Hero ─── */}
      <section
        id="main-content"
        className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center px-6 text-center"
      >
        <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 font-mono text-xs text-brand-light">
          Talent Launch · App
        </span>
        <h1 className="mt-6 text-4xl font-semibold tracking-tight md:text-5xl">
          Your profile, recruiter-ready.
        </h1>
        <p className="mt-5 max-w-md text-foreground/60">
          Optimize your resume, LinkedIn and GitHub against any job description —
          all in one place.
        </p>
        <div className="mt-8">
          {signedIn ? (
            <Link
              href="/dashboard"
              className={buttonStyles({ variant: "primary", size: "lg" })}
            >
              Open dashboard
            </Link>
          ) : (
            <SignUpCta className={buttonStyles({ variant: "primary", size: "lg" })}>
              Create your account
            </SignUpCta>
          )}
        </div>
      </section>

      {/* ─── Features ─── */}
      <section className="mx-auto w-full max-w-5xl px-6 py-20">
        <h2 className="text-center text-2xl font-semibold tracking-tight md:text-3xl">
          Everything you need to land the interview
        </h2>
        <p className="mx-auto mt-3 max-w-lg text-center text-sm text-foreground/55">
          Three pillars, one dashboard. Each feature is designed to close the gap between your profile and the job you want.
        </p>

        <div className="mt-12 grid gap-6 sm:grid-cols-3">
          {[
            {
              icon: FileCheck2,
              title: "Resume ATS Match",
              desc: "Upload your resume and a JD. Get an instant ATS score, keyword gaps, and AI-powered STAR rewrites — then export an ATS-safe DOCX.",
            },
            {
              icon: Contact,
              title: "LinkedIn Optimization",
              desc: "Upload your resume with a visible LinkedIn URL and target role. Get a role-fit score and a prioritized checklist to boost discoverability.",
            },
            {
              icon: Code2,
              title: "GitHub Portfolio",
              desc: "Audit your GitHub for free. Then push recruiter-ready projects with auto-generated READMEs — real code, one commit.",
            },
          ].map((f) => (
            <Card
              key={f.title}
              className="p-6 transition-colors hover:border-brand/30 hover:bg-surface-raised"
            >
              <f.icon className="h-5 w-5 text-brand-light" aria-hidden="true" />
              <h3 className="mt-3 font-semibold">{f.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-foreground/55">{f.desc}</p>
            </Card>
          ))}
        </div>
      </section>

      {/* ─── How it works ─── */}
      <section className="border-t border-white/[0.06] bg-white/[0.01]">
        <div className="mx-auto w-full max-w-5xl px-6 py-20">
          <h2 className="text-center text-2xl font-semibold tracking-tight md:text-3xl">
            How it works
          </h2>

          <div className="mt-12 grid gap-8 sm:grid-cols-3">
            {[
              {
                step: "01",
                title: "Upload",
                desc: "Drop your resume (PDF/DOCX) and paste the target job description.",
              },
              {
                step: "02",
                title: "Analyze",
                desc: "Get a deterministic ATS score, keyword gap analysis, and a 20+ point resume intelligence report — instantly and free.",
              },
              {
                step: "03",
                title: "Optimize",
                desc: "AI rewrites your bullets with STAR method, fills skill gaps, and generates an ATS-safe download. LinkedIn and GitHub too.",
              },
            ].map((s) => (
              <div key={s.step} className="text-center">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-brand/15 font-mono text-sm font-semibold text-brand-light">
                  {s.step}
                </span>
                <h3 className="mt-4 font-semibold">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-foreground/55">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ─── Pricing preview ─── */}
      <section className="mx-auto w-full max-w-5xl px-6 py-20">
        <h2 className="text-center text-2xl font-semibold tracking-tight md:text-3xl">
          Clear pricing, configured in one place
        </h2>
        <p className="mx-auto mt-3 max-w-md text-center text-sm text-foreground/55">
          Compare current plans and choose the available billing period that fits you.
        </p>

        <div className="mt-12 grid gap-6 sm:grid-cols-3">
          {pricingPlans.map((plan) => {
            const price = choosePlanPrice(plan);
            return (
            <Card
              key={plan.id}
              className={`p-6 transition-colors ${
                plan.id === "full_package"
                  ? "border-brand/40 bg-brand/[0.06]"
                  : ""
              }`}
            >
              <h3 className="font-semibold">{plan.name}</h3>
              <p className="mt-1 text-2xl font-bold tracking-tight">
                {price ? formatPlanMoney(price.amount, price.currency) : "Contact us"}
              </p>
              <p className="mt-2 text-sm text-foreground/55">{plan.description}</p>
              <ul className="mt-4 space-y-2">
                {plan.benefits.map((perk) => (
                  <li key={perk} className="flex items-start gap-2 text-sm text-foreground/70">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-success-light" aria-hidden="true" />
                    {perk}
                  </li>
                ))}
              </ul>
            </Card>
          )})}
        </div>

        <div className="mt-10 text-center">
          {signedIn ? (
            <Link
              href="/dashboard/billing"
              className={buttonStyles({ variant: "primary", size: "lg" })}
            >
              View plans <ArrowRight className="h-4 w-4" />
            </Link>
          ) : (
            <SignUpCta className={buttonStyles({ variant: "primary", size: "lg" })}>
              Get started free
            </SignUpCta>
          )}
        </div>
      </section>

      {/* ─── Footer ─── */}
      <footer className="border-t border-white/[0.06] bg-white/[0.01]">
        <div className="mx-auto flex w-full max-w-5xl flex-col items-center gap-4 px-6 py-8 sm:flex-row sm:justify-between">
          <div className="flex items-center gap-4">
            <Logo />
            <span className="text-xs text-foreground/40">
              © {new Date().getFullYear()} Talent Launch
            </span>
          </div>
          <PoweredByDorkLab align="center" />
        </div>
      </footer>
    </main>
  );
}
