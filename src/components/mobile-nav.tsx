"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { Menu, Search, X } from "lucide-react";
import type { NavItem } from "./sidebar-nav";
import { SidebarNav } from "./sidebar-nav";
import { Logo } from "./logo";

export function MobileNav({ items, onOpenSearch }: { items: NavItem[]; onOpenSearch?: () => void }) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : triggerRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        close();
        return;
      }
      if (event.key !== "Tab" || !drawerRef.current) return;
      const focusable = [...drawerRef.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])')];
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("keydown", handleKeyDown, true);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, [close, open]);


  return (
    <>
      <button
        ref={triggerRef}
        onClick={() => setOpen(true)}
        className="flex h-11 w-11 items-center justify-center rounded-md text-muted transition-colors duration-150 hover:bg-surface-hover hover:text-foreground md:hidden"
        aria-label="Open navigation menu"
        aria-expanded={open}
        aria-controls="mobile-dashboard-navigation"
      >
        <Menu className="h-5 w-5" aria-hidden="true" />
      </button>

      <button
        type="button"
        tabIndex={-1}
        className={`fixed inset-0 z-40 bg-black/65 backdrop-blur-[2px] transition-opacity duration-150 motion-reduce:transition-none md:hidden ${open ? "opacity-100" : "pointer-events-none opacity-0"}`}
        onClick={close}
        aria-hidden="true"
      />

      <aside
        ref={drawerRef}
        id="mobile-dashboard-navigation"
        role="dialog"
        aria-modal="true"
        aria-label="Talent Launch navigation"
        aria-hidden={!open}
        inert={open ? undefined : true}
        className={`fixed left-0 top-0 z-50 flex h-dvh w-[min(88vw,288px)] flex-col border-r border-ui bg-background p-4 shadow-dialog transition-transform duration-200 ease-out motion-reduce:transition-none md:hidden ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between border-b border-ui pb-3">
          <Logo href="/dashboard" variant="signal" />
          <button
            ref={closeRef}
            onClick={close}
            className="flex h-11 w-11 items-center justify-center rounded-md text-muted transition-colors duration-150 hover:bg-surface-hover hover:text-foreground"
            aria-label="Close navigation menu"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {onOpenSearch && <button type="button" onClick={() => { close(); onOpenSearch(); }} className="mt-4 flex min-h-11 items-center gap-2.5 rounded-md border border-ui bg-control px-3 text-sm text-muted transition-colors hover:bg-surface-hover hover:text-foreground"><Search className="h-4 w-4" aria-hidden="true" />Search workspace</button>}
        <SidebarNav items={items} onNavigate={close} className="mt-5" />
      </aside>
    </>
  );
}
