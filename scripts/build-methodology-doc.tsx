/**
 * Generates the TalentLaunch methodology / algorithms document as a PDF for the
 * final-year project report.
 *
 * Every algorithm, weight, and library version below was read from the actual
 * source in this repository, not from memory.
 *
 *   npx tsx scripts/build-methodology-doc.tsx
 */
import { Document, Page, Text, View, StyleSheet, renderToFile } from "@react-pdf/renderer";
import path from "node:path";
import fs from "node:fs";

const OUT_DIR = process.env.DOC_OUT_DIR ?? "C:/Users/yashv/Downloads/TalentLaunch-Papers";

const s = StyleSheet.create({
  page: { paddingTop: 42, paddingBottom: 46, paddingHorizontal: 52, fontFamily: "Helvetica", fontSize: 9.5, color: "#111111", lineHeight: 1.42 },
  title: { fontSize: 16, fontFamily: "Helvetica-Bold", textAlign: "center" },
  sub: { fontSize: 9.5, textAlign: "center", color: "#333333", marginTop: 5 },
  meta: { fontSize: 8.5, textAlign: "center", color: "#555555", marginTop: 3 },
  rule: { borderBottomWidth: 1, borderBottomColor: "#222222", marginTop: 12, marginBottom: 4 },
  h1: { fontSize: 11.5, fontFamily: "Helvetica-Bold", marginTop: 16, marginBottom: 4, borderBottomWidth: 0.8, borderBottomColor: "#444444", paddingBottom: 2 },
  h2: { fontSize: 10, fontFamily: "Helvetica-Bold", marginTop: 10, marginBottom: 3 },
  p: { marginBottom: 5, textAlign: "justify" },
  code: { fontFamily: "Courier", fontSize: 8.4, backgroundColor: "#f2f2f2", padding: 6, marginTop: 3, marginBottom: 5, lineHeight: 1.35 },
  row: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: "#cccccc", paddingVertical: 2.5 },
  hRow: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: "#222222", paddingBottom: 2.5, marginTop: 4 },
  c1: { width: "34%", paddingRight: 6 },
  c2: { width: "20%", paddingRight: 6 },
  c3: { width: "46%" },
  bold: { fontFamily: "Helvetica-Bold" },
  bullet: { flexDirection: "row", marginTop: 2.5, paddingRight: 4 },
  dot: { width: 10 },
  bText: { flex: 1, textAlign: "justify" },
  foot: { position: "absolute", bottom: 24, left: 52, right: 52, fontSize: 7.6, color: "#777777", textAlign: "center" },
});

function B({ children }: { children: string }) {
  return <View style={s.bullet}><Text style={s.dot}>•</Text><Text style={s.bText}>{children}</Text></View>;
}

function Row({ a, b, c, head = false }: { a: string; b: string; c: string; head?: boolean }) {
  const st = head ? [s.hRow] : [s.row];
  const tx = head ? s.bold : undefined;
  return (
    <View style={st} wrap={false}>
      <Text style={[s.c1, tx].filter(Boolean) as never}>{a}</Text>
      <Text style={[s.c2, tx].filter(Boolean) as never}>{b}</Text>
      <Text style={[s.c3, tx].filter(Boolean) as never}>{c}</Text>
    </View>
  );
}

