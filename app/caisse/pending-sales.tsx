"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db";

export function PendingSales() {
  const pendingSales = useLiveQuery(
    () => db.sales.where("status").equals("pending").reverse().toArray(),
    [],
  );

  if (!pendingSales || pendingSales.length === 0) return null;

  return (
    <section>
      <h2 className="mb-2 text-sm font-medium text-zinc-500">
        Ventes en attente de synchronisation ({pendingSales.length})
      </h2>
      <ul className="flex flex-col gap-1 text-sm text-zinc-600">
        {pendingSales.map((sale) => (
          <li key={sale.local_id} className="flex justify-between">
            <span>{new Date(sale.occurred_at).toLocaleTimeString()}</span>
            <span>{sale.total} FCFA</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
