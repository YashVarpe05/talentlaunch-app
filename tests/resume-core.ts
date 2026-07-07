// QA: section parser + Jobscan-grade score report (deterministic mock path)
import { parseResume, hasSection } from "../src/lib/resume-parse";
import { matchResume } from "../src/lib/ai";
import { analyzeProjectGap } from "../src/lib/project-gap";
import { parseLinkedIn, auditLinkedIn } from "../src/lib/linkedin-parse";
import { textHasSkill, countSkill } from "../src/lib/skill-match";

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean, extra?: unknown) {
  if (ok) {
    pass++;
    console.log(`  ok   ${name}`);
  } else {
    fail++;
    console.log(`  FAIL ${name}`, extra ?? "");
  }
}

const GOOD_RESUME = `# Aditya Bhagat
adityabhagat007@gmail.com | +91 98765 43210 | linkedin.com/in/aditya-bhagat | github.com/adityab

## Summary
Final-year CS student focused on full-stack web development with React and Node.js.

## Experience
**Web Developer Intern — Acme Labs** (Jan 2025 – Jun 2025)
- Built a React dashboard used by 2,000 students, reducing support tickets 35%
- Developed REST APIs with Node.js and PostgreSQL handling 10k requests/day
- Automated CI/CD deploys with Docker, cutting release time from 2 hours to 15 minutes

## Projects
- Created a resume-matcher tool in Python with scikit-learn that ranks resumes against job descriptions (78% accuracy on a 500-sample test set)
- Shipped a task manager with Next.js, TypeScript and MongoDB featuring drag-and-drop boards, offline sync and role-based access for teams of up to 25 members

## Skills
Python, JavaScript, TypeScript, React, Next.js, Node.js, SQL, PostgreSQL, MongoDB, Docker, Git, CI/CD

## Certifications
AWS Cloud Practitioner (2025) · Meta Front-End Developer Professional Certificate (2024)

## Education
B.Tech Computer Science, Pune University — 2022 – 2026 (CGPA 8.4)
Relevant coursework: Data Structures, Algorithms, Database Systems, Operating Systems, Computer Networks
`;

const BAD_RESUME = `aditya bhagat
i am a hardworking student and my goal is to get a good job in software.
i know java and python and i have done many things in college.
worked on college project. responsible for coding.`;

const JD = `Frontend Engineer (React)
We're hiring a frontend engineer with 1+ years experience. Must know React, TypeScript,
Next.js and CSS. Experience with Node.js, REST APIs, Docker and PostgreSQL is a plus.
React is central to our stack — React, React, React. Kubernetes nice to have.`;

