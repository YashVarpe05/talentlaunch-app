import "server-only";
import { isLocalPlaywrightRuntime } from "./runtime-mode";
import { randomUUID } from "node:crypto";
import type { ResumeReport } from "./resume-checker";
import { normalizeTargetRole } from "./resume-checker";
import { buildCanonicalResumeDocument, type CanonicalResumeDocument } from "./resume-foundation";
import { structureCanonicalResume, structureResume } from "./resume-structured";
import { getSupabaseAdmin } from "./supabase/admin";
import { isMissingSchemaError } from "./supabase-errors";
import type { AdaptiveInterviewQuestion, InterviewDifficulty, InterviewPlan, InterviewProfile, InterviewQuestionKind, InterviewReadiness, InterviewType } from "./interview-intelligence";
import { refineInterviewAnswerFeedback } from "./interview-intelligence-ai";

export type ResumeInterviewQuestionKind = InterviewQuestionKind;

export type ResumeInterviewQuestion = {
  id: string;
  kind: ResumeInterviewQuestionKind;
  question: string;
  whyAsked: string;
  answerGuide: string;
  evidence?: string;
  topic?: string;
  difficulty?: Exclude<InterviewDifficulty, "auto">;
  evidenceRefs?: AdaptiveInterviewQuestion["evidenceRefs"];
  competencies?: string[];
  expectedSignals?: string[];
  followUps?: string[];
  source?: "deterministic" | "ai";
};

export type InterviewAnswerDimensions = { relevance: number; structure: number; evidence: number; ownership: number; outcome: number; technicalDepth: number; clarity: number };

export type ResumeInterviewAnswer = {
  questionId: string;
  answer: string;
  score: number;
  feedback: string;
  strengths: string[];
  risks: string[];
  dimensions?: InterviewAnswerDimensions;
  missingKnowledge?: string[];
  communicationFeedback?: string;
  confidenceFeedback?: string;
  recommendedLearning?: string[];
  followUpQuestion?: string | null;
  answeredAt: string;
};

export type ResumeInterviewFinalReport = {
  readinessScore: number;
  verdict: "ready" | "promising" | "needs_practice" | "high_risk";
  summary: string;
  strengths: string[];
  risks: string[];
  nextFixes: string[];
  transcriptSummary: string;
  dimensionScores?: InterviewAnswerDimensions;
  missingKnowledge?: string[];
  communicationFeedback?: string[];
  confidenceFeedback?: string[];
  technicalGaps?: string[];
  recommendedLearning?: Array<{ type: "documentation" | "course" | "book" | "coding" | "project" | "research" | "open_source" | "hackathon"; topic: string; why: string }>;
  suggestedProjects?: string[];
  resumeImprovements?: string[];
  completedAt: string;
};

export type ResumeInterviewSessionStatus = "in_progress" | "completed";

export type ResumeInterviewSession = {
  id: string;
  checkerReportId: string | null;
  targetRole: string;
  status: ResumeInterviewSessionStatus;
  questions: ResumeInterviewQuestion[];
  answers: ResumeInterviewAnswer[];
  finalReport: ResumeInterviewFinalReport | null;
  interviewType: InterviewType;
  difficulty: Exclude<InterviewDifficulty, "auto">;
  company: string | null;
  applicationId: string | null;
  profile: InterviewProfile | null;
  readiness: InterviewReadiness | null;
  plan: InterviewPlan | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
};

export class ResumeInterviewError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ResumeInterviewError";
    this.status = status;
  }
}

export type CreateSessionInput = {
  userId: string;
  checkerReportId?: string | null;
  targetRole: string;
  resumeText: string;
  report: ResumeReport;
  applicationId?: string | null;
  company?: string | null;
  interviewType?: InterviewType;
  difficulty?: Exclude<InterviewDifficulty, "auto">;
  profile?: InterviewProfile | null;
  readiness?: InterviewReadiness | null;
  plan?: InterviewPlan | null;
  questions?: ResumeInterviewQuestion[];
  resumeId?: string | null;
  resumeVersionId?: string | null;
  resumeVariantId?: string | null;
  profileVersionId?: string | null;
  memorySnapshotId?: string | null;
  sourceFingerprint?: string | null;
};

