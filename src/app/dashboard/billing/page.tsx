import { ensureAppUser } from "@/lib/users";
import { isPaymentsConfigured } from "@/lib/razorpay";
import { formatPlanMoney, getSubscriptionPlan, listSubscriptionPlans, type BillingPeriod } from "@/lib/pricing";
import { PlansGrid, type BillingPlanView } from "@/components/billing/plans";
import { isLocalPlaywrightRuntime } from "@/lib/runtime-mode";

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
  const [paymentsConfigured, plans, currentPlan] = await Promise.all([
    isPaymentsConfigured(),
    listSubscriptionPlans(),
    getSubscriptionPlan(currentPlanId),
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

      <div className="mt-8">
        <PlansGrid currentPlan={currentPlanId} currentPlanOrder={currentPlan?.displayOrder ?? 0} plans={planViews} mock={mockCheckout} />
      </div>
    </div>
  );
}
