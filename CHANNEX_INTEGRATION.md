# Channex Integration — Data & Mapping Instructions

> How a PMS feeds data **into** Channex (content, ARI, channel mapping) and reads
> bookings **back out**. For the inbound booking webhook mechanics see
> [WEBHOOK_FLOW.md](src/channex/WEBHOOK_FLOW.md); for scope vs. a full PMS see
> [channex-vs-hostaway.md](channex-vs-hostaway.md).

**Docs conventions used throughout:** every page at https://docs.channex.io has a
markdown variant (append `.md` to the URL). `https://docs.channex.io/sitemap.md`
lists all pages; `https://docs.channex.io/llms-full.txt` is the full corpus.

## Basics

- **Base URLs:** `https://staging.channex.io/api/v1` (sandbox),
  `https://app.channex.io/api/v1` (production)
- **Auth:** `user-api-key: <key>` header on every request
- **Envelope:** success = `{"data": {...}}` / `{"data": [...]}` (+ `"meta"` on lists);
  error = `{"errors": {"code","title","details?"}}` — `details` is optional, absent on 401
- **Bodies** wrap attributes under the entity name: `{"property": {...}}`, `{"room_type": {...}}`, etc.
- **Dates:** ISO `YYYY-MM-DD`. **Money:** integer **minor units (cents)** on writes,
  decimal strings (`"120.00"`) on reads and in booking payloads
- Keep payloads < 10 MB; send availability and restrictions as **separate** messages
- Docs: https://docs.channex.io/api-v.1-documentation/api-basics.md

---

## 1. Property

Create with `POST /properties` → returns `data.id` (UUID). Store that UUID.
Docs: https://docs.channex.io/api-v.1-documentation/properties-collection.md

| Field | Required? | Notes |
|---|---|---|
| `title` | **Mandatory** | Property name |
| `currency` | **Mandatory** | ISO 4217 (e.g. `USD`) |
| `email` | Optional | |
| `phone` | Optional | |
| `country` | Optional | 2-letter ISO |
| `state`, `city`, `address`, `zip_code` | Optional | Address block |
| `timezone` | Optional | IANA (e.g. `Europe/London`) |
| `website` | Optional | |
| `content` | Optional | Object — see below |

`content` (object, not string): `description` (string),
`important_information` (string, **property-only**), `photos[]`
(`url`, `position` (0 = cover), `description`, `author`, `kind` = `photo`/`ad`/`menu`).
Omit nulls rather than sending them.

> **OTA-specific:** most OTAs require complete **address + country + a cover photo**
> and a non-empty `description` before a listing can go live — Booking.com and
> Expedia in particular reject/hold mapping when content or address is missing.
> Channex itself only enforces `title` + `currency`; the OTA enforces the rest at
> channel-mapping / activation time.

---

## 2. Room Type

`POST /room_types` (one per property, room-type based — not per unit).
Docs: https://docs.channex.io/api-v.1-documentation/room-types-collection.md

| Field | Required? | Notes |
|---|---|---|
| `property_id` | **Mandatory** | Parent property UUID |
| `title` | **Mandatory** | |
| `count_of_rooms` | **Mandatory** | Inventory count for this room type |
| `occ_adults` | **Mandatory** | Max adults |
| `occ_children` | Optional | Max children |
| `occ_infants` | Optional | Max infants |
| `default_occupancy` | Optional | Must be ≤ `occ_adults` |
| `room_kind` | Optional | `room` (default) or `dorm` |
| `content` | Optional | Object: `description` + `photos[]` (**no** `important_information`) |

> New room types start with **availability 0** — you must push availability after
> creating them (see §4).

---

## 3. Rate Plan

`POST /rate_plans` — one rate plan belongs to **one** room type.
Docs: https://docs.channex.io/api-v.1-documentation/rate-plans-collection.md