type SessionRecord = {
  id: string;
  user_id: string;
  checker_report_id: string | null;
  target_role: string | null;
  resume_snapshot: string | null;
  report_snapshot: ResumeReport | null;
  questions: ResumeInterviewQuestion[] | null;
  answers: ResumeInterviewAnswer[] | null;
  final_report: ResumeInterviewFinalReport | null;
  status: ResumeInterviewSessionStatus | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  application_id?: string | null;
  resume_version_id?: string | null;
  resume_variant_id?: string | null;
  profile_version_id?: string | null;
  memory_snapshot_id?: string | null;
  interview_type?: InterviewType | null;
  difficulty?: Exclude<InterviewDifficulty, "auto"> | null;
  company?: string | null;
  context_snapshot?: InterviewProfile | null;
  plan?: InterviewPlan | null;
  readiness?: InterviewReadiness | null;
  source_fingerprint?: string | null;
  metadata?: Record<string, unknown> | null;
};

const SESSION_SELECT = "id, user_id, checker_report_id, target_role, resume_snapshot, report_snapshot, questions, answers, final_report, status, application_id, resume_version_id, resume_variant_id, profile_version_id, memory_snapshot_id, interview_type, difficulty, company, context_snapshot, plan, readiness, source_fingerprint, metadata, created_at, updated_at, completed_at";
const LEGACY_SESSION_SELECT = "id, user_id, checker_report_id, target_role, resume_snapshot, report_snapshot, questions, answers, final_report, status, metadata, created_at, updated_at, completed_at";

const memorySessions = new Map<string, ResumeInterviewSession & { userId: string }>();

function memoryStoreAllowed(): boolean {
  return process.env.NODE_ENV !== "production" || isLocalPlaywrightRuntime();
}

function compactText(value: string, max = 220): string {
  const cleaned = value.replace(/\s+/g, " ").trim();
  return cleaned.length > max ? `${cleaned.slice(0, max - 1).trim()}...` : cleaned;
}

function uniqueStrings(values: string[], limit: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const cleaned = compactText(value, 180);
    const key = cleaned.toLowerCase();
    if (!cleaned || seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= limit) break;
  }
  return out;
}

function reportRiskEvidence(report: ResumeReport): { evidence: string; question?: string; fix?: string }[] {
  return report.categories
    .flatMap((category) => category.checks)
    .filter((check) => check.status === "fail" || check.status === "warning")
    .flatMap((check) => [
      ...(check.items ?? []).map((item) => ({
        evidence: item.evidence ?? item.compare?.resume ?? "",
        question: item.question,
        fix: item.fix ?? check.fix,
      })),
      ...(check.evidence ?? []).map((item) => ({
        evidence: item.text,
        fix: check.fix,
      })),
    ])
    .filter((item) => item.evidence.trim().length > 0);
}

function question(
  id: string,
  kind: ResumeInterviewQuestionKind,
  text: string,
  whyAsked: string,
  answerGuide: string,
  evidence?: string,
): ResumeInterviewQuestion {
  return {
    id,
    kind,
    question: text,
    whyAsked,
    answerGuide,
    ...(evidence ? { evidence: compactText(evidence, 260) } : {}),
  };
}

type InterviewQuestionInput = {
  report: ResumeReport;
  targetRole: string;
} & ({ document: CanonicalResumeDocument; resumeText?: string } | { document?: never; resumeText: string });

