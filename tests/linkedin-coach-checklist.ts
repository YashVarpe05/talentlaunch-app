import assert from "node:assert/strict";
import {
  buildLinkedInCoachChecklistEmail,
  hasCompleteLinkedInCoachDecisions,
  LINKEDIN_RECOMMENDATION_REQUEST_TEMPLATES,
} from "../src/lib/linkedin-coach-checklist";
import {
  buildLinkedInIntelligence,
  type LinkedInCoachStepProgress,
} from "../src/lib/linkedin-intelligence";
import {
  isLinkedInCoachStepDecision,
  isLinkedInCoachStepDecisionAllowed,
} from "../src/lib/linkedin-coach-progress";

const profileText = `
Avery <script>alert(1)</script> Morgan
Full-Stack Developer | React | TypeScript

About
I build reliable SaaS products with React and TypeScript.

Experience
Frontend Developer at Example Labs
January 2025 - Present
Built responsive product workflows.

Skills
React

Contact
linkedin.com/in/avery-morgan-example
`;

const intelligence = buildLinkedInIntelligence({
  profileText,
  profileUrl: "linkedin.com/in/avery-morgan-example",
  source: "data_export",
  competencies: ["React"],
  now: new Date("2026-07-24T00:00:00.000Z"),
});
const selectedSteps = new Set(["headline", "profile-photo", "skills", "recommendations"]);
const coachStepProgress = Object.fromEntries(
  (intelligence.coach?.steps ?? []).map((step) => [
    step.id,
    {
      decision: selectedSteps.has(step.id)
        ? "add_to_checklist"
        : step.status === "pass"
          ? "confirmed"
          : "keep_current",
      updatedAt: "2026-07-24T01:00:00.000Z",
    },
  ]),
) as LinkedInCoachStepProgress;
const email = buildLinkedInCoachChecklistEmail({
  analysis: {
    analysisId: "77777777-7777-4777-8777-777777777777",
    score: 80,
    suggested_headline: "Full-Stack Developer | React | Shipped responsive SaaS products",
    source: "data_export",
    coachStepProgress,
    intelligence,
  },
  recipientName: "Avery <script>alert(1)</script>",
  appOrigin: "https://talentlaunch.example",
});

assert.equal(
  LINKEDIN_RECOMMENDATION_REQUEST_TEMPLATES.manager,
  "Hi {{Name}}, I'm polishing my LinkedIn profile and was wondering if you'd be open to writing a short recommendation about our work together on {{project/team}}. Totally understand if now's not a good time.",
);
assert.equal(
  LINKEDIN_RECOMMENDATION_REQUEST_TEMPLATES.peer,
  "Hey {{Name}}, I'm updating my LinkedIn and thought I'd ask — would you be comfortable writing a brief recommendation about working together on {{project}}?",
);
assert.equal(
  LINKEDIN_RECOMMENDATION_REQUEST_TEMPLATES.client,
  "Hi {{Name}}, I'm refreshing my LinkedIn profile and wanted to ask if you'd be open to writing a brief recommendation about our collaboration on {{engagement}}.",
);
assert.equal(email.subject, "Your LinkedIn profile is almost perfect. Here's your checklist.");
const manualIntelligence = {
  ...intelligence,
  confidence: 0.55,
  profile: {
    ...intelligence.profile,
    source: "manual" as const,
  },
};
const manualHighScoreEmail = buildLinkedInCoachChecklistEmail({
  analysis: {
    analysisId: "77777777-7777-4777-8777-777777777777",
    score: 80,
    suggested_headline: "Full-Stack Developer | React | Shipped responsive SaaS products",
    source: "manual",
    coachStepProgress,
    intelligence: manualIntelligence,
  },
  recipientName: "Avery",
  appOrigin: "https://talentlaunch.example",
});
assert.equal(
  manualHighScoreEmail.subject,
  "Your LinkedIn profile is almost perfect. Here's your checklist.",
  "the profile-quality subject must not depend on source confidence",
);
assert.equal(hasCompleteLinkedInCoachDecisions({
  score: 80,
  suggested_headline: "",
  source: "data_export",
  coachStepProgress,
  intelligence,
}), true);
assert.match(email.text, /Update your LinkedIn headline to:/);
assert.match(
  email.text,
  /linkedinAnalysisId=77777777-7777-4777-8777-777777777777&linkedinStep=resume-match/,
);
assert.match(email.text, /Verify that your LinkedIn profile photo is current; upload your own copy if you want technical crop checks\./);
assert.doesNotMatch(email.text, /Update your LinkedIn profile photo\./);
assert.match(email.text, /Manager:/);
assert.match(email.text, new RegExp(escapeRegExp(LINKEDIN_RECOMMENDATION_REQUEST_TEMPLATES.manager)));
assert.match(email.text, new RegExp(escapeRegExp(LINKEDIN_RECOMMENDATION_REQUEST_TEMPLATES.peer)));
assert.match(email.text, new RegExp(escapeRegExp(LINKEDIN_RECOMMENDATION_REQUEST_TEMPLATES.client)));
assert.match(email.text, /https:\/\/talentlaunch\.example\/dashboard\/builder\?panel=review&source=linkedin/);
assert.doesNotMatch(email.html, /<script>alert\(1\)<\/script>/);
assert.match(email.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);

