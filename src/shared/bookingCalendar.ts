import type { BookedWindow } from './types.ts';

export interface CalendarDayCell {
  dateKey: string;
  dayNumber: number;
  isCurrentMonth: boolean;
  isToday: boolean;
  isPast: boolean;
  isBeyondLimit: boolean;
  isBooked: boolean;
  isPartiallyBooked: boolean;
  isSelectedStart: boolean;
  isSelectedEnd: boolean;
  isInRange: boolean;
  isInHoverPreview: boolean;
  isDisabled: boolean;
}

export interface TimeSlotOption {
  value: string;
  label: string;
}

export interface BookingDurationSummary {
  valid: boolean;
  rentalDays: number;
  durationHours: number;
  discountPct: number;
  label: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function parseDateKey(dateKey: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateKey ?? '').trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const d = new Date(year, month - 1, day, 0, 0, 0, 0);
  if (
    d.getFullYear() !== year ||
    d.getMonth() !== month - 1 ||
    d.getDate() !== day
  ) {
    return null;
  }
  return d;
}

export function extractDateKey(localDateTime: string, fallback: Date = new Date()): string {
  const match = /^(\d{4}-\d{2}-\d{2})/.exec((localDateTime ?? '').trim());
  if (match && parseDateKey(match[1])) {
    return match[1];
  }
  const parsed = Date.parse(localDateTime);
  if (Number.isFinite(parsed)) {
    return formatDateKey(new Date(parsed));
  }
  return formatDateKey(fallback);
}

export function extractTimePart(localDateTime: string, fallback: string = '10:00'): string {
  const match = /T(\d{2}:\d{2})/.exec((localDateTime ?? '').trim());
  if (match) {
    return match[1];
  }
  return fallback;
}

export function combineDateAndTime(dateKey: string, timeHHMM: string): string {
  const cleanDate = parseDateKey(dateKey) ? dateKey : formatDateKey(new Date());
  const cleanTime = /^\d{2}:\d{2}$/.test(timeHHMM) ? timeHHMM : '10:00';
  return `${cleanDate}T${cleanTime}`;
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const base = parseDateKey(dateKey) ?? new Date();
  const next = new Date(base.getFullYear(), base.getMonth(), base.getDate() + days, 0, 0, 0, 0);
  return formatDateKey(next);
}

export function diffCalendarDays(startKey: string, endKey: string): number {
  const start = parseDateKey(startKey);
  const end = parseDateKey(endKey);
  if (!start || !end) return 0;
  const startUtc = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate());
  const endUtc = Date.UTC(end.getFullYear(), end.getMonth(), end.getDate());
  return Math.round((endUtc - startUtc) / (24 * 60 * 60 * 1000));
}

export function formatDisplayDate(dateKey: string): string {
  const d = parseDateKey(dateKey);
  if (!d) return dateKey;
  return d.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatAccessibleDayLabel(
  dateKey: string,
  state: Pick<CalendarDayCell, 'isPast' | 'isBooked' | 'isSelectedStart' | 'isSelectedEnd' | 'isToday'>,
): string {
  const d = parseDateKey(dateKey);
  const readable = d
    ? d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })
    : dateKey;

  const tags: string[] = [];
  if (state.isToday) tags.push('Today');
  if (state.isSelectedStart && state.isSelectedEnd) {
    tags.push('Selected pickup and return date');
  } else if (state.isSelectedStart) {
    tags.push('Selected pickup date');
  } else if (state.isSelectedEnd) {
    tags.push('Selected return date');
  }

  if (state.isBooked) {
    tags.push('Booked');
  } else if (state.isPast) {
    tags.push('Past date');
  } else if (!state.isSelectedStart && !state.isSelectedEnd) {
    tags.push('Available');
  }

  return `${readable}, ${tags.join(', ')}`;
}

export function formatMonthYearLabel(year: number, monthIndex0: number): string {
  const d = new Date(year, monthIndex0, 1);
  return d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
}

