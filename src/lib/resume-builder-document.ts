import type {
  CanonicalBullet,
  CanonicalCustomSection,
  CanonicalEducation,
  CanonicalExperience,
  CanonicalLink,
  CanonicalNamedEntry,
  CanonicalProject,
  CanonicalResumeDocument,
  CanonicalResumeItem,
  CanonicalResumeSection,
  CanonicalSkill,
} from "./resume-foundation";
import { isResumeBuilderIdentitySnapshot, type ResumeBuilderIdentitySnapshot } from "./resume-builder-contract";
import { normalizeGithubUrl, normalizeLinkedInUrl } from "./resume-links";
import { isDuplicateResumeIdentitySection } from "./resume-template-model";

const MANAGED_SECTION_TYPES = new Set([
  "summary", "skills", "experience", "projects", "education", "certifications",
  "awards", "publications", "languages", "volunteering",
]);

const clean = (value: string | null | undefined, max = 2_000) =>
  String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);

const id = () => globalThis.crypto.randomUUID();
const derivedItemId = (parentId: string, kind: string) => `${parentId}:${kind}`;

function dateDisplay(range: CanonicalExperience["dateRange"]): string {
  if (!range) return "";
  if (range.display) return clean(range.display, 80);
  const start = range.start?.value ?? "";
  const end = range.isCurrent ? "Present" : range.end?.value ?? "";
  return [start, end].filter(Boolean).join(" - ");
}

function line(parts: Array<string | null | undefined>): string {
  return parts.map((part) => clean(part, 300)).filter(Boolean).join(" | ");
}

function item(text: string, kind: CanonicalResumeItem["kind"], position: number, itemId?: string): CanonicalResumeItem {
  return { id: itemId ?? id(), kind, text: clean(text, 4_000), position };
}

function bullets(values: CanonicalBullet[], start: number): CanonicalResumeItem[] {
  return values.filter((entry) => clean(entry.text)).map((entry, index) => item(entry.text, "bullet", start + index, entry.id));
}

function experienceItems(values: CanonicalExperience[]): CanonicalResumeItem[] {
  return values.flatMap((entry) => {
    const header = line([
      entry.role ? `**${entry.role}**` : null,
      entry.organization,
      entry.location,
      dateDisplay(entry.dateRange),
    ]);
    const rows = [header ? item(header, "line", 0, entry.id) : null, entry.summary ? item(entry.summary, "line", 1, derivedItemId(entry.id, "summary")) : null]
      .filter((entry): entry is CanonicalResumeItem => Boolean(entry));
    return [...rows, ...bullets(entry.bullets, rows.length)];
  });
}

function projectItems(values: CanonicalProject[]): CanonicalResumeItem[] {
  return values.flatMap((entry) => {
    const header = line([
      entry.name ? `**${entry.name}**` : null,
      entry.role,
      entry.organization,
      dateDisplay(entry.dateRange),
      entry.technologies.length ? entry.technologies.join(", ") : null,
    ]);
    const rows = [header ? item(header, "line", 0, entry.id) : null, entry.description ? item(entry.description, "line", 1, derivedItemId(entry.id, "description")) : null]
      .filter((entry): entry is CanonicalResumeItem => Boolean(entry));
    return [...rows, ...bullets(entry.bullets, rows.length)];
  });
}

function educationItems(values: CanonicalEducation[]): CanonicalResumeItem[] {
  return values.flatMap((entry) => {
    const header = line([
      entry.credential ? `**${entry.credential}**` : null,
      entry.fieldOfStudy,
      entry.institution,
      entry.location,
      dateDisplay(entry.dateRange),
      entry.grade,
    ]);
    const details = [...entry.honors, ...entry.coursework].filter(Boolean).join(" | ");
    const rows = [header ? item(header, "line", 0, entry.id) : null, details ? item(details, "line", 1, derivedItemId(entry.id, "details")) : null]
      .filter((entry): entry is CanonicalResumeItem => Boolean(entry));
    return [...rows, ...bullets(entry.bullets, rows.length)];
  });
}

