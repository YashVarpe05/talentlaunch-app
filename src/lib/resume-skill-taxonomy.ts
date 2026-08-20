import { textHasSkill } from "./skill-match";

// ─────────────────────────────────────────────────────────────────────
// Resume skill vocabulary.
//
// Every skill has ONE canonical name and a set of surface forms people
// actually write. Without the aliases, a job description asking for
// "Postgres" against a resume saying "PostgreSQL" produces a false
// "missing skill" — a wrong recommendation the user can see is wrong,
// which is the fastest way to lose their trust in every other finding.
//
// Extraction returns canonical names only, so downstream set math
// (resume skills ∩ job skills) compares like with like.
//
// Alias curation rule: a surface form earns its place only when it is
// unambiguous in a resume or job description. Precision beats recall
// here — inventing a skill the candidate never claimed violates
// "Evidence Before Claims" (PRODUCT_PRINCIPLES.md §2), while missing one
// only costs a suggestion. Forms deliberately rejected for ambiguity:
//   "CV"  → curriculum vitae, not computer vision
//   "TF"  → TensorFlow or Terraform
//   "TS"  → TypeScript or "top secret" clearance
//   "OS"  → operating systems or the common English word
//   "DL"  → deep learning or download
//   "RL"  → reinforcement learning or too rare to justify
//   "Node" bare → "leaf node", "node_modules"
// ─────────────────────────────────────────────────────────────────────

export const RESUME_SKILL_TAXONOMY_VERSION = "2026.08.1";

export type ResumeSkillCategory =
  | "language"
  | "frontend"
  | "backend"
  | "mobile"
  | "database"
  | "cloud_devops"
  | "data_ai"
  | "computer_science"
  | "testing_quality"
  | "tools_practices"
  | "other";

type SkillDefinition = {
  /** Canonical display name. The only form extraction ever returns. */
  name: string;
  /** Other spellings that mean the same skill. */
  aliases?: readonly string[];
  /**
   * Skills this one strongly suggests. NOT returned by extraction —
   * "they wrote React" is evidence of React, not of JavaScript. Exposed
   * separately so gap analysis can rank a missing skill as low-risk
   * without ever claiming the candidate has it.
   */
  implies?: readonly string[];
};

type SkillGroup = { category: ResumeSkillCategory; skills: readonly SkillDefinition[] };