| Field | Required? | Notes |
|---|---|---|
| `property_id` | **Mandatory** | |
| `room_type_id` | **Mandatory** | The single room type this plan prices |
| `title` | **Mandatory** | Unique per property |
| `currency` | **Mandatory** | |
| `options` | **Mandatory** | `[{"occupancy": N, "is_primary": true, "rate": 0}]` — minimal shape to create |
| `sell_mode` | Optional | `per_room` (default) or `per_person` |
| `rate_mode` | Optional | `manual` = PMS-driven; `derived`/`auto`/`cascade` exist |

Asymmetry to expect: on **write** `rate` is integer cents; in the **response** each
option comes back as a decimal string (`"0.00"`) with extra fields
(`id`, `derived_option`, `rate_category_id`, `inherit_*`…).

---

## 4. Availability (ARI — inventory)

`POST /availability`, per room type. Docs:
https://docs.channex.io/api-v.1-documentation/availability-and-rates/availability.md

| Field | Required? | Notes |
|---|---|---|
| `property_id` | **Mandatory** | |
| `room_type_id` | **Mandatory** | |
| `availability` | **Mandatory** | Integer count |
| `date` **or** `date_from`+`date_to` | **Mandatory** (one of) | Single day, or inclusive range |

Send under `{"values": [ ... ]}` — batch many entries per call.

---

## 5. Restrictions (ARI — rates & rules)

`POST /restrictions`, per **rate plan**. Docs:
https://docs.channex.io/api-v.1-documentation/availability-and-rates/restrictions.md

| Field | Required? | Notes |
|---|---|---|
| `property_id` | **Mandatory** | |
| `rate_plan_id` | **Mandatory** | |
| `date` / `date_from`+`date_to` | **Mandatory** (one of) | |
| `rate` | Optional* | Integer **cents** — `per_room` plans |
| `rates[]` | Optional* | `[{occupancy, rate}]` array — **`per_person` plans only** (not a scalar) |
| `min_stay_arrival`, `min_stay_through` | Optional | |
| `max_stay` | Optional | |
| `stop_sell` | Optional | Boolean |
| `closed_to_arrival` / `closed_to_departure` (CTA/CTD) | Optional | Boolean |

\* You send `rate` **or** `rates[]` depending on `sell_mode`. At least one
restriction field must be present.

- **Partial updates apply as partial** — a value with only `{rate}` changes the rate
  and leaves min-stay/closures untouched. This enables field-level delta pushes.
- **Past dates are rejected** — filter `date >= today` before sending.

**Reading ARI back (verification):** the restrictions read **requires**
`filter[restrictions]=rate,min_stay_arrival,...` or it returns
`400 "restrictions is required"`. Rates read back as decimal strings in major units.

---

## 6. Channel Connection & Mapping

Connect an OTA and map your Channex rate plans to the OTA's room/rate codes.
May require **Channel API access** (historically Whitelabel-gated) — the first
`test_connection` call confirms. Docs:
https://docs.channex.io/api-v.1-documentation/channels-collection.md

