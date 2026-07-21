"use client";

import Link from "next/link";
import { UserButton } from "@clerk/nextjs";
import { usePathname } from "next/navigation";
import { Bell, ChevronDown, CircleHelp, Plus, Search, Sparkles } from "lucide-react";
import { cn } from "@/lib/cn";
import { Logo } from "./logo";
import { MobileNav } from "./mobile-nav";
import { findActiveNavItem, navSectionLabels, type NavItem } from "./sidebar-nav";

export type WorkspaceOption = { label: string; href: string; current?: boolean };
export type ShellAiMode = "checking" | "live" | "development" | "unavailable";

export function DashboardTopbar({
  items,
  workspaceName,
  workspaceOptions,
  plan,
  aiMode,
  unreadCount,
  onOpenCommand,
  onOpenNotifications,
  onOpenAi,
  onOpenWorkspace,
}: {
  items: NavItem[];
  workspaceName: string;
  workspaceOptions: WorkspaceOption[];
  plan: string;
  aiMode: ShellAiMode;
  unreadCount: number;
  onOpenCommand: (query?: string) => void;
  onOpenNotifications: () => void;
  onOpenAi: () => void;
  onOpenWorkspace: () => void;
}) {
  const pathname = usePathname();
  const active = findActiveNavItem(pathname, items);
  const iconButton = "relative flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-transparent text-muted transition-[background-color,border-color,color] duration-150 hover:border-ui hover:bg-surface-hover hover:text-foreground active:bg-surface-raised sm:h-10 sm:w-10";

  return (
    <header className="sticky top-0 z-30 flex min-h-16 items-center justify-between gap-3 border-b border-ui bg-background/65 px-3 shadow-[0_1px_0_rgb(255_255_255/0.02),0_8px_24px_-12px_rgb(0_0_0/0.5)] backdrop-blur-2xl sm:px-5 lg:px-6">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <div className="shrink-0 md:hidden"><MobileNav items={items} onOpenSearch={() => onOpenCommand()} /></div>
        <div className="min-w-0 overflow-hidden md:hidden"><Logo href={items[0]?.href ?? "/dashboard"} variant="signal" /></div>
        <div className="hidden min-w-0 items-center gap-2 md:flex">
          {workspaceOptions.length > 1 ? (
            <button type="button" onClick={onOpenWorkspace} className="flex h-9 max-w-44 items-center gap-1.5 rounded-md border border-transparent px-2 text-xs font-medium text-muted transition-[background-color,border-color,color] hover:border-ui hover:bg-surface-hover hover:text-foreground" aria-label="Switch workspace">
              <span className="truncate">{workspaceName}</span><ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </button>
          ) : <span className="max-w-44 truncate px-2 text-xs font-medium text-muted">{workspaceName}</span>}
          <span className="h-4 w-px bg-ui" aria-hidden="true" />
          <div className="flex min-w-0 items-center gap-2" aria-label="Breadcrumb">
            <span className="hidden font-mono text-[10px] font-medium uppercase text-subtle lg:inline">{active ? navSectionLabels[active.section] : "Workspace"}</span>
            <span className="hidden text-subtle lg:inline" aria-hidden="true">/</span>
            <span className="truncate text-sm font-medium text-foreground">{active?.label ?? "Talent Launch"}</span>
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <button type="button" onClick={() => onOpenCommand()} className="hidden h-10 w-60 items-center gap-2 rounded-md border border-ui bg-control px-3 text-left text-sm text-subtle shadow-[inset_0_1px_0_rgb(255_255_255/0.02)] transition-[background-color,border-color,color,box-shadow] hover:border-ui-strong hover:bg-surface hover:text-muted xl:flex" aria-label="Search Talent Launch">
          <Search className="h-4 w-4" aria-hidden="true" /><span className="min-w-0 flex-1 truncate">Search workspace</span><kbd className="rounded border border-ui bg-surface-raised px-1.5 py-0.5 font-mono text-[9px] text-subtle">Ctrl K</kbd>
        </button>
        <button type="button" onClick={() => onOpenCommand()} className={cn(iconButton, "hidden sm:flex xl:hidden")} aria-label="Search Talent Launch" title="Search">
          <Search className="h-4 w-4" aria-hidden="true" />
        </button>
        <button type="button" onClick={() => onOpenCommand("create")} className={cn(iconButton, "hidden sm:flex")} aria-label="Quick create" title="Quick create">
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>
        <button type="button" onClick={onOpenAi} className={cn(iconButton, "hidden sm:flex")} aria-label={`Open AI workspace, ${aiMode === "live" ? "ready" : aiMode === "development" ? "development mode" : aiMode === "checking" ? "status available when opened" : "status unavailable"}`} title="AI workspace">
          <Sparkles className="h-4 w-4 text-info" aria-hidden="true" />
          <span className={cn("absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full ring-2 ring-background", aiMode === "live" ? "bg-success-light" : aiMode === "development" ? "bg-warning-light" : "bg-subtle")} aria-hidden="true" />
        </button>
        <button type="button" onClick={onOpenNotifications} className={iconButton} aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ""}`} title="Notifications">
          <Bell className="h-4 w-4" aria-hidden="true" />
          {unreadCount > 0 && <span className="absolute right-1 top-1 min-w-4 rounded-full bg-brand px-1 text-center text-[9px] font-semibold leading-4 text-white">{Math.min(unreadCount, 9)}{unreadCount > 9 ? "+" : ""}</span>}
        </button>
        <Link href="/dashboard/guidance" className={cn(iconButton, "hidden sm:flex")} aria-label="Help and career guidance" title="Help">
          <CircleHelp className="h-4 w-4" aria-hidden="true" />
        </Link>
        <span className="hidden rounded-md border border-ui bg-surface/50 px-2 py-1 font-mono text-[9px] font-medium uppercase text-subtle 2xl:inline">{plan}</span>
        <div className="ml-1 flex h-11 w-11 shrink-0 items-center justify-center sm:h-10 sm:w-10"><UserButton /></div>
      </div>
    </header>
  );
}
