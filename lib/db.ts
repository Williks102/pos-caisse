import Dexie, { type EntityTable } from "dexie";

export interface CachedProduct {
  id: number;
  sku: string;
  name: string;
  unit_price: number;
  vat_rate: string;
  stock_tracked: boolean;
}

export type OrderMode = "sur_place" | "a_emporter";
export type SaleStatus = "pending" | "synced" | "failed";

export interface LocalSaleItem {
  product_id: number;
  qty: number;
  unit_price: number;
  line_total: number;
}

export interface LocalSalePayment {
  method: "cash";
  amount: number;
}

export interface LocalSale {
  local_id: string;
  event_id: string;
  status: SaleStatus;
  items: LocalSaleItem[];
  payments: LocalSalePayment[];
  total: number;
  order_mode: OrderMode;
  occurred_at: string;
}

export const db = new Dexie("pos-caisse") as Dexie & {
  products: EntityTable<CachedProduct, "id">;
  sales: EntityTable<LocalSale, "local_id">;
};

db.version(1).stores({
  products: "id, sku",
  sales: "local_id, status, occurred_at",
});
