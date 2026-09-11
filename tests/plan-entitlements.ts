// The paid tiers have to differ from each other, and the pricing page has to
// describe what the gate actually grants.
//
// Both were false. The gate treated every paid plan as entitled to everything
// except LinkedIn, so Full Package at ₹2,500 granted nothing over Resume +
// LinkedIn at ₹1,200 beyond a larger daily quota, while Resume ATS at ₹500
// already unlocked the application kit and interview prep the page presents as
// the reason to buy the top tier.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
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

// The database is the real gate: plans are read from subscription_plans and
// only fall back to the catalogue above when rows are missing. The seed shipped
// the flat ladder, so fixing the code alone changed nothing for anyone whose
// database had already been migrated. These assertions tie the two together.
const schema = fs.readFileSync(path.join(process.cwd(), "supabase/schema.sql"), "utf8");

function seededFeatures(planId: string): Record<string, boolean> {
  const start = schema.indexOf(`('${planId}', `);
  check(`schema.sql seeds ${planId}`, start !== -1);
  if (start === -1) return {};
  const json = /'(\{[^']*"included"[^']*\})'::jsonb/.exec(schema.slice(start))?.[1];
  check(`schema.sql has a feature map for ${planId}`, Boolean(json));
  if (!json) return {};
  const parsed = JSON.parse(json) as Record<string, { included: boolean }>;
  return Object.fromEntries(Object.entries(parsed).map(([key, value]) => [key, value.included]));
}

for (const id of LADDER) {
  const seeded = seededFeatures(id);
  for (const feature of ALL_FEATURES) {
    check(
      `schema.sql ${id}.${feature} is ${planAllows(id, feature)} (seeded ${seeded[feature]})`,
      seeded[feature] === planAllows(id, feature),
    );
  }
}

const seededFree = seededFeatures("free");
for (const feature of ALL_FEATURES) {
  check(
    `schema.sql free.${feature} is ${planAllows("free", feature)} (seeded ${seededFree[feature]})`,
    seededFree[feature] === planAllows("free", feature),
  );
}

// Databases seeded before this was noticed still hold the flat rows, and the
// original seed used `on conflict do nothing`, so it never corrects itself.
const ladderMigration = fs.readFileSync(
  path.join(process.cwd(), "supabase/migrations/20260911050000_pricing_ladder_entitlements.sql"),
  "utf8",
);
check(
  "the migration updates existing rows rather than inserting",
  /update public\.subscription_plans/.test(ladderMigration) && !/insert into public\.subscription_plans/.test(ladderMigration),
);
check(
  "the migration leaves deliberately edited rows alone",
  (ladderMigration.match(/and (?:features|benefits) = /g) ?? []).length >= 4,
);
for (const id of ["resume_ats", "resume_linkedin"]) {
  check(`the migration corrects ${id}`, ladderMigration.includes(`where id = '${id}'`));
}

assert.equal(failed, 0, `${failed} plan entitlement case(s) failed`);
console.log(
  `plan entitlements: ${LADDER.length} tiers over ${ALL_FEATURES.length} features,`
  + " catalogue and database seed agree",
);
