// QA: markdown → PDF export (both templates). Checks magic bytes + size.
import assert from "node:assert/strict";
import JSZip from "jszip";
import { extractText } from "unpdf";
import { markdownToPdf, parseResumePdfOptions, resumeDocumentToPdf } from "../src/lib/resume-pdf";
import { resumeDocumentToDocx } from "../src/lib/resume-docx";
import { buildRuleReport } from "../src/lib/resume-checker";
import { resumeReportToPdf } from "../src/lib/resume-report-pdf";
import { buildCanonicalResumeDocument } from "../src/lib/resume-foundation";
import { verifyResumeExport, verifyResumeExports } from "../src/lib/resume-export-verification";
import { normalizeBuilderSettings, RESUME_TEMPLATES } from "../src/lib/resume-templates";
import { parseResumeFile } from "../src/lib/resume-parser";

const MD = `# Aditya Bhagat
adityabhagat007@gmail.com | +91 98765 43210 | linkedin.com/in/aditya-bhagat

## Experience
**Web Developer Intern — Acme Labs** (Jan 2025 – Jun 2025)
- Built a **React** dashboard used by 2,000 students, reducing support tickets 35%
- Developed REST APIs with Node.js and PostgreSQL handling 10k requests/day

## Skills
Python, JavaScript, TypeScript, React, Next.js, Node.js, PostgreSQL, Docker

## Projects
*   **College Tech Fest Website (React)**
    *   Developed a responsive site serving [N] attendees
    *   Managed version control using Git
*   **Student Marks Sorter (Python)**
    *   Automated sorting of [N] student records

## Education
B.Tech Computer Science, Pune University — 2022 – 2026 (CGPA 8.4)
`;

const ATS_READY_MD = `# Asha Rao

Full Stack Engineer

asha.rao@example.com | +91 98765 43210 | Pune, India | https://linkedin.com/in/asha-rao | https://github.com/asharao

## Professional Summary

Full Stack Engineer building accessible web products and reliable application services with React, TypeScript, Node.js, PostgreSQL, and Docker. Owns features from user research and API design through automated testing, deployment, and production monitoring.

## Skills

React, TypeScript, JavaScript, Next.js, Node.js, Express, PostgreSQL, REST APIs, Docker, GitHub Actions, Playwright, Accessibility

## Experience

**Full Stack Engineering Intern** | Launch Labs Pvt. Ltd. | Pune, India | Jan 2025 - Present

- Built a React and TypeScript application workflow used by 420 students each month, reducing manual status follow-ups by 31% through clear progress states and automated notifications.
- Designed six versioned REST API endpoints with Node.js, Express, and PostgreSQL, validating 12,000 monthly requests and reducing duplicate submissions by 24%.
- Implemented Playwright regression coverage for 18 critical user journeys and added GitHub Actions checks, preventing five confirmed release regressions before deployment.
- Owned accessibility remediation across forms and navigation, resolving 36 keyboard and labeling issues and meeting the team's WCAG 2.1 AA release checklist.

**Web Development Trainee** | Campus Technology Cell | Pune, India | Jun 2024 - Dec 2024

- Developed a responsive event registration portal for 1,800 students using Next.js and PostgreSQL, replacing spreadsheet-based intake with validated digital records.
- Improved page delivery by optimizing images, caching static assets, and removing blocking scripts, reducing median load time from 3.2 seconds to 1.8 seconds.
- Documented deployment and incident recovery steps for four student maintainers, enabling independent releases and reducing handoff time during events.

## Projects

**Application Tracker** | Lead Developer | Feb 2025 - May 2025 | React, TypeScript, Node.js, PostgreSQL, Docker | https://github.com/asharao/application-tracker

Built a job application platform that helps early-career candidates organize role requirements, deadlines, documents, and interview preparation in one searchable workflow.

- Designed normalized PostgreSQL data models and role-based API policies for applications, reminders, documents, and status history.
- Added 42 unit and integration tests plus Docker-based local setup, keeping core workflows reproducible across development environments.
- Shipped filtering and reminder workflows used in 260 tracked applications during a campus pilot, helping participants identify overdue follow-ups.

**Accessible Component Audit** | Developer | Sep 2024 - Nov 2024 | TypeScript, Playwright, Axe | https://github.com/asharao/component-audit

Created a command-line audit tool that checks reusable web components for keyboard access, accessible names, and common interaction regressions.

- Integrated Playwright and Axe checks across 64 component states and generated actionable reports linked to exact failing selectors.
- Reduced repeated manual review work by documenting reproducible fixes and prioritizing failures by user impact and release risk.

## Education

**Bachelor of Engineering** | Information Technology | Pune University | Pune, India | 2022 - 2026 | CGPA 8.6/10

- Completed coursework in data structures, database systems, operating systems, computer networks, and software engineering.
`;

