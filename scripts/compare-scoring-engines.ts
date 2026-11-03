// Scoring engine divergence report.
//
// /api/resume/check runs buildRuleReport (resume-checker) and
// runResumeIntelligence (resume-intelligence), then merges them with
// applyResumeIntelligence. The merge is an adapter, not a tie-break: the
// overall score comes wholly from intelligence, while only 4 of the 9 legacy
// categories are overwritten by it.
//
// This script measures what that costs the user:
//
//   1. How far apart the two engines are on the 4 categories both score.
//   2. How much category weight is DISPLAYED but never reaches the score.
//   3. How much weight DRIVES the score but is never displayed as a category.
//   4. Whether per-check "+N points" promises are computed on the same scale
//      as the number the user actually watches.
//
// Run: npx tsx --require ./tests/_stub-server-only.cjs scripts/compare-scoring-engines.ts
import { buildRuleReport } from "../src/lib/resume-checker";
import { runResumeIntelligence } from "../src/lib/resume-intelligence";
import { applyResumeIntelligence } from "../src/lib/resume-intelligence-legacy";
import { parseResumeTextDocument } from "../src/lib/resume-parser";

// The mapping applyResumeIntelligence uses. Duplicated here deliberately: if
// it drifts from the source, this report should stop matching and get fixed.
const LEGACY_CATEGORY_MAP: Record<string, string> = {
  content: "content_writing",
  sections: "structure_completeness",
  ats_essentials: "ats_interoperability",
  seniority: "career_narrative",
};

const NOW = new Date("2026-08-18T00:00:00.000Z");
const TARGET_ROLE = "Full Stack Developer";

type Fixture = { name: string; text: string };

const FIXTURES: Fixture[] = [
  {
    name: "strong",
    text: `Yash Varpe
yash@example.com | +91 9876543210 | linkedin.com/in/yash | github.com/yash

Professional Summary
Full stack developer building reliable products for students and hiring teams.

Experience
Software Engineer Intern | Example Labs | Jan 2025 - Present
- Built a TypeScript dashboard used by 500 students, improving report completion by 35%.
- Automated Playwright regression tests and deployment validation for production releases.
- Migrated the billing service to PostgreSQL, cutting p95 query latency from 400ms to 90ms.

Projects
Application Tracker
- Designed a React and PostgreSQL application for job seekers with accessible forms and API validation.
- Deployed the service with Docker and CI/CD, reducing release time by 40%.

Skills
TypeScript, React, PostgreSQL, Playwright, Docker, CI/CD

Education
B.Tech Computer Science | Example University | 2022 - 2026`,
  },
  {
    name: "weak-bullets",
    text: `Aditya Bhagat
aditya@example.com | +91 9812345678 | linkedin.com/in/aditya | github.com/aditya

Summary
Computer science student looking for software roles.

Experience
Intern | Local Startup | Jun 2025 - Aug 2025
- Helped build the new payment gateway.
- Worked on the frontend.
- Responsible for testing.

Projects
Portfolio Site
- Made a website using React.

Skills
React, JavaScript, HTML, CSS

Education
B.Tech Information Technology | Example Institute | 2022 - 2026`,
  },
  {
    name: "no-metrics",
    text: `Priya Sharma
priya@example.com | +91 9900112233 | linkedin.com/in/priya | github.com/priya

Summary
Backend engineer with experience in distributed systems and API design.

Experience
Backend Engineer | Mid Corp | Jul 2023 - Present
- Designed and shipped REST APIs for the partner integration platform.
- Led the migration from a monolith to microservices across four teams.
- Introduced structured logging and monitoring with Prometheus and Grafana.

Projects
Event Pipeline
- Built an ingestion pipeline on Kafka with replay and dead-letter handling.

Skills
Go, PostgreSQL, Kafka, Kubernetes, Docker, Prometheus, Grafana

Education
B.E. Computer Engineering | Example College | 2019 - 2023`,
  },
  {
    name: "sparse",
    text: `Rahul Nair
rahul@example.com

Education
B.Sc Computer Science | Example University | 2023 - 2026

Skills
Python, SQL`,
  },
];

function pad(value: string | number, width: number): string {
  return String(value).padStart(width);
}

function padRight(value: string | number, width: number): string {
  return String(value).padEnd(width);
}

