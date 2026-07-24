import { describe, expect, test, vi, beforeEach } from "vitest";
import { db } from "./db";
import { openCashSession, closeCashSession } from "./cashSession";
import { submitPendingSale } from "./cart";
import * as api from "./api";

const apiFetchSpy = vi.spyOn(api, "apiFetch");

beforeEach(async () => {
  await db.sales.clear();
  await db.cashSessions.clear();
  apiFetchSpy.mockReset();
});

// Import apres les mocks pour garantir que pushPendingEvents utilise le module mocke.
const { pushPendingEvents } = await import("./sync");

describe("pushPendingEvents", () => {
  test("does nothing and returns zeros when there is nothing pending", async () => {
    const result = await pushPendingEvents();

    expect(result).toEqual({ pushed: 0, accepted: 0, rejected: 0 });
    expect(apiFetchSpy).not.toHaveBeenCalled();
  });

  test("sends a cash_session.opened envelope for a pending open session", async () => {
    const session = await openCashSession(1, 5000);
    apiFetchSpy.mockResolvedValue({ accepted: [session.event_id], rejected: [] });

    await pushPendingEvents();

    const [, options] = apiFetchSpy.mock.calls[0];
    const body = JSON.parse((options as RequestInit).body as string);
    expect(body.events).toHaveLength(1);
    expect(body.events[0]).toMatchObject({
      event_id: session.event_id,
      outlet_id: 1,
      cash_session_id: null,
      type: "cash_session.opened",
      payload: { local_id: session.local_id, opening_amount: 5000 },
    });
  });

  test("marks an accepted cash session as synced", async () => {
    const session = await openCashSession(1, 5000);
    apiFetchSpy.mockResolvedValue({ accepted: [session.event_id], rejected: [] });

    await pushPendingEvents();

    const stored = await db.cashSessions.get(session.local_id);
    expect(stored?.sync_status).toBe("synced");
  });

  test("sends a cash_session.closed envelope (with a distinct event_id) once the session is closed", async () => {
    const session = await openCashSession(1, 5000);
    apiFetchSpy.mockResolvedValue({ accepted: [session.event_id], rejected: [] });
    await pushPendingEvents();

    await closeCashSession(session, 6000);
    apiFetchSpy.mockClear();
    const closed = await db.cashSessions.get(session.local_id);
    apiFetchSpy.mockResolvedValue({ accepted: [closed!.close_event_id], rejected: [] });

    await pushPendingEvents();

    const [, options] = apiFetchSpy.mock.calls[0];
    const body = JSON.parse((options as RequestInit).body as string);
    expect(body.events[0]).toMatchObject({
      event_id: closed!.close_event_id,
      cash_session_id: session.local_id,
      type: "cash_session.closed",
      payload: { closing_amount: 6000 },
    });
  });

  test("marks an accepted sale as synced", async () => {
    const sale = await submitPendingSale(
      [{ product_id: 1, qty: 1, unit_price: 1000, line_total: 1000 }],
      "sur_place",
      1,
      "session-local-id",
    );
    apiFetchSpy.mockResolvedValue({ accepted: [sale.event_id], rejected: [] });

    await pushPendingEvents();

    const stored = await db.sales.get(sale.local_id);
    expect(stored?.status).toBe("synced");
  });

  test("marks a definitively rejected sale (retry:false) as failed with the reason, not lost", async () => {
    const sale = await submitPendingSale(
      [{ product_id: 1, qty: 1, unit_price: 1000, line_total: 1000 }],
      "sur_place",
      1,
      "session-local-id",
    );
    apiFetchSpy.mockResolvedValue({
      accepted: [],
      rejected: [{ event_id: sale.event_id, reason: "insufficient_stock", retry: false }],
    });

    await pushPendingEvents();

    const stored = await db.sales.get(sale.local_id);
    expect(stored?.status).toBe("failed");
    expect(stored?.sync_reason).toBe("insufficient_stock");
  });

  test("leaves a rejected-but-retryable sale as pending (never silently dropped)", async () => {
    const sale = await submitPendingSale(
      [{ product_id: 1, qty: 1, unit_price: 1000, line_total: 1000 }],
      "sur_place",
      1,
      "session-local-id",
    );
    apiFetchSpy.mockResolvedValue({
      accepted: [],
      rejected: [{ event_id: sale.event_id, reason: "server_busy", retry: true }],
    });

    await pushPendingEvents();

    const stored = await db.sales.get(sale.local_id);
    expect(stored?.status).toBe("pending");
  });

  test("propagates a network failure so the caller can back off (no silent swallow)", async () => {
    await submitPendingSale(
      [{ product_id: 1, qty: 1, unit_price: 1000, line_total: 1000 }],
      "sur_place",
      1,
      "session-local-id",
    );
    apiFetchSpy.mockRejectedValue(new TypeError("Failed to fetch"));

    await expect(pushPendingEvents()).rejects.toThrow();
  });
});
