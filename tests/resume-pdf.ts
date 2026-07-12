// QA: markdown → PDF export (both templates). Checks magic bytes + size.
import assert from "node:assert/strict";
import { markdownToPdf, parseResumePdfOptions } from "../src/lib/resume-pdf";
import { buildRuleReport } from "../src/lib/resume-checker";
import { resumeReportToPdf } from "../src/lib/resume-report-pdf";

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
  const report = buildRuleReport({
    resumeText: MD,
    file: { filename: "aditya_resume.pdf", sizeBytes: 120000, mime: "application/pdf" },
  });
  const reportBuf = await resumeReportToPdf(report, "aditya_resume.pdf");
  const reportMagic = reportBuf.subarray(0, 5).toString("latin1");
  const reportOk = reportMagic === "%PDF-" && reportBuf.length > 1500;
  console.log(`  ${reportOk ? "ok  " : "FAIL"} checker report: ${reportBuf.length} bytes, magic=${JSON.stringify(reportMagic)}`);
  if (!reportOk) fail++;
  if (fail > 0) process.exit(1);
  console.log("PDF export: 5 passed, 0 failed");
}

main();
