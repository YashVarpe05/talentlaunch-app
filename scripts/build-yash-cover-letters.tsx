/**
 * Generates ATS-safe cover letters for Yash Varpe.
 *
 * Same format discipline as the resumes: single column, real selectable text
 * layer, contact in the body, no graphics or tables. Every claim is drawn from
 * Yash's actual resume evidence — nothing is invented.
 *
 *   npx tsx scripts/build-yash-cover-letters.tsx
 */
import { Document, Page, Text, View, StyleSheet, Link, renderToFile } from "@react-pdf/renderer";
import path from "node:path";
import fs from "node:fs";

const OUT_DIR = process.env.LETTER_OUT_DIR ?? "C:/Users/yashv/Downloads/TalentLaunch-Resumes";

const CONTACT = {
  name: "YASH VARPE",
  phone: "+91-8766080040",
  email: "yashvarpe2005@gmail.com",
  linkedin: "linkedin.com/in/yashvarpe",
  github: "github.com/YashVarpe05",
  site: "yashvarpe.vercel.app",
};

const styles = StyleSheet.create({
  page: { paddingTop: 40, paddingBottom: 36, paddingHorizontal: 56, fontFamily: "Helvetica", fontSize: 10, color: "#111111", lineHeight: 1.5 },
  name: { fontSize: 17, fontFamily: "Helvetica-Bold", letterSpacing: 1 },
  contact: { fontSize: 8.8, marginTop: 4, color: "#222222" },
  rule: { borderBottomWidth: 0.8, borderBottomColor: "#222222", marginTop: 9, marginBottom: 14 },
  meta: { fontSize: 9.4, color: "#333333", marginBottom: 12 },
  greeting: { marginBottom: 9 },
  para: { marginBottom: 9, textAlign: "justify" },
  signoff: { marginTop: 12 },
  signName: { fontFamily: "Helvetica-Bold", marginTop: 14 },
});

type Letter = {
  file: string;
  addressee: string;
  subject: string;
  greeting: string;
  paragraphs: string[];
};

function CoverLetter({ letter }: { letter: Letter }) {
  return (
    <Document title={`Yash Varpe - ${letter.subject}`} author="Yash Varpe" subject={letter.subject}>
      <Page size="A4" style={styles.page}>
        <Text style={styles.name}>{CONTACT.name}</Text>
        <Text style={styles.contact}>
          {CONTACT.phone} | {CONTACT.email} | <Link src={`https://${CONTACT.linkedin}`}>{CONTACT.linkedin}</Link> | <Link src={`https://${CONTACT.github}`}>{CONTACT.github}</Link> | <Link src={`https://${CONTACT.site}`}>{CONTACT.site}</Link>
        </Text>
        <View style={styles.rule} />

        <Text style={styles.meta}>{letter.addressee}</Text>
        <Text style={styles.greeting}>{letter.greeting}</Text>

        {letter.paragraphs.map((p, i) => (
          <Text key={i} style={styles.para}>{p}</Text>
        ))}

        <Text style={styles.signoff}>Sincerely,</Text>
        <Text style={styles.signName}>Yash Varpe</Text>
      </Page>
    </Document>
  );
}

