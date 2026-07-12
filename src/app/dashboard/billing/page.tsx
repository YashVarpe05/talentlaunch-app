import { ensureAppUser } from "@/lib/users";
import { isPaymentsConfigured } from "@/lib/razorpay";
import { formatPlanMoney, getSubscriptionPlan, listSubscriptionPlans, type BillingPeriod } from "@/lib/pricing";
import { PlansGrid, type BillingPlanView } from "@/components/billing/plans";
import { isLocalPlaywrightRuntime } from "@/lib/runtime-mode";
import { getUserBillingSummary } from "@/lib/user-billing";

export const metadata = {
  title: "Billing",
  description: "Choose the Talent Launch plan and billing period that fits your workflow.",
};

const PERIOD_LABELS: Record<BillingPeriod, string> = {
  monthly: "Monthly",
  quarterly: "Quarterly",
  yearly: "Yearly",
  lifetime: "Lifetime",
  trial: "Trial",
};

export default async function BillingPage() {
  const user = await ensureAppUser();
  const currentPlanId = user?.current_plan ?? "free";
  const [paymentsConfigured, plans, currentPlan, billing] = await Promise.all([
    isPaymentsConfigured(),
    listSubscriptionPlans(),
    getSubscriptionPlan(currentPlanId),
    user ? getUserBillingSummary(user.id) : Promise.resolve(null),
  ]);
  const mockCheckout =
    !paymentsConfigured &&
    (process.env.NODE_ENV !== "production" || isLocalPlaywrightRuntime());
  const planViews: BillingPlanView[] = plans
    .filter((plan) => plan.id !== "free")
    .map((plan) => ({
      id: plan.id,
      name: plan.name,
      description: plan.description,
      badge: plan.badge,
      displayOrder: plan.displayOrder,
      taxPercent: plan.taxPercent,
      benefits: plan.benefits,
      priceOptions: (Object.entries(plan.prices) as [BillingPeriod, number | null][])
        .filter((entry): entry is [BillingPeriod, number] => entry[1] !== null)
        .map(([period, amount]) => ({
          period,
          label: PERIOD_LABELS[period],
          amount,
          display: `${formatPlanMoney(amount, plan.currency)}${period === "lifetime" ? " once" : ` / ${period}`}`,
        })),
    }));

  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Billing</h1>
          <p className="mt-1 text-sm text-foreground/55">Prices and access are managed from one verified plan catalog.</p>
        </div>
        <span className="border border-white/10 bg-white/5 px-3 py-1.5 text-xs">
          Current: <span className="font-medium text-brand-light">{currentPlan?.name ?? currentPlanId}</span>
        </span>
      </div>

      {!paymentsConfigured && (
        <p className="mt-4 border border-amber-400/20 bg-amber-400/[0.06] px-3 py-2 text-xs text-amber-300/80">
          {mockCheckout
            ? "Development mode is active. Checkout activates plans without a real Razorpay charge."
            : "Paid checkout is temporarily unavailable. Configure Razorpay before accepting paid plans."}
        </p>
      )}

      {billing && <section className="mt-7 border-y border-ui py-5">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <BillingValue label="Subscription" value={billing.subscription.status.replaceAll("_", " ")} />
          <BillingValue label="Started" value={formatDate(billing.subscription.startedAt)} />
          <BillingValue label="Renews" value={formatDate(billing.subscription.renewalAt)} />
          <BillingValue label="Expires" value={formatDate(billing.subscription.expiresAt)} />
        </div>
        <details className="mt-5">
          <summary className="cursor-pointer text-sm font-medium">Payment history ({billing.payments.length})</summary>
          <div className="mt-3 overflow-x-auto border border-ui">
            <table className="w-full min-w-[760px] text-left text-xs"><thead className="bg-white/[0.03] text-subtle"><tr><th className="px-3 py-2">Date</th><th className="px-3 py-2">Item</th><th className="px-3 py-2">Amount</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Provider</th><th className="px-3 py-2">Transaction</th></tr></thead><tbody>{billing.payments.map((payment) => <tr key={payment.id} className="border-t border-ui"><td className="px-3 py-2">{formatDate(payment.createdAt)}</td><td className="px-3 py-2">{payment.item.replaceAll("_", " ")}</td><td className="px-3 py-2">{formatPlanMoney(payment.amount, payment.currency)}</td><td className="px-3 py-2 capitalize">{payment.status}</td><td className="px-3 py-2 capitalize">{payment.provider}</td><td className="px-3 py-2 font-mono">{payment.transactionId ?? payment.orderId ?? "-"}</td></tr>)}{!billing.payments.length && <tr><td colSpan={6} className="px-3 py-6 text-center text-muted">No payment records yet.</td></tr>}</tbody></table>
          </div>
        </details>
      </section>}

      <div className="mt-8">
        <PlansGrid currentPlan={currentPlanId} currentPlanOrder={currentPlan?.displayOrder ?? 0} plans={planViews} mock={mockCheckout} />
      </div>

      <section className="mt-10" aria-labelledby="one-time-services">
        <h2 id="one-time-services" className="text-lg font-semibold">One-time expert services</h2>
        <Card className="mt-3 flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-ui bg-surface-raised text-brand-light"><UserRoundCheck className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1"><h3 className="font-semibold">Career Launch 1:1</h3><p className="mt-1 text-sm text-muted">A focused Resume, LinkedIn, GitHub, career direction, and learning-roadmap session with an industry mentor.</p></div>
          <Link href="/dashboard/guidance" className={buttonStyles({ variant: "secondary", className: "shrink-0" })}>View session<ArrowRight className="h-4 w-4" /></Link>
        </Card>
      </section>
    </div>
  );
}

function BillingValue({ label, value }: { label: string; value: string }) {
  return <div><p className="text-xs text-subtle">{label}</p><p className="mt-1 text-sm font-medium capitalize">{value}</p></div>;
}

function formatDate(value: string | null): string {
  if (!value) return "Not scheduled";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not available" : new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(date);
}
import Link from "next/link";
import { ArrowRight, UserRoundCheck } from "lucide-react";
import { Card } from "@/components/ui/card";
import { buttonStyles } from "@/components/ui/button";
