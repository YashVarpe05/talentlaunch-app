import { createHash } from "node:crypto";
import type { Application, ApplicationEvent } from "./applications";
import type { GithubPublicScan } from "./github-public-scan";
import { isInspectableCareerProjectArtifact, normalizeCareerArtifactUrl, uniqueInspectableCareerProjectArtifacts } from "./career-skill-evidence";
import type { UnifiedCareerProfile, VerificationStatus } from "./profile-sync";
import type { CanonicalResumeDocument } from "./resume-foundation";

export const CAREER_MEMORY_SCHEMA_VERSION = "1.0";
export const CAREER_MEMORY_ENGINE_VERSION = "1.1.0";
export const CAREER_AI_CONTEXT_SCHEMA_VERSION = "1.1";

const CAREER_AI_CONTEXT_SECTION_BUDGETS = {
  identity: 400,
  goals: 600,
  verifiedSkills: 1_000,
  supportedSkills: 1_000,
  evidenceGaps: 1_200,
  projects: 900,
  applications: 1_000,
  learning: 900,
  preferences: 400,
} as const;

export type CareerMemorySource = "resume" | "github" | "linkedin" | "portfolio" | "project_library" | "applications" | "interviews" | "goals" | "learning" | "recommendations" | "system";
export type CareerGraphNodeType = "user" | "skill" | "technology" | "project" | "company" | "application" | "repository" | "portfolio_project" | "experience" | "interview" | "certification" | "goal" | "role" | "achievement";
export type CareerGraphEdgeType = "HAS_SKILL" | "HAS_PROJECT" | "HAS_EXPERIENCE" | "HAS_CERTIFICATION" | "USES_TECHNOLOGY" | "EVIDENCED_BY" | "APPLIED_TO" | "TARGETS_COMPANY" | "TARGETS_ROLE" | "REQUIRES_SKILL" | "INTERVIEW_FOR" | "SUPPORTS_GOAL" | "LEARNED";

export type CareerEvidenceReference = { source: CareerMemorySource; sourceId: string | null; label: string; observedAt: string | null };
export type CareerGraphNode = { id: string; type: CareerGraphNodeType; key: string; label: string; confidence: number; verificationStatus: VerificationStatus | "not_applicable"; metadata: Record<string, string | number | boolean | null | string[]>; evidence: CareerEvidenceReference[] };
export type CareerGraphEdge = { id: string; type: CareerGraphEdgeType; from: string; to: string; confidence: number; evidence: CareerEvidenceReference[] };
export type CareerTimelineEvent = { id: string; type: string; title: string; summary: string | null; occurredAt: string; source: CareerMemorySource; sourceId: string | null; confidence: number };
export type CareerGoal = { id: string; version: number; targetRole: string | null; targetCompany: string | null; targetIndustry: string | null; expectedSalary: { amount: number; currency: string; period: "month" | "year" } | null; preferredTechnologies: string[]; learningGoals: string[]; progress: number; status: "active" | "completed" | "archived"; createdAt: string };
export type CareerLearningRecord = { id: string; skill: string; activity: string; status: "planned" | "in_progress" | "completed"; progress: number; evidenceUrl: string | null; occurredAt: string };
export type CareerRecommendationMemory = { sourceType: string; sourceKey: string; status: "pending" | "accepted" | "rejected" | "ignored" | "completed"; effectiveness: number | null; lastDecisionAt: string | null };
export type CareerSkillEvolution = { skill: string; nodeId: string; firstSeenAt: string; lastSeenAt: string; verifiedAt: string | null; confidence: number; status: VerificationStatus; sources: CareerMemorySource[]; projects: string[]; applications: number; history: Array<{ at: string; confidence: number; status: VerificationStatus }> };
export type CareerProjectEvolution = { project: string; nodeId: string; firstSeenAt: string; lastSeenAt: string; confidence: number; sources: CareerMemorySource[]; technologies: string[]; history: Array<{ at: string; confidence: number; sources: number }> };
export type CareerMemoryInsight = { id: string; kind: "growth" | "risk" | "trend" | "preference"; title: string; explanation: string; evidence: string[]; confidence: number };
export type CareerAiContext = { schemaVersion: typeof CAREER_AI_CONTEXT_SCHEMA_VERSION; fingerprint: string; generatedAt: string; tokenEstimate: number; sections: Record<string, string>; text: string };

