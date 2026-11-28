import type { GeoPoint, NearbyVehicleItem, RentalLocation, Vehicle } from './types.ts';

export const CITY_COORDINATE_PRESETS: Array<{
  key: string;
  label: string;
  city: string;
  coords: GeoPoint;
}> = [
  { key: 'bengaluru', label: 'Bengaluru (Indiranagar)', city: 'Bengaluru', coords: { lat: 12.9784, lng: 77.6408 } },
  { key: 'mumbai', label: 'Mumbai (BKC)', city: 'Mumbai', coords: { lat: 19.0653, lng: 72.8685 } },
  { key: 'pune', label: 'Pune (Koregaon Park)', city: 'Pune', coords: { lat: 18.5362, lng: 73.8939 } },
  { key: 'hyderabad', label: 'Hyderabad (Jubilee Hills)', city: 'Hyderabad', coords: { lat: 17.4326, lng: 78.4071 } },
];

const EXTRA_CITY_COORDS: Record<string, GeoPoint> = {
  bengaluru: { lat: 12.9784, lng: 77.6408 },
  bangalore: { lat: 12.9784, lng: 77.6408 },
  mumbai: { lat: 19.0653, lng: 72.8685 },
  pune: { lat: 18.5362, lng: 73.8939 },
  hyderabad: { lat: 17.4326, lng: 78.4071 },
  chennai: { lat: 13.0418, lng: 80.2341 },
  kochi: { lat: 9.9674, lng: 76.2901 },
  delhi: { lat: 28.6139, lng: 77.209 },
  'new delhi': { lat: 28.6139, lng: 77.209 },
  gurugram: { lat: 28.4595, lng: 77.0266 },
  noida: { lat: 28.5355, lng: 77.391 },
  jaipur: { lat: 26.9124, lng: 75.7873 },
  ahmedabad: { lat: 23.0225, lng: 72.5714 },
  kolkata: { lat: 22.5726, lng: 88.3639 },
  goa: { lat: 15.4909, lng: 73.8278 },
  panaji: { lat: 15.4909, lng: 73.8278 },
  chandigarh: { lat: 30.7333, lng: 76.7794 },
  mysuru: { lat: 12.2958, lng: 76.6394 },
};

const SEEDED_HUB_COORDS: Record<string, GeoPoint> = {
  'loc-blr-ind': { lat: 12.9784, lng: 77.6408 },
  'loc-mum-bkc': { lat: 19.0653, lng: 72.8685 },
  'loc-pun-kp': { lat: 18.5362, lng: 73.8939 },
  'loc-hyd-jh': { lat: 17.4326, lng: 78.4071 },
};

export const DEFAULT_USER_COORDS: GeoPoint = CITY_COORDINATE_PRESETS[0].coords;

export function inferHubCoordinates(
  hubId: string,
  city: string,
  explicitLat?: number | null,
  explicitLng?: number | null,
): GeoPoint | null {
  if (
    typeof explicitLat === 'number' &&
    typeof explicitLng === 'number' &&
    Number.isFinite(explicitLat) &&
    Number.isFinite(explicitLng) &&
    explicitLat >= -90 &&
    explicitLat <= 90 &&
    explicitLng >= -180 &&
    explicitLng <= 180
  ) {
    return { lat: explicitLat, lng: explicitLng };
  }
  if (SEEDED_HUB_COORDS[hubId]) {
    return SEEDED_HUB_COORDS[hubId];
  }
  const normalizedCity = city.trim().toLowerCase();
  if (EXTRA_CITY_COORDS[normalizedCity]) {
    return EXTRA_CITY_COORDS[normalizedCity];
  }
  for (const [key, coords] of Object.entries(EXTRA_CITY_COORDS)) {
    if (normalizedCity.includes(key)) {
      return coords;
    }
  }
  return null;
}

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Great-circle Haversine distance in kilometers rounded to 1 decimal place.
 */
export function haversineDistanceKm(a: GeoPoint, b: GeoPoint): number {
  const EARTH_RADIUS_KM = 6371;
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
  return Math.round(EARTH_RADIUS_KM * c * 10) / 10;
}

export function formatDistanceKm(km: number): string {
  if (!Number.isFinite(km) || km < 0) return '—';
  if (km < 1) {
    return `${Math.max(50, Math.round(km * 1000))} m`;
  }
  if (km < 100) {
    return `${km.toFixed(1)} km`;
  }
  return `${Math.round(km)} km`;
}

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Computes a deterministic simulated micro-position around a pickup hub (~0.35 km – 1.75 km)
 * so multiple ready vehicles at the same hub fan out clearly on the map and gently refresh
 * during live telemetry updates.
 */
