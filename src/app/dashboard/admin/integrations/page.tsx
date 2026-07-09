import { getCurrentAdmin } from "@/lib/admin";
import { listIntegrationAdminViews } from "@/lib/admin-config";
import { clearIntegrationFieldAction, saveIntegrationAction, testIntegrationAction } from "./actions";

export default async function AdminIntegrationsPage({
  searchParams,
}: {
  searchParams: Promise<{ updated?: string; tested?: string; error?: string }>;
}) {
  const admin = await getCurrentAdmin();
  if (!admin) return null;
  const params = await searchParams;
  const integrations = await listIntegrationAdminViews();
  const message = params.error ?? params.updated ?? params.tested;

  return (
    <div>
      <div>
        <h2 className="text-xl font-semibold">Integrations</h2>
        <p className="mt-1 text-sm text-foreground/50">
          Replace provider secrets without exposing plaintext in the browser. Supabase bootstrap stays in env.
        </p>
      </div>

      {message && (
        <p className={`mt-4 rounded-lg border px-4 py-2 text-sm ${params.error ? "border-rose-500/30 bg-rose-500/10 text-rose-300" : "border-emerald-400/25 bg-emerald-400/[0.07] text-emerald-300"}`}>
          {message}
        </p>
      )}

      <div className="mt-5 grid gap-4 xl:grid-cols-2">
        {integrations.map((integration) => (
          <section key={integration.id} className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-medium">{integration.label}</h3>
                <p className="mt-1 text-xs text-foreground/45">{integration.description}</p>
              </div>
              {integration.lastTestStatus && <Badge>{integration.lastTestStatus}</Badge>}
            </div>

            <div className="mt-4 space-y-2">
              {integration.fields.map((field) => {
                const value = integration.values[field.name];
                return (
                  <div key={field.name} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/15 px-3 py-2">
                    <div>
                      <p className="text-xs font-medium text-foreground/65">{field.label}</p>
                      <p className="mt-0.5 font-mono text-[11px] text-foreground/40">
                        {value.masked ?? "Not set"} · {value.source}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {integration.editable && value.source === "database" && (
                        <form action={clearIntegrationFieldAction}>
                          <input type="hidden" name="service" value={integration.id} />
                          <input type="hidden" name="field" value={field.name} />
                          <button className="rounded-full border border-white/10 px-2.5 py-1 text-[11px] text-foreground/55 hover:bg-white/5">
                            Clear override
                          </button>
                        </form>
                      )}
                      <span className={`h-2 w-2 rounded-full ${value.configured ? "bg-emerald-300" : "bg-rose-300"}`} />
                    </div>
                  </div>
                );
              })}
            </div>

            {integration.lastTestMessage && (
              <p className="mt-3 rounded-lg border border-white/10 bg-black/15 px-3 py-2 text-xs text-foreground/50">
                Last test: {integration.lastTestMessage}
              </p>
            )}

            {integration.editable && (
              <form action={saveIntegrationAction} className="mt-4 space-y-3">
                <input type="hidden" name="service" value={integration.id} />
                {integration.fields.map((field) => (
                  <label key={field.name} className="block">
                    <span className="mb-1.5 block text-xs font-medium text-foreground/55">
                      {field.secret ? `Replace ${field.label}` : field.label}
                    </span>
                    <input
                      name={field.name}
                      type={field.secret ? "password" : "text"}
                      placeholder={field.placeholder ?? (field.secret ? "Leave blank to keep existing" : "")}
                      className="field"
                    />
                  </label>
                ))}
                <div className="flex gap-2">
                  <button className="rounded-full bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand/90">
                    Save
                  </button>
                  <button
                    formAction={testIntegrationAction}
                    className="rounded-full border border-white/15 px-4 py-2 text-sm text-foreground/70 hover:bg-white/5"
                  >
                    Test
                  </button>
                </div>
              </form>
            )}

            {!integration.editable && (
              <form action={testIntegrationAction} className="mt-4">
                <input type="hidden" name="service" value={integration.id} />
                <button className="rounded-full border border-white/15 px-4 py-2 text-sm text-foreground/70 hover:bg-white/5">
                  Test bootstrap
                </button>
              </form>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}

function Badge({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-foreground/55">
      {children}
    </span>
  );
}
