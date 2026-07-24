"use client";

import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, type CachedProduct, type LocalSaleItem, type OrderMode } from "@/lib/db";
import { computeCartTotal, submitPendingSale } from "@/lib/cart";
import { syncProductsFromApi } from "@/lib/catalog";
import { PendingSales } from "./pending-sales";

export default function CaissePage() {
  const products = useLiveQuery(() => db.products.toArray(), []);
  const [cart, setCart] = useState<LocalSaleItem[]>([]);
  const [orderMode, setOrderMode] = useState<OrderMode>("sur_place");
  const [submitting, setSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState<string | null>(null);

  useEffect(() => {
    // Echec silencieux si hors-ligne : le catalogue deja en cache reste utilisable.
    syncProductsFromApi().catch(() => {});
  }, []);

  function addToCart(product: CachedProduct) {
    setCart((current) => {
      const existing = current.find((item) => item.product_id === product.id);

      if (existing) {
        return current.map((item) =>
          item.product_id === product.id
            ? { ...item, qty: item.qty + 1, line_total: (item.qty + 1) * item.unit_price }
            : item,
        );
      }

      return [
        ...current,
        {
          product_id: product.id,
          qty: 1,
          unit_price: product.unit_price,
          line_total: product.unit_price,
        },
      ];
    });
  }

  function removeFromCart(productId: number) {
    setCart((current) => current.filter((item) => item.product_id !== productId));
  }

  const total = computeCartTotal(cart);

  async function handleValidate() {
    if (submitting || cart.length === 0) return;

    setSubmitting(true);

    try {
      await submitPendingSale(cart, orderMode);
      setCart([]);
      setConfirmation("Vente enregistree localement, en attente de synchronisation.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col gap-6 p-6">
      <h1 className="text-xl font-semibold text-zinc-900">Caisse</h1>

      <div className="grid flex-1 grid-cols-1 gap-6 md:grid-cols-2">
        <section>
          <h2 className="mb-2 text-sm font-medium text-zinc-500">Produits</h2>
          <ul className="flex flex-col gap-2">
            {(products ?? []).map((product) => (
              <li key={product.id}>
                <button
                  onClick={() => addToCart(product)}
                  className="flex w-full items-center justify-between rounded border border-zinc-200 px-4 py-3 text-left hover:bg-zinc-50"
                >
                  <span>{product.name}</span>
                  <span className="text-zinc-500">{product.unit_price} FCFA</span>
                </button>
              </li>
            ))}
            {products?.length === 0 && (
              <li className="text-sm text-zinc-400">Aucun produit en cache.</li>
            )}
          </ul>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="text-sm font-medium text-zinc-500">Panier</h2>
          <ul className="flex flex-col gap-2">
            {cart.map((item) => (
              <li
                key={item.product_id}
                className="flex items-center justify-between rounded border border-zinc-200 px-4 py-2"
              >
                <span>
                  {item.qty} x {item.unit_price} FCFA
                </span>
                <button
                  onClick={() => removeFromCart(item.product_id)}
                  className="text-sm text-red-600"
                >
                  Retirer
                </button>
              </li>
            ))}
            {cart.length === 0 && <li className="text-sm text-zinc-400">Panier vide.</li>}
          </ul>

          <div className="flex gap-2">
            <button
              onClick={() => setOrderMode("sur_place")}
              className={`flex-1 rounded border px-3 py-2 text-sm ${orderMode === "sur_place" ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300"}`}
            >
              Sur place
            </button>
            <button
              onClick={() => setOrderMode("a_emporter")}
              className={`flex-1 rounded border px-3 py-2 text-sm ${orderMode === "a_emporter" ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300"}`}
            >
              À emporter
            </button>
          </div>

          <p className="text-lg font-semibold text-zinc-900">Total : {total} FCFA</p>

          <button
            onClick={handleValidate}
            disabled={submitting || cart.length === 0}
            className="rounded bg-zinc-900 py-3 text-white disabled:opacity-50"
          >
            {submitting ? "Enregistrement..." : "Valider la vente"}
          </button>

          {confirmation && <p className="text-sm text-green-700">{confirmation}</p>}
        </section>
      </div>

      <PendingSales />
    </div>
  );
}
