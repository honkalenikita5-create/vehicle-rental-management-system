import { calculateRentalBreakdown } from './validation.ts';
import type {
  LuggageCapacity,
  RecommendationBreakdown,
  RecommendationInput,
  RecommendationResult,
  TripPurpose,
  Vehicle,
} from './types.ts';

export function estimateVehicleLuggageTier(vehicle: Vehicle): LuggageCapacity {
  const boot = (vehicle.specs?.bootSpace ?? '').toLowerCase();
  const match = boot.match(/(\d[\d,]*)\s*l/);
  if (match) {
    const liters = Number(match[1].replace(/,/g, ''));
    if (liters >= 430) return 'Large';
    if (liters >= 260) return 'Medium';
    return 'Light';
  }
  if (vehicle.categorySlug === 'vans' || vehicle.categorySlug === 'suvs') return 'Large';
  if (vehicle.categorySlug === 'cars' || vehicle.categorySlug === 'electric' || vehicle.categorySlug === 'luxury') {
    return 'Medium';
  }
  return 'Light';
}

const TRIP_PURPOSE_CATEGORY_AFFINITY: Record<TripPurpose, string[]> = {
  'Daily commute': ['cars', 'scooters', 'electric', 'bikes'],
  'Family trip': ['suvs', 'vans', 'cars'],
  'Business travel': ['luxury', 'electric', 'cars'],
  'Weekend getaway': ['suvs', 'bikes', 'cars', 'electric'],
  'Long-distance travel': ['suvs', 'vans', 'electric', 'cars'],
  'Adventure trip': ['bikes', 'suvs'],
  'Group travel': ['vans', 'suvs'],
};

function getTripPurposeScore(vehicle: Vehicle, purpose?: TripPurpose): { score: number; reason?: string } {
  if (!purpose) return { score: 8 };
  const preferred = TRIP_PURPOSE_CATEGORY_AFFINITY[purpose] ?? [];
  const rank = preferred.indexOf(vehicle.categorySlug);
  if (rank === 0) {
    return { score: 10, reason: `Well-suited for a ${purpose.toLowerCase()}.` };
  }
  if (rank > 0) {
    return { score: 8, reason: `Strong fit for ${purpose.toLowerCase()} travel.` };
  }
  if ((purpose === 'Family trip' && vehicle.seatingCapacity >= 5) || (purpose === 'Group travel' && vehicle.seatingCapacity >= 6)) {
    return { score: 7 };
  }
  return { score: 3 };
}

function getLuggageScore(vehicle: Vehicle, required?: LuggageCapacity): { score: number; tier: LuggageCapacity; reason?: string } {
  const tier = estimateVehicleLuggageTier(vehicle);
  if (!required) return { score: 10, tier };

  const rank: Record<LuggageCapacity, number> = { Light: 1, Medium: 2, Large: 3 };
  if (rank[tier] >= rank[required]) {
    const score = rank[tier] === rank[required] ? 12 : 11;
    return {
      score,
      tier,
      reason: `Carries ${required.toLowerCase()} luggage comfortably (${vehicle.specs?.bootSpace || `${tier} capacity`}).`,
    };
  }
  if (rank[required] - rank[tier] === 1) {
    return { score: 5, tier };
  }
  return { score: 0, tier };
}

/**
 * PRUVO SmartFit AI
 *
 * Explainable weighted multi-factor scoring model (0–100 points):
 *  - Budget compatibility:  22 pts
 *  - Category fit:          16 pts
 *  - Passenger capacity:    15 pts
 *  - Luggage suitability:   12 pts
 *  - Trip purpose fit:      10 pts
 *  - Fuel preference:        8 pts
 *  - Transmission:           7 pts
 *  - Pickup location:        6 pts
 *  - Availability readiness: 4 pts
 *
 * Unavailable vehicles are excluded by default so unavailable fleet units are never recommended.
 */
