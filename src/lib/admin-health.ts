import "server-only";
import { getSupabaseAdmin } from "./supabase/admin";
import { isMissingSchemaError } from "./supabase-errors";

type RequiredAdminTable = {
  table: string;
  column: string;
};

export type AdminSchemaHealth = {
  configured: boolean;
  ok: boolean;
  missingTables: string[];
  inaccessibleTables: string[];
  message: string | null;
};

const REQUIRED_ADMIN_TABLES: RequiredAdminTable[] = [
  { table: "app_users", column: "id" },
  { table: "admin_project_templates", column: "id" },
  { table: "user_project_assignments", column: "id" },
  { table: "generated_projects", column: "id" },
  { table: "payments", column: "id" },
  { table: "admin_integration_configs", column: "id" },
  { table: "admin_pricing_configs", column: "key" },
  { table: "project_unlocks", column: "id" },
  { table: "admin_audit_logs", column: "id" },
];

export async function getAdminSchemaHealth(): Promise<AdminSchemaHealth> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return {
      configured: false,
      ok: false,
      missingTables: [],
      inaccessibleTables: [],
      message: "Supabase bootstrap env is missing, so admin data cannot be checked.",
    };
  }

  const checks = await Promise.all(
    REQUIRED_ADMIN_TABLES.map(async ({ table, column }) => {
      const { error } = await supabase
        .from(table)
        .select(column)
        .limit(1);
      return { table, error };
    }),
  );

  const missingTables = checks.filter((check) => isMissingSchemaError(check.error)).map((check) => check.table);
  const inaccessibleTables = checks
    .filter((check) => check.error && !isMissingSchemaError(check.error))
    .map((check) => check.table);

  const ok = missingTables.length === 0 && inaccessibleTables.length === 0;
  return {
    configured: true,
    ok,
    missingTables,
    inaccessibleTables,
    message: ok
      ? null
      : "Admin schema is not fully ready. Apply the latest Supabase migration before using admin mutations.",
  };
}
