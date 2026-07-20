# Channex vs. Hostaway — Dashboard Capability Comparison

**Purpose:** what you can realistically build into a dashboard **on top of the Channex API**, compared to the feature set an operator gets from the **Hostaway dashboard**.

**The core distinction:**

- **Channex** is a **channel manager** — a distribution/connectivity layer. Its API is built around pushing ARI (availability, rates, inventory) to OTAs and pulling bookings back. It exposes a *thin* messaging & reviews layer, but it is **not a PMS**. Anything operational (tasks, automations, accounting, guest experience) you must **build yourself** — Channex just gives you the OTA pipe.
- **Hostaway** is a full **Property Management System (PMS) + channel manager** — the operational features come **prebuilt in the product**.

So the honest framing: *"With Channex you get connectivity + raw data via API and build the dashboard; with Hostaway you get a finished dashboard."*

---

## Comparison Table

| Capability | Channex (via API — what you can build on) | Hostaway (prebuilt in dashboard) |
|---|---|---|
| **Listing / content sync** | ✅ Property, room types, rate plans as API resources (UUID-mapped). You push/pull content, photos, descriptions. Model is **room-type based** (`count_of_rooms`), not per-unit. | ✅ Full listing management UI across Airbnb, Vrbo, Booking.com, Google, Expedia. Per-listing content, photos, amenities managed in-app. |
| **Availability / calendar sync** | ✅ `POST/GET /availability` per room type. Real-time ARI push; you build the calendar UI. | ✅ Multi-calendar UI out of the box, drag-to-block, no double bookings. |
| **Rates & restrictions sync** | ✅ `POST/GET /restrictions` — rate, min/max stay, stop-sell, CTA/CTD. Minor-unit (cents). You build the pricing UI. | ✅ Rate management UI + **built-in dynamic pricing** and AI revenue management. |
| **Booking sync (inbound)** | ✅ **Booking Revisions feed** (`/booking_revisions/feed`) + **webhooks** (`booking_new / modification / cancellation`). 30-min expiry window — you must build a resilient poller/ack loop. | ✅ Reservations arrive automatically, full reservation lifecycle UI, no polling to build. |
| **Booking management (modify/cancel)** | ⚠️ You receive revisions; **applying** modifications/cancellations is **your logic to build**. No rich reservation workflow. | ✅ Full reservation management, statuses, modifications, cancellations in-app. |
| **Multi-channel / OTA connect** | ✅ Channel API (`/channels`, `test_connection`, `mapping_details`, activate) — you can build your own "connect a channel" flow (may be Whitelabel-gated). | ✅ One-click channel connections in-app for major OTAs. |
| **Multi-chat / Unified inbox** | ⚠️ **Messages API** exists (`/messages`) but **only Booking.com, Expedia, Airbnb**, and requires the **Messaging & Reviews app** enabled. Read + reply threads via API. **No email/SMS/WhatsApp**, no automation — you build the inbox UI yourself. | ✅ **Unified inbox** across Airbnb, Vrbo, Booking.com **+ email, SMS, WhatsApp**. AI replies, templates, auto-responses (~90% of routine replies), team routing/assignment. |
| **Reviews** | ⚠️ **Reviews API** exists (read + reply) via the **Messaging & Reviews app** — **Booking, Expedia, Airbnb only**. No automation, no analytics; you build the UI. | ✅ Guest reviews management + **automated review sending**, review dashboards. |
| **Tasks (cleaning / maintenance)** | ❌ **No task API.** Not a Channex concept — you build task management entirely from scratch. | ✅ Built-in task management (cleaning & maintenance), assignment, scheduling. |
| **Automation / workflows** | ❌ No automation engine. Webhooks are your only trigger primitive — you build all automation logic. | ✅ Automated messaging, triggers, scheduled workflows in-app. |
| **AI features** | ❌ None. | ✅ AI replies, AI revenue management, hosting-quality insights. |
| **Guest experience (portal / check-in / upsells)** | ❌ None. | ✅ Guest portal, direct booking engine, upsells. |
| **Direct booking engine / website** | ❌ Not provided (Channex is OTA distribution only). | ✅ Direct booking website + booking engine. |
| **Payments / financials / owner statements** | ❌ No payment or accounting layer. | ✅ Owner statements, financial reporting, payment processing. |
| **Reporting & analytics** | ⚠️ Raw data only — you build reporting on top of the API. | ✅ Advanced prebuilt reporting dashboards. |
| **Multi-property / groups** | ✅ `/groups`, account-wide feed covers all properties one key can see. | ✅ Portfolio-level management in-app. |
| **Extensibility / white-label** | ✅✅ **This is Channex's strength** — full REST API, webhooks, white-label; you own the entire UX. | ⚠️ API exists but you're building *around* a finished product, not composing primitives. |

**Legend:** ✅ available · ⚠️ partial / build-required · ❌ not available

---

## Summary by requested area

