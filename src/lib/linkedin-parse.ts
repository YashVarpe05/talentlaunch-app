// ─────────────────────────────────────────────────────────────────────
// LinkedIn profile parsing + deterministic audit (pure, no AI).
//
// Input is the text of LinkedIn's own "Save to PDF" export (Profile →
// More → Save to PDF), which has a stable layout: a sidebar (Contact,
// Top Skills, Languages, Certifications) followed by the main column
// (Name, Headline, Location, Summary, Experience, Education).
//
// The audit scores profile structure + independently supported keyword alignment
// deterministically from 0–100. The LLM
// layers rewrites and a checklist on top — it never decides the score.
// ─────────────────────────────────────────────────────────────────────

import { hasMetric } from "./metric-detection";
import { textHasSkill } from "./skill-match";

export type ParsedLinkedIn = {
  name?: string;
  headline?: string;
  profileSlug?: string; // linkedin.com/in/<slug>
  hasCustomUrl: boolean; // custom slug vs auto-generated (trailing digits)
  topSkills: string[];
  skills: string[];
  summary: string; // "" when absent
  experienceText: string; // raw text of the Experience section
  experienceCount: number; // company/role blocks detected
  hasEducation: boolean;
  certificationsCount: number;
  hasProjects: boolean;
  hasFeatured: boolean;
};

// Section headers as they appear in LinkedIn's PDF export (standalone lines).
const SECTION_RE =
  /^(Contact|Top Skills|Skills|Languages|Certifications|Licenses(?: and Certifications)?|Honors-Awards|Publications|Patents|Projects|Featured|Rich Media|Volunteer(?:ing| Experience)?|Organizations|Recommendations(?: Received)?|Summary|About|Experience|Positions|Education)$/i;

