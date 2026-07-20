# 11 · Sync Chats (guest messaging)

Channex has a **Messages API** (read + reply threads), also **app-gated and narrow**.
This is the biggest gap vs. a full PMS inbox — if multi-channel messaging is central
to your product, budget real build effort or a third-party layer.

**Requires the "Messaging & Reviews" app enabled.**
Docs: https://docs.channex.io/api-v.1-documentation/messages-collection.md ·
app/channel support: https://help.channex.io/en/articles/9979352-messaging-reviews-app

## Coverage — 3 OTAs only
Supported channels: **Booking.com, Expedia, Airbnb**. **No Vrbo. No email / SMS /
WhatsApp.** OTA threads only.

## What you can do
- `GET /messages` — read threads/messages.
- Reply, send attachments, close a thread, mark "no reply needed" (Booking.com).
- Build the inbox UI yourself — Channex gives data, not a UI.

## What's missing (build / integrate elsewhere)
- **No email / SMS / WhatsApp** — OTA channels only.
- **No automation** — no auto-replies, templates, AI, or team routing.
- **No Vrbo messaging.**
- No "turn an inquiry into a booking from the thread" action (see
  [09-approve-reject-bookings.md](09-approve-reject-bookings.md)).

## OTA differences (examples)
- **Airbnb:** read + reply threads.
- **Booking.com:** read + reply, attachments, close thread, mark no-reply-needed.
- **Vrbo:** **not supported** — no messaging via Channex.

## Next
→ [12-certification-go-live.md](12-certification-go-live.md)
