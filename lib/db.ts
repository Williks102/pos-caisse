import Dexie, { type EntityTable } from "dexie";

export interface CachedProduct {
  id: number;
  sku: string;
  name: string;
  unit_price: number;
  vat_rate: string;
  stock_tracked: boolean;
}

export interface CachedOutlet {
  id: number;
  name: string;
  address: string | null;
}

export interface CachedModifierGroup {
  id: number;
  product_id: number;
  name: string;
  selection_type: "single" | "multiple";
  required: boolean;
  modifiers: { id: number; name: string; price_delta: number }[];
}

export type OrderMode = "sur_place" | "a_emporter";
export type SyncStatus = "pending" | "synced" | "failed";
export type PaymentMethod = "cash" | "orange_money" | "momo" | "wave" | "card";

export interface LocalSaleItemModifier {
  modifier_id: number;
  name_snapshot: string;
  price_delta_snapshot: number;
}

export interface LocalSaleItem {
  product_id: number;
  qty: number;
  unit_price: number;
  line_total: number;
  modifiers?: LocalSaleItemModifier[];
}

export interface LocalSalePayment {
  method: PaymentMethod;
  amount: number;
}

export interface LocalSale {
  local_id: string;
  event_id: string;
  outlet_id: number;
  cash_session_id: string;
  status: SyncStatus;
  items: LocalSaleItem[];
  payments: LocalSalePayment[];
  total: number;
  order_mode: OrderMode;
  occurred_at: string;
  sync_reason?: string;
}

export interface LocalCashSession {
  local_id: string;
  event_id: string;
  close_event_id?: string;
  outlet_id: number;
  sync_status: SyncStatus;
  sync_reason?: string;
  opening_amount: number;
  opened_at: string;
  closing_amount: number | null;
  closed_at: string | null;
}

export const db = new Dexie("pos-caisse") as Dexie & {
  products: EntityTable<CachedProduct, "id">;
  outlets: EntityTable<CachedOutlet, "id">;
  modifierGroups: EntityTable<CachedModifierGroup, "id">;
  sales: EntityTable<LocalSale, "local_id">;
  cashSessions: EntityTable<LocalCashSession, "local_id">;
};

// v1 conservee pour permettre a Dexie de migrer proprement les navigateurs
// qui ont deja une base locale sous l'ancien schema (sales sans outlet_id
// ni cash_session_id) -- ne pas la supprimer meme si le code ne s'en sert
// plus directement.
db.version(1).stores({
  products: "id, sku",
  sales: "local_id, status, occurred_at",
});

db.version(2).stores({
  products: "id, sku",
  outlets: "id",
  modifierGroups: "id, product_id",
  sales: "local_id, status, occurred_at, outlet_id, cash_session_id",
  cashSessions: "local_id, sync_status, outlet_id, closed_at",
});
