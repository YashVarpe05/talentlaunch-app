// Labeled set for the LinkedIn About and Experience content checks.
//
// Two verb lists preceded the shared one. The About list held thirteen
// past-tense verbs and fired on none of sixteen About sections that described
// real work, because About copy is first-person prose that mixes tenses. The
// Experience list held fifteen and missed sixteen of eighteen bullets a strong
// candidate would write. The depth check counted raw characters, so 154
// characters of "passionate and hardworking … quick learner and a good team
// player" earned full marks on a check named "About has enough depth" —
// leaving filler and substance on the same 12 out of 20.
import assert from "node:assert/strict";
import { auditLinkedIn, describesWork, substantiveLength } from "../src/lib/linkedin-parse";
import { hasMetric } from "../src/lib/metric-detection";

// About sections that state work the member actually did. Present tense is the
// common case and the one the old list missed entirely.
const ABOUT_WITH_WORK = [
  "I rewrote the settlement reconciliation job in Go and cut a nightly batch from four hours to eleven minutes.",
  "I build web applications with Java and React.",
  "I maintain a Spring Boot project that a few hundred people on campus use.",
  "I led the migration of fourteen services to per-service databases.",
  "I wrote the ingestion service that now handles our nightly load.",
  "I fixed a race condition that had been paging the team every weekend.",
  "I run the campus coding club and organise its weekly contests.",
  "I refactored the checkout flow and removed a class of duplicate-charge bugs.",
  "I scaled our search index from ten thousand to two million documents.",
  "I debug production issues for a payments team of six.",
  "I ported the dashboard from Angular to React over one semester.",
  "I own the notification service end to end.",
  "I prototyped a recommendation model that the product team now ships.",
  "I benchmarked three message queues and wrote up the tradeoffs.",
  "I mentor two juniors on our backend team.",
  "I automate our release checks so nobody runs them by hand.",
  "I designed the schema behind our reporting dashboard.",
  "I have shipped three internal tools this year.",
  "I help maintain an open source parser used by a few companies.",
  "I built and deployed a chat app during my second year.",
];

// Experience bullets, which lead with a past-tense verb rather than "I".
const EXPERIENCE_WITH_WORK = [
  "Rewrote settlement reconciliation in Go, cutting a nightly batch from 4 hours to 11 minutes.",
  "Refactored the checkout flow and removed a class of duplicate-charge bugs.",
  "Fixed a race condition in the scheduler that had paged the team weekly.",
  "Migrated 14 services from a shared PostgreSQL instance to per-service databases.",
  "Scaled the search index from 10,000 to 2,000,000 documents.",
  "Wrote the ingestion service that now handles the nightly load.",
  "Debugged and resolved a memory leak in the payments worker.",
  "Ported the dashboard from Angular to React.",
  "Maintained the internal component library used by four teams.",
  "Mentored two interns through their first production deploys.",
  "Architected the notification fan-out for 200,000 daily messages.",
  "Deployed the staging environment on Kubernetes.",
  "Integrated Razorpay checkout into the booking flow.",
  "Tested and hardened the retry logic ahead of the festive peak.",
  "Benchmarked three message queues and documented the tradeoffs.",
  "Instrumented the API with tracing to find the slow endpoints.",
  "Built a React dashboard for 2,000 students.",
  "Led the migration to per-service databases.",
];

// Copy that describes a personality, or a job wanted rather than work done.
// Several reach for the same verbs, which is why intention is stripped before
// evidence is looked for.
const NO_WORK = [
  "I am a passionate and hardworking computer engineering student.",
  "I am a quick learner and a good team player.",
  "I am eager to learn new things and open to new opportunities.",
  "I have a strong interest in technology and problem solving.",
  "I am looking for a role where I can grow my skills.",
  "I am a final year student at Pune Institute of Technology.",
  "My profile reflects my dedication and my passion for excellence.",
  "I am a self-motivated individual with strong communication skills.",
  "Seeking opportunities in software development where I can contribute and grow.",
  "I am an engineering student with a keen interest in machine learning.",
  "I want to build scalable systems one day.",
  "I am a hardworking person who is always ready to take on new challenges.",
];

let failed = 0;
const check = (name: string, condition: boolean) => {
  if (condition) return;
  failed += 1;
  console.error(`  FAIL ${name}`);
};

for (const text of [...ABOUT_WITH_WORK, ...EXPERIENCE_WITH_WORK]) {
  check(`detects work in "${text}"`, describesWork(text));
}
for (const text of NO_WORK) {
  check(`finds no work in "${text}"`, !describesWork(text));
}

