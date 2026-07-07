import { structureResume, analyzeTimeline, parseDateToken, extractDateRanges } from "../src/lib/resume-structured";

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

// Yash's actual resume (from the Enhancv report) — future-dated + overlap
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

async function reportTests() {
  const report = buildRuleReport({
    resumeText: RESUME,
    file: { filename: "Yash_Varpe_Resume.pdf", sizeBytes: 144 * 1024, mime: "application/pdf" },
    now,
  });
  check("overall 0-100", report.overallScore >= 0 && report.overallScore <= 100, report.overallScore);
  const cats = Object.fromEntries(report.categories.map((c) => [c.id, c]));
  check("5 rule categories populated", report.categories.filter((c) => c.checks.length > 0).length === 5);
  check("hr_red_flags empty in rule report", cats.hr_red_flags.checks.length === 0);
  check("sections 100%", cats.sections.score === 100, cats.sections.score);
  check("date inconsistency failed (future-dated)", cats.ats_essentials.checks.find((c) => c.id === "date_link_consistency")?.status === "fail");
  check("gap flagged", cats.discrimination.checks.find((c) => c.id === "employment_gaps")?.status === "warning");
  check("orphan skills flagged", cats.seniority.checks.find((c) => c.id === "skill_evidence")?.status !== "pass");
  check("leadership pass at entry level", cats.seniority.checks.find((c) => c.id === "leadership_signals")?.status === "pass");
  check("seniority not 0%", cats.seniority.score > 0, cats.seniority.score);

  // Peer benchmarking — Yash's resume is React/Node → web_dev, entry level.
  const bench = cats.seniority.checks.find((c) => c.id === "peer_benchmark");
  check("peer_benchmark present", !!bench, bench);
  check("detects web_dev track", bench?.summary.includes("Web Development") === true, bench?.summary);
  check("reads as entry level (student)", bench?.summary.includes("Student / Entry level") === true, bench?.summary);
  check("every check has FAQs", report.categories.every((c) => c.checks.every((k) => k.faqs.length > 0)));
  check("filename check pass", cats.ats_essentials.checks.find((c) => c.id === "filename")?.status === "pass");

  // Bad filename detection
  const bad = buildRuleReport({ resumeText: RESUME, file: { filename: "resume_final_v3 (2).pdf", sizeBytes: 3 * 1024 * 1024, mime: "application/pdf" }, now });
  const badCats = Object.fromEntries(bad.categories.map((c) => [c.id, c]));
  check("bad filename flagged", badCats.ats_essentials.checks.find((c) => c.id === "filename")?.status === "warning");
  check("oversize file flagged", badCats.ats_essentials.checks.find((c) => c.id === "file_format_size")?.status === "warning");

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

  // LinkedIn compat merges into its own category (only active when provided)
  check("linkedin_compat empty in rule report", (Object.fromEntries(report.categories.map((c) => [c.id, c])).linkedin_compat?.checks.length ?? 0) === 0);
  const li: CheckResult[] = [
    { id: "linkedin_compatibility", category: "linkedin_compat", title: "LinkedIn Compatibility", status: "warning", engine: "llm", summary: "2 mismatches", items: [{ title: "Title", compare: { resume: "Intern", linkedin: "Engineer" }, fix: "match", status: "warning" }], faqs: [{ q: "q", a: "a" }], weight: 5 },
  ];
  const withLi = withExtraChecks(report, li);
  const liCat = withLi.categories.find((c) => c.id === "linkedin_compat")!;
  check("linkedin_compat populated after merge", liCat.checks.length === 1);
  check("linkedin_compat score 50% (warning)", liCat.score === 50, liCat.score);
  check("linkedin_compat now counts toward overall", withLi.categories.filter((c) => c.checks.length > 0).length === 6);

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) process.exit(1);
}
reportTests();
