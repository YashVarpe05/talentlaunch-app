"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Bell, Check, ChevronRight, Circle, Contact, FileSearch, PenLine, Search, ShieldCheck, Sparkles, UserRound } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState, Skeleton } from "@/components/ui/feedback";
import { Input } from "@/components/ui/form";
import { cn } from "@/lib/cn";
import type { UserNotification } from "@/lib/user-notifications";
import { navIcons, navSectionLabels, type NavItem } from "./sidebar-nav";
import type { ShellAiMode, WorkspaceOption } from "./dashboard-topbar";

export type ShellOverlay = "command" | "notifications" | "ai" | "workspace" | null;

const shortDate = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" });

function timeLabel(value: string): string {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return "Recently";
  const minutes = Math.max(0, Math.round((Date.now() - time) / 60_000));
  if (minutes < 1) return "Now";
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 1_440) return `${Math.floor(minutes / 60)}h ago`;
  return shortDate.format(new Date(time));
}

export function AppShellDialogs({
  overlay,
  query,
  items,
  notifications,
  notificationsState,
  aiMode,
  workspaceOptions,
  onClose,
  onQueryChange,
  onMarkRead,
  onMarkAllRead,
}: {
  overlay: ShellOverlay;
  query: string;
  items: NavItem[];
  notifications: UserNotification[];
  notificationsState: "loading" | "ready" | "unavailable";
  aiMode: ShellAiMode;
  workspaceOptions: WorkspaceOption[];
  onClose: () => void;
  onQueryChange: (value: string) => void;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const pathname = usePathname();
  const [activeIndex, setActiveIndex] = useState(0);
  const commands = useMemo(() => items.flatMap((item) => [item, ...(item.children ?? []).map((child) => ({ ...child, section: item.section }))]), [items]);
  const normalized = query.trim().toLowerCase();
  const results = commands.filter((item) => !normalized || [item.label, navSectionLabels[item.section], ...(item.keywords ?? [])].join(" ").toLowerCase().includes(normalized));
  const unreadCount = notifications.filter((item) => !item.readAt).length;

  const navigate = (href: string) => {
    onClose();
    router.push(href);
  };

  return (
    <>
      <Dialog open={overlay === "command"} onClose={onClose} title="Search workspace" description="Navigate to a page or open a career workflow." initialFocusRef={inputRef} size="lg">
        <div className="relative">
          <Input
            ref={inputRef}
            value={query}
            onChange={(event) => { onQueryChange(event.target.value); setActiveIndex(0); }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") { event.preventDefault(); setActiveIndex((value) => Math.min(value + 1, Math.max(results.length - 1, 0))); }
              if (event.key === "ArrowUp") { event.preventDefault(); setActiveIndex((value) => Math.max(value - 1, 0)); }
              if (event.key === "Enter" && results[activeIndex]) { event.preventDefault(); navigate(results[activeIndex].href); }
            }}
            placeholder="Search pages and actions"
            aria-label="Search pages and actions"
            aria-controls="shell-command-results"
            aria-activedescendant={results[activeIndex] ? `shell-command-option-${activeIndex}` : undefined}
            className="h-11 pl-10 pr-14"
          />
          <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-subtle" aria-hidden="true" />
          <kbd className="pointer-events-none absolute right-3 top-3 rounded border border-ui bg-surface-raised px-1.5 py-0.5 font-mono text-[10px] text-subtle">Esc</kbd>
        </div>
        <div className="mt-4 flex items-center justify-between gap-3 px-1">
          <p className="font-mono text-[10px] font-medium uppercase text-subtle">Destinations</p>
          <p className="text-xs tabular-nums text-muted" aria-live="polite">{results.length} {results.length === 1 ? "result" : "results"}</p>
        </div>
        <div id="shell-command-results" className="mt-2 max-h-[min(48vh,400px)] overflow-y-auto rounded-lg border border-ui bg-control/45 p-1" role="listbox" aria-label="Search results">
          {results.map((item, index) => {
            const Icon = navIcons[item.icon];
            return (
              <button id={`shell-command-option-${index}`} key={item.href} type="button" onMouseEnter={() => setActiveIndex(index)} onClick={() => navigate(item.href)} role="option" aria-selected={activeIndex === index} className={cn("flex min-h-14 w-full items-center gap-3 rounded-md border border-transparent px-2.5 text-left transition-[background-color,border-color,color]", activeIndex === index ? "border-brand/20 bg-brand/10 text-foreground" : "text-muted hover:bg-surface-hover hover:text-foreground")}>
                <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-md border", activeIndex === index ? "border-brand/25 bg-brand/10 text-brand-light" : "border-ui bg-surface-raised text-subtle")}><Icon className="h-4 w-4" aria-hidden="true" /></span>
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{item.label}</span><span className="mt-0.5 block truncate text-xs text-subtle">{navSectionLabels[item.section]}</span></span>
                <ChevronRight className="h-4 w-4 text-subtle" aria-hidden="true" />
              </button>
            );
          })}
          {!results.length && <EmptyState compact icon={<Search className="h-5 w-5" />} title="No matching page" description="Try a page name, workspace, or action." className="border-0 bg-transparent" />}
        </div>
        <div className="mt-3 hidden items-center gap-4 px-1 text-[11px] text-subtle sm:flex" aria-hidden="true">
          <span><kbd className="mr-1 rounded border border-ui bg-surface-raised px-1.5 py-0.5 font-mono">↑↓</kbd>Navigate</span>
          <span><kbd className="mr-1 rounded border border-ui bg-surface-raised px-1.5 py-0.5 font-mono">Enter</kbd>Open</span>
          <span><kbd className="mr-1 rounded border border-ui bg-surface-raised px-1.5 py-0.5 font-mono">Esc</kbd>Close</span>
        </div>
      </Dialog>

      <Dialog open={overlay === "notifications"} onClose={onClose} title="Notifications" description={unreadCount ? "Workspace updates that may need your attention." : "You are up to date."} size="lg">
        {notificationsState === "loading" ? (
          <div className="space-y-px overflow-hidden rounded-lg border border-ui bg-ui" role="status" aria-live="polite" aria-label="Loading notifications">
            {[0, 1, 2].map((item) => <div key={item} className="flex gap-3 bg-control px-3 py-4"><Skeleton className="h-9 w-9 shrink-0" /><div className="min-w-0 flex-1 space-y-2"><Skeleton className="h-3 w-2/5" /><Skeleton className="h-3 w-4/5" /></div></div>)}
          </div>
        ) : notificationsState === "unavailable" ? (
          <EmptyState icon={<Bell className="h-5 w-5" />} title="Notifications are unavailable" description="Your workspace is still ready. Refresh the page to try again." className="border-0 bg-transparent" />
        ) : notifications.length ? (
          <>
            <div className="mb-3 flex min-h-9 items-center justify-between gap-3 px-1">
              <p className="text-xs text-muted"><span className="font-medium tabular-nums text-foreground">{unreadCount}</span> unread</p>
              {unreadCount > 0 && <button type="button" onClick={onMarkAllRead} className="min-h-9 rounded-md px-2 text-xs font-medium text-brand-light transition-colors hover:bg-surface-hover hover:text-foreground">Mark all as read</button>}
            </div>
            <div className="max-h-[min(56vh,500px)] divide-y divide-ui overflow-y-auto rounded-lg border border-ui bg-control/35">
              {notifications.map((notification) => (
                <button key={notification.id} type="button" onClick={() => !notification.readAt && onMarkRead(notification.id)} className={cn("relative flex w-full gap-3 px-3 py-4 text-left transition-colors hover:bg-surface-hover", !notification.readAt && "bg-brand/[0.045]")}>
                  {!notification.readAt && <span className="absolute inset-y-3 left-0 w-0.5 rounded-r-full bg-brand" aria-hidden="true" />}
                  <span className={cn("mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md border", notification.readAt ? "border-ui bg-surface text-subtle" : "border-brand/20 bg-brand/10 text-brand-light")} aria-hidden="true">{notification.readAt ? <Check className="h-4 w-4" /> : <Circle className="h-2.5 w-2.5 fill-current" />}</span>
                  <span className="min-w-0 flex-1"><span className={cn("block text-sm", notification.readAt ? "text-muted" : "font-medium text-foreground")}>{notification.title}</span><span className="mt-1 block text-xs leading-5 text-muted">{notification.body}</span><span className="sr-only">{notification.readAt ? "Read" : "Unread"}</span></span>
                  <span suppressHydrationWarning className="shrink-0 pt-0.5 font-mono text-[10px] text-subtle">{timeLabel(notification.createdAt)}</span>
                </button>
              ))}
            </div>
          </>
        ) : <EmptyState icon={<Bell className="h-5 w-5" />} title="No notifications" description="Account and workspace updates will appear here when they need your attention." className="border-0 bg-transparent" />}
      </Dialog>

      <Dialog open={overlay === "ai"} onClose={onClose} title="AI workspace" description="Choose a focused workflow. Your saved career evidence stays in context." size="lg">
        <div className={cn("mb-4 flex items-start gap-3 rounded-lg border px-3 py-3", aiMode === "live" ? "border-info/20 bg-info/5" : aiMode === "development" ? "border-warning/20 bg-warning/5" : "border-ui bg-surface/60")} role="status" aria-live="polite">
          <span className={cn("mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border", aiMode === "live" ? "border-info/25 bg-info/8 text-info-light" : aiMode === "development" ? "border-warning/25 bg-warning/8 text-warning-light" : "border-ui bg-surface-raised text-subtle")}><Sparkles className="h-4 w-4" aria-hidden="true" /></span>
          <div className="min-w-0"><p className={cn("text-sm font-medium", aiMode === "live" ? "text-info-light" : aiMode === "development" ? "text-warning-light" : "text-muted")}>{aiMode === "live" ? "AI is ready" : aiMode === "development" ? "Development responses are active" : aiMode === "checking" ? "Checking AI availability" : "AI status is unavailable"}</p><p className="mt-0.5 text-xs leading-5 text-muted">Suggestions remain reviewable and never overwrite your saved work automatically.</p></div>
        </div>
        <div className="overflow-hidden rounded-lg border border-ui bg-control/35">
          {[
            { href: "/dashboard/checker", title: "Analyze a resume", body: "Review evidence, structure, and ATS readiness.", icon: FileSearch },
            { href: "/dashboard/builder", title: "Improve a resume", body: "Edit your working draft with focused suggestions.", icon: PenLine },
            { href: "/dashboard/linkedin", title: "Strengthen LinkedIn", body: "Review profile evidence and improvement priorities.", icon: Contact },
          ].map((action) => (
            <Link key={action.href} href={action.href} onClick={onClose} aria-current={pathname === action.href ? "page" : undefined} className={cn("flex min-h-[72px] items-center gap-3 border-b border-ui px-3 py-3 transition-colors last:border-b-0 hover:bg-surface-hover", pathname === action.href && "bg-brand/[0.045]")}>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-ui bg-surface-raised text-info"><action.icon className="h-4 w-4" aria-hidden="true" /></span>
              <span className="min-w-0 flex-1"><span className="block text-sm font-medium text-foreground">{action.title}</span><span className="mt-0.5 block text-xs leading-5 text-muted">{action.body}</span></span>
              {pathname === action.href && <span className="hidden text-[11px] font-medium text-brand-light sm:inline">Current</span>}
              <ChevronRight className="h-4 w-4 text-subtle" aria-hidden="true" />
            </Link>
          ))}
        </div>
        <p className="mt-4 flex items-start gap-2 text-xs leading-5 text-muted"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success-light" aria-hidden="true" />AI proposes. You review and decide before a meaningful change is applied.</p>
      </Dialog>

      <Dialog open={overlay === "workspace"} onClose={onClose} title="Switch workspace" description="Choose the workspace you want to open.">
        <div className="overflow-hidden rounded-lg border border-ui bg-control/35 p-1">
          {workspaceOptions.map((workspace) => (
            <Link key={workspace.href} href={workspace.href} onClick={onClose} aria-current={workspace.current ? "page" : undefined} className={cn("flex min-h-14 items-center gap-3 rounded-md border border-transparent px-2.5 text-sm transition-colors hover:bg-surface-hover", workspace.current && "border-brand/20 bg-brand/[0.06]")}>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-ui bg-surface-raised text-subtle"><UserRound className="h-4 w-4" aria-hidden="true" /></span>
              <span className="min-w-0 flex-1 truncate font-medium text-foreground">{workspace.label}</span>{workspace.current && <span className="flex items-center gap-1.5 text-xs font-medium text-success-light"><Check className="h-4 w-4" aria-hidden="true" />Current</span>}
            </Link>
          ))}
        </div>
      </Dialog>
    </>
  );
}
