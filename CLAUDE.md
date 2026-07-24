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

Next.js 16 (le scaffold initial a tiré la version courante, pas 14 comme prévu au départ — même écart que pos-backend avec Laravel), Dexie.js (IndexedDB), impression ESC/POS via WebUSB/WebSerial, cible device : tablette Android.

## Notes d'implémentation (pièges déjà rencontrés, ne pas les redécouvrir)

- **Port 8000 déjà occupé sur cette machine de dev** par un autre projet Laravel sans rapport (`TMS-project/tms-backend`) qui tourne en permanence. `NEXT_PUBLIC_API_URL` (`.env.local`) pointe sur `http://localhost:8123/api` — c'est le port utilisé par convention dans ce projet pour `php artisan serve` côté pos-backend, ne pas revenir à 8000.
- **Ne jamais lancer deux `npm install` en parallèle dans ce dossier.** Deux installs concurrents sur le même `package.json`/`package-lock.json`/`node_modules` se marchent dessus silencieusement (l'un peut écraser le résultat de l'autre sans erreur visible) — installer les dépendances une par une, séquentiellement.
- **Vitest sur cette machine Windows** : le pool par défaut (`forks`) time-out au démarrage du worker ("Failed to start forks worker"). Fix déjà en place dans `vitest.config.ts` (`pool: "threads"`) — ne pas le retirer. `fake-indexeddb/auto` est requis dans `vitest.setup.ts` pour que Dexie fonctionne sous jsdom.
- **Turbopack (`next dev`) compile les routes à la demande.** La toute première navigation vers une route donnée après un démarrage à froid du serveur peut prendre 20-45s (surtout `/caisse`, qui importe Dexie/dexie-react-hooks) — un test qui timeout à 10-15s sur une première visite n'est pas forcément un bug, réessayer avec un délai plus généreux avant de creuser plus loin.
- **`npm run dev` ne transmet pas le signal d'arrêt au process `next-server` enfant** (connu, voir doc Next.js) — arrêter la commande wrapper ne suffit pas, il faut tuer le PID réel (visible dans l'erreur "Another next dev server is already running" si on relance sans avoir nettoyé, ou via `Get-NetTCPConnection -LocalPort 3000`).
- **Authentification** : token Sanctum stocké en `localStorage` (`lib/auth.ts`) — app kiosque dédiée à un seul device, pas de souci CSRF/session partagée à gérer ici.
- **Vérifié en navigateur réel (Playwright, pas juste Vitest)** : cycle complet login → catalogue chargé depuis l'API et mis en cache Dexie → panier → validation → vente visible en "pending" → catalogue toujours utilisable quand l'API backend est injoignable (requêtes bloquées, catalogue déjà en cache reste affiché). Pas de service worker/app shell offline dans ce cycle (différé) : seule la persistance des *données* via IndexedDB est couverte, pas le chargement offline de la page elle-même.
- **Dexie (`lib/db.ts`) : toujours garder les anciennes `db.version(N).stores(...)` déclarées en plus de la dernière**, même si le code ne s'en sert plus directement. Remplacer une version par la suivante sans garder l'historique casse la migration IndexedDB pour tout navigateur ayant déjà une base sous l'ancien schéma (symptôme observé : des appels API qui ne partent jamais, aucune erreur visible, `syncOutletsFromApi()` ne se déclenche simplement pas).
- **Cette session de dev tourne depuis très longtemps avec énormément de Fast Refresh accumulés** : ça a fini par corrompre le state React d'un formulaire contrôlé (les champs semblaient remplis via `inputValue()` mais la requête partait avec des valeurs vides). Symptôme réel côté utilisateur final : peu probable (un vrai rechargement de page repart propre), mais si un test/agent automatisé remplit un formulaire juste après un rechargement à froid, attendre l'hydratation complète avant d'interagir, pas juste la visibilité DOM de l'élément.
- **Processus orphelins** : `npm run dev` / `php artisan serve` / scripts Playwright lancés en arrière-plan et jamais proprement arrêtés (surtout après un crash de script) s'accumulent au fil d'une longue session et finissent par saturer la machine (compilations qui passent de 20s à 70s+). Si les temps de réponse se dégradent fortement sans raison de code apparente, vérifier `Get-Process -Name node,php` avant de chercher un bug applicatif — ne tuer que les PID qui ne correspondent à aucun port activement utilisé (`Get-NetTCPConnection -State Listen`).
- **Impression ESC/POS (`lib/printer.ts`)** : TypeScript/`lib.dom` n'inclut pas les types WebUSB par défaut — déclarations minimales ajoutées dans `lib/webusb.d.ts` (`navigator.usb`), ne pas installer un paquet `@types/w3c-web-usb` complet pour ça, la surface utilisée est petite. `navigator.usb.requestDevice()` exige un geste utilisateur explicite (bouton "Associer une imprimante", jamais appelable en arrière-plan) ; l'impression réelle après une vente utilise `getDevices()` (pas de nouvelle permission) et reste strictement best-effort — toute erreur est avalée, ne doit jamais faire échouer la vente déjà enregistrée localement. **Non vérifiable contre une vraie imprimante dans cet environnement de dev** (pas de matériel USB/série accessible) : `lib/receipt.ts` (génération des octets) est testé unitairement et déterministe, mais l'envoi réel (`lib/printer.ts`) n'a été validé qu'au niveau "ne plante jamais / se dégrade proprement si absent" — à tester sur la tablette Android cible avec l'imprimante réelle avant mise en prod.
- **Mode de paiement (`lib/payments.ts`)** : l'app enregistre seulement quelle méthode a été utilisée (cash/orange_money/momo/wave/card), il n'y a aucune intégration réelle avec une API Mobile Money — ça nécessite des identifiants sandbox (Orange Money / MoMo / Wave) que je n'ai pas dans cet environnement. Cohérent avec `preparation-finale-pos.md` section 5 qui liste ce compte sandbox comme non obtenu, prévu en phase 3.
