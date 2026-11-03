// Generates the O*NET expansion layer for the resume skill vocabulary.
//
// The hand-curated core in resume-skill-taxonomy.ts is web/software-only, which
// qa:taxonomy-corpus exposed: an electronics resume matched 2 declared skills
// out of 10, missing Verilog, AutoCAD, SolidWorks and the rest. Indian campus
// placements are not only CS branches, so that gap is a product problem.
//
// Lightcast and ESCO both require registration and neither states reuse terms
// on its download page. O*NET does not: direct download, CC BY 4.0, commercial
// use permitted with attribution. It ships a Software Skills file of ~31.8k
// occupation/technology rows, of which a curated "Hot Technology" and
// "In Demand" subset is the part worth importing.
//
// Raw O*NET names are not usable as canonical skills — they are vendor-prefixed
// and often descriptive ("Dassault Systemes SolidWorks", "Autodesk AutoCAD",
// "Ansible software"). This normalizes them to the form a candidate actually
// writes and keeps the original as an alias, which is exactly what the alias
// architecture is for.
//
// The generated module is committed and reviewable. The 13MB source archive is
// not — pass its path:
//
//   npx tsx scripts/build-onet-skills.ts "<dir>/Software Skills.txt"
import { readFileSync, writeFileSync } from "node:fs";
import { CURATED_SKILL_SURFACES } from "../src/lib/resume-skill-taxonomy";

const OUT = "src/lib/resume-skill-taxonomy-onet.ts";

// Stripped from the front of a name. A candidate writes "Photoshop" or "Adobe
// Photoshop"; both should resolve, and the shorter form reads better on a chip.
const VENDOR_PREFIXES = [
  "Adobe Systems", "Adobe", "Amazon Web Services AWS", "Amazon Web Services", "Amazon",
  "Apache Software Foundation", "Apache", "Autodesk", "Dassault Systemes", "MathWorks",
  "The MathWorks", "Microsoft", "National Instruments", "Oracle", "Google", "IBM",
  "SAP", "Salesforce", "Atlassian", "JetBrains", "Red Hat", "VMware", "Hewlett Packard",
  "Sun Microsystems", "Siemens", "PTC",
  "Elastic", "Docker", "GitHub", "Progress", "Micro Focus", "Citrix",
  // Deliberately NOT stripped: Altium, ANSYS, Cadence, Synopsys. For EDA and
  // simulation tools the vendor name is part of what people write and search
  // for -- "Altium Designer", not "Designer".
];

// Stripped from the end. O*NET appends category words that nobody writes on a
// resume: "Ansible software", "Kubernetes system".
const GENERIC_SUFFIXES = [
  "software", "system", "systems", "suite", "tool", "tools", "platform",
  "environment", "application", "applications", "program", "programs", "package",
  // Reducing these lets a name collapse onto its base product, so "Rust
  // programming language" and "Spring Framework" are recognised as the core
  // entries they already are rather than imported as separate skills.
  "framework", "language", "programming", "toolkit", "automation",
];

// Never import these, whatever O*NET says. Short or ambiguous forms wreck
// precision, and inventing a skill the candidate never claimed breaks Evidence
// Before Claims. Same rule as the hand-curated core's rejected-alias list.
const NEVER_IMPORT = new Set([
  "c", "r", "go", "d", "j", "ml", "ai", "cv", "os", "ts", "js", "db", "ui", "ux",
  "sql", "xml", "css", "html", "web", "data", "cloud", "office", "word", "excel",
  "access", "outlook", "project", "visio", "teams", "meet", "slack", "zoom",
  "email software", "spreadsheet", "word processing", "presentation",
  // Ordinary English that O*NET uses as a product label. Each of these would
  // fire on normal resume prose — "improved reporting", "business impact",
  // "reduced purchasing costs" — and manufacture a skill nobody claimed.
  "analytics", "business", "database", "docs", "edge", "epic", "facebook",
  "google", "power", "productivity", "purchasing", "payroll", "reporting",
  "sheets", "statistical", "simulation", "software", "tax", "windows",
  "workspace", "ads", "acrobat", "firewall", "chatbot", "disassembler",
  "analytical", "graphics", "presentation", "calendar", "dictionary",
  "single sign-on sso", "erp", "hris",
]);

