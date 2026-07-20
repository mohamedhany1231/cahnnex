# 09 · Approve / Reject Bookings

**Read before promising this feature: Channex largely does NOT support it via API.**
"Request to book" / inquiry decisioning is an OTA-native workflow that Channex does
not expose. Most OTA bookings that reach you are already **confirmed** — there is
nothing to approve.

## What Channex does NOT have (no endpoint)
- Accept / decline a **reservation request** (e.g. Airbnb "request to book")
- Pre-approve / decline an **inquiry**
- Send a **special offer** (custom price/dates for a guest to accept)
- Send an **alteration request** the guest must approve (Channex only has direct
  diff-modify via the beta CRS API — no guest-approval handshake)

If your product needs request/inquiry decisioning, that logic **cannot be built on
Channex** today — you'd integrate the OTA directly or drop the feature.

## What you CAN do (approximations)
- **Cancel** a confirmed booking after the fact via your PMS + the beta Booking CRS
  cancel — not the same as declining a request, and may incur OTA penalties.
- **Stop-sell / close availability** via restrictions ([06-sync-ari.md](06-sync-ari.md))
  to stop *new* bookings — a blunt, pre-emptive control, not per-booking approval.
- Treat every inbound revision as auto-accepted and handle exceptions operationally
  (overbooking → flag; see [07-sync-bookings.md](07-sync-bookings.md)).

## OTA differences (examples)
- **Airbnb:** has a real request-to-book / pre-approval / special-offer model — **none
  of it reachable through Channex.** Instant-Book listings arrive as confirmed bookings.
- **Booking.com:** almost entirely instant/confirmed; little concept of approval, so
  the gap rarely bites.
- **Vrbo:** request-to-book exists on Vrbo but is **not exposed by Channex** either.

## Next
→ [10-sync-reviews.md](10-sync-reviews.md)