const GROUPS: readonly SkillGroup[] = [
  {
    category: "language",
    skills: [
      { name: "Python", aliases: ["Python3", "Python 3"] },
      // No "JS" alias: "." is a valid boundary (so "Vue" can match "Vue.js"),
      // which makes bare "JS" match the suffix of React.js, Node.js, Next.js
      // and report JavaScript from a filename rather than a skill claim.
      { name: "JavaScript", aliases: ["ECMAScript", "ES6"] },
      { name: "TypeScript" },
      { name: "Java" },
      { name: "C++", aliases: ["CPP"] },
      { name: "C#", aliases: ["C Sharp", "CSharp"] },
      { name: "Go", aliases: ["Golang"] },
      { name: "Rust" },
      { name: "Kotlin" },
      { name: "Swift" },
      { name: "PHP" },
      { name: "Ruby" },
      { name: "Scala" },
      { name: "R" },
      { name: "MATLAB" },
      { name: "Dart" },
      { name: "Bash", aliases: ["Shell Scripting", "Shell Script"] },
    ],
  },
  {
    category: "frontend",
    skills: [
      { name: "React", aliases: ["ReactJS", "React.js"], implies: ["JavaScript"] },
      { name: "Next.js", aliases: ["NextJS", "Next JS"], implies: ["React"] },
      { name: "Angular", aliases: ["AngularJS", "Angular.js"], implies: ["TypeScript"] },
      { name: "Vue", aliases: ["VueJS", "Vue.js"], implies: ["JavaScript"] },
      { name: "Nuxt", aliases: ["NuxtJS", "Nuxt.js"], implies: ["Vue"] },
      { name: "Svelte", aliases: ["SvelteKit"], implies: ["JavaScript"] },
      { name: "Redux" },
      { name: "Zustand" },
      { name: "HTML", aliases: ["HTML5"] },
      { name: "CSS", aliases: ["CSS3"] },
      { name: "Sass", aliases: ["SCSS"] },
      { name: "Tailwind", aliases: ["Tailwind CSS", "TailwindCSS"] },
      { name: "Bootstrap" },
      { name: "Material UI", aliases: ["MUI", "MaterialUI", "Material-UI"] },
      { name: "jQuery" },
      { name: "Vite" },
      { name: "Webpack" },
      { name: "Responsive Design", aliases: ["Responsive Web Design"] },
      { name: "Web Accessibility", aliases: ["a11y", "WCAG", "Accessibility"] },
      { name: "Figma" },
    ],
  },
  {
    category: "backend",
    skills: [
      { name: "Node.js", aliases: ["NodeJS", "Node JS"], implies: ["JavaScript"] },
      { name: "Express", aliases: ["Express.js", "ExpressJS"], implies: ["Node.js"] },
      { name: "NestJS", aliases: ["Nest.js"], implies: ["Node.js"] },
      { name: "FastAPI", aliases: ["Fast API"], implies: ["Python"] },
      { name: "Flask", implies: ["Python"] },
      { name: "Django", implies: ["Python"] },
      { name: "Spring Boot", aliases: ["SpringBoot"], implies: ["Java"] },
      { name: "Spring", implies: ["Java"] },
      { name: "Laravel", implies: ["PHP"] },
      { name: "Ruby on Rails", aliases: ["Rails", "RoR"], implies: ["Ruby"] },
      { name: ".NET", aliases: ["dotnet", ".NET Core", "DotNet"] },
      { name: "ASP.NET", aliases: ["ASP.NET Core"] },
      { name: "Hibernate" },
      { name: "REST APIs", aliases: ["REST", "RESTful", "REST API", "RESTful APIs", "RESTful API"] },
      { name: "GraphQL" },
      { name: "gRPC" },
      { name: "WebSockets", aliases: ["WebSocket", "Web Sockets"] },
      { name: "Microservices", aliases: ["Microservice", "Micro-services", "Micro Services"] },
      { name: "OAuth", aliases: ["OAuth2", "OAuth 2.0", "OAuth 2"] },
      { name: "JWT", aliases: ["JSON Web Token", "JSON Web Tokens"] },
      { name: "API Design" },
      { name: "System Design" },
      { name: "Message Queues", aliases: ["Message Queue", "Messaging Queue"] },
      { name: "Kafka", aliases: ["Apache Kafka"] },
      { name: "RabbitMQ", aliases: ["Rabbit MQ"] },
    ],
  },
  {
    category: "mobile",
    skills: [
      { name: "React Native", implies: ["React"] },
      { name: "Flutter", implies: ["Dart"] },
      { name: "Android" },
      { name: "iOS" },
      { name: "SwiftUI", aliases: ["Swift UI"], implies: ["Swift"] },
      { name: "Jetpack Compose", implies: ["Kotlin"] },
    ],
  },
  {
    category: "database",
    skills: [
      { name: "SQL" },
      { name: "PostgreSQL", aliases: ["Postgres", "PostgresQL", "Postgre SQL"], implies: ["SQL"] },
      { name: "MySQL", aliases: ["My SQL"], implies: ["SQL"] },
      { name: "MongoDB", aliases: ["Mongo", "Mongo DB"], implies: ["NoSQL"] },
      { name: "Redis" },
      { name: "SQLite", aliases: ["SQL Lite"], implies: ["SQL"] },
      { name: "DynamoDB", aliases: ["Dynamo DB"], implies: ["NoSQL"] },
      { name: "Cassandra", aliases: ["Apache Cassandra"], implies: ["NoSQL"] },
      { name: "Elasticsearch", aliases: ["Elastic Search", "ELK", "ELK Stack"] },
      { name: "Firebase", aliases: ["Firestore"] },
      { name: "Supabase" },
      { name: "Oracle" },
      { name: "NoSQL", aliases: ["No SQL"] },
      { name: "Database Design", aliases: ["Schema Design", "Data Modeling", "Data Modelling"] },
    ],
  },
  {
    category: "cloud_devops",
    skills: [
      { name: "AWS", aliases: ["Amazon Web Services"] },
      { name: "Azure", aliases: ["Microsoft Azure"] },
      // One entry, not two — "GCP" and "Google Cloud" are the same skill, and
      // splitting them broke set math: a resume saying "Google Cloud" never
      // matched a job description saying "GCP".
      { name: "GCP", aliases: ["Google Cloud Platform", "Google Cloud"] },
      { name: "Docker", aliases: ["Dockerized", "Containerization"] },
      { name: "Kubernetes", aliases: ["K8s", "K8"] },
      { name: "Terraform" },
      { name: "CI/CD", aliases: ["CICD", "CI CD", "Continuous Integration", "Continuous Deployment", "Continuous Delivery"] },
      { name: "Jenkins" },
      { name: "GitHub Actions" },
      { name: "Linux" },
      { name: "Nginx", aliases: ["NGINX"] },
      { name: "Serverless" },
      { name: "Lambda", aliases: ["AWS Lambda"] },
      { name: "EC2", aliases: ["Amazon EC2"] },
      { name: "S3", aliases: ["Amazon S3"] },
      { name: "CloudFormation", aliases: ["Cloud Formation"] },
      { name: "Ansible" },
      { name: "Prometheus" },
      { name: "Grafana" },
      { name: "Vercel" },
      { name: "Netlify" },
      { name: "Heroku" },
      { name: "DevOps", aliases: ["Dev Ops"] },
      { name: "Site Reliability", aliases: ["SRE", "Site Reliability Engineering"] },
    ],
  },
  {
    category: "data_ai",
    skills: [
      { name: "Machine Learning", aliases: ["ML"] },
      { name: "Deep Learning" },
      { name: "NLP", aliases: ["Natural Language Processing"] },
      { name: "Computer Vision" },
      { name: "LLM", aliases: ["LLMs", "Large Language Model", "Large Language Models"] },
      { name: "Generative AI", aliases: ["GenAI", "Gen AI", "Generative A.I."] },
      { name: "Prompt Engineering" },
      { name: "RAG", aliases: ["Retrieval Augmented Generation", "Retrieval-Augmented Generation"] },
      { name: "LangChain", aliases: ["Lang Chain"] },
      { name: "TensorFlow", aliases: ["Tensor Flow"] },
      { name: "PyTorch", aliases: ["Torch"] },
      { name: "Keras" },
      { name: "scikit-learn", aliases: ["sklearn", "scikit learn", "sci-kit learn"] },
      { name: "pandas" },
      { name: "NumPy", aliases: ["Num Py"] },
      { name: "Matplotlib", aliases: ["Mat Plot Lib"] },
      { name: "Data Analysis", aliases: ["Data Analytics"] },
      { name: "Data Science" },
      { name: "Data Engineering" },
      { name: "ETL" },
      { name: "Spark", aliases: ["Apache Spark", "PySpark"] },
      { name: "Hadoop", aliases: ["Apache Hadoop"] },
      { name: "Airflow", aliases: ["Apache Airflow"] },
      { name: "Power BI", aliases: ["PowerBI"] },
      { name: "Tableau" },
      { name: "Excel" },
      { name: "Statistics", aliases: ["Statistical Analysis"] },
      { name: "A/B Testing", aliases: ["AB Testing", "A/B Tests", "Split Testing"] },
      { name: "Data Visualization", aliases: ["Data Viz", "Data Visualisation"] },
      { name: "OpenCV", aliases: ["Open CV"] },
      { name: "Hugging Face", aliases: ["HuggingFace"] },
      { name: "MLOps", aliases: ["ML Ops"] },
      { name: "Feature Engineering" },
      { name: "Reinforcement Learning" },
      { name: "Time Series", aliases: ["Time-Series", "Time Series Analysis"] },
    ],
  },
  {
    category: "computer_science",
    skills: [
      { name: "Data Structures", aliases: ["DSA", "Data Structures and Algorithms", "Data Structures & Algorithms"] },
      { name: "Algorithms" },
      { name: "OOP", aliases: ["Object-Oriented Programming", "Object Oriented Programming", "Object-Oriented Design", "Object Oriented Design", "OOPS", "OOPs"] },
      { name: "Operating Systems", aliases: ["Operating System"] },
      { name: "Computer Networks", aliases: ["Computer Networking"] },
      { name: "DBMS" },
      { name: "Distributed Systems" },
      { name: "Multithreading", aliases: ["Multi-threading", "Multi Threading"] },
      { name: "Concurrency" },
      { name: "Design Patterns" },
    ],
  },
  {
    category: "testing_quality",
    skills: [
      { name: "Unit Testing", aliases: ["Unit Tests"] },
      { name: "Jest" },
      { name: "Cypress" },
      { name: "Playwright" },
      { name: "Selenium" },
      { name: "Pytest", aliases: ["PyTest", "py.test"] },
      { name: "JUnit" },
      { name: "Test Automation", aliases: ["Automated Testing", "Automation Testing"] },
      { name: "TDD", aliases: ["Test-Driven Development", "Test Driven Development"] },
      { name: "Code Review", aliases: ["Code Reviews"] },
      { name: "Debugging" },
    ],
  },
  {
    category: "tools_practices",
    skills: [
      { name: "Git" },
      { name: "GitHub" },
      { name: "GitLab" },
      { name: "Jira" },
      { name: "Agile" },
      { name: "Scrum" },
      { name: "Postman" },
      { name: "VS Code", aliases: ["Visual Studio Code", "VSCode"] },
      { name: "Streamlit" },
      { name: "Web Scraping", aliases: ["Webscraping", "Web Scrapping"] },
      { name: "Chrome Extensions", aliases: ["Chrome Extension", "Browser Extension"] },
      { name: "Performance Optimization", aliases: ["Performance Tuning", "Performance Optimisation"] },
      { name: "Security", aliases: ["Cybersecurity", "Cyber Security", "AppSec"] },
      { name: "Cryptography" },
      { name: "Blockchain" },
      { name: "Solidity" },
      { name: "Web3", aliases: ["Web 3.0"] },
    ],
  },
];