// A real product name carries at least one distinctive token. A name built only
// from these is a category description — "Inventory management", "Web browser",
// "Version control" — and matches prose rather than a technology.
const CATEGORY_TOKENS = new Set([
  "web", "browser", "server", "version", "control", "video", "editing", "audio",
  "inventory", "management", "order", "patient", "software", "development",
  "relational", "applicant", "tracking", "embedded", "systems", "system",
  "framework", "vector", "electronic", "lab", "notebook", "clinical", "trial",
  "single", "sign", "on", "sso", "database", "analytics", "reporting", "data",
  "enterprise", "business", "office", "desktop", "mobile", "network", "security",
  "cloud", "storage", "file", "transfer", "content", "document", "records",
  "customer", "human", "resource", "resources", "planning", "scheduling",
  "collaboration", "conferencing", "messaging", "learning", "training",
  "accounting", "billing", "payroll", "tax", "medical", "health", "library",
  "graphics", "design", "modeling", "simulation", "testing", "monitoring",
  "programming", "language", "script", "scripting", "tool", "platform", "suite",
]);

// Single-word product names that are also ordinary English. A generated layer
// cannot be trusted with these: "inventor of the process", "I concur", "head
// chef", "the Maya calendar" would each manufacture a skill the candidate never
// claimed. Matching is case-insensitive, so capitalisation cannot rescue them.
//
// Several are real and useful tools — Chef, Puppet, Maven, Hive. Excluding them
// here costs recall, which is the cheaper mistake: a missing skill loses a
// suggestion, an invented one breaks Evidence Before Claims. Add them to the
// hand-curated core deliberately if they turn out to matter for this audience.
//
// Kept despite being dictionary words, because in a resume they are
// overwhelmingly the technology: Snowflake, Redshift, Tomcat.
const AMBIGUOUS_ENGLISH = new Set([
  "chef", "concur", "inventor", "maven", "puppet", "hive", "maya", "asana",
  "audition", "canvas", "spark", "storm", "flow", "pilot", "origin",
  "unity", "blender", "processing", "arena", "mirror", "prism", "atlas",
]);

/** True when every token is a generic category word, so the name is a label. */
function isCategoryLabel(name: string): boolean {
  const tokens = name.toLowerCase().split(/\s+/).filter(Boolean);
  return tokens.length > 0 && tokens.every((token) => CATEGORY_TOKENS.has(token));
}

type OnetSkill = { name: string; aliases: string[]; category: string; hot: boolean };

function stripPrefix(value: string): string {
  for (const prefix of VENDOR_PREFIXES) {
    const lead = `${prefix} `;
    if (value.toLowerCase().startsWith(lead.toLowerCase()) && value.length > lead.length + 2) {
      return value.slice(lead.length).trim();
    }
  }
  return value;
}

function stripSuffix(value: string): string {
  let result = value;
  for (;;) {
    const words = result.split(/\s+/);
    const last = words[words.length - 1]?.toLowerCase() ?? "";
    if (words.length > 1 && GENERIC_SUFFIXES.includes(last)) {
      result = words.slice(0, -1).join(" ");
      continue;
    }
    return result.trim();
  }
}

