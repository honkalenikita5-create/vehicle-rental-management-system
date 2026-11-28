import type { GeoPoint, RentalLocation } from './types.ts';
import { inferHubCoordinates } from './vicinity.ts';

export type HubTravelMode = 'DRIVING' | 'TWO_WHEELER' | 'TRANSIT' | 'WALKING';

export type RestTravelMode = 'DRIVE' | 'TWO_WHEELER' | 'TRANSIT' | 'WALK';

export interface HubTravelModeOption {
  mode: HubTravelMode;
  label: string;
  shortLabel: string;
  restMode: RestTravelMode;
  mapsUrlMode: 'driving' | 'transit' | 'walking';
}

export const HUB_TRAVEL_MODES: readonly HubTravelModeOption[] = [
  {
    mode: 'DRIVING',
    label: 'Drive',
    shortLabel: 'Drive',
    restMode: 'DRIVE',
    mapsUrlMode: 'driving',
  },
  {
    mode: 'TWO_WHEELER',
    label: '2-Wheeler',
    shortLabel: '2W',
    restMode: 'TWO_WHEELER',
    mapsUrlMode: 'driving',
  },
  {
    mode: 'TRANSIT',
    label: 'Transit',
    shortLabel: 'Transit',
    restMode: 'TRANSIT',
    mapsUrlMode: 'transit',
  },
  {
    mode: 'WALKING',
    label: 'Walk',
    shortLabel: 'Walk',
    restMode: 'WALK',
    mapsUrlMode: 'walking',
  },
] as const;

export interface ComputedHubRoute {
  hubId: string;
  hubName: string;
  origin: GeoPoint;
  destination: GeoPoint | null;
  travelMode: HubTravelMode;
  distanceMeters: number;
  durationMillis: number | null;
  distanceText: string;
  durationText: string;
  source: 'google_routes_sdk' | 'google_routes_rest';
  warnings: string[];
  computedAt: string;
}

export function normalizeHubTravelMode(value: unknown): HubTravelMode {
  if (typeof value !== 'string') return 'DRIVING';
  const upper = value.trim().toUpperCase();
  switch (upper) {
    case 'TWO_WHEELER':
      return 'TWO_WHEELER';
    case 'TRANSIT':
      return 'TRANSIT';
    case 'WALKING':
    case 'WALK':
      return 'WALKING';
    case 'DRIVING':
    case 'DRIVE':
    default:
      return 'DRIVING';
  }
}

export function getTravelModeOption(mode: HubTravelMode): HubTravelModeOption {
  return HUB_TRAVEL_MODES.find((opt) => opt.mode === mode) ?? HUB_TRAVEL_MODES[0];
}

export function defaultTravelModeForCategory(categorySlug?: string | null): HubTravelMode {
  const normalized = (categorySlug ?? '').trim().toLowerCase();
  if (normalized === 'bikes' || normalized === 'scooters') {
    return 'TWO_WHEELER';
  }
  return 'DRIVING';
}

/**
 * Google Routes API only accepts TRAFFIC_AWARE / TRAFFIC_AWARE_OPTIMAL for
 * DRIVING and TWO_WHEELER modes. Sending routingPreference for TRANSIT or WALKING fails.
 */
export function supportsTrafficAwareRouting(mode: HubTravelMode): boolean {
  return mode === 'DRIVING' || mode === 'TWO_WHEELER';
}

export function isValidGeoPoint(point: unknown): point is GeoPoint {
  if (!point || typeof point !== 'object') return false;
  const candidate = point as { lat?: unknown; lng?: unknown };
  return (
    typeof candidate.lat === 'number' &&
    typeof candidate.lng === 'number' &&
    Number.isFinite(candidate.lat) &&
    Number.isFinite(candidate.lng) &&
    candidate.lat >= -90 &&
    candidate.lat <= 90 &&
    candidate.lng >= -180 &&
    candidate.lng <= 180
  );
}

export function resolveHubDestination(
  hub: Pick<RentalLocation, 'id' | 'city' | 'name' | 'address' | 'state' | 'pinCode' | 'lat' | 'lng'>,
): {
  coords: GeoPoint | null;
  usedInferredCoords: boolean;
  addressLabel: string;
} {
  const hasExplicit = isValidGeoPoint({ lat: hub.lat, lng: hub.lng });
  const coords = hasExplicit
    ? { lat: hub.lat as number, lng: hub.lng as number }
    : inferHubCoordinates(hub.id, hub.city, hub.lat, hub.lng);

  const addressParts = [hub.name, hub.address, hub.city, hub.state, hub.pinCode, 'India']
    .map((part) => (typeof part === 'string' ? part.trim() : ''))
    .filter(Boolean);

  return {
    coords,
    usedInferredCoords: !hasExplicit && coords !== null,
    addressLabel: addressParts.join(', '),
  };
}

