import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { auth } from "@clerk/nextjs/server";
import { SignInButton, SignUpButton } from "@clerk/nextjs";
import { Instrument_Serif } from "next/font/google";
import {
  ArrowRight,
  BadgeCheck,
  BriefcaseBusiness,
  Check,
  ChevronDown,
  CircleCheck,
  Code2,
  Contact,
  FileCheck2,
  FileText,
  LockKeyhole,
  SearchCheck,
  ShieldCheck,
  Sparkles,
  Target,
  UserCheck,
} from "lucide-react";
import { Logo } from "@/components/logo";
import {
  AiWorkflowPreview,
  HeroWorkspacePreview,
  ResumeIntelligencePreview,
} from "@/components/marketing/product-scenes";
import { MarketingScrollChoreography } from "@/components/marketing/scroll-choreography";
import { PoweredByDorkLab } from "@/components/powered-by-dorklab";
import { buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  choosePlanPrice,
  formatPlanMoney,
  listPublicSubscriptionPlans,
  type BillingPeriod,
  type SubscriptionPlan,
} from "@/lib/pricing";
import { isLocalPlaywrightRuntime } from "@/lib/runtime-mode";

const instrumentSerif = Instrument_Serif({
  variable: "--font-marketing-serif",
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
});

export const metadata: Metadata = {
  title: "AI career platform for job-ready applications",
  description:
    "TalentLaunch connects your resume, job requirements, and career evidence so you can review grounded improvements and apply with confidence.",
  alternates: { canonical: "/" },
  openGraph: {
    title: "TalentLaunch - Make every application job-ready",
    description:
      "Review your resume, compare it with a job, improve it with evidence, and track every application in one career workspace.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "TalentLaunch - Make every application job-ready",
    description:
      "Upload your resume, paste a job you want, and get exact fixes for your resume, LinkedIn, and GitHub — so more applications reach a real recruiter.",
  },
};

const capabilities = [
  {
    icon: FileCheck2,
    title: "Fix your resume",
    description: "See whether resume-screening software (an ATS) can read it, what proof is missing, how each section reads, and the next fix that matters most.",
  },
  {
    icon: FileText,
    title: "Build one clean resume",
    description: "Edit one protected master resume (your Base Resume), preview the export, and keep job-specific versions separate.",
  },
  {
    icon: SearchCheck,
    title: "Match a real job",
    description: "Compare role requirements with visible and connected evidence, not keyword overlap alone.",
  },
  {
    icon: BriefcaseBusiness,
    title: "Track every application",
    description: "Keep each role, tailored resume, follow-up, interview, and application event in context.",
  },
  {
    icon: Code2,
    title: "Prove it with GitHub",
    description: "Review public repositories and surface project proof that supports your application.",
  },
  {
    icon: Contact,
    title: "Sharpen your LinkedIn",
    description: "Improve user-provided profile content without scraping or silently changing your account.",
  },
  {
    icon: Target,
    title: "Your goal & next step",
    description: "See your current goal, readiness, missing proof, and one clear next action in the same workspace.",
  },
  {
    icon: Sparkles,
    title: "You approve every change",
    description: "Every meaningful suggestion includes the change, reason, evidence, and your approval controls.",
  },
];

const workflow = [
  {
    title: "Add your resume",
    description: "Upload a PDF or DOCX to create your protected starting point. New to this? A CV and a resume mean the same thing here.",
  },
  {
    title: "Understand the evidence",
    description: "TalentLaunch maps skills, experience, projects, and connected proof.",
  },
  {
    title: "Compare with a job",
    description: "See matched requirements, hidden strengths, and honest gaps.",
  },
  {
    title: "Review and apply",
    description: "Accept only the improvements you trust, then export a job-ready variant.",
  },
];

const proofMetrics = [
  { value: "3", label: "scores kept separate", detail: "Resume quality, job fit, and export integrity" },
  { value: "2", label: "verified export formats", detail: "ATS-readable PDF and DOCX" },
  { value: "1", label: "protected career truth", detail: "Your Base Resume remains the source" },
  { value: "0", label: "silent AI edits", detail: "Meaningful changes require your approval" },
];

