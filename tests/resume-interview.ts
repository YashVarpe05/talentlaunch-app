import assert from "node:assert/strict";
import { buildRuleReport, normalizeTargetRole } from "../src/lib/resume-checker";
import {
  buildFinalInterviewReport,
  buildResumeInterviewQuestions,
  scoreInterviewAnswer,
} from "../src/lib/resume-interview";

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra?: unknown) => {
  if (ok) {
    pass++;
    console.log("  ok  ", name);
  } else {
    fail++;
    console.log("  FAIL", name, extra ?? "");
  }
};

const RESUME = `Yash Varpe
yashvarpe2005@gmail.com | linkedin.com/in/yashvarpe | github.com/YashVarpe05

Professional Summary
Frontend engineer building AI products and dashboards with React, TypeScript, Next.js, Node.js, and PostgreSQL.

Skills
React, TypeScript, Next.js, Node.js, PostgreSQL, Tailwind CSS, Playwright, GitHub Actions

Experience
Frontend Developer Intern - Talent Labs | Jan 2025 - Jun 2025 | Remote
- Built dashboard features for 1,200 candidates during a private beta.
- Reduced report load time by 34% by parallelizing API calls and caching scoring metadata.
- Integrated editor workflows, export controls, and analytics events with the backend team.

Projects
Resume Intelligence Workbench
- Built an ATS-friendly resume checker with section scoring, keyword analysis, and PDF export.
- Added apply-fix buttons that rewrite individual bullets while preserving document structure.

Education
B.Tech in Computer Science | 2026`;

async function main() {
  check("target role trims whitespace", normalizeTargetRole("  Full   Stack Developer  ") === "Full Stack Developer");
  check("target role rejects empty", normalizeTargetRole(" ") === null);

  const report = buildRuleReport({
    resumeText: RESUME,
    targetRole: "Full Stack Developer",
    now: new Date("2026-07-09"),
  });
  const seniority = report.categories.find((category) => category.id === "seniority");
  const roleFit = seniority?.checks.find((item) => item.id === "target_role_alignment");
  check("report stores target role", report.targetRole === "Full Stack Developer", report.targetRole);
  check("summary mentions target role", report.summary.headline.includes("Full Stack Developer"), report.summary.headline);
  check("target role alignment check exists", Boolean(roleFit), seniority?.checks.map((item) => item.id));
  check("target role alignment is scored", roleFit?.status === "pass" || roleFit?.status === "warning", roleFit);

  const questions = buildResumeInterviewQuestions({
    resumeText: RESUME,
    report,
    targetRole: "Full Stack Developer",
  });
  check("interview asks 5-6 questions", questions.length >= 5 && questions.length <= 6, questions.length);
  check("first question uses target role", questions[0].question.includes("Full Stack Developer"), questions[0]);
  check("questions include resume evidence", questions.some((question) => question.evidence?.includes("dashboard") || question.evidence?.includes("React")), questions);

  const weak = scoreInterviewAnswer(questions[0], "I made projects.");
  check("short answer scores low", weak.score < 30, weak);
  const strong = scoreInterviewAnswer(
    questions[0],
    "I built React and Next.js dashboards for 1,200 candidates, owned the frontend workflow, reduced report load time by 34%, and learned to connect product metrics with implementation tradeoffs.",
  );
  check("strong answer scores higher", strong.score > weak.score && strong.score >= 70, { weak, strong });
  check("strong answer captures strengths", strong.strengths.length >= 2, strong);

  const final = buildFinalInterviewReport({
    targetRole: "Full Stack Developer",
    questions,
    answers: [strong],
  });
  check("final report score schema", final.readinessScore >= 0 && final.readinessScore <= 100, final);
  check("final report has verdict", ["ready", "promising", "needs_practice", "high_risk"].includes(final.verdict), final);
  check("final report has next fixes", final.nextFixes.length > 0, final);

  assert.equal(fail, 0);
  console.log(`\n${pass} interview tests passed`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
