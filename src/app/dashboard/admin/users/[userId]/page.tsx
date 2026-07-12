import Link from "next/link";
import {
  ArrowLeft,
  Ban,
  BriefcaseBusiness,
  CodeXml,
  FileUp,
  LogOut,
  RefreshCw,
  Save,
  ShieldCheck,
  UserRoundCheck,
  UserRoundX,
} from "lucide-react";
import { ConfirmSubmitButton } from "@/components/admin/confirm-submit-button";
import { getCurrentAdmin } from "@/lib/admin";
import { ADMIN_USER_OPTIONS, getAdminUserDetail } from "@/lib/admin-user-management";
import { PLAN_LABEL, type Plan } from "@/lib/plans";
import { listSubscriptionPlans } from "@/lib/pricing";
import {
  accountAction,
  removeResumeAction,
  rescanGithubAction,
  rescanLinkedInAction,
  updateAccessAction,
  updateBasicAction,
  updateLinksAction,
  updateProfessionalAction,
  updateSubscriptionAction,
  uploadResumeAction,
} from "./actions";

type PageParams = { userId: string };
type SearchParams = { updated?: string; error?: string };

const socialLabels: Record<(typeof ADMIN_USER_OPTIONS.socialKeys)[number], string> = {
  portfolio: "Portfolio",
  personalWebsite: "Personal website",
  twitter: "X (Twitter)",
  devto: "Dev.to",
  hashnode: "Hashnode",
  medium: "Medium",
  youtube: "YouTube",
  kaggle: "Kaggle",
  leetcode: "LeetCode",
  codeforces: "Codeforces",
  hackerrank: "HackerRank",
  codechef: "CodeChef",
};

