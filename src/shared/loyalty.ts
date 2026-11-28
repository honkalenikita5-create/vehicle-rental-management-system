import type {
  Booking,
  EvaluatedLoyaltyReward,
  LoyaltyPointEntry,
  LoyaltyRewardItem,
  LoyaltySummary,
  LoyaltyTierDefinition,
  LoyaltyTierName,
} from './types';

export const LOYALTY_RUPEES_PER_POINT = 10;

export const LOYALTY_TIERS: readonly LoyaltyTierDefinition[] = [
  {
    name: 'Bronze',
    minPoints: 0,
    perkSummary: 'Priority pickup hub check-in on all self-drive rentals',
  },
  {
    name: 'Silver',
    minPoints: 1000,
    perkSummary: '5% FairFare loyalty savings & complimentary GPS or child seat add-on',
  },
  {
    name: 'Gold',
    minPoints: 2500,
    perkSummary: '10% loyalty discount & 2-hour complimentary return grace period',
  },
  {
    name: 'Platinum',
    minPoints: 5000,
    perkSummary: '15% loyalty discount, zero-wait concierge handover & fleet upgrade priority',
  },
] as const;

export const LOYALTY_REWARDS_CATALOG: readonly LoyaltyRewardItem[] = [
  {
    id: 'rwd-disc-250',
    title: '₹250 Instant Trip Discount',
    category: 'Discount',
    pointsCost: 250,
    minTier: 'Bronze',
    benefitValue: '₹250 off',
    description: 'Save ₹250 on any 2+ day self-drive booking across all PRUVO city hubs.',
    terms: 'Valid on Hatchbacks, Sedans, SUVs, and EVs. Excludes security deposit.',
  },
  {
    id: 'rwd-upg-gps-seat',
    title: 'Free GPS / Child Seat Add-on',
    category: 'Upgrade',
    pointsCost: 500,
    minTier: 'Bronze',
    benefitValue: 'Free add-on',
    description: 'Unlock one complimentary navigation kit or ISOFIX child safety seat for your trip.',
    terms: 'Subject to hub accessory availability at pickup handover.',
  },
  {
    id: 'rwd-disc-750',
    title: '₹750 Weekend Getaway Voucher',
    category: 'Discount',
    pointsCost: 1000,
    minTier: 'Silver',
    benefitValue: '₹750 off',
    description: 'Take ₹750 off weekend SUV or sedan rentals with minimum 3-day duration.',
    terms: 'Requires Silver tier (1,000+ pts) and completed KYC verification.',
  },
  {
    id: 'rwd-upg-sedan-suv',
    title: 'Free Next-Class Vehicle Upgrade',
    category: 'Upgrade',
    pointsCost: 1500,
    minTier: 'Silver',
    benefitValue: 'Free upgrade',
    description: 'Complimentary one-tier fleet upgrade (e.g., Hatchback to Sedan or Sedan to SUV) at pickup.',
    terms: 'Confirmed at hub handover when the next vehicle tier is available.',
  },
  {
    id: 'rwd-disc-1500',
    title: '₹1,500 Long-Trip Fare Credit',
    category: 'Discount',
    pointsCost: 2500,
    minTier: 'Gold',
    benefitValue: '₹1,500 off',
    description: 'Apply ₹1,500 straight toward multi-day highway or outstation self-drive trips.',
    terms: 'Requires Gold tier (2,500+ pts). Valid once per booking.',
  },
  {
    id: 'rwd-upg-platinum-ev',
    title: 'Complimentary EV / Luxury Day Pass',
    category: 'Upgrade',
    pointsCost: 4000,
    minTier: 'Platinum',
    benefitValue: 'Free EV/Luxury upgrade',
    description: 'Upgrade any standard sedan or SUV reservation to an Executive EV or Luxury cabin.',
    terms: 'Exclusive to Platinum members (5,000+ pts) across Bengaluru, Mumbai, Pune & Hyderabad.',
  },
] as const;

const TIER_ORDER: Record<LoyaltyTierName, number> = {
  Bronze: 0,
  Silver: 1,
  Gold: 2,
  Platinum: 3,
};

