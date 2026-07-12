import { createHash } from "node:crypto";
import type { CanonicalDateRange, CanonicalResumeDocument } from "./resume-foundation";
import type { ResumeIntelligenceReport } from "./resume-intelligence-types";
import { RESUME_SKILL_NAMES, resumeSkillCategory } from "./resume-skill-taxonomy";
import { textHasSkill } from "./skill-match";
import { normalizeCareerTargetRole } from "./career-roles";
import { normalizeLinkedInIntelligenceProjection } from "./linkedin-intelligence";
import type { PortfolioIntelligence } from "./portfolio-intelligence";

export { CAREER_TARGET_ROLES, normalizeCareerTargetRole } from "./career-roles";

export const CAREER_INTELLIGENCE_VERSION = "1.0.0";

export type CareerStage = "student" | "graduate" | "intern" | "junior" | "mid_level" | "senior" | "lead" | "manager" | "architect" | "researcher";
export type SkillGapKind = "missing" | "weak" | "unsupported" | "outdated";
export type CareerSkillCategory =
  | "programming_languages" | "frameworks" | "libraries" | "databases" | "cloud" | "devops"
  | "ai" | "machine_learning" | "data_science" | "blockchain" | "testing" | "ui_ux"
  | "mobile" | "backend" | "frontend" | "security" | "soft_skills" | "leadership" | "communication";

type GithubSignal = {
  username?: string;
  repoCount?: number;
  topLanguages?: Array<{ name?: string; lang?: string }>;
  featuredRepos?: Array<{ name?: string; description?: string | null; language?: string | null; pushedAt?: string | null }>;
  contributionStats?: { pushesLast90Days?: number; activeReposLast90Days?: number; activeMonths?: number; lastEventAt?: string | null };
  lastScannedAt?: string;
};

export type CareerProjectCandidate = {
  id: string;
  title: string;
  description: string;
  skills: string[];
  href?: string;
  source: "project_library" | "generated_idea";
};

export type CareerIntelligenceInput = {
  document: CanonicalResumeDocument;
  resumeVersionId: string;
  resumeId: string;
  resumeReport: ResumeIntelligenceReport | null;
  targetRole: string;
  githubScan?: GithubSignal | null;
  linkedinScan?: unknown;
  portfolio?: PortfolioIntelligence | null;
  applications?: Array<{ id: string; company: string; roleTitle: string; status: string; matchScore?: number | null; createdAt: string }>;
  interviews?: Array<{ id: string; score: number | null; completedAt: string | null }>;
  generatedProjects?: Array<{ id: string; title: string; skills: string[]; url: string | null; createdAt: string }>;
  projectCatalog?: CareerProjectCandidate[];
  platformTimeline?: Array<{ id: string; type: string; title: string; summary: string | null; occurredAt: string }>;
  previousSnapshots?: Array<{ score: number; createdAt: string }>;
  now?: Date;
};

export type CareerSkill = {
  id: string;
  name: string;
  category: CareerSkillCategory;
  confidence: number;
  evidenceScore: number;
  resumeEvidence: boolean;
  githubEvidence: boolean;
  linkedinEvidence: boolean;
  portfolioEvidence: boolean;
  projectCount: number;
  experienceCount: number;
  lastUsed: string | null;
  maturity: "listed" | "emerging" | "practiced" | "proven";
  trend: "growing" | "stable" | "stale" | "unknown";
  evidence: string[];
};

export type CareerSkillGap = {
  id: string;
  skill: string;
  kind: SkillGapKind;
  priority: "core" | "supporting" | "emerging";
  whyItMatters: string;
  missingFrom: string[];
  learningPath: string;
  readinessImpact: number;
  estimatedEffort: "hours" | "days" | "weeks" | "months";
  evidence: string[];
};

export type CareerMetric = {
  id: string;
  label: string;
  score: number;
  confidence: number;
  status: "strong" | "developing" | "needs_attention";
  explanation: string;
};

export type CareerRecommendation = {
  id: string;
  kind: "learning" | "project" | "certification" | "resume" | "github" | "linkedin" | "portfolio" | "interview";
  title: string;
  why: string;
  action: string;
  skill: string | null;
  priority: number;
  effort: string;
  impact: number;
  href: string | null;
  source: "profile_evidence" | "project_library" | "generated_idea" | "role_baseline";
};

export type CareerIntelligenceReport = {
  schemaVersion: "1.0.0";
  snapshotId: string;
  engineVersion: typeof CAREER_INTELLIGENCE_VERSION;
  generatedAt: string;
  sourceFingerprint: string;
  targetRole: string;
  profile: {
    stage: CareerStage;
    stageLabel: string;
    stageConfidence: number;
    currentPosition: string;
    careerScore: number;
    careerConfidence: number;
    technicalConfidence: number;
    technicalDepth: number;
    industryReadiness: number;
    recruiterReadiness: number;
    atsReadiness: number;
    resumeCompleteness: number;
  };
  metrics: CareerMetric[];
  skills: CareerSkill[];
  strongSkills: string[];
  weakSkills: string[];
  missingSkills: string[];
  gaps: CareerSkillGap[];
  completeness: Array<{ id: string; label: string; score: number; missing: string | null }>;
  recommendations: CareerRecommendation[];
  roadmap: Array<{ id: string; label: string; status: "complete" | "current" | "next" | "later"; action: string; href: string | null }>;
  timeline: Array<{ id: string; type: string; title: string; subtitle: string | null; occurredAt: string | null; confidence: number }>;
  insights: Array<{ id: string; tone: "strength" | "opportunity" | "risk"; text: string; evidence: string[] }>;
  progress: { weeklyDelta: number | null; monthlyDelta: number | null; previousScore: number | null };
  evidenceSummary: { resume: boolean; github: boolean; linkedin: boolean; portfolio: boolean; applications: number; interviews: number; projects: number };
  portfolio: { url: string; overallScore: number; performance: number; accessibility: number; seo: number; projectQuality: number; verifiedProjects: number; priorityIssues: string[] } | null;
  limitations: string[];
};

