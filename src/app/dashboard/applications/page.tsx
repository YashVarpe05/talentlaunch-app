import { auth } from "@clerk/nextjs/server";
import { ensureAppUser } from "@/lib/users";
import { planAllows } from "@/lib/plans";
import { isUsingMockAi } from "@/lib/ai";
import { listApplications, usingDevApplicationStore } from "@/lib/applications";
import { ApplicationBoard } from "@/components/applications/application-board";

export const metadata = {
  title: "Applications",
  description: "Track job applications, generate tailored kits, and prep for interviews.",
};

export default async function ApplicationsPage() {
  const { userId } = await auth();
  const user = await ensureAppUser();
  const canKit = planAllows(user?.current_plan ?? "free", "resume_optimize");
  const applications = userId ? await listApplications(userId) : [];
  const usingMockAi = await isUsingMockAi();

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Applications</h1>
        <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-foreground/40">
          Tracker free · Kits paid
        </span>
      </div>
      <p className="mt-1 text-sm text-foreground/55">
        Track every application, and generate a per-JD Application Kit — tailored resume, cover letter
        and form answers. You stay in control: review, copy, paste. No auto-apply bots.
      </p>

      {usingDevApplicationStore() && (
        <p className="mt-4 rounded-lg border border-amber-400/20 bg-amber-400/[0.06] px-3 py-2 text-xs text-amber-300/80">
          Dev mode — Supabase isn&apos;t configured, so tracked jobs live in memory and reset on server
          restart.
        </p>
      )}
      {usingMockAi && (
        <p className="mt-2 rounded-lg border border-amber-400/20 bg-amber-400/[0.06] px-3 py-2 text-xs text-amber-300/80">
          Dev mode — kits use the built-in mock engine. Set <code>GEMINI_API_KEY</code> (free) or{" "}
          <code>ANTHROPIC_API_KEY</code> for the real AI brain.
        </p>
      )}

      <div className="mt-8">
        <ApplicationBoard initialApplications={applications} canKit={canKit} />
      </div>
    </div>
  );
}
