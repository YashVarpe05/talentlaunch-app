import "server-only";

import { matchResumeDeterministic } from "./ai";
import { listCareerRoleProfiles, type CareerRoleProfile } from "./career-roles";
import type { CanonicalResumeDocument } from "./resume-foundation";
import { resumeDocumentToText } from "./resume-foundation";
import { buildJobMatchIntelligence, type JobMatchIntelligence } from "./resume-job-intelligence";
import { builderJobFitLabel, describeBuilderJobFit, type BuilderJobTarget } from "./role-discovery-contract";
import type { ApplicationJobDescription } from "./applications";

const PRACTICE_COMPANIES: Record<string, { name: string; type: string; context: string }> = {
  "Frontend Developer": { name: "Northstar Product Studio", type: "B2B product studio", context: "a product team building accessible analytics tools for growing businesses" },
  "Backend Developer": { name: "Harbor Systems Lab", type: "Platform engineering company", context: "a platform team operating secure workflow and data services" },
  "Full Stack Developer": { name: "Meridian Product Labs", type: "SaaS product company", context: "a cross-functional team delivering customer-facing SaaS workflows" },
  "AI Engineer": { name: "Lattice AI Studio", type: "Applied AI company", context: "an applied AI team shipping evaluated, evidence-grounded assistant workflows" },
  "Machine Learning Engineer": { name: "Signal Research Systems", type: "Machine learning company", context: "a machine learning team turning experiments into monitored services" },
  "Data Scientist": { name: "Atlas Insights Group", type: "Data products company", context: "a data team helping product leaders make measurable decisions" },
  "DevOps Engineer": { name: "Nimbus Platform Works", type: "Cloud platform company", context: "a platform group improving deployment safety and service reliability" },
  "Cloud Engineer": { name: "Orbit Cloud Services", type: "Cloud infrastructure company", context: "a cloud team operating secure and cost-aware application environments" },
  "Android Developer": { name: "PocketWorks Mobile", type: "Consumer mobile company", context: "a mobile product team serving users across a broad device range" },
  "Cybersecurity Engineer": { name: "Shieldline Security Lab", type: "Security engineering company", context: "a security team strengthening application and cloud controls" },
  "Product Manager": { name: "Launchpad Product Collective", type: "Digital product company", context: "a product organization aligning customer evidence with delivery priorities" },
  "UI/UX Designer": { name: "Canvas Experience Studio", type: "Experience design studio", context: "a design team creating accessible, research-led digital products" },
  "Research Engineer": { name: "Frontier Applied Research", type: "Applied research lab", context: "a research group converting validated methods into useful prototypes" },
};

function evaluate(document: CanonicalResumeDocument, resumeText: string, jobDescription: string, targetRole: string): JobMatchIntelligence {
  const match = matchResumeDeterministic({ resumeText, jdText: jobDescription });
  return buildJobMatchIntelligence({ document, jobDescription, targetRole, match });
}

function practiceDescription(profile: CareerRoleProfile): string {
  const company = PRACTICE_COMPANIES[profile.label];
  const core = profile.skills.filter((skill) => skill.priority === "core");
  const preferred = profile.skills.filter((skill) => skill.priority !== "core");
  return [
    `${profile.label} - practice job description`,
    `Sample organization: ${company.name} (${company.type})`,
    "This is a Talent Launch practice target generated for career planning. It is not a live vacancy or an offer from the named sample organization.",
    "",
    "Role overview",
    `Join ${company.context}. The role values clear evidence of delivered work, collaboration, and responsible engineering decisions.`,
    "",
    "Responsibilities",
    ...profile.responsibilities.map((item) => `- You will ${item.charAt(0).toLowerCase()}${item.slice(1)}`),
    "",
    "Required skills",
    ...core.map((skill) => `- Strong hands-on experience with ${skill.name} is required.`),
    "",
    "Preferred skills",
    ...preferred.map((skill) => `- ${skill.name} is preferred and should be supported by a project, work example, or learning artifact.`),
    "",
    "Application evidence",
    "Show specific outcomes, scope, decisions, and links that you can explain in an interview. Do not add a skill or metric that you cannot verify.",
  ].join("\n");
}

export function buildPracticeJobTargets(
  document: CanonicalResumeDocument,
  currentTargetRole: string | null = null,
  limit = 10,
): BuilderJobTarget[] {
  const preferredRole = currentTargetRole?.trim().toLowerCase() ?? "";
  const resumeText = resumeDocumentToText(document);
  return listCareerRoleProfiles()
    .map((profile) => {
      const jobDescription = practiceDescription(profile);
      const fit = evaluate(document, resumeText, jobDescription, profile.label);
      const company = PRACTICE_COMPANIES[profile.label];
      return {
        id: `practice:${profile.label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`,
        source: "practice" as const,
        applicationId: null,
        roleTitle: profile.label,
        company: company.name,
        companyType: company.type,
        jobDescription,
        fit,
        fitLabel: builderJobFitLabel(fit.score),
        whyFit: describeBuilderJobFit(fit),
        disclaimer: "Practice target generated from a role baseline and ranked against your current Resume. This is not a live job listing.",
        updatedAt: null,
      };
    })
    .sort((left, right) => {
      const leftRank = left.fit.score + (left.roleTitle.toLowerCase() === preferredRole ? 8 : 0);
      const rightRank = right.fit.score + (right.roleTitle.toLowerCase() === preferredRole ? 8 : 0);
      return rightRank - leftRank || left.roleTitle.localeCompare(right.roleTitle);
    })
    .slice(0, Math.max(10, Math.min(limit, 13)));
}

export function buildApplicationJobTargets(
  document: CanonicalResumeDocument,
  applications: ApplicationJobDescription[],
): BuilderJobTarget[] {
  const resumeText = resumeDocumentToText(document);
  return applications
    .filter((application) => application.jd_text.trim().length >= 50)
    .slice(0, 20)
    .map((application) => {
      const fit = evaluate(document, resumeText, application.jd_text, application.role_title);
      return {
        id: `application:${application.id}`,
        source: "application" as const,
        applicationId: application.id,
        roleTitle: application.role_title,
        company: application.company,
        companyType: "Saved application",
        jobDescription: application.jd_text,
        fit,
        fitLabel: builderJobFitLabel(fit.score),
        whyFit: describeBuilderJobFit(fit),
        disclaimer: "Saved application job description. Fit measures visible Resume evidence, not hiring probability.",
        updatedAt: application.updated_at,
      };
    });
}
