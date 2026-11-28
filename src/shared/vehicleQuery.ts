import type {
  FuelType,
  GeoPoint,
  TransmissionType,
  Vehicle,
  VehicleStatus,
} from './types.ts';
import { haversineDistanceKm, inferHubCoordinates } from './vicinity.ts';

export type VehicleSortOption =
  | 'featured'
  | 'rating_desc'
  | 'price_asc'
  | 'price_desc'
  | 'seats_desc'
  | 'name_asc';

export interface VehicleQueryCriteria {
  q: string;
  category: string;
  state: string;
  city: string;
  locationId: string;
  lat: number | null;
  lng: number | null;
  radiusKm: number | null;
  fuel: string;
  transmission: string;
  priceMin: number | null;
  priceMax: number | null;
  seatsMin: number;
  status: string;
  minRating: number;
  pickupAt: string;
  returnAt: string;
  featuredOnly: boolean;
  sort: VehicleSortOption;
  page: number;
  limit: number;
}

export interface VehicleDatasetFacets {
  fuels: FuelType[];
  transmissions: TransmissionType[];
  statuses: Array<Exclude<VehicleStatus, 'Inactive'>>;
  minPricePerDay: number;
  maxPricePerDay: number;
  totalCatalogCount: number;
}

export const VALID_VEHICLE_SORTS: readonly VehicleSortOption[] = [
  'featured',
  'rating_desc',
  'price_asc',
  'price_desc',
  'seats_desc',
  'name_asc',
];

export const DEFAULT_VEHICLE_QUERY: VehicleQueryCriteria = {
  q: '',
  category: 'all',
  state: 'all',
  city: 'all',
  locationId: 'all',
  lat: null,
  lng: null,
  radiusKm: null,
  fuel: 'All',
  transmission: 'All',
  priceMin: null,
  priceMax: null,
  seatsMin: 0,
  status: 'All',
  minRating: 0,
  pickupAt: '',
  returnAt: '',
  featuredOnly: false,
  sort: 'featured',
  page: 1,
  limit: 6,
};

function readParam(
  source: URLSearchParams | Record<string, unknown>,
  key: string,
): string {
  if (source instanceof URLSearchParams) {
    return (source.get(key) ?? '').trim();
  }
  const raw = source[key];
  if (Array.isArray(raw)) {
    return String(raw[0] ?? '').trim();
  }
  return raw == null ? '' : String(raw).trim();
}

function parseOptionalPositiveNumber(raw: string): number | null {
  if (!raw) return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num);
}

function parseOptionalCoord(raw: string, min: number, max: number): number | null {
  if (!raw) return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < min || num > max) return null;
  return Number(num.toFixed(6));
}

export function normalizeVehicleSort(raw: string): VehicleSortOption {
  return VALID_VEHICLE_SORTS.includes(raw as VehicleSortOption)
    ? (raw as VehicleSortOption)
    : 'featured';
}