export type CareerMemory = {
  schemaVersion: typeof CAREER_MEMORY_SCHEMA_VERSION;
  engineVersion: typeof CAREER_MEMORY_ENGINE_VERSION;
  memoryId: string;
  generatedAt: string;
  sourceFingerprint: string;
  profileVersionId: string;
  summary: { nodes: number; edges: number; timelineEvents: number; verifiedClaims: number; needsEvidenceClaims: number; graphHealth: number; careerGrowth: number; recommendationAcceptanceRate: number };
  graph: { nodes: CareerGraphNode[]; edges: CareerGraphEdge[] };
  evidence: UnifiedCareerProfile["evidenceGraph"];
  timeline: CareerTimelineEvent[];
  skillEvolution: CareerSkillEvolution[];
  projectEvolution: CareerProjectEvolution[];
  goals: CareerGoal[];
  learning: CareerLearningRecord[];
  recommendations: CareerRecommendationMemory[];
  insights: CareerMemoryInsight[];
  aiContext: CareerAiContext;
  privacy: { contextExcludesContactDetails: true; automaticOverwrite: false; userControlledDeletion: true };
};

export type CareerMemoryInput = {
  userId: string;
  generatedAt?: string;
  sourceFingerprint: string;
  profileVersionId: string;
  profile: UnifiedCareerProfile;
  document: CanonicalResumeDocument;
  github: GithubPublicScan | null;
  applications: Application[];
  applicationEvents: ApplicationEvent[];
  resumeVersions: Array<{ id: string; version: number; createdAt: string; reason: string }>;
  portfolioVersions: Array<{ id: string; url: string; score: number; generatedAt: string }>;
  linkedinVersions: Array<{ id: string; score: number; createdAt: string }>;
  generatedProjects: Array<{ id: string; name: string; url: string | null; skills: string[]; mock?: boolean; commitSha?: string | null; createdAt: string }>;
  interviews: Array<{ id: string; applicationId: string | null; role: string | null; interviewType: string; score: number | null; completedAt: string | null; createdAt: string }>;
  goals: CareerGoal[];
  learning: CareerLearningRecord[];
  recommendations: CareerRecommendationMemory[];
  previous: CareerMemory | null;
};