type RoleSkill = { name: string; priority: "core" | "supporting" | "emerging" };
type RoleProfile = { label: string; skills: RoleSkill[]; certifications: Array<{ title: string; href: string }> };

const role = (label: string, core: string[], supporting: string[], emerging: string[] = [], certifications: RoleProfile["certifications"] = []): RoleProfile => ({
  label,
  skills: [
    ...core.map((name) => ({ name, priority: "core" as const })),
    ...supporting.map((name) => ({ name, priority: "supporting" as const })),
    ...emerging.map((name) => ({ name, priority: "emerging" as const })),
  ],
  certifications,
});

const ROLE_PROFILES: Record<string, RoleProfile> = Object.fromEntries([
  role("Frontend Developer", ["JavaScript", "React", "HTML", "CSS"], ["TypeScript", "REST APIs", "Web Accessibility", "Unit Testing", "Git"], ["Next.js"]),
  role("Backend Developer", ["REST APIs", "SQL", "Database Design", "Git"], ["Node.js", "Docker", "Unit Testing", "System Design", "Security"], ["Microservices"]),
  role("Full Stack Developer", ["JavaScript", "React", "REST APIs", "SQL"], ["TypeScript", "Node.js", "Database Design", "Git", "Unit Testing", "Docker"], ["Next.js"]),
  role("AI Engineer", ["Python", "Machine Learning", "LLM", "Data Analysis"], ["RAG", "FastAPI", "Docker", "MLOps", "PyTorch"], ["Hugging Face"]),
  role("Machine Learning Engineer", ["Python", "Machine Learning", "Statistics", "Data Structures"], ["PyTorch", "TensorFlow", "Feature Engineering", "MLOps", "Docker"], ["Deep Learning"]),
  role("Data Scientist", ["Python", "Statistics", "Data Analysis", "SQL"], ["pandas", "NumPy", "Data Visualization", "Machine Learning", "A/B Testing"], ["Data Engineering"]),
  role("DevOps Engineer", ["Linux", "Docker", "CI/CD", "Git"], ["Kubernetes", "Terraform", "AWS", "Monitoring", "Security"], ["Site Reliability"], [{ title: "Cloud and DevOps certification paths", href: "https://aws.amazon.com/certification/" }]),
  role("Cloud Engineer", ["AWS", "Linux", "Networking", "Security"], ["Docker", "Terraform", "Kubernetes", "Serverless", "Monitoring"], ["Site Reliability"], [{ title: "Cloud certification paths", href: "https://cloud.google.com/learn/certification" }]),
  role("Android Developer", ["Kotlin", "Android", "Git"], ["Jetpack Compose", "REST APIs", "Unit Testing", "Database Design"], ["Firebase"]),
  role("Cybersecurity Engineer", ["Security", "Linux", "Computer Networks"], ["Python", "Cryptography", "Cloud", "Testing", "Git"], ["DevOps"], [{ title: "Security certification paths", href: "https://www.comptia.org/certifications/security" }]),
  role("Product Manager", ["Communication", "Data Analysis", "Agile"], ["A/B Testing", "Jira", "Leadership", "User Research"], ["AI"]),
  role("UI/UX Designer", ["Figma", "UI/UX", "Communication"], ["Web Accessibility", "User Research", "Responsive Design", "HTML", "CSS"], ["Data Visualization"]),
  role("Research Engineer", ["Python", "Research", "Statistics"], ["Machine Learning", "Data Analysis", "Technical Writing", "Git"], ["Deep Learning"]),
].map((profile) => [profile.label.toLowerCase(), profile]));

const EXTRA_SKILLS = ["Communication", "Leadership", "User Research", "UI/UX", "Research", "Technical Writing", "Networking", "Cloud", "Monitoring", "AI"];
const ALL_SKILLS = [...new Set([...RESUME_SKILL_NAMES, ...EXTRA_SKILLS])];

const DOCS: Record<string, string> = {
  JavaScript: "https://developer.mozilla.org/docs/Web/JavaScript",
  TypeScript: "https://www.typescriptlang.org/docs/",
  React: "https://react.dev/learn",
  "Next.js": "https://nextjs.org/docs",
  Python: "https://docs.python.org/3/tutorial/",
  Docker: "https://docs.docker.com/get-started/",
  Kubernetes: "https://kubernetes.io/docs/tutorials/",
  "REST APIs": "https://developer.mozilla.org/docs/Glossary/REST",
  SQL: "https://www.postgresql.org/docs/current/tutorial.html",
  AWS: "https://docs.aws.amazon.com/",
  Git: "https://git-scm.com/docs/gittutorial",
  "Machine Learning": "https://scikit-learn.org/stable/getting_started.html",
  Security: "https://owasp.org/www-project-top-ten/",
};

function clamp(value: number, min = 0, max = 100): number { return Math.min(max, Math.max(min, value)); }
function round(value: number): number { return Math.round(clamp(value)); }
function signedRound(value: number): number { return Math.round(value); }
function mean(values: number[], fallback = 0): number { return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : fallback; }
function hash(value: unknown): string { return createHash("sha256").update(JSON.stringify(value)).digest("hex"); }
function unique(values: string[]): string[] { return [...new Set(values.map((value) => value.trim()).filter(Boolean))]; }
function record(value: unknown): Record<string, unknown> { return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}; }