function namedItems(values: CanonicalNamedEntry[]): CanonicalResumeItem[] {
  return values.flatMap((entry) => {
    const header = line([entry.name ? `**${entry.name}**` : null, entry.issuer, entry.date?.value]);
    return [header ? item(header, "line", 0, entry.id) : null, entry.description ? item(entry.description, "line", 1, derivedItemId(entry.id, "description")) : null]
      .filter((row): row is CanonicalResumeItem => Boolean(row));
  });
}

function customSection(document: CanonicalResumeDocument, value: CanonicalCustomSection): CanonicalResumeSection | null {
  const items = value.items
    .filter((entry) => clean(entry.text))
    .map((entry, position) => ({ ...entry, text: clean(entry.text, 4_000), position }));
  if (!items.length || !clean(value.title, 80)) return null;
  const current = document.sections.find((entry) => entry.id === value.id);
  return {
    id: current?.id ?? value.id ?? id(),
    type: "custom",
    heading: clean(value.title, 80),
    position: value.position,
    items,
  };
}

function synchronizeProfileLinks(basics: CanonicalResumeDocument["basics"]): CanonicalResumeDocument["basics"] {
  const profileTypes = new Set<CanonicalLink["type"]>(["linkedin", "github"]);
  const links = (basics.links ?? []).filter((entry) => !profileTypes.has(entry.type));
  const rawLinkedin = clean(basics.linkedin);
  const rawGithub = clean(basics.github);
  const linkedin = rawLinkedin ? normalizeLinkedInUrl(rawLinkedin) ?? rawLinkedin : null;
  const github = rawGithub ? normalizeGithubUrl(rawGithub) ?? rawGithub : null;
  for (const [type, url] of [["linkedin", linkedin], ["github", github]] as const) {
    const normalized = type === "linkedin" ? normalizeLinkedInUrl(url) : normalizeGithubUrl(url);
    if (!normalized) continue;
    const previous = (basics.links ?? []).find((entry) => entry.type === type && entry.url === normalized);
    links.push(previous ?? { id: id(), type, url: normalized, label: type === "linkedin" ? "LinkedIn" : "GitHub", verificationStatus: "user_confirmed", sourceRefs: [] });
  }
  return { ...basics, linkedin, github, links };
}

function section(document: CanonicalResumeDocument, type: CanonicalResumeSection["type"], heading: string, items: CanonicalResumeItem[]): CanonicalResumeSection | null {
  const normalized = items.filter((entry) => entry.text).map((entry, position) => ({ ...entry, position }));
  if (!normalized.length) return null;
  const current = document.sections.find((entry) => entry.type === type);
  return { id: current?.id ?? derivedItemId(document.documentId, `section:${type}`), type, heading: current?.heading || heading, position: current?.position ?? document.sections.length, items: normalized };
}

