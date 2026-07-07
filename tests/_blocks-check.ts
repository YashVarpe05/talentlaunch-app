import { markdownToBlocks, blocksToMarkdown, inlineMdToHtml, inlineHtmlToMd } from "../src/lib/resume-blocks";

let pass = 0, fail = 0;
const check = (n: string, ok: boolean, extra?: unknown) => {
  if (ok) { pass++; console.log("  ok  ", n); }
  else { fail++; console.log("  FAIL", n, extra ?? ""); }
};

const MD = `# Aditya Bhagat
adityabhagat007@gmail.com | +91 98765 43210 | linkedin.com/in/aditya

## Professional Summary
Final-year CS student focused on **React** and Node.js.

## Experience
- Built a **React** dashboard used by 2,000 students
- Developed REST APIs with Node.js and PostgreSQL

## Skills
Python, JavaScript, TypeScript, React

## Education
B.Tech Computer Science, Pune University — 2022-2026
`;

const blocks = markdownToBlocks(MD);
console.log("  blocks:", blocks.map(b => `${b.type}:${b.text.slice(0,20)}`).join(" | "));
check("name block first", blocks[0].type === "name" && blocks[0].text === "Aditya Bhagat");
check("contact block second", blocks[1].type === "contact");
check("heading blocks present", blocks.filter(b => b.type === "heading").length === 4, blocks.filter(b=>b.type==="heading").length);
check("bullets preserved", blocks.filter(b => b.type === "bullet").length === 2);
check("bold preserved in bullet", blocks.some(b => b.type === "bullet" && b.text.includes("**React**")));

// Round-trip stability: md → blocks → md → blocks should be identical blocks
const md2 = blocksToMarkdown(blocks);
const blocks2 = markdownToBlocks(md2);
const sig = (bs: typeof blocks) => bs.map(b => `${b.type}|${b.depth}|${b.text}`).join("\n");
check("round-trip stable", sig(blocks) === sig(blocks2), "\n--- md2 ---\n" + md2);

// Nested bullets
const NESTED = `## Projects
- **Tech Fest Site** (React)
  - Served 2,000 attendees
  - Used Git for version control
`;
const nb = markdownToBlocks(NESTED);
check("nested bullet depth", nb.some(b => b.type === "bullet" && b.depth === 1), nb.map(b=>`${b.type}:${b.depth}`));
const nb2 = markdownToBlocks(blocksToMarkdown(nb));
check("nested round-trip stable", sig(nb) === sig(nb2), blocksToMarkdown(nb));

// Inline md ↔ html
check("md→html bold", inlineMdToHtml("Built **React** app") === "Built <strong>React</strong> app");
check("html→md bold", inlineHtmlToMd("Built <strong>React</strong> app") === "Built **React** app");
check("html→md strips unknown tags", inlineHtmlToMd('a <span style="x">b</span> c') === "a b c");
check("html escapes then restores &", inlineMdToHtml("A & B").includes("&amp;"));
check("round-trip inline", inlineHtmlToMd(inlineMdToHtml("Use **C++** & Go")) === "Use **C++** & Go");

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
