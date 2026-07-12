import JSZip from "jszip";

const MAX_CSV_BYTES = 2_000_000;
const MAX_SECTION_ROWS = 100;
const MAX_ARCHIVE_ENTRIES = 500;

type CsvRow = Record<string, string>;

export type LinkedInArchiveResult = {
  profileText: string;
  filesUsed: string[];
  counts: {
    positions: number;
    skills: number;
    education: number;
    projects: number;
    certifications: number;
    featured: number;
    volunteer: number;
    organizations: number;
    recommendations: number;
    publications: number;
    languages: number;
  };
};

export function parseLinkedInCsv(text: string): CsvRow[] {
  const table: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      if (row.some((value) => value.trim())) table.push(row);
      row = [];
      field = "";
    } else if (char !== "\r") {
      field += char;
    }
  }

  row.push(field);
  if (row.some((value) => value.trim())) table.push(row);
  const headers = (table.shift() ?? []).map((value) => value.replace(/^\uFEFF/, "").trim());

  return table.slice(0, MAX_SECTION_ROWS).map((values) =>
    Object.fromEntries(headers.map((header, index) => [header, values[index]?.trim() ?? ""])),
  );
}

export async function linkedInArchiveToProfileText(bytes: Uint8Array): Promise<LinkedInArchiveResult> {
  const archive = await JSZip.loadAsync(bytes);
  if (Object.keys(archive.files).length > MAX_ARCHIVE_ENTRIES) {
    throw new Error("LinkedIn archive contains too many files.");
  }
  const filesUsed: string[] = [];

  async function rowsFor(filename: string): Promise<CsvRow[]> {
    const entry = Object.values(archive.files).find(
      (item) => !item.dir && item.name.split("/").pop()?.toLowerCase() === filename.toLowerCase(),
    );
    if (!entry) return [];
    const text = await readBoundedText(entry, filename);
    filesUsed.push(filename);
    return parseLinkedInCsv(text);
  }

  async function rowsForAny(...filenames: string[]): Promise<CsvRow[]> {
    for (const filename of filenames) {
      const rows = await rowsFor(filename);
      if (rows.length) return rows;
    }
    return [];
  }

  const [profiles, positions, skills, education, projects, certifications, featured, volunteer, organizations, recommendations, publications, languages] = await Promise.all([
    rowsFor("Profile.csv"),
    rowsFor("Positions.csv"),
    rowsFor("Skills.csv"),
    rowsFor("Education.csv"),
    rowsFor("Projects.csv"),
    rowsFor("Certifications.csv"),
    rowsForAny("Rich Media.csv", "RichMedia.csv"),
    rowsForAny("Volunteering.csv", "Volunteer Experience.csv"),
    rowsFor("Organizations.csv"),
    rowsForAny("Recommendations Received.csv", "Recommendations_Received.csv"),
    rowsFor("Publications.csv"),
    rowsFor("Languages.csv"),
  ]);

  if (filesUsed.length === 0) {
    throw new Error("No supported LinkedIn profile files were found in this archive.");
  }

  const profile = profiles[0] ?? {};
  const firstName = value(profile, "First Name", "FirstName");
  const lastName = value(profile, "Last Name", "LastName");
  const name = clean(`${firstName} ${lastName}`) || "LinkedIn Profile";
  const headline = value(profile, "Headline");
  const location = value(profile, "Geo Location", "Location");
  const summary = value(profile, "Summary", "About");
  const lines = [name];
  if (headline) lines.push(headline);
  if (location) lines.push(location);

  addSection(lines, "Summary", summary ? [summary] : []);
  addSection(lines, "Experience", positions.flatMap(positionLines));
  addSection(lines, "Education", education.flatMap(educationLines));
  addSection(lines, "Top Skills", skills.map((row) => value(row, "Name", "Skill Name", "Skill")).filter(Boolean));
  addSection(lines, "Projects", projects.flatMap(projectLines));
  addSection(lines, "Certifications", certifications.flatMap(certificationLines));
  addSection(lines, "Featured", featured.flatMap(genericRowLines));
  addSection(lines, "Volunteer", volunteer.flatMap(genericRowLines));
  addSection(lines, "Organizations", organizations.flatMap(genericRowLines));
  addSection(lines, "Recommendations", recommendations.flatMap(genericRowLines));
  addSection(lines, "Publications", publications.flatMap(genericRowLines));
  addSection(lines, "Languages", languages.flatMap(genericRowLines));

  return {
    profileText: `${lines.join("\n").trim()}\n`,
    filesUsed,
    counts: {
      positions: positions.length,
      skills: skills.length,
      education: education.length,
      projects: projects.length,
      certifications: certifications.length,
      featured: featured.length,
      volunteer: volunteer.length,
      organizations: organizations.length,
      recommendations: recommendations.length,
      publications: publications.length,
      languages: languages.length,
    },
  };
}

