import type { BookingStatus } from './types';

export type BookingProgressStageKey = 'PENDING' | 'CONFIRMED' | 'PICKED_UP' | 'COMPLETED';

export interface BookingProgressStage {
  key: BookingProgressStageKey;
  label: 'Pending' | 'Confirmed' | 'Picked Up' | 'Completed';
  stepNumber: 1 | 2 | 3 | 4;
  state: 'done' | 'current' | 'upcoming';
}

export interface BookingProgressView {
  isClosed: boolean;
  closedStatus: 'Cancelled' | 'Rejected' | null;
  currentStageIndex: 0 | 1 | 2 | 3 | -1;
  currentStageLabel: string;
  statusDescription: string;
  progressPercent: number;
  trackFillPercent: number;
  stages: BookingProgressStage[];
}

const STAGE_DEFINITIONS: ReadonlyArray<{
  key: BookingProgressStageKey;
  label: 'Pending' | 'Confirmed' | 'Picked Up' | 'Completed';
  stepNumber: 1 | 2 | 3 | 4;
}> = [
  { key: 'PENDING', label: 'Pending', stepNumber: 1 },
  { key: 'CONFIRMED', label: 'Confirmed', stepNumber: 2 },
  { key: 'PICKED_UP', label: 'Picked Up', stepNumber: 3 },
  { key: 'COMPLETED', label: 'Completed', stepNumber: 4 },
];

export function resolveBookingProgress(status: BookingStatus | string): BookingProgressView {
  const normalized = String(status ?? '').trim().toLowerCase();

  if (normalized === 'cancelled' || normalized === 'rejected') {
    const closedStatus = normalized === 'cancelled' ? 'Cancelled' : 'Rejected';
    return {
      isClosed: true,
      closedStatus,
      currentStageIndex: -1,
      currentStageLabel: closedStatus,
      statusDescription:
        closedStatus === 'Cancelled'
          ? 'This booking was cancelled before trip completion.'
          : 'This booking request was rejected by the rental hub.',
      progressPercent: 0,
      trackFillPercent: 0,
      stages: STAGE_DEFINITIONS.map((def) => ({
        ...def,
        state: 'upcoming',
      })),
    };
  }

  let currentStageIndex: 0 | 1 | 2 | 3 = 0;
  let progressPercent = 25;
  let trackFillPercent = 0;
  let statusDescription = 'Awaiting hub review and booking confirmation';

  if (normalized === 'completed') {
    currentStageIndex = 3;
    progressPercent = 100;
    trackFillPercent = 100;
    statusDescription = 'Rental completed and settled';
  } else if (normalized === 'returned') {
    currentStageIndex = 2;
    progressPercent = 85;
    trackFillPercent = 83;
    statusDescription = 'Vehicle returned — awaiting final settlement';
  } else if (normalized === 'active') {
    currentStageIndex = 2;
    progressPercent = 75;
    trackFillPercent = 66.67;
    statusDescription = 'Vehicle picked up — trip currently in progress';
  } else if (normalized === 'pickup confirmed' || normalized === 'picked up') {
    currentStageIndex = 2;
    progressPercent = 75;
    trackFillPercent = 66.67;
    statusDescription = 'Vehicle picked up from hub — handover verified';
  } else if (normalized === 'approved' || normalized === 'confirmed') {
    currentStageIndex = 1;
    progressPercent = 50;
    trackFillPercent = 33.33;
    statusDescription = 'Booking confirmed — ready for scheduled hub pickup';
  }

  const allCompleted = normalized === 'completed';

  const stages: BookingProgressStage[] = STAGE_DEFINITIONS.map((def, idx) => {
    let state: 'done' | 'current' | 'upcoming' = 'upcoming';
    if (allCompleted || idx < currentStageIndex) {
      state = 'done';
    } else if (idx === currentStageIndex) {
      state = 'current';
    }

    return {
      ...def,
      state,
    };
  });

  return {
    isClosed: false,
    closedStatus: null,
    currentStageIndex,
    currentStageLabel: STAGE_DEFINITIONS[currentStageIndex].label,
    statusDescription,
    progressPercent,
    trackFillPercent,
    stages,
  };
}
