import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REFERRAL_REWARD_AMOUNT,
  calculateReferralDiscount,
  generateReferralCodeCandidate,
  isValidReferralCodeFormat,
  normalizeReferralCode,
  summarizeReferrals,
} from './referrals.ts';
import { calculateRentalBreakdown } from './validation.ts';
import type { ReferralItem } from './types.ts';

test('normalizeReferralCode & isValidReferralCodeFormat validate PRUVO codes', () => {
  assert.equal(normalizeReferralCode('  pruvo-aara-7f2c '), 'PRUVO-AARA-7F2C');
  assert.equal(isValidReferralCodeFormat('pruvo-aara-7f2c'), true);
  assert.equal(isValidReferralCodeFormat('PRUVO-RIYA-9B10'), true);
  assert.equal(isValidReferralCodeFormat('INVALID'), false);
  assert.equal(isValidReferralCodeFormat('PRUVO-X-12'), false);
});

test('generateReferralCodeCandidate sanitizes name and suffix', () => {
  assert.equal(generateReferralCodeCandidate('Aarav Sharma', '7f2c'), 'PRUVO-AARA-7F2C');
  assert.equal(generateReferralCodeCandidate('R!', 'ab12'), 'PRUVO-RIDE-AB12');
});

test('calculateReferralDiscount caps discount cleanly and requires available credit', () => {
  assert.deepEqual(
    calculateReferralDiscount({
      baseRentalAmount: 2000,
      multiDayDiscountAmount: 0,
      availableRewardsCount: 2,
      applyReferralCredit: true,
    }),
    { appliedDiscount: REFERRAL_REWARD_AMOUNT, rewardsToRedeem: 1 },
  );

  assert.deepEqual(
    calculateReferralDiscount({
      baseRentalAmount: 400,
      multiDayDiscountAmount: 100,
      availableRewardsCount: 1,
      applyReferralCredit: true,
    }),
    { appliedDiscount: 300, rewardsToRedeem: 1 },
  );

  assert.deepEqual(
    calculateReferralDiscount({
      baseRentalAmount: 2000,
      multiDayDiscountAmount: 0,
      availableRewardsCount: 0,
      applyReferralCredit: true,
    }),
    { appliedDiscount: 0, rewardsToRedeem: 0 },
  );

  assert.deepEqual(
    calculateReferralDiscount({
      baseRentalAmount: 2000,
      multiDayDiscountAmount: 0,
      availableRewardsCount: 2,
      applyReferralCredit: false,
    }),
    { appliedDiscount: 0, rewardsToRedeem: 0 },
  );
});

test('calculateRentalBreakdown stacks multi-day discount and referral discount safely', () => {
  const b = calculateRentalBreakdown({
    pricePerDay: 2000,
    securityDeposit: 5000,
    rentalDays: 3,
    referralDiscountAmount: 500,
  });
  // base = 6000, multi-day 5% = 300, referral = 500 -> total discount = 800
  assert.equal(b.baseRentalAmount, 6000);
  assert.equal(b.multiDayDiscountAmount, 300);
  assert.equal(b.referralDiscountAmount, 500);
  assert.equal(b.discountAmount, 800);
  assert.equal(b.totalPayableAtBooking, 6000 - 800 + 5000);
});

test('summarizeReferrals computes counts and available credit accurately', () => {
  const list: ReferralItem[] = [
    {
      id: 'ref-1',
      referrerUserId: 'u1',
      referredUserId: 'u2',
      referredName: 'Friend One',
      referralCode: 'PRUVO-TEST-1111',
      status: 'Pending',
      firstBookingId: null,
      rewardAmount: 500,
      rewardStatus: 'Locked',
      redeemedBookingId: null,
      createdAt: '2026-01-01T00:00:00Z',
      completedAt: null,
      redeemedAt: null,
    },
    {
      id: 'ref-2',
      referrerUserId: 'u1',
      referredUserId: 'u3',
      referredName: 'Friend Two',
      referralCode: 'PRUVO-TEST-1111',
      status: 'Completed',
      firstBookingId: 'b1',
      rewardAmount: 500,
      rewardStatus: 'Available',
      redeemedBookingId: null,
      createdAt: '2026-01-02T00:00:00Z',
      completedAt: '2026-01-05T00:00:00Z',
      redeemedAt: null,
    },
    {
      id: 'ref-3',
      referrerUserId: 'u1',
      referredUserId: 'u4',
      referredName: 'Friend Three',
      referralCode: 'PRUVO-TEST-1111',
      status: 'Completed',
      firstBookingId: 'b2',
      rewardAmount: 500,
      rewardStatus: 'Redeemed',
      redeemedBookingId: 'b3',
      createdAt: '2026-01-03T00:00:00Z',
      completedAt: '2026-01-06T00:00:00Z',
      redeemedAt: '2026-01-10T00:00:00Z',
    },
  ];

  const summary = summarizeReferrals(list);
  assert.equal(summary.totalReferred, 3);
  assert.equal(summary.pendingCount, 1);
  assert.equal(summary.completedCount, 2);
  assert.equal(summary.availableRewardsCount, 1);
  assert.equal(summary.availableCreditAmount, 500);
  assert.equal(summary.redeemedCount, 1);
  assert.equal(summary.totalEarnedAmount, 1000);
});
