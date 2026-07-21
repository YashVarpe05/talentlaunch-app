import { apiLogError, readApiJson, withApiContract } from "@/lib/api-contract";
import { NextResponse } from "next/server";
import { getAuthUserId } from "@/lib/server-auth";
import { ensureProfileRepo, isGithubConfigured, isGithubDevModeAllowed, listRepos, pushFiles } from "@/lib/github";
import { getIntegration } from "@/lib/github-store";
import { AiBusyError, generateProfileReadme } from "@/lib/ai";
import {
  buildGithubProfileReadmePackage,
  GITHUB_PROFILE_README_MAX_MARKDOWN_CHARS,
} from "@/lib/github-profile-readme";
import { ensureAppUser } from "@/lib/users";
import { enforceDailyLimit } from "@/lib/usage";
import { MAX_TEXT_CHARS } from "@/lib/limits";
import { withAiRequestContext } from "@/lib/llm";

export const runtime = "nodejs";

type ProfileReadmeRepo = {
  name: string;
  description: string | null;
  language: string | null;
  fork: boolean;
};

const DEV_PROFILE_REPOS: ProfileReadmeRepo[] = [
  { name: "resume-workbench", description: "Resume analysis workspace", language: "TypeScript", fork: false },
  { name: "application-tracker", description: "Job application tracker", language: "JavaScript", fork: false },
];

async function loadProfileReadmeSource(token: string, devMode: boolean) {
  const repos: ProfileReadmeRepo[] = devMode ? DEV_PROFILE_REPOS : await listRepos(token);
  const publicRepos = repos.filter((repo) => !repo.fork);
  const languages = [...new Set(publicRepos.map((repo) => repo.language).filter(Boolean) as string[])]
    .sort((left, right) => left.localeCompare(right, "en-US"));
  return {
    repos: publicRepos.map(({ name, description, language }) => ({ name, description, language })),
    languages,
  };
}

// POST { action: "generate" }        → { markdown, profilePackage }
// POST { action: "push", markdown }  → { repoUrl, commitSha, pushedFiles }
// Generates/pushes the special USERNAME/USERNAME profile README from the
// user's REAL repos. Free connected feature; generation is rate-limited.
async function POSTHandler(req: Request) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const user = await ensureAppUser();

  const body = await readApiJson(req, MAX_TEXT_CHARS + 4_096);
  if (body.action !== "generate" && body.action !== "push") {
    return NextResponse.json({ error: "action must be generate or push." }, { status: 400 });
  }
  const action = body.action;

  const configured = await isGithubConfigured();
  const devMode = !configured && isGithubDevModeAllowed();
  const integration = await getIntegration(userId) ?? (devMode ? { username: "dev-user", token: "" } : null);
  if (!integration) {
    return NextResponse.json({ error: "Connect your GitHub account first." }, { status: 409 });
  }

  if (action === "generate") {
    const limited = await enforceDailyLimit(userId, user?.current_plan ?? "free", "github_readme");
    if (limited) return limited;
    try {
      const source = await loadProfileReadmeSource(integration.token, devMode);
      const narrative = await withAiRequestContext(userId, () =>
        generateProfileReadme({
          username: integration.username,
          repos: source.repos,
          languages: source.languages,
        }),
      );
      if (!narrative) {
        return NextResponse.json(
          { error: "No AI provider is configured for profile README generation." },
          { status: 503 },
        );
      }
      const profilePackage = buildGithubProfileReadmePackage({
        username: integration.username,
        skills: source.languages,
        markdownBody: narrative,
      });
      return NextResponse.json({
        markdown: profilePackage.files[0].content,
        username: integration.username,
        profilePackage,
      });
    } catch (error) {
      if (error instanceof AiBusyError) return NextResponse.json({ error: error.message }, { status: 503 });
      apiLogError(req, "github.profile_readme_generate_failed", error);
      return NextResponse.json({ error: "Couldn't prepare your profile README package — try again shortly." }, { status: 502 });
    }
  }

  // ── push ──
  if (typeof body.markdown !== "string") {
    return NextResponse.json({ error: "markdown must be a string." }, { status: 400 });
  }
  const markdown = body.markdown;
  if (!markdown.trim()) return NextResponse.json({ error: "Nothing to push." }, { status: 400 });
  if (markdown.length > GITHUB_PROFILE_README_MAX_MARKDOWN_CHARS) {
    return NextResponse.json({ error: "README too large." }, { status: 413 });
  }

  try {
    const source = await loadProfileReadmeSource(integration.token, devMode);
    const reviewedPackage = buildGithubProfileReadmePackage({
      username: integration.username,
      skills: source.languages,
      markdownBody: markdown,
    });
    reviewedPackage.files[0].content = markdown;

    if (!configured) {
      if (!devMode) {
        return NextResponse.json({ error: "GitHub OAuth is not configured." }, { status: 503 });
      }
      await new Promise((resolve) => setTimeout(resolve, 900));
      return NextResponse.json({
        mock: true,
        repoUrl: `https://github.com/${integration.username}`,
        pushedFiles: reviewedPackage.files.map((file) => file.path),
      });
    }

    const repo = await ensureProfileRepo(integration.token, integration.username);
    const { commitSha } = await pushFiles(
      integration.token,
      repo.owner.login,
      repo.name,
      repo.default_branch || "main",
      reviewedPackage.files,
      "Update profile README",
    );
    return NextResponse.json({
      repoUrl: repo.html_url,
      commitSha,
      pushedFiles: reviewedPackage.files.map((file) => file.path),
    });
  } catch (e) {
    apiLogError(req, "github.profile_readme_push_failed", e);
    return NextResponse.json({ error: "GitHub push failed — please try again." }, { status: 502 });
  }
}

export const POST = withApiContract(POSTHandler);
