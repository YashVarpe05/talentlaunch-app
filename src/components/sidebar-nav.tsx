"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef } from "react";
import {
  AppWindow, BriefcaseBusiness, Contact, Code2, CreditCard, FileCheck2, FilePenLine,
  Globe2, LayoutDashboard, LoaderCircle, MessageSquareText, Settings, ShieldCheck, Sparkles, UserRoundSearch, UsersRound,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { markRouteTransition, measureRouteTransition, ROUTE_PERFORMANCE_EVENT } from "@/lib/client-performance";

export type NavIcon = "overview" | "career" | "resume" | "builder" | "checker" | "linkedin" | "github" | "portfolio" | "applications" | "interviews" | "billing" | "settings" | "admin" | "jobs" | "pipeline";
export type NavSection = "workspace" | "profile" | "opportunities" | "account" | "administration" | "recruiter";
export type NavItem = {
  href: string;
  label: string;
  icon: NavIcon;
  section: NavSection;
  keywords?: string[];
  pinned?: boolean;
  children?: Omit<NavItem, "section">[];
};

export const navSectionLabels: Record<NavSection, string> = {
  workspace: "Workspace",
  profile: "Career profile",
  opportunities: "Opportunities",
  account: "Account",
  administration: "Administration",
  recruiter: "Recruiter workspace",
};

const sectionOrder: NavSection[] = ["workspace", "profile", "opportunities", "recruiter", "account", "administration"];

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
  interviews: MessageSquareText,
  billing: CreditCard,
  settings: Settings,
  admin: ShieldCheck,
  jobs: BriefcaseBusiness,
  pipeline: UsersRound,
} satisfies Record<NavIcon, typeof AppWindow>;

function NavigationPending({ href, label, className }: { href: string; label: string; className?: string }) {
  const { pending } = useLinkStatus();
  const wasPending = useRef(false);

  useEffect(() => {
    const settled = wasPending.current && !pending;
    wasPending.current = pending;
    if (pending) markRouteTransition(href, "push");
    if (!settled) return;
    const measurement = measureRouteTransition(window.location.pathname, "settled");
    if (measurement) window.dispatchEvent(new CustomEvent(ROUTE_PERFORMANCE_EVENT, { detail: measurement }));
  }, [href, pending]);

  return (
    <>
      <span className={cn("ml-auto flex h-4 w-4 shrink-0 items-center justify-center", className)} aria-hidden="true">
        <LoaderCircle
          className={cn("h-3.5 w-3.5 transition-opacity duration-150 motion-reduce:transition-none", pending && "animate-spin motion-reduce:animate-none")}
          style={{ opacity: pending ? 0.9 : 0, visibility: pending ? "visible" : "hidden", transitionDelay: pending ? "100ms" : "0ms" }}
        />
      </span>
      {pending ? <span className="shell-navigation-progress" aria-hidden="true" /> : null}
      <span className="sr-only" aria-live="polite">{pending ? `Opening ${label}` : ""}</span>
    </>
  );
}

export function findActiveNavItem(pathname: string, items: NavItem[]): NavItem | null {
  const candidates = items.flatMap((item) => [item, ...(item.children ?? []).map((child) => ({ ...child, section: item.section }))]);
  return candidates
    .filter((item) => !item.href.includes("?"))
    .sort((left, right) => right.href.length - left.href.length)
    .find((item) => {
      const href = item.href.split("?")[0];
      return href === "/dashboard" || href === "/recruiter" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
    }) ?? null;
}

