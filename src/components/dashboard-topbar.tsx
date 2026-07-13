"use client";

import { UserButton } from "@clerk/nextjs";
import { usePathname } from "next/navigation";
import { Logo } from "./logo";
import { MobileNav } from "./mobile-nav";
import { findActiveNavItem, navSectionLabels, type NavItem } from "./sidebar-nav";

export function DashboardTopbar({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const active = findActiveNavItem(pathname, items);

  return <header className="sticky top-0 z-30 flex min-h-16 items-center justify-between border-b border-ui bg-background px-3 sm:px-6">
    <div className="flex min-w-0 items-center gap-2">
      <div className="md:hidden"><MobileNav items={items} /></div>
      <div className="md:hidden"><Logo href="/dashboard" variant="signal" /></div>
      <div className="hidden min-w-0 items-center gap-3 md:flex">
        <span className="font-mono text-[10px] font-medium uppercase text-subtle">{active ? navSectionLabels[active.section] : "Workspace"}</span>
        <span className="h-3 w-px bg-ui" aria-hidden="true" />
        <span className="truncate text-sm font-medium text-foreground">{active?.label ?? "Talent Launch"}</span>
      </div>
    </div>
    <UserButton />
  </header>;
}
