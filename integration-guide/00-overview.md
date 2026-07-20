# Channex PMS Integration Guide — Overview

How to integrate a Property Management System (PMS) with **Channex** (a *channel
manager*: it pushes availability/rates/inventory out to OTAs and pulls bookings
back in). Each file below is compact and self-contained. OTA behavior differs —
examples throughout use **Airbnb, Booking.com, Vrbo**.

> Channex is **not** a PMS. It gives you the OTA pipe; operational features
> (tasks, accounting, guest portal) you build yourself. See
> [../channex-vs-hostaway.md](../channex-vs-hostaway.md) for scope.

## ARI vs. Bookings — the difference (read this first)

These are the two halves of a channel manager and people conflate them:

| | **ARI** (availability, rates, inventory) | **Bookings** |
|---|---|---|
| Direction | **Outbound** — PMS *pushes* to OTAs | **Inbound** — OTAs *push* to PMS |
| What it is | "Room type X has 3 rooms free on 12 Jul at $120, min-stay 2" | "Guest John booked room X for 12–14 Jul" |
| Trigger | You change a price/availability/restriction | A guest books/modifies/cancels on an OTA |
| Endpoints | `POST /availability`, `POST /restrictions` | `/booking_revisions/feed`, webhooks |
| Frequency | Continuous, high-volume delta pushes | Event-driven, one per guest action |

**In one line:** ARI is *what you sell* (the shelf you keep stocked on every OTA);
a booking is *someone buying it*. You push ARI so OTAs know what's available; when
a guest books, the OTA sends you a booking and you decrement the ARI. One is not
the other — build both. See [channex/06-sync-ari.md](channex/06-sync-ari.md) and
[channex/07-sync-bookings.md](channex/07-sync-bookings.md).

## How this guide is split

- **[backend/](backend/)** — *your* system: the PMS database model, what to store,
  minimal schema, and the create-unit / booking workflows.
- **[channex/](channex/)** — *the Channex side*: API, OTA connection, ARI push,
  inbound bookings, webhooks, reviews/chats, certification.

### backend/ — design your data & workflows first
1. **[backend/01-data-model.md](backend/01-data-model.md)** — full DB entities (houses-only; a house = one Channex property + room type).
2. **[backend/02-db-data-checklist.md](backend/02-db-data-checklist.md)** — which DB data is must-have vs optional (skip-safe), split by Channex/OTA.
3. **[backend/03-minimal-db-schema.md](backend/03-minimal-db-schema.md)** — the smallest houses-only schema (SQL) + how each table links to Channex.
4. **[backend/04-workflows.md](backend/04-workflows.md)** — table-by-table effects when creating a unit and when a booking happens (both from our site and from Channex, incl. sync).
5. **[backend/05-parent-child-properties.md](backend/05-parent-child-properties.md)** — parent/child units (e.g. a whole floor + its rooms) and how to model them. *(Not yet wired into the other docs.)*

### channex/ — then wire it to Channex, in this order
1. **[channex/01-setup-auth.md](channex/01-setup-auth.md)** — API key, staging vs prod, envelope conventions.
2. **[channex/02-sync-listings.md](channex/02-sync-listings.md)** — create property, room type, rate plans in Channex (produces the UUIDs everything else references).
3. **[channex/03-mapping-backbone.md](channex/03-mapping-backbone.md)** — the mapping table (UUID ↔ PMS id ↔ OTA code) that every push and booking resolves through.
4. **[channex/04-connect-otas-backend.md](channex/04-connect-otas-backend.md)** — connect & map an OTA channel via the API.
5. **[channex/05-connect-otas-frontend.md](channex/05-connect-otas-frontend.md)** — the "connect a channel" UX.
6. **[channex/06-sync-ari.md](channex/06-sync-ari.md)** — push availability/rates/restrictions.
7. **[channex/07-sync-bookings.md](channex/07-sync-bookings.md)** — receive OTA bookings; write bookings back to OTAs.
8. **[channex/08-webhooks-resilience.md](channex/08-webhooks-resilience.md)** — delivery mechanics behind step 7 (30-min feed window, ack, recovery). Don't skip.
9. **[channex/09-approve-reject-bookings.md](channex/09-approve-reject-bookings.md)** — request/inquiry decisioning (mostly a gap — read before promising it).
10. **[channex/10-sync-reviews.md](channex/10-sync-reviews.md)** — reviews (3 OTAs only, app-gated).
11. **[channex/11-sync-chats.md](channex/11-sync-chats.md)** — guest messaging (3 OTAs only, app-gated).
12. **[channex/12-certification-go-live.md](channex/12-certification-go-live.md)** — mandatory PMS certification before production OTA connections.

**Minimum viable path:** backend 01–03 → channex 01 → 02 → 03 → 04 → 06 → 07 → 08 →
12. Reviews/chats/approve-reject are add-ons and partly unsupported by Channex.

## Docs conventions

Every page at https://docs.channex.io has a markdown variant (append `.md`).
`https://docs.channex.io/sitemap.md` lists all pages;
`https://docs.channex.io/llms-full.txt` is the full corpus.
