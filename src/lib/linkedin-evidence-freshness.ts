import { sha256Hex, stableResumeJson } from "./resume-hash";
import type { ApplicationJobDescription } from "./applications";
import type { CareerGeneratedProjectEvidence } from "./github-store";
import type { GithubPublicScan } from "./github-public-scan";
import {
  LINKEDIN_EVIDENCE_SNAPSHOT_VERSION,
  LINKEDIN_EVIDENCE_SOURCES,
  type LinkedInEvidenceFreshness,
  type LinkedInEvidenceSnapshot,
  type LinkedInEvidenceSource,
} from "./linkedin-evidence-contract";

export {
  LINKEDIN_EVIDENCE_SNAPSHOT_VERSION,
  LINKEDIN_EVIDENCE_SOURCES,
  type LinkedInEvidenceFreshness,
  type LinkedInEvidenceSnapshot,
  type LinkedInEvidenceSource,
} from "./linkedin-evidence-contract";

export type LinkedInEvidenceSnapshotInput = {
  userScope: string;
  resume: {
    document: unknown;
    resumeText: string | null;
    versionId: string | null;
  } | null;
  github: GithubPublicScan | null;
  projects: CareerGeneratedProjectEvidence[];
  portfolio: { sourceFingerprint: string } | null;
  applications: ApplicationJobDescription[];
};

const DIGEST_PATTERN = /^[a-f0-9]{64}$/;

function normalizedText(value: string | null | undefined): string | null {
  const normalized = value?.replace(/\s+/g, " ").trim() ?? "";
  return normalized || null;
}

function sourceDigest(userScope: string, source: LinkedInEvidenceSource, value: unknown): string {
  return sha256Hex(stableResumeJson({
    schemaVersion: LINKEDIN_EVIDENCE_SNAPSHOT_VERSION,
    source,
    userScope,
    value,
  }));
}

function aggregateFingerprint(sources: LinkedInEvidenceSnapshot["sources"]): string {
  return sha256Hex(stableResumeJson({
    schemaVersion: LINKEDIN_EVIDENCE_SNAPSHOT_VERSION,
    sources,
  }));
}

function githubProjection(github: GithubPublicScan) {
  const repos = (values: GithubPublicScan["featuredRepos"]) => values
    .map((repo) => ({
      name: normalizedText(repo.name),
      url: normalizedText(repo.url),
      description: normalizedText(repo.description),
      language: normalizedText(repo.language),
    }))
    .sort((left, right) => stableResumeJson(left).localeCompare(stableResumeJson(right)));
  const languages = github.topLanguages
    .map((language) => ({
      name: normalizedText(language.name),
      lang: normalizedText(language.lang),
      repos: language.repos,
      pct: language.pct,
    }))
    .sort((left, right) => stableResumeJson(left).localeCompare(stableResumeJson(right)));
  return {
    profileUrl: normalizedText(github.profileUrl),
    languages,
    featuredRepos: repos(github.featuredRepos),
    pinnedRepos: repos(github.pinnedRepos),
  };
}

function projectProjection(projects: CareerGeneratedProjectEvidence[]) {
  return projects
    .map((project) => ({
      name: normalizedText(project.name),
      url: normalizedText(project.url),
      skills: project.skills.map((skill) => normalizedText(skill)).filter(Boolean).sort(),
      mock: project.mock,
      commitSha: normalizedText(project.commitSha),
    }))
    .sort((left, right) => stableResumeJson(left).localeCompare(stableResumeJson(right)));
}

function applicationProjection(userScope: string, applications: ApplicationJobDescription[]) {
  return applications
    .map((application) => ({
      company: normalizedText(application.company),
      role: normalizedText(application.role_title),
      descriptionDigest: sha256Hex(stableResumeJson({
        userScope,
        value: normalizedText(application.jd_text),
      })),
    }))
    .sort((left, right) => stableResumeJson(left).localeCompare(stableResumeJson(right)));
}

export function buildLinkedInEvidenceSnapshot(
  input: LinkedInEvidenceSnapshotInput,
): LinkedInEvidenceSnapshot {
  const scope = input.userScope.trim();
  if (!scope) throw new Error("LinkedIn evidence snapshots require a user scope.");

  const projects = projectProjection(input.projects);
  const applications = applicationProjection(scope, input.applications);
  const sources: LinkedInEvidenceSnapshot["sources"] = {
    base_resume: input.resume
      ? sourceDigest(scope, "base_resume", {
          document: input.resume.document,
          resumeText: normalizedText(input.resume.resumeText),
          versionId: normalizedText(input.resume.versionId),
        })
      : null,
    github: input.github
      ? sourceDigest(scope, "github", githubProjection(input.github))
      : null,
    project_library: projects.length
      ? sourceDigest(scope, "project_library", projects)
      : null,
    portfolio: input.portfolio
      ? sourceDigest(scope, "portfolio", input.portfolio.sourceFingerprint)
      : null,
    applications: applications.length
      ? sourceDigest(scope, "applications", applications)
      : null,
  };

  return {
    schemaVersion: LINKEDIN_EVIDENCE_SNAPSHOT_VERSION,
    fingerprint: aggregateFingerprint(sources),
    sources,
  };
}