function roleProfile(targetRole: string, document: CanonicalResumeDocument): RoleProfile {
  const known = ROLE_PROFILES[targetRole.toLowerCase()];
  if (known) return known;
  const current = (document.skills ?? []).slice(0, 6).map((skill) => skill.displayName);
  return role(targetRole, current.slice(0, 3), [...current.slice(3), "Communication", "Git"]);
}

function category(name: string): CareerSkillCategory {
  if (["Communication", "Technical Writing"].includes(name)) return "communication";
  if (name === "Leadership") return "leadership";
  if (name === "AI") return "ai";
  if (name === "Cloud") return "cloud";
  if (["Monitoring", "Networking"].includes(name)) return "devops";
  if (["Agile", "Scrum", "User Research"].includes(name)) return "soft_skills";
  if (["Figma", "UI/UX", "Web Accessibility", "Responsive Design"].includes(name)) return "ui_ux";
  if (["Security", "Cryptography"].includes(name)) return "security";
  if (["Blockchain", "Solidity", "Web3"].includes(name)) return "blockchain";
  const base = resumeSkillCategory(name);
  if (base === "language") return "programming_languages";
  if (base === "frontend") return ["React", "Next.js", "Angular", "Vue", "Nuxt", "Svelte"].includes(name) ? "frameworks" : "frontend";
  if (base === "backend") return ["Express", "NestJS", "FastAPI", "Flask", "Django", "Spring Boot", "Laravel"].includes(name) ? "frameworks" : "backend";
  if (base === "mobile") return "mobile";
  if (base === "database") return "databases";
  if (base === "testing_quality") return "testing";
  if (base === "cloud_devops") return ["AWS", "Azure", "GCP", "Google Cloud", "Serverless", "Lambda", "EC2", "S3"].includes(name) ? "cloud" : "devops";
  if (base === "data_ai") {
    if (["Machine Learning", "Deep Learning", "TensorFlow", "PyTorch", "Keras", "scikit-learn", "MLOps", "Feature Engineering", "Reinforcement Learning"].includes(name)) return "machine_learning";
    if (["Data Analysis", "Data Science", "pandas", "NumPy", "Statistics", "A/B Testing", "Data Visualization", "Power BI", "Tableau"].includes(name)) return "data_science";
    return "ai";
  }
  if (base === "tools_practices") return "libraries";
  return "soft_skills";
}

function dateValue(range: CanonicalDateRange | null, now: Date): string | null {
  if (!range) return null;
  if (range.isCurrent) return now.toISOString();
  return range.end?.value ?? range.start?.value ?? null;
}

function latest(values: Array<string | null | undefined>): string | null {
  return values.filter((value): value is string => Boolean(value) && Number.isFinite(Date.parse(value!))).sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null;
}

function categoryScore(report: ResumeIntelligenceReport | null, id: string, fallback: number): number {
  const value = report?.categoryScores.find((item) => item.categoryId === id)?.score;
  return value == null ? fallback : round(value);
}

function inferStage(document: CanonicalResumeDocument, now: Date): { stage: CareerStage; confidence: number; currentPosition: string } {
  const experiences = document.experience ?? [];
  const roles = experiences.map((entry) => entry.role ?? "").filter(Boolean);
  const currentRole = experiences.find((entry) => entry.dateRange?.isCurrent)?.role ?? roles[0] ?? document.basics.headline ?? "Building career evidence";
  const roleText = roles.join(" ").toLowerCase();
  const titleStage: Array<[RegExp, CareerStage]> = [
    [/\barchitect\b/, "architect"], [/\bmanager|head of\b/, "manager"], [/\blead|principal|staff\b/, "lead"],
    [/\bsenior|sr\.?\b/, "senior"], [/\bresearch(?:er| scientist)?\b/, "researcher"], [/\bintern|trainee\b/, "intern"],
  ];
  for (const [pattern, stage] of titleStage) if (pattern.test(roleText)) return { stage, confidence: 0.9, currentPosition: currentRole };
  const starts = experiences.map((entry) => entry.dateRange?.start?.value).filter((value): value is string => Boolean(value) && Number.isFinite(Date.parse(value!)));
  const earliest = starts.sort((a, b) => Date.parse(a) - Date.parse(b))[0];
  const years = earliest ? Math.max(0, (now.getTime() - Date.parse(earliest)) / 31_557_600_000) : 0;
  const studying = (document.education ?? []).some((entry) => entry.dateRange?.isCurrent);
  if (!experiences.length && studying) return { stage: "student", confidence: 0.88, currentPosition: "Student" };
  if (!experiences.length) return { stage: "graduate", confidence: 0.65, currentPosition: "Early-career candidate" };
  if (experiences.every((entry) => /intern|trainee/i.test(entry.role ?? ""))) return { stage: "intern", confidence: 0.86, currentPosition: currentRole };
  if (years >= 6) return { stage: "senior", confidence: 0.72, currentPosition: currentRole };
  if (years >= 3) return { stage: "mid_level", confidence: 0.76, currentPosition: currentRole };
  return { stage: "junior", confidence: 0.78, currentPosition: currentRole };
}

