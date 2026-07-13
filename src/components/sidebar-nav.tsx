"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId } from "react";
import {
  AppWindow, BriefcaseBusiness, Contact, Code2, CreditCard, FileCheck2, FilePenLine,
  Globe2, LayoutDashboard, Settings, ShieldCheck, Sparkles, UserRoundSearch,
} from "lucide-react";
import { cn } from "@/lib/cn";

export type NavIcon = "overview" | "career" | "resume" | "builder" | "checker" | "linkedin" | "github" | "portfolio" | "applications" | "billing" | "settings" | "admin";
export type NavSection = "workspace" | "profile" | "opportunities" | "account" | "administration";
export type NavItem = { href: string; label: string; icon: NavIcon; section: NavSection };

export const navSectionLabels: Record<NavSection, string> = {
  workspace: "Workspace",
  profile: "Career profile",
  opportunities: "Opportunities",
  account: "Account",
  administration: "Administration",
};

const sectionOrder: NavSection[] = ["workspace", "profile", "opportunities", "account", "administration"];

export const navIcons = {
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

export function findActiveNavItem(pathname: string, items: NavItem[]): NavItem | null {
  return [...items]
    .sort((left, right) => right.href.length - left.href.length)
    .find((item) => item.href === "/dashboard" ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`)) ?? null;
}

export function SidebarNav({ items, onNavigate, className }: { items: NavItem[]; onNavigate?: () => void; className?: string }) {
  const pathname = usePathname();
  const sectionId = useId();
  const activeHref = findActiveNavItem(pathname, items)?.href;

  return (
    <nav aria-label="Primary navigation" className={cn("min-h-0 flex-1 overflow-y-auto pr-1", className)}>
      {sectionOrder.map((section) => {
        const sectionItems = items.filter((item) => item.section === section);
        if (!sectionItems.length) return null;
        const headingId = `${sectionId}-${section}`;
        return <section key={section} className="mt-5 first:mt-0" aria-labelledby={headingId}>
          <h2 id={headingId} className="px-3 font-mono text-[10px] font-medium uppercase text-subtle">
            {navSectionLabels[section]}
          </h2>
          <div className="mt-1.5 flex flex-col gap-0.5">
            {sectionItems.map((item) => {
              const Icon = navIcons[item.icon];
              const isActive = activeHref === item.href;
              return <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                aria-current={isActive ? "page" : undefined}
                data-active={isActive ? "true" : "false"}
                className={cn(
                  "group relative flex min-h-11 items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-[background-color,color,box-shadow] duration-150",
                  isActive
                    ? "bg-brand/10 font-medium text-foreground shadow-[inset_0_0_0_1px_rgb(91_155_230/0.12)]"
                    : "text-muted hover:bg-surface-hover hover:text-foreground",
                )}
              >
                {isActive && <span className="absolute inset-y-3 left-0 w-px rounded-full bg-brand-light" aria-hidden="true" />}
                <Icon className={cn("h-4 w-4 shrink-0 transition-colors duration-150", isActive ? "text-brand-light" : "text-subtle group-hover:text-muted")} aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </Link>;
            })}
          </div>
        </section>;
      })}
    </nav>
  );
}
