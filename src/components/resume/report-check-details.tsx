import type { ComponentType } from "react";
import type { CheckResult, ResumeReport } from "@/lib/resume-checker";
import {
  ChecklistDetails,
  ParseRateDetails,
  SpellingDetails,
  TemplateDetails,
} from "./report-check-core-details";
import {
  ActionVerbDetails,
  BulletLengthDetails,
  ImpactDetails,
  RepetitionDetails,
} from "./report-check-content-details";
import { CheckItems, EvidenceRows } from "./report-check-evidence";
import {
  CredibilityDetails,
  InterviewRiskDetails,
  LinkedInDetails,
  SkillEvidenceDetails,
} from "./report-check-risk-details";
import {
  DateLinksDetails,
  SectionOrderDetails,
  TimelineDetails,
} from "./report-check-structure-details";

type ReportCheckDetailProps = { check: CheckResult; report: ResumeReport };
type ReportCheckRenderer = ComponentType<ReportCheckDetailProps>;

export const SPECIALIZED_REPORT_CHECK_IDS = [
  "ats_parse_rate",
  "writing_hygiene",
  "essential_sections",
  "contact_info",
  "template_design",
  "quantify_impact",
  "repetition",
  "bullet_length",
  "readability",
  "action_verbs",
  "section_order",
  "date_link_consistency",
  "employment_gaps",
  "career_progression",
  "peer_benchmark",
  "skill_evidence",
  "credibility",
  "interview_risks",
  "linkedin_resume_alignment",
  "linkedin_intelligence_strength",
  "linkedin_intelligence_consistency",
  "linkedin_verified_skills",
] as const;

const REPORT_CHECK_RENDERERS = {
  ats_parse_rate: ParseRateDetails,
  writing_hygiene: SpellingDetails,
  essential_sections: ChecklistDetails,
  contact_info: ChecklistDetails,
  template_design: TemplateDetails,
  quantify_impact: ImpactDetails,
  repetition: RepetitionDetails,
  bullet_length: BulletLengthDetails,
  readability: BulletLengthDetails,
  action_verbs: ActionVerbDetails,
  section_order: SectionOrderDetails,
  date_link_consistency: DateLinksDetails,
  employment_gaps: TimelineDetails,
  career_progression: TimelineDetails,
  peer_benchmark: SkillEvidenceDetails,
  skill_evidence: SkillEvidenceDetails,
  credibility: CredibilityDetails,
  interview_risks: InterviewRiskDetails,
  linkedin_resume_alignment: LinkedInDetails,
  linkedin_intelligence_strength: LinkedInDetails,
  linkedin_intelligence_consistency: LinkedInDetails,
  linkedin_verified_skills: SkillEvidenceDetails,
} satisfies Record<(typeof SPECIALIZED_REPORT_CHECK_IDS)[number], ReportCheckRenderer>;

export function ReportCheckDetails(props: ReportCheckDetailProps) {
  const Renderer = REPORT_CHECK_RENDERERS[props.check.id as keyof typeof REPORT_CHECK_RENDERERS];
  if (Renderer) return <Renderer {...props} />;
  if (props.check.items?.length) return <CheckItems items={props.check.items} />;
  return <EvidenceRows evidence={props.check.evidence} status={props.check.status} />;
}
