"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CheckCircle2, CircleAlert, Info, X } from "lucide-react";
import { cn } from "@/lib/cn";

type ToastTone = "success" | "danger" | "info";
type ToastInput = { title: string; description?: string; tone?: ToastTone };
type ToastItem = ToastInput & { id: number };

const ToastContext = createContext<((toast: ToastInput) => void) | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(0);
  const timers = useRef(new Map<number, number>());
  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer) window.clearTimeout(timer);
    timers.current.delete(id);
    setToasts((items) => items.filter((item) => item.id !== id));
  }, []);
  const pause = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer) window.clearTimeout(timer);
    timers.current.delete(id);
  }, []);
  const scheduleDismiss = useCallback((id: number) => {
    pause(id);
    timers.current.set(id, window.setTimeout(() => dismiss(id), 4_500));
  }, [dismiss, pause]);
  const push = useCallback((toast: ToastInput) => {
    const id = ++nextId.current;
    setToasts((items) => [...items.slice(-2), { ...toast, id }]);
    scheduleDismiss(id);
  }, [scheduleDismiss]);
  const value = useMemo(() => push, [push]);

  useEffect(() => () => {
    for (const timer of timers.current.values()) window.clearTimeout(timer);
    timers.current.clear();
  }, []);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-[70] flex flex-col items-end gap-2 sm:inset-x-auto sm:bottom-5 sm:right-5" aria-live="polite" aria-atomic="false">
        {toasts.map((toast) => {
          const Icon = toast.tone === "success" ? CheckCircle2 : toast.tone === "danger" ? CircleAlert : Info;
          return (
            <div
              key={toast.id}
              role={toast.tone === "danger" ? "alert" : "status"}
              className={cn("shell-toast pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-lg border bg-surface-elevated p-3.5 shadow-dialog", toast.tone === "success" ? "border-success/25" : toast.tone === "danger" ? "border-danger/30" : "border-info/25")}
              onMouseEnter={() => pause(toast.id)}
              onMouseLeave={() => scheduleDismiss(toast.id)}
              onFocusCapture={() => pause(toast.id)}
              onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) scheduleDismiss(toast.id); }}
            >
              <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-md border", toast.tone === "success" ? "border-success/20 bg-success/8 text-success-light" : toast.tone === "danger" ? "border-danger/25 bg-danger/10 text-danger-light" : "border-info/20 bg-info/8 text-info")}><Icon className="h-4 w-4" aria-hidden="true" /></span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-foreground">{toast.title}</p>
                {toast.description && <p className="mt-0.5 text-xs leading-5 text-muted">{toast.description}</p>}
              </div>
              <button type="button" onClick={() => dismiss(toast.id)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-subtle transition-colors hover:bg-surface-hover hover:text-foreground max-sm:h-11 max-sm:w-11" aria-label="Dismiss notification">
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const value = useContext(ToastContext);
  if (!value) throw new Error("useToast must be used within ToastProvider");
  return value;
}
