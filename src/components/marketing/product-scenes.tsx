import {
  ArrowRight,
  BriefcaseBusiness,
  Check,
  Code2,
  Contact,
  FileCheck2,
  FileText,
  SearchCheck,
  Sparkles,
  Target,
} from "lucide-react";

const navigation = [
  { label: "Career mission", icon: Target, active: true },
  { label: "Resume", icon: FileText, active: false },
  { label: "Applications", icon: BriefcaseBusiness, active: false },
];

const evidence = [
  { label: "Resume", detail: "4 verified claims", icon: FileCheck2 },
  { label: "GitHub", detail: "2 projects found", icon: Code2 },
  { label: "LinkedIn", detail: "Profile aligned", icon: Contact },
];

export function HeroWorkspacePreview() {
  return (
    <div
      className="marketing-product-frame relative mx-auto w-full max-w-[1160px] overflow-hidden rounded-lg border border-ui-strong bg-surface shadow-[0_8px_40px_rgb(0_0_0/0.32)]"
      aria-label="Illustrative TalentLaunch career workspace"
      role="img"
    >
      <div className="flex h-11 items-center justify-between border-b border-ui bg-surface-elevated px-3 sm:px-4">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-brand" aria-hidden="true" />
          <span className="text-[11px] font-medium text-muted">Career workspace</span>
        </div>
        <span className="rounded-md border border-ui bg-control px-2 py-1 text-[10px] text-subtle">
          Sample profile
        </span>
      </div>

      <div className="grid h-[310px] min-w-0 sm:h-[360px] lg:grid-cols-[170px_minmax(0,1fr)_230px]">
        <aside className="hidden border-r border-ui bg-surface-elevated/65 p-3 lg:block" aria-hidden="true">
          <p className="px-2 pb-2 text-[10px] font-medium text-subtle">Workspace</p>
          <div className="space-y-1">
            {navigation.map((item) => (
              <div
                key={item.label}
                className={`flex h-9 items-center gap-2 rounded-md px-2 text-[11px] ${
                  item.active ? "bg-surface-raised text-foreground" : "text-subtle"
                }`}
              >
                <item.icon className="h-3.5 w-3.5" aria-hidden="true" />
                {item.label}
              </div>
            ))}
          </div>
          <div className="mt-5 border-t border-ui pt-4">
            <p className="px-2 text-[10px] text-subtle">Application</p>
            <p className="mt-1 truncate px-2 text-[11px] font-medium text-muted">Northstar / Product Engineer</p>
          </div>
        </aside>

        <div className="min-w-0 p-4 sm:p-5 lg:p-6" aria-hidden="true">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[10px] font-medium text-brand-light">Application readiness</p>
              <p className="mt-1 text-lg font-semibold text-foreground sm:text-xl">Product Engineer at Northstar</p>
              <p className="mt-1 text-[11px] text-subtle">Your highest-impact improvement is ready to review.</p>
            </div>
            <div className="text-right">
              <p className="text-3xl font-semibold tabular-nums text-foreground">91</p>
              <p className="text-[10px] text-success-light">Ready to apply</p>
            </div>
          </div>

          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-surface-raised">
            <span className="marketing-progress block h-full w-full origin-left rounded-full bg-brand" style={{ transform: "scaleX(.91)" }} />
          </div>

          <div className="mt-5 border-y border-ui">
            <div className="flex items-start gap-3 py-3">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-brand/12 text-brand-light">
                <Sparkles className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-medium text-foreground">Show the impact of your API work</p>
                  <span className="text-[10px] font-medium text-success-light">Estimated +4 job fit</span>
                </div>
                <p className="mt-1 text-[10px] leading-4 text-subtle">
                  The role asks for scalable APIs. Your project proves the work, but the outcome is hidden.
                </p>
              </div>
            </div>
            <div className="grid gap-px bg-ui sm:grid-cols-2">
              <div className="min-w-0 bg-surface-elevated p-3">
                <p className="text-[9px] font-medium text-subtle">Before</p>
                <p className="mt-1 text-[10px] leading-4 text-muted">Built REST APIs for the order service.</p>
              </div>
              <div className="min-w-0 bg-surface-elevated p-3">
                <p className="text-[9px] font-medium text-brand-light">Proposed</p>
                <p className="mt-1 text-[10px] leading-4 text-foreground">Reduced order lookup latency by 32% through API caching.</p>
              </div>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[10px] text-muted">
              <Check className="h-3.5 w-3.5 text-success-light" />
              Evidence found in Project Atlas
            </div>
            <span className="rounded-md bg-brand px-3 py-1.5 text-[10px] font-medium text-white">Review change</span>
          </div>
        </div>

        <aside className="hidden border-l border-ui bg-surface-elevated/65 p-4 lg:block" aria-hidden="true">
          <p className="text-[10px] font-medium text-muted">Evidence coverage</p>
          <div className="mt-3 divide-y divide-ui border-y border-ui">
            {evidence.map((item) => (
              <div key={item.label} className="flex items-center gap-2 py-3">
                <item.icon className="h-3.5 w-3.5 text-brand-light" />
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-foreground">{item.label}</p>
                  <p className="text-[9px] text-subtle">{item.detail}</p>
                </div>
                <Check className="ml-auto h-3 w-3 text-success-light" />
              </div>
            ))}
          </div>
          <div className="mt-4 rounded-md border border-success/25 bg-success/[0.06] p-3">
            <p className="text-[10px] font-medium text-success-light">Review complete</p>
            <p className="mt-1 text-[9px] leading-4 text-muted">Every change remains yours to accept, edit, or reject.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}

export function ResumeIntelligencePreview() {
  const checks = [
    ["ATS compatibility", "92", "Strong"],
    ["Keyword coverage", "86", "3 gaps"],
    ["Impact evidence", "78", "Needs work"],
  ];

  return (
    <div className="overflow-hidden rounded-lg border border-ui-strong bg-surface shadow-[0_8px_30px_rgb(0_0_0/0.24)]" aria-hidden="true">
      <div className="flex items-center justify-between border-b border-ui bg-surface-elevated px-4 py-3">
        <div className="flex items-center gap-2 text-xs font-medium text-foreground">
          <SearchCheck className="h-4 w-4 text-brand-light" />
          Resume intelligence report
        </div>
        <span className="text-[10px] text-subtle">Example report</span>
      </div>
      <div className="grid sm:grid-cols-[180px_minmax(0,1fr)]">
        <div className="border-b border-ui p-5 sm:border-b-0 sm:border-r">
          <p className="text-[10px] font-medium text-muted">Resume quality</p>
          <div className="mt-2 flex items-end gap-2">
            <span className="text-5xl font-semibold tabular-nums text-foreground">86</span>
            <span className="pb-1 text-xs text-subtle">/100</span>
          </div>
          <p className="mt-3 text-[10px] leading-4 text-muted">Strong foundation. Two evidence gaps have the highest return on effort.</p>
        </div>
        <div className="min-w-0 divide-y divide-ui">
          {checks.map(([label, value, status]) => (
            <div key={label} className="grid grid-cols-[minmax(0,1fr)_42px_72px] items-center gap-2 px-4 py-3">
              <span className="truncate text-[11px] text-muted">{label}</span>
              <span className="text-right text-xs font-semibold tabular-nums text-foreground">{value}</span>
              <span className="text-right text-[9px] text-subtle">{status}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="border-t border-ui bg-surface-elevated px-4 py-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-medium text-warning-light">Highest-priority improvement</p>
            <p className="mt-1 text-xs font-medium text-foreground">Add measurable outcomes to two experience bullets</p>
            <p className="mt-1 text-[10px] text-subtle">Evidence exists in your project history. Preview wording before applying it.</p>
          </div>
          <span className="rounded-md border border-ui-strong bg-control px-3 py-1.5 text-[10px] font-medium text-foreground">Open review</span>
        </div>
      </div>
    </div>
  );
}

export function AiWorkflowPreview() {
  const steps = [
    { label: "Read", detail: "Resume and job", icon: FileText },
    { label: "Compare", detail: "Requirements and evidence", icon: SearchCheck },
    { label: "Propose", detail: "Grounded improvements", icon: Sparkles },
    { label: "Review", detail: "You decide", icon: FileCheck2 },
  ];

  return (
    <div className="flex flex-col gap-3 md:flex-row md:items-stretch" aria-label="TalentLaunch AI review workflow">
      {steps.map((step, index) => (
        <div key={step.label} className="contents">
          <div
            className="flex min-w-0 flex-1 items-center gap-3 rounded-lg border border-ui bg-surface p-4"
            data-marketing-reveal
            data-marketing-delay={String(index)}
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-brand/12 text-brand-light">
              <step.icon className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-medium text-foreground">{step.label}</p>
              <p className="mt-0.5 text-xs text-subtle">{step.detail}</p>
            </div>
          </div>
          {index < steps.length - 1 && (
            <ArrowRight className="mx-auto h-4 w-4 shrink-0 rotate-90 self-center text-subtle md:rotate-0" aria-hidden="true" />
          )}
        </div>
      ))}
    </div>
  );
}
