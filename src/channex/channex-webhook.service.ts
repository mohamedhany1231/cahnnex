import { Injectable, Logger } from '@nestjs/common';
import { ChannexApiService } from './channex-api.service';
import { BookingRevisionDto } from './dto/booking-revision.dto';
import { ChannexWebhookEventDto } from './dto/webhook-event.dto';

/**
 * ---------------------------------------------------------------------------
 * CHANNEX WEBHOOK SERVICE
 * ---------------------------------------------------------------------------
 * The apply→ack core, shared by BOTH delivery mechanisms:
 *   - webhook push  → handleWebhookEvent()  (controller calls this)
 *   - feed polling  → drainFeed()           (a cron/backstop calls this)
 *
 * Golden rules encoded here:
 *   1. The webhook is a notification — pull the authoritative revision by id.
 *   2. Skip-and-ack revisions for properties you don't manage.
 *   3. Ignore events your own ARI pushes caused (user_id is you).
 *   4. Dedupe by Channex booking id — feeds/webhooks can resend.
 *   5. Ack ONLY after a successful apply; a failure stays unacked to retry
 *      inside the 30-minute window (and MUST alert — the window is a cliff).
 * ---------------------------------------------------------------------------
 */
@Injectable()
export class ChannexWebhookService {
  private readonly logger = new Logger(ChannexWebhookService.name);

  constructor(private readonly api: ChannexApiService) {}

  /**
   * Return true if `propertyId` is a Channex property this PMS manages.
   * Replace with a real lookup against your (property, channex_id) mapping.
   */
  private isManagedProperty(propertyId: string): boolean {
    // TODO: query your mapping table. Stubbed true so the flow is testable.
    return Boolean(propertyId);
  }

  /**
   * Return true if we've already applied this booking id (dedupe).
   * Replace with a real lookup against your (booking, channex_id) mapping.
   */
  private async alreadyApplied(bookingId: string): Promise<boolean> {
    // TODO: query your mapping table.
    return false;
  }

  /**
   * Entry point for a WEBHOOK PUSH. The controller passes the validated body.
   * Follows the recommended flow: take revision_id → pull → apply → ack.
   */
  async handleWebhookEvent(event: ChannexWebhookEventDto): Promise<void> {
    const { revision_id, property_id } = event.payload;

    // Rule 3: ignore events we caused (our own ARI push echoing back).
    if (event.user_id && this.isOwnActor(event.user_id)) {
      this.logger.debug(`Skipping self-caused event for revision ${revision_id}`);
      return;
    }

    // Rule 2: not our property → nothing to do (webhook needs no ack).
    if (!this.isManagedProperty(property_id)) {
      this.logger.debug(`Skipping unmanaged property ${property_id}`);
      return;
    }

    // Rule 1: the webhook is a notification — pull the source of truth.
    const revision = await this.api.getBookingRevision(revision_id);
    await this.applyAndAck(revision);
  }

  /**
   * Entry point for FEED POLLING (the backstop). Drains the account-wide feed
   * until empty so a surge can't push revisions toward the 30-minute cliff.
   * Call this on a schedule (~every 15 min alongside webhooks, or every minute
   * if feed-only).
   */
  async drainFeed(): Promise<void> {
    // Loop: the feed is paginated (default limit 10) and oldest-first.
    // Keep pulling while more than one page is waiting.
    // eslint-disable-next-line no-constant-condition
    while (true) {
      const { data, meta } = await this.api.getBookingRevisionsFeed();
      if (!data.length) break;

      for (const item of data) {
        const revision: BookingRevisionDto = {
          id: item.id,
          ...item.attributes,
        };
        try {
          // Rule 2: skip-and-ack foreign properties so they don't wedge the feed.
          if (!this.isManagedProperty(revision.property_id)) {
            await this.api.ackBookingRevision(item.id);
            continue;
          }
          await this.applyAndAck(revision);
        } catch (err) {
          // Rule 5: DON'T break the loop on one failure — keep draining the
          // rest, leave this one unacked to retry, and ALERT (30-min cliff).
          this.logger.error(
            `Failed to apply revision ${item.id} — left unacked for retry`,
            err as Error,
          );
          // TODO: fire a real alert here; a poison revision becomes permanent
          // loss when the 30-minute window closes.
        }
      }

      // Drain-until-empty: only stop once nothing more is waiting.
      if (meta.total <= data.length) break;
    }
  }

  /**
   * The shared apply logic. Routes on revision.status and, on success, acks.
   */
  private async applyAndAck(revision: BookingRevisionDto): Promise<void> {
    switch (revision.status) {
      case 'new':
        await this.applyNewBooking(revision);
        break;
      case 'cancelled':
        await this.applyCancellation(revision);
        break;
      case 'modified':
        // Safest default: don't blindly rewrite a live calendar. Log + notify a
        // human, then ack so it doesn't re-serve. Auto-applying date/room/price
        // changes needs reconciliation UX most PMSs don't have yet.
        this.logger.warn(
          `Booking ${revision.booking_id} MODIFIED — flagged for human review`,
        );
        // TODO: notify staff / create a reconciliation task.
        break;
    }

    // Ack ONLY after a successful apply (Rule 5).
    if (revision.id) {
      await this.api.ackBookingRevision(revision.id);
    }
  }

  /** Create a local booking from a "new" revision. */
  private async applyNewBooking(revision: BookingRevisionDto): Promise<void> {
    // Rule 4: dedupe — feeds/webhooks can resend the same booking.
    if (await this.alreadyApplied(revision.booking_id)) {
      this.logger.debug(`Booking ${revision.booking_id} already applied — skip`);
      return;
    }

    // TODO: translate revision → your PMS domain create call.
    //  - map each revision.rooms[].room_type_id / rate_plan_id via your table
    //  - amount is a MAJOR-unit string ("230.00") → your money type
    //  - never drop the booking: if no room is free, ingest as overbooked/flagged
    //  - persist (booking, revision.booking_id) → channex mapping for dedupe
    this.logger.log(
      `NEW booking ${revision.booking_id} from ${revision.ota_name ?? 'OTA'} ` +
        `(${revision.ota_reservation_code ?? 'no code'})`,
    );
  }

  /** Cancel the local booking a "cancelled" revision points to. */
  private async applyCancellation(revision: BookingRevisionDto): Promise<void> {
    // Look up the local booking via the (booking, channex_id) mapping and cancel.
    // TODO: your PMS cancel path.
    this.logger.log(`CANCELLED booking ${revision.booking_id}`);
  }

  /** True if this user_id is our own integration actor (echo of our push). */
  private isOwnActor(userId: string): boolean {
    // TODO: compare against your integration's Channex user id from config.
    return false;
  }
}
