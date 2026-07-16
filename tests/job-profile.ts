import assert from "node:assert/strict";
import { extractJobDescriptionFromHtml } from "../src/lib/job-description-source";
import {
  buildJobProfile,
  confirmJobProfile,
  isCurrentJobProfileConfirmation,
  readJobProfileConfirmation,
} from "../src/lib/job-profile";

const jobDescription = `
Platform Engineer
You will design and maintain TypeScript and PostgreSQL services used by customer-facing products.
Required: 3+ years of experience with TypeScript, Node.js, PostgreSQL, and automated testing.
Preferred: Docker and Kubernetes experience is a plus.
Collaborate with product and infrastructure teams to deliver reliable APIs.
A bachelor's degree in computer science or equivalent practical experience is required.
This is a full-time remote role.
`;

const profile = buildJobProfile({
  jobDescription,
  source: { kind: "text", label: "Pasted job description" },
  hints: { company: "Example Labs", roleTitle: "Platform Engineer" },
  generatedAt: "2026-07-15T00:00:00.000Z",
});

assert.equal(profile.schemaVersion, "1.0");
assert.equal(profile.target.company, "Example Labs");
assert.equal(profile.target.roleTitle, "Platform Engineer");
assert.equal(profile.target.location, "Remote");
assert.equal(profile.target.employmentType, "Full-time");
assert.equal(profile.requiredExperienceYears, 3);
assert.match(profile.educationRequirement ?? "", /bachelor/i);
assert.equal(profile.skills.find((skill) => skill.name === "TypeScript")?.priority, "required");
assert.equal(profile.skills.find((skill) => skill.name === "Docker")?.priority, "preferred");
assert.ok(profile.responsibilities.some((item) => /design and maintain/i.test(item)));
assert.ok(profile.confidence.overall >= 70);
assert.match(profile.sourceFingerprint, /^[0-9a-f]{64}$/);

const metadata = { jobProfile: confirmJobProfile(profile, "2026-07-15T01:00:00.000Z") };
assert.equal(readJobProfileConfirmation(metadata)?.confirmedAt, "2026-07-15T01:00:00.000Z");
assert.equal(isCurrentJobProfileConfirmation(metadata, profile), true);
const corrected = buildJobProfile({
  jobDescription: `${jobDescription}\nRequired: Redis experience.`,
  hints: { company: "Example Labs", roleTitle: "Platform Engineer" },
});
assert.notEqual(corrected.sourceFingerprint, profile.sourceFingerprint);
assert.equal(isCurrentJobProfileConfirmation(metadata, corrected), false);
assert.equal(readJobProfileConfirmation({ jobProfile: { confirmedAt: "invalid", profile: {} } }), null);

const publicPage = extractJobDescriptionFromHtml(`
  <html><head><script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    "title": "Senior Platform Engineer",
    "hiringOrganization": { "@type": "Organization", "name": "Example Labs" },
    "jobLocationType": "TELECOMMUTE",
    "employmentType": "FULL_TIME",
    "description": "<p>You will build reliable TypeScript services and PostgreSQL systems.</p><p>Required experience includes Docker, Kubernetes, observability, and automated testing for production APIs.</p>"
  }
  </script></head><body><main>Fallback page content</main></body></html>
`, "https://example.com/jobs/platform");
assert.match(publicPage.text, /TypeScript services/);
assert.equal(publicPage.hints.company, "Example Labs");
assert.equal(publicPage.hints.roleTitle, "Senior Platform Engineer");
assert.equal(publicPage.hints.location, "Remote");
assert.equal(publicPage.hints.employmentType, "Full Time");

console.log("job profile tests passed");
