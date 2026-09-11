/**
 * ATS-safe resume format rules.
 *
 * Enhancv documents that every template they ship is validated against real
 * parsers (Sovren, RChilli) at a >=90% parse rate, and publishes the rules that
 * get it there. The ones a builder can actually enforce are encoded here:
 *
 *  1. Section headings must match the dictionaries parsers key on.
 *  2. Contact details must live in the document body, never a header/footer.
 *  3. Text must be real selectable text, never trapped in an image.
 *  4. Multi-column layouts must preserve a coherent left-to-right reading order.
 *
 * Pure and dependency-free so the builder, the exporter, and the checker can all
 * share one definition of "ATS safe".
 */

export type AtsViolationCode =
  | "NONSTANDARD_HEADING"
  | "CONTACT_IN_HEADER"
  | "IMAGE_TRAPPED_TEXT"
  | "AMBIGUOUS_COLUMN_ORDER";

export type AtsViolation = {
  code: AtsViolationCode;
  severity: "critical" | "warning";
  target: string | null;
  message: string;
  fix: string;
};

export type AtsFormatInput = {
  headings: string[];
  /** True when name/email/phone are in the body rather than a header/footer. */
  contactInBody: boolean;
  /** True when any text is only present inside an image (scanned/graphic). */
  hasImageTrappedText?: boolean;
  /** Column count of the layout; >1 needs a verified reading order. */
  columns?: number;
  /** Set when a multi-column layout is known to read left-to-right. */
  readingOrderVerified?: boolean;
};

/**
 * Canonical heading -> the spellings parsers reliably resolve to it. Anything
 * outside this map is a heading an ATS may drop on the floor, taking its whole
 * section with it.
 */
// The spellings a resume in this product's market actually uses are listed
// alongside the ones a US template would. An audit of thirty-two headings taken
// from Indian campus resumes accepted seven. "Educational Qualifications" is
// how most of them label education, and telling a student that everything under
// it can be dropped is both alarming and wrong. Headings with no standard
// equivalent — Declaration, Hobbies, Strengths, Areas of Interest — are still
// flagged, because renaming or removing those is the advice the check exists to
// give.
export const ATS_STANDARD_HEADINGS: Record<string, readonly string[]> = {
  Summary: ["summary", "professional summary", "profile", "about", "objective", "career objective", "personal profile"],
  Experience: [
    "experience", "work experience", "professional experience", "employment", "employment history", "work history",
    "internship", "internships", "internship experience", "work exposure",
  ],
  Education: [
    "education", "academic background", "academics", "qualifications",
    "educational qualification", "educational qualifications", "academic qualification", "academic qualifications",
    "academic details", "educational details", "education details", "academic record",
  ],
  Skills: [
    "skills", "technical skills", "core skills", "skills & tools", "technologies",
    "technical skillset", "technical skill set", "skill set", "technical proficiencies", "soft skills",
  ],
  Projects: [
    "projects", "personal projects", "academic projects", "selected projects",
    "academic project", "projects undertaken", "mini project", "mini projects",
    "final year project", "major project", "minor project",
  ],
  Certifications: [
    "certifications", "certificates", "licenses", "licenses & certifications",
    "certifications and courses", "certifications & courses", "courses and certifications", "courses",
  ],
  Achievements: [
    "achievements", "awards", "honors", "honours", "accomplishments", "awards & honors", "awards & honours",
    "achievements and awards", "achievements & awards", "awards and achievements",
  ],
  Publications: ["publications", "papers", "research"],
  Languages: ["languages"],
  Volunteering: ["volunteering", "volunteer experience", "community involvement"],
};

// A single one of these is not enough to justify a suggestion. "Personal
// Details" used to be renamed to "Projects" on the strength of "personal"
// alone, which would take a student's contact block and file it under projects.
const NON_DISTINCTIVE_HEADING_WORDS = new Set([
  "personal", "other", "additional", "general", "my",
  "details", "detail", "information", "and", "of", "the", "my",
]);