export function getDayBookedHours(dateKey: string, bookedWindows: BookedWindow[] = []): number {
  const dayStart = parseDateKey(dateKey);
  if (!dayStart || bookedWindows.length === 0) return 0;
  const dayStartMs = dayStart.getTime();
  const dayEndMs = dayStartMs + 24 * 60 * 60 * 1000;

  let totalOverlapMs = 0;
  for (const w of bookedWindows) {
    const ws = Date.parse(w.pickupAt);
    const we = Date.parse(w.returnAt);
    if (!Number.isFinite(ws) || !Number.isFinite(we) || we <= ws) continue;
    const overlapStart = Math.max(dayStartMs, ws);
    const overlapEnd = Math.min(dayEndMs, we);
    if (overlapEnd > overlapStart) {
      totalOverlapMs += overlapEnd - overlapStart;
    }
  }
  return Math.min(24, totalOverlapMs / (60 * 60 * 1000));
}

export function doesRangeOverlapBookedWindows(
  pickupLocal: string,
  returnLocal: string,
  bookedWindows: BookedWindow[] = [],
): BookedWindow | null {
  const pickupMs = Date.parse(pickupLocal);
  const returnMs = Date.parse(returnLocal);
  if (!Number.isFinite(pickupMs) || !Number.isFinite(returnMs) || returnMs <= pickupMs) {
    return null;
  }
  for (const w of bookedWindows) {
    const ws = Date.parse(w.pickupAt);
    const we = Date.parse(w.returnAt);
    if (!Number.isFinite(ws) || !Number.isFinite(we) || we <= ws) continue;
    if (ws < returnMs && we > pickupMs) {
      return w;
    }
  }
  return null;
}

export function buildMonthGrid(params: {
  year: number;
  monthIndex0: number;
  todayKey: string;
  maxDateKey?: string;
  pickupKey: string;
  returnKey: string;
  hoverKey?: string | null;
  selectionMode?: 'pickup' | 'return';
  bookedWindows?: BookedWindow[];
}): CalendarDayCell[] {
  const {
    year,
    monthIndex0,
    todayKey,
    maxDateKey,
    pickupKey,
    returnKey,
    hoverKey = null,
    selectionMode = 'pickup',
    bookedWindows = [],
  } = params;

  const firstOfMonth = new Date(year, monthIndex0, 1, 0, 0, 0, 0);
  const lastOfMonth = new Date(year, monthIndex0 + 1, 0, 0, 0, 0, 0);
  const leadingBlankDays = firstOfMonth.getDay(); // 0 (Sun) - 6 (Sat)
  const totalDaysInMonth = lastOfMonth.getDate();
  const totalCells = leadingBlankDays + totalDaysInMonth > 35 ? 42 : 35;

  const startCellDate = new Date(year, monthIndex0, 1 - leadingBlankDays, 0, 0, 0, 0);
  const cells: CalendarDayCell[] = [];

  for (let i = 0; i < totalCells; i += 1) {
    const cellDate = new Date(
      startCellDate.getFullYear(),
      startCellDate.getMonth(),
      startCellDate.getDate() + i,
      0,
      0,
      0,
      0,
    );
    const dateKey = formatDateKey(cellDate);
    const isCurrentMonth = cellDate.getMonth() === monthIndex0 && cellDate.getFullYear() === year;
    const isToday = dateKey === todayKey;
    const isPast = dateKey < todayKey;
    const isBeyondLimit = Boolean(maxDateKey && dateKey > maxDateKey);

    const bookedHours = getDayBookedHours(dateKey, bookedWindows);
    const isBooked = bookedHours >= 8;
    const isPartiallyBooked = !isBooked && bookedHours > 0;

    const isSelectedStart = Boolean(pickupKey && dateKey === pickupKey);
    const isSelectedEnd = Boolean(returnKey && dateKey === returnKey);
    const isInRange = Boolean(
      pickupKey &&
        returnKey &&
        pickupKey <= returnKey &&
        dateKey > pickupKey &&
        dateKey < returnKey,
    );
    const isInHoverPreview = Boolean(
      selectionMode === 'return' &&
        pickupKey &&
        hoverKey &&
        hoverKey >= pickupKey &&
        dateKey > pickupKey &&
        dateKey <= hoverKey,
    );

    const isDisabled = isPast || isBeyondLimit || isBooked;

    cells.push({
      dateKey,
      dayNumber: cellDate.getDate(),
      isCurrentMonth,
      isToday,
      isPast,
      isBeyondLimit,
      isBooked,
      isPartiallyBooked,
      isSelectedStart,
      isSelectedEnd,
      isInRange,
      isInHoverPreview,
      isDisabled,
    });
  }

  return cells;
}

