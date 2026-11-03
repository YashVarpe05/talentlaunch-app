/**
 * Generates ATS-safe resume variants for Yash Varpe.
 *
 * Format rules follow src/lib/ats-format.ts (single column, standard headings,
 * contact in the body, no graphics/tables/text boxes) and @react-pdf/renderer
 * emits a real selectable text layer — the #1 requirement for parsers.
 *
 * Every fact below is taken from Yash's existing resumes. No metric is invented.
 *   npx tsx scripts/build-yash-resumes.tsx
 */
import { Document, Page, Text, View, StyleSheet, Link, renderToFile } from "@react-pdf/renderer";
import path from "node:path";
import fs from "node:fs";

const OUT_DIR = process.env.RESUME_OUT_DIR ?? "C:/Users/yashv/Downloads/TalentLaunch-Resumes";

// ── shared, verified facts ────────────────────────────────────────────────
const CONTACT = {
  name: "YASH VARPE",
  phone: "+91-8766080040",
  email: "yashvarpe2005@gmail.com",
  linkedin: "linkedin.com/in/yashvarpe",
  github: "github.com/YashVarpe05",
  site: "yashvarpe.vercel.app",
};

const EDUCATION = [
  {
    school: "PDEA's College of Engineering, Manjari, Pune (SPPU)",
    degree: "B.E. in Information Technology",
    grade: "SGPA: 8.5/10",
    dates: "Sep 2024 - Jun 2027",
  },
  {
    school: "MVPS's Rajarshi Shahu Maharaj Polytechnic, Nashik",
    degree: "Diploma in Computer Technology",
    grade: "85.74%",
    dates: "Jun 2021 - Jun 2024",
  },
];

const CERTS = [
  "GDG Solution Challenge India - Google (Aug 2025); Build with India: AI & AI Agents - Google (Mar 2025)",
  "Postman API Fundamentals Student Expert - Canvas Credentials (Oct 2024)",
];

const ACHIEVEMENTS = [
  "VIT Hackathon - Top 10 (Feb 2025); I Love Hackathon: Pune Web3 Edition (Dec 2024)",
  "FOSS Club Lead, PDEA's College of Engineering (Feb 2025 - Present): ran 12 open-source workshops and two 48-hour CODELITE hackathons, grew active contributors from 40 to 100+, and cut first-time setup time by 40% with onboarding guides and issue templates",
];

type Role = { title: string; org: string; dates: string; place: string; bullets: string[] };
type Project = { name: string; stack: string; bullets: string[]; link?: string };

/**
 * Project links, in one place.
 *
 * Only verified URLs are set. crowd3 and HireReady were confirmed to exist on
 * github.com/YashVarpe05; lumiformai.vercel.app is the live URL Yash lists on
 * his own resume. TalentLaunch and NOVA are NOT on the public GitHub account,
 * so they stay empty — a dead link on a resume is worse than no link. Fill them
 * in (public repo or live URL) and re-run to have them appear automatically.
 */
const PROJECT_LINKS: Record<string, string> = {
  talentlaunch: "talentlaunch-app.vercel.app",
  nova: "github.com/YashVarpe05/chatbot-using-NLP",
  lumiform: "lumiformai.vercel.app",
  crowd3: "github.com/YashVarpe05/crowd3",
  hireready: "github.com/YashVarpe05/HireReady",
};

function link(key: keyof typeof PROJECT_LINKS): string | undefined {
  return PROJECT_LINKS[key] || undefined;
}

// Dates corrected: the current PDFs read "Nov 2026 - Apr 2026" (ends before it
// starts). The one-page version has the correct Nov 2025 start.
const KASPARRO = { title: "Frontend Developer Intern", org: "Kasparro AI", dates: "Jan 2026 - Mar 2026", place: "Bangalore, Karnataka" };
const MAKETECH = { title: "Full Stack Developer Intern", org: "MakeTechBerry LLP", dates: "Nov 2025 - Apr 2026", place: "Remote" };

