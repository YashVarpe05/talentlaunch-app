import { createHash } from "node:crypto";
import type { CareerMemory } from "./career-memory";
import { INTERVIEW_TYPES, type InterviewDifficulty, type InterviewQuestionKind, type InterviewType } from "./interview-contract";
import type { UnifiedCareerProfile, VerificationStatus } from "./profile-sync";
import type { CanonicalResumeDocument } from "./resume-foundation";

export { INTERVIEW_TYPES } from "./interview-contract";
export type { InterviewDifficulty, InterviewQuestionKind, InterviewType } from "./interview-contract";

export const INTERVIEW_INTELLIGENCE_SCHEMA_VERSION = "1.0";
export const INTERVIEW_INTELLIGENCE_ENGINE_VERSION = "1.0.0";

export type InterviewEvidenceReference = { source: "resume" | "github" | "linkedin" | "portfolio" | "applications" | "career_memory"; label: string; confidence: number };
export type InterviewProfile = {
  schemaVersion: typeof INTERVIEW_INTELLIGENCE_SCHEMA_VERSION;
  sourceFingerprint: string;
  targetRole: string;
  company: string | null;
  applicationId: string | null;
  resume: { resumeId: string; versionId: string; variantId: string | null };
  skills: Array<{ name: string; confidence: number; status: VerificationStatus; sources: string[] }>;
  projects: Array<{ name: string; technologies: string[]; confidence: number; sources: string[] }>;
  experience: Array<{ role: string | null; organization: string | null; date: string | null; confidence: number }>;
  targetKeywords: string[];
  evidenceGaps: string[];
  sourceAvailability: { resume: true; github: boolean; linkedin: boolean; portfolio: boolean; applications: boolean; careerMemory: boolean };
};

export type InterviewReadinessDimension = {
  id: "resume" | "technical" | "behavioral" | "project" | "communication" | "system_design";
  label: string;
  score: number;
  what: string;
  why: string;
  how: string;
  evidence: string[];
};

export type InterviewReadiness = { overallScore: number; confidence: number; dimensions: InterviewReadinessDimension[]; strongestArea: string; priorityArea: string };
export type InterviewPlan = {
  interviewType: InterviewType;
  difficulty: Exclude<InterviewDifficulty, "auto">;
  questionCount: number;
  estimatedMinutes: number;
  distribution: Array<{ kind: InterviewQuestionKind; count: number }>;
  preparationTopics: string[];
  companyResearchChecklist: string[];
  roleExpectations: string[];
};

export type AdaptiveInterviewQuestion = {
  id: string;
  kind: InterviewQuestionKind;
  topic: string;
  difficulty: Exclude<InterviewDifficulty, "auto">;
  question: string;
  whyAsked: string;
  answerGuide: string;
  evidence?: string;
  evidenceRefs: InterviewEvidenceReference[];
  competencies: string[];
  expectedSignals: string[];
  followUps: string[];
  source: "deterministic" | "ai";
};

export type InterviewIntelligenceInput = {
  document: CanonicalResumeDocument;
  profile: UnifiedCareerProfile;
  memory: CareerMemory | null;
  resumeId: string;
  resumeVersionId: string;
  resumeVariantId: string | null;
  targetRole: string;
  company?: string | null;
  applicationId?: string | null;
  jobDescription?: string | null;
  interviewType: InterviewType;
  difficulty?: InterviewDifficulty;
  customFocus?: string | null;
  questionCount?: number;
  previousQuestions?: string[];
  previousScores?: Array<{ kind: string; score: number }>;
};

export function buildInterviewIntelligence(input: InterviewIntelligenceInput): { profile: InterviewProfile; readiness: InterviewReadiness; plan: InterviewPlan; questions: AdaptiveInterviewQuestion[] } {
  const profile = buildInterviewProfile(input);
  const readiness = calculateInterviewReadiness(profile, input.document, input.previousScores ?? []);
  const plan = buildInterviewPlan({ profile, readiness, interviewType: input.interviewType, difficulty: input.difficulty ?? "auto", questionCount: input.questionCount, customFocus: input.customFocus ?? null });
  const questions = buildAdaptiveInterviewQuestions({ profile, plan, previousQuestions: input.previousQuestions ?? [], customFocus: input.customFocus ?? null });
  return { profile, readiness, plan, questions };
}

