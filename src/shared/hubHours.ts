import type { RentalLocation } from './types.ts';

export const DEFAULT_OPENING_TIME = '06:00';
export const DEFAULT_CLOSING_TIME = '23:00';
export const DEFAULT_OPERATING_DAYS = 'Mon – Sun';

const HH_MM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

const DAY_INDEX_MAP: Record<string, number> = {
  sun: 0,
  sunday: 0,
  mon: 1,
  monday: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  wed: 3,
  wednesday: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
};

export interface HubHoursValidationResult {
  valid: boolean;
  openingTime: string;
  closingTime: string;
  operatingDays: string;
  error?: string;
}

export interface HubOperationalStatus {
  isOpenNow: boolean;
  statusLabel: 'Open Now' | 'Closed' | 'Inactive';
  detailLabel: string;
  formattedWindow: string;
  operatingDays: string;
  businessHours: string;
}

export function isValid24HourTime(value: string | null | undefined): boolean {
  if (!value) return false;
  return HH_MM_REGEX.test(value.trim());
}

export function parseTimeToMinutes(value: string | null | undefined): number | null {
  if (!value) return null;
  const match = HH_MM_REGEX.exec(value.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function formatTime12Hour(value: string | null | undefined, fallback = DEFAULT_OPENING_TIME): string {
  const clean = value && isValid24HourTime(value) ? value.trim() : fallback;
  const mins = parseTimeToMinutes(clean);
  if (mins === null) return clean;
  const hour24 = Math.floor(mins / 60);
  const minute = mins % 60;
  const period = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  const hourStr = String(hour12).padStart(2, '0');
  const minStr = String(minute).padStart(2, '0');
  return `${hourStr}:${minStr} ${period}`;
}

export function normalizeOperatingDays(value: string | null | undefined): string {
  const clean = value?.trim();
  if (!clean) return DEFAULT_OPERATING_DAYS;
  if (/^daily$/i.test(clean) || /^all\s*days$/i.test(clean)) {
    return DEFAULT_OPERATING_DAYS;
  }
  return clean;
}

export function formatHubTimeWindow(
  openingTime: string | null | undefined,
  closingTime: string | null | undefined,
): string {
  const openStr = formatTime12Hour(openingTime, DEFAULT_OPENING_TIME);
  const closeStr = formatTime12Hour(closingTime, DEFAULT_CLOSING_TIME);
  return `${openStr} – ${closeStr}`;
}

export function formatBusinessHours(params: {
  openingTime?: string | null;
  closingTime?: string | null;
  operatingDays?: string | null;
  legacyHours?: string | null;
}): string {
  const windowLabel = formatHubTimeWindow(params.openingTime, params.closingTime);
  const days = normalizeOperatingDays(params.operatingDays);
  if (days === DEFAULT_OPERATING_DAYS) {
    return `${windowLabel} Daily (${days})`;
  }
  return `${windowLabel} (${days})`;
}

export function validateHubBusinessHours(params: {
  openingTime?: string | null;
  closingTime?: string | null;
  operatingDays?: string | null;
}): HubHoursValidationResult {
  const openingTime = (params.openingTime ?? DEFAULT_OPENING_TIME).trim();
  const closingTime = (params.closingTime ?? DEFAULT_CLOSING_TIME).trim();
  const operatingDays = normalizeOperatingDays(params.operatingDays);

  if (!isValid24HourTime(openingTime)) {
    return {
      valid: false,
      openingTime,
      closingTime,
      operatingDays,
      error: 'Opening time must use 24-hour HH:mm format (e.g. 06:00).',
    };
  }
  if (!isValid24HourTime(closingTime)) {
    return {
      valid: false,
      openingTime,
      closingTime,
      operatingDays,
      error: 'Closing time must use 24-hour HH:mm format (e.g. 23:00).',
    };
  }

  const openMins = parseTimeToMinutes(openingTime)!;
  const closeMins = parseTimeToMinutes(closingTime)!;
  if (closeMins <= openMins) {
    return {
      valid: false,
      openingTime,
      closingTime,
      operatingDays,
      error: 'Closing time must be later than opening time.',
    };
  }

  if (operatingDays.length < 3 || operatingDays.length > 64) {
    return {
      valid: false,
      openingTime,
      closingTime,
      operatingDays,
      error: 'Operating days must be between 3 and 64 characters.',
    };
  }

  return {
    valid: true,
    openingTime,
    closingTime,
    operatingDays,
  };
}

/**
 * Parses operating day strings like "Mon – Sun", "Mon - Sat", "Mon-Fri", "Daily", or "Mon, Wed, Fri".
 * Falls back to all 7 days when a custom free-form string cannot be decomposed.
 */
export function resolveOperatingDayIndices(operatingDays: string | null | undefined): Set<number> {
  const normalized = normalizeOperatingDays(operatingDays).toLowerCase();
  if (normalized === 'daily' || normalized === 'mon – sun' || normalized === 'mon - sun' || normalized === 'mon-sun') {
    return new Set([0, 1, 2, 3, 4, 5, 6]);
  }

  const result = new Set<number>();
  const parts = normalized.split(',').map((p) => p.trim()).filter(Boolean);
  for (const part of parts) {
    const rangeMatch = /^([a-z]+)\s*[–—-]\s*([a-z]+)$/.exec(part);
    if (rangeMatch) {
      const start = DAY_INDEX_MAP[rangeMatch[1]];
      const end = DAY_INDEX_MAP[rangeMatch[2]];
      if (start !== undefined && end !== undefined) {
        let cur = start;
        for (let step = 0; step < 7; step++) {
          result.add(cur);
          if (cur === end) break;
          cur = (cur + 1) % 7;
        }
        continue;
      }
    }
    const single = DAY_INDEX_MAP[part];
    if (single !== undefined) {
      result.add(single);
    }
  }

  return result.size > 0 ? result : new Set([0, 1, 2, 3, 4, 5, 6]);
}

function getIstClock(now: Date = new Date()): { dayOfWeek: number; minuteOfDay: number } {
  const istMillis = now.getTime() + 330 * 60 * 1000;
  const istDate = new Date(istMillis);
  return {
    dayOfWeek: istDate.getUTCDay(),
    minuteOfDay: istDate.getUTCHours() * 60 + istDate.getUTCMinutes(),
  };
}

export function computeHubOperationalStatus(
  hub: Pick<
    RentalLocation,
    'openingTime' | 'closingTime' | 'operatingDays' | 'businessHours' | 'hours' | 'isActive' | 'isArchived'
  >,
  now: Date = new Date(),
): HubOperationalStatus {
  const openingTime = isValid24HourTime(hub.openingTime)
    ? hub.openingTime!.trim()
    : DEFAULT_OPENING_TIME;
  const closingTime = isValid24HourTime(hub.closingTime)
    ? hub.closingTime!.trim()
    : DEFAULT_CLOSING_TIME;
  const operatingDays = normalizeOperatingDays(hub.operatingDays);
  const formattedWindow = formatHubTimeWindow(openingTime, closingTime);
  const businessHours =
    hub.businessHours?.trim() ||
    hub.hours?.trim() ||
    formatBusinessHours({ openingTime, closingTime, operatingDays });

  if (!hub.isActive || hub.isArchived) {
    return {
      isOpenNow: false,
      statusLabel: 'Inactive',
      detailLabel: 'Hub inactive',
      formattedWindow,
      operatingDays,
      businessHours,
    };
  }

  const openMins = parseTimeToMinutes(openingTime) ?? 6 * 60;
  const closeMins = parseTimeToMinutes(closingTime) ?? 23 * 60;
  const { dayOfWeek, minuteOfDay } = getIstClock(now);
  const openDays = resolveOperatingDayIndices(operatingDays);

  const isDayOperational = openDays.has(dayOfWeek);
  const isTimeOperational = minuteOfDay >= openMins && minuteOfDay < closeMins;
  const isOpenNow = isDayOperational && isTimeOperational;

  const openLabel = formatTime12Hour(openingTime);
  const closeLabel = formatTime12Hour(closingTime);

  let detailLabel: string;
  if (isOpenNow) {
    detailLabel = `Open until ${closeLabel} IST`;
  } else if (isDayOperational && minuteOfDay < openMins) {
    detailLabel = `Opens at ${openLabel} IST`;
  } else {
    detailLabel = `Closed · Hours ${openLabel} – ${closeLabel}`;
  }

  return {
    isOpenNow,
    statusLabel: isOpenNow ? 'Open Now' : 'Closed',
    detailLabel,
    formattedWindow,
    operatingDays,
    businessHours,
  };
}
