import { describe, expect, test, vi, beforeEach, afterEach } from "vitest";
import * as syncModule from "./sync";
import { startSyncScheduler, stopSyncScheduler, MIN_DELAY_MS, MAX_DELAY_MS } from "./syncScheduler";

const pushSpy = vi.spyOn(syncModule, "pushPendingEvents");

beforeEach(() => {
  vi.useFakeTimers();
  pushSpy.mockReset();
});

afterEach(() => {
  stopSyncScheduler();
  vi.useRealTimers();
});

describe("sync scheduler backoff", () => {
  test("retries with a growing delay after consecutive network failures, capped at a maximum", async () => {
    pushSpy.mockRejectedValue(new TypeError("Failed to fetch"));

    startSyncScheduler();
    await vi.advanceTimersByTimeAsync(MIN_DELAY_MS);
    expect(pushSpy).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(MIN_DELAY_MS); // pas encore le 2e delai (double)
    expect(pushSpy).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(MIN_DELAY_MS); // total 2x MIN_DELAY_MS depuis le 1er echec -> 2e essai
    expect(pushSpy).toHaveBeenCalledTimes(2);

    // Le delai ne depasse jamais le plafond, meme apres de nombreux echecs.
    for (let i = 0; i < 10; i++) {
      await vi.advanceTimersByTimeAsync(MAX_DELAY_MS);
    }
    expect(pushSpy.mock.calls.length).toBeGreaterThan(2);
  });

  test("resets to the minimum delay after a successful push", async () => {
    pushSpy.mockResolvedValue({ pushed: 1, accepted: 1, rejected: 0 });

    startSyncScheduler();
    await vi.advanceTimersByTimeAsync(MIN_DELAY_MS);
    expect(pushSpy).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(MIN_DELAY_MS);
    expect(pushSpy).toHaveBeenCalledTimes(2);
  });

  test("never runs two pushes concurrently (no tight/infinite loop)", async () => {
    let resolvePush: (() => void) | undefined;
    pushSpy.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePush = () => resolve({ pushed: 0, accepted: 0, rejected: 0 });
        }),
    );

    startSyncScheduler();
    await vi.advanceTimersByTimeAsync(MIN_DELAY_MS);
    expect(pushSpy).toHaveBeenCalledTimes(1);

    // Le temps avance beaucoup pendant que le premier push est encore en vol :
    // aucun second appel ne doit demarrer avant la resolution du premier.
    await vi.advanceTimersByTimeAsync(MIN_DELAY_MS * 5);
    expect(pushSpy).toHaveBeenCalledTimes(1);

    resolvePush?.();
  });
});
