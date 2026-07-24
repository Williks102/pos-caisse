import { db, type LocalSale, type LocalSaleItem, type OrderMode } from "./db";

export function computeCartTotal(items: LocalSaleItem[]): number {
  return items.reduce((total, item) => total + item.qty * item.unit_price, 0);
}

export async function submitPendingSale(
  items: LocalSaleItem[],
  orderMode: OrderMode,
): Promise<LocalSale> {
  const total = computeCartTotal(items);

  const sale: LocalSale = {
    local_id: crypto.randomUUID(),
    event_id: crypto.randomUUID(),
    status: "pending",
    items,
    payments: [{ method: "cash", amount: total }],
    total,
    order_mode: orderMode,
    occurred_at: new Date().toISOString(),
  };

  await db.sales.add(sale);

  return sale;
}
