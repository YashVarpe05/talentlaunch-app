"use client";

import { useState } from "react";
import { Check, CreditCard } from "lucide-react";
import { useRouter } from "next/navigation";
import { loadRazorpayCheckout } from "@/lib/razorpay-client";

export type BillingPlanView = {
  id: string;
  name: string;
  description: string;
  badge: string | null;
  displayOrder: number;
  taxPercent: number;
  benefits: string[];
  priceOptions: { period: string; label: string; amount: number; display: string }[];
};

export function PlansGrid({
  currentPlan,
  currentPlanOrder,
  plans,
  mock,
}: {
  currentPlan: string;
  currentPlanOrder: number;
  plans: BillingPlanView[];
  mock: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [couponCode, setCouponCode] = useState("");
  const [periods, setPeriods] = useState<Record<string, string>>(() => Object.fromEntries(
    plans.map((plan) => [plan.id, plan.priceOptions[0]?.period ?? "lifetime"]),
  ));

  async function upgrade(planId: string) {
    setBusy(planId);
    setError("");
    try {
      const res = await fetch("/api/payments/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId, billingPeriod: periods[planId], couponCode: couponCode.trim() || undefined }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not start checkout.");
        return;
      }
      if (data.mock) {
        router.refresh();
        return;
      }
      const ok = await loadRazorpayCheckout();
      if (!ok || !window.Razorpay) {
        setError("Could not load the payment window. Check your connection.");
        return;
      }
      const checkout = new window.Razorpay({
        key: data.keyId,
        amount: data.amount,
        currency: data.currency,
        order_id: data.orderId,
        name: "Talent Launch",
        description: data.planLabel,
        theme: { color: "#3d81e3" },
        handler: async (response) => {
          const verification = await fetch("/api/payments/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(response),
          });
          const result = await verification.json().catch(() => ({}));
          if (verification.ok && result.ok) router.refresh();
          else if (result.pending) setError("Payment received. Your plan is being activated; refresh in a moment.");
          else setError("Payment was captured but verification is still pending.");
        },
      });
      checkout.open();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <div className="mb-5 flex max-w-sm items-end gap-2">
        <label className="min-w-0 flex-1 text-xs text-foreground/55">
          Coupon code
          <input
            value={couponCode}
            onChange={(event) => setCouponCode(event.target.value.toUpperCase())}
            placeholder="Optional"
            className="field mt-1.5 uppercase"
          />
        </label>
      </div>
      {error && <p className="mb-4 border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-300">{error}</p>}
      <div className="grid gap-4 md:grid-cols-3">
        {plans.map((plan) => {
          const selected = plan.priceOptions.find((option) => option.period === periods[plan.id]) ?? plan.priceOptions[0];
          const isCurrent = currentPlan === plan.id;
          const canRenew = isCurrent && selected?.period !== "lifetime";
          const owned = !canRenew && (isCurrent || currentPlanOrder >= plan.displayOrder);
          return (
            <article key={plan.id} className={`flex flex-col border p-5 ${owned ? "border-brand/40 bg-brand/[0.06]" : "border-white/10 bg-white/[0.02]"}`}>
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-medium">{plan.name}</h3>
                {(isCurrent || owned || plan.badge) && (
                  <span className="bg-brand/15 px-2 py-0.5 text-[10px] font-medium text-brand-light">{isCurrent ? "Active" : owned ? "Included" : plan.badge}</span>
                )}
              </div>
              <p className="mt-2 text-2xl font-semibold">{selected?.display ?? "Contact us"}</p>
              {plan.taxPercent > 0 && <p className="mt-1 text-xs text-foreground/45">Plus {plan.taxPercent}% tax at checkout</p>}
              {plan.priceOptions.length > 1 && (
                <select
                  value={selected?.period}
                  onChange={(event) => setPeriods((current) => ({ ...current, [plan.id]: event.target.value }))}
                  className="field mt-3"
                  aria-label={`${plan.name} billing period`}
                >
                  {plan.priceOptions.map((option) => <option key={option.period} value={option.period}>{option.label}</option>)}
                </select>
              )}
              <p className="mt-3 text-sm text-foreground/55">{plan.description}</p>
              <ul className="mt-4 flex-1 space-y-2 text-sm text-foreground/70">
                {plan.benefits.map((benefit) => (
                  <li key={benefit} className="flex items-start gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />{benefit}</li>
                ))}
              </ul>
              <button
                onClick={() => upgrade(plan.id)}
                disabled={owned || busy === plan.id || !selected}
                className="mt-5 inline-flex items-center justify-center gap-2 bg-brand px-5 py-2.5 text-sm font-medium text-white hover:bg-brand/90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <CreditCard className="h-4 w-4" />
                {owned ? "Included" : busy === plan.id ? "Starting..." : canRenew ? "Renew plan" : mock ? "Activate (dev)" : "Choose plan"}
              </button>
            </article>
          );
        })}
      </div>
    </div>
  );
}
