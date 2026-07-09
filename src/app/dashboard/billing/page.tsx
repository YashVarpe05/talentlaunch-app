import { ensureAppUser } from "@/lib/users";
import { PLAN_LABEL } from "@/lib/plans";
import { isPaymentsConfigured } from "@/lib/razorpay";
import { PlansGrid } from "@/components/billing/plans";

export const metadata = {
  title: "Billing",
  description: "One-time plan upgrades — pay once, keep the features forever.",
};

export default async function BillingPage() {
  const user = await ensureAppUser();
  const currentPlan = user?.current_plan ?? "free";
  const paymentsConfigured = await isPaymentsConfigured();

  return (
    <div className="mx-auto max-w-4xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Billing</h1>
          <p className="mt-1 text-sm text-foreground/55">
            One-time upgrades — pay once, keep the features.
          </p>
        </div>
        <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs">
          Current: <span className="font-medium text-brand-light">{PLAN_LABEL[currentPlan]}</span>
        </span>
      </div>

      {!paymentsConfigured && (
        <p className="mt-4 rounded-lg border border-amber-400/20 bg-amber-400/[0.06] px-3 py-2 text-xs text-amber-300/80">
          Dev mode — Razorpay keys aren&apos;t set, so “Upgrade” flips your plan instantly with no
          charge (lets you test the locked features). Add <code>NEXT_PUBLIC_RAZORPAY_KEY_ID</code> +{" "}
          <code>RAZORPAY_KEY_SECRET</code> for real checkout.
        </p>
      )}

      <div className="mt-8">
        <PlansGrid currentPlan={currentPlan} mock={!paymentsConfigured} />
      </div>
    </div>
  );
}
