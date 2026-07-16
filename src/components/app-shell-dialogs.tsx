"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Bell, Check, ChevronRight, Circle, Search, Sparkles } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/feedback";
import { Input } from "@/components/ui/form";
import { cn } from "@/lib/cn";
import type { UserNotification } from "@/lib/user-notifications";
import { navIcons, navSectionLabels, type NavItem } from "./sidebar-nav";
import type { WorkspaceOption } from "./dashboard-topbar";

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
  aiMode: "live" | "development";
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

  const navigate = (href: string) => {
    onClose();
    router.push(href);
  };

  return (
    <>
      <Dialog open={overlay === "command"} onClose={onClose} title="Search workspace" description="Open a page or AI workflow." initialFocusRef={inputRef} size="lg">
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
            className="h-11 pl-10"
          />
          <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-subtle" aria-hidden="true" />
        </div>
        <div className="mt-4 max-h-[min(52vh,420px)] overflow-y-auto border-y border-ui py-1" role="listbox" aria-label="Search results">
          {results.map((item, index) => {
            const Icon = navIcons[item.icon];
            return (
              <button key={item.href} type="button" onMouseEnter={() => setActiveIndex(index)} onClick={() => navigate(item.href)} role="option" aria-selected={activeIndex === index} className={cn("flex min-h-12 w-full items-center gap-3 rounded-md px-3 text-left transition-colors", activeIndex === index ? "bg-brand/10 text-foreground" : "text-muted hover:bg-surface-hover hover:text-foreground")}>
                <Icon className={cn("h-4 w-4 shrink-0", activeIndex === index ? "text-brand-light" : "text-subtle")} aria-hidden="true" />
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{item.label}</span><span className="block truncate text-[11px] text-subtle">{navSectionLabels[item.section]}</span></span>
                <ChevronRight className="h-4 w-4 text-subtle" aria-hidden="true" />
              </button>
            );
          })}
          {!results.length && <EmptyState compact icon={<Search className="h-5 w-5" />} title="No matching page" description="Try a broader search." className="border-0" />}
        </div>
      </Dialog>

      <Dialog open={overlay === "notifications"} onClose={onClose} title="Notifications" description={notifications.some((item) => !item.readAt) ? "Updates that need your attention." : "You are up to date."} size="lg">
        {notifications.length ? (
          <div className="max-h-[min(60vh,520px)] divide-y divide-ui overflow-y-auto border-y border-ui">
            {notifications.map((notification) => (
              <button key={notification.id} type="button" onClick={() => !notification.readAt && onMarkRead(notification.id)} className="flex w-full gap-3 px-2 py-4 text-left transition-colors hover:bg-surface-hover">
                <span className="mt-1.5 flex h-5 w-5 shrink-0 items-center justify-center" aria-hidden="true">{notification.readAt ? <Check className="h-3.5 w-3.5 text-subtle" /> : <Circle className="h-2.5 w-2.5 fill-brand text-brand" />}</span>
                <span className="min-w-0 flex-1"><span className={cn("block text-sm", notification.readAt ? "text-muted" : "font-medium text-foreground")}>{notification.title}</span><span className="mt-1 block text-xs leading-5 text-muted">{notification.body}</span></span>
                <span suppressHydrationWarning className="shrink-0 pt-0.5 font-mono text-[9px] uppercase text-subtle">{timeLabel(notification.createdAt)}</span>
              </button>
            ))}
          </div>
        ) : <EmptyState icon={<Bell className="h-5 w-5" />} title="No notifications" description="Account and workspace updates will appear here." className="border-0" />}
        {notifications.some((item) => !item.readAt) && <button type="button" onClick={onMarkAllRead} className="mt-4 text-xs font-medium text-brand-light hover:text-foreground">Mark all as read</button>}
      </Dialog>

      <Dialog open={overlay === "ai"} onClose={onClose} title="AI workspace" description={aiMode === "live" ? "AI services are ready." : "Development responses are active."} size="lg">
        <div className="border-y border-ui">
          {[
            { href: "/dashboard/checker", title: "Analyze a resume", body: "Review evidence, structure, and ATS readiness." },
            { href: "/dashboard/builder", title: "Improve a resume", body: "Edit the canonical draft with focused suggestions." },
            { href: "/dashboard/linkedin", title: "Strengthen LinkedIn", body: "Review profile evidence and improvement priorities." },
          ].map((action) => (
            <Link key={action.href} href={action.href} onClick={onClose} aria-current={pathname === action.href ? "page" : undefined} className="flex min-h-16 items-center gap-3 border-b border-ui px-2 py-3 last:border-b-0 hover:bg-surface-hover">
              <Sparkles className="h-4 w-4 shrink-0 text-info" aria-hidden="true" />
              <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{action.title}</span><span className="mt-0.5 block text-xs text-muted">{action.body}</span></span>
              <ChevronRight className="h-4 w-4 text-subtle" aria-hidden="true" />
            </Link>
          ))}
        </div>
      </Dialog>

      <Dialog open={overlay === "workspace"} onClose={onClose} title="Switch workspace" description="Choose the workspace you want to open.">
        <div className="divide-y divide-ui border-y border-ui">
          {workspaceOptions.map((workspace) => (
            <Link key={workspace.href} href={workspace.href} onClick={onClose} className="flex min-h-12 items-center justify-between gap-3 px-2 text-sm hover:bg-surface-hover">
              <span>{workspace.label}</span>{workspace.current && <Check className="h-4 w-4 text-success-light" aria-label="Current workspace" />}
            </Link>
          ))}
        </div>
      </Dialog>
    </>
  );
}
