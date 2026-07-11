import Link from "next/link";
import { Search, Settings2, UserRoundCog } from "lucide-react";
import { ConfirmSubmitButton } from "@/components/admin/confirm-submit-button";
import { Button, buttonStyles } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { Input, Select } from "@/components/ui/form";
import { Table, TableCell, TableHead, TableShell } from "@/components/ui/table";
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

      {message && <Alert tone={params.error ? "danger" : "success"} className="mt-4">{message}</Alert>}

      <form className="mt-5 grid gap-3 border-y border-white/10 py-4 md:grid-cols-2 xl:grid-cols-[2fr_repeat(5,1fr)_auto]">
        <label className="relative">
          <Search size={14} className="pointer-events-none absolute left-3 top-3 text-foreground/35" />
          <Input name="q" defaultValue={params.q ?? ""} placeholder="Search email, name, or user ID" className="pl-9" />
        </label>
        <Filter name="status" value={params.status} options={["", "active", "deactivated", "suspended", "banned"]} label="All statuses" />
        <Filter name="role" value={params.role} options={["", "user", "moderator", "admin"]} label="All roles" />
        <Filter name="plan" value={params.plan} options={["", ...configuredPlans.map((plan) => plan.id)]} label="All plans" labels={planLabels} />
        <Filter name="sort" value={params.sort} options={["newest", "oldest", "active"]} label="Sort" />
        <Filter name="pageSize" value={params.pageSize ?? "25"} options={["10", "25", "50", "100"]} label="Page size" />
        <Button type="submit" variant="primary"><Settings2 size={14} /> Apply</Button>
      </form>

      <TableShell className="mt-5">
        <Table className="min-w-[1180px]">
          <thead>
            <tr>
              {['User', 'Status', 'Role', 'Plan', 'GitHub', 'Unlocks', 'Pushes', 'Payments', 'Usage', 'Last active'].map((label) => <TableHead key={label}>{label}</TableHead>)}
              <TableHead className="text-right">Actions</TableHead>
            </tr>
          </thead>
          <tbody>
            {result.users.map((user) => (
              <tr key={user.id} className="align-middle hover:bg-surface-raised">
                <TableCell>
                  <Link href={`/dashboard/admin/users/${encodeURIComponent(user.id)}`} className="font-medium hover:text-brand">
                    {user.name ?? user.email ?? user.id}
                  </Link>
                  <p className="mt-0.5 text-xs text-foreground/45">{user.email ?? "No email"}</p>
                  <p className="font-mono text-[10px] text-foreground/30">{user.id}</p>
                </TableCell>
                <TableCell><Badge value={user.accountStatus} /></TableCell>
                <TableCell><Badge value={user.role} /></TableCell>
                <TableCell>{planLabels[user.currentPlan] ?? PLAN_LABEL[user.currentPlan] ?? user.currentPlan}</TableCell>
                <TableCell>{user.githubUsername ?? "-"}</TableCell>
                <TableCell className="tabular-nums">{user.projectUnlocks}</TableCell>
                <TableCell className="tabular-nums">{user.generatedProjects}</TableCell>
                <TableCell className="tabular-nums">{user.payments}</TableCell>
                <TableCell className="tabular-nums">{user.usageEvents}</TableCell>
                <TableCell className="text-xs text-muted">{dateTime(user.lastActiveAt)}</TableCell>
                <TableCell>
                  <div className="flex justify-end gap-2">
                    <Link href={`/dashboard/admin/users/${encodeURIComponent(user.id)}`} className={buttonStyles({ size: "sm" })}>
                      <UserRoundCog size={14} /> Manage
                    </Link>
                    <form action={setAdminFlagAction}>
                      <input type="hidden" name="userId" value={user.id} />
                      <input type="hidden" name="isAdmin" value={user.isAdmin ? "false" : "true"} />
                      <ConfirmSubmitButton
                        message={`${user.isAdmin ? "Remove" : "Grant"} admin access for ${user.email ?? user.id}?`}
                        className={buttonStyles({ variant: "ghost", size: "sm" })}
                      >
                        {user.isAdmin ? "Remove admin" : "Make admin"}
                      </ConfirmSubmitButton>
                    </form>
                  </div>
                </TableCell>
              </tr>
            ))}
            {result.users.length === 0 && (
              <tr><TableCell className="py-10 text-center text-muted" colSpan={11}>No users match these filters.</TableCell></tr>
            )}
          </tbody>
        </Table>
      </TableShell>

      <div className="mt-4 flex items-center justify-between text-xs text-foreground/45">
        <p>Page {result.page} of {result.totalPages}</p>
        <div className="flex gap-2">
          {result.page > 1 && <Link className={buttonStyles({ size: "sm" })} href={pageHref(params, result.page - 1)}>Previous</Link>}
          {result.page < result.totalPages && <Link className={buttonStyles({ size: "sm" })} href={pageHref(params, result.page + 1)}>Next</Link>}
        </div>
      </div>
    </div>
  );
}

function Filter({ name, value, options, label, labels }: { name: string; value?: string; options: string[]; label: string; labels?: Record<string, string> }) {
  return (
    <Select name={name} defaultValue={value ?? options[0]}>
      {options.map((option) => <option key={option || "all"} value={option}>{option ? labels?.[option] ?? option.replaceAll("_", " ") : label}</option>)}
    </Select>
  );
}

function Badge({ value }: { value: string }) {
  const color = value === "banned" || value === "suspended" ? "border-rose-500/25 text-rose-200" : value === "active" || value === "admin" ? "border-emerald-400/25 text-emerald-200" : "border-white/10 text-foreground/55";
  return <span className={`inline-block rounded border px-2 py-1 text-[10px] uppercase ${color}`}>{value.replaceAll("_", " ")}</span>;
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
