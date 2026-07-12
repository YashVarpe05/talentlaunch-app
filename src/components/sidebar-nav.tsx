"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  AppWindow, BriefcaseBusiness, Contact, Code2, CreditCard, FileCheck2, FilePenLine,
  Globe2, LayoutDashboard, Settings, ShieldCheck, Sparkles, UserRoundSearch,
} from "lucide-react";

export type NavIcon = "overview" | "career" | "resume" | "builder" | "checker" | "linkedin" | "github" | "portfolio" | "applications" | "billing" | "settings" | "admin";
export type NavItem = { href: string; label: string; icon: NavIcon };

const icons = {
  overview: LayoutDashboard,
  career: UserRoundSearch,
  resume: FileCheck2,
  builder: FilePenLine,
  checker: Sparkles,
  linkedin: Contact,
  github: Code2,
  portfolio: Globe2,
  applications: BriefcaseBusiness,
  billing: CreditCard,
  settings: Settings,
  admin: ShieldCheck,
} satisfies Record<NavIcon, typeof AppWindow>;

export function SidebarNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();

  return (
    <nav aria-label="Sidebar" className="mt-6 flex flex-col gap-1">
      {items.map((item) => {
        const Icon = icons[item.icon];
        const isActive =
          item.href === "/dashboard"
            ? pathname === "/dashboard"
            : pathname.startsWith(item.href);

        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={isActive ? "page" : undefined}
            className={`flex min-h-11 items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors ${
              isActive
                ? "bg-white/10 font-medium text-foreground"
                : "text-foreground/60 hover:bg-white/5 hover:text-foreground"
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
