/// <reference types="google.maps" />
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  APILoadingStatus,
  APIProvider,
  APIProviderContext,
  useApiLoadingStatus,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  AlertCircle,
  Clock,
  Crosshair,
  ExternalLink,
  Loader2,
  Navigation,
  Route as RouteIcon,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { GeoPoint, RentalLocation } from '../shared/types.ts';
import {
  HUB_TRAVEL_MODES,
  buildGoogleMapsDirectionsUrl,
  formatRouteDistanceMeters,
  formatRouteDurationMillis,
  isMapsQuotaError,
  isValidGeoPoint,
  normalizeMapsRouteError,
  resolveHubDestination,
  supportsTrafficAwareRouting,
  type ComputedHubRoute,
  type HubTravelMode,
} from '../shared/routeDistance.ts';

export interface HubRouteComputationState {
  summary: ComputedHubRoute | null;
  routeInstance: google.maps.routes.Route | null;
  loading: boolean;
  error: string | null;
}

interface RouteEffectProps {
  hub: RentalLocation;
  userCoords: GeoPoint;
  travelMode: HubTravelMode;
  onStateChange: (next: HubRouteComputationState) => void;
}

function SdkRouteComputationEffect({
  hub,
  userCoords,
  travelMode,
  onStateChange,
}: RouteEffectProps) {
  const routesLib = useMapsLibrary('routes');
  const apiStatus = useApiLoadingStatus();
  const onStateChangeRef = useRef(onStateChange);
  onStateChangeRef.current = onStateChange;

  const resolvedDest = useMemo(() => resolveHubDestination(hub), [hub]);
  const destLat = resolvedDest.coords?.lat ?? null;
  const destLng = resolvedDest.coords?.lng ?? null;

  useEffect(() => {
    if (apiStatus === APILoadingStatus.AUTH_FAILURE) {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      onStateChangeRef.current({
        summary: null,
        routeInstance: null,
        loading: false,
        error:
          'Google Maps Routes API authorization or quota failed. Open directions in Google Maps instead.',
      });
      return;
    }

    if (apiStatus === APILoadingStatus.FAILED) {
      onStateChangeRef.current({
        summary: null,
        routeInstance: null,
        loading: false,
        error: 'Unable to load Google Maps Routes library right now.',
      });
      return;
    }

    if (!routesLib) {
      onStateChangeRef.current({
        summary: null,
        routeInstance: null,
        loading: true,
        error: null,
      });
      return;
    }

    let cancelled = false;
    onStateChangeRef.current({
      summary: null,
      routeInstance: null,
      loading: true,
      error: null,
    });

    const destinationInput: google.maps.LatLngLiteral | string =
      destLat !== null && destLng !== null
        ? { lat: destLat, lng: destLng }
        : resolvedDest.addressLabel;

    const request: google.maps.routes.ComputeRoutesRequest = {
      origin: { lat: userCoords.lat, lng: userCoords.lng },
      destination: destinationInput,
      travelMode,
      ...(supportsTrafficAwareRouting(travelMode)
        ? { routingPreference: 'TRAFFIC_AWARE' as const }
        : {}),
      fields: [
        'distanceMeters',
        'durationMillis',
        'localizedValues',
        'path',
        'legs',
        'viewport',
        'warnings',
      ],
      language: 'en-IN',
      region: 'IN',
      internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
    };

    routesLib.Route.computeRoutes(request)
      .then((result) => {
        if (cancelled) return;
        const primaryRoute = result.routes?.[0];
        if (!primaryRoute || typeof primaryRoute.distanceMeters !== 'number') {
          onStateChangeRef.current({
            summary: null,
            routeInstance: null,
            loading: false,
            error: 'No drivable route was found between your GPS location and this pickup hub.',
          });
          return;
        }

        const durationMs =
          typeof primaryRoute.durationMillis === 'number' &&
          Number.isFinite(primaryRoute.durationMillis)
            ? primaryRoute.durationMillis
            : null;

        const summary: ComputedHubRoute = {
          hubId: hub.id,
          hubName: hub.name,
          origin: userCoords,
          destination: destLat !== null && destLng !== null ? { lat: destLat, lng: destLng } : null,
          travelMode,
          distanceMeters: primaryRoute.distanceMeters,
          durationMillis: durationMs,
          distanceText: formatRouteDistanceMeters(
            primaryRoute.distanceMeters,
            primaryRoute.localizedValues?.distance,
          ),
          durationText: formatRouteDurationMillis(
            durationMs,
            primaryRoute.localizedValues?.duration ??
              primaryRoute.localizedValues?.staticDuration,
          ),
          source: 'google_routes_sdk',
          warnings: Array.isArray(primaryRoute.warnings) ? primaryRoute.warnings : [],
          computedAt: new Date().toISOString(),
        };

        onStateChangeRef.current({
          summary,
          routeInstance: primaryRoute,
          loading: false,
          error: null,
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (isMapsQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        onStateChangeRef.current({
          summary: null,
          routeInstance: null,
          loading: false,
          error: normalizeMapsRouteError(err),
        });
      });

    return () => {
      cancelled = true;
    };
  }, [
    routesLib,
    apiStatus,
    hub.id,
    hub.name,
    userCoords.lat,
    userCoords.lng,
    destLat,
    destLng,
    resolvedDest.addressLabel,
    travelMode,
  ]);

  return null;
}

function RestRouteComputationEffect({
  hub,
  userCoords,
  travelMode,
  onStateChange,
}: RouteEffectProps) {
  const onStateChangeRef = useRef(onStateChange);
  onStateChangeRef.current = onStateChange;

  useEffect(() => {
    const controller = new AbortController();
    onStateChangeRef.current({
      summary: null,
      routeInstance: null,
      loading: true,
      error: null,
    });

    apiFetch<ComputedHubRoute>('/api/maps/route-distance', {
      method: 'POST',
      signal: controller.signal,
      body: JSON.stringify({
        originLat: userCoords.lat,
        originLng: userCoords.lng,
        locationId: hub.id,
        destLat: hub.lat ?? null,
        destLng: hub.lng ?? null,
        travelMode,
      }),
    })
      .then((summary) => {
        if (controller.signal.aborted) return;
        onStateChangeRef.current({
          summary,
          routeInstance: null,
          loading: false,
          error: null,
        });
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (isMapsQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        onStateChangeRef.current({
          summary: null,
          routeInstance: null,
          loading: false,
          error: normalizeMapsRouteError(err),
        });
      });

    return () => controller.abort();
  }, [hub.id, hub.lat, hub.lng, userCoords.lat, userCoords.lng, travelMode]);

  return null;
}

export interface HubGpsDistanceCardProps {
  hub: RentalLocation;
  userCoords?: GeoPoint | null;
  onUserCoordsDetected?: (coords: GeoPoint) => void;
  travelMode: HubTravelMode;
  onTravelModeChange: (mode: HubTravelMode) => void;
  routeState?: HubRouteComputationState;
  onRouteStateChange?: (state: HubRouteComputationState) => void;
  /** Set true when an outer sibling/ancestor is already running the computation effect. */
  disableInternalEffect?: boolean;
  className?: string;
}

function HubGpsDistanceCardBody({
  hub,
  userCoords = null,
  onUserCoordsDetected,
  travelMode,
  onTravelModeChange,
  externalState,
  onRouteStateChange,
  disableInternalEffect = false,
  className = '',
}: Omit<HubGpsDistanceCardProps, 'routeState'> & {
  externalState?: HubRouteComputationState;
}) {
  const apiProviderCtx = useContext(APIProviderContext);
  const [internalCoords, setInternalCoords] = useState<GeoPoint | null>(null);
  const [locatingGps, setLocatingGps] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [internalRouteState, setInternalRouteState] = useState<HubRouteComputationState>({
    summary: null,
    routeInstance: null,
    loading: false,
    error: null,
  });

  const effectiveCoords = isValidGeoPoint(userCoords) ? userCoords : internalCoords;
  const activeState = externalState ?? internalRouteState;

  const handleStateUpdate = useMemo(
    () => (next: HubRouteComputationState) => {
      setInternalRouteState(next);
      onRouteStateChange?.(next);
    },
    [onRouteStateChange],
  );

  const destinationInfo = useMemo(() => resolveHubDestination(hub), [hub]);
  const directionsUrl = useMemo(() => {
    if (!effectiveCoords) return null;
    return buildGoogleMapsDirectionsUrl({
      origin: effectiveCoords,
      destination: destinationInfo.coords ?? destinationInfo.addressLabel,
      travelMode,
    });
  }, [effectiveCoords, destinationInfo, travelMode]);

  const handleDetectGps = () => {
    setGpsError(null);
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGpsError('Geolocation is not supported by your browser.');
      return;
    }

    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const coords: GeoPoint = {
          lat: Number(position.coords.latitude.toFixed(5)),
          lng: Number(position.coords.longitude.toFixed(5)),
        };
        setLocatingGps(false);
        setInternalCoords(coords);
        onUserCoordsDetected?.(coords);
      },
      (err) => {
        setLocatingGps(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGpsError('Location permission denied. Allow browser location access to calculate route distance.');
        } else if (err.code === err.TIMEOUT) {
          setGpsError('GPS lookup timed out. Please try again.');
        } else {
          setGpsError('Unable to detect your current GPS location.');
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 60000,
      },
    );
  };

  return (
    <div
      data-testid="hub-gps-distance-card"
      className={`border border-slate-200 rounded-lg bg-slate-50/80 p-3 space-y-2.5 text-xs ${className}`.trim()}
    >
      {!disableInternalEffect && effectiveCoords && (
        apiProviderCtx ? (
          <SdkRouteComputationEffect
            hub={hub}
            userCoords={effectiveCoords}
            travelMode={travelMode}
            onStateChange={handleStateUpdate}
          />
        ) : (
          <RestRouteComputationEffect
            hub={hub}
            userCoords={effectiveCoords}
            travelMode={travelMode}
            onStateChange={handleStateUpdate}
          />
        )
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold text-slate-900">
          <RouteIcon className="w-3.5 h-3.5 text-blue-700 shrink-0" aria-hidden="true" />
          <span>Distance from Your GPS Location</span>
        </div>

        <button
          type="button"
          data-testid="btn-hub-route-gps"
          disabled={locatingGps}
          onClick={handleDetectGps}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold bg-white hover:bg-blue-50 text-blue-800 border border-blue-200 rounded-md cursor-pointer disabled:opacity-60 transition-colors"
        >
          {locatingGps ? (
            <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
          ) : (
            <Crosshair className="w-3 h-3" aria-hidden="true" />
          )}
          <span>
            {locatingGps
              ? 'Locating GPS...'
              : effectiveCoords
                ? 'Refresh GPS'
                : 'Calculate Distance'}
          </span>
        </button>
      </div>

      {gpsError && (
        <p role="alert" className="text-[11px] text-red-700 flex items-start gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{gpsError}</span>
        </p>
      )}

      {!effectiveCoords ? (
        <p className="text-[11px] text-slate-600">
          Share your current GPS location to calculate road distance and travel time to{' '}
          <strong className="font-semibold text-slate-900">{hub.name}</strong> using Google Maps.
        </p>
      ) : (
        <div className="space-y-2">
          <div
            role="group"
            aria-label="Travel mode for hub route distance"
            className="flex flex-wrap items-center gap-1.5"
          >
            {HUB_TRAVEL_MODES.map((opt) => {
              const active = travelMode === opt.mode;
              return (
                <button
                  key={opt.mode}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onTravelModeChange(opt.mode)}
                  className={`px-2 py-1 text-[11px] font-semibold rounded-md border transition-colors cursor-pointer ${
                    active
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-blue-400 hover:text-blue-700'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {activeState.loading ? (
            <div
              role="status"
              className="flex items-center gap-2 py-1.5 text-[11px] text-slate-600"
            >
              <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-700 shrink-0" aria-hidden="true" />
              <span>Calculating Google Maps route to {hub.name}...</span>
            </div>
          ) : activeState.summary ? (
            <div
              data-testid="hub-gps-route-result"
              className="bg-white border border-blue-200 rounded-md p-2.5 flex flex-wrap items-center justify-between gap-2"
            >
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1.5">
                  <Navigation className="w-3.5 h-3.5 text-blue-700 shrink-0" aria-hidden="true" />
                  <span
                    data-testid="hub-route-distance-value"
                    className="text-sm font-bold text-slate-900 tabular-nums"
                  >
                    {activeState.summary.distanceText}
                  </span>
                </div>
                <span className="text-slate-300" aria-hidden="true">
                  ·
                </span>
                <div className="flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
                  <span
                    data-testid="hub-route-duration-value"
                    className="text-xs font-semibold text-slate-700 tabular-nums"
                  >
                    {activeState.summary.durationText}
                  </span>
                </div>
              </div>

              {directionsUrl && (
                <a
                  href={directionsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:text-blue-900 underline"
                >
                  <span>Directions</span>
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              )}
            </div>
          ) : activeState.error ? (
            <div
              role="alert"
              data-testid="hub-gps-route-error"
              className="bg-amber-50 border border-amber-200 rounded-md p-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-900"
            >
              <div className="flex items-start gap-1.5 min-w-0 flex-1">
                <AlertCircle className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{activeState.error}</span>
              </div>
              {directionsUrl && (
                <a
                  href={directionsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-amber-950 underline shrink-0"
                >
                  <span>Open in Google Maps</span>
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              )}
            </div>
          ) : null}

          <p className="text-[10px] text-slate-500 tabular-nums">
            Origin GPS: {effectiveCoords.lat.toFixed(4)}, {effectiveCoords.lng.toFixed(4)} →{' '}
            {hub.name}
          </p>
        </div>
      )}
    </div>
  );
}

export function HubGpsDistanceCard(props: HubGpsDistanceCardProps) {
  const existingProvider = useContext(APIProviderContext);
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

  if (existingProvider || !apiKey) {
    return (
      <HubGpsDistanceCardBody
        hub={props.hub}
        userCoords={props.userCoords}
        onUserCoordsDetected={props.onUserCoordsDetected}
        travelMode={props.travelMode}
        onTravelModeChange={props.onTravelModeChange}
        externalState={props.routeState}
        onRouteStateChange={props.onRouteStateChange}
        disableInternalEffect={props.disableInternalEffect}
        className={props.className}
      />
    );
  }

  return (
    <APIProvider apiKey={apiKey} libraries={['marker', 'routes']} language="en" region="IN">
      <HubGpsDistanceCardBody
        hub={props.hub}
        userCoords={props.userCoords}
        onUserCoordsDetected={props.onUserCoordsDetected}
        travelMode={props.travelMode}
        onTravelModeChange={props.onTravelModeChange}
        externalState={props.routeState}
        onRouteStateChange={props.onRouteStateChange}
        disableInternalEffect={props.disableInternalEffect}
        className={props.className}
      />
    </APIProvider>
  );
}
