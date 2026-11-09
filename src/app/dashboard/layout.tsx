import { UserButton } from "@clerk/nextjs";
import { AppShell } from "@/components/app-shell";
import type { NavItem } from "@/components/sidebar-nav";
import { hasBootstrapAdminAccess } from "@/lib/admin";
import { ensureAppUser } from "@/lib/users";

const baseNav: NavItem[] = [
  { href: "/dashboard", label: "Overview", icon: "overview", section: "workspace" },
  { href: "/dashboard/career", label: "Career", icon: "career", section: "workspace" },
  { href: "/dashboard/builder", label: "Builder", icon: "builder", section: "profile", keywords: ["create", "edit", "resume"] },
  { href: "/dashboard/checker", label: "Resume Checker", icon: "checker", section: "profile", keywords: ["analyze", "score", "ats"] },
  { href: "/dashboard/linkedin", label: "LinkedIn", icon: "linkedin", section: "profile" },
  { href: "/dashboard/github", label: "GitHub", icon: "github", section: "profile" },
  { href: "/dashboard/portfolio", label: "Portfolio", icon: "portfolio", section: "profile" },
  { href: "/dashboard/jobs", label: "Jobs", icon: "jobs", section: "opportunities", keywords: ["openings", "vacancies", "internships", "apply", "job search"] },
  { href: "/dashboard/applications", label: "Applications", icon: "applications", section: "opportunities", keywords: ["create", "jobs", "job description"] },
  { href: "/dashboard/interviews", label: "Interview Coach", icon: "interviews", section: "opportunities", keywords: ["practice", "questions", "readiness"] },
  { href: "/dashboard/billing", label: "Billing", icon: "billing", section: "account" },
  { href: "/dashboard/settings", label: "Settings", icon: "settings", section: "account" },
];

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await ensureAppUser();
  if (user && user.account_status !== "active") {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="w-full max-w-xl border-y border-ui py-10 text-center">
          <h1 className="text-2xl font-semibold">Account access is {user.account_status.replaceAll("_", " ")}</h1>
          <p className="mt-3 text-sm text-muted">
            Your Talent Launch data remains stored, but dashboard actions are unavailable. Contact support if this status is unexpected.
          </p>
          <div className="mt-6 flex justify-center"><UserButton /></div>
        </div>
      </div>
    );
  }
  const isAdmin = Boolean(user && (user.is_admin === true || hasBootstrapAdminAccess(user)));
  const nav: NavItem[] = isAdmin
    ? [
        ...baseNav,
        { href: "/dashboard/admin", label: "Admin", icon: "admin", section: "administration" },
      ]
    : baseNav;
  return (
    <AppShell
      items={nav}
      homeHref="/dashboard"
      workspaceName="Personal workspace"
      workspaceOptions={[{ label: "Personal workspace", href: "/dashboard", current: true }]}
      plan={user?.current_plan ?? "free"}
    >
      {children}
    </AppShell>
  );
}
