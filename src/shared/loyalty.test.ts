import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateBookingLoyaltyEntry,
  computeLoyaltySummary,
  evaluateRewardsCatalog,
  LOYALTY_TIERS,
} from './loyalty';
import type { Booking } from './types';

function makeBooking(overrides: Partial<Booking> = {}): Booking {
  return {
    id: 'bkg-1',
    bookingCode: 'PRV-2026-1001',
    customerId: 'usr-1',
    vehicleId: 'veh-1',
    vehicleName: 'Hyundai Creta SX',
    pickupLocationId: 'loc-1',
    pickupLocationName: 'Bengaluru — Indiranagar Hub',
    pickupAt: '2026-10-01T09:00:00.000Z',
    returnAt: '2026-10-03T09:00:00.000Z',
    rentalDays: 2,
    baseAmount: 6000,
    securityDeposit: 5000,
    discountAmount: 500,
    additionalCharges: 0,
    optionalCharges: [],
    totalEstimatedAmount: 10500,
    status: 'Completed',
    notes: null,
    rejectionReason: null,
    createdAt: '2026-09-28T10:00:00.000Z',
    updatedAt: '2026-10-03T10:00:00.000Z',
    ...overrides,
  };
}

test('calculateBookingLoyaltyEntry computes 1 pt per ₹10 rental spend excluding security deposit', () => {
  const booking = makeBooking({
    baseAmount: 6000,
    discountAmount: 500,
    additionalCharges: 500,
    securityDeposit: 5000,
    status: 'Completed',
  });
  const entry = calculateBookingLoyaltyEntry(booking);
  assert.ok(entry);
  assert.equal(entry.qualifyingSpend, 6000);
  assert.equal(entry.points, 600);
  assert.equal(entry.status, 'Earned');
});

test('calculateBookingLoyaltyEntry excludes Cancelled and Rejected bookings and marks unpaid Pending trips as Pending', () => {
  assert.equal(calculateBookingLoyaltyEntry(makeBooking({ status: 'Cancelled' })), null);
  assert.equal(calculateBookingLoyaltyEntry(makeBooking({ status: 'Rejected' })), null);

  const pendingEntry = calculateBookingLoyaltyEntry(
    makeBooking({
      id: 'bkg-pending',
      bookingCode: 'PRV-2026-1002',
      status: 'Pending',
      baseAmount: 4000,
      discountAmount: 0,
    }),
  );
  assert.ok(pendingEntry);
  assert.equal(pendingEntry.status, 'Pending');
  assert.equal(pendingEntry.points, 400);
});

test('computeLoyaltySummary calculates balance, tier progress bar, and Platinum cap accurately', () => {
  const empty = computeLoyaltySummary([]);
  assert.equal(empty.currentBalance, 0);
  assert.equal(empty.currentTier.name, 'Bronze');
  assert.equal(empty.nextTier?.name, 'Silver');
  assert.equal(empty.pointsToNextTier, 1000);
  assert.equal(empty.progressPercent, 0);

  // 1,600 earned pts + 300 pending pts -> Silver tier (1000..2500 -> 600/1500 = 40%)
  const silverSummary = computeLoyaltySummary([
    makeBooking({
      id: 'b-1',
      bookingCode: 'PRV-1',
      baseAmount: 16000,
      discountAmount: 0,
      status: 'Completed',
      updatedAt: '2026-10-05T10:00:00.000Z',
    }),
    makeBooking({
      id: 'b-2',
      bookingCode: 'PRV-2',
      baseAmount: 3000,
      discountAmount: 0,
      status: 'Pending',
      updatedAt: '2026-10-08T10:00:00.000Z',
    }),
    makeBooking({
      id: 'b-3',
      bookingCode: 'PRV-3',
      baseAmount: 5000,
      discountAmount: 0,
      status: 'Cancelled',
    }),
  ]);
  assert.equal(silverSummary.currentBalance, 1600);
  assert.equal(silverSummary.pendingBalance, 300);
  assert.equal(silverSummary.currentTier.name, 'Silver');
  assert.equal(silverSummary.nextTier?.name, 'Gold');
  assert.equal(silverSummary.pointsToNextTier, 900);
  assert.equal(silverSummary.progressPercent, 40);
  assert.deepEqual(
    silverSummary.recentHistory.map((h) => h.bookingCode),
    ['PRV-2', 'PRV-1'],
  );

  // Platinum cap (>= 5000 pts)
  const platinumSummary = computeLoyaltySummary([
    makeBooking({
      id: 'b-plat',
      baseAmount: 55000,
      discountAmount: 0,
      status: 'Completed',
    }),
  ]);
  assert.equal(platinumSummary.currentTier.name, LOYALTY_TIERS[3].name);
  assert.equal(platinumSummary.nextTier, null);
  assert.equal(platinumSummary.pointsToNextTier, 0);
  assert.equal(platinumSummary.progressPercent, 100);
});

test('evaluateRewardsCatalog evaluates discount and upgrade perks against current points and tier', () => {
  const zeroBronze = evaluateRewardsCatalog(0, 'Bronze');
  assert.ok(zeroBronze.length >= 4);
  assert.ok(zeroBronze.every((item) => !item.canUnlock));
  assert.equal(zeroBronze[0].pointsRemaining, zeroBronze[0].pointsCost);

  const silver1400 = evaluateRewardsCatalog(1400, 'Silver');
  const unlockedIds = silver1400.filter((item) => item.canUnlock).map((item) => item.id);
  assert.deepEqual(unlockedIds, ['rwd-disc-250', 'rwd-upg-gps-seat', 'rwd-disc-750']);

  const nextUpgrade = silver1400.find((item) => item.id === 'rwd-upg-sedan-suv');
  assert.ok(nextUpgrade);
  assert.equal(nextUpgrade.category, 'Upgrade');
  assert.equal(nextUpgrade.canUnlock, false);
  assert.equal(nextUpgrade.pointsRemaining, 100);
});
