# 02 · DB Data Checklist — Must-Have vs Optional

What you actually need to store to make the Channex integration work, split into
**must-have** (skip it and something breaks) and **optional** (safe to ignore at
first, add later). Full column lists are in [01-data-model.md](01-data-model.md);
this file is the priority filter.

## How each entity is laid out
Every entity below has two parts:

1. **Required / Optional** — the quick split across **all** fields (Channex *and*
   OTA combined). `Required` = you must store it for the integration to work with
   your target OTAs; `Optional` = safe to ignore at first.
2. **Breakdown** — the same fields sorted by *who* demands them:
   - **Must-have (Channex)** = Channex rejects the request without it, *or* you can't
     map / push ARI / apply a booking / ack without it.
   - **Optional** = product feature or later-phase; core sync runs fine without it.
   - **Required by OTA (not Channex)** = Channex accepts the request without it, but
     the **OTA** holds/rejects the listing or mapping until it's present — OTAs named
     on each. Must-have *for the OTAs listed*.

## Absolute-minimum tables to ship
`property` · `rate_plan` · `availability_calendar` · `rate_calendar` ·
`channel_connection` · `channel_mapping` · `booking` · `guest` · `channex_event_log`.

Everything else (`owner`, `review`, `message_thread`, `message`) is **optional** —
add when you build owner statements, reviews, or the inbox.

---

## Per entity

### property (the house)

**Required:** `id`, `title`, `currency`, `max_occupancy`, `count_of_units`, `channex_property_id`, `channex_room_type_id`, `status`, `address`, `city`, `country`, cover photo, `description`.

**Optional:** `owner_id`, `state`, `zip_code`, `latitude`/`longitude`, `timezone`, `important_information`, `occ_children`/`occ_infants`/`default_occupancy`, extra photos.

_Breakdown:_

**Must-have (Channex):** `id`, `title`, `currency`, `max_occupancy` (→ `occ_adults`), `count_of_units`, `channex_property_id`, `channex_room_type_id`, `status`.

**Optional:** `owner_id`, `state`, `zip_code`, `latitude`/`longitude`, `timezone` (defaults exist), `important_information`, `occ_children`/`occ_infants`/`default_occupancy`, extra photos.

**Required by OTA (not Channex):** `address`, `city`, `country`, at least one **cover photo**, a `description` — **Booking.com, Expedia, Vrbo** hold/reject activation until these are present; **Airbnb** needs listing content (photo + description) too. Channex itself accepts a property with just `title` + `currency`.

**What this table is for:** the top of the tree — one rentable listing. Every rate plan, calendar, booking, and channel hangs off a property row.

**Houses (not hotels):** one row = one whole house. It *doubles as the room type* — `channex_room_type_id` lives here and `count_of_units` is usually **1**. A hotel would instead have one property with many room-type rows; you don't.

---

### rate_plan

**Required:** `id`, `property_id`, `title`, `currency`, `channex_rate_plan_id`.

**Optional:** `sell_mode`, `rate_mode`, extra rate plans (Non-refundable/Breakfast/etc.).

_Breakdown:_

**Must-have (Channex):** `id`, `property_id`, `title`, `currency`, `channex_rate_plan_id`. (At least **one** rate plan per house — see [why](01-data-model.md).)

**Optional:** `sell_mode` (defaults `per_room`), `rate_mode` (defaults `manual`), multiple rate plans (only if you sell Non-refundable/Breakfast/etc. — **Booking.com, Expedia** accept many; **Airbnb, Vrbo** take one).

**Required by OTA (not Channex):** none.

**What this table is for:** defines a sellable pricing package (the *terms* a guest books under); the actual prices/rules live in `rate_calendar` keyed to it.

**Houses (not hotels):** usually **one** rate plan ("Standard") per house — add more only for a Non-refundable/weekly deal. Use `sell_mode = per_room` (you sell the whole house), never `per_person`.

---

### availability_calendar

**Required:** `property_id`, `date`, `units_available`.

**Optional:** none; already minimal.

_Breakdown:_

**Must-have (Channex):** `property_id`, `date`, `units_available` — all three; this *is* the availability push.

**Optional:** none; already minimal.

**Required by OTA (not Channex):** none.

**What this table is for:** how many units of the house are free each date — the *inventory* half of ARI that you push to OTAs.

**Houses (not hotels):** the value is just **1** (free) or **0** (booked), since a unique house is a single unit. A hotel would store a count of many identical rooms per date; you won't.

---

### rate_calendar

**Required:** `rate_plan_id`, `date`, `rate_cents`.

**Optional:** `min_stay_arrival`/`min_stay_through`/`max_stay`, `stop_sell`, `closed_to_arrival`/`closed_to_departure`.

_Breakdown:_

**Must-have (Channex):** `rate_plan_id`, `date`, `rate_cents`.

**Optional:** `min_stay_arrival`/`min_stay_through`/`max_stay`, `stop_sell`, `closed_to_arrival`/`closed_to_departure` — restrictions are optional; a house can sync with price only.

**Required by OTA (not Channex):** none strictly, but honored-restriction sets differ — **Booking.com** supports the full set (CTA/CTD, min/max-stay, stop-sell); **Airbnb, Vrbo** ignore some, so don't rely on CTA/CTD there.

**What this table is for:** the nightly price + booking rules per rate plan per date — the *rates & restrictions* half of ARI.

**Houses (not hotels):** one price row per date for the house's single rate plan; seasonal/weekend pricing lives here. No per-room-type price variation to juggle like a hotel.

---

### channel_connection

