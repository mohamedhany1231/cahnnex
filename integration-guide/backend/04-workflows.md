# 04 · Workflows — table effects & Channex sync

What happens **in your DB, table by table**, for the two core events — *creating a
unit* and *a booking happening* — each in **two directions**: originated **on our
site** (we push to Channex) or originated **on the OTA/Channex side** (we sync in).

Tables referenced are the minimal schema in
[03-minimal-db-schema.md](03-minimal-db-schema.md):
`house`, `rate_plan`, `availability_calendar`, `rate_calendar`,
`channel_connection`, `channel_mapping`, `booking`, `guest`, `channex_event_log`.

Legend: **INS** = insert row, **UPD** = update, **—** = untouched,
**⇄ Channex** = an API call crosses the boundary.

---

## A. Creating a unit (a house)

### Case A1 — created on OUR site → push out to Channex
The user adds a house in our product; we create the matching Channex entities and
store the returned UUIDs.

| Step | Table | Op | Channex call |
|---|---|---|---|
| 1. Save the house locally | `house` | INS | — |
| 2. Create it in Channex | `house` | UPD (`channex_property_id`, `channex_room_type_id`) | ⇄ `POST /properties`, `POST /room_types` |
| 3. Create at least one rate plan | `rate_plan` | INS + UPD (`channex_rate_plan_id`) | ⇄ `POST /rate_plans` |
| 4. Seed the rolling calendars (see [06-sync-ari](../channex/06-sync-ari.md)) | `availability_calendar`, `rate_calendar` | INS (one row/day/plan for the horizon) | ⇄ `POST /availability`, `POST /restrictions` |
| 5. (Later) connect an OTA | `channel_connection`, `channel_mapping` | INS | ⇄ `POST /channels`, `activate` |

> New Channex room types start at **availability 0** — step 4 is what makes the
> house sellable. Nothing is bookable on OTAs until step 5.

### Case A2 — house already exists on an OTA / created in Channex → sync IN
There is **no "new listing" webhook**. You don't *receive* a unit; you **reconcile**
one that exists on the Channex/OTA side into your DB (e.g. onboarding a host who is
already live on Booking.com).

| Step | Table | Op | Channex call |
|---|---|---|---|
| 1. Pull existing properties/room types/rate plans | — | read | ⇄ `GET /properties`, `GET /room_types`, `GET /rate_plans` |
| 2. Create local rows, storing the Channex UUIDs | `house`, `rate_plan` | INS (with `channex_*_id`) | — |
| 3. Pull the OTA's room/rate codes | — | read | ⇄ `POST /channels/mapping_details` |
| 4. Record the connection + mapping | `channel_connection`, `channel_mapping` | INS | — |
| 5. Backfill calendars from Channex (optional) | `availability_calendar`, `rate_calendar` | INS | ⇄ `GET /availability`, `GET /restrictions` |

> After A2 you are the **source of truth** going forward — resume normal outbound
> ARI (A1 step 4 pattern). Treat the imported calendars as a starting mirror only.

---

## B. When a booking happens

### Case B1 — booked on OUR site (direct) → push out to Channex
A guest books directly on your website. You must tell Channex so every OTA
decrements and you don't get double-booked.

| Step | Table | Op | Channex call |
|---|---|---|---|
| 1. Create/find the guest | `guest` | INS/UPD | — |
| 2. Create the booking (`source = 'direct'`) | `booking` | INS | — |
| 3. Drop availability for the stay dates | `availability_calendar` | UPD (`units_available` → 0) | ⇄ `POST /availability` (push the new count) |
| 4. (Optional) write the booking back to the OTA CRS | `booking` | UPD (`channex_booking_id`) | ⇄ Booking CRS API (**beta**) |

> The critical push is **step 3** — a direct booking must immediately zero the
> availability on OTAs, or another OTA can sell the same night. You are the source
> of truth for availability, so push it authoritatively.

### Case B2 — booked on an OTA → sync IN via Channex
A guest books on Airbnb/Booking.com/Vrbo. Channex creates a **revision** and
notifies you (webhook or feed — see [08-webhooks-resilience](../channex/08-webhooks-resilience.md)).

