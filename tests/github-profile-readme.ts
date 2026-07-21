import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DOMParser } from "@xmldom/xmldom";
import {
  buildGithubProfileReadmeFiles,
  buildGithubProfileReadmePackage,
  GITHUB_PROFILE_README_MAX_MARKDOWN_CHARS,
  GITHUB_PROFILE_README_PACKAGE_SCHEMA_VERSION,
  GITHUB_PROFILE_README_PATHS,
  isGithubProfileReadmePackage,
} from "../src/lib/github-profile-readme";

const profileInput = {
  username: "evidence-builder",
  displayName: "Evidence Builder",
  roles: ["Frontend Engineer", "Full Stack Developer", "Open Source Contributor"],
  facts: {
    location: "Pune, India",
    education: "Computer Engineering",
    focus: "Accessible AI career tools",
    portfolio: "portfolio.example",
  },
  skills: ["React", "Next.js", "TypeScript", "Node.js", "Python", "Postgres", "Docker", "Figma"],
  socials: ["linkedin", "portfolio"],
  markdownBody: "## About\n\nEvidence-backed public work.\n",
} as const;

const files = buildGithubProfileReadmeFiles(profileInput);
const profilePackage = buildGithubProfileReadmePackage(profileInput);

assert.equal(profilePackage.schemaVersion, GITHUB_PROFILE_README_PACKAGE_SCHEMA_VERSION);
assert.deepEqual(profilePackage.files, files);
assert.deepEqual(buildGithubProfileReadmePackage(profileInput), profilePackage);
assert.equal(GITHUB_PROFILE_README_MAX_MARKDOWN_CHARS, 100_000);
assert.equal(isGithubProfileReadmePackage(profilePackage), true);
assert.equal(isGithubProfileReadmePackage({ ...profilePackage, schemaVersion: "2.0" }), false);
assert.equal(isGithubProfileReadmePackage({ ...profilePackage, files: profilePackage.files.slice(0, 2) }), false);
assert.equal(isGithubProfileReadmePackage({
  ...profilePackage,
  files: profilePackage.files.map((file, index) => index === 1 ? { ...file, path: "unsafe.svg" } : file),
}), false);
assert.equal(isGithubProfileReadmePackage({
  ...profilePackage,
  files: profilePackage.files.map((file, index) => index === 2 ? { ...file, content: "" } : file),
}), false);

assert.deepEqual(
  files.map((file) => file.path),
  [
    GITHUB_PROFILE_README_PATHS.readme,
    GITHUB_PROFILE_README_PATHS.darkBanner,
    GITHUB_PROFILE_README_PATHS.lightBanner,
  ],
);
assert.equal(new Set(files.map((file) => file.path)).size, 3);

const readme = files[0].content;
const darkSvg = files[1].content;
const lightSvg = files[2].content;

