import Link from "next/link";
import { UserButton } from "@clerk/nextjs";
import { Logo } from "@/components/logo";
import { PoweredByDorkLab } from "@/components/powered-by-dorklab";

const nav = [
  { href: "/dashboard", label: "Overview" },
  { href: "/dashboard/resume", label: "Resume" },
  { href: "/dashboard/checker", label: "Resume Checker" },
  { href: "/dashboard/linkedin", label: "LinkedIn" },
  { href: "/dashboard/github", label: "GitHub" },
  { href: "/dashboard/applications", label: "Applications" },
  { href: "/dashboard/billing", label: "Billing" },
];

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen">
      {/* Sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-white/10 bg-white/[0.02] p-4 md:flex">
        <div className="px-2 py-2">
          <Logo href="/dashboard" />
        </div>
        <nav className="mt-6 flex flex-col gap-1">
          {nav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="rounded-lg px-3 py-2 text-sm text-foreground/60 transition-colors hover:bg-white/5 hover:text-foreground"
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="mt-auto border-t border-white/10 px-2 pt-4">
          <PoweredByDorkLab />
        </div>
      </aside>

      {/* Main */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-white/10 px-6 py-3.5">
          <span className="text-sm font-medium text-foreground/70 md:hidden">
            <Logo href="/dashboard" />
          </span>
          <span className="hidden text-sm text-foreground/50 md:block">Dashboard</span>
          <UserButton />
        </header>
        <main className="flex-1 p-6 md:p-8">{children}</main>
      </div>
    </div>
  );
}
