import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { InterviewWorkspace } from "@/components/interviews/interview-workspace";
import { buttonStyles } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { getCurrentAdmin } from "@/lib/admin";
import { getInterviewWorkspace } from "@/lib/interview-intelligence-service";

export const metadata: Metadata = {
  title: "Interview Coach Preview | TalentLaunch",
};

export default async function AdminInterviewPreviewPage() {
  const admin = await getCurrentAdmin();
  if (!admin) return null;

  const workspace = await getInterviewWorkspace(admin.id);

  return (
    <section aria-labelledby="interview-preview-heading">
      <div className="flex flex-wrap items-start justify-between gap-5">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 font-mono text-[10px] font-medium uppercase text-brand-light">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Internal product preview
          </div>
          <h2
            id="interview-preview-heading"
            className="mt-2 text-2xl font-semibold leading-8 text-foreground"
          >
            Interview Coach preview
          </h2>
          <p className="mt-1.5 max-w-3xl text-sm leading-6 text-muted">
            Review the candidate Interview Coach against the current admin
            account while monitoring access, persistence, and coaching quality.
          </p>
        </div>
        <Link
          href="/dashboard/applications"
          className={buttonStyles({ variant: "secondary", className: "w-full sm:w-auto" })}
        >
          Open applications <ArrowRight className="h-4 w-4" />
        </Link>
      </div>

      <Alert className="mt-5 max-sm:pr-16" title="Candidate experience is active">
        Paid candidates use the same workspace through the Interview Prep
        entitlement. Admin access remains available for deterministic QA.
      </Alert>

      <div className="mt-7">
        <InterviewWorkspace initialWorkspace={workspace} />
      </div>
    </section>
  );
}
