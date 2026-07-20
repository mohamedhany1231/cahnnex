# 01 · Data Model (DB entities)

The database entities a **houses-only** PMS needs to integrate with Channex, and
how they relate. Read this before [00-overview.md](../00-overview.md).

> **Houses only — no rooms/hotels.** A *house is the rentable unit*. Channex still
> models Property → Room Type → Rate Plan internally, but for a whole-house rental
> **one house = one Channex property = one Channex room type**. So we do **not** need
> a separate `room_type` table — a house's `channex_room_type_id` is just a column on
> the `property` row. `count_of_rooms` = number of identical interchangeable units
> (almost always **1** for a unique house).

## Terms explained (read first)

Plain-language meaning of each concept before you see how the tables connect:

| Term | What it means | House example |
|---|---|---|
| **Property (house)** | The rentable unit you sell. In this houses-only PMS it's a whole house — not a room in a hotel. | "Sea View Villa" |
| **Owner** | The person who owns the house and gets paid out. One owner can have many houses. | The villa's landlord |
| **Rate plan** | A *pricing package* for a house — the terms under which a guest books, not a price by itself. A house can have several. | "Standard" (refundable) vs "Non-refundable −10%" |
| **Rate calendar** | The price **per rate plan, per date**, plus the booking rules for that date (min-stay, closures). This is where a night actually gets its price. | Standard plan = $200 on 12 Jul, min-stay 2 nights |
| **Availability calendar** | How many units of the house are free **per date** — separate from price. For a unique house it's just 1 or 0 (free/booked). | 12 Jul → 1 free; 13 Jul → 0 |
| **Restriction** | A *rule* on a date attached to the rate calendar: `min_stay`, `stop_sell`, `closed_to_arrival`/`departure` (CTA/CTD). Controls *whether/how* a night can be booked. | "no arrivals on 24 Dec" |
| **ARI** | Umbrella term = **A**vailability + **R**ates + **I**nventory. The outbound data you push to OTAs = availability_calendar + rate_calendar together. | See [00-overview.md](../00-overview.md) |
| **Channel** | A single connected OTA for a house (Airbnb, Booking.com, Vrbo). One house can be on several channels at once. | Villa listed on Airbnb *and* Booking.com |
| **Channel mapping** | The link that says "*this* rate plan of ours = *that* room/rate code on the OTA". Without it, prices land nowhere. | Our "Standard" ↔ Booking.com rate code 18527581 |
| **Booking** | A confirmed reservation for a house, from an OTA or a direct guest. | "John, 12–14 Jul, via Airbnb" |
| **Guest** | The person on a booking (name, email, phone). | John Smith |
| **Revision** | Channex's term for one *version* of a booking event (new / modified / cancelled). You pull it, apply it, then ack it. | "cancelled" revision of John's booking |
| **Review** | Guest rating + text after a stay; you can read and reply (Airbnb/Booking.com/Expedia only). | ★★★★★ "Lovely villa" |
| **Message / thread** | Guest↔host chat on an OTA, grouped into a thread per reservation (Airbnb/Booking.com/Expedia only). | "What time is check-in?" |
| **Channex UUID** | The id Channex assigns each entity when you create it. You store it (`channex_*_id`) so pushes and bookings target the right thing. | property `channex_property_id` |

**The mental model:** a **house** has one or more **rate plans**; each rate plan's
prices/rules live in the **rate calendar** (by date), while free-vs-booked lives in
the **availability calendar** (by date). You **map** each rate plan to an OTA via a
**channel**, then push **ARI** out and receive **bookings** back.

## Entities & how they relate

```
owner (optional)
  └─1:M─ property (the house)
           ├─1:M─ rate_plan                     (pricing variants: Standard, Non-refundable…)
           │        └─1:M─ rate_calendar        (per rate_plan, per date: price + restrictions)
           ├─1:M─ availability_calendar         (per property, per date: units free)
           ├─1:M─ channel_connection            (one connected OTA per row: Airbnb, Booking.com, Vrbo)
           │        └─1:M─ channel_mapping ──M:1── rate_plan   (OTA room/rate codes ↔ our rate_plan)
           ├─1:M─ booking ──M:1── guest
           │        └─1:M─ review               (usually 0–1)
           └─1:M─ message_thread
                    └─1:M─ message
```