export function SidebarNav({ items, onNavigate, className, collapsed = false, compactAtTablet = false, recentItems }: {
  items: NavItem[];
  onNavigate?: () => void;
  className?: string;
  collapsed?: boolean;
  compactAtTablet?: boolean;
  recentItems?: NavItem[];
}) {
  const pathname = usePathname();
  const sectionId = useId();
  const activeHref = findActiveNavItem(pathname, items)?.href;

  return (
    <nav aria-label="Primary navigation" className={cn("min-h-0 flex-1 overflow-y-auto pr-1", className)}>
      {items.some((item) => item.pinned) && !collapsed ? (
        <section className={cn("mb-5", compactAtTablet && "md:hidden xl:block")} aria-labelledby={`${sectionId}-pinned`}>
          <h2 id={`${sectionId}-pinned`} className="px-3 font-mono text-[10px] font-medium uppercase text-subtle">Pinned</h2>
          <div className="mt-1.5 flex flex-col gap-0.5">
            {items.filter((item) => item.pinned).map((item) => {
              const Icon = navIcons[item.icon];
              return <Link key={`pinned-${item.href}`} href={item.href} onClick={onNavigate} className="group flex min-h-9 items-center gap-2.5 rounded-md border border-transparent px-3 text-xs text-muted transition-[background-color,border-color,color] hover:border-ui hover:bg-surface-hover hover:text-foreground"><Icon className="h-3.5 w-3.5 text-subtle group-hover:text-muted" aria-hidden="true" /><span className="truncate">{item.label}</span><NavigationPending href={item.href} label={item.label} /></Link>;
            })}
          </div>
        </section>
      ) : null}
      {recentItems?.length && !collapsed ? (
        <section className={cn("mb-5", compactAtTablet && "md:hidden xl:block")} aria-labelledby={`${sectionId}-recent`}>
          <h2 id={`${sectionId}-recent`} className="px-3 font-mono text-[10px] font-medium uppercase text-subtle">Recent</h2>
          <div className="mt-1.5 flex flex-col gap-0.5">
            {recentItems.map((item) => {
              const Icon = navIcons[item.icon];
              return <Link key={`recent-${item.href}`} href={item.href} onClick={onNavigate} className="group flex min-h-9 items-center gap-2.5 rounded-md border border-transparent px-3 text-xs text-muted transition-[background-color,border-color,color] hover:border-ui hover:bg-surface-hover hover:text-foreground"><Icon className="h-3.5 w-3.5 text-subtle group-hover:text-muted" aria-hidden="true" /><span className="truncate">{item.label}</span><NavigationPending href={item.href} label={item.label} /></Link>;
            })}
          </div>
        </section>
      ) : null}
      {sectionOrder.map((section) => {
        const sectionItems = items.filter((item) => item.section === section);
        if (!sectionItems.length) return null;
        const headingId = `${sectionId}-${section}`;
        return <section key={section} className="mt-5 first:mt-0" aria-labelledby={headingId}>
          <h2 id={headingId} className={cn("px-3 font-mono text-[10px] font-medium uppercase text-subtle", collapsed ? "sr-only" : compactAtTablet ? "sr-only xl:not-sr-only" : "")}>
            {navSectionLabels[section]}
          </h2>
          <div className="mt-1.5 flex flex-col gap-0.5">
            {sectionItems.map((item) => {
              const Icon = navIcons[item.icon];
              const isActive = activeHref === item.href;
              return <div key={item.href}>
                <Link
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={isActive ? "page" : undefined}
                  data-active={isActive ? "true" : "false"}
                  title={collapsed || compactAtTablet ? item.label : undefined}
                  className={cn(
                    "group relative flex min-h-11 items-center gap-2.5 rounded-md border border-transparent px-3 py-2 text-sm transition-[background-color,border-color,color,box-shadow] duration-150",
                    isActive
                      ? "ui-nav-active border-brand/25 font-medium text-foreground"
                      : "text-muted hover:border-ui hover:bg-surface-hover hover:text-foreground",
                  )}
                >
                  {isActive && <span className="absolute inset-y-2.5 left-0 w-0.5 rounded-full bg-brand-light shadow-[0_0_10px_rgb(187_212_240/0.8)]" aria-hidden="true" />}
                  <Icon className={cn("h-4 w-4 shrink-0 transition-colors duration-150", isActive ? "text-brand-light" : "text-subtle group-hover:text-muted")} aria-hidden="true" />
                  <span className={cn("truncate", collapsed ? "sr-only" : compactAtTablet ? "md:sr-only xl:not-sr-only" : "")}>{item.label}</span>
                  <NavigationPending href={item.href} label={item.label} className={collapsed ? "hidden" : compactAtTablet ? "hidden xl:flex" : undefined} />
                </Link>
                {!collapsed && item.children?.length ? (
                  <div className={cn("ml-7 mt-0.5 flex flex-col gap-0.5 border-l border-ui pl-2", compactAtTablet && "md:hidden xl:flex")}>
                    {item.children.map((child) => (
                      <Link key={child.href} href={child.href} onClick={onNavigate} className="flex items-center rounded-md px-3 py-2 text-xs text-muted transition-colors hover:bg-surface-hover hover:text-foreground">
                        <span className="truncate">{child.label}</span><NavigationPending href={child.href} label={child.label} />
                      </Link>
                    ))}
                  </div>
                ) : null}
              </div>;
            })}
          </div>
        </section>;
      })}
    </nav>
  );
}
