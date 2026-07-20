# 05 · Connect OTAs — Frontend

The "connect a channel" UX sits on top of the backend flow in
[04-connect-otas-backend.md](04-connect-otas-backend.md). Because OTA connection is
never fully hands-off (see that file), the frontend's real job is to **guide the
user through the OTA-side step** and then confirm mapping.

## Recommended screen flow
1. **Pick an OTA** — list from `GET /channels/list`. Show Airbnb, Booking.com, Vrbo, etc.
2. **Collect what the OTA needs** — an OTA-specific form:
   - **Booking.com:** `hotel_id`; tell the user to approve our connectivity request in their extranet.
   - **Airbnb:** a "Connect with Airbnb" button that sends the host through the consent/OAuth step, then returns.
   - **Vrbo/Expedia:** property ids from Expedia Partner Central + onboarding notice.
3. **Test** — call `test_connection`; show green/red with the OTA's error text.
4. **Auto-map** — call `mapping_details`, then render the OTA's rooms/rates next to the user's Channex room types/rate plans. Pre-match by name; let the user correct. Save via `POST /channels` (see mapping rules in [03-mapping-backbone.md](03-mapping-backbone.md)).
5. **Activate** — `POST /channels/:id/activate`. Show live status; offer deactivate.

## UX principles
- **Never hide the OTA-side step** — a "we're waiting for you to approve in
  Booking.com" state prevents confused "it's not working" tickets.
- Surface `test_connection` / mapping errors verbatim (they're OTA-authored and
  actionable, e.g. "room not mapped").
- Block activation until every room type + rate plan is mapped (unmapped = the OTA
  shows "Not mapped").
- Reflect channel state (`is_active`) live; re-poll after activate.

## OTA differences (examples)
- **Airbnb:** consent/OAuth button → mostly self-serve after authorization.
- **Booking.com:** credential + extranet approval → show a pending-approval state.
- **Vrbo:** Partner Central onboarding → most manual; set expectations up front.

## Next
→ [06-sync-ari.md](06-sync-ari.md)
