// Plans + entitlements. Pure/client-safe (no server-only imports) so both the
// billing UI and server routes can use it.

export type BuiltInPaidPlanId = "resume_ats" | "resume_linkedin" | "full_package";
export type Plan = string;
export type Feature =
  | "resume_optimize"
  | "resume_export"
  | "linkedin"
  | "application_kit"
  | "interview_prep"
  | "github_readme"
  | "cover_letter";
export type PaidPlanId = string;


export type PlanMeta = {
  id: BuiltInPaidPlanId;
  label: string;
  inr: string; // display price
  amount: number; // paise (Razorpay)
  blurb: string;
  perks: string[];
  features: Feature[];
};

/** What a signed-in user gets without paying. The paid tiers are supersets. */
export const FREE_PLAN_FEATURES: Feature[] = ["github_readme"];

// Each tier lists exactly what it unlocks, and each one adds something the tier
// below does not. This used to be decorative: the gate treated every paid plan
// as entitled to everything except LinkedIn, so Full Package granted nothing
// over Resume + LinkedIn beyond a higher daily quota, while Resume ATS already
// unlocked the application kit and interview prep that the pricing page presents
// as the reason to buy the top tier. Anything added here has to be a real step
// up, or the ladder stops meaning anything again.
export const PLANS: Record<BuiltInPaidPlanId, PlanMeta> = {
  resume_ats: {
    id: "resume_ats",
    label: "Resume ATS",
    inr: "₹500",
    amount: 50000,
    blurb: "Get one resume to 90%+ and ATS-perfect for a specific job.",
    perks: ["ATS resume rewrite (STAR method)", "JD-matched keywords", "DOCX + PDF download"],
    features: ["resume_optimize", "resume_export", "github_readme"],
  },
  resume_linkedin: {
    id: "resume_linkedin",
    label: "Resume + LinkedIn",
    inr: "₹1,200",
    amount: 120000,
    blurb: "Everything in Resume ATS, plus a JD-matched LinkedIn optimization.",
    perks: ["Everything in Resume ATS", "LinkedIn optimization checklist", "Headline + About rewrite"],
    features: ["resume_optimize", "resume_export", "github_readme", "linkedin"],
  },
  full_package: {
    id: "full_package",
    label: "Full Package",
    inr: "₹2,500",
    amount: 250000,
    blurb: "Resume + LinkedIn + application kit and interview prep.",
    // The portfolio scanner is open to everyone, so claiming it here as a paid
    // benefit is the kind of mismatch that turns into a refund conversation.
    perks: ["Everything in Resume + LinkedIn", "Application kit and cover letters", "Interview preparation and Q&A"],
    features: ["resume_optimize", "resume_export", "github_readme", "linkedin", "application_kit", "interview_prep", "cover_letter"],
  },
};

// Derived from PLANS — single source of truth, no parallel maps to drift.
export const PLAN_LABEL: Record<string, string> = {
  free: "Free",
  ...(Object.fromEntries(
    Object.values(PLANS).map((p) => [p.id, p.label]),
  ) as Record<BuiltInPaidPlanId, string>),
};

/**
 * Does this plan unlock a given feature? Used to gate paid routes.
 *
 * Every feature is checked against the plan's own list. The previous version
 * special-cased LinkedIn and returned true for everything else, which is what
 * flattened the ladder.
 */
export function planAllows(plan: Plan, feature: Feature): boolean {
  if (plan === "free") return FREE_PLAN_FEATURES.includes(feature);
  const builtIn = PLANS[plan as BuiltInPaidPlanId];
  if (!builtIn) return false;
  return builtIn.features.includes(feature);
}

export const DEFAULT_DAILY_LIMITS: Record<string, Record<string, number>> = {
  free: { resume_match: 5, resume_export: 5, resume_check: 5, github_readme: 3, cover_letter: 3, portfolio_scan: 2 },
  resume_ats: {
    resume_match: 20,
    resume_optimize: 15,
    resume_export: 30,
    resume_check: 20,
    application_kit: 10,
    interview_prep: 10,
    github_readme: 10,
    cover_letter: 15,
    portfolio_scan: 8,
  },
  resume_linkedin: {
    resume_match: 20,
    resume_optimize: 15,
    resume_export: 30,
    resume_check: 20,
    linkedin_analyze: 10,
    application_kit: 10,
    interview_prep: 10,
    github_readme: 10,
    cover_letter: 15,
    portfolio_scan: 10,
  },
  full_package: {
    resume_match: 30,
    resume_optimize: 20,
    resume_export: 40,
    resume_check: 30,
    linkedin_analyze: 15,
    application_kit: 15,
    interview_prep: 15,
    github_readme: 15,
    cover_letter: 20,
    portfolio_scan: 15,
  },
};
