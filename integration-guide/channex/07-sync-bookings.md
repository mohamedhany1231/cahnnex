# 07 · Sync Bookings

Two directions. Inbound (OTA → PMS) is the well-supported path; outbound
(PMS → OTA) exists but is beta. Delivery mechanics (webhooks, feed, ack, the
30-minute window) are in [08-webhooks-resilience.md](08-webhooks-resilience.md) —
this file is *what* a booking is and how to apply it.

Docs: https://docs.channex.io/api-v.1-documentation/booking-revisions-feed.md

## A. Booking created on an OTA → our site (inbound)
A guest books on Booking.com/Airbnb/Vrbo → Channex creates a **revision** →
you're notified (webhook or feed) → you **pull** the revision and apply it.

1. Get `revision_id` (from webhook or feed) → `GET /booking_revisions/:id`
   (the webhook body is just IDs; the pull is the source of truth).
2. Check `property_id` is yours; **dedupe** by `booking_id` (can resend).
3. Route on `status`:
   - `new` → create booking (source = `ota_name`, keep `ota_reservation_code`).
   - `cancelled` → find local booking via `booking_id` mapping → cancel, release inventory.
   - `modified` → reconcile (log + staff task, or your own apply logic).
4. Resolve each `rooms[].room_type_id` / `rate_plan_id` through the mapping table
   ([03-mapping-backbone.md](03-mapping-backbone.md)). A booking can span multiple
   rooms. `amount` is a decimal string (major units).
5. **Ack only after the DB write** → `POST /booking_revisions/:id/ack`.

Key fields (treat every one as possibly null): `booking_id` (stable across
revisions), `status`, `property_id`, `ota_name`, `ota_reservation_code`,
`arrival_date`, `departure_date`, `amount`, `currency`, `payment_collect`
(`ota`/`property`), `customer{...}`, `rooms[]` (`room_type_id`, `rate_plan_id`,
`occupancy`, `days{date:price}`, `guests[]`).

> **Never drop an OTA booking.** No free room → ingest as overbooked/flagged.

## B. Booking created on our site → OTA (outbound, beta)
Use the **Booking CRS API** to create/modify/cancel a booking back to the OTA. It
is marked **beta/experimental** and is diff-based (OTA-side updates won't clobber
your changes). Treat as not-production-ready; verify on staging before relying on it.

## OTA differences (examples)
- **Booking.com:** full inbound new/modify/cancel; `payment_collect` distinguishes
  OTA-collected vs property-collected.
- **Airbnb:** inbound bookings arrive the same way; note Airbnb's request-to-book
  flow is separate — see [09-approve-reject-bookings.md](09-approve-reject-bookings.md).
- **Vrbo:** inbound bookings supported; some guest fields may be masked/limited.

## Next
→ [08-webhooks-resilience.md](08-webhooks-resilience.md)
