import { CheckCircle2, XCircle } from "lucide-react";
import type { CheckResult, ResumeReport } from "@/lib/resume-checker";
import { CheckItems, EvidenceRows } from "./report-check-evidence";
import { ReportResumePreview } from "./report-resume-preview";

function percentFromSummary(summary: string): number | null {
  const match = summary.match(/(\d{1,3})%/);
  return match ? Math.max(0, Math.min(100, Number(match[1]))) : null;
}

function ParseRate({ check, report }: { check: CheckResult; report: ResumeReport }) {
  const percent = percentFromSummary(check.summary);
  if (percent == null) return null;
  return (
    <>
      <div className="mt-4 rounded-lg border border-ui bg-surface-raised p-4">
        <div className="relative h-3 rounded-full border border-ui-strong bg-surface p-0.5">
          <div className="h-full rounded-full bg-success" style={{ width: `${percent}%` }} />
          <span className="absolute -top-7 -translate-x-1/2 rounded bg-brand px-2 py-1 text-[11px] font-bold text-white" style={{ left: `${percent}%` }}>{percent}%</span>
        </div>
        <p className="mt-5 text-center text-sm font-medium text-muted">We mapped {percent}% of your resume to standard ATS sections.</p>
      </div>
      <ReportResumePreview snapshot={report.resumeSnapshot} />
    </>
  );
}

// Spelling & Grammar: the checker emits { text: "teh", note: "did you mean the?" }.
// Enhancv shows these as a struck-through word plus its correction chip, which
// reads far faster than a sentence. Rows without a suggestion (noisy spacing or
// punctuation) fall back to a plain evidence row.
function SpellingChips({ check }: { check: CheckResult }) {
  if (!check.evidence?.length) return null;
  return (
    <div className="mt-4 space-y-2" aria-label="Spelling and grammar findings">
      {check.evidence.map((item, index) => {
        const suggestion = item.note?.match(/did you mean\s+(.+?)\?*$/i)?.[1] ?? null;
        if (!suggestion) {
          return (
            <div key={`${item.text}-${index}`} className="flex gap-2 rounded-lg border border-danger/25 bg-danger/10 p-3">
              <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger-light" aria-hidden="true" />
              <p className="min-w-0 text-sm leading-5 text-muted">
                {item.text}
                {item.note && <span className="mt-1 block text-xs text-subtle">{item.note}</span>}
              </p>
            </div>
          );
        }
        return (
          <div key={`${item.text}-${index}`} className="flex flex-wrap items-center gap-2 rounded-lg border border-ui bg-surface p-3">
            <XCircle className="h-4 w-4 shrink-0 text-danger-light" aria-hidden="true" />
            <span className="rounded-md border border-danger/25 bg-danger/10 px-2 py-1 text-sm font-medium text-danger-light line-through">{item.text}</span>
            <span className="text-xs text-subtle">did you mean</span>
            <span className="rounded-md border border-success/25 bg-success/10 px-2 py-1 text-sm font-medium text-success-light">{suggestion}</span>
          </div>
        );
      })}
    </div>
  );
}

function Checklist({ check }: { check: CheckResult }) {
  if (!check.items?.length) return null;
  return (
    <ul className="mx-auto mt-4 max-w-md space-y-2">
      {check.items.map((item, index) => {
        const positive = item.status === "pass";
        return (
          <li key={`${item.title}-${index}`} className="flex items-center gap-2 rounded-lg border border-ui bg-surface px-3 py-2 text-sm text-muted">
            {positive ? <CheckCircle2 className="h-4 w-4 text-success-light" aria-hidden="true" /> : <XCircle className="h-4 w-4 text-danger-light" aria-hidden="true" />}
            <span>{item.title || item.evidence}</span>
          </li>
        );
      })}
    </ul>
  );
}

function SkillMatrix({ check }: { check: CheckResult }) {
  const entries = check.items?.filter((item) => item.title) ?? [];
  if (entries.length === 0) return <EvidenceRows evidence={check.evidence} status={check.status} />;
  return (
    <div className="mt-4 grid gap-2 sm:grid-cols-2">
      {entries.map((item, index) => {
        const positive = item.status === "pass";
        return (
          <div key={`${item.title}-${index}`} className="flex items-center gap-2 rounded-lg border border-ui bg-surface px-3 py-2 text-sm text-muted">
            {positive ? <CheckCircle2 className="h-4 w-4 shrink-0 text-success-light" aria-hidden="true" /> : <XCircle className="h-4 w-4 shrink-0 text-danger-light" aria-hidden="true" />}
            <span className="min-w-0 truncate">{item.title}</span>
          </div>
        );
      })}
    </div>
  );
}

function Timeline({ check }: { check: CheckResult }) {
  if (!check.evidence?.length) return null;
  return (
    <div className="mt-4 space-y-3 border-l-2 border-brand/25 pl-5">
      {check.evidence.map((item, index) => (
        <div key={`${item.text}-${index}`} className="relative rounded-lg border border-danger/25 bg-danger/10 p-3 text-sm leading-5 text-muted">
          <span className="absolute -left-[1.72rem] top-4 h-3 w-3 rounded-full border-2 border-ui bg-danger" aria-hidden="true" />
          {item.text}
          {item.note && <span className="mt-1 block text-xs text-subtle">{item.note}</span>}
        </div>
      ))}
    </div>
  );
}

export function ReportCheckDetails({ check, report }: { check: CheckResult; report: ResumeReport }) {
  if (check.id === "ats_parse_rate") return <ParseRate check={check} report={report} />;
  if (check.id === "writing_hygiene") return <SpellingChips check={check} />;
  if (check.id === "essential_sections" || check.id === "contact_info") return <Checklist check={check} />;
  if (check.id === "peer_benchmark") return <SkillMatrix check={check} />;
  if (check.id === "employment_gaps" || check.id === "career_progression") return <Timeline check={check} />;
  if (check.id === "template_design") {
    return <><EvidenceRows evidence={check.evidence} status={check.status} /><ReportResumePreview snapshot={report.resumeSnapshot} /></>;
  }
  if (check.items?.length) return <CheckItems items={check.items} />;
  return <EvidenceRows evidence={check.evidence} status={check.status} />;
}