export function synchronizeBuilderSections(document: CanonicalResumeDocument): CanonicalResumeDocument {
  const managed = [
    section(document, "summary", "Professional Summary", document.summary?.text ? [item(document.summary.text, "line", 0, document.summary.id)] : []),
    section(document, "skills", "Skills", (document.skills ?? []).length ? [item((document.skills ?? []).map((skill) => skill.displayName).join(", "), "line", 0, document.sections.find((entry) => entry.type === "skills")?.items[0]?.id ?? derivedItemId(document.documentId, "section:skills:item:0"))] : []),
    section(document, "experience", "Experience", experienceItems(document.experience ?? [])),
    section(document, "projects", "Projects", projectItems(document.projects ?? [])),
    section(document, "education", "Education", educationItems(document.education ?? [])),
    section(document, "certifications", "Certifications", namedItems(document.certifications ?? [])),
    section(document, "awards", "Awards", namedItems(document.awards ?? [])),
    section(document, "publications", "Publications", namedItems(document.publications ?? [])),
    section(document, "languages", "Languages", namedItems(document.languages ?? [])),
    section(document, "volunteering", "Volunteering", experienceItems(document.volunteering ?? [])),
  ].filter((entry): entry is CanonicalResumeSection => Boolean(entry));
  const custom = (document.customSections ?? [])
    .filter((entry) => !isDuplicateResumeIdentitySection(document, { heading: entry.title, items: entry.items }))
    .map((entry) => customSection(document, entry))
    .filter((entry): entry is CanonicalResumeSection => Boolean(entry));
  const unmanaged = document.sections.filter((entry) =>
    !MANAGED_SECTION_TYPES.has(entry.type)
    && entry.type !== "custom"
    && !isDuplicateResumeIdentitySection(document, entry)
  );
  const sections = [...managed, ...custom, ...unmanaged]
    .sort((left, right) => left.position - right.position)
    .map((entry, position) => ({ ...entry, position, items: entry.items.map((row, itemPosition) => ({ ...row, position: itemPosition })) }));
  return { ...document, metadata: { ...document.metadata, source: "builder" }, basics: synchronizeProfileLinks(document.basics), sections };
}

function markdownRows(rows: CanonicalResumeItem[]): string {
  return rows.map((row) => `${row.kind === "bullet" ? "- " : ""}${row.text}`).join("\n");
}

function markdownSectionBody(document: CanonicalResumeDocument, entry: CanonicalResumeSection): string {
  if (entry.type === "experience") return (document.experience ?? []).map((value) => markdownRows(experienceItems([value]))).join("\n\n");
  if (entry.type === "projects") return (document.projects ?? []).map((value) => markdownRows(projectItems([value]))).join("\n\n");
  if (entry.type === "education") return (document.education ?? []).map((value) => markdownRows(educationItems([value]))).join("\n\n");
  if (entry.type === "volunteering") return (document.volunteering ?? []).map((value) => markdownRows(experienceItems([value]))).join("\n\n");
  if (entry.type === "certifications") return (document.certifications ?? []).map((value) => markdownRows(namedItems([value]))).join("\n\n");
  if (entry.type === "awards") return (document.awards ?? []).map((value) => markdownRows(namedItems([value]))).join("\n\n");
  if (entry.type === "publications") return (document.publications ?? []).map((value) => markdownRows(namedItems([value]))).join("\n\n");
  if (entry.type === "languages") return (document.languages ?? []).map((value) => markdownRows(namedItems([value]))).join("\n\n");
  return markdownRows(entry.items);
}

export function builderDocumentToMarkdown(document: CanonicalResumeDocument): string {
  const synchronized = synchronizeBuilderSections(document);
  const links = synchronized.basics.links?.map((entry) => entry.url) ?? [];
  const profiles = links.length ? links : [synchronized.basics.linkedin, synchronized.basics.github];
  const contact = [synchronized.basics.email, synchronized.basics.phone, synchronized.basics.location?.display, ...profiles]
    .filter((value, index, values): value is string => Boolean(value) && values.indexOf(value) === index)
    .join(" | ");
  const header = [synchronized.basics.name ? `# ${synchronized.basics.name}` : "# Resume", synchronized.basics.headline, contact].filter(Boolean);
  const sections = synchronized.sections.map((entry) => [
    `## ${entry.heading}`,
    markdownSectionBody(synchronized, entry),
  ].join("\n"));
  return `${[...header, ...sections].join("\n\n").trim()}\n`;
}

function content(value: unknown): string {
  return JSON.stringify(value, (key, entry) => ["id", "sourceRefs", "evidenceRefs", "verificationStatus"].includes(key) ? undefined : entry);
}

function reconcileBullet(previous: CanonicalBullet | undefined, next: CanonicalBullet): CanonicalBullet {
  const unchanged = previous && clean(previous.text) === clean(next.text);
  return {
    ...next,
    id: previous?.id || next.id || id(),
    text: clean(next.text, 4_000),
    evidenceRefs: unchanged ? previous.evidenceRefs : [],
    sourceRefs: unchanged ? previous.sourceRefs : [],
  };
}

