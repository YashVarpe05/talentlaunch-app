import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildInterviewIntelligence, INTERVIEW_TYPES } from "../src/lib/interview-intelligence";
import { buildUnifiedCareerProfile } from "../src/lib/profile-sync";
import { buildCanonicalResumeDocument } from "../src/lib/resume-foundation";
import { AI_PROMPTS } from "../src/lib/ai-prompt-registry";

const generatedAt = "2026-07-11T18:00:00.000Z";
const document = buildCanonicalResumeDocument(`
Yash Varpe
yash@example.com | github.com/yash

Summary
Backend Engineer building reliable data products.

Skills
TypeScript, Node.js, PostgreSQL, Docker

Experience
Software Engineer | Example Labs | Jan 2025 - Present
- Reduced report latency by 34 percent through caching and query tuning.

Projects
Launch Tracker
- Built an application tracker with TypeScript and PostgreSQL.
`, { source: "upload", importedAt: generatedAt }).document;

const profile = buildUnifiedCareerProfile({
  sourceFingerprint: "a".repeat(64), generatedAt,
  resumeId: "11111111-1111-4111-8111-111111111111",
  resumeVersionId: "22222222-2222-4222-8222-222222222222",
  resumeVersionNumber: 1,
  document,
  github: null,
  linkedin: null,
  applications: [{ id: "33333333-3333-4333-8333-333333333333", company: "Acme", role_title: "Backend Engineer", jd_text: "TypeScript PostgreSQL Docker Kubernetes", status: "applied", created_at: generatedAt }],
  generatedProjects: [],
});

const input = {
  document, profile, memory: null,
  resumeId: profile.baseResume.resumeId,
  resumeVersionId: profile.baseResume.versionId,
  resumeVariantId: null,
  targetRole: "Backend Engineer",
  company: "Acme",
  applicationId: "33333333-3333-4333-8333-333333333333",
  jobDescription: "TypeScript PostgreSQL Docker Kubernetes",
  interviewType: "technical" as const,
  difficulty: "auto" as const,
  questionCount: 8,
  previousQuestions: [],
  previousScores: [],
};

const intelligence = buildInterviewIntelligence(input);
assert.equal(intelligence.profile.targetRole, "Backend Engineer");
assert.equal(intelligence.profile.company, "Acme");
assert.equal(intelligence.profile.sourceFingerprint.length, 64);
assert.equal(intelligence.readiness.dimensions.length, 6);
assert.ok(intelligence.readiness.dimensions.every((item) => item.what && item.why && item.how && item.score >= 0 && item.score <= 100));
assert.ok(intelligence.plan.questionCount >= 5 && intelligence.plan.questionCount <= 12);
assert.ok(intelligence.questions.length >= 5);
assert.ok(intelligence.questions.some((item) => item.kind === "behavioral"), "technical rounds must retain a behavioral signal");
assert.ok(intelligence.questions.some((item) => item.question.includes("Launch Tracker")), "questions must use an actual profile project");
assert.ok(intelligence.questions.every((item) => !item.question.includes("Invented Project")));
assert.ok(intelligence.questions.some((item) => item.evidenceRefs.some((evidence) => evidence.label.includes("Launch Tracker"))));

const first = intelligence.questions[0].question;
const repeated = buildInterviewIntelligence({ ...input, previousQuestions: [first] });
assert.ok(repeated.questions.every((item) => item.question !== first), "prior exact questions must not repeat");

for (const interviewType of INTERVIEW_TYPES) {
  const value = buildInterviewIntelligence({ ...input, interviewType, customFocus: interviewType === "custom" ? "database performance" : null, questionCount: 5 });
  assert.equal(value.plan.interviewType, interviewType);
  assert.ok(value.questions.length >= 5, `${interviewType} should produce a complete round`);
}

const migration = fs.readFileSync(path.join(process.cwd(), "supabase/migrations/20260711233000_interview_intelligence_platform.sql"), "utf8");
for (const table of ["interview_answer_attempts", "interview_audit_log"]) assert.match(migration, new RegExp(`create table if not exists public\\.${table}`, "i"));
assert.match(migration, /record_interview_answer_attempt[\s\S]+for update[\s\S]+INTERVIEW_SESSION_NOT_FOUND/i, "answer persistence must lock and enforce ownership");
assert.match(migration, /jsonb_array_elements\(session_answers\)[\s\S]+questionId/i, "concurrent answers must merge under the row lock");
assert.match(migration, /complete_interview_session[\s\S]+for update[\s\S]+session_status = 'completed'/i, "completion must be atomic and idempotent");
assert.match(migration, /interview_attempt_immutable/i, "answer attempts must be append-only");
assert.match(migration, /revoke all on table[\s\S]+public, anon, authenticated/i);
assert.match(migration, /notify pgrst, 'reload schema'/i);

const ai = fs.readFileSync(path.join(process.cwd(), "src/lib/interview-intelligence-ai.ts"), "utf8");
assert.match(AI_PROMPTS["interview.answer_evaluate"].task, /Do not infer identity, emotion, accent, personality, age, gender, ethnicity, disability, or other protected traits/i);
assert.match(ai, /base\.score \* 0\.65/);

console.log("interview-intelligence: ok");
