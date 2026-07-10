import { ensureAppUser } from "@/lib/users";
import { getSubscriptionPlan } from "@/lib/pricing";
import { UserProfile } from "@clerk/nextjs";
import { DeleteAccountButton } from "@/components/delete-account-button";

export const metadata = {
  title: "Settings",
  description: "Manage your account, view your plan, and account settings.",
};

export default async function SettingsPage() {
  const user = await ensureAppUser();
  const plan = user?.current_plan ?? "free";
  const configuredPlan = await getSubscriptionPlan(plan);

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
      <p className="mt-1 text-sm text-foreground/55">
        Manage your account and preferences.
      </p>

      {/* Profile info */}
      <div className="mt-8 rounded-2xl border border-white/10 bg-white/[0.02] p-6">
        <h2 className="text-sm font-medium text-foreground/70">Profile</h2>
        <dl className="mt-4 space-y-3">
          <div className="flex items-center justify-between text-sm">
            <dt className="text-foreground/50">Name</dt>
            <dd className="font-medium">{user?.name ?? "—"}</dd>
          </div>
          <div className="flex items-center justify-between text-sm">
            <dt className="text-foreground/50">Email</dt>
            <dd className="font-medium">{user?.email ?? "—"}</dd>
          </div>
          <div className="flex items-center justify-between text-sm">
            <dt className="text-foreground/50">Plan</dt>
            <dd>
              <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-medium text-brand-light">
                {configuredPlan?.name ?? plan}
              </span>
            </dd>
          </div>
        </dl>
      </div>

      {/* Clerk account management */}
      <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.02] p-6">
        <h2 className="text-sm font-medium text-foreground/70">Account management</h2>
        <p className="mt-2 text-sm text-foreground/50">
          Update your name, email, password, and connected accounts via Clerk.
        </p>
        <div className="mt-4 overflow-hidden rounded-xl">
          <UserProfile
            routing="hash"
            appearance={{
              elements: {
                rootBox: "w-full",
                cardBox: "shadow-none border-0",
              },
            }}
          />
        </div>
      </div>

      {/* Danger zone */}
      <div className="mt-6 rounded-2xl border border-red-500/20 bg-red-500/[0.03] p-6">
        <h2 className="text-sm font-medium text-red-400/80">Danger zone</h2>
        <p className="mt-2 text-sm text-foreground/50">
          Permanently delete your account and all associated data. This action
          cannot be undone.
        </p>
        <div className="mt-4">
          <DeleteAccountButton />
        </div>
      </div>
    </div>
  );
}
