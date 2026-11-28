import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeHubOperationalStatus,
  formatBusinessHours,
  formatHubTimeWindow,
  formatTime12Hour,
  normalizeOperatingDays,
  resolveOperatingDayIndices,
  validateHubBusinessHours,
} from './hubHours.ts';

test('formatTime12Hour converts 24-hour times to clean AM/PM display strings', () => {
  assert.equal(formatTime12Hour('06:00'), '06:00 AM');
  assert.equal(formatTime12Hour('12:00'), '12:00 PM');
  assert.equal(formatTime12Hour('23:30'), '11:30 PM');
  assert.equal(formatTime12Hour('00:15'), '12:15 AM');
});

test('validateHubBusinessHours enforces HH:mm format and closing > opening', () => {
  const valid = validateHubBusinessHours({
    openingTime: '07:00',
    closingTime: '22:30',
    operatingDays: 'Mon – Sat',
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.operatingDays, 'Mon – Sat');

  const inverted = validateHubBusinessHours({
    openingTime: '22:00',
    closingTime: '06:00',
  });
  assert.equal(inverted.valid, false);
  assert.match(inverted.error ?? '', /later than opening time/i);

  const malformed = validateHubBusinessHours({
    openingTime: '25:00',
    closingTime: '23:00',
  });
  assert.equal(malformed.valid, false);
});

test('formatBusinessHours and normalizeOperatingDays produce readable schedules', () => {
  assert.equal(normalizeOperatingDays('Daily'), 'Mon – Sun');
  assert.equal(formatHubTimeWindow('06:30', '22:30'), '06:30 AM – 10:30 PM');
  assert.equal(
    formatBusinessHours({
      openingTime: '06:00',
      closingTime: '23:00',
      operatingDays: 'Mon – Sun',
    }),
    '06:00 AM – 11:00 PM Daily (Mon – Sun)',
  );
  assert.equal(
    formatBusinessHours({
      openingTime: '08:00',
      closingTime: '20:00',
      operatingDays: 'Mon – Sat',
    }),
    '08:00 AM – 08:00 PM (Mon – Sat)',
  );
});

test('resolveOperatingDayIndices parses day ranges accurately', () => {
  const weekdaysAndSat = resolveOperatingDayIndices('Mon – Sat');
  assert.equal(weekdaysAndSat.has(1), true);
  assert.equal(weekdaysAndSat.has(6), true);
  assert.equal(weekdaysAndSat.has(0), false);

  const weekend = resolveOperatingDayIndices('Sat – Sun');
  assert.equal(weekend.has(6), true);
  assert.equal(weekend.has(0), true);
  assert.equal(weekend.has(3), false);
});

test('computeHubOperationalStatus accurately evaluates IST open, closed, and inactive hubs', () => {
  // 2026-11-27T08:00:00Z = Friday 13:30 IST
  const fridayAfternoonIst = new Date('2026-11-27T08:00:00Z');
  const openHub = computeHubOperationalStatus(
    {
      openingTime: '06:00',
      closingTime: '23:00',
      operatingDays: 'Mon – Sun',
      hours: '06:00 AM – 11:00 PM Daily',
      isActive: true,
      isArchived: false,
    },
    fridayAfternoonIst,
  );
  assert.equal(openHub.isOpenNow, true);
  assert.equal(openHub.statusLabel, 'Open Now');
  assert.equal(openHub.detailLabel, 'Open until 11:00 PM IST');

  // 2026-11-27T20:00:00Z = Saturday 01:30 IST (before 06:00 AM opening)
  const earlyMorningIst = new Date('2026-11-27T20:00:00Z');
  const closedEarly = computeHubOperationalStatus(
    {
      openingTime: '06:00',
      closingTime: '23:00',
      operatingDays: 'Mon – Sun',
      hours: '06:00 AM – 11:00 PM Daily',
      isActive: true,
      isArchived: false,
    },
    earlyMorningIst,
  );
  assert.equal(closedEarly.isOpenNow, false);
  assert.equal(closedEarly.statusLabel, 'Closed');
  assert.equal(closedEarly.detailLabel, 'Opens at 06:00 AM IST');

  // Inactive hub always reports Inactive regardless of time
  const inactiveHub = computeHubOperationalStatus(
    {
      openingTime: '06:00',
      closingTime: '23:00',
      operatingDays: 'Mon – Sun',
      hours: '06:00 AM – 11:00 PM Daily',
      isActive: false,
      isArchived: false,
    },
    fridayAfternoonIst,
  );
  assert.equal(inactiveHub.isOpenNow, false);
  assert.equal(inactiveHub.statusLabel, 'Inactive');
});
