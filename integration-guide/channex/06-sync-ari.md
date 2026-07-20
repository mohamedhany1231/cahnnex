# 06 · Sync ARI (availability, rates, restrictions)

ARI is the **outbound** heartbeat of the integration: the PMS pushes what's for
sale, Channex fans it out to every mapped OTA. This is *not* bookings — see the
ARI-vs-bookings table in [00-overview.md](../00-overview.md).

Docs: https://docs.channex.io/api-v.1-documentation/availability-and-rates/availability.md ·
https://docs.channex.io/api-v.1-documentation/availability-and-rates/restrictions.md

## Availability — per room type
`POST /availability` under `{"values": [...]}`. Mandatory: `property_id`,
`room_type_id`, `availability` (int), and either `date` or `date_from`+`date_to`
(inclusive range).

## Restrictions — per rate plan
`POST /restrictions` under `{"values": [...]}`. Mandatory: `property_id`,
`rate_plan_id`, a date/range, and at least one restriction field:
- `rate` — integer **cents** (for `per_room` plans), **or**
- `rates[]` — `[{occupancy, rate}]` array (for `per_person` plans; not a scalar)
- `min_stay_arrival`, `min_stay_through`, `max_stay`, `stop_sell`,
  `closed_to_arrival` / `closed_to_departure` (CTA/CTD)

## Rules that make ARI cheap and correct
- **Partial updates apply as partial** — send only changed fields for changed dates.
  A `{rate}`-only value leaves min-stay/closures untouched. Do delta pushes.
- **Filter out past dates** (`date >= today`) — past dates are rejected.
- Send availability and restrictions as **separate** messages; batch by date range.
- **Be the source of truth.** Push authoritative availability yourself; treat
  Channex's booking auto-decrement as a mirror, not a source (it only fires if
  enabled in property settings).
- Verify by reading back: `GET /availability?...` and `GET /restrictions?...` —
  the restrictions read **requires** `filter[restrictions]=rate,min_stay_arrival,...`
  or it 400s. Rates read back as decimal strings.

## OTA differences (examples)
Channex normalizes ARI, so you push once; per-OTA nuances:
- **Booking.com:** supports full rate + restriction set (min-stay, CTA/CTD, stop-sell).
- **Airbnb:** availability + nightly price + min-stay; some restriction types are
  ignored/limited on Airbnb's side.
- **Vrbo:** rate + availability + stay rules; confirm which restrictions the Vrbo
  channel honors before relying on CTA/CTD.

## Next
→ [07-sync-bookings.md](07-sync-bookings.md)
