import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

import { assemblePlan, buildPlanSteps, pickNextStep, summaryIsGrounded, templateSummary } from "../src/lib/career-agent/plan";
import { runFromRow } from "../src/lib/career-agent/repository";
import { CAREER_AGENT_IDS, type AgentOutput } from "../src/lib/career-agent/types";
import type { Feature } from "../src/lib/plans";

const out = (agent: AgentOutput["agent"], headline: string, actions: AgentOutput["actions"] = [], facts: AgentOutput["facts"] = {}): AgentOutput => ({ agent, status: "ready", headline, facts, actions });
const act = (id: string, label: string, priority: number, requires: AgentOutput["actions"][number]["requires"] = null) => ({ id, label, href: `/x/${id}`, priority, requires });
const none = new Set<Feature>();
const paid = new Set<Feature>(["linkedin", "interview_prep"]);

const outputs = [
  out("resume", "Your resume is 62/100 ATS-ready for Frontend Developer.", [act("resume.fix", "Fix your top resume issues", 20)], { atsReadiness: 62 }),
  out("profile", "GitHub is not connected.", [act("profile.linkedin", "Add your LinkedIn profile text", 35, "linkedin"), act("profile.github", "Connect your GitHub", 30)]),
  out("jobs", "12 open roles match your resume, 3 strongly.", [act("jobs.browse", "See your matched jobs", 40)], { matches: 12, strongFits: 3 }),
  out("interview", "You have not practised an interview yet.", [act("interview.first", "Practise your first interview", 55, "interview_prep")]),
];

// ── Planning ───────────────────────────────────────────────────────
const steps = buildPlanSteps(outputs, none);
assert.deepEqual(steps.map((step) => step.id), ["resume.fix", "profile.github", "profile.linkedin", "jobs.browse", "interview.first"], "steps follow journey priority");
assert.equal(steps.find((step) => step.id === "profile.linkedin")?.locked, true, "a paid action is locked for a free plan");
assert.equal(buildPlanSteps(outputs, paid).find((step) => step.id === "profile.linkedin")?.locked, false, "the same action unlocks with the feature");
assert.equal(pickNextStep(steps)?.id, "resume.fix");

const onlyLocked = buildPlanSteps([out("interview", "x", [act("interview.first", "Practise", 5, "interview_prep")])], none);
assert.equal(pickNextStep(onlyLocked), null, "a free student is never sent to a paywall as the next step");
const lockedFirst = buildPlanSteps([out("profile", "x", [act("profile.linkedin", "LinkedIn", 1, "linkedin"), act("profile.github", "GitHub", 30)])], none);
assert.equal(pickNextStep(lockedFirst)?.id, "profile.github", "a locked step with the best priority is skipped, not chosen");

// ── Summary grounding ──────────────────────────────────────────────
const next = pickNextStep(steps);
assert.equal(summaryIsGrounded("You are 62/100 ATS-ready and 12 roles match.", outputs, next), true, "numbers the agents produced are allowed");
assert.equal(summaryIsGrounded("Fixing this will raise your score to 85.", outputs, next), false, "a figure the agents did not produce is rejected");
assert.equal(summaryIsGrounded("Start with the resume fixes.", outputs, next), true, "text without numbers is allowed");

const modelPlan = assemblePlan({ outputs, features: none, summary: "You have 12 matched roles. Start by fixing your resume.", now: new Date("2026-11-16T00:00:00Z") });
assert.equal(modelPlan.summarySource, "model");
const invented = assemblePlan({ outputs, features: none, summary: "Your score will jump by 30 points. Start by fixing your resume.", now: new Date("2026-11-16T00:00:00Z") });
assert.equal(invented.summarySource, "template", "an ungrounded model summary falls back to the template");
assert.equal(invented.summary, templateSummary(outputs, next));
assert.match(invented.summary, /Next step: Fix your top resume issues\./);
assert.equal(assemblePlan({ outputs, features: none, summary: null, now: new Date() }).summarySource, "template", "no model configured uses the template");
assert.equal(assemblePlan({ outputs: [], features: none, summary: null, now: new Date() }).nextStep, null, "no agent output gives no next step");

// ── Persistence mapping ────────────────────────────────────────────
const run = runFromRow({ id: "r1", trigger: "manual", status: "partial", input_fingerprint: "a".repeat(64), steps: [{ agent: "resume", status: "done" }], plan: null, created_at: "2026-11-16T00:00:00Z", updated_at: "2026-11-16T00:01:00Z", completed_at: null });
assert.equal(run.steps.length, 1);
assert.equal(run.plan, null);
assert.equal(runFromRow({ ...{ id: "r2", trigger: "manual", status: "running", input_fingerprint: "b".repeat(64), created_at: "x", updated_at: "x" }, steps: "bad" }).steps.length, 0, "malformed steps never reach the UI");

// ── Structure that the runtime depends on ──────────────────────────
const file = (name: string) => readFileSync(path.join(process.cwd(), name), "utf8");
const agents = file("src/lib/career-agent/agents.ts");
for (const id of CAREER_AGENT_IDS) assert.ok(agents.includes(`id: "${id}"`), `${id} agent is registered`);
const runner = file("src/lib/career-agent/runner.ts");
assert.match(runner, /MAX_STEP_ATTEMPTS = 2/, "a failing agent is retried once, then reported unavailable");
assert.match(runner, /claimCareerAgentLease/, "advancing a run takes a lease so two requests do not run it at once");
assert.match(runner, /existing\.status === "done"/, "finished agents are not run again when a run resumes");
for (const route of ["src/app/api/resume/check/route.ts", "src/app/api/v1/resume-uploads/[uploadSessionId]/complete/route.ts", "src/app/api/v1/jobs/[id]/save/route.ts", "src/app/api/v1/interviews/[sessionId]/finish/route.ts"]) {
  assert.match(file(route), /triggerCareerAgentInBackground/, `${route} starts a career agent run`);
}
assert.match(file("src/app/dashboard/page.tsx"), /<CareerPlan \/>/, "the dashboard shows the career plan");
assert.match(file("src/app/api/v1/career-agent/runs/latest/route.ts"), /unavailable: true/, "missing plan storage shows a calm unavailable state on the dashboard instead of a failing request");
const migration = file("supabase/migrations/20261116090000_career_agent_runs.sql");
assert.match(migration, /unique \(user_id, input_fingerprint\)/, "one run per student per input fingerprint");
assert.match(migration, /enable row level security/);
assert.doesNotMatch(migration, /^\s*(resume_text|prompt|response|completion)\w*\s/im, "runs have no column for resume text, prompts or model responses");

console.log("Career agent tests passed.");
