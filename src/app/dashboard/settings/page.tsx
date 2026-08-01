import { UserProfile } from "@clerk/nextjs";
import {
  CircleUserRound,
  CreditCard,
  Mail,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  TriangleAlert,
  UserRound,
} from "lucide-react";
import type { ReactNode } from "react";

import { DeleteAccountButton } from "@/components/delete-account-button";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { FormField, Input } from "@/components/ui/form";
import { Page, PageHeader } from "@/components/ui/page";
import { getSubscriptionPlan } from "@/lib/pricing";
import { getUserSettings } from "@/lib/user-settings";
import { ensureAppUser } from "@/lib/users";

import { updateUserSettingsAction } from "./actions";

export const metadata = {
  title: "Settings",
  description: "Manage your Talent Launch profile, preferences, and account security.",
};

const SECTIONS = [
  { href: "#profile", label: "Profile", icon: CircleUserRound },
  { href: "#preferences", label: "Preferences", icon: SlidersHorizontal },
  { href: "#account-security", label: "Account & security", icon: ShieldCheck },
  { href: "#danger-zone", label: "Danger zone", icon: TriangleAlert },
] as const;

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const user = await ensureAppUser();
  const plan = user?.current_plan ?? "free";
  const [configuredPlan, settings, query] = await Promise.all([
    getSubscriptionPlan(plan),
    user ? getUserSettings(user.id) : null,
    searchParams,
  ]);
  const planName = configuredPlan?.name ?? plan;

  return (
    <Page className="pb-16">
      <div className="mx-auto max-w-6xl">
        <PageHeader
          eyebrow="Account"
          title="Settings"
          description="Keep your Talent Launch profile, communication preferences, and secure account controls in one place."
          actions={(
            <span className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-ui bg-surface-raised px-3 text-xs text-muted">
              <CreditCard className="h-3.5 w-3.5 text-brand-light" aria-hidden="true" />
              Current plan
              <span className="font-medium text-foreground">{planName}</span>
            </span>
          )}
        />

        {query.saved && (
          <Alert tone="success" title="Preferences saved" className="mt-5">
            Your workspace preferences are up to date.
          </Alert>
        )}
        {query.error && (
          <Alert tone="danger" title="Preferences not saved" className="mt-5">
            {query.error}
          </Alert>
        )}

        <div className="mt-8 grid gap-8 lg:grid-cols-[190px_minmax(0,1fr)] lg:items-start xl:gap-12">
          <aside className="min-w-0 lg:sticky lg:top-24">
            <p className="mb-2 text-xs font-medium text-muted">On this page</p>
            <nav className="grid grid-cols-2 gap-1 border-y border-ui py-2 lg:grid-cols-1 lg:border-y-0 lg:py-0" aria-label="Settings sections">
              {SECTIONS.map(({ href, label, icon: Icon }) => (
                <a
                  key={href}
                  href={href}
                  className="group flex min-h-11 min-w-0 items-center gap-2.5 rounded-lg px-3 text-sm text-muted transition-colors duration-150 hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/55 motion-reduce:transition-none"
                >
                  <Icon className="h-4 w-4 shrink-0 text-subtle transition-colors duration-150 group-hover:text-brand-light motion-reduce:transition-none" aria-hidden="true" />
                  <span className="truncate">{label}</span>
                </a>
              ))}
            </nav>
            <p className="mt-4 hidden text-xs leading-5 text-subtle lg:block">
              Identity and security changes stay inside the verified account controls.
            </p>
          </aside>

          <div className="min-w-0 space-y-10 sm:space-y-12">
            <section id="profile" className="scroll-mt-24" aria-labelledby="profile-heading">
              <SectionHeading
                id="profile-heading"
                icon={<CircleUserRound className="h-4 w-4" />}
                title="Profile overview"
                description="The identity and subscription context currently attached to this workspace."
              />
              <dl className="mt-5 grid overflow-hidden rounded-lg border border-ui bg-ui sm:grid-cols-3 sm:gap-px">
                <ProfileValue icon={<UserRound className="h-4 w-4" />} label="Name" value={user?.name ?? "Not provided"} />
                <ProfileValue icon={<Mail className="h-4 w-4" />} label="Email" value={user?.email ?? "Not provided"} breakValue />
                <ProfileValue icon={<CreditCard className="h-4 w-4" />} label="Plan" value={planName} />
              </dl>
            </section>

            {settings && (
              <section id="preferences" className="scroll-mt-24 border-t border-ui pt-8" aria-labelledby="preferences-heading">
                <SectionHeading
                  id="preferences-heading"
                  icon={<SlidersHorizontal className="h-4 w-4" />}
                  title="Workspace preferences"
                  description="These preferences are saved to your Talent Launch profile and remain visible to authorized administrators."
                />
                <form action={updateUserSettingsAction} className="mt-6" data-testid="settings-preferences-form">
                  <div className="max-w-xl">
                    <FormField label="Time zone" help="Use an IANA time zone such as Asia/Kolkata or Europe/London." required>
                      <Input name="timezone" defaultValue={settings.timezone} maxLength={100} spellCheck={false} required />
                    </FormField>
                  </div>

                  <fieldset className="mt-7">
                    <legend className="text-sm font-semibold text-foreground">Notifications</legend>
                    <p className="mt-1 text-sm leading-6 text-muted">Choose which Talent Launch updates should reach your email.</p>
                    <div className="mt-3 divide-y divide-ui border-y border-ui">
                      <Preference
                        name="emailNotifications"
                        label="Account notifications"
                        description="Receive account-related updates from Talent Launch."
                        defaultChecked={settings.emailNotifications}
                      />
                      <Preference
                        name="weeklyDigest"
                        label="Weekly career digest"
                        description="Receive a weekly summary of your career activity and recommendations."
                        defaultChecked={settings.weeklyDigest}
                      />
                      <Preference
                        name="productUpdates"
                        label="Product updates"
                        description="Hear about product improvements and newly available capabilities."
                        defaultChecked={settings.productUpdates}
                      />
                    </div>
                  </fieldset>

                  <div className="mt-6 flex justify-end border-t border-ui pt-5">
                    <Button type="submit" variant="primary" size="lg">
                      <Save className="h-4 w-4" aria-hidden="true" />
                      Save preferences
                    </Button>
                  </div>
                </form>
              </section>
            )}

            <section id="account-security" className="scroll-mt-24 border-t border-ui pt-8" aria-labelledby="account-security-heading">
              <SectionHeading
                id="account-security-heading"
                icon={<ShieldCheck className="h-4 w-4" />}
                title="Account & security"
                description="Manage your verified identity, password, and connected sign-in methods through secure account controls."
              />
              <div className="mt-5 min-w-0 overflow-hidden rounded-lg border border-ui bg-surface" data-private="" data-testid="settings-account-controls">
                <UserProfile
                  routing="hash"
                  appearance={{
                    variables: {
                      colorPrimary: "var(--brand)",
                      colorBackground: "var(--surface)",
                      colorForeground: "var(--foreground)",
                      colorMuted: "var(--surface-raised)",
                      colorMutedForeground: "var(--muted)",
                      colorNeutral: "var(--subtle)",
                      colorDanger: "var(--danger)",
                      borderRadius: "0.5rem",
                      fontFamily: "var(--font-inter), system-ui, sans-serif",
                    },
                    elements: {
                      rootBox: "w-full",
                      cardBox: "w-full max-w-none border-0 shadow-none",
                      card: "w-full max-w-none border-0 bg-transparent shadow-none",
                    },
                  }}
                />
              </div>
            </section>

            <section id="danger-zone" className="scroll-mt-24 rounded-lg border border-danger/25 bg-danger/5 p-5 sm:p-6" aria-labelledby="danger-zone-heading">
              <SectionHeading
                id="danger-zone-heading"
                icon={<TriangleAlert className="h-4 w-4" />}
                title="Danger zone"
                description="Permanently disable sign-in and delete your private files and product data. Durable scheduled cleanup waits for in-flight operations and short-lived upload tokens to expire; a one-way deletion receipt remains for 30 days to prevent accidental re-creation. This cannot be undone."
                tone="danger"
              />
              <div className="mt-5 border-t border-danger/20 pt-5">
                <DeleteAccountButton />
              </div>
            </section>
          </div>
        </div>
      </div>
    </Page>
  );
}

