export type ResumePdfTemplate = "classic" | "modern";
export type EditorDensity = "compact" | "comfortable" | "spacious";
export type EditorFont = "verdanaSans" | "verdanaSerif" | "roboto" | "droid";
export type EditorBulletStyle = "dot" | "dash" | "square" | "circle" | "decimal";
export type EditorMargin = "narrow" | "normal" | "wide";
export type EditorLineHeight = "tight" | "normal" | "relaxed";
export type EditorHeadingCase = "normal" | "uppercase";
export type EditorHeadingStyle = "ruled" | "shaded";
export type EditorRulePosition = "above" | "below";
export type EditorFontSize = "small" | "normal" | "large";
export type EditorContactAlignment = "left" | "center" | "right";

export type ResumeTemplateId =
  | "ats-clean"
  | "tech-modern"
  | "compact-impact"
  | "executive-polished"
  | "product-focused"
  | "classic"
  | "engineering"
  | "student"
  | "academic"
  | "designer";

export type ResumeBuilderSettings = {
  templateId: ResumeTemplateId;
  pdfTemplate: ResumePdfTemplate;
  density: EditorDensity;
  font: EditorFont;
  bulletStyle: EditorBulletStyle;
  margin: EditorMargin;
  lineHeight: EditorLineHeight;
  headingCase: EditorHeadingCase;
  headingStyle: EditorHeadingStyle;
  rulePosition: EditorRulePosition;
  fontSize: EditorFontSize;
  contactAlignment: EditorContactAlignment;
  accentColor?: string;
};

export type ResumeTemplateConfig = Omit<ResumeBuilderSettings, "accentColor"> & {
  label: string;
  group: string;
  description: string;
  accent: string;
  previewSections: string[];
};

export const RESUME_TEMPLATES: ResumeTemplateConfig[] = [
  {
    templateId: "ats-clean",
    label: "Professional",
    group: "Single column",
    description: "Conservative layout for internships, campus roles, and ATS-heavy applications.",
    accent: "#1f5fa8",
    previewSections: ["Summary", "Skills", "Experience"],
    pdfTemplate: "classic",
    density: "comfortable",
    font: "droid",
    bulletStyle: "dot",
    margin: "normal",
    lineHeight: "normal",
    headingCase: "uppercase",
    headingStyle: "ruled",
    rulePosition: "below",
    fontSize: "normal",
    contactAlignment: "center",
  },
  {
    templateId: "tech-modern",
    label: "Modern",
    group: "Modern",
    description: "Left-aligned header, blue accent, and tighter scanning for tech/product resumes.",
    accent: "#2563eb",
    previewSections: ["Stack", "Projects", "Impact"],
    pdfTemplate: "modern",
    density: "compact",
    font: "roboto",
    bulletStyle: "dash",
    margin: "normal",
    lineHeight: "tight",
    headingCase: "uppercase",
    headingStyle: "ruled",
    rulePosition: "below",
    fontSize: "normal",
    contactAlignment: "left",
  },
  {
    templateId: "compact-impact",
    label: "Minimal",
    group: "One page",
    description: "Narrower spacing for users trying to keep the resume to one strong page.",
    accent: "#0f766e",
    previewSections: ["Skills", "Experience", "Education"],
    pdfTemplate: "classic",
    density: "compact",
    font: "verdanaSans",
    bulletStyle: "dot",
    margin: "narrow",
    lineHeight: "tight",
    headingCase: "uppercase",
    headingStyle: "ruled",
    rulePosition: "below",
    fontSize: "small",
    contactAlignment: "center",
  },
  {
    templateId: "executive-polished",
    label: "Executive Polished",
    group: "Traditional",
    description: "More whitespace, serif type, and quiet dividers for senior or formal roles.",
    accent: "#334155",
    previewSections: ["Profile", "Leadership", "Experience"],
    pdfTemplate: "classic",
    density: "spacious",
    font: "verdanaSerif",
    bulletStyle: "circle",
    margin: "wide",
    lineHeight: "relaxed",
    headingCase: "normal",
    headingStyle: "ruled",
    rulePosition: "above",
    fontSize: "normal",
    contactAlignment: "center",
  },
  {
    templateId: "product-focused",
    label: "Startup",
    group: "Hybrid",
    description: "A structured, recruiter-friendly layout for product, design, and startup roles.",
    accent: "#7c3aed",
    previewSections: ["Narrative", "Proof", "Projects"],
    pdfTemplate: "modern",
    density: "comfortable",
    font: "verdanaSans",
    bulletStyle: "square",
    margin: "normal",
    lineHeight: "normal",
    headingCase: "normal",
    headingStyle: "shaded",
    rulePosition: "below",
    fontSize: "normal",
    contactAlignment: "left",
  },
  {
    templateId: "classic", label: "Classic", group: "Traditional", description: "A familiar single-column format with restrained typography and clear hierarchy.", accent: "#1f2937", previewSections: ["Summary", "Experience", "Education"], pdfTemplate: "classic", density: "comfortable", font: "verdanaSerif", bulletStyle: "dot", margin: "normal", lineHeight: "normal", headingCase: "normal", headingStyle: "ruled", rulePosition: "below", fontSize: "normal", contactAlignment: "center",
  },
  {
    templateId: "engineering", label: "Engineering", group: "Technical", description: "Compact technical evidence, project depth, and stack visibility for engineering roles.", accent: "#0f766e", previewSections: ["Skills", "Projects", "Experience"], pdfTemplate: "modern", density: "compact", font: "roboto", bulletStyle: "dash", margin: "narrow", lineHeight: "tight", headingCase: "uppercase", headingStyle: "ruled", rulePosition: "below", fontSize: "small", contactAlignment: "left",
  },
  {
    templateId: "student", label: "Student", group: "Early career", description: "Education and project-forward hierarchy for internships, placements, and graduate roles.", accent: "#1d4ed8", previewSections: ["Education", "Projects", "Skills"], pdfTemplate: "classic", density: "comfortable", font: "droid", bulletStyle: "dot", margin: "normal", lineHeight: "normal", headingCase: "uppercase", headingStyle: "ruled", rulePosition: "below", fontSize: "normal", contactAlignment: "center",
  },
  {
    templateId: "academic", label: "Academic", group: "Research", description: "A spacious research-focused format for publications, education, and technical work.", accent: "#4338ca", previewSections: ["Research", "Publications", "Education"], pdfTemplate: "classic", density: "spacious", font: "verdanaSerif", bulletStyle: "circle", margin: "wide", lineHeight: "relaxed", headingCase: "normal", headingStyle: "ruled", rulePosition: "above", fontSize: "normal", contactAlignment: "center",
  },
  {
    templateId: "designer", label: "Designer", group: "Creative", description: "A polished but ATS-safe layout with stronger visual section cues for design portfolios.", accent: "#be185d", previewSections: ["Profile", "Experience", "Portfolio"], pdfTemplate: "modern", density: "comfortable", font: "verdanaSans", bulletStyle: "square", margin: "normal", lineHeight: "normal", headingCase: "normal", headingStyle: "shaded", rulePosition: "below", fontSize: "normal", contactAlignment: "left",
  },
];