async function main() {
  console.log("— parseResume (good resume) —");
  const p = parseResume(GOOD_RESUME);
  check("email extracted", p.contact.email === "adityabhagat007@gmail.com", p.contact.email);
  check("phone extracted", !!p.contact.phone, p.contact.phone);
  check("linkedin extracted", p.contact.linkedin === "linkedin.com/in/aditya-bhagat");
  check("github extracted", p.contact.github === "github.com/adityab");
  check("experience section", hasSection(p, "experience"));
  check("education section", hasSection(p, "education"));
  check("skills section", hasSection(p, "skills"));
  check("projects section", hasSection(p, "projects"));
  check("summary section", hasSection(p, "summary"));
  check("bullets found", p.bullets.length === 5, p.bullets.length);
  check("quantified bullets", p.quantifiedBullets >= 4, p.quantifiedBullets);
  check("action-verb bullets", p.actionVerbBullets === 5, p.actionVerbBullets);
  check("dates detected", p.hasDates);

  console.log("— parseResume (bad resume) —");
  const b = parseResume(BAD_RESUME);
  check("no email", !b.contact.email);
  check("no sections", !hasSection(b, "experience") && !hasSection(b, "skills"));
  check("no bullets", b.bullets.length === 0);

  console.log("— matchResume report (good) —");
  const r = await matchResume({ resumeText: GOOD_RESUME, jdText: JD });
  check("score 0-100", r.total_score > 0 && r.total_score <= 100, r.total_score);
  check("ats_checks present", Array.isArray(r.ats_checks) && r.ats_checks.length >= 10, r.ats_checks?.length);
  const failed = (r.ats_checks ?? []).filter((c) => !c.passed).map((c) => c.id);
  check("good resume passes all checks", failed.length === 0, failed);
  check("keyword_rows present", Array.isArray(r.keyword_rows) && r.keyword_rows.length > 0);
  const react = r.keyword_rows!.find((k) => k.keyword === "React");
  check("React jd_count counts repeats", (react?.jd_count ?? 0) >= 4, react);
  check("React resume_count > 0", (react?.resume_count ?? 0) >= 1, react);
  const k8s = r.keyword_rows!.find((k) => k.keyword === "Kubernetes");
  check("Kubernetes missing in resume", k8s?.resume_count === 0, k8s);
  check("missing-first sort", r.keyword_rows![0].resume_count === 0, r.keyword_rows![0]);
  check("ats_issues empty ⇔ is_ats_friendly", r.is_ats_friendly === (r.ats_issues.length === 0));

  console.log("— matchResume report (bad) —");
  const rb = await matchResume({ resumeText: BAD_RESUME, jdText: JD });
  const failedBad = (rb.ats_checks ?? []).filter((c) => !c.passed).map((c) => c.id);
  check("bad resume fails readable", failedBad.includes("readable"), failedBad);
  check("bad resume fails email/phone", failedBad.includes("email") && failedBad.includes("phone"));
  check("bad resume fails sections", failedBad.includes("sections") && failedBad.includes("skills-section"));
  check("bad resume fails bullets", failedBad.includes("bullets"));
  check("bad resume not ats_friendly", rb.is_ats_friendly === false);
  check("bad scores lower", rb.total_score < r.total_score, `${rb.total_score} vs ${r.total_score}`);

  // Pronoun check must not trip on "i.e." but must trip on real first person.
  const IE = GOOD_RESUME.replace("reducing support tickets 35%", "i.e. reducing support tickets 35%");
  const rIE = await matchResume({ resumeText: IE, jdText: JD });
  check("'i.e.' does not trip pronoun check", rIE.ats_checks!.find((c) => c.id === "pronouns")!.passed);
  const ME = GOOD_RESUME.replace("- Built a React dashboard", "- I built my React dashboard");
  const rME = await matchResume({ resumeText: ME, jdText: JD });
  check("'I / my' trips pronoun check", !rME.ats_checks!.find((c) => c.id === "pronouns")!.passed);

  console.log("— analyzeProjectGap —");
  // Good resume: projects mention Python/scikit-learn/Next.js/TypeScript/MongoDB
  // but NOT Kubernetes/Docker/React — JD skills missing from projects → gap.
  const gap = analyzeProjectGap({
    resumeText: GOOD_RESUME,
    jdSkills: ["React", "TypeScript", "Kubernetes", "Docker"],
    category: "web_dev",
  });
  check("gap detected", gap !== null);
  check("has projects section", gap?.has_projects_section === true);
  check("React in gap (not in projects section)", gap?.gap_skills.includes("React") === true, gap?.gap_skills);
  check("TypeScript NOT in gap (in projects)", gap?.gap_skills.includes("TypeScript") === false, gap?.gap_skills);
  check("≤2 templates suggested", (gap?.templates.length ?? 0) > 0 && (gap?.templates.length ?? 9) <= 2);
  check(
    "every template covers ≥1 gap skill",
    gap?.templates.every((t) => t.covers.length >= 1) === true,
    gap?.templates.map((t) => ({ id: t.id, covers: t.covers })),
  );
  check(
    "templates ship no file contents",
    gap?.templates.every((t) => !("files" in t)) === true,
  );

  // No Projects section at all → gap card with templates anyway.
  const noProj = analyzeProjectGap({
    resumeText: BAD_RESUME,
    jdSkills: ["React", "TypeScript"],
    category: "web_dev",
  });
  check("no-projects resume flagged", noProj?.has_projects_section === false);
  check("no-projects still gets templates", (noProj?.templates.length ?? 0) > 0);

  // Projects fully covering the JD → no card.
  const covered = analyzeProjectGap({
    resumeText: GOOD_RESUME,
    jdSkills: ["Python", "TypeScript", "MongoDB"],
    category: "web_dev",
  });
  check("full coverage → null (no card)", covered === null, covered?.gap_skills);

  console.log("— skill-match (word boundaries) —");
  check("'R' not inside random words", !textHasSkill("we deliver strong results everywhere", "R"));
  check("'R' matches standalone", textHasSkill("Proficient in R, Python and SQL", "R"));
  check("'RAG' not inside 'average'", !textHasSkill("average leverage encourage", "RAG"));
  check("'iOS' not inside 'scenarios'", !textHasSkill("tested multiple scenarios", "iOS"));
  check("'Java' not inside 'JavaScript'", !textHasSkill("Expert in JavaScript only", "Java"));
  check("'Java' matches standalone", textHasSkill("Java, Spring Boot developer", "Java"));
  check("'Vue' matches 'Vue.js'", textHasSkill("Built SPAs with Vue.js", "Vue"));
  check("'C++' matches with punctuation", textHasSkill("Knows C++, C# and Go.", "C++"));
  check("'C++' not inside 'C++17'? (glued digit)", !textHasSkill("uses C++17 features", "C++"));
  check("'Go' not inside 'Google'", !textHasSkill("worked at Google on search", "Go"));
  check("'Excel' not inside 'excellent'", !textHasSkill("excellent communication", "Excel"));
  check("countSkill counts repeats", countSkill("React and React and more React", "React") === 3);
  check("'(React)' parenthesized matches", textHasSkill("Frontend (React) role", "React"));

  console.log("— parseLinkedIn / auditLinkedIn —");
  // Mirrors LinkedIn's "Save to PDF" export layout (sidebar then main column).
  const LI_GOOD = `Contact
adityabhagat007@gmail.com
www.linkedin.com/in/aditya-bhagat
(LinkedIn)
Top Skills
React
TypeScript
Node.js
Aditya Bhagat
Frontend Engineer | React, TypeScript, Next.js | Building intuitive UIs
Pune, Maharashtra, India
Summary
Final-year B.Tech CS student passionate about building performant web apps with React and TypeScript. Built a campus event platform used by 2,000 students. Looking to grow as a frontend engineer at a product company.
Experience
Acme Labs
Web Developer Intern
January 2025 - June 2025 (6 months)
Built a React dashboard used by 2,000 students. Developed REST APIs with Node.js and PostgreSQL. Automated deploys with Docker.
Education
Pune University
B.Tech, Computer Science · (2022 - 2026)`;

  const LI_BAD = `Contact
www.linkedin.com/in/aditya-bhagat-1a2b3c4d5e
Aditya Bhagat
Student at Pune University
Pune
Education
Pune University`;

  const pGood = parseLinkedIn(LI_GOOD);
  check("LI name", pGood.name === "Aditya Bhagat", pGood.name);
  check("LI headline", pGood.headline?.startsWith("Frontend Engineer") === true, pGood.headline);
  check("LI custom URL", pGood.hasCustomUrl === true, pGood.profileSlug);
  check("LI top skills", pGood.topSkills.length === 3, pGood.topSkills);
  check("LI summary extracted", pGood.summary.includes("campus event platform"));
  check("LI experience counted", pGood.experienceCount >= 1, pGood.experienceCount);
  check("LI education", pGood.hasEducation === true);

  const pBad = parseLinkedIn(LI_BAD);
  check("LI bad: auto-generated URL flagged", pBad.hasCustomUrl === false, pBad.profileSlug);
  check("LI bad: no summary", pBad.summary === "");

  const JD_SKILLS = ["React", "TypeScript", "Next.js", "Node.js", "CSS"];
  const aGood = auditLinkedIn(LI_GOOD, JD_SKILLS);
  const aBad = auditLinkedIn(LI_BAD, JD_SKILLS);
  check("LI good score high", aGood.score >= 70, aGood.score);
  check("LI bad score low", aBad.score <= 35, aBad.score);
  check("LI good > bad", aGood.score > aBad.score, `${aGood.score} vs ${aBad.score}`);
  check("LI breakdown sums ≤ 100", aGood.breakdown.reduce((s, b) => s + b.max, 0) === 100);
  check(
    "LI bad fails headline-keywords",
    aBad.checks.find((c) => c.id === "headline-keywords")?.passed === false,
  );
  check(
    "LI bad fails headline-specific ('Student at…')",
    aBad.checks.find((c) => c.id === "headline-specific")?.passed === false,
  );
  check("LI good passes about", aGood.checks.find((c) => c.id === "about")?.passed === true);
  check("LI checks have fix details when failed", aBad.checks.filter((c) => !c.passed).every((c) => !!c.detail));

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail > 0) process.exit(1);
}

main();