function skillGraph(input: CareerIntelligenceInput, profile: RoleProfile, now: Date): CareerSkill[] {
  const document = input.document;
  const resumeText = document.sections.flatMap((section) => section.items.map((item) => item.text)).join("\n");
  const linkedInText = JSON.stringify(input.linkedinScan ?? {}).slice(0, 20_000);
  const github = input.githubScan ?? {};
  const githubText = [
    ...(github.topLanguages ?? []).flatMap((item) => [item.name ?? "", item.lang ?? ""]),
    ...(github.featuredRepos ?? []).flatMap((repo) => [repo.name ?? "", repo.description ?? "", repo.language ?? ""]),
  ].join(" ");
  const portfolioText = input.portfolio ? `${input.portfolio.evidence.skills.join(" ")} ${input.portfolio.evidence.searchableText}` : "";
  const named = unique([
    ...(document.skills ?? []).map((skill) => skill.displayName),
    ...ALL_SKILLS.filter((skill) => textHasSkill(resumeText, skill) || textHasSkill(githubText, skill) || textHasSkill(linkedInText, skill) || textHasSkill(portfolioText, skill)),
    ...profile.skills.map((skill) => skill.name),
  ]);
  const reportConfidence = input.resumeReport?.confidence.overall ?? 0.65;
  return named.map((name) => {
    const resumeEvidence = (document.skills ?? []).some((skill) => skill.displayName.toLowerCase() === name.toLowerCase()) || textHasSkill(resumeText, name);
    const experience = (document.experience ?? []).filter((entry) => textHasSkill(`${entry.role ?? ""} ${entry.summary ?? ""} ${entry.skills.join(" ")} ${entry.bullets.map((bullet) => bullet.text).join(" ")}`, name));
    const projects = (document.projects ?? []).filter((project) => textHasSkill(`${project.name} ${project.description ?? ""} ${project.technologies.join(" ")} ${project.bullets.map((bullet) => bullet.text).join(" ")}`, name));
    const generated = (input.generatedProjects ?? []).filter((project) => project.skills.some((skill) => skill.toLowerCase() === name.toLowerCase()));
    const githubEvidence = textHasSkill(githubText, name);
    const linkedinEvidence = textHasSkill(linkedInText, name);
    const portfolioEvidence = textHasSkill(portfolioText, name);
    const sourceCount = [resumeEvidence, experience.length > 0, projects.length + generated.length > 0, githubEvidence, linkedinEvidence, portfolioEvidence].filter(Boolean).length;
    const evidenceScore = round(
      (resumeEvidence ? 18 : 0) + Math.min(32, experience.length * 18) + Math.min(26, (projects.length + generated.length) * 13) +
      (githubEvidence ? 18 : 0) + (linkedinEvidence ? 6 : 0) + (portfolioEvidence ? 12 : 0),
    );
    const lastUsed = latest([
      ...experience.map((entry) => dateValue(entry.dateRange, now)),
      ...projects.map((project) => dateValue(project.dateRange, now)),
      ...generated.map((project) => project.createdAt),
      ...(githubEvidence ? (github.featuredRepos ?? []).map((repo) => repo.pushedAt) : []),
    ]);
    const ageDays = lastUsed ? (now.getTime() - Date.parse(lastUsed)) / 86_400_000 : Infinity;
    const maturity: CareerSkill["maturity"] = sourceCount >= 3 && (experience.length > 0 || projects.length + generated.length > 0)
      ? "proven" : evidenceScore >= 55 ? "practiced" : githubEvidence && !resumeEvidence ? "emerging" : "listed";
    const trend: CareerSkill["trend"] = ageDays <= 180 && githubEvidence ? "growing" : ageDays <= 730 ? "stable" : lastUsed ? "stale" : "unknown";
    const evidence = [
      resumeEvidence && "Listed or demonstrated in the resume",
      experience.length > 0 && `${experience.length} experience entr${experience.length === 1 ? "y" : "ies"}`,
      projects.length + generated.length > 0 && `${projects.length + generated.length} project${projects.length + generated.length === 1 ? "" : "s"}`,
      githubEvidence && "Visible in public GitHub evidence",
      linkedinEvidence && "Visible in stored LinkedIn evidence",
      portfolioEvidence && "Visible in analyzed Portfolio evidence",
    ].filter(Boolean) as string[];
    return {
      id: `skill-${hash(name.toLowerCase()).slice(0, 12)}`,
      name,
      category: category(name),
      confidence: round((evidenceScore / 100) * (55 + reportConfidence * 45)),
      evidenceScore,
      resumeEvidence,
      githubEvidence,
      linkedinEvidence,
      portfolioEvidence,
      projectCount: projects.length + generated.length,
      experienceCount: experience.length,
      lastUsed,
      maturity,
      trend,
      evidence,
    };
  }).sort((left, right) => right.evidenceScore - left.evidenceScore || left.name.localeCompare(right.name));
}

function buildGaps(skills: CareerSkill[], profile: RoleProfile): CareerSkillGap[] {
  const byName = new Map(skills.map((skill) => [skill.name.toLowerCase(), skill]));
  const gaps: CareerSkillGap[] = [];
  for (const expected of profile.skills) {
    const skill = byName.get(expected.name.toLowerCase());
    const kind: SkillGapKind | null = !skill || skill.evidenceScore === 0 ? "missing" : skill.trend === "stale" ? "outdated" : skill.evidenceScore < 55 ? "weak" : null;
    if (!kind) continue;
    const impact = expected.priority === "core" ? 9 : expected.priority === "supporting" ? 6 : 3;
    gaps.push({
      id: `gap-${hash(`${expected.name}:${kind}`).slice(0, 12)}`,
      skill: expected.name,
      kind,
      priority: expected.priority,
      whyItMatters: `${expected.name} is part of the ${profile.label} role baseline used for this assessment.`,
      missingFrom: skill?.evidence.length ? ["Stronger project or experience proof"] : ["Resume evidence", "Project or experience evidence"],
      learningPath: `Learn the fundamentals, build one scoped ${expected.name} task, then document the decision and outcome.`,
      readinessImpact: impact,
      estimatedEffort: expected.priority === "core" ? "weeks" : expected.priority === "supporting" ? "days" : "hours",
      evidence: skill?.evidence ?? [],
    });
  }
  for (const skill of skills.filter((item) => item.resumeEvidence && item.experienceCount === 0 && item.projectCount === 0 && !item.githubEvidence && !item.linkedinEvidence).slice(0, 5)) {
    if (gaps.some((gap) => gap.skill.toLowerCase() === skill.name.toLowerCase())) continue;
    gaps.push({
      id: `gap-${hash(`${skill.name}:unsupported`).slice(0, 12)}`,
      skill: skill.name,
      kind: "unsupported",
      priority: "supporting",
      whyItMatters: "Recruiters need proof that a listed skill was applied, not only named.",
      missingFrom: ["Experience evidence", "Project evidence"],
      learningPath: `Use ${skill.name} in one real task and describe the problem, your action, and the result.`,
      readinessImpact: 4,
      estimatedEffort: "days",
      evidence: skill.evidence,
    });
  }
  return gaps.sort((left, right) => right.readinessImpact - left.readinessImpact || left.skill.localeCompare(right.skill)).slice(0, 12);
}

