import { isConfirmedBookingStatus, isPendingBookingStatus } from './bookingStatusMonitor';
import type { Booking, BookingStatus } from './types';

export const PAST_BOOKING_STATUSES: readonly BookingStatus[] = [
  'Completed',
  'Returned',
  'Cancelled',
  'Rejected',
] as const;

export type RentalHistoryFilter =
  | 'ALL'
  | 'ALL_PAST'
  | 'PENDING'
  | 'CONFIRMED'
  | 'COMPLETED'
  | 'RETURNED'
  | 'CANCELLED'
  | 'CANCELLED_REJECTED';

export type RentalHistorySort = 'NEWEST' | 'OLDEST' | 'COST_DESC' | 'COST_ASC';

export interface RentalHistorySummary {
  totalPastCount: number;
  completedCount: number;
  returnedCount: number;
  cancelledOrRejectedCount: number;
  totalDaysDriven: number;
  totalSpent: number;
  receiptsAvailableCount: number;
}

export function isPastBooking(booking: Pick<Booking, 'status'>): boolean {
  return (PAST_BOOKING_STATUSES as readonly string[]).includes(booking.status);
}

export function matchesRentalHistoryStatusFilter(
  booking: Pick<Booking, 'status'>,
  filter: RentalHistoryFilter,
): boolean {
  switch (filter) {
    case 'ALL':
      return true;
    case 'ALL_PAST':
      return isPastBooking(booking);
    case 'PENDING':
      return isPendingBookingStatus(booking.status);
    case 'CONFIRMED':
      return isConfirmedBookingStatus(booking.status);
    case 'COMPLETED':
      return booking.status === 'Completed';
    case 'RETURNED':
      return booking.status === 'Returned';
    case 'CANCELLED':
      return booking.status === 'Cancelled';
    case 'CANCELLED_REJECTED':
      return booking.status === 'Cancelled' || booking.status === 'Rejected';
  }
}

export function resolveBookingTotalCost(
  booking: Pick<Booking, 'totalEstimatedAmount' | 'payment' | 'returnRecord'>,
): number {
  if (booking.payment && Number.isFinite(booking.payment.finalAmount)) {
    return booking.payment.finalAmount;
  }
  if (booking.returnRecord && Number.isFinite(booking.returnRecord.finalSettlementAmount)) {
    return booking.returnRecord.finalSettlementAmount;
  }
  return Number.isFinite(booking.totalEstimatedAmount) ? booking.totalEstimatedAmount : 0;
}

export function getBookingReceiptPath(
  booking: Pick<Booking, 'id' | 'status' | 'payment'>,
): string | null {
  if (booking.payment?.id) {
    return `/receipt/${booking.payment.id}`;
  }
  if (booking.status === 'Completed') {
    return `/receipt/booking/${booking.id}`;
  }
  return null;
}

export function computeRentalHistorySummary(bookings: Booking[]): RentalHistorySummary {
  const past = bookings.filter(isPastBooking);

  let completedCount = 0;
  let returnedCount = 0;
  let cancelledOrRejectedCount = 0;
  let totalDaysDriven = 0;
  let totalSpent = 0;
  let receiptsAvailableCount = 0;

  for (const b of past) {
    if (b.payment?.id) {
      receiptsAvailableCount += 1;
    }

    if (b.status === 'Completed') {
      completedCount += 1;
      totalDaysDriven += Math.max(0, b.rentalDays);
      if (b.payment?.status !== 'Refunded') {
        totalSpent += resolveBookingTotalCost(b);
      }
    } else if (b.status === 'Returned') {
      returnedCount += 1;
      totalDaysDriven += Math.max(0, b.rentalDays);
      if (b.payment?.status === 'Completed') {
        totalSpent += resolveBookingTotalCost(b);
      }
    } else {
      cancelledOrRejectedCount += 1;
    }
  }

  return {
    totalPastCount: past.length,
    completedCount,
    returnedCount,
    cancelledOrRejectedCount,
    totalDaysDriven,
    totalSpent,
    receiptsAvailableCount,
  };
}

export function filterAndSortRentalHistory(
  bookings: Booking[],
  options: {
    filter: RentalHistoryFilter;
    query: string;
    sort: RentalHistorySort;
  },
): Booking[] {
  const q = options.query.trim().toLowerCase();

  const filtered = bookings.filter((b) => {
    if (!matchesRentalHistoryStatusFilter(b, options.filter)) {
      return false;
    }

    if (q) {
      const haystack = [
        b.bookingCode,
        b.vehicleName ?? '',
        b.vehicleBrand ?? '',
        b.vehicleModel ?? '',
        b.vehicleRegistrationNumber ?? '',
        b.pickupLocationName ?? '',
        b.pickupLocationCity ?? '',
        b.payment?.transactionRef ?? '',
      ]
        .join(' ')
        .toLowerCase();

      if (!haystack.includes(q)) return false;
    }

    return true;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    if (options.sort === 'COST_DESC') {
      return resolveBookingTotalCost(b) - resolveBookingTotalCost(a);
    }
    if (options.sort === 'COST_ASC') {
      return resolveBookingTotalCost(a) - resolveBookingTotalCost(b);
    }
    const aMs = Date.parse(a.returnAt || a.createdAt) || 0;
    const bMs = Date.parse(b.returnAt || b.createdAt) || 0;
    return options.sort === 'OLDEST' ? aMs - bMs : bMs - aMs;
  });

  return sorted;
}
