import assert from "node:assert/strict";
import JSZip from "jszip";
import { extractResumeDocument, shouldUseResumeOcr } from "../src/lib/resume-document-extractors";
import { parseResumeFile, parseResumeTextDocument } from "../src/lib/resume-parser";
import type { ResumeDirLine } from "../src/lib/resume-parser-types";
import { markdownToPdf } from "../src/lib/resume-pdf";

const RESUME = `Yash Varpe
yash@example.com | +91 9876543210 | linkedin.com/in/yash | github.com/yash

Professional Summary
Software engineer building reliable data products.

Experience
Software Engineer Intern | Example Labs | Jan 2025 - Present
- Built a TypeScript dashboard used by 500 students.
- Reduced report latency by 35% through PostgreSQL query optimization.

Projects
Application Tracker
- Designed a React application with accessible forms and automated tests.

NOVA | NLP, VADER, BART-MNLI
- Built a production-grade AI chatbot with an end-to-end NLP pipeline.

Skills
TypeScript, React, PostgreSQL, Playwright

Education
B.Tech Computer Science | Example University | 2022 - 2026`;

async function docxFixture(): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>');
  zip.file("word/document.xml", `<?xml version="1.0" encoding="UTF-8"?>
    <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
      <w:body>
        <w:p><w:r><w:t>Yash Varpe</w:t></w:r></w:p>
        <w:p><w:hyperlink r:id="rId1"><w:r><w:t>github.com/yash</w:t></w:r></w:hyperlink><w:r><w:t> | yash@example.com</w:t></w:r></w:p>
        <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Experience</w:t></w:r></w:p>
        <w:p><w:r><w:t>Software Engineer Intern | Example Labs | Jan 2025 - Present</w:t></w:r></w:p>
        <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>Built a TypeScript API used by 500 students.</w:t></w:r></w:p>
        <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Skills</w:t></w:r></w:p>
        <w:p><w:r><w:t>TypeScript, PostgreSQL, Docker</w:t></w:r></w:p>
        <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Education</w:t></w:r></w:p>
        <w:tbl><w:tr><w:tc><w:p><w:r><w:t>B.Tech Computer Science</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Example University | 2022 - 2026</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
      </w:body>
    </w:document>`);
  zip.file("word/_rels/document.xml.rels", `<?xml version="1.0" encoding="UTF-8"?>
    <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
      <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://github.com/yash" TargetMode="External"/>
    </Relationships>`);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

function sparseLine(text: string): ResumeDirLine {
  return {
    id: "line-test", pageNumber: 1, order: 0, text, normalizedText: text.toLowerCase(), method: "pdf_native",
    confidence: 0.2, boundingBox: null, fontSize: null, fontFamily: null, styleName: null,
    isListItem: false, listLevel: 0, region: "body", linkTargets: [],
  };
}

async function main() {
  const textResult = parseResumeTextDocument(RESUME, {
    documentId: "00000000-0000-4000-8000-000000000001",
    originalName: "Yash Resume.pdf",
    importedAt: "2026-07-10T00:00:00.000Z",
  });
  assert.equal(textResult.document.basics.name, "Yash Varpe");
  assert.equal(textResult.document.basics.email, "yash@example.com");
  assert.ok(textResult.document.basics.links?.some((link) => link.type === "github"));
  assert.ok(textResult.document.experience?.length);
  assert.ok(textResult.document.education?.length);
  assert.ok(textResult.document.projects?.length);
  assert.deepEqual(textResult.document.projects?.map((project) => project.name), ["Application Tracker", "NOVA | NLP, VADER, BART-MNLI"]);
  assert.equal(textResult.document.customSections?.some((section) => section.title.startsWith("NOVA")), false);
  assert.ok(textResult.document.skills?.some((skill) => skill.canonicalName === "TypeScript"));
  assert.ok(textResult.timeline.length >= 2);
  assert.equal(textResult.validation.schemaValid, true);
  assert.ok(textResult.confidence.overall > 0 && textResult.confidence.overall <= 1);
  assert.ok(Object.keys(textResult.fieldProvenance).includes("/basics/name"));

  const onboardingResult = parseResumeTextDocument(`# Yash Varpe
Full Stack Developer
yash@example.com | linkedin.com/in/yash

## Education
PDEA's College of Engineering, Manjari(Bk.) Bachelor of Engineering - BE, Information Technology · (September 2024 - June 2027)`);
  assert.equal(onboardingResult.document.basics.headline, "Full Stack Developer");
  assert.equal(onboardingResult.document.education?.[0]?.institution, "PDEA's College of Engineering, Manjari(Bk.)");
  assert.equal(onboardingResult.document.education?.[0]?.credential, "Bachelor of Engineering - BE");
  assert.equal(onboardingResult.document.education?.[0]?.fieldOfStudy, "Information Technology");

  const builderMarkdownResult = parseResumeTextDocument(`# Yash Varpe
Full Stack Developer
yash@example.com

## Projects
**NOVA** | NLP, VADER, BART-MNLI
- Built a production-grade AI chatbot with an end-to-end NLP pipeline.`);
  assert.equal(builderMarkdownResult.document.projects?.[0]?.name, "NOVA | NLP, VADER, BART-MNLI");

  const docx = await docxFixture();
  const extractedDocx = await extractResumeDocument(docx, "docx");
  assert.equal(extractedDocx.dir.pages[0].method, "docx_ooxml");
  assert.ok(extractedDocx.dir.pages[0].lines.some((line) => line.styleName === "Heading1"));
  assert.ok(extractedDocx.dir.pages[0].lines.some((line) => line.isListItem));
  assert.ok(extractedDocx.dir.pages[0].lines.some((line) => line.region === "table"));
  assert.ok(extractedDocx.dir.links.includes("https://github.com/yash"));
  const docxResult = await parseResumeFile(docx, "docx", { documentId: "00000000-0000-4000-8000-000000000002" });
  assert.equal(docxResult.document.basics.name, "Yash Varpe");
  assert.ok(docxResult.document.experience?.[0]?.bullets.length);

  const pdf = await markdownToPdf(`# Yash Varpe
yash@example.com | +91 9876543210

## Experience
Software Engineer Intern | Example Labs | Jan 2025 - Present
- Built a TypeScript dashboard used by 500 students.

## Skills
TypeScript, React, PostgreSQL

## Education
B.Tech Computer Science | Example University | 2022 - 2026`);
  const pdfResult = await parseResumeFile(new Uint8Array(pdf), "pdf", { documentId: "00000000-0000-4000-8000-000000000003" });
  assert.equal(pdfResult.dir.fileKind, "pdf");
  assert.ok(pdfResult.documentText.includes("Yash Varpe"));
  assert.ok(pdfResult.routeSummary.every((route) => route.selectedMethod === "pdf_native"));

  assert.equal(shouldUseResumeOcr([]).needed, true);
  assert.equal(shouldUseResumeOcr([sparseLine("x")]).needed, true);
  assert.equal(shouldUseResumeOcr([sparseLine("This searchable native text layer contains enough readable letters for a normal resume page.")]).needed, false);

  console.log("resume parser tests passed");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
