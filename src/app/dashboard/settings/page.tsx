import { ensureAppUser } from "@/lib/users";
import { getSubscriptionPlan } from "@/lib/pricing";
import { UserProfile } from "@clerk/nextjs";
import { DeleteAccountButton } from "@/components/delete-account-button";
import { getUserSettings } from "@/lib/user-settings";
import { updateUserSettingsAction } from "./actions";

export const metadata = {
  title: "Settings",
  description: "Manage your account, view your plan, and account settings.",
};

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const user = await ensureAppUser();
  const plan = user?.current_plan ?? "free";
  const [configuredPlan, settings, query] = await Promise.all([
    getSubscriptionPlan(plan),
    user ? getUserSettings(user.id) : null,
    searchParams,
  ]);

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
      <p className="mt-1 text-sm text-foreground/55">
        Manage your account and preferences.
      </p>
      {query.saved && <p className="mt-4 border border-emerald-400/25 bg-emerald-400/[0.06] px-3 py-2 text-sm text-emerald-200">Preferences saved.</p>}
      {query.error && <p className="mt-4 border border-rose-400/25 bg-rose-400/[0.06] px-3 py-2 text-sm text-rose-200">{query.error}</p>}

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

      {settings && <div className="mt-6 rounded-lg border border-ui p-6">
        <h2 className="text-sm font-medium">TalentLaunch preferences</h2>
        <p className="mt-2 text-sm text-muted">These settings are stored with your TalentLaunch profile and are visible to authorized administrators.</p>
        <form action={updateUserSettingsAction} className="mt-5 space-y-4">
          <label className="block text-xs text-muted">Time zone<input className="field mt-1 w-full" name="timezone" defaultValue={settings.timezone} maxLength={100} required /></label>
          <div className="grid gap-3 sm:grid-cols-3">
            <Preference name="emailNotifications" label="Account notifications" defaultChecked={settings.emailNotifications} />
            <Preference name="weeklyDigest" label="Weekly career digest" defaultChecked={settings.weeklyDigest} />
            <Preference name="productUpdates" label="Product updates" defaultChecked={settings.productUpdates} />
          </div>
          <button className="inline-flex h-10 items-center justify-center rounded-md bg-brand px-4 text-sm font-medium text-white hover:bg-brand/90">Save preferences</button>
        </form>
      </div>}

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

function Preference({ name, label, defaultChecked }: { name: string; label: string; defaultChecked: boolean }) {
  return <label className="flex min-h-12 items-center gap-3 rounded-md border border-ui px-3 text-xs text-muted"><input type="checkbox" name={name} defaultChecked={defaultChecked} className="h-4 w-4 accent-brand" />{label}</label>;
}
