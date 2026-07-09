import Link from "next/link";
import { ensureAppUser } from "@/lib/users";
import { listGithubProjectTemplates } from "@/lib/admin-projects";
import { listProjectUnlockStatuses } from "@/lib/project-unlocks";
import { parseCategory } from "@/lib/ai";
import { GithubFlow, type TemplateMeta } from "@/components/github/github-flow";

export const metadata = {
  title: "GitHub Auto-Setup",
  description: "Connect GitHub, audit your profile, and push recruiter-ready portfolio projects.",
};

export default async function GitHubPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; track?: string }>;
}) {
  const user = await ensureAppUser();
  const { error, track } = await searchParams;

  // Only ship metadata to the client. Template file contents stay server-side.
  const templates = user ? await listGithubProjectTemplates(user.id) : [];
  const unlocks = user ? await listProjectUnlockStatuses(user.id, templates) : new Map();
  const templateMeta: TemplateMeta[] = templates.map((template) => ({
    id: template.id,
    category: template.category,
    title: template.title,
    description: template.description,
    skills: template.skills,
    fileCount: template.files.length + 1,
    isAdminTemplate: template.isAdminTemplate ?? false,
    isAssigned: template.isAssigned ?? false,
    tags: template.tags ?? [],
    unlock: unlocks.get(template.id) ?? {
      templateRef: template.templateRef ?? template.id,
      adminTemplateId: template.adminTemplateId ?? null,
      requiresUnlock: template.requiresUnlock !== false,
      unlocked: false,
      amount: template.priceAmount ?? 0,
      currency: template.priceCurrency ?? "INR",
    },
  }));

  return (
    <div className="mx-auto max-w-3xl">
      <div className="flex items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">GitHub auto-setup</h1>
        <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-foreground/40">
          Audit free
        </span>
      </div>
      <p className="mt-1 text-sm text-foreground/55">
        Connect and generate your GitHub report for free. Payment starts only when you choose a
        project to push to your GitHub.
      </p>

      {!user ? (
        <div className="mt-8 rounded-2xl border border-brand/30 bg-brand/10 p-8 text-center">
          <p className="text-sm text-foreground/80">Sign in to connect GitHub and unlock projects.</p>
          <Link
            href="/sign-in"
            className="mt-4 inline-block rounded-full bg-brand px-5 py-2.5 text-sm font-medium text-white hover:bg-brand/90"
          >
            Sign in
          </Link>
        </div>
      ) : (
        <div className="mt-8">
          <GithubFlow templates={templateMeta} initialError={error} initialTrack={parseCategory(track)} />
        </div>
      )}
    </div>
  );
}
