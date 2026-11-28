import type { ReferralItem, ReferralSummary } from './types.ts';

export const REFERRAL_REWARD_AMOUNT = 500;

export function normalizeReferralCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

export function isValidReferralCodeFormat(raw: string): boolean {
  const code = normalizeReferralCode(raw);
  return /^PRUVO-[A-Z0-9]{2,6}-[A-Z0-9]{4,8}$/.test(code);
}

export function generateReferralCodeCandidate(fullName: string, randomHex: string): string {
  const letters = fullName
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4);
  const prefix = letters.length >= 2 ? letters : 'RIDE';
  const suffix = randomHex
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4)
    .padEnd(4, '0');
  return `PRUVO-${prefix}-${suffix}`;
}

export function calculateReferralDiscount(params: {
  baseRentalAmount: number;
  multiDayDiscountAmount: number;
  availableRewardsCount: number;
  rewardPerReferral?: number;
  applyReferralCredit?: boolean;
}): { appliedDiscount: number; rewardsToRedeem: number } {
  if (!params.applyReferralCredit || params.availableRewardsCount <= 0) {
    return { appliedDiscount: 0, rewardsToRedeem: 0 };
  }
  const rewardValue = Math.max(0, Math.round(params.rewardPerReferral ?? REFERRAL_REWARD_AMOUNT));
  const remainingBase = Math.max(
    0,
    Math.round(params.baseRentalAmount) - Math.round(params.multiDayDiscountAmount),
  );
  if (rewardValue <= 0 || remainingBase <= 0) {
    return { appliedDiscount: 0, rewardsToRedeem: 0 };
  }
  return {
    appliedDiscount: Math.min(rewardValue, remainingBase),
    rewardsToRedeem: 1,
  };
}

export function summarizeReferrals(referrals: ReferralItem[]): ReferralSummary {
  let pendingCount = 0;
  let completedCount = 0;
  let availableRewardsCount = 0;
  let availableCreditAmount = 0;
  let redeemedCount = 0;
  let totalEarnedAmount = 0;

  for (const item of referrals) {
    if (item.status === 'Pending') {
      pendingCount += 1;
    } else if (item.status === 'Completed') {
      completedCount += 1;
      totalEarnedAmount += item.rewardAmount;
    }

    if (item.rewardStatus === 'Available') {
      availableRewardsCount += 1;
      availableCreditAmount += item.rewardAmount;
    } else if (item.rewardStatus === 'Redeemed') {
      redeemedCount += 1;
    }
  }

  return {
    rewardPerReferral: REFERRAL_REWARD_AMOUNT,
    totalReferred: referrals.length,
    pendingCount,
    completedCount,
    availableRewardsCount,
    availableCreditAmount,
    redeemedCount,
    totalEarnedAmount,
  };
}
