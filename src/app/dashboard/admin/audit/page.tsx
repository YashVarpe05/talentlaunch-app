import { getCurrentAdmin } from "@/lib/admin";
import { listAdminAuditLogs } from "@/lib/admin-config";

export default async function AdminAuditPage() {
  const admin = await getCurrentAdmin();
  if (!admin) return null;
  const logs = await listAdminAuditLogs();

  return (
    <div>
      <h2 className="text-xl font-semibold">Audit Logs</h2>
      <p className="mt-1 text-sm text-foreground/50">Recent admin mutations and integration tests.</p>

      <div className="mt-5 overflow-hidden rounded-2xl border border-white/10">
        {logs.map((log) => (
          <div key={log.id} className="border-b border-white/10 p-4 last:border-b-0">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-medium">{log.action}</p>
                <p className="mt-0.5 text-xs text-foreground/40">
                  {log.adminEmail ?? log.adminUserId ?? "system"} · {log.targetType}
                  {log.targetId ? `:${log.targetId}` : ""}
                </p>
              </div>
              <p className="text-xs text-foreground/40">{new Date(log.createdAt).toLocaleString()}</p>
            </div>
            <pre className="mt-3 overflow-x-auto rounded-xl border border-white/10 bg-black/20 p-3 text-xs text-foreground/55">
              {JSON.stringify(log.metadata, null, 2)}
            </pre>
          </div>
        ))}
        {logs.length === 0 && (
          <p className="p-6 text-center text-sm text-foreground/45">No audit logs found.</p>
        )}
      </div>
    </div>
  );
}
