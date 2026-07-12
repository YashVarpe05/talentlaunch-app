import "server-only";

import { AiBusyError, generateInterviewPrep } from "./ai";
import { getApplication, listApplications, type Application } from "./applications";
import { getLatestCareerMemorySnapshot } from "./career-memory-repository";
import { buildInterviewIntelligence, parseInterviewDifficulty, parseInterviewType, type AdaptiveInterviewQuestion, type InterviewProfile, type InterviewReadiness, type InterviewType } from "./interview-intelligence";
import { withAiRequestContext } from "./llm";
import { buildUnifiedCareerProfile, type UnifiedCareerProfile } from "./profile-sync";
import { getLatestProfileVersion } from "./profile-sync-repository";
import { buildRuleReport, normalizeTargetRole, type ResumeReport } from "./resume-checker";
import { listCheckerReports } from "./resume-checker-history";
import { getResumeVariant } from "./resume-builder-repository";
import { createResumeInterviewSession, listInterviewAnswerAttempts, listResumeInterviewSessions, type ResumeInterviewQuestion, type ResumeInterviewSession } from "./resume-interview";
import { getBaseResumeResource, getResumeVersion } from "./resume-repository";
import { sha256Hex, stableResumeJson } from "./resume-hash";
import type { CanonicalResumeDocument } from "./resume-foundation";

export type InterviewWorkspace = {
  applications: Array<{ id: string; company: string; role: string; stage: string }>;
  sessions: ResumeInterviewSession[];
  readiness: InterviewReadiness | null;
  defaultRole: string | null;
  profileAvailable: boolean;
  memoryAvailable: boolean;
  analytics: { completed: number; averageScore: number; practiceMinutes: number; strongestTopics: string[]; weakTopics: string[]; improvement: number | null };
};

export class InterviewIntelligenceError extends Error {
  constructor(public readonly code: "BASE_RESUME_REQUIRED" | "APPLICATION_NOT_FOUND" | "INVALID_INPUT" | "DEPENDENCY_UNAVAILABLE", message: string, public readonly status: number) {
    super(message);
    this.name = "InterviewIntelligenceError";
  }
}

export async function getInterviewWorkspace(userId: string): Promise<InterviewWorkspace> {
  const [applications, sessions, attempts, context] = await Promise.all([
    listApplications(userId),
    listResumeInterviewSessions(userId, 50),
    listInterviewAnswerAttempts(userId),
    loadBaseContext(userId).catch(() => null),
  ]);
  const completed = sessions.filter((item) => item.status === "completed" && item.finalReport);
  const scores = completed.map((item) => item.finalReport!.readinessScore);
  const chronological = [...completed].sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  const improvement = chronological.length >= 2 ? chronological.at(-1)!.finalReport!.readinessScore - chronological[0].finalReport!.readinessScore : null;
  const byTopic = topicScores(attempts);
  let readiness: InterviewReadiness | null = null;
  if (context) {
    const defaultRole = applications.find((item) => ["technical_interview", "interviewing", "applied"].includes(item.stage_key))?.role_title ?? context.profile.identity.headline ?? "Software Engineer";
    readiness = buildInterviewIntelligence({ ...context, targetRole: defaultRole, interviewType: "technical", previousQuestions: sessions.flatMap((item) => item.questions.map((question) => question.question)), previousScores: sessions.flatMap((item) => item.answers.map((answer) => ({ kind: item.questions.find((question) => question.id === answer.questionId)?.kind ?? "technical", score: answer.score }))) }).readiness;
  }
  return {
    applications: applications.map((item) => ({ id: item.id, company: item.company, role: item.role_title, stage: item.stage_key })),
    sessions,
    readiness,
    defaultRole: applications[0]?.role_title ?? context?.profile.identity.headline ?? null,
    profileAvailable: Boolean(context?.profileSynced),
    memoryAvailable: Boolean(context?.memory),
    analytics: { completed: completed.length, averageScore: average(scores), practiceMinutes: sessions.reduce((sum, item) => sum + (item.plan?.estimatedMinutes ?? item.questions.length * 4), 0), strongestTopics: byTopic.filter((item) => item.score >= 70).slice(0, 5).map((item) => item.topic), weakTopics: [...byTopic].sort((a, b) => a.score - b.score).slice(0, 5).map((item) => item.topic), improvement },
  };
}

