import { AlertCircle, CheckCircle2, Info, LoaderCircle, TriangleAlert } from "lucide-react";
import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";

export function Progress({ value, max = 100, label, className }: {
  value: number;
  max?: number;
  label?: string;
  className?: string;
}) {
  const percent = Math.max(0, Math.min(100, (value / Math.max(max, 1)) * 100));
  return (
    <div className={className}>
      {label && <div className="mb-1.5 flex justify-between text-xs text-muted"><span>{label}</span><span className="tabular-nums">{Math.round(percent)}%</span></div>}
      <div className="h-1.5 overflow-hidden rounded-full bg-surface-raised" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}>
        <div className="h-full rounded-full bg-brand transition-[width] duration-500 ease-out motion-reduce:transition-none" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

export function Spinner({ className, label = "Loading" }: { className?: string; label?: string }) {
  return <LoaderCircle className={cn("h-4 w-4 animate-spin motion-reduce:animate-none", className)} aria-label={label} />;
}

export function Skeleton({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("animate-pulse rounded-lg bg-surface-raised motion-reduce:animate-none", className)} {...props} />;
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
