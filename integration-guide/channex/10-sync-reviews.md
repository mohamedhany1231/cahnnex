# 10 · Sync Reviews

Channex has a **Reviews API** (read + reply), but it is **narrow and app-gated**.

**Requires the "Messaging & Reviews" app enabled** on the account.
Docs: https://docs.channex.io/api-v.1-documentation/reviews-collection.md ·
app/channel support: https://help.channex.io/en/articles/9979352-messaging-reviews-app

## Coverage — 3 OTAs only
Supported channels: **Booking.com, Expedia, Airbnb**. **No Vrbo.** No aggregation of
non-OTA reviews.

## What you can do
- **Read** reviews via `GET /reviews` (+ filters).
- **Reply** to a review on all three supported OTAs.
- **Submit a host review of the guest** — **Airbnb only.** Booking.com & Expedia are
  **reply-only** (you cannot submit a guest review through Channex).

## What's missing (build/ integrate elsewhere)
- No **automated review requests** / triggers.
- No review analytics or dashboards (raw data only — you build the UI).
- No Vrbo reviews at all.

## OTA differences (examples)
| OTA | Read | Reply | Submit host→guest review |
|---|---|---|---|
| **Airbnb** | ✅ | ✅ | ✅ |
| **Booking.com** | ✅ | ✅ | ❌ (reply only) |
| **Expedia** | ✅ | ✅ | ❌ (reply only) |
| **Vrbo** | ❌ | ❌ | ❌ (not supported) |

## Next
→ [11-sync-chats.md](11-sync-chats.md)