const styles = StyleSheet.create({
  page: { paddingTop: 22, paddingBottom: 20, paddingHorizontal: 32, fontFamily: "Helvetica", fontSize: 8.5, color: "#111111", lineHeight: 1.28 },
  name: { fontSize: 17, fontFamily: "Helvetica-Bold", textAlign: "center", letterSpacing: 1 },
  role: { fontSize: 9.4, fontFamily: "Helvetica-Bold", textAlign: "center", marginTop: 2, color: "#333333" },
  contact: { fontSize: 8, textAlign: "center", marginTop: 3, color: "#222222" },
  h2: { fontSize: 9.2, fontFamily: "Helvetica-Bold", marginTop: 7, marginBottom: 2, letterSpacing: 0.5, borderBottomWidth: 0.8, borderBottomColor: "#222222", paddingBottom: 1.5 },
  summary: { marginTop: 1, textAlign: "justify" },
  skillRow: { flexDirection: "row", marginBottom: 1.2 },
  skillLabel: { fontFamily: "Helvetica-Bold", width: 74 },
  skillValue: { flex: 1 },
  entryHead: { flexDirection: "row", justifyContent: "space-between", marginTop: 4 },
  entryTitle: { fontFamily: "Helvetica-Bold", fontSize: 9, flex: 1, paddingRight: 8 },
  // Standalone (non-row) title. Must NOT use flex: 1 — outside a flexDirection
  // "row" parent it collapses the block and overlaps the line beneath it.
  blockTitle: { fontFamily: "Helvetica-Bold", fontSize: 9, marginTop: 4 },
  entryDates: { fontSize: 8.2, color: "#333333" },
  entrySub: { fontSize: 8.2, color: "#333333", fontStyle: "italic", marginTop: 0.5 },
  projectLink: { fontFamily: "Helvetica", fontSize: 8, color: "#1a4d8f" },
  bulletRow: { flexDirection: "row", marginTop: 1.6, paddingRight: 2 },
  bulletDot: { width: 8, fontSize: 8.5 },
  bulletText: { flex: 1, textAlign: "justify" },
  eduHead: { flexDirection: "row", justifyContent: "space-between", marginTop: 3.5 },
});

function Bullet({ children }: { children: string }) {
  return (
    <View style={styles.bulletRow} wrap={false}>
      <Text style={styles.bulletDot}>•</Text>
      <Text style={styles.bulletText}>{children}</Text>
    </View>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View>
      <Text style={styles.h2}>{title}</Text>
      {children}
    </View>
  );
}

function Entry({ role }: { role: Role }) {
  return (
    <View wrap={false}>
      <View style={styles.entryHead}>
        <Text style={styles.entryTitle}>{role.title} — {role.org}</Text>
        <Text style={styles.entryDates}>{role.dates}</Text>
      </View>
      <Text style={styles.entrySub}>{role.place}</Text>
      {role.bullets.map((b, i) => <Bullet key={i}>{b}</Bullet>)}
    </View>
  );
}