const ALL_SKILLS: readonly SkillDefinition[] = GROUPS.flatMap((group) => group.skills);

/** Canonical names, in taxonomy declaration order. */
export const RESUME_SKILL_NAMES = ALL_SKILLS.map((skill) => skill.name);

const CATEGORY_BY_NAME = new Map(
  GROUPS.flatMap((group) => group.skills.map((skill) => [skill.name.toLowerCase(), group.category] as const)),
);

/**
 * Every surface form -> canonical name. Aliases are registered first so a
 * canonical name always wins if a collision is ever introduced.
 */
const CANONICAL_BY_SURFACE = new Map<string, string>();
for (const skill of ALL_SKILLS) {
  for (const alias of skill.aliases ?? []) CANONICAL_BY_SURFACE.set(alias.toLowerCase(), skill.name);
}
for (const skill of ALL_SKILLS) CANONICAL_BY_SURFACE.set(skill.name.toLowerCase(), skill.name);

/** Canonical name -> every form to search for, longest first. */
const SURFACES_BY_CANONICAL = new Map<string, readonly string[]>(
  ALL_SKILLS.map((skill) => [
    skill.name,
    [skill.name, ...(skill.aliases ?? [])].sort((a, b) => b.length - a.length),
  ] as const),
);

const IMPLIED_BY_CANONICAL = new Map<string, readonly string[]>(
  ALL_SKILLS.filter((skill) => skill.implies?.length).map((skill) => [skill.name, skill.implies!] as const),
);