assert.match(readme, /<picture>/);
assert.match(readme, /media="\(prefers-color-scheme: dark\)"/);
assert.match(readme, /media="\(prefers-color-scheme: light\)"/);
assert.match(readme, /srcset="assets\/profile\/dark\.svg"/);
assert.match(readme, /srcset="assets\/profile\/light\.svg"/);
assert.match(readme, /alt="Evidence Builder developer profile/);
assert.match(readme, /## About/);

function parseSvg(source: string) {
  const document = new DOMParser().parseFromString(source, "image/svg+xml");
  const root = document.documentElement;
  assert.ok(root);
  assert.equal(root.tagName, "svg");
  assert.equal(document.getElementsByTagName("parsererror").length, 0);
  return document;
}

const darkDocument = parseSvg(darkSvg);
const lightDocument = parseSvg(lightSvg);

for (const [mode, source, document] of [
  ["dark", darkSvg, darkDocument],
  ["light", lightSvg, lightDocument],
] as const) {
  const root = document.documentElement;
  assert.ok(root);
  assert.equal(root.getAttribute("width"), "1180");
  assert.equal(root.getAttribute("height"), "610");
  assert.equal(root.getAttribute("viewBox"), "0 0 1180 610");
  assert.equal(root.getAttribute("role"), "img");
  assert.match(root.getAttribute("aria-labelledby") ?? "", new RegExp(`^${mode}-title ${mode}-description$`));
  assert.ok(document.getElementsByTagName("title").length >= 1);
  assert.ok(document.getElementsByTagName("desc").length >= 1);
  assert.ok(document.getElementsByTagName("animate").length >= 12);
  assert.ok(document.getElementsByTagName("animateTransform").length >= 1);
  assert.ok(document.getElementsByTagName("animateMotion").length >= 3);
  assert.match(source, /Evidence Builder/);
  assert.match(source, /Frontend Engineer \/ Full Stack Developer/);
  assert.doesNotMatch(source, /Open Source Contributor/);
  assert.match(source, /VERIFIED SKILLS/);
  assert.match(source, /Pune, India/);
  assert.doesNotMatch(source, /\{NAME\}|undefined|null|var\(--/);
  assert.doesNotMatch(source, /<script|<foreignObject|<image|<use|\son\w+=|\shref=/i);
  assert.ok(Buffer.byteLength(source, "utf8") < 100_000, `${mode} banner should remain lightweight`);

  const staticFallback = source.replace(/<animate(?:Transform|Motion)?\b[^>]*\/>/g, "");
  const staticDocument = parseSvg(staticFallback);
  assert.match(staticDocument.documentElement?.textContent ?? "", /Evidence Builder/);
  assert.match(staticDocument.documentElement?.textContent ?? "", /Frontend Engineer \/ Full Stack Developer/);
}

for (const tag of ["rect", "circle", "path", "text", "g", "animate", "animateTransform", "animateMotion"]) {
  assert.equal(
    darkDocument.getElementsByTagName(tag).length,
    lightDocument.getElementsByTagName(tag).length,
    `${tag} geometry should match across themes`,
  );
}
assert.match(darkSvg, /#030712/);
assert.match(lightSvg, /#ffffff/);
assert.notEqual(darkSvg, lightSvg);

const privateByDefault = buildGithubProfileReadmeFiles({
  username: "private-by-default",
  markdownBody: "## About\n\nPublic repositories only.",
});
for (const banner of privateByDefault.slice(1)) {
  assert.doesNotMatch(banner.content, />LOCATION</);
  assert.doesNotMatch(banner.content, />EDUCATION</);
  assert.doesNotMatch(banner.content, />EMAIL</);
  assert.match(banner.content, /github\.com\/private-by-default/);
  assert.match(banner.content, /Developer profile/);
  assert.match(banner.content, /Public projects/);
}

const escaped = buildGithubProfileReadmeFiles({
  username: "safe-profile",
  displayName: "A <script> & \"Team\"",
  roles: ["Build < safely & clearly"],
  facts: { focus: "Ship <fast> & verify" },
  skills: ["React <unsafe>"],
  markdownBody: "## About\n\nReviewed content.",
});
for (const banner of escaped.slice(1)) {
  parseSvg(banner.content);
  assert.match(banner.content, /A &lt;script&gt; &amp; &quot;Team&quot;/);
  assert.match(banner.content, /Ship &lt;fast&gt; &amp; verify/);
  assert.doesNotMatch(banner.content, /<script>/);
}

const unicode = buildGithubProfileReadmeFiles({
  username: "unicode-safe",
  displayName: `${"A".repeat(47)}🚀truncated`,
  markdownBody: "## About\n\nUnicode-safe profile.",
});
for (const banner of unicode.slice(1)) {
  parseSvg(banner.content);
  assert.match(banner.content, new RegExp(`${"A".repeat(47)}🚀`));
  assert.doesNotMatch(banner.content, /truncated/);
}

assert.throws(
  () => buildGithubProfileReadmeFiles({ username: "../unsafe", markdownBody: "Content" }),
  /valid GitHub username/,
);
assert.throws(
  () => buildGithubProfileReadmeFiles({ username: "valid-user", markdownBody: "   " }),
  /content is required/,
);
assert.throws(
  () => buildGithubProfileReadmeFiles({
    username: "valid-user",
    markdownBody: "x".repeat(GITHUB_PROFILE_README_MAX_MARKDOWN_CHARS + 1),
  }),
  /content is too large/,
);

const routeSource = fs.readFileSync(
  path.join(process.cwd(), "src/app/api/github/profile-readme/route.ts"),
  "utf8",
);
assert.match(routeSource, /buildGithubProfileReadmePackage/);
assert.match(routeSource, /profilePackage,/);
assert.match(routeSource, /markdown: profilePackage\.files\[0\]\.content/);
assert.match(routeSource, /pushFiles\([\s\S]*?reviewedPackage\.files,/);
assert.match(routeSource, /pushedFiles: reviewedPackage\.files\.map/);
assert.match(routeSource, /GITHUB_PROFILE_README_MAX_MARKDOWN_CHARS/);
assert.match(routeSource, /const userId = await getAuthUserId\(\)/);
assert.match(routeSource, /export const POST = withApiContract\(POSTHandler\)/);
assert.match(routeSource, /enforceDailyLimit\(userId, user\?\.current_plan \?\? "free", "github_readme"\)/);
assert.ok(
  routeSource.indexOf("getIntegration(userId)") < routeSource.indexOf("generateProfileReadme("),
  "GitHub ownership must be resolved before AI generation",
);
assert.doesNotMatch(routeSource, /facts:\s*\{/);
assert.doesNotMatch(routeSource, /\[\{ path: "README\.md", content: markdown \}\]/);

const promptSource = fs.readFileSync(
  path.join(process.cwd(), "src/lib/ai-prompt-registry.ts"),
  "utf8",
);
assert.match(promptSource, /Write only the concise narrative body of a GitHub profile README/);
assert.match(promptSource, /Do not generate SVG, picture tags, animation, asset files/);

console.log("GitHub profile README package tests passed");