export function evaluateRewardsCatalog(
  currentBalance: number,
  currentTierName: LoyaltyTierName,
): EvaluatedLoyaltyReward[] {
  const safeBalance = Math.max(0, Math.floor(currentBalance));
  const currentRank = TIER_ORDER[currentTierName] ?? 0;

  return LOYALTY_REWARDS_CATALOG.map((reward) => {
    const unlockedByPoints = safeBalance >= reward.pointsCost;
    const unlockedByTier = currentRank >= (TIER_ORDER[reward.minTier] ?? 0);
    const pointsRemaining = Math.max(0, reward.pointsCost - safeBalance);

    return {
      ...reward,
      unlockedByPoints,
      unlockedByTier,
      canUnlock: unlockedByPoints && unlockedByTier,
      pointsRemaining,
    };
  });
}

export function resolveBookingQualifyingSpend(booking: Booking): number {
  if (booking.payment && booking.payment.status === 'Completed') {
    const netPaid = booking.payment.finalAmount - (booking.payment.securityDeposit ?? 0);
    if (netPaid > 0) return Math.round(netPaid);
  }
  const settlement = booking.returnRecord?.finalSettlementAmount;
  if (typeof settlement === 'number' && settlement > 0) {
    const netSettlement = settlement - (booking.securityDeposit ?? 0);
    if (netSettlement > 0) return Math.round(netSettlement);
  }
  const netRental =
    (booking.baseAmount ?? 0) -
    (booking.discountAmount ?? 0) +
    (booking.additionalCharges ?? 0);
  return Math.max(0, Math.round(netRental));
}

export function calculateBookingLoyaltyEntry(booking: Booking): LoyaltyPointEntry | null {
  if (booking.status === 'Cancelled' || booking.status === 'Rejected') {
    return null;
  }

  const qualifyingSpend = resolveBookingQualifyingSpend(booking);
  const points = Math.max(0, Math.floor(qualifyingSpend / LOYALTY_RUPEES_PER_POINT));
  if (points <= 0) {
    return null;
  }

  const isCompletedOrPaid =
    booking.status === 'Completed' ||
    booking.status === 'Returned' ||
    booking.payment?.status === 'Completed';

  const earnedAt =
    booking.returnRecord?.returnedAt ??
    booking.payment?.paidAt ??
    booking.returnedAt ??
    booking.updatedAt ??
    booking.createdAt;

  return {
    bookingId: booking.id,
    bookingCode: booking.bookingCode,
    vehicleName: booking.vehicleName ?? 'PRUVO Rental',
    rentalDays: booking.rentalDays,
    qualifyingSpend,
    points,
    status: isCompletedOrPaid ? 'Earned' : 'Pending',
    bookingStatus: booking.status,
    earnedAt,
  };
}

export function computeLoyaltySummary(bookings: Booking[], historyLimit = 6): LoyaltySummary {
  const entries: LoyaltyPointEntry[] = [];
  for (const booking of bookings) {
    const entry = calculateBookingLoyaltyEntry(booking);
    if (entry) {
      entries.push(entry);
    }
  }

  entries.sort((a, b) => Date.parse(b.earnedAt) - Date.parse(a.earnedAt));

  let currentBalance = 0;
  let pendingBalance = 0;
  for (const entry of entries) {
    if (entry.status === 'Earned') {
      currentBalance += entry.points;
    } else {
      pendingBalance += entry.points;
    }
  }

  let currentTierIndex = 0;
  for (let i = 0; i < LOYALTY_TIERS.length; i += 1) {
    if (currentBalance >= LOYALTY_TIERS[i].minPoints) {
      currentTierIndex = i;
    }
  }

  const currentTier = LOYALTY_TIERS[currentTierIndex];
  const nextTier =
    currentTierIndex + 1 < LOYALTY_TIERS.length ? LOYALTY_TIERS[currentTierIndex + 1] : null;

  const pointsToNextTier = nextTier ? Math.max(0, nextTier.minPoints - currentBalance) : 0;

  let progressPercent = 100;
  if (nextTier) {
    const span = Math.max(1, nextTier.minPoints - currentTier.minPoints);
    const earnedInTier = Math.max(0, currentBalance - currentTier.minPoints);
    progressPercent = Math.min(100, Math.max(0, Math.round((earnedInTier / span) * 100)));
  }

  return {
    currentBalance,
    pendingBalance,
    lifetimeEarned: currentBalance,
    rupeesPerPoint: LOYALTY_RUPEES_PER_POINT,
    currentTier,
    nextTier,
    pointsToNextTier,
    progressPercent,
    recentHistory: entries.slice(0, Math.max(1, historyLimit)),
  };
}
