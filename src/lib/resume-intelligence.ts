import { createHash } from "node:crypto";
import type {
  CanonicalBullet,
  CanonicalResumeDocument,
} from "./resume-foundation";
import { findKnownResumeSkills } from "./resume-skill-taxonomy";
import type { ResumeParseEnvelope } from "./resume-parser-types";
import type {
  IntelligenceApplicability,
  IntelligenceCategoryScore,
  IntelligenceEngineResult,
  IntelligenceEvidence,
  IntelligenceFactor,
  IntelligenceFinding,
  IntelligenceRecommendation,
  ResumeIntelligenceReport,
  ResumeSectionIntelligenceScore,
} from "./resume-intelligence-types";

const METHODOLOGY_VERSION = "1.1.0";
const FACTOR_VERSION = "1.1.0";
const ENGINE_VERSION = "1.1.0";

const CATEGORY_DEFINITIONS = [
  { id: "ats_interoperability", name: "ATS Interoperability", weight: 15 },
  { id: "structure_completeness", name: "Structure and Completeness", weight: 10 },
  { id: "content_writing", name: "Content and Writing", weight: 15 },
  { id: "impact_evidence", name: "Impact and Evidence", weight: 20 },
  { id: "skill_evidence", name: "Skill Evidence and Technical Depth", weight: 15 },
  { id: "project_quality", name: "Project Quality", weight: 15 },
  { id: "career_narrative", name: "Career Narrative and Progression Evidence", weight: 5 },
  { id: "professional_basics", name: "Professional Basics", weight: 5 },
] as const;

// Anchored on purpose: a strong bullet leads with the verb. But the anchor was
// absolute, so "Successfully migrated 40 services" scored as having no action at
// all — the adverb people are told to avoid was being punished twice. One
// optional leading adverb is now tolerated, and the verb list covers the ones
// engineers actually write: wrote, rewrote, debugged, spearheaded.
const ACTION_RE = /^(?:\w+ly\s+)?(?:built|developed|designed|implemented|created|owned|led|launched|improved|reduced|increased|optimized|automated|migrated|architected|shipped|delivered|engineered|integrated|deployed|managed|maintained|mentored|analyzed|researched|tested|documented|configured|established|coordinated|supported|introduced|drove|facilitated|partnered|collaborated|produced|resolved|remediated|standardized|defined|refactored|scaled|streamlined|achieved|published|presented|trained|contributed|completed|wrote|rewrote|rebuilt|debugged|diagnosed|instrumented|spearheaded|led|prototyped|shipped|ported|upgraded|hardened|decomposed|consolidated|benchmarked|profiled|reviewed)\b/i;
const OUTCOME_RE = /\b(?:result(?:ed|ing)?|improv(?:ed|ing)|reduc(?:ed|ing)|increas(?:ed|ing)|sav(?:ed|ing)|enabl(?:ed|ing)|grew|accelerat(?:ed|ing)|adopt(?:ed|ing)|launch(?:ed|ing)|shipp(?:ed|ing)|publish(?:ed|ing)|won|resolv(?:ed|ing)|prevent(?:ed|ing)|deliver(?:ed|ing)|achiev(?:ed|ing)|boost(?:ed|ing)|lower(?:ed|ing)|eliminat(?:ed|ing)|replac(?:ed|ing)|help(?:ed|ing)|ensur(?:ed|ing)|protect(?:ed|ing)|avoid(?:ed|ing)|support(?:ed|ing)|cut|decreas(?:ed|ing)|doubl(?:ed|ing)|tripl(?:ed|ing)|halv(?:ed|ing)|unblock(?:ed|ing)|shorten(?:ed|ing)|sped|freed|recover(?:ed|ing)|stabilis(?:ed|ing)|stabiliz(?:ed|ing)|simplif(?:ied|ying))\b/i;
const SCOPE_RE = /\b(?:users?|customers?|students?|teams?|services?|microservices?|clusters?|clients?|tenants?|partners?|markets?|cohorts?|repositories|requests?|records?|datasets?|countries|regions|stakeholders?|workflows?|applications?|endpoints?|journeys?|components?|maintainers?|releases?|submissions?|forms?|pages?|events?|features?|systems?|process(?:es)?|daily|weekly|monthly|production|enterprise|cross-functional)\b/i;
const QUALITY_RE = /\b(?:test(?:ed|ing|s)?|reliab(?:le|ility)|accessib(?:le|ility)|secur(?:e|ity)|performance|latency|availability|monitoring|observability|deployment|ci\/cd|coverage|validation|error handling|alert(?:s|ing)?|retr(?:y|ies)|idempoten(?:t|cy)|rollback|failover|load test(?:ing|s)?|lint(?:ing)?|code review)\b/i;
// "cache" never matched "caching", which is how anyone describes the work, and
// indexing was absent entirely. Stems rather than exact words.
const DEPTH_RE = /\b(?:architecture|pipeline|distributed|schema|database|cach(?:e|es|ing)|queue|api|model|algorithm|component|service|integration|index(?:es|ing)?|rate limit(?:ing|s)?|shard(?:ing|s)?|replicat(?:ion|ed)|concurren(?:t|cy)|backpressure|idempoten(?:t|cy)|partition(?:ing|s)?|trade-?off|constraint|authentication|authorization|migration|optimization)\b/i;
// Drives impact.measure_context, the weight-20 factor behind Impact and
// Evidence. An audit against twenty realistic engineering bullets caught only
// five: latency in ms, throughput in QPS, sizes in KB/TB, magnitudes like 2.5M,
// bare before/after pairs, and countable nouns were all invisible. A candidate
// who quantified everything scored as if they had quantified nothing.
//
// Four shapes, each deliberately bounded:
//   1. number + unit, with one optional adjective between them so "3 junior
//      engineers" and "40 pull requests" count
//   2. a magnitude suffix bound to the number \u2014 2.5M, 10K
//   3. currency
//   4. a measured change, "from 1200ms to 400ms" or "from 44 to 96", with year
//      pairs excluded so employment and education date ranges never qualify
const METRIC_RE = /(?:\b(?:\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten)\s*(?:[a-z-]+\s+)?(?:%|(?:percent|users?|customers?|students?|requests?|records?|endpoints?|tests?|journeys?|issues?|maintainers?|releases?|workflows?|applications?|components?|states?|submissions?|features?|files?|events?|hours?|minutes?|seconds?|days?|weeks?|months?|ms|milliseconds?|secs?|mins?|hrs?|kb|mb|gb|tb|pb|qps|rps|tps|queries|transactions|deploys|commits|repos|repositories|engineers|developers|services|microservices|downloads|installs|sessions|orders|tickets|subscribers|clients|articles|x\b|k\b|million|lakh|crore)\b)|\b\d+(?:\.\d+)?[KMB]\b|[$\u20B9\u20AC]\s*\d+|\bfrom\s+(?!(?:19|20)\d{2}\b)\d+(?:\.\d+)?\s*[a-z%]{0,12}\s*to\s+(?!(?:19|20)\d{2}\b)\d+(?:\.\d+)?)/i;
const PLACEHOLDER_RE = /\[(?:x|n|number|metric|percentage|result)[^\]]*\]/i;
const FIRST_PERSON_RE = /\b(?:I|my|me|mine)\b/;
const COMMON_TYPOS = new Map([
  ["accomodate", "accommodate"], ["acheive", "achieve"], ["adress", "address"],
  ["colaborated", "collaborated"], ["commited", "committed"], ["seperate", "separate"],
  ["recieve", "receive"], ["responsibile", "responsible"], ["teh", "the"],
  ["occured", "occurred"], ["definately", "definitely"], ["enviroment", "environment"],
  ["managment", "management"], ["sucess", "success"],
]);
const STOP_WORDS = new Set(["the", "and", "for", "with", "that", "this", "from", "your", "you", "our", "are", "will", "have", "has", "job", "role", "work", "team", "experience", "years", "skills", "ability", "strong", "looking", "candidate", "responsibilities", "requirements"]);

type IntelligenceInput = {
  parserResult: ResumeParseEnvelope<CanonicalResumeDocument>;
  targetRole?: string | null;
  jobDescription?: string | null;
  file?: { filename?: string; sizeBytes?: number; mime?: string };
  now?: Date;
};

type CategoryDefinition = { id: string; name: string; weight: number };

/**
 * One bullet plus the deterministic signals the scoring engines read from it.
 * Exported so evidence-elicitation.ts can decide what to ask a candidate about
 * without re-deriving METRIC_RE and friends — the copy would drift, and the two
 * would then disagree about whether a bullet already carries a metric.
 */
export type BulletObservation = {
  bullet: CanonicalBullet;
  path: string;
  words: number;
  action: boolean;
  outcome: boolean;
  metric: boolean;
  scope: boolean;
  depth: boolean;
  quality: boolean;
};

function clamp(value: number, min = 0, max = 1): number {
  return Math.min(max, Math.max(min, value));
}