export function normalizeLinkedInEvidenceSnapshot(value: unknown): LinkedInEvidenceSnapshot | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (
    record.schemaVersion !== LINKEDIN_EVIDENCE_SNAPSHOT_VERSION
    || typeof record.fingerprint !== "string"
    || !DIGEST_PATTERN.test(record.fingerprint)
    || !record.sources
    || typeof record.sources !== "object"
    || Array.isArray(record.sources)
  ) return null;

  const rawSources = record.sources as Record<string, unknown>;
  const sources = Object.fromEntries(LINKEDIN_EVIDENCE_SOURCES.map((source) => {
    const digest = rawSources[source];
    return [source, digest === null || (typeof digest === "string" && DIGEST_PATTERN.test(digest))
      ? digest
      : undefined];
  })) as Record<LinkedInEvidenceSource, string | null | undefined>;
  if (LINKEDIN_EVIDENCE_SOURCES.some((source) => sources[source] === undefined)) return null;

  const normalizedSources = sources as LinkedInEvidenceSnapshot["sources"];
  if (aggregateFingerprint(normalizedSources) !== record.fingerprint) return null;
  return {
    schemaVersion: LINKEDIN_EVIDENCE_SNAPSHOT_VERSION,
    fingerprint: record.fingerprint,
    sources: normalizedSources,
  };
}

export function resolveLinkedInEvidenceFreshness(input: {
  storedSnapshot: unknown;
  currentSnapshot: LinkedInEvidenceSnapshot;
  analysisId?: string | null;
  latestAnalysisId?: string | null;
}): LinkedInEvidenceFreshness {
  const stored = normalizeLinkedInEvidenceSnapshot(input.storedSnapshot);
  const isHistorical = Boolean(
    input.analysisId
    && input.latestAnalysisId
    && input.analysisId !== input.latestAnalysisId,
  );
  const changedSources = stored
    ? LINKEDIN_EVIDENCE_SOURCES.filter(
        (source) => stored.sources[source] !== input.currentSnapshot.sources[source],
      )
    : [];

  if (input.analysisId && !input.latestAnalysisId) {
    return {
      status: "unknown",
      changedSources,
      actionable: false,
      reason: "freshness_check_unavailable",
    };
  }

  if (isHistorical) {
    return {
      status: "historical",
      changedSources,
      actionable: false,
      reason: "newer_analysis_exists",
    };
  }
  if (!stored) {
    return {
      status: "unknown",
      changedSources: [],
      actionable: false,
      reason: "snapshot_missing",
    };
  }
  if (changedSources.length) {
    return {
      status: "source_changed",
      changedSources,
      actionable: false,
      reason: "source_evidence_changed",
    };
  }
  return {
    status: "current",
    changedSources: [],
    actionable: true,
    reason: "current",
  };
}

export function withLinkedInEvidenceFreshness<
  T extends { analysisId?: string; evidenceSnapshot?: unknown },
>(
  analysis: T,
  currentSnapshot: LinkedInEvidenceSnapshot | null,
  latestAnalysisId?: string | null,
): T & {
  evidenceSnapshot?: LinkedInEvidenceSnapshot;
  evidenceFreshness: LinkedInEvidenceFreshness;
} {
  const evidenceSnapshot = normalizeLinkedInEvidenceSnapshot(analysis.evidenceSnapshot);
  const evidenceFreshness = currentSnapshot
    ? resolveLinkedInEvidenceFreshness({
        storedSnapshot: evidenceSnapshot,
        currentSnapshot,
        analysisId: analysis.analysisId,
        latestAnalysisId,
      })
    : analysis.analysisId && latestAnalysisId && analysis.analysisId !== latestAnalysisId
      ? {
          status: "historical" as const,
          changedSources: [],
          actionable: false,
          reason: "newer_analysis_exists" as const,
        }
      : {
          status: "unknown" as const,
          changedSources: [],
          actionable: false,
          reason: "freshness_check_unavailable" as const,
        };
  return {
    ...analysis,
    ...(evidenceSnapshot ? { evidenceSnapshot } : { evidenceSnapshot: undefined }),
    evidenceFreshness,
  };
}
