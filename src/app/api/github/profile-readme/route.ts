import { apiLogError, readApiJson, withApiContract } from "@/lib/api-contract";
import { NextResponse } from "next/server";
import { getAuthUserId } from "@/lib/server-auth";
import { ensureProfileRepo, isGithubConfigured, isGithubDevModeAllowed, listRepos, pushFiles } from "@/lib/github";
import { getIntegration } from "@/lib/github-store";
import { AiBusyError, generateProfileReadme } from "@/lib/ai";
import { ensureAppUser } from "@/lib/users";
import { enforceDailyLimit } from "@/lib/usage";
import { MAX_TEXT_CHARS } from "@/lib/limits";
import { withAiRequestContext } from "@/lib/llm";

export const runtime = "nodejs";

// POST { action: "generate" }        → { markdown }
// POST { action: "push", markdown }  → { repoUrl, commitSha }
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
      const repos = devMode
        ? [
            { name: "resume-workbench", description: "Resume analysis workspace", language: "TypeScript", fork: false },
            { name: "application-tracker", description: "Job application tracker", language: "JavaScript", fork: false },
          ]
        : (await listRepos(integration.token)).filter((repo) => !repo.fork);
      const languages = [...new Set(repos.map((r) => r.language).filter(Boolean) as string[])];
      const markdown = await withAiRequestContext(userId, () =>
        generateProfileReadme({
          username: integration.username,
          repos: repos.map((r) => ({ name: r.name, description: r.description, language: r.language })),
          languages,
        }),
      );
      if (!markdown) {
        return NextResponse.json(
          { error: "No AI provider is configured for profile README generation." },
          { status: 503 },
        );
      }
      return NextResponse.json({ markdown, username: integration.username });
    } catch (error) {
      if (error instanceof AiBusyError) return NextResponse.json({ error: error.message }, { status: 503 });
      apiLogError(req, "github.profile_readme_generate_failed", error);
      return NextResponse.json({ error: "Couldn't read your repos — try again shortly." }, { status: 502 });
    }
  }

  // ── push ──
  if (typeof body.markdown !== "string") {
    return NextResponse.json({ error: "markdown must be a string." }, { status: 400 });
  }
  const markdown = body.markdown;
  if (!markdown.trim()) return NextResponse.json({ error: "Nothing to push." }, { status: 400 });
  if (markdown.length > MAX_TEXT_CHARS) return NextResponse.json({ error: "README too large." }, { status: 413 });

  if (!configured) {
    if (!devMode) {
      return NextResponse.json({ error: "GitHub OAuth is not configured." }, { status: 503 });
    }
    await new Promise((r) => setTimeout(r, 900));
    return NextResponse.json({ mock: true, repoUrl: `https://github.com/${integration.username}` });
  }

  try {
    const repo = await ensureProfileRepo(integration.token, integration.username);
    const { commitSha } = await pushFiles(
      integration.token,
      repo.owner.login,
      repo.name,
      repo.default_branch || "main",
      [{ path: "README.md", content: markdown }],
      "Update profile README",
    );
    return NextResponse.json({ repoUrl: repo.html_url, commitSha });
  } catch (e) {
    apiLogError(req, "github.profile_readme_push_failed", e);
    return NextResponse.json({ error: "GitHub push failed — please try again." }, { status: 502 });
  }
}

export const POST = withApiContract(POSTHandler);
