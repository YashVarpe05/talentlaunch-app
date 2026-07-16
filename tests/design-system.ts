import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const read = (file: string) => readFileSync(resolve(root, file), "utf8");
const globals = read("src/app/globals.css");
const button = read("src/components/ui/button.tsx");
const dialog = read("src/components/ui/dialog.tsx");
const feedback = read("src/components/ui/feedback.tsx");
const form = read("src/components/ui/form.tsx");
const toast = read("src/components/ui/toast.tsx");
const mobileNav = read("src/components/mobile-nav.tsx");
const sidebarNav = read("src/components/sidebar-nav.tsx");
const appShell = read("src/components/app-shell.tsx");
const appShellDialogs = read("src/components/app-shell-dialogs.tsx");
const dashboardLayout = read("src/app/dashboard/layout.tsx");
const recruiterLayout = read("src/app/recruiter/layout.tsx");
const notificationRoute = read("src/app/api/v1/notifications/route.ts");
const adminConfirmation = read("src/components/admin/confirm-submit-button.tsx");
const builderWorkspace = read("src/components/resume/builder-workspace.tsx");
const checkerFlow = read("src/components/resume/checker-flow.tsx");
const applications = read("src/components/applications/application-board.tsx");

for (const token of ["--surface", "--control", "--border", "--muted", "--success", "--warning", "--danger"]) {
  assert.match(globals, new RegExp(token), `missing design token ${token}`);
}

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
assert.match(feedback, /export function EmptyState/);
assert.match(feedback, /export function ProcessingState/);
assert.match(feedback, /aria-busy="true"/);
assert.match(form, /export function FormField/);
assert.match(form, /<label/);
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
assert.match(applications, /<ConfirmationDialog/);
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
assert.match(dashboardLayout, /<AppShell/);
assert.match(recruiterLayout, /<AppShell/);
assert.match(notificationRoute, /withApiContract/);
assert.match(notificationRoute, /getAuthUserId/);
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
