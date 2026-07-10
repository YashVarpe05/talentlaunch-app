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

export const PLANS: Record<BuiltInPaidPlanId, PlanMeta> = {
  resume_ats: {
    id: "resume_ats",
    label: "Resume ATS",
    inr: "₹500",
    amount: 50000,
    blurb: "Get one resume to 90%+ and ATS-perfect for a specific job.",
    perks: ["ATS resume rewrite (STAR method)", "JD-matched keywords", "DOCX + PDF download"],
    features: ["resume_optimize"],
  },
  resume_linkedin: {
    id: "resume_linkedin",
    label: "Resume + LinkedIn",
    inr: "₹1,200",
    amount: 120000,
    blurb: "Everything in Resume ATS, plus a JD-matched LinkedIn optimization.",
    perks: ["Everything in Resume ATS", "LinkedIn optimization checklist", "Headline + About rewrite"],
    features: ["resume_optimize", "linkedin"],
  },
  full_package: {
    id: "full_package",
    label: "Full Package",
    inr: "₹2,500",
    amount: 250000,
    blurb: "Resume + LinkedIn + application kit and interview prep.",
    perks: ["Everything in Resume + LinkedIn", "Application kit support", "Portfolio project guidance + interview Q&A"],
    features: ["resume_optimize", "linkedin"],
  },
};

// Derived from PLANS — single source of truth, no parallel maps to drift.
export const PLAN_LABEL: Record<string, string> = {
  free: "Free",
  ...(Object.fromEntries(
    Object.values(PLANS).map((p) => [p.id, p.label]),
  ) as Record<BuiltInPaidPlanId, string>),
};

const PLAN_RANK: Record<string, number> = {
  free: 0,
  resume_ats: 1,
  resume_linkedin: 2,
  full_package: 3,
};

/** Does this plan unlock a given feature? Used to gate paid routes. */
export function planAllows(plan: Plan, feature: Feature): boolean {
  if (plan === "free") return false;
  const builtIn = PLANS[plan as BuiltInPaidPlanId];
  if (!builtIn) return false;
  if (feature === "linkedin") return builtIn.features.includes("linkedin");
  return true;
}

export function planRank(plan: Plan): number {
  return PLAN_RANK[plan] ?? 0;
}

export function isPaidPlanId(id: unknown): id is BuiltInPaidPlanId {
  return id === "resume_ats" || id === "resume_linkedin" || id === "full_package";
}

export const DEFAULT_DAILY_LIMITS: Record<string, Record<string, number>> = {
  free: { resume_match: 5, resume_export: 5, resume_check: 5, github_readme: 3, cover_letter: 3 },
  resume_ats: {
    resume_match: 20,
    resume_optimize: 15,
    resume_export: 30,
    resume_check: 20,
    application_kit: 10,
    interview_prep: 10,
    github_readme: 10,
    cover_letter: 15,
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
  },
};
