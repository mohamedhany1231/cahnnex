# Channex Webhook Flow — trigger → DB

> **Reality check first:** Channex only emits **booking** webhooks.
> There is **no `new listing` webhook and no `new review` webhook** in the
> Channex API — Channex is a *channel manager* (it moves availability/rates out
> and bookings in), not a listing/review platform. The full webhook catalog is
> exactly three events, all on one callback URL:
>
> | Event | Fires when |
> |-------|-----------|
> | `booking_new` | a new OTA booking arrives |
> | `booking_modification` | an existing booking changes OTA-side |
> | `booking_cancellation` | an existing booking is cancelled OTA-side |
>
> "Listings" (properties/room types/rate plans) and reviews are things the PMS
> *pushes to* or reads from Channex — see the bottom section for how those are
> handled instead.

---

## The one flow that matters (all 3 booking events share it)

```
 OTA (Booking.com…) ──booking change──▶ Channex creates a REVISION
        │
        ▼
  ┌───────────────────────────────────────────────────────────────┐
  │ 1. Channex POSTs your callback  →  POST /channex/webhook       │
  │    body = { event, payload:{ revision_id, booking_id,          │
  │             property_id }, user_id, timestamp }                │
  │    ⚠ body carries IDs only — NOT the booking data              │
  └───────────────────────────────────────────────────────────────┘
        │  ChannexWebhookController.handleWebhook()
        ▼
  ┌───────────────────────────────────────────────────────────────┐
  │ 2. Guard clauses (return early, no ack needed on webhook path) │
  │    • user_id is us?      → skip (echo of our own ARI push)     │
  │    • property not ours?  → skip                                │
  └───────────────────────────────────────────────────────────────┘
        │  ChannexWebhookService.handleWebhookEvent()
        ▼
  ┌───────────────────────────────────────────────────────────────┐
  │ 3. PULL the source of truth (webhook was only a ping)          │
  │    GET /booking_revisions/:revision_id                         │
  │    → BookingRevisionDto { status, rooms[], customer, amount… } │
  └───────────────────────────────────────────────────────────────┘
        │  applyAndAck()  — routes on revision.status
        ▼
  ┌─────────────┬──────────────────────┬──────────────────────────┐
  │ status=new  │ status=cancelled     │ status=modified          │
  │             │                      │                          │
  │ create      │ find local booking   │ log + flag for human     │
  │ booking     │ via mapping → cancel │ (don't auto-rewrite a     │
  │ (dedupe by  │                      │  live calendar)          │
  │ booking_id) │                      │                          │
  └─────────────┴──────────────────────┴──────────────────────────┘
        │  DB WRITE happens here (your PMS domain call)
        ▼
  ┌───────────────────────────────────────────────────────────────┐
  │ 4. ACK only after a successful DB write                        │
  │    POST /booking_revisions/:revision_id/ack                    │
  │    (failure → leave UNACKED so it retries in the 30-min window │
  │     + ALERT — the feed is a cliff, not a durable queue)        │
  └───────────────────────────────────────────────────────────────┘
        │
        ▼
  ┌───────────────────────────────────────────────────────────────┐
  │ 5. Controller returns HTTP 200 → Channex marks delivery done   │
  └───────────────────────────────────────────────────────────────┘
```

**Backstop (not a webhook, same core):** a scheduled `drainFeed()` polls
`GET /booking_revisions/feed` (~every 15 min with webhooks, ~1 min feed-only)
and runs the exact same steps 3–4 for anything a webhook missed. Unacked
revisions expire from the feed after **30 minutes, permanently** — that's why
step 4 acks only after the write and alerts on failure.

---

## Per-event, trigger → DB

### `booking_new`
1. Guest books on OTA → Channex revision `status: "new"`.
2. Webhook ping → pull revision by id.
3. Dedupe by `booking_id` (webhooks/feed can resend).
4. Map each `rooms[].room_type_id` / `rate_plan_id` via your mapping table;
   `amount` is a **major-unit string** ("230.00") → your money type.
5. Create booking (source = `ota_name`, keep `ota_reservation_code`). No free
   room? Ingest as **overbooked/flagged** — never drop an OTA booking.
6. Persist `(booking, channex booking_id)` mapping → ack.

### `booking_cancellation`
1. Cancellation on OTA → revision `status: "cancelled"`.
2. Pull revision → look up local booking via the `booking_id` mapping.
3. Cancel it in the PMS (release inventory) → ack.

### `booking_modification`
1. Change on OTA → revision `status: "modified"`.
2. Pull revision → **log + create a reconciliation task for staff**, then ack.
3. Deliberately NOT auto-applied: date/room/price rewrites on a live calendar
   need reconciliation UX. Replace with your own apply logic when ready.

---

## "new listing" / "new review" — why there's no webhook, what to do

| You mean… | In Channex terms | How it actually works (no inbound webhook) |
|-----------|------------------|--------------------------------------------|
| **New listing** | property / room type / rate plan | **Outbound**: the PMS *creates* these via `POST /properties`, `/room_types`, `/rate_plans` during content sync, stores the returned UUIDs in the mapping table. Channex never pushes a "listing" event back. |
| **New availability/rate** | ARI | **Outbound push only**: `POST /availability`, `POST /restrictions`. Push-only from PMS → Channex; nothing to receive. |
| **New review** | — | **Not a Channex feature.** Reviews live on the OTA (Booking.com/Airbnb) or a reputation tool. Channex has no review endpoint or webhook. |

So the only trigger→DB *inbound* flow Channex gives you is the booking one above.
Everything else is the PMS pushing outward and recording the returned UUID —
there is no webhook to listen for on those.
