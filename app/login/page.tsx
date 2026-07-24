"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { login, InvalidCredentialsError, ConnectionError } from "@/lib/auth";

export default function LoginPage() {
  const router = useRouter();
  const [tenantSlug, setTenantSlug] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;

    setSubmitting(true);
    setError(null);

    try {
      await login(tenantSlug, email, password);
      router.push("/caisse");
    } catch (err) {
      if (err instanceof InvalidCredentialsError) {
        setError("Identifiants invalides.");
      } else if (err instanceof ConnectionError) {
        setError("Connexion au serveur impossible. Verifie ta connexion et reessaie.");
      } else {
        setError("Une erreur inattendue est survenue.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-1 items-center justify-center bg-zinc-50 px-4">
      <form
        onSubmit={handleSubmit}
        className="flex w-full max-w-sm flex-col gap-4 rounded-lg bg-white p-8 shadow"
      >
        <h1 className="text-xl font-semibold text-zinc-900">Connexion caisse</h1>

        <label className="flex flex-col gap-1 text-sm text-zinc-700">
          Établissement (slug)
          <input
            className="rounded border border-zinc-300 px-3 py-2"
            value={tenantSlug}
            onChange={(e) => setTenantSlug(e.target.value)}
            required
          />
        </label>

        <label className="flex flex-col gap-1 text-sm text-zinc-700">
          Email
          <input
            type="email"
            className="rounded border border-zinc-300 px-3 py-2"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </label>

        <label className="flex flex-col gap-1 text-sm text-zinc-700">
          Mot de passe
          <input
            type="password"
            className="rounded border border-zinc-300 px-3 py-2"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <button
          type="submit"
          disabled={submitting}
          className="rounded bg-zinc-900 py-2 text-white disabled:opacity-50"
        >
          {submitting ? "Connexion..." : "Se connecter"}
        </button>
      </form>
    </div>
  );
}
