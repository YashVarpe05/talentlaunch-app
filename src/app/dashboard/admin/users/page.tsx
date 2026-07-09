import { Fragment } from "react";
import { ConfirmSubmitButton } from "@/components/admin/confirm-submit-button";
import { getCurrentAdmin } from "@/lib/admin";
import { listAdminUsers } from "@/lib/admin-users";
import { setAdminFlagAction } from "./actions";

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; updated?: string; error?: string }>;
}) {
  const admin = await getCurrentAdmin();
  if (!admin) return null;
  const params = await searchParams;
  const users = await listAdminUsers(params.q ?? "");
  const message = params.error ?? params.updated;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Users</h2>
          <p className="mt-1 text-sm text-foreground/50">Search database users and manage admin access.</p>
        </div>
        <form className="flex gap-2">
          <input name="q" defaultValue={params.q ?? ""} placeholder="Search email, name, id" className="field w-72" />
          <button className="rounded-full bg-white px-4 py-2 text-sm font-medium text-black">Search</button>
        </form>
      </div>

      {message && (
        <p className={`mt-4 rounded-lg border px-4 py-2 text-sm ${params.error ? "border-rose-500/30 bg-rose-500/10 text-rose-300" : "border-emerald-400/25 bg-emerald-400/[0.07] text-emerald-300"}`}>
          {message}
        </p>
      )}

      <div className="mt-5 overflow-x-auto rounded-2xl border border-white/10">
        <table className="w-full min-w-[980px] text-left text-sm">
          <thead className="bg-white/[0.03] text-xs uppercase tracking-wide text-foreground/40">
            <tr>
              <th className="px-4 py-3">User</th>
              <th className="px-4 py-3">Plan</th>
              <th className="px-4 py-3">GitHub</th>
              <th className="px-4 py-3">Unlocks</th>
              <th className="px-4 py-3">Pushes</th>
              <th className="px-4 py-3">Payments</th>
              <th className="px-4 py-3">Usage</th>
              <th className="px-4 py-3">Admin</th>
            </tr>
          </thead>
          <tbody>
            {users.map((user) => (
              <Fragment key={user.id}>
                <tr className="border-t border-white/10">
                  <td className="px-4 py-3">
                    <p className="font-medium">{user.email ?? user.name ?? user.id}</p>
                    <p className="font-mono text-[11px] text-foreground/35">{user.id}</p>
                  </td>
                  <td className="px-4 py-3">{user.currentPlan}</td>
                  <td className="px-4 py-3">{user.githubUsername ?? "-"}</td>
                  <td className="px-4 py-3">{user.projectUnlocks}</td>
                  <td className="px-4 py-3">{user.generatedProjects}</td>
                  <td className="px-4 py-3">{user.payments}</td>
                  <td className="px-4 py-3">{user.usageEvents}</td>
                  <td className="px-4 py-3">
                    <form action={setAdminFlagAction}>
                      <input type="hidden" name="userId" value={user.id} />
                      <input type="hidden" name="isAdmin" value={user.isAdmin ? "false" : "true"} />
                      <ConfirmSubmitButton
                        message={`${user.isAdmin ? "Remove" : "Grant"} admin access for ${user.email ?? user.id}?`}
                        className="rounded-full border border-white/10 px-3 py-1 text-xs text-foreground/65 hover:bg-white/5"
                      >
                        {user.isAdmin ? "Remove admin" : "Make admin"}
                      </ConfirmSubmitButton>
                    </form>
                  </td>
                </tr>
                <tr className="border-t border-white/5">
                  <td className="px-4 pb-4" colSpan={8}>
                    <details className="rounded-xl border border-white/10 bg-black/15 p-3">
                      <summary className="cursor-pointer text-xs font-medium text-foreground/60">
                        User detail
                      </summary>
                      <div className="mt-3 grid gap-3 lg:grid-cols-5">
                        <DetailList
                          title="Unlocks"
                          empty="No unlocks"
                          items={user.recentUnlocks.map((unlock) => `${unlock.templateRef} | ${money(unlock.amount, unlock.currency)} | ${unlock.source}`)}
                        />
                        <DetailList
                          title="Pushed projects"
                          empty="No pushes"
                          items={user.recentProjects.map((project) => `${project.repoName ?? project.templateRef ?? "Project"}${project.mock ? " | mock" : ""}`)}
                        />
                        <DetailList
                          title="Payments"
                          empty="No payments"
                          items={user.recentPayments.map((payment) => `${payment.itemType} | ${payment.status} | ${money(payment.amount, payment.currency)}`)}
                        />
                        <DetailList
                          title="Usage"
                          empty="No usage"
                          items={user.recentUsageEvents.map((event) => `${event.feature} | ${new Date(event.createdAt).toLocaleDateString()}`)}
                        />
                        <DetailList
                          title="Audit"
                          empty="No audit entries"
                          items={user.recentAuditLogs.map((entry) => `${entry.action} | ${entry.targetType}`)}
                        />
                      </div>
                    </details>
                  </td>
                </tr>
              </Fragment>
            ))}
            {users.length === 0 && (
              <tr>
                <td className="px-4 py-8 text-center text-foreground/45" colSpan={8}>
                  No users found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function DetailList({ title, empty, items }: { title: string; empty: string; items: string[] }) {
  return (
    <div className="rounded-lg border border-white/10 bg-white/[0.02] p-3">
      <p className="text-xs font-medium text-foreground/60">{title}</p>
      <div className="mt-2 space-y-1">
        {items.length === 0 ? (
          <p className="text-xs text-foreground/35">{empty}</p>
        ) : (
          items.map((item) => (
            <p key={item} className="truncate text-xs text-foreground/45">
              {item}
            </p>
          ))
        )}
      </div>
    </div>
  );
}

function money(amount: number, currency: string): string {
  if (currency === "INR") return `Rs ${Math.round(amount / 100).toLocaleString("en-IN")}`;
  return `${currency} ${(amount / 100).toFixed(2)}`;
}
