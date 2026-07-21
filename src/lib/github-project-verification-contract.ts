export type GithubProjectCheckStatus = "pass" | "attention" | "pending";
export type GithubProjectVerificationStatus = "verified" | "attention" | "pending";
export type GithubProjectSyncStatus = "complete" | "resume_required" | "pending";

export type GithubRepositoryInspection = {
  repoUrl: string;
  isPublic: boolean;
  hasReadme: boolean;
  expectedFileCount: number;
  missingFiles: string[];
  language: string | null;
  pushedAt: string | null;
  treeTruncated: boolean;
};

export type GithubProjectVerification = {
  mode: "github" | "preview";
  status: GithubProjectVerificationStatus;
  syncStatus: GithubProjectSyncStatus;
  skills: string[];
  checks: Array<{
    id: "repository" | "readme" | "files" | "activity";
    label: string;
    status: GithubProjectCheckStatus;
    detail: string;
  }>;
  recommendationId: string | null;
};

type VerificationInput = {
  skills: string[];
  mode: GithubProjectVerification["mode"];
  inspection: GithubRepositoryInspection | null;
  syncStatus: GithubProjectSyncStatus;
  recommendationId?: string | null;
};

export function buildGithubProjectVerification(input: VerificationInput): GithubProjectVerification {
  const checks = input.inspection
    ? inspectionChecks(input.inspection, input.mode)
    : pendingChecks();
  const hasAttention = checks.some((check) => check.status === "attention");
  const status: GithubProjectVerificationStatus = !input.inspection
    ? "pending"
    : hasAttention
      ? "attention"
      : "verified";

  return {
    mode: input.mode,
    status,
    syncStatus: input.syncStatus,
    skills: input.skills,
    checks,
    recommendationId: input.recommendationId ?? null,
  };
}

function inspectionChecks(
  inspection: GithubRepositoryInspection,
  mode: GithubProjectVerification["mode"],
): GithubProjectVerification["checks"] {
  const preview = mode === "preview";
  const matchedFileCount = inspection.expectedFileCount - inspection.missingFiles.length;
  return [
    {
      id: "repository",
      label: "Public repository",
      status: inspection.isPublic ? "pass" : "attention",
      detail: preview
        ? "Simulated repository creation completed in development preview."
        : inspection.isPublic
          ? "The repository is publicly inspectable."
          : "The repository is private, so recruiters cannot inspect it.",
    },
    {
      id: "readme",
      label: "README",
      status: inspection.hasReadme ? "pass" : "attention",
      detail: inspection.hasReadme
        ? "A README explains the project and its setup."
        : "README.md is missing from the repository.",
    },
    {
      id: "files",
      label: "Project depth",
      status: inspection.missingFiles.length === 0 && !inspection.treeTruncated ? "pass" : "attention",
      detail: inspection.treeTruncated
        ? "The repository is too large for a complete file-tree check."
        : inspection.missingFiles.length === 0
          ? `${matchedFileCount} of ${inspection.expectedFileCount} expected files are visible.`
          : `${matchedFileCount} of ${inspection.expectedFileCount} expected files are visible; ${inspection.missingFiles.length} missing.`,
    },
    {
      id: "activity",
      label: "Repository activity",
      status: inspection.pushedAt ? "pass" : "attention",
      detail: inspection.pushedAt
        ? `Latest repository push detected${inspection.language ? `; primary language ${inspection.language}` : ""}.`
        : "No repository push timestamp is available yet.",
    },
  ];
}

function pendingChecks(): GithubProjectVerification["checks"] {
  return [
    { id: "repository", label: "Public repository", status: "pending", detail: "Waiting for GitHub to expose the new repository." },
    { id: "readme", label: "README", status: "pending", detail: "README verification has not completed yet." },
    { id: "files", label: "Project depth", status: "pending", detail: "Expected files have not been verified yet." },
    { id: "activity", label: "Repository activity", status: "pending", detail: "Repository activity has not been verified yet." },
  ];
}