export default async function AdminUserDetailPage({
  params,
  searchParams,
}: {
  params: Promise<PageParams>;
  searchParams: Promise<SearchParams>;
}) {
  const admin = await getCurrentAdmin();
  if (!admin) return null;
  const [{ userId }, query] = await Promise.all([params, searchParams]);
  const [{ detail, error }, configuredPlans] = await Promise.all([
    getAdminUserDetail(userId),
    listSubscriptionPlans({ includeInactive: true }),
  ]);
  const configuredPlanLabels = Object.fromEntries(configuredPlans.map((plan) => [plan.id, plan.name]));

  if (!detail) {
    return (
      <div>
        <Link href="/dashboard/admin/users" className="inline-flex items-center gap-2 text-sm text-foreground/55 hover:text-white">
          <ArrowLeft size={15} /> Back to users
        </Link>
        <div className="mt-6 border-y border-rose-500/25 bg-rose-500/[0.06] px-5 py-6 text-sm text-rose-200">
          {error ?? "User not found."}
        </div>
      </div>
    );
  }

  const { profile, identity } = detail;
  const displayName = [identity.firstName, identity.lastName].filter(Boolean).join(" ") || profile.name || identity.email || profile.id;
  const profileImage = identity.imageUrl || profile.profilePictureUrl;
  const revenue = detail.payments
    .filter((payment) => ["paid", "captured", "completed", "success", "successful"].includes(String(payment.status).toLowerCase()) && !payment.refund_id)
    .reduce((sum, payment) => sum + Number(payment.amount ?? 0), 0);
  const aiTokens = detail.aiUsage.metrics.tokensIn + detail.aiUsage.metrics.tokensOut;
  const aiSuccessRate = detail.aiUsage.metrics.attempts
    ? Math.round((detail.aiUsage.metrics.successes / detail.aiUsage.metrics.attempts) * 100)
    : 0;

  return (
    <div className="mx-auto max-w-[1500px]">
      <Link href="/dashboard/admin/users" className="inline-flex items-center gap-2 text-sm text-foreground/55 hover:text-white">
        <ArrowLeft size={15} /> Back to users
      </Link>

      <header className="mt-5 flex flex-wrap items-start justify-between gap-5 border-b border-white/10 pb-6">
        <div className="flex min-w-0 items-center gap-4">
          <div
            className="h-16 w-16 shrink-0 rounded-full border border-white/15 bg-white/5 bg-cover bg-center"
            style={profileImage ? { backgroundImage: `url(${JSON.stringify(profileImage).slice(1, -1)})` } : undefined}
            aria-label={`${displayName} profile picture`}
          >
            {!profileImage && <span className="flex h-full items-center justify-center text-xl font-semibold">{displayName.slice(0, 1).toUpperCase()}</span>}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-2xl font-semibold">{displayName}</h1>
              <StatusBadge value={profile.accountStatus} />
              <StatusBadge value={profile.role} />
              {identity.banned && <StatusBadge value="Clerk banned" tone="danger" />}
              {identity.locked && <StatusBadge value="Clerk locked" tone="warning" />}
            </div>
            <p className="mt-1 text-sm text-foreground/55">{identity.email ?? profile.email ?? "No email"}</p>
            <p className="mt-1 break-all font-mono text-[11px] text-foreground/35">{profile.id}</p>
          </div>
        </div>
        <div className="grid min-w-[320px] grid-cols-3 gap-3 text-right">
          <Metric label="Plan" value={configuredPlanLabels[profile.currentPlan] ?? PLAN_LABEL[profile.currentPlan as Plan] ?? profile.currentPlan} />
          <Metric label="Revenue" value={money(revenue, "INR")} />
          <Metric label="Last active" value={shortDate(identity.lastActiveAt ?? profile.updatedAt)} />
        </div>
      </header>

      {(query.updated || query.error) && (
        <p className={`mt-4 border px-4 py-2 text-sm ${query.error ? "border-rose-500/30 bg-rose-500/10 text-rose-200" : "border-emerald-400/25 bg-emerald-400/[0.07] text-emerald-200"}`}>
          {query.error ?? query.updated}
        </p>
      )}

      <nav className="mt-5 flex flex-wrap gap-2 border-b border-white/10 pb-4 text-xs">
        {[
          ["profile", "Profile"],
          ["professional", "Professional"],
          ["links", "Links"],
          ["resume", "Resume"],
          ["billing", "Billing"],
          ["access", "Access"],
          ["activity", "Activity"],
          ["product-data", "Talent Launch data"],
          ["audit", "Audit"],
        ].map(([href, label]) => (
          <a key={href} href={`#${href}`} className="border border-white/10 px-3 py-1.5 text-foreground/60 hover:bg-white/5 hover:text-white">
            {label}
          </a>
        ))}
      </nav>

      <Section id="profile" title="Identity and profile" description="Clerk owns authentication identity; Talent Launch stores editable product profile fields.">
        <div className="grid gap-6 xl:grid-cols-[0.85fr_1.15fr]">
          <div className="grid gap-px border border-white/10 bg-white/10 sm:grid-cols-2">
            <ReadValue label="Primary email" value={identity.email ?? profile.email} />
            <ReadValue label="Email verified" value={yesNo(identity.emailVerified)} />
            <ReadValue label="Clerk phone" value={identity.phone} />
            <ReadValue label="Phone verified" value={yesNo(identity.phoneVerified)} />
            <ReadValue label="Created" value={dateTime(identity.createdAt ?? profile.createdAt)} />
            <ReadValue label="Last login" value={dateTime(identity.lastSignInAt)} />
            <ReadValue label="Last active" value={dateTime(identity.lastActiveAt)} />
            <ReadValue label="Two-factor auth" value={identity.twoFactorEnabled ? "Enabled" : "Not enabled"} />
          </div>

          <form action={updateBasicAction} className="grid gap-4 sm:grid-cols-2">
            <input type="hidden" name="userId" value={profile.id} />
            <Field label="First name" name="firstName" defaultValue={identity.firstName} />
            <Field label="Last name" name="lastName" defaultValue={identity.lastName} />
            <Field label="Username" name="username" defaultValue={identity.username ?? profile.username} />
            <Field label="Profile phone" name="phone" defaultValue={profile.phone} placeholder="+91..." />
            <Field label="Profile picture URL" name="profilePictureUrl" defaultValue={profile.profilePictureUrl} className="sm:col-span-2" />
            <Field label="Date of birth" name="dateOfBirth" type="date" defaultValue={profile.dateOfBirth} />
            <Field label="Time zone" name="timezone" defaultValue={profile.timezone} placeholder="Asia/Kolkata" />
            <Field label="Country" name="country" defaultValue={profile.country} />
            <Field label="State" name="state" defaultValue={profile.state} />
            <Field label="City" name="city" defaultValue={profile.city} />
            <label className="sm:col-span-2 text-xs text-foreground/55">
              Bio
              <textarea name="bio" defaultValue={profile.bio ?? ""} rows={4} maxLength={1000} className="field mt-1 w-full resize-y" />
            </label>
            <SaveButton label="Save identity and profile" />
          </form>
        </div>
        <p className="mt-4 text-xs text-foreground/40">
          Primary email and authentication phone remain verification-managed in Clerk. Admin edits do not silently mark identifiers verified.
        </p>
        <div className="mt-4"><JsonBlock title="User preferences" value={profile.preferences} /></div>
      </Section>

      <Section id="professional" title="Professional profile" description="Career data used across resume, matching, and personalization flows.">
        <form action={updateProfessionalAction} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <input type="hidden" name="userId" value={profile.id} />
          <Field label="Current role" name="currentRole" defaultValue={profile.currentRole} />
          <Field label="Company" name="company" defaultValue={profile.company} />
          <Field label="College / university" name="college" defaultValue={profile.college} />
          <Field label="Degree" name="degree" defaultValue={profile.degree} />
          <Field label="Graduation year" name="graduationYear" type="number" defaultValue={profile.graduationYear?.toString()} />
          <SelectField label="Experience level" name="experienceLevel" value={profile.experienceLevel ?? ""} options={["", ...ADMIN_USER_OPTIONS.experienceLevels]} />
          <label className="text-xs text-foreground/55 sm:col-span-2">
            Skills
            <textarea name="skills" defaultValue={profile.skills.join(", ")} rows={3} className="field mt-1 w-full resize-y" />
          </label>
          <label className="text-xs text-foreground/55">
            Career interests
            <textarea name="careerInterests" defaultValue={profile.careerInterests.join(", ")} rows={3} className="field mt-1 w-full resize-y" />
          </label>
          <SelectField label="Resume status" name="resumeStatus" value={profile.resumeStatus} options={ADMIN_USER_OPTIONS.resumeStatuses} />
          <SaveButton label="Save professional profile" />
        </form>
      </Section>

      <Section id="links" title="Profiles and social links" description="GitHub is scanned through its public API. LinkedIn is URL validation only and is never scraped.">
        <form action={updateLinksAction} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <input type="hidden" name="userId" value={profile.id} />
          <Field label="GitHub URL" name="githubUrl" defaultValue={profile.githubUrl} placeholder="github.com/username" />
          <Field label="LinkedIn URL" name="linkedinUrl" defaultValue={profile.linkedinUrl} placeholder="linkedin.com/in/username" />
          {ADMIN_USER_OPTIONS.socialKeys.map((key) => (
            <Field key={key} label={socialLabels[key]} name={key} defaultValue={profile.socialLinks[key]} />
          ))}
          <label className="text-xs text-foreground/55 sm:col-span-2 lg:col-span-3">
            Additional links, one per line as <code>Label | https://example.com</code>
            <textarea
              name="additionalSocialLinks"
              defaultValue={profile.additionalSocialLinks.map((link) => `${link.label} | ${link.url}`).join("\n")}
              rows={4}
              className="field mt-1 w-full resize-y"
            />
          </label>
          <SaveButton label="Save links" />
        </form>
        <div className="mt-5 flex flex-wrap gap-3 border-t border-white/10 pt-4">
          <form action={rescanGithubAction}>
            <input type="hidden" name="userId" value={profile.id} />
            <button className="inline-flex items-center gap-2 border border-white/10 px-3 py-2 text-xs hover:bg-white/5"><CodeXml size={14} /> Re-scan GitHub</button>
          </form>
          <form action={rescanLinkedInAction}>
            <input type="hidden" name="userId" value={profile.id} />
            <button className="inline-flex items-center gap-2 border border-white/10 px-3 py-2 text-xs hover:bg-white/5"><BriefcaseBusiness size={14} /> Validate LinkedIn URL</button>
          </form>
          <ReadValue label="GitHub last scanned" value={dateTime(profile.githubScannedAt)} compact />
          <ReadValue label="LinkedIn last checked" value={dateTime(profile.linkedinScannedAt)} compact />
        </div>
        {(profile.githubScan || profile.linkedinScan || detail.githubIntegration) && (
          <div className="mt-4 grid gap-3 lg:grid-cols-3">
            <JsonBlock title="GitHub public scan" value={profile.githubScan} />
            <JsonBlock title="GitHub OAuth/audit status" value={detail.githubIntegration} />
            <JsonBlock title="LinkedIn URL check" value={profile.linkedinScan} />
          </div>
        )}
      </Section>

      <Section id="resume" title="Resume management" description={`${detail.totals.baseResumes} base version(s), ${detail.totals.checkerReports} checker report(s), ${detail.totals.resumes} legacy resume record(s).`}>
        <form action={uploadResumeAction} className="grid items-end gap-4 border-b border-white/10 pb-5 sm:grid-cols-[1fr_1fr_auto]">
          <input type="hidden" name="userId" value={profile.id} />
          <Field label="Target role" name="targetRole" defaultValue={profile.currentRole} placeholder="Software Engineer" required />
          <label className="text-xs text-foreground/55">
            Resume PDF or DOCX
            <input name="resume" type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" required className="field mt-1 w-full" />
          </label>
          <button className="inline-flex h-10 items-center justify-center gap-2 bg-white px-4 text-sm font-medium text-black"><FileUp size={15} /> Add version</button>
        </form>

        <div className="mt-5 space-y-3">
          {detail.baseResumes.map((resume) => (
            <article key={String(resume.id)} className="border border-white/10 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">Version {String(resume.version)}</p>
                    {resume.is_current === true && <StatusBadge value="Current" />}
                    <StatusBadge value={`Score ${String(resume.overall_score ?? "-")}`} />
                  </div>
                  <p className="mt-1 text-xs text-foreground/45">{String(resume.original_name ?? "Unnamed resume")} | {dateTime(String(resume.uploaded_at ?? ""))}</p>
                </div>
                <div className="flex gap-2">
                  {typeof resume.file_url === "string" && <a href={resume.file_url} className="border border-white/10 px-3 py-1.5 text-xs hover:bg-white/5">Open file</a>}
                  <form action={removeResumeAction}>
                    <input type="hidden" name="userId" value={profile.id} />
                    <input type="hidden" name="resumeId" value={String(resume.id)} />
                    <ConfirmSubmitButton message={`Remove resume version ${String(resume.version)}? The stored file will be deleted.`} className="border border-rose-500/25 px-3 py-1.5 text-xs text-rose-200 hover:bg-rose-500/10">
                      Remove
                    </ConfirmSubmitButton>
                  </form>
                </div>
              </div>
              <div className="mt-3 grid gap-3 lg:grid-cols-2">
                <JsonBlock title="Parsed resume data" value={resume.parsed_data} />
                <JsonBlock title="Analysis report" value={resume.report} />
              </div>
            </article>
          ))}
          {detail.baseResumes.length === 0 && <Empty text="No base resume versions." />}
        </div>
        <DataSection title="Checker reports" count={detail.totals.checkerReports} items={detail.checkerReports} />
        <DataSection title="Legacy match/export records" count={detail.totals.resumes} items={detail.legacyResumes} />
      </Section>

      <Section id="billing" title="Subscription and billing" description={`${detail.totals.payments} payment record(s), ${money(revenue, "INR")} successful non-refunded revenue.`}>
        <form action={updateSubscriptionAction} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <input type="hidden" name="userId" value={profile.id} />
          <SelectField label="Current plan" name="plan" value={profile.currentPlan} options={configuredPlans.map((plan) => plan.id)} labels={configuredPlanLabels} />
          <SelectField label="Subscription status" name="subscriptionStatus" value={profile.subscriptionStatus} options={ADMIN_USER_OPTIONS.subscriptionStatuses} />
          <Field label="Start date" name="planStartedAt" type="datetime-local" defaultValue={inputDate(profile.planStartedAt)} />
          <Field label="Expiry date" name="planExpiresAt" type="datetime-local" defaultValue={inputDate(profile.planExpiresAt)} />
          <Field label="Renewal date" name="planRenewalAt" type="datetime-local" defaultValue={inputDate(profile.planRenewalAt)} />
          <Field label="Coupon" name="coupon" defaultValue={stringMeta(profile.subscriptionMetadata.coupon)} />
          <Field label="Referral" name="referral" defaultValue={stringMeta(profile.subscriptionMetadata.referral)} />
          <Field label="Billing note" name="billingNote" defaultValue={stringMeta(profile.subscriptionMetadata.note)} />
          <SaveButton label="Save subscription" />
        </form>
        <DataSection title="Payment history" count={detail.totals.payments} items={detail.payments} />
        <DataSection title="Project unlocks" count={detail.totals.projectUnlocks} items={detail.projectUnlocks} />
      </Section>

      <Section id="access" title="Access and permissions" description="Role and feature overrides are product permissions. Clerk controls bans, lockouts, and sessions.">
        <div className="grid gap-6 xl:grid-cols-[1fr_1.2fr]">
          <form action={updateAccessAction} className="grid gap-4 sm:grid-cols-2">
            <input type="hidden" name="userId" value={profile.id} />
            <SelectField label="Role" name="role" value={profile.role} options={ADMIN_USER_OPTIONS.roles} />
            {ADMIN_USER_OPTIONS.featureKeys.map((feature) => (
              <SelectField
                key={feature}
                label={`${feature.replaceAll("_", " ")} access`}
                name={feature}
                value={profile.featureOverrides[feature] === true ? "enabled" : profile.featureOverrides[feature] === false ? "disabled" : "inherited"}
                options={["inherited", "enabled", "disabled"]}
              />
            ))}
            <SaveButton label="Save permissions" />
          </form>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <AccountButton userId={profile.id} action="activate" label="Activate" icon={<UserRoundCheck size={15} />} />
            <AccountButton userId={profile.id} action="deactivate" label="Deactivate" icon={<UserRoundX size={15} />} danger />
            <AccountButton userId={profile.id} action="suspend" label="Suspend" icon={<ShieldCheck size={15} />} danger />
            <AccountButton userId={profile.id} action="restore" label="Restore" icon={<RefreshCw size={15} />} />
            <AccountButton userId={profile.id} action="ban" label="Ban" icon={<Ban size={15} />} danger />
            <AccountButton userId={profile.id} action="unban" label="Unban" icon={<UserRoundCheck size={15} />} />
            <AccountButton userId={profile.id} action="revoke_sessions" label="Force logout" icon={<LogOut size={15} />} danger />
          </div>
        </div>
        <p className="mt-4 text-xs text-foreground/40">
          Password resets stay in Clerk&apos;s verified recovery flow. Admins can force logout all sessions but never receive or expose a user password.
        </p>
      </Section>

      <Section id="ai-usage" title="AI and API usage" description="Thirty-day provider-reported token consumption and recorded Talent Launch feature usage for this user.">
        {!detail.aiUsage.ready && (
          <p className="border-y border-amber-400/25 bg-amber-400/[0.06] px-4 py-3 text-sm text-amber-100">
            {detail.aiUsage.error}
          </p>
        )}
        <div className="grid gap-3 border-y border-white/10 py-4 sm:grid-cols-2 lg:grid-cols-6">
          <Metric label="AI requests" value={detail.aiUsage.metrics.requests.toLocaleString()} />
          <Metric label="AI attempts" value={detail.aiUsage.metrics.attempts.toLocaleString()} />
          <Metric label="Input tokens" value={detail.aiUsage.metrics.tokensIn.toLocaleString()} />
          <Metric label="Output tokens" value={detail.aiUsage.metrics.tokensOut.toLocaleString()} />
          <Metric label="Total tokens" value={aiTokens.toLocaleString()} />
          <Metric label="Estimated cost" value={`$${detail.aiUsage.metrics.estimatedCost.toFixed(6)}`} />
          <Metric label="Success rate" value={`${aiSuccessRate}%`} />
          <Metric label="Average latency" value={detail.aiUsage.metrics.averageLatencyMs == null ? "-" : `${detail.aiUsage.metrics.averageLatencyMs} ms`} />
          <Metric label="Fallback attempts" value={detail.aiUsage.metrics.fallbacks.toLocaleString()} />
          <Metric label="Product events" value={(detail.aiUsage.user?.productEvents ?? detail.aiUsage.metrics.productEvents).toLocaleString()} />
          <Metric label="Features used" value={(detail.aiUsage.user?.featuresUsed ?? 0).toLocaleString()} />
          <Metric label="Last AI request" value={detail.aiUsage.user?.lastRequestAt ? shortDate(detail.aiUsage.user.lastRequestAt) : "Never"} />
        </div>
        <div className="mt-5 flex items-center justify-between gap-3">
          <h3 className="text-sm font-medium">Recent AI attempts</h3>
          <Link href={`/dashboard/admin/ai?window=30d&user=${encodeURIComponent(profile.id)}`} className="text-xs text-sky-300 hover:underline">Open filtered AI dashboard</Link>
        </div>
        <div className="mt-3 overflow-x-auto border border-white/10">
          <table className="w-full min-w-[1050px] text-left text-xs">
            <thead className="bg-white/[0.03] text-foreground/45"><tr><th className="px-3 py-2">Time</th><th>Feature</th><th>Provider / model</th><th>Status</th><th>Input</th><th>Output</th><th>Cost</th><th>Latency</th><th>Attempt</th></tr></thead>
            <tbody>
              {detail.aiUsage.recentRequests.map((request) => <tr key={request.id} className="border-t border-white/10"><td className="whitespace-nowrap px-3 py-2">{dateTime(request.createdAt)}</td><td>{request.feature}</td><td>{request.providerSlug} / {request.modelName}</td><td>{request.status}</td><td>{(request.tokensIn ?? 0).toLocaleString()}</td><td>{(request.tokensOut ?? 0).toLocaleString()}</td><td>${(request.estimatedCost ?? 0).toFixed(6)}</td><td>{request.latencyMs == null ? "-" : `${request.latencyMs} ms`}</td><td>{request.attemptNumber}{request.fallbackFrom ? " fallback" : ""}</td></tr>)}
              {detail.aiUsage.recentRequests.length === 0 && <tr><td colSpan={9} className="px-3 py-6 text-center text-foreground/40">No AI attempts in this window.</td></tr>}
            </tbody>
          </table>
        </div>
        {detail.aiUsage.productFeatures.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2 text-xs">
            {detail.aiUsage.productFeatures.map((feature) => <span key={feature.feature} className="border border-white/10 px-2 py-1 text-foreground/55">{feature.feature.replaceAll("_", " ")}: {feature.events}</span>)}
          </div>
        )}
      </Section>

      <Section id="activity" title="Login and activity" description={`${detail.sessions.length} recent Clerk session(s), ${detail.totals.usageEvents} recorded product usage event(s).`}>
        <div className="overflow-x-auto border border-white/10">
          <table className="w-full min-w-[850px] text-left text-xs">
            <thead className="bg-white/[0.03] text-foreground/45">
              <tr><th className="px-3 py-2">Status</th><th className="px-3 py-2">Browser</th><th className="px-3 py-2">Device</th><th className="px-3 py-2">IP</th><th className="px-3 py-2">Location</th><th className="px-3 py-2">Last active</th></tr>
            </thead>
            <tbody>
              {detail.sessions.map((session) => (
                <tr key={session.id} className="border-t border-white/10">
                  <td className="px-3 py-2">{session.status}</td><td className="px-3 py-2">{session.browser ?? "-"}</td><td className="px-3 py-2">{session.device ?? "-"}</td><td className="px-3 py-2 font-mono">{session.ipAddress ?? "-"}</td><td className="px-3 py-2">{session.location ?? "-"}</td><td className="px-3 py-2">{dateTime(session.lastActiveAt)}</td>
                </tr>
              ))}
              {detail.sessions.length === 0 && <tr><td colSpan={6} className="px-3 py-6 text-center text-foreground/40">No Clerk session data available.</td></tr>}
            </tbody>
          </table>
        </div>
        <DataSection title="Usage events" count={detail.totals.usageEvents} items={detail.usageEvents} />
      </Section>

      <Section id="product-data" title="Talent Launch data" description="Linked records use the same user ID, so edits and diagnostics stay tied to one account.">
        <div className="grid gap-3 lg:grid-cols-2">
          <DataSection title="Applications" count={detail.totals.applications} items={detail.applications} />
          <DataSection title="Application intelligence" count={detail.totals.applicationIntelligence} items={detail.applicationIntelligence} />
          <DataSection title="Application timeline" count={detail.totals.applicationEvents} items={detail.applicationEvents} />
          <DataSection title="Application follow-ups" count={detail.totals.applicationFollowUps} items={detail.applicationFollowUps} />
          <DataSection title="Application attachments" count={detail.totals.applicationAttachments} items={detail.applicationAttachments} />
          <DataSection title="Job descriptions" count={detail.totals.jobDescriptions} items={detail.jobDescriptions} />
          <DataSection title="GitHub projects" count={detail.totals.generatedProjects} items={detail.generatedProjects} />
          <DataSection title="Project library contributions" count={detail.totals.projectTemplates} items={detail.projectTemplates} />
          <DataSection title="LinkedIn reports" count={detail.totals.linkedinAudits} items={detail.linkedinAudits} />
          <DataSection title="Portfolio analyses" count={detail.totals.portfolioAnalyses} items={detail.portfolioAnalyses} />
          <DataSection title="Portfolio recommendation decisions" count={detail.totals.portfolioRecommendations} items={detail.portfolioRecommendations} />
          <DataSection title="Unified profile versions" count={detail.totals.unifiedProfiles} items={detail.unifiedProfiles} />
          <DataSection title="Profile sync decisions" count={detail.totals.profileSyncSuggestions} items={detail.profileSyncSuggestions} />
          <DataSection title="Career Memory snapshots" count={detail.totals.careerMemorySnapshots} items={detail.careerMemorySnapshots} />
          <DataSection title="Career goals" count={detail.totals.careerGoals} items={detail.careerGoals} />
          <DataSection title="Learning history" count={detail.totals.careerLearning} items={detail.careerLearning} />
          <DataSection title="Interview sessions" count={detail.totals.interviewSessions} items={detail.interviewSessions} />
          <DataSection title="Recruiter sharing requests" count={detail.totals.recruiterShareRequests} items={detail.recruiterShareRequests} />
          <DataSection title="Recruiter sharing grants" count={detail.totals.candidateSharingGrants} items={detail.candidateSharingGrants} />
        </div>
      </Section>

      <Section id="audit" title="Admin audit trail" description={`${detail.totals.auditLogs} action(s) targeting this user, including previous and new values.`}>
        <DataSection title="Audit entries" count={detail.totals.auditLogs} items={detail.auditLogs} open />
      </Section>
    </div>
  );
}