function bestPrevious<T extends { id: string }>(
  previous: T[],
  next: T,
  index: number,
  key: (entry: T) => string,
  used: Set<string>,
  allowIndexFallback: boolean,
): T | undefined {
  const match = previous.find((entry) => !used.has(entry.id) && entry.id === next.id)
    ?? previous.find((entry) => !used.has(entry.id) && key(entry) && key(entry) === key(next))
    ?? (allowIndexFallback && previous[index] && !used.has(previous[index].id) ? previous[index] : undefined);
  if (match) used.add(match.id);
  return match;
}

function reconcileBullets(previous: CanonicalBullet[], next: CanonicalBullet[]): CanonicalBullet[] {
  const used = new Set<string>();
  const allowIndexFallback = previous.length === next.length;
  return next.map((bullet, index) => reconcileBullet(
    bestPrevious(previous, bullet, index, (entry) => clean(entry.text), used, allowIndexFallback),
    bullet,
  ));
}

function reconcileExperience(previous: CanonicalExperience[], next: CanonicalExperience[]): CanonicalExperience[] {
  const used = new Set<string>();
  const allowIndexFallback = previous.length === next.length;
  return next.map((entry, index) => {
    const before = bestPrevious(previous, entry, index, (value) => `${clean(value.role)}|${clean(value.organization)}`, used, allowIndexFallback);
    const unchanged = before && content(before) === content(entry);
    return {
      ...entry,
      id: before?.id || entry.id || id(),
      bullets: reconcileBullets(before?.bullets ?? [], entry.bullets),
      sourceRefs: unchanged ? before.sourceRefs : [],
      links: reconcileLinks(before?.links ?? [], entry.links),
    };
  });
}

function reconcileEducation(previous: CanonicalEducation[], next: CanonicalEducation[]): CanonicalEducation[] {
  const used = new Set<string>();
  const allowIndexFallback = previous.length === next.length;
  return next.map((entry, index) => {
    const before = bestPrevious(previous, entry, index, (value) => `${clean(value.credential)}|${clean(value.institution)}`, used, allowIndexFallback);
    const unchanged = before && content(before) === content(entry);
    return { ...entry, id: before?.id || entry.id || id(), bullets: reconcileBullets(before?.bullets ?? [], entry.bullets), sourceRefs: unchanged ? before.sourceRefs : [] };
  });
}

function reconcileProjects(previous: CanonicalProject[], next: CanonicalProject[]): CanonicalProject[] {
  const used = new Set<string>();
  const allowIndexFallback = previous.length === next.length;
  return next.map((entry, index) => {
    const before = bestPrevious(previous, entry, index, (value) => clean(value.name), used, allowIndexFallback);
    const unchanged = before && content(before) === content(entry);
    return { ...entry, id: before?.id || entry.id || id(), bullets: reconcileBullets(before?.bullets ?? [], entry.bullets), links: reconcileLinks(before?.links ?? [], entry.links), sourceRefs: unchanged ? before.sourceRefs : [] };
  });
}

function reconcileNamed(previous: CanonicalNamedEntry[], next: CanonicalNamedEntry[]): CanonicalNamedEntry[] {
  const used = new Set<string>();
  const allowIndexFallback = previous.length === next.length;
  return next.map((entry, index) => {
    const before = bestPrevious(previous, entry, index, (value) => `${clean(value.name)}|${clean(value.issuer)}`, used, allowIndexFallback);
    return { ...entry, id: before?.id || entry.id || id(), links: reconcileLinks(before?.links ?? [], entry.links), sourceRefs: before && content(before) === content(entry) ? before.sourceRefs : [] };
  });
}