Flow: `test_connection` → `mapping_details` (pull the OTA's rooms/rates) →
`POST /channels` (map) → `POST /channels/:id/activate`.

`POST /channels` fields:

| Field | Required? | Notes |
|---|---|---|
| `channel` | **Mandatory** | e.g. `BookingCom`, `AirBNB`, `ExpediaRapid` |
| `group_id` | **Mandatory** | The group that owns the property (`GET /groups`) |
| `properties` | **Mandatory** | `["<property UUID>"]` |
| `rate_plans` | **Mandatory** | Each: `rate_plan_id` + `settings` (mapping codes) |
| `settings.hotel_id` | **Mandatory (OTA-specific)** | The property/hotel id **on that OTA** |
| `title` | Optional | |
| `is_active` | Optional | Create inactive (`false`), activate separately |

Per-rate-plan `settings` for **Booking.com**:
`room_type_code`, `rate_plan_code` (both **integers** — strings land under "removed
rates" / "Not mapped"), `occupancy`, `pricing_type` (`OBP`), `primary_occ`,
`readonly`, `occ_changed`.

> **OTA-specific mapping notes**
> - **Booking.com:** `hotel_id` = your Booking.com hotel id; `room_type_code` /
>   `rate_plan_code` come from `mapping_details` (`rooms[].id`, `rooms[].rates[].id`)
>   and **must be integers**. Pricing type `OBP` (Occupancy Based Pricing) common.
> - **Airbnb:** listing/room mapping differs (Airbnb is per-listing); confirm the
>   `settings` keys via `mapping_details` for the Airbnb channel.
> - **Expedia:** requires its own property/room/rate ids; content + address
>   completeness is enforced harder before activation.
> - One OTA room+rate pair should map to **at most one** local rate plan.
> - `DELETE` on an active channel → `422 "is active"`; deactivate first.

---

## 7. Bookings (inbound)

Bookings arrive via **webhook** (push) and/or the **booking revisions feed** (poll);
both share an apply→ack core. Full mechanics + the 30-minute feed window are in
[WEBHOOK_FLOW.md](src/channex/WEBHOOK_FLOW.md). Docs:
https://docs.channex.io/api-v.1-documentation/booking-revisions-feed.md ·
https://docs.channex.io/api-v.1-documentation/webhooks.md

Key revision fields to consume (treat **every** field as possibly null):
`booking_id` (stable across revisions), `status` (`new`/`modified`/`cancelled`),
`property_id`, `ota_name`, `ota_reservation_code`, `arrival_date`, `departure_date`,
`amount` (string, major units), `currency`, `payment_collect` (`ota`/`property`),
`customer{name,surname,mail,phone,...}`, and `rooms[]` (each carries
`room_type_id`, `rate_plan_id`, `occupancy`, per-day `days{date:price}`, `guests[]`).

---

## Best Practices for a PMS Integration

**Mapping data (the backbone)**
- Keep a **mapping table** that stores Channex UUIDs against your PMS ids for
  property, room type, and rate plan — and the OTA-side integer codes per channel.
  Every inbound booking's `room_type_id`/`rate_plan_id` is resolved through it.
- Store the mapping the moment you create each entity (the `POST` response UUID) —
  never re-derive it by title, which is not guaranteed unique across your account.
- Map **one OTA room+rate pair → at most one local rate plan**; ambiguous mappings
  cause ARI to land on the wrong plan.
- Persist `(channex booking_id → local booking)` so modifications/cancellations
  find the right reservation.

**ARI push**
- Be the **source of truth**: push authoritative availability yourself and treat
  Channex's auto-decrement counters as a mirror, not a source.
- Exploit **partial/delta updates** — push only changed fields for changed dates
  instead of full calendars. Debounce rapid edits.
- Send availability and restrictions as **separate** messages; batch by date range.
- Filter out **past dates** (`date >= today`) before sending — they're rejected.
- Match the restriction shape to `sell_mode`: scalar `rate` for `per_room`,
  `rates[]` array for `per_person`.

**Bookings / resilience**
- **Never drop an OTA booking.** No free room → ingest as overbooked/flagged.
- **Ack only after a successful DB write.** The feed is a **30-minute window**, not a
  durable queue — unacked revisions expire permanently. Alert on ack failure.
- Pair the feed/webhook with `GET /bookings?filter[inserted_at][gte]=<outage_start>`
  as a **manual, time-scoped** recovery tool after an outage — not a standing cron.
- **Dedupe** by `booking_id` (webhooks and feed can resend the same revision).
- Skip events you caused: webhook `user_id` = your own id ⇒ echo of your ARI push.

**Content & OTA readiness**
- Fill address, country, timezone, a cover photo (`position: 0`), and a description
  before mapping to OTAs — Channex accepts sparse content but OTAs (esp. Booking.com,
  Expedia) hold activation until it's complete.
- Pull `mapping_details` live per channel rather than assuming code shapes; OTA code
  fields differ (and Booking.com codes must be integers).

**Ops**
- No published hard rate limits, but hundreds of tiny requests/min is abuse-shaped —
  batch via ranges and debounce.
- Use **staging** (`staging.channex.io`) end-to-end first. There is no API to create
  test bookings — use the dashboard Booking CRS app or the Booking.com test channel.
- Complete **PMS certification** before production OTA connections:
  https://docs.channex.io/api-v.1-documentation/pms-certification-tests.md
