# 02 · Sync Listings (content)

Listings in Channex = **Property → Room Types → Rate Plans** (a 3-level tree,
room-type based, not per-unit). Field-level mandatory/optional detail lives in
[../CHANNEX_INTEGRATION.md](../../CHANNEX_INTEGRATION.md) §1–3.

Docs: https://docs.channex.io/api-v.1-documentation/properties-collection.md ·
https://docs.channex.io/api-v.1-documentation/room-types-collection.md ·
https://docs.channex.io/api-v.1-documentation/rate-plans-collection.md

## Two sources of a listing

### A. Created on our website → push to Channex (outbound)
Order matters (child needs parent's UUID):
1. `POST /properties` → store `data.id` (property UUID). **Mandatory:** `title`, `currency`.
2. `POST /room_types` (`property_id`, `title`, `count_of_rooms`, `occ_adults`) → store room-type UUID. New room types start at **availability 0** — push availability after (see [06-sync-ari.md](06-sync-ari.md)).
3. `POST /rate_plans` (`property_id`, `room_type_id`, `title`, `currency`, `options`) → store rate-plan UUID.
4. Record every returned UUID in the mapping table ([03-mapping-backbone.md](03-mapping-backbone.md)) **immediately**.

Content (photos, description) goes in the `content` object on property/room type.
OTAs won't activate a listing without complete content — see per-OTA note below.

### B. Created on the OTA → reflect on our site (inbound)
Channex does **not** emit a "new listing" webhook. What exists OTA-side is pulled
during channel mapping: `POST /channels/mapping_details` returns the OTA's rooms &
rates so you can map them (see [04-connect-otas-backend.md](04-connect-otas-backend.md)).
For a listing that already lives on an OTA, you **match** it to a Channex room
type/rate plan via those codes rather than receiving a push.

## OTA differences (examples)
- **Booking.com:** requires complete address + country + cover photo + description
  before mapping activates; `mapping_details` returns integer room/rate codes.
- **Airbnb:** per-listing model; a "room type" often maps 1:1 to an Airbnb listing.
- **Vrbo:** per-unit/property listings via Expedia Partner Central; content
  completeness enforced before go-live.

## Next
→ [03-mapping-backbone.md](03-mapping-backbone.md)
