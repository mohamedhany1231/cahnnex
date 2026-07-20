# 04 · Connect OTAs — Backend

Connecting/mapping OTA channels via the **Channel API** (vs. the Channex
dashboard). May require **Channel API access** (historically Whitelabel-gated) —
the first `test_connection` call confirms whether your account has it.

Docs: https://docs.channex.io/api-v.1-documentation/channels-collection.md

## Flow
```
GET  /channels/list                → OTAs available to connect
POST /channels/test_connection     {"channel","settings":{"hotel_id"}}   → creds valid?
POST /channels/mapping_details     {"channel","settings":{"hotel_id"}}   → OTA rooms & rates
POST /channels                     {"channel": ATTRS}                    → create (inactive)
POST /channels/:id/activate        {}                                    → go live
POST /channels/:id/deactivate      {}   ·  DELETE /channels/:id (inactive only)
GET  /groups                       → find the group_id that owns the property
```

`POST /channels` mandatory fields: `channel` (e.g. `BookingCom`, `AirBNB`,
`ExpediaRapid`), `group_id`, `properties: [property UUID]`, `rate_plans[]` (each
`rate_plan_id` + `settings` mapping codes), `settings.hotel_id`. Create with
`is_active: false`, then activate. Full field table: [../CHANNEX_INTEGRATION.md](../../CHANNEX_INTEGRATION.md) §6.

Common 422s: missing/inaccessible `group_id` ("You not have access to requested
group" → resolve via `GET /groups`); string codes instead of integers for
Booking.com; `DELETE` on an active channel ("is active" → deactivate first).

## Can a user self-connect an OTA with **no manual step from us**?

**Partially — and it depends on the OTA.** You can build the whole connect flow on
the Channex API, but the *OTA side* almost always needs an action you can't perform
for the user:

| OTA | Self-serve? | The unavoidable manual/OTA-side step |
|---|---|---|
| **Airbnb** | Closest to one-click | Host authorizes the connection (OAuth-style consent) from their Airbnb account. After consent, mapping is API-driven. |
| **Booking.com** | Not zero-touch | The property must accept/authorize the connection request on Booking.com's side (connectivity provider request) and provide the `hotel_id`. Approval happens in Booking.com's extranet, not our UI. |
| **Vrbo / Expedia** | Least self-serve | Onboarding via Expedia Partner Central; property/room ids provisioned there, often with a manual review before ARI flows. |

**Practical answer:** design the frontend to be self-serve
([05-connect-otas-frontend.md](05-connect-otas-frontend.md)), but expect to surface
OTA-side instructions (enter `hotel_id`, "approve the request in your Booking.com
extranet", "authorize on Airbnb"). Full hands-off connection is realistic only for
OTAs that expose a consent/OAuth handshake (Airbnb-like); credential/approval-based
OTAs (Booking.com, Vrbo) always involve a step outside our system.

## Next
→ [05-connect-otas-frontend.md](05-connect-otas-frontend.md)
