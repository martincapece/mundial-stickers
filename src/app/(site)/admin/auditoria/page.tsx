import type { Metadata } from "next";
import { EmptyState, formatDateTime, PageHeader } from "@/components/ui";
import { AUDIT_LABELS } from "@/server/audit";
import { getAuditLog } from "@/server/queries";

export const metadata: Metadata = { title: "Auditoría" };

export default async function AuditPage() {
  const rows = await getAuditLog(300);
  return (
    <div>
      <PageHeader title="Auditoría" subtitle="Las acciones críticas del admin, de la más nueva a la más vieja." />
      {rows.length === 0 ? (
        <EmptyState emoji="📋" title="Sin registros todavía" />
      ) : (
        <div className="card divide-y divide-line/60">
          {rows.map((r) => (
            <div key={r.id} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-start sm:gap-4">
              <div className="w-36 shrink-0 text-xs text-faint">{formatDateTime(r.createdAt)}</div>
              <div className="min-w-0 flex-1">
                <div className="text-sm">
                  <span className="font-bold">{r.actor ?? "Sistema"}</span> · {AUDIT_LABELS[r.action] ?? r.action}
                  {r.tournament && <span className="text-muted"> · {r.tournament}</span>}
                </div>
                {r.reason && <div className="mt-0.5 text-sm text-gold-soft">Motivo: {r.reason}</div>}
                {(r.before != null || r.after != null) && (
                  <details className="mt-1 text-xs text-faint">
                    <summary className="cursor-pointer">Detalle</summary>
                    <pre className="mt-1 overflow-x-auto whitespace-pre-wrap break-all rounded-lg bg-surface-2 p-2">
                      {JSON.stringify({ antes: r.before, despues: r.after }, null, 2)}
                    </pre>
                  </details>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