function canonicalize(heading: string): string {
  return heading.toLowerCase().replace(/[^a-z& ]+/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Resolve a heading to its ATS-standard name, or null when no parser dictionary
 * recognises it.
 */
export function normalizeHeadingToAtsStandard(heading: string): string | null {
  const key = canonicalize(heading);
  if (!key) return null;
  for (const [standard, aliases] of Object.entries(ATS_STANDARD_HEADINGS)) {
    if (canonicalize(standard) === key) return standard;
    if (aliases.some((alias) => alias === key)) return standard;
  }
  return null;
}

/** True when a heading is one an ATS parser reliably recognises. */
export function isAtsStandardHeading(heading: string): boolean {
  return normalizeHeadingToAtsStandard(heading) !== null;
}

/**
 * Suggest the closest standard heading for an unrecognised one, so the fix can
 * name a concrete replacement instead of saying "use a standard heading".
 */
export function suggestStandardHeading(heading: string): string | null {
  const key = canonicalize(heading);
  if (!key) return null;
  const words = new Set(key.split(" ").filter(Boolean));
  let best: { standard: string; score: number } | null = null;
  for (const [standard, aliases] of Object.entries(ATS_STANDARD_HEADINGS)) {
    for (const candidate of [canonicalize(standard), ...aliases]) {
      const candidateWords = candidate.split(" ").filter(Boolean);
      // Only words that actually name a section count. Scoring every shared
      // word meant one generic word could carry a wrong suggestion, and a wrong
      // rename is worse than no suggestion at all.
      const overlap = candidateWords
        .filter((word) => words.has(word) && !NON_DISTINCTIVE_HEADING_WORDS.has(word))
        .length;
      if (overlap > 0 && (!best || overlap > best.score)) best = { standard, score: overlap };
    }
  }
  return best?.standard ?? null;
}

export function validateAtsFormat(input: AtsFormatInput): AtsViolation[] {
  const violations: AtsViolation[] = [];

  for (const heading of input.headings) {
    const trimmed = heading.trim();
    if (!trimmed || isAtsStandardHeading(trimmed)) continue;
    const suggestion = suggestStandardHeading(trimmed);
    violations.push({
      code: "NONSTANDARD_HEADING",
      severity: "warning",
      target: trimmed,
      message: `"${trimmed}" is not a heading applicant tracking systems recognise, so everything under it can be dropped.`,
      fix: suggestion
        ? `Rename it to "${suggestion}". Keep your wording as the first line inside the section if you like it.`
        : "Rename it to a standard heading such as Experience, Projects, Skills, or Education.",
    });
  }

  if (!input.contactInBody) {
    violations.push({
      code: "CONTACT_IN_HEADER",
      severity: "critical",
      target: "contact",
      message: "Your contact details sit in the page header or footer, which many parsers never read.",
      fix: "Move your name, email, phone, and links into the top of the document body.",
    });
  }

  if (input.hasImageTrappedText) {
    violations.push({
      code: "IMAGE_TRAPPED_TEXT",
      severity: "critical",
      target: "document",
      message: "Some text exists only inside an image, so a parser recovers none of it.",
      fix: "Export with a real selectable text layer and remove text baked into graphics or photos.",
    });
  }

  if ((input.columns ?? 1) > 1 && !input.readingOrderVerified) {
    violations.push({
      code: "AMBIGUOUS_COLUMN_ORDER",
      severity: "warning",
      target: "layout",
      message: "A multi-column layout can be read out of order, interleaving two sections into nonsense.",
      fix: "Use a single-column export for applications, or confirm the columns read cleanly left to right.",
    });
  }

  return violations;
}

/** True when the layout passes every rule that would block a clean parse. */
export function isAtsSafe(input: AtsFormatInput): boolean {
  return validateAtsFormat(input).every((violation) => violation.severity !== "critical");
}