export function resumeSkillCategory(name: string): ResumeSkillCategory {
  const canonical = CANONICAL_BY_SURFACE.get(name.toLowerCase());
  return CATEGORY_BY_NAME.get((canonical ?? name).toLowerCase()) ?? "other";
}

/**
 * Resolve any spelling of a skill to its canonical name, or null when the
 * vocabulary does not know it. Use before comparing skill strings that came
 * from a model, a user, or an external profile.
 */
export function canonicalSkillName(name: string): string | null {
  return CANONICAL_BY_SURFACE.get(name.trim().toLowerCase()) ?? null;
}

/**
 * Skills that this one strongly suggests but does not prove. Never treat as
 * evidence the candidate holds them (PRODUCT_PRINCIPLES.md §2) — use only to
 * rank how hard a missing requirement is to close.
 */
export function impliedSkills(name: string): readonly string[] {
  const canonical = canonicalSkillName(name);
  return canonical ? IMPLIED_BY_CANONICAL.get(canonical) ?? [] : [];
}

/**
 * Canonical skills mentioned in the text, in taxonomy order.
 *
 * The lowercase `includes` guard is a prefilter, not the decision — it skips
 * the regex for the ~95% of the vocabulary absent from any given text, while
 * `textHasSkill` still owns whether a hit is a real standalone mention.
 */
export function findKnownResumeSkills(text: string): string[] {
  if (!text) return [];
  const haystack = text.toLowerCase();
  const found: string[] = [];
  for (const canonical of RESUME_SKILL_NAMES) {
    const surfaces = SURFACES_BY_CANONICAL.get(canonical) ?? [canonical];
    for (const surface of surfaces) {
      if (!haystack.includes(surface.toLowerCase())) continue;
      if (!textHasSkill(text, surface)) continue;
      found.push(canonical);
      break;
    }
  }
  return found;
}