export function buildResumeInterviewQuestions(input: InterviewQuestionInput): ResumeInterviewQuestion[] {
  const targetRole = normalizeTargetRole(input.targetRole) ?? "target role";
  const structured = input.document ? structureCanonicalResume(input.document) : structureResume(input.resumeText);
  const topSkills = uniqueStrings(structured.skills, 5);
  const projectEvidence = uniqueStrings(
    [
      ...structured.parsed.bullets.filter((bullet) => /\b(project|built|developed|implemented|launched|designed|optimized|integrated)\b/i.test(bullet)),
      ...structured.experience.flatMap((entry) => entry.bullets),
    ],
    4,
  );
  const risks = uniqueStrings(reportRiskEvidence(input.report).map((risk) => risk.evidence), 5);
  const explicitRiskQuestion = reportRiskEvidence(input.report).find((risk) => risk.question);
  const questions: ResumeInterviewQuestion[] = [
    question(
      "q1",
      "intro",
      `Give me a 60-second walkthrough of your background for a ${targetRole} role.`,
      "This checks whether you can frame your story around the role quickly and clearly.",
      `Use present-past-future: what you build now, the strongest proof from your resume, and why ${targetRole} is the logical next step.`,
    ),
  ];

  if (topSkills.length > 0) {
    questions.push(
      question(
        "q2",
        "technical",
        `Pick one resume project and explain how you used ${topSkills.slice(0, 3).join(", ")} in it.`,
        "Skills listed without implementation detail are the easiest place for an interviewer to probe.",
        "Name the project, describe the architecture or workflow, explain two decisions you personally made, and end with the measurable result.",
        topSkills.join(", "),
      ),
    );
  }

  if (projectEvidence.length > 0) {
    questions.push(
      question(
        "q3",
        "technical",
        "Walk me through the most technically difficult project on this resume.",
        "The interviewer is checking depth, ownership, tradeoffs, and whether the project is real.",
        "Cover the problem, your exact ownership, the hardest technical decision, the failure or constraint you handled, and the outcome.",
        projectEvidence[0],
      ),
    );
  }

  if (explicitRiskQuestion?.question) {
    questions.push(
      question(
        "q4",
        "risk",
        explicitRiskQuestion.question,
        "This comes from a weak or under-explained resume claim that a recruiter may challenge.",
        explicitRiskQuestion.fix
          ? `Answer directly, then close the gap with this resume-side fix: ${explicitRiskQuestion.fix}`
          : "Answer with the missing context: scope, tools, your part, and result.",
        explicitRiskQuestion.evidence,
      ),
    );
  } else if (risks.length > 0) {
    questions.push(
      question(
        "q4",
        "risk",
        `Your resume says: "${risks[0]}". What exactly did you own, and how would you prove the result?`,
        "This checks whether a resume claim has enough substance for a real screening call.",
        "Break the claim into situation, task, action, result. Be honest about what you owned versus what the team owned.",
        risks[0],
      ),
    );
  }

  questions.push(
    question(
      "q5",
      "behavioral",
      "Tell me about a time something you built did not work as expected.",
      "Strong candidates can explain debugging, ownership, and learning without blaming others.",
      "Use STAR. Spend most of the answer on diagnosis, fix, prevention, and what changed afterward.",
    ),
    question(
      "q6",
      "role_fit",
      `Why should a hiring team trust you for a ${targetRole} role based on this resume?`,
      "This tests role fit, confidence, and whether you can connect evidence to the target role.",
      "Pick two proof points from the resume, map each to the role, and name one gap you are actively closing.",
    ),
  );

  return questions.slice(0, 6);
}

function keywordHits(answer: string, values: string[]): number {
  const lower = answer.toLowerCase();
  return values.filter((value) => lower.includes(value.toLowerCase())).length;
}

