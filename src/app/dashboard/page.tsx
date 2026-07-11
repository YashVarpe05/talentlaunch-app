import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { ArrowRight, Check, Code2, Contact, FileCheck2 } from "lucide-react";
import { buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/feedback";
import { Page, PageHeader } from "@/components/ui/page";
import { hasCurrentBaseResume } from "@/lib/base-resume";
import { ensureAppUser } from "@/lib/users";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { getSubscriptionPlan } from "@/lib/pricing";

const pillars = [
  { href: "/dashboard/resume", title: "Resume", desc: "Match and rewrite your resume to a job description.", icon: FileCheck2 },
  { href: "/dashboard/linkedin", title: "LinkedIn", desc: "Get a prioritized optimization checklist.", icon: Contact },
  { href: "/dashboard/github", title: "GitHub", desc: "Audit your profile and publish portfolio projects.", icon: Code2 },
];

/** Server-side check: has the user uploaded at least one resume? */
async function getUserProgress(userId: string) {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return { hasResume: false, hasMatch: false, hasGithub: false, isPaid: false };
  }

  const [resumeRes, githubRes] = await Promise.all([
    supabase.from("resumes").select("id, ats_score", { count: "exact", head: false }).eq("user_id", userId).limit(1),
    supabase.from("github_integrations").select("id").eq("user_id", userId).limit(1),
  ]);

  const firstResume = resumeRes.data?.[0];
  return {
    hasResume: (resumeRes.count ?? 0) > 0,
    hasMatch: firstResume?.ats_score != null,
    hasGithub: (githubRes.data?.length ?? 0) > 0,
    isPaid: false, // set below from user plan
  };
}

type ChecklistItem = {
  label: string;
  done: boolean;
  href: string;
  cta: string;
};

export default async function DashboardOverview() {
  const user = await ensureAppUser();
  const { userId } = await auth();
  const plan = user?.current_plan ?? "free";
  const configuredPlan = await getSubscriptionPlan(plan);

  const progress = userId
    ? await getUserProgress(userId)
    : { hasResume: false, hasMatch: false, hasGithub: false, isPaid: false };
  const hasBaseResume = userId ? await hasCurrentBaseResume(userId) : null;
  if (hasBaseResume === false) {
    redirect("/dashboard/checker");
  }
  progress.hasResume = progress.hasResume || hasBaseResume === true;
  progress.isPaid = plan !== "free";

  const checklist: ChecklistItem[] = [
    {
      label: "Upload your resume",
      done: progress.hasResume,
      href: "/dashboard/checker",
      cta: "Upload →",
    },
    {
      label: "Match against a job description",
      done: progress.hasMatch,
      href: "/dashboard/resume",
      cta: "Match →",
    },
    {
      label: "Connect your GitHub",
      done: progress.hasGithub,
      href: "/dashboard/github",
      cta: "Connect →",
    },
    {
      label: "Upgrade for full optimization",
      done: progress.isPaid,
      href: "/dashboard/billing",
      cta: "See plans →",
    },
  ];

  const completedCount = checklist.filter((c) => c.done).length;

  return (
    <Page size="narrow">
      <PageHeader
        title={`Welcome${user?.name ? `, ${user.name.split(" ")[0]}` : ""}.`}
        description="Build a clear, evidence-backed profile for the roles you want."
        actions={<span className="rounded-full border border-ui bg-surface-raised px-3 py-1.5 text-xs text-muted">
          Plan: <span className="font-medium text-brand-light">{configuredPlan?.name ?? plan}</span>
        </span>}
      />

      {/* Three pillars */}
      <div className="mt-8 grid gap-4 sm:grid-cols-3">
        {pillars.map((p) => (
          <Card key={p.href} className="group transition-colors hover:border-brand/40 hover:bg-surface-raised">
            <Link href={p.href} className="block h-full p-5 focus-visible:outline-none">
              <p.icon className="h-5 w-5 text-brand-light" aria-hidden="true" />
              <h2 className="mt-4 text-sm font-semibold">{p.title}</h2>
              <p className="mt-2 text-sm leading-5 text-muted">{p.desc}</p>
              <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-brand-light">
                Open <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
              </span>
            </Link>
          </Card>
        ))}
      </div>

      {/* Quick-start checklist */}
      <div className="mt-8">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Getting started</h2>
          <span className="text-xs text-subtle">
            {completedCount}/{checklist.length} done
          </span>
        </div>
        <Progress className="mt-2" value={completedCount} max={checklist.length} />

        <ul className="mt-4 space-y-2">
          {checklist.map((item) => (
            <li key={item.label}>
              <Link
                href={item.href}
                className={`flex items-center gap-3 rounded-lg border px-4 py-3 text-sm transition-colors ${
                  item.done
                    ? "border-ui bg-surface text-subtle line-through"
                    : "border-ui bg-surface text-foreground/80 hover:border-brand/35 hover:bg-surface-raised"
                }`}
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded text-xs ${
                    item.done
                      ? "bg-success/15 text-success-light"
                      : "border border-ui-strong text-subtle"
                  }`}
                >
                  {item.done ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : null}
                </span>
                <span className="flex-1">{item.label}</span>
                {!item.done && (
                  <span className={buttonStyles({ variant: "ghost", size: "sm", className: "h-7 px-2" })}>
                    {item.cta.replace(" →", "")}<ArrowRight className="h-3.5 w-3.5" />
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </Page>
  );
}
