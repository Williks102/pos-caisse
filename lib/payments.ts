import type { PaymentMethod } from "./db";

export const PAYMENT_METHODS: { value: PaymentMethod; label: string }[] = [
  { value: "cash", label: "Especes" },
  { value: "orange_money", label: "Orange Money" },
  { value: "momo", label: "MoMo" },
  { value: "wave", label: "Wave" },
  { value: "card", label: "Carte" },
];
