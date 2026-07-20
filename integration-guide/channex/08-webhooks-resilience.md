# 08 · Webhooks, Feed & Resilience

The delivery layer under [07-sync-bookings.md](07-sync-bookings.md). Get this wrong
and you silently lose bookings. Two mechanisms, same apply→ack core.

Docs: https://docs.channex.io/api-v.1-documentation/webhooks.md ·
https://docs.channex.io/api-v.1-documentation/booking-revisions-feed.md

## Webhook (push) — low latency
Register once:
```json
POST /webhooks
{"webhook": {
  "callback_url": "https://you/api/channex",
  "event_mask": "booking_new;booking_modification;booking_cancellation",
  "property_id": null,        // null = all properties on the account
  "is_active": true, "send_data": true }}
```
Channex POSTs `{event, payload:{booking_id, property_id, revision_id}, user_id,
timestamp}`. The body carries **IDs only** — pull the revision for the truth.
`user_id` = the actor: **null or your own id ⇒ skip** (it's the echo of your own push).

## Feed (poll) — real-time backstop
`GET /booking_revisions/feed` covers the **whole account** in one call, oldest-first,
paginated (`meta.total`, `limit` default 10). **Drain until `meta.total` is 0** each
tick — don't grab one page. Also catches anything a webhook missed.

## The one rule that matters: the feed is a 30-minute window, not a queue
An unacked revision is re-served for ~30 min (with a warning email to the account
owner), then **drops out permanently**. Acked revisions never reappear. So:
- **Ack only after a successful DB write.** On write failure, **don't ack** (it
  retries within the window) **and alert**.
- A feed/webhook-only integration loses bookings on any outage > 30 min.

## Outage recovery (manual, not a cron)
After a known gap, backfill from the durable list:
```
GET /bookings?filter[inserted_at][gte]=<outage_start>   # paginated, newest-first
```
Dedupe by Channex `booking_id`. Do **not** run this on a schedule — it re-pulls the
same bookings forever and is heavy for no benefit while the poller is healthy.

## Checklist
- [ ] Dedupe by `booking_id` (webhook + feed can both deliver the same revision).
- [ ] Skip self-caused events (`user_id`).
- [ ] Ack after write; alert on ack/write failure.
- [ ] Drain the feed to `meta.total == 0`.
- [ ] Pair with `GET /bookings` recovery for post-outage backfill.
- [ ] Webhooks don't remove the 30-min window or the ack requirement — run both.

## Next
→ [09-approve-reject-bookings.md](09-approve-reject-bookings.md)