export function formatRouteDistanceMeters(
  meters: number | null | undefined,
  localizedText?: string | null,
): string {
  const cleanLocalized = typeof localizedText === 'string' ? localizedText.trim() : '';
  if (cleanLocalized) {
    return cleanLocalized;
  }
  if (typeof meters !== 'number' || !Number.isFinite(meters) || meters < 0) {
    return '—';
  }
  if (meters < 1000) {
    return `${Math.round(meters)} m`;
  }
  const km = meters / 1000;
  if (km < 100) {
    return `${km.toFixed(1)} km`;
  }
  return `${Math.round(km)} km`;
}

export function parseRestDurationSeconds(durationValue: unknown): number | null {
  if (typeof durationValue !== 'string') return null;
  const match = durationValue.trim().match(/^(\d+(?:\.\d+)?)s$/i);
  if (!match) return null;
  const parsed = Number(match[1]);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return Math.round(parsed);
}

export function formatRouteDurationMillis(
  durationMs: number | null | undefined,
  localizedText?: string | null,
): string {
  const cleanLocalized = typeof localizedText === 'string' ? localizedText.trim() : '';
  if (cleanLocalized) {
    return cleanLocalized;
  }
  if (typeof durationMs !== 'number' || !Number.isFinite(durationMs) || durationMs < 0) {
    return '—';
  }
  if (durationMs < 60000) {
    return '< 1 min';
  }
  const totalMinutes = Math.round(durationMs / 60000);
  if (totalMinutes < 60) {
    return `${totalMinutes} ${totalMinutes === 1 ? 'min' : 'mins'}`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (mins === 0) {
    return `${hours} ${hours === 1 ? 'hr' : 'hrs'}`;
  }
  return `${hours} ${hours === 1 ? 'hr' : 'hrs'} ${mins} ${mins === 1 ? 'min' : 'mins'}`;
}

export function isMapsQuotaError(err: unknown): boolean {
  if (!err) return false;
  if (typeof err === 'object') {
    const obj = err as { status?: unknown; statusCode?: unknown; code?: unknown; message?: unknown };
    if (obj.status === 429 || obj.statusCode === 429) return true;
    const codeStr = typeof obj.code === 'string' ? obj.code.toUpperCase() : '';
    if (
      codeStr.includes('RESOURCE_EXHAUSTED') ||
      codeStr.includes('OVER_QUERY_LIMIT') ||
      codeStr.includes('QUOTA')
    ) {
      return true;
    }
  }
  const msg = err instanceof Error ? err.message : String(err);
  const upper = msg.toUpperCase();
  return (
    upper.includes('RESOURCE_EXHAUSTED') ||
    upper.includes('OVER_QUERY_LIMIT') ||
    upper.includes('OVERQUOTAMAPERROR') ||
    upper.includes('QUOTAEXCEEDEDERROR') ||
    upper.includes('QUOTA') ||
    upper.includes('429')
  );
}

export function normalizeMapsRouteError(err: unknown): string {
  if (isMapsQuotaError(err)) {
    return 'Google Maps Routes API quota is currently exhausted. Please try again shortly or open directions directly in Google Maps.';
  }
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const lower = msg.toLowerCase();
  if (
    lower.includes('request_denied') ||
    lower.includes('permission_denied') ||
    lower.includes('api_key') ||
    lower.includes('not activated') ||
    lower.includes('routes api has not been used')
  ) {
    return 'Google Maps Routes API is not authorized for the configured API key. Verify Routes API is enabled on your key or open directions in Google Maps.';
  }
  if (lower.includes('zero_results') || lower.includes('not_found') || lower.includes('no route')) {
    return 'No drivable route was returned between your GPS location and this hub for the selected travel mode.';
  }
  return msg.trim() || 'Unable to compute Google Maps route distance right now.';
}

export function buildGoogleMapsDirectionsUrl(params: {
  origin: GeoPoint;
  destination: GeoPoint | string;
  travelMode?: HubTravelMode;
}): string {
  const modeOpt = getTravelModeOption(params.travelMode ?? 'DRIVING');
  const destStr =
    typeof params.destination === 'string'
      ? params.destination
      : `${params.destination.lat.toFixed(6)},${params.destination.lng.toFixed(6)}`;

  const search = new URLSearchParams({
    api: '1',
    origin: `${params.origin.lat.toFixed(6)},${params.origin.lng.toFixed(6)}`,
    destination: destStr,
    travelmode: modeOpt.mapsUrlMode,
  });

  return `https://www.google.com/maps/dir/?${search.toString()}`;
}
