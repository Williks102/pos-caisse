# Préparation finale — Projet POS

Ce document verrouille tout ce qui doit être décidé avant d'ouvrir la première boucle Claude Code. Une fois validé, il devient la référence que Claude Code doit respecter (à coller en contexte au début de chaque session backend/caisse).

---

## 1. Contrat d'API de sync

C'est la pièce la plus fragile du système. Elle est définie ici une fois pour toutes, indépendamment de l'implémentation des deux côtés.

### 1.1 Format d'un événement de vente (émis par la caisse)

```json
{
  "event_id": "uuid-v4",              // généré côté client, jamais régénéré
  "tenant_id": "uuid",
  "outlet_id": "uuid",
  "cash_session_id": "uuid",
  "type": "sale.created",
  "occurred_at": "2026-07-24T14:32:00Z",  // horodatage LOCAL au moment de la vente
  "payload": {
    "sale_local_id": "uuid",
    "items": [
      { "product_id": "uuid", "qty": 2, "unit_price": 1500, "line_total": 3000 }
    ],
    "payments": [
      { "method": "cash", "amount": 3000 }
    ],
    "total": 3000
  }
}
```

Règles fixes :
- **`event_id` = clé d'idempotence.** Le serveur rejette silencieusement (200 OK, pas d'erreur) tout événement dont l'`event_id` a déjà été traité. Rejouer un événement ne doit jamais dupliquer une vente.
- **`occurred_at` fait foi pour l'ordre métier**, pas l'heure de réception serveur. Deux ventes peuvent arriver dans le désordre après une coupure réseau.
- Les montants sont **toujours des entiers** (FCFA, pas de centimes).

### 1.2 Endpoint de réception

```
POST /api/sync/events
Headers: Authorization: Bearer <sanctum-token>
Body: { "events": [ ...event, ...event ] }   // envoi par batch, pas un par un
```

Réponse attendue :
```json
{
  "accepted": ["event_id_1", "event_id_2"],
  "rejected": [
    { "event_id": "event_id_3", "reason": "insufficient_stock", "retry": false }
  ]
}
```

- `retry: false` → la caisse marque l'événement `failed` définitif et alerte l'utilisateur (ex : stock insuffisant, à traiter manuellement).
- `retry: true` (ou timeout réseau) → la caisse garde l'événement en `pending` et réessaie avec backoff exponentiel.

### 1.3 Résolution de conflit — règle de stock

Le stock serveur est **la seule source de vérité**. Règle simple et non négociable :
- Le serveur traite les événements `sale.created` dans l'ordre de `occurred_at`.
- Si le stock devient négatif au moment de traiter un événement → l'événement est `rejected` avec `insufficient_stock`, la vente reste enregistrée côté caisse mais taguée "à régulariser" (jamais supprimée, jamais silencieusement corrigée).
- Aucune vente n'est jamais effacée automatiquement : en cas de conflit, c'est un humain (gérant) qui tranche depuis le back-office.

### 1.4 Autres types d'événements à prévoir (même contrat, `type` différent)

- `cash_session.opened` / `cash_session.closed`
- `stock.adjusted` (ajustement manuel, ex : casse, inventaire)
- `sale.cancelled` (annulation, jamais une suppression — trace conservée)

---

## 2. Schéma de migrations core (verrouillé avant scaffold)

```
tenants
  id, name, created_at

users
  id, tenant_id, name, email, password, role (admin|manager|caissier), created_at

outlets
  id, tenant_id, name, address, created_at

products
  id, tenant_id, sku, name, unit_price (int, FCFA), vat_rate, stock_tracked (bool), created_at

stock_movements
  id, tenant_id, outlet_id, product_id, type (in|out|adjustment|sale),
  qty, reference_event_id (nullable, lien vers sync_log), created_at

cash_sessions
  id, tenant_id, outlet_id, user_id, opening_amount (int),
  closing_amount (int, nullable), opened_at, closed_at (nullable)

sales
  id, tenant_id, outlet_id, cash_session_id, local_id (uuid, unique),
  status (pending|synced|cancelled), total (int), occurred_at, synced_at (nullable)

sale_items
  id, sale_id, product_id, qty, unit_price (int), line_total (int)

payments
  id, sale_id, method (cash|orange_money|momo|wave|card), amount (int), status

sync_log
  id, tenant_id, event_id (uuid, unique), type, status (accepted|rejected),
  reason (nullable), payload (json), processed_at
```

Contraintes à faire respecter dès la première migration (pas en rattrapage) :
- `tenant_id` NOT NULL sur toutes les tables métier, avec index composé `(tenant_id, ...)` sur les colonnes de recherche fréquente.
- `sync_log.event_id` UNIQUE — c'est littéralement le verrou d'idempotence.
- `sales.local_id` UNIQUE — empêche la double insertion si un batch est rejoué.

