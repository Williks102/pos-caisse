# Contexte projet — pos-caisse

PWA Next.js dédiée à l'écran de caisse offline-first. Consomme l'API du backend Laravel (pos-backend, repo séparé) via Sanctum, synchronise via le contrat d'événements décrit dans les docs de référence.

**Avant toute tâche : lire aussi `AGENTS.md`** — cette version de Next.js peut différer des conventions connues, se référer à `node_modules/next/dist/docs/` avant d'écrire du code lié au framework.

## Documents de référence (à lire avant toute tâche de fond)

- `docs/preparation-finale-pos.md` — contrat d'API de sync (format d'événement, idempotence, endpoint), schéma vertical Restauration Rapide côté données
- `docs/runbook-claude-code-pos.md` — boucles de travail à suivre (plan → scaffold → test → implement → review → commit)

## Règles non négociables

- **L'écran de vente doit fonctionner réseau coupé.** Toute nouvelle fonctionnalité doit être testée en mode offline (throttling réseau) avant d'être considérée terminée.
- **Chaque vente a un `event_id` UUID généré côté client au moment de la création**, jamais régénéré, jamais réutilisé pour un autre événement.
- **Queue de sync avec retry et backoff exponentiel** — jamais de boucle infinie, jamais de perte silencieuse d'un événement en échec.
- **Montants FCFA = entier, jamais de décimale.**
- **Pas de double encaissement possible** en cas de double-clic ou de perte de connexion en plein paiement.
- **Vertical actif : Restauration Rapide.** L'écran doit gérer : sélection modificateurs (obligatoires/optionnels selon le groupe), bascule sur place/à emporter, déclenchement de l'impression ticket dès validation de la vente.
- **Module Tables / plan de salle : en pause (V2).** Ne pas l'introduire spontanément dans l'UI ou le state.
- **Édits ciblés uniquement** sur les fichiers existants.
- Un seul flux scaffoldé à la fois (vente / sync / impression / paiement) — jamais deux en parallèle dans le même cycle.
- Toute logique locale sensible (calcul panier avec modificateurs, statut pending/synced/failed) doit avoir un test Vitest écrit avant l'implémentation finale.

## Stack

Next.js 14 (PWA), Dexie.js (IndexedDB), impression ESC/POS via WebUSB/WebSerial, cible device : tablette Android.