export function buildCareerMemory(input: CareerMemoryInput): CareerMemory {
  const generatedAt = input.generatedAt ?? new Date().toISOString();
  const previous = isCompatiblePreviousMemory(input.previous) ? input.previous : null;
  const nodes = new Map<string, CareerGraphNode>();
  const edges = new Map<string, CareerGraphEdge>();
  const userNode = addNode(nodes, "user", input.userId, input.profile.identity.name || "Career profile", 100, "not_applicable", { profileVersionId: input.profileVersionId }, [ref("system", input.profileVersionId, "Unified Career Profile", generatedAt)]);
  const skillNodes = new Map<string, CareerGraphNode>();

  for (const skill of input.profile.skills) {
    const confidence = unitConfidenceToPercent(skill.confidence);
    const node = addNode(nodes, "skill", skill.name, skill.name, confidence, skill.status, { sources: skill.sources, evidenceCount: skill.evidence.length }, skill.evidence.map((item) => ref(item.source, null, item.value, input.profile.sourceFreshness[item.source] ?? generatedAt)));
    skillNodes.set(normalize(skill.name), node);
    addEdge(edges, "HAS_SKILL", userNode, node, confidence, node.evidence);
  }
  for (const experience of input.profile.experiences) {
    const label = [experience.role, experience.organization].filter(Boolean).join(" at ") || "Experience";
    const node = addNode(nodes, "experience", experience.id, label, unitConfidenceToPercent(experience.confidence), experience.status, { role: experience.role, organization: experience.organization, date: experience.dateRange?.display ?? null }, experience.evidence.map((item) => ref(item.source, null, item.value, input.profile.sourceFreshness[item.source] ?? generatedAt)));
    addEdge(edges, "HAS_EXPERIENCE", userNode, node, node.confidence, node.evidence);
    if (experience.organization) {
      const company = addNode(nodes, "company", experience.organization, experience.organization, node.confidence, "partially_verified", {}, node.evidence);
      addEdge(edges, "EVIDENCED_BY", node, company, node.confidence, node.evidence);
    }
  }
  const projectNodesByName = new Map<string, CareerGraphNode>();
  const projectNodesByArtifact = new Map<string, CareerGraphNode>();
  for (const project of input.profile.projects) {
    const node = addNode(nodes, "project", project.id, project.name, unitConfidenceToPercent(project.confidence), project.status, { technologies: project.technologies }, project.evidence.map((item) => ref(item.source, null, item.value, input.profile.sourceFreshness[item.source] ?? generatedAt)));
    projectNodesByName.set(normalize(project.name), node);
    for (const evidence of project.evidence) {
      for (const value of evidence.value.match(/https?:\/\/[^\s|]+/gi) ?? []) {
        const identity = normalizeCareerArtifactUrl(value)?.identity;
        if (identity) projectNodesByArtifact.set(identity, node);
      }
    }
    addEdge(edges, "HAS_PROJECT", userNode, node, node.confidence, node.evidence);
    for (const technology of project.technologies) {
      const tech = addNode(nodes, "technology", technology, technology, 65, "partially_verified", {}, node.evidence);
      addEdge(edges, "USES_TECHNOLOGY", node, tech, 75, node.evidence);
      const skill = skillNodes.get(normalize(technology)); if (skill) addEdge(edges, "EVIDENCED_BY", skill, node, node.confidence, node.evidence);
    }
  }
  for (const project of uniqueInspectableCareerProjectArtifacts(input.generatedProjects)) {
    const identity = normalizeCareerArtifactUrl(project.url!)?.identity;
    const existing = (identity ? projectNodesByArtifact.get(identity) : null)
      ?? projectNodesByName.get(normalize(project.name));
    const node = existing ?? addNode(nodes, "project", `generated:${project.id}`, project.name, 75, "partially_verified", { technologies: project.skills, url: project.url, mock: false, commitSha: project.commitSha ?? null }, []);
    node.confidence = Math.max(node.confidence, 75);
    node.evidence = dedupeEvidence([...node.evidence, ref("project_library", project.id, project.url!, project.createdAt)]);
    node.metadata = {
      ...node.metadata,
      technologies: unique([...(Array.isArray(node.metadata.technologies) ? node.metadata.technologies.map(String) : []), ...project.skills]),
      url: project.url,
      mock: false,
      commitSha: project.commitSha ?? null,
    };
    projectNodesByName.set(normalize(project.name), node);
    if (identity) projectNodesByArtifact.set(identity, node);
    addEdge(edges, "HAS_PROJECT", userNode, node, 75, node.evidence);
    for (const technology of project.skills) { const tech = addNode(nodes, "technology", technology, technology, 65, "partially_verified", {}, node.evidence); addEdge(edges, "USES_TECHNOLOGY", node, tech, 70, node.evidence); }
  }
  for (const repo of uniqueRepos(input.github)) {
    const node = addNode(nodes, "repository", repo.url, repo.name, 80, "partially_verified", { url: repo.url, language: repo.language, stars: repo.stars, forks: repo.forks }, [ref("github", repo.url, repo.description ?? repo.name, repo.pushedAt ?? input.github?.lastScannedAt ?? generatedAt)]);
    addEdge(edges, "EVIDENCED_BY", userNode, node, 80, node.evidence);
    if (repo.language) { const skill = skillNodes.get(normalize(repo.language)); if (skill) addEdge(edges, "EVIDENCED_BY", skill, node, 85, node.evidence); }
  }
  for (const application of input.applications) {
    const company = addNode(nodes, "company", application.company, application.company, 100, "not_applicable", {}, [ref("applications", application.id, application.company, application.created_at)]);
    const role = addNode(nodes, "role", application.role_title, application.role_title, application.match_score ?? 50, "not_applicable", {}, [ref("applications", application.id, application.role_title, application.created_at)]);
    const node = addNode(nodes, "application", application.id, `${application.role_title} at ${application.company}`, application.intelligence?.confidence ?? 70, "not_applicable", { stage: application.stage_key, priority: application.priority, matchScore: application.match_score, applicationDate: application.application_date }, [ref("applications", application.id, application.jd_text.slice(0, 240), application.created_at)]);
    addEdge(edges, "APPLIED_TO", userNode, node, 100, node.evidence); addEdge(edges, "TARGETS_COMPANY", node, company, 100, node.evidence); addEdge(edges, "TARGETS_ROLE", node, role, 100, node.evidence);
    for (const requirement of application.intelligence?.jobMatch.skills ?? []) { const skill = skillNodes.get(normalize(requirement.skill)) ?? addNode(nodes, "skill", requirement.skill, requirement.skill, requirement.matched ? 60 : 25, requirement.matched ? "partially_verified" : "unverified", { demandOnly: !requirement.matched }, [ref("applications", application.id, `${requirement.priority} requirement`, application.updated_at)]); addEdge(edges, "REQUIRES_SKILL", node, skill, requirement.priority === "required" ? 95 : 70, node.evidence); }
  }
  for (const interview of input.interviews) {
    const node = addNode(nodes, "interview", interview.id, interview.role ? `${interview.role} interview` : "Interview", interview.score ?? 60, "not_applicable", { score: interview.score, interviewType: interview.interviewType, completedAt: interview.completedAt }, [ref("interviews", interview.id, `${interview.interviewType.replaceAll("_", " ")} interview session`, interview.completedAt ?? interview.createdAt)]);
    addEdge(edges, "EVIDENCED_BY", userNode, node, interview.score ?? 60, node.evidence);
    if (interview.applicationId) { const application = nodes.get(nodeId("application", interview.applicationId)); if (application) addEdge(edges, "INTERVIEW_FOR", node, application, 100, node.evidence); }
  }
  for (const certification of input.document.certifications ?? []) {
    const node = addNode(nodes, "certification", certification.id, certification.name, 70, "unverified", { issuer: certification.issuer, date: certification.date?.value ?? null }, [ref("resume", certification.id, certification.name, input.document.metadata.importedAt)]);
    addEdge(edges, "HAS_CERTIFICATION", userNode, node, 70, node.evidence);
  }
  for (const goal of input.goals.filter((item) => item.status === "active")) {
    const node = addNode(nodes, "goal", goal.id, goal.targetRole || goal.targetCompany || "Career goal", goal.progress, "not_applicable", { progress: goal.progress, industry: goal.targetIndustry, technologies: goal.preferredTechnologies }, [ref("goals", goal.id, "User-defined career goal", goal.createdAt)]);
    addEdge(edges, "SUPPORTS_GOAL", userNode, node, 100, node.evidence);
    if (goal.targetRole) { const role = addNode(nodes, "role", goal.targetRole, goal.targetRole, 100, "not_applicable", {}, node.evidence); addEdge(edges, "TARGETS_ROLE", node, role, 100, node.evidence); }
    if (goal.targetCompany) { const company = addNode(nodes, "company", goal.targetCompany, goal.targetCompany, 100, "not_applicable", {}, node.evidence); addEdge(edges, "TARGETS_COMPANY", node, company, 100, node.evidence); }
    for (const technology of goal.preferredTechnologies) { const tech = addNode(nodes, "technology", technology, technology, 100, "not_applicable", {}, node.evidence); addEdge(edges, "SUPPORTS_GOAL", tech, node, 100, node.evidence); }
  }
  for (const learning of input.learning) {
    const skill = skillNodes.get(normalize(learning.skill)) ?? addNode(nodes, "skill", learning.skill, learning.skill, learning.progress, "unverified", { learningOnly: true }, [ref("learning", learning.id, learning.activity, learning.occurredAt)]);
    addEdge(edges, "LEARNED", userNode, skill, learning.progress, [ref("learning", learning.id, learning.activity, learning.occurredAt)]);
  }

  const keptNodes = [...nodes.values()].slice(0, 2_000);
  const keptNodeIds = new Set(keptNodes.map((node) => node.id));
  const graph = { nodes: keptNodes, edges: [...edges.values()].filter((edge) => keptNodeIds.has(edge.from) && keptNodeIds.has(edge.to)).slice(0, 5_000) };
  const timeline = buildTimeline(input, generatedAt);
  const skillEvolution = buildSkillEvolution(graph.nodes, previous, generatedAt, input.applications);
  const projectEvolution = buildProjectEvolution(graph.nodes, previous, generatedAt);
  const graphHealth = calculateGraphHealth(graph);
  const careerGrowth = previous ? clamp(graphHealth - previous.summary.graphHealth + 50) : 50;
  const decided = input.recommendations.filter((item) => item.status !== "pending" && item.status !== "ignored");
  const acceptanceRate = decided.length ? percent(decided.filter((item) => ["accepted", "completed"].includes(item.status)).length, decided.length) : 0;
  const memoryBase = { graph, timeline, skillEvolution, projectEvolution };
  const insights = buildInsights(input, memoryBase, graphHealth, careerGrowth, previous);
  const aiContext = buildCareerAiContext({ generatedAt, sourceFingerprint: input.sourceFingerprint, profile: input.profile, goals: input.goals, learning: input.learning, applications: input.applications, skillEvolution, projectEvolution, recommendations: input.recommendations });
  return {
    schemaVersion: CAREER_MEMORY_SCHEMA_VERSION, engineVersion: CAREER_MEMORY_ENGINE_VERSION,
    memoryId: `memory-${input.sourceFingerprint.slice(0, 20)}`, generatedAt, sourceFingerprint: input.sourceFingerprint, profileVersionId: input.profileVersionId,
    summary: { nodes: graph.nodes.length, edges: graph.edges.length, timelineEvents: timeline.length, verifiedClaims: input.profile.evidenceGraph.summary.verifiedClaims, needsEvidenceClaims: input.profile.evidenceGraph.summary.needsEvidenceClaims, graphHealth, careerGrowth, recommendationAcceptanceRate: acceptanceRate },
    graph, evidence: input.profile.evidenceGraph, timeline, skillEvolution, projectEvolution, goals: input.goals, learning: input.learning, recommendations: input.recommendations, insights, aiContext,
    privacy: { contextExcludesContactDetails: true, automaticOverwrite: false, userControlledDeletion: true },
  };
}