export function scoreInterviewAnswer(
  questionToScore: ResumeInterviewQuestion,
  rawAnswer: string,
): ResumeInterviewAnswer {
  const answer = rawAnswer.replace(/\s+/g, " ").trim();
  if (answer.length < 12) {
    return {
      questionId: questionToScore.id,
      answer,
      score: 15,
      feedback: "Too short to judge. Give a concrete STAR-style answer with your exact work and result.",
      strengths: [],
      risks: ["Answer is too short for an interviewer to evaluate."],
      answeredAt: new Date().toISOString(),
    };
  }

  const words = answer.split(/\s+/).filter(Boolean).length;
  const hasMetric = /\d|%|\b(users|requests|latency|revenue|time|hours|days|team|scale|performance)\b/i.test(answer);
  const hasOwnership = /\b(i|my|owned|built|implemented|designed|led|debugged|shipped|created|optimized|integrated)\b/i.test(answer);
  const hasOutcome = /\b(result|impact|improved|reduced|increased|saved|launched|delivered|resolved|learned)\b/i.test(answer);
  const evidenceHits = questionToScore.evidence ? keywordHits(answer, questionToScore.evidence.split(/[\s,./|()-]+/).filter((word) => word.length >= 5).slice(0, 8)) : 0;
  const hasStructure = /\b(situation|task|action|result|first|then|finally|because|therefore)\b/i.test(answer);
  const technicalTerms = (answer.match(/\b(api|database|cache|queue|test|deploy|security|latency|throughput|component|service|algorithm|complexity|trade-?off|monitor|failure)\b/gi) ?? []).length;
  const lengthScore = words >= 55 ? 25 : words >= 35 ? 18 : words >= 22 ? 12 : 6;
  const score = Math.min(
    100,
    lengthScore +
      (hasMetric ? 20 : 0) +
      (hasOwnership ? 20 : 0) +
      (hasOutcome ? 18 : 0) +
      Math.min(17, evidenceHits * 4),
  );
  const strengths = [
    hasOwnership && "Shows personal ownership.",
    hasMetric && "Includes measurable proof or scale.",
    hasOutcome && "Connects action to an outcome.",
    evidenceHits > 0 && "References the resume evidence directly.",
  ].filter(Boolean) as string[];
  const risks = [
    !hasOwnership && "Ownership is not clear enough.",
    !hasMetric && "Add a metric, scale, or concrete result.",
    !hasOutcome && "Close with the impact or lesson learned.",
    words < 35 && "Answer may be too thin for a real interview.",
  ].filter(Boolean) as string[];
  const dimensions: InterviewAnswerDimensions = {
    relevance: clampScore(45 + evidenceHits * 8 + (words >= 22 ? 20 : 0)),
    structure: clampScore(35 + (hasStructure ? 35 : 0) + (words >= 35 ? 20 : 0)),
    evidence: clampScore(25 + evidenceHits * 14 + (hasMetric ? 25 : 0)),
    ownership: hasOwnership ? 80 : 30,
    outcome: hasOutcome ? 80 : 30,
    technicalDepth: clampScore(30 + technicalTerms * 10 + (questionToScore.kind === "technical" || questionToScore.kind === "project" || questionToScore.kind === "system_design" || questionToScore.kind === "coding" ? evidenceHits * 6 : 10)),
    clarity: clampScore(40 + (words >= 22 && words <= 180 ? 35 : 10) + (hasStructure ? 15 : 0)),
  };

  return {
    questionId: questionToScore.id,
    answer,
    score,
    feedback:
      score >= 78
        ? "Strong answer. Keep it concise and be ready for one technical follow-up."
        : score >= 58
          ? "Usable answer, but add sharper ownership, metrics, and a clearer result."
          : "Needs practice. Build the answer around STAR and anchor it to exact resume evidence.",
    strengths,
    risks,
    dimensions,
    missingKnowledge: questionToScore.expectedSignals?.filter((signal) => !answer.toLowerCase().includes(signal.toLowerCase())).slice(0, 5) ?? [],
    communicationFeedback: dimensions.clarity >= 70 ? "The answer is structured and easy to follow." : "Lead with a direct answer, then evidence, trade-offs, and outcome.",
    confidenceFeedback: hasOwnership ? "Ownership language is credible and direct." : "Use precise first-person ownership without overstating team work.",
    recommendedLearning: questionToScore.topic ? [questionToScore.topic] : [],
    followUpQuestion: questionToScore.followUps?.[0] ?? null,
    answeredAt: new Date().toISOString(),
  };
}

