// Offline probe: run the deterministic LinkedIn audit over a strong profile and
// print every check that did not earn full marks. The resume scorer carried
// detectors that never fired on good input; this asks the same question of the
// LinkedIn scorer without needing a database or a real account.
import { auditLinkedIn, parseLinkedIn } from "../src/lib/linkedin-parse";
import { buildLinkedInGuidedCaptureText, EMPTY_LINKEDIN_GUIDED_CAPTURE as EMPTY } from "../src/lib/linkedin-guided-capture";

const strongProfile = buildLinkedInGuidedCaptureText({
  profileHeader: [
    "Ananya Krishnan",
    "Backend Engineer building payment infrastructure | Go, PostgreSQL, Kubernetes",
    "Bengaluru, Karnataka, India",
  ].join("\n"),
  about: [
    "I build payment systems that stay correct under load.",
    "At Razorpay I rewrote the settlement reconciliation job in Go, which cut a nightly batch from four hours to eleven minutes and removed a class of duplicate-payout bugs.",
    "Before that I automated our PostgreSQL failover drills so the on-call rotation could practise them weekly instead of quarterly.",
    "I care most about systems where a wrong answer costs someone real money.",
    "Currently going deeper on distributed transactions and idempotency design.",
  ].join(" "),
  experience: [
    "Backend Engineer",
    "Razorpay",
    "July 2024 - Present",
    "Rewrote settlement reconciliation in Go, reducing a nightly batch from 4 hours to 11 minutes across 2,400,000 transactions.",
    "Designed an idempotency layer that eliminated duplicate payouts, which had affected roughly 300 merchants per quarter.",
    "Led the migration of 14 services from a shared PostgreSQL instance to per-service databases with zero downtime.",
    "",
    "Software Engineering Intern",
    "Zerodha",
    "January 2024 - June 2024",
    "Built an internal Kubernetes dashboard used by 40 engineers to inspect pod health without kubectl access.",
    "Automated PostgreSQL failover drills, increasing drill frequency from quarterly to weekly.",
  ].join("\n"),
  education: [
    "National Institute of Technology Karnataka",
    "B.Tech, Computer Science and Engineering",
    "2020 - 2024",
  ].join("\n"),
  skills: ["Go", "PostgreSQL", "Kubernetes", "Docker", "gRPC", "Redis", "Python"].join("\n"),
  projects: [
    "ledger-go - a double-entry accounting library in Go with property-based tests, 400 GitHub stars.",
  ].join("\n"),
  certifications: ["Certified Kubernetes Application Developer (CKAD), 2025"].join("\n"),
  recommendations: [
    "Ananya rebuilt our reconciliation pipeline and it has not paged us since. - Staff Engineer, Razorpay",
  ].join("\n"),
});

const profileText = `${strongProfile}\n\nContact\nlinkedin.com/in/ananya-krishnan\n`;

// Skills a Base Resume or GitHub scan would independently corroborate.
const evidenceSkills = ["Go", "PostgreSQL", "Kubernetes", "Docker", "gRPC", "Redis", "Python"];

const parsed = parseLinkedIn(profileText);
console.log("── parse ──");
console.log("name:            ", JSON.stringify(parsed.name));
console.log("headline:        ", JSON.stringify(parsed.headline));
console.log("summary chars:   ", parsed.summary.length);
console.log("experience chars:", parsed.experienceText.length);
console.log("experienceCount: ", parsed.experienceCount);
console.log("skills:          ", parsed.skills.length, JSON.stringify(parsed.skills.slice(0, 8)));
console.log("hasEducation:    ", parsed.hasEducation);
console.log("certifications:  ", parsed.certificationsCount);
console.log("hasProjects:     ", parsed.hasProjects);
console.log("hasCustomUrl:    ", parsed.hasCustomUrl);

