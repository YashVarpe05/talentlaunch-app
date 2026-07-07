"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PLANS, planRank, type PaidPlanId, type Plan } from "@/lib/plans";

type RazorpayOptions = {
  key: string;
  amount: number;
  currency: string;
  order_id: string;
  name: string;
  description: string;
  handler: (r: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => void;
  theme?: { color?: string };
};
declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => { open: () => void };
  }
}

function loadRazorpay(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Razorpay) return resolve(true);
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}

export function PlansGrid({ currentPlan, mock }: { currentPlan: Plan; mock: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<PaidPlanId | null>(null);
  const [error, setError] = useState("");

  async function upgrade(planId: PaidPlanId) {
    setBusy(planId);
    setError("");
    try {
      const res = await fetch("/api/payments/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not start checkout.");
        return;
      }

      // Mock mode → plan already upgraded server-side.
      if (data.mock) {
        router.refresh();
        return;
      }

      // Real Razorpay Checkout.
      const ok = await loadRazorpay();
      if (!ok || !window.Razorpay) {
        setError("Couldn't load the payment window. Check your connection.");
        return;
      }
      const rzp = new window.Razorpay({
        key: data.keyId,
        amount: data.amount,
        currency: data.currency,
        order_id: data.orderId,
        name: "Talent Launch",
        description: data.planLabel,
        theme: { color: "#3d81e3" },
        handler: async (r) => {
          const v = await fetch("/api/payments/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(r),
          });
          const data = await v.json().catch(() => ({}));
          if (v.ok && data.ok) {
            router.refresh();
          } else if (data.pending) {
            setError("Payment received — your plan is being activated. Refresh in a moment.");
          } else {
            setError("Payment captured but verification failed — refresh in a moment.");
          }
        },
      });
      rzp.open();
    } catch {
      setError("Something went wrong — please try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      {error && (
        <p className="mb-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-300">
          {error}
        </p>
      )}
      <div className="grid gap-4 md:grid-cols-3">
        {(Object.values(PLANS) as (typeof PLANS)[PaidPlanId][]).map((p) => {
          const owned = planRank(currentPlan) >= planRank(p.id);
          const isBusy = busy === p.id;
          return (
            <div
              key={p.id}
              className={`flex flex-col rounded-2xl border p-5 ${
                owned ? "border-brand/40 bg-brand/[0.06]" : "border-white/10 bg-white/[0.02]"
              }`}
            >
              <div className="flex items-center justify-between">
                <h3 className="font-medium">{p.label}</h3>
                {owned && (
                  <span className="rounded-full bg-brand/20 px-2 py-0.5 text-[10px] font-medium text-brand-light">
                    Active
                  </span>
                )}
              </div>
              <p className="mt-2 text-2xl font-semibold">{p.inr}</p>
              <p className="mt-2 text-sm text-foreground/55">{p.blurb}</p>
              <ul className="mt-4 flex-1 space-y-2 text-sm text-foreground/70">
                {p.perks.map((perk) => (
                  <li key={perk} className="flex items-start gap-2">
                    <span className="mt-0.5 text-brand-light">✓</span>
                    {perk}
                  </li>
                ))}
              </ul>
              <button
                onClick={() => upgrade(p.id)}
                disabled={owned || isBusy}
                className="mt-5 rounded-full bg-brand px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-brand/90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {owned
                  ? "Included"
                  : isBusy
                    ? "Starting…"
                    : mock
                      ? "Upgrade (dev)"
                      : `Upgrade · ${p.inr}`}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