export async function startInterviewIntelligenceSession(input: { userId: string; applicationId?: unknown; interviewType?: unknown; difficulty?: unknown; targetRole?: unknown; company?: unknown; customFocus?: unknown; questionCount?: unknown; checkerContext?: { id: string; report: ResumeReport } }): Promise<ResumeInterviewSession> {
  const interviewType = parseInterviewType(input.interviewType) ?? "technical";
  const difficulty = parseInterviewDifficulty(input.difficulty) ?? "auto";
  const applicationId = clean(input.applicationId, 36);
  const application = applicationId ? await getApplication(input.userId, applicationId) : null;
  if (applicationId && !application) throw new InterviewIntelligenceError("APPLICATION_NOT_FOUND", "Application not found.", 404);
  const context = await loadBaseContext(input.userId, application);
  const targetRole = normalizeTargetRole(clean(input.targetRole, 120) ?? application?.role_title ?? context.profile.identity.headline ?? "Software Engineer");
  if (!targetRole) throw new InterviewIntelligenceError("INVALID_INPUT", "A valid target role is required.", 400);
  const company = clean(input.company, 120) ?? application?.company ?? null;
  const customFocus = clean(input.customFocus, 160);
  if (interviewType === "custom" && !customFocus) throw new InterviewIntelligenceError("INVALID_INPUT", "Custom interviews require a focus topic.", 400);
  const questionCount = Number(input.questionCount ?? 8);
  if (!Number.isInteger(questionCount) || questionCount < 5 || questionCount > 12) throw new InterviewIntelligenceError("INVALID_INPUT", "Question count must be between 5 and 12.", 400);
  const sessions = await listResumeInterviewSessions(input.userId, 100);
  const previousQuestions = sessions.flatMap((item) => item.questions.map((question) => question.question));
  const previousScores = sessions.flatMap((item) => item.answers.map((answer) => ({ kind: item.questions.find((question) => question.id === answer.questionId)?.kind ?? "technical", score: answer.score })));
  const intelligence = buildInterviewIntelligence({ ...context, targetRole, company, applicationId: application?.id ?? null, jobDescription: application?.jd_text ?? null, interviewType, difficulty, customFocus, questionCount, previousQuestions, previousScores });
  const latestReport = input.checkerContext ? null : (await listCheckerReports(input.userId, 1))[0];
  const checkerReportId = input.checkerContext?.id ?? latestReport?.id ?? null;
  const report = input.checkerContext?.report ?? latestReport?.report ?? buildRuleReport({ resumeText: context.resumeText, targetRole });
  const aiQuestions = await generateGroundedAiQuestions(input.userId, application, context.resumeText, intelligence.profile, interviewType);
  const questions = mergeQuestions(intelligence.questions, aiQuestions, previousQuestions, questionCount);
  return createResumeInterviewSession({
    userId: input.userId,
    checkerReportId,
    targetRole,
    resumeText: context.resumeText,
    report,
    applicationId: application?.id ?? null,
    company,
    interviewType,
    difficulty: intelligence.plan.difficulty,
    profile: intelligence.profile,
    readiness: intelligence.readiness,
    plan: intelligence.plan,
    questions,
    resumeId: context.resumeId,
    resumeVersionId: context.resumeVersionId,
    resumeVariantId: context.resumeVariantId,
    profileVersionId: context.profileVersionId,
    memorySnapshotId: context.memorySnapshotId,
    sourceFingerprint: intelligence.profile.sourceFingerprint,
  });
}