export function buildInterviewProfile(input: InterviewIntelligenceInput): InterviewProfile {
  const targetKeywords = extractKeywords(input.jobDescription ?? "", 24);
  const memorySkills = new Map((input.memory?.skillEvolution ?? []).map((item) => [normalize(item.skill), item]));
  const skills = input.profile.skills.slice(0, 60).map((skill) => {
    const remembered = memorySkills.get(normalize(skill.name));
    return { name: skill.name, confidence: remembered?.confidence ?? skill.confidence, status: remembered?.status ?? skill.status, sources: remembered?.sources ?? skill.sources };
  });
  const memoryProjects = new Map((input.memory?.projectEvolution ?? []).map((item) => [normalize(item.project), item]));
  const projects = input.profile.projects.slice(0, 40).map((project) => {
    const remembered = memoryProjects.get(normalize(project.name));
    return { name: project.name, technologies: remembered?.technologies.length ? remembered.technologies : project.technologies, confidence: remembered?.confidence ?? verificationConfidence(project.status), sources: remembered?.sources ?? unique(project.evidence.map((item) => item.source)) };
  });
  const sourceFingerprint = hash(JSON.stringify({ profile: input.profile.sourceFingerprint, memory: input.memory?.sourceFingerprint ?? null, resumeVersionId: input.resumeVersionId, resumeVariantId: input.resumeVariantId, role: input.targetRole, company: input.company ?? null, applicationId: input.applicationId ?? null, job: targetKeywords }));
  return {
    schemaVersion: INTERVIEW_INTELLIGENCE_SCHEMA_VERSION,
    sourceFingerprint,
    targetRole: clean(input.targetRole, 120) || "Target role",
    company: clean(input.company, 120),
    applicationId: input.applicationId ?? null,
    resume: { resumeId: input.resumeId, versionId: input.resumeVersionId, variantId: input.resumeVariantId },
    skills,
    projects,
    experience: input.profile.experiences.slice(0, 30).map((item) => ({ role: item.role, organization: item.organization, date: item.dateRange?.display ?? null, confidence: verificationConfidence(item.status) })),
    targetKeywords,
    evidenceGaps: input.profile.evidenceGraph.claims.filter((claim) => claim.status === "needs_evidence").map((claim) => claim.claim).slice(0, 20),
    sourceAvailability: {
      resume: true,
      github: Boolean(input.profile.sourceFreshness.github),
      linkedin: Boolean(input.profile.sourceFreshness.linkedin),
      portfolio: input.profile.portfolio.analyzed,
      applications: Boolean(input.applicationId || input.profile.applications.total),
      careerMemory: Boolean(input.memory),
    },
  };
}

