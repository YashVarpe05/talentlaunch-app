import type {
  CanonicalDateRange,
  CanonicalPartialDate,
  CanonicalResumeDocument,
} from "./resume-foundation";

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/**
 * Projects canonical Resume facts into the section grammar understood by the
 * LinkedIn coach. This is proposed copy, not an observation of the member's
 * current LinkedIn profile.
 */
export function buildLinkedInCoachDraftFromBaseResume(
  document: CanonicalResumeDocument,
): string {
  const currentRole = document.experience?.find((entry) => entry.dateRange?.isCurrent)?.role
    ?? document.experience?.[0]?.role
    ?? null;
  const lines: string[] = [];

  addLines(
    lines,
    document.basics.name,
    document.basics.headline ?? currentRole,
    document.basics.location?.display,
  );

  addSection(lines, "Summary", document.summary?.text ? [document.summary.text] : []);

  addSection(
    lines,
    "Experience",
    (document.experience ?? []).flatMap((entry) => [
      joinRoleAndOrganization(entry.role, entry.organization),
      entry.location,
      formatDateRange(entry.dateRange),
      entry.summary,
      ...entry.bullets.map((bullet) => bullet.text),
    ]),
  );

  addSection(
    lines,
    "Skills",
    unique((document.skills ?? []).map((skill) => skill.displayName)),
  );

  addSection(
    lines,
    "Projects",
    (document.projects ?? []).flatMap((project) => [
      project.name,
      joinRoleAndOrganization(project.role, project.organization),
      formatDateRange(project.dateRange),
      project.description,
      ...project.bullets.map((bullet) => bullet.text),
      project.technologies.length
        ? `Technologies: ${unique(project.technologies).join(", ")}`
        : null,
    ]),
  );

  addSection(
    lines,
    "Education",
    (document.education ?? []).flatMap((entry) => [
      [entry.credential, entry.fieldOfStudy].filter(Boolean).join(" in "),
      entry.institution,
      entry.location,
      formatDateRange(entry.dateRange),
      entry.grade ? `Grade: ${entry.grade}` : null,
      ...entry.honors,
      ...entry.coursework,
      ...entry.bullets.map((bullet) => bullet.text),
    ]),
  );

  addSection(
    lines,
    "Certifications",
    (document.certifications ?? []).flatMap((entry) => [
      entry.name,
      [entry.issuer, formatPartialDate(entry.date)].filter(Boolean).join(" · "),
      entry.description,
    ]),
  );

  addSection(
    lines,
    "Volunteer Experience",
    (document.volunteering ?? []).flatMap((entry) => [
      joinRoleAndOrganization(entry.role, entry.organization),
      entry.location,
      formatDateRange(entry.dateRange),
      entry.summary,
      ...entry.bullets.map((bullet) => bullet.text),
    ]),
  );

  addSection(
    lines,
    "Publications",
    (document.publications ?? []).flatMap((entry) => [
      entry.name,
      [entry.issuer, formatPartialDate(entry.date)].filter(Boolean).join(" · "),
      entry.description,
    ]),
  );

  addSection(
    lines,
    "Languages",
    (document.languages ?? []).flatMap((entry) => [entry.name, entry.description]),
  );

  if (document.basics.linkedin) {
    addSection(lines, "Contact", [document.basics.linkedin]);
  }

  return lines.map(cleanLine).filter(Boolean).join("\n").trim();
}

function addSection(
  target: string[],
  heading: string,
  values: Array<string | null | undefined>,
): void {
  const lines = values.map(cleanLine).filter(Boolean);
  if (!lines.length && heading !== "Summary") return;
  target.push(heading, ...lines);
}

function addLines(
  target: string[],
  ...values: Array<string | null | undefined>
): void {
  target.push(...values.map(cleanLine).filter(Boolean));
}

function joinRoleAndOrganization(
  role: string | null,
  organization: string | null,
): string | null {
  if (role && organization) return `${role} at ${organization}`;
  return role ?? organization;
}

function formatDateRange(range: CanonicalDateRange | null): string | null {
  if (!range) return null;
  const display = cleanLine(range.display);
  if (display) return display;
  const start = formatPartialDate(range.start);
  const end = range.isCurrent ? "Present" : formatPartialDate(range.end);
  if (start && end) return `${start} - ${end}`;
  return start ?? end;
}

function formatPartialDate(date: CanonicalPartialDate | null): string | null {
  if (!date) return null;
  const [year, month] = date.value.split("-");
  if (!/^\d{4}$/.test(year)) return cleanLine(date.value) || null;
  if (date.precision === "year" || !month) return year;
  const monthName = MONTHS[Number(month) - 1];
  return monthName ? `${monthName} ${year}` : year;
}

function cleanLine(value: string | null | undefined): string {
  return String(value ?? "")
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 600);
}

function unique(values: string[]): string[] {
  const seen = new Set<string>();
  return values.map(cleanLine).filter((value) => {
    const key = value.toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
