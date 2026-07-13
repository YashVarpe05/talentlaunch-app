import { UserButton } from "@clerk/nextjs";
import { Logo } from "@/components/logo";
import { PoweredByDorkLab } from "@/components/powered-by-dorklab";
import { SidebarNav, type NavItem } from "@/components/sidebar-nav";
import { DashboardTopbar } from "@/components/dashboard-topbar";
import { isCurrentUserAdmin } from "@/lib/admin";
import { ensureAppUser } from "@/lib/users";

const baseNav: NavItem[] = [
  { href: "/dashboard", label: "Overview", icon: "overview", section: "workspace" },
  { href: "/dashboard/career", label: "Career", icon: "career", section: "workspace" },
  { href: "/dashboard/resume", label: "Resume", icon: "resume", section: "profile" },
  { href: "/dashboard/builder", label: "Builder", icon: "builder", section: "profile" },
  { href: "/dashboard/checker", label: "Resume Checker", icon: "checker", section: "profile" },
  { href: "/dashboard/linkedin", label: "LinkedIn", icon: "linkedin", section: "profile" },
  { href: "/dashboard/github", label: "GitHub", icon: "github", section: "profile" },
  { href: "/dashboard/portfolio", label: "Portfolio", icon: "portfolio", section: "profile" },
  { href: "/dashboard/applications", label: "Applications", icon: "applications", section: "opportunities" },
  { href: "/dashboard/billing", label: "Billing", icon: "billing", section: "account" },
  { href: "/dashboard/settings", label: "Settings", icon: "settings", section: "account" },
];

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [isAdmin, user] = await Promise.all([isCurrentUserAdmin(), ensureAppUser()]);
  if (user && user.account_status !== "active") {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="w-full max-w-xl border-y border-white/10 py-10 text-center">
          <h1 className="text-2xl font-semibold">Account access is {user.account_status.replaceAll("_", " ")}</h1>
          <p className="mt-3 text-sm text-foreground/55">
            Your Talent Launch data remains stored, but dashboard actions are unavailable. Contact support if this status is unexpected.
          </p>
          <div className="mt-6 flex justify-center"><UserButton /></div>
        </div>
      </div>
    );
  }
  const nav: NavItem[] = isAdmin
    ? [
        ...baseNav,
        { href: "/dashboard/admin", label: "Admin", icon: "admin", section: "administration" },
      ]
    : baseNav;

  return (
    <div className="flex min-h-dvh bg-background">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-ui bg-background px-3 py-4 md:flex">
        <div className="border-b border-ui px-2 pb-3">
          <Logo href="/dashboard" variant="signal" />
        </div>
        <SidebarNav items={nav} className="mt-5" />
        <div className="mt-4 border-t border-ui px-2 pt-4">
          <PoweredByDorkLab compact />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <DashboardTopbar items={nav} />
        <main id="main-content" className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