| Step | Table | Op | Channex call |
|---|---|---|---|
| 1. Receive ping (IDs only) | — | — | ⇄ webhook `POST` **or** `GET /booking_revisions/feed` |
| 2. Dedupe by `revision_id` | `channex_event_log` | INS (unique) — skip if seen | — |
| 3. Pull the source of truth | — | read | ⇄ `GET /booking_revisions/:id` |
| 4. Resolve `room_type_id`/`rate_plan_id` → our ids | (`channel_mapping` / `house`,`rate_plan`) | read | — |
| 5a. status **new**: create guest + booking | `guest`, `booking` | INS | — |
| 5b. status **cancelled**: cancel local booking | `booking` | UPD (`status`) | — |
| 5c. status **modified**: reconcile (staff task or apply) | `booking` | UPD | — |
| 6. Decrement/restore availability to match | `availability_calendar` | UPD | ⇄ `POST /availability` (if you re-assert it) |
| 7. **Ack only after the DB write** | `channex_event_log` | UPD (`acked_at`) | ⇄ `POST /booking_revisions/:id/ack` |

> **Ack after write, never before** — the feed is a 30-minute window. On failure,
> don't ack (it retries) and alert. Dedupe (step 2) is what stops a re-delivered
> revision from creating a second booking.

---

## C. Creating the calendars (availability + rates)

The two calendar tables — `availability_calendar` (units free, per house/date) and
`rate_calendar` (price + rules, per rate_plan/date) — are filled as a **rolling
future window** (one row per day, ~365–540 days ahead; see [../channex/06-sync-ari.md](../channex/06-sync-ari.md)).
Where those rows come from differs by direction.

### Case C1 — calendars authored on OUR site → push out
Normal operation: the calendars are *born in our DB* and pushed to Channex.

| Step | Table | Op | Channex call |
|---|---|---|---|
| 1. On house/rate-plan create, seed the window with defaults | `availability_calendar`, `rate_calendar` | INS (one row/day for the horizon) | — |
| 2. Push the seed out | — | read | ⇄ `POST /availability`, `POST /restrictions` |
| 3. User edits a price/min-stay/opens-closes a date | `rate_calendar` / `availability_calendar` | UPD (only changed rows) | ⇄ delta push (changed dates/fields only) |
| 4. Nightly roll: append the new far-end day, drop the past | `availability_calendar`, `rate_calendar` | INS (tail) | ⇄ push the newly in-range date |

> Filter `date >= today` before every push (past dates are rejected), and push
> **deltas** — only the rows/fields that changed, not the whole calendar.

### Case C2 — calendars exist on Channex/OTA side → sync in (seed only)
Used when onboarding a house already live on an OTA (workflow A2), or as a one-off
verification read. You **import once to seed**, then switch to C1.

| Step | Table | Op | Channex call |
|---|---|---|---|
| 1. Read current ARI from Channex | — | read | ⇄ `GET /availability`, `GET /restrictions` (needs `filter[restrictions]=...`) |
| 2. Write local rows from the response | `availability_calendar`, `rate_calendar` | INS | — |
| 3. Convert units: rates read back as **decimal strings** ("200.00") → store `rate_cents` | `rate_calendar` | UPD | — |
| 4. From now on, author locally and push (C1) | — | — | — |

> This is a **backfill, not an ongoing sync.** Do not keep pulling ARI on a schedule
> — once seeded, your DB leads and Channex follows.

### Source of truth for calendars
**Your PMS is the source of truth for both calendars.** Channex (and the OTAs) hold a
*mirror* of what you push:

- **Availability:** you own it. Even Channex's booking auto-decrement is treated as a
  mirror — you re-assert authoritative `units_available` yourself (see invariant 1).
- **Rates & restrictions:** you own them; OTAs never write prices back to you.
- **The only inbound truth is a booking** (workflow B2) — that changes *availability*,
  which you then recompute and push. The OTA is authoritative for *the reservation*,
  you remain authoritative for *the calendar*.