function analyze(fixture: Fixture) {
  const parserResult = parseResumeTextDocument(fixture.text, {
    documentId: "00000000-0000-4000-8000-000000000010",
    importedAt: NOW.toISOString(),
  });

  const checker = buildRuleReport({
    resumeText: fixture.text,
    document: parserResult.document,
    targetRole: TARGET_ROLE,
    now: NOW,
  });
  const intelligence = runResumeIntelligence({ parserResult, targetRole: TARGET_ROLE, now: NOW });
  const merged = applyResumeIntelligence(checker, intelligence);

  const intelligenceById = new Map(intelligence.categoryScores.map((category) => [category.categoryId, category]));
  const mappedIntelligenceIds = new Set(Object.values(LEGACY_CATEGORY_MAP));

  // Categories the user sees, split by which engine actually produced the number.
  const displayed = checker.categories.map((category) => {
    const modernId = LEGACY_CATEGORY_MAP[category.id];
    const modern = modernId ? intelligenceById.get(modernId) : undefined;
    const overwritten = modern?.score != null;
    return {
      id: category.id,
      name: category.name,
      checkCount: category.checks.length,
      checkerScore: category.score,
      intelligenceScore: modern?.score ?? null,
      source: overwritten ? ("intelligence" as const) : ("checker" as const),
      displayedScore: overwritten ? Math.round(modern!.score!) : category.score,
    };
  });

  // Intelligence categories that drive the overall score but never surface.
  const hidden = intelligence.categoryScores.filter((category) => !mappedIntelligenceIds.has(category.categoryId));

  return { fixture, parserResult, checker, intelligence, merged, displayed, hidden };
}

