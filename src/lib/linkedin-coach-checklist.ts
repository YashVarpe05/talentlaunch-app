import type { LinkedInResult } from "./ai";
import {
  type LinkedInImportSource,
  type LinkedInIntelligence,
} from "./linkedin-intelligence";
import {
  buildLinkedInCoachActionPlan,
  canAddLinkedInCoachStepToChecklist,
} from "./linkedin-coach-action-plan";
import {
  isLinkedInCoachStepDecision,
  isLinkedInCoachStepDecisionAllowed,
  type LinkedInCoachStepProgress,
} from "./linkedin-coach-progress";

export { LINKEDIN_RECOMMENDATION_REQUEST_TEMPLATES } from "./linkedin-coach-action-plan";

export type LinkedInCoachChecklistEmail = {
  subject: string;
  text: string;
  html: string;
};

type ChecklistAnalysis = Pick<LinkedInResult, "score" | "suggested_headline"> & {
  suggested_about?: string;
  analysisId?: string;
  source: LinkedInImportSource;
  coachStepProgress?: LinkedInCoachStepProgress;
  intelligence: Pick<LinkedInIntelligence, "coach" | "profile" | "targetKeywords">;
};

export function hasCompleteLinkedInCoachDecisions(analysis: ChecklistAnalysis): boolean {
  const coachSteps = analysis.intelligence.coach?.steps ?? [];
  if (!coachSteps.length) return false;
  return coachSteps.every((step) => {
    const progress = analysis.coachStepProgress?.[step.id];
    const decision = progress?.decision;
    if (
      decision === "add_to_checklist"
      && !canAddLinkedInCoachStepToChecklist(step, progress?.selection)
    ) return false;
    return Boolean(
      decision
      && isLinkedInCoachStepDecision(decision)
      && isLinkedInCoachStepDecisionAllowed(step.status, decision),
    );
  });
}