export function recommendVehicles(
  vehicles: Vehicle[],
  input: RecommendationInput,
  unavailableVehicleIds: Set<string> = new Set(),
  options: { includeUnavailable?: boolean; rentalDays?: number } = {},
): RecommendationResult[] {
  const rentalDays = Math.max(1, Math.floor(options.rentalDays ?? 1));
  const candidateFleet = vehicles.filter((v) => {
    if (v.status === 'Inactive' || v.status === 'Maintenance') return false;
    if (input.evPreference === 'only' && v.fuelType !== 'Electric') return false;
    const isAvail = v.status === 'Available' && !unavailableVehicleIds.has(v.id);
    if (!options.includeUnavailable && !isAvail) return false;
    return true;
  });

  const scored: RecommendationResult[] = candidateFleet.map((vehicle) => {
    const reasons: string[] = [];

    // 1. Budget Match (22 pts)
    let budgetScore = 0;
    const budget = Math.max(1, input.budgetPerDay);
    let budgetPhrase = '';
    if (vehicle.pricePerDay <= budget) {
      budgetScore = 22;
      const savings = budget - vehicle.pricePerDay;
      budgetPhrase = 'fits your budget';
      if (savings > 0) {
        reasons.push(`Within your ₹${budget.toLocaleString('en-IN')}/day budget (saves ₹${savings.toLocaleString('en-IN')}/day).`);
      } else {
        reasons.push(`Matches your exact ₹${budget.toLocaleString('en-IN')}/day budget.`);
      }
    } else {
      const overageRatio = (vehicle.pricePerDay - budget) / budget;
      if (overageRatio <= 0.2) {
        budgetScore = Math.round(22 * (1 - overageRatio * 2.5));
        budgetPhrase = 'is near your target budget';
        reasons.push(`Slightly above budget (+${Math.round(overageRatio * 100)}%) at ₹${vehicle.pricePerDay.toLocaleString('en-IN')}/day.`);
      } else if (overageRatio <= 0.5) {
        budgetScore = Math.max(2, Math.round(9 * (1 - overageRatio)));
      }
    }

    // 2. Category Match (16 pts)
    let categoryScore = 0;
    if (!input.categorySlug || input.categorySlug === 'any') {
      categoryScore = 13;
    } else if (vehicle.categorySlug === input.categorySlug) {
      categoryScore = 16;
      reasons.push(`Matches your preferred ${vehicle.categoryName ?? vehicle.categorySlug} category.`);
    } else {
      const relatedPairs: Record<string, string[]> = {
        cars: ['electric', 'luxury', 'suvs'],
        suvs: ['vans', 'cars', 'luxury'],
        electric: ['cars', 'scooters'],
        luxury: ['cars', 'suvs'],
        bikes: ['scooters'],
        scooters: ['bikes', 'electric'],
        vans: ['suvs'],
      };
      if (relatedPairs[input.categorySlug]?.includes(vehicle.categorySlug)) {
        categoryScore = 7;
      }
    }

    // 3. Passenger Capacity (15 pts)
    let passengerScore = 0;
    const seatsNeeded = Math.max(1, input.passengers);
    let seatPhrase = '';
    if (vehicle.seatingCapacity >= seatsNeeded) {
      const excessSeats = vehicle.seatingCapacity - seatsNeeded;
      passengerScore = excessSeats <= 1 ? 15 : excessSeats <= 3 ? 12 : 9;
      seatPhrase = `accommodates ${seatsNeeded} passenger${seatsNeeded > 1 ? 's' : ''}`;
      reasons.push(`Comfortable ${vehicle.seatingCapacity}-seat capacity for ${seatsNeeded} passenger${seatsNeeded > 1 ? 's' : ''}.`);
    }

    // 4. Luggage Suitability (12 pts)
    const luggageCheck = getLuggageScore(vehicle, input.luggageCapacity);
    const luggageScore = luggageCheck.score;
    if (luggageCheck.reason) {
      reasons.push(luggageCheck.reason);
    }

    // 5. Trip Purpose Fit (10 pts)
    const purposeCheck = getTripPurposeScore(vehicle, input.tripPurpose);
    const tripPurposeScore = purposeCheck.score;
    if (purposeCheck.reason) {
      reasons.push(purposeCheck.reason);
    }

    // 6. Fuel & EV Preference (8 pts)
    let fuelScore = 0;
    let fuelPhrase = '';
    const effectiveFuelPref =
      input.evPreference === 'only' || (input.evPreference === 'prefer' && (!input.fuelPreference || input.fuelPreference === 'Any'))
        ? 'Electric'
        : input.fuelPreference;

    if (!effectiveFuelPref || effectiveFuelPref === 'Any') {
      fuelScore = 7;
    } else if (vehicle.fuelType === effectiveFuelPref) {
      fuelScore = 8;
      fuelPhrase = `matches your preferred ${vehicle.fuelType} fuel type`;
      reasons.push(`Runs on your preferred ${vehicle.fuelType} powertrain.`);
    } else if (effectiveFuelPref === 'Electric' && vehicle.fuelType === 'Hybrid') {
      fuelScore = 4;
    }

    // 7. Transmission Preference (7 pts)
    let transmissionScore = 0;
    if (!input.transmissionPreference || input.transmissionPreference === 'Any') {
      transmissionScore = 6;
    } else if (vehicle.transmission === input.transmissionPreference) {
      transmissionScore = 7;
      reasons.push(`Equipped with ${vehicle.transmission} transmission.`);
    }

    // 8. Location Match (6 pts)
    let locationScore = 0;
    const matchedSupportedLoc = vehicle.supportedLocations?.find((l) => l.id === input.locationId);
    if (!input.locationId || input.locationId === 'any') {
      locationScore = 5;
    } else if (
      vehicle.locationId === input.locationId ||
      vehicle.supportedLocationIds?.includes(input.locationId)
    ) {
      locationScore = 6;
      reasons.push(
        `Available for pickup at ${matchedSupportedLoc?.name ?? vehicle.locationName ?? 'your selected hub'}.`,
      );
    }

    // 9. Availability Readiness (4 pts)
    const isAvailableForDates =
      vehicle.status === 'Available' && !unavailableVehicleIds.has(vehicle.id);
    const availabilityScore = isAvailableForDates ? 4 : 0;

    const breakdown: RecommendationBreakdown = {
      budgetScore,
      categoryScore,
      passengerScore,
      luggageScore,
      tripPurposeScore,
      fuelScore,
      transmissionScore,
      locationScore,
      availabilityScore,
    };

    const totalScore = Math.min(
      100,
      budgetScore +
        categoryScore +
        passengerScore +
        luggageScore +
        tripPurposeScore +
        fuelScore +
        transmissionScore +
        locationScore +
        availabilityScore,
    );

    let matchLabel: RecommendationResult['matchLabel'] = 'Alternative Option';
    if (totalScore >= 85) matchLabel = 'Excellent Match';
    else if (totalScore >= 70) matchLabel = 'Strong Match';
    else if (totalScore >= 50) matchLabel = 'Good Fit';

    const summaryParts = [
      budgetPhrase,
      seatPhrase,
      input.luggageCapacity && luggageScore >= 10
        ? `supports ${input.luggageCapacity.toLowerCase()} luggage`
        : '',
      fuelPhrase,
    ].filter(Boolean);

    const summarySentence =
      summaryParts.length > 0
        ? `Recommended because this vehicle ${summaryParts.join(', ')}.`
        : `Recommended as a reliable ${vehicle.categoryName ?? vehicle.categorySlug} option ready at ${vehicle.locationCity ?? 'our hub'}.`;

    const estBreakdown = calculateRentalBreakdown({
      pricePerDay: vehicle.pricePerDay,
      securityDeposit: vehicle.securityDeposit,
      rentalDays,
    });

    return {
      vehicle,
      totalScore,
      matchLabel,
      isAvailableForDates,
      estimatedRentalDays: rentalDays,
      estimatedBaseAmount: estBreakdown.baseRentalAmount - estBreakdown.discountAmount,
      estimatedTotalCost: estBreakdown.totalPayableAtBooking,
      summarySentence,
      breakdown,
      reasons,
    };
  });

  return scored.sort((a, b) => {
    if (a.isAvailableForDates !== b.isAvailableForDates) {
      return a.isAvailableForDates ? -1 : 1;
    }
    const aSeatsOk = a.vehicle.seatingCapacity >= input.passengers;
    const bSeatsOk = b.vehicle.seatingCapacity >= input.passengers;
    if (aSeatsOk !== bSeatsOk) {
      return aSeatsOk ? -1 : 1;
    }
    if (b.totalScore !== a.totalScore) {
      return b.totalScore - a.totalScore;
    }
    return a.vehicle.pricePerDay - b.vehicle.pricePerDay;
  });
}
