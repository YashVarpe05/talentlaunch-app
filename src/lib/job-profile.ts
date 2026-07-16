import { createHash } from "node:crypto";
import { findKnownResumeSkills } from "./resume-skill-taxonomy";
import { textHasSkill } from "./skill-match";

export const JOB_PROFILE_SCHEMA_VERSION = "1.0";

export type JobProfileSourceKind = "text" | "pdf" | "docx" | "url";
export type JobRequirementPriority = "required" | "preferred" | "optional";

export type JobProfileSkill = {
  name: string;
  priority: JobRequirementPriority;
  evidence: string;
};

export type NormalizedJobProfile = {
  schemaVersion: typeof JOB_PROFILE_SCHEMA_VERSION;
  generatedAt: string;
  sourceFingerprint: string;
  source: {
    kind: JobProfileSourceKind;
    label: string;
    url: string | null;
  };
  target: {
    company: string | null;
    roleTitle: string | null;
    location: string | null;
    employmentType: string | null;
    seniority: "intern" | "entry" | "mid" | "senior" | "lead" | "manager" | null;
  };
  skills: JobProfileSkill[];
  responsibilities: string[];
  qualifications: string[];
  requiredExperienceYears: number | null;
  educationRequirement: string | null;
  confidence: {
    overall: number;
    target: number;
    requirements: number;
  };
  warnings: string[];
};

export type JobProfileConfirmation = {
  profile: NormalizedJobProfile;
  confirmedAt: string;
};

type JobProfileHints = {
  company?: string | null;
  roleTitle?: string | null;
  location?: string | null;
  employmentType?: string | null;
};

