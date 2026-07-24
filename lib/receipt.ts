const ESC = 0x1b;
const GS = 0x1d;

export interface ReceiptItem {
  qty: number;
  name: string;
  lineTotal: number;
  modifierNames: string[];
}

export interface ReceiptData {
  outletName: string;
  items: ReceiptItem[];
  total: number;
  paymentMethodLabel: string;
  orderModeLabel: string;
  occurredAt: string;
}

/**
 * Genere les octets ESC/POS d'un ticket 80mm : init, lignes texte, coupe.
 * Fonction pure et testable -- pas d'acces materiel ici (voir lib/printer.ts).
 */
export function buildReceiptBytes(receipt: ReceiptData): Uint8Array {
  const lines: string[] = [];

  lines.push(receipt.outletName);
  lines.push("--------------------------------");

  for (const item of receipt.items) {
    lines.push(`${item.qty} x ${item.name} - ${item.lineTotal} FCFA`);
    for (const modifierName of item.modifierNames) {
      lines.push(`  + ${modifierName}`);
    }
  }

  lines.push("--------------------------------");
  lines.push(`TOTAL: ${receipt.total} FCFA`);
  lines.push(`Paiement: ${receipt.paymentMethodLabel}`);
  lines.push(receipt.orderModeLabel);
  lines.push(new Date(receipt.occurredAt).toLocaleString());
  lines.push("");
  lines.push("");

  const encoder = new TextEncoder();
  const chunks: number[] = [ESC, 0x40];

  for (const line of lines) {
    chunks.push(...encoder.encode(line), 0x0a);
  }

  chunks.push(GS, 0x56, 0x00);

  return new Uint8Array(chunks);
}
