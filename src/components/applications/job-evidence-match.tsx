import { Boxes, ChevronDown, CircleDashed, Code2, Contact, FileText, Globe2, Eye, EyeOff } from "lucide-react";
import type {
  JobEvidenceStrength,
  JobMatchIntelligence,
  JobRequirementMatch,
} from "@/lib/resume-job-intelligence";
import { Progress } from "@/components/ui/feedback";
import type { ProfileSource } from "@/lib/profile-sync";

const readinessLabels: Array<[keyof JobMatchIntelligence["readiness"], string]> = [
  ["match", "Resume match"],
  ["technicalSkills", "Technical skills"],
  ["experience", "Experience"],
  ["projects", "Project proof"],
  ["evidence", "Evidence strength"],
  ["recruiterClarity", "Recruiter clarity"],
  ["ats", "ATS"],
];

const statusStyles: Record<JobEvidenceStrength, string> = {
  strong: "border-success/30 bg-success/10 text-success-light",
  supported: "border-info/30 bg-info/10 text-info-light",
  weak: "border-warning/30 bg-warning/10 text-warning-light",
  missing: "border-danger/30 bg-danger/10 text-danger-light",
};

const priorityStyles: Record<JobRequirementMatch["priority"], string> = {
  required: "border-danger/25 bg-danger/8 text-danger-light",
  preferred: "border-warning/25 bg-warning/8 text-warning-light",
  optional: "border-ui bg-surface-raised text-muted",
};

const evidenceSources = [
  ["resume", "Resume", FileText],
  ["github", "GitHub", Code2],
  ["project_library", "Projects", Boxes],
  ["portfolio", "Portfolio", Globe2],
  ["linkedin", "LinkedIn", Contact],
] as const satisfies ReadonlyArray<readonly [ProfileSource, string, typeof FileText]>;

