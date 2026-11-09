import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { withApiContract } from "../src/lib/api-contract";
import { AI_PROMPTS } from "../src/lib/ai-prompt-registry";
import {
  buildLiveInterviewerInstructions,
  liveMinuteGrant,
  liveMinutesUsed,
  LIVE_INTERVIEW_TOOLS,
  normalizeAudioType,
  pickSpeechVoice,
  scrubContactDetails,
  transcriptToAnswer,
  VOICE_ANSWER_LIMITS,
} from "../src/lib/interview-voice";
import { createAnswerAudioHandler, createLiveSessionHandlers, getLiveCallConfig } from "../src/lib/interview-voice-service";
import { createResumeInterviewSession, type ResumeInterviewSession } from "../src/lib/resume-interview";
import type { ResumeReport } from "../src/lib/resume-checker";

(process.env as Record<string, string | undefined>).NODE_ENV = "test";
delete process.env.INTERVIEW_LIVE_ENABLED;
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

const source = (file: string) => fs.readFileSync(path.join(process.cwd(), file), "utf8");
const sessionId = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const context = { params: Promise.resolve({ sessionId }) };

// Transcript adapter keeps the typed-answer contract (12 to 8,000 characters).
assert.deepEqual(transcriptToAnswer("  um   yes  "), { ok: false, reason: "too_short" });
const spoken = transcriptToAnswer("I built   the\ncache layer\tmyself.");
assert.ok(spoken.ok && spoken.answer === "I built the cache layer myself." && !spoken.truncated, "transcripts are whitespace-normalized");
const long = transcriptToAnswer(`${"word ".repeat(2_500)}end`);
assert.ok(long.ok && long.truncated, "long transcripts are truncated, not rejected");
assert.ok(long.ok && long.answer.length <= VOICE_ANSWER_LIMITS.maxChars && !long.answer.endsWith(" "), "truncation stays inside the answer limit on a word boundary");
assert.equal(VOICE_ANSWER_LIMITS.maxBytes, 10 * 1024 * 1024);
assert.equal(VOICE_ANSWER_LIMITS.maxSeconds, 180);

assert.equal(normalizeAudioType("audio/webm;codecs=opus"), "audio/webm");
assert.equal(normalizeAudioType("audio/mp4"), "audio/mp4");
assert.equal(normalizeAudioType("application/json"), null);
assert.equal(normalizeAudioType(null), null);

// Minute-cap math.
assert.equal(liveMinuteGrant({ usedMinutes: 0, dailyMinutes: 20 }), 15, "a call never exceeds the 15-minute session cap");
assert.equal(liveMinuteGrant({ usedMinutes: 10, dailyMinutes: 20 }), 10, "the daily cap bounds the grant");
assert.equal(liveMinuteGrant({ usedMinutes: 17, dailyMinutes: 20 }), 3, "the minimum grant is still allowed");
assert.equal(liveMinuteGrant({ usedMinutes: 18, dailyMinutes: 20 }), 0, "below the minimum, no call starts");
assert.equal(liveMinuteGrant({ usedMinutes: 25, dailyMinutes: 20 }), 0, "over-use never produces a negative grant");
assert.equal(liveMinuteGrant({ usedMinutes: 4.2, dailyMinutes: 20 }), 15, "partial minutes round up before subtracting");
assert.equal(liveMinuteGrant({ usedMinutes: 6.2, dailyMinutes: 20 }), 13);
assert.equal(liveMinutesUsed(0, 30_000, 15), 1, "any call counts at least one minute");
assert.equal(liveMinutesUsed(0, 61_000, 15), 2, "partial minutes round up");
assert.equal(liveMinutesUsed(0, 3_600_000, 15), 15, "usage never exceeds the grant");
assert.equal(liveMinutesUsed(10_000, 0, 5), 1, "clock skew cannot produce zero or negative use");

// Instruction builder: grounded questions in, contact details out.
assert.equal(scrubContactDetails("Mail yash.varpe@example.com or call +91 98765 43210"), "Mail [email] or call [phone]");
assert.equal(scrubContactDetails("See linkedin.com/in/yash and https://yash.dev/work"), "See [link] and [link]");
assert.equal(scrubContactDetails("Worked 2023 - 2025 on 3 services"), "Worked 2023 - 2025 on 3 services", "dates and counts survive scrubbing");