async function main() {
  let fail = 0;
  const parsedOptions = parseResumePdfOptions({ templateId: "tech-modern", template: "invalid", fontSize: "large", contactAlignment: "right" });
  assert.equal(parsedOptions.templateId, "tech-modern");
  assert.equal(parsedOptions.fontSize, "large");
  assert.equal(parsedOptions.contactAlignment, "right");
  assert.equal(Object.hasOwn(parsedOptions, "template"), false);

  for (const template of ["classic", "modern"] as const) {
    const buf = await markdownToPdf(MD, template);
    const magic = buf.subarray(0, 5).toString("latin1");
    const ok = magic === "%PDF-" && buf.length > 1500;
    console.log(`  ${ok ? "ok  " : "FAIL"} ${template}: ${buf.length} bytes, magic=${JSON.stringify(magic)}`);
    if (!ok) fail++;
  }
  const styledBuf = await markdownToPdf(MD, {
    templateId: "executive-polished",
    template: "classic",
    density: "spacious",
    font: "droid",
    bulletStyle: "decimal",
    margin: "wide",
    lineHeight: "relaxed",
    headingCase: "normal",
    headingStyle: "shaded",
    rulePosition: "above",
    fontSize: "large",
    contactAlignment: "right",
  });
  const styledMagic = styledBuf.subarray(0, 5).toString("latin1");
  const styledOk = styledMagic === "%PDF-" && styledBuf.length > 1500;
  console.log(`  ${styledOk ? "ok  " : "FAIL"} styled: ${styledBuf.length} bytes, magic=${JSON.stringify(styledMagic)}`);
  if (!styledOk) fail++;
  const templateBuf = await markdownToPdf(MD, {
    templateId: "tech-modern",
    density: "compact",
    bulletStyle: "dash",
  });
  const templateMagic = templateBuf.subarray(0, 5).toString("latin1");
  const templateOk = templateMagic === "%PDF-" && templateBuf.length > 1500;
  console.log(`  ${templateOk ? "ok  " : "FAIL"} template-id: ${templateBuf.length} bytes, magic=${JSON.stringify(templateMagic)}`);
  if (!templateOk) fail++;
  const canonical = buildCanonicalResumeDocument(MD, { source: "builder" }).document;
  const canonicalBuf = await resumeDocumentToPdf(canonical, { templateId: "engineering" });
  const extracted = await extractText(new Uint8Array(canonicalBuf), { mergePages: true });
  assert.match(extracted.text, /Aditya Bhagat/);
  assert.match(extracted.text, /Web Developer Intern/);
  assert.match(extracted.text, /Jan 2025/);
  const extractedLower = extracted.text.toLowerCase();
  assert.ok(extractedLower.indexOf("aditya bhagat") < extractedLower.indexOf("experience"), "PDF extraction must preserve header before sections");
  assert.equal(extracted.totalPages, 1, "compact engineering fixture should fit one A4 page");
  assert.doesNotMatch(extracted.text, /æ|�/, "PDF must not contain broken bullet glyphs");
  console.log(`  ok   canonical ATS text extraction: ${extracted.totalPages} page(s)`);
  const readyDocument = buildCanonicalResumeDocument(ATS_READY_MD, { source: "builder" }).document;
  const verification = await verifyResumeExport({
    document: readyDocument,
    settings: normalizeBuilderSettings({ templateId: "ats-clean" }),
    targetRole: "Full Stack Engineer",
  });
  const verificationPdf = await resumeDocumentToPdf(readyDocument, normalizeBuilderSettings({ templateId: "ats-clean" }));
  const reparsed = await parseResumeFile(new Uint8Array(verificationPdf), "pdf", { source: "builder" });
  assert.equal(reparsed.document.basics.name, "Asha Rao", "name and headline must remain separate after PDF extraction");
  assert.equal(reparsed.document.basics.headline, "Full Stack Engineer", "headline must survive the PDF round trip");
  assert.equal(reparsed.document.projects?.length, 2, "project entries must survive the PDF round trip");
  assert.match(reparsed.document.experience?.[0]?.bullets[0]?.text ?? "", /automated notifications/, "wrapped bullets must be reconstructed");
  assert.equal(reparsed.document.basics.links?.some((link) => link.url.includes("application-tracker")), false, "project links must not leak into contact links");
  assert.ok(reparsed.document.projects?.[0]?.links.some((link) => link.url.includes("application-tracker")), "project links must remain attached to their project");
  assert.doesNotMatch(reparsed.documentText, /\|\s*\|/, "template output must not expose empty parser separators");
  assert.equal(reparsed.document.sections.some((section) => section.heading.startsWith("Technologies:")), false, "technology detail must not become a section heading");
  assert.equal(verification.selectableText, true);
  assert.equal(verification.parseVerified, true);
  assert.ok(verification.textRetention >= 97, `expected at least 97% text retention, received ${verification.textRetention}%`);
  assert.equal(verification.sections.retained, verification.sections.total);
  assert.equal(verification.contacts.retained, verification.contacts.total);
  assert.ok(verification.score != null && verification.score >= 90, `expected a verified 90+ fixture, received ${verification.score}`);
  console.log(`  ok   closed-loop ATS verification: ${verification.score}/100, ${verification.textRetention}% text retained`);
  const verificationBundle = await verifyResumeExports({
    document: readyDocument,
    settings: normalizeBuilderSettings({ templateId: "ats-clean" }),
    targetRole: "Full Stack Engineer",
  });
  assert.ok(verificationBundle.draft.score != null && verificationBundle.draft.score >= 90);
  assert.equal(verificationBundle.pdf.format, "pdf");
  assert.equal(verificationBundle.docx.format, "docx");
  assert.equal(verificationBundle.pdf.certified, true);
  assert.equal(verificationBundle.docx.certified, true);
  assert.equal(verificationBundle.pdf.links.retained, verificationBundle.pdf.links.total);
  assert.equal(verificationBundle.docx.links.retained, verificationBundle.docx.links.total);
  assert.equal(verificationBundle.verified90Plus, true);
  console.log(`  ok   paired export verification: draft ${verificationBundle.draft.score}, PDF ${verificationBundle.pdf.score}, DOCX ${verificationBundle.docx.score}`);

  for (const template of RESUME_TEMPLATES) {
    const settings = normalizeBuilderSettings(template);
    const bundle = await verifyResumeExports({ document: readyDocument, settings, targetRole: "Full Stack Engineer" });
    assert.equal(bundle.pdf.certified, true, `${template.templateId} PDF must preserve parseable content and layout`);
    assert.equal(bundle.docx.certified, true, `${template.templateId} DOCX must preserve parseable content and links`);
    assert.equal(bundle.pdf.templateId, template.templateId);
    assert.equal(bundle.docx.templateId, template.templateId);
  }
  console.log(`  ok   template certification: ${RESUME_TEMPLATES.length} templates passed PDF and DOCX round trips`);

  const duplicateDocument = structuredClone(readyDocument);
  const duplicateBullet = structuredClone(duplicateDocument.experience![0].bullets[0]);
  duplicateBullet.id = crypto.randomUUID();
  duplicateDocument.experience![0].bullets.push(duplicateBullet);
  const duplicatePdf = await resumeDocumentToPdf(duplicateDocument, normalizeBuilderSettings({ templateId: "ats-clean" }));
  const duplicateExtracted = await extractText(new Uint8Array(duplicatePdf), { mergePages: true });
  assert.equal(duplicateExtracted.text.match(/automated notifications/g)?.length, 2, "repeated user bullets must not be silently removed from exports");

  const docx = await resumeDocumentToDocx(readyDocument, normalizeBuilderSettings({ templateId: "engineering" }));
  assert.equal(docx.subarray(0, 2).toString("latin1"), "PK");
  const docxZip = await JSZip.loadAsync(docx);
  const docxXml = await docxZip.file("word/document.xml")?.async("string") ?? "";
  const docxRelationships = await docxZip.file("word/_rels/document.xml.rels")?.async("string") ?? "";
  assert.doesNotMatch(docxXml, /<w:tbl\b|<w:txbxContent\b/, "DOCX templates must remain single-column and text-box free");
  assert.equal(Object.keys(docxZip.files).some((name) => /^word\/(?:header|footer)\d+\.xml$/i.test(name)), false, "contact details must stay in the document body");
  assert.match(docxXml, /<w:keepNext\b/);
  assert.match(docxXml, /w:val="Heading1"/);
  assert.match(docxRelationships, /linkedin\.com\/in\/asha-rao/);
  assert.match(docxRelationships, /github\.com\/asharao\/application-tracker/);
  const parsedDocx = await parseResumeFile(new Uint8Array(docx), "docx", { source: "builder" });
  assert.equal(parsedDocx.document.basics.name, "Asha Rao");
  assert.equal(parsedDocx.document.basics.headline, "Full Stack Engineer");
  assert.equal(parsedDocx.document.projects?.length, 2);
  assert.ok(parsedDocx.dir.links.some((link) => link.includes("linkedin.com/in/asha-rao")), "DOCX must preserve clickable profile links");
  console.log("  ok   DOCX semantic round trip and duplicate-content retention");

  const weakDocument = buildCanonicalResumeDocument(`# Sam Patel\n\nsam@example.com\n\n## Summary\n\nDeveloper.`, { source: "builder" }).document;
  const weakBundle = await verifyResumeExports({ document: weakDocument, settings: normalizeBuilderSettings({ templateId: "ats-clean" }) });
  assert.equal(weakBundle.verified90Plus, false, "a parse-safe export must not be mislabeled 90+ when evidence is weak");

  const longDocument = structuredClone(readyDocument);
  const sourceExperience = structuredClone(longDocument.experience![0]);
  longDocument.experience = Array.from({ length: 10 }, (_, index) => ({
    ...structuredClone(sourceExperience),
    id: crypto.randomUUID(),
    role: `Full Stack Engineer ${index + 1}`,
    bullets: sourceExperience.bullets.map((bullet) => ({ ...structuredClone(bullet), id: crypto.randomUUID(), text: `${bullet.text} Portfolio record ${index + 1}.` })),
  }));
  const longPdfVerification = await verifyResumeExport({ document: longDocument, settings: normalizeBuilderSettings({ templateId: "ats-clean" }), format: "pdf" });
  assert.equal(longPdfVerification.layout.pageFit, "long");
  assert.equal(longPdfVerification.parseVerified, true, "long PDFs should remain machine-readable even when their length needs review");
  assert.ok(longPdfVerification.warnings.some((warning) => /uses \d+ pages/.test(warning)));
  console.log("  ok   weak-score and long-document certification guards");
  const report = buildRuleReport({
    resumeText: MD,
    file: { filename: "aditya_resume.pdf", sizeBytes: 120000, mime: "application/pdf" },
  });
  const reportBuf = await resumeReportToPdf(report, "aditya_resume.pdf");
  const reportMagic = reportBuf.subarray(0, 5).toString("latin1");
  const reportOk = reportMagic === "%PDF-" && reportBuf.length > 1500;
  console.log(`  ${reportOk ? "ok  " : "FAIL"} checker report: ${reportBuf.length} bytes, magic=${JSON.stringify(reportMagic)}`);
  if (!reportOk) fail++;
  const reportExtracted = await extractText(new Uint8Array(reportBuf), { mergePages: true });
  assert.match(reportExtracted.text, /Your Score/i);
  assert.match(reportExtracted.text, /ATS Parse Rate/i);
  assert.match(reportExtracted.text, /Resume Tailoring/i);
  assert.match(reportExtracted.text, /FINDING|PASSED|REVIEW/);
  assert.doesNotMatch(reportExtracted.text, /Ã¦|ï¿½/, "checker report PDF must not contain broken glyphs");

  const denseReport = structuredClone(report);
  denseReport.jdMatchScore = 73;
  denseReport.categories[0].checks.push({
    id: "pdf-completeness-fixture",
    category: "content",
    title: "PDF Completeness Fixture",
    status: "fail",
    engine: "rule",
    summary: "Seven unique findings must remain in the exported report.",
    findingCount: 7,
    evidence: Array.from({ length: 6 }, (_, index) => ({ text: `Unique evidence ${index + 1}` })),
    items: Array.from({ length: 7 }, (_, index) => ({
      title: `Unique item ${index + 1}`,
      evidence: `Unique item evidence ${index + 1}`,
      status: "fail" as const,
    })),
    faqs: Array.from({ length: 3 }, (_, index) => ({
      q: `Unique PDF question ${index + 1}?`,
      a: `Unique PDF answer ${index + 1}.`,
    })),
    weight: 1,
  });
  const denseReportBuf = await resumeReportToPdf(denseReport, "dense_report.pdf");
  const denseReportExtracted = await extractText(new Uint8Array(denseReportBuf), { mergePages: true });
  assert.match(denseReportExtracted.text, /Unique evidence 6/, "PDF must not truncate evidence");
  assert.match(denseReportExtracted.text, /Unique item 7/, "PDF must not truncate finding items");
  assert.match(denseReportExtracted.text, /Unique PDF question 3/, "PDF must not truncate FAQs");
  assert.match(denseReportExtracted.text, /Current job-match score: 73%/, "PDF must use the compatibility job-match score fallback");
  assert.ok(denseReportExtracted.totalPages > 1, "dense report content should paginate instead of disappearing");
  if (fail > 0) process.exit(1);
  console.log("Resume export verification passed");
}

main();
