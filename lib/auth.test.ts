import { describe, expect, test, vi, beforeEach, afterEach } from "vitest";
import { login, InvalidCredentialsError, ConnectionError } from "./auth";

describe("login error handling", () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  test("throws InvalidCredentialsError on a 422 response (wrong credentials)", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ message: "Identifiants invalides." }), { status: 422 }),
    );

    await expect(login("demo", "a@b.test", "wrong")).rejects.toBeInstanceOf(
      InvalidCredentialsError,
    );
  });

  test("throws ConnectionError when the network request itself fails", async () => {
    global.fetch = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));

    await expect(login("demo", "a@b.test", "password")).rejects.toBeInstanceOf(ConnectionError);
  });

  test("throws ConnectionError on a 500 server error (not InvalidCredentialsError)", async () => {
    global.fetch = vi.fn().mockResolvedValue(new Response("Internal Server Error", { status: 500 }));

    await expect(login("demo", "a@b.test", "password")).rejects.toBeInstanceOf(ConnectionError);
  });

  test("resolves and stores the token on a successful login", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          token: "abc123",
          user: { id: 1, name: "Admin", email: "a@b.test", role: "admin", tenant_id: 1 },
        }),
        { status: 200 },
      ),
    );

    const result = await login("demo", "a@b.test", "password");
    expect(result.token).toBe("abc123");
  });
});
