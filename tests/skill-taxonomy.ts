// QA: skill vocabulary — labeled match set with precision/recall baseline.
//
// Every case lists the canonical skills the extractor SHOULD return for a
// piece of text, exhaustively. Anything else it returns is a false positive,
// anything it misses is a false negative. That makes precision and recall
// real numbers rather than a pass/fail feeling, so a future vocabulary change
// (adding aliases, swapping in an external taxonomy such as Lightcast or ESCO)
// can be judged against a baseline instead of vibes.
//
// Exhaustiveness is the contract. If the extractor legitimately finds a skill
// that is missing from `expect`, fix the label — do not widen the threshold.
import {
  canonicalSkillName,
  findKnownResumeSkills,
  impliedSkills,
  resumeSkillCategory,
  RESUME_SKILL_NAMES,
  RESUME_SKILL_TAXONOMY_VERSION,
} from "../src/lib/resume-skill-taxonomy";

type LabeledCase = {
  group: string;
  text: string;
  /** Exhaustive list of canonical skills the extractor must return. */
  expect: string[];
};

// ── 1. Alias resolution ────────────────────────────────────────────────
// The bug this vocabulary exists to fix: a job description saying "Postgres"
// against a resume saying "PostgreSQL" used to read as a missing skill.
const ALIAS_CASES: LabeledCase[] = [
  { group: "alias", text: "Managed Postgres replicas in production", expect: ["PostgreSQL"] },
  { group: "alias", text: "Schema migrations on PostgresQL", expect: ["PostgreSQL"] },
  { group: "alias", text: "Deployed to K8s clusters", expect: ["Kubernetes"] },
  { group: "alias", text: "Ran workloads on K8", expect: ["Kubernetes"] },
  { group: "alias", text: "Trained models with sklearn", expect: ["scikit-learn"] },
  { group: "alias", text: "Pipelines built on scikit learn", expect: ["scikit-learn"] },
  { group: "alias", text: "Built the frontend in ReactJS", expect: ["React"] },
  { group: "alias", text: "Migrated the app to React.js", expect: ["React"] },
  { group: "alias", text: "Server-rendered pages with NextJS", expect: ["Next.js"] },
  { group: "alias", text: "Rewrote the marketing site in Next JS", expect: ["Next.js"] },
  { group: "alias", text: "Backend written in NodeJS", expect: ["Node.js"] },
  { group: "alias", text: "APIs on Node JS", expect: ["Node.js"] },
  { group: "alias", text: "Wrote services in Golang", expect: ["Go"] },
  { group: "alias", text: "Comfortable with ECMAScript modules", expect: ["JavaScript"] },
  { group: "alias", text: "Modern ES6 syntax throughout", expect: ["JavaScript"] },
  { group: "alias", text: "Applied ML to churn prediction", expect: ["Machine Learning"] },
  { group: "alias", text: "Fine-tuned LLMs for support triage", expect: ["LLM"] },
  { group: "alias", text: "Shipped a GenAI assistant", expect: ["Generative AI"] },
  { group: "alias", text: "Built a Retrieval Augmented Generation pipeline", expect: ["RAG"] },
  { group: "alias", text: "Experience with Natural Language Processing", expect: ["NLP"] },
  { group: "alias", text: "Wrote CPP for embedded targets", expect: ["C++"] },
  { group: "alias", text: "Backend in C Sharp", expect: ["C#"] },
  { group: "alias", text: "Styled with TailwindCSS", expect: ["Tailwind"] },
  { group: "alias", text: "Components built on MUI", expect: ["Material UI"] },
  { group: "alias", text: "Semantic HTML5 markup", expect: ["HTML"] },
  { group: "alias", text: "Animations in CSS3", expect: ["CSS"] },
  { group: "alias", text: "Preprocessing with SCSS", expect: ["Sass"] },
  { group: "alias", text: "Queries against Mongo", expect: ["MongoDB"] },
  { group: "alias", text: "Search powered by Elastic Search", expect: ["Elasticsearch"] },
  { group: "alias", text: "Log pipeline on the ELK stack", expect: ["Elasticsearch"] },
  { group: "alias", text: "Provisioned Amazon Web Services accounts", expect: ["AWS"] },
  { group: "alias", text: "Workloads on Google Cloud Platform", expect: ["GCP"] },
  { group: "alias", text: "Automated releases with CICD", expect: ["CI/CD"] },
  { group: "alias", text: "Owned Continuous Integration pipelines", expect: ["CI/CD"] },
  { group: "alias", text: "Practised Test Driven Development", expect: ["TDD"] },
  { group: "alias", text: "Coverage enforced with PyTest", expect: ["Pytest"] },
  { group: "alias", text: "Wrote Automated Testing suites", expect: ["Test Automation"] },
  { group: "alias", text: "Strong DSA fundamentals", expect: ["Data Structures"] },
  { group: "alias", text: "Solid Object-Oriented Programming background", expect: ["OOP"] },
  { group: "alias", text: "Applied Object Oriented Design principles", expect: ["OOP"] },
  { group: "alias", text: "Secured endpoints with OAuth2", expect: ["OAuth"] },
  { group: "alias", text: "Sessions signed as a JSON Web Token", expect: ["JWT"] },
  { group: "alias", text: "Designed RESTful APIs", expect: ["REST APIs"] },
  { group: "alias", text: "Exposed a REST API for partners", expect: ["REST APIs"] },
  { group: "alias", text: "Split the monolith into Microservices", expect: ["Microservices"] },
  { group: "alias", text: "Consumed events from Apache Kafka", expect: ["Kafka"] },
  { group: "alias", text: "Scheduled DAGs in Apache Airflow", expect: ["Airflow"] },
  { group: "alias", text: "Distributed jobs with PySpark", expect: ["Spark"] },
  { group: "alias", text: "Dashboards in PowerBI", expect: ["Power BI"] },
  { group: "alias", text: "Models published to HuggingFace", expect: ["Hugging Face"] },
  // "ML Ops" also reports Machine Learning. That overlap is a true statement
  // about the text, not a false positive — an MLOps claim is an ML claim.
  { group: "alias", text: "Owned ML Ops tooling", expect: ["Machine Learning", "MLOps"] },
  { group: "alias", text: "Ran AB Testing on onboarding", expect: ["A/B Testing"] },
  { group: "alias", text: "Web app backed by Firestore", expect: ["Firebase"] },
  { group: "alias", text: "Wrote Shell Scripting for deploys", expect: ["Bash"] },
  { group: "alias", text: "Editor tooling for VSCode", expect: ["VS Code"] },
  { group: "alias", text: "Built with Ruby on Rails", expect: ["Ruby on Rails", "Ruby"] },
  { group: "alias", text: "Backend in RoR", expect: ["Ruby on Rails"] },
  { group: "alias", text: "Services on ASP.NET Core", expect: ["ASP.NET"] },
  { group: "alias", text: "Improved a11y across the app", expect: ["Web Accessibility"] },
  { group: "alias", text: "Met WCAG AA contrast", expect: ["Web Accessibility"] },
  { group: "alias", text: "Worked as an SRE on-call", expect: ["Site Reliability"] },
  { group: "alias", text: "Containerization with Dockerized builds", expect: ["Docker"] },
  { group: "alias", text: "Handled Cyber Security reviews", expect: ["Security"] },
  { group: "alias", text: "Time-Series forecasting for demand", expect: ["Time Series"] },
  { group: "alias", text: "Owned Data Modeling for the warehouse", expect: ["Database Design"] },
  // Found by qa:taxonomy-corpus against real resumes: both are spellings of
  // entries the vocabulary already had, so they were near-misses rather than
  // missing vocabulary. "OOPS" is near-universal on Indian campus resumes.
  { group: "alias", text: "Core subjects: DSA, OOPS, DBMS", expect: ["Data Structures", "OOP", "DBMS"] },
  { group: "alias", text: "Studied Operating System and Computer Networks", expect: ["Operating Systems", "Computer Networks"] },
];

