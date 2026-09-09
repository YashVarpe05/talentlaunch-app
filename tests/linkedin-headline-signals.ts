// Labeled set for the LinkedIn headline filler detector.
//
// The detector it replaced anchored its phrases to the start of the headline,
// so "Passionate Coder | Tech Enthusiast | Looking for Internship" scored as a
// specific, role-focused headline. Campus headlines put the filler after the
// role at least as often as before it, so the guard here is that each phrase is
// caught wherever it sits — and that real job titles containing the same words
// are left alone.
import assert from "node:assert/strict";
import { auditLinkedIn, findHeadlineFiller, headlineRoleSegment } from "../src/lib/linkedin-parse";
import { buildLinkedInIntelligence } from "../src/lib/linkedin-intelligence";

const FILLER: { headline: string; expect: string[] }[] = [
  // Availability, trailing the role — the case the anchored version missed.
  { headline: "Aspiring Software Developer | Open to Work", expect: ["Open to Work", "Aspiring"] },
  { headline: "Full Stack Developer | Open for Opportunities", expect: ["Open for Opportunities"] },
  { headline: "Java Developer | Immediate Joiner", expect: ["Immediate Joiner"] },
  { headline: "MERN Stack Developer, available immediately", expect: ["available immediately"] },
  { headline: "Backend Developer | Actively seeking a role", expect: ["Actively seeking a role"] },
  { headline: "React Developer | Looking for internships", expect: ["Looking for internships"] },
  // Availability, leading the role — the case it already caught. Still caught.
  { headline: "Open to Work | Full Stack Developer", expect: ["Open to Work"] },
  { headline: "Seeking opportunities in data engineering", expect: ["Seeking opportunities"] },
  // Aspiration.
  { headline: "CSE Undergrad | Aspiring Data Scientist", expect: ["Aspiring", "Undergrad"] },
  { headline: "Future Software Engineer", expect: ["Future"] },
  { headline: "Budding Machine Learning Engineer", expect: ["Budding"] },
  // Self-description with nothing verifiable behind it.
  { headline: "Passionate Coder | Tech Enthusiast", expect: ["Passionate", "Enthusiast"] },
  { headline: "Hardworking and self-motivated developer", expect: ["Hardworking", "self-motivated"] },
  { headline: "Coding Ninja | Quick learner", expect: ["Quick learner", "Ninja"] },
  // Student identity, which belongs in the education section.
  { headline: "Student at Pune Institute of Technology", expect: ["Student"] },
  { headline: "B.Tech CSE | Fresher | Java Developer", expect: ["Fresher"] },
  { headline: "Final Year Student | Web Developer", expect: ["Final Year", "Student"] },
  { headline: "Recent Graduate | MERN Stack", expect: ["Graduate"] },
];

// Headlines a recruiter would consider well formed. Several contain words the
// detector looks for ("graduate", "intern") as part of an actual job title, so
// these are the precision guard, not just filler.
const CLEAN = [
  "Backend Engineer building payment infrastructure | Go, PostgreSQL, Kubernetes",
  "Graduate Software Engineer at Thoughtworks",
  "Graduate Trainee, Analytics at HSBC",
  "Graduate Research Assistant, Distributed Systems",
  "Software Developer | Java, Spring Boot, React",
  "Data Analyst | SQL, Python, Tableau",
  "Product Manager, Payments at PhonePe",
  "SDE Intern at Amazon | Distributed Systems",
  "Frontend Developer specialising in React and accessibility",
  "Machine Learning Engineer working on speech recognition",
];

let failed = 0;
const check = (name: string, condition: boolean) => {
  if (condition) return;
  failed += 1;
  console.error(`  FAIL ${name}`);
};

for (const { headline, expect } of FILLER) {
  const found = findHeadlineFiller(headline);
  check(`flags filler in "${headline}" (found ${JSON.stringify(found)})`, found.length > 0);
  for (const phrase of expect) {
    check(
      `"${headline}" reports "${phrase}" (found ${JSON.stringify(found)})`,
      found.some((item) => item.toLowerCase() === phrase.toLowerCase()),
    );
  }
}

