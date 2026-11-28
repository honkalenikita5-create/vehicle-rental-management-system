import type { GeoPoint, RentalLocation, Vehicle } from './types.ts';
import { computeVehicleLivePosition, inferHubCoordinates } from './vicinity.ts';

export interface VehicleMapMarker {
  vehicle: Vehicle;
  hub: RentalLocation & GeoPoint;
  position: GeoPoint;
  zIndex: number;
}

export interface MapBoundsLiteral {
  north: number;
  south: number;
  east: number;
  west: number;
}

export const DEFAULT_INDIA_MAP_CENTER: GeoPoint = { lat: 17.45, lng: 76.2 };
export const DEFAULT_INDIA_MAP_ZOOM = 5;

function resolveTargetHub(
  vehicle: Vehicle,
  hubLookup: Record<string, RentalLocation & GeoPoint>,
  selectedLocationId?: string,
): (RentalLocation & GeoPoint) | null {
  if (selectedLocationId && selectedLocationId !== 'all') {
    const directSelected = hubLookup[selectedLocationId];
    if (directSelected) {
      const supportedIds =
        vehicle.supportedLocationIds && vehicle.supportedLocationIds.length > 0
          ? vehicle.supportedLocationIds
          : [vehicle.locationId];
      if (supportedIds.includes(selectedLocationId)) {
        return directSelected;
      }
    }
  }

  if (hubLookup[vehicle.locationId]) {
    return hubLookup[vehicle.locationId];
  }

  if (vehicle.supportedLocations && vehicle.supportedLocations.length > 0) {
    for (const loc of vehicle.supportedLocations) {
      if (hubLookup[loc.id]) {
        return hubLookup[loc.id];
      }
      const inferred = inferHubCoordinates(loc.id, loc.city, loc.lat, loc.lng);
      if (inferred) {
        return { ...loc, lat: inferred.lat, lng: inferred.lng };
      }
    }
  }

  if (vehicle.locationCity) {
    const fallbackCoords = inferHubCoordinates(vehicle.locationId, vehicle.locationCity);
    if (fallbackCoords) {
      return {
        id: vehicle.locationId,
        name: vehicle.locationName ?? `${vehicle.locationCity} Hub`,
        city: vehicle.locationCity,
        address: vehicle.locationCity,
        hours: '06:00 AM – 11:00 PM',
        phone: '',
        isActive: true,
        lat: fallbackCoords.lat,
        lng: fallbackCoords.lng,
      };
    }
  }

  return null;
}

/**
 * Builds deterministic map markers strictly for available vehicles (`status === 'Available'`),
 * anchored to their active pickup hub (respecting any selected hub filter) with slight
 * deterministic fan-out so co-located fleet units remain individually selectable.
 */
export function buildAvailableVehicleMarkers(params: {
  vehicles: Vehicle[];
  locations: RentalLocation[];
  selectedLocationId?: string;
}): VehicleMapMarker[] {
  const hubLookup: Record<string, RentalLocation & GeoPoint> = {};

  for (const loc of params.locations) {
    if (!loc.isActive) continue;
    const coords = inferHubCoordinates(loc.id, loc.city, loc.lat, loc.lng);
    if (!coords) continue;
    hubLookup[loc.id] = {
      ...loc,
      lat: coords.lat,
      lng: coords.lng,
    };
  }

  const rawMarkers: Array<Omit<VehicleMapMarker, 'zIndex'>> = [];

  for (const vehicle of params.vehicles) {
    if (vehicle.status !== 'Available') continue;
    const hub = resolveTargetHub(vehicle, hubLookup, params.selectedLocationId);
    if (!hub) continue;
    const live = computeVehicleLivePosition(vehicle.id, { lat: hub.lat, lng: hub.lng }, 0);
    rawMarkers.push({
      vehicle,
      hub,
      position: live.coords,
    });
  }

  // Sort northernmost first so southern markers render in front with higher zIndex
  rawMarkers.sort((a, b) => b.position.lat - a.position.lat || a.vehicle.id.localeCompare(b.vehicle.id));

  return rawMarkers.map((item, idx) => ({
    ...item,
    zIndex: idx + 1,
  }));
}

export function computeMapBoundsLiteral(markers: VehicleMapMarker[]): MapBoundsLiteral | null {
  if (markers.length === 0) return null;

  let north = -90;
  let south = 90;
  let east = -180;
  let west = 180;

  for (const m of markers) {
    if (m.position.lat > north) north = m.position.lat;
    if (m.position.lat < south) south = m.position.lat;
    if (m.position.lng > east) east = m.position.lng;
    if (m.position.lng < west) west = m.position.lng;
  }

  return { north, south, east, west };
}