export function validateCareerGraph(graph: CareerMemory["graph"]): { valid: boolean; errors: string[] } {
  const errors: string[] = []; const ids = new Set<string>();
  for (const node of graph.nodes) { if (ids.has(node.id)) errors.push(`Duplicate node ${node.id}`); ids.add(node.id); if (!node.label || node.confidence < 0 || node.confidence > 100) errors.push(`Invalid node ${node.id}`); }
  const edgeIds = new Set<string>(); for (const edge of graph.edges) { if (edgeIds.has(edge.id)) errors.push(`Duplicate edge ${edge.id}`); edgeIds.add(edge.id); if (!ids.has(edge.from) || !ids.has(edge.to)) errors.push(`Dangling edge ${edge.id}`); if (edge.from === edge.to) errors.push(`Self edge ${edge.id}`); }
  return { valid: errors.length === 0, errors };
}

export function buildCareerAiContext(input: { generatedAt: string; sourceFingerprint: string; profile: UnifiedCareerProfile; goals: CareerGoal[]; learning: CareerLearningRecord[]; applications: Application[]; skillEvolution: CareerSkillEvolution[]; projectEvolution: CareerProjectEvolution[]; recommendations: CareerRecommendationMemory[] }): CareerAiContext {
  const activeGoals = input.goals.filter((goal) => goal.status === "active");
  const verified = input.skillEvolution.filter((skill) => skill.status === "verified").slice(0, 25);
  const supported = input.skillEvolution.filter((skill) => skill.status === "partially_verified").slice(0, 25);
  const gaps = input.profile.evidenceGraph.claims.filter((claim) => claim.status === "needs_evidence").slice(0, 15);
  const sections = {
    identity: boundedSection([[input.profile.identity.name, input.profile.identity.headline].filter(Boolean).join(" | ")], "Identity not supplied", CAREER_AI_CONTEXT_SECTION_BUDGETS.identity),
    goals: boundedSection(activeGoals.map((goal) => [goal.targetRole, goal.targetCompany, goal.targetIndustry].filter(Boolean).join(" at ")).filter(Boolean), "No active career goal", CAREER_AI_CONTEXT_SECTION_BUDGETS.goals),
    verifiedSkills: boundedSection(verified.map((skill) => `${skill.skill} (${skill.confidence}%, ${skill.sources.join("+")})`), "No cross-source verified skills", CAREER_AI_CONTEXT_SECTION_BUDGETS.verifiedSkills),
    supportedSkills: boundedSection(supported.map((skill) => `${skill.skill} (${skill.confidence}%, ${skill.sources.join("+")})`), "No independently supported skills", CAREER_AI_CONTEXT_SECTION_BUDGETS.supportedSkills),
    evidenceGaps: boundedSection(gaps.map((claim) => `${claim.claim}: ${claim.nextAction ?? claim.explanation}`), "No priority evidence gaps", CAREER_AI_CONTEXT_SECTION_BUDGETS.evidenceGaps),
    projects: boundedSection(input.projectEvolution.slice(0, 15).map((project) => `${project.project} [${project.technologies.join(", ")}]`), "No projects", CAREER_AI_CONTEXT_SECTION_BUDGETS.projects),
    applications: boundedSection(input.applications.slice(0, 12).map((application) => `${application.role_title} at ${application.company}: ${application.stage_key}, ${application.match_score ?? "unscored"}% match`), "No applications", CAREER_AI_CONTEXT_SECTION_BUDGETS.applications),
    learning: boundedSection(input.learning.filter((item) => item.status !== "completed").slice(0, 12).map((item) => `${item.skill}: ${item.activity} (${item.progress}%)`), "No active learning records", CAREER_AI_CONTEXT_SECTION_BUDGETS.learning),
    preferences: boundedSection([recommendationPreference(input.recommendations)], "No recommendation decisions recorded", CAREER_AI_CONTEXT_SECTION_BUDGETS.preferences),
  };
  const text = Object.entries(sections).map(([key, value]) => `${key}: ${value}`).join("\n");
  return { schemaVersion: CAREER_AI_CONTEXT_SCHEMA_VERSION, fingerprint: hash(`${CAREER_AI_CONTEXT_SCHEMA_VERSION}:${input.sourceFingerprint}:${text}`), generatedAt: input.generatedAt, tokenEstimate: Math.ceil(text.length / 4), sections, text };
}