export function buildLinkedInCoachChecklistEmail(input: {
  analysis: ChecklistAnalysis;
  recipientName?: string | null;
  appOrigin: string;
}): LinkedInCoachChecklistEmail {
  const name = cleanLine(input.recipientName)
    || cleanLine(input.analysis.intelligence.profile.name)
    || "there";
  const isDraft = input.analysis.source === "base_resume_draft";
  const coachSteps = input.analysis.intelligence.coach?.steps ?? [];
  const actionPlan = buildLinkedInCoachActionPlan({
    steps: coachSteps,
    stepProgress: input.analysis.coachStepProgress,
    suggestedHeadline: input.analysis.suggested_headline,
    suggestedAbout: input.analysis.suggested_about,
    mediaEvidence: input.analysis.intelligence.profile.mediaEvidence,
  });
  const headlineItem = actionPlan.items.find((item) => item.stepId === "headline" && item.kind === "copy");
  const aboutItem = actionPlan.items.find((item) => item.stepId === "about" && item.kind === "copy");
  const photoItem = actionPlan.items.find((item) => item.stepId === "profile-photo" && item.kind === "media");
  const bannerItem = actionPlan.items.find((item) => item.stepId === "banner" && item.kind === "media");
  const experienceItem = actionPlan.items.find((item) => item.stepId === "experience" && item.kind === "action");
  const skillsItem = actionPlan.items.find((item) => item.stepId === "skills" && item.kind === "skills");
  const recommendationItem = actionPlan.items.find((item) => item.stepId === "recommendations" && item.kind === "templates");
  const headline = headlineItem?.details[0]?.value ?? "";
  const about = aboutItem?.details[0]?.value ?? "";
  const photoInstruction = photoItem?.instruction ?? null;
  const bannerInstruction = bannerItem?.instruction ?? null;
  const experienceDetails = experienceItem?.details ?? [];
  const skillDetails = skillsItem?.details ?? [];
  const skillsInstruction = skillsItem?.instruction ?? "";
  const recommendationDetails = recommendationItem?.details ?? [];
  const includeRecommendations = recommendationDetails.length > 0;
  const specializedSteps = new Set([
    headlineItem?.stepId,
    aboutItem?.stepId,
    photoItem?.stepId,
    bannerItem?.stepId,
    experienceItem?.stepId,
    skillsItem?.stepId,
    recommendationItem?.stepId,
  ].filter(Boolean));
  const additionalActions = actionPlan.items
    .filter((item) => !specializedSteps.has(item.stepId))
    .flatMap((item) => item.details.length
      ? item.details.map((detail) => ({
          label: [item.instruction, detail.label].filter(Boolean).join(" — "),
          action: detail.value,
        }))
      : [{ label: item.instruction, action: item.instruction }]);
  const subject = isDraft
    ? "Your proposed LinkedIn profile plan is ready."
    : input.analysis.score >= 85
      ? "Your LinkedIn profile is almost perfect. Here's your checklist."
      : "Your LinkedIn optimization checklist is ready.";
  const resumeDestination = new URL("/dashboard/builder", input.appOrigin);
  resumeDestination.searchParams.set("panel", "review");
  resumeDestination.searchParams.set("source", "linkedin");
  const analysisId = input.analysis.analysisId ?? "";
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(analysisId)) {
    resumeDestination.searchParams.set("linkedinAnalysisId", analysisId);
    resumeDestination.searchParams.set("linkedinStep", "resume-match");
  }
  const resumeUrl = resumeDestination.toString();
  const intro = isDraft
    ? "Your proposed LinkedIn plan is ready. It was created from your Base Resume and answers; TalentLaunch did not fetch your current LinkedIn profile fields. If you connected LinkedIn, its authorized photo rendition may have received technical crop checks."
    : "Your LinkedIn profile review is complete. Use this checklist to verify and maintain every section for stronger recruiter visibility.";
  const evidenceDisclaimer = isDraft
    ? "This is a planning draft based on your Base Resume, not an observation of your current LinkedIn profile fields. Verify every item on LinkedIn before making changes."
    : "TalentLaunch only reports evidence available to the analysis. Confirm every suggested change before updating LinkedIn.";
  const hasSelectedChanges = Boolean(
    headline
    || about
    || photoInstruction
    || bannerInstruction
    || experienceDetails.length
    || skillDetails.length
    || includeRecommendations
    || additionalActions.length,
  );

  const textLines = [
    subject,
    "",
    `Hey ${name},`,
    "",
    intro,
    "",
    ...(!hasSelectedChanges ? ["You reviewed every finding and did not add any profile changes to this checklist.", ""] : []),
    ...(headline ? ["Update your LinkedIn headline to:", headline, ""] : []),
    ...(about ? ["Update your LinkedIn About section to:", about, ""] : []),
    ...(photoInstruction ? [photoInstruction, ""] : []),
    ...(bannerInstruction ? [bannerInstruction, ""] : []),
    ...(experienceDetails.length ? [
      "Update these LinkedIn experience items:",
      "",
      ...experienceDetails.flatMap((detail) => [
        ...(detail.label ? [`${detail.label}:`] : []),
        detail.value,
        "",
      ]),
    ] : []),
    ...(skillDetails.length ? [
      `${skillsInstruction}:`,
      "",
      ...skillDetails.flatMap((detail) => [
        ...(detail.label ? [`${detail.label}:`] : []),
        detail.value,
        "",
      ]),
    ] : []),
    ...(includeRecommendations ? [
      "Send recommendation requests to your connections:",
      "",
      ...recommendationDetails.flatMap((detail) => [
        ...(detail.label ? [`${detail.label}:`] : []),
        detail.value,
        "",
      ]),
    ] : []),
    ...additionalActions.flatMap((item) => [`${item.label}:`, item.action, ""]),
    "Open My Resume",
    resumeUrl,
    "",
    evidenceDisclaimer,
  ];

  const checklistItems = [
    ...(headline ? [`<li><strong>Update your LinkedIn headline to:</strong><br>${escapeHtml(headline)}</li>`] : []),
    ...(about ? [`<li><strong>Update your LinkedIn About section to:</strong><br>${escapeHtml(about)}</li>`] : []),
    ...(photoInstruction ? [`<li><strong>${escapeHtml(photoInstruction)}</strong></li>`] : []),
    ...(bannerInstruction ? [`<li><strong>${escapeHtml(bannerInstruction)}</strong></li>`] : []),
    ...experienceDetails.map((detail) =>
      `<li><strong>${escapeHtml(detail.label || "Experience entry")}:</strong><br>${escapeHtml(detail.value)}</li>`),
    ...skillDetails.map((detail) =>
      `<li><strong>${escapeHtml([skillsInstruction, detail.label].filter(Boolean).join(" — "))}:</strong><br>${escapeHtml(detail.value)}</li>`),
    ...additionalActions.map((item) =>
      `<li><strong>${escapeHtml(item.label)}:</strong><br>${escapeHtml(item.action)}</li>`),
  ].join("");

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;background:#f4f5fb;color:#171926;font-family:Arial,sans-serif">
    <div style="display:none;max-height:0;overflow:hidden">${escapeHtml(isDraft ? "Your proposed LinkedIn plan is ready." : "Your evidence-led LinkedIn action plan is ready.")}</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f5fb">
      <tr>
        <td align="center" style="padding:32px 16px">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:640px;background:#ffffff;border:1px solid #e5e7f0;border-radius:16px">
            <tr>
              <td style="padding:32px">
                <div style="font-size:13px;font-weight:700;letter-spacing:.08em;color:#6d5dfc;text-transform:uppercase">TalentLaunch LinkedIn Coach</div>
                <h1 style="margin:12px 0 16px;font-size:28px;line-height:1.2">${escapeHtml(subject.replace(/\.$/, ""))}</h1>
                <p style="margin:0 0 20px;line-height:1.65">Hey ${escapeHtml(name)},</p>
                <p style="margin:0 0 24px;line-height:1.65">${escapeHtml(intro)}</p>
                ${!hasSelectedChanges ? '<p style="margin:0 0 24px;line-height:1.65">You reviewed every finding and did not add any profile changes to this checklist.</p>' : ""}
                ${checklistItems ? `<ul style="margin:0 0 28px;padding-left:22px;line-height:1.65">${checklistItems}</ul>` : ""}
                ${includeRecommendations ? `
                  <h2 style="margin:0 0 14px;font-size:18px">Send recommendation requests to your connections</h2>
                  ${recommendationDetails.map((detail) => recommendationHtml(detail.label ?? "Connection", detail.value)).join("")}
                ` : ""}
                <p style="margin:28px 0 0">
                  <a href="${escapeHtml(resumeUrl)}" style="display:inline-block;border-radius:8px;background:#6d5dfc;color:#ffffff;padding:13px 20px;text-decoration:none;font-weight:700">Open My Resume</a>
                </p>
                <p style="margin:24px 0 0;color:#696d7d;font-size:12px;line-height:1.55">${escapeHtml(evidenceDisclaimer)}</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, text: textLines.join("\n").trim(), html };
}

function recommendationHtml(label: string, value: string): string {
  return `<div style="margin:0 0 12px;padding:16px;border:1px solid #e5e7f0;border-radius:10px;background:#f8f8fc">
    <strong>${escapeHtml(label)}</strong>
    <p style="margin:8px 0 0;line-height:1.6">${escapeHtml(value)}</p>
  </div>`;
}

function cleanLine(value: unknown): string {
  return String(value ?? "")
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 1_000);
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character] ?? character);
}
