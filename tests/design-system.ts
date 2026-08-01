import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const read = (file: string) => readFileSync(resolve(root, file), "utf8");
const globals = read("src/app/globals.css");
const button = read("src/components/ui/button.tsx");
const card = read("src/components/ui/card.tsx");
const dialog = read("src/components/ui/dialog.tsx");
const feedback = read("src/components/ui/feedback.tsx");
const form = read("src/components/ui/form.tsx");
const page = read("src/components/ui/page.tsx");
const table = read("src/components/ui/table.tsx");
const toast = read("src/components/ui/toast.tsx");
const dashboardTopbar = read("src/components/dashboard-topbar.tsx");
const mobileNav = read("src/components/mobile-nav.tsx");
const sidebarNav = read("src/components/sidebar-nav.tsx");
const appShell = read("src/components/app-shell.tsx");
const appShellDialogs = read("src/components/app-shell-dialogs.tsx");
const dashboardLayout = read("src/app/dashboard/layout.tsx");
const dashboardPage = read("src/app/dashboard/page.tsx");
const dashboardLoading = read("src/app/dashboard/loading.tsx");
const githubPage = read("src/app/dashboard/github/page.tsx");
const githubLoading = read("src/app/dashboard/github/loading.tsx");
const githubFlow = read("src/components/github/github-flow.tsx");
const githubResumeReview = read("src/components/github/github-resume-review.tsx");
const githubReadme = read("src/components/github/profile-readme-card.tsx");
const githubReadmePreview = read("src/components/github/profile-readme-preview.tsx");
const linkedinPage = read("src/app/dashboard/linkedin/page.tsx");
const linkedinLoading = read("src/app/dashboard/linkedin/loading.tsx");
const linkedinFlow = read("src/components/linkedin/linkedin-flow.tsx");
const linkedinContentStudio = read("src/components/linkedin/linkedin-content-studio.tsx");
const portfolioPage = read("src/app/dashboard/portfolio/page.tsx");
const portfolioLoading = read("src/app/dashboard/portfolio/loading.tsx");
const portfolioWorkspace = read("src/components/portfolio/portfolio-workspace.tsx");
const adminInterviewLoading = read("src/app/dashboard/admin/interviews/loading.tsx");
const interviewLoading = read("src/app/dashboard/interviews/loading.tsx");
const adminUserLoading = read("src/app/dashboard/admin/users/[userId]/loading.tsx");
const adminUserDetail = read("src/app/dashboard/admin/users/[userId]/page.tsx");
const interviewWorkspace = read("src/components/interviews/interview-workspace.tsx");
const recruiterLayout = read("src/app/recruiter/layout.tsx");
const notificationRoute = read("src/app/api/v1/notifications/route.ts");
const adminConfirmation = read("src/components/admin/confirm-submit-button.tsx");
const builderWorkspace = read("src/components/resume/builder-workspace.tsx");
const checkerFlow = read("src/components/resume/checker-flow.tsx");
const checkerReport = read("src/components/resume/enhancv-report.tsx");
const checkerReportCard = read("src/components/resume/report-check-card.tsx");
const checkerReportSidebar = read("src/components/resume/report-score-sidebar.tsx");
const checkerReportPresentation = read("src/lib/resume-report-presentation.ts");
const checkerDetails = read("src/components/resume/report-check-details.tsx");
const checkerDetailViews = [
  "report-check-core-details.tsx",
  "report-check-content-details.tsx",
  "report-check-structure-details.tsx",
  "report-check-risk-details.tsx",
].map((file) => read(`src/components/resume/${file}`)).join("\n");
const applications = read("src/components/applications/application-board.tsx");
const careerDashboard = read("src/components/career/career-dashboard.tsx");
const profileSyncPanel = read("src/components/career/profile-sync-panel.tsx");
const careerPage = read("src/app/dashboard/career/page.tsx");
const careerLoading = read("src/app/dashboard/career/loading.tsx");
const settingsPage = read("src/app/dashboard/settings/page.tsx");
const settingsLoading = read("src/app/dashboard/settings/loading.tsx");
const deleteAccountButton = read("src/components/delete-account-button.tsx");
const authShell = read("src/components/auth/auth-shell.tsx");
const signInPage = read("src/app/sign-in/[[...sign-in]]/page.tsx");
const signUpPage = read("src/app/sign-up/[[...sign-up]]/page.tsx");
const adminAiPage = read("src/app/dashboard/admin/ai/page.tsx");
const adminPaymentsPage = read("src/app/dashboard/admin/payments/page.tsx");
const marketingPage = read("src/app/page.tsx");
const marketingScenes = read("src/components/marketing/product-scenes.tsx");
const marketingScroll = read("src/components/marketing/scroll-choreography.tsx");
const rootLayout = read("src/app/layout.tsx");
const smoothScroll = read("src/components/smooth-scroll.tsx");

