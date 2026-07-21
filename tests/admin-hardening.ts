import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();

function source(file: string): string {
  return fs.readFileSync(path.join(root, file), "utf8");
}

function check(name: string, condition: unknown) {
  assert.ok(condition, name);
}

const migration = source("supabase/migrations/20260708023000_admin_console_hardening.sql");
const checkerMigration = source("supabase/migrations/20260709090000_resume_checker_reports.sql");
const schema = source("supabase/schema.sql");
const billing = source("src/lib/billing.ts");
const verifyRoute = source("src/app/api/payments/verify/route.ts");
const webhookRoute = source("src/app/api/payments/webhook/route.ts");
const createOrderRoute = source("src/app/api/payments/create-order/route.ts");
const resumeMatchRoute = source("src/app/api/resume/match/route.ts");
const adminUsers = source("src/lib/admin-users.ts");
const adminPayments = source("src/lib/admin-payments.ts");
const adminConfig = source("src/lib/admin-config.ts");
const adminHealth = source("src/lib/admin-health.ts");
const adminProjects = source("src/lib/admin-projects.ts");
const projectFiles = source("src/lib/project-files.ts");
const projectUploadPanel = source("src/components/admin/project-upload-panel.tsx");
const adminOverviewPage = source("src/app/dashboard/admin/page.tsx");
const adminAiPage = source("src/app/dashboard/admin/ai/page.tsx");
const adminLayout = source("src/app/dashboard/admin/layout.tsx");
const adminPaymentsPage = source("src/app/dashboard/admin/payments/page.tsx");
const checkerDbReadiness = source("src/lib/checker-db-readiness.ts");
const checkerHistory = source("src/lib/resume-checker-history.ts");
const checkerExportRoute = source("src/app/api/resume/check/export-report/route.ts");
const serverAuth = source("src/lib/server-auth.ts");
const mockClerkServer = source("tests/_mock-clerk-server.ts");
const proxy = source("src/proxy.ts");
const checkerPage = source("src/app/dashboard/checker/page.tsx");
const checkerCheckRoute = source("src/app/api/resume/check/route.ts");
const checkerHistoryRoute = source("src/app/api/resume/check/history/route.ts");
const checkerFlow = source("src/components/resume/checker-flow.tsx");
const documentEditor = source("src/components/resume/document-editor.tsx");
const checkerPersistence = source("src/lib/resume-checker-persistence.ts");
const resumePdf = source("src/lib/resume-pdf.tsx");
const resumeExportRoute = source("src/app/api/resume/export/route.ts");
const razorpay = source("src/lib/razorpay.ts");
const adminAuth = source("src/lib/admin.ts");
const dashboardLayout = source("src/app/dashboard/layout.tsx");
const interviewPage = source("src/app/dashboard/interviews/page.tsx");
const interviewAccess = source("src/lib/interview-access.ts");
const sharingPage = source("src/app/dashboard/sharing/page.tsx");
const candidateInterviewRoutes = [
  source("src/app/api/v1/interviews/route.ts"),
  source("src/app/api/v1/interviews/[sessionId]/route.ts"),
  source("src/app/api/v1/interviews/[sessionId]/answer/route.ts"),
  source("src/app/api/v1/interviews/[sessionId]/finish/route.ts"),
];
const legacyInterviewRoutes = [
  source("src/app/api/resume/interview/start/route.ts"),
  source("src/app/api/resume/interview/answer/route.ts"),
  source("src/app/api/resume/interview/finish/route.ts"),
];
const sharingRoute = source("src/app/api/v1/candidate-sharing/route.ts");

for (const sql of [migration, schema]) {
  check("payments order constraint is idempotent", sql.includes("payments_order_id_unique"));
  check(
    "payments order uniqueness exists",
    /razorpay_order_id\s+text\s+unique|unique\s*\(\s*razorpay_order_id\s*\)|payments_razorpay_order_id_unique_idx/.test(sql),
  );
  check("project unlocks have payment index", sql.includes("project_unlocks_payment_idx"));
  check("audit logs have admin index", sql.includes("admin_audit_logs_admin_idx"));
  check("admin tables revoke browser roles", sql.includes("from anon, authenticated"));
  check("admin tables grant service role", sql.includes("to service_role"));
}

for (const sql of [checkerMigration, schema]) {
  check("checker report table exists", sql.includes("resume_checker_reports"));
  check("checker report table has RLS", sql.includes("resume_checker_reports enable row level security"));
  check("checker report table revokes browser roles", sql.includes("resume_checker_reports from anon, authenticated"));
  check("checker report table grants service role", sql.includes("resume_checker_reports to service_role"));
  check("checker report migration reloads PostgREST schema", sql.toLowerCase().includes("notify pgrst, 'reload schema'"));
}