const audit = auditLinkedIn(profileText, evidenceSkills);
console.log("\n── score ──");
console.log("overall:", audit.score, "/ 100");
for (const row of audit.breakdown) console.log(`  ${row.section.padEnd(14)} ${row.score}/${row.max}`);

const lost = audit.checks.filter((check) => check.earned < check.max);
console.log(`\n── ${lost.length} check(s) below full marks ──`);
for (const check of lost) {
  console.log(`  [${check.earned}/${check.max}] ${check.id}: ${check.label}`);
  console.log(`        evidence: ${check.evidence}`);
}

// ── Discrimination ladder ────────────────────────────────────────────
// A checklist that hands a perfect score to a strong profile is only useful if
// it also separates the tiers below it. These are the profiles the product
// actually sees: a bare fresher page, a typical campus profile, and a decent
// one that still has gaps.
const ladder: { tier: string; text: string; evidence: string[] }[] = [
  {
    tier: "bare fresher",
    evidence: ["Java", "Python"],
    text: buildLinkedInGuidedCaptureText({
      ...EMPTY,
      profileHeader: ["Rahul Sharma", "Student at Pune Institute of Technology", "Pune, Maharashtra, India"].join("\n"),
      education: ["Pune Institute of Technology", "B.E. Computer Engineering", "2022 - 2026"].join("\n"),
      skills: ["Java", "Python", "C++"].join("\n"),
    }) + "\n\nContact\nlinkedin.com/in/rahul-sharma-8a41b2947\n",
  },
  {
    tier: "typical campus",
    evidence: ["Java", "Python", "React", "MySQL"],
    text: buildLinkedInGuidedCaptureText({
      ...EMPTY,
      profileHeader: ["Rahul Sharma", "Aspiring Software Developer | Open to Work", "Pune, Maharashtra, India"].join("\n"),
      about: "I am a passionate and hardworking computer engineering student seeking opportunities in software development. I am a quick learner and a good team player.",
      experience: ["Web Development Intern", "Techno Solutions", "May 2025 - July 2025", "Worked on the company website using React.", "Learned about MySQL databases."].join("\n"),
      education: ["Pune Institute of Technology", "B.E. Computer Engineering", "2022 - 2026"].join("\n"),
      skills: ["Java", "Python", "React", "MySQL", "HTML", "CSS"].join("\n"),
    }) + "\n\nContact\nlinkedin.com/in/rahul-sharma-8a41b2947\n",
  },
  {
    tier: "decent with gaps",
    evidence: ["Java", "Spring Boot", "React", "MySQL", "Docker"],
    text: buildLinkedInGuidedCaptureText({
      ...EMPTY,
      profileHeader: ["Rahul Sharma", "Software Developer | Java, Spring Boot, React", "Pune, Maharashtra, India"].join("\n"),
      about: "I build web applications with Java and React. During my internship I developed a booking module that handled 500 bookings a day, and I maintain a Spring Boot side project that friends on campus actually use. I am currently learning Docker and system design.",
      experience: ["Software Development Intern", "Techno Solutions", "May 2025 - July 2025", "Developed a booking module in Spring Boot that processed 500 bookings per day.", "Reduced page load time on the customer dashboard from 4 seconds to 1 second."].join("\n"),
      education: ["Pune Institute of Technology", "B.E. Computer Engineering", "2022 - 2026"].join("\n"),
      skills: ["Java", "Spring Boot", "React", "MySQL", "Docker"].join("\n"),
    }) + "\n\nContact\nlinkedin.com/in/rahul-sharma-dev\n",
  },
];

console.log("\n\n── discrimination ladder ──");
for (const rung of ladder) {
  const result = auditLinkedIn(rung.text, rung.evidence);
  const sections = result.breakdown.map((row) => `${row.section} ${row.score}/${row.max}`).join("  ");
  console.log(`\n${rung.tier.padEnd(18)} ${String(result.score).padStart(3)}/100`);
  console.log(`  ${sections}`);
}
console.log(`\nstrong             100/100`);
