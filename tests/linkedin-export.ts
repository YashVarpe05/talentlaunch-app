import assert from "node:assert/strict";
import JSZip from "jszip";
import { linkedInArchiveToProfileText, parseLinkedInCsv } from "../src/lib/linkedin-export";
import { auditLinkedIn, parseLinkedIn } from "../src/lib/linkedin-parse";

async function main() {
const quoted = parseLinkedInCsv('Name,Description\n"AI, Platforms","Built a scoring tool\nused by recruiters"\n');
assert.equal(quoted[0]?.Name, "AI, Platforms");
assert.equal(quoted[0]?.Description, "Built a scoring tool\nused by recruiters");

const zip = new JSZip();
zip.file(
  "Profile.csv",
  'First Name,Last Name,Headline,Summary,Geo Location\nYash,Varpe,"Full Stack Developer | React | AI","I build measurable AI and web products for recruiting teams.","Pune, India"\n',
);
zip.file(
  "Positions.csv",
  'Company Name,Title,Description,Location,Started On,Finished On\nTalent Launch,Software Engineer,"Built React and TypeScript workflows used by 1200 candidates.",Remote,Jan 2025,Jun 2025\n',
);
zip.file("Skills.csv", "Name\nReact\nTypeScript\nNode.js\nPostgreSQL\nAI\n");
zip.file("Education.csv", "School Name,Degree Name,Field Of Study,Start Date,End Date\nPune University,B.Tech,Computer Science,2022,2026\n");
zip.file("Projects.csv", "Title,Description,Url\nResume Workbench,ATS checker and editor,https://example.com\n");
zip.file("Connections.csv", "First Name,Last Name\nPrivate,Connection\n");

const result = await linkedInArchiveToProfileText(await zip.generateAsync({ type: "uint8array" }));
assert.deepEqual(result.filesUsed.sort(), ["Education.csv", "Positions.csv", "Profile.csv", "Projects.csv", "Skills.csv"]);
assert.equal(result.counts.skills, 5);
assert.match(result.profileText, /Full Stack Developer/);
assert.match(result.profileText, /Resume Workbench/);
assert.doesNotMatch(result.profileText, /Private Connection/);

const parsed = parseLinkedIn(`${result.profileText}\nContact\nlinkedin.com/in/yashvarpe\n`);
assert.equal(parsed.name, "Yash Varpe");
assert.equal(parsed.experienceCount, 1);
assert.equal(parsed.skills.length, 5);
assert.equal(parsed.hasEducation, true);

const audit = auditLinkedIn(`${result.profileText}\nContact\nlinkedin.com/in/yashvarpe\n`, ["React", "TypeScript", "Docker"]);
assert.ok(audit.score > 50);
assert.equal(audit.checks.find((check) => check.id === "skills-match")?.passed, true);

const oversized = new JSZip();
oversized.file("Profile.csv", `First Name,Last Name\nYash,${"x".repeat(2_000_001)}`);
await assert.rejects(
  linkedInArchiveToProfileText(await oversized.generateAsync({ type: "uint8array" })),
  /Profile\.csv is too large/,
);

const crowded = new JSZip();
for (let index = 0; index < 501; index += 1) crowded.file(`unused-${index}.csv`, "ignored");
await assert.rejects(
  linkedInArchiveToProfileText(await crowded.generateAsync({ type: "uint8array" })),
  /too many files/,
);

console.log("LinkedIn export tests passed");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
