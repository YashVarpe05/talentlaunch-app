import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";

type CardProps = HTMLAttributes<HTMLElement> & {
  as?: "article" | "aside" | "div" | "section";
};

export function Card({ as: Component = "div", className, ...props }: CardProps) {
  return <Component className={cn("rounded-lg border border-ui bg-surface shadow-card", className)} {...props} />;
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
    <Card className={cn("min-w-0 p-4", className)}>
      <div className="flex items-center justify-between gap-3 text-xs font-medium text-muted">
        <span>{label}</span>
        {icon && <span className="text-subtle" aria-hidden="true">{icon}</span>}
      </div>
      <div className="mt-2 text-2xl font-semibold tabular-nums text-foreground">{value}</div>
      {detail && <div className="mt-1 text-xs text-subtle">{detail}</div>}
    </Card>
  );
}