export function buildFinalInterviewReport(input: {
  targetRole: string;
  questions: ResumeInterviewQuestion[];
  answers: ResumeInterviewAnswer[];
}): ResumeInterviewFinalReport {
  const answered = input.answers.filter((answer) => answer.answer.trim());
  const average = answered.length
    ? Math.round(answered.reduce((sum, answer) => sum + answer.score, 0) / answered.length)
    : 0;
  const completion = input.questions.length ? answered.length / input.questions.length : 0;
  const readinessScore = Math.round(average * 0.85 + completion * 15);
  const verdict: ResumeInterviewFinalReport["verdict"] =
    readinessScore >= 80 ? "ready" : readinessScore >= 65 ? "promising" : readinessScore >= 45 ? "needs_practice" : "high_risk";
  const strengths = uniqueStrings(answered.flatMap((answer) => answer.strengths), 5);
  const risks = uniqueStrings(
    [
      ...answered.flatMap((answer) => answer.risks),
      ...(answered.length < input.questions.length ? ["Not all interview questions were answered."] : []),
    ],
    5,
  );
  const nextFixes = uniqueStrings(
    [
      risks.some((risk) => /metric|result|scale/i.test(risk)) && "Add numbers, scale, or concrete outcomes to your strongest stories.",
      risks.some((risk) => /ownership/i.test(risk)) && "Make your exact ownership clear: what you personally decided, built, or fixed.",
      risks.some((risk) => /thin|short/i.test(risk)) && "Expand short answers into situation, task, action, and result.",
      "Practice the two lowest-scoring answers out loud until they fit under two minutes.",
    ].filter(Boolean) as string[],
    4,
  );
  const role = normalizeTargetRole(input.targetRole) ?? "the target role";
  const dimensionScores = averageDimensions(answered.map((answer) => answer.dimensions).filter((item): item is InterviewAnswerDimensions => Boolean(item)));
  const missingKnowledge = uniqueStrings(answered.flatMap((answer) => answer.missingKnowledge ?? []), 8);
  const technicalGaps = uniqueStrings(answered.filter((answer) => answer.dimensions && answer.dimensions.technicalDepth < 55).flatMap((answer) => answer.recommendedLearning ?? []), 8);
  const recommendedTopics = uniqueStrings([...missingKnowledge, ...technicalGaps], 8);

  return {
    readinessScore,
    verdict,
    summary:
      verdict === "ready"
        ? `Ready for a ${role} screening call with only light polishing.`
        : verdict === "promising"
          ? `Promising for ${role}, but tighten the weaker stories before interviews.`
          : verdict === "needs_practice"
            ? `Needs more practice before a ${role} interview; the resume proof is not landing clearly yet.`
            : `High risk for ${role} interviews until answers include ownership, proof, and outcomes.`,
    strengths,
    risks,
    nextFixes,
    transcriptSummary: answered
      .map((answer, index) => `Q${index + 1}: ${answer.score}/100 - ${compactText(answer.feedback, 120)}`)
      .join("\n"),
    dimensionScores,
    missingKnowledge,
    communicationFeedback: uniqueStrings(answered.map((answer) => answer.communicationFeedback ?? ""), 5),
    confidenceFeedback: uniqueStrings(answered.map((answer) => answer.confidenceFeedback ?? ""), 5),
    technicalGaps,
    recommendedLearning: recommendedTopics.map((topic) => ({ type: "documentation" as const, topic, why: `This topic was missing or weak in an interview answer for ${role}.` })),
    suggestedProjects: technicalGaps.slice(0, 3).map((topic) => `Build a small ${topic} project with tests, deployment notes, and measurable constraints.`),
    resumeImprovements: risks.filter((risk) => /metric|ownership|result|evidence/i.test(risk)).slice(0, 4),
    completedAt: new Date().toISOString(),
  };
}

function toSession(row: SessionRecord): ResumeInterviewSession {
  const metadata = row.metadata ?? {};
  return {
    id: row.id,
    checkerReportId: row.checker_report_id,
    targetRole: row.target_role || "Target role",
    status: row.status ?? "in_progress",
    questions: row.questions ?? [],
    answers: row.answers ?? [],
    finalReport: row.final_report ?? null,
    interviewType: row.interview_type ?? readInterviewMetadata<InterviewType>(metadata, "interviewType") ?? "resume",
    difficulty: row.difficulty ?? readInterviewMetadata<Exclude<InterviewDifficulty, "auto">>(metadata, "difficulty") ?? "intermediate",
    company: row.company ?? readInterviewMetadata<string>(metadata, "company") ?? null,
    applicationId: row.application_id ?? readInterviewMetadata<string>(metadata, "applicationId") ?? null,
    profile: row.context_snapshot ?? readInterviewMetadata<InterviewProfile>(metadata, "profile") ?? null,
    readiness: row.readiness ?? readInterviewMetadata<InterviewReadiness>(metadata, "readiness") ?? null,
    plan: row.plan ?? readInterviewMetadata<InterviewPlan>(metadata, "plan") ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at,
  };
}

