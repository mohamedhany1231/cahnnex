# 03 · Minimal DB Schema (houses, no hotels) + Channex link

A pared-down, ship-it schema for a **whole-house** PMS and exactly how each table
links to Channex. Where [01-data-model.md](01-data-model.md) is the full model and
[02-db-data-checklist.md](02-db-data-checklist.md) sorts fields by who needs them,
this file is the *smallest thing that works* and the wiring to Channex.

## The minimalism rules
1. **A house is the unit** → collapse Channex's Property→RoomType→RatePlan tree. No
   `room_type` table; the house row carries both Channex ids.
2. **One rate plan per house** to start (add rows only when you sell a 2nd deal).
3. **Store the Channex UUID on the entity's own row** (`channex_*_id`) — the mapping
   *is* those columns. The only real join table is `channel_mapping` (OTA codes differ).
4. **Skip until needed:** `owner`, `review`, `message*`. Not in this file.
5. **One idempotency table** (`channex_event_log`) is non-negotiable — it's what keeps
   bookings from applying twice.

## The 8 tables

```sql
-- 1. HOUSE = Channex property + room type collapsed into one row
CREATE TABLE house (
  id                    uuid PRIMARY KEY,
  title                 text NOT NULL,          -- Channex property.title (required)
  currency              char(3) NOT NULL,       -- Channex currency (required)
  address, city, country text,                  -- OTA-required before go-live
  max_occupancy         int,                    -- → Channex room_type.occ_adults
  count_of_units        int NOT NULL DEFAULT 1, -- → Channex room_type.count_of_rooms (house = 1)
  description           text,                   -- → Channex content.description (OTA-required)
  photos                jsonb,                  -- → Channex content.photos[]
  channex_property_id   uuid,                   -- ← link: Channex property UUID
  channex_room_type_id  uuid,                   -- ← link: Channex room-type UUID (same house)
  status                text NOT NULL DEFAULT 'draft'
);

-- 2. RATE PLAN (>=1 per house; start with one)
CREATE TABLE rate_plan (
  id                    uuid PRIMARY KEY,
  house_id              uuid NOT NULL REFERENCES house(id),
  title                 text NOT NULL,          -- unique per house (Channex)
  currency              char(3) NOT NULL,
  channex_rate_plan_id  uuid                    -- ← link: Channex rate-plan UUID
);

-- 3. AVAILABILITY (per house, per date) -> Channex POST /availability
CREATE TABLE availability_calendar (
  house_id         uuid NOT NULL REFERENCES house(id),
  date             date NOT NULL,
  units_available  int  NOT NULL,               -- 1 = free, 0 = booked (house = single unit)
  PRIMARY KEY (house_id, date)
);

-- 4. RATE CALENDAR (per rate plan, per date) -> Channex POST /restrictions
CREATE TABLE rate_calendar (
  rate_plan_id     uuid NOT NULL REFERENCES rate_plan(id),
  date             date NOT NULL,
  rate_cents       int  NOT NULL,               -- MINOR units on write to Channex
  min_stay_arrival int,                         -- optional restrictions
  stop_sell        boolean DEFAULT false,
  closed_to_arrival   boolean DEFAULT false,
  closed_to_departure boolean DEFAULT false,
  PRIMARY KEY (rate_plan_id, date)
);

-- 5. CHANNEL CONNECTION (one row per house x OTA) -> Channex POST /channels
CREATE TABLE channel_connection (
  id                 uuid PRIMARY KEY,
  house_id           uuid NOT NULL REFERENCES house(id),
  ota                text NOT NULL,             -- 'airbnb' | 'booking_com' | 'vrbo'
  channex_channel_id uuid,                      -- ← link: Channex channel UUID
  channex_group_id   uuid,                      -- Channex group that owns the house
  ota_hotel_id       text,                      -- OTA-side id (Booking.com/Expedia/Vrbo)
  credentials        jsonb,                     -- OAuth token (Airbnb)
  is_active          boolean NOT NULL DEFAULT false
);

-- 6. CHANNEL MAPPING (rate_plan <-> OTA codes; the one true join table)
CREATE TABLE channel_mapping (
  id                    uuid PRIMARY KEY,
  channel_connection_id uuid NOT NULL REFERENCES channel_connection(id),
  rate_plan_id          uuid NOT NULL REFERENCES rate_plan(id),
  ota_room_type_code    text,                   -- Booking.com = INTEGER (cast on send)
  ota_rate_plan_code    text,
  pricing_type          text,                   -- 'OBP' etc. (Booking.com)
  UNIQUE (channel_connection_id, rate_plan_id)
);

-- 7. BOOKING (inbound from OTA, or direct)
CREATE TABLE booking (
  id                   uuid PRIMARY KEY,
  house_id             uuid NOT NULL REFERENCES house(id),
  rate_plan_id         uuid REFERENCES rate_plan(id),
  guest_id             uuid REFERENCES guest(id),
  source               text NOT NULL,           -- 'direct' | 'airbnb' | 'booking_com' | 'vrbo'
  channex_booking_id   text UNIQUE,             -- ← link + dedupe key (stable across revisions)
  ota_reservation_code text,
  status               text NOT NULL,           -- 'new' | 'modified' | 'cancelled'
  arrival_date         date NOT NULL,
  departure_date       date NOT NULL,
  amount               numeric,                 -- major units (Channex sends decimal string)
  currency             char(3)
);

-- 8. GUEST
CREATE TABLE guest (
  id     uuid PRIMARY KEY,
  name   text,
  email  text,
  phone  text                                   -- often masked by Airbnb/Booking.com
);

-- 9. CHANNEX EVENT LOG (idempotency — apply once, ack once)
CREATE TABLE channex_event_log (
  revision_id        text PRIMARY KEY,          -- from webhook/feed; unique = no double-apply
  channex_booking_id text,
  acked_at           timestamptz
);
```

## How each table links to Channex

| Table | Channex side | Link column / key | Direction |
|---|---|---|---|
| `house` | property + room type | `channex_property_id`, `channex_room_type_id` | outbound (you create) |
| `rate_plan` | rate plan | `channex_rate_plan_id` | outbound |
| `availability_calendar` | `POST /availability` | `house.channex_room_type_id` | outbound push |
| `rate_calendar` | `POST /restrictions` | `rate_plan.channex_rate_plan_id` | outbound push |
| `channel_connection` | channel | `channex_channel_id` + `ota_hotel_id`/`credentials` | outbound (connect) |
| `channel_mapping` | channel rate-plan mapping | `ota_room_type_code`, `ota_rate_plan_code` | outbound (map) |
| `booking` | booking revision | `channex_booking_id` | **inbound** (you receive) |
| `guest` | revision `customer` | (embedded in booking revision) | inbound |
| `channex_event_log` | revision id | `revision_id` | inbound (ack) |

## Build order for these tables
`house` → `rate_plan` → (`availability_calendar`, `rate_calendar`) →
`channel_connection` → `channel_mapping` → `guest`/`booking` → `channex_event_log`.
Same order as [00-overview.md](../00-overview.md).

## When to grow beyond minimal
- **2nd rate plan** (Non-refundable/weekly) → add a `rate_plan` row; map it to
  Booking.com/Expedia only (Airbnb/Vrbo take one — see [01-data-model.md](01-data-model.md)).
- **Owner payouts** → add `owner` + FK on `house`.
- **Reviews / inbox** → add `review` / `message_thread`+`message` (3 OTAs only, no Vrbo).
- **Multi-currency per plan, taxes, fees** → extend `rate_plan`/`rate_calendar`.

## Back to
→ [00-overview.md](../00-overview.md)
