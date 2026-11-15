import { structureResume, analyzeTimeline, parseDateToken, extractDateRanges } from "../src/lib/resume-structured";
import { applyResumeIntelligence } from "../src/lib/resume-intelligence-legacy";
import { runResumeIntelligence } from "../src/lib/resume-intelligence";
import { parseResumeTextDocument } from "../src/lib/resume-parser";

let pass = 0, fail = 0;
const check = (n: string, ok: boolean, extra?: unknown) => {
  if (ok) { pass++; console.log("  ok  ", n); }
  else { fail++; console.log("  FAIL", n, extra ?? ""); }
};

// Date token parsing
check("MM/YYYY", JSON.stringify(parseDateToken("01/2026")) === JSON.stringify({year:2026,month:1}));
check("Mon YYYY", JSON.stringify(parseDateToken("Jun 2025")) === JSON.stringify({year:2025,month:6}));
check("bare year", JSON.stringify(parseDateToken("2022")) === JSON.stringify({year:2022,month:null}));
check("garbage → null", parseDateToken("hello") === null);

// Range extraction
const rr = extractDateRanges("Frontend Developer Intern 01/2026 - 03/2026 Bangalore");
check("range extracted", rr.length === 1 && rr[0].start.month === 1 && rr[0].end?.month === 3, rr);
const pr = extractDateRanges("FOSS Club Lead 02/2025 - Present");
check("present range", pr.length === 1 && pr[0].isPresent === true, pr);

// Yash's sample resume — future-dated + overlap
const RESUME = `Yash Varpe
Frontend Developer Intern
yashvarpe2005@gmail.com | +91 8766080040 | linkedin.com/in/yashvarpe

Experience
Kasparro AI — Frontend Developer Intern
01/2026 - 03/2026  Bangalore, Karnataka
- Built the frontend for an AI platform that tracks brand inclusion inside LLM-generated recommendations
- Implemented data-dense UI components in Next.js + React + Tailwind CSS

Maketech Barry LLP — Full Stack Developer Intern
11/2026 - 04/2026  Remote
- Built and consumed RESTful APIs across MongoDB, Express, React, Node.js
- Integrated third-party LLM APIs into application workflows

PDEA's College of Engineering — FOSS Club Lead
02/2025 - Present  Pune, Maharashtra
- Organized 12 open-source workshops and two 48-hour hackathons

Projects
NOVA — Production AI Chatbot
- Built a production-ready AI chatbot with a cascaded LLM fallback router

Skills
React, Next.js, Node.js, TypeScript, Python, Web3, Docker

Education
PDEA's College of Engineering, Pune (SPPU)
B.E. in Information Technology  09/2024 - 06/2027`;

const s = structureResume(RESUME);
console.log("\n  experience entries:", s.experience.length);
s.experience.forEach(e => console.log("   -", e.header.slice(0,50), "|", e.range?.raw, "| bullets:", e.bullets.length));
check("3 experience entries", s.experience.length === 3, s.experience.length);
check("skills parsed", s.skills.length >= 5, s.skills);
check("grad year", s.graduationYear === 2027, s.graduationYear);

// Timeline: today = July 2026 (per report). 11/2026 is future; Kasparro & Maketech overlap.
const now = new Date("2026-07-06");
const findings = analyzeTimeline(s.experience, now);
console.log("\n  timeline findings:");
findings.forEach(f => console.log("   -", f.kind, ":", f.detail));
check("future-dated caught", findings.some(f => f.kind === "future_dated"), findings.map(f=>f.kind));
check("gap caught", findings.some(f => f.kind === "gap"), findings.map(f=>f.kind));
check("ongoing club role NOT flagged as overlap", !findings.some(f => f.kind === "overlap"), findings.map(f=>f.kind));

// Genuine fixed-term overlap (two internships that truly overlap in time)
const OVERLAP = `Experience
Company A Intern
01/2025 - 08/2025
- did stuff
Company B Intern
05/2025 - 12/2025
- did other stuff`;
const so = structureResume(OVERLAP);
const fo = analyzeTimeline(so.experience, now);
check("true fixed-term overlap caught", fo.some(f => f.kind === "overlap"), fo.map(f=>f.kind));

