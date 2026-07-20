import {
  IsIn,
  IsISO8601,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

/**
 * ---------------------------------------------------------------------------
 * WEBHOOK EVENT DTOs
 * ---------------------------------------------------------------------------
 * These describe the JSON body Channex POSTs to your `callback_url` whenever a
 * booking event happens. This is the ONLY webhook Channex sends for a PMS
 * integration — every booking notification (new / modification / cancellation)
 * arrives on the same endpoint, distinguished by the `event`/payload contents.
 *
 * IMPORTANT: the webhook is a *notification*, not the source of truth. It tells
 * you "revision X exists" — you then pull the authoritative payload with
 * `GET /booking_revisions/:id` and ack it. Even when `send_data: true` includes
 * the body, the recommended pattern is still pull-by-id.
 * ---------------------------------------------------------------------------
 */

/**
 * The set of booking event names Channex can send.
 *
 * When you register the webhook you choose which ones to receive via
 * `event_mask` (e.g. "booking_new;booking_modification;booking_cancellation",
 * or "*" for all). These three are the entire catalog of PMS-facing webhook
 * events — there are no others.
 *
 *  - booking_new           → a brand-new OTA booking arrived
 *  - booking_modification  → an existing booking was changed on the OTA side
 *  - booking_cancellation  → an existing booking was cancelled on the OTA side
 */
export type ChannexBookingEvent =
  | 'booking_new'
  | 'booking_modification'
  | 'booking_cancellation';

export const CHANNEX_BOOKING_EVENTS: ChannexBookingEvent[] = [
  'booking_new',
  'booking_modification',
  'booking_cancellation',
];

/**
 * The `payload` object nested inside the webhook body.
 *
 * NOTE: this payload does NOT carry the full booking. It carries identifiers
 * only — most importantly `revision_id`, which you use to pull the real data.
 */
export class ChannexWebhookPayloadDto {
  /**
   * MANDATORY. The id of the *revision* that this event refers to.
   * Feed this to `GET /booking_revisions/:id` to fetch the authoritative
   * booking payload, then apply and ack it.
   */
  @IsUUID()
  revision_id: string;

  /**
   * MANDATORY. The stable booking id (constant across every revision of the
   * same booking). Use it as your dedupe / mapping key so modifications and
   * cancellations resolve back to the local booking you already created.
   */
  @IsUUID()
  booking_id: string;

  /**
   * MANDATORY. The Channex property (UUID) the booking belongs to.
   * Check this against your local property→channex_id mapping BEFORE applying;
   * skip-and-ack revisions for properties you don't manage, otherwise a stray
   * test property on the account can wedge your processing.
   */
  @IsUUID()
  property_id: string;
}

/**
 * The top-level webhook body Channex POSTs to your callback URL.
 *
 * Example:
 * {
 *   "event": "booking",
 *   "payload": { "booking_id": "...", "property_id": "...", "revision_id": "..." },
 *   "user_id": null,
 *   "timestamp": "2026-07-12T10:00:00Z"
 * }
 */
export class ChannexWebhookEventDto {
  /**
   * MANDATORY. The event discriminator.
   *
   * Channex sends the coarse value "booking" as `event` at the envelope level;
   * the specific action (new/modification/cancellation) is derived from the
   * revision's `status` once you pull it. We accept the specific names too so
   * this DTO stays valid regardless of which convention your account emits.
   */
  @IsString()
  @IsIn(['booking', ...CHANNEX_BOOKING_EVENTS])
  event: 'booking' | ChannexBookingEvent;

  /**
   * MANDATORY. Identifiers for the revision — see ChannexWebhookPayloadDto.
   */
  @IsObject()
  @ValidateNested()
  @Type(() => ChannexWebhookPayloadDto)
  payload: ChannexWebhookPayloadDto;

  /**
   * OPTIONAL (nullable). The actor that caused the event.
   * `null` or your own integration's user id means "you caused this" — safe to
   * ignore, since it's an echo of your own ARI push, not a real OTA change.
   */
  @IsOptional()
  @IsString()
  user_id?: string | null;

  /**
   * OPTIONAL. ISO-8601 timestamp of when the event fired.
   * Useful for logging / ordering, not required for correctness.
   */
  @IsOptional()
  @IsISO8601()
  timestamp?: string;
}
