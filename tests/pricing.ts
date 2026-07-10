import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { calculateCouponDiscount, choosePlanPrice, type SubscriptionPlan } from "../src/lib/pricing";

const root = process.cwd();
const source = (file: string) => fs.readFileSync(path.join(root, file), "utf8");

const plan: SubscriptionPlan = {
  id: "test_plan",
  name: "Test plan",
  description: "Test",
  badge: null,
  status: "active",
  displayOrder: 10,
  currency: "INR",
  prices: { monthly: 10000, quarterly: null, yearly: 100000, lifetime: 250000, trial: 0 },
  trialDays: 7,
  taxPercent: 0,
  benefits: [],
  features: {},
  usageLimits: {},
  aiLimits: {},
  storageLimits: {},
  supportLevel: "standard",
  metadata: {},
  updatedAt: null,
  source: "database",
};

assert.deepEqual(choosePlanPrice(plan), { period: "lifetime", amount: 250000, currency: "INR" });
assert.deepEqual(choosePlanPrice(plan, "monthly"), { period: "monthly", amount: 10000, currency: "INR" });
assert.equal(choosePlanPrice(plan, "quarterly"), null);
assert.equal(calculateCouponDiscount(10000, "percent", 25), 2500);
assert.equal(calculateCouponDiscount(10000, "percent", 150), 10000);
assert.equal(calculateCouponDiscount(10000, "fixed", 15000), 10000);
assert.equal(calculateCouponDiscount(-1, "fixed", 100), 0);

const migration = source("supabase/migrations/20260709211450_pricing_management.sql");
const schema = source("supabase/schema.sql");
for (const sql of [migration, schema]) {
  for (const table of ["subscription_plans", "pricing_coupons", "coupon_redemptions", "subscription_events"]) {
    assert.ok(sql.includes(`create table if not exists public.${table}`), `${table} schema exists`);
    assert.ok(sql.includes(`alter table public.${table} enable row level security`), `${table} has RLS`);
    assert.ok(sql.includes(`revoke all on table public.${table} from anon, authenticated`), `${table} blocks browser roles`);
    assert.match(sql, new RegExp(`grant [^;]+ public\\.${table} to service_role`), `${table} grants service role`);
  }
}
assert.ok(migration.includes("subscription_events_payment_unique_idx"), "payment lifecycle events are idempotent");
assert.ok(migration.includes("notify pgrst, 'reload schema'"), "PostgREST schema reload is requested");

const createOrder = source("src/app/api/payments/create-order/route.ts");
assert.ok(createOrder.includes("getPurchasablePlan(planId)"), "checkout reads configured plan");
assert.ok(createOrder.includes("applyPricingCoupon"), "checkout validates coupon");
assert.ok(createOrder.includes("billingPeriod: price.period"), "checkout persists billing period");
assert.ok(createOrder.includes("taxAmount") && createOrder.includes("plan.taxPercent"), "checkout applies configured tax");
assert.ok(!createOrder.includes("PLANS[planId]"), "checkout has no hardcoded plan amount");

const usage = source("src/lib/usage.ts");
assert.ok(usage.includes("configuredDailyLimit(plan, feature)"), "usage limiter reads configured plan limit");

const adminPage = source("src/app/dashboard/admin/pricing/page.tsx");
assert.ok(adminPage.includes("getPricingDashboardData()"), "admin pricing uses live dashboard data");
assert.ok(adminPage.includes("Plan performance"), "admin pricing exposes plan performance");
assert.ok(adminPage.includes("Coupons and discounts"), "admin pricing exposes coupons");
assert.ok(adminPage.includes("Public comparison preview"), "admin pricing has a public preview");

console.log("pricing management tests passed");