/** A name a person would actually write on a resume, or nothing. */
function normalize(raw: string): string | null {
  const cleaned = raw.replace(/\s+/g, " ").trim();
  if (!cleaned) return null;
  const candidate = stripSuffix(stripPrefix(cleaned));
  if (!candidate) return null;
  // Descriptive phrases masquerading as products, e.g. "Very high speed
  // integrated circuit VHSIC hardware description language VHDL simulation".
  if (candidate.split(/\s+/).length > 3) return null;
  if (candidate.length < 3 || candidate.length > 32) return null;
  if (NEVER_IMPORT.has(candidate.toLowerCase())) return null;
  if (isCategoryLabel(candidate)) return null;
  // Single-word dictionary collisions only; a multi-word name like
  // "Maxon Cinema 4D" carries enough context to be unambiguous.
  if (!candidate.includes(" ") && AMBIGUOUS_ENGLISH.has(candidate.toLowerCase())) return null;
  if (!/[a-zA-Z]/.test(candidate)) return null;
  // Version-numbered editions collapse onto the base product elsewhere.
  if (/\b(v?\d+(\.\d+)*|20\d\d)$/i.test(candidate)) return null;
  return candidate;
}

function main() {
  const source = process.argv[2];
  if (!source) throw new Error('Usage: tsx scripts/build-onet-skills.ts "<dir>/Software Skills.txt"');

  const rows = readFileSync(source, "utf8").split(/\r?\n/).slice(1).filter(Boolean);
  const bySkill = new Map<string, OnetSkill>();
  // Core only — see CURATED_SKILL_SURFACES. Comparing against the merged
  // vocabulary would make this script skip everything it emitted last time.
  const coreNames = CURATED_SKILL_SURFACES;
  let considered = 0;

  for (const row of rows) {
    const [, example, , elementName, hotFlag, demandFlag] = row.split("\t");
    if (!example) continue;
    // The curated tier only. All 8,753 distinct technologies would drown the
    // vocabulary in per-vendor products and destroy precision.
    if (hotFlag !== "Y" && demandFlag !== "Y") continue;
    considered += 1;

    const name = normalize(example);
    if (!name) continue;
    // The hand-curated core is authoritative; never shadow or duplicate it.
    if (coreNames.has(name.toLowerCase())) continue;

    const entry = bySkill.get(name.toLowerCase()) ?? {
      name,
      aliases: [],
      category: elementName ?? "",
      hot: false,
    };
    entry.hot = entry.hot || hotFlag === "Y";
    const full = example.replace(/\s+/g, " ").trim();
    if (full.toLowerCase() !== name.toLowerCase() && full.split(/\s+/).length <= 5 && !entry.aliases.includes(full)) {
      entry.aliases.push(full);
    }
    bySkill.set(name.toLowerCase(), entry);
  }

  const skills = [...bySkill.values()].sort((a, b) => a.name.localeCompare(b.name));
  const lines = skills.map((skill) => {
    const aliases = skill.aliases.length
      ? `, aliases: [${skill.aliases.map((alias) => JSON.stringify(alias)).join(", ")}]`
      : "";
    return `  { name: ${JSON.stringify(skill.name)}${aliases} },`;
  });

  const file = `// GENERATED by scripts/build-onet-skills.ts — do not edit by hand.
//
// Source: O*NET 30.3 Database, "Software Skills", U.S. Department of Labor,
// Employment and Training Administration. Used under CC BY 4.0
// (https://creativecommons.org/licenses/by/4.0/). Names are modified: vendor
// prefixes and trailing category words are removed so entries match what a
// candidate writes, with the original O*NET string kept as an alias.
//
// Only the "Hot Technology" and "In Demand" rows are imported. The full 8,753
// distinct technologies would swamp the hand-curated core with per-vendor
// products and destroy extraction precision.
//
// Anything already known to resume-skill-taxonomy.ts is skipped: the curated
// core is authoritative and this layer only fills gaps.
export type OnetSkillSeed = { name: string; aliases?: readonly string[] };

export const ONET_SKILL_SEEDS: readonly OnetSkillSeed[] = [
${lines.join("\n")}
];
`;

  writeFileSync(OUT, file, "utf8");
  console.log(`  curated rows considered: ${considered}`);
  console.log(`  skills emitted:          ${skills.length}`);
  console.log(`  aliases emitted:         ${skills.reduce((sum, skill) => sum + skill.aliases.length, 0)}`);
  console.log(`  written to ${OUT}`);
}

main();
