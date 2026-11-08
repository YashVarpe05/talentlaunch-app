import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { buttonStyles } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { Page, PageHeader } from "@/components/ui/page";
import { getCurrentAdmin } from "@/lib/admin";
import { getAdminSchemaHealth } from "@/lib/admin-health";

const adminNav = [
  { href: "/dashboard/admin", label: "Overview" },
  { href: "/dashboard/admin/projects", label: "Projects" },
  { href: "/dashboard/admin/users", label: "Users" },
  { href: "/dashboard/admin/ai", label: "AI" },
  { href: "/dashboard/admin/interviews", label: "Interview Preview" },
  { href: "/dashboard/admin/integrations", label: "Integrations" },
  { href: "/dashboard/admin/job-sources", label: "Job Sources" },
  { href: "/dashboard/admin/pricing", label: "Pricing" },
  { href: "/dashboard/admin/payments", label: "Payments" },
  { href: "/dashboard/admin/guidance", label: "Guidance" },
  { href: "/dashboard/admin/audit", label: "Audit Logs" },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await getCurrentAdmin();
  if (!admin) {
    return (
      <Page size="narrow">
        <PageHeader title="Admin" />
        <Alert tone="warning" title="Admin access required" className="mt-6">
          <p>
            Add your email/user id to the admin bootstrap env or set <code>app_users.is_admin</code>.
          </p>
          <Link
            href="/dashboard"
            className={buttonStyles({ className: "mt-4" })}
          >
            <ArrowLeft className="h-4 w-4" />Back to dashboard
          </Link>
        </Alert>
      </Page>
    );
  }
  const schemaHealth = await getAdminSchemaHealth();
  const coreSchemaIssue = schemaHealth.missingTables.length > 0 || schemaHealth.inaccessibleTables.length > 0;
  const integrityIssueCount = schemaHealth.databaseIssues
    ? Object.values(schemaHealth.databaseIssues).reduce((total, issues) => total + issues.length, 0)
    : 0;

  return (
    <Page>
      <PageHeader title="Admin console" description={`Signed in as ${admin.email ?? admin.id}`} />
      <nav className="mt-5 flex gap-1 overflow-x-auto border-b border-ui pb-3" aria-label="Admin sections">
        {adminNav.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={buttonStyles({ variant: "ghost", size: "sm", className: "shrink-0" })}
          >
            {item.label}
          </Link>
        ))}
      </nav>
      {!schemaHealth.ok && (
        <Alert tone="warning" className="mt-5">
          <p className="font-medium">
            {coreSchemaIssue ? "Admin database is not fully ready." : "Analytics database upgrade pending."}
          </p>
          <p className="mt-1 text-current/80">
            {coreSchemaIssue
              ? schemaHealth.message
              : "Core admin data is ready. Current AI usage uses a bounded server fallback until the aggregate function is installed."}
          </p>
          {schemaHealth.pendingMigrations.length > 0 && (
            <p className="mt-2 text-xs text-current/80">
              Apply in Supabase SQL Editor: {schemaHealth.pendingMigrations.map((migration, index) => (
                <span key={migration}>{index > 0 ? ", " : ""}<code>{migration}</code></span>
              ))}
            </p>
          )}
          {schemaHealth.missingTables.length > 0 && (
            <p className="mt-2 text-xs text-current/70">
              Missing table or required columns: {schemaHealth.missingTables.join(", ")}
            </p>
          )}
          {schemaHealth.inaccessibleTables.length > 0 && (
            <p className="mt-2 text-xs text-current/70">
              Check grants/RLS: {schemaHealth.inaccessibleTables.join(", ")}
            </p>
          )}
          {schemaHealth.missingFunctions.length > 0 && (
            <p className="mt-2 text-xs text-current/70">
              Missing database function: {schemaHealth.missingFunctions.join(", ")}
            </p>
          )}
          {schemaHealth.inaccessibleFunctions.length > 0 && (
            <p className="mt-2 text-xs text-current/70">
              Check function grants: {schemaHealth.inaccessibleFunctions.join(", ")}
            </p>
          )}
          {integrityIssueCount > 0 && (
            <p className="mt-2 text-xs text-current/70">
              Database integrity findings: {integrityIssueCount}. Run <code>database_integrity_report()</code> in the SQL Editor for details.
            </p>
          )}
        </Alert>
      )}
      <div className="mt-6">{children}</div>
    </Page>
  );
}
