import Link from "next/link";
import {
  Activity,
  ArrowLeft,
  Ban,
  BriefcaseBusiness,
  CircleCheck,
  CodeXml,
  CreditCard,
  Database,
  Files,
  FileUp,
  LogOut,
  RefreshCw,
  Save,
  ShieldCheck,
  UserRoundCheck,
  UserRoundX,
} from "lucide-react";
import { ConfirmSubmitButton } from "@/components/admin/confirm-submit-button";
import { Button, buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Alert, EmptyState } from "@/components/ui/feedback";
import { FormField, Input, Select, Textarea } from "@/components/ui/form";
import { Page } from "@/components/ui/page";
import { Table, TableCell, TableHead, TableShell } from "@/components/ui/table";
import { getCurrentAdmin } from "@/lib/admin";
import { ADMIN_USER_OPTIONS, getAdminUserDetail, type AdminUserDataSource } from "@/lib/admin-user-management";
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
        <Link href="/dashboard/admin/users" className={buttonStyles({ variant: "ghost", size: "sm" })}>
          <ArrowLeft size={15} /> Back to users
        </Link>
        <Alert tone="danger" className="mt-6" title="User detail is unavailable">{error ?? "User not found."}</Alert>
      </div>
    );
  }

  const { profile, identity } = detail;
  const displayName = [identity.firstName, identity.lastName].filter(Boolean).join(" ") || profile.name || identity.email || profile.id;
  const profileImage = identity.imageUrl || profile.profilePictureUrl;
  const revenue = formatRevenue(detail.paymentSummary.revenueByCurrency);
  const aiTokens = detail.aiUsage.metrics.tokensIn + detail.aiUsage.metrics.tokensOut;
  const aiSuccessRate = detail.aiUsage.metrics.attempts
    ? Math.round((detail.aiUsage.metrics.successes / detail.aiUsage.metrics.attempts) * 100)
    : 0;
  const liveSources = detail.dataSources.filter((source) => source.status === "live").length;
  const partialSources = detail.dataSources.filter((source) => source.status === "partial");
  const unavailableSources = detail.dataSources.filter((source) => source.status === "unavailable");
  const degradedSources = [...partialSources, ...unavailableSources];
  const resumeSourcesLive = detail.availability.baseResumes && detail.availability.checkerReports && detail.availability.resumes;
  const resumeRecords = detail.totals.baseResumes + detail.totals.checkerReports + detail.totals.resumes;

  return (
    <Page size="full" className="pb-12">
      <Link href="/dashboard/admin/users" className={buttonStyles({ variant: "ghost", size: "sm" })}>
        <ArrowLeft size={15} /> Back to users
      </Link>

      <header className="mt-5 flex flex-wrap items-start justify-between gap-6 border-b border-ui pb-6">
        <div className="flex min-w-0 items-center gap-4">
          <div
            className="h-16 w-16 shrink-0 rounded-lg border border-ui bg-surface-raised bg-cover bg-center"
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
            <p className="mt-1 text-sm text-muted">{identity.email ?? profile.email ?? "No email"}</p>
            <p className="mt-1 break-all font-mono text-[11px] text-subtle">{profile.id}</p>
          </div>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end">
          <span className={`inline-flex min-h-9 items-center gap-2 rounded-md border px-3 text-xs font-medium ${degradedSources.length ? "border-warning/25 bg-warning/8 text-warning-light" : "border-success/25 bg-success/8 text-success-light"}`}>
            {degradedSources.length ? <Database className="h-3.5 w-3.5" aria-hidden="true" /> : <CircleCheck className="h-3.5 w-3.5" aria-hidden="true" />}
            {degradedSources.length
              ? `${liveSources} live / ${partialSources.length} partial / ${unavailableSources.length} unavailable`
              : `${liveSources} sources live`}
          </span>
          <Link href={`/dashboard/admin/audit?q=${encodeURIComponent(profile.id)}`} className={buttonStyles({ variant: "secondary", size: "sm" })}>
            View audit
          </Link>
        </div>
      </header>

      <dl className="grid gap-px border-b border-ui bg-ui sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6" aria-label="User account summary">
        <SummaryMetric icon={<ShieldCheck className="h-4 w-4" />} label="Plan" value={configuredPlanLabels[profile.currentPlan] ?? PLAN_LABEL[profile.currentPlan as Plan] ?? profile.currentPlan} detail={profile.subscriptionStatus.replaceAll("_", " ")} />
        <SummaryMetric icon={<CreditCard className="h-4 w-4" />} label="Lifetime revenue" value={detail.availability.payments ? revenue : "Unavailable"} detail={detail.availability.payments ? `${detail.paymentSummary.successfulPayments} successful payment(s)` : "Billing data unavailable"} />
        <SummaryMetric icon={<BriefcaseBusiness className="h-4 w-4" />} label="Applications" value={detail.availability.applications ? detail.totals.applications.toLocaleString() : "Unavailable"} detail={detail.availability.interviewSessions ? `${detail.totals.interviewSessions} interview session(s)` : "Interview data unavailable"} />
        <SummaryMetric icon={<Files className="h-4 w-4" />} label="Resume records" value={resumeSourcesLive ? resumeRecords.toLocaleString() : "Unavailable"} detail={resumeSourcesLive ? `${detail.totals.baseResumes} Base Resume version(s)` : "Resume data unavailable"} />
        <SummaryMetric icon={<Activity className="h-4 w-4" />} label="AI tokens (30d)" value={detail.availability.aiUsage ? aiTokens.toLocaleString() : "Unavailable"} detail={detail.availability.aiUsage ? `${detail.aiUsage.metrics.requests} request(s)` : "AI usage unavailable"} />
        <SummaryMetric icon={<RefreshCw className="h-4 w-4" />} label="Last active" value={shortDate(identity.lastActiveAt ?? profile.updatedAt)} detail={`Loaded ${dateTime(detail.loadedAt)}`} />
      </dl>

      {(query.updated || query.error) && (
        <Alert tone={query.error ? "danger" : "success"} className="mt-5">{query.error ?? query.updated}</Alert>
      )}

      {degradedSources.length > 0 && (
        <Alert tone="warning" className="mt-5" title="Some data sources need attention">
          Partial and unavailable sources are labeled below instead of being presented as complete or zero. Available records remain live and read-only unless an audited action is provided.
        </Alert>
      )}

      <details className="mt-5 border-y border-ui py-3" data-testid="admin-user-data-provenance">
        <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/55">
          <Database className="h-4 w-4 text-brand-light" aria-hidden="true" />
          Data provenance
          <span className="ml-auto text-xs font-normal text-subtle">Checked {dateTime(detail.loadedAt)}</span>
        </summary>
        <div className="grid gap-px border border-ui bg-ui sm:grid-cols-2 xl:grid-cols-4">
          {detail.dataSources.map((source) => (
            <div key={source.id} className="bg-surface px-4 py-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs font-medium text-foreground">{source.label}</p>
                <StatusBadge value={source.status} tone={source.status === "live" ? "success" : source.status === "partial" ? "warning" : "danger"} />
              </div>
              <p className="mt-1 text-xs leading-5 text-subtle">{source.detail}</p>
              <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted">
                <span>{source.status === "unavailable" ? "Record count unavailable" : source.recordCount === null ? "Provider count not exposed" : `${source.recordCount.toLocaleString()} ${source.status === "partial" ? "available " : ""}record(s)`}</span>
                <span>{source.latestRecordAt ? `Latest ${shortDate(source.latestRecordAt)}` : source.status === "live" ? "No records yet" : "Latest unavailable"}</span>
              </div>
              <p className="mt-1 text-[10px] text-subtle">
                {source.availableDatasets}/{source.totalDatasets} datasets checked
                {source.issue ? ` / ${sourceIssueLabel(source.issue)}` : ""}
              </p>
            </div>
          ))}
        </div>
      </details>

      <nav aria-label="User detail sections" className="sticky top-16 z-20 -mx-2 mt-5 flex gap-1 overflow-x-auto border-y border-ui bg-background/95 px-2 py-2 text-xs supports-[backdrop-filter]:backdrop-blur">
        {[
          ["profile", "Profile"],
          ["professional", "Professional"],
          ["links", "Links"],
          ["resume", "Resume"],
          ["billing", "Billing"],
          ["access", "Access"],
          ["ai-usage", "AI usage"],
          ["activity", "Activity"],
          ["product-data", "Talent Launch data"],
          ["audit", "Audit"],
        ].map(([href, label]) => (
          <a key={href} href={`#${href}`} className="inline-flex min-h-9 shrink-0 items-center rounded-md border border-transparent px-3 font-medium text-muted transition-colors hover:border-ui hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/55 max-sm:min-h-11">
            {label}
          </a>
        ))}
      </nav>

      <Section id="profile" title="Identity and profile" description="Clerk owns authentication identity; Talent Launch stores editable product profile fields.">
        <div className="grid gap-6 xl:grid-cols-[0.85fr_1.15fr]">
          <div className="grid gap-px rounded-lg border border-ui bg-ui sm:grid-cols-2">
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
            <FormField label="Bio" className="sm:col-span-2">
              <Textarea name="bio" defaultValue={profile.bio ?? ""} rows={4} maxLength={1000} className="resize-y" />
            </FormField>
            <SaveButton label="Save identity and profile" />
          </form>
        </div>
        <p className="mt-4 text-xs leading-5 text-subtle">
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
          <FormField label="Skills" className="sm:col-span-2">
            <Textarea name="skills" defaultValue={profile.skills.join(", ")} rows={3} className="resize-y" />
          </FormField>
          <FormField label="Career interests">
            <Textarea name="careerInterests" defaultValue={profile.careerInterests.join(", ")} rows={3} className="resize-y" />
          </FormField>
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
          <FormField label={<>Additional links <span className="font-normal text-subtle">(one per line as <code>Label | https://example.com</code>)</span></>} className="sm:col-span-2 lg:col-span-3">
            <Textarea
              name="additionalSocialLinks"
              defaultValue={profile.additionalSocialLinks.map((link) => `${link.label} | ${link.url}`).join("\n")}
              rows={4}
              className="resize-y"
            />
          </FormField>
          <SaveButton label="Save links" />
        </form>
        <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-ui pt-4">
          <form action={rescanGithubAction}>
            <input type="hidden" name="userId" value={profile.id} />
            <Button type="submit" variant="secondary" size="sm"><CodeXml size={14} /> Re-scan GitHub</Button>
          </form>
          <form action={rescanLinkedInAction}>
            <input type="hidden" name="userId" value={profile.id} />
            <Button type="submit" variant="secondary" size="sm"><BriefcaseBusiness size={14} /> Validate LinkedIn URL</Button>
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

      <Section id="resume" title="Resume management" description={resumeSourcesLive ? `${detail.totals.baseResumes} base version(s), ${detail.totals.checkerReports} checker report(s), ${detail.totals.resumes} legacy resume record(s).` : "One or more Resume data sources are unavailable; each affected collection is labeled below."}>
        <form action={uploadResumeAction} className="grid items-end gap-4 border-b border-ui pb-5 sm:grid-cols-[1fr_1fr_auto]">
          <input type="hidden" name="userId" value={profile.id} />
          <Field label="Target role" name="targetRole" defaultValue={profile.currentRole} placeholder="Software Engineer" required />
          <FormField label="Resume PDF or DOCX" required>
            <Input name="resume" type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" required className="file:mr-3 file:border-0 file:bg-transparent file:text-xs file:font-medium file:text-foreground" />
          </FormField>
          <Button type="submit" variant="primary"><FileUp size={15} /> Add version</Button>
        </form>

        {!detail.availability.baseResumes ? (
          <Alert tone="warning" className="mt-5">Base Resume records are unavailable. No empty-state or zero value is being inferred.</Alert>
        ) : <div className="mt-5 space-y-3">
          {detail.baseResumes.map((resume) => (
            <Card as="article" key={String(resume.id)} className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">Version {String(resume.version)}</p>
                    {resume.is_current === true && <StatusBadge value="Current" />}
                    <StatusBadge value={`Score ${String(resume.overall_score ?? "-")}`} />
                  </div>
                  <p className="mt-1 text-xs text-subtle">{String(resume.original_name ?? "Unnamed resume")} | {dateTime(String(resume.uploaded_at ?? ""))}</p>
                </div>
                <div className="flex gap-2">
                  {typeof resume.file_url === "string" && <a href={resume.file_url} className={buttonStyles({ variant: "secondary", size: "sm" })}>Open file</a>}
                  <form action={removeResumeAction}>
                    <input type="hidden" name="userId" value={profile.id} />
                    <input type="hidden" name="resumeId" value={String(resume.id)} />
                    <ConfirmSubmitButton message={`Remove resume version ${String(resume.version)}? The stored file will be deleted.`} className={buttonStyles({ variant: "danger", size: "sm" })}>
                      Remove
                    </ConfirmSubmitButton>
                  </form>
                </div>
              </div>
              <div className="mt-3 grid gap-3 lg:grid-cols-2">
                <JsonBlock title="Parsed resume data" value={resume.parsed_data} />
                <JsonBlock title="Analysis report" value={resume.report} />
              </div>
            </Card>
          ))}
          {detail.baseResumes.length === 0 && <Empty text="No base resume versions." />}
        </div>}
        <DataSection title="Checker reports" count={detail.totals.checkerReports} items={detail.checkerReports} available={detail.availability.checkerReports} />
        <DataSection title="Legacy match/export records" count={detail.totals.resumes} items={detail.legacyResumes} available={detail.availability.resumes} />
      </Section>

      <Section id="billing" title="Subscription and billing" description={detail.availability.payments ? `${detail.paymentSummary.totalPayments} payment record(s), ${revenue} successful non-refunded lifetime revenue.` : "Payment history is unavailable; no billing value is being inferred."}>
        {detail.availability.payments ? (
          <div className="mb-6 grid gap-px rounded-lg border border-ui bg-ui sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-7" aria-label="Payment lifecycle totals">
            <Metric label="All payments" value={detail.paymentSummary.totalPayments.toLocaleString()} />
            <Metric label="Successful" value={detail.paymentSummary.successfulPayments.toLocaleString()} />
            <Metric label="Pending" value={detail.paymentSummary.pendingPayments.toLocaleString()} />
            <Metric label="Failed" value={detail.paymentSummary.failedPayments.toLocaleString()} />
            <Metric label="Cancelled" value={detail.paymentSummary.cancelledPayments.toLocaleString()} />
            <Metric label="Refunded" value={detail.paymentSummary.refundedPayments.toLocaleString()} />
            <Metric label="Settled revenue" value={revenue} />
          </div>
        ) : (
          <Alert tone="warning" className="mb-6">The complete payment ledger could not be loaded, so lifecycle totals and revenue are hidden.</Alert>
        )}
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
        <DataSection title="Payment history" count={detail.totals.payments} items={detail.payments} available={detail.availability.payments} />
        <DataSection title="Project unlocks" count={detail.totals.projectUnlocks} items={detail.projectUnlocks} available={detail.availability.projectUnlocks} />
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
        <p className="mt-4 text-xs leading-5 text-subtle">
          Password resets stay in Clerk&apos;s verified recovery flow. Admins can force logout all sessions but never receive or expose a user password.
        </p>
      </Section>

      <Section id="ai-usage" title="AI and API usage" description="Thirty-day provider-reported token consumption and recorded Talent Launch feature usage for this user.">
        {!detail.aiUsage.ready && <Alert tone="warning">{detail.aiUsage.error ?? "AI usage is unavailable."}</Alert>}
        <div className="grid gap-px rounded-lg border border-ui bg-ui sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-6">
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
          <Link href={`/dashboard/admin/ai?window=30d&user=${encodeURIComponent(profile.id)}`} className={buttonStyles({ variant: "ghost", size: "sm" })}>Open filtered AI dashboard</Link>
        </div>
        <TableShell className="mt-3">
          <Table className="min-w-[1050px] text-xs">
            <thead><tr><TableHead>Time</TableHead><TableHead>Feature</TableHead><TableHead>Provider / model</TableHead><TableHead>Status</TableHead><TableHead>Input</TableHead><TableHead>Output</TableHead><TableHead>Cost</TableHead><TableHead>Latency</TableHead><TableHead>Attempt</TableHead></tr></thead>
            <tbody>
              {detail.aiUsage.recentRequests.map((request) => <tr key={request.id}><TableCell className="whitespace-nowrap">{dateTime(request.createdAt)}</TableCell><TableCell>{request.feature}</TableCell><TableCell>{request.providerSlug} / {request.modelName}</TableCell><TableCell>{request.status}</TableCell><TableCell>{(request.tokensIn ?? 0).toLocaleString()}</TableCell><TableCell>{(request.tokensOut ?? 0).toLocaleString()}</TableCell><TableCell>${(request.estimatedCost ?? 0).toFixed(6)}</TableCell><TableCell>{request.latencyMs == null ? "-" : `${request.latencyMs} ms`}</TableCell><TableCell>{request.attemptNumber}{request.fallbackFrom ? " fallback" : ""}</TableCell></tr>)}
              {detail.aiUsage.recentRequests.length === 0 && <tr><TableCell colSpan={9} className="py-8 text-center text-subtle">No AI attempts in this window.</TableCell></tr>}
            </tbody>
          </Table>
        </TableShell>
        {detail.aiUsage.productFeatures.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2 text-xs">
            {detail.aiUsage.productFeatures.map((feature) => <span key={feature.feature} className="rounded-md border border-ui bg-surface-raised px-2 py-1 text-muted">{feature.feature.replaceAll("_", " ")}: {feature.events}</span>)}
          </div>
        )}
      </Section>

      <Section id="activity" title="Login and activity" description={`${detail.availability.clerk ? `${detail.sessions.length} recent Clerk session(s)` : "Clerk sessions unavailable"}, ${detail.availability.usageEvents ? `${detail.totals.usageEvents} recorded product usage event(s)` : "product usage unavailable"}.`}>
        {!detail.availability.clerk ? <Alert tone="warning">Clerk sessions are unavailable. No empty session history is being inferred.</Alert> : <TableShell>
          <Table className="min-w-[850px] text-xs">
            <thead>
              <tr><TableHead>Status</TableHead><TableHead>Browser</TableHead><TableHead>Device</TableHead><TableHead>IP</TableHead><TableHead>Location</TableHead><TableHead>Last active</TableHead></tr>
            </thead>
            <tbody>
              {detail.sessions.map((session) => (
                <tr key={session.id}>
                  <TableCell>{session.status}</TableCell><TableCell>{session.browser ?? "-"}</TableCell><TableCell>{session.device ?? "-"}</TableCell><TableCell className="font-mono">{session.ipAddress ?? "-"}</TableCell><TableCell>{session.location ?? "-"}</TableCell><TableCell>{dateTime(session.lastActiveAt)}</TableCell>
                </tr>
              ))}
              {detail.sessions.length === 0 && <tr><TableCell colSpan={6} className="py-8 text-center text-subtle">No Clerk session data available.</TableCell></tr>}
            </tbody>
          </Table>
        </TableShell>}
        <DataSection title="Usage events" count={detail.totals.usageEvents} items={detail.usageEvents} available={detail.availability.usageEvents} />
      </Section>

      <Section id="product-data" title="Talent Launch data" description="Linked records use the same user ID, so edits and diagnostics stay tied to one account.">
        <div className="grid gap-3 lg:grid-cols-2">
          <DataSection title="Applications" count={detail.totals.applications} items={detail.applications} available={detail.availability.applications} />
          <DataSection title="Application intelligence" count={detail.totals.applicationIntelligence} items={detail.applicationIntelligence} available={detail.availability.applicationIntelligence} />
          <DataSection title="Application timeline" count={detail.totals.applicationEvents} items={detail.applicationEvents} available={detail.availability.applicationEvents} />
          <DataSection title="Application follow-ups" count={detail.totals.applicationFollowUps} items={detail.applicationFollowUps} available={detail.availability.applicationFollowUps} />
          <DataSection title="Application attachments" count={detail.totals.applicationAttachments} items={detail.applicationAttachments} available={detail.availability.applicationAttachments} />
          <DataSection title="Job descriptions" count={detail.totals.jobDescriptions} items={detail.jobDescriptions} available={detail.availability.jobDescriptions} />
          <DataSection title="GitHub projects" count={detail.totals.generatedProjects} items={detail.generatedProjects} available={detail.availability.generatedProjects} />
          <DataSection title="Project library contributions" count={detail.totals.projectTemplates} items={detail.projectTemplates} available={detail.availability.projectTemplates} />
          <DataSection title="LinkedIn reports" count={detail.totals.linkedinAudits} items={detail.linkedinAudits} available={detail.availability.linkedinAudits} />
          <DataSection title="Portfolio analyses" count={detail.totals.portfolioAnalyses} items={detail.portfolioAnalyses} available={detail.availability.portfolioAnalyses} />
          <DataSection title="Portfolio recommendation decisions" count={detail.totals.portfolioRecommendations} items={detail.portfolioRecommendations} available={detail.availability.portfolioRecommendations} />
          <DataSection title="Unified profile versions" count={detail.totals.unifiedProfiles} items={detail.unifiedProfiles} available={detail.availability.unifiedProfiles} />
          <DataSection title="Profile sync decisions" count={detail.totals.profileSyncSuggestions} items={detail.profileSyncSuggestions} available={detail.availability.profileSyncSuggestions} />
          <DataSection title="Career Memory snapshots" count={detail.totals.careerMemorySnapshots} items={detail.careerMemorySnapshots} available={detail.availability.careerMemorySnapshots} />
          <DataSection title="Career goals" count={detail.totals.careerGoals} items={detail.careerGoals} available={detail.availability.careerGoals} />
          <DataSection title="Learning history" count={detail.totals.careerLearning} items={detail.careerLearning} available={detail.availability.careerLearning} />
          <DataSection title="Interview sessions" count={detail.totals.interviewSessions} items={detail.interviewSessions} available={detail.availability.interviewSessions} />
          <DataSection title="Recruiter sharing requests" count={detail.totals.recruiterShareRequests} items={detail.recruiterShareRequests} available={detail.availability.recruiterShareRequests} />
          <DataSection title="Recruiter sharing grants" count={detail.totals.candidateSharingGrants} items={detail.candidateSharingGrants} available={detail.availability.candidateSharingGrants} />
        </div>
      </Section>

      <Section id="audit" title="Admin audit trail" description={detail.availability.auditLogs ? `${detail.totals.auditLogs} action(s) targeting this user, including previous and new values.` : "Audit records are unavailable; no empty audit trail is being inferred."}>
        <DataSection title="Audit entries" count={detail.totals.auditLogs} items={detail.auditLogs} available={detail.availability.auditLogs} open />
      </Section>
    </Page>
  );
}

