import type { IndianCitySummary, RentalLocation } from './types.ts';

export interface LocationSelectionValue {
  locationId: string;
  state: string;
  city: string;
}

export const NO_ACTIVE_HUBS_CITY_MESSAGE = 'No active pickup hubs available in this city.';

export function formatHubTriggerLabel(
  selection: LocationSelectionValue,
  locations: RentalLocation[],
  allValue = 'all',
  allLabel = 'All Pickup Hubs',
): string {
  const { locationId, state, city } = selection;

  if (locationId && locationId !== allValue) {
    const matched = locations.find((loc) => loc.id === locationId);
    if (matched) {
      return `${matched.city} · ${matched.name}`;
    }
    if (city && city !== 'all') {
      return `${city} · Selected Hub`;
    }
    return 'Selected Pickup Hub';
  }

  if (city && city !== 'all') {
    return state && state !== 'all' ? `${city}, ${state} · All Hubs` : `${city} · All Hubs`;
  }

  if (state && state !== 'all') {
    return `${state} · All Hubs`;
  }

  return allLabel;
}

export function formatHubSubtitle(loc: RentalLocation): string {
  const parts: string[] = [];
  if (loc.address) {
    parts.push(loc.address);
  }
  if (loc.pinCode && (!loc.address || !loc.address.includes(loc.pinCode))) {
    parts.push(`PIN ${loc.pinCode}`);
  }
  return parts.join(' · ');
}

export function buildVehicleBrowseQueryParams(input: {
  locationId: string;
  state?: string;
  city?: string;
  categorySlug?: string;
  pickupAt?: string;
  returnAt?: string;
  allLocationValue?: string;
  allCategoryValue?: string;
}): URLSearchParams {
  const allLoc = input.allLocationValue ?? 'all';
  const allCat = input.allCategoryValue ?? 'all';
  const params = new URLSearchParams();

  if (input.state && input.state !== 'all') {
    params.set('state', input.state);
  }
  if (input.city && input.city !== 'all') {
    params.set('city', input.city);
  }
  if (input.locationId && input.locationId !== allLoc) {
    params.set('locationId', input.locationId);
  }
  if (input.categorySlug && input.categorySlug !== allCat) {
    params.set('category', input.categorySlug);
  }
  if (input.pickupAt) {
    params.set('pickupAt', input.pickupAt);
  }
  if (input.returnAt) {
    params.set('returnAt', input.returnAt);
  }

  return params;
}

export function describeCityHubAvailability(citySummary: IndianCitySummary): {
  selectable: boolean;
  statusLabel: string;
  emptyNotice: string | null;
} {
  if (citySummary.hasActiveBranches && citySummary.activeBranchCount > 0) {
    const hubWord = citySummary.activeBranchCount === 1 ? 'active hub' : 'active hubs';
    return {
      selectable: true,
      statusLabel: `${citySummary.activeBranchCount} ${hubWord}`,
      emptyNotice: null,
    };
  }

  return {
    selectable: false,
    statusLabel: 'Supported city · No active pickup hubs available',
    emptyNotice: NO_ACTIVE_HUBS_CITY_MESSAGE,
  };
}
