import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const read = (file: string) => readFileSync(resolve(root, file), "utf8");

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
