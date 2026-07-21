import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const read = (file: string) => readFileSync(resolve(root, file), "utf8");

const packageJson = JSON.parse(read("package.json")) as { scripts?: Record<string, string> };
assert.equal(packageJson.scripts?.dev, "next dev", "local development should use Next.js Turbopack by default");
assert.equal(packageJson.scripts?.["dev:webpack"], "next dev --webpack", "webpack should remain available as an explicit compatibility command");

const dashboardLayout = read("src/app/dashboard/layout.tsx");
assert.doesNotMatch(dashboardLayout, /isUsingMockAi|listUserNotifications|isCurrentUserAdmin/, "optional shell data must not block dashboard rendering");

const appShell = read("src/components/app-shell.tsx");
assert.match(appShell, /fetch\("\/api\/v1\/notifications"/, "notifications should load after the shell becomes interactive");
assert.match(appShell, /overlay !== "ai"/, "AI readiness should be requested only when the AI workspace is opened");

const instrumentationClient = read("src/instrumentation-client.ts");
const productAnalytics = read("src/components/telemetry/product-analytics.tsx");
assert.doesNotMatch(instrumentationClient, /^import posthog from "posthog-js"/m, "PostHog must stay outside the initial instrumentation bundle");
assert.match(productAnalytics, /import\("posthog-js"\)/, "PostHog should load through a split client chunk");

const smoothScroll = read("src/components/smooth-scroll.tsx");
assert.doesNotMatch(smoothScroll, /^import Lenis from "lenis"/m, "smooth scrolling must stay outside the initial client bundle");
assert.match(smoothScroll, /await import\("lenis"\)/, "smooth scrolling should load through a split client chunk");
assert.match(smoothScroll, /prefers-reduced-motion: reduce/, "smooth scrolling must respect reduced motion");
assert.match(smoothScroll, /pointer: fine/, "coarse pointers should retain native scrolling");
assert.match(smoothScroll, /prevent: shouldUseNativeScroll/, "nested scroll regions should remain native");
assert.match(smoothScroll, /anchors: true/, "anchor navigation should remain available");
assert.match(smoothScroll, /instance\?\.destroy\(\)/, "the scroll engine should release its animation loop and listeners");

const checker = read("src/components/resume/checker-flow.tsx");
assert.match(checker, /dynamic\(\(\) => import\("\.\/document-editor"\)/);
assert.match(checker, /dynamic\([\s\S]*resume-intelligence-dashboard/);

const projectUpload = read("src/components/admin/project-upload-panel.tsx");
assert.doesNotMatch(projectUpload, /^import JSZip from "jszip"/m);
assert.match(projectUpload, /await import\("jszip"\)/);

const githubReadme = read("src/components/github/profile-readme-card.tsx");
assert.doesNotMatch(githubReadme, /^import JSZip from "jszip"/m);
assert.match(githubReadme, /await import\("jszip"\)/);

const resumeCheck = read("src/app/api/resume/check/route.ts");
assert.match(resumeCheck, /Promise\.all\(\[githubScanPromise, aiChecksPromise, linkedinProjectionPromise\]\)/);

const github = read("src/lib/github-public-scan.ts");
assert.match(github, /\[userResult, repoResult, eventsResult\] = await Promise\.all/);

const storage = read("src/lib/resume-storage.ts");
assert.match(storage, /createSignedUrls\(safePaths, expiresIn\)/);
for (const file of [
  "src/app/api/resume/history/route.ts",
  "src/lib/resume-checker-history.ts",
  "src/lib/admin-user-management.ts",
]) {
  assert.match(read(file), /signResumeUrls/);
}

const unlocks = read("src/lib/project-unlocks.ts");
assert.match(unlocks, /\.in\("template_ref", \[\.\.\.new Set\(refs\)\]\)/);
assert.doesNotMatch(unlocks, /templates\.map\(async/);

const history = read("src/app/api/resume/check/history/route.ts");
assert.match(history, /limit: 6, maxLimit: 20/);

const orchestrator = read("src/lib/ai-orchestrator.ts");
assert.match(orchestrator, /ROUTING_CACHE_TTL_MS = 15_000/);
assert.match(orchestrator, /export function clearAiRoutingCache/);

const baseResume = read("src/lib/base-resume.ts");
assert.doesNotMatch(baseResume, /TalentLaunchResumeLinkValidator/);

console.log("performance audit checks passed");