function metric(id: string, label: string, score: number, confidence: number, explanation: string): CareerMetric {
  const resolved = round(score);
  return { id, label, score: resolved, confidence: round(confidence * 100), status: resolved >= 75 ? "strong" : resolved >= 50 ? "developing" : "needs_attention", explanation };
}

function completeness(input: CareerIntelligenceInput): CareerIntelligenceReport["completeness"] {
  const document = input.document;
  const github = input.githubScan;
  const linkedIn = record(input.linkedinScan);
  const linkedInIntelligence = normalizeLinkedInIntelligenceProjection(input.linkedinScan);
  const portfolioLinked = (document.basics.links ?? []).some((link) => link.type === "portfolio" || link.type === "website");
  const portfolioScore = input.portfolio?.overallScore ?? (portfolioLinked ? 30 : 0);
  const resumeFields = [document.basics.name, document.basics.email, document.summary?.text, document.skills?.length, (document.experience?.length ?? 0) + (document.projects?.length ?? 0)].filter(Boolean).length;
  const githubScore = github ? round(45 + Math.min(25, (github.repoCount ?? 0) * 4) + Math.min(30, (github.contributionStats?.activeMonths ?? 0) * 5)) : document.basics.github ? 25 : 0;
  const linkedinScore = linkedInIntelligence?.overallScore ?? (Object.keys(linkedIn).length > 1 ? 75 : document.basics.linkedin ? 35 : 0);
  const rows = [
    { id: "resume", label: "Resume", score: resumeFields * 20, missing: resumeFields >= 5 ? null : "Complete identity, summary, skills, and evidence sections." },
    { id: "github", label: "GitHub", score: githubScore, missing: githubScore >= 70 ? null : "Add or refresh public project evidence." },
    { id: "linkedin", label: "LinkedIn", score: linkedinScore, missing: linkedinScore >= 70 ? null : "Confirm the LinkedIn URL and stored profile details." },
    { id: "projects", label: "Projects", score: round(Math.min(100, ((document.projects?.length ?? 0) + (input.generatedProjects?.length ?? 0)) * 34)), missing: (document.projects?.length ?? 0) ? null : "Add at least one evidence-backed project." },
    { id: "certifications", label: "Certifications", score: (document.certifications?.length ?? 0) ? 100 : 0, missing: (document.certifications?.length ?? 0) ? null : "Optional: add only relevant, completed certifications." },
    { id: "portfolio", label: "Portfolio", score: portfolioScore, missing: portfolioScore >= 70 ? null : input.portfolio ? "Resolve the highest-impact Portfolio Intelligence issues." : portfolioLinked ? "Analyze the linked portfolio to turn it into verified evidence." : "Add and analyze a portfolio or personal website." },
    { id: "applications", label: "Applications", score: round(Math.min(100, (input.applications?.length ?? 0) * 20)), missing: (input.applications?.length ?? 0) ? null : "Track a target application to connect career work to a real role." },
    { id: "interview", label: "Interview practice", score: round(Math.min(100, (input.interviews?.length ?? 0) * 34)), missing: (input.interviews?.length ?? 0) ? null : "Complete a resume-grounded interview simulation." },
  ];
  return rows.map((item) => ({ ...item, score: round(item.score) }));
}

