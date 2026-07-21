import "server-only";

import { GhError, inspectRepository } from "./github";
import {
  buildGithubProjectVerification,
  type GithubProjectSyncStatus,
  type GithubProjectVerification,
  type GithubRepositoryInspection,
} from "./github-project-verification-contract";
import { getGithubResumeReviewState } from "./github-resume-review-service";
import { getGeneratedProjectEvidence, getIntegration, type GeneratedProjectEvidence } from "./github-store";
import { getProfileSyncState, ProfileSyncError } from "./profile-sync-service";
import { refreshResumeBuilderGithubSource } from "./resume-builder-sources";

type UserIdentity = { name: string | null; email: string | null } | null;

export class GithubProjectVerificationError extends Error {
  constructor(
    public readonly code: "PROJECT_NOT_FOUND" | "GITHUB_REQUIRED" | "DEPENDENCY_UNAVAILABLE",
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "GithubProjectVerificationError";
  }
}

export async function verifyGithubProject(input: {
  userId: string;
  projectId: string;
  user: UserIdentity;
}): Promise<GithubProjectVerification> {
  const project = await getGeneratedProjectEvidence(input.userId, input.projectId);
  if (!project) {
    throw new GithubProjectVerificationError("PROJECT_NOT_FOUND", "The created project could not be found.", 404);
  }

  const mode = project.mock ? "preview" : "github";
  const integration = project.mock ? null : await getIntegration(input.userId);
  if (!project.mock && !integration) {
    throw new GithubProjectVerificationError("GITHUB_REQUIRED", "Reconnect GitHub before verifying this repository.", 409);
  }

  let inspection: GithubRepositoryInspection | null;
  try {
    inspection = project.mock
      ? previewInspection(project)
      : await inspectWithRetry(integration!.token, project);
  } catch (error) {
    if (error instanceof GhError && error.status === 401) {
      throw new GithubProjectVerificationError("GITHUB_REQUIRED", "GitHub access expired. Reconnect before verifying this repository.", 409);
    }
    throw new GithubProjectVerificationError(
      "DEPENDENCY_UNAVAILABLE",
      "GitHub could not verify the repository right now.",
      503,
    );
  }

  if (!inspection) {
    return buildGithubProjectVerification({
      skills: project.skills,
      mode,
      inspection: null,
      syncStatus: "pending",
    });
  }

  const syncStatus = await syncCareerEvidence({
    userId: input.userId,
    user: input.user,
    username: integration?.username ?? null,
    refreshPublicGithub: !project.mock,
  });
  const recommendationId = syncStatus === "complete"
    ? await firstResumeRecommendation(input.userId)
    : null;

  return buildGithubProjectVerification({
    skills: project.skills,
    mode,
    inspection,
    syncStatus,
    recommendationId,
  });
}

async function inspectWithRetry(
  token: string,
  project: GeneratedProjectEvidence,
): Promise<GithubRepositoryInspection | null> {
  const repository = githubRepository(project.repoUrl);
  if (!repository) {
    throw new GithubProjectVerificationError("DEPENDENCY_UNAVAILABLE", "The saved GitHub repository URL is invalid.", 503);
  }
  for (const delay of [0, 700, 1_500]) {
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    try {
      return await inspectRepository(token, repository.owner, repository.repo, project.files);
    } catch (error) {
      if (!(error instanceof GhError) || error.status !== 404) throw error;
    }
  }
  return null;
}

async function syncCareerEvidence(input: {
  userId: string;
  user: UserIdentity;
  username: string | null;
  refreshPublicGithub: boolean;
}): Promise<GithubProjectSyncStatus> {
  try {
    if (input.refreshPublicGithub) {
      await refreshResumeBuilderGithubSource(input.userId, input.user, input.username);
    }
    await getProfileSyncState(input.userId);
    return "complete";
  } catch (error) {
    if (error instanceof ProfileSyncError && error.code === "BASE_RESUME_REQUIRED") return "resume_required";
    return "pending";
  }
}

async function firstResumeRecommendation(userId: string): Promise<string | null> {
  try {
    const state = await getGithubResumeReviewState(userId);
    return state.opportunities[0]?.recommendationId ?? null;
  } catch {
    return null;
  }
}

function previewInspection(project: GeneratedProjectEvidence): GithubRepositoryInspection {
  const files = [...new Set(project.files)];
  return {
    repoUrl: project.repoUrl,
    isPublic: true,
    hasReadme: Boolean(project.readme.trim() || files.some((path) => path.toLowerCase() === "readme.md")),
    expectedFileCount: files.length,
    missingFiles: [],
    language: project.skills[0] ?? null,
    pushedAt: project.createdAt,
    treeTruncated: false,
  };
}

function githubRepository(repoUrl: string): { owner: string; repo: string } | null {
  try {
    const url = new URL(repoUrl);
    const parts = url.pathname.replace(/\.git$/i, "").split("/").filter(Boolean);
    if (url.hostname.toLowerCase() !== "github.com" || parts.length !== 2) return null;
    return { owner: parts[0], repo: parts[1] };
  } catch {
    return null;
  }
}
