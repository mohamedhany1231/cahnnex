# 01 · Setup & Auth

Docs: https://docs.channex.io/api-v.1-documentation/api-basics.md

## Environments
- **Sandbox:** `https://staging.channex.io/api/v1` — build & test here first.
- **Production:** `https://app.channex.io/api/v1`.

Get an API key from the Channex dashboard (Applications → API key). Use a
**separate key per environment**.

## Auth
Every request carries the header:
```
user-api-key: <your key>
```
No OAuth for the core API. (OTA-side connections have their own auth — see
[04-connect-otas-backend.md](04-connect-otas-backend.md).)

## Response envelope
| Case | Shape |
|---|---|
| Success | `{"data": {...}}` or `{"data": [...]}` — unwrap `data`. Lists add `"meta"` (pagination). |
| Error | `{"errors": {"code","title","details?"}}` with 400/401/404/422. `details` is an **optional** array (present on validation errors, absent on 401) — don't assume it exists. |

## Conventions to bake in now
- POST/PUT bodies wrap attributes under the entity name: `{"property": {...}}`,
  `{"room_type": {...}}`, `{"rate_plan": {...}}`, `{"channel": {...}}`.
- Dates: ISO `YYYY-MM-DD`.
- Money: **integer minor units (cents)** on writes; **decimal strings** (`"120.00"`)
  on reads and in booking payloads. Don't mix them up.
- Keep payloads < 10 MB. Send availability and restrictions as **separate** messages.
- No published hard rate limits, but batch/debounce — hundreds of tiny requests/min
  is abuse-shaped.

## Next
→ [02-sync-listings.md](02-sync-listings.md)