function recommendations(input: CareerIntelligenceInput, profile: RoleProfile, gaps: CareerSkillGap[]): CareerRecommendation[] {
  const items: CareerRecommendation[] = gaps.slice(0, 5).map((gap, index) => ({
    id: `learning-${gap.id}`,
    kind: "learning",
    title: `Build ${gap.skill} evidence`,
    why: gap.whyItMatters,
    action: gap.learningPath,
    skill: gap.skill,
    priority: 100 - index * 5,
    effort: gap.estimatedEffort,
    impact: gap.readinessImpact,
    href: DOCS[gap.skill] ?? null,
    source: "role_baseline",
  }));
  const missing = new Set(gaps.map((gap) => gap.skill.toLowerCase()));
  const projectMatches = (input.projectCatalog ?? []).map((project) => ({
    project,
    matches: project.skills.filter((skill) => missing.has(skill.toLowerCase())).length,
  })).filter((entry) => entry.matches > 0).sort((left, right) => right.matches - left.matches).slice(0, 3);
  for (const [index, entry] of projectMatches.entries()) {
    items.push({
      id: `project-${entry.project.id}`,
      kind: "project",
      title: entry.project.title,
      why: `Builds evidence for ${entry.project.skills.filter((skill) => missing.has(skill.toLowerCase())).join(", ")}.`,
      action: entry.project.description,
      skill: entry.project.skills.find((skill) => missing.has(skill.toLowerCase())) ?? null,
      priority: 88 - index * 4,
      effort: entry.matches >= 3 ? "3-6 weeks" : "1-3 weeks",
      impact: Math.min(12, entry.matches * 4),
      href: entry.project.href ?? "/dashboard/github",
      source: entry.project.source,
    });
  }
  for (const [index, certification] of profile.certifications.entries()) {
    items.push({ id: `cert-${hash(certification.title).slice(0, 10)}`, kind: "certification", title: certification.title, why: `Optional external validation for ${profile.label}; practical evidence remains more important.`, action: "Review cost, prerequisites, and relevance before enrolling.", skill: null, priority: 45 - index, effort: "multi-session", impact: 3, href: certification.href, source: "role_baseline" });
  }
  if (!input.githubScan) items.push({ id: "connect-github", kind: "github", title: "Add GitHub evidence", why: "Public project activity is not available to verify technical claims.", action: "Add or refresh the GitHub URL found in your Base Resume.", skill: null, priority: 82, effort: "under 5 minutes", impact: 7, href: "/dashboard/github", source: "profile_evidence" });
  if (!input.document.basics.linkedin) items.push({ id: "add-linkedin", kind: "linkedin", title: "Add your LinkedIn URL", why: "Recruiter-facing profile evidence is missing.", action: "Add the profile URL to the Base Resume contact block; Talent Launch stores the URL without prohibited scraping.", skill: null, priority: 60, effort: "under 5 minutes", impact: 4, href: "/dashboard/linkedin", source: "profile_evidence" });
  if (!input.portfolio) items.push({ id: "analyze-portfolio", kind: "portfolio", title: "Analyze your portfolio evidence", why: "A portfolio link cannot verify claims until its public content has been safely analyzed.", action: "Import the public portfolio and review its project, accessibility, SEO, and recruiter-experience findings.", skill: null, priority: 76, effort: "5-10 minutes", impact: 7, href: "/dashboard/portfolio", source: "profile_evidence" });
  if (!(input.interviews?.length ?? 0)) items.push({ id: "practice-interview", kind: "interview", title: "Practice the resume claims", why: "No completed interview evidence is available.", action: "Complete one resume-grounded interview simulation for the target role.", skill: null, priority: 70, effort: "20 minutes", impact: 6, href: "/dashboard/checker", source: "profile_evidence" });
  return items.sort((left, right) => right.priority - left.priority).slice(0, 12);
}

function timeline(input: CareerIntelligenceInput): CareerIntelligenceReport["timeline"] {
  const rows: CareerIntelligenceReport["timeline"] = [];
  const addRange = (type: string, title: string, range: CanonicalDateRange | null, id: string) => rows.push({ id, type, title, subtitle: range?.display ?? null, occurredAt: range?.start?.value ?? null, confidence: range ? 85 : 60 });
  for (const entry of input.document.education ?? []) addRange("education", entry.credential ?? entry.institution ?? "Education", entry.dateRange, entry.id);
  for (const entry of input.document.experience ?? []) addRange("experience", entry.role ?? entry.organization ?? "Experience", entry.dateRange, entry.id);
  for (const entry of input.document.projects ?? []) addRange("project", entry.name || "Project", entry.dateRange, entry.id);
  for (const entry of input.document.certifications ?? []) rows.push({ id: entry.id, type: "certification", title: entry.name, subtitle: entry.issuer, occurredAt: entry.date?.value ?? null, confidence: entry.date ? 85 : 65 });
  for (const event of input.platformTimeline ?? []) rows.push({ id: event.id, type: event.type, title: event.title, subtitle: event.summary, occurredAt: event.occurredAt, confidence: 100 });
  for (const app of input.applications ?? []) rows.push({ id: `application-${app.id}`, type: "application", title: `${app.roleTitle} at ${app.company}`, subtitle: `${app.status}${app.matchScore != null ? ` - ${app.matchScore}% match` : ""}`, occurredAt: app.createdAt, confidence: app.matchScore ?? 100 });
  return rows.sort((left, right) => Date.parse(right.occurredAt ?? "0") - Date.parse(left.occurredAt ?? "0")).slice(0, 30);
}

function progress(input: CareerIntelligenceInput, score: number, now: Date): CareerIntelligenceReport["progress"] {
  const snapshots = (input.previousSnapshots ?? []).filter((item) => Number.isFinite(item.score) && Number.isFinite(Date.parse(item.createdAt))).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const atOrBefore = (days: number) => snapshots.find((item) => Date.parse(item.createdAt) <= now.getTime() - days * 86_400_000)?.score ?? null;
  const previous = snapshots[0]?.score ?? null;
  const week = atOrBefore(7);
  const month = atOrBefore(30);
  return { weeklyDelta: week == null ? null : signedRound(score - week), monthlyDelta: month == null ? null : signedRound(score - month), previousScore: previous };
}

