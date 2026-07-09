import { getCurrentAdmin } from "@/lib/admin";
import { getProjectUnlockPricing } from "@/lib/admin-config";
import { updateProjectUnlockPricingAction } from "./actions";

export default async function AdminPricingPage({
  searchParams,
}: {
  searchParams: Promise<{ updated?: string; error?: string }>;
}) {
  const admin = await getCurrentAdmin();
  if (!admin) return null;
  const [params, pricing] = await Promise.all([searchParams, getProjectUnlockPricing()]);
  const message = params.error ?? params.updated;

  return (
    <div className="max-w-3xl">
      <h2 className="text-xl font-semibold">Pricing</h2>
      <p className="mt-1 text-sm text-foreground/50">
        This controls the default project unlock price. Admin project templates can override it.
      </p>

      {message && (
        <p className={`mt-4 rounded-lg border px-4 py-2 text-sm ${params.error ? "border-rose-500/30 bg-rose-500/10 text-rose-300" : "border-emerald-400/25 bg-emerald-400/[0.07] text-emerald-300"}`}>
          {message}
        </p>
      )}

      <form action={updateProjectUnlockPricingAction} className="mt-5 rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <label>
            <span className="mb-1.5 block text-xs font-medium text-foreground/55">Amount in paise</span>
            <input name="amount" defaultValue={pricing.amount} inputMode="numeric" className="field" />
          </label>
          <label>
            <span className="mb-1.5 block text-xs font-medium text-foreground/55">Currency</span>
            <input name="currency" defaultValue={pricing.currency} className="field" />
          </label>
        </div>
        <label className="mt-4 flex items-center gap-2 rounded-xl border border-white/10 bg-black/15 px-3 py-2 text-xs text-foreground/60">
          <input name="isActive" type="checkbox" defaultChecked={pricing.isActive} className="h-4 w-4 accent-brand" />
          Require unlock entitlement before GitHub project push
        </label>
        <p className="mt-3 text-xs text-foreground/40">
          Current display price: {pricing.currency === "INR" ? "₹" : pricing.currency}{" "}
          {Math.round(pricing.amount / 100).toLocaleString("en-IN")}
        </p>
        <button className="mt-5 rounded-full bg-brand px-5 py-2.5 text-sm font-medium text-white hover:bg-brand/90">
          Save pricing
        </button>
      </form>
    </div>
  );
}
