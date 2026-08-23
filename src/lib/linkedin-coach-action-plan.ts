import type {
  LinkedInCoachStep,
  LinkedInCoachPresentation,
} from "./linkedin-intelligence";
import type { LinkedInMediaAssessment } from "./linkedin-media";
import type { LinkedInCoachStepProgress } from "./linkedin-coach-progress";

export const LINKEDIN_RECOMMENDATION_REQUEST_TEMPLATES = {
  manager:
    "Hi {{Name}}, I'm polishing my LinkedIn profile and was wondering if you'd be open to writing a short recommendation about our work together on {{project/team}}. Totally understand if now's not a good time.",
  peer:
    "Hey {{Name}}, I'm updating my LinkedIn and thought I'd ask — would you be comfortable writing a brief recommendation about working together on {{project}}?",
  client:
    "Hi {{Name}}, I'm refreshing my LinkedIn profile and wanted to ask if you'd be open to writing a brief recommendation about our collaboration on {{engagement}}.",
} as const;

export type LinkedInCoachActionPlanItem = {
  stepId: LinkedInCoachStep["id"];
  label: string;
  title: string;
  kind: "copy" | "skills" | "media" | "templates" | "action";
  instruction: string;
  details: Array<{
    label?: string;
    value: string;
  }>;
  copyText: string;
};

export type LinkedInCoachActionPlan = {
  items: LinkedInCoachActionPlanItem[];
  copyText: string;
};

type ActionPlanInput = {
  steps: LinkedInCoachStep[];
  stepProgress?: LinkedInCoachStepProgress;
  suggestedHeadline?: string | null;
  suggestedAbout?: string | null;
  mediaEvidence?: {
    profilePhoto?: LinkedInMediaAssessment | null;
    banner?: LinkedInMediaAssessment | null;
  };
};

export function buildLinkedInCoachActionPlan(input: ActionPlanInput): LinkedInCoachActionPlan {
  const items = input.steps.flatMap((step) => {
    const progress = input.stepProgress?.[step.id];
    if (progress?.decision !== "add_to_checklist") return [];
    if (!canAddLinkedInCoachStepToChecklist(step, progress.selection)) return [];

    const item = buildActionPlanItem(step, progress.selection, input);
    return item ? [item] : [];
  });

  return {
    items,
    copyText: items.map((item) => item.copyText).join("\n\n"),
  };
}

export function canAddLinkedInCoachStepToChecklist(
  step: LinkedInCoachStep,
  selection: LinkedInCoachStepProgress[string]["selection"] = {},
): boolean {
  const presentation = step.presentation;
  const hasWrittenAction = Boolean(cleanLine(step.action) || cleanLine(step.suggestion));

  if (presentation?.kind === "copy-comparison") {
    if (!presentation.options.length) return hasWrittenAction || Boolean(cleanLine(presentation.suggested));
    return presentation.options.some((option) => option.id === selection?.optionId);
  }
  if (presentation?.kind === "skills-evidence") {
    if (!presentation.suggested.length) return hasWrittenAction;
    const selected = selection?.skillIds ?? [];
    return selected.length > 0
      && selected.every((skill) => presentation.suggested.some((suggested) => sameValue(suggested, skill)));
  }
  if (presentation?.kind === "rewrite-pairs") {
    if (!presentation.items.length) return hasWrittenAction;
    const rewriteIds = selection?.rewriteIds ?? [];
    const clarificationIds = selection?.clarificationIds ?? [];
    return rewriteIds.length + clarificationIds.length > 0
      && rewriteIds.every((id) => presentation.items.some(
        (item) => item.id === id && !item.requiresClarification,
      ))
      && clarificationIds.every((id) => presentation.items.some(
        (item) => item.id === id && item.requiresClarification,
      ));
  }
  if (presentation?.kind === "experience-entries" && presentation.decisionMode === "role-reminders") {
    if (!presentation.entries.length) return hasWrittenAction;
    const actionIds = selection?.experienceActionIds ?? [];
    const clarificationIds = selection?.experienceClarificationIds ?? [];
    return actionIds.length + clarificationIds.length > 0
      && actionIds.every((id) => presentation.entries.some(
        (entry) => entry.id === id && entry.status === "warning" && !entry.requiresClarification,
      ))
      && clarificationIds.every((id) => presentation.entries.some(
        (entry) => entry.id === id && entry.status === "warning" && entry.requiresClarification,
      ));
  }
  if (presentation?.kind === "recommendation-templates") return presentation.templates.length > 0;
  if (presentation?.kind === "media-diagnostic") return true;
  return hasWrittenAction;
}

