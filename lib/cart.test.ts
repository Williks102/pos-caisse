import { describe, expect, test, beforeEach } from "vitest";
import { computeCartTotal, submitPendingSale, buildCartItem } from "./cart";
import { db, type LocalSaleItem, type CachedProduct } from "./db";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

beforeEach(async () => {
  await db.sales.clear();
});

describe("computeCartTotal", () => {
  test("sums line_total across multiple lines", () => {
    const items: LocalSaleItem[] = [
      { product_id: 1, qty: 2, unit_price: 1500, line_total: 3000 },
      { product_id: 2, qty: 1, unit_price: 500, line_total: 500 },
    ];

    expect(computeCartTotal(items)).toBe(3500);
  });

  test("returns 0 for an empty cart", () => {
    expect(computeCartTotal([])).toBe(0);
  });

  test("always returns an integer (FCFA, no decimals)", () => {
    const items: LocalSaleItem[] = [
      { product_id: 1, qty: 3, unit_price: 1000, line_total: 3000 },
    ];

    expect(Number.isInteger(computeCartTotal(items))).toBe(true);
  });

  test("uses line_total (which may include modifier deltas), not qty * unit_price", () => {
    const items: LocalSaleItem[] = [
      {
        product_id: 1,
        qty: 2,
        unit_price: 1500,
        line_total: 4000, // (1500 + 500 de modificateur) * 2
        modifiers: [{ modifier_id: 1, name_snapshot: "Extra fromage", price_delta_snapshot: 500 }],
      },
    ];

    expect(computeCartTotal(items)).toBe(4000);
  });
});

describe("buildCartItem", () => {
  const product: CachedProduct = {
    id: 1, sku: "RIZ", name: "Riz sauce", unit_price: 1500, vat_rate: "18.00", stock_tracked: true,
  };

  test("with no modifiers, line_total is qty * unit_price", () => {
    const item = buildCartItem(product, 2, []);

    expect(item.unit_price).toBe(1500);
    expect(item.line_total).toBe(3000);
    expect(item.modifiers).toEqual([]);
  });

  test("adds the sum of modifier price_delta into line_total, once per unit", () => {
    const item = buildCartItem(product, 2, [
      { id: 10, name: "Extra fromage", price_delta: 500 },
      { id: 11, name: "Sans oignon", price_delta: 0 },
    ]);

    // unit_price reste le prix catalogue ; line_total integre les deltas * qty.
    expect(item.unit_price).toBe(1500);
    expect(item.line_total).toBe((1500 + 500 + 0) * 2);
  });

  test("snapshots modifier name and price_delta at the moment of adding to cart", () => {
    const item = buildCartItem(product, 1, [{ id: 10, name: "Extra fromage", price_delta: 500 }]);

    expect(item.modifiers).toEqual([
      { modifier_id: 10, name_snapshot: "Extra fromage", price_delta_snapshot: 500 },
    ]);
  });

  test("line_total is always an integer (FCFA)", () => {
    const item = buildCartItem(product, 3, [{ id: 10, name: "Extra fromage", price_delta: 500 }]);

    expect(Number.isInteger(item.line_total)).toBe(true);
  });
});

describe("submitPendingSale", () => {
  const items: LocalSaleItem[] = [
    { product_id: 1, qty: 1, unit_price: 1500, line_total: 1500 },
  ];

  test("generates a distinct event_id and local_id in UUID format", async () => {
    const sale = await submitPendingSale(items, "a_emporter", 1, "cash-session-local-id");

    expect(sale.event_id).toMatch(UUID_RE);
    expect(sale.local_id).toMatch(UUID_RE);
    expect(sale.event_id).not.toBe(sale.local_id);
  });

  test("never reuses the same event_id/local_id across two successive sales", async () => {
    const first = await submitPendingSale(items, "a_emporter", 1, "cash-session-local-id");
    const second = await submitPendingSale(items, "a_emporter", 1, "cash-session-local-id");

    expect(first.event_id).not.toBe(second.event_id);
    expect(first.local_id).not.toBe(second.local_id);
  });

  test("persists the sale with status pending, never synced", async () => {
    const sale = await submitPendingSale(items, "sur_place", 1, "cash-session-local-id");

    expect(sale.status).toBe("pending");

    const stored = await db.sales.get(sale.local_id);
    expect(stored?.status).toBe("pending");
  });

  test("carries outlet_id, cash_session_id and defaults payment method to cash", async () => {
    const sale = await submitPendingSale(items, "sur_place", 7, "session-abc");

    expect(sale.outlet_id).toBe(7);
    expect(sale.cash_session_id).toBe("session-abc");
    expect(sale.payments).toEqual([{ method: "cash", amount: 1500 }]);
  });

  test("two overlapping calls each persist their own row without clobbering the other", async () => {
    const [first, second] = await Promise.all([
      submitPendingSale(items, "sur_place", 1, "cash-session-local-id"),
      submitPendingSale(items, "a_emporter", 1, "cash-session-local-id"),
    ]);

    expect(first.local_id).not.toBe(second.local_id);

    const count = await db.sales.count();
    expect(count).toBe(2);
  });
});
