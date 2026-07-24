"use client";

import { useState } from "react";
import type { CachedModifierGroup, CachedProduct } from "@/lib/db";
import { buildCartItem } from "@/lib/cart";
import type { LocalSaleItem } from "@/lib/db";

interface Props {
  product: CachedProduct;
  groups: CachedModifierGroup[];
  onConfirm: (item: LocalSaleItem) => void;
  onCancel: () => void;
}

export function ModifierModal({ product, groups, onConfirm, onCancel }: Props) {
  const [selections, setSelections] = useState<Record<number, number[]>>({});

  function toggle(group: CachedModifierGroup, modifierId: number) {
    setSelections((current) => {
      const currentForGroup = current[group.id] ?? [];

      if (group.selection_type === "single") {
        return { ...current, [group.id]: [modifierId] };
      }

      const next = currentForGroup.includes(modifierId)
        ? currentForGroup.filter((id) => id !== modifierId)
        : [...currentForGroup, modifierId];

      return { ...current, [group.id]: next };
    });
  }

  const missingRequired = groups.filter(
    (g) => g.required && (selections[g.id] ?? []).length === 0,
  );

  function handleConfirm() {
    if (missingRequired.length > 0) return;

    const selectedModifiers = groups.flatMap((g) =>
      (selections[g.id] ?? []).map((id) => g.modifiers.find((m) => m.id === id)!),
    );

    onConfirm(buildCartItem(product, 1, selectedModifiers));
  }

  return (
    <div className="fixed inset-0 z-10 flex items-center justify-center bg-black/40 p-4">
      <div className="flex w-full max-w-sm flex-col gap-4 rounded-lg bg-white p-6 shadow-lg">
        <h2 className="text-lg font-semibold text-zinc-900">{product.name}</h2>

        {groups.map((group) => (
          <div key={group.id}>
            <p className="mb-1 text-sm font-medium text-zinc-700">
              {group.name} {group.required && <span className="text-red-600">*</span>}
            </p>
            <div className="flex flex-col gap-1">
              {group.modifiers.map((modifier) => {
                const checked = (selections[group.id] ?? []).includes(modifier.id);

                return (
                  <label
                    key={modifier.id}
                    className="flex items-center justify-between rounded border border-zinc-200 px-3 py-2 text-sm"
                  >
                    <span className="flex items-center gap-2">
                      <input
                        type={group.selection_type === "single" ? "radio" : "checkbox"}
                        name={`group-${group.id}`}
                        checked={checked}
                        onChange={() => toggle(group, modifier.id)}
                      />
                      {modifier.name}
                    </span>
                    {modifier.price_delta !== 0 && <span>+{modifier.price_delta} FCFA</span>}
                  </label>
                );
              })}
            </div>
          </div>
        ))}

        <div className="flex gap-2">
          <button onClick={onCancel} className="flex-1 rounded border border-zinc-300 py-2 text-sm">
            Annuler
          </button>
          <button
            onClick={handleConfirm}
            disabled={missingRequired.length > 0}
            className="flex-1 rounded bg-zinc-900 py-2 text-sm text-white disabled:opacity-50"
          >
            Ajouter au panier
          </button>
        </div>
      </div>
    </div>
  );
}
