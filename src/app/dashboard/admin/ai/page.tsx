import {
  Activity,
  BrainCircuit,
  CircleDollarSign,
  FlaskConical,
  Gauge,
  KeyRound,
  Plus,
  Route,
  Save,
  Trash2,
} from "lucide-react";
import { ConfirmSubmitButton } from "@/components/admin/confirm-submit-button";
import { getCurrentAdmin } from "@/lib/admin";
import {
  getAiAdminDashboard,
  type AiModelAdminView,
  type AiProviderAdminView,
} from "@/lib/admin-ai";
import {
  addProviderKeyAction,
  deleteModelAction,
  deleteProviderKeyAction,
  saveModelAction,
  saveProviderAction,
  saveRouteAction,
  testProviderAction,
  updateProviderKeyAction,
} from "./actions";

const ADAPTERS = ["openai_responses", "openai_compatible", "anthropic", "gemini", "custom"];
const AGENTS = ["resume", "github", "linkedin", "job_description", "career", "template", "project"];
const MODES = ["auto", "manual", "priority", "cost", "performance", "latency", "fallback"];

export default async function AdminAiPage({
  searchParams,
}: {
  searchParams: Promise<{ updated?: string; error?: string }>;
}) {
  const admin = await getCurrentAdmin();
  if (!admin) return null;
  const [dashboard, params] = await Promise.all([getAiAdminDashboard(), searchParams]);
  const successRate = dashboard.metrics.attempts
    ? Math.round((dashboard.metrics.successes / dashboard.metrics.attempts) * 100)
    : 0;

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <BrainCircuit className="h-5 w-5 text-sky-300" aria-hidden="true" />
            <h2 className="text-xl font-semibold">AI Integrations</h2>
          </div>
          <p className="mt-1 text-sm text-foreground/50">
            Provider routing, encrypted credentials, model health, and request observability.
          </p>
        </div>
        <span className="rounded-full border border-white/10 px-3 py-1 text-xs text-foreground/55">
          24 hour window
        </span>
      </header>

      {(params.updated || params.error) && (
        <p className={`rounded-lg border px-4 py-2 text-sm ${params.error ? "border-rose-500/30 bg-rose-500/10 text-rose-200" : "border-emerald-400/25 bg-emerald-400/[0.07] text-emerald-200"}`}>
          {params.error ?? params.updated}
        </p>
      )}

      {!dashboard.ready && (
        <div className="rounded-lg border border-amber-400/25 bg-amber-400/[0.07] p-4 text-sm text-amber-100">
          <p className="font-medium">AI database resources are not ready.</p>
          <p className="mt-1 text-amber-100/70">
            {dashboard.error} Apply <code>20260709204154_ai_orchestration.sql</code> from <code>supabase/migrations</code>.
          </p>
        </div>
      )}

      <section aria-label="AI summary" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        <Metric label="Requests" value={dashboard.metrics.requests.toLocaleString()} icon={<Activity />} />
        <Metric label="Success rate" value={`${successRate}%`} icon={<Gauge />} />
        <Metric label="Fallbacks" value={dashboard.metrics.fallbacks.toLocaleString()} icon={<Route />} />
        <Metric label="Active" value={dashboard.metrics.active.toLocaleString()} icon={<Activity />} />
        <Metric label="Avg. latency" value={dashboard.metrics.averageLatencyMs == null ? "-" : `${dashboard.metrics.averageLatencyMs} ms`} icon={<Gauge />} />
        <Metric label="Est. cost" value={`$${dashboard.metrics.estimatedCost.toFixed(4)}`} icon={<CircleDollarSign />} />
      </section>

      <section id="providers">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h3 className="font-semibold">Providers</h3>
            <p className="mt-1 text-xs text-foreground/45">
              Keys are decrypted only inside server requests. Add a replacement key before disabling an old one.
            </p>
          </div>
          <span className="text-xs text-foreground/40">
            {dashboard.providers.filter((provider) => provider.enabled).length} enabled
          </span>
        </div>

        <details className="mt-4 rounded-lg border border-dashed border-white/15 bg-white/[0.02] p-4">
          <summary className="cursor-pointer text-sm font-medium">Add compatible provider</summary>
          <ProviderForm className="mt-4" />
        </details>

        <div className="mt-4 space-y-3">
          {dashboard.providers.map((provider) => (
            <ProviderPanel key={provider.id} provider={provider} />
          ))}
        </div>
      </section>

      <section id="routing">
        <div className="flex items-center gap-2">
          <Route className="h-4 w-4 text-violet-300" aria-hidden="true" />
          <h3 className="font-semibold">Feature routing</h3>
        </div>
        <div className="mt-4 overflow-x-auto rounded-lg border border-white/10">
          <table className="w-full min-w-[1050px] text-left text-xs">
            <thead className="border-b border-white/10 bg-white/[0.03] text-foreground/45">
              <tr>
                <th className="px-3 py-2 font-medium">Feature</th>
                <th className="px-3 py-2 font-medium">Agent</th>
                <th className="px-3 py-2 font-medium">Mode</th>
                <th className="px-3 py-2 font-medium">Provider:model chain</th>
                <th className="px-3 py-2 font-medium">Attempts</th>
                <th className="px-3 py-2 font-medium">Timeout</th>
                <th className="px-3 py-2 font-medium">Enabled</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {dashboard.routes.map((route) => (
                <tr key={route.feature}>
                  <td colSpan={8} className="p-0">
                    <form action={saveRouteAction} className="grid grid-cols-[1.2fr_1fr_1fr_3fr_.7fr_.8fr_.6fr_auto] items-center gap-2 px-3 py-2">
                      <input name="feature" defaultValue={route.feature} className="field min-w-0" />
                      <Select name="agent" value={route.agent} options={AGENTS} />
                      <Select name="mode" value={route.mode} options={MODES} />
                      <input name="modelChain" defaultValue={route.modelChain.join(", ")} placeholder="gemini:model, openai:model" className="field min-w-0" />
                      <input name="maxAttempts" type="number" min={1} max={20} defaultValue={route.maxAttempts} className="field min-w-0" />
                      <input name="timeoutMs" type="number" min={1000} max={300000} defaultValue={route.timeoutMs ?? ""} placeholder="inherit" className="field min-w-0" />
                      <input name="enabled" type="checkbox" defaultChecked={route.enabled} className="h-4 w-4 accent-sky-400" />
                      <button title="Save route" className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 hover:bg-white/5">
                        <Save className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section id="usage">
        <h3 className="font-semibold">Provider usage</h3>
        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          {dashboard.metrics.providers.map((metric) => {
            const rate = metric.attempts ? Math.round((metric.successes / metric.attempts) * 100) : 0;
            return (
              <div key={metric.provider_slug} className="rounded-lg border border-white/10 bg-white/[0.02] p-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="font-medium">{metric.provider_slug}</p>
                  <span className="text-xs text-foreground/45">{rate}% success</span>
                </div>
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full bg-emerald-400" style={{ width: `${rate}%` }} />
                </div>
                <div className="mt-3 grid grid-cols-4 gap-2 text-xs text-foreground/55">
                  <span>{metric.requests} requests</span>
                  <span>{metric.avg_latency_ms ?? 0} ms</span>
                  <span>{metric.tokens_in + metric.tokens_out} tokens</span>
                  <span>${Number(metric.estimated_cost).toFixed(4)}</span>
                </div>
              </div>
            );
          })}
          {!dashboard.metrics.providers.length && (
            <p className="rounded-lg border border-white/10 p-4 text-sm text-foreground/45">No AI requests in this window.</p>
          )}
        </div>
      </section>

      <section id="requests">
        <h3 className="font-semibold">Recent attempts</h3>
        <div className="mt-4 overflow-x-auto rounded-lg border border-white/10">
          <table className="w-full min-w-[1050px] text-left text-xs">
            <thead className="border-b border-white/10 bg-white/[0.03] text-foreground/45">
              <tr>
                <th className="px-3 py-2 font-medium">Time</th>
                <th className="px-3 py-2 font-medium">Feature / Agent</th>
                <th className="px-3 py-2 font-medium">Provider / Model</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 font-medium">Latency</th>
                <th className="px-3 py-2 font-medium">Tokens</th>
                <th className="px-3 py-2 font-medium">Attempt</th>
                <th className="px-3 py-2 font-medium">User</th>
                <th className="px-3 py-2 font-medium">Error</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {dashboard.recentRequests.map((request) => (
                <tr key={request.id}>
                  <td className="whitespace-nowrap px-3 py-2 text-foreground/50">{formatDate(request.createdAt)}</td>
                  <td className="px-3 py-2"><p>{request.feature}</p><p className="text-foreground/40">{request.agent}</p></td>
                  <td className="px-3 py-2"><p>{request.providerSlug}</p><p className="text-foreground/40">{request.modelName}</p></td>
                  <td className="px-3 py-2"><Status status={request.status} /></td>
                  <td className="px-3 py-2 text-foreground/55">{request.latencyMs == null ? "-" : `${request.latencyMs} ms`}</td>
                  <td className="px-3 py-2 text-foreground/55">{(request.tokensIn ?? 0) + (request.tokensOut ?? 0)}</td>
                  <td className="px-3 py-2 text-foreground/55">{request.attemptNumber}{request.fallbackFrom ? " fallback" : ""}</td>
                  <td className="max-w-36 truncate px-3 py-2 font-mono text-[11px] text-foreground/40">{request.userId ?? "-"}</td>
                  <td className="max-w-48 truncate px-3 py-2 text-rose-200/70">{request.errorCode ?? "-"}</td>
                </tr>
              ))}
              {!dashboard.recentRequests.length && (
                <tr><td colSpan={9} className="px-3 py-8 text-center text-foreground/40">No request metadata recorded yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function ProviderPanel({ provider }: { provider: AiProviderAdminView }) {
  const needsAdapter = provider.metadata.requires_adapter === true;
  const local = provider.metadata.local === true;
  const health = provider.circuitOpen
    ? "circuit open"
    : provider.lastErrorAt && (!provider.lastSuccessAt || provider.lastErrorAt > provider.lastSuccessAt)
      ? "degraded"
      : provider.lastSuccessAt
        ? "healthy"
        : "untested";

  return (
    <details className="rounded-lg border border-white/10 bg-white/[0.02]" open={provider.enabled}>
      <summary className="cursor-pointer list-none px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className={`h-2.5 w-2.5 rounded-full ${provider.enabled ? "bg-emerald-300" : "bg-white/20"}`} />
            <div>
              <p className="font-medium">{provider.name}</p>
              <p className="text-xs text-foreground/40">{provider.slug} · {provider.adapter}</p>
            </div>
          </div>
          <div className="flex items-center gap-4 text-xs text-foreground/45">
            <span>{provider.keys.length || (local ? "Local" : 0)} keys</span>
            <span>{provider.models.length} models</span>
            <Status status={health} />
          </div>
        </div>
      </summary>

      <div className="border-t border-white/10 p-4">
        {needsAdapter && (
          <p className="mb-4 rounded-lg border border-amber-400/20 bg-amber-400/[0.06] px-3 py-2 text-xs text-amber-100/75">
            This provider uses cloud-specific credentials. It is listed for configuration but remains outside runtime routing until its dedicated adapter is installed.
          </p>
        )}
        <ProviderForm provider={provider} />

        <div className="mt-5 grid gap-5 xl:grid-cols-2">
          <div>
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-amber-300" aria-hidden="true" />
              <h4 className="text-sm font-medium">API keys</h4>
            </div>
            <div className="mt-3 space-y-2">
              {provider.keys.map((key) => (
                <div key={key.id} className="flex flex-wrap items-center gap-2 border-b border-white/10 pb-2">
                  <form action={updateProviderKeyAction} className="grid flex-1 grid-cols-[1fr_80px_70px_auto] items-center gap-2">
                    <input type="hidden" name="keyId" value={key.id} />
                    <span className="min-w-0 truncate text-xs">{key.label} <span className="font-mono text-foreground/35">{key.maskedValue}</span></span>
                    <input name="priority" type="number" min={0} max={10000} defaultValue={key.priority} className="field min-w-0" title="Priority" />
                    <label className="flex items-center gap-1 text-[11px] text-foreground/50"><input name="enabled" type="checkbox" defaultChecked={key.enabled} className="accent-sky-400" /> Active</label>
                    <button title="Save key settings" className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 hover:bg-white/5"><Save className="h-4 w-4" /></button>
                  </form>
                  <form action={deleteProviderKeyAction}>
                    <input type="hidden" name="keyId" value={key.id} />
                    <ConfirmSubmitButton message={`Remove ${key.label}?`} className="flex h-9 w-9 items-center justify-center rounded-lg border border-rose-500/20 text-rose-200 hover:bg-rose-500/10">
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </ConfirmSubmitButton>
                  </form>
                </div>
              ))}
              {!provider.keys.length && !local && <p className="text-xs text-foreground/40">No database keys configured.</p>}
            </div>
            {!local && (
              <form action={addProviderKeyAction} className="mt-3 grid grid-cols-[1fr_1.5fr_80px_auto] gap-2">
                <input type="hidden" name="providerId" value={provider.id} />
                <input name="label" placeholder="Key label" className="field min-w-0" required />
                <input name="secret" type="password" placeholder="API key" className="field min-w-0" required autoComplete="new-password" />
                <input name="priority" type="number" min={0} max={10000} defaultValue={100} className="field min-w-0" title="Priority" />
                <button title="Add encrypted API key" className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand text-white hover:bg-brand/90"><Plus className="h-4 w-4" /></button>
              </form>
            )}
          </div>

          <div>
            <h4 className="text-sm font-medium">Models</h4>
            <div className="mt-3 space-y-2">
              {provider.models.map((model) => <ModelForm key={model.id} providerId={provider.id} model={model} />)}
              <details className="border-t border-white/10 pt-2">
                <summary className="cursor-pointer text-xs text-sky-300">Add model</summary>
                <ModelForm providerId={provider.id} />
              </details>
            </div>
          </div>
        </div>
      </div>
    </details>
  );
}

function ProviderForm({ provider, className = "" }: { provider?: AiProviderAdminView; className?: string }) {
  return (
    <form action={saveProviderAction} className={`${className} grid gap-3 lg:grid-cols-4`}>
      <input type="hidden" name="id" value={provider?.id ?? ""} />
      <Field label="Name"><input name="name" defaultValue={provider?.name ?? ""} className="field" required /></Field>
      <Field label="Slug"><input name="slug" defaultValue={provider?.slug ?? ""} className="field" required readOnly={Boolean(provider)} /></Field>
      <Field label="Adapter"><Select name="adapter" value={provider?.adapter ?? "openai_compatible"} options={ADAPTERS} /></Field>
      <Field label="Base URL"><input name="baseUrl" defaultValue={provider?.baseUrl ?? ""} placeholder="https://api.example.com/v1" className="field" /></Field>
      <Field label="Priority"><input name="priority" type="number" min={0} max={10000} defaultValue={provider?.priority ?? 100} className="field" /></Field>
      <Field label="Region"><input name="region" defaultValue={provider?.region ?? ""} className="field" placeholder="optional" /></Field>
      <Field label="Timeout (ms)"><input name="timeoutMs" type="number" min={1000} max={300000} defaultValue={provider?.timeoutMs ?? 45000} className="field" /></Field>
      <Field label="Retries"><input name="maxRetries" type="number" min={0} max={5} defaultValue={provider?.maxRetries ?? 1} className="field" /></Field>
      <Field label="Rate limit / min"><input name="rateLimitRpm" type="number" min={1} defaultValue={provider?.rateLimitRpm ?? ""} placeholder="unlimited" className="field" /></Field>
      <Field label="Circuit threshold"><input name="circuitFailureThreshold" type="number" min={1} max={20} defaultValue={provider?.circuitFailureThreshold ?? 3} className="field" /></Field>
      <Field label="Cooldown (seconds)"><input name="circuitCooldownSeconds" type="number" min={5} max={3600} defaultValue={provider?.circuitCooldownSeconds ?? 60} className="field" /></Field>
      <div className="flex items-end gap-2">
        <label className="flex h-10 items-center gap-2 text-xs text-foreground/60"><input name="enabled" type="checkbox" defaultChecked={provider?.enabled ?? false} className="accent-emerald-400" /> Enabled</label>
        <button className="flex h-10 items-center gap-2 rounded-lg bg-brand px-3 text-sm font-medium text-white hover:bg-brand/90"><Save className="h-4 w-4" /> Save</button>
        {provider && (
          <button formAction={testProviderAction} name="providerId" value={provider.id} className="flex h-10 items-center gap-2 rounded-lg border border-white/10 px-3 text-sm text-foreground/65 hover:bg-white/5"><FlaskConical className="h-4 w-4" /> Test</button>
        )}
      </div>
    </form>
  );
}

function ModelForm({ providerId, model }: { providerId: string; model?: AiModelAdminView }) {
  const capabilities = model?.capabilities ?? {};
  return (
    <details className="border-b border-white/10 pb-2" open={!model}>
      <summary className="cursor-pointer text-xs">
        {model ? <>{model.name} <span className="font-mono text-foreground/35">{model.modelId}</span>{model.isDefault ? <span className="ml-2 text-emerald-300">default</span> : null}</> : "New model settings"}
      </summary>
      <form action={saveModelAction} className="mt-3 grid gap-2 sm:grid-cols-2">
        <input type="hidden" name="id" value={model?.id ?? ""} />
        <input type="hidden" name="providerId" value={providerId} />
        <input name="name" defaultValue={model?.name ?? ""} placeholder="Display name" className="field" required />
        <input name="modelId" defaultValue={model?.modelId ?? ""} placeholder="Provider model ID" className="field" required />
        <input name="priority" type="number" min={0} max={10000} defaultValue={model?.priority ?? 100} placeholder="Priority" className="field" />
        <input name="contextWindow" type="number" min={1} defaultValue={model?.contextWindow ?? ""} placeholder="Context window" className="field" />
        <input name="inputCostPerMillion" type="number" min={0} step="0.000001" defaultValue={model?.inputCostPerMillion ?? 0} placeholder="Input $ / 1M" className="field" />
        <input name="outputCostPerMillion" type="number" min={0} step="0.000001" defaultValue={model?.outputCostPerMillion ?? 0} placeholder="Output $ / 1M" className="field" />
        <input name="qualityScore" type="number" min={0} max={100} defaultValue={model?.qualityScore ?? 50} placeholder="Quality 0-100" className="field" />
        <input name="latencyScore" type="number" min={0} max={100} defaultValue={model?.latencyScore ?? 50} placeholder="Speed 0-100" className="field" />
        <div className="col-span-full flex flex-wrap items-center gap-4 text-[11px] text-foreground/55">
          <label><input name="enabled" type="checkbox" defaultChecked={model?.enabled ?? true} className="mr-1 accent-emerald-400" />Enabled</label>
          <label><input name="isDefault" type="checkbox" defaultChecked={model?.isDefault ?? false} className="mr-1 accent-sky-400" />Default</label>
          <label><input name="supportsJson" type="checkbox" defaultChecked={capabilities.json !== false} className="mr-1 accent-sky-400" />JSON</label>
          <label><input name="supportsStreaming" type="checkbox" defaultChecked={capabilities.stream !== false} className="mr-1 accent-sky-400" />Streaming</label>
          <label><input name="supportsVision" type="checkbox" defaultChecked={capabilities.vision === true} className="mr-1 accent-sky-400" />Vision</label>
        </div>
        <div className="col-span-full flex gap-2">
          <button className="flex h-9 items-center gap-2 rounded-lg bg-brand px-3 text-xs font-medium text-white"><Save className="h-3.5 w-3.5" /> Save model</button>
          {model && (
            <ConfirmSubmitButton
              formAction={deleteModelAction}
              name="modelId"
              value={model.id}
              message={`Remove ${model.name}?`}
              className="flex h-9 items-center gap-2 rounded-lg border border-rose-500/20 px-3 text-xs text-rose-200"
            >
              <Trash2 className="h-3.5 w-3.5" /> Remove
            </ConfirmSubmitButton>
          )}
        </div>
      </form>
    </details>
  );
}

function Metric({ label, value, icon }: { label: string; value: string; icon: React.ReactElement<{ className?: string }> }) {
  return (
    <div className="rounded-lg border border-white/10 bg-white/[0.02] p-4">
      <div className="flex items-center justify-between text-foreground/40">
        <p className="text-xs">{label}</p>
        {icon && <span className="[&>svg]:h-4 [&>svg]:w-4">{icon}</span>}
      </div>
      <p className="mt-2 text-xl font-semibold">{value}</p>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-1 block text-[11px] text-foreground/45">{label}</span>{children}</label>;
}

function Select({ name, value, options }: { name: string; value: string; options: string[] }) {
  return (
    <select name={name} defaultValue={value} className="field min-w-0">
      {options.map((option) => <option key={option} value={option}>{option.replaceAll("_", " ")}</option>)}
    </select>
  );
}

function Status({ status }: { status: string }) {
  const tone = status === "success" || status === "healthy"
    ? "border-emerald-400/20 bg-emerald-400/10 text-emerald-200"
    : status === "failed" || status === "degraded" || status === "circuit open"
      ? "border-rose-400/20 bg-rose-400/10 text-rose-200"
      : "border-white/10 bg-white/5 text-foreground/50";
  return <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] ${tone}`}>{status}</span>;
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "short", timeStyle: "short" }).format(new Date(value));
}