function round(value: number, digits = 2): number {
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
}

function average(values: number[], fallback = 0): number {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : fallback;
}

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function id(prefix: string, seed: string): string {
  return `${prefix}-${hash(seed).slice(0, 20)}`;
}

function evidence(path: string, itemId: string | null, sourceRefs: string[], quote: string | null): IntelligenceEvidence {
  return { canonicalPath: path, itemId, sourceLineIds: sourceRefs.map((ref) => ref.replace(/^source-/, "")), quote };
}

function factor(input: {
  factorId: string;
  categoryId: string;
  engineId: string;
  title: string;
  definition: string;
  earned: number | null;
  max: number;
  confidence: number;
  observation: Record<string, unknown>;
  evidence?: IntelligenceEvidence[];
  missing?: string[];
  reasons: string[];
  action?: string | null;
  limitations?: string[];
  applicability?: IntelligenceApplicability;
}): IntelligenceFactor {
  const applicability = input.applicability ?? "scored";
  const score = input.earned == null ? null : round((input.earned / input.max) * 100, 1);
  const spread = score == null ? null : (1 - input.confidence) * 22;
  const status: IntelligenceFactor["status"] = score == null
    ? "informational"
    : score >= 90 ? "strength" : score >= 75 ? "pass" : score >= 50 ? "watch" : score >= 25 ? "issue" : "critical";
  return {
    factorId: input.factorId,
    definitionVersion: FACTOR_VERSION,
    categoryId: input.categoryId,
    ownerEngineId: input.engineId,
    title: input.title,
    definition: input.definition,
    applicability,
    rawObservation: input.observation,
    earnedPoints: input.earned == null ? null : round(input.earned),
    maxPoints: input.max,
    score,
    status,
    confidence: round(clamp(input.confidence), 3),
    interval: spread == null || score == null ? null : { min: round(Math.max(0, score - spread), 1), max: round(Math.min(100, score + spread), 1) },
    evidenceRefs: input.evidence ?? [],
    missingEvidence: input.missing ?? [],
    reasonCodes: input.reasons,
    action: input.action ?? null,
    limitations: input.limitations ?? [],
  };
}

function findingsForFactors(engineId: string, factors: IntelligenceFactor[]): IntelligenceFinding[] {
  return factors.flatMap((item) => {
    if (item.score == null) return [];
    const type: IntelligenceFinding["type"] = item.score >= 85 ? "strength" : item.score < 60 ? "issue" : "observation";
    const severity: IntelligenceFinding["severity"] = item.score < 25 ? "critical" : item.score < 50 ? "high" : item.score < 75 ? "medium" : item.score < 85 ? "low" : "info";
    return [{
      findingId: id("finding", `${engineId}:${item.factorId}:${item.score}`),
      type,
      severity,
      title: item.title,
      observation: item.score >= 85 ? `Strong visible evidence for ${item.title.toLowerCase()}.` : `Visible evidence for ${item.title.toLowerCase()} is incomplete under this methodology.`,
      whyItMatters: item.definition,
      evidenceRefs: item.evidenceRefs,
      confidence: item.confidence,
      sourceEngineId: engineId,
      sourceFactorId: item.factorId,
      resolutionStatus: "open",
    }];
  });
}

function engine(engineId: string, documentHash: string, factors: IntelligenceFactor[], started: number, limitations: string[] = []): IntelligenceEngineResult {
  const scored = factors.filter((item) => item.score != null);
  const applicability: IntelligenceApplicability = scored.length ? (scored.length === factors.length ? "scored" : "partial") : factors.some((item) => item.applicability === "not_applicable") ? "not_applicable" : "insufficient_evidence";
  return {
    engineId,
    engineVersion: ENGINE_VERSION,
    methodologyVersion: METHODOLOGY_VERSION,
    executionId: id("execution", `${documentHash}:${engineId}:${ENGINE_VERSION}`),
    applicability,
    status: "completed",
    factors,
    findings: findingsForFactors(engineId, factors),
    confidence: round(average(scored.map((item) => item.confidence), 0.5), 3),
    coverage: round(factors.length ? scored.length / factors.length : 0, 3),
    limitations,
    safeErrorCode: null,
    durationMs: Math.max(0, Date.now() - started),
  };
}

export function allBullets(document: CanonicalResumeDocument): BulletObservation[] {
  const observations: BulletObservation[] = [];
  const add = (bullet: CanonicalBullet, path: string) => {
    const words = bullet.text.split(/\s+/).filter(Boolean).length;
    observations.push({
      bullet, path, words,
      action: ACTION_RE.test(bullet.text),
      outcome: OUTCOME_RE.test(bullet.text),
      metric: METRIC_RE.test(bullet.text) && !PLACEHOLDER_RE.test(bullet.text),
      scope: SCOPE_RE.test(bullet.text),
      depth: DEPTH_RE.test(bullet.text),
      quality: QUALITY_RE.test(bullet.text),
    });
  };
  document.experience?.forEach((entry, entryIndex) => entry.bullets.forEach((bullet, bulletIndex) => add(bullet, `/experience/${entryIndex}/bullets/${bulletIndex}`)));
  document.projects?.forEach((entry, entryIndex) => entry.bullets.forEach((bullet, bulletIndex) => add(bullet, `/projects/${entryIndex}/bullets/${bulletIndex}`)));
  document.education?.forEach((entry, entryIndex) => entry.bullets.forEach((bullet, bulletIndex) => add(bullet, `/education/${entryIndex}/bullets/${bulletIndex}`)));
  return observations;
}

function bulletEvidence(items: BulletObservation[], predicate: (item: BulletObservation) => boolean, limit = 4): IntelligenceEvidence[] {
  return items.filter(predicate).slice(0, limit).map((item) => evidence(item.path, item.bullet.id, item.bullet.sourceRefs, item.bullet.text));
}

function ratioEarned(ratio: number, max: number): number {
  return clamp(ratio) * max;
}

function runAtsEngine(input: IntelligenceInput): IntelligenceEngineResult {
  const started = Date.now();
  const parser = input.parserResult;
  const document = parser.document;
  const pages = parser.dir.pages;
  const twoColumn = pages.filter((page) => page.layout === "two_column").length;
  const ocrPages = pages.filter((page) => page.method === "pdf_ocr").length;
  const warnings = parser.dir.warnings.length + pages.reduce((sum, page) => sum + page.warnings.length, 0);
  const recognizedSections = parser.sections.filter((section) => !["other", "custom"].includes(section.type)).length;
  const contacts = [document.basics.name, document.basics.email, document.basics.phone, document.basics.links?.length].filter(Boolean).length;
  const safeLinks = document.basics.links?.filter((link) => link.url.startsWith("https://")).length ?? 0;
  const factors = [
    factor({ factorId: "ats.extraction_fidelity", categoryId: "ats_interoperability", engineId: "ats_engine", title: "Extraction fidelity", definition: "Searchable text should survive extraction without missing, duplicated, or corrupted content.", earned: parser.confidence.extraction * 30, max: 30, confidence: parser.confidence.extraction, observation: { extractionConfidence: parser.confidence.extraction, ocrPages, warningCount: warnings }, reasons: [ocrPages ? "OCR_FALLBACK_USED" : "NATIVE_TEXT_EXTRACTED"], action: parser.confidence.extraction < 0.75 ? "Use a searchable PDF or DOCX and verify the highlighted low-confidence pages." : null }),
    factor({ factorId: "ats.reading_order", categoryId: "ats_interoperability", engineId: "ats_engine", title: "Reading order", definition: "Sections and bullets should be recovered in the intended order across pages and columns.", earned: parser.confidence.layout * 20, max: 20, confidence: parser.confidence.layout, observation: { layoutConfidence: parser.confidence.layout, twoColumnPages: twoColumn }, reasons: [twoColumn ? "MULTI_COLUMN_REVIEW" : "LINEAR_READING_ORDER"], action: parser.confidence.layout < 0.75 ? "Use a single-column export or review the parser preview to confirm section order." : null }),
    factor({ factorId: "ats.structural_recognition", categoryId: "ats_interoperability", engineId: "ats_engine", title: "Structural recognition", definition: "Headings, entries, bullets, and dates should map to stable resume structure.", earned: parser.confidence.sections * 15, max: 15, confidence: parser.confidence.sections, observation: { recognizedSections }, reasons: [recognizedSections >= 3 ? "STANDARD_SECTIONS_RECOGNIZED" : "SECTION_MAPPING_SPARSE"], action: recognizedSections < 3 ? "Use explicit standard headings such as Experience, Projects, Skills, and Education." : null }),
    factor({ factorId: "ats.contact_accessibility", categoryId: "ats_interoperability", engineId: "ats_engine", title: "Contact accessibility", definition: "Identity, contact details, and important profile links should be searchable and structurally accessible.", earned: ratioEarned(contacts / 4, 10), max: 10, confidence: parser.confidence.criticalFields.contact, observation: { contactSignals: contacts }, reasons: [contacts >= 3 ? "CONTACT_BLOCK_ACCESSIBLE" : "CONTACT_BLOCK_INCOMPLETE"], action: contacts < 3 ? "Add a searchable email, phone number, and relevant professional link to the contact block." : null }),
    factor({ factorId: "ats.encoding_safety", categoryId: "ats_interoperability", engineId: "ats_engine", title: "Text and encoding safety", definition: "Text should use readable characters and an extractable text layer.", earned: Math.max(0, 10 - warnings * 2 - ocrPages * 0.8), max: 10, confidence: parser.confidence.extraction, observation: { warnings, ocrPages }, reasons: [warnings ? "EXTRACTION_WARNINGS_PRESENT" : "CHARACTER_LAYER_HEALTHY"], action: warnings ? "Re-export the source document with embedded fonts and selectable text." : null }),
    factor({ factorId: "ats.layout_interoperability", categoryId: "ats_interoperability", engineId: "ats_engine", title: "Layout interoperability", definition: "Visual layout should not prevent accurate extraction or source mapping.", earned: parser.confidence.layout * 10, max: 10, confidence: parser.confidence.layout, observation: { pageLayouts: pages.map((page) => page.layout) }, reasons: [twoColumn && parser.confidence.layout < 0.75 ? "COLUMN_ORDER_AMBIGUOUS" : "LAYOUT_RECOVERED"], action: twoColumn && parser.confidence.layout < 0.75 ? "Prefer a simpler layout for the application copy while keeping the designed version for direct sharing." : null }),
    factor({ factorId: "ats.file_link_integrity", categoryId: "ats_interoperability", engineId: "ats_engine", title: "File and link integrity", definition: "The source type and hyperlink targets should be supported and safe.", earned: Math.min(5, 3 + Math.min(2, safeLinks)), max: 5, confidence: 0.94, observation: { fileKind: parser.dir.fileKind, safeLinks }, reasons: ["SUPPORTED_FILE_TYPE", safeLinks ? "SAFE_HTTPS_LINKS" : "NO_HTTPS_LINKS"], action: null }),
  ];
  return engine("ats_engine", parser.documentHash ?? parser.fileHash, factors, started, ["This score estimates TalentLaunch parser interoperability, not every employer ATS."]);
}

