import { AppShell } from "@/components/app-shell";
import type { NavItem } from "@/components/sidebar-nav";
import { isUsingMockAi } from "@/lib/ai";
import { listUserNotifications } from "@/lib/user-notifications";
import { ensureAppUser } from "@/lib/users";

const recruiterNav: NavItem[] = [
  { href: "/recruiter", label: "Hiring workspace", icon: "overview", section: "recruiter", keywords: ["candidates", "recruiting"] },
  { href: "/recruiter?view=jobs", label: "Jobs", icon: "jobs", section: "recruiter", keywords: ["roles", "openings"] },
  { href: "/recruiter?view=pipeline", label: "Pipeline", icon: "pipeline", section: "recruiter", keywords: ["candidates", "stages"] },
];

export default async function RecruiterLayout({ children }: { children: React.ReactNode }) {
  const [user, usingMockAi] = await Promise.all([ensureAppUser(), isUsingMockAi()]);
  if (user && user.account_status !== "active") {
    return <div className="flex min-h-screen items-center justify-center p-6"><p className="text-sm text-muted">This account cannot access Recruiter Workspace.</p></div>;
  }
  const notifications = user ? await listUserNotifications(user.id) : [];
  return (
    <AppShell
      items={recruiterNav}
      homeHref="/recruiter"
      workspaceName="Recruiter workspace"
      workspaceOptions={[
        { label: "Recruiter workspace", href: "/recruiter", current: true },
        { label: "Personal workspace", href: "/dashboard" },
      ]}
      plan={user?.current_plan ?? "free"}
      aiMode={usingMockAi ? "development" : "live"}
      initialNotifications={notifications}
    >
      {children}
    </AppShell>
  );
}