export function runCareerIntelligence(input: CareerIntelligenceInput): CareerIntelligenceReport {
  const targetRole = normalizeCareerTargetRole(input.targetRole);
  if (!targetRole) throw new Error("A valid target role is required.");
  const now = input.now ?? new Date();
  const profile = roleProfile(targetRole, input.document);
  const skills = skillGraph(input, profile, now);
  const gaps = buildGaps(skills, profile);
  const completion = completeness(input);
  const resumeHealth = input.resumeReport?.overallScore.value ?? mean([
    categoryScore(input.resumeReport, "structure_completeness", 50),
    categoryScore(input.resumeReport, "content_writing", 50),
  ], 50);
  const atsReadiness = categoryScore(input.resumeReport, "ats_interoperability", 45);
  const resumeCompleteness = categoryScore(input.resumeReport, "structure_completeness", completion[0]?.score ?? 40);
  const skillEvidence = categoryScore(input.resumeReport, "skill_evidence", mean(skills.slice(0, 8).map((skill) => skill.evidenceScore), 30));
  const resumeProjectQuality = categoryScore(input.resumeReport, "project_quality", (input.document.projects?.length ?? 0) ? 55 : 20);
  const portfolioProjectQuality = input.portfolio?.scores.find((item) => item.id === "project_quality")?.score ?? null;
  const projectQuality = portfolioProjectQuality == null ? resumeProjectQuality : round(resumeProjectQuality * 0.65 + portfolioProjectQuality * 0.35);
  const technicalDepth = round(skillEvidence * 0.55 + projectQuality * 0.25 + (input.githubScan ? Math.min(100, 35 + (input.githubScan.repoCount ?? 0) * 5) : 20) * 0.2);
  const roleCoverage = profile.skills.length ? 100 - gaps.filter((gap) => gap.kind !== "unsupported").reduce((sum, gap) => sum + gap.readinessImpact, 0) : 50;
  const interviewScore = mean((input.interviews ?? []).map((item) => item.score ?? 0).filter((score) => score > 0), 35);
  const industryReadiness = round(atsReadiness * 0.2 + technicalDepth * 0.3 + projectQuality * 0.15 + roleCoverage * 0.2 + interviewScore * 0.15);
  const professional = categoryScore(input.resumeReport, "professional_basics", 45);
  const recruiterReadiness = round(resumeHealth * 0.35 + professional * 0.25 + atsReadiness * 0.2 + completion.find((item) => item.id === "linkedin")!.score * 0.1 + completion.find((item) => item.id === "portfolio")!.score * 0.1);
  const careerConfidence = round((input.resumeReport?.confidence.overall ?? 0.55) * 70 + Math.min(30, skills.filter((skill) => skill.evidenceScore >= 55).length * 4));
  const careerScore = round(resumeHealth * 0.2 + technicalDepth * 0.2 + industryReadiness * 0.25 + recruiterReadiness * 0.2 + mean(completion.map((item) => item.score), 0) * 0.15);
  const stage = inferStage(input.document, now);
  const sourceFingerprint = hash({
    resumeVersionId: input.resumeVersionId,
    report: input.resumeReport?.analysisId ?? null,
    targetRole,
    github: input.githubScan?.lastScannedAt ?? null,
    linkedin: normalizeLinkedInIntelligenceProjection(input.linkedinScan)?.generatedAt ?? record(input.linkedinScan).lastScannedAt ?? null,
    applications: input.applications?.map((item) => [item.id, item.status]),
    interviews: input.interviews?.map((item) => [item.id, item.score, item.completedAt]),
    projects: input.generatedProjects?.map((item) => item.id),
    portfolio: input.portfolio?.sourceFingerprint ?? null,
  });
  const metrics = [
    metric("career_health", "Career health", careerScore, careerConfidence / 100, "Weighted view of resume, evidence, role fit, recruiter readiness, and activity."),
    metric("resume_health", "Resume health", resumeHealth, input.resumeReport?.confidence.overall ?? 0.6, "Published Resume Intelligence score for the current Base Resume."),
    metric("technical_depth", "Technical depth", technicalDepth, careerConfidence / 100, "Evidence from skills, experience, projects, analyzed Portfolio content, and public GitHub activity."),
    metric("industry_readiness", "Industry readiness", industryReadiness, careerConfidence / 100, `Readiness against the ${targetRole} baseline and interview evidence.`),
    metric("recruiter_readiness", "Recruiter readiness", recruiterReadiness, careerConfidence / 100, "Clarity, professional basics, ATS interoperability, and recruiter-facing links."),
    metric("ats_readiness", "ATS readiness", atsReadiness, input.resumeReport?.confidence.overall ?? 0.6, "ATS interoperability from the current Resume Intelligence analysis."),
  ];
  const recs = recommendations(input, profile, gaps);
  const strongSkills = skills.filter((skill) => skill.evidenceScore >= 65).slice(0, 8).map((skill) => skill.name);
  const missingSkills = gaps.filter((gap) => gap.kind === "missing").map((gap) => gap.skill);
  const weakSkills = gaps.filter((gap) => gap.kind === "weak" || gap.kind === "unsupported" || gap.kind === "outdated").map((gap) => gap.skill);
  const insights: CareerIntelligenceReport["insights"] = [];
  if (strongSkills.length) insights.push({ id: "strongest-evidence", tone: "strength", text: `Your strongest visible evidence is in ${strongSkills.slice(0, 3).join(", ")}.`, evidence: skills.filter((skill) => strongSkills.slice(0, 3).includes(skill.name)).flatMap((skill) => skill.evidence).slice(0, 5) });
  if (gaps[0]) insights.push({ id: "priority-gap", tone: "opportunity", text: `${gaps[0].skill} is the highest-impact evidence gap for ${targetRole}.`, evidence: gaps[0].evidence.length ? gaps[0].evidence : gaps[0].missingFrom });
  const githubOnly = skills.find((skill) => skill.githubEvidence && !skill.resumeEvidence);
  if (githubOnly) insights.push({ id: "github-resume-gap", tone: "opportunity", text: `GitHub shows ${githubOnly.name}, but the Base Resume does not make that evidence visible.`, evidence: githubOnly.evidence });
  const unsupported = gaps.find((gap) => gap.kind === "unsupported");
  if (unsupported) insights.push({ id: "unsupported-claim", tone: "risk", text: `${unsupported.skill} is listed without project, experience, GitHub, or stored LinkedIn proof.`, evidence: unsupported.evidence });
  const linkedInIntelligence = normalizeLinkedInIntelligenceProjection(input.linkedinScan);
  const linkedinSeo = linkedInIntelligence?.scores.find((score) => score.id === "seo")?.score ?? null;
  if (linkedinSeo != null && linkedinSeo < 60) insights.push({ id: "linkedin-seo-gap", tone: "opportunity", text: `LinkedIn recruiter-search visibility is ${linkedinSeo}/100. Refresh role keywords using only supported Resume and project evidence.`, evidence: linkedInIntelligence?.targetKeywords.missing.slice(0, 5) ?? [] });
  if (input.portfolio && input.portfolio.overallScore < 70) insights.push({ id: "portfolio-health-gap", tone: "opportunity", text: `Portfolio health is ${input.portfolio.overallScore}/100. Resolve the highest-impact public evidence issue first.`, evidence: input.portfolio.recommendations.filter((item) => item.status === "pending").slice(0, 3).map((item) => item.title) });
  const roadmap: CareerIntelligenceReport["roadmap"] = [
    { id: "current", label: stage.currentPosition, status: "complete", action: `Current stage: ${stage.stage.replaceAll("_", " ")}`, href: null },
    { id: "gaps", label: "Close priority skill gaps", status: gaps.length ? "current" : "complete", action: gaps[0] ? `Start with ${gaps[0].skill}.` : "Core role evidence is covered.", href: null },
    { id: "learning", label: "Complete focused learning", status: gaps.length ? "next" : "complete", action: recs.find((item) => item.kind === "learning")?.action ?? "Maintain current skills.", href: recs.find((item) => item.kind === "learning")?.href ?? null },
    { id: "project", label: "Ship portfolio evidence", status: projectQuality >= 70 ? "complete" : "later", action: recs.find((item) => item.kind === "project")?.title ?? "Build one role-relevant project with visible quality evidence.", href: input.portfolio ? "/dashboard/portfolio" : recs.find((item) => item.kind === "project")?.href ?? "/dashboard/github" },
    { id: "resume", label: "Align resume evidence", status: resumeHealth >= 75 ? "complete" : "later", action: "Apply the current Resume Intelligence priority fixes.", href: "/dashboard/checker" },
    { id: "platforms", label: "Strengthen public proof", status: input.githubScan && input.document.basics.linkedin ? "complete" : "later", action: "Keep GitHub evidence current and LinkedIn details consistent.", href: "/dashboard/github" },
    { id: "interview", label: "Validate interview readiness", status: interviewScore >= 65 ? "complete" : "later", action: "Practice explaining the strongest and weakest resume claims.", href: "/dashboard/checker" },
    { id: "ready", label: "Job ready", status: careerScore >= 75 && industryReadiness >= 70 ? "complete" : "later", action: `Reach 75 career health and close core ${targetRole} gaps.`, href: "/dashboard/applications" },
  ];
  return {
    schemaVersion: "1.0.0",
    snapshotId: `career-${hash(`${input.resumeVersionId}:${sourceFingerprint}:${CAREER_INTELLIGENCE_VERSION}`).slice(0, 20)}`,
    engineVersion: CAREER_INTELLIGENCE_VERSION,
    generatedAt: now.toISOString(),
    sourceFingerprint,
    targetRole,
    profile: {
      stage: stage.stage,
      stageLabel: stage.stage.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase()),
      stageConfidence: round(stage.confidence * 100),
      currentPosition: stage.currentPosition,
      careerScore,
      careerConfidence,
      technicalConfidence: round(mean(skills.slice(0, 10).map((skill) => skill.confidence), 25)),
      technicalDepth,
      industryReadiness,
      recruiterReadiness,
      atsReadiness,
      resumeCompleteness,
    },
    metrics,
    skills,
    strongSkills,
    weakSkills,
    missingSkills,
    gaps,
    completeness: completion,
    recommendations: recs,
    roadmap,
    timeline: timeline(input),
    insights,
    progress: progress(input, careerScore, now),
    evidenceSummary: {
      resume: true,
      github: Boolean(input.githubScan),
      linkedin: Boolean(input.document.basics.linkedin || Object.keys(record(input.linkedinScan)).length),
      portfolio: Boolean(input.portfolio),
      applications: input.applications?.length ?? 0,
      interviews: input.interviews?.length ?? 0,
      projects: (input.document.projects?.length ?? 0) + (input.generatedProjects?.length ?? 0),
    },
    portfolio: input.portfolio ? {
      url: input.portfolio.url,
      overallScore: input.portfolio.overallScore,
      performance: input.portfolio.scores.find((item) => item.id === "performance")?.score ?? 0,
      accessibility: input.portfolio.scores.find((item) => item.id === "accessibility")?.score ?? 0,
      seo: input.portfolio.scores.find((item) => item.id === "seo")?.score ?? 0,
      projectQuality: input.portfolio.scores.find((item) => item.id === "project_quality")?.score ?? 0,
      verifiedProjects: input.portfolio.verification.verifiedProjects.filter((item) => item.sources.length > 1).length,
      priorityIssues: input.portfolio.recommendations.filter((item) => item.status === "pending").slice(0, 5).map((item) => item.title),
    } : null,
    limitations: [
      "Scores describe visible profile evidence, not candidate ability, employability, or hiring probability.",
      "Role requirements use a versioned Talent Launch baseline, not live labor-market demand.",
      "LinkedIn evidence is limited to user-provided or officially available data; Talent Launch does not scrape profiles.",
      "Recommendations never imply that a suggested skill, project, or certification has been completed.",
    ],
  };
}