check(
  "recordPayment upserts by Razorpay order id",
  /upsert\(payload,\s*\{\s*onConflict:\s*"razorpay_order_id"\s*\}\)/.test(billing),
);
check("recordPayment refuses refunded order overwrite", billing.includes("refusing to overwrite refunded order"));
check("markPaymentPaid refuses refunded orders", billing.includes('existing?.status === "refunded"') && billing.includes('.neq("status", "refunded")'));
check("verify route blocks refunded replay", verifyRoute.includes("This payment has already been refunded."));
check("webhook skips refunded replay", webhookRoute.includes('skipped: "refunded"'));
check("create-order uses shared server auth", createOrderRoute.includes("getAuthUserId()") && !createOrderRoute.includes("@clerk/nextjs/server"));
check("resume match uses shared server auth", resumeMatchRoute.includes("getAuthUserId()") && !resumeMatchRoute.includes("@clerk/nextjs/server"));
check("project unlock refund revokes entitlement", billing.includes("project_unlock.revoked"));
check("legacy refunds do not downgrade plans", !billing.includes("setUserPlan(") || !/markPaymentRefunded[\s\S]*setUserPlan/.test(billing));

check("verify recovery records missing payment rows", verifyRoute.includes("recordPayment({"));
check("verify recovery preserves Razorpay amount and currency", verifyRoute.includes("orderMoney(payment, order"));
check("webhook recovery records missing payment rows", webhookRoute.includes("recordPayment({"));
check("webhook grants use event amount and currency", webhookRoute.includes("webhookMoney(payment, order, rec)"));