function Section({ id, title, description, children }: { id: string; title: string; description: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-5 border-b border-white/10 py-8">
      <div className="mb-5">
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="mt-1 text-sm text-foreground/45">{description}</p>
      </div>
      {children}
    </section>
  );
}

function Field({ label, name, defaultValue, className = "", ...props }: { label: string; name: string; defaultValue?: string | null; className?: string } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "name" | "defaultValue" | "className">) {
  return (
    <label className={`text-xs text-foreground/55 ${className}`}>
      {label}
      <input name={name} defaultValue={defaultValue ?? ""} className="field mt-1 w-full" {...props} />
    </label>
  );
}

function SelectField({ label, name, value, options, labels }: { label: string; name: string; value: string; options: readonly string[]; labels?: Record<string, string> }) {
  return (
    <label className="text-xs text-foreground/55">
      {label}
      <select name={name} defaultValue={value} className="field mt-1 w-full">
        {options.map((option) => <option key={option || "none"} value={option}>{labels?.[option] ?? (option ? option.replaceAll("_", " ") : "Not set")}</option>)}
      </select>
    </label>
  );
}

function SaveButton({ label }: { label: string }) {
  return <button className="inline-flex h-10 items-center justify-center gap-2 self-end bg-white px-4 text-sm font-medium text-black"><Save size={15} /> {label}</button>;
}