export function calculateInterviewReadiness(profile: InterviewProfile, document: CanonicalResumeDocument, previousScores: Array<{ kind: string; score: number }>): InterviewReadiness {
  const verifiedSkills = profile.skills.filter((item) => item.status === "verified" || item.status === "partially_verified");
  const targetMatches = profile.targetKeywords.length ? profile.targetKeywords.filter((keyword) => profile.skills.some((skill) => includesLoose(skill.name, keyword))).length : verifiedSkills.length;
  const priorAverage = previousScores.length ? average(previousScores.map((item) => item.score)) : null;
  const behavioralPrior = averageOrNull(previousScores.filter((item) => item.kind === "behavioral" || item.kind === "hr" || item.kind === "managerial").map((item) => item.score));
  const technical = clamp(verifiedSkills.length * 5 + percent(targetMatches, Math.max(profile.targetKeywords.length, 8)) * 0.45 + average(verifiedSkills.slice(0, 12).map((item) => item.confidence)) * 0.35);
  const project = clamp(profile.projects.length * 10 + average(profile.projects.slice(0, 8).map((item) => item.confidence)) * 0.65);
  const resume = clamp(45 + (document.summary?.text ? 10 : 0) + Math.min(20, profile.experience.length * 5) + Math.min(20, profile.projects.length * 5) - Math.min(25, profile.evidenceGaps.length * 3));
  const behavioral = clamp((behavioralPrior ?? 48) + Math.min(30, profile.experience.length * 7));
  const communication = clamp(priorAverage ?? (document.summary?.text ? 62 : 45));
  const architectureSignals = profile.skills.filter((item) => /architecture|system design|aws|azure|gcp|cloud|docker|kubernetes|redis|postgres|sql|api|microservice|queue/i.test(item.name));
  const systemDesign = clamp(30 + architectureSignals.length * 7 + profile.projects.filter((item) => item.technologies.length >= 3).length * 8);
  const dimensions: InterviewReadinessDimension[] = [
    dimension("resume", "Resume readiness", resume, "How clearly the resume supports interview claims.", "Interviewers probe every visible claim.", "Strengthen unsupported claims and measurable outcomes.", [`${profile.experience.length} experience entries`, `${profile.evidenceGaps.length} evidence gaps`]),
    dimension("technical", "Technical readiness", technical, "Verified role-relevant technical evidence.", "Keywords without implementation depth fail technical follow-ups.", "Practice design decisions, debugging, and trade-offs for the strongest skills.", [`${verifiedSkills.length} supported skills`, `${targetMatches} target-keyword matches`]),
    dimension("behavioral", "Behavioral readiness", behavioral, "Coverage of ownership, teamwork, conflict, and learning stories.", "Behavioral rounds test judgment as much as delivery.", "Prepare concise STAR stories from real experience.", [`${profile.experience.length} experience sources`, behavioralPrior == null ? "No prior behavioral practice" : `${behavioralPrior}% prior behavioral average`]),
    dimension("project", "Project readiness", project, "Depth and independent evidence behind projects.", "Project rounds expose inflated or shallow claims quickly.", "Rehearse architecture, trade-offs, failures, tests, security, and deployment.", [`${profile.projects.length} evidence-backed projects`]),
    dimension("communication", "Communication readiness", communication, "Clarity, structure, specificity, and confidence in prior answers.", "Strong knowledge can still fail when answers are unstructured.", "Use direct answers followed by evidence and impact.", [priorAverage == null ? "No prior answer history" : `${priorAverage}% previous answer average`]),
    dimension("system_design", "System design readiness", systemDesign, "Evidence of architecture, data, scale, reliability, and operations thinking.", "Senior and backend-oriented interviews test trade-offs under constraints.", "Practice one system from requirements through failure modes and observability.", architectureSignals.slice(0, 8).map((item) => item.name)),
  ];
  const overallScore = clamp(resume * 0.18 + technical * 0.24 + behavioral * 0.15 + project * 0.18 + communication * 0.15 + systemDesign * 0.1);
  const ordered = [...dimensions].sort((left, right) => right.score - left.score);
  return { overallScore, confidence: clamp(45 + Math.min(25, profile.skills.length * 2) + Math.min(20, profile.projects.length * 5) + (priorAverage == null ? 0 : 10)), dimensions, strongestArea: ordered[0].label, priorityArea: ordered.at(-1)!.label };
}

export function buildInterviewPlan(input: { profile: InterviewProfile; readiness: InterviewReadiness; interviewType: InterviewType; difficulty: InterviewDifficulty; questionCount?: number; customFocus: string | null }): InterviewPlan {
  const difficulty = input.difficulty === "auto" ? autoDifficulty(input.readiness.overallScore) : input.difficulty;
  const questionCount = Math.max(5, Math.min(12, Math.trunc(input.questionCount ?? 8)));
  const primaryKind = kindForType(input.interviewType);
  const distribution = distribute(primaryKind, questionCount);
  const missing = input.profile.targetKeywords.filter((keyword) => !input.profile.skills.some((skill) => includesLoose(skill.name, keyword))).slice(0, 6);
  const preparationTopics = unique([
    ...input.profile.skills.slice(0, 8).map((item) => item.name),
    ...input.profile.projects.slice(0, 4).flatMap((item) => item.technologies.slice(0, 3)),
    ...missing,
    ...(input.customFocus ? [input.customFocus] : []),
  ]).slice(0, 12);
  return {
    interviewType: input.interviewType,
    difficulty,
    questionCount,
    estimatedMinutes: questionCount * 4,
    distribution,
    preparationTopics,
    companyResearchChecklist: input.profile.company ? [`Understand ${input.profile.company}'s product and customers.`, "Review recent engineering or product announcements.", "Prepare why this company and why this role.", "Prepare two questions about team goals and delivery." ] : [],
    roleExpectations: [`Explain evidence for ${input.profile.targetRole} skills.`, "Show clear personal ownership.", "Discuss trade-offs instead of only implementation steps.", "Use measurable outcomes where they are known."],
  };
}