function ProjectBlock({ project }: { project: Project }) {
  return (
    <View wrap={false}>
      <Text style={styles.blockTitle}>
        {project.name}
        {project.link ? (
          <Text style={styles.projectLink}>{"  |  "}<Link src={project.link.startsWith("http") ? project.link : `https://${project.link}`}>{project.link.replace(/^https?:\/\//, "")}</Link></Text>
        ) : null}
      </Text>
      <Text style={styles.entrySub}>{project.stack}</Text>
      {project.bullets.map((b, i) => <Bullet key={i}>{b}</Bullet>)}
    </View>
  );
}

type Variant = {
  file: string;
  targetTitle: string;
  summary: string;
  skills: { label: string; value: string }[];
  experience: Role[];
  projects: Project[];
  /** Overrides the shared list — used when a role (e.g. FOSS Club Lead) already
   *  appears under Experience and must not be repeated here. */
  achievements?: string[];
};

function Resume({ variant }: { variant: Variant }) {
  return (
    <Document
      title={`Yash Varpe - ${variant.targetTitle}`}
      author="Yash Varpe"
      subject={`${variant.targetTitle} Resume`}
      keywords={variant.skills.map((s) => s.value).join(", ")}
    >
      <Page size="A4" style={styles.page}>
        {/* Contact lives in the body, never a header/footer — many parsers skip those. */}
        <Text style={styles.name}>{CONTACT.name}</Text>
        <Text style={styles.role}>{variant.targetTitle}</Text>
        <Text style={styles.contact}>
          {CONTACT.phone} | {CONTACT.email} | <Link src={`https://${CONTACT.linkedin}`}>{CONTACT.linkedin}</Link> | <Link src={`https://${CONTACT.github}`}>{CONTACT.github}</Link> | <Link src={`https://${CONTACT.site}`}>{CONTACT.site}</Link>
        </Text>

        <Section title="SUMMARY">
          <Text style={styles.summary}>{variant.summary}</Text>
        </Section>

        <Section title="TECHNICAL SKILLS">
          {variant.skills.map((s) => (
            <View key={s.label} style={styles.skillRow}>
              <Text style={styles.skillLabel}>{s.label}:</Text>
              <Text style={styles.skillValue}>{s.value}</Text>
            </View>
          ))}
        </Section>

        <Section title="EXPERIENCE">
          {variant.experience.map((role) => <Entry key={role.org} role={role} />)}
        </Section>

        <Section title="PROJECTS">
          {variant.projects.map((p) => <ProjectBlock key={p.name} project={p} />)}
        </Section>

        <Section title="EDUCATION">
          {EDUCATION.map((e) => (
            <View key={e.school} wrap={false}>
              <View style={styles.eduHead}>
                <Text style={styles.entryTitle}>{e.degree} — {e.grade}</Text>
                <Text style={styles.entryDates}>{e.dates}</Text>
              </View>
              <Text style={styles.entrySub}>{e.school}</Text>
            </View>
          ))}
        </Section>

        <Section title="ACHIEVEMENTS">
          {(variant.achievements ?? ACHIEVEMENTS).map((a, i) => <Bullet key={i}>{a}</Bullet>)}
        </Section>

        <Section title="CERTIFICATIONS">
          {CERTS.map((c, i) => <Bullet key={i}>{c}</Bullet>)}
        </Section>
      </Page>
    </Document>
  );
}

// ── variants ──────────────────────────────────────────────────────────────
const FRONTEND: Variant = {
  file: "Yash_Varpe_Frontend_Developer.pdf",
  targetTitle: "Frontend Developer",
  summary:
    "Final-year IT Engineering student and frontend developer with two software internships. Builds production React and Next.js interfaces in TypeScript, including data-dense real-time dashboards that make AI model output readable for non-technical users. Comfortable owning a feature from API contract to accessible, responsive UI. FOSS Club Lead.",
  skills: [
    { label: "Frontend", value: "React.js, Next.js, TypeScript, JavaScript (ES6+), React Router v7, Tailwind CSS, HTML5, CSS3, Responsive Design, SSR" },
    { label: "Integration", value: "REST APIs, WebSocket, Async Data Fetching, State Management, JSON Contracts, LLM API Integration" },
    { label: "Backend", value: "Node.js, Express.js, FastAPI, MongoDB, PostgreSQL, Supabase, Firebase" },
    { label: "Tools", value: "Git, GitHub, Docker, Vercel, Postman, Figma-to-Code, Chrome DevTools" },
    { label: "Foundations", value: "Data Structures & Algorithms, OOP, Agile, Web Performance, Accessibility" },
  ],
  experience: [
    {
      ...KASPARRO,
      bullets: [
        "Built the frontend of an AI revenue intelligence platform in Next.js, React, and Tailwind CSS, turning LLM recommendation audits into dashboards non-technical stakeholders could read without training.",
        "Implemented data-dense, real-time UI components that surfaced confidence scores, entity mentions, and brand-level audit results, reducing the time analysts spent reading raw recommendation logs.",
        "Worked directly against evolving AI output structures, mapping nested model responses into predictable, scannable interface states.",
      ],
    },
    {
      ...MAKETECH,
      bullets: [
        "Built React frontends against MongoDB, Express, and Node.js services, maintaining clean frontend-backend data contracts and shared auth flows.",
        "Handled async LLM response streaming in the UI, mapping partial model output into structured, progressive interface states.",
        "Resolved frontend rendering bottlenecks across multiple production-facing features.",
      ],
    },
  ],
  projects: [
    {
      name: "LumiForm AI — Architectural Visualization",
      link: link("lumiform"),
      stack: "React Router v7, TypeScript, Tailwind CSS, Puter.js, Docker, Vercel",
      bullets: [
        "Shipped a live product that converts 2D floor plans into 1536px photorealistic room renders, with room-specific style presets and iterative prompt refinement for material and lighting accuracy.",
        "Built end-to-end in TypeScript with React Router v7 server-side rendering and a Dockerized deployment.",
      ],
    },
    {
      name: "TalentLaunch — AI Career Intelligence Platform",
      link: link("talentlaunch"),
      stack: "Next.js, TypeScript, Tailwind CSS, PostgreSQL/Supabase, Clerk",
      bullets: [
        "Built a resume workspace UI that separates resume quality, job fit, and export integrity into explainable scores with prioritized, reviewable improvements.",
        "Designed a document editor where every AI rewrite is shown as a before/after diff the user must approve before it touches their resume.",
      ],
    },
    {
      name: "NOVA — Production AI Chatbot",
      link: link("nova"),
      stack: "React, FastAPI, Python, WebSocket, Docker",
      bullets: [
        "Built a real-time WebSocket chat interface with per-session sliding-window memory and live provider diagnostics.",
      ],
    },
  ],
};

const BACKEND: Variant = {
  file: "Yash_Varpe_Backend_Developer.pdf",
  targetTitle: "Backend Developer",
  summary:
    "Final-year IT Engineering student and backend developer with two software internships. Builds REST APIs and Python/Node services with auth, async model integration, and containerized deployment, including a multi-provider LLM router with automatic failover. Comfortable across MongoDB, PostgreSQL, and vector stores. FOSS Club Lead.",
  skills: [
    { label: "Languages", value: "Python, JavaScript, TypeScript, Java, C++, SQL, Solidity" },
    { label: "Backend", value: "FastAPI, Node.js, Express.js, REST APIs, WebSocket, JWT Authentication, Async Processing, Structured JSON Outputs" },
    { label: "Data", value: "PostgreSQL, MongoDB, Supabase, Firebase, ChromaDB, FAISS, Query Optimization" },
    { label: "AI/ML", value: "RAG Pipelines, AI Agents, MCP Protocol, Prompt Engineering, Gemini API, OpenAI API, Groq, Ollama, LangChain, Whisper (ASR), spaCy, BART-MNLI, VADER" },
    { label: "Infra", value: "Docker, Docker Compose, Vercel, Git, Postman, Puppeteer" },
    { label: "Foundations", value: "Data Structures & Algorithms, OOP, DBMS, API Design, Agile" },
  ],
  experience: [
    {
      ...MAKETECH,
      bullets: [
        "Built and consumed RESTful APIs across MongoDB, Express, React, and Node.js, owning authentication flows and clean frontend-backend data contracts.",
        "Integrated third-party LLM APIs into application workflows, managing async response streaming and mapping model output into structured, validated states.",
        "Improved backend query performance and resolved rendering bottlenecks across multiple production-facing features.",
      ],
    },
    {
      ...KASPARRO,
      bullets: [
        "Worked directly against AI output structures on a revenue intelligence platform, translating nested model responses into predictable interface contracts that surfaced confidence scores, entity mentions, and brand-level audit results.",
      ],
    },
  ],
  projects: [
    {
      name: "NOVA — Production AI Chatbot",
      link: link("nova"),
      stack: "FastAPI, Python, Gemini, Groq, Ollama, WebSocket, Docker Compose",
      bullets: [
        "Built a cascaded provider router (Groq Llama-3.3-70b to Gemini multi-key rotation to local Ollama to smart templates) that still returns a response when upstream providers fail.",
        "Enriched every message through an NLP pipeline (VADER sentiment, BART-MNLI intent classification, spaCy NER) before LLM routing to give the model richer per-turn context.",
        "Shipped WebSocket chat, per-session sliding-window memory, a live provider diagnostics endpoint, and one-command Docker Compose deployment.",
      ],
    },
    {
      name: "TalentLaunch — AI Career Intelligence Platform",
      link: link("talentlaunch"),
      stack: "Next.js, TypeScript, PostgreSQL/Supabase, Clerk, LLM Integration",
      bullets: [
        "Built a PDF/DOCX ingestion and parsing pipeline producing structured, versioned resume data as the candidate's source of truth.",
        "Cross-checks resume, job description, LinkedIn, and GitHub evidence to flag unsupported claims; implemented row-level-secured Postgres storage, rate limiting, and ATS-safe export.",
      ],
    },
    {
      name: "HireReady — AI Interview Prep Platform",
      link: link("hireready"),
      stack: "Node.js, Express, MongoDB, Google GenAI, Puppeteer, JWT",
      bullets: [
        "Generates tailored interview questions, a skill-gap analysis, and a prep plan from a resume and job description using chain-of-thought templates; structures model output as JSON and renders a downloadable PDF report via Puppeteer, with JWT auth and per-user MongoDB storage.",
      ],
    },
  ],
};

const FULLSTACK: Variant = {
  file: "Yash_Varpe_Full_Stack_Developer.pdf",
  targetTitle: "Full Stack Developer",
  summary:
    "Final-year IT Engineering student and full stack developer with two software internships. Ships end to end across React/Next.js frontends, Node.js and FastAPI services, and PostgreSQL/MongoDB data layers, including live products with authentication, async LLM integration, and Docker deployment. FOSS Club Lead.",
  skills: [
    { label: "Frontend", value: "React.js, Next.js, TypeScript, JavaScript (ES6+), React Router v7, Tailwind CSS, HTML5, CSS3, Responsive Design" },
    { label: "Backend", value: "Node.js, Express.js, FastAPI, Python, REST APIs, WebSocket, JWT Authentication" },
    { label: "Databases", value: "MongoDB, PostgreSQL, Supabase, Firebase, ChromaDB, FAISS" },
    { label: "AI/ML", value: "RAG, AI Agents, MCP Protocol, Prompt Engineering, Gemini API, OpenAI API, Groq, LangChain, spaCy" },
    { label: "DevOps", value: "Docker, Docker Compose, Vercel, Git, GitHub, Postman" },
    { label: "Foundations", value: "MERN Stack, Data Structures & Algorithms, OOP, DBMS, Agile, Web3/Solidity" },
  ],
  experience: [
    {
      ...MAKETECH,
      bullets: [
        "Built full stack features across the MERN stack, owning RESTful APIs, authentication flows, and clean frontend-backend data contracts.",
        "Integrated third-party LLM APIs end to end, managing async response streaming from service layer to structured UI states.",
        "Improved backend query performance and resolved frontend rendering bottlenecks across multiple production-facing features.",
      ],
    },
    {
      ...KASPARRO,
      bullets: [
        "Built the frontend of an AI revenue intelligence platform in Next.js, React, and Tailwind CSS, turning LLM recommendation audits into dashboards non-technical stakeholders could read.",
        "Implemented data-dense, real-time visualizations of confidence scores, entity mentions, and brand-level audit results, cutting analyst time-to-insight.",
      ],
    },
  ],
  projects: [
    {
      name: "TalentLaunch — AI Career Intelligence Platform",
      link: link("talentlaunch"),
      stack: "Next.js, TypeScript, PostgreSQL/Supabase, Clerk, LLM Integration, Vercel",
      bullets: [
        "Built a career workspace that ingests PDF/DOCX resumes and separates resume quality, job fit, and export integrity into explainable scores with prioritized improvements.",
        "Cross-checks resume, job description, LinkedIn, and GitHub evidence to flag unsupported claims; added ATS-safe PDF/DOCX export, job-specific variants, and a versioned Base Resume.",
      ],
    },
    {
      name: "NOVA — Production AI Chatbot",
      link: link("nova"),
      stack: "FastAPI, Python, React, Gemini, Groq, Ollama, WebSocket, Docker",
      bullets: [
        "Built a cascaded LLM fallback router (Groq to Gemini multi-key rotation to local Ollama to smart templates) that preserves responses when upstream providers fail.",
        "Added WebSocket chat, per-session sliding-window memory, live provider diagnostics, and Docker Compose deployment.",
      ],
    },
    {
      name: "LumiForm AI — Architectural Visualization",
      link: link("lumiform"),
      stack: "React Router v7, TypeScript, Tailwind CSS, Docker, Vercel",
      bullets: [
        "Live product converting 2D floor plans into 1536px photorealistic renders, with SSR, end-to-end TypeScript, and a Dockerized deployment.",
      ],
    },
    {
      name: "Crowd3 — Web3 Crowdfunding Platform",
      link: link("crowd3"),
      stack: "React, Solidity, Ethers.js, Tailwind CSS",
      bullets: [
        "Decentralized crowdfunding dApp on Ethereum; Solidity contracts handle campaign creation, contributions, and fund release, with MetaMask via Ethers.js and campaign state read from on-chain data.",
      ],
    },
  ],
};

const GENERAL: Variant = {
  file: "Yash_Varpe_Software_Engineer_General.pdf",
  targetTitle: "Software Engineer",
  summary:
    "Final-year IT Engineering student (SGPA 8.5/10, Diploma 85.74%) with two completed software internships and strong computer science fundamentals in data structures, algorithms, OOP, and databases. Builds and ships production web applications across Java, Python, JavaScript, and SQL, from REST API design to deployed user-facing interfaces. FOSS Club Lead who ran 12 workshops and grew an open-source contributor base from 40 to 100+.",
  skills: [
    { label: "Languages", value: "Java, Python, JavaScript, TypeScript, C++, SQL, Solidity" },
    { label: "CS Core", value: "Data Structures & Algorithms, Object-Oriented Programming, DBMS, Operating Systems, Computer Networks, Software Engineering" },
    { label: "Web", value: "React.js, Next.js, Node.js, Express.js, FastAPI, REST APIs, WebSocket, HTML5, CSS3, Tailwind CSS" },
    { label: "Databases", value: "SQL, PostgreSQL, MongoDB, Supabase, Firebase" },
    { label: "Tools", value: "Git, GitHub, Docker, Postman, Vercel, Agile/Scrum, Linux" },
    { label: "AI/ML", value: "Prompt Engineering, RAG, LLM API Integration (Gemini, OpenAI, Groq), LangChain" },
  ],
  experience: [
    {
      ...MAKETECH,
      bullets: [
        "Built and consumed RESTful APIs across MongoDB, Express, React, and Node.js, owning authentication flows and clean frontend-backend data contracts.",
        "Integrated third-party APIs into application workflows, managing async responses and mapping outputs to structured application states.",
        "Improved backend query performance and resolved frontend rendering bottlenecks across multiple production-facing features.",
      ],
    },
    {
      ...KASPARRO,
      bullets: [
        "Built the frontend of an AI revenue intelligence platform in Next.js, React, and Tailwind CSS, making complex model audit data readable for non-technical stakeholders.",
        "Implemented data-dense, real-time components that reduced the time analysts spent interpreting raw recommendation logs.",
      ],
    },
    {
      title: "FOSS Club Lead",
      org: "PDEA's College of Engineering",
      dates: "Feb 2025 - Present",
      place: "Pune, Maharashtra",
      bullets: [
        "Ran 12 open-source workshops and two 48-hour CODELITE hackathons, growing the active contributor base from 40 to 100+ students.",
        "Wrote onboarding guides and issue templates that cut first-time contributor setup time by 40%.",
      ],
    },
  ],
  projects: [
    {
      name: "TalentLaunch — AI Career Intelligence Platform",
      link: link("talentlaunch"),
      stack: "Next.js, TypeScript, PostgreSQL, Clerk, Vercel",
      bullets: [
        "Built a full stack career platform that parses PDF/DOCX resumes into structured, versioned data and scores resume quality, job fit, and export integrity with prioritized improvements.",
        "Implemented secure multi-user storage with row-level security, rate limiting, and audit logging.",
      ],
    },
    {
      name: "NOVA — Production AI Chatbot",
      link: link("nova"),
      stack: "FastAPI, Python, React, WebSocket, Docker Compose",
      bullets: [
        "Designed a cascaded provider fallback chain that keeps the service responsive when an upstream dependency fails.",
        "Shipped WebSocket real-time chat, per-session memory, and one-command containerized deployment.",
      ],
    },
    {
      name: "HireReady — AI Interview Prep Platform",
      link: link("hireready"),
      stack: "React, Node.js, Express, MongoDB, JWT",
      bullets: [
        "Generates tailored interview questions, a skill-gap analysis, and a day-by-day prep plan from a resume and job description, with JWT auth and per-user MongoDB storage.",
      ],
    },
  ],
  // FOSS Club Lead is listed under Experience here, so it must not repeat.
  achievements: [
    "VIT Hackathon - Top 10 (Feb 2025); I Love Hackathon: Pune Web3 Edition, Vishwakarma Institute of Technology (Dec 2024)",
  ],
};

// ── 5. Master resume ──────────────────────────────────────────────────────
// The all-round default, rebuilt from Yash's own one-page resume. Two fixes
// over that original: its "LEADERSHIP & ACHIEVEMENTS" and
// "EDUCATION & CERTIFICATIONS" headings are not in ATS parser dictionaries, so
// a parser can silently drop everything under them (including Education, the
// first field campus recruiters filter on). Both are split into standard
// headings here, and the FOSS Club lead role moves into Experience where its
// dates and outcomes are read as a real position.
const MASTER: Variant = {
  file: "Yash_Varpe_Resume_Master.pdf",
  targetTitle: "Software Engineer | Full Stack & Applied AI",
  summary:
    "Final-year IT Engineering student (SGPA 8.5/10) with two completed software internships and three live, publicly reviewable products across React/Next.js frontends, FastAPI and Node.js services, and PostgreSQL. Leads the college FOSS Club, growing its active contributor base from 40 to over 100 students.",
  skills: [
    { label: "Languages", value: "Python, JavaScript, TypeScript, Java, C++, SQL, Solidity" },
    { label: "Web", value: "React.js, Next.js, Node.js, Express.js, FastAPI, React Router v7, Tailwind CSS, REST APIs, WebSocket" },
    { label: "GenAI & NLP", value: "RAG, AI Agents, MCP Protocol, Prompt Engineering, Gemini, OpenAI, Groq, Ollama, LangChain, Whisper, spaCy, BART-MNLI, VADER" },
    { label: "Data & Infra", value: "PostgreSQL, MongoDB, Supabase, Firebase, ChromaDB, FAISS, Docker, Vercel, Git, Postman" },
    { label: "Foundations", value: "Data Structures & Algorithms, OOP, DBMS, System Design Basics, Agile" },
  ],
  experience: [
    {
      ...KASPARRO,
      bullets: [
        "Built the frontend of an AI revenue intelligence platform in Next.js, React, and Tailwind CSS, turning LLM recommendation audits into dashboards non-technical stakeholders could read without training.",
        "Implemented data-dense, real-time components surfacing confidence scores, entity mentions, and brand-level audit results, cutting the time analysts spent reading raw recommendation logs.",
      ],
    },
    {
      ...MAKETECH,
      bullets: [
        "Built and consumed RESTful APIs across MongoDB, Express, React, and Node.js, owning authentication flows and clean frontend-backend data contracts.",
        "Integrated third-party LLM APIs with async response streaming, and improved backend query performance and frontend rendering across production-facing features.",
      ],
    },
    {
      title: "FOSS Club Lead",
      org: "PDEA's College of Engineering",
      dates: "Feb 2025 - Present",
      place: "Pune, Maharashtra",
      bullets: [
        "Grew the active contributor base from 40 to over 100 students by running 12 open-source workshops and two 48-hour CODELITE hackathons; cut first-time setup time by 40% with onboarding guides and issue templates, and mentor new contributors through their first merged pull request.",
      ],
    },
  ],
  projects: [
    {
      name: "TalentLaunch — AI Career Intelligence Platform",
      link: link("talentlaunch"),
      stack: "Next.js, TypeScript, PostgreSQL/Supabase, Clerk, LLM Integration, Vercel",
      bullets: [
        "Live platform that ingests PDF/DOCX resumes and separates resume quality, job fit, and export integrity into explainable scores with prioritized fixes.",
        "Cross-checks resume, job description, LinkedIn, and GitHub evidence to flag unsupported claims; every AI rewrite is a diff the user must approve. Ships ATS-safe export on row-level-secured Postgres.",
      ],
    },
    {
      name: "NOVA — Production AI Chatbot",
      link: link("nova"),
      stack: "FastAPI, Python, React, Gemini, Groq, Ollama, WebSocket, Docker Compose",
      bullets: [
        "Built a cascaded provider router (Groq to Gemini multi-key rotation to local Ollama to smart templates) that still answers when upstream providers fail.",
        "Enriches each message with VADER sentiment, BART-MNLI intent classification, and spaCy NER before routing; adds WebSocket chat and sliding-window memory.",
      ],
    },
    {
      name: "LumiForm AI — Architectural Visualization",
      link: link("lumiform"),
      stack: "React Router v7, TypeScript, Tailwind CSS, Docker, Vercel",
      bullets: [
        "Live product converting 2D floor plans into 1536px photorealistic room renders, with room-specific style presets and iterative prompt refinement for material and lighting accuracy.",
      ],
    },
  ],
  // FOSS Club Lead is listed under Experience here, so it must not repeat.
  achievements: [
    "VIT Hackathon - Top 10 (Feb 2025); I Love Hackathon: Pune Web3 Edition, Vishwakarma Institute of Technology (Dec 2024)",
  ],
};

const VARIANTS = [FRONTEND, BACKEND, FULLSTACK, GENERAL, MASTER];

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const variant of VARIANTS) {
    const file = path.join(OUT_DIR, variant.file);
    await renderToFile(<Resume variant={variant} />, file);
    console.log("WROTE", file);
  }
  console.log("\nAll resumes written to", OUT_DIR);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