check("self-admin removal uses bootstrap guard", adminUsers.includes("hasBootstrapAdminAccess(admin)"));
check("self-admin removal has explicit error", adminUsers.includes("cannot remove your own admin access"));
check("admin payments have shared success classifier", adminPayments.includes("SUCCESSFUL_PAYMENT_STATUSES"));
check("admin payments exclude refunded rows from success", adminPayments.includes("refundId || refundedAt"));
check("admin payment analytics sums successful revenue only", adminPayments.includes("const successful = payments.filter((payment) => payment.successful)"));
check("admin overview uses payment analytics helper", adminUsers.includes("getAdminPaymentAnalytics()"));
check("admin overview shows successful payment count", adminOverviewPage.includes("overview.successfulPayments"));
check("admin overview shows ARPU", adminOverviewPage.includes("averageRevenuePerUserPaise"));
check("admin overview shows live AI usage", adminOverviewPage.includes('getAiUsageOverview("24h")'));
check("AI dashboard shows per-user token consumption", adminAiPage.includes("Usage by user") && adminAiPage.includes("Input tokens") && adminAiPage.includes("Output tokens"));
check("admin payments page uses normalized payment rows", adminPaymentsPage.includes("listAdminPayments"));
check("admin payments page exposes search filters", adminPaymentsPage.includes("Search user, invoice, transaction, order"));
check("integration clear mutation exists", adminConfig.includes("clearIntegrationConfigField"));
check("integration clear is audited", adminConfig.includes("integration_config.cleared"));
check("Razorpay client cache includes key secret", razorpay.includes("keySecret: string") && razorpay.includes("client.keySecret !== config.keySecret"));
check("development never grants implicit admin access", !adminAuth.includes('process.env.NODE_ENV !== "production" ? user : null'));
check("retired preview navigation is absent", !dashboardLayout.includes('href: "/dashboard/sharing"') && !dashboardLayout.includes('href: "/dashboard/memory"') && !dashboardLayout.includes('href: "/dashboard/organization"'));
check("Interview Coach is promoted in candidate navigation", dashboardLayout.includes('href: "/dashboard/interviews"'));
check("candidate Interview Coach uses the paid entitlement", interviewPage.includes('appUserAllowsConfiguredFeature(user, "interview_prep")') && interviewPage.includes("<InterviewWorkspace"));
check("retired recruiter sharing page redirects", sharingPage.includes('redirect("/dashboard")'));
check("shared interview access preserves admin QA and paid entitlement", interviewAccess.includes("requireAdminApi") && interviewAccess.includes('requireFeature("interview_prep"'));
for (const route of candidateInterviewRoutes) check("candidate interview API uses shared entitlement", route.includes("requireInterviewApiAccess"));
for (const route of legacyInterviewRoutes) check("legacy interview API remains admin-only", route.includes("requireAdminApi"));
check("candidate sharing API requires admin", sharingRoute.includes("requireAdminApi"));
check("server auth test bypass is localhost-only", serverAuth.includes("allowPlaywrightAuthBypass") && serverAuth.includes('headers()') && serverAuth.includes('"localhost"'));
check("legacy account schema preserves Clerk authentication", serverAuth.includes("if (isMissingSchemaError(error)) return userId"));
check("mock Clerk server test bypass is localhost-only", mockClerkServer.includes("allowMockAuth") && mockClerkServer.includes('headers()') && mockClerkServer.includes('"localhost"'));
check("proxy Playwright shortcut is localhost-only", proxy.includes("isLocalPlaywrightRequest") && proxy.includes("req.nextUrl.hostname") && proxy.includes("mock_user"));
check("admin health helper reports missing schema", adminHealth.includes("getAdminSchemaHealth"));
check("admin health maps AI tables to their migration", adminHealth.includes('ai_providers: "20260709204154_ai_orchestration.sql"'));
check("retired modules do not block admin readiness", !/career_memory_snapshots|interview_answer_attempts|recruiter_organizations|enterprise_branches/.test(adminHealth));
check("admin health probes AI usage analytics", adminHealth.includes('get_ai_usage_analytics: "20260710165256_ai_usage_analytics.sql"'));
check("admin schema banner renders exact pending migrations", adminLayout.includes("schemaHealth.pendingMigrations"));
check("admin health uses runtime-like select probe", !adminHealth.includes("head: true"));
check("admin overview reads checker persistence status", adminOverviewPage.includes("getCheckerPersistenceStatus()"));
check("admin overview shows checker history readiness", adminOverviewPage.includes("Checker History"));
check("admin overview points to checker migration", adminOverviewPage.includes("RESUME_CHECKER_MIGRATION_PATH"));
check("admin overview shows PostgREST reload command", adminOverviewPage.includes("POSTGREST_SCHEMA_RELOAD_SQL"));
check("admin overview distinguishes missing Supabase env", adminOverviewPage.includes("persistence.configured"));
check("checker db readiness uses runtime-like select probe", !checkerDbReadiness.includes("head: true"));
check("checker history reads are user scoped", checkerHistory.includes('.eq("user_id", userId)'));
check("checker history restores Base Resume and GitHub context", checkerHistory.includes("baseResume: readBaseResume(row.metadata)") && checkerFlow.includes("setBaseResume(item.baseResume)"));
check("checker history save fails when row missing", checkerHistory.includes("if (!existing) return false"));
check("checker export loads saved report by owner", checkerExportRoute.includes("getCheckerReport(userId, reportId)"));
check("checker page reads persistence status server-side", checkerPage.includes("getCheckerPersistenceStatus()"));
check("checker page passes persistence to client flow", checkerPage.includes("persistence={persistence}"));
check(
  "checker page passes a usable owned application JD to the client flow",
  checkerPage.includes("await getApplication(userId, applicationId)")
    && checkerPage.includes("application && application.jd_text.trim().length >= 20")
    && checkerPage.includes("applicationJobDescription={applicationJobDescription}"),
);
check("checker check response reports history availability", checkerCheckRoute.includes("historyAvailable: Boolean(reportId)"));
check("checker history route avoids listing when persistence unavailable", checkerHistoryRoute.includes("persistence.available ? await listCheckerReports(userId, limit + 1, offset) : []"));
check("checker flow shows unavailable history panel", checkerFlow.includes("Saved checker history is temporarily unavailable."));
check("checker flow disables save when history unavailable", checkerFlow.includes("disabled={saving || !reportId || !historyAvailable}"));
check("checker flow has expanded neutral builder controls", checkerFlow.includes("onHeadingStyleChange"));
check("checker onboarding only offers role and JD fields for an application handoff", checkerFlow.includes("applicationJobDescription &&") && checkerFlow.includes('data-testid="checker-target-role"') && checkerFlow.includes('data-testid="checker-job-description"'));
check("checker route accepts resume without target role", !checkerCheckRoute.includes("Add a target role before running the checker"));
check("checker report includes career profile completeness", checkerFlow.includes('data-testid="career-profile-completeness"'));
check("resume PDF option parsing omits invalid fields", resumePdf.includes("const parsed: Partial<ResumePdfOptions> = {}"));
check("resume export preserves query template unless options override", resumeExportRoute.includes("pdfOptions.template ?? parsePdfTemplate"));
check("admin project update verifies affected row", adminProjects.includes(".update(update)") && adminProjects.includes(".select(\"id\")") && adminProjects.includes(".maybeSingle()"));
check("admin project delete is attributed and soft", adminProjects.includes("deleted_at: now") && adminProjects.includes("deleted_by: deletedBy ?? null") && adminProjects.includes("return Boolean(softDelete.data)"));
check("admin project stats use paged database reads", adminProjects.includes(".range(from, from + PAGE_READ_SIZE - 1)") && !adminProjects.includes(".limit(500)") && !adminProjects.includes(".limit(1000)") && !adminProjects.includes(".limit(5000)"));
check("admin project duplicate helper exists", adminProjects.includes("duplicateAdminProjectTemplate"));
check("admin project publish helper exists", adminProjects.includes("setAdminProjectTemplateActive"));
check("project upload create progress exists", projectUploadPanel.includes("CREATE_STAGES") && projectUploadPanel.includes("Creating template"));
check("project import keeps uploaded README", !projectFiles.includes('basename === "readme.md"'));
check("checker persistence helper does not expose service role", !checkerPersistence.includes("SUPABASE_SERVICE_ROLE_KEY"));
check("checker persistence reports inaccessible resources", checkerPersistence.includes("inaccessibleTables"));
check("checker persistence reports configured state", checkerPersistence.includes("configured: false"));
for (const appSource of [checkerFlow, documentEditor, resumePdf]) {
  check("resume builder stays institute-neutral", !/\b(IIT|Patna|contentRoll|contentCourse|contentCollege)\b/.test(appSource));
}

console.log("admin hardening tests passed");
