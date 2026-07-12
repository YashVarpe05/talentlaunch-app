import Link from "next/link";
import type { ReactNode } from "react";
import {
  Archive,
  BadgeIndianRupee,
  ChartNoAxesCombined,
  Copy,
  Eye,
  Gauge,
  Plus,
  ReceiptText,
  Save,
  Tags,
  Trash2,
  Users,
} from "lucide-react";
import { ConfirmSubmitButton } from "@/components/admin/confirm-submit-button";
import { getCurrentAdmin } from "@/lib/admin";
import { getCareerGuidancePricing, getProjectUnlockPricing } from "@/lib/admin-config";
import {
  PRICING_FEATURES,
  USAGE_LIMIT_FEATURES,
  choosePlanPrice,
  formatPlanMoney,
  getPricingDashboardData,
  type PricingCoupon,
  type SubscriptionPlan,
} from "@/lib/pricing";
import {
  deleteSubscriptionPlanAction,
  duplicateSubscriptionPlanAction,
  savePricingCouponAction,
  saveSubscriptionPlanAction,
  setPricingCouponActiveAction,
  updateCareerGuidancePricingAction,
  updateProjectUnlockPricingAction,
} from "./actions";

export default async function AdminPricingPage({
  searchParams,
}: {
  searchParams: Promise<{ updated?: string; error?: string }>;
}) {
  const admin = await getCurrentAdmin();
  if (!admin) return null;
  const [params, dashboard, projectUnlock, careerGuidance] = await Promise.all([
    searchParams,
    getPricingDashboardData(),
    getProjectUnlockPricing(),
    getCareerGuidancePricing(),
  ]);
  const message = params.error ?? params.updated;

  return (
    <div className="max-w-7xl space-y-10">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold">Pricing management</h2>
          <p className="mt-1 max-w-3xl text-sm text-foreground/50">
            One source controls public prices, checkout amounts, plan access, usage limits, coupons, and admin analytics.
          </p>
        </div>
        <Link href="/dashboard/admin/payments" className="inline-flex items-center gap-2 border border-white/10 px-3 py-2 text-sm hover:bg-white/5">
          <ReceiptText className="h-4 w-4" /> Payments
        </Link>
      </header>

      {!dashboard.schemaReady && (
        <p className="border border-amber-400/25 bg-amber-400/[0.07] px-4 py-3 text-sm text-amber-200">
          Pricing tables are not available in Supabase yet. The app is using built-in fallback plans. Run migration <code>20260709211450_pricing_management.sql</code> before editing.
        </p>
      )}
      {message && (
        <p className={`border px-4 py-3 text-sm ${params.error ? "border-rose-500/30 bg-rose-500/10 text-rose-200" : "border-emerald-400/25 bg-emerald-400/[0.07] text-emerald-200"}`}>
          {message}
        </p>
      )}

      <section aria-labelledby="pricing-overview">
        <h3 id="pricing-overview" className="text-sm font-semibold uppercase text-foreground/55">Business overview</h3>
        <div className="mt-3 grid gap-px bg-white/10 sm:grid-cols-2 lg:grid-cols-4">
          <Metric icon={<BadgeIndianRupee />} label="Successful revenue" value={moneySummary(dashboard.metrics.revenueByCurrency)} />
          <Metric icon={<ChartNoAxesCombined />} label="MRR / ARR" value={`${moneySummary(dashboard.metrics.mrrByCurrency)} / ${moneySummary(dashboard.metrics.arrByCurrency)}`} />
          <Metric icon={<Users />} label="Paid / free users" value={`${dashboard.metrics.paidUsers} / ${dashboard.metrics.freeUsers}`} />
          <Metric icon={<Gauge />} label="ARPU" value={moneySummary(dashboard.metrics.arpuByCurrency)} />
          <Metric icon={<ReceiptText />} label="Plans active / total" value={`${dashboard.metrics.activePlans} / ${dashboard.metrics.totalPlans}`} />
          <Metric icon={<Tags />} label="Active coupons" value={String(dashboard.metrics.activeCoupons)} />
          <Metric icon={<ChartNoAxesCombined />} label="Upgrades / downgrades (30d)" value={`${dashboard.metrics.upgrades30d} / ${dashboard.metrics.downgrades30d}`} />
          <Metric icon={<Archive />} label="Cancellations / churn (30d)" value={`${dashboard.metrics.cancellations30d} / ${dashboard.metrics.churnRate.toFixed(1)}%`} />
        </div>
      </section>

      <section aria-labelledby="plan-performance">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 id="plan-performance" className="font-semibold">Plan performance</h3>
            <p className="mt-1 text-xs text-foreground/45">Subscriber counts come from users; revenue and payments include successful database transactions only.</p>
          </div>
        </div>
        <div className="mt-3 overflow-x-auto border border-white/10">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="bg-white/[0.04] text-xs text-foreground/50">
              <tr><th className="px-4 py-3">Plan</th><th className="px-4 py-3">Subscribers</th><th className="px-4 py-3">Successful payments</th><th className="px-4 py-3">Revenue</th><th className="px-4 py-3">Users</th></tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {dashboard.planPerformance.map((row) => (
                <tr key={row.planId}>
                  <td className="px-4 py-3 font-medium">{row.name}</td>
                  <td className="px-4 py-3">{row.subscribers}</td>
                  <td className="px-4 py-3">{row.payments}</td>
                  <td className="px-4 py-3">{moneySummary(row.revenueByCurrency)}</td>
                  <td className="px-4 py-3"><Link href={`/dashboard/admin/users?plan=${encodeURIComponent(row.planId)}`} className="text-brand-light hover:underline">View users</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="plan-catalog">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 id="plan-catalog" className="font-semibold">Plan catalog</h3>
            <p className="mt-1 text-xs text-foreground/45">Draft and hidden plans never appear in public pricing or checkout.</p>
          </div>
          <details className="border border-brand/30 bg-brand/[0.05]">
            <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm text-brand-light"><Plus className="h-4 w-4" /> Create plan</summary>
            <div className="w-[min(92vw,900px)] border-t border-white/10 p-4"><PlanForm /></div>
          </details>
        </div>
        <div className="mt-4 space-y-3">
          {dashboard.plans.map((plan) => <PlanEditor key={plan.id} plan={plan} />)}
        </div>
      </section>

      <section aria-labelledby="feature-access">
        <h3 id="feature-access" className="font-semibold">Feature access map</h3>
        <p className="mt-1 text-xs text-foreground/45">What each feature does, where users find it, and which configured plans include it.</p>
        <div className="mt-3 overflow-x-auto border border-white/10">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-white/[0.04] text-xs text-foreground/50"><tr><th className="px-4 py-3">Feature</th><th className="px-4 py-3">Why it matters</th><th className="px-4 py-3">Where</th><th className="px-4 py-3">Who has access</th></tr></thead>
            <tbody className="divide-y divide-white/10">
              {PRICING_FEATURES.map((feature) => (
                <tr key={feature.id}>
                  <td className="px-4 py-3 font-medium">{feature.label}</td>
                  <td className="px-4 py-3 text-foreground/60">Supports the user&apos;s job-readiness workflow.</td>
                  <td className="px-4 py-3 text-foreground/60">{feature.where}</td>
                  <td className="px-4 py-3">{dashboard.plans.filter((plan) => plan.features[feature.id]?.included).map((plan) => plan.name).join(", ") || "No plan"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="comparison-preview">
        <div className="flex items-center gap-2"><Eye className="h-4 w-4 text-brand-light" /><h3 id="comparison-preview" className="font-semibold">Public comparison preview</h3></div>
        <div className="mt-3 grid gap-px bg-white/10 md:grid-cols-2 xl:grid-cols-4">
          {dashboard.plans.filter((plan) => plan.status === "active").map((plan) => {
            const price = choosePlanPrice(plan);
            return (
              <div key={plan.id} className="bg-background p-4">
                <div className="flex items-start justify-between gap-2"><h4 className="font-medium">{plan.name}</h4>{plan.badge && <span className="bg-brand/15 px-2 py-0.5 text-[10px] text-brand-light">{plan.badge}</span>}</div>
                <p className="mt-2 text-xl font-semibold">{price ? formatPlanMoney(price.amount, price.currency) : "No price"}</p>
                <p className="mt-2 text-xs leading-relaxed text-foreground/50">{plan.description}</p>
                <ul className="mt-3 space-y-1 text-xs text-foreground/65">{plan.benefits.slice(0, 5).map((benefit) => <li key={benefit}>+ {benefit}</li>)}</ul>
              </div>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="coupons">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><h3 id="coupons" className="font-semibold">Coupons and discounts</h3><p className="mt-1 text-xs text-foreground/45">Coupons are validated during checkout and recorded only after a successful payment.</p></div>
          <details className="border border-white/10"><summary className="cursor-pointer list-none px-3 py-2 text-sm">Create coupon</summary><div className="w-[min(92vw,760px)] border-t border-white/10 p-4"><CouponForm plans={dashboard.plans} /></div></details>
        </div>
        <div className="mt-3 space-y-2">
          {dashboard.coupons.length === 0 && <p className="border border-dashed border-white/10 px-4 py-5 text-sm text-foreground/45">No coupons configured.</p>}
          {dashboard.coupons.map((coupon) => <CouponRow key={coupon.id} coupon={coupon} plans={dashboard.plans} />)}
        </div>
      </section>

      <section aria-labelledby="project-unlock">
        <h3 id="project-unlock" className="font-semibold">Project unlock pricing</h3>
        <p className="mt-1 text-xs text-foreground/45">Default price for pushing a library project to GitHub; individual projects may override it.</p>
        <form action={updateProjectUnlockPricingAction} className="mt-3 grid gap-4 border border-white/10 p-4 sm:grid-cols-[1fr_160px_auto] sm:items-end">
          <Field label="Amount in paise"><input name="amount" defaultValue={projectUnlock.amount} inputMode="numeric" min="0" className="field" /></Field>
          <Field label="Currency"><input name="currency" defaultValue={projectUnlock.currency} maxLength={3} className="field uppercase" /></Field>
          <label className="flex min-h-10 items-center gap-2 border border-white/10 px-3 text-xs text-foreground/60"><input name="isActive" type="checkbox" defaultChecked={projectUnlock.isActive} className="h-4 w-4 accent-brand" /> Require unlock</label>
          <button className="inline-flex items-center justify-center gap-2 bg-brand px-4 py-2.5 text-sm font-medium text-white sm:col-span-3 sm:justify-self-start"><Save className="h-4 w-4" /> Save project price</button>
        </form>
      </section>

      <section aria-labelledby="career-guidance-price">
        <h3 id="career-guidance-price" className="font-semibold">Career Launch 1:1 pricing</h3>
        <p className="mt-1 text-xs text-foreground/45">One-time price charged before a user selects an industry-mentor call slot.</p>
        <form action={updateCareerGuidancePricingAction} className="mt-3 grid gap-4 border border-white/10 p-4 sm:grid-cols-[1fr_160px_auto] sm:items-end">
          <Field label="Amount in paise"><input name="amount" defaultValue={careerGuidance.amount} inputMode="numeric" min="0" className="field" /></Field>
          <Field label="Currency"><input name="currency" defaultValue={careerGuidance.currency} maxLength={3} className="field uppercase" /></Field>
          <label className="flex min-h-10 items-center gap-2 border border-white/10 px-3 text-xs text-foreground/60"><input name="isActive" type="checkbox" defaultChecked={careerGuidance.isActive} className="h-4 w-4 accent-brand" /> Available for booking</label>
          <button className="inline-flex items-center justify-center gap-2 bg-brand px-4 py-2.5 text-sm font-medium text-white sm:col-span-3 sm:justify-self-start"><Save className="h-4 w-4" /> Save call price</button>
        </form>
      </section>
    </div>
  );
}

function Metric({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return <div className="bg-background p-4"><div className="flex items-center gap-2 text-xs text-foreground/45"><span className="[&>svg]:h-4 [&>svg]:w-4">{icon}</span>{label}</div><p className="mt-2 text-lg font-semibold">{value}</p></div>;
}

function PlanEditor({ plan }: { plan: SubscriptionPlan }) {
  const price = choosePlanPrice(plan);
  return (
    <details className="border border-white/10 bg-white/[0.015]">
      <summary className="grid cursor-pointer list-none gap-2 px-4 py-3 sm:grid-cols-[1fr_auto_auto_auto] sm:items-center">
        <div><span className="font-medium">{plan.name}</span><span className="ml-2 font-mono text-[10px] text-foreground/35">{plan.id}</span></div>
        <span className="text-sm">{price ? formatPlanMoney(price.amount, price.currency) : "No price"}</span>
        <span className="text-xs text-foreground/45">Order {plan.displayOrder}</span>
        <span className={`px-2 py-1 text-center text-[10px] uppercase ${plan.status === "active" ? "bg-emerald-400/10 text-emerald-300" : "bg-white/5 text-foreground/50"}`}>{plan.status}</span>
      </summary>
      <div className="border-t border-white/10 p-4">
        <PlanForm plan={plan} />
        <div className="mt-5 grid gap-3 border-t border-white/10 pt-4 lg:grid-cols-2">
          <form action={duplicateSubscriptionPlanAction} className="grid gap-2 sm:grid-cols-3">
            <input type="hidden" name="sourceId" value={plan.id} />
            <input name="newId" placeholder="new_plan_id" className="field" required />
            <input name="name" placeholder="New plan name" className="field" required />
            <input name="reason" placeholder="Reason for duplicate" className="field" required />
            <button className="inline-flex items-center justify-center gap-2 border border-white/10 px-3 py-2 text-xs sm:col-span-3 sm:justify-self-start"><Copy className="h-4 w-4" /> Duplicate as draft</button>
          </form>
          {plan.id !== "free" && (
            <form action={deleteSubscriptionPlanAction} className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
              <input type="hidden" name="planId" value={plan.id} />
              <Field label="Deletion reason"><input name="reason" placeholder="Required for audit" className="field" required /></Field>
              <ConfirmSubmitButton message={`Delete ${plan.name}? This works only when it has no users or payments.`} className="inline-flex h-10 items-center justify-center gap-2 border border-rose-500/25 px-3 text-xs text-rose-200 hover:bg-rose-500/10"><Trash2 className="h-4 w-4" /> Delete unused plan</ConfirmSubmitButton>
            </form>
          )}
        </div>
      </div>
    </details>
  );
}

function PlanForm({ plan }: { plan?: SubscriptionPlan }) {
  const feature = (id: string) => plan?.features[id] ?? { included: false, limit: null, period: null };
  return (
    <form action={saveSubscriptionPlanAction} className="space-y-6">
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <Field label="Internal plan ID"><input name="planId" defaultValue={plan?.id} readOnly={Boolean(plan)} placeholder="career_pro" className="field read-only:opacity-60" required /></Field>
        <Field label="Display name"><input name="name" defaultValue={plan?.name} className="field" required /></Field>
        <Field label="Badge"><input name="badge" defaultValue={plan?.badge ?? ""} placeholder="Popular" className="field" /></Field>
        <Field label="Display order"><input name="displayOrder" defaultValue={plan?.displayOrder ?? 40} type="number" min="0" className="field" required /></Field>
        <Field label="Status"><select name="status" defaultValue={plan?.status ?? "draft"} className="field"><option value="active">Active</option><option value="draft">Draft</option><option value="hidden">Hidden</option><option value="archived">Archived</option></select></Field>
        <Field label="Currency"><input name="currency" defaultValue={plan?.currency ?? "INR"} maxLength={3} className="field uppercase" required /></Field>
        <Field label="Trial days"><input name="trialDays" defaultValue={plan?.trialDays ?? 0} type="number" min="0" max="365" className="field" /></Field>
        <Field label="Tax percent"><input name="taxPercent" defaultValue={plan?.taxPercent ?? 0} type="number" min="0" max="100" step="0.01" className="field" /></Field>
        <label className="md:col-span-2 xl:col-span-4"><span className="mb-1.5 block text-xs font-medium text-foreground/55">Description</span><textarea name="description" defaultValue={plan?.description} rows={2} maxLength={500} className="field resize-y" /></label>
      </div>

      <div>
        <h4 className="text-xs font-semibold uppercase text-foreground/50">Billing periods (minor units / paise)</h4>
        <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {(["monthly", "quarterly", "yearly", "lifetime", "trial"] as const).map((period) => <Field key={period} label={period}><input name={`${period}Price`} defaultValue={plan?.prices[period] ?? ""} type="number" min="0" placeholder="Not offered" className="field" /></Field>)}
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <div>
          <h4 className="text-xs font-semibold uppercase text-foreground/50">Feature access</h4>
          <div className="mt-2 divide-y divide-white/10 border border-white/10">
            {PRICING_FEATURES.map((item) => (
              <div key={item.id} className="grid gap-2 px-3 py-2 sm:grid-cols-[1fr_90px_120px] sm:items-center">
                <label className="flex items-center gap-2 text-sm"><input name={`feature_${item.id}`} type="checkbox" defaultChecked={feature(item.id).included} className="h-4 w-4 accent-brand" />{item.label}</label>
                <input name={`feature_limit_${item.id}`} defaultValue={feature(item.id).limit ?? ""} type="number" min="0" placeholder="Limit" className="field" aria-label={`${item.label} limit`} />
                <input name={`feature_period_${item.id}`} defaultValue={feature(item.id).period ?? ""} placeholder="per month" className="field" aria-label={`${item.label} period`} />
              </div>
            ))}
          </div>
        </div>
        <div>
          <h4 className="text-xs font-semibold uppercase text-foreground/50">Daily usage limits</h4>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {USAGE_LIMIT_FEATURES.map((item) => <Field key={item} label={item.replaceAll("_", " ")}><input name={`usage_${item}`} defaultValue={plan?.usageLimits[item] ?? ""} type="number" min="0" placeholder="Unlimited" className="field" /></Field>)}
          </div>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <label><span className="mb-1.5 block text-xs font-medium text-foreground/55">Benefits (one per line)</span><textarea name="benefits" defaultValue={plan?.benefits.join("\n")} rows={7} className="field resize-y" /></label>
        <div><h4 className="mb-2 text-xs font-semibold uppercase text-foreground/50">AI limits</h4><div className="space-y-2">{["daily_requests", "monthly_requests", "max_output_tokens", "concurrent_requests"].map((key) => <Field key={key} label={key.replaceAll("_", " ")}><input name={`ai_${key}`} defaultValue={plan?.aiLimits[key] ?? ""} type="number" min="0" className="field" /></Field>)}</div></div>
        <div><h4 className="mb-2 text-xs font-semibold uppercase text-foreground/50">Storage and support</h4><div className="space-y-2">{["resume_upload_mb", "storage_mb", "project_upload_mb"].map((key) => <Field key={key} label={key.replaceAll("_", " ")}><input name={`storage_${key}`} defaultValue={plan?.storageLimits[key] ?? ""} type="number" min="0" className="field" /></Field>)}<Field label="Support level"><input name="supportLevel" defaultValue={plan?.supportLevel ?? "standard"} className="field" /></Field></div></div>
      </div>

      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <Field label="Reason for this change"><input name="reason" placeholder="Required for the audit trail" className="field" required /></Field>
        <button className="inline-flex h-10 items-center justify-center gap-2 bg-brand px-4 text-sm font-medium text-white"><Save className="h-4 w-4" /> Save plan</button>
      </div>
    </form>
  );
}

function CouponRow({ coupon, plans }: { coupon: PricingCoupon; plans: SubscriptionPlan[] }) {
  return (
    <details className="border border-white/10">
      <summary className="grid cursor-pointer list-none gap-2 px-4 py-3 sm:grid-cols-[1fr_auto_auto_auto] sm:items-center">
        <div><span className="font-mono font-semibold">{coupon.code}</span><span className="ml-2 text-xs text-foreground/45">{coupon.description}</span></div>
        <span className="text-sm">{coupon.discountType === "percent" ? `${coupon.discountValue}%` : formatPlanMoney(coupon.discountValue, coupon.currency)}</span>
        <span className="text-xs text-foreground/45">{coupon.redemptionCount} uses / {coupon.uniqueUsers} users</span>
        <span className={coupon.isActive ? "text-xs text-emerald-300" : "text-xs text-foreground/40"}>{coupon.isActive ? "Active" : "Disabled"}</span>
      </summary>
      <div className="border-t border-white/10 p-4">
        <CouponForm coupon={coupon} plans={plans} />
        <form action={setPricingCouponActiveAction} className="mt-4 flex flex-wrap items-end gap-2 border-t border-white/10 pt-4">
          <input type="hidden" name="couponId" value={coupon.id} /><input type="hidden" name="isActive" value={String(!coupon.isActive)} />
          <Field label="Reason"><input name="reason" className="field" required placeholder="Required for audit" /></Field>
          <ConfirmSubmitButton message={`${coupon.isActive ? "Disable" : "Enable"} coupon ${coupon.code}?`} className="h-10 border border-white/10 px-3 text-xs hover:bg-white/5">{coupon.isActive ? "Disable" : "Enable"} coupon</ConfirmSubmitButton>
        </form>
      </div>
    </details>
  );
}

function CouponForm({ coupon, plans }: { coupon?: PricingCoupon; plans: SubscriptionPlan[] }) {
  return (
    <form action={savePricingCouponAction} className="space-y-4">
      {coupon && <input type="hidden" name="couponId" value={coupon.id} />}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Code"><input name="code" defaultValue={coupon?.code} className="field uppercase" required /></Field>
        <Field label="Discount type"><select name="discountType" defaultValue={coupon?.discountType ?? "percent"} className="field"><option value="percent">Percent</option><option value="fixed">Fixed minor units</option></select></Field>
        <Field label="Discount value"><input name="discountValue" defaultValue={coupon?.discountValue ?? ""} type="number" min="1" className="field" required /></Field>
        <Field label="Currency"><input name="currency" defaultValue={coupon?.currency ?? "INR"} maxLength={3} className="field uppercase" required /></Field>
        <Field label="Maximum redemptions"><input name="maxRedemptions" defaultValue={coupon?.maxRedemptions ?? ""} type="number" min="1" placeholder="Unlimited" className="field" /></Field>
        <Field label="Per-user limit"><input name="maxPerUser" defaultValue={coupon?.maxPerUser ?? 1} type="number" min="1" className="field" /></Field>
        <Field label="Starts at"><input name="startsAt" defaultValue={toLocalDate(coupon?.startsAt)} type="datetime-local" className="field" /></Field>
        <Field label="Expires at"><input name="expiresAt" defaultValue={toLocalDate(coupon?.expiresAt)} type="datetime-local" className="field" /></Field>
        <label className="sm:col-span-2 lg:col-span-4"><span className="mb-1.5 block text-xs font-medium text-foreground/55">Description</span><input name="description" defaultValue={coupon?.description} className="field" /></label>
        <Field label="Eligible plan IDs"><input name="eligiblePlanIds" defaultValue={coupon?.eligiblePlanIds.join(", ")} placeholder={plans.map((plan) => plan.id).join(", ")} className="field" /></Field>
        <Field label="Eligible user IDs"><input name="eligibleUserIds" defaultValue={coupon?.eligibleUserIds.join(", ")} placeholder="Empty means everyone" className="field" /></Field>
        <label className="flex min-h-10 items-center gap-2 border border-white/10 px-3 text-xs"><input name="isActive" type="checkbox" defaultChecked={coupon?.isActive ?? true} className="h-4 w-4 accent-brand" /> Active</label>
      </div>
      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end"><Field label="Reason for this change"><input name="reason" className="field" required placeholder="Required for audit" /></Field><button className="inline-flex h-10 items-center justify-center gap-2 bg-brand px-4 text-sm text-white"><Save className="h-4 w-4" /> Save coupon</button></div>
    </form>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label><span className="mb-1.5 block text-xs font-medium capitalize text-foreground/55">{label}</span>{children}</label>;
}

function toLocalDate(value?: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function moneySummary(amounts: Record<string, number>): string {
  const entries = Object.entries(amounts);
  if (entries.length === 0) return formatPlanMoney(0, "INR");
  return entries.map(([currency, amount]) => formatPlanMoney(amount, currency)).join(" + ");
}