function reconcileCustom(previous: CanonicalCustomSection[], next: CanonicalCustomSection[]): CanonicalCustomSection[] {
  const used = new Set<string>();
  const allowIndexFallback = previous.length === next.length;
  return next.map((entry, index) => {
    const before = bestPrevious(previous, entry, index, (value) => clean(value.title).toLowerCase(), used, allowIndexFallback);
    const usedRows = new Set<string>();
    const allowRowIndexFallback = (before?.items.length ?? 0) === entry.items.length;
    const items = entry.items.map((row, itemIndex) => {
      const previousRow = bestPrevious(before?.items ?? [], row, itemIndex, (value) => clean(value.text), usedRows, allowRowIndexFallback);
      return {
        ...row,
        id: previousRow?.id || row.id || id(),
        text: clean(row.text, 4_000),
        position: itemIndex,
      };
    });
    return {
      ...entry,
      id: before?.id || entry.id || id(),
      title: clean(entry.title, 80),
      position: index,
      items,
      sourceRefs: before && content(before) === content(entry) ? before.sourceRefs : [],
    };
  });
}

function reconcileSkills(previous: CanonicalSkill[], next: CanonicalSkill[]): CanonicalSkill[] {
  const used = new Set<string>();
  const allowIndexFallback = previous.length === next.length;
  return next.map((entry, index) => {
    const before = bestPrevious(previous, entry, index, (value) => clean(value.canonicalName || value.displayName).toLowerCase(), used, allowIndexFallback);
    const unchanged = before && clean(before.displayName).toLowerCase() === clean(entry.displayName).toLowerCase();
    return { ...entry, id: before?.id || entry.id || id(), evidenceRefs: unchanged ? before.evidenceRefs : [], sourceRefs: unchanged ? before.sourceRefs : [], verificationStatus: unchanged ? before.verificationStatus : "user_confirmed" };
  });
}

function reconcileLinks(previous: CanonicalLink[], next: CanonicalLink[]): CanonicalLink[] {
  const used = new Set<string>();
  const allowIndexFallback = previous.length === next.length;
  return next.map((entry, index) => {
    const before = bestPrevious(previous, entry, index, (value) => clean(value.url).toLowerCase(), used, allowIndexFallback);
    const unchanged = before && clean(before.url) === clean(entry.url) && clean(before.label) === clean(entry.label);
    return { ...entry, id: before?.id || entry.id || id(), sourceRefs: unchanged ? before.sourceRefs : [], verificationStatus: unchanged ? before.verificationStatus : "user_confirmed" };
  });
}

export function reconcileBuilderDocument(previous: CanonicalResumeDocument, next: CanonicalResumeDocument): CanonicalResumeDocument {
  const basicsChanged = content(previous.basics) !== content(next.basics);
  const summaryChanged = content(previous.summary) !== content(next.summary);
  const document: CanonicalResumeDocument = {
    ...next,
    documentId: previous.documentId,
    metadata: { ...previous.metadata, ...next.metadata, source: "builder" },
    basics: {
      ...next.basics,
      links: reconcileLinks(previous.basics.links ?? [], next.basics.links ?? []),
    },
    summary: next.summary ? { ...next.summary, id: previous.summary?.id || next.summary.id || id(), evidenceRefs: summaryChanged ? [] : previous.summary?.evidenceRefs ?? [], sourceRefs: summaryChanged ? [] : previous.summary?.sourceRefs ?? [] } : null,
    experience: reconcileExperience(previous.experience ?? [], next.experience ?? []),
    education: reconcileEducation(previous.education ?? [], next.education ?? []),
    projects: reconcileProjects(previous.projects ?? [], next.projects ?? []),
    skills: reconcileSkills(previous.skills ?? [], next.skills ?? []),
    certifications: reconcileNamed(previous.certifications ?? [], next.certifications ?? []),
    awards: reconcileNamed(previous.awards ?? [], next.awards ?? []),
    publications: reconcileNamed(previous.publications ?? [], next.publications ?? []),
    languages: reconcileNamed(previous.languages ?? [], next.languages ?? []),
    volunteering: reconcileExperience(previous.volunteering ?? [], next.volunteering ?? []),
    customSections: reconcileCustom(previous.customSections ?? [], next.customSections ?? []),
    provenance: basicsChanged ? {} : previous.provenance,
  };
  return synchronizeBuilderSections(document);
}

