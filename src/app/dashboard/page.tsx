import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { hasCurrentBaseResume } from "@/lib/base-resume";
import { ensureAppUser } from "@/lib/users";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { getSubscriptionPlan } from "@/lib/pricing";

const pillars = [
  { href: "/dashboard/resume", title: "Resume", desc: "Match & rewrite your resume to a JD.", icon: "📄" },
  { href: "/dashboard/linkedin", title: "LinkedIn", desc: "Get a prioritized optimization checklist.", icon: "💼" },
  { href: "/dashboard/github", title: "GitHub", desc: "Audit free, unlock project pushes.", icon: "🐙" },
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
    <div className="mx-auto max-w-4xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Welcome{user?.name ? `, ${user.name.split(" ")[0]}` : ""}.
          </h1>
          <p className="mt-1 text-sm text-foreground/55">
            Let&apos;s get your profile recruiter-ready.
          </p>
        </div>
        <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs">
          Plan: <span className="font-medium text-brand-light">{configuredPlan?.name ?? plan}</span>
        </span>
      </div>

      {/* Three pillars */}
      <div className="mt-8 grid gap-4 sm:grid-cols-3">
        {pillars.map((p) => (
          <Link
            key={p.href}
            href={p.href}
            className="group rounded-2xl border border-white/10 bg-white/[0.02] p-5 transition-colors hover:border-brand/40 hover:bg-white/[0.04]"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-medium">
                <span className="mr-2">{p.icon}</span>
                {p.title}
              </h3>
            </div>
            <p className="mt-2 text-sm text-foreground/55">{p.desc}</p>
            <span className="mt-4 inline-block text-sm text-brand-light group-hover:underline">
              Open →
            </span>
          </Link>
        ))}
      </div>

      {/* Quick-start checklist */}
      <div className="mt-8">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium text-foreground/70">Getting started</h2>
          <span className="text-xs text-foreground/40">
            {completedCount}/{checklist.length} done
          </span>
        </div>
        {/* Progress bar */}
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
          <div
            className="h-full rounded-full bg-brand transition-all duration-500 ease-out"
            style={{ width: `${(completedCount / checklist.length) * 100}%` }}
          />
        </div>

        <ul className="mt-4 space-y-2">
          {checklist.map((item) => (
            <li key={item.label}>
              <Link
                href={item.href}
                className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-sm transition-colors ${
                  item.done
                    ? "border-white/5 bg-white/[0.01] text-foreground/40 line-through"
                    : "border-white/10 bg-white/[0.02] text-foreground/80 hover:border-brand/30 hover:bg-white/[0.04]"
                }`}
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded text-xs ${
                    item.done
                      ? "bg-emerald-500/20 text-emerald-400"
                      : "border border-white/15 text-foreground/30"
                  }`}
                >
                  {item.done ? "✓" : " "}
                </span>
                <span className="flex-1">{item.label}</span>
                {!item.done && (
                  <span className="text-xs text-brand-light">{item.cta}</span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
