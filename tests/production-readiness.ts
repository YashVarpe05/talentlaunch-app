import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { detectResumeFileKind } from "../src/lib/extract";
import { getAppOrigin } from "../src/lib/app-url";
import { isPrivateNetworkAddress, parseOutboundHttpUrl } from "../src/lib/network-security";
import { readResumeJson } from "../src/lib/resume-api";
import { safePostgrestSearchTerm } from "../src/lib/postgrest-search";

const root = process.cwd();
const source = (file: string) => fs.readFileSync(path.join(root, file), "utf8");

const previousAppUrl = process.env.APP_URL;
const previousVercelUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL;
process.env.APP_URL = "https://talentlaunch.example/path/";
assert.equal(getAppOrigin(), "https://talentlaunch.example");
delete process.env.APP_URL;
process.env.VERCEL_PROJECT_PRODUCTION_URL = "talentlaunch.vercel.app";
assert.equal(getAppOrigin(), "https://talentlaunch.vercel.app");
if (previousAppUrl === undefined) delete process.env.APP_URL; else process.env.APP_URL = previousAppUrl;
if (previousVercelUrl === undefined) delete process.env.VERCEL_PROJECT_PRODUCTION_URL; else process.env.VERCEL_PROJECT_PRODUCTION_URL = previousVercelUrl;

assert.equal(detectResumeFileKind(new TextEncoder().encode("%PDF-1.7\n")), "pdf");
assert.equal(detectResumeFileKind(Uint8Array.from([0x50, 0x4b, 0x03, 0x04])), "docx");
assert.equal(detectResumeFileKind(new TextEncoder().encode("plain text")), null);

for (const address of ["127.0.0.1", "10.0.0.1", "169.254.169.254", "192.168.1.2", "::1", "fd00::1"]) {
  assert.equal(isPrivateNetworkAddress(address), true, `${address} is private`);
}
assert.equal(isPrivateNetworkAddress("8.8.8.8"), false);
assert.equal(isPrivateNetworkAddress("203.0.114.1"), false);
assert.equal(parseOutboundHttpUrl("https://api.example.com/v1").hostname, "api.example.com");
assert.throws(() => parseOutboundHttpUrl("http://api.example.com"), /HTTPS/);
assert.throws(() => parseOutboundHttpUrl("https://127.0.0.1"), /Private/);
assert.throws(() => parseOutboundHttpUrl("https://user:pass@example.com"), /credentials/);
assert.equal(safePostgrestSearchTerm("hello),status.eq.paid"), "hello status eq paid");

