import {
  Body,
  Controller,
  HttpCode,
  Logger,
  Post,
} from '@nestjs/common';
import { ChannexWebhookService } from './channex-webhook.service';
import { ChannexWebhookEventDto } from './dto/webhook-event.dto';

/**
 * ---------------------------------------------------------------------------
 * CHANNEX WEBHOOK CONTROLLER
 * ---------------------------------------------------------------------------
 * The single HTTP endpoint you register as `callback_url` when creating the
 * webhook (POST /webhooks). Channex POSTs every booking event here — new,
 * modification, and cancellation all arrive on this one route.
 *
 * The path here (`/channex/webhook`) must match the `callbackUrl` you pass to
 * ChannexApiService.registerWebhook().
 *
 * Design notes:
 *   - Respond 200 FAST. Channex only needs to know you received it. Do the
 *     pull-apply-ack work either synchronously (small volumes) or hand off to a
 *     queue and return immediately (recommended at scale). Returning non-2xx
 *     tells Channex the delivery failed.
 *   - Global ValidationPipe (whitelist + transform) should be enabled in
 *     main.ts so the body is validated against ChannexWebhookEventDto and
 *     class-transformer builds nested instances.
 *   - Consider verifying the request origin (shared secret / IP allowlist)
 *     before trusting the body — anyone who learns the URL can POST to it.
 * ---------------------------------------------------------------------------
 */
@Controller('channex')
export class ChannexWebhookController {
  private readonly logger = new Logger(ChannexWebhookController.name);

  constructor(private readonly webhookService: ChannexWebhookService) {}

  /**
   * The booking webhook callback. Handles booking_new / booking_modification /
   * booking_cancellation — the entire set of Channex booking events.
   */
  @Post('webhook')
  @HttpCode(200)
  async handleWebhook(
    @Body() event: ChannexWebhookEventDto,
  ): Promise<{ received: true }> {
    this.logger.log(
      `Webhook: event=${event.event} revision=${event.payload?.revision_id}`,
    );

    // For low volumes, process inline. At scale, enqueue and return immediately.
    await this.webhookService.handleWebhookEvent(event);

    // Always ack the HTTP delivery with 200 so Channex marks it delivered.
    return { received: true };
  }
}
