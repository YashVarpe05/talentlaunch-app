import Link from "next/link";
import { getCurrentAdmin } from "@/lib/admin";
import { getAdminSchemaHealth } from "@/lib/admin-health";

const adminNav = [
  { href: "/dashboard/admin", label: "Overview" },
  { href: "/dashboard/admin/projects", label: "Projects" },
  { href: "/dashboard/admin/users", label: "Users" },
  { href: "/dashboard/admin/ai", label: "AI" },
  { href: "/dashboard/admin/integrations", label: "Integrations" },
  { href: "/dashboard/admin/pricing", label: "Pricing" },
  { href: "/dashboard/admin/payments", label: "Payments" },
  { href: "/dashboard/admin/audit", label: "Audit Logs" },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await getCurrentAdmin();
  if (!admin) {
    return (
      <div className="mx-auto max-w-3xl">
        <h1 className="text-2xl font-semibold tracking-tight">Admin</h1>
        <div className="mt-6 rounded-2xl border border-amber-400/25 bg-amber-400/[0.07] p-6">
          <p className="text-sm text-amber-200">Admin access required.</p>
          <p className="mt-2 text-sm text-foreground/55">
            Add your email/user id to the admin bootstrap env or set <code>app_users.is_admin</code>.
          </p>
          <Link
            href="/dashboard"
            className="mt-4 inline-block rounded-full border border-white/15 px-4 py-2 text-sm text-foreground/70 hover:bg-white/5"
          >
            Back to dashboard
          </Link>
        </div>
      </div>
    );
  }
  const schemaHealth = await getAdminSchemaHealth();
  const coreSchemaIssue = schemaHealth.missingTables.length > 0 || schemaHealth.inaccessibleTables.length > 0;

  return (
    <div className="mx-auto max-w-7xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Admin console</h1>
          <p className="mt-1 text-sm text-foreground/50">
            Signed in as {admin.email ?? admin.id}
          </p>
        </div>
      </div>
      <nav className="mt-5 flex gap-2 overflow-x-auto border-b border-white/10 pb-3">
        {adminNav.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="shrink-0 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs text-foreground/60 hover:bg-white/8 hover:text-foreground"
          >
            {item.label}
          </Link>
        ))}
      </nav>
      {!schemaHealth.ok && (
        <div className="mt-5 rounded-xl border border-amber-400/25 bg-amber-400/[0.07] p-4 text-sm text-amber-100">
          <p className="font-medium">
            {coreSchemaIssue ? "Admin database is not fully ready." : "Analytics database upgrade pending."}
          </p>
          <p className="mt-1 text-amber-100/75">
            {coreSchemaIssue
              ? schemaHealth.message
              : "Core admin data is ready. Current AI usage uses a bounded server fallback until the aggregate function is installed."}
          </p>
          {schemaHealth.pendingMigrations.length > 0 && (
            <p className="mt-2 text-xs text-amber-100/80">
              Apply in Supabase SQL Editor: {schemaHealth.pendingMigrations.map((migration, index) => (
                <span key={migration}>{index > 0 ? ", " : ""}<code>{migration}</code></span>
              ))}
            </p>
          )}
          {schemaHealth.missingTables.length > 0 && (
            <p className="mt-2 text-xs text-amber-100/70">
              Missing table or required columns: {schemaHealth.missingTables.join(", ")}
            </p>
          )}
          {schemaHealth.inaccessibleTables.length > 0 && (
            <p className="mt-2 text-xs text-amber-100/70">
              Check grants/RLS: {schemaHealth.inaccessibleTables.join(", ")}
            </p>
          )}
          {schemaHealth.missingFunctions.length > 0 && (
            <p className="mt-2 text-xs text-amber-100/70">
              Missing database function: {schemaHealth.missingFunctions.join(", ")}
            </p>
          )}
          {schemaHealth.inaccessibleFunctions.length > 0 && (
            <p className="mt-2 text-xs text-amber-100/70">
              Check function grants: {schemaHealth.inaccessibleFunctions.join(", ")}
            </p>
          )}
        </div>
      )}
      <div className="mt-6">{children}</div>
    </div>
  );
}
