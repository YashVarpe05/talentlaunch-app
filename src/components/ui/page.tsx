import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export function Page({ children, size = "wide", className }: {
  children: ReactNode;
  size?: "narrow" | "wide" | "full";
  className?: string;
}) {
  return <div className={cn("mx-auto w-full", size === "narrow" && "max-w-4xl", size === "wide" && "max-w-[1400px]", size === "full" && "max-w-none", className)}>{children}</div>;
}

export function PageHeader({ title, description, eyebrow, actions, className }: {
  title: ReactNode;
  description?: ReactNode;
  eyebrow?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("flex flex-wrap items-start justify-between gap-5", className)}>
      <div className="min-w-0 flex-1">
        {eyebrow && <div className="mb-2 font-mono text-[10px] font-medium uppercase tracking-wider text-brand-light">{eyebrow}</div>}
        {/* Page title must clearly out-rank every section heading (18px) and
            the one hero heading (24px) — see the type scale in globals.css. */}
        <h1 className="text-2xl font-semibold leading-tight tracking-tight text-foreground sm:text-[32px]">{title}</h1>
        {description && <p className="mt-2 max-w-3xl text-sm leading-6 text-muted">{description}</p>}
      </div>
      {actions && <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:shrink-0 sm:justify-end">{actions}</div>}
    </header>
  );
}