function buildActionPlanItem(
  step: LinkedInCoachStep,
  selection: LinkedInCoachStepProgress[string]["selection"],
  input: ActionPlanInput,
): LinkedInCoachActionPlanItem | null {
  if (step.id === "headline" || step.id === "about") {
    const fallback = step.id === "headline" ? input.suggestedHeadline : input.suggestedAbout;
    const copyLimit = step.id === "about" ? 1_500 : 320;
    const requiresExplicitOption = step.presentation?.kind === "copy-comparison"
      && step.presentation.options.length > 0;
    const selectedCopy = resolveSelectedCopy(step.presentation, selection?.optionId, copyLimit)
      || (!requiresExplicitOption ? cleanCopyText(fallback, copyLimit) || cleanCopyText(step.suggestion, copyLimit) : "");
    if (selectedCopy) {
      return createActionPlanItem({
        step,
        kind: "copy",
        instruction: step.id === "headline"
          ? "Update your LinkedIn headline to"
          : "Update your LinkedIn About section to",
        details: [{ value: selectedCopy }],
      });
    }
    if (requiresExplicitOption) return null;
  }

  if (step.id === "profile-photo" || step.id === "banner") {
    const assessment = step.id === "profile-photo"
      ? input.mediaEvidence?.profilePhoto
      : input.mediaEvidence?.banner;
    const presentationSource = step.presentation?.kind === "media-diagnostic"
      ? step.presentation.source
      : null;
    return createActionPlanItem({
      step,
      kind: "media",
      instruction: mediaChecklistInstruction(
        step.id === "profile-photo" ? "profile_photo" : "banner",
        step,
        assessment?.source ?? presentationSource,
      ),
      details: [],
    });
  }

  if (step.id === "skills") {
    const presentation = step.presentation?.kind === "skills-evidence"
      ? step.presentation
      : null;
    const presentationGaps = presentation?.suggested ?? [];
    const eligibleGaps = unique(presentationGaps);
    const requestedSkills = selection?.skillIds ?? [];
    const skills = unique(
      requestedSkills.filter((skill) => eligibleGaps.some((gap) => sameValue(gap, skill))),
    ).slice(0, 12);
    if (skills.length) {
      const selectedEvidence = skills.map((skill) => ({
        skill,
        evidence: presentation?.items?.find((item) => sameValue(item.claim, skill)),
      }));
      const ready = selectedEvidence
        .filter(({ evidence }) => evidence?.status === "supported" || evidence?.status === "verified")
        .map(({ skill }) => skill);
      const needsEvidence = selectedEvidence
        .filter(({ evidence }) => evidence?.status !== "supported" && evidence?.status !== "verified")
        .map(({ skill }) => skill);
      const details = [
        ...(ready.length ? [{
          ...(needsEvidence.length ? { label: "Ready to add" } : {}),
          value: ready.join(", "),
        }] : []),
        ...(needsEvidence.length ? [{
          ...(ready.length ? { label: "Confirm evidence first" } : {}),
          value: needsEvidence.join(", "),
        }] : []),
      ];
      return createActionPlanItem({
        step,
        kind: "skills",
        instruction: needsEvidence.length
          ? ready.length
            ? "Add supported skills and verify the remaining claims"
            : "Confirm evidence before adding these skills"
          : "Add these skills to your LinkedIn profile",
        details,
      });
    }
    if (presentationGaps.length) return null;
  }

  if (step.id === "achievements" && step.presentation?.kind === "rewrite-pairs") {
    const items = step.presentation.items;
    const selectionRecorded = selection?.rewriteIds != null || selection?.clarificationIds != null;
    const rewriteIds = selectionRecorded
      ? selection?.rewriteIds ?? []
      : items.filter((item) => !item.requiresClarification).map((item) => item.id);
    const clarificationIds = selectionRecorded
      ? selection?.clarificationIds ?? []
      : items.filter((item) => item.requiresClarification).map((item) => item.id);
    const accepted = items.filter((item) => rewriteIds.includes(item.id) && !item.requiresClarification);
    const needsEvidence = items.filter((item) => clarificationIds.includes(item.id));
    const details = [
      ...accepted.map((item) => ({
        label: rewriteRoleLabel(item.roleLabel, item.dateRange),
        value: cleanLine(item.after),
      })),
      ...needsEvidence.map((item) => ({
        label: `${rewriteRoleLabel(item.roleLabel, item.dateRange)} — Needs evidence`,
        value: cleanLine(item.clarification)
          || `Verify the evidence for this current wording before rewriting it: ${cleanLine(item.before)}`,
      })),
    ].filter((detail) => detail.value);
    if (details.length) {
      return createActionPlanItem({
        step,
        kind: "copy",
        instruction: accepted.length
          ? needsEvidence.length
            ? "Apply grounded rewrites and resolve the remaining evidence gaps"
            : "Update these LinkedIn experience bullets"
          : "Verify these LinkedIn experience bullets before rewriting them",
        details,
      });
    }
    if (items.length) return null;
  }

  if (
    step.id === "experience"
    && step.presentation?.kind === "experience-entries"
    && step.presentation.decisionMode === "role-reminders"
  ) {
    const entries = step.presentation.entries;
    const selectionRecorded = selection?.experienceActionIds != null
      || selection?.experienceClarificationIds != null;
    const defaultReminderEntries = entries
      .filter((entry) => entry.status === "warning")
      .slice(0, 12);
    const actionIds = selectionRecorded
      ? selection?.experienceActionIds ?? []
      : defaultReminderEntries
          .filter((entry) => !entry.requiresClarification)
          .map((entry) => entry.id);
    const clarificationIds = selectionRecorded
      ? selection?.experienceClarificationIds ?? []
      : defaultReminderEntries
          .filter((entry) => entry.requiresClarification)
          .map((entry) => entry.id);
    const selectedActions = entries.filter((entry) => actionIds.includes(entry.id));
    const selectedClarifications = entries.filter((entry) => clarificationIds.includes(entry.id));
    const details = [
      ...selectedActions.map((entry) => ({
        label: experienceEntryLabel(entry.roleLabel, entry.dateRange, entry.title),
        value: cleanLine(entry.action) || "Add the missing role details using only facts you can verify.",
      })),
      ...selectedClarifications.map((entry) => ({
        label: `${experienceEntryLabel(entry.roleLabel, entry.dateRange, entry.title)} — Needs clarification`,
        value: cleanLine(entry.action) || "Confirm the role, organization, and dates before editing this entry.",
      })),
    ];
    if (details.length) {
      return createActionPlanItem({
        step,
        kind: "action",
        instruction: "Update these LinkedIn experience items",
        details,
      });
    }
    if (entries.length) return null;
  }

  if (step.id === "recommendations") {
    const templates = recommendationTemplates(step.presentation);
    return createActionPlanItem({
      step,
      kind: "templates",
      instruction: "Send recommendation requests to your connections",
      details: templates,
    });
  }

  const action = cleanLine(step.action) || cleanLine(step.suggestion);
  if (!action) return null;
  return createActionPlanItem({
    step,
    kind: "action",
    instruction: step.label,
    details: [{ value: action }],
  });
}