Cross-cutting:
- **`channel_connection`** links a `property` to one OTA; **`channel_mapping`** links
  each `rate_plan` (+ that connection) to the OTA-side codes. See
  [03-mapping-backbone.md](../channex/03-mapping-backbone.md).
- **`channex_event_log`** (idempotency) dedupes inbound webhooks/feed revisions.

## Columns per entity

### owner (optional — for owner statements)
| Column | Type | Notes |
|---|---|---|
| `id` (PK) | uuid | |
| `name`, `email`, `phone` | text | |
| `payout_details` | jsonb | bank/payment info |

### property (the house)
| Column | Type | Notes |
|---|---|---|
| `id` (PK) | uuid | our id |
| `owner_id` (FK→owner) | uuid | nullable |
| `title` | text | **required by Channex** |
| `currency` | char(3) | ISO 4217, **required by Channex** |
| `address`, `city`, `state`, `country`, `zip_code` | text | country = 2-letter; needed for OTA activation |
| `timezone` | text | IANA |
| `latitude`, `longitude` | numeric | |
| `max_occupancy` | int | `occ_adults` on the Channex room type |
| `occ_children`, `occ_infants`, `default_occupancy` | int | Channex room-type occupancy |
| `count_of_units` | int | Channex `count_of_rooms`; usually 1 |
| `description`, `important_information` | text | Channex `content` |
| `photos` | jsonb | `[{url, position, description, author, kind}]` |
| `channex_property_id` | uuid | **Channex property UUID** (mapping) |
| `channex_room_type_id` | uuid | **Channex room-type UUID** (houses-only collapse) |
| `status` | enum | `draft`/`active`/`inactive` |
| `created_at`, `updated_at` | timestamptz | |

### rate_plan
| Column | Type | Notes |
|---|---|---|
| `id` (PK) | uuid | |
| `property_id` (FK) | uuid | |
| `title` | text | unique per property (Channex) |
| `currency` | char(3) | |
| `sell_mode` | enum | `per_room` (default for houses) / `per_person` |
| `rate_mode` | enum | `manual` (PMS-driven) |
| `channex_rate_plan_id` | uuid | **Channex rate-plan UUID** |
| `created_at`, `updated_at` | timestamptz | |

### availability_calendar (per property, per date)
| Column | Type | Notes |
|---|---|---|
| `id` (PK) | uuid | |
| `property_id` (FK) | uuid | |
| `date` | date | |
| `units_available` | int | pushed to Channex `availability` |
| unique (`property_id`,`date`) | | one row per house per day |

### rate_calendar (per rate_plan, per date)
| Column | Type | Notes |
|---|---|---|
| `id` (PK) | uuid | |
| `rate_plan_id` (FK) | uuid | |
| `date` | date | |
| `rate_cents` | int | **minor units** on write to Channex |
| `min_stay_arrival`, `min_stay_through`, `max_stay` | int | restrictions |
| `stop_sell`, `closed_to_arrival`, `closed_to_departure` | bool | |
| unique (`rate_plan_id`,`date`) | | |

### channel_connection (one OTA per property)
| Column | Type | Notes |
|---|---|---|
| `id` (PK) | uuid | |
| `property_id` (FK) | uuid | |
| `ota` | enum | `airbnb` / `booking_com` / `vrbo` / … |
| `channex_channel_id` | uuid | Channex channel UUID |
| `channex_group_id` | uuid | group that owns the property |
| `ota_hotel_id` | text | OTA-side property/hotel id |
| `is_active` | bool | live vs paused |
| `credentials` | jsonb | OAuth token / connection settings (encrypted) |
| `status`, `last_error` | text | connection health |