const session: Pick<ResumeInterviewSession, "targetRole" | "company" | "interviewType" | "difficulty" | "questions" | "profile"> = {
  targetRole: "Backend Engineer",
  company: "Example Labs",
  interviewType: "technical",
  difficulty: "intermediate",
  questions: [
    { id: "q1", kind: "project", question: "Walk me through the report cache you built.", whyAsked: "Resume claim", answerGuide: "STAR", evidence: "Reduced latency 34% — contact yash@example.com, 9876543210, github.com/yash", followUps: ["How did you invalidate it?"] },
    { id: "q2", kind: "technical", question: "How would you index a slow PostgreSQL query?", whyAsked: "Role skill", answerGuide: "Explain" },
  ],
  profile: {
    schemaVersion: 1,
    sourceFingerprint: "a".repeat(64),
    targetRole: "Backend Engineer",
    company: null,
    applicationId: null,
    resume: { resumeId: "r", versionId: "v", variantId: null },
    skills: [{ name: "PostgreSQL", confidence: 90, status: "verified", sources: ["resume"] }],
    projects: [{ name: "Launch Tracker", technologies: ["TypeScript"], confidence: 80, sources: ["resume"] }],
    experience: [{ role: "Software Engineer", organization: "Example Labs", date: "Jan 2025 - Present", confidence: 90 }],
    targetKeywords: [],
    evidenceGaps: [],
    sourceAvailability: { resume: true, github: false, linkedin: false, portfolio: false, applications: false, careerMemory: false },
  } as unknown as ResumeInterviewSession["profile"],
};
const instructions = buildLiveInterviewerInstructions({ interviewerSystem: "INTERVIEWER", followUpSystem: "FOLLOWUP", session, grantedMinutes: 12 });
assert.ok(instructions.startsWith("INTERVIEWER\n\nFOLLOWUP"), "registered prompts lead the instructions");
assert.ok(instructions.includes("1. Walk me through the report cache you built.") && instructions.includes("2. How would you index"), "planned questions are numbered in order");
assert.ok(instructions.includes("PostgreSQL") && instructions.includes("Launch Tracker") && instructions.includes("Software Engineer at Example Labs"), "the Resume summary carries skills, projects, and roles");
assert.ok(instructions.includes("at most 12 minutes"));
assert.doesNotMatch(instructions, /@|9876543210|github\.com/i, "contact details never reach the live provider");
assert.ok(instructions.length <= 12_000);
assert.deepEqual(LIVE_INTERVIEW_TOOLS.map((tool) => tool.name), ["move_to_question", "end_interview"]);

assert.equal(pickSpeechVoice([{ lang: "en-US", name: "Samantha" }, { lang: "en-IN", name: "Rishi" }, { lang: "hi-IN", name: "Lekha" }])?.name, "Rishi", "Indian English is preferred");
assert.equal(pickSpeechVoice([{ lang: "en-GB", name: "Daniel" }, { lang: "en-US", name: "Alex" }])?.name, "Daniel");
assert.equal(pickSpeechVoice([{ lang: "fr-FR", name: "Thomas" }]), null);

for (const id of ["interview.live_interviewer", "interview.voice_followup"] as const) {
  assert.equal(AI_PROMPTS[id].module, "interview");
  assert.ok(AI_PROMPTS[id].safetyConstraints.includes("protected_traits_excluded"), `${id} excludes protected traits`);
}