const faqs = [
  {
    question: "Can I start with TalentLaunch for free?",
    answer:
      "Yes. You can create a free workspace and explore the core career tools. Paid plans are shown transparently when a feature needs one.",
  },
  {
    question: "Does TalentLaunch guarantee an ATS score or interview?",
    answer:
      "No tool can guarantee how every employer system or hiring team will respond. TalentLaunch checks parseability, content, evidence, keywords, and export integrity, then explains the limits of each result.",
  },
  {
    question: "How does TalentLaunch use AI?",
    answer:
      "AI helps explain evidence and draft improvements. It cannot silently overwrite your Base Resume, invent candidate facts, or approve a meaningful change on your behalf.",
  },
  {
    question: "Can I tailor my resume for different jobs?",
    answer:
      "Yes. Each job can have its own reviewable resume variant while your Base Resume remains protected and reusable.",
  },
  {
    question: "Does TalentLaunch support GitHub and LinkedIn?",
    answer:
      "GitHub analysis uses public repository evidence or an authorized connection. LinkedIn analysis uses content you provide through an export, PDF, or manual input; TalentLaunch does not scrape profile pages.",
  },
  {
    question: "How is my career data handled?",
    answer:
      "Career data is user-scoped, private by default, and excluded from prompt-content telemetry. You control which suggestions are accepted and which connected evidence is used.",
  },
];

function TestAuthButton({ children, className }: { children: ReactNode; className: string }) {
  return (
    <form action="/api/test-auth/sign-in" method="post">
      <button type="submit" className={className}>
        {children}
      </button>
    </form>
  );
}

function SignInCta({ children, className }: { children: ReactNode; className: string }) {
  if (isLocalPlaywrightRuntime()) {
    return <TestAuthButton className={className}>{children}</TestAuthButton>;
  }
  return (
    <SignInButton mode="modal">
      <button type="button" className={className}>{children}</button>
    </SignInButton>
  );
}

function SignUpCta({ children, className }: { children: ReactNode; className: string }) {
  if (isLocalPlaywrightRuntime()) {
    return <TestAuthButton className={className}>{children}</TestAuthButton>;
  }
  return (
    <SignUpButton mode="modal">
      <button type="button" className={className}>{children}</button>
    </SignUpButton>
  );
}

function PrimaryCta({ signedIn, label, className = "" }: { signedIn: boolean; label: string; className?: string }) {
  const styles = buttonStyles({ variant: "primary", size: "lg", className: `marketing-primary-cta ${className}` });
  return signedIn ? (
    <Link href="/dashboard" className={styles}>
      Open dashboard <ArrowRight className="h-4 w-4" aria-hidden="true" />
    </Link>
  ) : (
    <SignUpCta className={styles}>
      {label} <ArrowRight className="h-4 w-4" aria-hidden="true" />
    </SignUpCta>
  );
}

function SectionHeading({
  title,
  description,
  align = "left",
}: {
  title: string;
  description: string;
  align?: "left" | "center";
}) {
  return (
    <div className={align === "center" ? "mx-auto max-w-2xl text-center" : "max-w-2xl"}>
      <h2 className="font-brand text-3xl font-semibold text-foreground sm:text-4xl">{title}</h2>
      <p className="mt-4 text-base leading-7 text-muted">{description}</p>
    </div>
  );
}

function pricePeriodLabel(period: BillingPeriod): string {
  if (period === "monthly") return "per month";
  if (period === "quarterly") return "per quarter";
  if (period === "yearly") return "per year";
  if (period === "trial") return "trial";
  return "one-time";
}

function PricingCard({ plan }: { plan: SubscriptionPlan }) {
  const price = choosePlanPrice(plan);
  const featured = plan.id === "full_package" || Boolean(plan.badge);
  const priceLabel = price?.amount === 0
    ? "Free"
    : price
      ? formatPlanMoney(price.amount, price.currency)
      : "Contact us";

  return (
    <Card className={`relative flex min-w-0 flex-col p-5 sm:p-6 ${featured ? "border-brand/55 bg-brand/[0.055]" : ""}`}>
      {plan.badge && (
        <span className="absolute right-4 top-4 rounded-md bg-brand/15 px-2 py-1 text-[10px] font-medium text-brand-light">
          {plan.badge}
        </span>
      )}
      <h3 className="pr-20 text-base font-semibold text-foreground">{plan.name}</h3>
      <div className="mt-4 flex flex-wrap items-end gap-2">
        <span className="text-3xl font-semibold text-foreground">{priceLabel}</span>
        {price && price.amount > 0 && <span className="pb-1 text-xs text-subtle">{pricePeriodLabel(price.period)}</span>}
      </div>
      <p className="mt-3 text-sm leading-6 text-muted">{plan.description}</p>
      <ul className="mt-5 space-y-2.5 border-t border-ui pt-5">
        {plan.benefits.slice(0, 4).map((benefit) => (
          <li key={benefit} className="flex items-start gap-2 text-sm leading-5 text-muted">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-success-light" aria-hidden="true" />
            {benefit}
          </li>
        ))}
      </ul>
    </Card>
  );
}

