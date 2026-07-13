import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const read = (file: string) => readFileSync(resolve(root, file), "utf8");
const globals = read("src/app/globals.css");
const dialog = read("src/components/ui/dialog.tsx");
const mobileNav = read("src/components/mobile-nav.tsx");
const sidebarNav = read("src/components/sidebar-nav.tsx");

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
assert.doesNotMatch(mobileNav, /<svg\b/, "mobile navigation should use the shared icon library");
assert.match(mobileNav, /aria-modal="true"/);
assert.match(mobileNav, /event\.key === "Escape"/);
assert.match(mobileNav, /previousFocus\?\.focus\(\)/);
assert.match(mobileNav, /<SidebarNav items=\{items\}/, "mobile and desktop navigation should share one route model");
assert.match(sidebarNav, /navSectionLabels/);
assert.match(sidebarNav, /aria-current=\{isActive \? "page"/);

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