function SectionHeading({ id, icon, title, description, tone = "default" }: {
  id: string;
  icon: ReactNode;
  title: string;
  description: string;
  tone?: "default" | "danger";
}) {
  return (
    <div className="flex items-start gap-3">
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${tone === "danger" ? "border-danger/25 bg-danger/10 text-danger-light" : "border-ui bg-surface-raised text-brand-light"}`} aria-hidden="true">
        {icon}
      </span>
      <div className="min-w-0">
        <h2 id={id} className={`text-base font-semibold text-balance ${tone === "danger" ? "text-danger-light" : "text-foreground"}`}>{title}</h2>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-muted text-pretty">{description}</p>
      </div>
    </div>
  );
}

function ProfileValue({ icon, label, value, breakValue = false }: {
  icon: ReactNode;
  label: string;
  value: string;
  breakValue?: boolean;
}) {
  return (
    <div className="min-w-0 bg-surface p-4 sm:p-5">
      <dt className="flex items-center gap-2 text-xs font-medium text-subtle">
        <span aria-hidden="true">{icon}</span>
        {label}
      </dt>
      <dd className={`mt-2 text-sm font-medium text-foreground ${breakValue ? "break-all" : "break-words"}`}>{value}</dd>
    </div>
  );
}

function Preference({ name, label, description, defaultChecked }: {
  name: string;
  label: string;
  description: string;
  defaultChecked: boolean;
}) {
  return (
    <label className="flex min-h-16 cursor-pointer items-start justify-between gap-4 py-4 text-sm transition-colors duration-150 hover:bg-surface/45 focus-within:bg-surface/45 motion-reduce:transition-none">
      <span className="min-w-0">
        <span className="block font-medium text-foreground">{label}</span>
        <span className="mt-1 block text-xs leading-5 text-muted">{description}</span>
      </span>
      <input
        type="checkbox"
        name={name}
        defaultChecked={defaultChecked}
        className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer accent-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/55 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      />
    </label>
  );
}
