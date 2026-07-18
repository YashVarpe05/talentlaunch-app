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
const recruiterLayout = read("src/app/recruiter/layout.tsx");
const notificationRoute = read("src/app/api/v1/notifications/route.ts");
const adminConfirmation = read("src/components/admin/confirm-submit-button.tsx");
const builderWorkspace = read("src/components/resume/builder-workspace.tsx");
const checkerFlow = read("src/components/resume/checker-flow.tsx");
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

for (const token of ["--surface", "--control", "--border", "--muted", "--success", "--warning", "--danger"]) {
  assert.match(globals, new RegExp(token), `missing design token ${token}`);
}

assert.match(globals, /--background: #080a12/, "the app should preserve the official TalentLaunch dark foundation");
assert.match(globals, /--brand: #5b9be6/, "the app should preserve the official TalentLaunch blue");
assert.match(globals, /\.ui-card/);
assert.match(globals, /\.ui-skeleton/);
assert.match(globals, /@keyframes ui-skeleton-shimmer/);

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
assert.match(checkerFlow, /data-testid="checker-report-reveal"/);
assert.match(globals, /\.checker-analysis-scanline/);
assert.match(globals, /\.report-progress\s*\{[\s\S]*?transition: transform/);
assert.doesNotMatch(globals, /\.report-progress[^}]*transition:\s*width/, "report progress should animate on the compositor");
const checkerInterview = checkerFlow.slice(checkerFlow.indexOf("function InterviewPanel"), checkerFlow.indexOf("function DiagnosticPanel"));
assert.match(checkerInterview, /id="report-interview"[^>]*rounded-lg border border-ui bg-surface/);
assert.match(checkerInterview, /<Textarea/);
assert.doesNotMatch(checkerInterview, /rounded-(?:xl|2xl)|border-white\/10|bg-black\/10|text-slate-950|bg-\[#/, "Checker interview UI should use the shared visual system");
assert.match(applications, /<ConfirmationDialog/);
assert.match(applications, /<Textarea/);
assert.doesNotMatch(applications, /rounded-(?:xl|2xl)|border-white\/10|bg-black\/20|placeholder:text-foreground\/30/, "Applications support panels should use semantic design tokens");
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
const careerMissionOrder = [
  'data-testid="career-overview"',
  "<NextAction item=",
  "<MissionDock",
  'data-testid="career-readiness-signals"',
  'data-testid="career-mission-plan"',
  "<ProfileSyncPanel",
  'data-testid="career-mission-activity"',
].map((marker) => careerDashboard.indexOf(marker));
assert.ok(careerMissionOrder.every((index) => index >= 0), "Career Mission should render every primary section");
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
const settingsSectionOrder = [
  'id="profile"',
  'id="preferences"',
  'id="account-security"',
  'id="danger-zone"',
].map((marker) => settingsPage.indexOf(marker));
assert.ok(settingsSectionOrder.every((index) => index >= 0), "Settings should render every account section");
assert.ok(
  settingsSectionOrder.every((index, position) => position === 0 || index > settingsSectionOrder[position - 1]),
  "Settings should keep destructive account controls last",
);
assert.match(settingsLoading, /aria-label="Loading Settings"/);
assert.match(settingsLoading, /lg:grid-cols-\[190px_minmax\(0,1fr\)\]/);
assert.match(deleteAccountButton, /data-testid="delete-account-confirmation"/);
assert.match(deleteAccountButton, /X-Confirm-Account-Deletion/);
assert.doesNotMatch(settingsPage, /border-white\/10|bg-white\/\[|text-foreground\/\d+|rounded-2xl/, "Settings should use semantic design tokens");
assert.doesNotMatch(deleteAccountButton, /border-white\/10|bg-white\/\[|text-foreground\/\d+|rounded-2xl/, "Account deletion should use shared UI primitives");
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
assert.doesNotMatch(authShell, /rounded-2xl|border-white\/10|bg-white\/\[|text-foreground\/\d+|gradient/, "Authentication should preserve the restrained Talent Launch design system");
assert.doesNotMatch(mobileNav, /<svg\b/, "mobile navigation should use the shared icon library");
assert.match(mobileNav, /aria-modal="true"/);
assert.match(mobileNav, /event\.key === "Escape"/);
assert.match(mobileNav, /previousFocus\?\.focus\(\)/);
assert.match(mobileNav, /<SidebarNav items=\{items\}/, "mobile and desktop navigation should share one route model");
assert.match(sidebarNav, /navSectionLabels/);
assert.match(sidebarNav, /aria-current=\{isActive \? "page"/);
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
assert.doesNotMatch(dashboardPage, /hover:-translate-y/, "Dashboard records should not float like marketing cards");
assert.match(dashboardLoading, /data-testid="dashboard-loading-evidence-ledger"/, "Dashboard loading should reserve the connected evidence layout");
assert.match(dashboardLoading, /grid gap-px bg-ui md:grid-cols-2 xl:grid-cols-4/);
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
assert.match(marketingPage, /listSubscriptionPlans\(\)/, "Homepage pricing should reuse configured product plans");
assert.match(marketingPage, /marketing\/talentlaunch-robot\.webp/, "Homepage should preserve the official brand character");
assert.doesNotMatch(marketingPage, /rounded-(?:2xl|3xl)|border-white\/10|bg-white\/\[/, "Homepage should use the restrained TalentLaunch surface system");
assert.doesNotMatch(marketingPage, /gradient/, "Homepage should not fall back to generic marketing gradients");
assert.match(marketingScenes, /role="img"/);
assert.match(marketingScenes, /Sample profile/);
assert.doesNotMatch(marketingScenes, /<svg\b|rounded-(?:2xl|3xl)|border-white\/10|bg-white\/\[/, "Product scenes should use Lucide and shared visual tokens");
assert.doesNotThrow(() => read("docs/FRONTEND_EXPERIENCE_PLATFORM.md"));

for (const file of [
  "src/app/dashboard/page.tsx",
  "src/app/dashboard/admin/users/page.tsx",
  "src/components/admin/admin-charts.tsx",
  "src/components/billing/plans.tsx",
  "src/components/career/career-dashboard.tsx",
  "src/components/linkedin/linkedin-flow.tsx",
  "src/components/portfolio/portfolio-workspace.tsx",
  "src/components/applications/application-board.tsx",
]) {
  assert.match(read(file), /@\/components\/ui\//, `${file} does not consume the design system`);
}

console.log("design system checks passed");