function Doc() {
  return (
    <Document title="TalentLaunch - Algorithms and Methodology" author="Yash Varpe" subject="Final Year Project Methodology">
      <Page size="A4" style={s.page}>
        <Text style={s.title}>TalentLaunch: Algorithms and Methodology</Text>
        <Text style={s.sub}>An Evidence-Grounded, Candidate-Side Resume Intelligence System</Text>
        <Text style={s.meta}>Yash Varpe | B.E. Information Technology | PDEA&apos;s College of Engineering, Manjari, Pune (SPPU)</Text>
        <View style={s.rule} />

        <Text style={s.h1}>1. Problem Statement and Research Gap</Text>
        <Text style={s.p}>
          Applicant Tracking Systems (ATS) parse and rank resumes before any human reviewer sees them. Existing
          literature addresses this almost entirely from the recruiter side: parsing, ranking, and shortlisting
          candidates on behalf of the employer. The candidate receives no feedback and no explanation for rejection.
        </Text>
        <Text style={s.p}>
          TalentLaunch inverts this pipeline. The same parsing and scoring machinery is turned toward the applicant,
          producing explainable, evidence-grounded diagnostics with prioritized corrective actions. Two design
          constraints distinguish it from prior work: (i) no generated claim may be presented without a traceable
          evidence source, and (ii) no AI-generated rewrite is applied without explicit user approval.
        </Text>

        <Text style={s.h1}>2. System Architecture</Text>
        <Text style={s.code}>
          {`Upload (PDF/DOCX)
   -> A1  Document Extraction  (unpdf | mammoth | tesseract.js OCR fallback)
   -> A2  Section Segmentation and Structuring  (heuristic rules)
   -> A3  Canonical Resume Document  (versioned JSON schema)
   -> A4  ATS Format Validation      -+
   -> A5  Skill Evidence Matching     |
   -> A6  Weighted Category Scoring   +-> Explainable Report
   -> A7  Job Match Scoring (optional)|
   -> A8  Cross-Source Verification   |
   -> A9  Timeline Consistency       -+
   -> A10 LLM Rewrite Generation  ->  Human Approval  ->  Versioned Draft`}
        </Text>

        <Text style={s.h1}>3. Algorithms</Text>

        <Text style={s.h2}>A1. Multi-Modal Document Extraction with Selective OCR</Text>
        <Text style={s.p}>
          PDF text is extracted with unpdf (text items plus hyperlink targets preserved); DOCX with mammoth. A
          per-page confidence heuristic decides whether a page needs OCR fallback, rather than running OCR on the
          whole document. Only pages that fail the confidence test are rasterized and passed to tesseract.js
          (v7.0.0), bounded by a MAX_OCR_PAGES limit to keep worst-case latency finite.
        </Text>

        <Text style={s.h2}>A2. Heuristic Section Segmentation</Text>
        <Text style={s.p}>
          Flattened extraction text is re-segmented into a document tree. Section headings are recognized against a
          dictionary; within Experience and Project sections, run-on lines are split at action-verb boundaries into
          discrete bullets; skill blocks are split at single-word category labels (Languages:, Frameworks:) so
          grouped skills survive as separate lines instead of one unreadable block.
        </Text>

        <Text style={s.h2}>A3. Canonical Resume Document</Text>
        <Text style={s.p}>
          Output is a versioned JSON schema with provenance: each extracted field records its source references,
          a confidence score, and a confirmation status (extracted vs. user_confirmed). This provenance layer is
          what allows every later score to be traced back to an exact line of the source document.
        </Text>

        <Text style={s.h2}>A4. ATS Format Validation</Text>
        <Text style={s.p}>
          Rules derived from published ATS parser behaviour, encoded as a pure validator. Headings are canonicalized
          (lowercased, punctuation stripped, whitespace collapsed) and resolved against a dictionary of standard
          headings and their aliases. Unrecognized headings receive a suggested replacement computed by token
          overlap against the dictionary, so the fix names a concrete target instead of generic advice.
        </Text>
        <B>NONSTANDARD_HEADING (warning) - the ATS may drop the entire section beneath an unrecognized heading.</B>
        <B>CONTACT_IN_HEADER (critical) - many parsers never read page headers or footers.</B>
        <B>IMAGE_TRAPPED_TEXT (critical) - text inside a graphic is unrecoverable by any parser.</B>
        <B>AMBIGUOUS_COLUMN_ORDER (warning) - multi-column layouts can interleave into nonsense.</B>

        <Text style={s.h2}>A5. Word-Boundary Skill Matching</Text>
        <Text style={s.p}>
          Naive substring matching produces false positives that corrupt every downstream score: &quot;Java&quot;
          matches inside &quot;JavaScript&quot;, and the single-character skill &quot;R&quot; matches nearly every
          word. Matching therefore uses per-skill regular expressions with custom boundary classes that treat
          &apos;+&apos;, &apos;#&apos; and &apos;.&apos; as skill characters, correctly isolating C++, Node.js and R.
          Both presence (textHasSkill) and frequency (countSkill) are computed, since ATS ranking weighs term frequency.
        </Text>

        <Text style={s.h2}>A6. Weighted Multi-Factor Scoring</Text>
        <Text style={s.p}>
          Two complementary engines run over the same canonical document. The deterministic checker produces
          category scores; the intelligence engine produces fixed-methodology factor scores with confidence
          intervals and applicability states (scored, insufficient_evidence, not_connected, not_applicable), so an
          unavailable data source is reported as unknown rather than silently scored as zero.
        </Text>
        <Row head a="Intelligence category" b="Weight" c="What it measures" />
        <Row a="Impact and Evidence" b="20" c="Outcome, ownership, scope, measurable results" />
        <Row a="ATS Interoperability" b="15" c="Extraction fidelity, reading order, structure" />
        <Row a="Content and Writing" b="15" c="Clarity, specificity, agency, mechanics" />
        <Row a="Skill Evidence and Depth" b="15" c="Skills supported by real experience" />
        <Row a="Project Quality" b="15" c="Problem scope, depth, outcome, evidence links" />
        <Row a="Structure and Completeness" b="10" c="Expected sections, hierarchy, date consistency" />
        <Row a="Career Narrative" b="5" c="Progression and timeline coherence" />
        <Row a="Professional Basics" b="5" c="Identity, contact, positioning, links" />
        <Text style={[s.p, { marginTop: 6 }] as never}>
          Category score = (sum of earned factor points / sum of applicable maximum points) x 100. The overall score
          is the weighted mean over applicable categories, renormalized when a category is not applicable.
        </Text>

        <Text style={s.h2}>A7. Directional Job-Match Scoring</Text>
        <Text style={s.p}>
          Job fit decomposes into four bounded components: skill match (40), semantic similarity (30), keyword
          coverage (20), and experience match (10). Keyword coverage is computed as directional recall of
          job-description terms found in the resume, not as symmetric Jaccard similarity. This matters: Jaccard
          penalizes a resume for containing relevant material the job description happens not to mention, which
          empirically capped achievable scores near 74 and made the metric unusable as improvement feedback.
        </Text>
        <Text style={s.code}>{`jdRecall = |terms(JD) INTERSECT terms(Resume)| / |terms(JD)|`}</Text>

        <Text style={s.h2}>A8. Cross-Source Evidence Verification</Text>
        <Text style={s.p}>
          Claims asserted on the resume are cross-checked against connected public sources (GitHub repositories,
          LinkedIn profile content supplied by the user, portfolio site). Skills are classified as proven
          (claimed and externally corroborated), weak (claimed with thin support), orphan (listed but absent from
          any experience or project), or hidden (demonstrated in evidence but missing from the skills section).
          This is the component with no direct analogue in the reviewed literature.
        </Text>

        <Text style={s.h2}>A9. Timeline Consistency Analysis</Text>
        <Text style={s.p}>
          Date tokens are parsed to ordinal month values and ranges are checked for reversal (end before start),
          future dating, unexplained gaps beyond a threshold, and overlapping concurrent roles. Findings are
          reported with the exact entries that triggered them.
        </Text>

        <Text style={s.h2}>A10. Grounded LLM Rewrite Generation with Human Approval</Text>
        <Text style={s.p}>
          Rewrites are produced by a dual-provider layer (Google Gemini 2.5 Flash as primary, Anthropic Claude as
          secondary) constrained to a declared JSON schema with required fields, so malformed output is rejected
          rather than rendered. Prompts are constrained to the resume text and facts the user has explicitly
          confirmed; the system is instructed never to invent a numeric metric, emitting a placeholder for the user
          to complete instead. Every suggestion is surfaced as a before/after difference that the user must
          approve; rejected suggestions never modify the stored document. Provider exhaustion raises a retryable
          busy state rather than silently degrading to lower-quality output.
        </Text>

        <Text style={s.h1}>4. Technology Stack</Text>
        <Row head a="Layer" b="Technology" c="Role in the system" />
        <Row a="Frontend" b="Next.js 16, React 19" c="App Router, server components, typed UI" />
        <Row a="Language" b="TypeScript (strict)" c="End-to-end type safety across the pipeline" />
        <Row a="Extraction" b="unpdf, mammoth, tesseract.js" c="PDF text and links, DOCX, selective OCR" />
        <Row a="Data" b="PostgreSQL (Supabase)" c="Row-level security, versioned documents, audit log" />
        <Row a="Auth" b="Clerk" c="Session and identity management" />
        <Row a="AI" b="Gemini 2.5 Flash, Claude" c="Schema-constrained generation with fallback" />
        <Row a="Export" b="@react-pdf/renderer, docx" c="ATS-safe output with a real text layer" />

        <Text style={s.h1}>5. Relationship to the Base Literature</Text>
        <Row head a="Source" b="Adopted" c="Extended in this work" />
        <Row a="LLM Agents in Recruitment (2024)" b="Agent framework" c="Turned candidate-side; every output requires user approval" />
        <Row a="Enhanced Resume Screening, S-BERT (IJACSA 2024)" b="Semantic scoring" c="Directional recall replaces symmetric similarity" />
        <Row a="conSultantBERT (Randstad)" b="Semantic matching" c="Combined with deterministic rules for explainability" />
        <Row a="Survey of AI for Talent Analytics" b="Field taxonomy" c="Positions this work in the candidate-side gap" />
        <Row a="Disability Bias in GPT Screening (FAccT 2024)" b="Bias evidence" c="Motivates the human-approval constraint" />

        <Text style={s.h1}>6. Evaluation Approach</Text>
        <B>Determinism: rule-based checks are unit tested; identical input yields an identical score.</B>
        <B>Parse fidelity: generated exports are re-parsed and asserted to recover all standard headings and contact fields.</B>
        <B>Format safety: exported documents are validated against the A4 rule set and must report zero critical violations.</B>
        <B>Improvement measurement: score is recomputed after an approved rewrite, and the measured delta is shown to the user rather than a predicted one.</B>

        <Text style={s.foot} fixed>
          TalentLaunch - Algorithms and Methodology | Yash Varpe | github.com/YashVarpe05 | talentlaunch-app.vercel.app
        </Text>
      </Page>
    </Document>
  );
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const file = path.join(OUT_DIR, "TalentLaunch_Algorithms_and_Methodology.pdf");
  await renderToFile(<Doc />, file);
  console.log("WROTE", file);
}

main().catch((e) => { console.error(e); process.exit(1); });
