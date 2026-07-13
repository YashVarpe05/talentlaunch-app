import type {
  CanonicalDateRange,
  CanonicalNamedEntry,
  CanonicalResumeDocument,
  CanonicalResumeItem,
  CanonicalResumeSection,
} from "./resume-foundation";

export type ResumeTemplateEntry = {
  id: string;
  primary: string | null;
  secondary: string | null;
  meta: string | null;
  detail: string | null;
  bullets: string[];
  tags: string[];
  links: string[];
};

export type ResumeTemplateSection = {
  id: string;
  type: CanonicalResumeSection["type"];
  heading: string;
  entries: ResumeTemplateEntry[];
};

export type ResumeTemplateModel = {
  name: string;
  headline: string | null;
  contact: string[];
  sections: ResumeTemplateSection[];
};

const clean = (value: string | null | undefined) => String(value ?? "").replace(/\s+/g, " ").trim();
const plain = (value: string | null | undefined) => clean(value)
  .replace(/^#+\s*/, "")
  .replace(/[*_`]/g, "")
  .replace(/\(\s*\)/g, "")
  .replace(/\s{2,}/g, " ")
  .trim();
const join = (...values: Array<string | null | undefined>) => values.map(plain).filter(Boolean).join(" | ") || null;
const categoryLabel = (value: string) => value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());

function displayDate(range: CanonicalDateRange | null | undefined): string | null {
  if (!range) return null;
  if (clean(range.display)) return clean(range.display);
  const start = range.start?.value ?? "";
  const end = range.isCurrent ? "Present" : range.end?.value ?? "";
  return join(start, end);
}

function projectName(name: string): string {
  const value = plain(name);
  const parts = value.split("|").map((part) => part.trim()).filter(Boolean);
  return parts[0] ?? value;
}

function projectRole(name: string, technologies: string[]): string | null {
  const parts = plain(name).split("|").map((part) => part.trim()).filter(Boolean).slice(1);
  return parts.find((part) => {
    if (/^(?:https?:\/\/|www\.)/i.test(part) || /\b(?:19|20)\d{2}\b/.test(part)) return false;
    const normalized = part.toLowerCase();
    const technologyMatches = technologies.filter((technology) => normalized.includes(plain(technology).toLowerCase())).length;
    return technologyMatches < Math.min(2, technologies.length || 2);
  }) ?? null;
}

function gradeLabel(value: string | null | undefined): string | null {
  const grade = plain(value);
  if (!grade) return null;
  return /^(?:cgpa|gpa|grade|percentage)\b/i.test(grade) ? grade : `Grade: ${grade}`;
}

function genericEntries(items: CanonicalResumeItem[]): ResumeTemplateEntry[] {
  const entries: ResumeTemplateEntry[] = [];
  for (const item of [...items].sort((left, right) => left.position - right.position)) {
    const text = plain(item.text);
    if (!text) continue;
    if (item.kind === "bullet" && entries.length) {
      entries[entries.length - 1].bullets.push(text);
    } else {
      entries.push({ id: item.id, primary: null, secondary: null, meta: null, detail: text, bullets: [], tags: [], links: [] });
    }
  }
  return entries;
}

function namedEntries(values: CanonicalNamedEntry[]): ResumeTemplateEntry[] {
  return values.map((entry) => ({
    id: entry.id,
    primary: plain(entry.name) || null,
    secondary: plain(entry.issuer) || null,
    meta: clean(entry.date?.value) || null,
    detail: plain(entry.description) || null,
    bullets: [],
    tags: [],
    links: [],
  }));
}

export function isDuplicateResumeIdentitySection(
  document: CanonicalResumeDocument,
  section: Pick<CanonicalResumeSection, "heading" | "items">,
): boolean {
  const name = clean(document.basics.name).toLowerCase();
  if (!name) return false;
  const heading = clean(section.heading).toLowerCase();
  const content = section.items.map((entry) => clean(entry.text)).join(" ").toLowerCase();
  const hasName = heading === name || content.replace(/[#*_`]/g, "").includes(name);
  const contactValues = [document.basics.email, document.basics.phone, document.basics.linkedin, document.basics.github]
    .map((entry) => clean(entry).toLowerCase())
    .filter(Boolean);
  return content.length < 600 && hasName && contactValues.some((entry) => content.includes(entry));
}

