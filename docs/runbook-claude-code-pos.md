# Runbook Claude Code — Projet POS (Laravel monolithe + PWA caisse Next.js)

## 0. Règles permanentes (à rappeler à Claude Code en début de session si besoin)

- **Jamais toucher au core et à un module vertical dans le même cycle.**
- **Jamais toucher au backend Laravel et à la PWA caisse dans le même cycle.** Ce sont deux repos/dossiers distincts avec deux boucles séparées.
- **Édits ciblés, pas de réécriture de fichiers existants**, sauf demande explicite.
- **Toute somme d'argent en FCFA = entier, jamais de décimale.** Vérifier ce point à chaque review touchant paiement/stock/caisse.
- **Tout endpoint API doit vérifier `tenant_id`.** Aucune exception, même en phase mono-client.
- Un commit = une capacité testée + review passée. Pas de commit "WIP".

---

## 1. Setup initial (une seule fois)

```
1. Créer les deux projets (pos-backend, pos-caisse) séparément
2. pos-backend : laravel new + sanctum + config Neon Postgres
3. pos-caisse : create-next-app + Dexie.js + config PWA (manifest, service worker)
4. Committer le squelette vide avant toute logique métier
```

Demander à Claude Code, en mode **plan seul** (pas d'écriture) :
> "Propose la structure de migrations core (tenants, users, outlets, products, sales, sale_items, payments, cash_sessions, stock_movements, sync_log) avec les relations et contraintes. Ne rien écrire, juste le plan."

Valider le plan avant de laisser écrire.

---

## 2. Boucle Backend (Laravel)

À utiliser pour : migrations, modèles, contrôleurs API, Livewire back-office, jobs de sync, règles métier.

```
ÉTAPE 1 — PLAN
  Prompt type : "Je veux implémenter [user story précise]. 
  Liste les fichiers à créer/modifier, sans écrire de code."
  → Valider ou corriger le plan avant de continuer.

ÉTAPE 2 — SCAFFOLD
  "Génère la migration + le modèle + le contrôleur pour [capacité]."
  → Un seul module à la fois (core OU vertical, jamais les deux).

ÉTAPE 3 — TEST FIRST
  Pour toute règle sensible (calcul monnaie, verrouillage stock, 
  isolation tenant, résolution de conflit sync) :
  "Écris le test Pest AVANT l'implémentation finale pour [règle]."
  → Le test doit échouer en premier (rouge), c'est normal.

ÉTAPE 4 — IMPLEMENT
  "Implémente jusqu'à ce que les tests passent. 
  Édits ciblés uniquement, ne réécris pas les fichiers existants."

ÉTAPE 5 — REVIEW
  /code-review ultra
  Checklist à vérifier manuellement en plus de la review auto :
    [ ] tenant_id filtré sur chaque requête
    [ ] montants en entier (pas de float sur du FCFA)
    [ ] gestion d'erreur sur les jobs de sync (pas de fail silencieux)
    [ ] pas de N+1 sur les endpoints consommés par la caisse (latence critique)

ÉTAPE 6 — COMMIT
  Message : "feat(core|vertical|sync): [capacité testée]"

ÉTAPE 7 — RETOUR PLAN
  Boucle suivante. Tous les 3-4 loops, relire l'archi globale :
  "Résume les modules core et vertical actuels. Y a-t-il eu 
  dérive du modèle prévu ?"
```

---

## 3. Boucle Frontend caisse (Next.js PWA)

À utiliser pour : écran de vente, sync queue, impression, mode offline.

```
ÉTAPE 1 — PLAN
  "Je veux implémenter [user story, ex: vente offline 3 articles 
  + paiement cash + impression ticket]. Liste les fichiers 
  à créer/modifier, sans écrire de code."

ÉTAPE 2 — SCAFFOLD
  Un flux à la fois : vente / sync / impression / paiement.
  Ne jamais scaffolder deux flux en parallèle.

ÉTAPE 3 — TEST FIRST
  Pour la logique locale sensible (calcul panier, calcul monnaie 
  à rendre, gestion du statut pending/synced/failed) :
  "Écris le test Vitest AVANT l'implémentation."

ÉTAPE 4 — IMPLEMENT
  Idem backend : édits ciblés.

ÉTAPE 5 — REVIEW
  /code-review ultra
  Checklist spécifique caisse :
    [ ] l'écran fonctionne réseau coupé (tester en throttling offline)
    [ ] chaque vente a un UUID local généré côté client
    [ ] la queue de sync retry avec backoff, pas de boucle infinie
    [ ] pas de double encaissement possible en cas de double-clic

ÉTAPE 6 — COMMIT
ÉTAPE 7 — RETOUR PLAN
```

---

## 4. Boucle Sync (le point le plus fragile — traitement à part)

La synchronisation touche les deux côtés (Next.js émet, Laravel reçoit), donc elle mérite sa propre boucle isolée, à ne lancer qu'une fois les deux côtés stables individuellement.

```
1. Définir le contrat d'API de sync AVANT de coder les deux côtés :
   format de l'événement, idempotence (rejouer un événement déjà 
   reçu ne doit rien casser), ordre de traitement.

2. Implémenter côté Laravel : endpoint de réception + SyncResolver.
   Tester avec des événements dupliqués, désordonnés, en conflit 
   (deux caisses vendent le dernier article en stock hors ligne).

3. Implémenter côté Next.js : queue + retry.
   Tester la coupure réseau en plein milieu d'une vente.

4. Test d'intégration : simuler 3 caisses offline qui reviennent 
   en ligne simultanément avec des ventes qui se chevauchent 
   sur le même produit en stock limité.

5. Review dédiée sur ce point précis avant de considérer la 
   phase 4 (multi-tenant & vertical) ouverte.
```

---

## 5. Checkpoints de phase (rappel du runbook projet)

| Phase | Sortie attendue avant de passer à la suivante |
|---|---|
| 0 — Cadrage | Premier cas d'usage vertical choisi, device caisse choisi |
| 1 — Core backend | Auth + CRUD produits + vente + tests passent |
| 2 — Caisse offline | Vente possible réseau coupé, queue de sync fonctionnelle |
| 3 — Paiements/impression | Mobile Money sandbox OK, ticket ESC/POS imprimé |
| 4 — Multi-tenant/vertical | Isolation tenant vérifiée, premier module vertical extrait |
| 5 — Durcissement | Backups auto, monitoring sync, test de charge sync en rafale |

---

## 6. Prompts de garde-fou à réutiliser

- Avant tout scaffold : *"Rappelle-moi les règles du fichier runbook avant de commencer."*
- Avant tout merge : *"Ce diff touche-t-il à la fois le core et un module vertical, ou à la fois backend et PWA caisse ? Si oui, découpe la demande."*
- En cas de doute sur une règle métier : *"Ne suppose rien sur l'arrondi FCFA ou l'isolation tenant, demande confirmation."*