export function buildAdaptiveInterviewQuestions(input: { profile: InterviewProfile; plan: InterviewPlan; previousQuestions: string[]; customFocus: string | null }): AdaptiveInterviewQuestion[] {
  const { profile, plan } = input;
  const candidates: AdaptiveInterviewQuestion[] = [];
  const add = (kind: InterviewQuestionKind, topic: string, text: string, why: string, guide: string, evidenceRefs: InterviewEvidenceReference[] = [], expectedSignals: string[] = [], followUps: string[] = []) => {
    candidates.push({ id: `iq_${hash(`${kind}:${topic}:${text}`).slice(0, 12)}`, kind, topic, difficulty: plan.difficulty, question: text, whyAsked: why, answerGuide: guide, evidence: evidenceRefs[0]?.label, evidenceRefs, competencies: competencies(kind), expectedSignals, followUps, source: "deterministic" });
  };
  add("intro", "career narrative", `Give me a 60-second walkthrough of your background for a ${profile.targetRole} role.`, "Tests relevance, structure, and confidence.", "Use present-past-future and support the story with two verified proof points.", [], ["clear structure", "role relevance", "specific evidence"]);
  if (profile.company) add("company", "company fit", `Why ${profile.company}, and why this ${profile.targetRole} role now?`, "Tests whether the application is intentional and researched.", "Connect verified strengths to the role, then cite one genuinely researched company detail.", [{ source: "applications", label: `${profile.targetRole} at ${profile.company}`, confidence: 100 }], ["company research", "role motivation", "honest fit"]);
  for (const project of profile.projects.slice(0, 8)) {
    const evidence = [{ source: project.sources.includes("github") ? "github" as const : project.sources.includes("portfolio") ? "portfolio" as const : "resume" as const, label: project.name, confidence: project.confidence }];
    add("project", project.name, `Explain the architecture of ${project.name} and the most important design decision you personally made.`, "Tests whether the project is real and whether you understand its structure.", "Cover requirements, components, data flow, your decision, alternatives, and outcome.", evidence, ["architecture", "ownership", "trade-offs"], ["What would you redesign at ten times the traffic?", "Which failure mode worried you most?"]);
    add("technical", `${project.name} trade-offs`, `What trade-off did you make in ${project.name}, and what evidence would make you revisit it?`, "Tests engineering judgment beyond happy-path implementation.", "Name the constraint, options considered, decision, consequence, and revisit signal.", evidence, ["constraints", "alternatives", "measurement"]);
    add("technical", `${project.name} reliability`, `How did you test, secure, deploy, and monitor ${project.name}?`, "Tests production depth across the delivery lifecycle.", "Separate what exists from what you would add next; do not claim tooling you did not use.", evidence, ["testing", "security", "deployment", "observability"]);
  }
  for (const skill of profile.skills.slice(0, 12)) {
    const source = skill.sources.includes("github") ? "github" as const : skill.sources.includes("linkedin") ? "linkedin" as const : "resume" as const;
    const evidence = [{ source, label: `${skill.name} (${skill.sources.join(" + ")})`, confidence: skill.confidence }];
    add("technical", skill.name, `Walk me through a real implementation where you used ${skill.name}. What failed, and how did you debug it?`, "Tests hands-on depth rather than keyword familiarity.", "Use one real example, explain the failure signal, diagnosis, fix, and prevention.", evidence, ["implementation depth", "debugging", "prevention"]);
  }
  const systemProject = profile.projects[0];
  add("system_design", "scalable service", `Design a production system relevant to a ${profile.targetRole}. Start with requirements and expected scale.`, "Tests structured architecture reasoning under ambiguity.", "Clarify requirements, estimate scale, define APIs/data, design components, then cover failures, security, observability, and trade-offs.", systemProject ? [{ source: "career_memory", label: systemProject.name, confidence: systemProject.confidence }] : [], ["requirements", "scale", "data model", "reliability", "security"]);
  add("coding", "problem solving", "Describe how you would solve a coding problem before writing code, then explain complexity and test cases.", "Tests problem decomposition and communication during coding rounds.", "Clarify inputs, state examples, explain the algorithm, give complexity, and cover edge cases.", [], ["clarification", "algorithm", "complexity", "tests"]);
  for (const [topic, text] of [
    ["ownership", "Tell me about a time you took ownership beyond your assigned task."],
    ["failure", "Tell me about a failure or production issue. What did you change afterward?"],
    ["conflict", "Tell me about a technical disagreement. How did the team reach a decision?"],
    ["communication", "Explain a complex technical decision to a non-technical stakeholder."],
    ["growth", "What important skill gap are you actively closing, and how are you measuring progress?"],
  ] as const) add("behavioral", topic, text, "Tests judgment, ownership, collaboration, and learning.", "Use STAR with a specific situation, your actions, the result, and what changed afterward.", [], ["specific situation", "personal action", "result", "reflection"]);
  add("hr", "career fit", `What are you looking for in your next ${profile.targetRole} opportunity?`, "Tests expectations, self-awareness, and alignment.", "Be specific about work, growth, and environment without criticizing prior teams.", [], ["clear expectations", "positive framing", "role alignment"]);
  add("managerial", "prioritization", "You have two urgent deliverables and a production issue. How do you prioritize and communicate?", "Tests prioritization, risk management, and stakeholder communication.", "Clarify impact, stabilize risk, communicate trade-offs, assign owners, and revisit the plan.", [], ["impact", "risk", "communication", "follow-through"]);
  if (input.customFocus) add("technical", input.customFocus, `Walk me through your practical depth in ${input.customFocus}.`, "Tests the custom focus selected for this interview.", "Use real evidence, acknowledge limits, and explain one difficult decision.", [], ["real evidence", "depth", "honesty"]);
  for (const gap of profile.evidenceGaps.slice(0, 6)) add("risk", gap, `Your profile mentions ${gap}, but supporting evidence is limited. What is your actual level and how can you prove it?`, "Tests honesty and avoids unsupported claims.", "State your real exposure, one concrete example, the limit, and the next evidence you will create.", [{ source: "career_memory", label: `${gap}: needs evidence`, confidence: 35 }], ["honesty", "specific exposure", "evidence plan"]);

  const previous = new Set(input.previousQuestions.map(normalizeQuestion));
  const prioritized = prioritize(candidates, plan.interviewType);
  const selected: AdaptiveInterviewQuestion[] = [];
  const selectedIds = new Set<string>();
  const topicCounts = new Map<string, number>();
  const take = (candidate: AdaptiveInterviewQuestion) => {
    if (selected.length >= plan.questionCount) return false;
    if (previous.has(normalizeQuestion(candidate.question))) return false;
    const count = topicCounts.get(candidate.topic) ?? 0;
    if (count >= 2 || selectedIds.has(candidate.id)) return false;
    selected.push(candidate); selectedIds.add(candidate.id); topicCounts.set(candidate.topic, count + 1);
    return true;
  };
  for (const allocation of plan.distribution) {
    let count = 0;
    for (const candidate of prioritized) {
      if (candidate.kind !== allocation.kind || !take(candidate)) continue;
      if (++count >= allocation.count) break;
    }
  }
  for (const candidate of prioritized) {
    if (selected.length >= plan.questionCount) break;
    take(candidate);
  }
  return selected;
}

