import { apiLogError, readApiJson, withApiContract } from "@/lib/api-contract";
import { NextResponse } from "next/server";
import { getAuthUserId } from "@/lib/server-auth";
import { createRepo, isGithubConfigured, isGithubDevModeAllowed, pushFiles } from "@/lib/github";
import { findGeneratedProjectEvidenceByTemplate, getIntegration, recordProject } from "@/lib/github-store";
import { getTemplateForUser } from "@/lib/admin-projects";
import { AiBusyError, generateReadme } from "@/lib/ai";
import { ensureAppUser } from "@/lib/users";
import { ensureFreeProjectUnlock } from "@/lib/project-unlocks";
import { withAiRequestContext } from "@/lib/llm";
import { enforceDailyLimit } from "@/lib/usage";

export const runtime = "nodejs";

async function POSTHandler(req: Request) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const user = await ensureAppUser();

  const { templateId } = await readApiJson(req, 4_096);
  if (typeof templateId !== "string" || !templateId.trim() || templateId.length > 160) {
    return NextResponse.json({ error: "A valid templateId is required." }, { status: 400 });
  }
  const template = await getTemplateForUser(userId, templateId);
  if (!template) return NextResponse.json({ error: "Project template not found." }, { status: 404 });
  const templateRef = template.templateRef ?? template.id;
  const existingProject = await findGeneratedProjectEvidenceByTemplate(userId, templateRef);
  if (existingProject) {
    return NextResponse.json({
      projectId: existingProject.id,
      repoUrl: existingProject.repoUrl,
      mock: existingProject.mock,
      filesPushed: existingProject.files.length,
      steps: ["Reused the saved repository record", "No repository creation was repeated"],
    });
  }

  const configured = await isGithubConfigured();
  const integration = configured ? await getIntegration(userId) : null;
  if (configured && !integration) {
    return NextResponse.json({ error: "Connect your GitHub account first." }, { status: 409 });
  }

  const unlock = await ensureFreeProjectUnlock(userId, template);
  if (!unlock.ok) {
    return NextResponse.json({
      error: unlock.status.amount > 0 ? "Unlock this project before creating it on GitHub." : unlock.error,
      requiresPayment: unlock.status.amount > 0,
      amount: unlock.status.amount,
      currency: unlock.status.currency,
    }, { status: unlock.status.amount > 0 ? 402 : 503 });
  }

  const limited = await enforceDailyLimit(userId, user?.current_plan ?? "free", "github_readme");
  if (limited) return limited;

  let readme: string;
  try {
    readme = await withAiRequestContext(userId, () => generateReadme({
      name: template.name,
      title: template.title,
      description: template.description,
      skills: template.skills,
      fileTree: template.files.map((file) => file.path),
    }));
  } catch (error) {
    if (error instanceof AiBusyError) return NextResponse.json({ error: error.message }, { status: 503 });
    apiLogError(req, "github.project_readme_failed", error);
    return NextResponse.json({ error: "Project README generation is temporarily unavailable." }, { status: 502 });
  }
  const sourceFiles = template.files.filter((file) => file.path.toLowerCase() !== "readme.md");
  const files = [...sourceFiles, { path: "README.md", content: readme }];

  // Dry-run mode (no GitHub OAuth app configured): simulate the push.
  if (!configured) {
    if (!isGithubDevModeAllowed()) {
      return NextResponse.json({ error: "GitHub OAuth is not configured." }, { status: 503 });
    }
    await new Promise((resolve) => setTimeout(resolve, 1200));
    const repoUrl = `https://github.com/dev-user/${template.name}`;
    const projectId = await recordProject({
      userId,
      repoName: template.name,
      repoUrl,
      category: template.category,
      skills: template.skills,
      readme,
      files: files.map((file) => file.path),
      templateRef,
      adminTemplateId: template.adminTemplateId ?? null,
      mock: true,
    });
    return NextResponse.json({
      mock: true,
      projectId,
      repoUrl,
      filesPushed: files.length,
      steps: [
        "Created repository (simulated)",
        "Generated README",
        `Pushed ${files.length} files (simulated)`,
      ],
    });
  }

  // Real push.
  if (!integration) return NextResponse.json({ error: "Connect your GitHub account first." }, { status: 409 });
  try {
    const repo = await createRepo(
      integration.token,
      template.name,
      template.description,
    );
    const { commitSha } = await pushFiles(
      integration.token,
      repo.owner.login,
      repo.name,
      repo.default_branch || "main",
      files,
      `Add ${template.title}`,
    );
    const projectId = await recordProject({
      userId,
      repoName: repo.name,
      repoUrl: repo.html_url,
      category: template.category,
      skills: template.skills,
      readme,
      files: files.map((file) => file.path),
      templateRef,
      adminTemplateId: template.adminTemplateId ?? null,
      commitSha,
      mock: false,
    });
    return NextResponse.json({
      projectId,
      repoUrl: repo.html_url,
      commitSha,
      filesPushed: files.length,
      steps: [
        "Created repository",
        "Generated README",
        `Pushed ${files.length} files in one commit`,
      ],
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "GitHub push failed.";
    const friendly = msg.includes("422")
      ? `A repo named "${template.name}" already exists on your account. Delete or rename it, then retry.`
      : "GitHub push failed - please try again.";
    return NextResponse.json({ error: friendly }, { status: 502 });
  }
}

export const POST = withApiContract(POSTHandler);