// ── 2. Boundary true-negatives ─────────────────────────────────────────
// Short skill names are the reason substring containment is unusable. These
// must stay empty; a regression here means false skills on real resumes.
const NEGATIVE_CASES: LabeledCase[] = [
  { group: "negative", text: "we deliver strong results everywhere", expect: [] },
  { group: "negative", text: "average leverage encourage", expect: [] },
  { group: "negative", text: "tested multiple scenarios end to end", expect: [] },
  { group: "negative", text: "worked at Google on search ranking", expect: [] },
  { group: "negative", text: "excellent communication and ownership", expect: [] },
  { group: "negative", text: "a balanced and thoughtful approach", expect: [] },
  { group: "negative", text: "reduced churn through better onboarding", expect: [] },
  { group: "negative", text: "collaborated with designers and analysts", expect: [] },
  { group: "negative", text: "shipped features on a weekly cadence", expect: [] },
  { group: "negative", text: "mentored two junior teammates", expect: [] },
  { group: "negative", text: "presented findings to stakeholders", expect: [] },
  { group: "negative", text: "traversed each leaf node in the tree", expect: [] },
  { group: "negative", text: "updated my CV before applying", expect: [] },
  { group: "negative", text: "the goal was clear and measurable", expect: [] },
  { group: "negative", text: "handled escalations during peak season", expect: [] },
  // Canonical names must not leak out of longer words.
  { group: "negative", text: "Expert in JavaScript only", expect: ["JavaScript"] },
  { group: "negative", text: "Built with TypeScript throughout", expect: ["TypeScript"] },
  { group: "negative", text: "Wrote Rustic prose for the blog", expect: [] },
  { group: "negative", text: "Managed the Sparkle design system", expect: [] },
  { group: "negative", text: "Reviewed the Goland IDE settings", expect: [] },
  // A ".js" suffix names a runtime or framework, not a JavaScript skill claim.
  // Reporting JavaScript from it would be inference, not evidence (§2).
  { group: "negative", text: "Backend on Node.js with Express.js routing", expect: ["Node.js", "Express"] },
  { group: "negative", text: "Migrated the app to React.js and Vue.js", expect: ["React", "Vue"] },
];

