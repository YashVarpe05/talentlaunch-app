// Full-loop quality gate: optimize (real LLM) → re-score the output with the
// deterministic matcher. The product promises 75-85%+; verify we deliver it.
// Run: npm run qa:loop  (uses the real API key — not part of `npm test`)
import { readFileSync } from "fs";
for (const line of readFileSync(".env.local", "utf8").split("\n")) {
  const m = /^([A-Z_][A-Z0-9_]*)=(.*)$/.exec(line.trim());
  if (m) process.env[m[1]] ??= m[2].trim();
}

const RESUME = `Aditya Bhagat
adityabhagat007@gmail.com | +91 98765 43210
Education: B.Tech CS, Pune University, 2022-2026, CGPA 8.4
Projects: college tech fest website in React; python script for sorting marks data
Skills: python, react, html, css, git`;

const JD = `Frontend Engineer (React)
We need a frontend engineer with React, TypeScript, Next.js, REST APIs and CSS.
Experience with Git, responsive design and unit testing (Jest) is a plus.
Freshers welcome. You will build dashboards used by thousands of users.`;

async function main() {
  const ai = await import("../src/lib/ai");
  const before = await ai.matchResume({ resumeText: RESUME, jdText: JD, category: "web_dev" });
  console.log("BEFORE score:", before.total_score, "| missing:", before.missing_skills.join(", "));

  const t = Date.now();
  const opt = await ai.optimizeResume({ resumeText: RESUME, jdText: JD, category: "web_dev" });
  console.log(`optimize took ${((Date.now() - t) / 1000).toFixed(1)}s`);

  const after = await ai.matchResume({ resumeText: opt.markdown, jdText: JD, category: "web_dev" });
  console.log("AFTER score:", after.total_score, "| verdict:", after.verdict);
  console.log("still missing:", after.missing_skills.join(", ") || "(none)");
  console.log("ATS issues:", after.ats_issues.length ? after.ats_issues.join(" | ") : "(none)");
  const ok = after.total_score >= 75;
  console.log("\nquality gate (≥75):", ok ? "PASS ✓" : "FAIL ✗");
  if (!ok) process.exit(1);
}
main();
