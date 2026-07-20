import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ChannexApiService } from './channex-api.service';
import { ChannexWebhookService } from './channex-webhook.service';
import { ChannexWebhookController } from './channex-webhook.controller';

/**
 * ---------------------------------------------------------------------------
 * CHANNEX MODULE
 * ---------------------------------------------------------------------------
 * Wires the Channex webhook integration together:
 *   - ChannexApiService     — HTTP client (revision pull/ack, feed, webhook reg)
 *   - ChannexWebhookService — apply→ack core (webhook push + feed backstop)
 *   - ChannexWebhookController — the /channex/webhook callback endpoint
 *
 * Import ChannexModule in your AppModule. Requires these env vars:
 *   CHANNEX_BASE_URL   (default staging.channex.io/api/v1)
 *   CHANNEX_API_KEY    (SECRET — env only, never commit)
 *
 * Enable a global ValidationPipe in main.ts so incoming webhook bodies are
 * validated/transformed:
 *   app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
 * ---------------------------------------------------------------------------
 */
@Module({
  imports: [ConfigModule],
  controllers: [ChannexWebhookController],
  providers: [ChannexApiService, ChannexWebhookService],
  exports: [ChannexApiService, ChannexWebhookService],
})
export class ChannexModule {}

/* ===========================================================================
 * CHANNEX WEBHOOK EVENTS — COMPLETE CATALOG
 * ===========================================================================
 * Channex exposes ONE webhook for PMS integrations (a booking callback), and
 * that callback carries a fixed set of event types. All of them are handled by
 * the code in this module (via ChannexWebhookService.applyAndAck, routed on the
 * revision's `status`). There are no additional webhook events beyond these —
 * ARI (availability/rates) is push-only from the PMS, so there's nothing to
 * receive for it.
 *
 * Register the webhook with:
 *   POST /webhooks
 *   { "webhook": {
 *       "callback_url": "https://you/channex/webhook",  // MANDATORY
 *       "event_mask":   "booking_new;booking_modification;booking_cancellation",
 *                                                        // MANDATORY (";"-joined; "*" = all)
 *       "property_id":  null,     // OPTIONAL — null = all properties on account
 *       "is_active":    true,     // OPTIONAL — default true
 *       "send_data":    true      // OPTIONAL — include body (still pull by id)
 *   } }
 *
 * --- 1. booking_new -------------------------------------------------------
 *   Fired when a brand-new OTA booking arrives.
 *   Callback body:
 *     { event, payload: { revision_id, booking_id, property_id }, user_id, timestamp }
 *   Handling (implemented): pull GET /booking_revisions/:revision_id →
 *     revision.status === "new" → create local booking → ack.
 *   Payload fields: revision_id (MANDATORY), booking_id (MANDATORY),
 *     property_id (MANDATORY), user_id (OPTIONAL/nullable),
 *     timestamp (OPTIONAL).
 *
 * --- 2. booking_modification ---------------------------------------------
 *   Fired when an existing booking changes on the OTA side (dates, guests,
 *   room, price, ...).
 *   Handling (implemented): revision.status === "modified" → log + flag for a
 *     human + ack. NOT auto-applied on purpose: rewriting a live calendar needs
 *     reconciliation UX most PMSs lack. Swap in your reconciliation flow here.
 *   Same payload shape as booking_new.
 *
 * --- 3. booking_cancellation ---------------------------------------------
 *   Fired when an existing booking is cancelled on the OTA side.
 *   Handling (implemented): revision.status === "cancelled" → find local
 *     booking via (booking, channex_id) mapping → cancel → ack.
 *   Same payload shape as booking_new.
 *
 * --- "*" (wildcard) -------------------------------------------------------
 *   Passing event_mask "*" subscribes to every current and future event type
 *   without re-registering. The three above are the full PMS-facing set today.
 *
 * ---------------------------------------------------------------------------
 * WHY THE FEED ALSO EXISTS (not a webhook, but the same apply→ack core):
 *   Webhooks can be missed (endpoint down, network blip). The revisions FEED
 *   (GET /booking_revisions/feed) re-serves any unacked revision for ~30 min,
 *   then drops it PERMANENTLY. So run ChannexWebhookService.drainFeed() on a
 *   schedule as the backstop:
 *     - with webhooks: every ~15 min (two cycles inside the 30-min window)
 *     - feed-only:      every ~1 min (it's then your only real-time path)
 *   And keep a MANUAL, time-scoped GET /bookings?filter[inserted_at][gte]=...
 *   recovery for outages longer than 30 min. Do NOT run that as a cron.
 * =========================================================================== */
