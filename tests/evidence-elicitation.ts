// QA: evidence elicitation — the loop that asks for a metric instead of
// inventing one.
//
// The property that matters is negative: after any exchange, a bullet must
// contain no number the candidate did not supply. Most of these cases are
// therefore attacks on grounding rather than demonstrations of it.
import assert from "node:assert/strict";
import { parseResumeTextDocument } from "../src/lib/resume-parser";
import { allBullets } from "../src/lib/resume-intelligence";
import {
  advanceElicitationSession,
  buildElicitationQuestion,
  findElicitationTargets,
  groundElicitedAnswer,
  nextElicitationQuestion,
  startElicitationSession,
  type ElicitationTarget,
} from "../src/lib/evidence-elicitation";

const RESUME = `Aditya Bhagat
aditya@example.com | +91 98765 43210

Summary
Final-year CS student building web products.

Experience
Software Engineer Intern | Example Labs | Jan 2025 - Jun 2025
- Helped build the new payment gateway.
- Reduced dashboard load time by adding Redis caching.
- Improved API response time by 30% with query indexes.
- Built a reporting screen, improving [metric] by [X%].

Projects
Launch Tracker
- Made a website using React.

Education
B.Tech Computer Science | Example University | 2022 - 2026`;

const document = parseResumeTextDocument(RESUME, {
  documentId: "00000000-0000-4000-8000-000000000010",
  importedAt: "2026-08-23T00:00:00.000Z",
}).document;

function target(text: string, gap: ElicitationTarget["gap"] = "outcome_without_metric"): ElicitationTarget {
  return { bulletId: "b1", path: "experience[0]", text, gap, reason: "", priority: 1 };
}

