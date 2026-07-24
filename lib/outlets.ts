import { apiFetch } from "./api";
import { db, type CachedOutlet } from "./db";

interface OutletsResponse {
  data: CachedOutlet[];
}

export async function syncOutletsFromApi(): Promise<void> {
  const { data } = await apiFetch<OutletsResponse>("/outlets");
  await db.outlets.bulkPut(data);
}

const SELECTED_OUTLET_KEY = "pos-caisse:outlet_id";

export function getSelectedOutletId(): number | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(SELECTED_OUTLET_KEY);
  return raw ? Number(raw) : null;
}

export function setSelectedOutletId(id: number): void {
  window.localStorage.setItem(SELECTED_OUTLET_KEY, String(id));
}