- **Syncing (bookings, listings, availability, rates)** — **Parity in capability.** Both sync the core OTA data. Difference is *form*: Channex = API primitives you wire into a custom dashboard; Hostaway = ready-made UI. With Channex you own the calendar/rate/booking screens.
- **Reviews** — **Channex has it, but narrow.** Read + reply via the Reviews API, **Booking / Expedia / Airbnb only**, requires the Messaging & Reviews app, no automation/analytics. Hostaway adds automated review requests + management UI.
- **Multi-chat / unified inbox** — **Biggest gap.** Channex Messages API covers **only 3 OTA channels**, no email/SMS/WhatsApp, no AI/automation. Hostaway is a true unified inbox with AI and multi-team routing. If multi-chat is central to your product, budget significant build effort on Channex — or a third-party messaging layer.
- **Tasks** — **Not in Channex at all.** Must be built from scratch. Native in Hostaway.
- **Automation / AI / guest portal / direct booking / accounting** — **Not in Channex.** These are PMS features you'd build yourself or integrate separately.

## Synced actions: what Hostaway can do that the Channex API cannot

Scope: **only outward-facing actions that actually push to an OTA or guest** — booking write-backs, messaging, reviews. (Internal/analytics excluded per request.)

First, what Channex **can** push (so we're fair):

- **Booking write-back** — create / modify / cancel a booking back to the OTA via the **Booking CRS API** (⚠️ marked *beta / experimental*). Diff-based, so OTA updates don't clobber your changes.
- **No-show / card problems** — report **No Show, Invalid Card, Cancel Due to Invalid Card** via the **Reporting API** (**Booking.com only**).
- **Messaging** — send/reply, attachments, close thread, mark "no reply needed" (Booking.com).
- **Reviews** — read + reply on all 3 OTAs; submit a **host review of the guest** (**Airbnb only**).
- Channels for messaging & reviews: **Booking.com, Airbnb, Expedia only.**

### Actions available in Hostaway but NOT via the Channex API

| Area | Action Hostaway syncs to OTA/guest | Channex API |
|---|---|---|
| **Booking mgmt** | **Accept / decline a reservation request** (Airbnb "request to book") | ❌ No endpoint |
| **Booking mgmt** | **Pre-approve / decline an inquiry** (Airbnb) | ❌ No endpoint |
| **Booking mgmt** | **Send a special offer** to an inquiry (custom price/dates for guest to accept) | ❌ No endpoint |
| **Booking mgmt** | **Send an alteration request** the guest must approve (vs. Channex's direct diff-modify) | ⚠️ Only direct CRS modify (beta) — no guest-approval flow |
| **Booking mgmt** | Resolution center / **damage claim / security deposit** | ❌ Not in scope |
| **Payments** | Charge card / send payment request / collect balance | ❌ Not in scope |
| **No-show / card issues** | Report across channels | ⚠️ **Booking.com only** (Reporting API) — no other OTA |
| **Reviews** | **Submit host review of guest on Booking.com & Expedia** | ⚠️ Host review submit is **Airbnb only**; Booking/Expedia = reply only |
| **Reviews** | Send/trigger **guest review requests** | ❌ No endpoint |
| **Messaging** | Guest messaging on **Vrbo** | ❌ Not supported (no Vrbo messaging) |
| **Messaging** | Guest contact via **email / SMS / WhatsApp** | ❌ OTA threads only |
| **Messaging** | Turn an inquiry **into a confirmed booking** from the thread | ❌ No accept-from-inquiry action |

### Actions that ARE covered by the Channex API (no gap)

- Push availability / rates / restrictions (ARI) — full parity.
- Receive bookings (new/modified/cancelled) — revisions feed + webhooks.
- Create / modify / cancel booking back to OTA — Booking CRS API (beta).
- Reply to guest messages — Booking.com, Airbnb, Expedia.
- Reply to reviews — all 3 OTAs; submit guest review — Airbnb.
- No-show / invalid-card reporting — Booking.com.

**Bottom line for synced actions:** the real gaps are (1) **request/inquiry decisioning** — accept/decline/pre-approve/special-offer flows don't exist in Channex; (2) **cross-channel messaging** — Channex is 3 OTAs only, no Vrbo, no email/SMS/WhatsApp; (3) **review submission beyond Airbnb**; and (4) **payments/claims**. Everything else (ARI, booking write-back, reply-to-message, reply-to-review) has a Channex path.

## When each makes sense

- **Build on Channex** if you want to own the product/UX, white-label it, control the data model, and treat OTA connectivity as infrastructure — accepting that inbox/reviews are thin and tasks/automation/accounting are yours to build.
- **Use Hostaway** if you want a finished operational dashboard now and don't need to own the UI.

---

## Verify before committing (docs blocked from automated fetch)

The messaging/reviews scope above comes from Channex search results and the skill reference. Confirm these two pages directly, since channel coverage and app-gating drive your inbox/reviews scope:

- Messages API — https://docs.channex.io/api-v.1-documentation/messages-collection
- Reviews API — https://docs.channex.io/api-v.1-documentation/reviews-collection
- Messaging & Reviews app (channel support) — https://help.channex.io/en/articles/9979352-messaging-reviews-app

_Tip: append `.md` to any docs.channex.io page for clean markdown; `https://docs.channex.io/sitemap.md` lists every page._

**Sources:** [Channex API docs](https://docs.channex.io/) · [Channex Messaging & Reviews app](https://help.channex.io/en/articles/9979352-messaging-reviews-app) · [Hostaway features](https://www.hostaway.com/features/) · [Hostaway communication](https://www.hostaway.com/features/communication/) · [Hostaway PMS](https://www.hostaway.com/features/property-management-system/)
