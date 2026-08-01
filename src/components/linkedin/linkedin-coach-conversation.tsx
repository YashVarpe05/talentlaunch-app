import type { ReactNode } from "react";
import { Bot, UserRound } from "lucide-react";

import { cn } from "@/lib/cn";

export function LinkedInCoachTurn({
  children,
  className,
  live = false,
}: {
  children: ReactNode;
  className?: string;
  live?: boolean;
}) {
  return (
    <div
      className={cn("flex items-start gap-3", className)}
      role={live ? "status" : undefined}
      aria-live={live ? "polite" : undefined}
      aria-atomic={live ? "true" : undefined}
    >
      <span
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-brand/35 bg-brand/10 text-brand-light"
        aria-hidden="true"
      >
        <Bot className="h-4 w-4" />
      </span>
      <div className="min-w-0 max-w-3xl flex-1 rounded-lg rounded-tl-sm border border-ui bg-surface-raised px-4 py-3.5">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-brand-light">
          TalentLaunch Coach
        </p>
        <div className="mt-1.5 min-w-0">{children}</div>
      </div>
    </div>
  );
}

export function LinkedInMemberTurn({
  children,
  label = "Your answer",
  className,
}: {
  children: ReactNode;
  label?: string;
  className?: string;
}) {
  return (
    <div className={cn("flex items-start justify-end gap-3", className)}>
      <div className="min-w-0 max-w-2xl rounded-lg rounded-tr-sm border border-brand/30 bg-brand/8 px-4 py-3 text-right">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-brand-light">{label}</p>
        <div className="mt-1 break-words text-sm leading-6 text-foreground">{children}</div>
      </div>
      <span
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-ui bg-surface text-muted"
        aria-hidden="true"
      >
        <UserRound className="h-4 w-4" />
      </span>
    </div>
  );
}
