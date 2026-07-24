const TOKEN_STORAGE_KEY = "pos-caisse:token";

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setToken(token: string): void {
  window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
}

export function clearToken(): void {
  window.localStorage.removeItem(TOKEN_STORAGE_KEY);
}

interface LoginResponse {
  token: string;
  user: {
    id: number;
    name: string;
    email: string;
    role: string;
    tenant_id: number;
  };
}

// Distingue "identifiants reellement invalides" (422 du backend) d'un
// probleme de connexion (backend/Neon injoignable, timeout, DNS) -- les
// deux ne doivent pas afficher le meme message a l'utilisateur, sous
// peine de le faire douter des identifiants alors que c'est un souci
// reseau transitoire (vecu en verification manuelle sur Neon).
export class InvalidCredentialsError extends Error {}
export class ConnectionError extends Error {}

export async function login(
  tenantSlug: string,
  email: string,
  password: string,
): Promise<LoginResponse> {
  const baseUrl = process.env.NEXT_PUBLIC_API_URL;

  let response: Response;
  try {
    response = await fetch(`${baseUrl}/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        tenant_slug: tenantSlug,
        email,
        password,
      }),
    });
  } catch {
    throw new ConnectionError("Impossible de joindre le serveur.");
  }

  if (response.status === 422) {
    throw new InvalidCredentialsError("Identifiants invalides.");
  }

  if (!response.ok) {
    throw new ConnectionError("Le serveur a repondu une erreur, reessaie.");
  }

  const data: LoginResponse = await response.json();
  setToken(data.token);

  return data;
}
