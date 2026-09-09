import assert from "node:assert/strict";
import { allBullets, type BulletObservation } from "../src/lib/resume-intelligence";
import { parseResumeTextDocument } from "../src/lib/resume-parser";

type Signal = keyof Pick<BulletObservation, "action" | "outcome" | "scope" | "depth" | "quality">;

const CASES: { signal: Signal; text: string; expect: boolean }[] = [
  // ACTION — the bullet describes something the candidate did.
  { signal: "action", text: "Built a React dashboard for 2000 students.", expect: true },
  { signal: "action", text: "Rewrote the billing pipeline in Go.", expect: true },
  { signal: "action", text: "Refactored the authentication module.", expect: true },
  { signal: "action", text: "Wrote the ingestion service from scratch.", expect: true },
  { signal: "action", text: "Debugged a race condition in the scheduler.", expect: true },
  { signal: "action", text: "Spearheaded the migration to Kubernetes.", expect: true },
  { signal: "action", text: "Successfully migrated 40 services to the new cluster.", expect: true },
  { signal: "action", text: "Collaborated with design to ship the new checkout.", expect: true },
  { signal: "action", text: "Responsible for the payment module.", expect: false },
  { signal: "action", text: "Team player with strong communication skills.", expect: false },

  // OUTCOME — the bullet states what changed.
  { signal: "outcome", text: "Improved response time across the API.", expect: true },
  { signal: "outcome", text: "Cut the nightly job from four hours to one.", expect: true },
  { signal: "outcome", text: "Decreased the error rate on checkout.", expect: true },
  { signal: "outcome", text: "Doubled throughput on the ingestion path.", expect: true },
  { signal: "outcome", text: "Halved the build time for the monorepo.", expect: true },
  { signal: "outcome", text: "Unblocked the release by fixing the flaky suite.", expect: true },
  { signal: "outcome", text: "Attended weekly engineering standups.", expect: false },
  { signal: "outcome", text: "Worked on the payment module.", expect: false },

  // SCOPE — scale or audience context.
  { signal: "scope", text: "Shipped a tool used by three engineering teams.", expect: true },
  { signal: "scope", text: "Rolled it out across 12 microservices.", expect: true },
  { signal: "scope", text: "Supported 50 enterprise clients on the platform.", expect: true },
  { signal: "scope", text: "Deployed to four regions.", expect: true },
  { signal: "scope", text: "Fixed a typo in the header.", expect: false },

  // DEPTH — technical substance.
  { signal: "depth", text: "Designed the caching layer with a write-through policy.", expect: true },
  { signal: "depth", text: "Implemented rate limiting on the public endpoints.", expect: true },
  { signal: "depth", text: "Tuned Postgres indexes for the reporting queries.", expect: true },
  { signal: "depth", text: "Handled backpressure in the ingestion queue.", expect: true },
  { signal: "depth", text: "Updated the README with setup steps.", expect: false },

  // QUALITY — reliability and engineering practice.
  { signal: "quality", text: "Added integration tests for the payment flow.", expect: true },
  { signal: "quality", text: "Set up alerting for failed webhook deliveries.", expect: true },
  { signal: "quality", text: "Added retries and idempotency keys to the worker.", expect: true },
  { signal: "quality", text: "Improved p95 latency on the search endpoint.", expect: true },
  { signal: "quality", text: "Renamed a few internal variables.", expect: false },
];

const text = `Probe Candidate
probe@example.com

Experience
Engineer | Co | 2024 - 2025
${CASES.map((c) => `- ${c.text}`).join("\n")}
`;
const document = parseResumeTextDocument(text, {
  documentId: "00000000-0000-4000-8000-000000000097",
  importedAt: "2026-09-05T00:00:00.000Z",
}).document;
const byText = new Map(allBullets(document).map((o) => [o.bullet.text, o] as const));

const signals: Signal[] = ["action", "outcome", "scope", "depth", "quality"];
const failures: string[] = [];

for (const signal of signals) {
  const group = CASES.filter((c) => c.signal === signal);
  const wrong = group.filter((c) => (byText.get(c.text)?.[signal] ?? false) !== c.expect);
  console.log(`  ${signal.toUpperCase().padEnd(8)} ${group.length - wrong.length}/${group.length}`);
  for (const c of wrong) {
    failures.push(`${signal}: ${c.expect ? "missed" : "false positive on"} "${c.text}"`);
  }
}

// Asserted, not merely reported. Every case was chosen because it either used
// to be missed or is the way a broadening goes wrong. A regression here is
// invisible in production — a wrongly low score reads as a weak resume rather
// than a bug — so this file is the only thing that would catch it.
assert.deepEqual(failures, [], `scoring signals regressed:\n  ${failures.join("\n  ")}`);
console.log("\nscoring signal tests passed");
