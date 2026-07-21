import { AlertCircle, CheckCircle2, Info, LoaderCircle, TriangleAlert } from "lucide-react";
import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";

export function Progress({ value, max = 100, label, ariaLabel, className }: {
  value: number;
  max?: number;
  label?: string;
  ariaLabel?: string;
  className?: string;
}) {
  const safeMax = Math.max(max, 1);
  const current = Math.max(0, Math.min(safeMax, value));
  const percent = (current / safeMax) * 100;
  return (
    <div className={className}>
      {label && <div className="mb-1.5 flex justify-between text-xs text-muted"><span>{label}</span><span className="tabular-nums">{Math.round(percent)}%</span></div>}
      <div className="h-1.5 overflow-hidden rounded-full bg-surface-raised" role="progressbar" aria-label={ariaLabel ?? label} aria-valuemin={0} aria-valuemax={safeMax} aria-valuenow={current}>
        <div className="ui-progress-fill h-full w-full origin-left rounded-full transition-transform duration-500 ease-out motion-reduce:transition-none" style={{ transform: `scaleX(${percent / 100})` }} />
      </div>
    </div>
  );
}

export function Skeleton({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("ui-skeleton rounded-lg motion-reduce:animate-none motion-reduce:after:hidden", className)} {...props} />;
}

export function EmptyState({ icon, title, description, action, compact = false, className }: {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  compact?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center rounded-lg border border-dashed border-ui bg-surface/45 px-5 text-center", compact ? "min-h-28 py-6" : "min-h-40 py-10", className)}>
      {icon && <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-ui bg-surface-raised text-subtle" aria-hidden="true">{icon}</span>}
      <p className={cn("font-medium text-foreground", Boolean(icon) && "mt-3", compact ? "text-xs" : "text-sm")}>{title}</p>
      <p className="mt-1 max-w-lg text-xs leading-5 text-muted">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ProcessingState({ title, description, detail, progress, ariaLabel, className }: {
  title: string;
  description: string;
  detail?: string;
  progress?: number;
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <div className={cn("relative overflow-hidden border-y border-info/25 bg-info/5 px-4 py-4", className)} role="status" aria-live="polite" aria-busy="true" aria-label={ariaLabel ?? title}>
      <span className="absolute inset-y-0 left-0 w-px bg-info/70" aria-hidden="true" />
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-info-light">{title}</p>
          <p className="mt-1 max-w-2xl text-xs leading-5 text-muted">{description}</p>
        </div>
        <LoaderCircle className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-info motion-reduce:animate-none" aria-hidden="true" />
      </div>
      {typeof progress === "number" ? (
        <Progress value={progress} className="mt-3" />
      ) : (
        <div className="mt-3 h-1 overflow-hidden rounded-full bg-surface-raised" aria-hidden="true">
          <span className="ui-indeterminate block h-full w-1/3 rounded-full bg-info" />
        </div>
      )}
      {detail && <p className="mt-2 text-xs text-subtle">{detail}</p>}
    </div>
  );
}

const alertStyles = {
  info: { icon: Info, className: "border-info/30 bg-info/8 text-info-light" },
  success: { icon: CheckCircle2, className: "border-success/30 bg-success/8 text-success-light" },
  warning: { icon: TriangleAlert, className: "border-warning/30 bg-warning/8 text-warning-light" },
  danger: { icon: AlertCircle, className: "border-danger/30 bg-danger/8 text-danger-light" },
};

export function Alert({ tone = "info", title, children, className }: {
  tone?: keyof typeof alertStyles;
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  const style = alertStyles[tone];
  const Icon = style.icon;
  return (
    <div className={cn("flex gap-3 rounded-lg border p-4 text-sm", style.className, className)} role={tone === "danger" ? "alert" : "status"}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0">{title && <p className="font-medium text-current">{title}</p>}<div className={cn(title && "mt-1", "text-current/80")}>{children}</div></div>
    </div>
  );
}