async function verifyBoundedResumeJson(): Promise<void> {
  assert.deepEqual(
    await readResumeJson(new Request("https://talentlaunch.test/api/resume", { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"ok":true}' }), 64),
    { ok: true },
  );
  await assert.rejects(
    readResumeJson(new Request("https://talentlaunch.test/api/resume", { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"tooLarge":true}' }), 4),
    /too large/i,
  );
}

const verifyRoute = source("src/app/api/payments/verify/route.ts");
const createOrderRoute = source("src/app/api/payments/create-order/route.ts");
const ownershipCheck = verifyRoute.indexOf("existingPayment.userId !== userId");
const paidMutation = verifyRoute.indexOf("markPaymentPaid(razorpay_order_id");
assert.ok(ownershipCheck >= 0 && ownershipCheck < paidMutation, "payment ownership is checked before mutation");
assert.ok(verifyRoute.indexOf('payment.status !== "captured"') < paidMutation, "payment capture is confirmed with Razorpay before entitlement mutation");
assert.ok(verifyRoute.includes("payment.order_id !== razorpay_order_id"), "payment verification binds the payment to the expected order");
assert.ok(
  createOrderRoute.includes('process.env.NODE_ENV !== "production"') &&
    createOrderRoute.includes("Payments are temporarily unavailable"),
  "unconfigured production checkout cannot grant a paid plan",
);

const accountRoute = source("src/app/api/account/delete/route.ts");
const accountDeletion = source("src/lib/account-deletion.ts");
assert.ok(
  accountDeletion.includes("prepareResumeStorageForAccountDeletion")
    && accountDeletion.includes("finalizeResumeStorageAfterIdentityDeletion"),
  "account deletion protects private files before identity removal and sweeps them afterward",
);
assert.match(
  `${accountRoute}\n${accountDeletion}`,
  /clerk\.users\.deleteUser\(validUserId\(userId\)\)/,
  "account deletion removes Clerk identity through its durable finalizer",
);

const baseResume = source("src/lib/base-resume.ts");
const migration = source("supabase/migrations/20260709225546_atomic_base_resume_replacement.sql");
assert.ok(baseResume.includes('rpc("replace_base_resume"'), "base resume uses atomic database function");
assert.ok(baseResume.includes("saveBaseResumeCompat"), "base resume keeps a safe pre-migration fallback");
assert.ok(migration.includes("pg_advisory_xact_lock"), "base resume replacement serializes per user");
assert.ok(migration.includes("security invoker"), "base resume function does not bypass caller privileges");
assert.ok(migration.includes("from public, anon, authenticated"), "base resume function revokes browser execution");
assert.ok(migration.includes("to service_role"), "base resume function grants server execution");

const webhook = source("src/app/api/payments/webhook/route.ts");
assert.ok(webhook.includes("MAX_WEBHOOK_BYTES"), "webhook body is bounded");
assert.ok(webhook.includes("x-razorpay-event-id") && webhook.includes("claimWebhookEvent"), "webhook replay IDs are persisted before processing");

const aiService = source("src/lib/ai.ts");
assert.ok(aiService.includes('redirect: "error"'), "AI service redirects are blocked");
assert.ok(aiService.includes("AbortSignal.timeout"), "AI service request has a timeout");
assert.ok(aiService.includes('process.env.NODE_ENV !== "production"') && aiService.includes("if (!developmentFallbackAllowed()) throw new AiBusyError()"), "production AI rewrites do not return development placeholder copy");

const serverAuth = source("src/lib/server-auth.ts");
const authenticatedFetch = source("src/lib/use-authenticated-fetch.ts");
const github = source("src/lib/github.ts");
const githubConnect = source("src/app/api/github/connect/route.ts");
const githubCallback = source("src/app/api/github/callback/route.ts");
const githubFlow = source("src/components/github/github-flow.tsx");
const githubPush = source("src/app/api/github/push-project/route.ts");
const applications = source("src/lib/applications.ts");
const githubPublicScan = source("src/lib/github-public-scan.ts");
const checkerRoute = source("src/app/api/resume/check/route.ts");
const checkerFlow = source("src/components/resume/checker-flow.tsx");
const improvementRoute = source("src/app/api/resume/improve/route.ts");
const createVersionRoute = source("src/app/api/resume/check/create-version/route.ts");
const documentEditor = source("src/components/resume/document-editor.tsx");
const resumeExtract = source("src/lib/extract.ts");
const resumeService = source("src/lib/resume-service.ts");
const resumeRepository = source("src/lib/resume-repository.ts");
const resumeBuilderRepository = source("src/lib/resume-builder-repository.ts");
const architectureMigration = source("supabase/migrations/20260711103000_resume_architecture_hardening.sql");
const interviewStore = source("src/lib/resume-interview.ts");
const reportExport = source("src/app/api/resume/check/export-report/route.ts");
const careerRoute = source("src/app/api/v1/career-profile/route.ts");
const careerMigration = source("supabase/migrations/20260710124404_career_intelligence_engine.sql");
assert.ok(
  serverAuth.includes('process.env.NODE_ENV === "production" ? null : userId'),
  "account status lookup fails closed in production",
);
assert.ok(github.includes('process.env.NODE_ENV !== "production"'), "GitHub simulation is environment-gated");
assert.ok(githubConnect.includes("pkceChallenge(verifier)"), "GitHub OAuth uses an S256 PKCE challenge");
assert.ok(githubCallback.includes("safeEqual(state, cookieState)") && githubCallback.includes("gh_oauth_verifier"), "GitHub OAuth validates state and the PKCE verifier");
assert.ok(
  authenticatedFetch.includes("useAuth()")
    && authenticatedFetch.includes("getTokenRef.current = getToken")
    && authenticatedFetch.includes("await getTokenRef.current()"),
  "authenticated client requests use the latest Clerk token without destabilizing the fetch callback",
);
assert.ok(githubFlow.includes("useAuthenticatedFetch()") && githubFlow.includes("authenticatedFetch(`/api/github/status"), "GitHub status waits for an authenticated client request");
assert.ok(githubFlow.includes("initialStatusRequest.current"), "GitHub status makes one initial hydration request");
assert.ok(githubPush.includes("isGithubDevModeAllowed()"), "production GitHub pushes cannot be simulated");
assert.ok(githubPush.indexOf("getIntegration(userId)") < githubPush.indexOf("generateReadme({"), "GitHub connection is verified before spending an AI generation call");
assert.ok(githubPush.includes('enforceDailyLimit(userId, user?.current_plan ?? "free", "github_readme")'), "project README generation is rate limited");
assert.ok(githubPublicScan.includes("AbortSignal.timeout(8_000)"), "public GitHub scans have a bounded network timeout");
assert.ok(
  baseResume.includes('status: "unknown"') && !baseResume.includes("TalentLaunchResumeLinkValidator"),
  "LinkedIn enrichment remains URL-only and does not probe or scrape profiles",
);
assert.ok(applications.includes("devStoreAllowed()"), "production applications cannot use ephemeral storage");
assert.ok(
  checkerRoute.includes("if (draftOnly)") && checkerRoute.includes("updateCheckerReportAnalysis"),
  "edited-draft reanalysis updates history without creating another Base Resume",
);
assert.ok(!checkerFlow.includes(".txt,text/plain"), "resume upload UI does not promise unsupported plain-text files");
assert.ok(checkerFlow.includes("useAuthenticatedFetch()") && checkerFlow.includes("authenticatedFetch(\"/api/resume/check\""), "Resume Checker upload carries the Clerk session token");
for (const clientPath of [
  "src/components/resume/resume-improvement-studio.tsx",
  "src/components/resume/document-editor.tsx",
  "src/components/resume/cover-letter-card.tsx",
  "src/components/resume/resume-history.tsx",
  "src/components/resume/optimizer-editor.tsx",
  "src/components/resume/match-flow.tsx",
  "src/components/applications/application-board.tsx",
  "src/components/billing/plans.tsx",
  "src/components/career/career-dashboard.tsx",
  "src/components/delete-account-button.tsx",
  "src/components/linkedin/linkedin-flow.tsx",
]) {
  const clientSource = source(clientPath);
  assert.ok(clientSource.includes("useAuthenticatedFetch()"), `${clientPath} uses the shared authenticated request path`);
  assert.doesNotMatch(clientSource, /\bfetch\(/, `${clientPath} cannot bypass Clerk-aware requests`);
}
assert.ok(checkerFlow.includes("The analysis completed, but the report response was incomplete"), "Resume Checker rejects an incomplete report payload explicitly");
assert.ok(improvementRoute.indexOf('requireFeature("resume_optimize", req)') < improvementRoute.indexOf("generateResumeImprovement("), "structured AI suggestions remain behind the optimize feature gate");
assert.ok(improvementRoute.includes("recordResumeImprovementEvent"), "Resume improvement generation and decisions emit domain audit events");
assert.ok(resumeBuilderRepository.includes('.eq("id", input.resumeVersionId).eq("user_id", input.userId)'), "Resume improvement audit ownership-checks the referenced Resume version");
assert.ok(createVersionRoute.indexOf("getAuthUserId()") < createVersionRoute.indexOf("await saveResumeFoundation"), "Resume Version creation verifies ownership before persistence");
assert.ok(createVersionRoute.indexOf("await getCheckerReport(userId, reportId)") < createVersionRoute.indexOf("await saveResumeFoundation"), "Resume Version metadata accepts only an owned checker report");
assert.ok(documentEditor.includes("setPendingLine") && documentEditor.includes("acceptPendingLine"), "editor AI rewrites require explicit approval");
assert.ok(!documentEditor.includes("commitTimer"), "editor changes are not lost behind a pending debounce when an action runs");
assert.ok(resumeExtract.includes("validateResumeUpload"), "legacy resume extraction uses the hardened upload validator");
assert.ok(resumeRepository.includes("reclaimResumeUploadSession") && resumeService.includes("UPLOAD_PROCESSING_LEASE_MS"), "interrupted upload completion can be reclaimed safely");
assert.ok(resumeService.includes('session.status !== "processing" && Date.parse(session.expiresAt)'), "an active upload lease is not expired by the initial upload deadline");
assert.ok(resumeService.includes("downloadResumeFile(recoveryPath)") && resumeService.includes("findCommittedVersion"), "promoted upload files survive uncertain database responses and can be recovered");
assert.ok(!createVersionRoute.includes("body?.overallScore"), "published Resume Version scores are never trusted from the client");
assert.ok(createVersionRoute.includes("updateBaseResumeAnalysisProjection"), "published Resume Version score projection comes from server analysis");
assert.ok(architectureMigration.includes("sync_current_base_resume_profile"), "Base Resume restore and removal resynchronize profile fields");
assert.ok(architectureMigration.includes("security invoker") && architectureMigration.includes("from public, anon, authenticated"), "profile synchronization trigger keeps server-only privileges");
assert.ok(architectureMigration.includes("resume_architecture_ready") && architectureMigration.includes("base_resumes_profile_sync_update"), "database readiness verifies the profile synchronization trigger");
assert.ok(interviewStore.includes('process.env.NODE_ENV !== "production"'), "interview memory storage is disabled in production");
assert.ok(reportExport.includes("MAX_REPORT_BODY_BYTES"), "checker report export bounds client-controlled report payloads");
assert.ok(careerRoute.indexOf("getAuthUserId()") < careerRoute.indexOf("getCareerIntelligence(userId"), "Career Intelligence authenticates before reading profile evidence");
assert.ok(careerMigration.includes("enable row level security"), "Career Intelligence snapshots enable RLS");
assert.ok(careerMigration.includes("revoke all on table public.career_intelligence_snapshots from anon, authenticated"), "Career Intelligence snapshots deny browser roles");
assert.ok(careerMigration.includes("grant select, insert, delete on table public.career_intelligence_snapshots to service_role"), "Career Intelligence snapshots explicitly grant the server role");

const apiContract = source("src/lib/api-contract.ts");
const proxy = source("src/proxy.ts");
const nextConfig = source("next.config.ts");
const securityMigration = source("supabase/migrations/20260711170000_application_security_hardening.sql");
assert.ok(apiContract.includes("enforceSameOrigin(request)"), "unsafe API methods share same-origin enforcement");
assert.ok(proxy.includes("contentSecurityPolicy") && proxy.includes('"frame-ancestors"'), "Clerk-compatible CSP blocks framing");
assert.ok(
  proxy.includes("supabaseStorageOrigins(process.env.SUPABASE_URL)")
    && proxy.includes("...privateStorageOrigins"),
  "CSP connect-src allows only the configured private Supabase Storage origin",
);
assert.ok(nextConfig.includes("X-Content-Type-Options") && nextConfig.includes("Strict-Transport-Security"), "production browser security headers are configured");
assert.ok(securityMigration.includes("payment_webhook_events") && securityMigration.includes("consume_usage_event"), "security migration includes replay and atomic rate-limit state");
assert.ok(securityMigration.includes("pg_advisory_xact_lock") && securityMigration.includes("set search_path = ''"), "security database functions serialize and pin their search path");

verifyBoundedResumeJson()
  .then(() => console.log("production readiness tests passed"))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
