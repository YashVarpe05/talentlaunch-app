import { NextResponse } from "next/server";
import { getAuthUserId } from "@/lib/server-auth";
import { createRepo, isGithubConfigured, isGithubDevModeAllowed, pushFiles } from "@/lib/github";
import { getIntegration, recordProject } from "@/lib/github-store";
import { getTemplateForUser } from "@/lib/admin-projects";
import { generateReadme } from "@/lib/ai";
import { ensureAppUser } from "@/lib/users";
import { ensureFreeProjectUnlock } from "@/lib/project-unlocks";
import { withAiRequestContext } from "@/lib/llm";

export const runtime = "nodejs";

export async function POST(req: Request) {
	const userId = await getAuthUserId();
	if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	await ensureAppUser();

	const { templateId } = await req.json().catch(() => ({}));
	const template = await getTemplateForUser(userId, String(templateId ?? ""));
	if (!template)
		return NextResponse.json(
			{ error: "Unknown project template." },
			{ status: 400 },
		);

	const unlock = await ensureFreeProjectUnlock(userId, template);
	if (!unlock.ok) {
		return NextResponse.json(
			{
				error:
					unlock.status.amount > 0
						? "Unlock this project before creating it on GitHub."
						: unlock.error,
				requiresPayment: unlock.status.amount > 0,
				amount: unlock.status.amount,
				currency: unlock.status.currency,
			},
			{ status: unlock.status.amount > 0 ? 402 : 500 },
		);
	}

	const readme = await withAiRequestContext(userId, () =>
		generateReadme({
			name: template.name,
			title: template.title,
			description: template.description,
			skills: template.skills,
			fileTree: template.files.map((f) => f.path),
		}),
	);
	const sourceFiles = template.files.filter((file) => file.path.toLowerCase() !== "readme.md");
	const files = [...sourceFiles, { path: "README.md", content: readme }];

	// ── Dry-run mode (no GitHub OAuth app configured): simulate the push.
	if (!(await isGithubConfigured())) {
		if (!isGithubDevModeAllowed()) {
			return NextResponse.json({ error: "GitHub OAuth is not configured." }, { status: 503 });
		}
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
			templateRef: template.templateRef ?? template.id,
			adminTemplateId: template.adminTemplateId ?? null,
			mock: true,
		});
		return NextResponse.json({
			mock: true,
			repoUrl,
			filesPushed: files.length,
			steps: [
				"Created repository (simulated)",
				"Generated README",
				`Pushed ${files.length} files (simulated)`,
			],
		});
	}

	// ── Real push.
	const integration = await getIntegration(userId);
	if (!integration) {
		return NextResponse.json(
			{ error: "Connect your GitHub account first." },
			{ status: 400 },
		);
	}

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
		await recordProject({
			userId,
			repoName: repo.name,
			repoUrl: repo.html_url,
			category: template.category,
			skills: template.skills,
			readme,
			files: files.map((f) => f.path),
			templateRef: template.templateRef ?? template.id,
			adminTemplateId: template.adminTemplateId ?? null,
			commitSha,
			mock: false,
		});
		return NextResponse.json({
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
		// Most common: repo name already exists on the account.
		const friendly = msg.includes("422")
			? `A repo named "${template.name}" already exists on your account. Delete or rename it, then retry.`
			: "GitHub push failed — please try again.";
		return NextResponse.json({ error: friendly }, { status: 502 });
	}
}