for (const headline of CLEAN) {
  const found = findHeadlineFiller(headline);
  check(`leaves "${headline}" alone (found ${JSON.stringify(found)})`, found.length === 0);
}

// The phrases the detector finds have to reach the user. The coach report shows
// the evidence line of every failing check, so a headline that fails on filler
// must name the filler rather than echo the headline back.
const profileWithFiller = [
  "Rahul Sharma",
  "Aspiring Software Developer | Open to Work",
  "Pune, Maharashtra, India",
  "About",
  "I am a computer engineering student looking for a role in software development.",
  "Experience",
  "Web Development Intern",
  "Techno Solutions",
  "May 2025 - July 2025",
  "Worked on the company website using React.",
  "Education",
  "Pune Institute of Technology",
  "B.E. Computer Engineering",
  "2022 - 2026",
].join("\n");

const specific = auditLinkedIn(profileWithFiller, ["React"]).checks.find((item) => item.id === "headline-specific");
check("headline-specific fails on a filler headline", specific?.passed === false);
check("its evidence names the filler phrase", /open to work/i.test(specific?.evidence ?? ""));
check("its fix detail names the filler phrase", /open to work/i.test(specific?.detail ?? ""));

// The coach report is what the member actually reads. Its headline step must
// carry the phrases through to the action line, not fall back to "replace
// generic availability wording" once the audit already knows the words.
const coachHeadlineStep = buildLinkedInIntelligence({
  profileText: profileWithFiller,
  source: "manual",
}).coach?.steps.find((step) => step.id === "headline");

check("the coach report has a headline step", Boolean(coachHeadlineStep));
check(
  `the coach action names the filler (got ${JSON.stringify(coachHeadlineStep?.action)})`,
  /open to work/i.test(coachHeadlineStep?.action ?? ""),
);

// The suggested headline is derived from the role the member already states.
// Taking the first "|" segment verbatim recommended "Open to Work | Java ·
// React" to someone whose headline was "Open to Work | Full Stack Developer",
// keeping the filler and dropping the role.
const ROLE_SEGMENT: { headline: string; expect: string }[] = [
  { headline: "Aspiring Software Developer | Open to Work", expect: "Software Developer" },
  { headline: "Open to Work | Full Stack Developer", expect: "Full Stack Developer" },
  { headline: "B.Tech CSE | Fresher | Java Developer", expect: "Java Developer" },
  // The role can sit behind a stranded preposition once the filler goes.
  { headline: "Final Year Student | Seeking Opportunities in Software Development", expect: "Software Development" },
  // A branch abbreviation comes first but is not a role; the real title is next.
  { headline: "CSE Undergrad | Aspiring Data Scientist | Immediate Joiner", expect: "Data Scientist" },
  // "Student at <college>" leaves a school, not a role, so it yields nothing and
  // the caller falls back to the resume's job title.
  { headline: "Student at Pune Institute of Technology", expect: "" },
  // Clean headlines pass through untouched.
  { headline: "Backend Engineer building payment infrastructure | Go, PostgreSQL", expect: "Backend Engineer building payment infrastructure" },
  { headline: "Graduate Software Engineer at Thoughtworks", expect: "Graduate Software Engineer at Thoughtworks" },
];

for (const { headline, expect } of ROLE_SEGMENT) {
  const actual = headlineRoleSegment(headline);
  check(`"${headline}" resolves to ${JSON.stringify(expect)} (got ${JSON.stringify(actual)})`, actual === expect);
}

// Whatever the derivation returns is what the member is told to publish, so it
// must never itself contain filler.
for (const { headline } of [...FILLER, ...ROLE_SEGMENT.map((item) => ({ headline: item.headline }))]) {
  const derived = headlineRoleSegment(headline);
  check(
    `the headline derived from "${headline}" is filler-free (got ${JSON.stringify(derived)})`,
    findHeadlineFiller(derived).length === 0,
  );
}

assert.equal(failed, 0, `${failed} LinkedIn headline signal case(s) failed`);
console.log(
  `LinkedIn headline signals: ${FILLER.length} filler + ${CLEAN.length} clean + ${ROLE_SEGMENT.length} role-derivation cases passed`,
);