export function JobEvidenceMatch({ jobMatch }: { jobMatch: JobMatchIntelligence }) {
  const requirements = [...jobMatch.requirements]
    .sort((left, right) => requirementRank(left) - requirementRank(right) || right.potentialScoreImpact - left.potentialScoreImpact)
    .slice(0, 16);
  const keywordGroups = [
    ["Covered", jobMatch.keywordCoverage.covered, "text-success-light"],
    ["Weak", jobMatch.keywordCoverage.weak, "text-warning-light"],
    ["Hidden", jobMatch.keywordCoverage.hidden, "text-info-light"],
    ["Missing", jobMatch.keywordCoverage.missing, "text-danger-light"],
  ] as const;
  const coveredRequirements = jobMatch.requirements.filter((requirement) => requirement.evidence.length > 0).length;
  const sourceCoverage = evidenceSources.map(([source, label, Icon]) => ({
    source,
    label,
    Icon,
    count: jobMatch.requirements.filter((requirement) => requirement.evidence.some((item) => item.source === source)).length,
  }));

  return (
    <section className="mt-7 border-y border-ui py-6" aria-labelledby="job-evidence-heading" data-testid="job-evidence-match">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-brand-light">Evidence-backed job fit</p>
          <h4 id="job-evidence-heading" className="mt-1.5 text-lg font-semibold leading-7">Career readiness for this role</h4>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
            Resume match stays ATS-safe. Connected evidence can verify a claim, but it is marked hidden until the Resume shows it.
          </p>
        </div>
        <div className="w-full border-t border-ui pt-4 lg:min-w-72 lg:max-w-80 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
          <div className="flex items-end justify-between gap-4">
            <div><p className="text-[10px] font-medium uppercase tracking-wider text-subtle">Current match</p><p className="mt-1 text-3xl font-semibold tabular-nums">{jobMatch.improvement.currentScore}%</p></div>
            <div className="text-right"><p className="text-[10px] font-medium uppercase tracking-wider text-subtle">Potential</p><p className="mt-1 text-3xl font-semibold tabular-nums text-success-light">{jobMatch.improvement.potentialScore}%</p></div>
          </div>
          <div className="relative mt-2 h-2 overflow-hidden rounded-full bg-surface-raised" role="progressbar" aria-label="Current and potential job match" aria-valuemin={0} aria-valuemax={100} aria-valuenow={jobMatch.improvement.currentScore} aria-valuetext={`Current match ${jobMatch.improvement.currentScore}%, potential ${jobMatch.improvement.potentialScore}%`}>
            <span className="absolute inset-0 origin-left rounded-full bg-success/30" style={{ transform: `scaleX(${jobMatch.improvement.potentialScore / 100})` }} aria-hidden="true" />
            <span className="absolute inset-0 origin-left rounded-full bg-brand transition-transform duration-500 ease-out motion-reduce:transition-none" style={{ transform: `scaleX(${jobMatch.improvement.currentScore / 100})` }} aria-hidden="true" />
          </div>
          <p className="mt-2 flex items-center justify-between gap-3 text-[10px] leading-4 text-subtle"><span>{jobMatch.confidence} confidence</span><span className="font-medium text-success-light">+{jobMatch.improvement.potentialGain} possible</span></p>
        </div>
      </div>

      <div className="mt-6 grid gap-x-6 gap-y-5 border-y border-ui py-5 sm:grid-cols-2 xl:grid-cols-4">
        {readinessLabels.map(([key, label]) => (
          <div key={key}>
            <div className="flex items-center justify-between gap-3 text-[11px]">
              <span className="text-muted">{label}</span>
              <span className="font-semibold tabular-nums">{jobMatch.readiness[key]}%</span>
            </div>
            <Progress value={jobMatch.readiness[key]} className="mt-2" />
          </div>
        ))}
      </div>

      <div className="mt-6" aria-labelledby="job-evidence-sources">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div><p id="job-evidence-sources" className="text-xs font-medium">Cross-platform evidence</p><p className="mt-1 text-[11px] leading-4 text-subtle">Proof used to evaluate this role. Connected proof stays hidden until it is visible in the Resume.</p></div>
          <p className="text-[10px] text-muted"><span className="font-semibold text-foreground">{coveredRequirements}</span> of {jobMatch.requirements.length} requirements have supporting evidence</p>
        </div>
        <div className="mt-4 grid grid-cols-2 divide-x divide-y divide-ui overflow-hidden rounded-lg border border-ui sm:grid-cols-5 sm:divide-y-0">
          {sourceCoverage.map(({ source, label, Icon, count }) => (
            <div key={source} className="min-w-0 bg-surface-elevated/30 px-3 py-3.5">
              <div className="flex items-center gap-2"><Icon className={`h-3.5 w-3.5 ${count ? "text-success-light" : "text-subtle"}`} aria-hidden="true" /><span className="text-[11px] font-medium">{label}</span></div>
              <p className={`mt-1 pl-5 text-[10px] ${count ? "text-muted" : "text-subtle"}`}>{count ? `${count} ${count === 1 ? "signal" : "signals"} used` : "No signal used"}</p>
            </div>
          ))}
        </div>
      </div>

      {jobMatch.roleFocus.length > 0 && (
        <div className="mt-5 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[10px] font-medium uppercase tracking-wider text-subtle">Role focus</span>
          {jobMatch.roleFocus.map((item) => <span key={item} className="rounded border border-ui px-2 py-1 text-[10px] text-muted">{item}</span>)}
        </div>
      )}

      <div className="mt-7 grid gap-6 lg:grid-cols-[minmax(240px,0.72fr)_minmax(0,1.7fr)] lg:items-start">
        <div className="min-w-0">
          <p className="text-sm font-medium">Keyword visibility</p>
          <p className="mt-1 text-xs leading-5 text-subtle">Where the role&apos;s skill signals currently appear.</p>
          <div className="mt-3 divide-y divide-ui border-y border-ui">
            {keywordGroups.map(([label, values, tone]) => (
              <details key={label} className="group py-2.5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-md px-1 py-1 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60">
                  <span className={`font-medium ${tone}`}>{label}</span>
                  <span className="rounded-md bg-surface-raised px-2 py-0.5 tabular-nums text-subtle">{values.length}</span>
                </summary>
                <p className="mt-2 text-[11px] leading-5 text-muted">{values.join(", ") || `No ${label.toLowerCase()} keywords.`}</p>
              </details>
            ))}
          </div>
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div><p className="text-sm font-medium">Role requirements vs your evidence</p><p className="mt-1 text-xs leading-5 text-subtle">Required signals appear first. Open any row to inspect the proof and safest next action.</p></div>
            <span className="text-[10px] font-medium uppercase tracking-wider text-subtle">Role asks / You prove</span>
          </div>
          <div className="mt-3 divide-y divide-ui border-y border-ui">
            {requirements.map((requirement) => <RequirementRow key={requirement.id} requirement={requirement} />)}
            {requirements.length === 0 && <p className="py-4 text-xs text-subtle">No structured requirements were detected in this job description.</p>}
          </div>
        </div>
      </div>

      {jobMatch.improvement.actions.length > 0 && (
        <div className="mt-7 border-l-2 border-brand/50 bg-brand/5 px-4 py-3">
          <p className="text-sm font-medium">Highest-value next steps</p>
          <ol className="mt-2 space-y-2 text-xs leading-5 text-muted">
            {jobMatch.improvement.actions.map((action, index) => <li key={action}><span className="mr-2 text-brand-light">{index + 1}.</span>{action}</li>)}
          </ol>
        </div>
      )}
    </section>
  );
}