// Outcomes. The LinkedIn copy of the metric detector ended its percentage
// alternative with a word boundary, which cannot match unless a word character
// follows the "%", so no percentage was ever seen. Both scorers now share one
// definition in metric-detection.ts.
const WITH_OUTCOME = [
  "Reduced p99 latency by 40% across the fleet.",
  "Cut infrastructure cost by 30%.",
  "Improved conversion 12% quarter over quarter.",
  "Raised test coverage from 45% to 82%.",
  "Handled 2,400,000 transactions in the nightly batch.",
  "Served 12,000 daily active users.",
  "Saved $40,000 a year in egress.",
  "Cut the nightly batch from 4 hours to 11 minutes.",
  "Reduced build time from 12 minutes to 90 seconds.",
  "Scaled throughput from 200 to 5,000 requests per second.",
  "Supported 40 engineers with the internal dashboard.",
  "Shipped 3 features in the final sprint.",
  // Campus writing reaches for "500+" more often than "500", and puts an
  // adjective or two between the number and the noun.
  "Taught practical AI skills to 120+ underprivileged students.",
  "Onboarded 500+ users in the first month.",
  "Reviewed 40 open pull requests.",
];

const WITHOUT_OUTCOME = [
  "Worked on the company website.",
  "Learned about databases and teamwork.",
  "Was responsible for the payment module.",
  // A date range is not an outcome, which is why year pairs are excluded.
  "Software Development Intern from 2024 to 2025.",
  // At most two words sit between the number and its unit, so a long noun
  // phrase does not let an unrelated number borrow a distant unit.
  "Reviewed 40 senior engineer pull requests.",
];

const hasOutcome = (text: string) => hasMetric(text) || /\b\d+(?:,\d{3})+\+?\b/.test(text);
for (const text of WITH_OUTCOME) {
  check(`finds a measurable outcome in "${text}"`, hasOutcome(text));
}
for (const text of WITHOUT_OUTCOME) {
  check(`finds no outcome in "${text}"`, !hasOutcome(text));
}

// Depth is measured on what is left once the clichés come out, so padding an
// About to length no longer earns the mark.
const FILLER_ABOUT =
  "I am a passionate and hardworking computer engineering student seeking opportunities in software development. I am a quick learner and a good team player.";
const REAL_ABOUT =
  "I build payment systems that stay correct under load. At Razorpay I rewrote the settlement reconciliation job in Go, which cut a nightly batch from four hours to eleven minutes.";

check(
  `filler About is shortened by the depth measure (${FILLER_ABOUT.length} -> ${substantiveLength(FILLER_ABOUT)})`,
  substantiveLength(FILLER_ABOUT) < 100,
);
check(
  `a real About is left alone (${REAL_ABOUT.length} -> ${substantiveLength(REAL_ABOUT)})`,
  substantiveLength(REAL_ABOUT) === REAL_ABOUT.length,
);

// End to end. Filler and substance used to land on the same About score, and a
// bullet set full of real work earned nothing for its action language.
const profileWith = (about: string, experience: string[]) => [
  "Rahul Sharma",
  "Software Developer | Java, React",
  "Pune, Maharashtra, India",
  "About",
  about,
  "Experience",
  "Software Development Intern",
  "Techno Solutions",
  "May 2025 - July 2025",
  ...experience,
  "Education",
  "Pune Institute of Technology",
  "B.E. Computer Engineering",
  "2022 - 2026",
].join("\n");

const DEFAULT_BULLETS = ["Built the booking module in Spring Boot."];
const sectionScore = (section: string, about: string, experience = DEFAULT_BULLETS) =>
  auditLinkedIn(profileWith(about, experience), ["Java", "React", "Spring Boot"])
    .checks.filter((item) => item.section === section)
    .reduce((sum, item) => sum + item.earned, 0);

const fillerAboutScore = sectionScore("About", FILLER_ABOUT);
const realAboutScore = sectionScore(
  "About",
  "I build web applications with Java and React. I maintain a Spring Boot project that a few hundred people on campus use.",
);
check(`a real About outscores a filler one (${realAboutScore} vs ${fillerAboutScore})`, realAboutScore > fillerAboutScore);
check(`a filler About no longer earns the depth mark (About ${fillerAboutScore}/20)`, fillerAboutScore <= 8);

const strongBullets = sectionScore("Experience", REAL_ABOUT, [
  "Rewrote settlement reconciliation in Go, cutting a nightly batch from 4 hours to 11 minutes.",
  "Migrated 14 services from a shared PostgreSQL instance to per-service databases.",
]);
const weakBullets = sectionScore("Experience", REAL_ABOUT, [
  "Was responsible for the website.",
  "Learned about databases and teamwork.",
]);
check(`strong bullets outscore weak ones (${strongBullets} vs ${weakBullets})`, strongBullets > weakBullets);

// The depth evidence line has to explain the gap, or the member sees a length
// they can count themselves and a mark that disagrees with it.
const depthEvidence = auditLinkedIn(profileWith(FILLER_ABOUT, DEFAULT_BULLETS), ["Java"])
  .checks.find((item) => item.id === "about-depth")?.evidence ?? "";
check(`the depth evidence explains the shortfall (got ${JSON.stringify(depthEvidence)})`, /filler/i.test(depthEvidence));

assert.equal(failed, 0, `${failed} LinkedIn section signal case(s) failed`);
console.log(
  `LinkedIn section signals: ${ABOUT_WITH_WORK.length} About + ${EXPERIENCE_WITH_WORK.length} Experience`
  + ` + ${NO_WORK.length} filler + ${WITH_OUTCOME.length} measured + ${WITHOUT_OUTCOME.length} unmeasured passed`,
);