---

## 3. Commandes de setup (à exécuter une fois)

### Backend

```bash
composer create-project laravel/laravel pos-backend
cd pos-backend
composer require laravel/sanctum
php artisan install:api
# Config .env → DB_CONNECTION=pgsql + credentials Neon
```

### Caisse PWA

```bash
npx create-next-app@latest pos-caisse --typescript --tailwind --app
cd pos-caisse
npm install dexie
npm install -D vitest @testing-library/react
# Config manifest.json + service worker pour le mode PWA
```

Committer les deux squelettes vides séparément avant toute logique métier.

---

## 4. Décisions verrouillées

**Vertical pilote : Restauration Rapide / Snack / Food Truck.**
**Device : tablette Android + imprimante thermique 80mm (USB ou réseau) + tiroir-caisse piloté par kick-out cable.** Une seule imprimante suffit au départ (ticket client = ticket de production) ; une deuxième imprimante cuisine reste une option de config, pas une dépendance dure du modèle.

Conséquence directe sur la stack : PWA seule confirmée (pas besoin de Tauri), Android étant plus permissif que iOS sur WebUSB/WebSerial pour piloter imprimante et tiroir-caisse depuis le navigateur.

**Mise en pause pour la V2 :** module Tables (plan de salle) et gestion d'état de commande long terme (`orders` en attente d'encaissement). Le vertical Restaurant à table reste une extension future, pas le socle du pilote.

### Module vertical Restauration Rapide — schéma additionnel

```
modifier_groups
  id, tenant_id, name, selection_type (single|multiple), required (bool)
  # ex: "Sauce" (single, obligatoire), "Suppléments" (multiple, optionnel)

modifiers
  id, modifier_group_id, name, price_delta (int, FCFA, peut être 0)
  # ex: "Sans oignon" (0), "Extra fromage" (+500)

product_modifier_groups
  product_id, modifier_group_id
  # pivot : quels groupes de modificateurs s'appliquent à quel produit

sale_item_modifiers
  id, sale_item_id, modifier_id, name_snapshot, price_delta_snapshot
  # snapshot au moment de la vente : un modificateur peut changer de prix
  # plus tard, la vente passée ne doit jamais bouger rétroactivement

kitchen_tickets
  id, sale_id, imprime_at, statut (a_imprimer|imprime)
```

**Mode Sur place / À emporter** — exception documentée à la séparation core/vertical : ce champ vit directement sur `sales` (core), pas dans une table vertical, parce qu'il pilote un calcul financier central (TVA, frais éventuel) que le core doit connaître pour être correct comptablement. Ajout à la migration `sales` :

```
sales
  ...(colonnes core existantes)...
  order_mode (sur_place|a_emporter, nullable)
  vat_rate_applied (decimal, snapshot du taux appliqué à la vente)
```

Règle de séparation core/vertical à respecter dans le code :
- Le core ne connaît **aucune notion de table ni de commande en attente** — `sale_items` est créé directement à l'encaissement, pas en deux temps via un objet `order`.
- Les modificateurs sont un système générique (groupe → options → delta de prix), volontairement pensé pour être **réutilisable tel quel par le vertical Retail** ensuite (tailles, couleurs, parfums = un `modifier_group` par attribut). C'est le point sur lequel ce vertical doit rester générique, pas spécifique au vocabulaire "plat/sauce".
- Le ticket de production (`kitchen_tickets`) est émis **dès validation de la vente**, pas dès la commande, puisqu'il n'y a pas de commande persistante avant encaissement dans ce vertical.

---

## 5. Checklist de clôture de la préparation

Avant d'ouvrir la boucle 1 (backend) dans le runbook Claude Code :

- [x] Premier cas d'usage vertical choisi → **Restauration Rapide / Snack / Food Truck**
- [x] Device caisse cible choisi → **Tablette Android + imprimante thermique + tiroir-caisse**
- [ ] Contrat de sync ci-dessus relu et validé — **ne plus y toucher une fois le code démarré sans repasser par cette étape**
- [ ] Schéma de migrations core relu et validé (inclut l'ajout `order_mode`/`vat_rate_applied` sur `sales`)
- [ ] Schéma vertical Restauration Rapide relu et validé (modificateurs, ticket de production)
- [ ] Deux repos initialisés et commités vides
- [ ] Accès Neon Postgres créé et testé
- [ ] Compte sandbox Mobile Money (Orange Money / MoMo / Wave) obtenu si dispo à ce stade, sinon prévu en phase 3

Une fois cette liste cochée, la préparation est bouclée et la boucle 1 du runbook (`docs/runbook-claude-code.md`) peut démarrer.
