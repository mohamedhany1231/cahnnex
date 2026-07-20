# 03 · Mapping Backbone

The mapping table is the spine of the whole integration. Every ARI push targets a
Channex UUID; every inbound booking arrives with Channex UUIDs you must resolve
back to your PMS entities; every OTA channel needs OTA-side codes. Without a
reliable table, nothing lands in the right place.

## What to store

| Your PMS id | Channex UUID | OTA-side code(s) | Notes |
|---|---|---|---|
| property id | property UUID | Booking `hotel_id`, Airbnb listing id, Vrbo/Expedia property id | one row per property, per OTA |
| room type id | room_type UUID | OTA `room_type_code` (Booking.com = **integer**) | |
| rate plan id | rate_plan UUID | OTA `rate_plan_code` (Booking.com = **integer**) | one rate plan → one room type |
| — | Channex `booking_id` | OTA `ota_reservation_code` | populated on inbound bookings |

## Rules
- **Persist the UUID the moment you create the entity** (from the `POST` response) —
  never re-derive a mapping by matching on `title` (not guaranteed unique).
- **One OTA room+rate pair → at most one local rate plan.** Ambiguous mappings send
  ARI to the wrong plan and misroute bookings.
- Store OTA codes **per channel** — the same Channex room type has different codes on
  Booking.com vs Airbnb vs Vrbo.
- Keep `Channex booking_id → local booking` too, so modifications/cancellations find
  the right reservation ([07-sync-bookings.md](07-sync-bookings.md)).
- Codes come from `POST /channels/mapping_details` per OTA — pull them live, don't
  hardcode shapes ([04-connect-otas-backend.md](04-connect-otas-backend.md)).

## OTA differences (examples)
- **Booking.com:** `room_type_code`/`rate_plan_code` must be **integers** — strings
  land under "removed rates" / "Not mapped" on the OTA. Pricing type often `OBP`.
- **Airbnb:** listing-level ids; a room type frequently maps 1:1 to one listing.
- **Vrbo:** ids come from Expedia Partner Central; keep property + unit ids.

## Next
→ [04-connect-otas-backend.md](04-connect-otas-backend.md)