export function parseLinkedIn(text: string): ParsedLinkedIn {
  const lines = text.split(/\r?\n/).map((l) => l.trim());

  // Split into sections keyed by the standard headers.
  const sections = new Map<string, string[]>();
  let current = "_preamble";
  for (const line of lines) {
    if (!line) continue;
    if (SECTION_RE.test(line)) {
      const heading = line.toLowerCase();
      current = heading === "about"
        ? "summary"
        : heading === "positions"
          ? "experience"
          : heading === "skills"
            ? "top skills"
            : heading.startsWith("licenses")
              ? "certifications"
              : heading;
      if (!sections.has(current)) sections.set(current, []);
      continue;
    }
    (sections.get(current) ?? sections.set(current, []).get(current)!).push(line);
  }

  const slugMatch = /linkedin\.com\/in\/([\w%-]+)/i.exec(text);
  const profileSlug = slugMatch?.[1];
  // Auto-generated slugs end in long digit runs (name-1a2b3c456); vanity
  // URLs are a small credibility/searchability win recruiters notice.
  const hasCustomUrl = !!profileSlug && !/\d{4,}|-{0,1}[0-9a-f]{6,}$/i.test(profileSlug);

  // LinkedIn's sidebar lists exactly the top 3 skills — anything beyond that
  // is the main column bleeding in (PDF text extraction interleaves columns).
  const skills = (sections.get("top skills") ?? []).filter((l) => l.length < 60).slice(0, 100);
  const topSkills = skills.slice(0, 3);

  // Name + headline + location print as the 2-4 lines immediately BEFORE the
  // "Summary" (or "Experience") header. Scan backwards from that anchor —
  // more robust than trusting where the sidebar text lands in extraction order.
  let name: string | undefined;
  let headline: string | undefined;
  const nonEmpty = lines.filter(Boolean);
  const anchor = nonEmpty.findIndex((l) => /^(Summary|About|Experience|Education)$/i.test(l));
  if (anchor > 0) {
    const block = nonEmpty.slice(Math.max(0, anchor - 5), anchor).filter((l) => !SECTION_RE.test(l));
    // Names are 2–5 words, title-case, no punctuation — this also rejects
    // single-word skill lines ("TypeScript") bleeding in from the sidebar.
    const nameIdx = block.findIndex((l) => {
      const words = l.split(" ");
      return (
        l.length >= 5 && l.length < 45 && !/[@\d|,]/.test(l) && /^[A-Z]/.test(l) &&
        words.length >= 2 && words.length <= 5
      );
    });
    if (nameIdx !== -1) {
      name = block[nameIdx];
      // Between the name and the trailing location line sits the headline
      // (it can wrap to two lines). Location lines carry commas/regions.
      const after = block.slice(nameIdx + 1);
      const isLocation = (l: string) => /,/.test(l) && l.length < 60 && !/\|/.test(l);
      const headlineLines = after.length > 1 && isLocation(after[after.length - 1]) ? after.slice(0, -1) : after;
      if (headlineLines.length) headline = headlineLines.join(" ").slice(0, 300);
    }
  }

  const summary = (sections.get("summary") ?? []).join(" ").trim();
  const expLines = sections.get("experience") ?? [];
  const experienceText = expLines.join("\n");
  // Blocks are separated by date-range lines in the export.
  const experienceCount = expLines.filter((l) =>
    /(?:[a-z]{3,9}\s+)?\d{4}\s*[-–—]\s*(?:present|(?:[a-z]{3,9}\s+)?\d{4})|\(\d+\s+(year|month)/i.test(l),
  ).length;

  return {
    name,
    headline,
    profileSlug,
    hasCustomUrl,
    topSkills,
    skills,
    summary,
    experienceText,
    experienceCount,
    hasEducation: (sections.get("education") ?? []).length > 0,
    certificationsCount: (sections.get("certifications") ?? []).length,
    hasProjects: (sections.get("projects") ?? []).length > 0,
    hasFeatured: (sections.get("featured") ?? []).length > 0 || (sections.get("rich media") ?? []).length > 0,
  };
}

// ── Deterministic audit ──────────────────────────────────────────────

export type LinkedInCheck = {
  id: string;
  section: "Headline" | "About" | "Experience" | "Skills" | "Credentials" | "Completeness";
  label: string;
  passed: boolean;
  detail?: string;
  earned: number;
  max: number;
  evidence: string;
};

export type LinkedInBreakdownRow = { section: string; score: number; max: number };

export type LinkedInAudit = {
  score: number; // 0–100
  breakdown: LinkedInBreakdownRow[];
  checks: LinkedInCheck[];
};

/** Word-boundary skill matching — same matcher the resume scorer uses. */
const contains = textHasSkill;

export function auditLinkedIn(profileText: string, evidenceSkills: string[] = []): LinkedInAudit {
  const p = parseLinkedIn(profileText);
  const full = profileText.toLowerCase();
  const independentSkills = [...new Set(evidenceSkills.map((skill) => skill.trim()).filter(Boolean))];

  const checks: LinkedInCheck[] = [];
  const add = (
    section: LinkedInCheck["section"],
    id: string,
    label: string,
    earned: number,
    max: number,
    evidence: string,
    detail: string,
    passed = earned === max,
  ) => checks.push({ section, id, label, passed, earned, max, evidence, detail: passed ? undefined : detail });

  // Headline — 20 points: role clarity, supported terms, specificity, readability.
  const headline = p.headline ?? "";
  const headlineKeyworded = independentSkills.some((skill) => contains(headline, skill));
  const headlineFiller = findHeadlineFiller(headline);
  const headlineGeneric = headlineFiller.length > 0 || headline.length < 12;
  const headlineHasRole = HEADLINE_ROLE_RE.test(headline);
  const headlineReadable = headline.length >= 12 && headline.length <= 220 && !hasKeywordRepetition(headline);
  add("Headline", "headline", "Headline present", headline ? 5 : 0, 5, headline || "Not detected", "Add a clear professional headline.");
  add("Headline", "headline-role", "Headline states a recognizable professional identity", headlineHasRole ? 5 : 0, 5, headline || "Not detected", "Use a standard professional identity recruiters can recognize and filter for.");
  add(
    "Headline",
    "headline-keywords",
    "Headline carries supported skills",
    headlineKeyworded ? 5 : 0,
    5,
    independentSkills.length
      ? headline || "Not detected"
      : "No independent Resume or GitHub skill evidence available",
    independentSkills.length
      ? "Your headline does not surface any skills supported by inspectable GitHub, project, or analyzed portfolio evidence."
      : "Connect a Base Resume or GitHub scan before treating headline keywords as supported evidence.",
  );
  add(
    "Headline",
    "headline-specific",
    "Headline is specific rather than availability-focused",
    headline && !headlineGeneric ? 3 : 0,
    3,
    !headline
      ? "Not detected"
      : headlineFiller.length
        ? `Filler wording: ${headlineFiller.map((phrase) => `"${phrase}"`).join(", ")}`
        : headline,
    headlineFiller.length
      ? `Remove ${headlineFiller.map((phrase) => `"${phrase}"`).join(", ")} and use the space for your role, supported skills, and specialization.`
      : "Give the headline more than a few words: role, supported skills, and specialization.",
  );
  add("Headline", "headline-readable", "Headline is concise and readable", headlineReadable ? 2 : 0, 2, headline ? `${headline.length} characters` : "Not detected", "Keep the headline under 220 characters and remove repeated keywords.");

  // About — 20 points: presence, depth, supported vocabulary, proof, readability.
  const aboutKeyworded = independentSkills.some((skill) => contains(p.summary, skill));
  const aboutHasEvidence = describesWork(p.summary);
  const aboutSentences = p.summary.split(/[.!?]+/).filter((sentence) => sentence.trim().length >= 20).length;
  const aboutSubstance = substantiveLength(p.summary);
  add("About", "about", "About section present", p.summary ? 5 : 0, 5, p.summary ? `${p.summary.length} characters` : "Not detected", "Add a concise first-person About section.");
  add(
    "About",
    "about-depth",
    "About has enough depth",
    aboutSubstance >= 150 ? 4 : aboutSubstance >= 80 ? 2 : 0,
    4,
    aboutSubstance === p.summary.length
      ? `${p.summary.length} characters`
      : `${p.summary.length} characters, ${aboutSubstance} once filler wording is set aside`,
    "Use 3–5 short sentences covering value, evidence, and current focus.",
  );
  add(
    "About",
    "about-keywords",
    "About uses independently supported professional terms",
    aboutKeyworded ? 4 : 0,
    4,
    aboutKeyworded
      ? "Independently supported skill found"
      : independentSkills.length
        ? "No independently supported skill found"
        : "No independent Resume or GitHub skill evidence available",
    independentSkills.length
      ? "Add only skills supported by your Resume, projects, or GitHub evidence."
      : "Connect a Base Resume or GitHub scan before treating About keywords as supported evidence.",
  );
  add("About", "about-evidence", "About includes evidence of work", aboutHasEvidence ? 4 : 0, 4, aboutHasEvidence ? "Action or outcome language found" : "No work evidence found", "Include one concrete example of what you built, improved, or delivered without inventing metrics.");
  add("About", "about-readable", "About is easy to scan", aboutSentences >= 2 ? 3 : p.summary ? 1 : 0, 3, `${aboutSentences} substantive sentence(s)`, "Break the About section into 3–5 focused sentences.");

  // Experience — 25 points: entries, context, ownership, outcomes, supported terms.
  const hasExperienceDepth = p.experienceText.length >= 160;
  const hasActionEvidence = describesWork(p.experienceText);
  // Thousands separators are the one shape the shared detector does not cover,
  // and "2,400,000 transactions" is a real LinkedIn bullet.
  const hasOutcomeEvidence = hasMetric(p.experienceText)
    || /\b\d+(?:,\d{3})+\+?\b/.test(p.experienceText);
  const experienceKeyworded = independentSkills.some((skill) => contains(p.experienceText, skill));
  add("Experience", "experience", "Dated experience is listed", p.experienceCount >= 1 ? 8 : 0, 8, `${p.experienceCount} dated role(s) detected`, "Add accurate dates to employment, internships, freelance work, or substantial leadership roles.");
  add(
    "Experience",
    "experience-depth",
    "Experience entries have descriptions",
    hasExperienceDepth ? 5 : p.experienceText.length > 0 ? 3 : 0,
    5,
    `${p.experienceText.length} characters of experience detail`,
    "Your roles read as bare titles — add 2–3 achievement bullets under each (recruiters read these before interviews).",
  );
  add("Experience", "experience-action", "Experience shows ownership", hasActionEvidence ? 4 : 0, 4, hasActionEvidence ? "Action language found" : "No action language found", "Use direct action language to show what you built, improved, led, or delivered.");
  add("Experience", "experience-outcomes", "Experience includes concrete outcomes", hasOutcomeEvidence ? 4 : 0, 4, hasOutcomeEvidence ? "Measurable outcome found" : "No measurable outcome found", "Add truthful scale, speed, quality, adoption, or delivery evidence where it already exists.");
  add(
    "Experience",
    "experience-keywords",
    "Experience uses independently supported skills in context",
    experienceKeyworded ? 4 : 0,
    4,
    experienceKeyworded
      ? "Independently supported skill found in experience"
      : independentSkills.length
        ? "No independently supported skill found in experience"
        : "No independent Resume or GitHub skill evidence available",
    independentSkills.length
      ? "Connect relevant, independently supported skills to the role where you actually used them."
      : "Connect a Base Resume or GitHub scan before treating Experience keywords as supported evidence.",
  );

  // Skills — 15 points: depth, top-skill focus, evidence alignment, specificity.
  const skillOverlap = independentSkills.filter((skill) => p.skills.some((listed) => contains(listed, skill) || contains(skill, listed)));
  const independentCoverage = independentSkills.length ? skillOverlap.length / independentSkills.length : 0;
  const knownSkillCount = p.skills.filter((skill) => skill.length >= 2 && skill.length <= 60).length;
  add("Skills", "skills-depth", "Profile keyword inventory has useful depth", p.skills.length >= 5 ? 5 : p.skills.length >= 3 ? 3 : p.skills.length ? 1 : 0, 5, `${p.skills.length} profile keyword(s) detected; this is not skill verification`, "Add the strongest independently supported skills first; avoid filling the section with unrelated terms.");
  add("Skills", "skills", "Top profile keywords are clearly prioritized", p.topSkills.length >= 3 ? 3 : p.topSkills.length, 3, `${p.topSkills.length} top profile keyword(s) detected; this is not skill verification`, "Prioritize three skills that best represent independently supported work.");
  add("Skills", "skills-match", "Skills match independent professional evidence", independentSkills.length ? Math.round(independentCoverage * 5) : 0, 5, independentSkills.length ? `${skillOverlap.length}/${independentSkills.length} independently supported skills present` : "No inspectable GitHub, project, or analyzed portfolio evidence available; profile keywords remain unverified", independentSkills.length ? "Align LinkedIn skills with skills demonstrated in inspectable work." : "Connect GitHub, a real project artifact, or an analyzed portfolio before treating profile keywords as verified skills.", independentSkills.length ? skillOverlap.length > 0 : false);
  add("Skills", "skills-specific", "Profile keywords are specific enough to search", knownSkillCount >= 3 ? 2 : knownSkillCount ? 1 : 0, 2, `${knownSkillCount} specific profile keyword(s) detected; this is not skill verification`, "Prefer recognizable tools, methods, and domain skills over vague labels.");

  // Credentials — 10 points. Visual and social signals are never inferred from PDF text.
  const hasCredentialDetail = p.hasEducation && /\b(bachelor|master|b\.?tech|m\.?tech|degree|university|college|institute|school)\b/i.test(full);
  add("Credentials", "education", "Education is listed", p.hasEducation ? 6 : 0, 6, p.hasEducation ? "Education section detected" : "Not detected", "Add your verified degree, institution, and dates.");
  add("Credentials", "education-detail", "Education includes recognizable detail", hasCredentialDetail ? 2 : 0, 2, hasCredentialDetail ? "Degree or institution language found" : "Education detail not detected", "Include degree, field of study, institution, and completion year where applicable.");
  add("Credentials", "certifications", "Relevant credentials are included", p.certificationsCount > 0 ? 2 : 0, 2, `${p.certificationsCount} certification(s) detected`, "Add only current, verifiable certifications that strengthen your professional story.");

  // Completeness — 10 points across profile-native signals available in the import.
  const majorSections = [headline, p.summary, p.experienceText, p.skills.length ? "skills" : "", p.hasEducation ? "education" : ""];
  const majorSectionScore = Math.round(majorSections.filter(Boolean).length / majorSections.length * 6);
  add("Completeness", "major-sections", "Core profile sections are complete", majorSectionScore, 6, `${majorSections.filter(Boolean).length}/${majorSections.length} core sections detected`, "Complete the headline, About, Experience, Skills, and Education sections.");
  add(
    "Completeness",
    "custom-url",
    "Custom profile URL",
    p.hasCustomUrl ? 2 : 0,
    2,
    p.profileSlug ? `linkedin.com/in/${p.profileSlug}` : "Not detected",
    "Claim a vanity URL (linkedin.com/in/yourname) — Settings → Public profile → Edit URL.",
  );
  const hasVisibleProof = p.hasProjects || p.hasFeatured;
  add("Completeness", "visible-proof", "Projects or Featured proof is present", hasVisibleProof ? 2 : 0, 2, hasVisibleProof ? "Projects or Featured section detected" : "Not detected", "Feature one or two verifiable projects, publications, or portfolio artifacts.");

  const breakdown = (["Headline", "About", "Experience", "Skills", "Credentials", "Completeness"] as const).map((section) => ({
    section,
    score: checks.filter((check) => check.section === section).reduce((sum, check) => sum + check.earned, 0),
    max: checks.filter((check) => check.section === section).reduce((sum, check) => sum + check.max, 0),
  }));
  const score = Math.min(100, breakdown.reduce((sum, b) => sum + b.score, 0));

  return { score, breakdown, checks };
}

// Headline filler — wording that takes up recruiter-facing space without saying
// what the person does or can do.
//
// The previous detector anchored these phrases to the start of the headline, so
// it caught "Open to Work | Full Stack Developer" but let through "Aspiring
// Software Developer | Open to Work", "Passionate Coder | Tech Enthusiast |
// Looking for Internship", and "CSE Undergrad | Aspiring Data Scientist |
// Immediate Joiner". Campus headlines stack the filler after the role far more
// often than before it, so every pattern here matches anywhere in the line.
//
// Each pattern is a phrase rather than a bare word wherever a bare word would
// also appear in a real job title. "Graduate Software Engineer" and "Graduate
// Trainee" are titles employers actually use, so "graduate" only counts as
// filler when no role noun follows it.
// Words that make a line read as a job a recruiter can filter for. Shared by
// the headline check and by the code that derives a suggested headline, so the
// two cannot drift apart.
const HEADLINE_ROLE_RE =
  /\b(engineer|developer|designer|analyst|manager|specialist|consultant|researcher|recruiter|marketer|founder|product|sales|software|data|frontend|backend|full[ -]?stack|machine learning|artificial intelligence)\b/i;

const HEADLINE_FILLER_PATTERNS: RegExp[] = [
  // Availability. Says when you can start, not what you do.
  /\bopen (?:to|for) (?:work|opportunit\w+|roles?|offers?)\b/gi,
  /\b(?:actively )?(?:looking|searching) for (?:a |an |new )?(?:job|work|opportunit\w+|internships?|roles?|position\w*)\b/gi,
  /\b(?:actively )?seeking (?:a |an |new )?(?:job|work|opportunit\w+|internships?|roles?|position\w*)\b/gi,
  /\bimmediate joiner\b/gi,
  /\bavailable (?:for hire|immediately|from \w+)\b/gi,
  /\b(?:hire me|ready to work|open to relocate)\b/gi,
  // Aspiration. Claims a role the person does not hold yet; recruiters filter
  // on the role itself, and these words never appear in a real job title.
  /\b(?:aspiring|budding|wannabe|soon[- ]to[- ]be|future|upcoming)\b/gi,
  // Self-description with no verifiable content.
  /\b(?:passionate|enthusiast|hard[- ]?working|self[- ]motivated|quick learner|detail[- ]oriented|team player|highly motivated)\b/gi,
  /\b(?:ninja|rockstar|guru|wizard|geek|nerd)\b/gi,
  // Student identity. Accurate, but it is the education section's job, and it
  // is the single most common thing occupying an Indian campus headline.
  /\b(?:student|fresher|undergrad(?:uate)?|final[- ]year|pre[- ]?final[- ]year)\b/gi,
  // "Graduate Student" is filler; "Graduate Software Engineer" and "Graduate
  // Research Assistant" are job titles. The lookahead is the difference.
  /\bgraduate(?!\s+(?:engineer|developer|software|analyst|trainee|associate|consultant|scientist|research|assistant|scheme|programme|program))\b/gi,
];

/** Filler phrases present in a headline, in the order they appear, deduplicated. */
export function findHeadlineFiller(headline: string): string[] {
  const found = new Map<string, string>();
  for (const pattern of HEADLINE_FILLER_PATTERNS) {
    for (const match of headline.matchAll(pattern)) {
      const phrase = match[0].trim();
      const key = phrase.toLowerCase();
      if (!found.has(key)) found.set(key, phrase);
    }
  }
  return [...found.values()];
}

/**
 * The role a headline actually states, with filler removed.
 *
 * Suggested headlines used to be built from `headline.split("|")[0]`, which
 * assumes the first segment is the role. It frequently is not: "Open to Work |
 * Full Stack Developer" produced the recommendation "Open to Work | Java ·
 * React", dropping the one real role word and keeping the wording the same
 * report had just told the member to delete. This walks the segments, strips
 * filler from each, and prefers the first that names a recognizable role —
 * "CSE Undergrad | Aspiring Data Scientist" resolves to "Data Scientist", not
 * to the branch abbreviation that happens to come first.
 */
export function headlineRoleSegment(headline: string): string {
  const cleaned = headline
    .split(/[|·•]/)
    .map(stripHeadlineFiller)
    .filter((segment) => segment.length >= 3);
  return cleaned.find((segment) => HEADLINE_ROLE_RE.test(segment)) ?? cleaned[0] ?? "";
}

function stripHeadlineFiller(segment: string): string {
  let value = segment;
  for (const pattern of HEADLINE_FILLER_PATTERNS) value = value.replace(pattern, " ");
  value = value.replace(/\s{2,}/g, " ").trim();
  // Removing a leading phrase strands the preposition that followed it. Which
  // preposition it is says what the remainder holds: "Seeking opportunities in
  // Software Development" leaves a field worth keeping, while "Student at Pune
  // Institute of Technology" leaves a college, which is not a role at all.
  if (/^at\s+/i.test(value)) return "";
  return value
    .replace(/^(?:in|for|as|of|the|a|an)\s+/i, "")
    .replace(/^[\s,;:&/\-–—]+|[\s,;:&/\-–—]+$/g, "")
    .trim();
}

// Verbs that say the member did something.
//
// Two lists preceded this one. The About list held thirteen past-tense verbs
// and fired on none of sixteen About sections that described real work, because
// About copy is first-person prose that mixes tenses — "I build", "I maintain",
// "I rewrote". The Experience list held fifteen and missed sixteen of eighteen
// bullets a strong candidate would write, including "Rewrote", "Refactored",
// "Migrated", "Wrote" and "Fixed". Regular stems carry an optional inflection
// here, and irregular forms are listed outright.
const WORK_EVIDENCE_RE = new RegExp(
  "\\b(?:"
  + "(?:creat|design|develop|implement|improv|launch|deliver|reduc|increas|automat"
  + "|migrat|integrat|deploy|maintain|mentor|analy[sz]|research|document|configur"
  + "|establish|coordinat|introduc|facilitat|collaborat|produc|resolv|remediat"
  + "|defin|refactor|streamlin|achiev|publish|contribut|complet|debug|diagnos"
  + "|prototyp|upgrad|harden|benchmark|organi[sz]|optimi[sz]|standardi[sz]"
  + "|rebuild|rewrit|fix|test|train|support|review|ship|help)(?:e|es|ed|ing|s)?"
  // Irregular and doubled-consonant forms, plus stems whose bare noun form is
  // too common to match safely: a LinkedIn About says "my profile" far more
  // often than "I profiled", and "engineering student" is not evidence of work.
  + "|built|build|builds|building|wrote|rewrote|rebuilt|led|leading|ran|run|runs|running"
  + "|cut|cuts|cutting|shipped|shipping|planned|planning|spearheaded|founded|won"
  + "|owned|ported|porting|profiled|profiling|architected|architecting|debugged|debugging"
  + "|instrumented|instrumenting|scaled|scaling|engineered|presented|presenting"
  + "|drove|migrated|removed|removing|added|adding"
  // Bare "own" is usually the adjective ("my own project"), so it counts only
  // when a determiner follows it.
  + "|owns?\\s+(?:the|our|this|a|an)"
  + ")\\b",
  "i",
);

// Clauses that state an intention rather than a fact reach for the same verbs:
// "where I can contribute and grow", "eager to build scalable systems". The
// modal and the verb it governs come out before evidence is looked for.
const ASPIRATION_RE =
  /\b(?:can|could|would|may|might|hope to|hoping to|want to|wanting to|eager to|looking to|aim to|wish to|like to|love to|ready to|able to|willing to|excited to|keen to)\s+\w+/gi;

/** Whether a passage states work done rather than work wanted. */
export function describesWork(text: string): boolean {
  return WORK_EVIDENCE_RE.test(text.replace(ASPIRATION_RE, " "));
}

// Prose clichés that fill an About section without adding anything a recruiter
// can act on. The headline filler patterns cover the rest.
const ABOUT_FILLER_PATTERNS: RegExp[] = [
  /\b(?:eager|excited|keen|willing|ready) to learn(?: new things)?\b/gi,
  /\b(?:strong|excellent|good|great) (?:communication|interpersonal|analytical|problem[- ]solving|leadership) skills\b/gi,
  /\b(?:strong|keen|deep|great) (?:interest|passion|enthusiasm) (?:in|for)\b/gi,
  /\b(?:always|constantly) (?:ready|willing|eager|looking) to\b/gi,
  /\bwell[- ]versed in\b/gi,
  /\bgood (?:knowledge|command|grasp) of\b/gi,
  /\bstrive for excellence\b/gi,
  /\bthink outside the box\b/gi,
  /\bgo[- ]getter\b/gi,
  /\bresults[- ]driven\b/gi,
  /\bdedicated (?:individual|professional|person)\b/gi,
];

/**
 * Length of an About section once filler wording is set aside.
 *
 * The depth check counted raw characters, so 154 characters of "passionate and
 * hardworking … quick learner and a good team player" earned full marks on a
 * check named "About has enough depth". Measuring what is left after the
 * clichés come out keeps the rubric's intent without rewarding padding.
 */
export function substantiveLength(summary: string): number {
  let value = summary;
  for (const pattern of [...HEADLINE_FILLER_PATTERNS, ...ABOUT_FILLER_PATTERNS]) {
    value = value.replace(pattern, " ");
  }
  return value.replace(/\s+/g, " ").trim().length;
}

function hasKeywordRepetition(value: string): boolean {
  const words = value.toLowerCase().match(/[a-z0-9+#.]{3,}/g) ?? [];
  const counts = new Map<string, number>();
  for (const word of words) counts.set(word, (counts.get(word) ?? 0) + 1);
  return [...counts.values()].some((count) => count >= 3);
}