const REQUIRED = /\b(required|must|minimum|at least|proficien(?:t|cy)|strong experience|strong knowledge|hands-on)\b/i;
const PREFERRED = /\b(preferred|nice to have|bonus|desirable|a plus|good to have)\b/i;
const RESPONSIBILITY = /\b(responsibilit|you will|you'll|the role will|duties include|day.to.day|build|develop|design|implement|own|lead|collaborate|deliver|maintain)\b/i;
const QUALIFICATION = /\b(required|preferred|qualification|degree|bachelor|master|years? of experience|proficien|knowledge of|experience with)\b/i;
const EDUCATION = /\b(?:bachelor'?s?|master'?s?|b\.?tech|m\.?tech|university degree|college degree|ph\.?d)\b/i;

export function buildJobProfile(input: {
  jobDescription: string;
  source?: { kind?: JobProfileSourceKind; label?: string; url?: string | null };
  hints?: JobProfileHints;
  generatedAt?: string;
}): NormalizedJobProfile {
  const jobDescription = normalizeText(input.jobDescription);
  const sentences = splitSentences(jobDescription);
  const hints = input.hints ?? {};
  const company = cleanHint(hints.company);
  const roleTitle = cleanHint(hints.roleTitle);
  const location = cleanHint(hints.location) ?? inferLocation(jobDescription);
  const employmentType = cleanHint(hints.employmentType) ?? inferEmploymentType(jobDescription);
  const skills = findKnownResumeSkills(jobDescription).map((name) => {
    const matching = sentences.filter((sentence) => textHasSkill(sentence, name));
    const priority = matching.some((sentence) => REQUIRED.test(sentence))
      ? "required"
      : matching.some((sentence) => PREFERRED.test(sentence))
        ? "preferred"
        : "optional";
    return { name, priority, evidence: (matching[0] ?? name).slice(0, 280) } satisfies JobProfileSkill;
  }).sort((a, b) => priorityRank(a.priority) - priorityRank(b.priority) || a.name.localeCompare(b.name));
  const responsibilities = unique(sentences.filter((sentence) => RESPONSIBILITY.test(sentence))).slice(0, 12);
  const qualifications = unique(sentences.filter((sentence) => QUALIFICATION.test(sentence))).slice(0, 12);
  const educationRequirement = qualifications.find((sentence) => EDUCATION.test(sentence)) ?? null;
  const requiredExperienceYears = readRequiredYears(jobDescription);
  const targetSignals = Number(Boolean(company)) + Number(Boolean(roleTitle)) + Number(Boolean(location)) + Number(Boolean(employmentType));
  const requirementsSignals = skills.length + responsibilities.length + qualifications.length;
  const targetConfidence = clamp(targetSignals * 25);
  const requirementsConfidence = clamp(35 + Math.min(jobDescription.length / 20, 30) + Math.min(requirementsSignals * 3, 35));
  const overall = clamp(Math.round(targetConfidence * 0.35 + requirementsConfidence * 0.65));
  const warnings = [
    !roleTitle ? "Confirm the role title before using this job for tailoring." : null,
    !company ? "Confirm the company before saving this job." : null,
    jobDescription.length < 300 ? "The job description is short, so requirement coverage may be incomplete." : null,
    skills.length === 0 ? "No skills from the current TalentLaunch taxonomy were detected." : null,
    responsibilities.length === 0 ? "No clear responsibilities were detected. Review the source text before continuing." : null,
  ].filter((value): value is string => Boolean(value));

  const sourceKind = input.source?.kind ?? "text";
  const sourceLabel = cleanHint(input.source?.label) ?? (sourceKind === "url" ? "Public job page" : "Pasted job description");
  const sourceUrl = sourceKind === "url" && input.source?.url ? input.source.url : null;
  const fingerprint = createHash("sha256").update(JSON.stringify({ jobDescription, company, roleTitle, location, employmentType })).digest("hex");

  return {
    schemaVersion: JOB_PROFILE_SCHEMA_VERSION,
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    sourceFingerprint: fingerprint,
    source: { kind: sourceKind, label: sourceLabel, url: sourceUrl },
    target: { company, roleTitle, location, employmentType, seniority: inferSeniority(`${roleTitle ?? ""}\n${jobDescription}`) },
    skills,
    responsibilities,
    qualifications,
    requiredExperienceYears,
    educationRequirement,
    confidence: { overall, target: targetConfidence, requirements: requirementsConfidence },
    warnings,
  };
}

export function confirmJobProfile(profile: NormalizedJobProfile, confirmedAt = new Date().toISOString()): JobProfileConfirmation {
  return { profile, confirmedAt };
}

export function readJobProfileConfirmation(metadata: Record<string, unknown>): JobProfileConfirmation | null {
  const value = metadata.jobProfile;
  if (!isRecord(value) || typeof value.confirmedAt !== "string" || !Number.isFinite(Date.parse(value.confirmedAt))) return null;
  const profile = value.profile;
  if (!isRecord(profile) || profile.schemaVersion !== JOB_PROFILE_SCHEMA_VERSION || typeof profile.sourceFingerprint !== "string" || !/^[0-9a-f]{64}$/.test(profile.sourceFingerprint)) return null;
  if (!isRecord(profile.target) || !isRecord(profile.source) || !Array.isArray(profile.skills) || !Array.isArray(profile.responsibilities) || !Array.isArray(profile.qualifications) || !isRecord(profile.confidence) || !Array.isArray(profile.warnings)) return null;
  return value as JobProfileConfirmation;
}

export function isCurrentJobProfileConfirmation(metadata: Record<string, unknown>, profile: NormalizedJobProfile): boolean {
  return readJobProfileConfirmation(metadata)?.profile.sourceFingerprint === profile.sourceFingerprint;
}

function normalizeText(value: string): string {
  return value.replace(/\r\n/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

function splitSentences(value: string): string[] {
  return value
    .split(/\r?\n|(?<=[.!?;])\s+/)
    .map((sentence) => sentence.replace(/^[-*\u2022\s]+/, "").replace(/\s+/g, " ").trim())
    .filter((sentence) => sentence.length >= 12);
}

function cleanHint(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  return value.replace(/\s+/g, " ").trim().slice(0, 200) || null;
}

function priorityRank(priority: JobRequirementPriority): number {
  return priority === "required" ? 0 : priority === "preferred" ? 1 : 2;
}

function readRequiredYears(value: string): number | null {
  const values = [...value.matchAll(/\b(\d{1,2})\s*(?:\+|(?:-|to)\s*\d{1,2})?\s*years?\b/gi)]
    .map((match) => Number(match[1]))
    .filter((years) => years >= 0 && years <= 30);
  return values.length ? Math.max(...values) : null;
}

function inferSeniority(value: string): NormalizedJobProfile["target"]["seniority"] {
  if (/\b(intern|internship|trainee)\b/i.test(value)) return "intern";
  if (/\b(junior|entry.level|graduate|associate|fresher)\b/i.test(value)) return "entry";
  if (/\b(principal|staff|lead|architect)\b/i.test(value)) return "lead";
  if (/\b(manager|head of|director)\b/i.test(value)) return "manager";
  if (/\b(senior|sr\.?|expert)\b/i.test(value)) return "senior";
  if (/\b(mid.level|intermediate)\b/i.test(value)) return "mid";
  return null;
}

function inferLocation(value: string): string | null {
  if (/\bremote\b/i.test(value)) return "Remote";
  if (/\bhybrid\b/i.test(value)) return "Hybrid";
  if (/\b(on.?site|in office)\b/i.test(value)) return "On-site";
  return null;
}

function inferEmploymentType(value: string): string | null {
  if (/\bfull[ -]?time\b/i.test(value)) return "Full-time";
  if (/\bpart[ -]?time\b/i.test(value)) return "Part-time";
  if (/\b(contract|contractor)\b/i.test(value)) return "Contract";
  if (/\b(intern|internship)\b/i.test(value)) return "Internship";
  return null;
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

function clamp(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}
