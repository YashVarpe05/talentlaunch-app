import "server-only";

import { listLearningResourcesForSkills } from "./learning-catalog/repository";
import { SEED_LEARNING_RESOURCES } from "./learning-catalog/seed";
import { learningSkillKey, uniqueLearningSkills, type LearningResource } from "./learning-catalog/types";

export type { LearningResource } from "./learning-catalog/types";

export const LEARNING_RECOMMENDATIONS_VERSION = "2026.11.1";
export const MAX_LEARNING_SKILLS = 12;

export type LearningPickSlot = "course" | "video" | "certification" | "docs";
export type LearningPick = { slot: LearningPickSlot; resource: LearningResource; reason: string };
/** How many of a candidate's target jobs ask for the skill, when known. */
export type LearningDemand = { count: number; total: number };
export type SkillLearningRecommendation = {
  skill: string;
  demandReason: string | null;
  picks: LearningPick[];
};

const DAY_MS = 86_400_000;
const SLOT_KINDS: Record<LearningPickSlot, readonly LearningResource["kind"][]> = {
  course: ["course", "path"],
  video: ["video"],
  certification: ["certification"],
  docs: ["docs"],
};
const SLOT_ORDER: readonly LearningPickSlot[] = ["course", "video", "certification", "docs"];

const PROVIDER_LABELS: Readonly<Record<string, string>> = {
  nptel: "NPTEL",
  freecodecamp: "freeCodeCamp",
  cs50: "Harvard CS50",
  "cisco-netacad": "Cisco Networking Academy",
  "microsoft-learn": "Microsoft Learn",
  youtube: "YouTube",
  aws: "AWS",
  "google-cloud": "Google Cloud",
  "linux-foundation": "Linux Foundation",
  "android-developers": "Android Developers",
  "official-docs": "official documentation",
};

export function learningProviderLabel(provider: string): string {
  return PROVIDER_LABELS[provider] ?? provider;
}

function ageInDays(publishedAt: string | null, now: Date): number | null {
  const published = Date.parse(publishedAt ?? "");
  return Number.isFinite(published) ? Math.max(0, (now.getTime() - published) / DAY_MS) : null;
}

function recencyScore(publishedAt: string | null, now: Date): number {
  const age = ageInDays(publishedAt, now);
  if (age === null) return 0;
  return age <= 365 ? 20 : age <= 730 ? 10 : 0;
}

function matchesSkill(resource: LearningResource, key: string): boolean {
  return resource.skills.some((skill) => learningSkillKey(skill) === key);
}

/**
 * Deterministic score inside one slot. Free beats paid, a certificate beats
 * none, recent beats old, and a resource built around the skill (listed
 * first, few other skills) beats one that only touches it.
 */
export function learningResourceScore(resource: LearningResource, skill: string, now = new Date()): number {
  const key = learningSkillKey(skill);
  const primary = resource.skills[0] !== undefined && learningSkillKey(resource.skills[0]) === key ? 10 : 0;
  const level = resource.level === "beginner" ? 5 : resource.level === "intermediate" ? 3 : 0;
  const views = Number(resource.metadata.viewCount);
  const catalogPopularity = Number(resource.metadata.popularity);
  const popularity = resource.kind === "video" && Number.isFinite(views) && views > 0
    ? Math.min(10, Math.log10(views + 1) * 1.5)
    : Number.isFinite(catalogPopularity) ? Math.min(5, Math.max(0, catalogPopularity * 5)) : 0;
  // A resource tagged with fewer skills is more focused on this one.
  const focus = Math.max(0, 4 - resource.skills.length);
  return (resource.isFree ? 100 : 0) + (resource.hasCertificate ? 40 : 0) + recencyScore(resource.publishedAt, now) + primary + level + popularity + focus;
}

function eligible(resource: LearningResource, slot: LearningPickSlot, now: Date): boolean {
  if (!SLOT_KINDS[slot].includes(resource.kind)) return false;
  if (slot !== "video") return true;
  if (resource.metadata.evergreen === true) return true;
  const age = ageInDays(resource.publishedAt, now);
  return age !== null && age <= 730;
}

function compare(skill: string, now: Date) {
  return (left: LearningResource, right: LearningResource) =>
    learningResourceScore(right, skill, now) - learningResourceScore(left, skill, now)
    // On a tie the shorter title is usually the general entry point ("Azure Fundamentals").
    || left.title.length - right.title.length
    || left.title.localeCompare(right.title)
    || `${left.provider}:${left.externalId}`.localeCompare(`${right.provider}:${right.externalId}`);
}

