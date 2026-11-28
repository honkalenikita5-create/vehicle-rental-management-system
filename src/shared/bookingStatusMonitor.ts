import type { Booking, BookingStatus } from './types';

export type BookingStatusMap = Record<string, string>;

export interface ConfirmedBookingTransition {
  bookingId: string;
  bookingCode: string;
  vehicleName: string;
  previousStatus: string;
  nextStatus: BookingStatus;
  message: string;
}

export function isPendingBookingStatus(status: string): boolean {
  return status.trim().toLowerCase() === 'pending';
}

export function isConfirmedBookingStatus(status: string): boolean {
  const normalized = status.trim().toLowerCase();
  return (
    normalized === 'approved' ||
    normalized === 'pickup confirmed' ||
    normalized === 'confirmed'
  );
}

export function buildBookingStatusMap(
  bookings: Array<Pick<Booking, 'id' | 'status'>>,
): BookingStatusMap {
  const map: BookingStatusMap = {};
  for (const booking of bookings) {
    if (booking.id && booking.status) {
      map[booking.id] = booking.status;
    }
  }
  return map;
}

export function parseStoredStatusMap(raw: string | null): BookingStatusMap | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    const map: BookingStatusMap = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof k === 'string' && typeof v === 'string') {
        map[k] = v;
      }
    }
    return map;
  } catch {
    return null;
  }
}

export function detectPendingToConfirmedTransitions(
  previousMap: BookingStatusMap | null,
  currentBookings: Array<Pick<Booking, 'id' | 'bookingCode' | 'vehicleName' | 'status'>>,
): ConfirmedBookingTransition[] {
  if (!previousMap) {
    return [];
  }

  const transitions: ConfirmedBookingTransition[] = [];
  for (const booking of currentBookings) {
    const previousStatus = previousMap[booking.id];
    if (
      previousStatus &&
      isPendingBookingStatus(previousStatus) &&
      isConfirmedBookingStatus(booking.status)
    ) {
      const vehicleName = booking.vehicleName?.trim() || 'your vehicle';
      transitions.push({
        bookingId: booking.id,
        bookingCode: booking.bookingCode,
        vehicleName,
        previousStatus,
        nextStatus: booking.status,
        message: `Booking ${booking.bookingCode} (${vehicleName}) is now confirmed!`,
      });
    }
  }

  return transitions;
}
