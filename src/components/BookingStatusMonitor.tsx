import { useCallback, useEffect, useRef } from 'react';
import { apiFetch } from '../lib/api.ts';
import { useToast } from '../context/ToastContext.tsx';
import {
  buildBookingStatusMap,
  detectPendingToConfirmedTransitions,
  parseStoredStatusMap,
  type BookingStatusMap,
} from '../shared/bookingStatusMonitor.ts';
import type { Booking } from '../shared/types.ts';

interface BookingStatusMonitorProps {
  userId: string;
  bookings?: Booking[];
  pollIntervalMs?: number;
  onStatusConfirmed?: () => void;
}

const STORAGE_PREFIX = 'pruvo_booking_status_snapshot_';

function readSnapshot(userId: string): BookingStatusMap | null {
  try {
    return parseStoredStatusMap(window.localStorage.getItem(`${STORAGE_PREFIX}${userId}`));
  } catch {
    return null;
  }
}

function writeSnapshot(userId: string, map: BookingStatusMap): void {
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${userId}`, JSON.stringify(map));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function BookingStatusMonitor({
  userId,
  bookings,
  pollIntervalMs = 6000,
  onStatusConfirmed,
}: BookingStatusMonitorProps) {
  const { showToast } = useToast();
  const knownStatusesRef = useRef<BookingStatusMap | null>(readSnapshot(userId));
  const inFlightRef = useRef(false);
  const onStatusConfirmedRef = useRef(onStatusConfirmed);
  onStatusConfirmedRef.current = onStatusConfirmed;

  useEffect(() => {
    knownStatusesRef.current = readSnapshot(userId);
  }, [userId]);

  const evaluateBookings = useCallback(
    (latestBookings: Booking[], notifyDashboard: boolean) => {
      const prevMap = knownStatusesRef.current ?? readSnapshot(userId);
      const transitions = detectPendingToConfirmedTransitions(prevMap, latestBookings);
      const nextMap = buildBookingStatusMap(latestBookings);

      knownStatusesRef.current = nextMap;
      writeSnapshot(userId, nextMap);

      if (transitions.length > 0) {
        for (const t of transitions) {
          showToast(t.message, 'success');

          if (
            typeof window !== 'undefined' &&
            'Notification' in window &&
            window.Notification.permission === 'granted'
          ) {
            try {
              new window.Notification('PRUVO Booking Confirmed', {
                body: t.message,
                tag: `pruvo-booking-confirmed-${t.bookingId}`,
              });
            } catch {
              // Ignore environments restricting Notification constructor
            }
          }
        }

        if (notifyDashboard) {
          onStatusConfirmedRef.current?.();
        }
      }
    },
    [showToast, userId],
  );

  // Sync baseline & catch cross-page transitions when dashboard data loads/updates
  useEffect(() => {
    if (!bookings) return;
    evaluateBookings(bookings, false);
  }, [bookings, evaluateBookings]);

  const checkBookingUpdates = useCallback(async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    try {
      const res = await apiFetch<{ bookings: Booking[] }>('/api/bookings');
      if (Array.isArray(res.bookings)) {
        evaluateBookings(res.bookings, true);
      }
    } catch {
      // Transient background poll failure; next interval or focus check retries silently
    } finally {
      inFlightRef.current = false;
    }
  }, [evaluateBookings]);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void checkBookingUpdates();
      }
    }, pollIntervalMs);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void checkBookingUpdates();
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [checkBookingUpdates, pollIntervalMs]);

  return null;
}