function ReadValue({ label, value, compact = false }: { label: string; value: string | null; compact?: boolean }) {
  return <div className={compact ? "px-3 py-1" : "bg-background px-4 py-3"}><p className="text-[10px] uppercase text-foreground/35">{label}</p><p className="mt-1 break-words text-xs text-foreground/75">{value || "-"}</p></div>;
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div><p className="text-[10px] uppercase text-foreground/35">{label}</p><p className="mt-1 text-sm font-medium">{value}</p></div>;
}

function StatusBadge({ value, tone = "default" }: { value: string; tone?: "default" | "warning" | "danger" }) {
  const color = tone === "danger" ? "border-rose-500/30 text-rose-200" : tone === "warning" ? "border-amber-400/30 text-amber-200" : "border-white/15 text-foreground/60";
  return <span className={`border px-2 py-0.5 text-[10px] uppercase ${color}`}>{value.replaceAll("_", " ")}</span>;
}

function AccountButton({ userId, action, label, icon, danger = false }: { userId: string; action: string; label: string; icon: React.ReactNode; danger?: boolean }) {
  return (
    <form action={accountAction}>
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="accountAction" value={action} />
      <ConfirmSubmitButton message={`${label} this user?`} className={`flex h-full min-h-10 w-full items-center justify-center gap-2 border px-3 py-2 text-xs ${danger ? "border-rose-500/25 text-rose-200 hover:bg-rose-500/10" : "border-white/10 hover:bg-white/5"}`}>
        {icon} {label}
      </ConfirmSubmitButton>
    </form>
  );
}

