import { db, mapLocationRow } from './db.ts';
import type { GeoPoint, RentalLocation } from '../src/shared/types.ts';
import {
  formatRouteDistanceMeters,
  formatRouteDurationMillis,
  getTravelModeOption,
  isValidGeoPoint,
  normalizeHubTravelMode,
  parseRestDurationSeconds,
  resolveHubDestination,
  supportsTrafficAwareRouting,
  type ComputedHubRoute,
  type HubTravelMode,
} from '../src/shared/routeDistance.ts';

export interface RouteDistanceRequestInput {
  originLat: number;
  originLng: number;
  locationId?: string;
  destLat?: number | null;
  destLng?: number | null;
  travelMode?: unknown;
}

export class MapsRouteDistanceError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode: number, code: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export async function computeHubRouteDistance(
  input: RouteDistanceRequestInput,
): Promise<ComputedHubRoute> {
  const origin: GeoPoint = {
    lat: Number(input.originLat),
    lng: Number(input.originLng),
  };

  if (!isValidGeoPoint(origin)) {
    throw new MapsRouteDistanceError(
      'Valid origin GPS coordinates (originLat, originLng) are required.',
      400,
      'INVALID_ORIGIN',
    );
  }

  let hub: RentalLocation | null = null;
  if (input.locationId && input.locationId.trim() && input.locationId !== 'all') {
    const row = db
      .prepare(
        `SELECT * FROM rental_locations
         WHERE id = ? AND is_active = 1 AND COALESCE(is_archived, 0) = 0`,
      )
      .get(input.locationId.trim()) as Record<string, unknown> | undefined;

    if (!row) {
      throw new MapsRouteDistanceError(
        'Selected pickup hub was not found or is currently inactive.',
        404,
        'HUB_NOT_FOUND',
      );
    }
    hub = mapLocationRow(row);
  }

  let destinationPoint: GeoPoint | null = null;
  let destinationName = 'Selected Pickup Hub';
  let destinationId = input.locationId ?? 'custom';
  let destinationAddress = '';

  if (hub) {
    const resolved = resolveHubDestination(hub);
    destinationPoint = resolved.coords;
    destinationName = hub.name;
    destinationId = hub.id;
    destinationAddress = resolved.addressLabel;
  } else if (isValidGeoPoint({ lat: input.destLat, lng: input.destLng })) {
    destinationPoint = { lat: Number(input.destLat), lng: Number(input.destLng) };
  }

  if (!destinationPoint && !destinationAddress) {
    throw new MapsRouteDistanceError(
      'Destination hub or coordinates are required.',
      400,
      'INVALID_DESTINATION',
    );
  }

  const travelMode: HubTravelMode = normalizeHubTravelMode(input.travelMode);
  const modeOption = getTravelModeOption(travelMode);

  const apiKey =
    process.env.GOOGLE_MAPS_API_KEY?.trim() ||
    process.env.VITE_GOOGLE_MAPS_API_KEY?.trim() ||
    '';

  if (!apiKey) {
    throw new MapsRouteDistanceError(
      'Google Maps Routes API key is not configured on the server.',
      503,
      'MISSING_API_KEY',
    );
  }

  const requestBody: Record<string, unknown> = {
    origin: {
      location: {
        latLng: {
          latitude: origin.lat,
          longitude: origin.lng,
        },
      },
    },
    destination: destinationPoint
      ? {
          location: {
            latLng: {
              latitude: destinationPoint.lat,
              longitude: destinationPoint.lng,
            },
          },
        }
      : {
          address: destinationAddress,
        },
    travelMode: modeOption.restMode,
    languageCode: 'en-IN',
    units: 'METRIC',
  };

  if (supportsTrafficAwareRouting(travelMode)) {
    requestBody.routingPreference = 'TRAFFIC_AWARE';
  }

  let response: Response;
  try {
    response = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask':
          'routes.distanceMeters,routes.duration,routes.localizedValues,routes.warnings',
        'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
      },
      body: JSON.stringify(requestBody),
    });
  } catch (err) {
    throw new MapsRouteDistanceError(
      err instanceof Error ? err.message : 'Unable to reach Google Maps Routes API.',
      502,
      'ROUTES_NETWORK_ERROR',
    );
  }

  const rawText = await response.text();
  let parsed: {
    routes?: Array<{
      distanceMeters?: number;
      duration?: string;
      localizedValues?: {
        distance?: { text?: string };
        duration?: { text?: string };
        staticDuration?: { text?: string };
      };
      warnings?: string[];
    }>;
    error?: { code?: number; status?: string; message?: string };
  } = {};

  try {
    parsed = JSON.parse(rawText) as typeof parsed;
  } catch {
    parsed = {};
  }

  if (!response.ok) {
    const status = String(parsed.error?.status ?? '').toUpperCase();
    const message = parsed.error?.message || `Google Routes API returned status ${response.status}.`;
    if (
      response.status === 429 ||
      status.includes('RESOURCE_EXHAUSTED') ||
      status.includes('OVER_QUERY_LIMIT') ||
      message.toLowerCase().includes('quota')
    ) {
      throw new MapsRouteDistanceError(
        'Google Maps Routes API quota exceeded right now. Try again shortly.',
        429,
        'ROUTES_QUOTA_EXCEEDED',
      );
    }
    if (response.status === 403 || status.includes('PERMISSION_DENIED')) {
      throw new MapsRouteDistanceError(
        'Google Maps Routes API request was denied for the configured key.',
        403,
        'ROUTES_PERMISSION_DENIED',
      );
    }
    throw new MapsRouteDistanceError(message, 502, 'ROUTES_UPSTREAM_ERROR');
  }

  const primaryRoute = parsed.routes?.[0];
  if (!primaryRoute || typeof primaryRoute.distanceMeters !== 'number') {
    throw new MapsRouteDistanceError(
      'No drivable route was found between your GPS location and this hub.',
      404,
      'NO_ROUTE_FOUND',
    );
  }

  const durationSeconds = parseRestDurationSeconds(primaryRoute.duration);
  const durationMillis = durationSeconds !== null ? durationSeconds * 1000 : null;

  return {
    hubId: destinationId,
    hubName: destinationName,
    origin,
    destination: destinationPoint,
    travelMode,
    distanceMeters: primaryRoute.distanceMeters,
    durationMillis,
    distanceText: formatRouteDistanceMeters(
      primaryRoute.distanceMeters,
      primaryRoute.localizedValues?.distance?.text,
    ),
    durationText: formatRouteDurationMillis(
      durationMillis,
      primaryRoute.localizedValues?.duration?.text ??
        primaryRoute.localizedValues?.staticDuration?.text,
    ),
    source: 'google_routes_rest',
    warnings: Array.isArray(primaryRoute.warnings) ? primaryRoute.warnings : [],
    computedAt: new Date().toISOString(),
  };
}
