// Plans + entitlements. Pure/client-safe (no server-only imports) so both the
// billing UI and server routes can use it.

export type Plan = "free" | "resume_ats" | "resume_linkedin" | "full_package";
export type Feature = "resume_optimize" | "linkedin" | "github";
export type PaidPlanId = Exclude<Plan, "free">;

export type PlanMeta = {
  id: PaidPlanId;
  label: string;
  inr: string; // display price
  amount: number; // paise (Razorpay)
  blurb: string;
  perks: string[];
  features: Feature[];
};

export const PLANS: Record<PaidPlanId, PlanMeta> = {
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
    blurb: "Resume + LinkedIn + GitHub auto-setup with generated projects.",
    perks: ["Everything in Resume + LinkedIn", "GitHub auto repos + READMEs", "Portfolio projects + interview Q&A"],
    features: ["resume_optimize", "linkedin", "github"],
  },
};

export const PLAN_LABEL: Record<Plan, string> = {
  free: "Free",
  resume_ats: "Resume ATS",
  resume_linkedin: "Resume + LinkedIn",
  full_package: "Full Package",
};

const PLAN_RANK: Record<Plan, number> = {
  free: 0,
  resume_ats: 1,
  resume_linkedin: 2,
  full_package: 3,
};

const PLAN_FEATURES: Record<Plan, Feature[]> = {
  free: [],
  resume_ats: ["resume_optimize"],
  resume_linkedin: ["resume_optimize", "linkedin"],
  full_package: ["resume_optimize", "linkedin", "github"],
};

/** Does this plan unlock a given feature? Used to gate Phases 3–5. */
export function planAllows(plan: Plan, feature: Feature): boolean {
  return PLAN_FEATURES[plan].includes(feature);
}

export function planRank(plan: Plan): number {
  return PLAN_RANK[plan];
}

export function isPaidPlanId(id: unknown): id is PaidPlanId {
  return id === "resume_ats" || id === "resume_linkedin" || id === "full_package";
}