function runContentEngine(input: IntelligenceInput, bullets: BulletObservation[]): IntelligenceEngineResult {
  const started = Date.now();
  const text = input.parserResult.documentText;
  const usable = bullets.length || 1;
  const clear = bullets.filter((item) => item.action && item.words >= 7 && item.words <= 32).length;
  const specific = bullets.filter((item) => item.depth || item.scope || findKnownResumeSkills(item.bullet.text).length > 0).length;
  const agency = bullets.filter((item) => item.action).length;
  const normalized = bullets
    .slice(0, 300)
    .map((item) => new Set(item.bullet.text.toLowerCase().split(/[^a-z0-9+#.]+/).filter((word) => word.length > 3)));
  let duplicatePairs = 0;
  for (let left = 0; left < normalized.length; left += 1) for (let right = left + 1; right < normalized.length; right += 1) {
    const overlap = [...normalized[left]].filter((token) => normalized[right].has(token)).length;
    const union = new Set([...normalized[left], ...normalized[right]]).size || 1;
    if (overlap / union >= 0.72) duplicatePairs += 1;
  }
  const typoEvidence = [...COMMON_TYPOS.keys()].filter((typo) => new RegExp(`\\b${typo}\\b`, "i").test(text));
  const pronouns = (text.match(new RegExp(FIRST_PERSON_RE.source, "g")) ?? []).length;
  const mechanicRatio = clamp(1 - (typoEvidence.length * 0.16 + pronouns * 0.04));
  const factors = [
    factor({ factorId: "content.clarity", categoryId: "content_writing", engineId: "content_engine", title: "Clarity and directness", definition: "Important statements should make the action, object, and context easy to identify.", earned: ratioEarned(clear / usable, 20), max: 20, confidence: bullets.length ? 0.88 : 0.55, observation: { clearBullets: clear, bulletCount: bullets.length }, evidence: bulletEvidence(bullets, (item) => !item.action || item.words > 32), reasons: [clear / usable >= 0.7 ? "CLEAR_ACTION_STATEMENTS" : "ACTION_OR_CONTEXT_MISSING"], action: clear / usable < 0.7 ? "Start priority bullets with a precise action and keep one main contribution per bullet." : null }),
    factor({ factorId: "content.specificity", categoryId: "content_writing", engineId: "content_engine", title: "Specificity and relevance", definition: "Claims should identify real systems, audiences, methods, constraints, or domain context.", earned: ratioEarned(specific / usable, 20), max: 20, confidence: 0.84, observation: { specificBullets: specific, bulletCount: bullets.length }, evidence: bulletEvidence(bullets, (item) => !item.depth && !item.scope), reasons: [specific / usable >= 0.65 ? "CONCRETE_CONTEXT_VISIBLE" : "GENERIC_CLAIMS_PRESENT"], action: specific / usable < 0.65 ? "Name the system, user, method, or constraint behind each important contribution." : null }),
    factor({ factorId: "content.agency", categoryId: "content_writing", engineId: "content_engine", title: "Professional tone and agency", definition: "Contribution statements should show grounded ownership without exaggeration.", earned: ratioEarned(agency / usable, 10), max: 10, confidence: 0.9, observation: { actionLedBullets: agency, bulletCount: bullets.length }, evidence: bulletEvidence(bullets, (item) => !item.action), reasons: [agency / usable >= 0.7 ? "ACTION_LED_BULLETS" : "WEAK_AGENCY"], action: agency / usable < 0.7 ? "Replace duty-led openings with the truthful action you personally took." : null }),
    factor({ factorId: "content.redundancy", categoryId: "content_writing", engineId: "content_engine", title: "Repetition and redundancy", definition: "Each line should add distinct evidence instead of repeating the same claim.", earned: Math.max(0, 10 - duplicatePairs * 3), max: 10, confidence: bullets.length >= 3 ? 0.84 : 0.65, observation: { duplicatePairs }, reasons: [duplicatePairs ? "SEMANTIC_REPETITION" : "DISTINCT_BULLET_EVIDENCE"], action: duplicatePairs ? "Merge overlapping bullets and keep the strongest distinct evidence from each." : null }),
    factor({ factorId: "content.mechanics", categoryId: "content_writing", engineId: "content_engine", title: "Writing mechanics", definition: "Spelling, punctuation, tense, and sentence mechanics should be consistent without penalizing valid language variants.", earned: mechanicRatio * 15, max: 15, confidence: typoEvidence.length ? 0.94 : 0.78, observation: { knownTypos: typoEvidence, firstPersonCount: pronouns }, reasons: [typoEvidence.length ? "HIGH_CONFIDENCE_TYPOS" : "NO_KNOWN_HYGIENE_ERRORS", pronouns ? "FIRST_PERSON_IN_RESUME" : "RESUME_VOICE_CONSISTENT"], action: typoEvidence.length || pronouns ? "Correct the highlighted spelling errors and remove first-person pronouns where the subject is already understood." : null, limitations: ["This is a conservative hygiene pass, not a complete grammar checker."] }),
  ];
  return engine("content_engine", input.parserResult.documentHash ?? input.parserResult.fileHash, factors, started);
}

function runReadabilityEngine(input: IntelligenceInput, bullets: BulletObservation[]): IntelligenceEngineResult {
  const started = Date.now();
  const usable = bullets.length || 1;
  const concise = bullets.filter((item) => item.words >= 7 && item.words <= 30).length;
  const veryLong = bullets.filter((item) => item.words > 38).length;
  const sectionCounts = input.parserResult.document.sections.map((section) => section.items.length);
  const overloaded = sectionCounts.filter((count) => count > 14).length;
  const scanability = clamp(1 - veryLong / usable * 0.7 - overloaded * 0.12);
  const factors = [
    factor({ factorId: "readability.concision", categoryId: "content_writing", engineId: "readability_engine", title: "Concision and density", definition: "Bullets should carry useful context without combining too many actions or becoming fragments.", earned: ratioEarned(concise / usable, 15), max: 15, confidence: bullets.length ? 0.88 : 0.55, observation: { conciseBullets: concise, longBullets: veryLong, bulletCount: bullets.length }, evidence: bulletEvidence(bullets, (item) => item.words < 7 || item.words > 30), reasons: [concise / usable >= 0.7 ? "BALANCED_BULLET_LENGTH" : "BULLET_DENSITY_IMBALANCE"], action: concise / usable < 0.7 ? "Split multi-action bullets and add context to fragments; keep each line focused on one contribution." : null }),
    factor({ factorId: "readability.scanability", categoryId: "content_writing", engineId: "readability_engine", title: "Scanability", definition: "A reader should be able to find sections and evidence quickly without dense walls of text.", earned: scanability * 10, max: 10, confidence: Math.min(0.9, input.parserResult.confidence.layout + 0.1), observation: { overloadedSections: overloaded, veryLongBullets: veryLong }, reasons: [scanability >= 0.75 ? "CONTENT_SCANNABLE" : "DENSE_CONTENT_BLOCKS"], action: scanability < 0.75 ? "Break dense sections into shorter bullets and keep the strongest evidence near the top." : null }),
  ];
  return engine("readability_engine", input.parserResult.documentHash ?? input.parserResult.fileHash, factors, started, ["No generic grade-level formula is used for technical resume fragments."]);
}

function runSectionEngine(input: IntelligenceInput): IntelligenceEngineResult {
  const started = Date.now();
  const document = input.parserResult.document;
  const types = new Set(document.sections.map((section) => section.type));
  const expected = ["skills", "education"];
  const evidenceChannel = types.has("experience") || types.has("projects");
  const standardCoverage = (expected.filter((type) => types.has(type as never)).length + (evidenceChannel ? 1 : 0)) / 3;
  const entries = [...(document.experience ?? []), ...(document.education ?? [])];
  const completeEntries = entries.filter((entry) => entry.dateRange && ("role" in entry ? entry.role || entry.organization : entry.credential || entry.institution)).length;
  const order = document.sections.map((section) => section.type);
  const primaryIndex = Math.min(...[order.indexOf("experience"), order.indexOf("projects")].filter((value) => value >= 0));
  const educationIndex = order.indexOf("education");
  const orderHealthy = primaryIndex >= 0 && (educationIndex < 0 || primaryIndex < educationIndex);
  const wordCount = input.parserResult.documentText.split(/\s+/).filter(Boolean).length;
  const reversedDates = input.parserResult.timeline.filter((item) => item.start && item.end && item.start > item.end).length;
  const customSections = document.sections.filter((section) => ["custom", "other"].includes(section.type) && section.heading).length;
  const links = document.basics.links ?? [];
  const factors = [
    factor({ factorId: "section.standard_coverage", categoryId: "structure_completeness", engineId: "section_engine", title: "Expected evidence sections", definition: "The early-career technical profile expects skills, education, and at least one experience or project evidence channel.", earned: standardCoverage * 30, max: 30, confidence: input.parserResult.confidence.sections, observation: { detectedTypes: [...types], evidenceChannel }, reasons: [standardCoverage === 1 ? "EXPECTED_SECTIONS_PRESENT" : "EXPECTED_SECTION_MISSING"], action: standardCoverage < 1 ? "Add a standard Skills and Education section plus Experience or Projects with visible evidence." : null }),
    factor({ factorId: "section.entry_hierarchy", categoryId: "structure_completeness", engineId: "section_engine", title: "Entry hierarchy", definition: "Roles, organizations, education, bullets, and dates should attach to the correct entries.", earned: ratioEarned(completeEntries / Math.max(1, entries.length), 20), max: 20, confidence: average([input.parserResult.confidence.sections, input.parserResult.confidence.timeline]), observation: { completeEntries, entryCount: entries.length }, reasons: [completeEntries === entries.length && entries.length ? "ENTRY_RELATIONSHIPS_CLEAR" : "ENTRY_FIELDS_INCOMPLETE"], action: completeEntries < entries.length ? "Use a consistent title, organization, location, and date line for each experience or education entry." : null }),
    factor({ factorId: "section.order", categoryId: "structure_completeness", engineId: "section_engine", title: "Section order", definition: "The most decision-relevant evidence should be easy to find before supporting details.", earned: orderHealthy ? 15 : 8, max: 15, confidence: input.parserResult.confidence.sections, observation: { order }, reasons: [orderHealthy ? "PRIMARY_EVIDENCE_ORDERED" : "PRIMARY_EVIDENCE_BURIED"], action: orderHealthy ? null : "Move Experience or Projects before lower-priority supporting sections." }),
    factor({ factorId: "section.density", categoryId: "structure_completeness", engineId: "section_engine", title: "Information density", definition: "The document should contain enough evidence without becoming overloaded.", earned: wordCount >= 250 && wordCount <= 900 ? 15 : wordCount >= 150 && wordCount <= 1100 ? 10 : 5, max: 15, confidence: 0.84, observation: { wordCount }, reasons: [wordCount < 250 ? "RESUME_SPARSE" : wordCount > 900 ? "RESUME_DENSE" : "DENSITY_IN_RANGE"], action: wordCount < 250 ? "Add concrete evidence to the most relevant experience or project entries." : wordCount > 900 ? "Remove low-value repetition and keep the strongest role-relevant evidence." : null }),
    factor({ factorId: "section.date_consistency", categoryId: "structure_completeness", engineId: "section_engine", title: "Date consistency", definition: "Partial dates should remain understandable and attach to the right entries without impossible ranges.", earned: reversedDates ? 0 : 10, max: 10, confidence: input.parserResult.confidence.timeline, observation: { reversedDates, timelineItems: input.parserResult.timeline.length }, reasons: [reversedDates ? "REVERSED_DATE_RANGE" : "DATE_RANGES_CONSISTENT"], action: reversedDates ? "Correct the highlighted reversed date range; keep unknown month or day precision omitted." : null }),
    factor({ factorId: "section.custom_orphans", categoryId: "structure_completeness", engineId: "section_engine", title: "Custom and orphan content", definition: "Custom evidence should remain labeled and connected rather than appearing as unexplained blocks.", earned: Math.max(0, 10 - customSections * 2), max: 10, confidence: input.parserResult.confidence.sections, observation: { customSections }, reasons: [customSections ? "CUSTOM_SECTION_REVIEW" : "NO_ORPHAN_SECTIONS"], action: customSections ? "Rename ambiguous custom headings so their purpose is clear, or merge the evidence into a standard section." : null }),
    factor({ factorId: "basics.identity", categoryId: "professional_basics", engineId: "section_engine", title: "Usable identity", definition: "A clear candidate name should be available as searchable text.", earned: document.basics.name ? 25 : 0, max: 25, confidence: input.parserResult.confidence.criticalFields.name, observation: { namePresent: Boolean(document.basics.name) }, reasons: [document.basics.name ? "NAME_EXTRACTED" : "NAME_MISSING"], action: document.basics.name ? null : "Add your name as searchable text at the top of the resume." }),
    factor({ factorId: "basics.contact", categoryId: "professional_basics", engineId: "section_engine", title: "Primary contact", definition: "A valid email and at least one practical contact route should be visible.", earned: (document.basics.email ? 22 : 0) + (document.basics.phone ? 13 : 0), max: 35, confidence: input.parserResult.confidence.criticalFields.contact, observation: { email: Boolean(document.basics.email), phone: Boolean(document.basics.phone) }, reasons: [document.basics.email ? "EMAIL_PRESENT" : "EMAIL_MISSING", document.basics.phone ? "PHONE_PRESENT" : "PHONE_MISSING"], action: !document.basics.email || !document.basics.phone ? "Add a professional email and current phone number in searchable text." : null }),
    factor({ factorId: "basics.positioning", categoryId: "professional_basics", engineId: "section_engine", title: "Role positioning", definition: "A headline or concise summary should make the intended professional direction legible.", earned: document.basics.headline || document.summary?.text ? 20 : 6, max: 20, confidence: input.parserResult.confidence.entities, observation: { headline: Boolean(document.basics.headline), summary: Boolean(document.summary?.text) }, reasons: [document.basics.headline || document.summary?.text ? "POSITIONING_VISIBLE" : "POSITIONING_UNCLEAR"], action: document.basics.headline || document.summary?.text ? null : "Add a concise headline or summary grounded in your strongest current evidence." }),
    factor({ factorId: "basics.links", categoryId: "professional_basics", engineId: "section_engine", title: "Professional links", definition: "Relevant profile or portfolio links should be valid, safe, and easy to access.", earned: Math.min(20, links.length * 10), max: 20, confidence: links.length ? 0.94 : 0.75, observation: { linkTypes: links.map((link) => link.type) }, reasons: [links.length ? "PROFESSIONAL_LINKS_PRESENT" : "NO_PROFESSIONAL_LINKS"], action: links.length ? null : "Add one relevant professional link, such as GitHub, LinkedIn, or a portfolio." }),
  ];
  return engine("section_engine", input.parserResult.documentHash ?? input.parserResult.fileHash, factors, started);
}

function runSkillEngine(input: IntelligenceInput): IntelligenceEngineResult {
  const started = Date.now();
  const skills = input.parserResult.document.skills ?? [];
  const evidenced = skills.filter((skill) => skill.evidenceRefs.length > 0);
  const contextual = skills.filter((skill) => skill.sourceRefs.some((ref) => evidenced.some((candidate) => candidate.id === skill.id && candidate.evidenceRefs.includes(ref))));
  const categories = new Set(skills.map((skill) => skill.category));
  const relevantTerms = roleKeywords(input.targetRole, null);
  const relevant = relevantTerms.length ? relevantTerms.filter((term) => skills.some((skill) => skill.displayName.toLowerCase() === term.toLowerCase())).length / relevantTerms.length : Math.min(1, skills.filter((skill) => skill.category !== "other").length / 6);
  const balance = skills.length >= 5 && skills.length <= 30 && categories.size <= 7 ? 1 : skills.length >= 3 && skills.length <= 40 ? 0.65 : 0.35;
  const recentTimeline = input.parserResult.timeline.filter((item) => item.isCurrent || Number(item.end?.slice(0, 4) ?? item.start?.slice(0, 4) ?? 0) >= (input.now ?? new Date()).getFullYear() - 3).length;
  const factors = [
    factor({ factorId: "skill.evidence_coverage", categoryId: "skill_evidence", engineId: "skill_engine", title: "Skill evidence coverage", definition: "Important listed skills should connect to visible experience, project, or education evidence.", earned: ratioEarned(evidenced.length / Math.max(1, skills.length), 30), max: 30, confidence: input.parserResult.confidence.skills, observation: { listed: skills.length, evidenced: evidenced.length }, evidence: skills.filter((skill) => !skill.evidenceRefs.length).slice(0, 5).map((skill, index) => evidence(`/skills/${index}`, skill.id, skill.sourceRefs, skill.displayName)), reasons: [evidenced.length >= skills.length * 0.7 ? "SKILLS_SUPPORTED_BY_EVIDENCE" : "LIST_ONLY_SKILLS"], action: evidenced.length < skills.length * 0.7 ? "Connect priority skills to truthful actions in Experience or Projects; remove irrelevant list-only claims." : null }),
    factor({ factorId: "skill.contextual_depth", categoryId: "skill_evidence", engineId: "skill_engine", title: "Contextual technical depth", definition: "Skills should connect to tasks, systems, constraints, quality practices, or outcomes rather than name-only mentions.", earned: ratioEarned(contextual.length / Math.max(1, skills.length), 25), max: 25, confidence: input.parserResult.confidence.skills * 0.9, observation: { contextualized: contextual.length, listed: skills.length }, reasons: [contextual.length >= skills.length * 0.5 ? "CONTEXTUAL_SKILL_USE" : "SHALLOW_SKILL_CONTEXT"], action: contextual.length < skills.length * 0.5 ? "Show how the most relevant tools were used to solve a real problem or improve an outcome." : null }),
    factor({ factorId: "skill.profile_relevance", categoryId: "skill_evidence", engineId: "skill_engine", title: "Profile relevance", definition: "The visible skill evidence should form a coherent technical direction for the selected assessment profile.", earned: relevant * 20, max: 20, confidence: relevantTerms.length ? 0.78 : 0.68, observation: { relevantTerms, matchedRatio: relevant }, reasons: [relevant >= 0.6 ? "ROLE_RELEVANT_SKILL_CORE" : "ROLE_SKILL_CORE_THIN"], action: relevant < 0.6 ? "Prioritize skills that are genuinely relevant to the target role and support them with evidence." : null, limitations: [relevantTerms.length ? "Role-level relevance is advisory; exact job requirements belong to Job Match." : "No target role or job description was supplied."] }),
    factor({ factorId: "skill.coherence_balance", categoryId: "skill_evidence", engineId: "skill_engine", title: "Skill coherence and balance", definition: "The skill set should show a clear core and useful adjacent capabilities without keyword sprawl.", earned: balance * 15, max: 15, confidence: 0.76, observation: { skillCount: skills.length, categories: [...categories] }, reasons: [balance >= 0.9 ? "COHERENT_SKILL_SET" : "SKILL_LIST_IMBALANCE"], action: balance < 0.9 ? "Group skills by function and keep only capabilities relevant to your evidence and target direction." : null }),
    factor({ factorId: "skill.recency", categoryId: "skill_evidence", engineId: "skill_engine", title: "Evidence freshness", definition: "Dated evidence should show current application where recency matters, without treating evergreen skills as stale by default.", earned: recentTimeline ? 10 : 5, max: 10, confidence: input.parserResult.confidence.timeline * 0.75, observation: { recentTimelineItems: recentTimeline }, reasons: [recentTimeline ? "RECENT_EVIDENCE_PRESENT" : "RECENCY_UNCLEAR"], action: recentTimeline ? null : "Attach dates to recent projects, education, or roles so current skill application is visible." }),
  ];
  return engine("skill_engine", input.parserResult.documentHash ?? input.parserResult.fileHash, factors, started);
}

function runExperienceEngine(input: IntelligenceInput, bullets: BulletObservation[]): IntelligenceEngineResult {
  const started = Date.now();
  const priorityBullets = bullets.filter((item) => item.path.startsWith("/experience/") || item.path.startsWith("/projects/"));
  const usable = priorityBullets.length || 1;
  const outcomes = priorityBullets.filter((item) => item.outcome).length;
  const ownership = priorityBullets.filter((item) => item.action && (item.scope || /\b(?:owned|led|architected|coordinated|mentored)\b/i.test(item.bullet.text))).length;
  const metrics = priorityBullets.filter((item) => item.metric || item.scope).length;
  const specific = priorityBullets.filter((item) => item.depth || findKnownResumeSkills(item.bullet.text).length > 0).length;
  const strong = priorityBullets.filter((item) => item.action && item.outcome && (item.metric || item.scope || item.depth)).length;
  const timeline = input.parserResult.timeline;
  const careerApplicable = timeline.length >= 2;
  const clearTimeline = timeline.filter((item) => item.start && (item.end || item.isCurrent)).length;
  const growthSignals = (input.parserResult.documentText.match(/\b(?:promoted|progressed|expanded|increasing responsibility|mentored|led|owned|advanced|independent)\b/gi) ?? []).length;
  const positioning = Boolean(input.parserResult.document.basics.headline || input.parserResult.document.summary?.text);
  const factors = [
    factor({ factorId: "impact.outcomes", categoryId: "impact_evidence", engineId: "experience_engine", title: "Outcome evidence", definition: "Priority contributions should show a shipped result, improvement, adoption, solved problem, or defensible learning outcome.", earned: ratioEarned(outcomes / usable, 30), max: 30, confidence: priorityBullets.length ? 0.85 : 0.55, observation: { outcomeBullets: outcomes, bulletCount: priorityBullets.length }, evidence: bulletEvidence(priorityBullets, (item) => !item.outcome), reasons: [outcomes / usable >= 0.55 ? "OUTCOME_EVIDENCE_DISTRIBUTED" : "OUTCOMES_UNDERSTATED"], action: outcomes / usable < 0.55 ? "Add the truthful result or beneficiary to priority bullets; qualitative outcomes are valid when numbers are unavailable." : null }),
    factor({ factorId: "impact.ownership_scope", categoryId: "impact_evidence", engineId: "experience_engine", title: "Ownership and scope", definition: "Evidence should distinguish the candidate contribution and its system, audience, team, or process boundary.", earned: ratioEarned(ownership / usable, 20), max: 20, confidence: 0.82, observation: { ownershipBullets: ownership, bulletCount: priorityBullets.length }, evidence: bulletEvidence(priorityBullets, (item) => !item.scope), reasons: [ownership / usable >= 0.5 ? "OWNERSHIP_SCOPE_VISIBLE" : "OWNERSHIP_SCOPE_THIN"], action: ownership / usable < 0.5 ? "Clarify what you owned and the real scope: users, system, team, process, frequency, or constraint." : null }),
    factor({ factorId: "impact.measure_context", categoryId: "impact_evidence", engineId: "experience_engine", title: "Measurement and context", definition: "Claims should include truthful scale, baseline, frequency, comparison, or credible qualitative context where available.", earned: ratioEarned(metrics / usable, 20), max: 20, confidence: 0.86, observation: { contextualBullets: metrics, bulletCount: priorityBullets.length, placeholdersExcluded: true }, evidence: bulletEvidence(priorityBullets, (item) => !item.metric && !item.scope), reasons: [metrics / usable >= 0.45 ? "MEASUREMENT_OR_CONTEXT_VISIBLE" : "CONTEXT_MISSING"], action: metrics / usable < 0.45 ? "Add a truthful measure or safe context such as frequency, scale, audience, baseline, or adoption; never invent a metric." : null }),
    factor({ factorId: "impact.specificity", categoryId: "impact_evidence", engineId: "experience_engine", title: "Technical and business specificity", definition: "Impact evidence should identify the concrete system, method, technology, domain, or user effect.", earned: ratioEarned(specific / usable, 15), max: 15, confidence: 0.84, observation: { specificBullets: specific, bulletCount: bullets.length }, reasons: [specific / usable >= 0.6 ? "SPECIFIC_METHOD_OR_SYSTEM" : "IMPACT_TOO_GENERIC"], action: specific / usable < 0.6 ? "Name the relevant system, method, technology, or user context behind the contribution." : null }),
    factor({ factorId: "impact.coverage", categoryId: "impact_evidence", engineId: "experience_engine", title: "Impact coverage", definition: "Strong evidence should be distributed across the most relevant experience and project entries.", earned: ratioEarned(strong / Math.max(1, Math.min(6, usable)), 15), max: 15, confidence: 0.8, observation: { strongBullets: strong, evaluatedBullets: priorityBullets.length }, reasons: [strong >= Math.min(3, usable) ? "STRONG_EVIDENCE_DISTRIBUTED" : "STRONG_EVIDENCE_SPARSE"], action: strong < Math.min(3, usable) ? "Strengthen the top one or two bullets in each priority experience or project entry." : null }),
    factor({ factorId: "career.timeline_clarity", categoryId: "career_narrative", engineId: "experience_engine", title: "Timeline clarity", definition: "Roles, education, projects, and partial dates should be understandable and correctly attached.", earned: careerApplicable ? ratioEarned(clearTimeline / timeline.length, 30) : null, max: 30, confidence: input.parserResult.confidence.timeline, observation: { timelineItems: timeline.length, clearTimelineItems: clearTimeline }, reasons: [careerApplicable ? "TIMELINE_EVALUATED" : "TIMELINE_EVIDENCE_SPARSE"], action: careerApplicable && clearTimeline < timeline.length ? "Attach a clear partial date range to each important role, project, or education entry." : null, applicability: careerApplicable ? "scored" : "insufficient_evidence" }),
    factor({ factorId: "career.progression", categoryId: "career_narrative", engineId: "experience_engine", title: "Scope and learning progression", definition: "The resume should show explicit growth in responsibility, complexity, independence, or skill application without inferring promotion from titles alone.", earned: careerApplicable ? Math.min(25, 8 + growthSignals * 5) : null, max: 25, confidence: growthSignals ? 0.78 : 0.58, observation: { growthSignals }, reasons: [growthSignals ? "EXPLICIT_GROWTH_EVIDENCE" : "GROWTH_NOT_EXPLICIT"], action: careerApplicable && !growthSignals ? "Make truthful growth visible through increased scope, complexity, ownership, or learning across entries." : null, applicability: careerApplicable ? "scored" : "insufficient_evidence" }),
    factor({ factorId: "career.positioning", categoryId: "career_narrative", engineId: "experience_engine", title: "Current positioning", definition: "Headline, summary, and recent evidence should make the current professional direction legible.", earned: careerApplicable ? (positioning ? 20 : 6) : null, max: 20, confidence: 0.76, observation: { positioning }, reasons: [positioning ? "CURRENT_DIRECTION_VISIBLE" : "CURRENT_DIRECTION_UNCLEAR"], action: careerApplicable && !positioning ? "Add a concise evidence-grounded headline or summary that states your current direction." : null, applicability: careerApplicable ? "scored" : "insufficient_evidence" }),
    factor({ factorId: "career.transferable_evidence", categoryId: "career_narrative", engineId: "experience_engine", title: "Transferable evidence", definition: "Experience and projects should expose capabilities that connect across the candidate's current direction.", earned: careerApplicable ? Math.min(15, specific / usable * 15) : null, max: 15, confidence: 0.7, observation: { specificEvidence: specific }, reasons: [specific / usable >= 0.5 ? "TRANSFERABLE_EVIDENCE_VISIBLE" : "TRANSFERABLE_EVIDENCE_THIN"], action: careerApplicable && specific / usable < 0.5 ? "Connect prior work to the methods and capabilities relevant to your current direction." : null, applicability: careerApplicable ? "scored" : "insufficient_evidence" }),
    factor({ factorId: "career.narrative_coherence", categoryId: "career_narrative", engineId: "experience_engine", title: "Narrative coherence", definition: "Section order and descriptions should help a reader connect learning, projects, and experience.", earned: careerApplicable ? (input.parserResult.confidence.sections * 10) : null, max: 10, confidence: input.parserResult.confidence.sections, observation: { sectionConfidence: input.parserResult.confidence.sections }, reasons: ["SECTION_NARRATIVE_ASSESSED"], action: null, applicability: careerApplicable ? "scored" : "insufficient_evidence" }),
  ];
  return engine("experience_engine", input.parserResult.documentHash ?? input.parserResult.fileHash, factors, started, ["Employment gaps and career changes are not negative score factors."]);
}

function runProjectEngine(input: IntelligenceInput): IntelligenceEngineResult {
  const started = Date.now();
  const projects = input.parserResult.document.projects ?? [];
  const projectText = projects.map((project) => [project.name, project.description, ...project.bullets.map((bullet) => bullet.text)].filter(Boolean).join(" "));
  const count = projects.length || 1;
  const scope = projectText.filter((text) => SCOPE_RE.test(text) || /\b(?:problem|platform|application|tool|system|for)\b/i.test(text)).length;
  const ownership = projectText.filter((text) => ACTION_RE.test(text) || /\b(?:built|designed|implemented|created|owned|led)\b/i.test(text)).length;
  const depth = projectText.filter((text) => DEPTH_RE.test(text) && findKnownResumeSkills(text).length >= 2).length;
  const quality = projectText.filter((text) => QUALITY_RE.test(text)).length;
  const outcomes = projectText.filter((text) => OUTCOME_RE.test(text) || METRIC_RE.test(text)).length;
  const linked = projects.filter((project) => project.links.length > 0).length;
  const communicated = projects.filter((project) => project.name && (project.description || project.bullets.length)).length;
  const projectEvidence = projects.slice(0, 4).map((project, index) => evidence(`/projects/${index}`, project.id, project.sourceRefs, project.name));
  const factors = [
    factor({ factorId: "project.problem_scope", categoryId: "project_quality", engineId: "project_engine", title: "Problem and scope", definition: "Projects should state what was built or solved, for whom, and within what boundary.", earned: ratioEarned(scope / count, 15), max: 15, confidence: projects.length ? 0.82 : 0.88, observation: { projects: projects.length, scopedProjects: scope }, evidence: projectEvidence, reasons: [projects.length ? "PROJECT_SCOPE_EVALUATED" : "PROJECTS_MISSING"], action: scope < projects.length || !projects.length ? "For each priority project, state the problem, intended user, and meaningful scope." : null }),
    factor({ factorId: "project.ownership", categoryId: "project_quality", engineId: "project_engine", title: "Role and ownership", definition: "Project descriptions should distinguish the candidate's contribution from project context.", earned: ratioEarned(ownership / count, 15), max: 15, confidence: projects.length ? 0.8 : 0.88, observation: { ownershipProjects: ownership }, reasons: [ownership ? "PROJECT_OWNERSHIP_VISIBLE" : "PROJECT_OWNERSHIP_MISSING"], action: ownership < projects.length || !projects.length ? "State what you personally designed, built, tested, or led for each project." : null }),
    factor({ factorId: "project.implementation_depth", categoryId: "project_quality", engineId: "project_engine", title: "Implementation depth", definition: "Projects should connect technologies to architecture, methods, components, constraints, or technical decisions.", earned: ratioEarned(depth / count, 20), max: 20, confidence: 0.8, observation: { deepProjects: depth }, reasons: [depth ? "IMPLEMENTATION_DEPTH_VISIBLE" : "TECHNOLOGY_LIST_ONLY"], action: depth < projects.length || !projects.length ? "Explain how the key technologies supported an architecture, method, integration, or constraint." : null }),
    factor({ factorId: "project.quality_evidence", categoryId: "project_quality", engineId: "project_engine", title: "Quality evidence", definition: "Relevant testing, reliability, accessibility, security, performance, deployment, or maintenance evidence should be visible.", earned: ratioEarned(quality / count, 15), max: 15, confidence: 0.82, observation: { qualityProjects: quality }, reasons: [quality ? "PROJECT_QUALITY_EVIDENCE" : "PROJECT_QUALITY_EVIDENCE_MISSING"], action: quality < projects.length || !projects.length ? "Add truthful quality evidence such as tests, deployment, reliability, accessibility, security, or performance work." : null }),
    factor({ factorId: "project.outcome_learning", categoryId: "project_quality", engineId: "project_engine", title: "Outcome and learning", definition: "Projects should show a result, user outcome, research finding, adoption signal, or defensible learning outcome.", earned: ratioEarned(outcomes / count, 15), max: 15, confidence: 0.78, observation: { outcomeProjects: outcomes }, reasons: [outcomes ? "PROJECT_OUTCOME_VISIBLE" : "PROJECT_OUTCOME_MISSING"], action: outcomes < projects.length || !projects.length ? "Add the truthful result, adoption, solved constraint, research finding, or learning outcome." : null }),
    factor({ factorId: "project.evidence_links", categoryId: "project_quality", engineId: "project_engine", title: "Evidence links", definition: "Repository, demo, publication, or documentation links should support projects when safely shareable.", earned: ratioEarned(linked / count, 10), max: 10, confidence: 0.94, observation: { linkedProjects: linked }, reasons: [linked ? "PROJECT_LINK_PRESENT" : "PROJECT_LINK_MISSING"], action: linked < projects.length ? "Add a safe repository, demo, publication, or documentation link for projects that can be shared." : null }),
    factor({ factorId: "project.communication", categoryId: "project_quality", engineId: "project_engine", title: "Project communication", definition: "Project names and descriptions should clearly connect the technology to its purpose.", earned: ratioEarned(communicated / count, 10), max: 10, confidence: 0.86, observation: { communicatedProjects: communicated }, reasons: [communicated ? "PROJECT_COMMUNICATION_CLEAR" : "PROJECT_DETAILS_MISSING"], action: communicated < projects.length || !projects.length ? "Add a clear project name and one concise purpose statement before implementation details." : null }),
  ];
  return engine("project_engine", input.parserResult.documentHash ?? input.parserResult.fileHash, factors, started);
}

function roleKeywords(targetRole?: string | null, jobDescription?: string | null): string[] {
  const known = findKnownResumeSkills(jobDescription ?? "");
  if (known.length) return known.slice(0, 24);
  if (jobDescription) {
    const frequencies = new Map<string, number>();
    for (const token of jobDescription.toLowerCase().split(/[^a-z0-9+#.]+/)) {
      if (token.length < 4 || STOP_WORDS.has(token)) continue;
      frequencies.set(token, (frequencies.get(token) ?? 0) + 1);
    }
    const terms = [...frequencies].sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0])).map(([term]) => term).slice(0, 16);
    if (terms.length) return terms;
  }
  const role = (targetRole ?? "").toLowerCase();
  const groups: Array<[RegExp, string[]]> = [
    [/(front[\s-]?end|react|next|ui|web)/, ["React", "Next.js", "TypeScript", "JavaScript", "HTML", "CSS"]],
    [/(back[\s-]?end|api|server|node|express)/, ["Node.js", "Express", "REST APIs", "PostgreSQL", "MongoDB", "Docker"]],
    [/(full[\s-]?stack|mern|mean)/, ["React", "Next.js", "Node.js", "Express", "MongoDB", "PostgreSQL", "TypeScript"]],
    [/(ai|ml|machine learning|genai|llm|data scientist)/, ["Python", "Machine Learning", "LLM", "RAG", "LangChain", "FastAPI", "pandas"]],
    [/(data analyst|business analyst|analytics|bi)/, ["SQL", "Python", "Excel", "Power BI", "Tableau", "Statistics"]],
    [/(devops|cloud|platform|sre)/, ["Docker", "Kubernetes", "CI/CD", "AWS", "Linux", "Terraform"]],
    [/(mobile|android|ios|react native|flutter)/, ["React Native", "Flutter", "Android", "iOS"]],
  ];
  const matched = groups.find(([pattern]) => pattern.test(role))?.[1];
  if (matched) return matched;
  return [...new Set((targetRole ?? "").split(/[^A-Za-z0-9+#.]+/).filter((term) => term.length >= 3))].slice(0, 10);
}

function runKeywordEngine(input: IntelligenceInput): IntelligenceEngineResult {
  const started = Date.now();
  const terms = roleKeywords(input.targetRole, input.jobDescription);
  if (!terms.length) {
    const factors = [factor({ factorId: "keyword.context", categoryId: "job_match_keywords", engineId: "keyword_engine", title: "Keyword context", definition: "Keyword coverage is evaluated only under an explicit role or job-description context.", earned: null, max: 100, confidence: 1, observation: { targetRole: null, jobDescription: false }, reasons: ["JOB_CONTEXT_NOT_PROVIDED"], applicability: "not_applicable" })];
    return engine("keyword_engine", input.parserResult.documentHash ?? input.parserResult.fileHash, factors, started, ["Missing job keywords never reduce general Resume Quality."]);
  }
  const text = input.parserResult.documentText;
  const evidenceText = [...(input.parserResult.document.experience ?? []).flatMap((entry) => entry.bullets.map((bullet) => bullet.text)), ...(input.parserResult.document.projects ?? []).flatMap((entry) => entry.bullets.map((bullet) => bullet.text))].join(" ");
  const matched = terms.filter((term) => new RegExp(`(?<![\\w+#])${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w+#])`, "i").test(text));
  const evidenced = matched.filter((term) => evidenceText.toLowerCase().includes(term.toLowerCase()));
  const matchedSections = input.parserResult.document.sections.filter((section) => matched.some((term) => section.items.some((item) => item.text.toLowerCase().includes(term.toLowerCase())))).length;
  const ratio = matched.length / terms.length;
  const evidenceRatio = evidenced.length / terms.length;
  const distribution = Math.min(1, matchedSections / 3);
  const contextConfidence = input.jobDescription ? 0.86 : 0.68;
  const factors = [
    factor({ factorId: "keyword.coverage", categoryId: "job_match_keywords", engineId: "keyword_engine", title: "Context keyword coverage", definition: "Relevant role or job terms should appear naturally when supported by the candidate's evidence.", earned: ratio * 50, max: 50, confidence: contextConfidence, observation: { requiredTerms: terms, matchedTerms: matched }, reasons: [ratio >= 0.65 ? "CONTEXT_TERMS_COVERED" : "CONTEXT_TERMS_MISSING"], action: ratio < 0.65 ? "Use missing terms only where they accurately describe existing experience, projects, or skills." : null }),
    factor({ factorId: "keyword.evidence", categoryId: "job_match_keywords", engineId: "keyword_engine", title: "Keyword evidence", definition: "Context terms should connect to experience or project evidence instead of appearing only in a skill list.", earned: evidenceRatio * 30, max: 30, confidence: contextConfidence * 0.95, observation: { evidencedTerms: evidenced, requiredTerms: terms }, reasons: [evidenceRatio >= 0.5 ? "TERMS_SUPPORTED_BY_EVIDENCE" : "TERMS_LIST_ONLY_OR_MISSING"], action: evidenceRatio < 0.5 ? "Connect truthful role-relevant terms to concrete actions in Experience or Projects." : null }),
    factor({ factorId: "keyword.distribution", categoryId: "job_match_keywords", engineId: "keyword_engine", title: "Keyword distribution", definition: "Relevant terminology should appear in useful evidence sections without stuffing or repetition.", earned: distribution * 20, max: 20, confidence: contextConfidence * 0.9, observation: { matchedSections }, reasons: [distribution >= 0.66 ? "TERMS_DISTRIBUTED" : "TERMS_CONCENTRATED"], action: distribution < 0.66 ? "Place relevant terminology in the specific experience or project evidence where it belongs." : null }),
  ];
  return engine("keyword_engine", input.parserResult.documentHash ?? input.parserResult.fileHash, factors, started, ["Keyword score is a separate job-context signal and never changes general Resume Quality."]);
}

function categoryScore(definition: CategoryDefinition, factors: IntelligenceFactor[]): IntelligenceCategoryScore {
  const categoryFactors = factors.filter((item) => item.categoryId === definition.id);
  const scored = categoryFactors.filter((item) => item.earnedPoints != null);
  const possible = scored.reduce((sum, item) => sum + item.maxPoints, 0);
  const earned = scored.reduce((sum, item) => sum + (item.earnedPoints ?? 0), 0);
  const coverage = categoryFactors.reduce((sum, item) => sum + (item.earnedPoints == null ? 0 : item.maxPoints), 0) / Math.max(1, categoryFactors.reduce((sum, item) => sum + item.maxPoints, 0));
  const score = possible ? round(earned / possible * 100, 1) : null;
  const confidence = possible ? average(scored.map((item) => item.confidence * item.maxPoints)) / average(scored.map((item) => item.maxPoints), 1) : 0.5;
  const interval = score == null ? null : {
    min: round(scored.reduce((sum, item) => sum + (item.interval?.min ?? item.score ?? 0) * item.maxPoints, 0) / possible, 1),
    max: round(scored.reduce((sum, item) => sum + (item.interval?.max ?? item.score ?? 100) * item.maxPoints, 0) / possible, 1),
  };
  return {
    categoryId: definition.id,
    name: definition.name,
    weight: definition.weight,
    applicability: score == null ? "insufficient_evidence" : coverage < 1 ? "partial" : "scored",
    score,
    earnedPoints: score == null ? null : round(earned),
    possiblePoints: categoryFactors.reduce((sum, item) => sum + item.maxPoints, 0),
    confidence: round(clamp(confidence), 3),
    coverage: round(coverage, 3),
    interval,
    factorIds: categoryFactors.map((item) => item.factorId),
  };
}

function keywordCategory(factors: IntelligenceFactor[]): IntelligenceCategoryScore | null {
  const keywordFactors = factors.filter((item) => item.categoryId === "job_match_keywords");
  if (!keywordFactors.some((item) => item.earnedPoints != null)) return null;
  return categoryScore({ id: "job_match_keywords", name: "Role Keyword Evidence", weight: 0 }, factors);
}

function sectionScores(input: IntelligenceInput): ResumeSectionIntelligenceScore[] {
  const detected = new Map(input.parserResult.sections.map((section) => [section.id, section]));
  return input.parserResult.document.sections.map((section) => {
    const words = section.items.flatMap((item) => item.text.split(/\s+/).filter(Boolean)).length;
    const bullets = section.items.filter((item) => item.kind === "bullet");
    const actionBullets = bullets.filter((item) => ACTION_RE.test(item.text)).length;
    const standard = !["other", "custom"].includes(section.type);
    const density = words >= 8 && words <= 350 ? 1 : words > 0 ? 0.65 : 0.2;
    const bulletQuality = bullets.length ? actionBullets / bullets.length : 0.75;
    const score = round((standard ? 25 : 15) + density * 45 + bulletQuality * 30, 1);
    const sourceLineIds = detected.get(section.id)?.lineIds ?? [];
    return {
      sectionId: section.id,
      sectionType: section.type,
      heading: section.heading,
      score,
      confidence: round((detected.get(section.id)?.confidence ?? input.parserResult.confidence.sections) * input.parserResult.confidence.extraction, 3),
      itemCount: section.items.length,
      issueCount: (density < 1 ? 1 : 0) + (bullets.length && bulletQuality < 0.6 ? 1 : 0),
      evidenceRefs: [evidence(`/sections/${section.position}`, section.id, sourceLineIds, section.heading || null)],
    };
  }).filter((section) => section.heading || section.itemCount > 0);
}

function recommendations(categories: IntelligenceCategoryScore[], factors: IntelligenceFactor[]): IntelligenceRecommendation[] {
  const categoryWeights = new Map(categories.map((category) => [category.categoryId, category.weight]));
  const seen = new Set<string>();
  const recommendations: IntelligenceRecommendation[] = [];
  for (const item of factors) {
    if (item.score == null || item.score >= 75 || !item.action || item.categoryId === "job_match_keywords") continue;
    const key = `${item.categoryId}:${item.action.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const categoryWeight = categoryWeights.get(item.categoryId) ?? 0;
    const opportunity = (100 - item.score) / 100 * (item.maxPoints / 100) * categoryWeight;
    const severity = item.score < 25 ? "critical" : item.score < 50 ? "high" : item.score < 65 ? "medium" : "low";
    const effort = /add|connect|explain|strengthen/i.test(item.action) ? "5_to_20_min" as const : "under_5_min" as const;
    recommendations.push({
      recommendationId: id("recommendation", `${item.factorId}:${item.action}`),
      version: "1.0.0",
      priority: round(opportunity * item.confidence / (effort === "under_5_min" ? 1 : 1.4), 3),
      severity,
      title: item.title,
      action: item.action,
      categoryId: item.categoryId,
      factorIds: [item.factorId],
      evidenceTarget: item.evidenceRefs[0] ?? null,
      expectedMechanicalDelta: { min: Math.max(1, Math.floor(opportunity * 0.5)), max: Math.max(1, Math.ceil(opportunity)) },
      expectedUserValue: `Improves the ${item.title.toLowerCase()} factor under the published resume-quality methodology.`,
      confidence: item.confidence,
      effort,
      difficulty: /evidence|outcome|scope|result/i.test(item.action) ? "evidence_gathering" : "simple_edit",
      truthConstraints: ["Use only facts supported by the candidate's real experience.", "Do not invent metrics, outcomes, employers, dates, or technologies."],
      resolutionTest: `Re-run analysis and confirm ${item.factorId} reaches at least 75 without new validation conflicts.`,
    });
  }
  return recommendations.sort((left, right) => right.priority - left.priority).slice(0, 12);
}

export function runResumeIntelligence(input: IntelligenceInput): ResumeIntelligenceReport {
  const parser = input.parserResult;
  const bullets = allBullets(parser.document);
  const engines = [
    runAtsEngine(input),
    runContentEngine(input, bullets),
    runReadabilityEngine(input, bullets),
    runSectionEngine(input),
    runSkillEngine(input),
    runExperienceEngine(input, bullets),
    runProjectEngine(input),
    runKeywordEngine(input),
  ];
  const factors = engines.flatMap((result) => result.factors);
  const categories = CATEGORY_DEFINITIONS.map((definition) => categoryScore(definition, factors));
  const evaluatedWeight = categories.filter((category) => category.score != null).reduce((sum, category) => sum + category.weight, 0);
  const coverage = evaluatedWeight / 100;
  const estimatedOverall = categories.reduce((sum, category) => sum + (category.score ?? 50) * category.weight / 100, 0);
  const overallMin = categories.reduce((sum, category) => sum + (category.interval?.min ?? (category.score == null ? 0 : category.score)) * category.weight / 100, 0);
  const overallMax = categories.reduce((sum, category) => sum + (category.interval?.max ?? (category.score == null ? 100 : category.score)) * category.weight / 100, 0);
  const categoryConfidence = categories.reduce((sum, category) => sum + category.confidence * category.weight / 100, 0);
  const overallConfidence = clamp(parser.confidence.overall * 0.45 + categoryConfidence * 0.55);
  const withholdingReasons: string[] = [];
  if (!parser.validation.schemaValid || parser.validation.status === "failed") withholdingReasons.push("CANONICAL_OR_PARSER_INVALID");
  if (parser.confidence.extraction < 0.45 || parser.confidence.layout < 0.45) withholdingReasons.push("CRITICAL_PARSE_CONFIDENCE_LOW");
  if (coverage < 0.7) withholdingReasons.push("PROFILE_COVERAGE_BELOW_70_PERCENT");
  if (engines.some((result) => result.status === "failed" && result.engineId !== "keyword_engine")) withholdingReasons.push("REQUIRED_ENGINE_FAILED");
  const withheld = withholdingReasons.length > 0;
  const provisional = !withheld && (parser.validation.status !== "ready" || categories.some((category) => category.score == null) || overallConfidence < 0.75);
  const targetRole = input.targetRole?.replace(/\s+/g, " ").trim().slice(0, 80) || null;
  const jobDescription = input.jobDescription?.replace(/\s+/g, " ").trim() || null;
  const documentHash = parser.documentHash ?? hash(JSON.stringify(parser.document));
  const contentHash = parser.contentHash ?? hash(parser.documentText);
  const generatedAt = (input.now ?? new Date()).toISOString();
  const report: ResumeIntelligenceReport = {
    schemaVersion: "1.0.0",
    analysisId: id("analysis", `${documentHash}:${METHODOLOGY_VERSION}:${targetRole ?? "general"}:${jobDescription ? hash(jobDescription) : "none"}`),
    analysisType: "resume_quality",
    resume: {
      documentId: parser.document.documentId,
      documentHash,
      contentHash,
      canonicalSchemaVersion: parser.canonicalSchemaVersion,
      parserResultId: parser.parseResultId,
    },
    context: {
      assessmentProfileId: "early_career_technical_v1",
      targetRole,
      jobDescriptionHash: jobDescription ? hash(jobDescription) : null,
    },
    overallScore: {
      value: withheld ? null : round(estimatedOverall, 1),
      status: withheld ? "withheld" : provisional ? "provisional" : "final",
      confidence: round(overallConfidence, 3),
      coverage: round(coverage, 3),
      interval: withheld ? null : { min: round(overallMin, 1), max: round(overallMax, 1) },
      withholdingReasons,
    },
    categoryScores: categories,
    sectionScores: sectionScores(input),
    keywordScore: keywordCategory(factors),
    engines,
    factors,
    findings: engines.flatMap((result) => result.findings),
    recommendations: recommendations(categories, factors),
    confidence: {
      overall: round(overallConfidence, 3),
      parser: parser.confidence,
      engines: Object.fromEntries(engines.map((result) => [result.engineId, result.confidence])),
      categories: Object.fromEntries(categories.map((category) => [category.categoryId, category.confidence])),
    },
    methodology: {
      id: "resume_quality_early_career_technical",
      version: METHODOLOGY_VERSION,
      categoryWeights: Object.fromEntries(CATEGORY_DEFINITIONS.map((definition) => [definition.id, definition.weight])),
      fixedWeights: true,
      generatedAt,
      limitations: [
        "This analysis evaluates visible resume evidence, not candidate ability or hiring probability.",
        "ATS Interoperability estimates TalentLaunch parser behavior and cannot reproduce every employer system.",
        "Job-context keyword evidence is separate and never changes general Resume Quality.",
        "Recommendations must be resolved with truthful evidence; generated metrics or claims are prohibited.",
      ],
    },
  };
  return report;
}
