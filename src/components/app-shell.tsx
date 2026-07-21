"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { PanelLeftClose, PanelLeftOpen, Sparkles } from "lucide-react";
import { AppShellDialogs, type ShellOverlay } from "@/components/app-shell-dialogs";
import { DashboardTopbar, type ShellAiMode, type WorkspaceOption } from "@/components/dashboard-topbar";
import { Logo } from "@/components/logo";
import { SidebarNav, findActiveNavItem, type NavItem } from "@/components/sidebar-nav";
import { ToastProvider, useToast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import type { UserNotification } from "@/lib/user-notifications";

type ShellActions = {
  openAi: () => void;
  openCommand: (query?: string) => void;
};

const AppShellContext = createContext<ShellActions | null>(null);

export function useAppShell() {
  const value = useContext(AppShellContext);
  if (!value) throw new Error("useAppShell must be used within AppShell");
  return value;
}

export function AppShell(props: {
  children: ReactNode;
  items: NavItem[];
  homeHref: string;
  workspaceName: string;
  workspaceOptions: WorkspaceOption[];
  plan: string;
  initialAiMode?: ShellAiMode;
  initialNotifications?: UserNotification[];
}) {
  return <ToastProvider><AppShellFrame {...props} /></ToastProvider>;
}

function AppShellFrame({ children, items, homeHref, workspaceName, workspaceOptions, plan, initialAiMode, initialNotifications }: {
  children: ReactNode;
  items: NavItem[];
  homeHref: string;
  workspaceName: string;
  workspaceOptions: WorkspaceOption[];
  plan: string;
  initialAiMode?: ShellAiMode;
  initialNotifications?: UserNotification[];
}) {
  const pathname = usePathname();
  const rootRef = useRef<HTMLDivElement>(null);
  const toast = useToast();
  const [collapsed, setCollapsed] = useState(false);
  const [overlay, setOverlay] = useState<ShellOverlay>(null);
  const [query, setQuery] = useState("");
  const [notifications, setNotifications] = useState<UserNotification[]>(initialNotifications ?? []);
  const [notificationsState, setNotificationsState] = useState<"loading" | "ready" | "unavailable">(initialNotifications ? "ready" : "loading");
  const [aiMode, setAiMode] = useState<ShellAiMode>(initialAiMode ?? "checking");
  const [recentHrefs, setRecentHrefs] = useState<string[]>([]);

  const openCommand = useCallback((nextQuery = "") => { setQuery(nextQuery); setOverlay("command"); }, []);
  const openAi = useCallback(() => setOverlay("ai"), []);
  const closeOverlay = useCallback(() => setOverlay(null), []);
  const actions = useMemo(() => ({ openAi, openCommand }), [openAi, openCommand]);
  const unreadCount = notifications.filter((item) => !item.readAt).length;
  const recentItems = recentHrefs.map((href) => findActiveNavItem(href, items)).filter((item): item is NavItem => Boolean(item));

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      setCollapsed(window.localStorage.getItem("talentlaunch.shell.collapsed") === "true");
      try {
        const stored = JSON.parse(window.localStorage.getItem("talentlaunch.shell.recent") ?? "[]") as unknown;
        if (Array.isArray(stored)) setRecentHrefs(stored.filter((value): value is string => typeof value === "string").slice(0, 3));
      } catch {
        window.localStorage.removeItem("talentlaunch.shell.recent");
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    const active = findActiveNavItem(pathname, items);
    if (!active || active.href === homeHref) return;
    const frame = window.requestAnimationFrame(() => setRecentHrefs((current) => {
        const next = [active.href, ...current.filter((href) => href !== active.href)].slice(0, 3);
        window.localStorage.setItem("talentlaunch.shell.recent", JSON.stringify(next));
        return next;
      }));
    return () => window.cancelAnimationFrame(frame);
  }, [homeHref, items, pathname]);

  useEffect(() => {
    rootRef.current?.setAttribute("data-shell-ready", "true");
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isEditing = target?.matches("input, textarea, select, [contenteditable='true']");
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        openCommand();
      } else if (!isEditing && (event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === "a") {
        event.preventDefault();
        openAi();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [openAi, openCommand]);

  useEffect(() => {
    if (initialNotifications) return;
    const controller = new AbortController();
    void fetch("/api/v1/notifications", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const payload = await response.json() as { data?: { notifications?: UserNotification[] } };
        if (!response.ok || !Array.isArray(payload.data?.notifications)) throw new Error("Notification load failed");
        setNotifications(payload.data.notifications);
        setNotificationsState("ready");
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setNotificationsState("unavailable");
      });
    return () => controller.abort();
  }, [initialNotifications]);

  useEffect(() => {
    if (overlay !== "ai" || aiMode !== "checking") return;
    const controller = new AbortController();
    void fetch("/api/v1/ai/status", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const payload = await response.json() as { data?: { aiMode?: ShellAiMode } };
        const mode = payload.data?.aiMode;
        if (!response.ok || (mode !== "live" && mode !== "development")) throw new Error("AI status load failed");
        setAiMode(mode);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setAiMode("unavailable");
      });
    return () => controller.abort();
  }, [aiMode, overlay]);

  const setSidebarCollapsed = () => setCollapsed((value) => {
    const next = !value;
    window.localStorage.setItem("talentlaunch.shell.collapsed", String(next));
    return next;
  });

  const markRead = async (id?: string) => {
    const previous = notifications;
    const readAt = new Date().toISOString();
    setNotifications((items) => items.map((item) => (!id || item.id === id) ? { ...item, readAt: item.readAt ?? readAt } : item));
    try {
      const response = await fetch("/api/v1/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(id ? { id } : { all: true }),
      });
      if (!response.ok) throw new Error("Notification update failed");
    } catch {
      setNotifications(previous);
      toast({ title: "Notifications were not updated", description: "Try again in a moment.", tone: "danger" });
    }
  };

  return (
    <AppShellContext.Provider value={actions}>
      <div ref={rootRef} className="relative flex min-h-dvh overflow-x-clip bg-background" data-theme="talentlaunch-dark" data-shell-ready="false">
        {/* Ambient lit backdrop — see .app-aurora in globals.css. */}
        <div className="app-aurora" aria-hidden="true" />
        <aside className={cn("sticky top-0 z-10 hidden h-dvh w-[72px] shrink-0 flex-col border-r border-ui bg-surface/55 px-3 py-4 backdrop-blur-xl transition-[width] duration-200 md:flex xl:w-64", collapsed && "xl:w-[72px]")}>
          <div className="flex min-h-12 items-center border-b border-ui px-2 pb-4">
            <div className={cn("hidden xl:block", collapsed && "xl:hidden")}><Logo href={homeHref} variant="signal" /></div>
            <Link href={homeHref} className={cn("mx-auto flex h-10 w-10 items-center justify-center", collapsed ? "xl:flex" : "xl:hidden")} aria-label="Talent Launch home">
              <span className="h-2.5 w-2.5 rounded-full bg-brand shadow-[0_0_14px_rgb(91_155_230/0.7)]" aria-hidden="true" />
            </Link>
          </div>
          <SidebarNav items={items} recentItems={recentItems} collapsed={collapsed} compactAtTablet className="mt-4" />
          <div className="mt-4 flex justify-center border-t border-ui pt-3">
            <button type="button" onClick={setSidebarCollapsed} className="mx-auto hidden h-10 w-10 items-center justify-center rounded-md border border-transparent text-subtle transition-[background-color,border-color,color] hover:border-ui hover:bg-surface-hover hover:text-foreground xl:flex" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
              {collapsed ? <PanelLeftOpen className="h-4 w-4" aria-hidden="true" /> : <PanelLeftClose className="h-4 w-4" aria-hidden="true" />}
            </button>
          </div>
        </aside>

        <div className="relative z-10 flex min-w-0 flex-1 flex-col">
          <DashboardTopbar items={items} workspaceName={workspaceName} workspaceOptions={workspaceOptions} plan={plan} aiMode={aiMode} unreadCount={unreadCount} onOpenCommand={openCommand} onOpenNotifications={() => setOverlay("notifications")} onOpenAi={openAi} onOpenWorkspace={() => setOverlay("workspace")} />
          <main id="main-content" className="min-w-0 flex-1 px-4 pb-28 pt-5 sm:px-6 sm:pt-7 md:pb-20 lg:px-8 lg:pt-8 xl:px-10">
            <div key={pathname} className="shell-page-enter">{children}</div>
          </main>
        </div>

        <button type="button" onClick={openAi} className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] right-4 z-30 flex h-12 w-12 items-center justify-center rounded-full border border-brand-light/35 bg-brand text-white shadow-[0_16px_36px_rgb(0_0_0/0.4),inset_0_1px_0_rgb(255_255_255/0.2)] transition-[transform,background-color] duration-150 active:scale-95 motion-reduce:transform-none md:hidden" aria-label="Open AI workspace">
          <Sparkles className="h-5 w-5" aria-hidden="true" />
        </button>

        <AppShellDialogs overlay={overlay} query={query} items={items} notifications={notifications} notificationsState={notificationsState} aiMode={aiMode} workspaceOptions={workspaceOptions} onClose={closeOverlay} onQueryChange={setQuery} onMarkRead={(id) => void markRead(id)} onMarkAllRead={() => void markRead()} />
      </div>
    </AppShellContext.Provider>
  );
}