function RequirementRow({ requirement }: { requirement: JobRequirementMatch }) {
  const Icon = requirement.visibility === "visible" ? Eye : requirement.visibility === "hidden" ? EyeOff : CircleDashed;
  return (
    <details className="group" data-testid="job-requirement-row">
      <summary className="grid cursor-pointer list-none gap-3 rounded-md px-1 py-3.5 transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <span className="flex min-w-0 items-start gap-2.5">
          <Icon className="mt-0.5 h-4 w-4 shrink-0 text-subtle" aria-hidden="true" />
          <span className="min-w-0">
            <span className="block text-sm font-medium leading-5">{requirement.requirement}</span>
            <span className="mt-1 flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] uppercase tracking-wider text-subtle">{requirement.kind}</span>
              <span className={`rounded-md border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${priorityStyles[requirement.priority]}`}>{requirement.priority}</span>
            </span>
          </span>
        </span>
        <span className="flex flex-wrap items-center gap-2 pl-6 sm:flex-nowrap sm:pl-0">
          <span className={`rounded-md border px-2 py-1 text-[10px] font-medium ${statusStyles[requirement.status]}`}>{statusLabel(requirement)}</span>
          <span className="w-10 text-right text-[10px] tabular-nums text-subtle">{requirement.confidence}%</span>
          {requirement.potentialScoreImpact > 0 && <span className="text-[10px] font-medium tabular-nums text-success-light">+{requirement.potentialScoreImpact}</span>}
          <ChevronDown className="h-4 w-4 text-subtle transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
        </span>
      </summary>
      <div className="mb-3 ml-6 grid gap-4 border-l-2 border-ui bg-surface-elevated/25 px-4 py-4 text-xs leading-5 sm:grid-cols-2">
        <div>
          <p className="font-medium text-foreground">Why this result</p>
          <p className="mt-1 text-muted">{requirement.why}</p>
        </div>
        <div>
          <p className="font-medium text-foreground">Evidence</p>
          {requirement.evidence.length ? (
            <ul className="mt-1 space-y-1 text-muted">
              {requirement.evidence.slice(0, 4).map((item) => <li key={`${item.source}:${item.label}:${item.detail}`}><span className="text-foreground">{item.label}:</span> {item.detail}</li>)}
            </ul>
          ) : <p className="mt-1 text-muted">No Resume or connected-source evidence found.</p>}
        </div>
        {requirement.nextAction && (
          <div className="sm:col-span-2">
            <p className="font-medium text-foreground">Next honest action</p>
            <p className="mt-1 text-muted">{requirement.nextAction}</p>
          </div>
        )}
      </div>
    </details>
  );
}

function requirementRank(requirement: JobRequirementMatch): number {
  const status = { missing: 0, weak: 1, supported: 2, strong: 3 }[requirement.status];
  const priority = { required: 0, preferred: 1, optional: 2 }[requirement.priority];
  return priority * 10 + status;
}

function statusLabel(requirement: JobRequirementMatch): string {
  if (requirement.visibility === "hidden") return "Hidden proof";
  if (requirement.status === "missing") return "Needs evidence";
  if (requirement.status === "weak") return "Weak evidence";
  if (requirement.status === "strong") return "Strong evidence";
  return "Supported";
}