// ── 3. Realistic resume bullets ────────────────────────────────────────
const RESUME_CASES: LabeledCase[] = [
  {
    group: "resume",
    text: "Built a React dashboard used by 2,000 students, reducing support tickets 35%",
    expect: ["React"],
  },
  {
    group: "resume",
    text: "Developed REST APIs with Node.js and PostgreSQL handling 10k requests/day",
    expect: ["Node.js", "REST APIs", "PostgreSQL"],
  },
  {
    group: "resume",
    text: "Automated CI/CD deploys with Docker, cutting release time from 2 hours to 15 minutes",
    expect: ["Docker", "CI/CD"],
  },
  {
    group: "resume",
    text: "Created a resume matcher in Python with scikit-learn ranking 500 samples",
    expect: ["Python", "scikit-learn"],
  },
  {
    group: "resume",
    text: "Shipped a task manager with Next.js, TypeScript and MongoDB featuring offline sync",
    expect: ["TypeScript", "Next.js", "MongoDB"],
  },
  {
    group: "resume",
    text: "Migrated 40 microservices from EC2 to Kubernetes with zero downtime",
    expect: ["Microservices", "Kubernetes", "EC2"],
  },
  {
    group: "resume",
    text: "Tuned Postgres indexes and Redis caching to cut p95 latency 60%",
    expect: ["PostgreSQL", "Redis"],
  },
  {
    group: "resume",
    text: "Wrote Playwright end-to-end tests raising coverage from 30% to 82%",
    expect: ["Playwright"],
  },
  {
    group: "resume",
    text: "Fine-tuned a PyTorch model on 1.2M labelled images for defect detection",
    expect: ["PyTorch"],
  },
  {
    group: "resume",
    text: "Designed Airflow DAGs moving 4TB daily into the Spark warehouse",
    expect: ["Spark", "Airflow"],
  },
  {
    group: "resume",
    text: "Led a team of four using Agile ceremonies tracked in Jira",
    expect: ["Jira", "Agile"],
  },
  {
    group: "resume",
    text: "Implemented OAuth2 and JWT session handling across three products",
    expect: ["OAuth", "JWT"],
  },
  {
    group: "resume",
    text: "Published a Chrome Extension with 12,000 weekly active users",
    expect: ["Chrome Extensions"],
  },
  {
    group: "resume",
    text: "Built a Streamlit app visualising survey data for 3 departments",
    expect: ["Streamlit"],
  },
  {
    group: "resume",
    text: "Improved Lighthouse performance from 44 to 96 through bundle splitting in Vite",
    expect: ["Vite"],
  },
  {
    group: "resume",
    text: "Deployed a Flask service to AWS Lambda behind an API Gateway",
    expect: ["Flask", "AWS", "Lambda"],
  },
  {
    group: "resume",
    text: "Wrote Terraform modules provisioning the whole staging environment",
    expect: ["Terraform"],
  },
  {
    group: "resume",
    text: "Instrumented services with Prometheus and Grafana dashboards",
    expect: ["Prometheus", "Grafana"],
  },
  {
    group: "resume",
    text: "Refactored the Android app to Jetpack Compose, cutting build time 30%",
    expect: ["Android", "Jetpack Compose"],
  },
  {
    group: "resume",
    text: "Ran A/B Testing on checkout, lifting conversion 4.2%",
    expect: ["A/B Testing"],
  },
];

