import Link from "next/link";
import type { ReactNode } from "react";
import { auth } from "@clerk/nextjs/server";
import { SignInButton, SignUpButton } from "@clerk/nextjs";
import { Logo } from "@/components/logo";
import { PoweredByDorkLab } from "@/components/powered-by-dorklab";
import { choosePlanPrice, formatPlanMoney, listSubscriptionPlans } from "@/lib/pricing";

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
  if (process.env.PLAYWRIGHT_TEST === "true") {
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
  if (process.env.PLAYWRIGHT_TEST === "true") {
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
              className="rounded-full bg-white px-4 py-2 font-medium text-black hover:bg-white/90"
            >
              Go to dashboard
            </Link>
          ) : (
            <>
              <SignInCta className="rounded-full px-4 py-2 text-foreground/70 hover:text-foreground">
                Sign in
              </SignInCta>
              <SignUpCta className="rounded-full bg-white px-4 py-2 font-medium text-black hover:bg-white/90">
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
              className="rounded-full bg-brand px-6 py-3 font-medium text-white hover:bg-brand/90"
            >
              Open dashboard
            </Link>
          ) : (
            <SignUpCta className="rounded-full bg-brand px-6 py-3 font-medium text-white hover:bg-brand/90">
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
              icon: "📄",
              title: "Resume ATS Match",
              desc: "Upload your resume and a JD. Get an instant ATS score, keyword gaps, and AI-powered STAR rewrites — then export an ATS-safe DOCX.",
            },
            {
              icon: "💼",
              title: "LinkedIn Optimization",
              desc: "Upload your resume with a visible LinkedIn URL and target role. Get a role-fit score and a prioritized checklist to boost discoverability.",
            },
            {
              icon: "🐙",
              title: "GitHub Portfolio",
              desc: "Audit your GitHub for free. Then push recruiter-ready projects with auto-generated READMEs — real code, one commit.",
            },
          ].map((f) => (
            <div
              key={f.title}
              className="rounded-2xl border border-white/10 bg-white/[0.02] p-6 transition-colors hover:border-brand/30 hover:bg-white/[0.04]"
            >
              <span className="text-2xl">{f.icon}</span>
              <h3 className="mt-3 font-semibold">{f.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-foreground/55">{f.desc}</p>
            </div>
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
            <div
              key={plan.id}
              className={`rounded-2xl border p-6 transition-colors ${
                plan.id === "full_package"
                  ? "border-brand/40 bg-brand/[0.06]"
                  : "border-white/10 bg-white/[0.02]"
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
                    <span className="mt-0.5 text-emerald-400">✓</span>
                    {perk}
                  </li>
                ))}
              </ul>
            </div>
          )})}
        </div>

        <div className="mt-10 text-center">
          {signedIn ? (
            <Link
              href="/dashboard/billing"
              className="rounded-full bg-brand px-6 py-3 font-medium text-white hover:bg-brand/90"
            >
              View plans →
            </Link>
          ) : (
            <SignUpCta className="rounded-full bg-brand px-6 py-3 font-medium text-white hover:bg-brand/90">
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