const developing = buildLinkedInCoachChecklistEmail({
  analysis: {
    score: 45,
    suggested_headline: "",
    source: "data_export",
    coachStepProgress: {
      ...coachStepProgress,
      headline: {
        decision: "keep_current",
        updatedAt: "2026-07-24T01:00:00.000Z",
      },
      recommendations: {
        decision: "keep_current",
        updatedAt: "2026-07-24T01:00:00.000Z",
      },
    },
    intelligence,
  },
  recipientName: null,
  appOrigin: "https://talentlaunch.example",
});
assert.equal(developing.subject, "Your LinkedIn optimization checklist is ready.");
assert.doesNotMatch(developing.text, /Update your LinkedIn headline to:/);
assert.doesNotMatch(developing.text, /Send recommendation requests/);

const draft = buildLinkedInCoachChecklistEmail({
  analysis: {
    score: 99,
    suggested_headline: "Proposed headline",
    source: "base_resume_draft",
    coachStepProgress,
    intelligence,
  },
  recipientName: "Avery",
  appOrigin: "https://talentlaunch.example",
});
assert.equal(draft.subject, "Your proposed LinkedIn profile plan is ready.");
assert.match(draft.text, /did not fetch your current LinkedIn profile fields/i);
assert.doesNotMatch(draft.text, /almost perfect/i);
assert.equal(hasCompleteLinkedInCoachDecisions({
  score: 99,
  suggested_headline: "",
  source: "base_resume_draft",
  coachStepProgress: {},
  intelligence,
}), false);
assert.equal(isLinkedInCoachStepDecision("add_to_checklist"), true);
assert.equal(isLinkedInCoachStepDecision("accepted"), false);
assert.equal(isLinkedInCoachStepDecisionAllowed("pass", "confirmed"), true);
assert.equal(isLinkedInCoachStepDecisionAllowed("warning", "confirmed"), false);

const skillsFallback = buildLinkedInCoachChecklistEmail({
  analysis: {
    score: 80,
    suggested_headline: "",
    source: "data_export",
    coachStepProgress: {
      ...coachStepProgress,
      headline: { decision: "keep_current", updatedAt: "2026-07-24T01:00:00.000Z" },
      "profile-photo": { decision: "keep_current", updatedAt: "2026-07-24T01:00:00.000Z" },
      recommendations: { decision: "keep_current", updatedAt: "2026-07-24T01:00:00.000Z" },
    },
    intelligence: {
      ...intelligence,
      targetKeywords: { present: [], missing: [] },
    },
  },
  recipientName: "Avery",
  appOrigin: "https://talentlaunch.example",
});
assert.match(skillsFallback.text, /Skills:/);
assert.match(skillsFallback.text, /evidence/i);

const mediaIntelligence = buildLinkedInIntelligence({
  profileText,
  profileUrl: "linkedin.com/in/avery-morgan-example",
  source: "data_export",
  competencies: ["React"],
  mediaEvidence: {
    profilePhoto: {
      kind: "profile_photo",
      source: "official_api",
      mimeType: "image/jpeg",
      sizeBytes: 20_000,
      width: 800,
      height: 800,
      aspectRatio: 1,
      overall: "pass",
      findings: [],
    },
    banner: {
      kind: "banner",
      source: "user_upload",
      mimeType: "image/png",
      sizeBytes: 100_000,
      width: 1584,
      height: 396,
      aspectRatio: 4,
      overall: "pass",
      findings: [],
    },
  },
  now: new Date("2026-07-24T00:00:00.000Z"),
});
const mediaProgress = Object.fromEntries(
  (mediaIntelligence.coach?.steps ?? []).map((step) => [
    step.id,
    {
      decision: step.id === "profile-photo" || step.id === "banner"
        ? "add_to_checklist"
        : step.status === "pass"
          ? "confirmed"
          : "keep_current",
      updatedAt: "2026-07-24T01:00:00.000Z",
    },
  ]),
) as LinkedInCoachStepProgress;
const mediaEmail = buildLinkedInCoachChecklistEmail({
  analysis: {
    score: 80,
    suggested_headline: "",
    source: "data_export",
    coachStepProgress: mediaProgress,
    intelligence: mediaIntelligence,
  },
  recipientName: "Avery",
  appOrigin: "https://talentlaunch.example",
});
assert.match(mediaEmail.text, /member-authorized rendition passed the technical crop and quality checks/i);
assert.match(mediaEmail.text, /uploaded banner passed the technical crop and quality checks/i);
assert.doesNotMatch(mediaEmail.text, /current LinkedIn banner/i);

const everyStepSelected = Object.fromEntries(
  (intelligence.coach?.steps ?? []).map((step) => [
    step.id,
    { decision: "add_to_checklist", updatedAt: "2026-07-24T01:00:00.000Z" },
  ]),
) as LinkedInCoachStepProgress;
const completeSelectedEmail = buildLinkedInCoachChecklistEmail({
  analysis: {
    score: 80,
    suggested_headline: "Full-Stack Developer | React",
    source: "data_export",
    coachStepProgress: everyStepSelected,
    intelligence,
  },
  recipientName: "Avery",
  appOrigin: "https://talentlaunch.example",
});
const specializedStepIds = new Set(["headline", "profile-photo", "banner", "skills", "recommendations"]);
for (const step of intelligence.coach?.steps ?? []) {
  if (specializedStepIds.has(step.id)) continue;
  assert.match(
    completeSelectedEmail.text,
    new RegExp(`${escapeRegExp(step.label)}:`),
    `selected ${step.id} action must appear in the email`,
  );
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

console.log("linkedin coach checklist tests passed");