// ── 1. Waymark — Junior Software Engineer (specific JD) ───────────────────
const WAYMARK: Letter = {
  file: "Yash_Varpe_CoverLetter_Waymark_Junior_SWE.pdf",
  addressee: "Hiring Team\nWaymark\nRe: Junior Software Engineer (Remote)",
  subject: "Junior Software Engineer Application - Waymark",
  greeting: "Dear Waymark Hiring Team,",
  paragraphs: [
    "Your posting says you want someone curious who asks hard questions, and that no prior Elixir experience is required because you will teach it. That is the part that made me apply. I am a final-year IT Engineering student with two completed software internships, and the work I am proudest of is the work where I had to learn the stack on the way in.",
    "The closest thing I have built to your messaging platform is NOVA, a production AI chatbot with WebSocket real-time chat, per-session sliding-window memory, and a cascaded provider fallback chain that still returns a response when an upstream service goes down. It runs on a FastAPI backend with a React client and ships via Docker Compose. Designing for the failure case, rather than the happy path, is the habit I would bring to a system that care teams depend on during a shift.",
    "On your day-to-day stack I am already fluent where it counts. I write React and TypeScript daily, including a frontend internship at Kasparro AI where I turned dense LLM audit output into dashboards non-technical stakeholders could actually read, and I use PostgreSQL in production on TalentLaunch, a career platform I built that parses resumes into structured, versioned data. Elixir would be new to me, but functional ideas are not: NOVA's routing layer is built as small, composable, side-effect-light stages, and I have picked up React Router v7, FastAPI, and Solidity the same way I would pick up Phoenix.",
    "The value that drew me in most is humble learners. I built TalentLaunch on a hard rule that the system never invents a number and never edits a person's resume without their approval, because the cost of a confident wrong answer falls on the user, not the tool. That instinct matters more, not less, when the people downstream are patients. As FOSS Club Lead I also spend my week doing the collaborative half of this job: reviewing pull requests, writing onboarding guides and issue templates that cut first-time setup time by 40 percent, and growing our active contributor base from 40 to over 100 students.",
    "Both are public if you would rather read the code than read about it: NOVA at github.com/YashVarpe05/chatbot-using-NLP and TalentLaunch at talentlaunch-app.vercel.app. I would be glad to walk through the fallback router or the parsing pipeline in a conversation, and to talk honestly about what I would need to learn first. Thank you for reading, and for making the encouragement to apply anyway an explicit part of your posting.",
  ],
};

// ── 2. Startup ────────────────────────────────────────────────────────────
const STARTUP: Letter = {
  file: "Yash_Varpe_CoverLetter_Startup.pdf",
  addressee: "Hiring Team\n[COMPANY NAME]\nRe: [ROLE TITLE]",
  subject: "Application - [ROLE TITLE] at [COMPANY NAME]",
  greeting: "Dear [COMPANY NAME] Team,",
  paragraphs: [
    "I am applying for the [ROLE TITLE] role because [ONE SPECIFIC SENTENCE ABOUT WHAT THIS COMPANY BUILDS AND WHY IT INTERESTS YOU]. I am a final-year IT Engineering student with two completed software internships, and I ship end to end rather than waiting to be handed a spec.",
    "The clearest evidence is TalentLaunch, an AI career platform I built and deployed on Next.js, TypeScript, and PostgreSQL. It ingests PDF and DOCX resumes, turns them into structured versioned data, and scores resume quality and job fit with prioritized, reviewable fixes. I designed it so every AI rewrite is shown as a before and after the user must approve, because a tool that quietly rewrites someone's resume is worse than no tool at all. I also built NOVA, a production AI chatbot with a cascaded provider fallback chain, WebSocket chat, and one-command Docker deployment, and LumiForm AI, a live product that converts 2D floor plans into photorealistic room renders.",
    "In my internships I worked the way small teams need people to work. At Kasparro AI I built Next.js and React dashboards that made dense LLM audit output readable for non-technical stakeholders. At MakeTechBerry I owned RESTful APIs and authentication flows across the MERN stack, integrated third-party LLM APIs with async streaming, and fixed backend query and frontend rendering bottlenecks in production-facing features.",
    "I am comfortable with ambiguity and with owning something before I feel fully ready. As FOSS Club Lead I ran 12 open-source workshops and two 48-hour hackathons, grew our active contributor base from 40 to over 100 students, and cut first-time setup time by 40 percent with better onboarding docs. My code is public at github.com/YashVarpe05 if you would rather read it than read about it.",
    "I would welcome the chance to talk about [SPECIFIC PRODUCT AREA OR PROBLEM THE COMPANY IS WORKING ON]. Thank you for your time.",
  ],
};

