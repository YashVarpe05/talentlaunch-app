// Skill vocabulary validation against real resumes.
//
// tests/skill-taxonomy.ts scores the extractor against 125 cases written by
// hand. 100% there means the extractor agrees with its author's assumptions
// about how people write resumes — not with how this product's users actually
// write them. Indian campus resumes carry patterns nobody invents reliably from
// memory: "C/C++/Java" slash-lists, "B.Tech CSE", Overleaf and Canva
// multi-column templates, institute-specific project vocabulary.
//
// This script runs the real extractor over real resumes and reports what the
// vocabulary MISSES. Its primary output is a ranked list of skill-like phrases
// that appear in candidates' own Skills sections and resolve to nothing.
//
// Privacy: fixtures are git-ignored and must be consented resumes (see
// evals/parser/README.md). Output is limited to skill tokens and per-file
// counts — never resume prose, never full paths. Do not point this at the
// production resumes bucket: those users consented to a waitlist, not to being
// an eval corpus.
//
// Usage:
//   npm run qa:taxonomy-corpus                    # evals/taxonomy/fixtures
//   npm run qa:taxonomy-corpus -- path/to/folder
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { canonicalSkillName, findKnownResumeSkills, RESUME_SKILL_NAMES } from "../src/lib/resume-skill-taxonomy";
import { isAtsStandardHeading, suggestStandardHeading } from "../src/lib/ats-format";
import { parseResumeFile, parseResumeTextDocument } from "../src/lib/resume-parser";
import type { CanonicalResumeDocument } from "../src/lib/resume-foundation";

const SUPPORTED = new Set([".pdf", ".docx", ".txt", ".md"]);

// Phrases that survive delimiter splitting but are not skills. Kept short on
// purpose: over-filtering here hides real gaps, which is the whole point.
const NOT_A_SKILL = new Set([
  "and", "or", "etc", "others", "various", "basic", "basics", "advanced", "intermediate",
  "beginner", "proficient", "familiar", "experience", "experienced", "knowledge", "skills",
  "technical skills", "soft skills", "tools", "technologies", "languages", "frameworks",
  "libraries", "databases", "concepts", "core", "other", "good", "strong", "working",
]);

// Identifier and provenance fields carry UUIDs and enum tags, not resume prose.
// Walking them blindly floods the gap report with noise shaped like unknown
// skills, which is exactly the signal this script exists to keep clean.
const METADATA_KEY = /^(id|.*Id|.*Ids|fileHash|type|kind|position|heading|sourceRefs?|lineIds?)$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function collectStrings(value: unknown, into: string[]): void {
  if (typeof value === "string") {
    if (!UUID.test(value)) into.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, into);
  } else if (value && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      if (METADATA_KEY.test(key)) continue;
      collectStrings(item, into);
    }
  }
}

function sectionText(document: CanonicalResumeDocument, kinds: string[]): string {
  const parts: string[] = [];
  for (const section of document.sections) {
    if (!kinds.includes(section.type)) continue;
    collectStrings(section.items, parts);
  }
  return parts.join(" \n ");
}

function allText(document: CanonicalResumeDocument): string {
  const parts: string[] = [];
  collectStrings(document.sections, parts);
  return parts.join(" \n ");
}

/** Split a Skills section the way candidates actually punctuate one. */
function candidatePhrases(text: string): string[] {
  return text
    .split(/[,;|·•\n\r\t]+|\s{3,}|\s\/\s|(?<=[a-z])\/(?=[A-Z])/)
    .map((phrase) => phrase.replace(/^[\s\-–—*:.()[\]]+|[\s\-–—*:.()[\]]+$/g, "").trim())
    .filter(Boolean);
}

function isPlausibleSkill(phrase: string): boolean {
  if (phrase.length < 2 || phrase.length > 40) return false;
  if (NOT_A_SKILL.has(phrase.toLowerCase())) return false;
  if (!/[a-zA-Z]/.test(phrase)) return false;
  if (/^\d/.test(phrase)) return false;
  // A whole sentence is a parse artifact, not a skill entry.
  if (phrase.split(/\s+/).length > 4) return false;
  return true;
}

// Domains and degree abbreviations match the technology shape but are never skills.
const NOT_TECH_TOKEN = /^(?:[\w-]+\.(?:com|in|org|net|io|dev|co)|B\.?(?:Tech|E|Sc|A|Com)|M\.?(?:Tech|E|Sc|A|Com|BA)|Ph\.?D)$/i;