function buildTimeline(input: CareerMemoryInput, generatedAt: string): CareerTimelineEvent[] {
  const values: CareerTimelineEvent[] = [];
  const add = (type: string, title: string, summary: string | null, at: string | null | undefined, source: CareerMemorySource, sourceId: string | null, confidence = 100) => { if (at && Number.isFinite(Date.parse(at))) values.push({ id: hash(`${source}:${sourceId}:${type}:${at}`), type, title, summary, occurredAt: new Date(at).toISOString(), source, sourceId, confidence }); };
  for (const item of input.resumeVersions) add("resume_version", `Resume version ${item.version}`, item.reason, item.createdAt, "resume", item.id);
  for (const item of input.applications) add("application", `${item.role_title} at ${item.company}`, item.stage_key, item.application_date ?? item.created_at, "applications", item.id, item.intelligence?.confidence ?? 80);
  for (const item of input.applicationEvents) add(item.type, item.title, item.summary, item.occurredAt, item.type.includes("interview") ? "interviews" : "applications", item.id);
  for (const item of input.portfolioVersions) add("portfolio_update", "Portfolio analysis", `${item.score}% health`, item.generatedAt, "portfolio", item.id);
  for (const item of input.linkedinVersions) add("linkedin_update", "LinkedIn analysis", `${item.score}% profile score`, item.createdAt, "linkedin", item.id);
  for (const item of uniqueInspectableCareerProjectArtifacts(input.generatedProjects)) add("project", item.name, item.url, item.createdAt, "project_library", item.id);
  if (input.github) add("github_activity", `${input.github.username} GitHub activity`, `${input.github.contributionStats.pushesLast90Days} pushes in 90 days`, input.github.contributionStats.lastEventAt ?? input.github.lastScannedAt, "github", input.github.username, 80);
  for (const item of input.interviews) add("interview", item.role ?? "Interview", item.score == null ? null : `${item.score}% readiness`, item.completedAt ?? item.createdAt, "interviews", item.id, item.score ?? 70);
  for (const item of input.goals) add("career_goal", item.targetRole || item.targetCompany || "Career goal", `${item.progress}% progress`, item.createdAt, "goals", item.id);
  for (const item of input.learning) add("learning", `${item.skill}: ${item.activity}`, `${item.progress}% progress`, item.occurredAt, "learning", item.id);
  if (!values.length) add("memory_created", "Career Memory created", null, generatedAt, "system", null);
  const seen = new Set<string>(); return values.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)).filter((item) => { const key = `${item.source}:${item.sourceId}:${item.type}:${item.occurredAt}`; if (seen.has(key)) return false; seen.add(key); return true; }).slice(0, 500);
}