function main() {
  // ── Targeting ────────────────────────────────────────────────────────
  const targets = findElicitationTargets(document);
  assert.ok(targets.length > 0, "a resume without metrics produces targets");

  const texts = targets.map((item) => item.text);
  assert.ok(
    !texts.some((text) => text.includes("30%")),
    "a bullet that already carries a metric is never asked about",
  );
  assert.ok(
    texts.some((text) => text.includes("[metric]")),
    "a bullet left holding a placeholder is a target",
  );
  assert.equal(
    targets[0].gap,
    "unfilled_placeholder",
    "a visible placeholder outranks everything else, because it is unfinished in front of a recruiter",
  );
  assert.ok(
    targets.every((item) => item.reason.length > 0),
    "every target explains itself, so the question never feels arbitrary",
  );

  const experienceFirst = targets.findIndex((item) => item.path.startsWith("experience"));
  const projectFirst = targets.findIndex((item) => item.path.startsWith("project"));
  if (experienceFirst >= 0 && projectFirst >= 0) {
    assert.ok(experienceFirst < projectFirst, "experience is asked about before projects");
  }

  // ── Questions ────────────────────────────────────────────────────────
  const question = buildElicitationQuestion(target("Reduced dashboard load time by adding Redis caching."));
  assert.match(question.question, /by how much/i, "an outcome without a number is asked to be quantified");
  assert.ok(question.examples.length > 0, "the question offers concrete units");
  assert.ok(
    question.examples.some((example) => /millisecond|faster|p95/i.test(example)),
    "units are drawn from what the bullet is about, not a generic list",
  );
  assert.ok(question.escapeHatch.length > 0, "there is always a way out that is not a guess");

  const placeholderQuestion = buildElicitationQuestion(target("Improved [metric] by [X%].", "unfilled_placeholder"));
  assert.match(placeholderQuestion.question, /placeholder/i);

  const longQuestion = buildElicitationQuestion(target(`Did a thing ${"x".repeat(300)}`));
  assert.ok(longQuestion.question.includes("…"), "a long bullet is truncated rather than dumped into the prompt");

  // ── Grounding: the number must come from the candidate ────────────────
  const source = target("Reduced dashboard load time by adding Redis caching.");

  const good = groundElicitedAnswer(source, "It went from 1200ms to 400ms", "Reduced dashboard load time from 1200ms to 400ms with Redis caching.");
  assert.equal(good.status, "grounded", "numbers the candidate supplied are allowed through");

  // An answer carrying no number cannot ground anything, so the model's "40%"
  // never gets the chance to be evaluated — there is nothing to check it against.
  const noNumber = groundElicitedAnswer(source, "It got noticeably faster", "Reduced dashboard load time by 40% with Redis caching.");
  assert.equal(noNumber.status, "no_answer", "a qualitative answer yields no metric");

  // Whereas an answer that does carry a number licenses that number and no other.
  const invented = groundElicitedAnswer(source, "It went to 400ms", "Reduced dashboard load time by 40% with Redis caching.");
  assert.equal(invented.status, "rejected", "a number the candidate never said is refused");
  assert.deepEqual(invented.status === "rejected" ? invented.inventedNumbers : [], ["40"]);

  const partly = groundElicitedAnswer(source, "Dropped to 400ms", "Cut load time to 400ms and reduced errors by 25%.");
  assert.equal(partly.status, "rejected", "one licensed number does not license a second, unrelated one");
  assert.deepEqual(partly.status === "rejected" ? partly.inventedNumbers : [], ["25"]);

  const keepsOriginal = groundElicitedAnswer(
    target("Improved API response time by 30% with query indexes."),
    "Also cut p95 to 90ms",
    "Improved API response time by 30% and cut p95 to 90ms with query indexes.",
  );
  assert.equal(keepsOriginal.status, "grounded", "numbers already in the bullet stay licensed");

  const stillPlaceheld = groundElicitedAnswer(source, "It went to 400ms", "Reduced load time to 400ms, improving [metric].");
  assert.equal(stillPlaceheld.status, "rejected", "a rewrite may not leave a placeholder behind");

  // ── Grounding: refusing to answer must be safe ────────────────────────
  // Deliberately includes forms no English refusal list would catch: the rule
  // is "no number, no metric", so an emoji shrug is as safe as "I don't know".
  for (const refusal of ["I don't know", "idk", "not sure", "n/a", "skip", "no idea", "  ", "Don't know sorry", "¯\_(ツ)_/¯", "pata nahi", "it just felt faster"]) {
    const result = groundElicitedAnswer(source, refusal, "Reduced dashboard load time by 40%.");
    assert.equal(result.status, "no_answer", `"${refusal}" must not produce a metric`);
  }

  // The escape hatch is the whole safety story: a candidate who does not know
  // must never end up with a number attributed to them.
  const refused = groundElicitedAnswer(source, "no idea", "Reduced dashboard load time by 40%.");
  assert.equal(refused.status, "no_answer");
  assert.ok(!("text" in refused), "a refusal yields no rewritten text at all");

  // ── Session is bounded ───────────────────────────────────────────────
  let session = startElicitationSession(document, { budget: 3 });
  assert.equal(session.budget, 3);
  let asked = 0;
  while (nextElicitationQuestion(session)) {
    asked += 1;
    session = advanceElicitationSession(session);
    assert.ok(asked <= 3, "the session cannot exceed its budget");
  }
  assert.ok(session.done, "the session terminates");
  assert.ok(asked > 0 && asked <= 3, `asked ${asked} questions within budget`);

  assert.equal(startElicitationSession(document, { budget: 0 }).budget, 1, "budget is clamped to at least one");
  assert.ok(startElicitationSession(document, { budget: 99 }).budget <= 8, "budget is capped so this cannot become an interrogation");

  const clean = parseResumeTextDocument(
    "Jane Doe\njane@example.com\n\nExperience\nEngineer | Co | 2024 - 2025\n- Cut p95 latency from 400ms to 90ms across 12 services.\n",
    { documentId: "00000000-0000-4000-8000-000000000011", importedAt: "2026-08-23T00:00:00.000Z" },
  ).document;
  assert.ok(startElicitationSession(clean).done, "a resume that already quantifies everything is not interrogated");

  // ── The metric signal this whole loop depends on ─────────────────────
  // METRIC_RE closed its unit alternation with , so when it matched "%" it
  // demanded a word character next and "30% with" failed. Every percentage
  // written with the symbol — the most common way anyone states impact — was
  // invisible to impact.measure_context, the 20-weight factor behind Impact
  // and Evidence. Nothing guarded it, so it is guarded here.
  const metricProbe = parseResumeTextDocument(
    `Probe Candidate
probe@example.com

Experience
Engineer | Co | 2024 - 2025
- Improved API response time by 30% with query indexes.
- Reduced support tickets 35%.
- Accuracy of 78% on the test set.
- Improved throughput 30 percent overall.
- Served 2000 users daily.
- Saved $5000 per month.
- Reduced p95 latency from 1200ms to 400ms.
- Scaled the service to 5000 QPS.
- Handled 2.5M requests per month.
- Processed 4TB of data daily.
- Reduced bundle size from 800KB to 210KB.
- Grew signups from 120 to 4500.
- Improved Lighthouse score from 44 to 96.
- Supported 12 microservices in production.
- Mentored 3 junior engineers.
- Shipped 40 pull requests in one quarter.
- Delivered the feature on time.
- Worked at the company from 2022 to 2026.
- Led the migration to a new architecture.
`,
    { documentId: "00000000-0000-4000-8000-000000000012", importedAt: "2026-08-23T00:00:00.000Z" },
  ).document;

  const metricByText = new Map(
    allBullets(metricProbe).map((item) => [item.bullet.text, item.metric] as const),
  );
  for (const [text, expected] of [
    ["Improved API response time by 30% with query indexes.", true],
    ["Reduced support tickets 35%.", true],
    ["Accuracy of 78% on the test set.", true],
    ["Improved throughput 30 percent overall.", true],
    ["Served 2000 users daily.", true],
    ["Saved $5000 per month.", true],
    // An audit of twenty realistic engineering bullets caught five. Latency,
    // throughput, data size, magnitudes and bare before/after pairs were all
    // invisible, so a fully quantified resume scored as if it quantified
    // nothing. Each shape below is one that used to be missed.
    ["Reduced p95 latency from 1200ms to 400ms.", true],
    ["Scaled the service to 5000 QPS.", true],
    ["Handled 2.5M requests per month.", true],
    ["Processed 4TB of data daily.", true],
    ["Reduced bundle size from 800KB to 210KB.", true],
    ["Grew signups from 120 to 4500.", true],
    ["Improved Lighthouse score from 44 to 96.", true],
    ["Supported 12 microservices in production.", true],
    // One adjective may sit between the number and its unit.
    ["Mentored 3 junior engineers.", true],
    ["Shipped 40 pull requests in one quarter.", true],
    ["Delivered the feature on time.", false],
    // A date range is not an achievement. Broadening the pattern must never
    // turn employment or education dates into evidence of impact.
    ["Worked at the company from 2022 to 2026.", false],
    ["Led the migration to a new architecture.", false],
  ] as const) {
    assert.equal(metricByText.get(text), expected, `metric signal for: ${text}`);
  }

  // A bullet the scorer can see a metric in is never asked about, so the fix
  // above and the targeting below have to agree.
  assert.ok(
    !findElicitationTargets(metricProbe).some((item) => item.text.includes("30%")),
    "a percentage counts as a metric for targeting too",
  );

  console.log("evidence elicitation tests passed");
}

main();
