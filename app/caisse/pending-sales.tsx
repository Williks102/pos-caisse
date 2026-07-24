"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db";
import { triggerSyncNow } from "@/lib/syncScheduler";

const STATUS_LABEL: Record<string, string> = {
  pending: "en attente",
  synced: "synchronisee",
  failed: "echec",
};

const STATUS_COLOR: Record<string, string> = {
  pending: "text-zinc-500",
  synced: "text-green-700",
  failed: "text-red-600",
};

export function PendingSales() {
  const sales = useLiveQuery(
    () => db.sales.orderBy("occurred_at").reverse().limit(20).toArray(),
    [],
  );

  const unsynced = (sales ?? []).filter((s) => s.status !== "synced");

  if (!sales || sales.length === 0) return null;

  return (
    <section>
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-sm font-medium text-zinc-500">
          Ventes recentes {unsynced.length > 0 && `(${unsynced.length} non synchronisee(s))`}
        </h2>
        {unsynced.length > 0 && (
          <button onClick={() => triggerSyncNow()} className="text-sm text-zinc-700 underline">
            Synchroniser maintenant
          </button>
        )}
      </div>
      <ul className="flex flex-col gap-1 text-sm text-zinc-600">
        {sales.map((sale) => (
          <li key={sale.local_id} className="flex justify-between gap-4">
            <span>{new Date(sale.occurred_at).toLocaleTimeString()}</span>
            <span>{sale.total} FCFA</span>
            <span className={STATUS_COLOR[sale.status]}>
              {STATUS_LABEL[sale.status]}
              {sale.status === "failed" && sale.sync_reason ? ` (${sale.sync_reason})` : ""}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