// ── 4. Realistic job-description requirements ──────────────────────────
const JD_CASES: LabeledCase[] = [
  { group: "jd", text: "3+ years building production services in Go or Rust", expect: ["Go", "Rust"] },
  { group: "jd", text: "Strong experience with Postgres and Redis at scale", expect: ["PostgreSQL", "Redis"] },
  { group: "jd", text: "Hands-on with K8s, Docker and Terraform", expect: ["Docker", "Kubernetes", "Terraform"] },
  { group: "jd", text: "Familiarity with LLMs and RAG architectures", expect: ["LLM", "RAG"] },
  { group: "jd", text: "Deep TypeScript expertise and React experience", expect: ["TypeScript", "React"] },
  { group: "jd", text: "Experience designing RESTful APIs and GraphQL schemas", expect: ["REST APIs", "GraphQL"] },
  { group: "jd", text: "Comfortable with sklearn, pandas and NumPy", expect: ["scikit-learn", "pandas", "NumPy"] },
  { group: "jd", text: "Must know SQL and dimensional Data Modeling", expect: ["SQL", "Database Design"] },
  { group: "jd", text: "Owns CI/CD via GitHub Actions", expect: ["GitHub", "CI/CD", "GitHub Actions"] },
  { group: "jd", text: "Exposure to Kafka or RabbitMQ event pipelines", expect: ["Kafka", "RabbitMQ"] },
  { group: "jd", text: "Solid Data Structures and Algorithms foundation", expect: ["Data Structures", "Algorithms"] },
  { group: "jd", text: "Understanding of Distributed Systems and Concurrency", expect: ["Distributed Systems", "Concurrency"] },
  { group: "jd", text: "Build mobile apps in Flutter or React Native", expect: ["React", "React Native", "Flutter"] },
  { group: "jd", text: "Write unit tests with Jest and Cypress", expect: ["Unit Testing", "Jest", "Cypress"] },
  { group: "jd", text: "Experience with Spring Boot microservices in Java", expect: ["Java", "Spring Boot", "Spring", "Microservices"] },
  { group: "jd", text: "Nice to have: Elasticsearch, Prometheus, Grafana", expect: ["Elasticsearch", "Prometheus", "Grafana"] },
  { group: "jd", text: "Deploy on Vercel or Netlify with serverless functions", expect: ["Serverless", "Vercel", "Netlify"] },
  { group: "jd", text: "Knowledge of Web Accessibility standards required", expect: ["Web Accessibility"] },
  { group: "jd", text: "Comfortable with Linux and Bash tooling", expect: ["Bash", "Linux"] },
  { group: "jd", text: "Experience with Power BI or Tableau reporting", expect: ["Power BI", "Tableau"] },
];

