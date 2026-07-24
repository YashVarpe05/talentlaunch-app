import type { LinkedInResult } from "./ai";
import {
  type LinkedInCoachStep,
  type LinkedInImportSource,
  type LinkedInIntelligence,
} from "./linkedin-intelligence";
import type { LinkedInMediaAssessment } from "./linkedin-media";
import {
  isLinkedInCoachStepDecision,
  isLinkedInCoachStepDecisionAllowed,
  type LinkedInCoachStepProgress,
} from "./linkedin-coach-progress";

export const LINKEDIN_RECOMMENDATION_REQUEST_TEMPLATES = {
  manager:
    "Hi {{Name}}, I'm polishing my LinkedIn profile and was wondering if you'd be open to writing a short recommendation about our work together on {{project/team}}. Totally understand if now's not a good time.",
  peer:
    "Hey {{Name}}, I'm updating my LinkedIn and thought I'd ask — would you be comfortable writing a brief recommendation about working together on {{project}}?",
  client:
    "Hi {{Name}}, I'm refreshing my LinkedIn profile and wanted to ask if you'd be open to writing a brief recommendation about our collaboration on {{engagement}}.",
} as const;

export type LinkedInCoachChecklistEmail = {
  subject: string;
  text: string;
  html: string;
};

type ChecklistAnalysis = Pick<LinkedInResult, "score" | "suggested_headline"> & {
  analysisId?: string;
  source: LinkedInImportSource;
  coachStepProgress?: LinkedInCoachStepProgress;
  intelligence: Pick<LinkedInIntelligence, "coach" | "confidence" | "profile" | "targetKeywords">;
};

export function hasCompleteLinkedInCoachDecisions(analysis: ChecklistAnalysis): boolean {
  const coachSteps = analysis.intelligence.coach?.steps ?? [];
  if (!coachSteps.length) return false;
  return coachSteps.every((step) => {
    const decision = analysis.coachStepProgress?.[step.id]?.decision;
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
  const selected = (stepId: string) =>
    input.analysis.coachStepProgress?.[stepId]?.decision === "add_to_checklist";
  const headline = selected("headline") ? cleanLine(input.analysis.suggested_headline) : "";
  const profilePhoto = coachSteps.find((step) => step.id === "profile-photo");
  const banner = coachSteps.find((step) => step.id === "banner");
  const profilePhotoAssessment = input.analysis.intelligence.profile.mediaEvidence?.profilePhoto ?? null;
  const bannerAssessment = input.analysis.intelligence.profile.mediaEvidence?.banner ?? null;
  const skills = selected("skills")
    ? unique(input.analysis.intelligence.targetKeywords.missing)
    .map(cleanLine)
    .filter(Boolean)
    .slice(0, 12)
    : [];
  const includeRecommendations = selected("recommendations");
  const photoInstruction = selected("profile-photo") && profilePhoto
    ? mediaChecklistInstruction("profile_photo", profilePhoto, profilePhotoAssessment)
    : null;
  const bannerInstruction = selected("banner") && banner
    ? mediaChecklistInstruction("banner", banner, bannerAssessment)
    : null;
  const specializedSteps = new Set([
    ...(headline ? ["headline"] : []),
    ...(photoInstruction ? ["profile-photo"] : []),
    ...(bannerInstruction ? ["banner"] : []),
    ...(skills.length ? ["skills"] : []),
    ...(includeRecommendations ? ["recommendations"] : []),
  ]);
  const additionalActions = coachSteps
    .filter((step) => selected(step.id) && !specializedSteps.has(step.id))
    .map((step) => ({
      label: step.label,
      action: cleanLine(step.action) || cleanLine(step.suggestion) || cleanLine(step.summary),
    }))
    .filter((item): item is { label: string; action: string } => Boolean(item.action));
  const subject = isDraft
    ? "Your proposed LinkedIn profile plan is ready."
    : input.analysis.score >= 70 && input.analysis.intelligence.confidence >= 0.7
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
    || photoInstruction
    || bannerInstruction
    || skills.length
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
    ...(photoInstruction ? [photoInstruction, ""] : []),
    ...(bannerInstruction ? [bannerInstruction, ""] : []),
    ...(skills.length ? ["Add these supported skills to your LinkedIn profile:", skills.join(", "), ""] : []),
    ...(includeRecommendations ? [
      "Send recommendation requests to your connections:",
      "",
      "Manager:",
      LINKEDIN_RECOMMENDATION_REQUEST_TEMPLATES.manager,
      "",
      "Peer:",
      LINKEDIN_RECOMMENDATION_REQUEST_TEMPLATES.peer,
      "",
      "Client:",
      LINKEDIN_RECOMMENDATION_REQUEST_TEMPLATES.client,
      "",
    ] : []),
    ...additionalActions.flatMap((item) => [`${item.label}:`, item.action, ""]),
    "Open My Resume",
    resumeUrl,
    "",
    evidenceDisclaimer,
  ];

  const checklistItems = [
    ...(headline ? [`<li><strong>Update your LinkedIn headline to:</strong><br>${escapeHtml(headline)}</li>`] : []),
    ...(photoInstruction ? [`<li><strong>${escapeHtml(photoInstruction)}</strong></li>`] : []),
    ...(bannerInstruction ? [`<li><strong>${escapeHtml(bannerInstruction)}</strong></li>`] : []),
    ...(skills.length
      ? [`<li><strong>Add these supported skills:</strong><br>${skills.map(escapeHtml).join(", ")}</li>`]
      : []),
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
                  ${recommendationHtml("Manager", LINKEDIN_RECOMMENDATION_REQUEST_TEMPLATES.manager)}
                  ${recommendationHtml("Peer", LINKEDIN_RECOMMENDATION_REQUEST_TEMPLATES.peer)}
                  ${recommendationHtml("Client", LINKEDIN_RECOMMENDATION_REQUEST_TEMPLATES.client)}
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

function mediaChecklistInstruction(
  kind: "profile_photo" | "banner",
  step: LinkedInCoachStep,
  assessment: LinkedInMediaAssessment | null,
): string {
  const isPhoto = kind === "profile_photo";
  if (assessment?.source === "official_api") {
    return step.status === "warning"
      ? "Update your LinkedIn profile photo; the member-authorized LinkedIn rendition needs the technical adjustment described in your report."
      : "Keep your current LinkedIn profile photo; its member-authorized rendition passed the technical crop and quality checks.";
  }
  if (assessment?.source === "user_upload") {
    if (isPhoto) {
      return step.status === "warning"
        ? "Review your uploaded profile photo before using it on LinkedIn; it needs the technical adjustment described in your report."
        : "Your uploaded profile photo passed the technical crop and quality checks; apply it on LinkedIn only if it is the image you want to use.";
    }
    return step.status === "warning"
      ? "Review your uploaded banner before using it on LinkedIn; it needs the technical adjustment described in your report."
      : "Your uploaded banner passed the technical crop and quality checks; apply it on LinkedIn only if it is the image you want to use.";
  }
  if (isPhoto) {
    return step.status === "warning"
      ? "Update your LinkedIn profile photo; no image file was available for technical inspection."
      : "Verify that your LinkedIn profile photo is current; upload your own copy if you want technical crop checks.";
  }
  return step.status === "warning"
    ? "Add or update your LinkedIn banner; no banner image was available for technical inspection."
    : "Verify your LinkedIn banner; upload your own copy if you want technical crop checks.";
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

function unique(values: string[]): string[] {
  const seen = new Set<string>();
  return values.filter((value) => {
    const key = value.trim().toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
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
