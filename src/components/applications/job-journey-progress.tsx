import { Check } from "lucide-react";
import { cn } from "@/lib/cn";

const STEPS = [
  ["Understand job", "Role and requirements"],
  ["Match evidence", "Resume and profile proof"],
  ["Review plan", "Highest-return changes"],
  ["Tailor resume", "Approve changes in Builder"],
] as const;

export function JobJourneyProgress({ current, className }: { current: 1 | 2 | 3 | 4; className?: string }) {
  return (
    <nav aria-label="Job tailoring progress" className={cn("border-b border-ui pb-5", className)} data-testid="job-journey-progress">
      <ol className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-4 sm:gap-x-4">
        {STEPS.map(([label, description], index) => {
          const step = index + 1;
          const complete = step < current;
          const active = step === current;
          return (
            <li key={label} aria-current={active ? "step" : undefined} className={cn("min-w-0 border-t-2 pt-2.5", complete ? "border-success/70" : active ? "border-brand" : "border-ui")}>
              <div className="flex items-center gap-2">
                <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-semibold tabular-nums", complete ? "border-success/40 bg-success/10 text-success-light" : active ? "border-brand/50 bg-brand/10 text-brand-light" : "border-ui text-subtle")} aria-hidden="true">
                  {complete ? <Check className="h-3 w-3" /> : step}
                </span>
                <span className={cn("truncate text-xs font-medium", active || complete ? "text-foreground" : "text-muted")}>{label}</span>
              </div>
              <p className="mt-1 hidden pl-7 text-[11px] leading-4 text-subtle lg:block">{description}</p>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
