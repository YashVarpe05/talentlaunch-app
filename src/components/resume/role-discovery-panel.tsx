"use client";

import { useMemo, useState } from "react";
import { BriefcaseBusiness, CheckCircle2, CircleAlert, FileSearch, Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Select } from "@/components/ui/form";
import { builderJobFitLabel, describeBuilderJobFit, type BuilderJobTarget } from "@/lib/role-discovery-contract";
import type { JobMatchIntelligence } from "@/lib/resume-job-intelligence";

export function RoleDiscoveryPanel({
  targets,
  activeTargetId,
  liveMatch,
  onUse,
  onClear,
}: {
  targets: BuilderJobTarget[];
  activeTargetId: string | null;
  liveMatch: JobMatchIntelligence | null;
  onUse: (target: BuilderJobTarget) => void;
  onClear: () => void;
}) {
  const [selectedId, setSelectedId] = useState(activeTargetId ?? targets[0]?.id ?? "");
  const [showDescription, setShowDescription] = useState(false);
  const applications = useMemo(() => targets.filter((target) => target.source === "application"), [targets]);
  const practiceTargets = useMemo(() => targets.filter((target) => target.source === "practice"), [targets]);
  const selected = targets.find((target) => target.id === selectedId) ?? targets[0] ?? null;
  const active = targets.find((target) => target.id === activeTargetId) ?? null;

  if (!selected) return null;
  const fit = activeTargetId === selected.id && liveMatch ? liveMatch : selected.fit;
  const label = builderJobFitLabel(fit.score);
  const gaps = [...fit.missingRequiredSkills, ...fit.missingPreferredSkills];
  const whyFit = activeTargetId === selected.id && liveMatch
    ? describeBuilderJobFit(fit).replace("Resume evidence", "evidence in the current draft")
    : selected.whyFit;

  return (
    <section className="mb-4 border-y border-ui py-4" aria-labelledby="role-discovery-title">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="role-discovery-title" className="flex items-center gap-2 text-sm font-semibold"><Target className="h-4 w-4 text-brand-light" aria-hidden="true" />Role targets</h2>
          <p className="mt-1 text-[10px] leading-4 text-muted">Compare this Resume with saved applications or profile-ranked practice roles.</p>
        </div>
        <span className="shrink-0 rounded border border-ui px-1.5 py-0.5 text-[9px] font-medium text-muted">{practiceTargets.length} suggested</span>
      </div>

      <label className="mt-3 block">
        <span className="sr-only">Select a job description</span>
        <Select value={selected.id} onChange={(event) => setSelectedId(event.target.value)} className="text-xs">
          {applications.length > 0 && <optgroup label="Saved applications">{applications.map((target) => <option key={target.id} value={target.id}>{target.roleTitle} - {target.company} ({target.fit.score}%)</option>)}</optgroup>}
          <optgroup label="Practice targets">{practiceTargets.map((target) => <option key={target.id} value={target.id}>{target.roleTitle} - {target.company} ({target.fit.score}%)</option>)}</optgroup>
        </Select>
      </label>

      <div className="mt-3 rounded-lg border border-ui bg-control p-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold">{selected.roleTitle}</p>
            <p className="mt-0.5 truncate text-[10px] text-muted">{selected.company} | {selected.companyType}</p>
          </div>
          <div className="shrink-0 text-right"><p className="text-lg font-semibold tabular-nums">{fit.score}%</p><p className="text-[9px] text-muted">{label}</p></div>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded bg-surface-raised" role="progressbar" aria-label={`${selected.roleTitle} Resume fit`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={fit.score}>
          <span className="block h-full rounded bg-brand" style={{ width: `${fit.score}%` }} />
        </div>
        <p className="mt-2 text-[10px] leading-4 text-muted">{whyFit}</p>

        {fit.matchedSkills.length > 0 && <div className="mt-3"><p className="flex items-center gap-1 text-[9px] font-semibold uppercase text-success-light"><CheckCircle2 className="h-3 w-3" aria-hidden="true" />Supported</p><p className="mt-1 text-[10px] leading-4 text-muted">{fit.matchedSkills.slice(0, 6).join(", ")}</p></div>}
        {gaps.length > 0 && <div className="mt-2"><p className="flex items-center gap-1 text-[9px] font-semibold uppercase text-warning-light"><CircleAlert className="h-3 w-3" aria-hidden="true" />Evidence gaps</p><p className="mt-1 text-[10px] leading-4 text-muted">{gaps.slice(0, 6).join(", ")}</p></div>}

        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" onClick={() => onUse(selected)} disabled={activeTargetId === selected.id}><BriefcaseBusiness className="h-3.5 w-3.5" />{activeTargetId === selected.id ? "Using this JD" : "Use this JD"}</Button>
          <Button size="sm" variant="ghost" onClick={() => setShowDescription(true)}><FileSearch className="h-3.5 w-3.5" />Read JD</Button>
          {active && <Button size="sm" variant="ghost" onClick={onClear}>Clear</Button>}
        </div>
      </div>

      <p className="mt-2 text-[9px] leading-4 text-subtle">{selected.disclaimer}</p>
      {active && <p role="status" className="mt-2 flex items-start gap-1.5 text-[10px] leading-4 text-brand-light"><CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />Analysis and suggestions are using {active.roleTitle} at {active.company}.</p>}

      <Dialog open={showDescription} onClose={() => setShowDescription(false)} title={selected.roleTitle} description={`${selected.company} | ${fit.score}% Resume evidence fit`} footer={<><Button variant="ghost" onClick={() => setShowDescription(false)}>Close</Button><Button onClick={() => { onUse(selected); setShowDescription(false); }}>Use this JD</Button></>}>
        <div className="max-h-[55vh] overflow-y-auto whitespace-pre-wrap text-sm leading-6 text-muted">{selected.jobDescription}</div>
      </Dialog>
    </section>
  );
}