async function HomepagePricingCards() {
  const pricingPlans = await listPublicSubscriptionPlans();

  if (!pricingPlans.length) {
    return (
      <div className="mx-auto max-w-xl rounded-lg border border-ui bg-surface p-6 text-center">
        <p className="text-sm font-medium text-foreground">Pricing is being configured.</p>
        <p className="mt-2 text-sm text-muted">You can still create a free workspace and explore TalentLaunch.</p>
      </div>
    );
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {pricingPlans.map((plan) => <PricingCard key={plan.id} plan={plan} />)}
    </div>
  );
}

function HomepagePricingFallback() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-hidden="true">
      {Array.from({ length: 4 }, (_, index) => (
        <div key={index} className="min-h-64 animate-pulse rounded-lg border border-ui bg-surface p-6">
          <div className="h-4 w-24 rounded bg-surface-raised" />
          <div className="mt-5 h-8 w-32 rounded bg-surface-raised" />
          <div className="mt-5 h-3 w-full rounded bg-surface-raised" />
          <div className="mt-2 h-3 w-4/5 rounded bg-surface-raised" />
        </div>
      ))}
    </div>
  );
}

export default async function Home() {
  const { userId } = await auth();
  const signedIn = Boolean(userId);

  return (
    <div className={`${instrumentSerif.variable} marketing-home min-h-screen overflow-x-clip bg-background`} data-marketing-page>
      <MarketingScrollChoreography />
      <header className="sticky top-0 z-40 border-b border-ui bg-background/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 w-full max-w-[1240px] items-center justify-between gap-3 px-4 sm:px-6">
          <Logo variant="signal" />
          <nav className="hidden items-center gap-6 text-xs text-muted lg:flex" aria-label="Homepage navigation">
            <a href="#product" className="transition-colors hover:text-foreground">Product</a>
            <a href="#how-it-works" className="transition-colors hover:text-foreground">How it works</a>
            <a href="#trust" className="transition-colors hover:text-foreground">Trust</a>
            <a href="#pricing" className="transition-colors hover:text-foreground">Pricing</a>
            <a href="#faq" className="transition-colors hover:text-foreground">FAQ</a>
          </nav>
          <div className="flex items-center gap-1 sm:gap-2">
            {signedIn ? (
              <Link href="/dashboard" className={buttonStyles({ variant: "primary", className: "marketing-primary-cta" })}>Dashboard</Link>
            ) : (
              <>
                <SignInCta className={buttonStyles({ variant: "ghost", className: "max-sm:px-2" })}>Sign in</SignInCta>
                <SignUpCta className={buttonStyles({ variant: "primary", className: "marketing-primary-cta max-sm:px-3" })}>Start free</SignUpCta>
              </>
            )}
          </div>
        </div>
      </header>

      <main id="main-content">
        <section className="relative overflow-hidden border-b border-ui">
          <div className="app-aurora absolute" aria-hidden="true" />
          <div className="relative z-10 mx-auto w-full max-w-[1240px] px-4 pb-10 pt-12 text-center sm:px-6 sm:pb-14 sm:pt-16">
            <div className="marketing-hero-copy mx-auto max-w-4xl">
              <p className="inline-flex items-center gap-2 rounded-full border border-ui-strong bg-surface/80 px-3 py-1.5 text-xs font-medium text-brand-light shadow-[0_2px_16px_-6px_rgb(91_155_230/0.6)] backdrop-blur-sm">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Built for students and new grads chasing their first roles
              </p>
              <h1 className="text-gradient-brand mt-6 font-brand text-4xl font-semibold leading-[1.08] sm:text-5xl lg:text-6xl">
                Make every application <span className="marketing-serif block whitespace-nowrap font-normal italic text-brand-light sm:inline">job-ready.</span>
              </h1>
              <p className="mx-auto mt-5 max-w-2xl text-base leading-7 text-muted sm:text-lg sm:leading-8">
                Upload your resume, paste a job you want, and see exactly what to fix — on your resume, LinkedIn, and GitHub — so more of your applications get past the filters and in front of a real recruiter. You approve every change.
              </p>
              <div className="mt-7 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
                <PrimaryCta signedIn={signedIn} label="Start free" className="w-full sm:w-auto" />
                <a href="#product" className={buttonStyles({ variant: "secondary", size: "lg", className: "w-full sm:w-auto" })}>
                  See the product
                </a>
              </div>
              <div className="mt-5 flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs text-subtle">
                <span className="inline-flex items-center gap-1.5"><CircleCheck className="h-3.5 w-3.5 text-success-light" />Free workspace</span>
                <span className="inline-flex items-center gap-1.5"><CircleCheck className="h-3.5 w-3.5 text-success-light" />No silent AI edits</span>
                <span className="inline-flex items-center gap-1.5"><CircleCheck className="h-3.5 w-3.5 text-success-light" />PDF and DOCX exports</span>
              </div>
            </div>

            <div id="product" className="marketing-product-rise relative mx-auto mt-10 scroll-mt-24 sm:mt-12">
              <HeroWorkspacePreview />
              <Image
                src="/marketing/talentlaunch-robot.webp"
                alt="TalentLaunch AI guide"
                width={896}
                height={1312}
                sizes="165px"
                className="marketing-robot pointer-events-none absolute -bottom-8 -right-10 hidden h-auto w-[145px] xl:block 2xl:-right-16 2xl:w-[165px]"
              />
            </div>
          </div>
        </section>

        <section className="border-b border-ui bg-surface-elevated/45">
          <div className="mx-auto w-full max-w-[1240px] px-4 py-7 sm:px-6" data-marketing-reveal>
            <p className="text-center text-xs text-subtle">One application context across the tools candidates already use</p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-x-6 gap-y-3 text-xs font-medium text-muted sm:gap-x-9">
              <span className="inline-flex items-center gap-2"><FileText className="h-4 w-4 text-brand-light" />Resume</span>
              <span className="inline-flex items-center gap-2"><BriefcaseBusiness className="h-4 w-4 text-brand-light" />Job description</span>
              <span className="inline-flex items-center gap-2"><Code2 className="h-4 w-4 text-brand-light" />GitHub</span>
              <span className="inline-flex items-center gap-2"><Contact className="h-4 w-4 text-brand-light" />LinkedIn</span>
              <span className="inline-flex items-center gap-2"><Target className="h-4 w-4 text-brand-light" />Career mission</span>
            </div>
          </div>
        </section>

        <section className="mx-auto w-full max-w-[1240px] px-4 py-20 sm:px-6 sm:py-24">
          <div data-marketing-reveal>
            <SectionHeading
              title="A connected workspace, not another resume tool"
              description="TalentLaunch keeps the document, job, evidence, and next action together so every improvement has a reason and a destination."
            />
          </div>
          <div className="mt-12 grid border-y border-ui sm:grid-cols-2 lg:grid-cols-4">
            {capabilities.map((capability, index) => (
              <article
                key={capability.title}
                data-marketing-reveal
                data-marketing-delay={String(index % 4)}
                className={`min-w-0 border-ui py-6 sm:p-6 ${
                  index % 2 === 0 ? "sm:border-r" : ""
                } ${index < 4 ? "border-b lg:border-b-0" : index < 6 ? "border-b lg:border-b-0" : ""} ${
                  index > 0 && index % 4 !== 0 ? "lg:border-l" : ""
                }`}
              >
                <capability.icon className="h-5 w-5 text-brand-light" aria-hidden="true" />
                <h3 className="mt-4 text-sm font-semibold text-foreground">{capability.title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted">{capability.description}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="how-it-works" className="scroll-mt-20 border-y border-ui bg-surface py-20 sm:py-24">
          <div className="mx-auto w-full max-w-[1240px] px-4 sm:px-6">
            <div data-marketing-reveal>
              <SectionHeading
                title="From resume to ready-to-apply"
                description="Four clear steps keep the work focused. TalentLaunch explains the evidence; you remain in control of the result."
                align="center"
              />
            </div>
            <ol className="mt-12 grid gap-0 border-y border-ui md:grid-cols-4">
              {workflow.map((step, index) => (
                <li key={step.title} data-marketing-reveal data-marketing-delay={String(index)} className="relative border-b border-ui py-6 md:border-b-0 md:border-r md:px-6 md:last:border-r-0">
                  <span className="flex h-8 w-8 items-center justify-center rounded-md border border-brand/30 bg-brand/10 text-xs font-semibold text-brand-light">
                    {index + 1}
                  </span>
                  <h3 className="mt-4 text-base font-semibold text-foreground">{step.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-muted">{step.description}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mx-auto grid w-full max-w-[1240px] gap-12 px-4 py-20 sm:px-6 sm:py-24 lg:grid-cols-[0.78fr_1.22fr] lg:items-start">
          <div className="lg:sticky lg:top-28" data-marketing-reveal>
            <SectionHeading
              title="Know what is strong, weak, and worth fixing"
              description="The report separates ATS compatibility, keyword coverage, impact evidence, and job fit instead of hiding everything behind one score."
            />
          </div>
          <div className="min-w-0">
            <div data-marketing-reveal="preview">
              <ResumeIntelligencePreview />
            </div>
            <ul className="mt-6 divide-y divide-ui border-y border-ui">
              {[
                "Section-by-section evidence and clear scoring limits",
                "Priority ordered by expected impact and effort",
                "Before-and-after review before any change is applied",
              ].map((item, index) => (
                <li key={item} data-marketing-reveal data-marketing-delay={String(index + 1)} className="flex items-start gap-3 py-5 text-sm leading-6 text-muted">
                  <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand-light" aria-hidden="true" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="border-y border-ui bg-surface-elevated/45 py-20 sm:py-24">
          <div className="mx-auto w-full max-w-[1240px] px-4 sm:px-6">
            <div data-marketing-reveal>
              <SectionHeading
                title="AI that works like a review, not an autopilot"
                description="TalentLaunch reads the context, finds defensible evidence, proposes a specific change, and waits for your decision."
                align="center"
              />
            </div>
            <div className="mt-10" data-marketing-reveal="preview">
              <AiWorkflowPreview />
            </div>
          </div>
        </section>

        <section id="trust" className="scroll-mt-20 border-b border-ui">
          <div className="mx-auto grid w-full max-w-[1240px] gap-12 px-4 py-20 sm:px-6 sm:py-24 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
            <div data-marketing-reveal>
              <SectionHeading
                title="Built to earn trust before making claims"
                description="Verified candidate stories will be published only after participants approve them. Until then, TalentLaunch leads with product controls you can inspect."
              />
              <div className="mt-7 flex items-center gap-3 border-y border-ui py-4">
                <div className="flex -space-x-2" aria-hidden="true">
                  {["A", "B", "C"].map((label) => (
                    <span key={label} className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-background bg-surface-raised text-[10px] text-muted">{label}</span>
                  ))}
                </div>
                <div>
                  <p className="text-xs font-medium text-foreground">Private beta feedback in validation</p>
                  <p className="mt-0.5 text-[11px] text-subtle">No placeholder praise or fabricated outcomes</p>
                </div>
              </div>
            </div>
            <div className="divide-y divide-ui border-y border-ui" data-marketing-reveal="preview">
              {[
                { icon: ShieldCheck, title: "Evidence before confidence", body: "Every recommendation shows what supports it and where that proof came from." },
                { icon: UserCheck, title: "AI proposes. You decide.", body: "Accept, edit, reject, or defer meaningful changes before they touch a resume variant." },
                { icon: LockKeyhole, title: "Your career truth stays protected", body: "The Base Resume remains separate from job-specific drafts and generated suggestions." },
              ].map((item) => (
                <div key={item.title} className="flex gap-4 py-5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-brand/12 text-brand-light">
                    <item.icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">{item.title}</h3>
                    <p className="mt-1.5 text-sm leading-6 text-muted">{item.body}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="bg-surface py-16">
          <div className="mx-auto w-full max-w-[1240px] px-4 sm:px-6">
            <div className="flex flex-col gap-4 border-b border-ui pb-7 md:flex-row md:items-end md:justify-between" data-marketing-reveal>
              <h2 className="font-brand text-2xl font-semibold text-foreground sm:text-3xl">Numbers we can stand behind</h2>
              <p className="max-w-xl text-sm leading-6 text-muted">Capability facts from the product, not unverified usage counters.</p>
            </div>
            <dl className="grid sm:grid-cols-2 lg:grid-cols-4">
              {proofMetrics.map((metric, index) => (
                <div key={metric.label} data-marketing-reveal data-marketing-delay={String(index)} className={`py-6 sm:px-6 ${index > 0 ? "border-t border-ui sm:border-t-0" : ""} ${index % 2 === 1 ? "sm:border-l" : ""} ${index > 1 ? "sm:border-t lg:border-t-0" : ""} ${index > 0 ? "lg:border-l" : ""}`}>
                  <dt className="text-sm font-medium text-foreground">{metric.label}</dt>
                  <dd className="mt-2 text-4xl font-semibold tabular-nums text-brand-light">{metric.value}</dd>
                  <dd className="mt-2 text-xs leading-5 text-subtle">{metric.detail}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section id="pricing" className="scroll-mt-20 border-y border-ui py-20 sm:py-24">
          <div className="mx-auto w-full max-w-[1240px] px-4 sm:px-6">
            <div data-marketing-reveal>
              <SectionHeading
                title="Start free. Upgrade when the work needs it."
                description="Plans come from the same configuration used inside TalentLaunch, so the pricing shown here stays aligned with the product."
                align="center"
              />
            </div>
            <div className="mt-12" data-marketing-reveal>
              <Suspense fallback={<HomepagePricingFallback />}>
                <HomepagePricingCards />
              </Suspense>
            </div>
            <div className="mt-9 flex justify-center">
              <PrimaryCta signedIn={signedIn} label="Create free workspace" />
            </div>
          </div>
        </section>

        <section id="faq" className="scroll-mt-20 py-20 sm:py-24">
          <div className="mx-auto grid w-full max-w-[1100px] gap-10 px-4 sm:px-6 lg:grid-cols-[0.7fr_1.3fr]">
            <div data-marketing-reveal>
              <SectionHeading
                title="Questions, answered plainly"
                description="What TalentLaunch can do, what it cannot promise, and how you remain in control."
              />
            </div>
            <div className="divide-y divide-ui border-y border-ui" data-marketing-reveal="preview">
              {faqs.map((faq) => (
                <details key={faq.question} className="group">
                  <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 text-left text-sm font-medium text-foreground focus-visible:outline-none [&::-webkit-details-marker]:hidden">
                    {faq.question}
                    <ChevronDown className="h-4 w-4 shrink-0 text-subtle transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
                  </summary>
                  <p className="max-w-2xl pb-5 pr-8 text-sm leading-6 text-muted">{faq.answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="border-y border-ui bg-surface">
          <div className="mx-auto flex w-full max-w-[1100px] flex-col items-center px-4 py-16 text-center sm:px-6 sm:py-20" data-marketing-reveal>
            <span className="flex h-11 w-11 items-center justify-center rounded-lg border border-brand/30 bg-brand/10 text-brand-light">
              <Target className="h-5 w-5" aria-hidden="true" />
            </span>
            <h2 className="mt-6 max-w-3xl font-brand text-3xl font-semibold text-foreground sm:text-4xl">Turn your next application into a clear mission.</h2>
            <p className="mt-4 max-w-xl text-base leading-7 text-muted">Start with your resume. Leave with a grounded plan, a reviewable variant, and the confidence to explain every change.</p>
            <div className="mt-7">
              <PrimaryCta signedIn={signedIn} label="Start free" />
            </div>
            <p className="mt-3 text-xs text-subtle">No credit card is required to create the free workspace.</p>
          </div>
        </section>
      </main>

      <footer>
        <div className="mx-auto grid w-full max-w-[1240px] gap-8 px-4 py-10 sm:px-6 md:grid-cols-[1fr_auto_auto] md:items-center">
          <div>
            <Logo variant="signal" />
            <p className="mt-2 max-w-md text-xs leading-5 text-subtle">Evidence-backed career intelligence for candidates who want every application to make sense.</p>
          </div>
          <nav className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted" aria-label="Footer navigation">
            <a href="#product" className="inline-flex min-h-11 min-w-11 items-center justify-center hover:text-foreground">Product</a>
            <a href="#pricing" className="inline-flex min-h-11 min-w-11 items-center justify-center hover:text-foreground">Pricing</a>
            <a href="#faq" className="inline-flex min-h-11 min-w-11 items-center justify-center hover:text-foreground">FAQ</a>
          </nav>
          <PoweredByDorkLab compact />
        </div>
        <div className="border-t border-ui px-4 py-5 text-center text-[11px] text-subtle">
          {"\u00A9"} {new Date().getFullYear()} Talent Launch. Decision support, not a hiring guarantee.
        </div>
      </footer>
    </div>
  );
}
