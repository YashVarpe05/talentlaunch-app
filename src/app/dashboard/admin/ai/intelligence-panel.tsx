import { AlertTriangle, Check, FlaskConical, History, Lightbulb, Save } from "lucide-react";
import type { AiIntelligenceDashboard } from "@/lib/ai-intelligence";
import {
  activatePromptVersionAction,
  finishPromptExperimentAction,
  savePromptExperimentAction,
  savePromptVersionAction,
  updateIntelligenceStatusAction,
} from "./actions";

export function AiIntelligencePanel({ dashboard }: { dashboard: AiIntelligenceDashboard }) {
  if (!dashboard.ready) {
    return (
      <section className="rounded-lg border border-amber-400/25 bg-amber-400/[0.07] p-4 text-sm text-amber-100">
        <h3 className="font-medium">AI intelligence database resources are not ready.</h3>
        <p className="mt-1 text-amber-100/70">{dashboard.error}</p>
      </section>
    );
  }
  return (
    <div className="space-y-8">
      <section aria-labelledby="prompt-performance-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 id="prompt-performance-heading" className="font-semibold">Prompt performance</h3>
            <p className="mt-1 text-xs text-foreground/45">Versioned tasks, contract quality, cost, latency, and review outcomes. No prompt is promoted automatically.</p>
          </div>
          <span className="text-xs text-foreground/45">{dashboard.feedback.total.toLocaleString()} feedback events · {rate(dashboard.feedback.acceptanceRate)} accepted</span>
        </div>
        <div className="mt-4 overflow-x-auto rounded-lg border border-white/10">
          <table className="w-full min-w-[1100px] text-left text-xs">
            <thead className="border-b border-white/10 bg-white/[0.03] text-foreground/45">
              <tr><th className="px-3 py-2">Prompt</th><th className="px-3 py-2">Version</th><th className="px-3 py-2">Attempts</th><th className="px-3 py-2">Success</th><th className="px-3 py-2">Schema</th><th className="px-3 py-2">Acceptance</th><th className="px-3 py-2">Quality</th><th className="px-3 py-2">Latency</th><th className="px-3 py-2">Tokens</th><th className="px-3 py-2">Cost</th></tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {dashboard.prompts.map((prompt) => (
                <tr key={prompt.promptId}>
                  <td className="px-3 py-3"><p className="font-medium text-foreground/85">{prompt.promptId}</p><p className="mt-0.5 text-[11px] text-foreground/40">{prompt.module} · {prompt.expectedOutputSchema}</p></td>
                  <td className="px-3 py-3">v{prompt.activeVersion}</td>
                  <td className="px-3 py-3">{prompt.attempts}</td>
                  <td className="px-3 py-3">{prompt.attempts ? `${Math.round(prompt.successes / prompt.attempts * 100)}%` : "-"}</td>
                  <td className="px-3 py-3">{rate(prompt.schemaComplianceRate)}</td>
                  <td className="px-3 py-3">{rate(prompt.acceptanceRate)}</td>
                  <td className="px-3 py-3">{score(prompt.qualityScore)}</td>
                  <td className="px-3 py-3">{prompt.latencyMs == null ? "-" : `${Math.round(prompt.latencyMs)} ms`}</td>
                  <td className="px-3 py-3">{prompt.tokens.toLocaleString()}</td>
                  <td className="px-3 py-3">${prompt.cost.toFixed(4)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid gap-5 xl:grid-cols-2" aria-label="Prompt controls">
        <details className="rounded-lg border border-white/10 bg-white/[0.02] p-4">
          <summary className="cursor-pointer text-sm font-medium">Create immutable prompt version</summary>
          <form action={savePromptVersionAction} className="mt-4 space-y-3">
            <select name="promptId" className="field w-full" required>{dashboard.prompts.map((prompt) => <option key={prompt.promptId} value={prompt.promptId}>{prompt.promptId} · active v{prompt.activeVersion}</option>)}</select>
            <textarea name="systemTask" rows={7} maxLength={12000} className="field w-full resize-y" placeholder="System task without the shared safety prefix" required />
            <input name="changeNote" maxLength={1000} className="field w-full" placeholder="Why this version is needed" required />
            <button className="inline-flex h-9 items-center gap-2 rounded-lg bg-brand px-3 text-xs font-medium text-white"><Save className="h-3.5 w-3.5" /> Save version</button>
          </form>
        </details>
        <details className="rounded-lg border border-white/10 bg-white/[0.02] p-4">
          <summary className="cursor-pointer text-sm font-medium">Start controlled prompt experiment</summary>
          <form action={savePromptExperimentAction} className="mt-4 grid gap-3 sm:grid-cols-2">
            <select name="promptId" className="field sm:col-span-2" required>{dashboard.prompts.filter((prompt) => prompt.versions.length >= 2).map((prompt) => <option key={prompt.promptId} value={prompt.promptId}>{prompt.promptId}</option>)}</select>
            <input name="name" maxLength={160} className="field sm:col-span-2" placeholder="Experiment name" required />
            <input name="controlVersion" type="number" min={1} className="field" placeholder="Control version" required />
            <input name="challengerVersion" type="number" min={1} className="field" placeholder="Challenger version" required />
            <label className="sm:col-span-2 text-[11px] text-foreground/45">Challenger traffic %<input name="challengerAllocation" type="number" min={1} max={99} defaultValue={20} className="field mt-1 w-full" required /></label>
            <button className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-brand px-3 text-xs font-medium text-white sm:col-span-2"><FlaskConical className="h-3.5 w-3.5" /> Start experiment</button>
          </form>
          {!dashboard.prompts.some((prompt) => prompt.versions.length >= 2) && <p className="mt-3 text-xs text-foreground/40">Create a second version before starting an experiment.</p>}
        </details>
      </section>

      <section aria-labelledby="prompt-history-heading">
        <div className="flex items-center gap-2"><History className="h-4 w-4 text-sky-300" /><h3 id="prompt-history-heading" className="font-semibold">Version history</h3></div>
        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          {dashboard.prompts.filter((prompt) => prompt.versions.length).map((prompt) => (
            <div key={prompt.promptId} className="rounded-lg border border-white/10 p-4">
              <p className="text-sm font-medium">{prompt.promptId}</p>
              <div className="mt-3 space-y-2">
                {prompt.versions.slice(0, 5).map((version) => (
                  <div key={version.id} className="flex items-center justify-between gap-3 border-t border-white/10 pt-2 text-xs">
                    <div><span className={version.active ? "text-emerald-300" : "text-foreground/70"}>v{version.version}{version.active ? " active" : ""}</span><p className="mt-0.5 text-[11px] text-foreground/35">{version.changeNote ?? "No change note"} · {version.performanceAfter.attempts} attempts · {score(version.performanceAfter.qualityScore)} quality</p></div>
                    {!version.active && <form action={activatePromptVersionAction}><input type="hidden" name="promptId" value={prompt.promptId} /><input type="hidden" name="version" value={version.version} /><button className="rounded-lg border border-white/10 px-2.5 py-1.5 text-foreground/60 hover:bg-white/5">Activate</button></form>}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      <MetricComparison title="Model performance" rows={dashboard.models} />
      <MetricComparison title="Agent performance" rows={dashboard.agents} />

      <section aria-labelledby="experiments-heading">
        <h3 id="experiments-heading" className="font-semibold">Experiment results</h3>
        <div className="mt-4 overflow-x-auto rounded-lg border border-white/10">
          <table className="w-full min-w-[950px] text-left text-xs"><thead className="border-b border-white/10 bg-white/[0.03] text-foreground/45"><tr><th className="px-3 py-2">Experiment</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Allocation</th><th className="px-3 py-2">Control</th><th className="px-3 py-2">Challenger</th><th className="px-3 py-2">Quality delta</th><th className="px-3 py-2">Cost delta</th><th className="px-3 py-2">Decision</th></tr></thead><tbody className="divide-y divide-white/10">{dashboard.experiments.map((experiment) => <tr key={experiment.id}><td className="px-3 py-3"><p>{experiment.name}</p><p className="text-[11px] text-foreground/35">{experiment.promptId}</p></td><td className="px-3 py-3">{experiment.status}</td><td className="px-3 py-3">{experiment.challengerAllocation}% challenger</td><td className="px-3 py-3">v{experiment.controlVersion} · {experiment.control.attempts} attempts</td><td className="px-3 py-3">v{experiment.challengerVersion} · {experiment.challenger.attempts} attempts</td><td className="px-3 py-3">{delta(experiment.control.qualityScore, experiment.challenger.qualityScore)}</td><td className="px-3 py-3">{moneyDelta(experiment.control, experiment.challenger)}</td><td className="px-3 py-3">{experiment.status === "active" ? <form action={finishPromptExperimentAction} className="flex gap-1"><input type="hidden" name="experimentId" value={experiment.id} /><button name="decision" value="complete" className="rounded border border-white/10 px-2 py-1">Complete</button><button name="decision" value="rollback" className="rounded border border-amber-400/20 px-2 py-1 text-amber-200">Rollback</button></form> : "-"}</td></tr>)}</tbody></table>
        </div>
      </section>

      <section className="grid gap-5 xl:grid-cols-2" aria-label="AI operations">
        <div>
          <div className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-300" /><h3 className="font-semibold">Open alerts</h3></div>
          <div className="mt-3 space-y-2">{dashboard.alerts.map((alert) => <div key={alert.id} className="rounded-lg border border-white/10 p-3"><div className="flex items-start justify-between gap-3"><div><p className="text-xs font-medium">{alert.alertType.replaceAll("_", " ")} · {alert.severity}</p><p className="mt-1 text-xs text-foreground/50">{alert.message}</p></div><form action={updateIntelligenceStatusAction}><input type="hidden" name="kind" value="alert" /><input type="hidden" name="id" value={alert.id} /><input type="hidden" name="status" value="resolved" /><button title="Resolve alert" className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 hover:bg-white/5"><Check className="h-3.5 w-3.5" /></button></form></div></div>)}{!dashboard.alerts.length && <p className="text-xs text-foreground/40">No active alerts in this window.</p>}</div>
        </div>
        <div>
          <div className="flex items-center gap-2"><Lightbulb className="h-4 w-4 text-emerald-300" /><h3 className="font-semibold">Optimization recommendations</h3></div>
          <p className="mt-1 text-xs text-foreground/40">Recommendations are deterministic and never change routing automatically.</p>
          <div className="mt-3 space-y-2">{dashboard.recommendations.map((item) => <div key={item.id} className="rounded-lg border border-white/10 p-3"><p className="text-xs font-medium">{item.title}</p><p className="mt-1 text-xs text-foreground/50">{item.rationale}</p><p className="mt-1 text-[11px] text-emerald-200/60">{item.expectedImpact}</p><form action={updateIntelligenceStatusAction} className="mt-2 flex gap-2"><input type="hidden" name="kind" value="recommendation" /><input type="hidden" name="id" value={item.id} /><button name="status" value="accepted" className="rounded-lg border border-emerald-400/20 px-2 py-1 text-[11px] text-emerald-200">Accept</button><button name="status" value="dismissed" className="rounded-lg border border-white/10 px-2 py-1 text-[11px] text-foreground/50">Dismiss</button></form></div>)}{!dashboard.recommendations.length && <p className="text-xs text-foreground/40">No optimization recommendations in this window.</p>}</div>
        </div>
      </section>
    </div>
  );
}

function MetricComparison({ title, rows }: { title: string; rows: AiIntelligenceDashboard["models"] }) {
  return <section><h3 className="font-semibold">{title}</h3><div className="mt-4 overflow-x-auto rounded-lg border border-white/10"><table className="w-full min-w-[760px] text-left text-xs"><thead className="border-b border-white/10 bg-white/[0.03] text-foreground/45"><tr><th className="px-3 py-2">Name</th><th className="px-3 py-2">Attempts</th><th className="px-3 py-2">Success</th><th className="px-3 py-2">Quality</th><th className="px-3 py-2">Latency</th><th className="px-3 py-2">Retries</th><th className="px-3 py-2">Fallbacks</th><th className="px-3 py-2">Cost</th></tr></thead><tbody className="divide-y divide-white/10">{rows.map((row) => <tr key={row.key}><td className="px-3 py-3 font-medium">{row.key}</td><td className="px-3 py-3">{row.attempts}</td><td className="px-3 py-3">{row.attempts ? `${Math.round(row.successes / row.attempts * 100)}%` : "-"}</td><td className="px-3 py-3">{score(row.qualityScore)}</td><td className="px-3 py-3">{row.latencyMs == null ? "-" : `${Math.round(row.latencyMs)} ms`}</td><td className="px-3 py-3">{row.retries}</td><td className="px-3 py-3">{row.fallbacks}</td><td className="px-3 py-3">${row.cost.toFixed(4)}</td></tr>)}</tbody></table></div></section>;
}

function rate(value: number | null): string { return value == null ? "-" : `${value}%`; }
function score(value: number | null): string { return value == null ? "-" : `${Math.round(value)}/100`; }
function delta(control: number | null, challenger: number | null): string { return control == null || challenger == null ? "-" : `${challenger - control >= 0 ? "+" : ""}${Math.round((challenger - control) * 100) / 100}`; }
function moneyDelta(control: AiIntelligenceDashboard["models"][number], challenger: AiIntelligenceDashboard["models"][number]): string { const left = control.attempts ? control.cost / control.attempts : null; const right = challenger.attempts ? challenger.cost / challenger.attempts : null; return left == null || right == null ? "-" : `${right - left >= 0 ? "+" : ""}$${(right - left).toFixed(4)}`; }
