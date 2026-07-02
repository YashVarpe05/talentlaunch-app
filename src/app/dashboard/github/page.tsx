import Link from "next/link";
import { ensureAppUser } from "@/lib/users";
import { planAllows } from "@/lib/plans";
import { GithubFlow } from "@/components/github/github-flow";

export default async function GitHubPage() {
  const user = await ensureAppUser();
  const canUse = planAllows(user?.current_plan ?? "free", "github");

  return (
    <div className="mx-auto max-w-3xl">
      <div className="flex items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">GitHub auto-setup</h1>
        <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-foreground/40">
          Full Package
        </span>
      </div>
      <p className="mt-1 text-sm text-foreground/55">
        Score your GitHub the way recruiters read it, then push recruiter-ready portfolio projects to
        your account — automatically.
      </p>

      {!canUse ? (
        <div className="mt-8 rounded-2xl border border-brand/30 bg-brand/10 p-8 text-center">
          <p className="text-sm text-foreground/80">
            GitHub auto-setup is part of the <span className="font-semibold text-white">Full Package</span> plan.
          </p>
          <Link
            href="/dashboard/billing"
            className="mt-4 inline-block rounded-full bg-brand px-5 py-2.5 text-sm font-medium text-white hover:bg-brand/90"
          >
            Unlock GitHub →
          </Link>
        </div>
      ) : (
        <div className="mt-8">
          <GithubFlow />
        </div>
      )}
    </div>
  );
}