### channel_mapping (rate_plan ↔ OTA codes, per connection)
| Column | Type | Notes |
|---|---|---|
| `id` (PK) | uuid | |
| `channel_connection_id` (FK) | uuid | |
| `rate_plan_id` (FK) | uuid | |
| `ota_room_type_code` | text | Booking.com = **integer**; store as text, cast on send |
| `ota_rate_plan_code` | text | as above |
| `pricing_type` | text | e.g. `OBP` (Booking.com) |
| `occupancy`, `primary_occ`, `readonly` | int/bool | OTA mapping settings |

### booking
| Column | Type | Notes |
|---|---|---|
| `id` (PK) | uuid | our id |
| `property_id` (FK) | uuid | |
| `guest_id` (FK) | uuid | |
| `channel_connection_id` (FK) | uuid | null for **direct** bookings |
| `source` | enum | `direct` / `airbnb` / `booking_com` / `vrbo` |
| `channex_booking_id` | text | **stable across revisions** (dedupe key) |
| `ota_reservation_code` | text | |
| `status` | enum | `new` / `modified` / `cancelled` |
| `arrival_date`, `departure_date` | date | |
| `amount` | numeric | major units (Channex sends decimal string) |
| `currency` | char(3) | |
| `payment_collect` | enum | `ota` / `property` |
| `rate_plan_id` (FK) | uuid | resolved via mapping |
| `nightly_prices` | jsonb | `{date: price}` from `rooms[].days` |
| `occupancy` | jsonb | `{adults, children, infants}` |
| `created_at`, `updated_at` | timestamptz | |
| unique (`channex_booking_id`) | | idempotent ingest |

### guest
| Column | Type | Notes |
|---|---|---|
| `id` (PK) | uuid | |
| `name`, `surname`, `email`, `phone` | text | treat all as possibly null |
| `country`, `address` | text | |

### review
| Column | Type | Notes |
|---|---|---|
| `id` (PK) | uuid | |
| `property_id` (FK) | uuid | |
| `booking_id` (FK) | uuid | nullable |
| `ota` | enum | Airbnb / Booking.com / Expedia only (**no Vrbo**) |
| `channex_review_id` | text | |
| `rating`, `body` | numeric/text | |
| `reply_body`, `replied_at` | text/timestamptz | |
| `host_review_body` | text | Airbnb only (host→guest) |

### message_thread / message
| Column | Type | Notes |
|---|---|---|
| thread `id` (PK) | uuid | |
| thread `property_id`, `channel_connection_id` (FK) | uuid | |
| thread `ota` | enum | Airbnb / Booking.com / Expedia only (**no Vrbo**) |
| thread `channex_thread_id`, `ota_reservation_code` | text | |
| message `id` (PK) | uuid | |
| message `thread_id` (FK) | uuid | |
| message `direction` | enum | `inbound` / `outbound` |
| message `body`, `attachments` | text/jsonb | |
| message `sent_at` | timestamptz | |

### channex_event_log (idempotency / dedupe)
| Column | Type | Notes |
|---|---|---|
| `id` (PK) | uuid | |
| `revision_id` | text | from webhook/feed |
| `channex_booking_id` | text | |
| `event_type` | text | booking_new/modification/cancellation |
| `processed_at`, `acked_at` | timestamptz | ack only after DB write |
| unique (`revision_id`) | | drop duplicate deliveries |

## Notes
- Store **Channex UUIDs on the same row** as the entity they map (the
  `channex_*_id` columns) rather than a separate table — simplest reliable
  mapping. The one true join table is `channel_mapping` (OTA codes differ per OTA).
- OTA-varying support: **reviews & messages exist for Airbnb / Booking.com /
  Expedia only — not Vrbo** (see [10](../channex/10-sync-reviews.md), [11](../channex/11-sync-chats.md)).
- Money: `rate_cents` (int) internally for exact ARI writes; `booking.amount`
  kept as major units to match Channex booking payloads.

## Next
→ [00-overview.md](../00-overview.md)