function buildSkillEvolution(nodes: CareerGraphNode[], previous: CareerMemory | null, at: string, applications: Application[]): CareerSkillEvolution[] {
  const prior = new Map((previous?.skillEvolution ?? []).map((item) => [normalize(item.skill), item]));
  return nodes.filter((node) => node.type === "skill" && node.metadata.demandOnly !== true).map((node) => { const old = prior.get(normalize(node.label)); const status = node.verificationStatus === "not_applicable" ? "unverified" : node.verificationStatus; const sources = unique(node.evidence.map((item) => item.source)); return { skill: node.label, nodeId: node.id, firstSeenAt: old?.firstSeenAt ?? at, lastSeenAt: at, verifiedAt: old?.verifiedAt ?? (status === "verified" ? at : null), confidence: node.confidence, status, sources, projects: nodes.filter((project) => project.type === "project" && Array.isArray(project.metadata.technologies) && project.metadata.technologies.some((tech) => normalize(String(tech)) === normalize(node.label))).map((project) => project.label).slice(0, 20), applications: applications.filter((application) => application.intelligence?.jobMatch.skills.some((skill) => normalize(skill.skill) === normalize(node.label))).length, history: [...(old?.history ?? []), { at, confidence: node.confidence, status }].slice(-20) }; }).sort((a, b) => b.confidence - a.confidence || a.skill.localeCompare(b.skill));
}

