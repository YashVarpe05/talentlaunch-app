import Link from "next/link";
import { Search, Settings2, UserRoundCog } from "lucide-react";
import { ConfirmSubmitButton } from "@/components/admin/confirm-submit-button";
import { getCurrentAdmin } from "@/lib/admin";
import { listAdminUsers } from "@/lib/admin-users";
import { PLAN_LABEL } from "@/lib/plans";
import { listSubscriptionPlans } from "@/lib/pricing";
import { setAdminFlagAction } from "./actions";

type SearchParams = {
  q?: string;
  status?: string;
  role?: string;
  plan?: string;
  sort?: "newest" | "oldest" | "active";
  page?: string;
  pageSize?: string;
  updated?: string;
  error?: string;
};

export default async function AdminUsersPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const admin = await getCurrentAdmin();
  if (!admin) return null;
  const params = await searchParams;
  const [result, configuredPlans] = await Promise.all([listAdminUsers({
    q: params.q,
    status: params.status,
    role: params.role,
    plan: params.plan,
    sort: params.sort,
    page: Number(params.page) || 1,
    pageSize: Number(params.pageSize) || 25,
  }), listSubscriptionPlans({ includeInactive: true })]);
  const planLabels = Object.fromEntries(configuredPlans.map((plan) => [plan.id, plan.name]));
  const message = params.error ?? params.updated;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">User management</h2>
          <p className="mt-1 text-sm text-foreground/50">
            {result.total.toLocaleString()} Talent Launch account(s). Open a user to manage profile, resumes, billing, access, sessions, and linked data.
          </p>
        </div>
      </div>

      {message && (
        <p className={`mt-4 border px-4 py-2 text-sm ${params.error ? "border-rose-500/30 bg-rose-500/10 text-rose-200" : "border-emerald-400/25 bg-emerald-400/[0.07] text-emerald-200"}`}>
          {message}
        </p>
      )}

      <form className="mt-5 grid gap-3 border-y border-white/10 py-4 md:grid-cols-2 xl:grid-cols-[2fr_repeat(5,1fr)_auto]">
        <label className="relative">
          <Search size={14} className="pointer-events-none absolute left-3 top-3 text-foreground/35" />
          <input name="q" defaultValue={params.q ?? ""} placeholder="Search email, name, or user ID" className="field w-full pl-9" />
        </label>
        <Filter name="status" value={params.status} options={["", "active", "deactivated", "suspended", "banned"]} label="All statuses" />
        <Filter name="role" value={params.role} options={["", "user", "moderator", "admin"]} label="All roles" />
        <Filter name="plan" value={params.plan} options={["", ...configuredPlans.map((plan) => plan.id)]} label="All plans" labels={planLabels} />
        <Filter name="sort" value={params.sort} options={["newest", "oldest", "active"]} label="Sort" />
        <Filter name="pageSize" value={params.pageSize ?? "25"} options={["10", "25", "50", "100"]} label="Page size" />
        <button className="inline-flex items-center justify-center gap-2 bg-white px-4 py-2 text-sm font-medium text-black"><Settings2 size={14} /> Apply</button>
      </form>

      <div className="mt-5 overflow-x-auto border border-white/10">
        <table className="w-full min-w-[1180px] text-left text-sm">
          <thead className="bg-white/[0.03] text-xs uppercase text-foreground/40">
            <tr>
              <th className="px-4 py-3">User</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Plan</th>
              <th className="px-4 py-3">GitHub</th>
              <th className="px-4 py-3">Unlocks</th>
              <th className="px-4 py-3">Pushes</th>
              <th className="px-4 py-3">Payments</th>
              <th className="px-4 py-3">Usage</th>
              <th className="px-4 py-3">Last active</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {result.users.map((user) => (
              <tr key={user.id} className="border-t border-white/10 align-middle hover:bg-white/[0.02]">
                <td className="px-4 py-3">
                  <Link href={`/dashboard/admin/users/${encodeURIComponent(user.id)}`} className="font-medium hover:text-brand">
                    {user.name ?? user.email ?? user.id}
                  </Link>
                  <p className="mt-0.5 text-xs text-foreground/45">{user.email ?? "No email"}</p>
                  <p className="font-mono text-[10px] text-foreground/30">{user.id}</p>
                </td>
                <td className="px-4 py-3"><Badge value={user.accountStatus} /></td>
                <td className="px-4 py-3"><Badge value={user.role} /></td>
                <td className="px-4 py-3">{planLabels[user.currentPlan] ?? PLAN_LABEL[user.currentPlan] ?? user.currentPlan}</td>
                <td className="px-4 py-3">{user.githubUsername ?? "-"}</td>
                <td className="px-4 py-3 tabular-nums">{user.projectUnlocks}</td>
                <td className="px-4 py-3 tabular-nums">{user.generatedProjects}</td>
                <td className="px-4 py-3 tabular-nums">{user.payments}</td>
                <td className="px-4 py-3 tabular-nums">{user.usageEvents}</td>
                <td className="px-4 py-3 text-xs text-foreground/50">{dateTime(user.lastActiveAt)}</td>
                <td className="px-4 py-3">
                  <div className="flex justify-end gap-2">
                    <Link href={`/dashboard/admin/users/${encodeURIComponent(user.id)}`} className="inline-flex items-center gap-1.5 border border-white/10 px-3 py-1.5 text-xs hover:bg-white/5">
                      <UserRoundCog size={14} /> Manage
                    </Link>
                    <form action={setAdminFlagAction}>
                      <input type="hidden" name="userId" value={user.id} />
                      <input type="hidden" name="isAdmin" value={user.isAdmin ? "false" : "true"} />
                      <ConfirmSubmitButton
                        message={`${user.isAdmin ? "Remove" : "Grant"} admin access for ${user.email ?? user.id}?`}
                        className="border border-white/10 px-3 py-1.5 text-xs text-foreground/65 hover:bg-white/5"
                      >
                        {user.isAdmin ? "Remove admin" : "Make admin"}
                      </ConfirmSubmitButton>
                    </form>
                  </div>
                </td>
              </tr>
            ))}
            {result.users.length === 0 && (
              <tr><td className="px-4 py-10 text-center text-foreground/45" colSpan={11}>No users match these filters.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex items-center justify-between text-xs text-foreground/45">
        <p>Page {result.page} of {result.totalPages}</p>
        <div className="flex gap-2">
          {result.page > 1 && <Link className="border border-white/10 px-3 py-2 hover:bg-white/5" href={pageHref(params, result.page - 1)}>Previous</Link>}
          {result.page < result.totalPages && <Link className="border border-white/10 px-3 py-2 hover:bg-white/5" href={pageHref(params, result.page + 1)}>Next</Link>}
        </div>
      </div>
    </div>
  );
}

function Filter({ name, value, options, label, labels }: { name: string; value?: string; options: string[]; label: string; labels?: Record<string, string> }) {
  return (
    <select name={name} defaultValue={value ?? options[0]} className="field w-full">
      {options.map((option) => <option key={option || "all"} value={option}>{option ? labels?.[option] ?? option.replaceAll("_", " ") : label}</option>)}
    </select>
  );
}

function Badge({ value }: { value: string }) {
  const color = value === "banned" || value === "suspended" ? "border-rose-500/25 text-rose-200" : value === "active" || value === "admin" ? "border-emerald-400/25 text-emerald-200" : "border-white/10 text-foreground/55";
  return <span className={`inline-block border px-2 py-1 text-[10px] uppercase ${color}`}>{value.replaceAll("_", " ")}</span>;
}

function dateTime(value: string | null): string {
  if (!value) return "Never";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unknown" : date.toLocaleString("en-IN");
}

function pageHref(params: SearchParams, page: number): string {
  const next = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value && !["updated", "error", "page"].includes(key)) next.set(key, value);
  }
  next.set("page", String(page));
  return `/dashboard/admin/users?${next.toString()}`;
}