export function applyBuilderIdentitySnapshot(
  document: CanonicalResumeDocument,
  value: unknown,
): CanonicalResumeDocument {
  if (!isResumeBuilderIdentitySnapshot(value, document.documentId)) return document;
  const identity: ResumeBuilderIdentitySnapshot = value;
  const synchronized = synchronizeBuilderSections(document);
  const objectIds = new Map<string, string>();
  const sectionIds = new Map<string, string>();

  synchronized.sections.forEach((section, sectionIndex) => {
    const hint = identity.sections[sectionIndex];
    if (!hint || clean(hint.heading, 80).toLowerCase() !== clean(section.heading, 80).toLowerCase()) return;
    sectionIds.set(section.id, hint.id);
    section.items.forEach((entry, itemIndex) => {
      const hintedId = hint.itemIds[itemIndex];
      if (hintedId) objectIds.set(entry.id, hintedId);
    });
  });

  const mapBullet = (entry: CanonicalBullet): CanonicalBullet => ({ ...entry, id: objectIds.get(entry.id) ?? entry.id });
  const mapExperience = (entry: CanonicalExperience): CanonicalExperience => ({
    ...entry,
    id: objectIds.get(entry.id) ?? entry.id,
    bullets: entry.bullets.map(mapBullet),
  });
  const mapEducation = (entry: CanonicalEducation): CanonicalEducation => ({
    ...entry,
    id: objectIds.get(entry.id) ?? entry.id,
    bullets: entry.bullets.map(mapBullet),
  });
  const mapProject = (entry: CanonicalProject): CanonicalProject => ({
    ...entry,
    id: objectIds.get(entry.id) ?? entry.id,
    bullets: entry.bullets.map(mapBullet),
  });
  const mapNamed = (entry: CanonicalNamedEntry): CanonicalNamedEntry => ({ ...entry, id: objectIds.get(entry.id) ?? entry.id });

  return synchronizeBuilderSections({
    ...synchronized,
    summary: synchronized.summary ? { ...synchronized.summary, id: objectIds.get(synchronized.summary.id) ?? synchronized.summary.id } : null,
    experience: (synchronized.experience ?? []).map(mapExperience),
    education: (synchronized.education ?? []).map(mapEducation),
    projects: (synchronized.projects ?? []).map(mapProject),
    certifications: (synchronized.certifications ?? []).map(mapNamed),
    awards: (synchronized.awards ?? []).map(mapNamed),
    publications: (synchronized.publications ?? []).map(mapNamed),
    languages: (synchronized.languages ?? []).map(mapNamed),
    volunteering: (synchronized.volunteering ?? []).map(mapExperience),
    customSections: (synchronized.customSections ?? []).map((entry) => ({
      ...entry,
      id: sectionIds.get(entry.id) ?? entry.id,
      items: entry.items.map((item) => ({ ...item, id: objectIds.get(item.id) ?? item.id })),
    })),
    sections: synchronized.sections.map((section) => ({
      ...section,
      id: sectionIds.get(section.id) ?? section.id,
      items: section.items.map((item) => ({ ...item, id: objectIds.get(item.id) ?? item.id })),
    })),
  });
}

function validUrl(value: string, expectedHost?: string): boolean {
  if (!value) return true;
  try {
    if (expectedHost === "linkedin.com") return Boolean(normalizeLinkedInUrl(value));
    if (expectedHost === "github.com") return Boolean(normalizeGithubUrl(value));
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    return /^https?:$/.test(url.protocol)
      && !url.username
      && !url.password
      && (!expectedHost || url.hostname === expectedHost || url.hostname.endsWith(`.${expectedHost}`));
  } catch {
    return false;
  }
}

