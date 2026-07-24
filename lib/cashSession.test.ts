import { describe, expect, test, beforeEach } from "vitest";
import { openCashSession, closeCashSession, getOpenCashSession } from "./cashSession";
import { db } from "./db";

beforeEach(async () => {
  await db.cashSessions.clear();
});

describe("openCashSession", () => {
  test("creates a session with closed_at null and sync_status pending", async () => {
    const session = await openCashSession(1, 5000);

    expect(session.closed_at).toBeNull();
    expect(session.sync_status).toBe("pending");
    expect(session.opening_amount).toBe(5000);
    expect(session.outlet_id).toBe(1);
  });

  test("generates a UUID event_id and local_id, never reused across sessions", async () => {
    const a = await openCashSession(1, 5000);
    const b = await openCashSession(1, 5000);

    expect(a.local_id).not.toBe(b.local_id);
    expect(a.event_id).not.toBe(b.event_id);
  });
});

describe("getOpenCashSession", () => {
  test("returns the session with closed_at null for the given outlet", async () => {
    const session = await openCashSession(1, 5000);

    const found = await getOpenCashSession(1);
    expect(found?.local_id).toBe(session.local_id);
  });

  test("returns undefined once the session is closed", async () => {
    const session = await openCashSession(1, 5000);
    await closeCashSession(session, 6000);

    const found = await getOpenCashSession(1);
    expect(found).toBeUndefined();
  });

  test("does not return a session belonging to another outlet", async () => {
    await openCashSession(1, 5000);

    const found = await getOpenCashSession(2);
    expect(found).toBeUndefined();
  });
});

describe("closeCashSession", () => {
  test("sets closed_at, closing_amount, and generates a distinct close_event_id", async () => {
    const session = await openCashSession(1, 5000);
    await closeCashSession(session, 7000);

    const stored = await db.cashSessions.get(session.local_id);
    expect(stored?.closed_at).not.toBeNull();
    expect(stored?.closing_amount).toBe(7000);
    expect(stored?.close_event_id).toBeDefined();
    expect(stored?.close_event_id).not.toBe(session.event_id);
  });

  test("resets sync_status to pending so the close event gets pushed", async () => {
    const session = await openCashSession(1, 5000);
    await db.cashSessions.update(session.local_id, { sync_status: "synced" });

    await closeCashSession(session, 7000);

    const stored = await db.cashSessions.get(session.local_id);
    expect(stored?.sync_status).toBe("pending");
  });
});
