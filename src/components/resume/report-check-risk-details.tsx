import { CheckCircle2, CircleHelp, ShieldAlert, TriangleAlert, XCircle } from "lucide-react";
import type { CheckResult } from "@/lib/resume-checker";
import { CheckItems, EvidenceRows } from "./report-check-evidence";

function itemTone(status: NonNullable<NonNullable<CheckResult["items"]>[number]["status"]>) {
  if (status === "pass") return { Icon: CheckCircle2, border: "border-success/25", surface: "bg-success/10", text: "text-success-light" };
  if (status === "warning" || status === "info") return { Icon: TriangleAlert, border: "border-warning/25", surface: "bg-warning/10", text: "text-warning-light" };
  return { Icon: XCircle, border: "border-danger/25", surface: "bg-danger/10", text: "text-danger-light" };
}

export function SkillEvidenceDetails({ check }: { check: CheckResult }) {
  const items = check.items?.filter((item) => item.title) ?? [];
  if (!items.length) return <EvidenceRows evidence={check.evidence} status={check.status} />;

  const proven = items.filter((item) => item.status === "pass");
  const needsProof = items.filter((item) => item.status !== "pass");

  return (
    <div className="mt-4 grid gap-3 lg:grid-cols-2">
      <div className="rounded-lg border border-success/25 bg-success/10 p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-success-light">Supported by evidence</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {proven.length ? proven.map((item, index) => (
            <span key={`${item.title}-${index}`} className="inline-flex items-center gap-1.5 rounded-md bg-surface px-2.5 py-1.5 text-xs font-medium text-foreground">
              <CheckCircle2 className="h-3.5 w-3.5 text-success-light" aria-hidden="true" />{item.title}
            </span>
          )) : <span className="text-sm text-muted">No proven skills detected yet.</span>}
        </div>
      </div>
      <div className="rounded-lg border border-warning/25 bg-warning/10 p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-warning-light">Needs stronger proof</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {needsProof.length ? needsProof.map((item, index) => (
            <span key={`${item.title}-${index}`} className="inline-flex items-center gap-1.5 rounded-md bg-surface px-2.5 py-1.5 text-xs font-medium text-foreground" title={item.evidence}>
              <TriangleAlert className="h-3.5 w-3.5 text-warning-light" aria-hidden="true" />{item.title}
            </span>
          )) : <span className="text-sm text-muted">Every listed skill has supporting evidence.</span>}
        </div>
      </div>
    </div>
  );
}

export function CredibilityDetails({ check }: { check: CheckResult }) {
  if (!check.items?.length) return <EvidenceRows evidence={check.evidence} status={check.status} />;

  return (
    <div className="mt-4 space-y-3" aria-label="Credibility findings">
      {check.items.map((item, index) => {
        const tone = itemTone(item.status ?? "fail");
        return (
          <div key={`${item.title}-${index}`} className={`rounded-lg border ${tone.border} ${tone.surface} p-4`}>
            <div className="flex items-start gap-3">
              <ShieldAlert className={`mt-0.5 h-5 w-5 shrink-0 ${tone.text}`} aria-hidden="true" />
              <div className="min-w-0">
                {item.title && <p className="text-sm font-semibold text-foreground">{item.title}</p>}
                {item.evidence && <p className="mt-1 text-sm leading-5 text-muted">{item.evidence}</p>}
                {item.fix && <p className="mt-3 rounded-md bg-surface/80 px-3 py-2 text-xs leading-5 text-muted"><span className="font-semibold text-foreground">Resolve it: </span>{item.fix}</p>}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function InterviewRiskDetails({ check }: { check: CheckResult }) {
  if (!check.items?.length) return <EvidenceRows evidence={check.evidence} status={check.status} />;

  return (
    <div className="mt-4 space-y-3" aria-label="Recruiter questions to prepare for">
      {check.items.map((item, index) => (
        <div key={`${item.title}-${index}`} className="rounded-lg border border-ui bg-surface p-4">
          <div className="flex items-start gap-3">
            <CircleHelp className="mt-0.5 h-5 w-5 shrink-0 text-brand-light" aria-hidden="true" />
            <div className="min-w-0">
              {item.title && <p className="text-sm font-semibold text-foreground">{item.title}</p>}
              {item.evidence && <p className="mt-1 text-sm leading-5 text-muted">{item.evidence}</p>}
              {item.question && <p className="mt-3 rounded-md bg-brand/10 px-3 py-2 text-sm font-medium leading-5 text-brand-light">“{item.question}”</p>}
              {item.fix && <p className="mt-2 text-xs leading-5 text-subtle"><span className="font-semibold text-muted">Prepare: </span>{item.fix}</p>}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function LinkedInDetails({ check }: { check: CheckResult }) {
  const hasComparison = check.items?.some((item) => item.compare);
  if (hasComparison) return <CheckItems items={check.items} />;
  if (!check.items?.length) return <EvidenceRows evidence={check.evidence} status={check.status} />;

  return (
    <div className="mt-4 grid gap-2 sm:grid-cols-2" aria-label="LinkedIn comparison signals">
      {check.items.map((item, index) => {
        const tone = itemTone(item.status ?? "info");
        return (
          <div key={`${item.title}-${index}`} className={`rounded-lg border ${tone.border} ${tone.surface} p-3`}>
            <div className="flex items-start gap-2">
              <tone.Icon className={`mt-0.5 h-4 w-4 shrink-0 ${tone.text}`} aria-hidden="true" />
              <div className="min-w-0">
                {item.title && <p className="text-sm font-semibold text-foreground">{item.title}</p>}
                {item.evidence && <p className="mt-1 text-xs leading-5 text-muted">{item.evidence}</p>}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
