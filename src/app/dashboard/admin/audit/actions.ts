"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentAdmin } from "@/lib/admin";
import { archiveExpiredAuditLogs, saveAuditRetentionSettings } from "@/lib/admin-audit";
import { recordAdminAudit } from "@/lib/admin-config";

const AUDIT_PATH = "/dashboard/admin/audit";

export async function saveAuditRetentionAction(formData: FormData) {
  const admin = await getCurrentAdmin();
  if (!admin) redirect(`${AUDIT_PATH}?error=Admin+access+required`);
  const retentionDays = Number(formData.get("retentionDays"));
  const archiveEnabled = formData.get("archiveEnabled") === "true";
  const result = await saveAuditRetentionSettings(admin.id, retentionDays, archiveEnabled);
  await recordAdminAudit(admin.id, "audit.retention_updated", "audit", "default", {
    module: "audit",
    reason: String(formData.get("reason") ?? "").trim().slice(0, 500),
    next: { retentionDays, archiveEnabled },
    success: result.ok,
    severity: result.ok ? "info" : "warning",
  });
  finish(result.ok, result.ok ? "Audit retention settings saved." : result.error ?? "Could not save audit settings.");
}

export async function archiveAuditLogsAction() {
  const admin = await getCurrentAdmin();
  if (!admin) redirect(`${AUDIT_PATH}?error=Admin+access+required`);
  const result = await archiveExpiredAuditLogs(admin.id);
  await recordAdminAudit(admin.id, "audit.archive_run", "audit", null, {
    module: "audit",
    method: "manual",
    next: { archived: result.archived },
    success: result.ok,
    severity: result.ok ? "info" : "warning",
    reason: result.error ?? "Manual retention archive run.",
  });
  finish(result.ok, result.ok ? `${result.archived} audit log(s) archived.` : result.error ?? "Archive failed.");
}

function finish(ok: boolean, message: string): never {
  revalidatePath(AUDIT_PATH);
  redirect(`${AUDIT_PATH}?${ok ? "updated" : "error"}=${encodeURIComponent(message)}`);
}