export function computeVehicleLivePosition(
  vehicleId: string,
  hubCoords: GeoPoint,
  tick = 0,
): { coords: GeoPoint; headingDeg: number } {
  const seed = hashString(vehicleId);
  const numMatch = vehicleId.match(/(\d+)$/);
  const indexOffset = numMatch ? Number(numMatch[1]) * 73 : seed % 360;
  const baseAngle = (((indexOffset + (seed % 47)) % 360) * Math.PI) / 180;
  const orbitStep = ((tick % 12) * Math.PI) / 24;
  const angle = baseAngle + orbitStep * (seed % 2 === 0 ? 0.35 : -0.35);
  const radiusKm = 0.75 + ((seed % 11) * 0.24); // 0.75 km .. 3.15 km around hub

  const dLat = (radiusKm / 111.32) * Math.cos(angle);
  const cosLat = Math.max(0.2, Math.cos(toRadians(hubCoords.lat)));
  const dLng = (radiusKm / (111.32 * cosLat)) * Math.sin(angle);

  const headingDeg = Math.round(((angle * 180) / Math.PI + 360) % 360);
  return {
    coords: {
      lat: Number((hubCoords.lat + dLat).toFixed(5)),
      lng: Number((hubCoords.lng + dLng).toFixed(5)),
    },
    headingDeg,
  };
}

export function resolveNearbyVehicles(params: {
  vehicles: Vehicle[];
  locations: RentalLocation[];
  userCoords: GeoPoint;
  radiusKm: number | null;
  tick?: number;
  includeUnavailable?: boolean;
}): {
  nearbyVehicles: NearbyVehicleItem[];
  totalAvailableFleet: number;
  resolvedHubs: Array<RentalLocation & GeoPoint>;
} {
  const tick = params.tick ?? 0;
  const hubMap = new Map<string, RentalLocation & GeoPoint>();
  const resolvedHubs: Array<RentalLocation & GeoPoint> = [];

  for (const loc of params.locations) {
    if (!loc.isActive) continue;
    const coords = inferHubCoordinates(loc.id, loc.city, loc.lat, loc.lng);
    if (!coords) continue;
    const enriched: RentalLocation & GeoPoint = {
      ...loc,
      lat: coords.lat,
      lng: coords.lng,
    };
    hubMap.set(loc.id, enriched);
    resolvedHubs.push(enriched);
  }

  const candidateVehicles = params.includeUnavailable
    ? params.vehicles.filter((v) => v.status !== 'Inactive')
    : params.vehicles.filter((v) => v.status === 'Available');

  const items: NearbyVehicleItem[] = [];

  for (const vehicle of candidateVehicles) {
    const candidateHubIds =
      vehicle.supportedLocationIds && vehicle.supportedLocationIds.length > 0
        ? vehicle.supportedLocationIds
        : [vehicle.locationId];

    const candidateHubs = candidateHubIds
      .map((id) => hubMap.get(id))
      .filter((h): h is RentalLocation & GeoPoint => Boolean(h));

    if (candidateHubs.length === 0) continue;

    // Pick closest active supported hub to user's coordinates
    let bestHub = candidateHubs[0];
    let bestHubDistance = haversineDistanceKm(params.userCoords, bestHub);
    for (let i = 1; i < candidateHubs.length; i += 1) {
      const d = haversineDistanceKm(params.userCoords, candidateHubs[i]);
      if (d < bestHubDistance) {
        bestHub = candidateHubs[i];
        bestHubDistance = d;
      }
    }

    const live = computeVehicleLivePosition(vehicle.id, bestHub, tick);
    const distanceKm = haversineDistanceKm(params.userCoords, live.coords);
    const etaMinutes = Math.max(4, Math.round((distanceKm / 28) * 60));

    if (params.radiusKm === null || distanceKm <= params.radiusKm) {
      items.push({
        vehicle,
        hub: bestHub,
        liveCoords: live.coords,
        distanceKm,
        hubDistanceKm: bestHubDistance,
        headingDeg: live.headingDeg,
        etaMinutes,
      });
    }
  }

  items.sort(
    (a, b) =>
      a.distanceKm - b.distanceKm ||
      a.vehicle.pricePerDay - b.vehicle.pricePerDay ||
      a.vehicle.name.localeCompare(b.vehicle.name),
  );

  return {
    nearbyVehicles: items,
    totalAvailableFleet: params.vehicles.filter((v) => v.status === 'Available').length,
    resolvedHubs,
  };
}