async function readBoundedText(entry: JSZip.JSZipObject, filename: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;
    const stream = entry.nodeStream("nodebuffer") as NodeJS.ReadableStream & { destroy(error?: Error): void };

    stream.on("data", (chunk: Buffer) => {
      if (settled) return;
      total += chunk.byteLength;
      if (total > MAX_CSV_BYTES) {
        settled = true;
        const error = new Error(`${filename} is too large.`);
        stream.destroy(error);
        reject(error);
        return;
      }
      chunks.push(Buffer.from(chunk));
    });
    stream.on("error", (error) => {
      if (!settled) reject(error);
      settled = true;
    });
    stream.on("end", () => {
      if (!settled) resolve(Buffer.concat(chunks).toString("utf8"));
      settled = true;
    });
  });
}

function normalizedKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function value(row: CsvRow, ...names: string[]): string {
  const wanted = new Set(names.map(normalizedKey));
  const match = Object.entries(row).find(([key]) => wanted.has(normalizedKey(key)));
  return clean(match?.[1] ?? "");
}

function clean(value: string): string {
  return value.replace(/\s+/g, " ").trim().slice(0, 4000);
}

function addSection(lines: string[], heading: string, values: string[]) {
  const cleanValues = values.map(clean).filter(Boolean);
  if (cleanValues.length === 0) return;
  lines.push("", heading, ...cleanValues);
}

function positionLines(row: CsvRow): string[] {
  const title = value(row, "Title");
  const company = value(row, "Company Name", "Company");
  const location = value(row, "Location");
  const started = value(row, "Started On", "Start Date");
  const finished = value(row, "Finished On", "End Date") || "Present";
  const description = value(row, "Description");
  return [
    clean([title, company && `at ${company}`, location && `- ${location}`].filter(Boolean).join(" ")),
    started ? `${started} - ${finished}` : "",
    description,
  ].filter(Boolean);
}

function educationLines(row: CsvRow): string[] {
  const school = value(row, "School Name", "School");
  const degree = value(row, "Degree Name", "Degree");
  const field = value(row, "Field Of Study", "Field of Study");
  const started = value(row, "Start Date", "Started On");
  const finished = value(row, "End Date", "Finished On");
  return [
    clean([degree, field && `in ${field}`, school && `- ${school}`].filter(Boolean).join(" ")),
    clean([started, finished].filter(Boolean).join(" - ")),
  ].filter(Boolean);
}

function projectLines(row: CsvRow): string[] {
  return [
    value(row, "Title", "Name"),
    value(row, "Description"),
    value(row, "Url", "URL"),
  ].filter(Boolean);
}

function certificationLines(row: CsvRow): string[] {
  const name = value(row, "Name", "Certification Name");
  const authority = value(row, "Authority", "Issuing Organization");
  return [clean([name, authority && `- ${authority}`].filter(Boolean).join(" "))].filter(Boolean);
}

function genericRowLines(row: CsvRow): string[] {
  const line = clean(Object.values(row).filter(Boolean).join(" | "));
  return line ? [line] : [];
}