function Section({ id, title, description, children }: { id: string; title: string; description: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-32 border-b border-ui py-8 sm:py-10">
      <div className="mb-6 max-w-4xl">
        <h2 className="text-lg font-semibold text-foreground">{title}</h2>
        <p className="mt-1.5 text-sm leading-6 text-muted">{description}</p>
      </div>
      {children}
    </section>
  );
}

function Field({ label, name, defaultValue, className, required, ...props }: { label: string; name: string; defaultValue?: string | null; className?: string } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "name" | "defaultValue" | "className">) {
  return (
    <FormField label={label} className={className} required={required}>
      <Input name={name} defaultValue={defaultValue ?? ""} required={required} {...props} />
    </FormField>
  );
}

function SelectField({ label, name, value, options, labels }: { label: string; name: string; value: string; options: readonly string[]; labels?: Record<string, string> }) {
  return (
    <FormField label={label}>
      <Select name={name} defaultValue={value}>
        {options.map((option) => <option key={option || "none"} value={option}>{labels?.[option] ?? (option ? option.replaceAll("_", " ") : "Not set")}</option>)}
      </Select>
    </FormField>
  );
}

function SaveButton({ label }: { label: string }) {
  return <Button type="submit" variant="primary" className="self-end"><Save size={15} /> {label}</Button>;
}

