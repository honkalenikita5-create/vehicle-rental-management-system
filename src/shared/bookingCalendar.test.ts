import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDaysToDateKey,
  buildMonthGrid,
  buildTimeSlots,
  clampPickupTimeForDate,
  combineDateAndTime,
  diffCalendarDays,
  doesRangeOverlapBookedWindows,
  estimateBookingDuration,
  getDayBookedHours,
} from './bookingCalendar.ts';

test('buildMonthGrid generates aligned 7-column calendar cells and marks past, today, booked, and selected range', () => {
  const bookedWindows = [
    {
      pickupAt: '2026-11-28T10:00:00.000',
      returnAt: '2026-11-30T10:00:00.000',
    },
  ];
  const cells = buildMonthGrid({
    year: 2026,
    monthIndex0: 10, // November 2026 (Nov 1 is Sunday)
    todayKey: '2026-11-25',
    pickupKey: '2026-11-25',
    returnKey: '2026-11-27',
    hoverKey: '2026-11-27',
    selectionMode: 'pickup',
    bookedWindows,
  });

  assert.equal(cells.length, 35);
  assert.equal(cells[0].dateKey, '2026-11-01');
  assert.equal(cells[0].isPast, true);
  assert.equal(cells[0].isDisabled, true);

  const nov25 = cells.find((c) => c.dateKey === '2026-11-25')!;
  assert.equal(nov25.isToday, true);
  assert.equal(nov25.isSelectedStart, true);
  assert.equal(nov25.isDisabled, false);

  const nov26 = cells.find((c) => c.dateKey === '2026-11-26')!;
  assert.equal(nov26.isInRange, true);

  const nov27 = cells.find((c) => c.dateKey === '2026-11-27')!;
  assert.equal(nov27.isSelectedEnd, true);

  // Nov 28 (14h booked) & Nov 29 (24h booked) must show as booked
  const nov28 = cells.find((c) => c.dateKey === '2026-11-28')!;
  const nov29 = cells.find((c) => c.dateKey === '2026-11-29')!;
  const nov30 = cells.find((c) => c.dateKey === '2026-11-30')!;
  assert.equal(nov28.isBooked, true);
  assert.equal(nov28.isDisabled, true);
  assert.equal(nov29.isBooked, true);
  assert.equal(nov29.isDisabled, true);
  // Nov 30 (10h booked >= 8h threshold) is also marked booked
  assert.equal(nov30.isBooked, true);
});

test('doesRangeOverlapBookedWindows detects exact overlaps and clears non-overlapping schedules', () => {
  const booked = [
    {
      pickupAt: '2026-12-05T10:00',
      returnAt: '2026-12-08T10:00',
    },
  ];

  assert.ok(doesRangeOverlapBookedWindows('2026-12-03T10:00', '2026-12-06T10:00', booked));
  assert.ok(doesRangeOverlapBookedWindows('2026-12-04T10:00', '2026-12-10T10:00', booked));
  assert.equal(doesRangeOverlapBookedWindows('2026-12-01T10:00', '2026-12-05T10:00', booked), null);
  assert.equal(doesRangeOverlapBookedWindows('2026-12-08T11:00', '2026-12-11T11:00', booked), null);
  assert.ok(getDayBookedHours('2026-12-06', booked) === 24);
});

test('buildTimeSlots respects hub hours and keeps preselected custom times', () => {
  const slots = buildTimeSlots('07:00', '21:00', '14:30');
  assert.equal(slots[0].value, '07:00');
  assert.equal(slots[slots.length - 1].value, '21:00');
  assert.ok(slots.some((s) => s.value === '14:30'));
});

test('estimateBookingDuration, date arithmetic, and clampPickupTimeForDate behave deterministically', () => {
  assert.equal(addDaysToDateKey('2026-11-29', 3), '2026-12-02');
  assert.equal(diffCalendarDays('2026-11-29', '2026-12-02'), 3);

  const threeDays = estimateBookingDuration(
    combineDateAndTime('2026-11-27', '10:00'),
    combineDateAndTime('2026-11-30', '10:00'),
  );
  assert.equal(threeDays.valid, true);
  assert.equal(threeDays.rentalDays, 3);
  assert.equal(threeDays.discountPct, 5);

  const sevenDays = estimateBookingDuration('2026-12-01T10:00', '2026-12-08T10:00');
  assert.equal(sevenDays.rentalDays, 7);
  assert.equal(sevenDays.discountPct, 10);

  const fakeNow = new Date(2026, 10, 25, 13, 15, 0, 0); // Nov 25, 2026 13:15
  assert.equal(clampPickupTimeForDate('2026-11-25', '10:00', fakeNow), '14:00');
  assert.equal(clampPickupTimeForDate('2026-11-26', '10:00', fakeNow), '10:00');
});