function parseHHMMToMinutes(timeHHMM?: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec((timeHHMM ?? '').trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

export function formatTimeLabel(timeHHMM: string): string {
  const mins = parseHHMMToMinutes(timeHHMM);
  if (mins === null) return timeHHMM;
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${pad2(h12)}:${pad2(m)} ${suffix}`;
}

export function buildTimeSlots(
  openingTime?: string,
  closingTime?: string,
  currentSelectedTime?: string,
): TimeSlotOption[] {
  const openMins = parseHHMMToMinutes(openingTime) ?? 6 * 60;
  const closeMins = parseHHMMToMinutes(closingTime) ?? 23 * 60;
  const startHour = Math.max(0, Math.floor(openMins / 60));
  const endHour = Math.min(23, Math.max(startHour, Math.floor(closeMins / 60)));

  const values = new Set<string>();
  for (let h = startHour; h <= endHour; h += 1) {
    values.add(`${pad2(h)}:00`);
  }

  if (currentSelectedTime && parseHHMMToMinutes(currentSelectedTime) !== null) {
    values.add(currentSelectedTime);
  }

  return Array.from(values)
    .sort((a, b) => a.localeCompare(b))
    .map((value) => ({
      value,
      label: formatTimeLabel(value),
    }));
}

export function clampPickupTimeForDate(
  dateKey: string,
  preferredTimeHHMM: string,
  now: Date = new Date(),
): string {
  const todayKey = formatDateKey(now);
  if (dateKey !== todayKey) {
    return /^\d{2}:\d{2}$/.test(preferredTimeHHMM) ? preferredTimeHHMM : '10:00';
  }
  const preferredMins = parseHHMMToMinutes(preferredTimeHHMM) ?? 10 * 60;
  const minAllowedDate = new Date(now.getTime() + 30 * 60 * 1000);
  if (formatDateKey(minAllowedDate) !== todayKey) {
    return '23:00';
  }
  const minHour = Math.min(23, minAllowedDate.getHours() + (minAllowedDate.getMinutes() > 0 ? 1 : 0));
  const clampedMins = Math.max(preferredMins, minHour * 60);
  const clampedHour = Math.min(23, Math.floor(clampedMins / 60));
  const clampedMinute = clampedHour === Math.floor(preferredMins / 60) ? preferredMins % 60 : 0;
  return `${pad2(clampedHour)}:${pad2(clampedMinute)}`;
}

export function estimateBookingDuration(
  pickupLocal: string,
  returnLocal: string,
): BookingDurationSummary {
  const pickupMs = Date.parse(pickupLocal);
  const returnMs = Date.parse(returnLocal);
  if (!Number.isFinite(pickupMs) || !Number.isFinite(returnMs) || returnMs <= pickupMs) {
    return {
      valid: false,
      rentalDays: 0,
      durationHours: 0,
      discountPct: 0,
      label: 'Select pickup & return dates',
    };
  }
  const durationHours = (returnMs - pickupMs) / (1000 * 60 * 60);
  if (durationHours < 1) {
    return {
      valid: false,
      rentalDays: 0,
      durationHours,
      discountPct: 0,
      label: 'Minimum rental is 1 hour',
    };
  }
  const rentalDays = Math.max(1, Math.ceil(durationHours / 24));
  const discountPct = rentalDays >= 7 ? 10 : rentalDays >= 3 ? 5 : 0;
  const dayText = `${rentalDays} ${rentalDays === 1 ? 'day' : 'days'}`;
  const label = discountPct > 0 ? `${dayText} · ${discountPct}% FairFare off` : dayText;
  return {
    valid: true,
    rentalDays,
    durationHours,
    discountPct,
    label,
  };
}