export function parseVehicleSearchParams(
  source: URLSearchParams | Record<string, unknown>,
  defaultLimit = DEFAULT_VEHICLE_QUERY.limit,
): VehicleQueryCriteria {
  const q = readParam(source, 'q');
  const rawCat = readParam(source, 'category').toLowerCase();
  const category = rawCat && rawCat !== 'all' ? rawCat : 'all';

  const rawState = readParam(source, 'state');
  const state = rawState && rawState.toLowerCase() !== 'all' ? rawState : 'all';

  const rawCity = readParam(source, 'city');
  const city = rawCity && rawCity.toLowerCase() !== 'all' ? rawCity : 'all';

  const rawLoc = readParam(source, 'locationId');
  const locationId = rawLoc && rawLoc !== 'all' ? rawLoc : 'all';

  const parsedLat = parseOptionalCoord(readParam(source, 'lat'), -90, 90);
  const parsedLng = parseOptionalCoord(readParam(source, 'lng'), -180, 180);
  const lat = parsedLat !== null && parsedLng !== null ? parsedLat : null;
  const lng = parsedLat !== null && parsedLng !== null ? parsedLng : null;
  const radiusKm = parseOptionalPositiveNumber(readParam(source, 'radiusKm'));

  const rawFuel = readParam(source, 'fuel');
  const fuel = rawFuel && rawFuel.toLowerCase() !== 'all' ? rawFuel : 'All';

  const rawTrans = readParam(source, 'transmission');
  const transmission = rawTrans && rawTrans.toLowerCase() !== 'all' ? rawTrans : 'All';

  const priceMin = parseOptionalPositiveNumber(readParam(source, 'priceMin'));
  const priceMax = parseOptionalPositiveNumber(readParam(source, 'priceMax'));

  const seatsNum = Number(readParam(source, 'seatsMin') || '0');
  const seatsMin = Number.isFinite(seatsNum) && seatsNum > 0 ? Math.floor(seatsNum) : 0;

  const rawStatus = readParam(source, 'status');
  const status = rawStatus && rawStatus.toLowerCase() !== 'all' ? rawStatus : 'All';

  const ratingNum = Number(readParam(source, 'minRating') || '0');
  const minRating = Number.isFinite(ratingNum) && ratingNum > 0 ? ratingNum : 0;

  const pickupAt = readParam(source, 'pickupAt');
  const returnAt = readParam(source, 'returnAt');

  const rawFeatured = readParam(source, 'featured').toLowerCase();
  const featuredOnly = rawFeatured === '1' || rawFeatured === 'true';

  const sort = normalizeVehicleSort(readParam(source, 'sort'));

  const pageNum = Number(readParam(source, 'page') || '1');
  const page = Number.isFinite(pageNum) && pageNum >= 1 ? Math.floor(pageNum) : 1;

  const limitNum = Number(readParam(source, 'limit') || String(defaultLimit));
  const limit =
    Number.isFinite(limitNum) && limitNum >= 1
      ? Math.min(50, Math.floor(limitNum))
      : defaultLimit;

  return {
    q,
    category,
    state,
    city,
    locationId,
    lat,
    lng,
    radiusKm,
    fuel,
    transmission,
    priceMin,
    priceMax,
    seatsMin,
    status,
    minRating,
    pickupAt,
    returnAt,
    featuredOnly,
    sort,
    page,
    limit,
  };
}

export function buildVehicleSearchParams(
  criteria: Partial<VehicleQueryCriteria>,
  options: { includePagination?: boolean; includeLimit?: boolean } = {},
): URLSearchParams {
  const merged: VehicleQueryCriteria = {
    ...DEFAULT_VEHICLE_QUERY,
    ...criteria,
  };
  const params = new URLSearchParams();

  if (merged.q.trim()) params.set('q', merged.q.trim());
  if (merged.category && merged.category !== 'all') params.set('category', merged.category);
  if (merged.state && merged.state.toLowerCase() !== 'all') params.set('state', merged.state);
  if (merged.city && merged.city.toLowerCase() !== 'all') params.set('city', merged.city);
  if (merged.locationId && merged.locationId !== 'all') params.set('locationId', merged.locationId);
  if (merged.lat !== null && merged.lng !== null) {
    params.set('lat', String(merged.lat));
    params.set('lng', String(merged.lng));
    if (merged.radiusKm !== null && merged.radiusKm > 0) {
      params.set('radiusKm', String(merged.radiusKm));
    }
  }
  if (merged.fuel && merged.fuel !== 'All') params.set('fuel', merged.fuel);
  if (merged.transmission && merged.transmission !== 'All') {
    params.set('transmission', merged.transmission);
  }
  if (merged.priceMin !== null && merged.priceMin > 0) {
    params.set('priceMin', String(merged.priceMin));
  }
  if (merged.priceMax !== null && merged.priceMax > 0) {
    params.set('priceMax', String(merged.priceMax));
  }
  if (merged.seatsMin > 0) params.set('seatsMin', String(merged.seatsMin));
  if (merged.status && merged.status !== 'All') params.set('status', merged.status);
  if (merged.minRating > 0) params.set('minRating', String(merged.minRating));
  if (merged.pickupAt && merged.returnAt) {
    params.set('pickupAt', merged.pickupAt);
    params.set('returnAt', merged.returnAt);
  }
  if (merged.featuredOnly) params.set('featured', '1');
  if (merged.sort && merged.sort !== 'featured') params.set('sort', merged.sort);
  if (options.includePagination || merged.page > 1) {
    params.set('page', String(Math.max(1, merged.page)));
  }
  if (options.includeLimit) {
    params.set('limit', String(merged.limit));
  }

  return params;
}