async function verifyRoutes(): Promise<void> {
  const outbound: string[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    outbound.push(String(input));
    throw new Error("unexpected outbound request");
  }) as typeof fetch;
  try {
    const denied = { requireAccess: async () => ({ response: new Response(null, { status: 403 }) }) };
    const live = createLiveSessionHandlers(denied);
    const start = await live.POST(new Request(`https://talentlaunch.test/api/v1/interviews/${sessionId}/live-session`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sdp: "v=0\r\n" }) }), context);
    assert.equal(start.status, 403, "the live-call route refuses without interview access");
    const end = await live.DELETE(new Request(`https://talentlaunch.test/api/v1/interviews/${sessionId}/live-session`, { method: "DELETE", headers: { "content-type": "application/json" }, body: "{}" }), context);
    assert.equal(end.status, 403);
    const audio = await createAnswerAudioHandler(denied)(new Request(`https://talentlaunch.test/api/v1/interviews/${sessionId}/answer-audio?questionId=q1&duration=10`, { method: "POST", headers: { "content-type": "audio/webm" }, body: new Uint8Array([1, 2, 3]) }), context);
    assert.equal(audio.status, 403, "the voice-answer route refuses without interview access");

    const allowed = { requireAccess: async () => ({ userId: "user_voice_test" }) };
    assert.equal((await getLiveCallConfig()).enabled, false, "live calls are off unless the deployment flag is set");
    const disabled = await withApiContract(createLiveSessionHandlers(allowed).POST)(new Request(`https://talentlaunch.test/api/v1/interviews/${sessionId}/live-session`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sdp: "v=0\r\n" }) }), context);
    assert.equal(disabled.status, 403, "live calls stay off without INTERVIEW_LIVE_ENABLED");
    assert.equal((await disabled.json()).code, "FEATURE_DISABLED");

    const answerAudio = withApiContract(createAnswerAudioHandler(allowed));
    const missing = await answerAudio(new Request(`https://talentlaunch.test/api/v1/interviews/${sessionId}/answer-audio?questionId=q1&duration=10`, { method: "POST", headers: { "content-type": "audio/webm" }, body: new Uint8Array(VOICE_ANSWER_LIMITS.maxBytes) }), context);
    assert.equal(missing.status, 404, "ownership is checked before the upload is read");

    const stored = await createResumeInterviewSession({
      userId: "user_voice_test",
      targetRole: "Backend Engineer",
      resumeText: "Backend engineer building reliable TypeScript and PostgreSQL services, report caching, and data pipelines for analytics teams.",
      report: {} as unknown as ResumeReport,
      questions: [{ id: "q1", kind: "project", question: "Walk me through the report cache you built.", whyAsked: "Resume claim", answerGuide: "STAR" }],
    });
    const owned = { params: Promise.resolve({ sessionId: stored.id }) };
    const audioUrl = (duration: number) => `https://talentlaunch.test/api/v1/interviews/${stored.id}/answer-audio?questionId=q1&duration=${duration}`;
    const wrongType = await answerAudio(new Request(`https://talentlaunch.test/api/v1/interviews/${sessionId}/answer-audio?questionId=q1&duration=10`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }), context);
    assert.equal(wrongType.status, 415);
    const tooLong = await answerAudio(new Request(audioUrl(400), { method: "POST", headers: { "content-type": "audio/webm" }, body: new Uint8Array([1]) }), owned);
    assert.equal(tooLong.status, 422, "recordings over 3 minutes are refused");
    const oversized = await answerAudio(new Request(audioUrl(180), { method: "POST", headers: { "content-type": "audio/webm", "content-length": String(11 * 1024 * 1024) }, body: new Uint8Array([1]) }), owned);
    assert.equal(oversized.status, 413, "a declared body over 10 MB is refused before reading");
    const streamed = await answerAudio(new Request(audioUrl(180), { method: "POST", headers: { "content-type": "audio/webm" }, body: new Uint8Array(VOICE_ANSWER_LIMITS.maxBytes + 1) }), owned);
    assert.equal(streamed.status, 413, "a streamed body over 10 MB is cut off");
    const understated = await answerAudio(new Request(audioUrl(1), { method: "POST", headers: { "content-type": "audio/webm" }, body: new Uint8Array(6 * VOICE_ANSWER_LIMITS.maxBytesPerSecond + 1) }), owned);
    assert.equal(understated.status, 413, "a body far longer than its stated duration is refused");
    const unavailable = await answerAudio(new Request(audioUrl(1), { method: "POST", headers: { "content-type": "audio/webm" }, body: new Uint8Array(4_000) }), owned);
    assert.equal(unavailable.status, 503, "with no speech provider the answer fails closed and nothing is scored");
    assert.deepEqual(outbound, [], "refused requests never reach a provider");
  } finally {
    globalThis.fetch = realFetch;
  }
}

const nextConfig = source("next.config.ts");
assert.ok(nextConfig.includes('value: "camera=(), geolocation=(), microphone=(), usb=()"'), "the microphone stays blocked site-wide");
assert.ok(
  nextConfig.includes('source: "/dashboard/interviews/:path*", headers: microphonePolicy')
    && nextConfig.includes('microphone=(self)')
    && nextConfig.indexOf('source: "/:path*"') < nextConfig.indexOf('source: "/dashboard/interviews/:path*"'),
  "only Interview Coach pages open the microphone, to this origin only, overriding the site-wide rule",
);
assert.ok(!source("src/proxy.ts").includes("api.openai.com"), "live calls go through our API, so the CSP needs no provider origin");
for (const route of ["answer-audio", "live-session"]) {
  assert.match(source(`src/app/api/v1/interviews/[sessionId]/${route}/route.ts`), /requireAccess: requireInterviewApiAccess/, `${route} uses the interview access gate`);
}
for (const [route, feature] of [["answer", "interview_answer"], ["finish", "interview_finish"]]) {
  const routeSource = source(`src/app/api/v1/interviews/[sessionId]/${route}/route.ts`);
  assert.ok(routeSource.includes(`enforceFixedWindowLimit(access.userId, "${feature}"`), `${route} is rate limited`);
  assert.ok(routeSource.indexOf("requireInterviewApiAccess(request)") < routeSource.indexOf("await enforceFixedWindowLimit"), `${route} authenticates before rate limiting`);
}
const migration = source("supabase/migrations/20261108120000_interview_live_call_audit.sql");
assert.ok(migration.includes("'live.started'") && migration.includes("'live.ended'") && migration.includes("'session.completed'"), "the audit migration keeps existing actions and adds live-call actions");
assert.ok(/create unique index[\s\S]*details ->> 'liveCallId'[\s\S]*where action = 'live.ended'/.test(migration), "a call can be ended, and refunded, only once");
const voiceService = source("src/lib/interview-voice-service.ts");
assert.ok(voiceService.indexOf('"live.ended"', voiceService.indexOf("async function closeLiveCall")) < voiceService.indexOf("releaseUsageUnits", voiceService.indexOf("async function closeLiveCall")), "the end claim is written before any refund");
assert.ok(!/audio/i.test(source("src/lib/interview-voice-service.ts").match(/\.from\("[a-z_]+"\)\.insert\([^)]*\)/g)?.join(" ") ?? ""), "audio is never written to the database");

verifyRoutes()
  .then(() => console.log("interview voice tests passed"))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