for (const token of ["--surface", "--control", "--border", "--muted", "--success", "--warning", "--danger"]) {
  assert.match(globals, new RegExp(token), `missing design token ${token}`);
}

assert.match(globals, /--background: #080a12/, "the app should preserve the official TalentLaunch dark foundation");
assert.match(globals, /--brand: #5b9be6/, "the app should preserve the official TalentLaunch blue");
assert.match(globals, /\.ui-card/);
assert.match(globals, /\.ui-skeleton/);
assert.match(globals, /@keyframes ui-skeleton-shimmer/);
assert.match(globals, /@import "lenis\/dist\/lenis\.css"/, "the global motion layer should include Lenis' required state styles");
assert.match(rootLayout, /<SmoothScroll \/>/, "the root layout should provide consistent scroll behavior across routes");
assert.match(smoothScroll, /data-lenis-prevent/, "scrollable tools should be able to opt out of inertial scrolling");

for (const primitive of ["button", "card", "dialog", "feedback", "form", "page", "table"]) {
  assert.doesNotThrow(() => read(`src/components/ui/${primitive}.tsx`), `missing ${primitive} primitive`);
}

assert.match(dialog, /aria-modal="true"/);
assert.match(dialog, /event\.key === "Escape"/);
assert.match(dialog, /event\.key !== "Tab"/);
assert.match(dialog, /querySelectorAll<HTMLElement>/);
assert.match(dialog, /previousFocus\?\.focus\(\)/);
assert.match(dialog, /createPortal/);
assert.match(dialog, /privacy\?: "private" \| "resume-editor"/);
assert.match(dialog, /data-private=\{privacy \? "" : undefined\}/);
assert.match(dialog, /data-resume-editor=\{privacy === "resume-editor" \? "" : undefined\}/);
assert.match(dialog, /privacy=\{privacy\}/, "confirmation dialogs should forward portal privacy");
assert.match(dialog, /max-h-\[calc\(100dvh-1rem\)\]/);
assert.match(dialog, /min-h-0 flex-1 overflow-y-auto overscroll-contain/);
assert.match(dialog, /max-h-\[40dvh\].*overflow-y-auto/);
assert.match(dialog, /export function ConfirmationDialog/);
assert.match(button, /aria-busy=\{pending \|\| undefined\}/);
assert.match(button, /active:translate-y-px/);
assert.match(button, /motion-reduce:transform-none/);
assert.match(button, /max-sm:min-h-11/, "shared buttons should preserve mobile touch targets");
assert.match(card, /ui-card/);
assert.match(feedback, /export function EmptyState/);
assert.match(feedback, /export function ProcessingState/);
assert.match(feedback, /aria-busy="true"/);
assert.match(feedback, /ariaLabel \?\? label/, "progress bars should accept a non-visual accessible label");
assert.match(feedback, /transition-transform/);
assert.match(feedback, /scaleX\(/);
assert.doesNotMatch(feedback, /transition-\[width\]/, "progress animation should not trigger layout");
assert.match(feedback, /ui-skeleton/);
assert.match(form, /export function FormField/);
assert.match(form, /<label/);
assert.match(form, /"h-10"/, "shared form controls should have a stable, accessible height");
assert.match(form, /max-sm:min-h-11/, "shared form controls should preserve mobile touch targets");
assert.match(page, /max-w-\[1400px\]/);
assert.match(page, /sm:w-auto/);
assert.match(table, /ui-card/);
assert.match(table, /\[&_tbody_tr:hover\]:bg-surface-elevated/);
assert.match(toast, /toast\.tone === "danger" \? "alert" : "status"/);
assert.match(toast, /onFocusCapture/);
assert.match(toast, /onMouseEnter/);
assert.doesNotMatch(adminConfirmation, /window\.confirm/);
assert.match(adminConfirmation, /requestSubmit\(\)/);
assert.match(appShellDialogs, /<EmptyState/);
assert.match(builderWorkspace, /<ConfirmationDialog/);
assert.match(builderWorkspace, /<ProcessingState/);
assert.match(checkerFlow, /<CheckerAnalysisState/);
assert.match(checkerFlow, /data-testid="checker-analysis-state"/);
assert.match(checkerFlow, /<EnhancvReport[\s\S]*report=\{report\}/, "the checker should render one primary report from the canonical report contract");
assert.match(checkerFlow, /onReview=\{reviewReportFinding\}/, "report findings should hand off the exact clicked check");
assert.match(checkerFlow, /onTailor=\{reanalyzeDraft\}/, "report tailoring should reuse the canonical checker analysis path");
assert.match(checkerReport, /data-testid="enhancv-report"/);
assert.match(checkerReport, /<ReportScoreSidebar report=\{report\}/);
assert.match(checkerReport, /id="report-job-description"/, "the report should accept job context without leaving the report");
assert.match(checkerReportCard, /<details[\s\S]*data-finding-count=\{count\}/, "report checks should expose real native disclosure");
assert.match(checkerReportCard, /onReview\(check\)/, "report CTAs should preserve the clicked check context");
assert.match(checkerReportSidebar, /getReportFindingCount\(report\)/, "the sidebar should use additive finding counts");
assert.match(checkerReportPresentation, /getCategoryFindingCount/);
for (const checkId of [
  "quantify_impact",
  "repetition",
  "bullet_length",
  "section_order",
  "date_link_consistency",
  "credibility",
  "interview_risks",
  "linkedin_resume_alignment",
  "skill_evidence",
]) {
  assert.match(checkerDetails, new RegExp(`${checkId}:`), `resume report should register a specialized ${checkId} renderer`);
}
assert.match(checkerDetails, /satisfies Record<.*ReportCheckRenderer>/, "specialized report renderers should be checked against the typed registry");
assert.match(checkerDetails, /if \(props\.check\.items\?\.length\)[\s\S]*<CheckItems/, "unknown checks should retain the canonical structured fallback");
assert.doesNotMatch(checkerDetailViews, /bg-\[#|text-\[#|border-\[#/, "specialized report views should preserve TalentLaunch semantic theme tokens");
assert.doesNotMatch(checkerFlow, /ResumeIntelligenceDashboard/, "the primary report should not be followed by a duplicate analytics dashboard");
assert.match(globals, /\.checker-analysis-scanline/);
assert.match(globals, /\.report-progress\s*\{[\s\S]*?transition: transform/);
assert.doesNotMatch(globals, /\.report-progress[^}]*transition:\s*width/, "report progress should animate on the compositor");
const checkerInterview = checkerFlow.slice(checkerFlow.indexOf("function InterviewPanel"), checkerFlow.indexOf("function DiagnosticPanel"));
assert.match(checkerInterview, /id="report-interview"[^>]*rounded-lg border border-ui bg-surface/);
assert.match(checkerInterview, /<Textarea/);
assert.doesNotMatch(checkerInterview, /border-white\/10|bg-black\/10|text-slate-950|bg-\[#/, "Checker interview UI should use the shared visual system");
assert.match(applications, /<ConfirmationDialog/);
assert.match(applications, /<Textarea/);
assert.doesNotMatch(applications, /border-white\/10|bg-black\/20|placeholder:text-foreground\/30/, "Applications support panels should use semantic design tokens");
assert.match(careerPage, /<PageHeader/);
assert.match(careerPage, /title="Career mission"/);
assert.match(careerDashboard, /data-testid="career-next-action"/);
assert.match(careerDashboard, /data-testid="career-mission-dock"/);
assert.match(careerDashboard, /data-testid="career-mission-plan"/);
assert.match(careerDashboard, /data-testid="career-mission-roadmap"/);
assert.match(careerDashboard, /data-testid="career-mission-activity"/);
assert.match(careerDashboard, /data-testid="career-timeline"/);
assert.match(careerDashboard, />Mission command</);
assert.match(careerDashboard, />Evidence ledger</);
const careerMissionOrder = ['data-testid="career-overview"', "<NextAction item=", "<MissionDock", 'data-testid="career-readiness-signals"', 'data-testid="career-mission-plan"', "<ProfileSyncPanel", 'data-testid="career-mission-activity"'].map((marker) => careerDashboard.indexOf(marker));
assert.ok(
  careerMissionOrder.every((index) => index >= 0),
  "Career Mission should render every primary section",
);
assert.ok(
  careerMissionOrder.every((index, position) => position === 0 || index > careerMissionOrder[position - 1]),
  "Career Mission should prioritize its command center, sticky context, readiness, plan, evidence sync, then activity",
);
assert.match(careerDashboard, /<EmptyState/);
assert.match(careerDashboard, /<Card/);
assert.match(profileSyncPanel, /data-testid="profile-sync-panel"/);
assert.match(profileSyncPanel, /aria-pressed=\{evidenceFilter === filter\}/);
assert.match(profileSyncPanel, /Nothing changes without your approval/);
assert.match(careerLoading, /aria-label="Loading Career Intelligence"/);
assert.match(careerLoading, /grid gap-px border-t border-ui bg-ui/, "Career Mission loading state should reserve the readiness layout");
assert.match(careerLoading, /data-testid="career-loading-readiness"/, "Career Mission loading state should mirror the grouped readiness layout");
assert.doesNotMatch(careerDashboard, /border-white\/10|bg-white\/\[|text-foreground\/\d+/, "Career Intelligence should use semantic design tokens");
assert.doesNotMatch(profileSyncPanel, /border-white\/10|bg-white\/\[|text-foreground\/\d+/, "Profile Sync should use semantic design tokens");
assert.match(settingsPage, /<PageHeader/);
assert.match(settingsPage, /aria-label="Settings sections"/);
assert.match(settingsPage, /<fieldset/);
assert.match(settingsPage, /<legend/);
assert.match(settingsPage, /<FormField/);
assert.match(settingsPage, /<UserProfile/);
assert.match(settingsPage, /data-testid="settings-preferences-form"/);
assert.match(settingsPage, /data-testid="settings-account-controls"/);
const settingsSectionOrder = ['id="profile"', 'id="preferences"', 'id="account-security"', 'id="danger-zone"'].map((marker) => settingsPage.indexOf(marker));
assert.ok(
  settingsSectionOrder.every((index) => index >= 0),
  "Settings should render every account section",
);
assert.ok(
  settingsSectionOrder.every((index, position) => position === 0 || index > settingsSectionOrder[position - 1]),
  "Settings should keep destructive account controls last",
);
assert.match(settingsLoading, /aria-label="Loading Settings"/);
assert.match(settingsLoading, /lg:grid-cols-\[190px_minmax\(0,1fr\)\]/);
assert.match(deleteAccountButton, /data-testid="delete-account-confirmation"/);
assert.match(deleteAccountButton, /X-Confirm-Account-Deletion/);
assert.doesNotMatch(settingsPage, /border-white\/10|bg-white\/\[|text-foreground\/\d+/, "Settings should use semantic design tokens");
assert.doesNotMatch(deleteAccountButton, /border-white\/10|bg-white\/\[|text-foreground\/\d+/, "Account deletion should use shared UI primitives");
assert.match(authShell, /data-testid="auth-shell"/);
assert.match(authShell, /data-testid="auth-brand-panel"/);
assert.match(authShell, /id="main-content"/);
assert.match(authShell, /<Logo variant="signal"/);
assert.match(authShell, /export function AuthFormSkeleton/);
assert.match(authShell, /aria-label="Loading secure account form"/);
assert.match(authShell, /colorPrimary: "#5b9be6"/);
assert.match(authShell, /min-h-11/);
assert.match(authShell, /motion-reduce:transition-none/);
for (const authPage of [signInPage, signUpPage]) {
  assert.match(authPage, /<AuthShell mode=/);
  assert.match(authPage, /appearance=\{AUTH_APPEARANCE\}/);
  assert.match(authPage, /fallback=\{<AuthFormSkeleton \/>\}/);
}
assert.doesNotMatch(authShell, /border-white\/10|bg-white\/\[|text-foreground\/\d+/, "Authentication should use semantic design tokens");
assert.doesNotMatch(mobileNav, /<svg\b/, "mobile navigation should use the shared icon library");
assert.match(mobileNav, /aria-modal="true"/);
assert.match(mobileNav, /event\.key === "Escape"/);
assert.match(mobileNav, /previousFocus\?\.focus\(\)/);
assert.match(mobileNav, /<SidebarNav items=\{items\}/, "mobile and desktop navigation should share one route model");
assert.match(sidebarNav, /navSectionLabels/);
assert.match(sidebarNav, /aria-current=\{isActive \? "page"/);
assert.match(sidebarNav, /useLinkStatus/, "primary navigation should use Next's real transition state");
assert.match(sidebarNav, /shell-navigation-progress/, "slow route transitions should provide shell-level feedback");
assert.match(sidebarNav, /Opening \$\{label\}/, "navigation progress should expose an accessible status message");
assert.match(sidebarNav, /transitionDelay: pending \? "100ms"/, "navigation feedback should avoid flashing on fast routes");
assert.match(globals, /@media \(prefers-reduced-motion: reduce\)[\s\S]*shell-navigation-progress[\s\S]*animation: none/, "navigation feedback should respect reduced motion");
assert.match(sidebarNav, /motion-reduce:animate-none/, "the inline navigation indicator should respect reduced motion");
assert.match(appShell, /event\.metaKey \|\| event\.ctrlKey/, "shell should expose keyboard command access");
assert.match(appShell, /prefers-reduced-motion|shell-page-enter|data-theme="talentlaunch-dark"/);
assert.match(appShell, /<DashboardTopbar/);
assert.match(appShell, /<SidebarNav/);
assert.match(appShell, /bg-surface\/55/);
assert.match(dashboardTopbar, /<kbd/);
assert.match(dashboardTopbar, /Ctrl K/);
assert.match(dashboardTopbar, /h-11 w-11[^"\n]*sm:h-10 sm:w-10/, "mobile top-bar actions should meet the 44px target");
assert.match(dashboardLayout, /<AppShell/);
assert.match(recruiterLayout, /<AppShell/);
assert.match(dashboardPage, /data-testid="dashboard-next-action"/);
assert.match(dashboardPage, /data-testid="dashboard-mission-center"/);
assert.match(dashboardPage, /data-testid="dashboard-career-health"/);
assert.match(dashboardPage, /data-testid="dashboard-evidence-ledger"/);
assert.match(dashboardPage, /data-testid="dashboard-recent-progress"/);
assert.match(dashboardPage, /data-testid="dashboard-guidance"/);
assert.match(dashboardPage, /overflow-hidden rounded-lg border border-ui bg-surface\/25/, "Dashboard evidence should render as one connected ledger");
assert.match(dashboardPage, /grid gap-px bg-ui md:grid-cols-2 xl:grid-cols-4/);
assert.match(dashboardPage, /Open Career Mission/);
assert.match(dashboardPage, /Open Applications/);
// NOTE: the product deliberately moved from a restrained flat look to a bold
// modern one (ambient aurora, brand gradients, glow, hover lift). The former
// anti-flair assertions were removed on purpose; the semantic-token rules below
// stay, and the new visual language is asserted at the end of this file.
assert.match(dashboardLoading, /data-testid="dashboard-loading-evidence-ledger"/, "Dashboard loading should reserve the connected evidence layout");
assert.match(dashboardLoading, /grid gap-px bg-ui md:grid-cols-2 xl:grid-cols-4/);
assert.match(githubPage, /<PageHeader/);
assert.match(githubPage, /title="GitHub evidence"/);
assert.match(githubPage, /Career Mission/);
assert.match(githubFlow, /data-testid="github-evidence-workspace"/);
assert.match(githubFlow, /data-testid="github-evidence-overview"/);
assert.match(githubFlow, /<GithubResumeReview/);
assert.match(githubResumeReview, /data-testid="github-resume-review"/);
assert.match(githubResumeReview, /data-testid="github-resume-opportunities"/);
assert.match(githubResumeReview, /Review in Builder/);
assert.match(githubResumeReview, /Base Resume protected/);
assert.match(githubResumeReview, /<ProcessingState/);
assert.match(githubResumeReview, /<EmptyState/);
assert.match(githubReadme, /data-testid="github-profile-readme"/);
assert.match(githubFlow, /data-testid="github-project-library"/);
assert.match(githubFlow, /aria-pressed=\{track === t\.id\}/);
assert.match(githubFlow, /<ProcessingState/);
assert.match(githubFlow, /<Progress/);
assert.match(githubReadme, /<Textarea/);
assert.match(githubReadme, /Push to GitHub profile/);
assert.match(githubReadme, /Download ZIP/);
assert.match(githubReadme, /await import\("jszip"\)/, "GitHub README ZIP support should stay outside the initial bundle");
assert.match(githubReadmePreview, /aria-label="Banner preview theme"/);
assert.match(githubReadmePreview, /aria-pressed=\{selected\}/);
assert.match(githubReadmePreview, /data-testid="github-profile-readme-banner"/);
assert.match(githubLoading, /aria-label="Loading GitHub evidence"/);
assert.match(githubLoading, /data-testid="github-loading-overview"/);
assert.doesNotMatch(githubFlow, /border-white\/10|bg-white\/\[|text-foreground\/\d+/, "GitHub should use semantic TalentLaunch surfaces");
assert.doesNotMatch(githubResumeReview, /border-white\/10|bg-white\/\[|text-foreground\/\d+/, "GitHub Resume review should use semantic TalentLaunch surfaces");
assert.doesNotMatch(githubReadme, /border-white\/10|bg-white\/\[|text-foreground\/\d+/, "GitHub README review should use shared UI primitives");
assert.doesNotMatch(githubReadmePreview, /border-white\/10|bg-white\/\[|text-foreground\/\d+/, "GitHub README preview should use semantic TalentLaunch surfaces");
assert.match(linkedinPage, /<PageHeader/);
assert.match(linkedinLoading, /aria-label="Loading LinkedIn evidence"/);
assert.match(linkedinLoading, /aria-busy="true"/);
assert.doesNotMatch(linkedinFlow, /border-white\/10|bg-white\/\[|text-foreground\/\d+/, "LinkedIn evidence should use semantic TalentLaunch surfaces");
assert.doesNotMatch(linkedinContentStudio, /border-white\/10|bg-white\/\[|text-foreground\/\d+/, "LinkedIn publishing should use semantic TalentLaunch surfaces");
assert.match(portfolioPage, /<PageHeader/);
assert.match(portfolioLoading, /aria-label="Loading portfolio evidence"/);
assert.match(portfolioLoading, /aria-busy="true"/);
assert.doesNotMatch(portfolioWorkspace, /border-white\/10|bg-white\/\[|text-foreground\/\d+/, "Portfolio evidence should use semantic TalentLaunch surfaces");
assert.match(adminInterviewLoading, /aria-label="Loading Interview Coach preview"/);
assert.match(adminInterviewLoading, /data-testid="interview-loading-analytics"/);
assert.match(interviewLoading, /aria-label="Loading Interview Coach"/);
assert.match(adminUserLoading, /aria-label="Loading user account data"/);
assert.match(adminUserDetail, /data-testid="admin-user-data-provenance"/);
assert.doesNotMatch(adminUserDetail, /border-white\/10|bg-white\/\[|text-foreground\/\d+/, "Admin user detail should use semantic TalentLaunch surfaces");
assert.match(interviewWorkspace, /<Textarea/);
assert.match(interviewWorkspace, /<ProcessingState/);
assert.doesNotMatch(interviewWorkspace, /border-white\/10|bg-white\/\[|text-foreground\/\d+/, "Interview Coach should use semantic TalentLaunch surfaces");
assert.match(notificationRoute, /withApiContract/);
assert.match(notificationRoute, /getAuthUserId/);
assert.match(adminAiPage, /Select as SelectControl/, "AI admin selects should consume the shared form primitive");
assert.match(adminAiPage, /function Select[\s\S]*?<SelectControl/, "the AI option adapter should delegate to the shared primitive");
assert.match(adminPaymentsPage, /import \{ Select \} from "@\/components\/ui\/form"/, "Payments should use the shared Select directly");
assert.doesNotMatch(adminPaymentsPage, /function Select\(/, "Payments should not wrap the shared Select without adding behavior");
assert.match(marketingPage, /HeroWorkspacePreview/);
assert.match(marketingPage, /ResumeIntelligencePreview/);
assert.match(marketingPage, /AI that works like a review, not an autopilot/);
assert.match(marketingPage, /No placeholder praise or fabricated outcomes/);
assert.match(marketingPage, /listPublicSubscriptionPlans\(\)/, "Homepage pricing should reuse cached configured product plans");
assert.match(marketingPage, /<Suspense fallback={<HomepagePricingFallback \/>}>/, "Homepage pricing must stream behind a stable fallback");
assert.match(marketingPage, /sizes="165px"/, "Homepage decorative art should request its rendered size");
assert.match(marketingPage, /aria-label="Footer navigation"[\s\S]{0,500}min-h-11 min-w-11/, "Homepage footer links should preserve touch-sized targets");
assert.match(marketingPage, /marketing\/talentlaunch-robot\.webp/, "Homepage should preserve the official brand character");
assert.match(marketingPage, /<MarketingScrollChoreography \/>/, "Homepage should mount its shared scroll choreography once");
assert.match(marketingPage, /data-marketing-page/, "Homepage motion should remain scoped to the marketing surface");
assert.match(marketingPage, /lg:sticky lg:top-28/, "Resume intelligence should provide the single sticky product story");
assert.match(marketingScroll, /IntersectionObserver/, "Section entrances should be viewport driven");
assert.match(marketingScroll, /requestAnimationFrame/, "Reading progress should be batched to animation frames");
assert.match(marketingScroll, /\{ passive: true \}/, "Scroll observation should remain passive");
assert.match(globals, /\.marketing-scroll-progress/, "Homepage should expose restrained reading progress");
assert.match(globals, /data-motion-ready="true"[^}]*data-marketing-reveal/, "Reveal hiding should only activate after JavaScript is ready");
assert.doesNotMatch(marketingPage, /border-white\/10|bg-white\/\[/, "Homepage should use the restrained TalentLaunch surface system");
assert.match(marketingScenes, /role="img"/);
assert.match(marketingScenes, /Sample profile/);
assert.doesNotMatch(marketingScenes, /<svg\b|rounded-(?:2xl|3xl)|border-white\/10|bg-white\/\[/, "Product scenes should use Lucide and shared visual tokens");
assert.doesNotThrow(() => read("docs/FRONTEND_EXPERIENCE_PLATFORM.md"));

for (const file of ["src/app/dashboard/page.tsx", "src/app/dashboard/github/page.tsx", "src/app/dashboard/admin/users/page.tsx", "src/components/admin/admin-charts.tsx", "src/components/billing/plans.tsx", "src/components/career/career-dashboard.tsx", "src/components/linkedin/linkedin-flow.tsx", "src/components/portfolio/portfolio-workspace.tsx", "src/components/applications/application-board.tsx", "src/components/github/github-flow.tsx", "src/components/github/github-resume-review.tsx", "src/components/github/profile-readme-card.tsx"]) {
  assert.match(read(file), /@\/components\/ui\//, `${file} does not consume the design system`);
}

// ── Bold visual system (ambient depth, brand gradient, glow, motion) ──
// The product intentionally moved off the earlier flat/restrained look. These
// assertions keep the new language consistent instead of letting it drift.
for (const token of ["--brand-gradient", "--brand-accent", "--glow-brand", "--ease-spring"]) {
  assert.match(globals, new RegExp(token.replace(/-/g, "\\-")), `missing visual token ${token}`);
}
assert.match(globals, /\.app-aurora/, "the ambient aurora backdrop should exist");
assert.match(globals, /\.ui-card-featured/, "hero surfaces need the gradient ring treatment");
assert.match(globals, /\.ui-button-primary/, "primary buttons should use the shared gradient surface");
assert.match(globals, /\.ui-progress-fill/, "progress should use the shared gradient fill");
assert.match(globals, /\.text-gradient-brand/, "hero headlines should use the shared gradient text");
assert.match(appShell, /app-aurora/, "the shell should mount the ambient backdrop");
assert.match(authShell, /app-aurora/, "auth should mount the ambient backdrop");
assert.match(marketingPage, /app-aurora/, "the homepage hero should mount the ambient backdrop");
assert.match(card, /featured/, "Card should expose the featured (hero) treatment");
assert.match(dashboardTopbar, /backdrop-blur/, "the top bar should read as glass over the aurora");

// Every new animation must degrade for reduced motion.
const reducedMotionBlocks = globals.match(/@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*?\n\}/g) ?? [];
const reducedMotion = reducedMotionBlocks.join("\n");
for (const selector of [".ui-stagger", ".ui-card-featured", ".ui-progress-fill", ".ui-button-primary"]) {
  assert.ok(
    reducedMotion.includes(selector),
    `${selector} must have a prefers-reduced-motion override`,
  );
}

console.log("design system checks passed");