function buildProjectEvolution(nodes: CareerGraphNode[], previous: CareerMemory | null, at: string): CareerProjectEvolution[] {
  const prior = new Map((previous?.projectEvolution ?? []).map((item) => [normalize(item.project), item]));
  return nodes.filter((node) => node.type === "project").map((node) => { const old = prior.get(normalize(node.label)); const sources = unique(node.evidence.map((item) => item.source)); const technologies = Array.isArray(node.metadata.technologies) ? node.metadata.technologies.map(String) : []; return { project: node.label, nodeId: node.id, firstSeenAt: old?.firstSeenAt ?? at, lastSeenAt: at, confidence: node.confidence, sources, technologies, history: [...(old?.history ?? []), { at, confidence: node.confidence, sources: sources.length }].slice(-20) }; }).sort((a, b) => b.confidence - a.confidence || a.project.localeCompare(b.project));
}

function buildInsights(input: CareerMemoryInput, memory: Pick<CareerMemory, "skillEvolution" | "projectEvolution">, graphHealth: number, careerGrowth: number, previous: CareerMemory | null): CareerMemoryInsight[] {
  const values: CareerMemoryInsight[] = [];
  if (previous) values.push({ id: hash("graph-growth"), kind: careerGrowth >= 50 ? "growth" : "risk", title: careerGrowth >= 50 ? "Evidence graph strengthened" : "Evidence graph needs attention", explanation: `Graph health moved from ${previous.summary.graphHealth}% to ${graphHealth}%.`, evidence: [`${memory.skillEvolution.length} tracked skills`, `${memory.projectEvolution.length} tracked projects`], confidence: 90 });
  const growing = memory.skillEvolution.filter((item) => item.history.length >= 2 && item.history.at(-1)!.confidence > item.history.at(-2)!.confidence).slice(0, 8); if (growing.length) values.push({ id: hash("skill-growth"), kind: "growth", title: "Skills gained evidence", explanation: `${growing.length} skills increased in evidence confidence.`, evidence: growing.map((item) => item.skill), confidence: 85 });
  const recurring = frequency(input.applications.flatMap((item) => item.intelligence?.missingRequirements ?? [])).slice(0, 8); if (recurring.length) values.push({ id: hash("recurring-gaps"), kind: "risk", title: "Requirements recur across applications", explanation: "These gaps appear repeatedly in saved job targets.", evidence: recurring, confidence: 80 });
  const rejected = input.recommendations.filter((item) => item.status === "rejected"); if (rejected.length) values.push({ id: hash("recommendation-preference"), kind: "preference", title: "Recommendation preferences remembered", explanation: "Future AI context includes prior recommendation decisions without treating rejection as failure.", evidence: [`${rejected.length} rejected suggestions`, `${input.recommendations.filter((item) => item.status === "accepted").length} accepted suggestions`], confidence: 100 });
  return values.slice(0, 12);
}

