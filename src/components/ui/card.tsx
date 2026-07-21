import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";

type CardProps = HTMLAttributes<HTMLElement> & {
  as?: "article" | "aside" | "div" | "section";
  /** Lifts on hover with a brighter border — for clickable/linked cards. */
  interactive?: boolean;
  /** Hero surface: animated brand gradient ring. Use sparingly (1 per view). */
  featured?: boolean;
};

export function Card({ as: Component = "div", interactive, featured, className, ...props }: CardProps) {
  return (
    <Component
      className={cn(
        "ui-card rounded-lg border border-ui bg-surface",
        interactive && "ui-card-interactive",
        featured && "ui-card-featured",
        className,
      )}
      {...props}
    />
  );
}

export function StatCard({
  label,
  value,
  detail,
  icon,
  className,
}: {
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn("min-w-0 p-4 sm:p-5", className)}>
      <div className="flex items-center justify-between gap-3 text-xs font-medium text-muted">
        <span>{label}</span>
        {icon && <span className="flex h-7 w-7 items-center justify-center rounded-md border border-ui bg-surface-raised text-subtle" aria-hidden="true">{icon}</span>}
      </div>
      <div className="mt-3 text-2xl font-semibold tabular-nums text-foreground">{value}</div>
      {detail && <div className="mt-1.5 text-xs leading-5 text-subtle">{detail}</div>}
    </Card>
  );
}