function main() {
  const runs = FIXTURES.map(analyze);

  console.log("\n─── scoring engine divergence ───────────────────────────────\n");

  // ── 1. Headline score provenance ─────────────────────────────────────
  console.log("  1. overall score: which engine produced the number the user sees\n");
  console.log(`     ${padRight("fixture", 14)} ${pad("checker", 8)} ${pad("intel", 8)} ${pad("shown", 8)}   provenance`);
  let provenanceViolations = 0;
  for (const run of runs) {
    const intelValue = run.intelligence.overallScore.value;
    const shown = run.merged.overallScore;
    const fromIntelligence = intelValue != null && shown === Math.round(intelValue);
    if (!fromIntelligence) provenanceViolations += 1;
    console.log(
      `     ${padRight(run.fixture.name, 14)} ${pad(run.checker.overallScore, 8)} ${pad(intelValue == null ? "—" : Math.round(intelValue), 8)} ${pad(shown, 8)}   ${
        fromIntelligence ? "intelligence" : "checker (intelligence withheld)"
      }`,
    );
  }
  console.log(
    `\n     → the checker's overall score is computed on every request and displayed ${
      provenanceViolations === 0 ? "never" : `in ${provenanceViolations}/${runs.length} cases`
    }.\n`,
  );

  // ── 2. Disagreement where both engines score the same concept ────────
  console.log("  2. the 4 categories both engines score — how far apart are they\n");
  console.log(`     ${padRight("fixture", 14)} ${padRight("category", 16)} ${pad("checker", 8)} ${pad("intel", 8)} ${pad("delta", 7)}`);
  const deltas: number[] = [];
  for (const run of runs) {
    for (const category of run.displayed) {
      // checkerScore is null when a category has no deterministic rule evidence,
      // so there is no checker number to compare against.
      if (category.source !== "intelligence" || category.intelligenceScore == null) continue;
      if (category.checkerScore == null) continue;
      const delta = Math.abs(category.checkerScore - Math.round(category.intelligenceScore));
      deltas.push(delta);
      console.log(
        `     ${padRight(run.fixture.name, 14)} ${padRight(category.id, 16)} ${pad(category.checkerScore, 8)} ${pad(
          Math.round(category.intelligenceScore),
          8,
        )} ${pad(delta, 7)}`,
      );
    }
  }
  if (deltas.length) {
    const mean = deltas.reduce((sum, value) => sum + value, 0) / deltas.length;
    const max = Math.max(...deltas);
    const over20 = deltas.filter((value) => value >= 20).length;
    console.log(
      `\n     → mean divergence ${mean.toFixed(1)} pts · max ${max} pts · ${over20}/${deltas.length} pairs diverge by 20+ pts`,
    );
    console.log("       (the checker's number is discarded, so this is silent — nobody sees the conflict)\n");
  }

  // ── 3. Displayed but non-scoring ─────────────────────────────────────
  // The report surfaces (enhancv-report.tsx:106, report-score-sidebar.tsx:36,
  // checker-flow.tsx:1061) all filter to categories with checks, so a category
  // with 0 checks is computed but never rendered. Count only what a user sees.
  console.log("  3. categories DISPLAYED in the checker report that cannot move the score\n");
  const run = runs[0];
  const rendered = run.displayed.filter((category) => category.checkCount > 0);
  const checkerOnly = rendered.filter((category) => category.source === "checker");
  for (const category of checkerOnly) {
    console.log(
      `     ${padRight(category.name, 18)} ${pad(category.displayedScore ?? "n/a", 4)}   ${pad(category.checkCount, 2)} checks   source: checker → contributes 0 to the score`,
    );
  }
  const dormant = run.displayed.filter((category) => category.checkCount === 0).map((category) => category.name);
  console.log(
    `\n     → ${checkerOnly.length} of ${rendered.length} rendered categories are scored by an engine that no\n` +
      "       longer produces the headline number. Without an LLM key, GitHub link, or job\n" +
      `       description this run leaves ${dormant.length} more dormant (${dormant.join(", ")});\n` +
      "       in production those render too, and they are checker-scored as well.\n",
  );

  // ── 4. Scoring but absent from this surface ──────────────────────────
  console.log("  4. score-driving categories missing from the checker report surface\n");
  let hiddenWeight = 0;
  for (const category of run.hidden) {
    hiddenWeight += category.weight;
    console.log(
      `     ${padRight(category.name, 42)} weight ${pad(category.weight, 3)}   score ${pad(
        category.score == null ? "—" : Math.round(category.score),
        4,
      )}`,
    );
  }
  console.log(
    `\n     → ${hiddenWeight}% of the score sits in categories the checker report never renders.\n` +
      "       They are NOT globally invisible: builder-workspace.tsx:2715 renders all 8\n" +
      "       intelligence categories. So the Builder and the Checker show different category\n" +
      "       lists for the same overall score.\n" +
      "       resume-intelligence-dashboard.tsx:188 renders all 8 with weight and confidence —\n" +
      "       and is dead code, exported and imported nowhere. The fix was built and never wired.\n",
  );

  // ── 5. The promise the UI makes about fixing a check ─────────────────
  console.log("  5. per-check point promises vs the scale that actually moves\n");
  const withActions = runs.find((item) => item.merged.summary.priorityActions.length > 0);
  if (withActions) {
    const sample = withActions.merged.summary.priorityActions.slice(0, 3);
    for (const action of sample) {
      console.log(`     "${action.title}"`);
      console.log(`        promises ${action.expectedImpact.label}  ·  category: ${action.category}`);
    }
    console.log(
      "\n     → priorityActions come from intelligence recommendations (expectedMechanicalDelta),",
    );
  }
  console.log(
    "       but estimatedImpactForCheck (resume-checker.ts:1219) still computes '+N points' for\n" +
      "       every individual check using CATEGORY_META weights — a scale that no longer produces\n" +
      "       the displayed score. Any check-level promise surfaced in the UI is arithmetic from\n" +
      "       the wrong engine.\n",
  );

  // ── Verdict ──────────────────────────────────────────────────────────
  console.log("─── verdict ─────────────────────────────────────────────────\n");
  console.log(
    "  The two engines do not show the user two different numbers — the merge picks\n" +
      "  intelligence cleanly. The cost is structural instead:\n\n" +
      `    · ${checkerOnly.length}+ categories rendered in the checker report cannot move the score.\n` +
      `    · ${hiddenWeight}% of the score lives in categories that surface only in the Builder.\n` +
      "    · Check-level point promises are computed on the discarded scale.\n" +
      "    · A whole dashboard component that would fix the display gap is unmounted.\n\n" +
      "  That is the PV-1 failure mode: a user fixes what they were told to fix, watches the\n" +
      "  category improve, and sees the overall score sit still — then opens the Builder and\n" +
      "  finds a different set of categories explaining the same number.\n",
  );
}

main();