function DataSection({ title, count, items, open = false }: { title: string; count: number; items: Record<string, unknown>[]; open?: boolean }) {
  return (
    <details open={open} className="mt-4 border border-white/10">
      <summary className="cursor-pointer px-4 py-3 text-sm font-medium">{title} <span className="ml-1 text-foreground/35">({count})</span></summary>
      <div className="border-t border-white/10">
        {items.map((item, index) => <JsonBlock key={String(item.id ?? `${title}-${index}`)} title={rowTitle(item, index)} value={item} />)}
        {items.length === 0 && <Empty text={`No ${title.toLowerCase()}.`} />}
        {count > items.length && <p className="border-t border-white/10 px-4 py-3 text-xs text-foreground/40">Showing the latest {items.length} of {count} records.</p>}
      </div>
    </details>
  );
}

function JsonBlock({ title, value }: { title: string; value: unknown }) {
  return (
    <details className="border-b border-white/10 p-3 last:border-b-0">
      <summary className="cursor-pointer text-xs text-foreground/65">{title}</summary>
      <pre className="mt-3 max-h-96 overflow-auto bg-black/20 p-3 text-[11px] leading-5 text-foreground/55">{JSON.stringify(value, null, 2)}</pre>
    </details>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="px-4 py-6 text-center text-xs text-foreground/35">{text}</p>;
}

function rowTitle(item: Record<string, unknown>, index: number): string {
  return String(item.name ?? item.title ?? item.company ?? item.repo_name ?? item.original_name ?? item.action ?? item.feature ?? item.id ?? `Record ${index + 1}`);
}

function yesNo(value: boolean | null): string {
  return value == null ? "Unknown" : value ? "Verified" : "Not verified";
}

function dateTime(value: string | null): string {
  if (!value) return "-";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString("en-IN");
}

function shortDate(value: string | null): string {
  if (!value) return "Never";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unknown" : date.toLocaleDateString("en-IN");
}

function inputDate(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function stringMeta(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function money(amount: number, currency: string): string {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency }).format(amount / 100);
}