export function validatePriceBounds(
  priceMinRaw: string | number | null | undefined,
  priceMaxRaw: string | number | null | undefined,
): { valid: boolean; min: number | null; max: number | null; error: string | null } {
  const parseField = (raw: string | number | null | undefined, label: string) => {
    if (raw === null || raw === undefined || String(raw).trim() === '') {
      return { value: null, error: null as string | null };
    }
    const num = Number(raw);
    if (!Number.isFinite(num) || num < 0) {
      return { value: null, error: `${label} cannot be negative.` };
    }
    return { value: num > 0 ? Math.round(num) : null, error: null as string | null };
  };

  const minRes = parseField(priceMinRaw, 'Minimum price');
  if (minRes.error) {
    return { valid: false, min: null, max: null, error: minRes.error };
  }

  const maxRes = parseField(priceMaxRaw, 'Maximum price');
  if (maxRes.error) {
    return { valid: false, min: minRes.value, max: null, error: maxRes.error };
  }

  if (minRes.value !== null && maxRes.value !== null && minRes.value > maxRes.value) {
    return {
      valid: false,
      min: minRes.value,
      max: maxRes.value,
      error: 'Minimum price cannot exceed maximum price.',
    };
  }

  return { valid: true, min: minRes.value, max: maxRes.value, error: null };
}

export function sortVehiclesList(vehicles: Vehicle[], sort: VehicleSortOption): Vehicle[] {
  const sorted = [...vehicles];
  switch (sort) {
    case 'price_asc':
      sorted.sort(
        (a, b) =>
          a.pricePerDay - b.pricePerDay ||
          Number(b.isFeatured) - Number(a.isFeatured) ||
          a.name.localeCompare(b.name),
      );
      break;
    case 'price_desc':
      sorted.sort(
        (a, b) =>
          b.pricePerDay - a.pricePerDay ||
          Number(b.isFeatured) - Number(a.isFeatured) ||
          a.name.localeCompare(b.name),
      );
      break;
    case 'seats_desc':
      sorted.sort(
        (a, b) =>
          b.seatingCapacity - a.seatingCapacity ||
          a.pricePerDay - b.pricePerDay ||
          a.name.localeCompare(b.name),
      );
      break;
    case 'rating_desc':
      sorted.sort(
        (a, b) =>
          (b.averageRating ?? 0) - (a.averageRating ?? 0) ||
          (b.reviewCount ?? 0) - (a.reviewCount ?? 0) ||
          a.pricePerDay - b.pricePerDay ||
          a.name.localeCompare(b.name),
      );
      break;
    case 'name_asc':
      sorted.sort((a, b) => a.name.localeCompare(b.name));
      break;
    default:
      sorted.sort(
        (a, b) =>
          Number(b.isFeatured) - Number(a.isFeatured) ||
          a.pricePerDay - b.pricePerDay ||
          a.name.localeCompare(b.name),
      );
      break;
  }
  return sorted;
}