- **C2 is the one exception**, and only momentarily: during onboarding, Channex's
  existing ARI seeds your empty calendars. The instant seeding finishes, ownership
  flips back to you.

> Rule of thumb: **bookings flow in, calendars flow out.** If a value describes *what
> is for sale* (availability/price/rules) it originates in your DB and is pushed. If
> it describes *someone buying* (a booking) it originates at the OTA and is pulled.

---

## D. How pricing is calculated

Pricing splits into two very different numbers that people wrongly treat as one:

- **Sell price** — *what a night costs* (goes in `rate_calendar.rate_cents`, pushed to
  OTAs). **We compute this.**
- **Booking price** — *what a specific guest actually paid* (goes in `booking.amount` +
  `nightly_prices`). For OTA bookings **the OTA computes this**, not us.

### Case D1 — sell price for our calendar (outbound)
Calculated in our system, then pushed. A typical build-up:

```
base_rate (per rate_plan)
  ± seasonal / weekend adjustment      (date-driven)
  ± length-of-stay or last-minute rule
  ± occupancy (only if sell_mode = per_person → rates[] per occupancy)
  = rate_cents  → rate_calendar(date)  → POST /restrictions
```

| Table | Op | Note |
|---|---|---|
| `rate_calendar` | INS/UPD `rate_cents` | the computed sell price per date/plan |

- Store the **final computed number** in `rate_calendar` (Channex has no pricing
  engine — it distributes the number you send).
- The OTA may add **its own commission/markup** on top before showing the guest; that
  is the OTA's layer, invisible to Channex and not something you store as the sell price.
- For `per_person` plans, the "price" is the `rates[]` array by occupancy, not a scalar.

### Case D2 — booking price (inbound from OTA vs. direct)
| Origin | Where the total comes from | What you store |
|---|---|---|
| **OTA booking (B2)** | The **OTA/Channex revision** — `amount`, per-day `days{date:price}`, `currency`, `payment_collect` | Store the revision's numbers **as received** into `booking.amount` / `nightly_prices`. **Do not recompute from `rate_calendar`.** |
| **Direct booking (B1)** | **We** compute it by summing `rate_calendar` for the stay dates (+ any fees/taxes you add) | Store our computed total in `booking.amount` |

Why not recompute an OTA booking's total from your calendar: the guest may have booked
at a **past rate**, under an **OTA promotion**, in a **different currency**, or with
**OTA-side taxes/fees** — the revision's `amount` is the contractual truth for that
reservation. Recomputing would silently disagree with what the guest paid.

### Source of truth for pricing
| Number | Source of truth | Direction |
|---|---|---|
| **Sell price** (`rate_calendar`) | **Us** — always | outbound push |
| **Direct booking total** | **Us** (from our calendar) | internal |
| **OTA booking total** (`booking.amount`, `nightly_prices`) | **The OTA** (via the revision) | inbound — store as-is |
| Commission / OTA markup shown to guest | The OTA (not exposed) | not stored |
| Who collects the money (`payment_collect`) | The OTA revision (`ota` vs `property`) | inbound |

> One-liner: **we own the price we *offer*; the OTA owns the price a guest *paid*.**
> Offered price flows out of `rate_calendar`; paid price flows in on the booking and
> is stored verbatim — never overwritten by a recomputation.

---

## The two invariants across every case
1. **One source of truth for availability = you.** Whether the booking came from
   your site (B1) or an OTA (B2), `availability_calendar` is updated locally and
   **pushed** so all OTAs reflect it. Channex's auto-decrement is a mirror, not the source.
2. **Every Channex UUID is stored on its row at creation time** (`channex_*_id`) —
   that's the mapping that lets steps 4 above resolve OTA data back to your entities.

## Related
→ [03-minimal-db-schema.md](03-minimal-db-schema.md) · [../channex/06-sync-ari.md](../channex/06-sync-ari.md) · [../channex/07-sync-bookings.md](../channex/07-sync-bookings.md) · [../channex/08-webhooks-resilience.md](../channex/08-webhooks-resilience.md)
