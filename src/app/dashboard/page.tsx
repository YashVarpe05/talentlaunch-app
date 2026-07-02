import Link from "next/link";
import { ensureAppUser, type Plan } from "@/lib/users";

const planLabels: Record<Plan, string> = {
  free: "Free",
  resume_ats: "Resume ATS",
  resume_linkedin: "Resume + LinkedIn",
  full_package: "Full Package",
};

const pillars = [
  { href: "/dashboard/resume", title: "Resume", desc: "Match & rewrite your resume to a JD.", phase: "Phase 1" },
  { href: "/dashboard/linkedin", title: "LinkedIn", desc: "Get a prioritized optimization checklist.", phase: "Phase 4" },
  { href: "/dashboard/github", title: "GitHub", desc: "Auto-create repos, READMEs & projects.", phase: "Phase 5" },
];

export default async function DashboardOverview() {
  const user = await ensureAppUser();
  const plan = user?.current_plan ?? "free";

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
          Plan: <span className="font-medium text-brand-light">{planLabels[plan]}</span>
        </span>
      </div>

      <div className="mt-8 grid gap-4 sm:grid-cols-3">
        {pillars.map((p) => (
          <Link
            key={p.href}
            href={p.href}
            className="group rounded-2xl border border-white/10 bg-white/[0.02] p-5 transition-colors hover:border-brand/40 hover:bg-white/[0.04]"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-medium">{p.title}</h3>
              <span className="font-mono text-[10px] uppercase tracking-wider text-foreground/35">
                {p.phase}
              </span>
            </div>
            <p className="mt-2 text-sm text-foreground/55">{p.desc}</p>
            <span className="mt-4 inline-block text-sm text-brand-light group-hover:underline">
              Open →
            </span>
          </Link>
        ))}
      </div>

      <div className="mt-6 rounded-2xl border border-dashed border-white/12 p-5 text-sm text-foreground/50">
        This is the Phase 0 shell — auth, accounts and the dashboard. The resume
        flow (upload + JD match) is next.
      </div>
    </div>
  );
}
