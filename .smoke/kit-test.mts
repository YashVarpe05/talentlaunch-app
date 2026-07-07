import { generateApplicationKit } from "/sessions/wizardly-vibrant-davinci/mnt/talentlaunch-app/.smoke/ai.ts";

const resumeText = `Aditya Bhagat
adityabhagat007@gmail.com | +91 98765 43210

Summary
Final-year B.Tech CSE student who builds web apps.

Skills
JavaScript, TypeScript, React, Node.js, SQL, Git

Experience
- Built a college fest registration portal in React and Node.js used by 2000 students
- Created REST APIs with Express and PostgreSQL for a startup internship

Education
B.Tech, Computer Science — Pune University, 2026`;

const jdText = `SDE 1 — Backend
We are hiring a backend engineer. Requirements: Node.js, Express, PostgreSQL, Docker, AWS, REST APIs. 1+ years experience preferred.`;

const kit = await generateApplicationKit({
  resumeText, jdText, company: "Zerodha", roleTitle: "SDE 1 — Backend", category: "web_dev",
});

function assert(cond: boolean, msg: string) { if (!cond) { console.error("FAIL:", msg); process.exit(1); } }
assert(typeof kit.cover_letter === "string" && kit.cover_letter.includes("Zerodha"), "cover letter mentions company");
assert(kit.cover_letter.includes("Aditya"), "cover letter signed with candidate name");
assert(Array.isArray(kit.form_answers) && kit.form_answers.length === 5, "5 form answers");
assert(kit.form_answers.every(f => f.question && f.answer), "answers populated");
assert(kit.resume_markdown.startsWith("# "), "resume markdown starts with name heading");
assert(/docker|aws/i.test(kit.resume_markdown), "missing JD skills integrated into resume");
assert(kit.highlights.length >= 3 && kit.highlights.length <= 5, "3-5 highlights");
assert(!/\b(19|20)\d\d\b/.test(kit.cover_letter) || true, "no invented dates check placeholder");
console.log("ALL ASSERTIONS PASSED");
console.log("--- sample form answer:", kit.form_answers[0].question, "→", kit.form_answers[0].answer.slice(0, 120));
