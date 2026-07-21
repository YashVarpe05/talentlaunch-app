import Link from "next/link";
import { ArrowRight, GitBranch, Target } from "lucide-react";
import { ensureAppUser } from "@/lib/users";
import { listGithubProjectTemplates } from "@/lib/admin-projects";
import { listProjectUnlockStatuses } from "@/lib/project-unlocks";
import { parseCategory } from "@/lib/ai";
import { GithubFlow, type TemplateMeta } from "@/components/github/github-flow";
import { buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Page, PageHeader } from "@/components/ui/page";

export const metadata = {
  title: "GitHub Evidence",
  description: "Turn public repositories into inspectable career evidence.",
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
    <Page className="space-y-8 pb-8">
      <PageHeader
        eyebrow="Career evidence"
        title="GitHub evidence"
        description="Turn public repositories into inspectable proof of your skills. The audit is free; payment applies only when you choose a project that requires an unlock."
        actions={
          <Link href="/dashboard/career" className={buttonStyles({ variant: "secondary" })}>
            <Target className="h-4 w-4" aria-hidden="true" />
            Career Mission
          </Link>
        }
      />

      {!user ? (
        <Card as="section" className="flex min-h-64 flex-col items-center justify-center p-6 text-center sm:p-10">
          <span className="flex h-11 w-11 items-center justify-center rounded-lg border border-ui bg-surface-raised text-brand-light" aria-hidden="true">
            <GitBranch className="h-5 w-5" />
          </span>
          <h2 className="mt-4 text-lg font-semibold text-foreground">Sign in to review your GitHub evidence</h2>
          <p className="mt-2 max-w-lg text-sm leading-6 text-muted">
            Connect your public repositories, review the evidence recruiters can inspect, and choose what to improve next.
          </p>
          <Link
            href="/sign-in"
            className={buttonStyles({ variant: "primary", size: "lg", className: "mt-5" })}
          >
            Sign in to continue
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </Card>
      ) : (
        <GithubFlow templates={templateMeta} initialError={error} initialTrack={parseCategory(track)} />
      )}
    </Page>
  );
}