function ReadValue({ label, value, compact = false }: { label: string; value: string | null; compact?: boolean }) {
  return <div className={compact ? "px-3 py-1" : "bg-surface px-4 py-3"}><p className="text-[10px] font-medium uppercase text-subtle">{label}</p><p className="mt-1 break-words text-xs text-foreground">{value || "-"}</p></div>;
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="min-w-0 bg-surface px-4 py-3"><p className="text-[10px] font-medium uppercase text-subtle">{label}</p><p className="mt-1 break-words text-sm font-medium tabular-nums text-foreground">{value}</p></div>;
}

function SummaryMetric({ icon, label, value, detail }: { icon: React.ReactNode; label: string; value: string; detail: string }) {
  return (
    <div className="min-w-0 bg-surface px-4 py-4">
      <dt className="flex items-center gap-2 text-xs font-medium text-muted"><span className="text-subtle" aria-hidden="true">{icon}</span>{label}</dt>
      <dd className="mt-2 break-words text-lg font-semibold tabular-nums text-foreground">{value}</dd>
      <p className="mt-1 truncate text-xs text-subtle" title={detail}>{detail}</p>
    </div>
  );
}

function StatusBadge({ value, tone = "default" }: { value: string; tone?: "default" | "success" | "warning" | "danger" }) {
  const color = tone === "danger"
    ? "border-danger/30 bg-danger/8 text-danger-light"
    : tone === "warning"
      ? "border-warning/30 bg-warning/8 text-warning-light"
      : tone === "success"
        ? "border-success/30 bg-success/8 text-success-light"
        : "border-ui bg-surface-raised text-muted";
  return <span className={`inline-flex rounded-md border px-2 py-1 text-[10px] font-medium uppercase ${color}`}>{value.replaceAll("_", " ")}</span>;
}