function calculateGraphHealth(graph: CareerMemory["graph"]): number { const nodeEvidence = graph.nodes.filter((node) => node.type === "user" || node.evidence.length > 0).length; const connected = new Set(graph.edges.flatMap((edge) => [edge.from, edge.to])).size; return clamp((percent(nodeEvidence, Math.max(graph.nodes.length, 1)) * 0.6) + (percent(connected, Math.max(graph.nodes.length, 1)) * 0.4)); }
function addNode(nodes: Map<string, CareerGraphNode>, type: CareerGraphNodeType, key: string, label: string, confidence: number, verificationStatus: CareerGraphNode["verificationStatus"], metadata: CareerGraphNode["metadata"], evidence: CareerEvidenceReference[]): CareerGraphNode { const id = nodeId(type, key); const existing = nodes.get(id); if (existing) { existing.evidence = dedupeEvidence([...existing.evidence, ...evidence]); existing.confidence = Math.max(existing.confidence, clamp(confidence)); return existing; } const node = { id, type, key: key.slice(0, 300), label: label.slice(0, 300), confidence: clamp(confidence), verificationStatus, metadata, evidence: dedupeEvidence(evidence) }; nodes.set(id, node); return node; }
function addEdge(edges: Map<string, CareerGraphEdge>, type: CareerGraphEdgeType, from: CareerGraphNode, to: CareerGraphNode, confidence: number, evidence: CareerEvidenceReference[]): void { if (from.id === to.id) return; const id = hash(`${type}:${from.id}:${to.id}`); const current = edges.get(id); if (current) { current.evidence = dedupeEvidence([...current.evidence, ...evidence]); current.confidence = Math.max(current.confidence, clamp(confidence)); return; } edges.set(id, { id, type, from: from.id, to: to.id, confidence: clamp(confidence), evidence: dedupeEvidence(evidence) }); }
function nodeId(type: CareerGraphNodeType, key: string): string { return `${type}-${hash(normalize(key)).slice(0, 20)}`; }
function ref(source: string, sourceId: string | null, label: string, observedAt: string | null): CareerEvidenceReference { return { source: source as CareerMemorySource, sourceId, label: label.replace(/\s+/g, " ").trim().slice(0, 300), observedAt }; }
function dedupeEvidence(values: CareerEvidenceReference[]): CareerEvidenceReference[] { const seen = new Set<string>(); return values.filter((item) => { const key = `${item.source}:${item.sourceId}:${item.label}`; if (seen.has(key)) return false; seen.add(key); return true; }).slice(0, 20); }
function uniqueRepos(github: GithubPublicScan | null) { const seen = new Set<string>(); return [...(github?.featuredRepos ?? []), ...(github?.pinnedRepos ?? [])].filter((repo) => { if (!isInspectableCareerProjectArtifact({ url: repo.url, mock: false })) return false; const key = normalizeCareerArtifactUrl(repo.url)?.identity; if (!key || seen.has(key)) return false; seen.add(key); return true; }); }
function recommendationPreference(values: CareerRecommendationMemory[]): string { const decided = values.filter((item) => item.status !== "pending"); if (!decided.length) return "No recommendation decisions recorded"; return `${values.filter((item) => ["accepted", "completed"].includes(item.status)).length} accepted/completed, ${values.filter((item) => item.status === "rejected").length} rejected, ${values.filter((item) => item.status === "ignored").length} ignored`; }
function boundedSection(values: string[], fallback: string, maxChars: number): string { const normalized = values.map((value) => value.replace(/\s+/g, " ").trim()).filter(Boolean); if (!normalized.length) return fallback.slice(0, maxChars); const joined = normalized.join("; "); return joined.length <= maxChars ? joined : `${joined.slice(0, Math.max(0, maxChars - 1)).trimEnd()}…`; }
function isCompatiblePreviousMemory(previous: CareerMemory | null): previous is CareerMemory { return previous?.schemaVersion === CAREER_MEMORY_SCHEMA_VERSION && previous.engineVersion === CAREER_MEMORY_ENGINE_VERSION && previous.aiContext?.schemaVersion === CAREER_AI_CONTEXT_SCHEMA_VERSION; }
function unitConfidenceToPercent(value: number): number { return clamp(value * 100); }
function frequency(values: string[]): string[] { const counts = new Map<string, { label: string; count: number }>(); for (const raw of values) { const label = raw.trim(); const key = normalize(label); if (!key) continue; const current = counts.get(key) ?? { label, count: 0 }; current.count += 1; counts.set(key, current); } return [...counts.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)).map((item) => item.label); }
function unique<T>(values: T[]): T[] { return [...new Set(values)]; }
function normalize(value: string): string { return value.toLowerCase().replace(/[^a-z0-9+#.]+/g, " ").trim(); }
function percent(value: number, total: number): number { return clamp(total ? value / total * 100 : 0); }
function clamp(value: number): number { return Math.max(0, Math.min(100, Math.round(Number.isFinite(value) ? value : 0))); }
function hash(value: string): string { return createHash("sha256").update(value).digest("hex"); }
