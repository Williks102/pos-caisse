import { db, type LocalSale, type LocalSaleItem, type OrderMode, type PaymentMethod } from "./db";

export function computeCartTotal(items: LocalSaleItem[]): number {
  return items.reduce((total, item) => total + item.qty * item.unit_price, 0);
}

export async function submitPendingSale(
  items: LocalSaleItem[],
  orderMode: OrderMode,
  outletId: number,
  cashSessionId: string,
  paymentMethod: PaymentMethod = "cash",
): Promise<LocalSale> {
  const total = computeCartTotal(items);

  const sale: LocalSale = {
    local_id: crypto.randomUUID(),
    event_id: crypto.randomUUID(),
    outlet_id: outletId,
    cash_session_id: cashSessionId,
    status: "pending",
    items,
    payments: [{ method: paymentMethod, amount: total }],
    total,
    order_mode: orderMode,
    occurred_at: new Date().toISOString(),
  };

  await db.sales.add(sale);

  return sale;
}