export async function createResumeInterviewSession(input: CreateSessionInput): Promise<ResumeInterviewSession> {
  const targetRole = normalizeTargetRole(input.targetRole);
  if (!targetRole) throw new ResumeInterviewError("Target role is required.", 400);
  if (input.resumeText.trim().length < 80) throw new ResumeInterviewError("Resume text is too short for interview simulation.", 400);

  const now = new Date().toISOString();
  const document = buildCanonicalResumeDocument(input.resumeText, { source: "builder" }).document;
  const questions = input.questions ?? buildResumeInterviewQuestions({
    document,
    report: input.report,
    targetRole,
  });
  const interviewType = input.interviewType ?? "resume";
  const difficulty = input.difficulty ?? "intermediate";
  const metadata = {
    interviewType,
    difficulty,
    company: input.company ?? null,
    applicationId: input.applicationId ?? null,
    profile: input.profile ?? null,
    readiness: input.readiness ?? null,
    plan: input.plan ?? null,
    sourceFingerprint: input.sourceFingerprint ?? null,
  };
  const supabase = getSupabaseAdmin();

  if (!supabase) {
    if (!memoryStoreAllowed()) throw new ResumeInterviewError("Interview session storage is unavailable.", 503);
    const id = randomUUID();
    const session: ResumeInterviewSession & { userId: string } = {
      id,
      userId: input.userId,
      checkerReportId: input.checkerReportId ?? null,
      targetRole,
      status: "in_progress",
      questions,
      answers: [],
      finalReport: null,
      interviewType,
      difficulty,
      company: input.company ?? null,
      applicationId: input.applicationId ?? null,
      profile: input.profile ?? null,
      readiness: input.readiness ?? null,
      plan: input.plan ?? null,
      createdAt: now,
      updatedAt: now,
      completedAt: null,
    };
    memorySessions.set(id, session);
    return session;
  }

  const expanded = await supabase
    .from("resume_interview_sessions")
    .insert({
      user_id: input.userId,
      checker_report_id: input.checkerReportId ?? null,
      target_role: targetRole,
      resume_snapshot: input.resumeText,
      report_snapshot: input.report,
      questions,
      answers: [],
      status: "in_progress",
      application_id: input.applicationId ?? null,
      resume_version_id: input.resumeVersionId ?? null,
      resume_variant_id: input.resumeVariantId ?? null,
      profile_version_id: input.profileVersionId ?? null,
      memory_snapshot_id: input.memorySnapshotId ?? null,
      interview_type: interviewType,
      difficulty,
      company: input.company ?? null,
      context_snapshot: input.profile ?? {},
      plan: input.plan ?? {},
      readiness: input.readiness ?? {},
      source_fingerprint: input.sourceFingerprint ?? null,
      metadata,
    })
    .select(SESSION_SELECT)
    .single();
  if (!expanded.error && expanded.data) return toSession(expanded.data as SessionRecord);
  if (!isMissingSchemaError(expanded.error)) {
    throw new ResumeInterviewError("Interview session storage is not ready. Apply the interview migration.", 503);
  }
  const legacy = await supabase.from("resume_interview_sessions").insert({ user_id: input.userId, checker_report_id: input.checkerReportId ?? null, target_role: targetRole, resume_snapshot: input.resumeText, report_snapshot: input.report, questions, answers: [], status: "in_progress", metadata }).select(LEGACY_SESSION_SELECT).single();
  if (legacy.error || !legacy.data) throw new ResumeInterviewError("Interview session storage is not ready. Apply the interview migration.", 503);
  return toSession(legacy.data as SessionRecord);
}