// ── 5. Non-CS engineering branches ─────────────────────────────────────
// qa:taxonomy-corpus found the vocabulary recognised 2 of 10 declared skills on
// an electronics resume, because the hand-curated core is web/software-only.
// These cover the O*NET domain-tools layer and the hand-curated embedded set.
const ENGINEERING_CASES: LabeledCase[] = [
  { group: "engineering", text: "Wrote Embedded C firmware for the controller", expect: ["Embedded C"] },
  { group: "engineering", text: "RTL design in Verilog and VHDL", expect: ["Verilog", "VHDL"] },
  { group: "engineering", text: "Simulated the control loop in MATLAB and Simulink", expect: ["MATLAB", "Simulink"] },
  { group: "engineering", text: "Mechanical drawings in AutoCAD and SolidWorks", expect: ["AutoCAD", "SolidWorks"] },
  { group: "engineering", text: "Instrumentation built with LabVIEW", expect: ["LabVIEW"] },
  { group: "engineering", text: "Prototyped on Arduino with a custom PCB Design", expect: ["Arduino", "PCB Design"] },
  { group: "engineering", text: "Deployed the sensor node on a Raspberry Pi", expect: ["Raspberry Pi"] },
  { group: "engineering", text: "Implemented Socket Programming for the telemetry link", expect: ["Socket Programming"] },
  { group: "engineering", text: "Surface modelling in CATIA and Creo Parametric", expect: ["CATIA", "Creo Parametric"] },
  { group: "engineering", text: "Building information modelling in Revit and Navisworks", expect: ["Revit", "Navisworks"] },
  { group: "engineering", text: "Geospatial analysis in QGIS", expect: ["QGIS"] },
  { group: "engineering", text: "Optical design in Zemax", expect: ["Zemax"] },
  // The domain layer must not leak into ordinary prose any more than the core.
  // Real dictionary collisions, not invented prose. Each of these words is a
  // product in O*NET and ordinary English here, so the generated layer must
  // stay out of them.
  { group: "engineering", text: "the inventor of the process was our head chef", expect: [] },
  { group: "engineering", text: "we designed a maya calendar exhibit", expect: [] },
  { group: "engineering", text: "I concur that the puppet show needs a maven", expect: [] },
];

const ALL_CASES = [...ALIAS_CASES, ...NEGATIVE_CASES, ...RESUME_CASES, ...JD_CASES, ...ENGINEERING_CASES];

// ── Scoring ────────────────────────────────────────────────────────────

type GroupStats = { tp: number; fp: number; fn: number; cases: number; exact: number };

function blankStats(): GroupStats {
  return { tp: 0, fp: 0, fn: 0, cases: 0, exact: 0 };
}

function f1(tp: number, fp: number, fn: number): { precision: number; recall: number; f1: number } {
  const precision = tp + fp === 0 ? 1 : tp / (tp + fp);
  const recall = tp + fn === 0 ? 1 : tp / (tp + fn);
  const score = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  return { precision, recall, f1: score };
}

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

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

