import { db, type LocalSale, type LocalCashSession } from "./db";
import { apiFetch } from "./api";

interface SyncEventEnvelope {
  event_id: string;
  outlet_id: number;
  cash_session_id: string | null;
  type: "cash_session.opened" | "cash_session.closed" | "sale.created";
  occurred_at: string;
  payload: Record<string, unknown>;
}

interface SyncRejection {
  event_id: string;
  reason: string;
  retry: boolean;
}

interface SyncResponse {
  accepted: string[];
  rejected: SyncRejection[];
}

export interface PushResult {
  pushed: number;
  accepted: number;
  rejected: number;
}

function cashSessionToEvent(session: LocalCashSession): SyncEventEnvelope {
  if (session.closed_at) {
    return {
      event_id: session.close_event_id as string,
      outlet_id: session.outlet_id,
      cash_session_id: session.local_id,
      type: "cash_session.closed",
      occurred_at: session.closed_at,
      payload: { closing_amount: session.closing_amount },
    };
  }

  return {
    event_id: session.event_id,
    outlet_id: session.outlet_id,
    cash_session_id: null,
    type: "cash_session.opened",
    occurred_at: session.opened_at,
    payload: { local_id: session.local_id, opening_amount: session.opening_amount },
  };
}

function saleToEvent(sale: LocalSale): SyncEventEnvelope {
  return {
    event_id: sale.event_id,
    outlet_id: sale.outlet_id,
    cash_session_id: sale.cash_session_id,
    type: "sale.created",
    occurred_at: sale.occurred_at,
    payload: {
      sale_local_id: sale.local_id,
      items: sale.items,
      payments: sale.payments,
      total: sale.total,
      order_mode: sale.order_mode,
    },
  };
}

async function applyOutcome(
  result: SyncResponse,
  eventId: string,
  onSynced: () => Promise<void>,
  onFailed: (reason: string) => Promise<void>,
): Promise<void> {
  if (result.accepted.includes(eventId)) {
    await onSynced();
    return;
  }

  const rejection = result.rejected.find((r) => r.event_id === eventId);
  if (rejection && !rejection.retry) {
    await onFailed(rejection.reason);
  }
  // Sinon (retry:true, ou event_id absent des deux listes) : on laisse
  // l'element en "pending", le prochain passage de la queue reessaiera --
  // jamais de perte silencieuse d'un evenement en echec.
}

/**
 * Pousse tous les evenements locaux en attente (sessions de caisse et
 * ventes) vers POST /api/sync/events, en un seul batch. Ne rattrape pas les
 * erreurs reseau : elles remontent a l'appelant (le scheduler) qui decide
 * du backoff.
 */
export async function pushPendingEvents(): Promise<PushResult> {
  const pendingSessions = await db.cashSessions.where("sync_status").equals("pending").toArray();
  const pendingSales = await db.sales.where("status").equals("pending").toArray();

  if (pendingSessions.length === 0 && pendingSales.length === 0) {
    return { pushed: 0, accepted: 0, rejected: 0 };
  }

  const events = [...pendingSessions.map(cashSessionToEvent), ...pendingSales.map(saleToEvent)];

  const result = await apiFetch<SyncResponse>("/sync/events", {
    method: "POST",
    body: JSON.stringify({ events }),
  });

  for (const session of pendingSessions) {
    const eventId = session.closed_at ? (session.close_event_id as string) : session.event_id;

    await applyOutcome(
      result,
      eventId,
      async () => {
        await db.cashSessions.update(session.local_id, { sync_status: "synced" });
      },
      async (reason) => {
        await db.cashSessions.update(session.local_id, { sync_status: "failed", sync_reason: reason });
      },
    );
  }

  for (const sale of pendingSales) {
    await applyOutcome(
      result,
      sale.event_id,
      async () => {
        await db.sales.update(sale.local_id, { status: "synced" });
      },
      async (reason) => {
        await db.sales.update(sale.local_id, { status: "failed", sync_reason: reason });
      },
    );
  }

  return { pushed: events.length, accepted: result.accepted.length, rejected: result.rejected.length };
}
