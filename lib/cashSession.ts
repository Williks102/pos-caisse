import { db, type LocalCashSession } from "./db";

export async function getOpenCashSession(outletId: number): Promise<LocalCashSession | undefined> {
  return db.cashSessions
    .where("outlet_id")
    .equals(outletId)
    .filter((cs) => cs.closed_at === null)
    .first();
}

export async function openCashSession(outletId: number, openingAmount: number): Promise<LocalCashSession> {
  const session: LocalCashSession = {
    local_id: crypto.randomUUID(),
    event_id: crypto.randomUUID(),
    outlet_id: outletId,
    sync_status: "pending",
    opening_amount: openingAmount,
    opened_at: new Date().toISOString(),
    closing_amount: null,
    closed_at: null,
  };

  await db.cashSessions.add(session);

  return session;
}

export async function closeCashSession(
  session: LocalCashSession,
  closingAmount: number,
): Promise<void> {
  await db.cashSessions.update(session.local_id, {
    closed_at: new Date().toISOString(),
    closing_amount: closingAmount,
    close_event_id: crypto.randomUUID(),
    sync_status: "pending",
  });
}