function sourceIssueLabel(issue: NonNullable<AdminUserDataSource["issue"]>): string {
  if (issue === "schema_missing") return "migration required";
  if (issue === "schema_outdated") return "compatibility schema";
  if (issue === "permission_denied") return "database permission denied";
  if (issue === "provider_unavailable") return "provider unavailable";
  return "query failed";
}

function AccountButton({ userId, action, label, icon, danger = false }: { userId: string; action: string; label: string; icon: React.ReactNode; danger?: boolean }) {
  return (
    <form action={accountAction}>
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="accountAction" value={action} />
      <ConfirmSubmitButton message={`${label} this user?`} className={buttonStyles({ variant: danger ? "danger" : "secondary", size: "sm", className: "h-full min-h-11 w-full" })}>
        {icon} {label}
      </ConfirmSubmitButton>
    </form>
  );
}

function DataSection({ title, count, items, available = true, open = false }: { title: string; count: number; items: Record<string, unknown>[]; available?: boolean; open?: boolean }) {
  return (
    <details open={open} className="mt-4 rounded-lg border border-ui bg-surface">
      <summary className="flex min-h-11 cursor-pointer items-center px-4 py-3 text-sm font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/55">{title} <span className={`ml-1 ${available ? "text-subtle" : "text-warning-light"}`}>{available ? `(${count.toLocaleString()})` : "(Unavailable)"}</span></summary>
      <div className="border-t border-ui">
        {!available ? (
          <Alert tone="warning" className="m-3">This data source did not load, so no zero or empty state is being inferred.</Alert>
        ) : (
          <>
            {items.map((item, index) => <JsonBlock key={String(item.id ?? `${title}-${index}`)} title={rowTitle(item, index)} value={item} />)}
            {items.length === 0 && <Empty text={`No ${title.toLowerCase()}.`} />}
            {count > items.length && <p className="border-t border-ui px-4 py-3 text-xs text-subtle">Showing the latest {items.length.toLocaleString()} of {count.toLocaleString()} records.</p>}
          </>
        )}
      </div>
    </details>
  );
}

function JsonBlock({ title, value }: { title: string; value: unknown }) {
  return (
    <details className="border-b border-ui p-3 last:border-b-0">
      <summary className="min-h-8 cursor-pointer rounded-md px-1 py-1.5 text-xs font-medium text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/55">{title}</summary>
      <pre className="mt-3 max-h-96 overflow-auto rounded-md border border-ui bg-control p-3 text-[11px] leading-5 text-muted" tabIndex={0}>{JSON.stringify(value, null, 2)}</pre>
    </details>
  );
}

function Empty({ text }: { text: string }) {
  return <EmptyState compact className="m-3" title={text} description="No records are available for this user." />;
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
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency }).format(amount / 100);
  } catch {
    return `${currency} ${(amount / 100).toFixed(2)}`;
  }
}

function formatRevenue(revenueByCurrency: Record<string, number>): string {
  const entries = Object.entries(revenueByCurrency).sort(([left], [right]) => left.localeCompare(right));
  return entries.length > 0
    ? entries.map(([currency, amount]) => money(amount, currency)).join(" + ")
    : "No revenue";
}
