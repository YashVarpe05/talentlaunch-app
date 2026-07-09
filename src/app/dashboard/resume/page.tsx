import { MatchFlow } from "@/components/resume/match-flow";
import { ResumeHistory } from "@/components/resume/resume-history";
import { isUsingMockAi } from "@/lib/ai";
import { ensureAppUser } from "@/lib/users";
import { planAllows } from "@/lib/plans";

export const metadata = {
  title: "Resume Match",
  description: "Upload your resume and a job description to see your ATS match score and gaps.",
};

export default async function ResumePage() {
  const user = await ensureAppUser();
  const plan = user?.current_plan ?? "free";
  const canOptimize = planAllows(plan, "resume_optimize");
  const usingMockAi = await isUsingMockAi();
  return (
    <div className="mx-auto max-w-3xl">
      <div className="flex items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Resume match</h1>
        <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-foreground/40">
          Free
        </span>
      </div>
      <p className="mt-1 text-sm text-foreground/55">
        Upload your resume and a job description to see your ATS match score and exactly which gaps to
        close.
      </p>

      {usingMockAi && (
        <p className="mt-4 rounded-lg border border-amber-400/20 bg-amber-400/[0.06] px-3 py-2 text-xs text-amber-300/80">
          Dev mode — AI rewriting uses the built-in template engine. Set <code>GEMINI_API_KEY</code>{" "}
          (free — aistudio.google.com/apikey) or <code>ANTHROPIC_API_KEY</code> for real AI output.
          (Match scoring is always deterministic — instant and free by design.)
        </p>
      )}

      <div className="mt-8">
        <MatchFlow canOptimize={canOptimize} canGithub={true} />
      </div>
      <ResumeHistory />
    </div>
  );
}
