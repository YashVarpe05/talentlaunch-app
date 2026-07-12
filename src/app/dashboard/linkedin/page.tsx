import Link from "next/link";
import { appUserAllowsConfiguredFeature, ensureAppUser } from "@/lib/users";
import { isUsingMockAi } from "@/lib/ai";
import { LinkedInFlow } from "@/components/linkedin/linkedin-flow";
import { getCurrentBaseResumeLinkedInUrl } from "@/lib/base-resume";
import { listLinkedInAnalysisHistory } from "@/lib/linkedin-repository";

export const metadata = {
  title: "LinkedIn Optimization",
  description: "Get an evidence-based score and prioritized checklist for your LinkedIn profile.",
};

export default async function LinkedInPage() {
  const user = await ensureAppUser();
  const canUse = await appUserAllowsConfiguredFeature(user, "linkedin");
  const usingMockAi = await isUsingMockAi();
  const [initialProfileUrl, initialHistory] = user
    ? await Promise.all([
        getCurrentBaseResumeLinkedInUrl(user.id),
        canUse ? listLinkedInAnalysisHistory(user.id, 6) : Promise.resolve([]),
      ])
    : [null, []];
  const initialResult = initialHistory[0] ?? null;

  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">LinkedIn optimization</h1>
        <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-foreground/40">
          Paid
        </span>
      </div>
      <p className="mt-1 text-sm text-foreground/55">
        Automatically score your professional profile using LinkedIn structure, Base Resume consistency, and verified GitHub evidence.
      </p>

      {!canUse ? (
        <div className="mt-8 rounded-2xl border border-brand/30 bg-brand/10 p-8 text-center">
          <p className="text-sm text-foreground/80">
            LinkedIn optimization is part of the <span className="font-semibold text-white">Resume + LinkedIn</span> plan.
          </p>
          <Link
            href="/dashboard/billing"
            className="mt-4 inline-block rounded-full bg-brand px-5 py-2.5 text-sm font-medium text-white hover:bg-brand/90"
          >
            Unlock LinkedIn
          </Link>
        </div>
      ) : (
        <>
          {usingMockAi && (
            <p className="mt-4 rounded-lg border border-amber-400/20 bg-amber-400/[0.06] px-3 py-2 text-xs text-amber-300/80">
              Dev mode - analysis uses the built-in deterministic engine. Configure an enabled provider and model in Admin &gt; AI for generated rewrites.
            </p>
          )}
          <div className="mt-8">
            <LinkedInFlow initialProfileUrl={initialProfileUrl ?? ""} initialResult={initialResult} initialHistory={initialHistory} />
          </div>
        </>
      )}
    </div>
  );
}