// ── 3. Mid-size product company ───────────────────────────────────────────
const MIDSIZE: Letter = {
  file: "Yash_Varpe_CoverLetter_MidSize_Company.pdf",
  addressee: "Hiring Team\n[COMPANY NAME]\nRe: [ROLE TITLE]",
  subject: "Application - [ROLE TITLE] at [COMPANY NAME]",
  greeting: "Dear Hiring Manager,",
  paragraphs: [
    "I am writing to apply for the [ROLE TITLE] position at [COMPANY NAME]. I am a final-year IT Engineering student at PDEA's College of Engineering, Pune, with an SGPA of 8.5 out of 10 and two completed software internships, and I am looking for a team where I can grow under review rather than in isolation.",
    "My internship work maps closely to this role. At MakeTechBerry LLP I built and consumed RESTful APIs across MongoDB, Express, React, and Node.js, owned authentication flows, kept clean frontend and backend data contracts, and improved query performance and rendering bottlenecks in production-facing features. At Kasparro AI I built the frontend of an AI revenue intelligence platform in Next.js, React, and Tailwind CSS, implementing data-dense components that reduced the time analysts spent interpreting raw model output.",
    "Alongside that I build and maintain my own projects, which is where I have learned the parts of engineering that internships do not always reach: schema design, deployment, and what breaks in production. TalentLaunch, an AI career platform on Next.js and PostgreSQL, taught me row-level security, rate limiting, and audit logging. NOVA, a FastAPI and React chatbot, taught me to design for provider failure with a cascaded fallback chain and to containerize a service so anyone on a team can run it with one command.",
    "I work well in a review culture. As FOSS Club Lead I review contributions, write onboarding guides and issue templates, and mentor first-time contributors, which grew our active contributor base from 40 to over 100 students and cut first-time setup time by 40 percent. I am comfortable in Git, Agile ceremonies, and giving and receiving direct feedback on code.",
    "I would appreciate the opportunity to discuss how I can contribute to [TEAM OR PRODUCT NAME]. Thank you for considering my application.",
  ],
};

// ── 4. MNC / IT services ──────────────────────────────────────────────────
const MNC: Letter = {
  file: "Yash_Varpe_CoverLetter_MNC_IT_Services.pdf",
  addressee: "Hiring Team\n[COMPANY NAME]\nRe: [ROLE TITLE / REQUISITION ID]",
  subject: "Application - [ROLE TITLE] at [COMPANY NAME]",
  greeting: "Dear Hiring Manager,",
  paragraphs: [
    "I am writing to apply for the [ROLE TITLE] position at [COMPANY NAME]. I am in my final year of a B.E. in Information Technology at PDEA's College of Engineering, Manjari, Pune (SPPU), with an SGPA of 8.5 out of 10, following a Diploma in Computer Technology completed with 85.74 percent. I have no active backlogs and expect to graduate in June 2027.",
    "My computer science foundation is strong across data structures and algorithms, object-oriented programming, database management systems, operating systems, and computer networks, and I work in Java, Python, JavaScript, TypeScript, C++, and SQL. I have applied these fundamentals in two software internships rather than only in coursework.",
    "At MakeTechBerry LLP I worked as a Full Stack Developer Intern, building and consuming RESTful APIs across MongoDB, Express, React, and Node.js, implementing authentication flows, and improving backend query performance across production-facing features. At Kasparro AI I worked as a Frontend Developer Intern, building Next.js and React interfaces that made complex model output readable for non-technical stakeholders. Both roles required working to a schedule, communicating progress clearly, and delivering against agreed requirements.",
    "I have also delivered complete projects independently, including TalentLaunch, a career platform built on Next.js and PostgreSQL with secure multi-user storage, and NOVA, a containerized AI chatbot service. As FOSS Club Lead at my college I organized 12 workshops and two 48-hour hackathons and grew our active contributor base from 40 to over 100 students, which has made me comfortable working with, documenting for, and supporting a large team.",
    "I am confident I can complete your training program successfully and contribute to client delivery from an early stage. I am available for the selection process at your convenience and open to relocation. Thank you for considering my application.",
  ],
};

const LETTERS = [WAYMARK, STARTUP, MIDSIZE, MNC];

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const letter of LETTERS) {
    const file = path.join(OUT_DIR, letter.file);
    await renderToFile(<CoverLetter letter={letter} />, file);
    console.log("WROTE", file);
  }
  console.log("\nAll cover letters written to", OUT_DIR);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