function createActionPlanItem(input: {
  step: LinkedInCoachStep;
  kind: LinkedInCoachActionPlanItem["kind"];
  instruction: string;
  details: LinkedInCoachActionPlanItem["details"];
}): LinkedInCoachActionPlanItem {
  const copyLines = [
    `${input.instruction}:`,
    ...input.details.flatMap((detail) => [
      ...(detail.label ? [`${detail.label}:`] : []),
      detail.value,
    ]),
  ];
  return {
    stepId: input.step.id,
    label: input.step.label,
    title: input.step.title,
    kind: input.kind,
    instruction: input.instruction,
    details: input.details,
    copyText: copyLines.join("\n"),
  };
}

function resolveSelectedCopy(
  presentation: LinkedInCoachPresentation | undefined,
  optionId: string | undefined,
  maxLength: number,
): string {
  if (presentation?.kind !== "copy-comparison") return "";
  const selected = optionId
    ? presentation.options.find((option) => option.id === optionId)
    : null;
  return cleanCopyText(selected?.text, maxLength);
}

function recommendationTemplates(
  presentation: LinkedInCoachPresentation | undefined,
): LinkedInCoachActionPlanItem["details"] {
  if (presentation?.kind === "recommendation-templates" && presentation.templates.length) {
    return presentation.templates.map((template) => ({
      label: template.relationship,
      value: cleanLine(template.message),
    }));
  }
  return [
    { label: "Manager", value: LINKEDIN_RECOMMENDATION_REQUEST_TEMPLATES.manager },
    { label: "Peer", value: LINKEDIN_RECOMMENDATION_REQUEST_TEMPLATES.peer },
    { label: "Client", value: LINKEDIN_RECOMMENDATION_REQUEST_TEMPLATES.client },
  ];
}

function mediaChecklistInstruction(
  kind: "profile_photo" | "banner",
  step: LinkedInCoachStep,
  source: LinkedInMediaAssessment["source"] | null | undefined,
): string {
  const isPhoto = kind === "profile_photo";
  if (source === "official_api") {
    return step.status === "warning"
      ? "Update your LinkedIn profile photo; the member-authorized LinkedIn rendition needs the technical adjustment described in your report."
      : "Keep your current LinkedIn profile photo; its member-authorized rendition passed the technical crop and quality checks.";
  }
  if (source === "user_upload") {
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

function cleanLine(value: unknown): string {
  return String(value ?? "")
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 1_000);
}

function cleanCopyText(value: unknown, maxLength: number): string {
  return String(value ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, maxLength);
}

function rewriteRoleLabel(roleLabel: string | null | undefined, dateRange: string | null | undefined): string {
  return [cleanLine(roleLabel) || "Role scope needs confirmation", cleanLine(dateRange)]
    .filter(Boolean)
    .join(" · ");
}

function experienceEntryLabel(
  roleLabel: string | null | undefined,
  dateRange: string | null | undefined,
  legacyTitle: string,
): string {
  const direct = [cleanLine(roleLabel), cleanLine(dateRange)].filter(Boolean).join(" · ");
  return direct || cleanLine(legacyTitle) || "Experience entry";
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

function sameValue(left: string, right: string): boolean {
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}