export const DEFAULT_BUILDER_SETTINGS: ResumeBuilderSettings = {
  templateId: "ats-clean",
  pdfTemplate: "classic",
  density: "comfortable",
  font: "droid",
  bulletStyle: "dot",
  margin: "normal",
  lineHeight: "normal",
  headingCase: "uppercase",
  headingStyle: "ruled",
  rulePosition: "below",
  fontSize: "normal",
  contactAlignment: "center",
  accentColor: "#1f5fa8",
};

const TEMPLATE_IDS = new Set(RESUME_TEMPLATES.map((template) => template.templateId));

function oneOf<const T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

export function getResumeTemplate(templateId: unknown): ResumeTemplateConfig {
  const id = typeof templateId === "string" && TEMPLATE_IDS.has(templateId as ResumeTemplateId)
    ? (templateId as ResumeTemplateId)
    : DEFAULT_BUILDER_SETTINGS.templateId;
  return RESUME_TEMPLATES.find((template) => template.templateId === id) ?? RESUME_TEMPLATES[0];
}

export function normalizeBuilderSettings(raw: unknown): ResumeBuilderSettings {
  if (!raw || typeof raw !== "object") return DEFAULT_BUILDER_SETTINGS;
  const input = raw as Record<string, unknown>;
  const base = getResumeTemplate(input.templateId);
  return {
    templateId: base.templateId,
    pdfTemplate: oneOf(input.pdfTemplate ?? input.template, ["classic", "modern"], base.pdfTemplate),
    density: oneOf(input.density, ["compact", "comfortable", "spacious"], base.density),
    font: oneOf(input.font, ["verdanaSans", "verdanaSerif", "roboto", "droid"], base.font),
    bulletStyle: oneOf(input.bulletStyle, ["dot", "dash", "square", "circle", "decimal"], base.bulletStyle),
    margin: oneOf(input.margin, ["narrow", "normal", "wide"], base.margin),
    lineHeight: oneOf(input.lineHeight, ["tight", "normal", "relaxed"], base.lineHeight),
    headingCase: oneOf(input.headingCase, ["normal", "uppercase"], base.headingCase),
    headingStyle: oneOf(input.headingStyle, ["ruled", "shaded"], base.headingStyle),
    rulePosition: oneOf(input.rulePosition, ["above", "below"], base.rulePosition),
    fontSize: oneOf(input.fontSize, ["small", "normal", "large"], base.fontSize),
    contactAlignment: oneOf(input.contactAlignment, ["left", "center", "right"], base.contactAlignment),
    accentColor: typeof input.accentColor === "string" && /^#[0-9a-f]{6}$/i.test(input.accentColor) ? input.accentColor : base.accent,
  };
}
