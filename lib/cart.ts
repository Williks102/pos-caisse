import {
  db,
  type CachedProduct,
  type LocalSale,
  type LocalSaleItem,
  type LocalSaleItemModifier,
  type OrderMode,
  type PaymentMethod,
} from "./db";

export function computeCartTotal(items: LocalSaleItem[]): number {
  return items.reduce((total, item) => total + item.line_total, 0);
}

interface SelectableModifier {
  id: number;
  name: string;
  price_delta: number;
}

export function buildCartItem(
  product: CachedProduct,
  qty: number,
  selectedModifiers: SelectableModifier[],
): LocalSaleItem {
  const modifiers: LocalSaleItemModifier[] = selectedModifiers.map((m) => ({
    modifier_id: m.id,
    name_snapshot: m.name,
    price_delta_snapshot: m.price_delta,
  }));

  const modifiersDelta = modifiers.reduce((sum, m) => sum + m.price_delta_snapshot, 0);

  return {
    product_id: product.id,
    qty,
    unit_price: product.unit_price,
    line_total: (product.unit_price + modifiersDelta) * qty,
    modifiers,
  };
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
