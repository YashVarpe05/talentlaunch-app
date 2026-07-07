import { NextResponse } from "next/server";
import { createRepo, githubConfigured, pushFiles } from "@/lib/github";
import { getIntegration, recordProject } from "@/lib/github-store";
import { getTemplate } from "@/lib/projects";
import { generateReadme } from "@/lib/ai";
import { requireFeature } from "@/lib/users";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const gate = await requireFeature("github");
  if (gate.response) return gate.response;
  const userId = gate.user.id;

  const { templateId } = await req.json().catch(() => ({}));
  const template = getTemplate(String(templateId ?? ""));
  if (!template) return NextResponse.json({ error: "Unknown project template." }, { status: 400 });

  const readme = await generateReadme({
    name: template.name,
    title: template.title,
    description: template.description,
    skills: template.skills,
    fileTree: template.files.map((f) => f.path),
  });
  const files = [...template.files, { path: "README.md", content: readme }];

  // ── Dry-run mode (no GitHub OAuth app configured): simulate the push.
  if (!githubConfigured) {
    await new Promise((r) => setTimeout(r, 1200));
    const repoUrl = `https://github.com/dev-user/${template.name}`;
    await recordProject({
      userId,
      repoName: template.name,
      repoUrl,
      category: template.category,
      skills: template.skills,
      readme,
      files: files.map((f) => f.path),
    });
    return NextResponse.json({
      mock: true,
      repoUrl,
      filesPushed: files.length,
      steps: ["Created repository (simulated)", "Generated README", `Pushed ${files.length} files (simulated)`],
    });
  }

  // ── Real push.
  const integration = await getIntegration(userId);
  if (!integration) {
    return NextResponse.json({ error: "Connect your GitHub account first." }, { status: 400 });
  }

  try {
    const repo = await createRepo(integration.token, template.name, template.description);
    const { commitSha } = await pushFiles(
      integration.token,
      repo.owner.login,
      repo.name,
      repo.default_branch || "main",
      files,
      `Add ${template.title} — scaffolded with Talent Launch`,
    );
    await recordProject({
      userId,
      repoName: repo.name,
      repoUrl: repo.html_url,
      category: template.category,
      skills: template.skills,
      readme,
      files: files.map((f) => f.path),
    });
    return NextResponse.json({
      repoUrl: repo.html_url,
      commitSha,
      filesPushed: files.length,
      steps: ["Created repository", "Generated README", `Pushed ${files.length} files in one commit`],
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "GitHub push failed.";
    // Most common: repo name already exists on the account.
    const friendly = msg.includes("422")
      ? `A repo named "${template.name}" already exists on your account. Delete or rename it, then retry.`
      : "GitHub push failed — please try again.";
    return NextResponse.json({ error: friendly }, { status: 502 });
  }
}