export async function getResumeInterviewSession(
  userId: string,
  sessionId: string,
): Promise<ResumeInterviewSession | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    if (!memoryStoreAllowed()) throw new ResumeInterviewError("Interview session storage is unavailable.", 503);
    const session = memorySessions.get(sessionId);
    return session?.userId === userId ? session : null;
  }
  let { data, error } = await supabase
    .from("resume_interview_sessions")
    .select(SESSION_SELECT)
    .eq("id", sessionId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error && isMissingSchemaError(error)) {
    ({ data, error } = await supabase.from("resume_interview_sessions").select(LEGACY_SESSION_SELECT).eq("id", sessionId).eq("user_id", userId).maybeSingle());
  }
  if (error) throw new ResumeInterviewError("Could not load interview session.", 503);
  return data ? toSession(data as SessionRecord) : null;
}

export async function answerResumeInterviewQuestion(input: {
  userId: string;
  sessionId: string;
  questionId: string;
  answer: string;
}): Promise<ResumeInterviewSession> {
  const session = await getResumeInterviewSession(input.userId, input.sessionId);
  if (!session) throw new ResumeInterviewError("Interview session not found.", 404);
  if (session.status === "completed") throw new ResumeInterviewError("This interview session is already completed.", 409);
  const questionToAnswer = session.questions.find((item) => item.id === input.questionId);
  if (!questionToAnswer) throw new ResumeInterviewError("Question not found in this session.", 400);
  if (input.answer.trim().length < 12) throw new ResumeInterviewError("Answer is too short.", 400);

  const scored = await refineInterviewAnswerFeedback(input.userId, questionToAnswer, scoreInterviewAnswer(questionToAnswer, input.answer));
  const answers = [
    ...session.answers.filter((item) => item.questionId !== input.questionId),
    scored,
  ].sort((a, b) => session.questions.findIndex((q) => q.id === a.questionId) - session.questions.findIndex((q) => q.id === b.questionId));
  const updatedAt = new Date().toISOString();
  const supabase = getSupabaseAdmin();

  if (!supabase) {
    if (!memoryStoreAllowed()) throw new ResumeInterviewError("Interview session storage is unavailable.", 503);
    const existing = memorySessions.get(session.id);
    if (!existing) throw new ResumeInterviewError("Interview session not found.", 404);
    const updated = { ...existing, answers, updatedAt };
    memorySessions.set(session.id, updated);
    return updated;
  }

  const attempt = await supabase.rpc("record_interview_answer_attempt", {
    p_user_id: input.userId,
    p_session_id: session.id,
    p_question_id: input.questionId,
    p_interview_type: session.interviewType,
    p_topic: questionToAnswer.topic ?? questionToAnswer.kind,
    p_answer_text: scored.answer,
    p_evaluation_json: scored,
    p_score: scored.score,
    p_answers: answers,
    p_updated_at: updatedAt,
  });
  if (!attempt.error) {
    const updated = await getResumeInterviewSession(input.userId, session.id);
    if (updated) return updated;
  } else if (!isMissingSchemaError(attempt.error)) throw new ResumeInterviewError("Could not save interview answer.", 503);

  const { data, error } = await supabase
    .from("resume_interview_sessions")
    .update({ answers, updated_at: updatedAt })
    .eq("id", session.id)
    .eq("user_id", input.userId)
    .select(LEGACY_SESSION_SELECT)
    .single();
  if (error) throw new ResumeInterviewError("Could not save interview answer.", 503);
  return toSession(data as SessionRecord);
}