export function parseInterviewType(value: unknown): InterviewType | null { return typeof value === "string" && (INTERVIEW_TYPES as readonly string[]).includes(value) ? value as InterviewType : null; }
export function parseInterviewDifficulty(value: unknown): InterviewDifficulty | null { return typeof value === "string" && ["auto", "foundation", "intermediate", "advanced"].includes(value) ? value as InterviewDifficulty : null; }

function prioritize(values: AdaptiveInterviewQuestion[], type: InterviewType): AdaptiveInterviewQuestion[] {
  const primary = kindForType(type);
  const order: InterviewQuestionKind[] = [primary, "project", "technical", "behavioral", "role_fit", "risk", "company", "intro", "hr", "managerial", "coding", "system_design"];
  return [...values].sort((left, right) => order.indexOf(left.kind) - order.indexOf(right.kind));
}
function kindForType(type: InterviewType): InterviewQuestionKind {
  if (type === "behavioral") return "behavioral";
  if (type === "hr") return "hr";
  if (type === "managerial" || type === "product_management") return "managerial";
  if (type === "system_design" || type === "cloud" || type === "devops") return "system_design";
  if (type === "coding") return "coding";
  if (type === "portfolio" || type === "github_project") return "project";
  if (type === "company") return "company";
  if (type === "resume") return "risk";
  return "technical";
}
function distribute(primary: InterviewQuestionKind, count: number): Array<{ kind: InterviewQuestionKind; count: number }> { const primaryCount = Math.max(2, Math.ceil(count * 0.5)); const behavioral = Math.max(1, Math.floor(count * 0.2)); const values: Array<{ kind: InterviewQuestionKind; count: number }> = [{ kind: primary, count: primaryCount }, { kind: "project", count: Math.max(1, count - primaryCount - behavioral - 1) }, { kind: "behavioral", count: behavioral }, { kind: "role_fit", count: 1 }]; return values.filter((item, index, all) => all.findIndex((other) => other.kind === item.kind) === index); }
function competencies(kind: InterviewQuestionKind): string[] { if (kind === "behavioral") return ["STAR", "ownership", "reflection"]; if (kind === "system_design") return ["requirements", "trade-offs", "reliability"]; if (kind === "coding") return ["problem solving", "complexity", "testing"]; if (kind === "project") return ["ownership", "architecture", "delivery"]; if (kind === "hr" || kind === "role_fit" || kind === "company") return ["motivation", "alignment", "communication"]; return ["technical depth", "debugging", "trade-offs"]; }
function autoDifficulty(score: number): Exclude<InterviewDifficulty, "auto"> { return score >= 76 ? "advanced" : score >= 52 ? "intermediate" : "foundation"; }
function dimension(id: InterviewReadinessDimension["id"], label: string, score: number, what: string, why: string, how: string, evidence: string[]): InterviewReadinessDimension { return { id, label, score: clamp(score), what, why, how, evidence: evidence.filter(Boolean).slice(0, 8) }; }
function verificationConfidence(status: VerificationStatus): number { return status === "verified" ? 92 : status === "partially_verified" ? 72 : status === "conflict" ? 35 : 45; }
function extractKeywords(value: string, limit: number): string[] { const stop = new Set(["with", "that", "this", "from", "your", "will", "have", "work", "team", "role", "using", "experience", "years", "skills", "required", "preferred", "responsibilities"]); return frequency((value.match(/[A-Za-z][A-Za-z0-9+#.]{2,30}/g) ?? []).filter((item) => !stop.has(item.toLowerCase()))).slice(0, limit); }
function frequency(values: string[]): string[] { const counts = new Map<string, { value: string; count: number }>(); for (const value of values) { const key = normalize(value); const current = counts.get(key) ?? { value, count: 0 }; current.count++; counts.set(key, current); } return [...counts.values()].sort((a, b) => b.count - a.count || a.value.localeCompare(b.value)).map((item) => item.value); }
function normalizeQuestion(value: string): string { return normalize(value).replace(/\b(the|a|an|your|you)\b/g, " ").replace(/\s+/g, " ").trim(); }
function includesLoose(left: string, right: string): boolean { const a = normalize(left); const b = normalize(right); return Boolean(a && b && (a.includes(b) || b.includes(a))); }
function clean(value: unknown, max: number): string | null { return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) || null : null; }
function normalize(value: string): string { return value.toLowerCase().replace(/[^a-z0-9+#.]+/g, " ").trim(); }
function unique<T>(values: T[]): T[] { return [...new Set(values)]; }
function average(values: number[]): number { return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : 0; }
function averageOrNull(values: number[]): number | null { return values.length ? average(values) : null; }
function percent(value: number, total: number): number { return total ? value / total * 100 : 0; }
function clamp(value: number): number { return Math.max(0, Math.min(100, Math.round(Number.isFinite(value) ? value : 0))); }
function hash(value: string): string { return createHash("sha256").update(value).digest("hex"); }
