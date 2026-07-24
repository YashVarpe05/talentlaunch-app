import type {
  CanonicalBullet,
  CanonicalCustomSection,
  CanonicalDateRange,
  CanonicalEducation,
  CanonicalExperience,
  CanonicalLink,
  CanonicalNamedEntry,
  CanonicalProject,
} from "./resume-foundation";

const newId = () => globalThis.crypto.randomUUID();

export const createStructuredResumeId = () => newId();
export const resumeFieldText = (value: string | null | undefined) => value ?? "";

export function parseStructuredDateRange(
  start: string,
  end: string,
  isCurrent: boolean,
): CanonicalDateRange | null {
  if (!start && !end && !isCurrent) return null;
  const point = (value: string) => value
    ? { value, precision: value.length > 4 ? "month" as const : "year" as const }
    : null;
  return { start: point(start), end: isCurrent ? null : point(end), isCurrent, display: null };
}

export function parseStructuredBullets(
  value: string,
  previous: CanonicalBullet[],
): CanonicalBullet[] {
  return value
    .split(/\r?\n/)
    .map((entry) => entry.replace(/^[-*]\s*/, "").trim())
    .filter(Boolean)
    .map((entry, index) => ({
      id: previous[index]?.id ?? newId(),
      text: entry,
      evidenceRefs: previous[index]?.text === entry ? previous[index].evidenceRefs : [],
      sourceRefs: previous[index]?.text === entry ? previous[index].sourceRefs : [],
    }));
}

export function parseStructuredCustomItems(
  value: string,
  previous: CanonicalCustomSection["items"],
): CanonicalCustomSection["items"] {
  return value
    .split(/\r?\n/)
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry, index) => {
      const bullet = /^[-*]\s+/.test(entry);
      return {
        id: previous[index]?.id ?? newId(),
        kind: bullet ? "bullet" : "line",
        text: entry.replace(/^[-*]\s+/, ""),
        position: index,
      };
    });
}

function structuredLinkType(url: string): CanonicalLink["type"] {
  if (/linkedin\.com/i.test(url)) return "linkedin";
  if (/github\.com/i.test(url)) return "github";
  return "website";
}

export function parseStructuredLinks(
  value: string,
  previous: CanonicalLink[],
): CanonicalLink[] {
  return value
    .split(/[\n,]+/)
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((url, index) => {
      const before = previous.find((entry) => entry.url === url) ?? previous[index];
      const type = structuredLinkType(url);
      return {
        id: before?.id ?? newId(),
        type,
        url,
        label: before?.label || type,
        verificationStatus: before?.url === url ? before.verificationStatus : "user_confirmed",
        sourceRefs: before?.url === url ? before.sourceRefs : [],
      };
    });
}

export function parseCommaSeparatedValues(value: string): string[] {
  return value.split(",").map((entry) => entry.trim()).filter(Boolean);
}

export function createBlankExperience(): CanonicalExperience {
  return {
    id: newId(),
    organization: null,
    role: null,
    employmentType: "",
    location: null,
    dateRange: null,
    summary: null,
    bullets: [],
    skills: [],
    links: [],
    sourceRefs: [],
  };
}

export function createBlankProject(): CanonicalProject {
  return {
    id: newId(),
    name: "",
    role: null,
    organization: null,
    dateRange: null,
    description: null,
    bullets: [],
    technologies: [],
    links: [],
    sourceRefs: [],
  };
}

export function createBlankEducation(): CanonicalEducation {
  return {
    id: newId(),
    institution: null,
    credential: null,
    fieldOfStudy: null,
    location: null,
    dateRange: null,
    grade: null,
    honors: [],
    coursework: [],
    bullets: [],
    sourceRefs: [],
  };
}

export function createBlankNamedEntry(): CanonicalNamedEntry {
  return {
    id: newId(),
    name: "",
    issuer: null,
    date: null,
    description: null,
    links: [],
    sourceRefs: [],
  };
}

function copyLink(link: CanonicalLink): CanonicalLink {
  return {
    ...link,
    id: newId(),
    verificationStatus: "user_confirmed",
    sourceRefs: [],
  };
}

function copyBullet(bullet: CanonicalBullet): CanonicalBullet {
  return {
    ...bullet,
    id: newId(),
    evidenceRefs: [],
    sourceRefs: [],
  };
}

export function duplicateExperienceEntry(entry: CanonicalExperience): CanonicalExperience {
  return {
    ...entry,
    id: newId(),
    bullets: entry.bullets.map(copyBullet),
    links: entry.links.map(copyLink),
    sourceRefs: [],
  };
}

export function duplicateProjectEntry(entry: CanonicalProject): CanonicalProject {
  return {
    ...entry,
    id: newId(),
    bullets: entry.bullets.map(copyBullet),
    links: entry.links.map(copyLink),
    sourceRefs: [],
  };
}

export function duplicateEducationEntry(entry: CanonicalEducation): CanonicalEducation {
  return {
    ...entry,
    id: newId(),
    bullets: entry.bullets.map(copyBullet),
    sourceRefs: [],
  };
}

export function duplicateNamedEntry(entry: CanonicalNamedEntry): CanonicalNamedEntry {
  return {
    ...entry,
    id: newId(),
    links: entry.links.map(copyLink),
    sourceRefs: [],
  };
}

export function duplicateCustomSection(entry: CanonicalCustomSection): CanonicalCustomSection {
  return {
    ...entry,
    id: newId(),
    title: entry.title ? `${entry.title} Copy` : "Additional Information",
    items: entry.items.map((item, position) => ({
      ...item,
      id: newId(),
      position,
    })),
    sourceRefs: [],
  };
}

export function insertResumeEntryCopy<T>(
  entries: readonly T[],
  index: number,
  copy: T,
): T[] {
  const insertionIndex = Math.min(Math.max(index + 1, 0), entries.length);
  return [
    ...entries.slice(0, insertionIndex),
    copy,
    ...entries.slice(insertionIndex),
  ];
}

export function moveResumeEntry<T>(
  entries: readonly T[],
  index: number,
  direction: -1 | 1,
): T[] {
  const target = index + direction;
  if (index < 0 || index >= entries.length || target < 0 || target >= entries.length) {
    return [...entries];
  }
  const next = [...entries];
  const [entry] = next.splice(index, 1);
  next.splice(target, 0, entry);
  return next;
}

export function restoreRemovedResumeEntry<T extends { id: string }>(
  entries: readonly T[],
  entry: T,
  index: number,
): T[] {
  if (entries.some((candidate) => candidate.id === entry.id)) return [...entries];
  const insertionIndex = Math.min(Math.max(index, 0), entries.length);
  return [
    ...entries.slice(0, insertionIndex),
    entry,
    ...entries.slice(insertionIndex),
  ];
}

export function withCustomSectionPositions(
  entries: readonly CanonicalCustomSection[],
): CanonicalCustomSection[] {
  return entries.map((entry, position) => ({ ...entry, position }));
}