async function loadBaseContext(userId: string, application?: Application | null) {
  const lineage = await getBaseResumeResource(userId);
  if (!lineage?.currentVersionId) throw new InterviewIntelligenceError("BASE_RESUME_REQUIRED", "Upload a Base Resume before starting interview practice.", 404);
  let versionId = application?.resume_version_id ?? lineage.currentVersionId;
  let version = await getResumeVersion(userId, versionId);
  if (!version) throw new InterviewIntelligenceError("BASE_RESUME_REQUIRED", "The selected Resume version is unavailable.", 404);
  let document = version.document; let resumeText = version.documentText; let resumeVariantId: string | null = null;
  if (application?.resume_variant_id) {
    const variant = await getResumeVariant(userId, application.resume_variant_id).catch(() => null);
    if (variant) { document = variant.document; resumeText = variant.markdown; resumeVariantId = variant.id; versionId = variant.baseVersionId; version = (await getResumeVersion(userId, versionId)) ?? version; }
  }
  const [storedProfile, memory] = await Promise.all([getLatestProfileVersion(userId).catch(() => null), getLatestCareerMemorySnapshot(userId).catch(() => null)]);
  const profile = storedProfile?.profile_json ?? minimalProfile(document, lineage.id, versionId);
  return { document, resumeText, resumeId: lineage.id, resumeVersionId: versionId, resumeVariantId, profile, profileSynced: Boolean(storedProfile), profileVersionId: storedProfile?.id ?? null, memory: memory?.memory_json ?? null, memorySnapshotId: memory?.id ?? null };
}

function minimalProfile(document: CanonicalResumeDocument, resumeId: string, versionId: string): UnifiedCareerProfile {
  return buildUnifiedCareerProfile({ sourceFingerprint: sha256Hex(stableResumeJson({ versionId, documentId: document.documentId })), resumeId, resumeVersionId: versionId, resumeVersionNumber: 1, document, github: null, linkedin: null, applications: [], generatedProjects: [] });
}

async function generateGroundedAiQuestions(userId: string, application: Application | null, resumeText: string, profile: InterviewProfile, interviewType: InterviewType): Promise<ResumeInterviewQuestion[]> {
  try {
    const prep = await withAiRequestContext(userId, () => generateInterviewPrep({ resumeText, jdText: application?.jd_text ?? `Interview for ${profile.targetRole || interviewType}`, company: application?.company, roleTitle: application?.role_title ?? profile.targetRole }));
    const evidenceTerms = [...profile.skills.map((item) => item.name), ...profile.projects.map((item) => item.name), application?.company ?? "", application?.role_title ?? ""].filter(Boolean);
    return prep.questions.filter((item) => item.kind !== "technical" || evidenceTerms.some((term) => includesLoose(item.question, term))).slice(0, 3).map((item) => ({ id: `ai_${sha256Hex(item.question).slice(0, 12)}`, kind: item.kind === "role" ? "role_fit" : item.kind, topic: evidenceTerms.find((term) => includesLoose(item.question, term)) ?? item.kind, difficulty: "intermediate", question: item.question, whyAsked: item.why_asked, answerGuide: item.answer_guide, evidenceRefs: [], competencies: item.kind === "behavioral" ? ["STAR", "ownership", "reflection"] : ["technical depth", "evidence"], expectedSignals: [], followUps: [], source: "ai" as const }));
  } catch (error) {
    if (!(error instanceof AiBusyError)) console.error("[interview-intelligence] adaptive question generation failed");
    return [];
  }
}

function mergeQuestions(deterministic: AdaptiveInterviewQuestion[], ai: ResumeInterviewQuestion[], previous: string[], count: number): ResumeInterviewQuestion[] {
  const seen = new Set(previous.map(normalizeQuestion)); const output: ResumeInterviewQuestion[] = [];
  const preferred = [...deterministic.slice(0, Math.min(4, count)), ...ai, ...deterministic.slice(Math.min(4, count))];
  for (const item of preferred) { const key = normalizeQuestion(item.question); if (!key || seen.has(key)) continue; seen.add(key); output.push(item); if (output.length >= count) break; }
  return output;
}

function topicScores(values: Array<{ topic: string; score: number }>) { const grouped = new Map<string, number[]>(); for (const item of values) grouped.set(item.topic, [...(grouped.get(item.topic) ?? []), item.score]); return [...grouped].map(([topic, scores]) => ({ topic, score: average(scores) })).sort((a, b) => b.score - a.score); }
function clean(value: unknown, max: number): string | null { return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) || null : null; }
function normalizeQuestion(value: string): string { return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); }
function includesLoose(left: string, right: string): boolean { const a = normalizeQuestion(left); const b = normalizeQuestion(right); return Boolean(a && b && (a.includes(b) || b.includes(a))); }
function average(values: number[]): number { return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : 0; }