function sectionEntries(document: CanonicalResumeDocument, section: CanonicalResumeSection): ResumeTemplateEntry[] {
  if (section.type === "summary" && document.summary?.text) {
    return [{ id: document.summary.id, primary: null, secondary: null, meta: null, detail: plain(document.summary.text), bullets: [], tags: [], links: [] }];
  }
  if (section.type === "skills" && document.skills?.length) {
    const groups = new Map<string, typeof document.skills>();
    for (const skill of document.skills) {
      const category = clean(skill.category) || "Skills";
      groups.set(category, [...(groups.get(category) ?? []), skill]);
    }
    if (groups.size > 4) {
      return [{
        id: "skills-all",
        primary: null,
        secondary: null,
        meta: null,
        detail: [...new Set(document.skills.map((skill) => plain(skill.displayName)).filter(Boolean))].join(", "),
        bullets: [],
        tags: [],
        links: [],
      }];
    }
    return [...groups].map(([category, skills]) => ({
      id: `skills-${category.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      primary: groups.size > 1 ? categoryLabel(category) : null,
      secondary: null,
      meta: null,
      detail: skills.map((skill) => plain(skill.displayName)).filter(Boolean).join(", "),
      bullets: [],
      tags: [],
      links: [],
    }));
  }
  if (section.type === "experience" && document.experience?.length) {
    return document.experience.map((entry) => ({
      id: entry.id,
      primary: plain(entry.role) || null,
      secondary: join(entry.organization, entry.location),
      meta: displayDate(entry.dateRange),
      detail: plain(entry.summary) || null,
      bullets: entry.bullets.map((bullet) => plain(bullet.text)).filter(Boolean),
      tags: [],
      links: [],
    }));
  }
  if (section.type === "projects" && document.projects?.length) {
    return document.projects.map((entry) => ({
      id: entry.id,
      primary: projectName(entry.name) || null,
      secondary: join(entry.role || projectRole(entry.name, entry.technologies), entry.organization),
      meta: displayDate(entry.dateRange),
      detail: plain(entry.description) || null,
      bullets: entry.bullets.map((bullet) => plain(bullet.text)).filter(Boolean),
      tags: entry.technologies.map(plain).filter(Boolean),
      links: entry.links.map((link) => plain(link.url)).filter(Boolean),
    }));
  }
  if (section.type === "education" && document.education?.length) {
    return document.education.map((entry) => ({
      id: entry.id,
      primary: join(entry.credential, entry.fieldOfStudy),
      secondary: join(entry.institution, entry.location),
      meta: displayDate(entry.dateRange),
      detail: join(gradeLabel(entry.grade), ...entry.honors, ...entry.coursework),
      bullets: entry.bullets.map((bullet) => plain(bullet.text)).filter(Boolean),
      tags: [],
      links: [],
    }));
  }
  if (section.type === "volunteering" && document.volunteering?.length) {
    return document.volunteering.map((entry) => ({
      id: entry.id,
      primary: plain(entry.role) || null,
      secondary: join(entry.organization, entry.location),
      meta: displayDate(entry.dateRange),
      detail: plain(entry.summary) || null,
      bullets: entry.bullets.map((bullet) => plain(bullet.text)).filter(Boolean),
      tags: [],
      links: [],
    }));
  }
  const named = section.type === "certifications" ? document.certifications
    : section.type === "awards" ? document.awards
      : section.type === "publications" ? document.publications
        : section.type === "languages" ? document.languages
          : null;
  if (named?.length) return namedEntries(named);
  const custom = document.customSections?.find((entry) => entry.id === section.id || clean(entry.title).toLowerCase() === clean(section.heading).toLowerCase());
  return genericEntries(custom?.items ?? section.items);
}

function normalizeEntry(entry: ResumeTemplateEntry): ResumeTemplateEntry {
  const primary = plain(entry.primary) || null;
  const secondaryValue = plain(entry.secondary) || null;
  const secondary = secondaryValue?.toLowerCase() === primary?.toLowerCase() ? null : secondaryValue;
  const detailValue = plain(entry.detail) || null;
  const detail = [primary, secondary].some((value) => value && value.toLowerCase() === detailValue?.toLowerCase()) ? null : detailValue;
  const used = new Set([primary, secondary, detail].filter((value): value is string => Boolean(value)).map((value) => value.toLowerCase()));
  return {
    ...entry,
    primary,
    secondary,
    detail,
    bullets: entry.bullets.map(plain).filter((value) => value && !used.has(value.toLowerCase())),
    tags: [...new Set(entry.tags.map(plain).filter(Boolean))],
    links: [...new Set(entry.links.map(plain).filter(Boolean))],
  };
}

export function buildResumeTemplateModel(document: CanonicalResumeDocument): ResumeTemplateModel {
  const links = document.basics.links
    ?.filter((link) => link.type !== "github" || clean(link.url).replace(/^https?:\/\/(?:www\.)?github\.com\//i, "").split("/").filter(Boolean).length === 1)
    .map((link) => clean(link.url))
    .filter(Boolean) ?? [];
  const profileLinks = [clean(document.basics.linkedin), clean(document.basics.github), ...links].filter(Boolean);
  const contact = [
    clean(document.basics.email),
    clean(document.basics.phone),
    clean(document.basics.location?.display),
    ...profileLinks,
  ].filter((value, index, values) => Boolean(value) && values.findIndex((candidate) => contactKey(candidate) === contactKey(value)) === index);
  const sections = [...document.sections]
    .sort((left, right) => left.position - right.position)
    .filter((section) => !isDuplicateResumeIdentitySection(document, section))
    .map((section) => ({ ...section, entries: sectionEntries(document, section).map(normalizeEntry) }))
    .filter((section) => section.entries.length > 0)
    .map(({ entries, ...section }) => ({ ...section, entries }));
  return {
    name: clean(document.basics.name) || "Resume",
    headline: /[A-Za-z0-9]/.test(plain(document.basics.headline)) ? plain(document.basics.headline) : null,
    contact,
    sections,
  };
}

function contactKey(value: string): string {
  return clean(value).toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "");
}
