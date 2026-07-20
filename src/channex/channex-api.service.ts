import { HttpException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BookingRevisionDto } from './dto/booking-revision.dto';
import { ChannexBookingEvent } from './dto/webhook-event.dto';

/**
 * ---------------------------------------------------------------------------
 * CHANNEX API CLIENT
 * ---------------------------------------------------------------------------
 * A thin HTTP wrapper around the Channex REST API. Responsibilities:
 *   - attach the `user-api-key` header to every request
 *   - unwrap the `{ "data": ... }` success envelope
 *   - normalize the `{ "errors": {...} }` error envelope into an exception
 *
 * Only the endpoints the webhook flow needs are implemented here (revision
 * fetch, ack, feed drain, webhook registration). ARI push / content sync would
 * live on this same client.
 * ---------------------------------------------------------------------------
 */
@Injectable()
export class ChannexApiService {
  private readonly logger = new Logger(ChannexApiService.name);

  /**
   * Base URL. Use staging.channex.io while building/testing, app.channex.io in
   * production. Read from config so it's never hard-coded.
   */
  private readonly baseUrl: string;

  /** The API key — a SECRET. Loaded from env only; never commit it. */
  private readonly apiKey: string;

  constructor(private readonly config: ConfigService) {
    this.baseUrl =
      this.config.get<string>('CHANNEX_BASE_URL') ??
      'https://staging.channex.io/api/v1';
    this.apiKey = this.config.get<string>('CHANNEX_API_KEY') ?? '';
  }

  /**
   * Core request helper. Unwraps `data`, throws a normalized HttpException on
   * the `errors` envelope. `details` may be absent (auth errors) — don't assume
   * it exists.
   */
  private async request<T>(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    body?: unknown,
  ): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: {
        'user-api-key': this.apiKey,
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

    const json = (await res.json().catch(() => ({}))) as {
      data?: T;
      meta?: unknown;
      errors?: { code?: string; title?: string; details?: unknown };
    };

    if (!res.ok || json.errors) {
      const err = json.errors;
      const message = err
        ? `${err.code ?? 'error'}: ${err.title ?? 'unknown'}`
        : `HTTP ${res.status}`;
      this.logger.error(`Channex ${method} ${path} failed — ${message}`);
      throw new HttpException(message, res.status || 502);
    }

    return json.data as T;
  }

  // -------------------------------------------------------------------------
  // Booking revisions (inbound bookings)
  // -------------------------------------------------------------------------

  /**
   * GET /booking_revisions/:id — fetch ONE revision's authoritative payload.
   * This is the pull step after a webhook: the webhook gives you a
   * `revision_id`, you pull the real data with this.
   */
  async getBookingRevision(revisionId: string): Promise<BookingRevisionDto> {
    // Channex returns { id, attributes: {...} } — flatten id into attributes.
    const raw = await this.request<{
      id: string;
      attributes: BookingRevisionDto;
    }>('GET', `/booking_revisions/${revisionId}`);
    return { id: raw.id, ...raw.attributes };
  }

  /**
   * POST /booking_revisions/:id/ack — acknowledge a revision.
   * Call this ONLY after you've successfully applied it locally. An unacked
   * revision is re-served for ~30 minutes then drops out of the feed forever.
   */
  async ackBookingRevision(revisionId: string): Promise<void> {
    await this.request<unknown>('POST', `/booking_revisions/${revisionId}/ack`, {});
  }

  /**
   * GET /booking_revisions/feed — the account-wide feed of unacked revisions,
   * oldest first. This is BOTH the simplest inbound path and the backstop for
   * missed webhooks. Drain until `meta.total` is 0.
   */
  async getBookingRevisionsFeed(): Promise<{
    data: Array<{ id: string; attributes: BookingRevisionDto }>;
    meta: { total: number; limit: number; page: number };
  }> {
    const res = await fetch(`${this.baseUrl}/booking_revisions/feed`, {
      headers: { 'user-api-key': this.apiKey },
    });
    const json = (await res.json()) as {
      data: Array<{ id: string; attributes: BookingRevisionDto }>;
      meta: { total: number; limit: number; page: number };
    };
    return json;
  }

  // -------------------------------------------------------------------------
  // Webhook registration (CRUD on /webhooks)
  // -------------------------------------------------------------------------

  /**
   * POST /webhooks — register (or re-register) your callback URL so Channex
   * pushes booking events to it. Run this once at startup / setup, idempotently.
   *
   * event_mask selects which events you receive; `property_id: null` = all
   * properties on the account; `send_data: true` includes the body (still pull
   * by id — the webhook is a notification, the pull is the source of truth).
   */
  async registerWebhook(params: {
    callbackUrl: string;
    events?: ChannexBookingEvent[];
    propertyId?: string | null;
  }): Promise<{ id: string }> {
    const eventMask = (
      params.events ?? [
        'booking_new',
        'booking_modification',
        'booking_cancellation',
      ]
    ).join(';');

    return this.request<{ id: string }>('POST', '/webhooks', {
      webhook: {
        callback_url: params.callbackUrl, // MANDATORY
        event_mask: eventMask, // MANDATORY — ";"-joined, or "*" for all
        property_id: params.propertyId ?? null, // OPTIONAL — null = global
        is_active: true, // OPTIONAL — defaults true
        send_data: true, // OPTIONAL — include body; still pull by id
      },
    });
  }
}
