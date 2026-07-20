import {
  IsArray,
  IsIn,
  IsISO8601,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

/**
 * ---------------------------------------------------------------------------
 * BOOKING REVISION DTOs
 * ---------------------------------------------------------------------------
 * The authoritative booking payload you get from `GET /booking_revisions/:id`
 * (the id comes from the webhook, or from the feed poll). A "revision" is a
 * snapshot of a booking at a point in time — new/modified/cancelled are all
 * revisions of the same `booking_id`.
 *
 * Defensive rule from the field: treat EVERY field as possibly missing/null,
 * even ones marked mandatory here — OTAs are inconsistent. Hence most nested
 * fields are @IsOptional() so a partial payload doesn't crash ingestion; you
 * decide per-field how to handle absence.
 * ---------------------------------------------------------------------------
 */

/** Occupancy breakdown for a single room segment. */
export class RevisionOccupancyDto {
  /** MANDATORY (per room). Number of adults. */
  @IsOptional()
  @IsNumber()
  adults?: number;

  /** OPTIONAL. Number of children. Often 0/absent. */
  @IsOptional()
  @IsNumber()
  children?: number;

  /** OPTIONAL. Number of infants. Often 0/absent. */
  @IsOptional()
  @IsNumber()
  infants?: number;
}

/** A single guest attached to a room segment. */
export class RevisionGuestDto {
  /** OPTIONAL. Guest first name. */
  @IsOptional()
  @IsString()
  name?: string;

  /** OPTIONAL. Guest surname. */
  @IsOptional()
  @IsString()
  surname?: string;
}

/**
 * One room segment of the booking. A booking can span MULTIPLE rooms — create
 * one local stay/segment per entry in the `rooms` array.
 */
export class RevisionRoomDto {
  /**
   * MANDATORY. The Channex room type UUID. Map it back through your
   * (room_type, channex_id) table to the local room type before writing.
   */
  @IsOptional()
  @IsUUID()
  room_type_id?: string;

  /**
   * MANDATORY. The Channex rate plan UUID for this segment.
   * Map back to your local rate plan.
   */
  @IsOptional()
  @IsUUID()
  rate_plan_id?: string;

  /** MANDATORY. Check-in date (YYYY-MM-DD) for this room segment. */
  @IsOptional()
  @IsISO8601()
  checkin_date?: string;

  /** MANDATORY. Check-out date (YYYY-MM-DD) for this room segment. */
  @IsOptional()
  @IsISO8601()
  checkout_date?: string;

  /**
   * MANDATORY. Total price for this room segment, as a decimal STRING in MAJOR
   * units (e.g. "230.00") — not cents. Convert into your PMS money type at this
   * boundary only.
   */
  @IsOptional()
  @IsString()
  amount?: string;

  /** OPTIONAL. Occupancy breakdown. */
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => RevisionOccupancyDto)
  occupancy?: RevisionOccupancyDto;

  /**
   * OPTIONAL. Per-night price map: { "2026-07-01": "115.00", ... }.
   * Useful if you store nightly prices; the top-level `amount` is the total.
   */
  @IsOptional()
  @IsObject()
  days?: Record<string, string>;

  /** OPTIONAL. Guests on this segment. */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RevisionGuestDto)
  guests?: RevisionGuestDto[];
}

/** The lead customer / booker details. */
export class RevisionCustomerDto {
  /** OPTIONAL. First name. */
  @IsOptional()
  @IsString()
  name?: string;

  /** OPTIONAL. Surname. */
  @IsOptional()
  @IsString()
  surname?: string;

  /** OPTIONAL. Email (often an OTA-aliased address). */
  @IsOptional()
  @IsString()
  mail?: string;

  /** OPTIONAL. Phone. */
  @IsOptional()
  @IsString()
  phone?: string;

  /** OPTIONAL. 2-letter country code. */
  @IsOptional()
  @IsString()
  country?: string;

  /** OPTIONAL. Address. */
  @IsOptional()
  @IsString()
  address?: string;
}

/**
 * The `attributes` object of a booking revision (Channex wraps it as
 * `{ id, attributes: {...} }` — we flatten `id` in for convenience).
 */
export class BookingRevisionDto {
  /** MANDATORY. The revision UUID (the `:id` you fetched / will ack). */
  @IsOptional()
  @IsUUID()
  id?: string;

  /**
   * MANDATORY. The stable booking id (same across all revisions of one
   * booking). Your dedupe + mapping key.
   */
  @IsUUID()
  booking_id: string;

  /**
   * MANDATORY. The revision status — this drives the apply action:
   *   "new"       → create a local booking
   *   "modified"  → safest default is log + ack + flag for a human; blindly
   *                 rewriting a live calendar needs reconciliation UX
   *   "cancelled" → look up via booking mapping and cancel locally
   */
  @IsIn(['new', 'modified', 'cancelled'])
  status: 'new' | 'modified' | 'cancelled';

  /**
   * MANDATORY. The Channex property UUID. Confirm it's one you manage before
   * applying; skip-and-ack otherwise.
   */
  @IsUUID()
  property_id: string;

  /** OPTIONAL. OTA name, e.g. "Booking.com" / "Airbnb". Map to your source field. */
  @IsOptional()
  @IsString()
  ota_name?: string;

  /**
   * OPTIONAL but KEEP IT. The OTA's own reservation code — staff need this on
   * the phone with the OTA. Store it even though it's not required.
   */
  @IsOptional()
  @IsString()
  ota_reservation_code?: string;

  /** MANDATORY. Stay arrival date (YYYY-MM-DD). */
  @IsOptional()
  @IsISO8601()
  arrival_date?: string;

  /** MANDATORY. Stay departure date (YYYY-MM-DD). */
  @IsOptional()
  @IsISO8601()
  departure_date?: string;

  /** MANDATORY. Total booking amount, decimal STRING in MAJOR units ("230.00"). */
  @IsOptional()
  @IsString()
  amount?: string;

  /** OPTIONAL. ISO 4217 currency. */
  @IsOptional()
  @IsString()
  currency?: string;

  /**
   * OPTIONAL. Who collects payment:
   *   "ota"      → OTA already charged the guest (you don't collect)
   *   "property" → you collect on arrival
   */
  @IsOptional()
  @IsIn(['ota', 'property'])
  payment_collect?: 'ota' | 'property';

  /** OPTIONAL. Lead customer details. */
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => RevisionCustomerDto)
  customer?: RevisionCustomerDto;

  /**
   * MANDATORY (for new/modified). The room segments. One local stay per entry.
   * Absent on some cancellations — always null-check.
   */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RevisionRoomDto)
  rooms?: RevisionRoomDto[];
}
