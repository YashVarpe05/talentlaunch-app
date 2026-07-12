import Link from "next/link";
import { UserButton } from "@clerk/nextjs";
import { BriefcaseBusiness, LayoutDashboard, UsersRound } from "lucide-react";
import { Logo } from "@/components/logo";
import { PoweredByDorkLab } from "@/components/powered-by-dorklab";
import { ensureAppUser } from "@/lib/users";

export default async function RecruiterLayout({ children }: { children: React.ReactNode }) {
  const user = await ensureAppUser();
  if (user && user.account_status !== "active") return <div className="flex min-h-screen items-center justify-center p-6"><p className="text-sm text-muted">This account cannot access Recruiter Workspace.</p></div>;
  return <div className="flex min-h-screen"><aside className="hidden w-60 shrink-0 flex-col border-r border-ui bg-surface/55 p-4 md:flex"><div className="px-2 py-2"><Logo href="/recruiter" /></div><div className="mt-6 px-3 text-[10px] font-medium uppercase text-subtle">Recruiter product</div><nav className="mt-2 space-y-1" aria-label="Recruiter navigation"><RecruiterLink href="/recruiter" icon={<LayoutDashboard className="h-4 w-4" />}>Hiring workspace</RecruiterLink><RecruiterLink href="/recruiter?view=jobs" icon={<BriefcaseBusiness className="h-4 w-4" />}>Jobs</RecruiterLink><RecruiterLink href="/recruiter?view=pipeline" icon={<UsersRound className="h-4 w-4" />}>Pipeline</RecruiterLink></nav><div className="mt-auto space-y-4 border-t border-ui px-2 pt-4"><Link href="/dashboard" className="text-xs text-muted hover:text-foreground">Switch to candidate workspace</Link><PoweredByDorkLab /></div></aside><div className="flex min-w-0 flex-1 flex-col"><header className="flex min-h-14 items-center justify-between border-b border-ui bg-background/90 px-4 backdrop-blur sm:px-6"><div className="md:hidden"><Logo href="/recruiter" /></div><span className="hidden text-xs font-medium text-muted md:block">Recruiter Workspace</span><UserButton /></header><main id="main-content" className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">{children}</main></div></div>;
}
function RecruiterLink({ href, icon, children }: { href: string; icon: React.ReactNode; children: React.ReactNode }) { return <Link href={href} className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-muted hover:bg-surface-hover hover:text-foreground">{icon}{children}</Link>; }
