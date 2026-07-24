import { pushPendingEvents } from "./sync";

export const MIN_DELAY_MS = 3000;
export const MAX_DELAY_MS = 5 * 60 * 1000;

let currentDelay = MIN_DELAY_MS;
let timer: ReturnType<typeof setTimeout> | null = null;
let started = false;

async function tick(): Promise<void> {
  try {
    await pushPendingEvents();
    currentDelay = MIN_DELAY_MS;
  } catch {
    // Erreur reseau (backend/Neon injoignable) : on recule exponentiellement,
    // plafonne, jamais de boucle serree ni de perte d'evenement (les
    // elements restent "pending" en base, pushPendingEvents les retentera).
    currentDelay = Math.min(currentDelay * 2, MAX_DELAY_MS);
  } finally {
    // Le prochain timer n'est arme qu'une fois ce passage termine : jamais
    // deux pushes en vol en meme temps.
    timer = setTimeout(tick, currentDelay);
  }
}

export function startSyncScheduler(): void {
  if (started) return;
  started = true;
  currentDelay = MIN_DELAY_MS;
  timer = setTimeout(tick, currentDelay);

  if (typeof window !== "undefined") {
    window.addEventListener("online", triggerSyncNow);
  }
}

export function triggerSyncNow(): void {
  if (timer) clearTimeout(timer);
  currentDelay = MIN_DELAY_MS;
  timer = setTimeout(tick, 0);
}

export function stopSyncScheduler(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  started = false;
  if (typeof window !== "undefined") {
    window.removeEventListener("online", triggerSyncNow);
  }
}
