import type { ResumeBuilderSettings } from "./resume-templates";

export type ResumeMarkdownSection = { key: string; heading: string; markdown: string };
export type ResumeMarkdownParts = { header: string; sections: ResumeMarkdownSection[] };
export type ResumeVariantPatch = {
  version: "1.0";
  header?: string;
  sectionOrder?: string[];
  sections?: Record<string, { heading: string; markdown: string }>;
  removedSections?: string[];
};

export type ResumeVariantComparison = {
  changedHeader: boolean;
  addedSections: string[];
  changedSections: string[];
  removedSections: string[];
  reordered: boolean;
};

function normalize(markdown: string): string { return `${markdown.replace(/\r\n/g, "\n").trim()}\n`; }
function slug(value: string): string { return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "section"; }

export function splitResumeMarkdown(markdown: string): ResumeMarkdownParts {
  const normalized = normalize(markdown);
  const matches = [...normalized.matchAll(/^##\s+(.+)$/gm)];
  const header = normalize(normalized.slice(0, matches[0]?.index ?? normalized.length));
  const counts = new Map<string, number>();
  const sections = matches.map((match, index) => {
    const heading = match[1].trim();
    const base = slug(heading);
    const occurrence = (counts.get(base) ?? 0) + 1;
    counts.set(base, occurrence);
    const start = match.index ?? 0;
    const end = matches[index + 1]?.index ?? normalized.length;
    return { key: `${base}:${occurrence}`, heading, markdown: normalize(normalized.slice(start, end)) };
  });
  return { header, sections };
}

export function joinResumeMarkdown(parts: ResumeMarkdownParts): string {
  return normalize([parts.header.trim(), ...parts.sections.map((section) => section.markdown.trim())].filter(Boolean).join("\n\n"));
}

export function buildResumeVariantPatch(baseMarkdown: string, variantMarkdown: string): ResumeVariantPatch {
  const base = splitResumeMarkdown(baseMarkdown);
  const variant = splitResumeMarkdown(variantMarkdown);
  const baseByKey = new Map(base.sections.map((section) => [section.key, section]));
  const variantByKey = new Map(variant.sections.map((section) => [section.key, section]));
  const sections = Object.fromEntries(variant.sections.filter((section) => baseByKey.get(section.key)?.markdown !== section.markdown).map((section) => [section.key, { heading: section.heading, markdown: section.markdown }]));
  const removedSections = base.sections.filter((section) => !variantByKey.has(section.key)).map((section) => section.key);
  const baseOrder = base.sections.map((section) => section.key);
  const sectionOrder = variant.sections.map((section) => section.key);
  return {
    version: "1.0",
    ...(base.header !== variant.header ? { header: variant.header } : {}),
    ...(baseOrder.join("|") !== sectionOrder.join("|") ? { sectionOrder } : {}),
    ...(Object.keys(sections).length ? { sections } : {}),
    ...(removedSections.length ? { removedSections } : {}),
  };
}

export function applyResumeVariantPatch(baseMarkdown: string, patch: ResumeVariantPatch): string {
  const base = splitResumeMarkdown(baseMarkdown);
  const removed = new Set(patch.removedSections ?? []);
  const sections = new Map(base.sections.filter((section) => !removed.has(section.key)).map((section) => [section.key, section]));
  for (const [key, value] of Object.entries(patch.sections ?? {})) sections.set(key, { key, heading: value.heading, markdown: normalize(value.markdown) });
  const order = patch.sectionOrder ?? base.sections.map((section) => section.key);
  const ordered = order.map((key) => sections.get(key)).filter((section): section is ResumeMarkdownSection => Boolean(section));
  for (const section of sections.values()) if (!order.includes(section.key)) ordered.push(section);
  return joinResumeMarkdown({ header: patch.header ?? base.header, sections: ordered });
}

export function compareResumeVariant(baseMarkdown: string, patch: ResumeVariantPatch): ResumeVariantComparison {
  const base = splitResumeMarkdown(baseMarkdown);
  const resolved = splitResumeMarkdown(applyResumeVariantPatch(baseMarkdown, patch));
  const baseKeys = new Set(base.sections.map((section) => section.key));
  const resolvedKeys = new Set(resolved.sections.map((section) => section.key));
  return {
    changedHeader: base.header !== resolved.header,
    addedSections: resolved.sections.filter((section) => !baseKeys.has(section.key)).map((section) => section.heading),
    changedSections: resolved.sections.filter((section) => baseKeys.has(section.key) && base.sections.find((item) => item.key === section.key)?.markdown !== section.markdown).map((section) => section.heading),
    removedSections: base.sections.filter((section) => !resolvedKeys.has(section.key)).map((section) => section.heading),
    reordered: base.sections.map((section) => section.key).filter((key) => resolvedKeys.has(key)).join("|") !== resolved.sections.map((section) => section.key).filter((key) => baseKeys.has(key)).join("|"),
  };
}

export function buildPresentationPatch(settings: ResumeBuilderSettings, base: ResumeBuilderSettings): Partial<ResumeBuilderSettings> {
  return Object.fromEntries(Object.entries(settings).filter(([key, value]) => value !== base[key as keyof ResumeBuilderSettings])) as Partial<ResumeBuilderSettings>;
}
