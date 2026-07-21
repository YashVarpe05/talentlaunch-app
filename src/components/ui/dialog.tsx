"use client";

import { useEffect, useEffectEvent, useId, useRef, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { Button, type ButtonVariant } from "./button";

const subscribeToClient = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

export function Dialog({ open, onClose, title, description, children, footer, initialFocusRef, size = "md", privacy }: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  initialFocusRef?: RefObject<HTMLElement | null>;
  size?: "sm" | "md" | "lg";
  privacy?: "private" | "resume-editor";
}) {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLElement>(null);
  const canUseDom = useSyncExternalStore(subscribeToClient, getClientSnapshot, getServerSnapshot);
  const closeDialog = useEffectEvent(onClose);

  useEffect(() => {
    if (!open || !canUseDom) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusFrame = window.requestAnimationFrame(() => (initialFocusRef?.current ?? dialogRef.current)?.focus());
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeDialog();
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current) return;
      const focusable = [...dialogRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )].filter((element) => element.getAttribute("aria-hidden") !== "true");
      if (!focusable.length) {
        event.preventDefault();
        dialogRef.current.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (focusable.length === 1) {
        event.preventDefault();
        first.focus();
        return;
      }
      if (event.shiftKey && (document.activeElement === first || !dialogRef.current.contains(document.activeElement))) {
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
      window.cancelAnimationFrame(focusFrame);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, [canUseDom, initialFocusRef, open]);

  if (!open || !canUseDom) return null;
  return createPortal(
    <div
      className="ui-dialog-backdrop fixed inset-0 z-50 flex items-end justify-center overflow-y-auto bg-black/70 p-0 pt-4 backdrop-blur-sm sm:items-center sm:p-4"
      data-private={privacy ? "" : undefined}
      data-resume-editor={privacy === "resume-editor" ? "" : undefined}
      onMouseDown={(event) => { if (event.currentTarget === event.target) onClose(); }}
    >
      <section ref={dialogRef} tabIndex={-1} className={`ui-dialog-panel flex max-h-[calc(100dvh-1rem)] w-full flex-col overflow-hidden rounded-t-lg border border-ui-strong bg-surface-elevated shadow-dialog outline-none sm:max-h-[calc(100dvh-2rem)] sm:rounded-lg ${size === "sm" ? "max-w-md" : size === "lg" ? "max-w-2xl" : "max-w-lg"}`} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={description ? descriptionId : undefined}>
        <header className="relative flex shrink-0 items-start justify-between gap-4 border-b border-ui bg-surface/45 px-4 pb-4 pt-5 sm:px-5 sm:py-4">
          <span className="absolute left-1/2 top-2 h-1 w-9 -translate-x-1/2 rounded-full bg-ui-strong sm:hidden" aria-hidden="true" />
          <div className="min-w-0"><h2 id={titleId} className="font-brand text-base font-semibold text-foreground">{title}</h2>{description && <p id={descriptionId} className="mt-1 max-w-xl text-sm leading-6 text-muted">{description}</p>}</div>
          <Button variant="ghost" size="icon" className="-mr-1 -mt-1" onClick={onClose} aria-label="Close dialog"><X className="h-4 w-4" /></Button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5">{children}</div>
        {footer && <footer className="flex max-h-[40dvh] shrink-0 flex-wrap justify-end gap-2 overflow-y-auto border-t border-ui bg-surface/45 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 max-sm:[&>button]:flex-1 sm:px-5 sm:py-4">{footer}</footer>}
      </section>
    </div>,
    document.body,
  );
}

export function ConfirmationDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  confirmVariant = "danger",
  pending = false,
  pendingLabel = "Working",
  children,
  privacy,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  confirmVariant?: Extract<ButtonVariant, "primary" | "danger">;
  pending?: boolean;
  pendingLabel?: string;
  children?: ReactNode;
  privacy?: "private" | "resume-editor";
}) {
  const close = () => {
    if (!pending) onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      title={title}
      description={description}
      privacy={privacy}
      footer={(
        <>
          <Button variant="ghost" onClick={close} disabled={pending}>{cancelLabel}</Button>
          <Button variant={confirmVariant} onClick={onConfirm} pending={pending} pendingLabel={pendingLabel}>{confirmLabel}</Button>
        </>
      )}
    >
      {children ?? <p className="text-sm leading-6 text-muted">Review this action before continuing.</p>}
    </Dialog>
  );
}