/** Tokens that look like technology regardless of section: dots, plus, hash, digits. */
function techLikeTokens(text: string): string[] {
  return (text.match(/\b[A-Za-z][A-Za-z0-9]*(?:[.+#][A-Za-z0-9+#]+)+\b|\b[A-Z][A-Za-z]*\d+(?:\.\d+)*\b/g) ?? [])
    .map((token) => token.replace(/[.]+$/, ""))
    .filter((token) => token.length >= 2 && token.length <= 24 && !NOT_TECH_TOKEN.test(token));
}

function known(phrase: string): boolean {
  return canonicalSkillName(phrase) != null || findKnownResumeSkills(phrase).length > 0;
}

function bump(map: Map<string, { count: number; files: Set<string> }>, key: string, file: string) {
  const entry = map.get(key) ?? { count: 0, files: new Set<string>() };
  entry.count += 1;
  entry.files.add(file);
  map.set(key, entry);
}

async function loadDocument(file: string): Promise<CanonicalResumeDocument> {
  const extension = path.extname(file).toLowerCase();
  const input = { documentId: "00000000-0000-4000-8000-000000000010", importedAt: new Date().toISOString() };
  if (extension === ".pdf" || extension === ".docx") {
    const bytes = new Uint8Array(await readFile(file));
    const parsed = await parseResumeFile(bytes, extension === ".pdf" ? "pdf" : "docx", input);
    return parsed.document;
  }
  return parseResumeTextDocument(await readFile(file, "utf8"), input).document;
}

async function main() {
  const target = path.resolve(process.argv[2] || "evals/taxonomy/fixtures");
  let entries: string[];
  try {
    entries = (await readdir(target)).filter((name) => SUPPORTED.has(path.extname(name).toLowerCase()));
  } catch {
    console.error(
      `\n  No fixture directory at ${path.relative(process.cwd(), target)}\n\n` +
        "  Create it and drop consented resumes in (.pdf, .docx, .txt, .md).\n" +
        "  It is git-ignored, so nothing real is committed. Then re-run:\n" +
        "    npm run qa:taxonomy-corpus\n",
    );
    process.exit(1);
  }
  if (!entries.length) {
    console.error(`\n  ${path.relative(process.cwd(), target)} has no .pdf/.docx/.txt/.md files.\n`);
    process.exit(1);
  }

  const missingFromSkills = new Map<string, { count: number; files: Set<string> }>();
  const missingTechLike = new Map<string, { count: number; files: Set<string> }>();
  // Section headings the ATS check would flag. The same question the skills
  // report asks, put to the other dictionary: an audit of thirty-two headings
  // written from memory accepted seven, and a dictionary built from recall
  // rather than from documents is exactly what this script exists to catch.
  const unrecognisedHeadings = new Map<string, { count: number; files: Set<string> }>();
  const aliasHits = new Map<string, number>();
  const perFile: Array<{ name: string; skills: number; phrases: number }> = [];
  const failures: Array<{ name: string; reason: string }> = [];

  for (const name of entries) {
    try {
      const document = await loadDocument(path.join(target, name));
      const skillsText = sectionText(document, ["skills"]);
      const full = allText(document);
      const found = findKnownResumeSkills(full);

      // Which canonical names were reached through a non-canonical spelling? A
      // canonical name absent from the raw text means an alias did the work.
      for (const canonical of found) {
        const literal = new RegExp(canonical.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
        if (!literal.test(full)) aliasHits.set(canonical, (aliasHits.get(canonical) ?? 0) + 1);
      }

      const phrases = candidatePhrases(skillsText).filter(isPlausibleSkill);
      for (const phrase of phrases) if (!known(phrase)) bump(missingFromSkills, phrase, name);
      for (const token of techLikeTokens(full)) if (!known(token)) bump(missingTechLike, token, name);

      for (const section of document.sections) {
        const heading = section.heading.trim();
        if (heading && !isAtsStandardHeading(heading)) bump(unrecognisedHeadings, heading, name);
      }

      perFile.push({ name, skills: found.length, phrases: phrases.length });
    } catch (error) {
      failures.push({ name, reason: error instanceof Error ? error.message : String(error) });
    }
  }

  const files = perFile.length;
  console.log("\n─── taxonomy vs. real resumes ──────────────────────────────\n");
  console.log(`  ${files} resume${files === 1 ? "" : "s"} parsed · vocabulary has ${RESUME_SKILL_NAMES.length} canonical skills\n`);

  // ── Coverage ─────────────────────────────────────────────────────────
  const counts = perFile.map((row) => row.skills).sort((a, b) => a - b);
  const median = counts.length ? counts[Math.floor(counts.length / 2)] : 0;
  const thin = perFile.filter((row) => row.skills < 3);
  console.log(`  skills found per resume: median ${median}, min ${counts[0] ?? 0}, max ${counts[counts.length - 1] ?? 0}`);
  if (thin.length) {
    console.log(`  ${thin.length} resume(s) yielded under 3 skills — likely a parse failure or a real vocabulary hole:`);
    for (const row of thin) console.log(`    ${row.name}  (${row.skills} skills, ${row.phrases} skill phrases in section)`);
  }
  console.log("");

  // ── The money output ─────────────────────────────────────────────────
  console.log("  UNRECOGNISED phrases from candidates' own Skills sections");
  console.log("  (ranked by resumes containing them — the top of this list is your next alias batch)\n");
  const rankedSkills = [...missingFromSkills.entries()].sort(
    (a, b) => b[1].files.size - a[1].files.size || b[1].count - a[1].count,
  );
  if (!rankedSkills.length) console.log("    none — every skills-section phrase resolved");
  for (const [phrase, entry] of rankedSkills.slice(0, 40)) {
    console.log(`    ${String(entry.files.size).padStart(3)} resume(s)  ${phrase}`);
  }
  if (rankedSkills.length > 40) console.log(`    … and ${rankedSkills.length - 40} more`);
  console.log("");

  console.log("  UNRECOGNISED technology-shaped tokens anywhere in the resume");
  console.log("  (versioned or punctuated forms — noisier, skim rather than adopt wholesale)\n");
  const rankedTech = [...missingTechLike.entries()].sort(
    (a, b) => b[1].files.size - a[1].files.size || b[1].count - a[1].count,
  );
  if (!rankedTech.length) console.log("    none");
  for (const [token, entry] of rankedTech.slice(0, 25)) {
    console.log(`    ${String(entry.files.size).padStart(3)} resume(s)  ${token}`);
  }
  console.log("");

  // ── The other dictionary ─────────────────────────────────────────────
  console.log("  SECTION HEADINGS the ATS check would flag");
  console.log("  (each one tells a candidate the section under it can be dropped, so a");
  console.log("   common heading here is either a missing alias or advice worth keeping)\n");
  const rankedHeadings = [...unrecognisedHeadings.entries()].sort(
    (a, b) => b[1].files.size - a[1].files.size || b[1].count - a[1].count,
  );
  if (!rankedHeadings.length) console.log("    none — every heading resolved to a standard name");
  for (const [heading, entry] of rankedHeadings.slice(0, 25)) {
    const suggestion = suggestStandardHeading(heading);
    console.log(
      `    ${String(entry.files.size).padStart(3)} resume(s)  ${heading}`
      + (suggestion ? `  → suggests ${suggestion}` : "  → no suggestion"),
    );
  }
  if (rankedHeadings.length > 25) console.log(`    … and ${rankedHeadings.length - 25} more`);
  console.log("");

  // ── Did the aliases earn their place? ────────────────────────────────
  console.log("  skills reached ONLY through an alias (the bug this vocabulary fixed, seen in the wild)\n");
  const rankedAliases = [...aliasHits.entries()].sort((a, b) => b[1] - a[1]);
  if (!rankedAliases.length) console.log("    none in this corpus");
  for (const [canonical, count] of rankedAliases.slice(0, 20)) {
    console.log(`    ${String(count).padStart(3)} resume(s)  ${canonical}`);
  }
  console.log("");

  if (failures.length) {
    console.log("  files that failed to parse\n");
    for (const failure of failures) console.log(`    ${failure.name}: ${failure.reason}`);
    console.log("");
  }

  console.log("─── next step ──────────────────────────────────────────────\n");
  console.log(
    "  Review the first list by hand. Add a phrase as an alias only when it is\n" +
      "  unambiguous in a resume — precision beats recall, because inventing a skill\n" +
      "  the candidate never claimed breaks Evidence Before Claims. Then extend\n" +
      "  tests/skill-taxonomy.ts with a labeled case for each addition, so the\n" +
      "  baseline keeps measuring what you just added.\n",
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