// ── Report engine ────────────────────────────────────────────────────
import { buildRuleReport, withExtraChecks, type CheckResult } from "../src/lib/resume-checker";
import { buildGithubEnrichmentChecks, type GithubPublicScan } from "../src/lib/github-public-scan";
import {
  applyLocalCheckerFix,
  getResumeEvidenceMatches,
  isDeterministicCheckerFix,
  moveMarkdownSection,
  previewLocalCheckerFix,
  replaceResumeEvidenceText,
  resumeEvidenceTextIsPresent,
  resumeTextToMarkdown,
} from "../src/lib/resume-checker-builder";
import { markdownToTiptapDoc, tiptapDocToMarkdown } from "../src/lib/resume-editor-doc";
import { normalizeBuilderSettings } from "../src/lib/resume-templates";
import { extractResumeProfileLinks, githubUsernameFromUrl, normalizeResumeProfileLinks } from "../src/lib/resume-links";
import { buildJobMatchChecks, buildJobMatchIntelligence } from "../src/lib/resume-job-intelligence";

async function reportTests() {
  const report = buildRuleReport({
    resumeText: RESUME,
    file: { filename: "Yash_Varpe_Resume.pdf", sizeBytes: 144 * 1024, mime: "application/pdf" },
    now,
  });
  check("overall 0-100", report.overallScore >= 0 && report.overallScore <= 100, report.overallScore);
  const cats = Object.fromEntries(report.categories.map((c) => [c.id, c]));
  check("6 rule categories populated", report.categories.filter((c) => c.checks.length > 0).length === 6);
  check("hr_red_flags empty in rule report", cats.hr_red_flags.checks.length === 0);
  check("sections scored with depth checks", cats.sections.score > 0 && cats.sections.score < 100, cats.sections.score);
  check("date inconsistency failed (future-dated)", cats.ats_essentials.checks.find((c) => c.id === "date_link_consistency")?.status === "fail");
  check("gap flagged", cats.discrimination.checks.find((c) => c.id === "employment_gaps")?.status === "warning");
  check("orphan skills flagged", cats.seniority.checks.find((c) => c.id === "skill_evidence")?.status !== "pass");
  check("leadership pass at entry level", cats.seniority.checks.find((c) => c.id === "leadership_signals")?.status === "pass");
  check("seniority not 0%", cats.seniority.score > 0, cats.seniority.score);
  check("summary generated", report.summary.priorityActions.length > 0 && report.summary.totalChecks > 20, report.summary);
  check("recommendations have calculated impact", report.summary.priorityActions.every((action) => action.expectedImpact.maxPoints >= 1 && action.why.length > 0), report.summary.priorityActions);
  check("report explains methodology and fairness", report.methodology.advisory && report.methodology.fairnessNote.includes("demographic"), report.methodology);
  check("scan snapshot generated", report.scan.bulletCount === 6 && report.scan.sectionsDetected.includes("Experience"), report.scan);
  check("new content checks present", ["action_verbs", "writing_hygiene", "personal_pronouns", "buzzwords", "readability"].every((id) => cats.content.checks.some((c) => c.id === id)));
  check("template design check present", cats.ats_essentials.checks.some((c) => c.id === "template_design"));
  check("career progression check present", cats.seniority.checks.some((c) => c.id === "career_progression"));
  check("section order exposes renderer-ready positions", (cats.sections.checks.find((c) => c.id === "section_order")?.items?.length ?? 0) >= 3);
  check("dates and links expose separate renderer-ready signals", cats.ats_essentials.checks.find((c) => c.id === "date_link_consistency")?.items?.length === 2);
  check("skill evidence exposes one status per displayed skill", (cats.seniority.checks.find((c) => c.id === "skill_evidence")?.items?.length ?? 0) >= 5);
  check("LinkedIn alignment exposes source signals", (cats.linkedin_compat.checks.find((c) => c.id === "linkedin_resume_alignment")?.items?.length ?? 0) === 2);

  // Peer benchmarking — Yash's resume is React/Node → web_dev, entry level.
  const bench = cats.seniority.checks.find((c) => c.id === "peer_benchmark");
  check("peer_benchmark present", !!bench, bench);
  check("detects web_dev track", bench?.summary.includes("Web Development") === true, bench?.summary);
  check("reads as entry level (student)", bench?.summary.includes("Student / Entry level") === true, bench?.summary);
  check("every check has FAQs", report.categories.every((c) => c.checks.every((k) => k.faqs.length > 0)));
  check("filename check pass", cats.ats_essentials.checks.find((c) => c.id === "filename")?.status === "pass");

  const thresholdReport = buildRuleReport({
    resumeText: `Avery Morgan
avery.morgan@example.com | +1 202-555-0147

Experience
Frontend Developer | Jan 2025 - Present
- Improved report speed by 20 percent
- Increased completion by 15 percent
- Reduced errors across 30 workflows
- Supported 400 monthly users
- Shipped 5 production releases
- Built accessible dashboards
- Designed reusable components
- Implemented keyboard navigation
- Collaborated with product teams
- Documented frontend architecture

Education
B.Tech Computer Science | 2022 - 2026`,
    now,
  });
  const thresholdImpact = thresholdReport.categories
    .find((category) => category.id === "content")
    ?.checks.find((item) => item.id === "quantify_impact");
  check("passing threshold suppresses improvement opportunities from issue totals", thresholdImpact?.status === "pass" && thresholdImpact.findingCount === 0, thresholdImpact);

  const builderMd = resumeTextToMarkdown(`Yash Varpe
yashvarpe2005@gmail.com | github.com/yash
Experience
- I built dashboard
- Worked on APIs
Skills
React, Next.js`);
  check("builder markdown creates name", builderMd.startsWith("# Yash Varpe"), builderMd);
  check("builder markdown creates sections", builderMd.includes("## Experience") && builderMd.includes("## Skills"), builderMd);
  check("builder markdown stays neutral", !/IIT Patna|roll no|signature/i.test(builderMd), builderMd);

  const movedSkills = moveMarkdownSection(builderMd, "Skills", "up");
  check(
    "section reorder preserves header and moves one complete section",
    movedSkills.changed &&
      movedSkills.markdown.startsWith("# Yash Varpe") &&
      movedSkills.markdown.indexOf("## Skills") < movedSkills.markdown.indexOf("## Experience") &&
      movedSkills.markdown.includes("React, Next.js"),
    movedSkills,
  );
  check("section reorder blocks movement past the edge", !moveMarkdownSection(movedSkills.markdown, "Skills", "up").changed);

  const tiptapRoundtrip = tiptapDocToMarkdown(markdownToTiptapDoc(builderMd));
  check("tiptap doc roundtrip keeps name", tiptapRoundtrip.startsWith("# Yash Varpe"), tiptapRoundtrip);
  check("tiptap doc roundtrip keeps bullets", tiptapRoundtrip.includes("- I built dashboard") && tiptapRoundtrip.includes("- Worked on APIs"), tiptapRoundtrip);
  check("tiptap doc roundtrip stays neutral", !/IIT Patna|roll no|signature/i.test(tiptapRoundtrip), tiptapRoundtrip);
  const linkedRoundtrip = tiptapDocToMarkdown(markdownToTiptapDoc("# Yash Varpe\n\n[Portfolio](https://example.com)\n"));
  check("tiptap doc roundtrip preserves safe links", linkedRoundtrip.includes("[Portfolio](https://example.com)"), linkedRoundtrip);

  const templateSettings = normalizeBuilderSettings({
    templateId: "tech-modern",
    density: "spacious",
    font: "roboto",
    bulletStyle: "dash",
    margin: "wide",
    lineHeight: "relaxed",
    headingCase: "normal",
    headingStyle: "shaded",
    rulePosition: "above",
    fontSize: "large",
    contactAlignment: "right",
  });
  check("builder settings preserves valid template", templateSettings.templateId === "tech-modern" && templateSettings.pdfTemplate === "modern", templateSettings);
  check("builder settings preserves valid overrides", templateSettings.density === "spacious" && templateSettings.headingStyle === "shaded" && templateSettings.fontSize === "large" && templateSettings.contactAlignment === "right", templateSettings);
  const fallbackSettings = normalizeBuilderSettings({ templateId: "unknown", density: "huge" });
  check("builder settings safely fall back", fallbackSettings.templateId === "ats-clean" && fallbackSettings.density === "comfortable" && fallbackSettings.fontSize === "normal" && fallbackSettings.contactAlignment === "center", fallbackSettings);

  const links = extractResumeProfileLinks("Yash Varpe\nlinkedin.com/in/yashvarpe | https://github.com/YashVarpe05\nSkills\nTypeScript, Python");
  check("profile links extract LinkedIn and GitHub", links.linkedin?.url === "linkedin.com/in/yashvarpe" && links.github?.username === "YashVarpe05", links);
  const oldLinks = normalizeResumeProfileLinks({ linkedin: "linkedin.com/in/yashvarpe", github: "github.com/YashVarpe05", githubUsername: "YashVarpe05" });
  check("old flat profile links normalize", oldLinks.linkedin?.url === "linkedin.com/in/yashvarpe" && oldLinks.github?.url === "github.com/YashVarpe05", oldLinks);
  check("reserved GitHub paths are rejected", githubUsernameFromUrl("https://github.com/login") === null);

  const scan: GithubPublicScan = {
    username: "YashVarpe05",
    profileUrl: "https://github.com/YashVarpe05",
    name: "Yash Varpe",
    bio: "AI and web developer",
    company: null,
    location: "India",
    blog: null,
    followers: 10,
    following: 5,
    repoCount: 12,
    topLanguages: [{ name: "TypeScript", lang: "TypeScript", repos: 5, pct: 63 }, { name: "Python", lang: "Python", repos: 3, pct: 37 }],
    pinnedRepos: [],
    featuredRepos: [
      { name: "ai-dashboard", url: "https://github.com/YashVarpe05/ai-dashboard", description: null, language: "TypeScript", stars: 2, forks: 0, updatedAt: "2026-07-01T00:00:00Z", pushedAt: "2026-07-01T00:00:00Z" },
    ],
    contributionStats: { publicEvents: 20, pushesLast90Days: 6, activeReposLast90Days: 2, totalCommitsLastYear: 18, activeMonths: 4, lastEventAt: "2026-07-01T00:00:00Z" },
    lastScannedAt: "2026-07-09T00:00:00Z",
    rateLimit: { limit: 5000, remaining: 4990, resetAt: "2026-07-09T01:00:00Z", authenticated: true },
    sourceNote: "ranked public repos",
    personalizedSummary: "Nice work, Yash - your GitHub shows proof.",
  };
  const githubChecks = buildGithubEnrichmentChecks(`${RESUME}\nGithub: github.com/YashVarpe05`, scan);
  check("github enrichment creates checks", githubChecks.length === 3 && githubChecks.every((c) => c.category === "github_compat"), githubChecks);
  check("github language alignment passes", githubChecks.find((c) => c.id === "github_language_alignment")?.status === "pass", githubChecks);
  const jdGithubChecks = buildGithubEnrichmentChecks(`${RESUME}\nGithub: github.com/YashVarpe05`, scan, "We need a Full Stack Developer using React, TypeScript, Python, Docker and AWS.");
  check("github JD stack check appears when JD is provided", jdGithubChecks.some((c) => c.id === "github_jd_stack_alignment"), jdGithubChecks);

  const jobDescription = `Software Engineer Intern
Required: hands-on React, TypeScript, REST APIs, Git, and SQL experience.
Preferred: Docker and AWS exposure.
You will build accessible web products and collaborate with product teams.
Bachelor's degree or equivalent practical education. 1+ years of relevant experience.`;
  const jobMatch = buildJobMatchIntelligence({
    resumeText: RESUME,
    jobDescription,
    targetRole: "Software Engineer Intern",
    match: {
      jd_title: "Software Engineer Intern",
      total_score: 74,
      verdict: "Good Match",
      breakdown: { skill_match: 32, semantic_similarity: 21, keyword_coverage: 15, experience_match: 6 },
      matched_skills: ["React", "TypeScript", "REST APIs", "Git"],
      missing_skills: ["SQL", "Docker", "AWS"],
      is_ats_friendly: true,
      ats_issues: [],
    },
  });
  const jobChecks = buildJobMatchChecks(jobMatch);
  check("job match classifies required and preferred signals", jobMatch.missingRequiredSkills.includes("SQL") && jobMatch.missingPreferredSkills.includes("AWS"), jobMatch.skills);
  check("job match grounds matched skills in resume evidence", jobMatch.skills.find((skill) => skill.skill === "React")?.evidenceSource === "experience", jobMatch.skills);
  check("job match exposes confidence and score breakdown", jobMatch.confidence !== undefined && jobMatch.breakdown.skills === 80, jobMatch);
  check("job match checks use dedicated category", jobChecks.length >= 4 && jobChecks.every((item) => item.category === "job_match"), jobChecks);
  const withJob = withExtraChecks(report, jobChecks);
  const jobCategory = withJob.categories.find((category) => category.id === "job_match");
  check("job match category is scored and explained", Boolean(jobCategory?.checks.length && jobCategory.rationale && jobCategory.confidence), jobCategory);

  const collapsedBuilderMd = resumeTextToMarkdown(
    "Yash Varpe +91-8766080040 | yashvarpe2005@gmail.com | linkedin.com/in/yashvarpe | github.com/YashVarpe05 PROFESSIONAL SUMMARY Third-year IT student focused on AI products and web systems. TECHNICAL SKILLS React, Next.js, TypeScript, Node.js, PostgreSQL, Docker EXPERIENCE Frontend Developer Intern - Kasparro AI Jan 2026 - Mar 2026 Bangalore Developed the frontend for an AI revenue intelligence platform Reduced time-to-insight for analysts by implementing data-dense UI components Integrated AI output structures into dashboards PROJECTS NOVA AI Chatbot Built a production-ready chatbot with cascaded LLM routing EDUCATION B.E. Information Technology 2024 - 2027",
  );
  check("collapsed extraction keeps name only in h1", collapsedBuilderMd.startsWith("# Yash Varpe\n"), collapsedBuilderMd);
  check("collapsed extraction splits contact from name", collapsedBuilderMd.includes("+91-8766080040") && !collapsedBuilderMd.startsWith("# Yash Varpe +91"), collapsedBuilderMd);
  check("collapsed extraction recovers standard sections", ["## Professional Summary", "## Technical Skills", "## Experience", "## Projects", "## Education"].every((section) => collapsedBuilderMd.includes(section)), collapsedBuilderMd);
  check("collapsed extraction recovers experience bullets", collapsedBuilderMd.includes("- Developed the frontend") && collapsedBuilderMd.includes("- Reduced time-to-insight") && collapsedBuilderMd.includes("- Integrated AI output"), collapsedBuilderMd);

  const pronounFix = applyLocalCheckerFix(builderMd, {
    evidence: "I built dashboard",
    checkId: "personal_pronouns",
  });
  check("apply fix rewrites one matching bullet", pronounFix.changed && pronounFix.markdown.includes("- Built dashboard"), pronounFix);
  check("deterministic fix allowlist includes safe text rules", isDeterministicCheckerFix("personal_pronouns") && isDeterministicCheckerFix("writing_hygiene"));
  check("deterministic fix allowlist excludes evidence-dependent checks", !isDeterministicCheckerFix("quantify_impact") && !isDeterministicCheckerFix("project_evidence"));
  const evidenceMatches = getResumeEvidenceMatches(builderMd, ["I built dashboard", "missing bullet"]);
  check("evidence targets are resolved in one draft pass", evidenceMatches.get("I built dashboard") === "I built dashboard" && !evidenceMatches.has("missing bullet"));
  const pronounPreview = previewLocalCheckerFix(evidenceMatches.get("I built dashboard") ?? "", "personal_pronouns");
  check("local fix preview matches the applied before and after text", pronounPreview?.before === pronounFix.before && pronounPreview?.after === pronounFix.after, pronounPreview);

  const aiReplace = replaceResumeEvidenceText(builderMd, "Worked on APIs", "Built APIs handling [N] requests/day");
  check("AI replacement targets evidence line", aiReplace.changed && aiReplace.markdown.includes("Built APIs handling [N] requests/day"), aiReplace);
  check("presence check agrees with replacement for a current line", resumeEvidenceTextIsPresent(builderMd, "Worked on APIs"));
  const removedLine = "Worked on APIs";
  const draftWithoutLine = aiReplace.markdown;
  check("presence check reports a line the draft no longer contains", !resumeEvidenceTextIsPresent(draftWithoutLine, removedLine) && !replaceResumeEvidenceText(draftWithoutLine, removedLine, "x").changed);

  const noMatch = applyLocalCheckerFix(builderMd, { evidence: "missing bullet", checkId: "quantify_impact" });
  check("apply fix no match falls back safely", !noMatch.changed && noMatch.markdown === builderMd, noMatch);

  const unsupportedLocalFix = applyLocalCheckerFix(builderMd, { evidence: "Worked on APIs", checkId: "quantify_impact" });
  check("evidence-dependent check cannot apply a generic local rewrite", !unsupportedLocalFix.changed && unsupportedLocalFix.markdown === builderMd, unsupportedLocalFix);

  // Bad filename detection
  const bad = buildRuleReport({ resumeText: RESUME, file: { filename: "resume_final_v3 (2).pdf", sizeBytes: 3 * 1024 * 1024, mime: "application/pdf" }, now });
  const badCats = Object.fromEntries(bad.categories.map((c) => [c.id, c]));
  check("bad filename flagged", badCats.ats_essentials.checks.find((c) => c.id === "filename")?.status === "warning");
  check("oversize file flagged", badCats.ats_essentials.checks.find((c) => c.id === "file_format_size")?.status === "warning");

  const typo = buildRuleReport({ resumeText: `${RESUME}\n- I definately recieve teh user adress.`, now });
  const typoCats = Object.fromEntries(typo.categories.map((c) => [c.id, c]));
  const writing = typoCats.content.checks.find((c) => c.id === "writing_hygiene");
  check("writing hygiene flags common typos", writing?.status !== "pass" && (writing?.evidence?.length ?? 0) >= 3, writing);
  check("personal pronouns flagged", typoCats.content.checks.find((c) => c.id === "personal_pronouns")?.status !== "pass");

  // LLM merge raises category from empty→scored and can lower overall
  const hr: CheckResult[] = [
    { id: "credibility", category: "hr_red_flags", title: "Credibility", status: "fail", engine: "llm", summary: "x", faqs: [{ q: "q", a: "a" }], weight: 4 },
    { id: "interview_risks", category: "hr_red_flags", title: "Interview Risks", status: "warning", engine: "llm", summary: "y", faqs: [{ q: "q", a: "a" }], weight: 4 },
  ];
  const merged = withExtraChecks(report, hr);
  const mergedHr = merged.categories.find((c) => c.id === "hr_red_flags")!;
  check("merged HR score 25%", mergedHr.score === 25, mergedHr.score);
  check("merged usingLlm true", merged.usingLlm === true);
  check("merged overall < rule overall", merged.overallScore < report.overallScore, `${merged.overallScore} vs ${report.overallScore}`);
  check("empty extra is a no-op", withExtraChecks(report, []) === report);

  // The displayed total comes wholly from the intelligence engine, and its map
  // reaches only four of these categories. The rest keep their checks but must
  // stop advertising a score, or the report promises that clearing their issues
  // will move a number it cannot move. Nothing guarded this before.
  {
    const parsed = parseResumeTextDocument(RESUME, {
      documentId: "00000000-0000-4000-8000-000000000031",
      importedAt: "2026-09-04T00:00:00.000Z",
    });
    const intel = runResumeIntelligence({
      parserResult: parsed,
      targetRole: "Full Stack Developer",
      now: new Date("2026-09-04T00:00:00.000Z"),
    });
    const applied = applyResumeIntelligence(report, intel);
    const mapped = new Set(["content", "sections", "ats_essentials", "seniority"]);
    const scoring = applied.categories.filter((category) => category.contributesToScore).map((category) => category.id);
    const diagnostic = applied.categories.filter((category) => !category.contributesToScore).map((category) => category.id);

    check(
      "only mapped categories claim to move the score",
      scoring.every((id) => mapped.has(id)),
      scoring,
    );
    check(
      "unmapped categories are marked diagnostic",
      diagnostic.length > 0 && diagnostic.every((id) => !mapped.has(id)),
      diagnostic,
    );
    check(
      "the overall score still comes from intelligence",
      intel.overallScore.value == null || applied.overallScore === Math.round(intel.overallScore.value),
      `${applied.overallScore} vs ${intel.overallScore.value}`,
    );

    // Only actions rebuilt from intelligence may quote a figure. Editor hints
    // are priced by estimatedImpactForCheck from CATEGORY_META weights — the
    // scale behind the checker's own overall score, which this merge discards —
    // so they used to show "Estimated +3-6 points" against a number those
    // weights no longer produce.
    check(
      "editor hints do not quote points the score will not honour",
      applied.summary.editorHints.every((hint) => hint.expectedImpact.maxPoints === 0),
      applied.summary.editorHints.map((hint) => hint.expectedImpact.label),
    );
    check(
      "no editor hint advertises a point figure",
      applied.summary.editorHints.every((hint) => !/\+\s*\d/.test(hint.expectedImpact.label)),
      applied.summary.editorHints.map((hint) => hint.expectedImpact.label),
    );
    check(
      "priority actions keep their intelligence-derived figures",
      applied.summary.priorityActions.every((action) => {
        const recommendation = intel.recommendations.find((item) => item.recommendationId === action.id);
        return !recommendation || action.expectedImpact.maxPoints === recommendation.expectedMechanicalDelta.max;
      }),
      applied.summary.priorityActions.map((action) => action.expectedImpact.label),
    );
  }

  // LinkedIn compat now auto-checks the visible resume URL; LLM diffs can still merge in later.
  const baseLinkedIn = Object.fromEntries(report.categories.map((c) => [c.id, c])).linkedin_compat;
  check(
    "linkedin_compat auto-detects resume URL",
    (baseLinkedIn?.checks.some((c) => c.id === "linkedin_profile_url" && c.status === "pass") ?? false) &&
      (baseLinkedIn?.checks.some((c) => c.id === "linkedin_keyword_readiness") ?? false),
  );
  const li: CheckResult[] = [
    { id: "linkedin_compatibility", category: "linkedin_compat", title: "LinkedIn Compatibility", status: "warning", engine: "llm", summary: "2 mismatches", items: [{ title: "Title", compare: { resume: "Intern", linkedin: "Engineer" }, fix: "match", status: "warning" }], faqs: [{ q: "q", a: "a" }], weight: 5 },
  ];
  const withLi = withExtraChecks(report, li);
  const liCat = withLi.categories.find((c) => c.id === "linkedin_compat")!;
  check("linkedin_compat accepts LLM merge", liCat.checks.some((c) => c.id === "linkedin_compatibility"));
  check("linkedin_compat remains active after merge", liCat.checks.length >= 2);
  check("linkedin_compat counts toward overall", withLi.categories.filter((c) => c.checks.length > 0).length === 6);

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) process.exit(1);
}
reportTests();
