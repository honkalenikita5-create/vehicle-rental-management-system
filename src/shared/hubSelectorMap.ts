import type { GeoPoint, RentalLocation } from './types.ts';
import { filterMappableHubs } from './hubMap.ts';

export const INDIA_HUB_SELECTOR_CENTER: GeoPoint = {
  lat: 22.5937,
  lng: 78.9629,
};

export const INDIA_HUB_SELECTOR_ZOOM = 4.6;

export interface HubSelectorMarker {
  hub: RentalLocation;
  position: GeoPoint;
  isSelected: boolean;
  zIndex: number;
}

export interface HubSelectorBoundsLiteral {
  north: number;
  south: number;
  east: number;
  west: number;
}

export type HubSelectorViewport =
  | { mode: 'default'; center: GeoPoint; zoom: number }
  | { mode: 'single'; center: GeoPoint; zoom: number }
  | { mode: 'bounds'; bounds: HubSelectorBoundsLiteral; padding: number };

export function buildHubSelectorMarkers(
  hubs: RentalLocation[],
  selectedHubId: string | null = null,
): HubSelectorMarker[] {
  const mappable = filterMappableHubs(hubs);
  return mappable.map((hub, index) => {
    const isSelected = Boolean(selectedHubId && hub.id === selectedHubId);
    return {
      hub,
      position: { lat: hub.lat, lng: hub.lng },
      isSelected,
      zIndex: isSelected ? 1000 : 10 + index,
    };
  });
}

export function computeHubSelectorViewport(
  markers: HubSelectorMarker[],
  selectedHubId: string | null = null,
): HubSelectorViewport {
  if (markers.length === 0) {
    return {
      mode: 'default',
      center: INDIA_HUB_SELECTOR_CENTER,
      zoom: INDIA_HUB_SELECTOR_ZOOM,
    };
  }

  if (markers.length === 1) {
    return {
      mode: 'single',
      center: markers[0].position,
      zoom: 12,
    };
  }

  if (selectedHubId) {
    const selected = markers.find((m) => m.hub.id === selectedHubId);
    if (selected) {
      return {
        mode: 'single',
        center: selected.position,
        zoom: 12,
      };
    }
  }

  let north = -Infinity;
  let south = Infinity;
  let east = -Infinity;
  let west = Infinity;

  for (const marker of markers) {
    if (marker.position.lat > north) north = marker.position.lat;
    if (marker.position.lat < south) south = marker.position.lat;
    if (marker.position.lng > east) east = marker.position.lng;
    if (marker.position.lng < west) west = marker.position.lng;
  }

  if (north === south && east === west) {
    return {
      mode: 'single',
      center: markers[0].position,
      zoom: 13,
    };
  }

  return {
    mode: 'bounds',
    bounds: { north, south, east, west },
    padding: 20,
  };
}

export function describeHubMapEmptyNotice(params: {
  state: string;
  city: string;
  loading: boolean;
  mappableCount: number;
  totalCount: number;
}): string | null {
  if (params.loading || params.mappableCount > 0) {
    return null;
  }
  if (params.totalCount > 0) {
    return `${params.totalCount} active ${params.totalCount === 1 ? 'hub' : 'hubs'} found, but coordinates are not configured for map display.`;
  }
  if (params.city && params.city !== 'all') {
    return `No active pickup hubs available in ${params.city}.`;
  }
  if (params.state && params.state !== 'all') {
    return `No active pickup hubs available in ${params.state}.`;
  }
  return 'No active pickup hubs match your current selection.';
}