export async function finishResumeInterviewSession(userId: string, sessionId: string): Promise<ResumeInterviewSession> {
  const session = await getResumeInterviewSession(userId, sessionId);
  if (!session) throw new ResumeInterviewError("Interview session not found.", 404);
  if (session.status === "completed" && session.finalReport) return session;
  const finalReport = buildFinalInterviewReport({
    targetRole: session.targetRole,
    questions: session.questions,
    answers: session.answers,
  });
  const updatedAt = new Date().toISOString();
  const supabase = getSupabaseAdmin();

  if (!supabase) {
    if (!memoryStoreAllowed()) throw new ResumeInterviewError("Interview session storage is unavailable.", 503);
    const existing = memorySessions.get(session.id);
    if (!existing) throw new ResumeInterviewError("Interview session not found.", 404);
    const updated = {
      ...existing,
      status: "completed" as const,
      finalReport,
      updatedAt,
      completedAt: finalReport.completedAt,
    };
    memorySessions.set(session.id, updated);
    return updated;
  }

  const metrics = {
    readinessScore: finalReport.readinessScore,
    verdict: finalReport.verdict,
    answered: session.answers.length,
    total: session.questions.length,
    interviewType: session.interviewType,
    dimensionScores: finalReport.dimensionScores ?? null,
  };
  const completed = await supabase.rpc("complete_interview_session", { p_user_id: userId, p_session_id: session.id, p_final_report: finalReport, p_metrics: metrics, p_completed_at: finalReport.completedAt });
  if (!completed.error) {
    const updated = await getResumeInterviewSession(userId, session.id);
    if (updated) return updated;
  } else if (!isMissingSchemaError(completed.error)) throw new ResumeInterviewError("Could not finish interview session.", 503);

  const { data, error } = await supabase
    .from("resume_interview_sessions")
    .update({
      final_report: finalReport,
      status: "completed",
      updated_at: updatedAt,
      completed_at: finalReport.completedAt,
    })
    .eq("id", session.id)
    .eq("user_id", userId)
    .select(LEGACY_SESSION_SELECT)
    .single();
  if (error) throw new ResumeInterviewError("Could not finish interview session.", 503);
  return toSession(data as SessionRecord);
}

export async function listResumeInterviewSessions(userId: string, limit = 30): Promise<ResumeInterviewSession[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return memoryStoreAllowed() ? [...memorySessions.values()].filter((item) => item.userId === userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit) : [];
  const expanded = await supabase.from("resume_interview_sessions").select(SESSION_SELECT).eq("user_id", userId).order("created_at", { ascending: false }).limit(Math.max(1, Math.min(limit, 100)));
  let data: unknown[] | null = expanded.data; let error = expanded.error;
  if (error && isMissingSchemaError(error)) { const legacy = await supabase.from("resume_interview_sessions").select(LEGACY_SESSION_SELECT).eq("user_id", userId).order("created_at", { ascending: false }).limit(Math.max(1, Math.min(limit, 100))); data = legacy.data; error = legacy.error; }
  if (error) throw new ResumeInterviewError("Could not load interview history.", 503);
  return (data ?? []).map((row) => toSession(row as SessionRecord));
}

export async function listInterviewAnswerAttempts(userId: string, sessionId?: string | null): Promise<Array<{ sessionId: string; questionId: string; topic: string; score: number; attempt: number; createdAt: string }>> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return [];
  let query = supabase.from("interview_answer_attempts").select("session_id, question_id, topic, score, attempt_number, created_at").eq("user_id", userId);
  if (sessionId) query = query.eq("session_id", sessionId);
  const { data, error } = await query.order("created_at", { ascending: false }).limit(500);
  if (error) return [];
  return (data ?? []).map((row) => ({ sessionId: String(row.session_id), questionId: String(row.question_id), topic: String(row.topic), score: Number(row.score), attempt: Number(row.attempt_number), createdAt: String(row.created_at) }));
}

function readInterviewMetadata<T>(metadata: Record<string, unknown>, key: string): T | null { return metadata[key] == null ? null : metadata[key] as T; }
function clampScore(value: number): number { return Math.max(0, Math.min(100, Math.round(Number.isFinite(value) ? value : 0))); }
function averageDimensions(values: InterviewAnswerDimensions[]): InterviewAnswerDimensions { const keys = ["relevance", "structure", "evidence", "ownership", "outcome", "technicalDepth", "clarity"] as const; return Object.fromEntries(keys.map((key) => [key, values.length ? Math.round(values.reduce((sum, item) => sum + item[key], 0) / values.length) : 0])) as InterviewAnswerDimensions; }
