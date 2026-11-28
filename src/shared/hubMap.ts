import type { GeoPoint, IndianStateSummary, RentalLocation } from './types.ts';
import { haversineDistanceKm } from './vicinity.ts';

export const HUB_CATEGORY_OPTIONS: ReadonlyArray<{ slug: string; label: string }> = [
  { slug: 'cars', label: 'Cars' },
  { slug: 'suvs', label: 'SUVs' },
  { slug: 'electric', label: 'Electric' },
  { slug: 'luxury', label: 'Luxury' },
  { slug: 'bikes', label: 'Bikes' },
  { slug: 'scooters', label: 'Scooters' },
  { slug: 'vans', label: 'Vans' },
];

export const DEFAULT_HUB_CATEGORIES = 'cars,suvs,electric,luxury,bikes,scooters,vans';

export function parseHubCategories(raw: string | string[] | null | undefined): string[] {
  if (Array.isArray(raw)) {
    return Array.from(
      new Set(
        raw
          .map((item) => String(item).trim().toLowerCase())
          .filter(Boolean),
      ),
    );
  }
  if (!raw || !raw.trim()) {
    return [];
  }
  return Array.from(
    new Set(
      raw
        .split(',')
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean),
    ),
  );
}

export function buildGeneratedHubCode(city: string, hubId: string): string {
  const cityPrefixRaw = city.replace(/[^A-Za-z]/g, '').toUpperCase();
  const cityPrefix = (cityPrefixRaw.slice(0, 3) || 'HUB').padEnd(3, 'X').slice(0, 3);
  const idSuffix = (hubId.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(-6) || '001');
  return `PRV-${cityPrefix}-${idSuffix}`;
}

export function hasValidCoordinates(hub: Pick<RentalLocation, 'lat' | 'lng'>): boolean {
  return (
    typeof hub.lat === 'number' &&
    typeof hub.lng === 'number' &&
    Number.isFinite(hub.lat) &&
    Number.isFinite(hub.lng) &&
    hub.lat >= -90 &&
    hub.lat <= 90 &&
    hub.lng >= -180 &&
    hub.lng <= 180
  );
}

export function filterMappableHubs(hubs: RentalLocation[]): Array<RentalLocation & GeoPoint> {
  return hubs.filter((hub): hub is RentalLocation & GeoPoint => hasValidCoordinates(hub));
}

export interface HubFilterCriteria {
  state?: string;
  city?: string;
  keyword?: string;
  category?: string;
  includeInactive?: boolean;
}

export function filterHubsByCriteria(
  hubs: RentalLocation[],
  criteria: HubFilterCriteria,
): RentalLocation[] {
  const cleanState = (criteria.state ?? '').trim().toLowerCase();
  const cleanCity = (criteria.city ?? '').trim().toLowerCase();
  const cleanKeyword = (criteria.keyword ?? '').trim().toLowerCase();
  const cleanCategory = (criteria.category ?? '').trim().toLowerCase();
  const includeInactive = Boolean(criteria.includeInactive);

  return hubs.filter((hub) => {
    if (!includeInactive && (!hub.isActive || hub.isArchived)) {
      return false;
    }
    if (cleanState && cleanState !== 'all' && (hub.state ?? '').trim().toLowerCase() !== cleanState) {
      return false;
    }
    if (cleanCity && cleanCity !== 'all' && hub.city.trim().toLowerCase() !== cleanCity) {
      return false;
    }
    if (cleanCategory && cleanCategory !== 'all') {
      const cats = hub.availableVehicleCategories ?? [];
      if (!cats.some((c) => c.toLowerCase() === cleanCategory)) {
        return false;
      }
    }
    if (cleanKeyword) {
      const haystack = [
        hub.name,
        hub.hubCode ?? '',
        hub.city,
        hub.district ?? '',
        hub.state ?? '',
        hub.pinCode ?? '',
        hub.address,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(cleanKeyword)) {
        return false;
      }
    }
    return true;
  });
}

export function rankHubsByDistance(
  hubs: RentalLocation[],
  userCoords: GeoPoint,
  radiusKm?: number | null,
): RentalLocation[] {
  const enriched = hubs
    .filter((h) => h.isActive && !h.isArchived && hasValidCoordinates(h))
    .map((hub) => ({
      ...hub,
      distanceKm: haversineDistanceKm(userCoords, {
        lat: hub.lat as number,
        lng: hub.lng as number,
      }),
    }))
    .filter((hub) => radiusKm == null || (hub.distanceKm !== null && hub.distanceKm <= radiusKm));

  enriched.sort(
    (a, b) =>
      (a.distanceKm ?? Number.POSITIVE_INFINITY) - (b.distanceKm ?? Number.POSITIVE_INFINITY) ||
      (a.state ?? '').localeCompare(b.state ?? '') ||
      a.city.localeCompare(b.city) ||
      a.name.localeCompare(b.name),
  );
  return enriched;
}

export function summarizeStateCoverage(
  states: IndianStateSummary[],
): {
  totalStatesAndUTs: number;
  statesWithActiveHubs: number;
  totalActiveHubs: number;
  totalReadyVehicles: number;
} {
  return states.reduce(
    (acc, st) => ({
      totalStatesAndUTs: acc.totalStatesAndUTs + 1,
      statesWithActiveHubs: acc.statesWithActiveHubs + (st.hasActiveBranches ? 1 : 0),
      totalActiveHubs: acc.totalActiveHubs + st.activeBranchCount,
      totalReadyVehicles: acc.totalReadyVehicles + st.availableVehicleCount,
    }),
    {
      totalStatesAndUTs: 0,
      statesWithActiveHubs: 0,
      totalActiveHubs: 0,
      totalReadyVehicles: 0,
    },
  );
}

export function isValidIndianPinCode(pinCode: string): boolean {
  return /^[1-9][0-9]{5}$/.test(pinCode.trim());
}
