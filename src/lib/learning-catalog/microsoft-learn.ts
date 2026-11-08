import "server-only";

import { assertSafeOutboundUrl } from "../network-security";
import { findKnownResumeSkills } from "../resume-skill-taxonomy";
import { uniqueLearningSkills, type LearningResource, type LearningResourceLevel } from "./types";

export const MICROSOFT_LEARN_CATALOG_URL = "https://learn.microsoft.com/api/catalog/?type=certifications,learningPaths&locale=en-us";

type CatalogItem = Record<string, unknown>;
export type MicrosoftLearnCatalogPayload = { certifications?: unknown; learningPaths?: unknown };

/**
 * The catalog has no free-text skills field; it tags items with product and
 * subject slugs. These map onto the skill taxonomy (canonical names) or onto
 * the role-baseline skills Career Intelligence uses ("Cloud", "AI").
 * Unmapped slugs are dropped; findKnownResumeSkills on the title covers the rest.
 */
const SLUG_SKILLS: Readonly<Record<string, readonly string[]>> = {
  azure: ["Azure", "Cloud"],
  "azure-kubernetes-service": ["Kubernetes"],
  "azure-devops": ["DevOps", "CI/CD"],
  "azure-functions": ["Serverless"],
  "azure-sql-database": ["SQL"],
  "sql-server": ["SQL Server", "SQL"],
  "azure-cosmos-db": ["NoSQL"],
  "azure-monitor": ["Monitoring"],
  github: ["GitHub", "Git"],
  "github-copilot": ["GitHub"],
  dotnet: [".NET"],
  "power-bi": ["Power BI", "Data Visualization"],
  fabric: ["Data Engineering"],
  "artificial-intelligence": ["AI"],
  "machine-learning": ["Machine Learning"],
  security: ["Security"],
  "cloud-security": ["Security"],
  "identity-access": ["Security"],
  "threat-protection": ["Security"],
  "cloud-computing": ["Cloud"],
  devops: ["DevOps"],
  "data-analytics": ["Data Analysis"],
  "data-engineering": ["Data Engineering"],
  databases: ["SQL"],
  networking: ["Networking"],
  "site-reliability-engineering": ["Site Reliability"],
  "app-development": ["Software Development"],
  "custom-app-development": ["Software Development"],
};

// Retired credential families the catalog still lists.
const RETIRED_CERTIFICATION = /^(MCSA|MCSE|MCSD|MTA)\b/;

const LEVELS: readonly LearningResourceLevel[] = ["beginner", "intermediate", "advanced"];

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

/** Drop the catalog's tracking parameter so stored URLs are stable. */
function cleanUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.hostname !== "learn.microsoft.com") return null;
    url.searchParams.delete("WT.mc_id");
    return url.toString();
  } catch {
    return null;
  }
}

function level(value: unknown): LearningResourceLevel | null {
  const levels = strings(value);
  return LEVELS.find((item) => levels.includes(item)) ?? null;
}

function isoDate(value: unknown): string | null {
  const parsed = Date.parse(text(value));
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

/**
 * Title skills first, so the skill a resource is about ranks as its primary
 * skill. Descriptions are not scanned: they mention neighbouring tools
 * ("experience with Python") that the resource does not teach.
 */
function mapSkills(item: CatalogItem): string[] {
  const title = text(item.title);
  const fromTitle = findKnownResumeSkills(title);
  // Title words like "AI" are not taxonomy skills but are role-baseline gaps.
  if (/\bAI\b/.test(title)) fromTitle.push("AI");
  const slugs = [...strings(item.products), ...strings(item.subjects)];
  const skills = [...fromTitle, ...slugs.flatMap((slug) => SLUG_SKILLS[slug] ?? [])];
  if (skills.includes("Azure")) skills.push("Cloud");
  return uniqueLearningSkills(skills).slice(0, 8);
}

function normalizeItem(item: CatalogItem, kind: "certification" | "path", verifiedAt: string): LearningResource | null {
  const uid = text(item.uid);
  const title = text(item.title).trim();
  const url = cleanUrl(text(item.url));
  if (!uid || !title || !url) return null;
  if (kind === "certification" && RETIRED_CERTIFICATION.test(title)) return null;
  const skills = mapSkills(item);
  if (!skills.length) return null;
  const duration = Number(item.duration_in_minutes);
  return {
    provider: "microsoft-learn",
    externalId: uid.slice(0, 300),
    title: title.slice(0, 300),
    url,
    kind,
    skills,
    level: level(item.levels),
    // Learning paths are free; certification exams are paid.
    isFree: kind === "path",
    hasCertificate: kind === "certification",
    durationMinutes: kind === "path" && Number.isFinite(duration) && duration > 0 ? Math.round(duration) : null,
    publishedAt: isoDate(item.last_modified),
    lastVerifiedAt: verifiedAt,
    metadata: kind === "certification"
      ? { certificationType: text(item.certification_type) || null }
      : { modules: Number(item.number_of_children) || null, popularity: Number.isFinite(Number(item.popularity)) ? Number(item.popularity) : null },
  };
}

/** Map the public catalog response onto learning resources. Pure. */
export function normalizeMicrosoftLearnCatalog(payload: MicrosoftLearnCatalogPayload, now = new Date()): LearningResource[] {
  const verifiedAt = now.toISOString();
  const items = (value: unknown) => (Array.isArray(value) ? value : []).filter((item): item is CatalogItem => Boolean(item) && typeof item === "object");
  return [
    ...items(payload.certifications).map((item) => normalizeItem(item, "certification", verifiedAt)),
    ...items(payload.learningPaths).map((item) => normalizeItem(item, "path", verifiedAt)),
  ].filter((item): item is LearningResource => item !== null);
}

export async function fetchMicrosoftLearnCatalog(fetchImpl: typeof fetch = fetch, now = new Date()): Promise<LearningResource[]> {
  const url = await assertSafeOutboundUrl(MICROSOFT_LEARN_CATALOG_URL);
  const response = await fetchImpl(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(30_000), cache: "no-store" });
  if (!response.ok) throw new Error(`Microsoft Learn catalog returned ${response.status}.`);
  return normalizeMicrosoftLearnCatalog(await response.json() as MicrosoftLearnCatalogPayload, now);
}
