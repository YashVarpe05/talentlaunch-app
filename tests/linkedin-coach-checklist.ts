import assert from "node:assert/strict";
import {
  buildLinkedInCoachChecklistEmail,
  hasCompleteLinkedInCoachDecisions,
  LINKEDIN_RECOMMENDATION_REQUEST_TEMPLATES,
} from "../src/lib/linkedin-coach-checklist";
import { buildLinkedInCoachActionPlan } from "../src/lib/linkedin-coach-action-plan";
import {
  buildLinkedInIntelligence,
  withLinkedInCoachSuggestions,
  type LinkedInCoachStepProgress,
  type LinkedInIntelligence,
} from "../src/lib/linkedin-intelligence";
import {
  initialLinkedInCoachStepIndex,
  isLinkedInCoachStepDecision,
  isLinkedInCoachStepDecisionAllowed,
  normalizeLinkedInCoachStepSelection,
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
const selectedSteps = new Set(["headline", "profile-photo", "recommendations"]);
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
    score: 90,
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
    score: 90,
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
const nearThresholdSubject = buildLinkedInCoachChecklistEmail({
  analysis: {
    score: 84,
    suggested_headline: "",
    source: "data_export",
    coachStepProgress,
    intelligence,
  },
  recipientName: "Avery",
  appOrigin: "https://talentlaunch.example",
});
assert.equal(nearThresholdSubject.subject, "Your LinkedIn optimization checklist is ready.");
assert.equal(hasCompleteLinkedInCoachDecisions({
  score: 80,
  suggested_headline: "",
  source: "data_export",
  coachStepProgress,
  intelligence,
}), true);
assert.equal(hasCompleteLinkedInCoachDecisions({
  score: 80,
  suggested_headline: "",
  source: "data_export",
  coachStepProgress: {
    ...coachStepProgress,
    "custom-url": {
      decision: "add_to_checklist",
      updatedAt: "2026-07-24T01:00:00.000Z",
    },
  },
  intelligence,
}), false, "a clean finding with no change cannot become an empty checklist action");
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

const selectableCoach = withLinkedInCoachSuggestions(intelligence, profileText, {
  headline: "Full-Stack Developer | React | TypeScript",
  headlineOptions: [{
    id: "headline-proof-led",
    label: "Proof led",
    text: "React | TypeScript | Full-Stack Developer",
  }],
  about: "I build reliable SaaS products with React and TypeScript.",
  aboutOptions: [{
    id: "about-concise",
    label: "Concise",
    text: "I build reliable SaaS products with TypeScript and React.",
  }],
});
const selectableIntelligence = {
  ...selectableCoach,
  targetKeywords: { ...selectableCoach.targetKeywords, missing: ["Node.js"] },
  coach: selectableCoach.coach ? {
    ...selectableCoach.coach,
    steps: selectableCoach.coach.steps.map((step) => step.id === "skills" && step.presentation?.kind === "skills-evidence"
      ? { ...step, presentation: { ...step.presentation, suggested: ["Node.js", "TypeScript"] } }
      : step),
  } : undefined,
} as LinkedInIntelligence;
const selectedChoiceProgress: LinkedInCoachStepProgress = {
  ...coachStepProgress,
  headline: {
    decision: "add_to_checklist",
    updatedAt: "2026-07-24T01:00:00.000Z",
    selection: { optionId: "headline-proof-led" },
  },
  about: {
    decision: "add_to_checklist",
    updatedAt: "2026-07-24T01:00:00.000Z",
    selection: { optionId: "about-concise" },
  },
  skills: {
    decision: "add_to_checklist",
    updatedAt: "2026-07-24T01:00:00.000Z",
    selection: { skillIds: ["TypeScript"] },
  },
};
const selectedChoiceEmail = buildLinkedInCoachChecklistEmail({
  analysis: {
    score: 80,
    suggested_headline: "Full-Stack Developer | React | TypeScript",
    suggested_about: "I build reliable SaaS products with React and TypeScript.",
    source: "data_export",
    coachStepProgress: selectedChoiceProgress,
    intelligence: selectableIntelligence,
  },
  recipientName: "Avery",
  appOrigin: "https://talentlaunch.example",
});
assert.equal(hasCompleteLinkedInCoachDecisions({
  score: 80,
  suggested_headline: "Full-Stack Developer | React | TypeScript",
  source: "data_export",
  coachStepProgress: {
    ...selectedChoiceProgress,
    headline: {
      decision: "add_to_checklist",
      updatedAt: "2026-07-24T01:00:00.000Z",
    },
  },
  intelligence: selectableIntelligence,
}), false, "copy recommendations require an exact saved option");
assert.equal(hasCompleteLinkedInCoachDecisions({
  score: 80,
  suggested_headline: "Full-Stack Developer | React | TypeScript",
  source: "data_export",
  coachStepProgress: {
    ...selectedChoiceProgress,
    skills: {
      decision: "add_to_checklist",
      updatedAt: "2026-07-24T01:00:00.000Z",
    },
  },
  intelligence: selectableIntelligence,
}), false, "skill recommendations require at least one exact saved choice");
const selectedChoicePlan = buildLinkedInCoachActionPlan({
  steps: selectableIntelligence.coach?.steps ?? [],
  stepProgress: selectedChoiceProgress,
  suggestedHeadline: "Full-Stack Developer | React | TypeScript",
  suggestedAbout: "I build reliable SaaS products with React and TypeScript.",
});
const incompleteChoicePlan = buildLinkedInCoachActionPlan({
  steps: selectableIntelligence.coach?.steps ?? [],
  stepProgress: {
    ...selectedChoiceProgress,
    headline: {
      decision: "add_to_checklist",
      updatedAt: "2026-07-24T01:00:00.000Z",
    },
    skills: {
      decision: "add_to_checklist",
      updatedAt: "2026-07-24T01:00:00.000Z",
    },
  },
  suggestedHeadline: "Full-Stack Developer | React | TypeScript",
});
assert.ok(!incompleteChoicePlan.items.some((item) => item.stepId === "headline" || item.stepId === "skills"), "stale clients cannot trigger fallback copy or implicit skill selections");
assert.equal(
  selectedChoicePlan.items.find((item) => item.stepId === "headline")?.details[0]?.value,
  "React | TypeScript | Full-Stack Developer",
  "the action plan must use the exact saved headline option",
);
assert.equal(
  selectedChoicePlan.items.find((item) => item.stepId === "about")?.details[0]?.value,
  "I build reliable SaaS products with TypeScript and React.",
  "the action plan must use the exact saved About option",
);
assert.equal(
  selectedChoicePlan.items.find((item) => item.stepId === "skills")?.details[0]?.value,
  "TypeScript",
  "the action plan must include only the exact saved skill selection",
);
assert.match(selectedChoicePlan.copyText, /Update your LinkedIn headline to:\nReact \| TypeScript \| Full-Stack Developer/);
assert.doesNotMatch(selectedChoicePlan.copyText, /Node\.js/);
assert.match(selectedChoiceEmail.text, /React \| TypeScript \| Full-Stack Developer/);
assert.doesNotMatch(selectedChoiceEmail.text, /Update your LinkedIn headline to:\nFull-Stack Developer \| React \| TypeScript/);
assert.match(selectedChoiceEmail.text, /Update your LinkedIn About section to:\nI build reliable SaaS products with TypeScript and React\./);
assert.match(selectedChoiceEmail.text, /Confirm evidence before adding these skills:\n\nTypeScript/);
assert.doesNotMatch(selectedChoiceEmail.text, /Confirm evidence first:\nTypeScript/);
assert.doesNotMatch(selectedChoiceEmail.text, /Add these skills[^]*Node\.js/);

const longAboutCopy = `I build reliable products with grounded evidence. ${"I connect technical decisions to user outcomes. ".repeat(24)}`.trim();
assert.ok(longAboutCopy.length > 1_000 && longAboutCopy.length <= 1_500);
const longAboutIntelligence = {
  ...selectableIntelligence,
  coach: selectableIntelligence.coach ? {
    ...selectableIntelligence.coach,
    steps: selectableIntelligence.coach.steps.map((step) => step.id === "about" && step.presentation?.kind === "copy-comparison"
      ? {
          ...step,
          presentation: {
            ...step.presentation,
            options: [{ id: "about-long", label: "Detailed", text: longAboutCopy, recommended: true }],
          },
        }
      : step),
  } : undefined,
} as LinkedInIntelligence;
const longAboutPlan = buildLinkedInCoachActionPlan({
  steps: longAboutIntelligence.coach?.steps ?? [],
  stepProgress: {
    about: {
      decision: "add_to_checklist",
      updatedAt: "2026-07-24T01:00:00.000Z",
      selection: { optionId: "about-long" },
    },
  },
});
assert.equal(
  longAboutPlan.items.find((item) => item.stepId === "about")?.details[0]?.value,
  longAboutCopy,
  "a valid long About option must not be truncated in the final checklist",
);

const mixedSkillIntelligence = {
  ...selectableIntelligence,
  coach: selectableIntelligence.coach ? {
    ...selectableIntelligence.coach,
    steps: selectableIntelligence.coach.steps.map((step) => step.id === "skills" && step.presentation?.kind === "skills-evidence"
      ? {
          ...step,
          presentation: {
            ...step.presentation,
            suggested: ["TypeScript", "Node.js"],
            items: [
              {
                id: "skill:typescript",
                kind: "skill" as const,
                claim: "TypeScript",
                status: "supported" as const,
                confidence: 72,
                sources: [],
                explanation: "One inspectable project artifact supports this claim.",
                nextAction: null,
                onProfile: false,
                recommendation: "add" as const,
              },
              {
                id: "skill:node-js",
                kind: "skill" as const,
                claim: "Node.js",
                status: "needs_evidence" as const,
                confidence: 35,
                sources: [],
                explanation: "The Resume lists this skill without inspectable work proof.",
                nextAction: "Connect an inspectable work artifact.",
                onProfile: false,
                recommendation: "confirm" as const,
              },
            ],
          },
        }
      : step),
  } : undefined,
} as LinkedInIntelligence;
const mixedSkillProgress: LinkedInCoachStepProgress = {
  ...selectedChoiceProgress,
  skills: {
    decision: "add_to_checklist",
    updatedAt: "2026-07-24T01:00:00.000Z",
    selection: { skillIds: ["TypeScript", "Node.js"] },
  },
};
const mixedSkillPlan = buildLinkedInCoachActionPlan({
  steps: mixedSkillIntelligence.coach?.steps ?? [],
  stepProgress: mixedSkillProgress,
});
const mixedSkillItem = mixedSkillPlan.items.find((item) => item.stepId === "skills");
assert.deepEqual(mixedSkillItem?.details, [
  { label: "Ready to add", value: "TypeScript" },
  { label: "Confirm evidence first", value: "Node.js" },
]);
const mixedSkillEmail = buildLinkedInCoachChecklistEmail({
  analysis: {
    score: 80,
    suggested_headline: "Full-Stack Developer | React | TypeScript",
    suggested_about: "I build reliable SaaS products with React and TypeScript.",
    source: "data_export",
    coachStepProgress: mixedSkillProgress,
    intelligence: mixedSkillIntelligence,
  },
  recipientName: "Avery",
  appOrigin: "https://talentlaunch.example",
});
assert.match(mixedSkillEmail.text, /Ready to add:\nTypeScript/);
assert.match(mixedSkillEmail.text, /Confirm evidence first:\nNode\.js/);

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
assert.equal(initialLinkedInCoachStepIndex(["url", "headline", "skills"], {
  url: { decision: "confirmed", updatedAt: "2026-07-24T01:00:00.000Z" },
}), 1, "a reopened review resumes at its first unresolved finding");
assert.equal(initialLinkedInCoachStepIndex(["url", "headline"], {
  url: { decision: "confirmed", updatedAt: "2026-07-24T01:00:00.000Z" },
  headline: { decision: "keep_current", updatedAt: "2026-07-24T01:01:00.000Z" },
}), 1, "a completed review reopens on its final finding rather than restarting");
assert.equal(initialLinkedInCoachStepIndex([], {}), 0);
assert.deepEqual(
  normalizeLinkedInCoachStepSelection({ optionId: "headline-option-2", skillIds: ["React", "React"] }),
  { optionId: "headline-option-2", skillIds: ["React"] },
);
assert.deepEqual(normalizeLinkedInCoachStepSelection(undefined), {});
assert.equal(normalizeLinkedInCoachStepSelection({ unexpected: true }), null);
assert.equal(normalizeLinkedInCoachStepSelection({ optionId: "not valid!" }), null);
assert.equal(normalizeLinkedInCoachStepSelection({ skillIds: ["React\nNode"] }), null);
assert.deepEqual(
  normalizeLinkedInCoachStepSelection({
    rewriteIds: ["achievement-rewrite-1", "achievement-rewrite-1"],
    clarificationIds: ["achievement-rewrite-2"],
  }),
  {
    rewriteIds: ["achievement-rewrite-1"],
    clarificationIds: ["achievement-rewrite-2"],
  },
  "rewrite and clarification IDs are normalized and deduplicated independently",
);
assert.equal(
  normalizeLinkedInCoachStepSelection({
    rewriteIds: ["achievement-rewrite-1"],
    clarificationIds: ["achievement-rewrite-1"],
  }),
  null,
  "one rewrite cannot be accepted and marked as needing evidence at the same time",
);
assert.equal(
  normalizeLinkedInCoachStepSelection({
    rewriteIds: [
      "achievement-rewrite-1",
      "achievement-rewrite-2",
      "achievement-rewrite-3",
      "achievement-rewrite-4",
    ],
  }),
  null,
  "a saved rewrite selection stays bounded to the three generated options",
);
assert.equal(
  normalizeLinkedInCoachStepSelection({ clarificationIds: ["achievement rewrite 1"] }),
  null,
  "rewrite selection IDs must use the bounded identifier format",
);
assert.deepEqual(
  normalizeLinkedInCoachStepSelection({
    experienceActionIds: ["experience-role-1", "experience-role-1"],
    experienceClarificationIds: ["experience-role-2"],
  }),
  {
    experienceActionIds: ["experience-role-1"],
    experienceClarificationIds: ["experience-role-2"],
  },
  "Experience reminder and clarification IDs are normalized and deduplicated independently",
);
assert.equal(
  normalizeLinkedInCoachStepSelection({
    experienceActionIds: ["experience-role-1"],
    experienceClarificationIds: ["experience-role-1"],
  }),
  null,
  "one Experience entry cannot be both an update reminder and a clarification task",
);
assert.equal(
  normalizeLinkedInCoachStepSelection({
    experienceActionIds: Array.from({ length: 13 }, (_, index) => `experience-role-${index + 1}`),
  }),
  null,
  "an Experience reminder selection is bounded to twelve entries",
);
assert.equal(
  normalizeLinkedInCoachStepSelection({
    experienceActionIds: Array.from({ length: 7 }, (_, index) => `experience-role-${index + 1}`),
    experienceClarificationIds: Array.from({ length: 6 }, (_, index) => `experience-role-${index + 8}`),
  }),
  null,
  "the combined Experience decision stays bounded even when both arrays are individually valid",
);
assert.equal(
  normalizeLinkedInCoachStepSelection({ experienceClarificationIds: ["experience role 1"] }),
  null,
  "Experience selection IDs must use the bounded identifier format",
);

const achievementProfileText = `
Avery Morgan
Full-Stack Developer | React | TypeScript

About
I build reliable SaaS products with React and TypeScript.

Experience
Frontend Developer at Example Labs
January 2025 - Present
Built responsive product workflows for the customer portal.
Reduced QA handoff time with improved release checklists.
Documented reusable component usage for teammates.

Skills
React
TypeScript
`;
const achievementIntelligence = buildLinkedInIntelligence({
  profileText: achievementProfileText,
  source: "data_export",
  competencies: ["React", "TypeScript"],
  now: new Date("2026-07-24T00:00:00.000Z"),
});
const achievementCoach = withLinkedInCoachSuggestions(
  achievementIntelligence,
  achievementProfileText,
  {
    experienceRewrites: [
      {
        source: "Built responsive product workflows for the customer portal.",
        rewrite: "Built responsive customer-portal product workflows.",
        reason: "Leads with the delivered work while preserving the source facts.",
      },
      {
        source: "Reduced QA handoff time with improved release checklists.",
        rewrite: "Reduced QA handoff time by {XX%} through improved release checklists.",
        reason: "Adds a measurable result only after the member verifies it.",
      },
      {
        source: "Documented reusable component usage for teammates.",
        rewrite: "Documented reusable component guidance for teammates.",
        reason: "Clarifies the artifact without adding a new claim.",
      },
    ],
  },
);
const achievementStep = achievementCoach.coach?.steps.find((step) => step.id === "achievements");
assert.equal(achievementStep?.presentation?.kind, "rewrite-pairs");
const achievementProgress = {
  ...Object.fromEntries(
    (achievementCoach.coach?.steps ?? []).map((step) => [
      step.id,
      {
        decision: step.status === "pass" ? "confirmed" : "keep_current",
        updatedAt: "2026-07-24T01:00:00.000Z",
      },
    ]),
  ),
  achievements: {
    decision: "add_to_checklist",
    updatedAt: "2026-07-24T01:00:00.000Z",
    selection: {
      rewriteIds: ["achievement-rewrite-1"],
      clarificationIds: ["achievement-rewrite-2"],
    },
  },
} as LinkedInCoachStepProgress;
const achievementPlan = buildLinkedInCoachActionPlan({
  steps: achievementCoach.coach?.steps ?? [],
  stepProgress: achievementProgress,
});
assert.equal(hasCompleteLinkedInCoachDecisions({
  score: achievementCoach.overallScore,
  suggested_headline: "",
  source: "data_export",
  coachStepProgress: achievementProgress,
  intelligence: achievementCoach,
}), true);
assert.equal(hasCompleteLinkedInCoachDecisions({
  score: achievementCoach.overallScore,
  suggested_headline: "",
  source: "data_export",
  coachStepProgress: {
    ...achievementProgress,
    achievements: {
      decision: "add_to_checklist",
      updatedAt: "2026-07-24T01:00:00.000Z",
      selection: { rewriteIds: ["achievement-rewrite-2"] },
    },
  },
  intelligence: achievementCoach,
}), false, "a clarification-only rewrite cannot be saved as ready-to-apply copy");
assert.equal(hasCompleteLinkedInCoachDecisions({
  score: achievementCoach.overallScore,
  suggested_headline: "",
  source: "data_export",
  coachStepProgress: {
    ...achievementProgress,
    achievements: {
      decision: "add_to_checklist",
      updatedAt: "2026-07-24T01:00:00.000Z",
      selection: { clarificationIds: ["missing-rewrite"] },
    },
  },
  intelligence: achievementCoach,
}), false, "unknown rewrite IDs cannot make a checklist complete");
const achievementPlanItem = achievementPlan.items.find((item) => item.stepId === "achievements");
assert.equal(achievementPlanItem?.details.length, 2, "only the two explicitly selected rewrite outcomes are exported");
assert.match(achievementPlanItem?.details[0]?.label ?? "", /Frontend Developer at Example Labs/i);
assert.match(achievementPlanItem?.details[0]?.label ?? "", /January 2025 - Present/i);
assert.equal(
  achievementPlanItem?.details[0]?.value,
  "Built responsive customer-portal product workflows.",
  "the action plan must preserve the exact accepted rewrite",
);
assert.match(achievementPlanItem?.details[1]?.label ?? "", /Needs evidence/i);
assert.equal(
  achievementPlanItem?.details[1]?.value,
  "Replace the placeholder with a metric you can verify, or keep the current wording.",
  "placeholder rewrites must export as evidence tasks rather than profile copy",
);
assert.doesNotMatch(achievementPlan.copyText, /Documented reusable component guidance/);
const achievementEmail = buildLinkedInCoachChecklistEmail({
  analysis: {
    score: achievementCoach.overallScore,
    suggested_headline: "",
    source: "data_export",
    coachStepProgress: achievementProgress,
    intelligence: achievementCoach,
  },
  recipientName: "Avery",
  appOrigin: "https://talentlaunch.example",
});
assert.match(achievementEmail.text, /Built responsive customer-portal product workflows\./);
assert.match(achievementEmail.text, /Replace the placeholder with a metric you can verify, or keep the current wording\./);
assert.match(achievementEmail.text, /Frontend Developer at Example Labs/);
assert.match(achievementEmail.text, /January 2025 - Present/);
assert.doesNotMatch(achievementEmail.text, /Documented reusable component guidance/);
assert.doesNotMatch(
  achievementEmail.text,
  /Reduced QA handoff time by \{XX%\}/,
  "unverified placeholder copy must never appear as an instruction in the checklist email",
);

const experienceChecklistProfileText = `
Avery Morgan
Full-Stack Developer | React | TypeScript

About
I build reliable SaaS products with React and TypeScript.

Experience
Platform Engineer at Keep Current Co
Jan 2025 - Present
Built stable deployment workflows for the product team.
Product Analyst at Missing Details Co
Jul 2024 - Dec 2024
QA Lead at Verify Facts Co
Jan 2023 - Jun 2024
Reviewed release quality with the engineering team.

Skills
React
TypeScript
`;
const experienceChecklistBase = buildLinkedInIntelligence({
  profileText: experienceChecklistProfileText,
  source: "data_export",
  now: new Date("2026-07-24T00:00:00.000Z"),
});
const baseExperienceStep = experienceChecklistBase.coach?.steps.find((step) => step.id === "experience");
if (baseExperienceStep?.presentation?.kind !== "experience-entries") {
  throw new Error("Expected the Experience role-reminder presentation.");
}
assert.equal(baseExperienceStep.presentation.entries.length, 3);
const clarificationAction = "Compare the start and end month and year before editing either source.";
const experienceEntries = baseExperienceStep.presentation.entries.map((entry, index) => index === 2
  ? {
      ...entry,
      status: "warning" as const,
      issueCodes: ["date_mismatch" as const],
      requiresClarification: true,
      action: clarificationAction,
    }
  : entry);
const experienceChecklistIntelligence = {
  ...experienceChecklistBase,
  coach: experienceChecklistBase.coach ? {
    ...experienceChecklistBase.coach,
    steps: experienceChecklistBase.coach.steps.map((step) => step.id === "experience"
      ? {
          ...step,
          status: "warning" as const,
          title: "Two experience entries need attention",
          findings: experienceEntries,
          presentation: {
            ...baseExperienceStep.presentation,
            entries: experienceEntries,
          },
        }
      : step),
  } : undefined,
} as LinkedInIntelligence;
const experienceProgress = {
  ...Object.fromEntries(
    (experienceChecklistIntelligence.coach?.steps ?? []).map((step) => [
      step.id,
      {
        decision: step.status === "pass" ? "confirmed" : "keep_current",
        updatedAt: "2026-07-24T01:00:00.000Z",
      },
    ]),
  ),
  experience: {
    decision: "add_to_checklist",
    updatedAt: "2026-07-24T01:00:00.000Z",
    selection: {
      experienceActionIds: ["experience-role-2"],
      experienceClarificationIds: ["experience-role-3"],
    },
  },
} as LinkedInCoachStepProgress;
const missingDescriptionAction = experienceEntries[1]?.action ?? "";
assert.ok(missingDescriptionAction, "the missing-description role must provide a deterministic reminder");
assert.equal(hasCompleteLinkedInCoachDecisions({
  score: experienceChecklistIntelligence.overallScore,
  suggested_headline: "",
  source: "data_export",
  coachStepProgress: experienceProgress,
  intelligence: experienceChecklistIntelligence,
}), true);
assert.equal(hasCompleteLinkedInCoachDecisions({
  score: experienceChecklistIntelligence.overallScore,
  suggested_headline: "",
  source: "data_export",
  coachStepProgress: {
    ...experienceProgress,
    experience: {
      decision: "add_to_checklist",
      updatedAt: "2026-07-24T01:00:00.000Z",
    },
  },
  intelligence: experienceChecklistIntelligence,
}), false, "a new-mode Experience warning is incomplete until at least one role-level choice is saved");
assert.equal(hasCompleteLinkedInCoachDecisions({
  score: experienceChecklistIntelligence.overallScore,
  suggested_headline: "",
  source: "data_export",
  coachStepProgress: {
    ...experienceProgress,
    experience: {
      decision: "add_to_checklist",
      updatedAt: "2026-07-24T01:00:00.000Z",
      selection: { experienceActionIds: ["experience-role-3"] },
    },
  },
  intelligence: experienceChecklistIntelligence,
}), false, "a role requiring clarification cannot be saved as a ready action");
const experiencePlan = buildLinkedInCoachActionPlan({
  steps: experienceChecklistIntelligence.coach?.steps ?? [],
  stepProgress: experienceProgress,
});
const experiencePlanItem = experiencePlan.items.find((item) => item.stepId === "experience");
assert.equal(experiencePlanItem?.instruction, "Update these LinkedIn experience items");
assert.equal(experiencePlanItem?.details.length, 2, "only the two selected Experience outcomes are exported");
assert.match(experiencePlanItem?.details[0]?.label ?? "", /Product Analyst at Missing Details Co/);
assert.match(experiencePlanItem?.details[0]?.label ?? "", /Jul 2024 - Dec 2024/);
assert.equal(experiencePlanItem?.details[0]?.value, missingDescriptionAction);
assert.match(experiencePlanItem?.details[1]?.label ?? "", /QA Lead at Verify Facts Co/);
assert.match(experiencePlanItem?.details[1]?.label ?? "", /Jan 2023 - Jun 2024/);
assert.match(experiencePlanItem?.details[1]?.label ?? "", /Needs clarification/);
assert.equal(experiencePlanItem?.details[1]?.value, clarificationAction);
assert.doesNotMatch(experiencePlan.copyText, /Platform Engineer at Keep Current Co/);
assert.doesNotMatch(experiencePlan.copyText, /Built stable deployment workflows/);
const experienceEmail = buildLinkedInCoachChecklistEmail({
  analysis: {
    score: experienceChecklistIntelligence.overallScore,
    suggested_headline: "",
    source: "data_export",
    coachStepProgress: experienceProgress,
    intelligence: experienceChecklistIntelligence,
  },
  recipientName: "Avery",
  appOrigin: "https://talentlaunch.example",
});
assert.match(experienceEmail.text, /Update these LinkedIn experience items/);
assert.match(experienceEmail.text, /Product Analyst at Missing Details Co/);
assert.match(experienceEmail.text, /Jul 2024 - Dec 2024/);
assert.ok(experienceEmail.text.includes(missingDescriptionAction), "the email must preserve the exact selected role reminder");
assert.match(experienceEmail.text, /QA Lead at Verify Facts Co/);
assert.match(experienceEmail.text, /Needs clarification/);
assert.ok(experienceEmail.text.includes(clarificationAction), "the email must preserve the exact selected fact-verification action");
assert.doesNotMatch(experienceEmail.text, /Platform Engineer at Keep Current Co/);
assert.doesNotMatch(experienceEmail.text, /Built stable deployment workflows/);

const skillsEvidenceTask = buildLinkedInCoachChecklistEmail({
  analysis: {
    score: 80,
    suggested_headline: "",
    source: "data_export",
    coachStepProgress: {
      ...coachStepProgress,
      headline: { decision: "keep_current", updatedAt: "2026-07-24T01:00:00.000Z" },
      "profile-photo": { decision: "keep_current", updatedAt: "2026-07-24T01:00:00.000Z" },
      skills: { decision: "add_to_checklist", updatedAt: "2026-07-24T01:00:00.000Z" },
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
assert.match(skillsEvidenceTask.text, /Skills:/);
assert.match(skillsEvidenceTask.text, /evidence/i);

const aboutActionWithoutGeneratedCopy = buildLinkedInCoachActionPlan({
  steps: intelligence.coach?.steps ?? [],
  stepProgress: {
    ...coachStepProgress,
    about: {
      decision: "add_to_checklist",
      updatedAt: "2026-07-24T01:00:00.000Z",
    },
  },
});
const aboutActionItem = aboutActionWithoutGeneratedCopy.items.find((item) => item.stepId === "about");
assert.equal(aboutActionItem?.kind, "action");
assert.match(aboutActionItem?.details[0]?.value ?? "", /first-person sentences|supported example/i);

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
const specializedStepIds = new Set(["headline", "about", "profile-photo", "banner", "achievements", "experience", "skills", "recommendations"]);
for (const step of intelligence.coach?.steps ?? []) {
  if (specializedStepIds.has(step.id)) continue;
  const labelPattern = new RegExp(`${escapeRegExp(step.label)}:`);
  if (step.action?.trim() || step.suggestion?.trim()) {
    assert.match(
      completeSelectedEmail.text,
      labelPattern,
      `selected actionable ${step.id} finding must appear in the email`,
    );
  } else {
    assert.doesNotMatch(
      completeSelectedEmail.text,
      labelPattern,
      `clean ${step.id} findings must not become fake checklist actions`,
    );
  }
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

console.log("linkedin coach checklist tests passed");