function run() {
  console.log(`\nskill taxonomy ${RESUME_SKILL_TAXONOMY_VERSION} — ${RESUME_SKILL_NAMES.length} canonical skills\n`);

  // ── Labeled match set ────────────────────────────────────────────────
  const byGroup = new Map<string, GroupStats>();
  const misses: string[] = [];

  for (const testCase of ALL_CASES) {
    const stats = byGroup.get(testCase.group) ?? blankStats();
    const predicted = new Set(findKnownResumeSkills(testCase.text));
    const expected = new Set(testCase.expect);

    const truePositives = [...predicted].filter((skill) => expected.has(skill));
    const falsePositives = [...predicted].filter((skill) => !expected.has(skill));
    const falseNegatives = [...expected].filter((skill) => !predicted.has(skill));

    stats.tp += truePositives.length;
    stats.fp += falsePositives.length;
    stats.fn += falseNegatives.length;
    stats.cases += 1;
    if (!falsePositives.length && !falseNegatives.length) stats.exact += 1;
    byGroup.set(testCase.group, stats);

    if (falsePositives.length || falseNegatives.length) {
      const parts: string[] = [];
      if (falseNegatives.length) parts.push(`missed [${falseNegatives.join(", ")}]`);
      if (falsePositives.length) parts.push(`spurious [${falsePositives.join(", ")}]`);
      misses.push(`    ${testCase.group}: "${testCase.text}"\n      ${parts.join("  ·  ")}`);
    }
  }

  console.log("  labeled match set");
  let totalTp = 0;
  let totalFp = 0;
  let totalFn = 0;
  let totalCases = 0;
  let totalExact = 0;
  for (const [group, stats] of byGroup) {
    const scores = f1(stats.tp, stats.fp, stats.fn);
    console.log(
      `    ${group.padEnd(9)} ${String(stats.exact).padStart(3)}/${String(stats.cases).padEnd(3)} exact` +
        `   P ${pct(scores.precision).padStart(6)}   R ${pct(scores.recall).padStart(6)}   F1 ${pct(scores.f1).padStart(6)}`,
    );
    totalTp += stats.tp;
    totalFp += stats.fp;
    totalFn += stats.fn;
    totalCases += stats.cases;
    totalExact += stats.exact;
  }

  const overall = f1(totalTp, totalFp, totalFn);
  console.log(
    `    ${"OVERALL".padEnd(9)} ${String(totalExact).padStart(3)}/${String(totalCases).padEnd(3)} exact` +
      `   P ${pct(overall.precision).padStart(6)}   R ${pct(overall.recall).padStart(6)}   F1 ${pct(overall.f1).padStart(6)}`,
  );
  console.log(`    ${totalTp} true positives · ${totalFp} false positives · ${totalFn} false negatives\n`);

  if (misses.length) {
    console.log("  cases needing attention");
    for (const miss of misses) console.log(miss);
    console.log("");
  }

  // The set is curated to be correct, so anything less than exact is either a
  // real extraction bug or a mislabeled case. Both need a human, not a lower bar.
  check("labeled set: no false positives", totalFp === 0, `${totalFp} spurious skills`);
  check("labeled set: no false negatives", totalFn === 0, `${totalFn} missed skills`);
  check("labeled set: every case exact", totalExact === totalCases, `${totalCases - totalExact} inexact`);

  // ── Canonicalization contract ────────────────────────────────────────
  check("alias resolves to canonical", canonicalSkillName("postgres") === "PostgreSQL");
  check("canonical resolves to itself", canonicalSkillName("PostgreSQL") === "PostgreSQL");
  check("resolution is case-insensitive", canonicalSkillName("K8S") === "Kubernetes");
  check("resolution trims whitespace", canonicalSkillName("  sklearn  ") === "scikit-learn");
  check("unknown skill resolves to null", canonicalSkillName("Underwater Basket Weaving") === null);
  check(
    "every canonical name round-trips",
    RESUME_SKILL_NAMES.every((name) => canonicalSkillName(name) === name),
    RESUME_SKILL_NAMES.filter((name) => canonicalSkillName(name) !== name),
  );
  check("canonical names are unique", new Set(RESUME_SKILL_NAMES).size === RESUME_SKILL_NAMES.length);

  // ── Category contract ────────────────────────────────────────────────
  check("category by canonical name", resumeSkillCategory("PostgreSQL") === "database");
  check("category by alias", resumeSkillCategory("Postgres") === "database");
  check("category for alias of a merged skill", resumeSkillCategory("Object-Oriented Programming") === "computer_science");
  check("unknown skill falls back to other", resumeSkillCategory("Underwater Basket Weaving") === "other");
  check(
    "every canonical name has a real category",
    RESUME_SKILL_NAMES.every((name) => resumeSkillCategory(name) !== "other"),
    RESUME_SKILL_NAMES.filter((name) => resumeSkillCategory(name) === "other"),
  );

  // ── Implication contract ─────────────────────────────────────────────
  // Implications must never leak into extraction: writing "React" is evidence
  // of React, not of JavaScript (PRODUCT_PRINCIPLES.md §2).
  check("implications are exposed", impliedSkills("React").includes("JavaScript"));
  check("implications resolve through aliases", impliedSkills("ReactJS").includes("JavaScript"));
  check(
    "implications never enter extraction",
    !findKnownResumeSkills("Built the frontend in React").includes("JavaScript"),
    findKnownResumeSkills("Built the frontend in React"),
  );
  check(
    "every implied skill is itself canonical",
    RESUME_SKILL_NAMES.every((name) => impliedSkills(name).every((implied) => canonicalSkillName(implied) === implied)),
  );

  // ── Extraction hygiene ───────────────────────────────────────────────
  check("empty text yields nothing", findKnownResumeSkills("").length === 0);
  check(
    "a skill mentioned twice appears once",
    findKnownResumeSkills("React here and React there").length === 1,
  );
  check(
    "canonical and alias in one text collapse to one",
    findKnownResumeSkills("We use Postgres; the PostgreSQL cluster is sharded").join() === "PostgreSQL",
    findKnownResumeSkills("We use Postgres; the PostgreSQL cluster is sharded"),
  );
  check(
    "results follow taxonomy order",
    findKnownResumeSkills("Docker, Python, React").join() === "Python,React,Docker",
    findKnownResumeSkills("Docker, Python, React"),
  );

  // ── how this market writes its skills ──
  //
  // A campus audit found the C language missing entirely and the stack acronyms
  // unknown, so "Built a MERN stack food delivery app" extracted nothing.
  check(
    "C Programming is a known skill",
    findKnownResumeSkills("Technical skills: C Programming, Java, Python").includes("C Programming"),
    findKnownResumeSkills("Technical skills: C Programming, Java, Python"),
  );
  check(
    "C Language resolves to the same skill",
    canonicalSkillName("C Language") === "C Programming",
    canonicalSkillName("C Language"),
  );
  // A bare "C" is deliberately unmatched. The matcher matches canonical names,
  // so naming this skill "C" reported the language from all four of these.
  for (const text of [
    "Scored a C grade in one elective.",
    "Assigned to Section C of the third year batch.",
    "Reported to C. Sharma during the internship.",
    "Achieved a CGPA of 8.6 in C.S.E.",
  ]) {
    check(
      `a bare C is not read as the language: ${text}`,
      findKnownResumeSkills(text).length === 0,
      findKnownResumeSkills(text),
    );
  }
  check(
    "MERN Stack is extracted from the acronym",
    findKnownResumeSkills("Built a MERN stack food delivery app").join() === "MERN Stack",
    findKnownResumeSkills("Built a MERN stack food delivery app"),
  );
  // The parts are implied, never claimed: naming the stack is not the same as
  // saying you named React.
  check(
    "MERN implies its parts without extracting them",
    impliedSkills("MERN Stack").join() === "MongoDB,Express,React,Node.js",
    impliedSkills("MERN Stack"),
  );
  check(
    "MEAN Stack is extracted from the acronym",
    findKnownResumeSkills("Worked on a MEAN stack project").join() === "MEAN Stack",
    findKnownResumeSkills("Worked on a MEAN stack project"),
  );

  console.log(`\n  ${pass} passed, ${fail} failed\n`);
  if (fail) process.exit(1);
}

run();