function month(iso: string | null): string | null {
  const parsed = Date.parse(iso ?? "");
  return Number.isFinite(parsed) ? new Date(parsed).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" }) : null;
}

function pickReason(slot: LearningPickSlot, resource: LearningResource, skill: string, now: Date): string {
  const provider = learningProviderLabel(resource.provider);
  const institution = typeof resource.metadata.institution === "string" ? ` (${resource.metadata.institution})` : "";
  const certificateNote = typeof resource.metadata.certificateNote === "string" ? ` ${resource.metadata.certificateNote}` : "";
  const recent = recencyScore(resource.publishedAt, now) === 20 ? ", updated in the last year" : "";
  if (slot === "docs") return `The official ${skill} reference, useful alongside any course.`;
  if (slot === "video") {
    const channel = typeof resource.metadata.channelTitle === "string" ? ` by ${resource.metadata.channelTitle}` : "";
    const length = resource.durationMinutes ? `${resource.durationMinutes} min` : "Free";
    return `${length} free video${channel}, published ${month(resource.publishedAt) ?? "recently"}.`;
  }
  if (slot === "certification") {
    return resource.isFree
      ? `Free ${skill} certification from ${provider}${institution}${recent}.`
      : `Recognised ${skill} certification from ${provider}${recent}; the exam is paid, so take it after the free course.`;
  }
  const kind = resource.kind === "path" ? "learning path" : "course";
  const certificate = resource.hasCertificate ? " with a certificate" : "";
  return `${resource.isFree ? "Free" : "Paid"} ${kind}${certificate} from ${provider}${institution}${recent}.${certificateNote}`;
}

export function demandReason(demand: LearningDemand | undefined): string | null {
  if (!demand || demand.total <= 0 || demand.count <= 0) return null;
  return `Required by ${Math.min(demand.count, demand.total)} of your top ${demand.total} jobs.`;
}

/**
 * Pick learning for each skill gap from a catalog. Pure and deterministic: per
 * skill one free course or path, one recent video, one certification if one
 * exists, and the official docs. A slot with no matching resource is omitted.
 */
export function recommendLearningFromCatalog(
  skills: readonly string[],
  catalog: readonly LearningResource[],
  options: { now?: Date; demand?: Readonly<Record<string, LearningDemand>> } = {},
): SkillLearningRecommendation[] {
  const now = options.now ?? new Date();
  const demand = new Map(Object.entries(options.demand ?? {}).map(([skill, value]) => [learningSkillKey(skill), value]));
  return uniqueLearningSkills(skills).slice(0, MAX_LEARNING_SKILLS).map((skill) => {
    const key = learningSkillKey(skill);
    const matching = catalog.filter((resource) => matchesSkill(resource, key));
    const picks: LearningPick[] = [];
    for (const slot of SLOT_ORDER) {
      const best = matching.filter((resource) => eligible(resource, slot, now)).sort(compare(skill, now))[0];
      if (best) picks.push({ slot, resource: best, reason: pickReason(slot, best, skill, now) });
    }
    const why = demandReason(demand.get(key));
    return { skill, demandReason: why, picks: why ? picks.map((pick) => ({ ...pick, reason: `${why} ${pick.reason}` })) : picks };
  });
}

/** Seed plus stored rows, one per (provider, external id); stored rows win. */
export function mergeLearningCatalogs(stored: readonly LearningResource[], seed: readonly LearningResource[] = SEED_LEARNING_RESOURCES): LearningResource[] {
  const merged = new Map<string, LearningResource>();
  for (const resource of [...seed, ...stored]) merged.set(`${resource.provider}:${resource.externalId}`, resource);
  return [...merged.values()];
}

/**
 * Learning recommendations for a list of skills, for any surface: Career
 * dashboard gaps, job-card missing skills, application intelligence. Reads
 * the synced catalog and falls back to the curated seed when the database is
 * unavailable, so it never fails a page.
 */
export async function recommendLearningForSkills(
  skills: string[],
  options: { now?: Date; demand?: Readonly<Record<string, LearningDemand>> } = {},
): Promise<SkillLearningRecommendation[]> {
  const wanted = uniqueLearningSkills(skills).slice(0, MAX_LEARNING_SKILLS);
  if (!wanted.length) return [];
  const stored = await listLearningResourcesForSkills(wanted).catch(() => []);
  return recommendLearningFromCatalog(wanted, mergeLearningCatalogs(stored), options);
}
