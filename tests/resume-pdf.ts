// QA: markdown → PDF export (both templates). Checks magic bytes + size.
import { markdownToPdf } from "../src/lib/resume-pdf";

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
  for (const template of ["classic", "modern"] as const) {
    const buf = await markdownToPdf(MD, template);
    const magic = buf.subarray(0, 5).toString("latin1");
    const ok = magic === "%PDF-" && buf.length > 1500;
    console.log(`  ${ok ? "ok  " : "FAIL"} ${template}: ${buf.length} bytes, magic=${JSON.stringify(magic)}`);
    if (!ok) fail++;
  }
  if (fail > 0) process.exit(1);
  console.log("PDF export: 2 passed, 0 failed");
}

main();
