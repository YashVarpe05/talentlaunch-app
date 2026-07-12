import { UserButton } from "@clerk/nextjs";
import { Logo } from "@/components/logo";
import { PoweredByDorkLab } from "@/components/powered-by-dorklab";
import { SidebarNav, type NavItem } from "@/components/sidebar-nav";
import { MobileNav } from "@/components/mobile-nav";
import { isCurrentUserAdmin } from "@/lib/admin";
import { ensureAppUser } from "@/lib/users";

const baseNav: NavItem[] = [
  { href: "/dashboard", label: "Overview", icon: "overview" },
  { href: "/dashboard/career", label: "Career", icon: "career" },
  { href: "/dashboard/resume", label: "Resume", icon: "resume" },
  { href: "/dashboard/builder", label: "Builder", icon: "builder" },
  { href: "/dashboard/checker", label: "Resume Checker", icon: "checker" },
  { href: "/dashboard/linkedin", label: "LinkedIn", icon: "linkedin" },
  { href: "/dashboard/github", label: "GitHub", icon: "github" },
  { href: "/dashboard/portfolio", label: "Portfolio", icon: "portfolio" },
  { href: "/dashboard/applications", label: "Applications", icon: "applications" },
  { href: "/dashboard/billing", label: "Billing", icon: "billing" },
  { href: "/dashboard/settings", label: "Settings", icon: "settings" },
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
        { href: "/dashboard/admin", label: "Admin", icon: "admin" },
      ]
    : baseNav;

  return (
    <div className="flex min-h-screen">
      {/* Desktop sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-ui bg-surface/55 p-4 md:flex">
        <div className="px-2 py-2">
          <Logo href="/dashboard" />
        </div>
        <SidebarNav items={nav} />
        <div className="mt-auto border-t border-white/10 px-2 pt-4">
          <PoweredByDorkLab />
        </div>
      </aside>

      {/* Main */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex min-h-14 items-center justify-between border-b border-ui bg-background/90 px-4 backdrop-blur sm:px-6">
          <div className="flex items-center gap-3 md:hidden">
            <MobileNav items={nav} />
            <Logo href="/dashboard" />
          </div>
          <span className="hidden text-xs font-medium text-muted md:block">Workspace</span>
          <UserButton />
        </header>
        <main id="main-content" className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
