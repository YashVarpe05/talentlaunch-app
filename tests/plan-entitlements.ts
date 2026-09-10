// The paid tiers have to differ from each other, and the pricing page has to
// describe what the gate actually grants.
//
// Both were false. The gate treated every paid plan as entitled to everything
// except LinkedIn, so Full Package at ₹2,500 granted nothing over Resume +
// LinkedIn at ₹1,200 beyond a larger daily quota, while Resume ATS at ₹500
// already unlocked the application kit and interview prep the page presents as
// the reason to buy the top tier.
import assert from "node:assert/strict";
import {
  FREE_PLAN_FEATURES,
  PLANS,
  planAllows,
  type BuiltInPaidPlanId,
  type Feature,
} from "../src/lib/plans";

let failed = 0;
const check = (name: string, condition: boolean) => {
  if (condition) return;
  failed += 1;
  console.error(`  FAIL ${name}`);
};

// Cheapest first. Each tier must be a strict superset of the one below it, so a
// student who pays more never loses something, and never pays more for nothing.
const LADDER: BuiltInPaidPlanId[] = ["resume_ats", "resume_linkedin", "full_package"];

for (let index = 1; index < LADDER.length; index += 1) {
  const lower = PLANS[LADDER[index - 1]];
  const higher = PLANS[LADDER[index]];

  const missing = lower.features.filter((feature) => !higher.features.includes(feature));
  check(
    `${higher.label} keeps everything ${lower.label} has (missing ${JSON.stringify(missing)})`,
    missing.length === 0,
  );

  const added = higher.features.filter((feature) => !lower.features.includes(feature));
  check(
    `${higher.label} (${higher.inr}) adds something over ${lower.label} (${lower.inr})`,
    added.length > 0,
  );
  check(
    `${higher.label} costs more than ${lower.label}`,
    higher.amount > lower.amount,
  );
}

// Paid tiers are supersets of free, or paying takes something away.
for (const id of LADDER) {
  const plan = PLANS[id];
  const lost = FREE_PLAN_FEATURES.filter((feature) => !plan.features.includes(feature));
  check(`${plan.label} keeps the free features (missing ${JSON.stringify(lost)})`, lost.length === 0);
}

// The gate has to agree with the catalogue in both directions. The version this
// replaces answered true for every feature except LinkedIn regardless of plan.
const ALL_FEATURES: Feature[] = [
  "resume_optimize",
  "resume_export",
  "linkedin",
  "application_kit",
  "interview_prep",
  "github_readme",
  "cover_letter",
];

for (const id of LADDER) {
  const plan = PLANS[id];
  for (const feature of ALL_FEATURES) {
    const expected = plan.features.includes(feature);
    check(
      `planAllows(${id}, ${feature}) is ${expected}`,
      planAllows(id, feature) === expected,
    );
  }
}

for (const feature of ALL_FEATURES) {
  check(
    `planAllows(free, ${feature}) is ${FREE_PLAN_FEATURES.includes(feature)}`,
    planAllows("free", feature) === FREE_PLAN_FEATURES.includes(feature),
  );
}

// The specific claims the pricing page makes about the top tier. These are the
// ones a buyer can check for themselves, so they must be exclusive to it.
const TOP_TIER_ONLY: Feature[] = ["application_kit", "interview_prep", "cover_letter"];
for (const feature of TOP_TIER_ONLY) {
  check(`${feature} is exclusive to Full Package`, planAllows("full_package", feature)
    && !planAllows("resume_linkedin", feature)
    && !planAllows("resume_ats", feature));
}
check("LinkedIn starts at Resume + LinkedIn", planAllows("resume_linkedin", "linkedin")
  && !planAllows("resume_ats", "linkedin"));
check("An unknown plan id grants nothing", ALL_FEATURES.every((feature) => !planAllows("not_a_plan", feature)));

assert.equal(failed, 0, `${failed} plan entitlement case(s) failed`);
console.log(`plan entitlements: ${LADDER.length} tiers over ${ALL_FEATURES.length} features passed`);
