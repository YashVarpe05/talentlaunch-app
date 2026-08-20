import "server-only";

import { listApplicationJobDescriptions } from "./applications";
import { getCurrentBaseResume } from "./base-resume";
import { getStoredGithubPublicScan, normalizeGithubPublicScan } from "./github-public-scan";
import { listCareerGeneratedProjectEvidence } from "./github-store";
import {
  buildLinkedInEvidenceSnapshot,
  type LinkedInEvidenceSnapshot,
} from "./linkedin-evidence-freshness";
import {
  getLatestPortfolioIntelligence,
  getLatestPortfolioIntelligenceStrict,
} from "./portfolio-intelligence-service";
import {
  buildCanonicalResumeDocument,
  normalizeCanonicalResumeDocument,
  type CanonicalResumeDocument,
} from "./resume-foundation";

export async function loadLinkedInEvidenceSources(
  userId: string,
  options: { strict?: boolean } = {},
) {
  const strict = options.strict === true;
  const [baseResume, storedGithubScan, generatedProjects, portfolio, applicationJobDescriptions] = await Promise.all([
    getCurrentBaseResume(userId, { throwOnError: strict }),
    getStoredGithubPublicScan(userId, { throwOnError: strict }),
    listCareerGeneratedProjectEvidence(userId, { throwOnError: strict }),
    strict
      ? getLatestPortfolioIntelligenceStrict(userId)
      : getLatestPortfolioIntelligence(userId).catch(() => null),
    strict
      ? listApplicationJobDescriptions(userId, { throwOnError: true })
      : listApplicationJobDescriptions(userId).catch(() => []),
  ]);
  const githubScan = storedGithubScan ?? normalizeGithubPublicScan(baseResume?.github_scan);
  let resumeDocument: CanonicalResumeDocument | null = null;
  if (baseResume?.parsed_data) {
    try {
      resumeDocument = normalizeCanonicalResumeDocument(baseResume.parsed_data);
    } catch {
      try {
        if (baseResume.resume_text) {
          resumeDocument = buildCanonicalResumeDocument(baseResume.resume_text, { source: "migration" }).document;
        }
      } catch {
        resumeDocument = null;
      }
    }
  } else if (baseResume?.resume_text) {
    try {
      resumeDocument = buildCanonicalResumeDocument(baseResume.resume_text, { source: "migration" }).document;
    } catch {
      resumeDocument = null;
    }
  }
  return {
    baseResume,
    resumeDocument,
    githubScan,
    generatedProjects,
    portfolio,
    applicationJobDescriptions,
  };
}

export function snapshotLinkedInEvidenceSources(
  userId: string,
  sources: Awaited<ReturnType<typeof loadLinkedInEvidenceSources>>,
): LinkedInEvidenceSnapshot {
  return buildLinkedInEvidenceSnapshot({
    userScope: userId,
    resume: sources.resumeDocument ? {
      document: sources.resumeDocument,
      resumeText: sources.baseResume?.resume_text ?? null,
      versionId: sources.baseResume?.resume_version_id ?? null,
    } : null,
    github: sources.githubScan,
    projects: sources.generatedProjects,
    portfolio: sources.portfolio,
    applications: sources.applicationJobDescriptions,
  });
}

export async function loadCurrentLinkedInEvidenceSnapshot(
  userId: string,
  options: { strict?: boolean } = {},
): Promise<LinkedInEvidenceSnapshot> {
  const sources = await loadLinkedInEvidenceSources(userId, options);
  return snapshotLinkedInEvidenceSources(userId, sources);
}
