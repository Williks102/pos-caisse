"use client";

import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, type CachedProduct, type LocalSaleItem, type OrderMode, type PaymentMethod } from "@/lib/db";
import { computeCartTotal, submitPendingSale, buildCartItem } from "@/lib/cart";
import { syncProductsFromApi } from "@/lib/catalog";
import { syncOutletsFromApi, getSelectedOutletId, setSelectedOutletId } from "@/lib/outlets";
import { getOpenCashSession, openCashSession, closeCashSession } from "@/lib/cashSession";
import { startSyncScheduler, triggerSyncNow } from "@/lib/syncScheduler";
import { PAYMENT_METHODS } from "@/lib/payments";
import { buildReceiptBytes } from "@/lib/receipt";
import { printReceipt, isPrinterSupported, requestPrinterPairing } from "@/lib/printer";
import { PendingSales } from "./pending-sales";
import { ModifierModal } from "./modifier-modal";

interface CartLine {
  key: string;
  item: LocalSaleItem;
}

export default function CaissePage() {
  const products = useLiveQuery(() => db.products.toArray(), []);
  const outlets = useLiveQuery(() => db.outlets.toArray(), []);
  const modifierGroups = useLiveQuery(() => db.modifierGroups.toArray(), []);
  const [outletId, setOutletId] = useState<number | null>(null);
  const [openingAmount, setOpeningAmount] = useState("");
  const [closingAmount, setClosingAmount] = useState("");
  const [showCloseForm, setShowCloseForm] = useState(false);
  const [configuringProduct, setConfiguringProduct] = useState<CachedProduct | null>(null);

  const [cart, setCart] = useState<CartLine[]>([]);
  const [orderMode, setOrderMode] = useState<OrderMode>("sur_place");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [submitting, setSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState<string | null>(null);

  const openSession = useLiveQuery(
    () => (outletId ? getOpenCashSession(outletId) : undefined),
    [outletId],
  );

  useEffect(() => {
    startSyncScheduler();
    // Echec silencieux si hors-ligne : le catalogue/outlets deja en cache restent utilisables.
    syncProductsFromApi().catch(() => {});
    syncOutletsFromApi().catch(() => {});
    setOutletId(getSelectedOutletId());
  }, []);

  // Auto-selection du seul outlet disponible si aucun n'est encore choisi.
  useEffect(() => {
    if (outletId === null && outlets && outlets.length === 1) {
      setSelectedOutletId(outlets[0].id);
      setOutletId(outlets[0].id);
    }
  }, [outletId, outlets]);

  function chooseOutlet(id: number) {
    setSelectedOutletId(id);
    setOutletId(id);
  }

  async function handleOpenSession(event: React.FormEvent) {
    event.preventDefault();
    if (!outletId) return;

    await openCashSession(outletId, Number(openingAmount));
    setOpeningAmount("");
    triggerSyncNow();
  }

  async function handleCloseSession(event: React.FormEvent) {
    event.preventDefault();
    if (!openSession) return;

    await closeCashSession(openSession, Number(closingAmount));
    setClosingAmount("");
    setShowCloseForm(false);
    triggerSyncNow();
  }

  function productModifierGroups(productId: number) {
    return (modifierGroups ?? []).filter((g) => g.product_id === productId);
  }

  function addToCart(product: CachedProduct) {
    const groups = productModifierGroups(product.id);

    if (groups.length > 0) {
      setConfiguringProduct(product);
      return;
    }

    setCart((current) => {
      // Sans modificateurs, on regroupe simplement en incrementant la quantite.
      const existing = current.find(
        (line) => line.item.product_id === product.id && line.item.modifiers?.length === 0,
      );

      if (existing) {
        return current.map((line) =>
          line.key === existing.key
            ? { ...line, item: buildCartItem(product, line.item.qty + 1, []) }
            : line,
        );
      }

      return [...current, { key: crypto.randomUUID(), item: buildCartItem(product, 1, []) }];
    });
  }

  function confirmModifiers(item: LocalSaleItem) {
    setCart((current) => [...current, { key: crypto.randomUUID(), item }]);
    setConfiguringProduct(null);
  }

  function removeFromCart(key: string) {
    setCart((current) => current.filter((line) => line.key !== key));
  }

  const total = computeCartTotal(cart.map((line) => line.item));

  async function handleValidate() {
    if (submitting || cart.length === 0 || !outletId || !openSession) return;

    setSubmitting(true);

    try {
      const sale = await submitPendingSale(
        cart.map((line) => line.item),
        orderMode,
        outletId,
        openSession.local_id,
        paymentMethod,
      );

      const outletName = outlets?.find((o) => o.id === outletId)?.name ?? "";
      const paymentLabel = PAYMENT_METHODS.find((p) => p.value === paymentMethod)?.label ?? paymentMethod;
      const receiptBytes = buildReceiptBytes({
        outletName,
        items: cart.map(({ item }) => ({
          qty: item.qty,
          name: (products ?? []).find((p) => p.id === item.product_id)?.name ?? `#${item.product_id}`,
          lineTotal: item.line_total,
          modifierNames: (item.modifiers ?? []).map((m) => m.name_snapshot),
        })),
        total: sale.total,
        paymentMethodLabel: paymentLabel,
        orderModeLabel: orderMode === "sur_place" ? "Sur place" : "A emporter",
        occurredAt: sale.occurred_at,
      });
      // Impression best-effort : ne doit jamais faire echouer la vente,
      // deja enregistree localement au moment ou on arrive ici.
      printReceipt(receiptBytes).catch(() => {});

      setCart([]);
      setConfirmation("Vente enregistree localement, en attente de synchronisation.");
      triggerSyncNow();
    } finally {
      setSubmitting(false);
    }
  }

  if (outletId === null) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6">
        <h1 className="text-xl font-semibold text-zinc-900">Choisir le point de vente</h1>
        <ul className="flex w-full max-w-sm flex-col gap-2">
          {(outlets ?? []).map((outlet) => (
            <li key={outlet.id}>
              <button
                onClick={() => chooseOutlet(outlet.id)}
                className="w-full rounded border border-zinc-300 px-4 py-3 text-left hover:bg-zinc-50"
              >
                {outlet.name}
              </button>
            </li>
          ))}
          {outlets?.length === 0 && (
            <li className="text-sm text-zinc-400">Aucun point de vente en cache (connexion requise la 1ere fois).</li>
          )}
        </ul>
      </div>
    );
  }

  if (!openSession) {
    return (
      <div className="flex flex-1 items-center justify-center bg-zinc-50 px-4">
        <form
          onSubmit={handleOpenSession}
          className="flex w-full max-w-sm flex-col gap-4 rounded-lg bg-white p-8 shadow"
        >
          <h1 className="text-xl font-semibold text-zinc-900">Ouvrir la caisse</h1>
          <label className="flex flex-col gap-1 text-sm text-zinc-700">
            Fond de caisse (FCFA)
            <input
              type="number"
              min="0"
              step="1"
              className="rounded border border-zinc-300 px-3 py-2"
              value={openingAmount}
              onChange={(e) => setOpeningAmount(e.target.value)}
              required
            />
          </label>
          <button type="submit" className="rounded bg-zinc-900 py-2 text-white">
            Ouvrir la caisse
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col gap-6 p-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-zinc-900">Caisse</h1>
        <div className="flex items-center gap-3 text-sm text-zinc-500">
          <span>Session ouverte ({openSession.opening_amount} FCFA)</span>
          {isPrinterSupported() && (
            <button onClick={() => requestPrinterPairing()} className="text-zinc-700 underline">
              Associer une imprimante
            </button>
          )}
          <button onClick={() => setShowCloseForm(true)} className="text-red-600">
            Fermer la caisse
          </button>
        </div>
      </div>

      {showCloseForm && (
        <form onSubmit={handleCloseSession} className="flex items-end gap-3 rounded border border-zinc-200 p-4">
          <label className="flex flex-col gap-1 text-sm text-zinc-700">
            Montant de fermeture (FCFA)
            <input
              type="number"
              min="0"
              step="1"
              className="rounded border border-zinc-300 px-3 py-2"
              value={closingAmount}
              onChange={(e) => setClosingAmount(e.target.value)}
              required
            />
          </label>
          <button type="submit" className="rounded bg-zinc-900 px-4 py-2 text-white">
            Confirmer
          </button>
          <button type="button" onClick={() => setShowCloseForm(false)} className="px-4 py-2 text-sm text-zinc-500">
            Annuler
          </button>
        </form>
      )}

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
            {cart.map(({ key, item }) => (
              <li
                key={key}
                className="flex items-center justify-between rounded border border-zinc-200 px-4 py-2"
              >
                <span>
                  {item.qty} x {item.unit_price} FCFA
                  {item.modifiers && item.modifiers.length > 0 && (
                    <span className="ml-2 text-xs text-zinc-500">
                      ({item.modifiers.map((m) => m.name_snapshot).join(", ")})
                    </span>
                  )}
                  {" = "}
                  {item.line_total} FCFA
                </span>
                <button onClick={() => removeFromCart(key)} className="text-sm text-red-600">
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

          <div>
            <p className="mb-1 text-sm font-medium text-zinc-500">Mode de paiement</p>
            <div className="grid grid-cols-2 gap-2">
              {PAYMENT_METHODS.map(({ value, label }) => (
                <button
                  key={value}
                  onClick={() => setPaymentMethod(value)}
                  className={`rounded border px-3 py-2 text-sm ${paymentMethod === value ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300"}`}
                >
                  {label}
                </button>
              ))}
            </div>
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

      {configuringProduct && (
        <ModifierModal
          product={configuringProduct}
          groups={productModifierGroups(configuringProduct.id)}
          onConfirm={confirmModifiers}
          onCancel={() => setConfiguringProduct(null)}
        />
      )}
    </div>
  );
}
