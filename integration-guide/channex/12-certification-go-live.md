# 12 · Certification & Go-Live

Channex requires PMS integrations to pass a **certification** before enabling
production OTA connections. Do this last, once the flows in 01–08 work on staging.

Docs: https://docs.channex.io/api-v.1-documentation/pms-certification-tests.md

## Pre-flight (all on staging first)
- [ ] Auth + envelope handling ([01-setup-auth.md](01-setup-auth.md)).
- [ ] Create property / room types / rate plans; UUIDs stored in mapping table
      ([02-sync-listings.md](02-sync-listings.md), [03-mapping-backbone.md](03-mapping-backbone.md)).
- [ ] Channel connect + map + activate ([04-connect-otas-backend.md](04-connect-otas-backend.md)).
- [ ] ARI push with delta updates; read-back verifies ([06-sync-ari.md](06-sync-ari.md)).
- [ ] Inbound booking apply→ack for new/modified/cancelled ([07-sync-bookings.md](07-sync-bookings.md)).
- [ ] Feed drained to `meta.total == 0`; ack-after-write; dedupe; outage recovery
      via `GET /bookings` ([08-webhooks-resilience.md](08-webhooks-resilience.md)).

## Test bookings
There is **no API to create test bookings.** Options:
- Channex dashboard → Applications → add **Booking CRS** → create a booking manually.
- Use their **Booking.com test channel** (see the certification doc).

## Certification tests (typical shape — confirm against the doc)
Channex runs scenarios and checks your responses/acks: content creation, ARI push +
read-back correctness, and the full booking lifecycle (new → modify → cancel) with
correct acking inside the 30-minute window. Fix any 422s the harness surfaces.

## Go-live
- Switch base URL `staging.channex.io` → `app.channex.io`, swap to the production key.
- Re-connect real OTA channels (staging mappings don't carry over).
- Keep the feed poller + webhook both running; monitor ack failures and the
  account-owner warning emails for unacked revisions.

## Back to
→ [00-overview.md](../00-overview.md)