export function filterAndSortVehicles(
  dataset: Vehicle[],
  rawCriteria: Partial<VehicleQueryCriteria>,
  unavailableForDates?: Set<string>,
): {
  vehicles: Vehicle[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
} {
  const criteria: VehicleQueryCriteria = { ...DEFAULT_VEHICLE_QUERY, ...rawCriteria };
  const qLower = criteria.q.trim().toLowerCase();

  let filtered = dataset.filter((v) => v.status !== 'Inactive' && v.status !== 'Maintenance');

  if (qLower) {
    filtered = filtered.filter(
      (v) =>
        v.name.toLowerCase().includes(qLower) ||
        v.brand.toLowerCase().includes(qLower) ||
        v.model.toLowerCase().includes(qLower) ||
        (v.variant ?? '').toLowerCase().includes(qLower) ||
        (v.categoryName ?? '').toLowerCase().includes(qLower) ||
        (v.locationCity ?? '').toLowerCase().includes(qLower) ||
        v.registrationNumber.toLowerCase().includes(qLower) ||
        (v.supportedLocations ?? []).some(
          (l) => l.city.toLowerCase().includes(qLower) || l.name.toLowerCase().includes(qLower),
        ),
    );
  }

  if (criteria.category && criteria.category !== 'all') {
    filtered = filtered.filter((v) => v.categorySlug.toLowerCase() === criteria.category.toLowerCase());
  }
  if (criteria.fuel && criteria.fuel !== 'All') {
    filtered = filtered.filter((v) => v.fuelType.toLowerCase() === criteria.fuel.toLowerCase());
  }
  if (criteria.transmission && criteria.transmission !== 'All') {
    filtered = filtered.filter(
      (v) => v.transmission.toLowerCase() === criteria.transmission.toLowerCase(),
    );
  }
  if (criteria.state && criteria.state.toLowerCase() !== 'all') {
    const stateLower = criteria.state.toLowerCase();
    filtered = filtered.filter((v) =>
      (v.supportedLocations ?? []).some((l) => (l.state ?? '').toLowerCase() === stateLower),
    );
  }
  if (criteria.city && criteria.city.toLowerCase() !== 'all') {
    const cityLower = criteria.city.toLowerCase();
    filtered = filtered.filter(
      (v) =>
        (v.locationCity ?? '').toLowerCase() === cityLower ||
        (v.supportedLocations ?? []).some((l) => l.city.toLowerCase() === cityLower),
    );
  }
  if (criteria.locationId && criteria.locationId !== 'all') {
    filtered = filtered.filter((v) =>
      (v.supportedLocationIds && v.supportedLocationIds.length > 0
        ? v.supportedLocationIds
        : [v.locationId]
      ).includes(criteria.locationId),
    );
  }
  if (criteria.status && criteria.status !== 'All') {
    filtered = filtered.filter((v) => v.status === criteria.status);
  }
  if (criteria.featuredOnly) {
    filtered = filtered.filter((v) => v.isFeatured);
  }
  if (criteria.priceMin !== null && criteria.priceMin > 0) {
    filtered = filtered.filter((v) => v.pricePerDay >= criteria.priceMin!);
  }
  if (criteria.priceMax !== null && criteria.priceMax > 0) {
    filtered = filtered.filter((v) => v.pricePerDay <= criteria.priceMax!);
  }
  if (criteria.seatsMin > 0) {
    filtered = filtered.filter((v) => v.seatingCapacity >= criteria.seatsMin);
  }
  if (criteria.minRating > 0) {
    filtered = filtered.filter((v) => (v.averageRating ?? 0) >= criteria.minRating);
  }
  if (criteria.pickupAt && criteria.returnAt && unavailableForDates) {
    filtered = filtered.filter(
      (v) => v.status === 'Available' && !unavailableForDates.has(v.id),
    );
  }

  const userCoords: GeoPoint | null =
    criteria.lat !== null && criteria.lng !== null
      ? { lat: criteria.lat, lng: criteria.lng }
      : null;

  const getClosestHubDistance = (v: Vehicle): number | null => {
    if (!userCoords) return null;
    const hubs =
      v.supportedLocations && v.supportedLocations.length > 0
        ? v.supportedLocations
        : [];
    let minKm: number | null = null;
    for (const hub of hubs) {
      const coords = inferHubCoordinates(hub.id, hub.city, hub.lat, hub.lng);
      if (!coords) continue;
      const dist = haversineDistanceKm(userCoords, coords);
      if (minKm === null || dist < minKm) {
        minKm = dist;
      }
    }
    return minKm;
  };

  if (userCoords && criteria.radiusKm !== null && criteria.radiusKm > 0) {
    filtered = filtered.filter((v) => {
      const dist = getClosestHubDistance(v);
      return dist !== null && dist <= criteria.radiusKm!;
    });
  }

  let sorted = sortVehiclesList(filtered, criteria.sort);
  if (userCoords && criteria.sort === 'featured') {
    sorted = [...sorted].sort((a, b) => {
      const da = getClosestHubDistance(a);
      const db = getClosestHubDistance(b);
      if (da !== null && db !== null && da !== db) return da - db;
      if (da !== null && db === null) return -1;
      if (da === null && db !== null) return 1;
      return (
        Number(b.isFeatured) - Number(a.isFeatured) ||
        a.pricePerDay - b.pricePerDay ||
        a.name.localeCompare(b.name)
      );
    });
  }

  const total = sorted.length;
  const totalPages = Math.max(1, Math.ceil(total / criteria.limit));
  const safePage = Math.min(Math.max(1, criteria.page), totalPages);
  const start = (safePage - 1) * criteria.limit;

  return {
    vehicles: sorted.slice(start, start + criteria.limit),
    total,
    page: safePage,
    limit: criteria.limit,
    totalPages,
  };
}
