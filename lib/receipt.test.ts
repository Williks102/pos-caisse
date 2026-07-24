import { describe, expect, test } from "vitest";
import { buildReceiptBytes, type ReceiptData } from "./receipt";

const receipt: ReceiptData = {
  outletName: "Snack Plateau",
  items: [
    { qty: 2, name: "Riz sauce", lineTotal: 3000, modifierNames: [] },
    { qty: 1, name: "Poulet braise", lineTotal: 3000, modifierNames: ["Extra fromage"] },
  ],
  total: 6000,
  paymentMethodLabel: "Especes",
  orderModeLabel: "Sur place",
  occurredAt: "2026-07-24T12:00:00.000Z",
};

function bytesToText(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

describe("buildReceiptBytes", () => {
  test("starts with the ESC/POS init sequence (ESC @)", () => {
    const bytes = buildReceiptBytes(receipt);

    expect(bytes[0]).toBe(0x1b);
    expect(bytes[1]).toBe(0x40);
  });

  test("ends with the cut command (GS V 0)", () => {
    const bytes = buildReceiptBytes(receipt);

    expect(bytes.slice(-3)).toEqual(new Uint8Array([0x1d, 0x56, 0x00]));
  });

  test("includes outlet name, items, modifiers, total and payment method as text", () => {
    const text = bytesToText(buildReceiptBytes(receipt));

    expect(text).toContain("Snack Plateau");
    expect(text).toContain("Riz sauce");
    expect(text).toContain("Poulet braise");
    expect(text).toContain("Extra fromage");
    expect(text).toContain("6000");
    expect(text).toContain("Especes");
    expect(text).toContain("Sur place");
  });

  test("is deterministic for the same input (no random/time-of-print artifacts in content)", () => {
    const a = buildReceiptBytes(receipt);
    const b = buildReceiptBytes(receipt);

    expect(a).toEqual(b);
  });
});