**Required:** `id`, `property_id`, `ota`, `channex_channel_id`, `channex_group_id`, `is_active`, `ota_hotel_id` (Booking.com/Expedia/Vrbo) **or** `credentials` (Airbnb) depending on OTA.

**Optional:** `status`/`last_error`.

_Breakdown:_

**Must-have (Channex):** `id`, `property_id`, `ota`, `channex_channel_id`, `channex_group_id`, `is_active`.

**Optional:** `status`/`last_error` (operational nicety — recommended, not required).

**Required by OTA (not Channex):** `ota_hotel_id` — **Booking.com, Expedia/Vrbo** (the property/hotel id on the OTA); `credentials` (OAuth token) — **Airbnb** (consent-based connect). Which one you need depends on the OTA.

**What this table is for:** one connected OTA account for a house — the pipe that carries ARI out and bookings in.

**Houses (not hotels):** one row per **(house × OTA)**. A house listed on Airbnb + Booking.com = two rows. Despite the name, `ota_hotel_id` here is just the house's id on that OTA — there's no multi-room hotel grouping to model.

---

### channel_mapping

**Required:** `channel_connection_id`, `rate_plan_id`, `ota_room_type_code`, `ota_rate_plan_code`, plus `pricing_type`/`occupancy`/`primary_occ`/`readonly` for Booking.com.

**Optional:** the Booking.com-only fields above are ignorable for Airbnb/Vrbo.

_Breakdown:_

**Must-have (Channex):** `channel_connection_id`, `rate_plan_id`, `ota_room_type_code`, `ota_rate_plan_code`. Without these, ARI lands "Not mapped" on the OTA.

**Optional:** none that are universally ignorable.

**Required by OTA (not Channex):** `pricing_type` (`OBP`), `occupancy`, `primary_occ`, `readonly` — **Booking.com** (occupancy-based pricing); codes must be **integers** for Booking.com. **Airbnb, Vrbo** don't use these fields.

**What this table is for:** the link that tells each OTA "*our* rate plan = *your* room/rate code," so ARI lands on the right listing instead of "Not mapped."

**Houses (not hotels):** because a house = one room type = usually one rate plan, mapping is **1:1 per OTA** — one row for Airbnb, one for Booking.com (plus its occupancy fields). A hotel maps many rooms × many rates; you map one pair.

---

### booking

**Required:** `id`, `property_id`, `guest_id`, `source`, `channex_booking_id`, `status`, `arrival_date`, `departure_date`, `amount`, `currency`, `rate_plan_id`.

**Optional:** `channel_connection_id`, `ota_reservation_code`, `payment_collect`, `nightly_prices`, `occupancy`.

_Breakdown:_

**Must-have (Channex):** `id`, `property_id`, `guest_id`, `source`, `channex_booking_id` (**dedupe key — unique**), `status`, `arrival_date`, `departure_date`, `amount`, `currency`, `rate_plan_id`.

**Optional:** `channel_connection_id`, `ota_reservation_code`, `payment_collect`, `nightly_prices`, `occupancy` — useful, but the booking is valid without them.

**Required by OTA (not Channex):** none (bookings are inbound — the OTA supplies the data, it doesn't demand columns from you).

**What this table is for:** a confirmed reservation for a house (from an OTA or direct) — the inbound output of the whole pipeline.

**Houses (not hotels):** one booking = the **whole house** for a date range, no room assignment. A hotel booking points at a specific room; yours points at the property (via `rate_plan_id`).

---

### guest

**Required:** `id`, `name`, `email`.

**Optional:** `surname`, `phone`, `country`, `address`.

_Breakdown:_

**Must-have (Channex):** `id` — and realistically `name`/`email` for anything usable.

**Optional:** `surname`, `phone`, `country`, `address` (treat all as possibly null).

**Required by OTA (not Channex):** none — and note the reverse: **Airbnb, Booking.com** often **mask** guest email/phone, so you may never receive them regardless.

**What this table is for:** the person on a booking — contact + identity.

**Houses (not hotels):** identical to hotels — one guest per booking; nothing house-specific here.

---

### channex_event_log (idempotency)

**Required:** `revision_id`, `channex_booking_id`, `acked_at`.

**Optional:** `event_type`, `processed_at`.

_Breakdown:_

**Must-have (Channex):** `revision_id` (**unique**), `channex_booking_id`, `acked_at` — stops double-processing and enforces ack-after-write; **do not skip it.**

**Optional:** `event_type`, `processed_at` (helpful for debugging/audit).

**Required by OTA (not Channex):** none (internal table).

**What this table is for:** an idempotency ledger of processed webhook/feed revisions, so a booking isn't applied twice and each revision is acked exactly once.

**Houses (not hotels):** identical for houses and hotels — pure integration plumbing, unaffected by the property model.

---

## Fully optional entities (defer these)
| Entity | Skip if… | Add when… |
|---|---|---|
| `owner` | you don't do owner payouts/statements | you need owner reporting |
| `review` | reviews aren't in your product yet | you build reviews ([10](../channex/10-sync-reviews.md)) — Airbnb/Booking.com/Expedia only |
| `message_thread` / `message` | no guest inbox yet | you build chat ([11](../channex/11-sync-chats.md)) — 3 OTAs only, no Vrbo |

## Rule of thumb
If a field is a **Channex UUID / OTA code / date / price / dedupe key**, it's
must-have — the sync literally can't route without it. If it's **descriptive,
operational, or a product feature** (owner, extra photos, phone, reviews, chat),
it's optional until that feature exists.

## Back to
→ [00-overview.md](../00-overview.md)