function invalidRange(range: CanonicalExperience["dateRange"]): boolean {
  if (!range?.start || range.isCurrent || !range.end) return false;
  return range.end.value < range.start.value;
}

export function validateBuilderDocument(document: unknown): string[] {
  if (!document || typeof document !== "object") return ["Resume document does not match the canonical schema."];
  const candidate = document as Partial<CanonicalResumeDocument>;
  if (candidate.schemaVersion !== "1.0" || typeof candidate.documentId !== "string" || !candidate.basics || !Array.isArray(candidate.sections)) return ["Resume document does not match the canonical schema."];
  const resume = candidate as CanonicalResumeDocument;
  const errors: string[] = [];
  const email = resume.basics.email?.trim() ?? "";
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push("Email address is invalid.");
  const phone = resume.basics.phone?.trim() ?? "";
  if (phone && !/^[+()\d\s.-]{7,40}$/.test(phone)) errors.push("Phone number is invalid.");
  if (!validUrl(resume.basics.linkedin ?? "", "linkedin.com")) errors.push("LinkedIn URL is invalid.");
  if (!validUrl(resume.basics.github ?? "", "github.com")) errors.push("GitHub URL is invalid.");
  const links = [
    ...(resume.basics.links ?? []),
    ...(resume.experience ?? []).flatMap((entry) => entry.links),
    ...(resume.projects ?? []).flatMap((entry) => entry.links),
  ];
  if (links.some((entry) => !validUrl(entry.url))) errors.push("One or more links are invalid.");
  const duplicateLinks = links.map((entry) => entry.url.toLowerCase()).filter((value, index, values) => value && values.indexOf(value) !== index);
  if (duplicateLinks.length) errors.push("Duplicate links are not allowed.");
  const skills = (resume.skills ?? []).map((entry) => entry.displayName.trim().toLowerCase()).filter(Boolean);
  if (skills.some((value, index) => skills.indexOf(value) !== index)) errors.push("Duplicate skills are not allowed.");
  const ranges = [...(resume.experience ?? []), ...(resume.projects ?? []), ...(resume.education ?? []), ...(resume.volunteering ?? [])].map((entry) => entry.dateRange);
  const dates = ranges.flatMap((range) => [range?.start?.value, range?.end?.value]).filter((value): value is string => Boolean(value));
  if (dates.some((value) => !/^(?:19|20)\d{2}(?:-(?:0[1-9]|1[0-2])(?:-(?:0[1-9]|[12]\d|3[01]))?)?$/.test(value))) errors.push("Dates must use YYYY, YYYY-MM, or YYYY-MM-DD format.");
  if (ranges.some(invalidRange)) errors.push("An end date occurs before its start date.");
  if ((resume.experience ?? []).some((entry) => !clean(entry.role) && !clean(entry.organization) && !clean(entry.summary) && !entry.bullets.some((bullet) => clean(bullet.text)))) errors.push("Experience entries cannot be empty.");
  if ((resume.projects ?? []).some((entry) => !clean(entry.name) && !clean(entry.description) && !entry.bullets.some((bullet) => clean(bullet.text)))) errors.push("Project entries cannot be empty.");
  if ((resume.education ?? []).some((entry) => !clean(entry.institution) && !clean(entry.credential))) errors.push("Education entries cannot be empty.");
  if ([...(resume.certifications ?? []), ...(resume.awards ?? []), ...(resume.publications ?? []), ...(resume.languages ?? [])].some((entry) => !clean(entry.name))) errors.push("Named resume entries require a name.");
  if ((resume.customSections ?? []).some((entry) => !clean(entry.title) || !entry.items.some((row) => clean(row.text)))) errors.push("Custom sections require a title and content.");
  if (builderDocumentToMarkdown(resume).length > 120_000) errors.push("Resume content exceeds 120,000 characters.");
  return [...new Set(errors)];
}
