/// <reference types="google.maps" />
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  APILoadingStatus,
  APIProvider,
  APIProviderContext,
  AdvancedMarker,
  CollisionBehavior,
  InfoWindow,
  Map as GoogleMap,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
} from '@vis.gl/react-google-maps';
import { AlertCircle, CheckCircle2, Clock, MapPin, Maximize2, Navigation } from 'lucide-react';
import { computeHubOperationalStatus } from '../shared/hubHours.ts';
import {
  INDIA_HUB_SELECTOR_CENTER,
  INDIA_HUB_SELECTOR_ZOOM,
  buildHubSelectorMarkers,
  computeHubSelectorViewport,
  describeHubMapEmptyNotice,
  type HubSelectorMarker,
} from '../shared/hubSelectorMap.ts';
import { isValidGeoPoint, type ComputedHubRoute } from '../shared/routeDistance.ts';
import type { GeoPoint, RentalLocation } from '../shared/types.ts';
import { formatDistanceKm } from '../shared/vicinity.ts';

export interface HubSelectorMapProps {
  hubs: RentalLocation[];
  selectedHubId: string | null;
  selectedState: string;
  selectedCity: string;
  userCoords?: GeoPoint | null;
  activeRoute?: google.maps.routes.Route | null;
  routeSummary?: ComputedHubRoute | null;
  loading?: boolean;
  onSelectHub: (hub: RentalLocation) => void;
  heightClassName?: string;
}

interface HubPinProps {
  item: HubSelectorMarker;
  isInspected: boolean;
  onInspect: (
    hub: RentalLocation,
    marker: google.maps.marker.AdvancedMarkerElement | null,
  ) => void;
  onRegisterMarker: (
    hubId: string,
    marker: google.maps.marker.AdvancedMarkerElement | null,
  ) => void;
}

function HubMarkerPin({ item, isInspected, onInspect, onRegisterMarker }: HubPinProps) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  useEffect(() => {
    onRegisterMarker(item.hub.id, marker);
    return () => {
      onRegisterMarker(item.hub.id, null);
    };
  }, [item.hub.id, marker, onRegisterMarker]);

  const active = item.isSelected || isInspected;
  const readyCount = item.hub.availableVehicleCount ?? item.hub.vehicleCount ?? 0;

  return (
    <AdvancedMarker
      ref={markerRef}
      position={item.position}
      zIndex={isInspected ? 1001 : item.zIndex}
      title={`${item.hub.name} (${item.hub.city})`}
      collisionBehavior={CollisionBehavior.OPTIONAL_AND_HIDES_LOWER_PRIORITY}
      onClick={() => onInspect(item.hub, marker)}
    >
      <div
        className={`flex flex-col items-center transition-transform duration-150 cursor-pointer ${
          active ? 'scale-110' : 'scale-100 hover:scale-105'
        }`}
      >
        <div
          className={`flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-bold shadow-md whitespace-nowrap ${
            item.isSelected
              ? 'bg-slate-900 text-white border-slate-900'
              : isInspected
                ? 'bg-blue-800 text-white border-blue-800'
                : 'bg-blue-700 text-white border-white'
          }`}
        >
          <MapPin className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span>{item.hub.city}</span>
          <span className="opacity-85 font-semibold tabular-nums">({readyCount})</span>
        </div>
        <div
          className={`w-2 h-2 -mt-1 rotate-45 border-r border-b ${
            item.isSelected
              ? 'bg-slate-900 border-slate-900'
              : isInspected
                ? 'bg-blue-800 border-blue-800'
                : 'bg-blue-700 border-white'
          }`}
          aria-hidden="true"
        />
      </div>
    </AdvancedMarker>
  );
}

function HubRoutePolylineLayer({ activeRoute }: { activeRoute: google.maps.routes.Route | null }) {
  const map = useMap();

  useEffect(() => {
    if (!map || !activeRoute) return;

    let polylines: google.maps.Polyline[] = [];
    try {
      polylines = activeRoute.createPolylines({
        polylineOptions: {
          strokeColor: '#1d4ed8',
          strokeOpacity: 0.9,
          strokeWeight: 5,
          map,
        },
      });
      for (const line of polylines) {
        line.setMap(map);
      }
    } catch {
      polylines = [];
    }

    return () => {
      for (const line of polylines) {
        line.setMap(null);
      }
    };
  }, [map, activeRoute]);

  return null;
}

function HubMapViewportSync({
  markers,
  selectedHubId,
  userCoords,
  activeRoute,
  fitTrigger,
}: {
  markers: HubSelectorMarker[];
  selectedHubId: string | null;
  userCoords?: GeoPoint | null;
  activeRoute?: google.maps.routes.Route | null;
  fitTrigger: number;
}) {
  const map = useMap();
  const hasValidUser = isValidGeoPoint(userCoords);

  const viewportKey = useMemo(
    () =>
      `${selectedHubId ?? 'all'}::${hasValidUser ? `${userCoords!.lat.toFixed(4)},${userCoords!.lng.toFixed(4)}` : 'nogps'}::${activeRoute ? 'route' : 'noroute'}::${fitTrigger}::${markers
        .map((m) => `${m.hub.id}:${m.position.lat.toFixed(4)},${m.position.lng.toFixed(4)}`)
        .join('|')}`,
    [markers, selectedHubId, hasValidUser, userCoords, activeRoute, fitTrigger],
  );

  useEffect(() => {
    if (!map) return;

    if (activeRoute?.viewport) {
      map.fitBounds(activeRoute.viewport, 44);
      return;
    }

    const selectedMarker = selectedHubId
      ? markers.find((m) => m.hub.id === selectedHubId) ?? null
      : null;

    if (hasValidUser && selectedMarker) {
      const north = Math.max(userCoords!.lat, selectedMarker.position.lat);
      const south = Math.min(userCoords!.lat, selectedMarker.position.lat);
      const east = Math.max(userCoords!.lng, selectedMarker.position.lng);
      const west = Math.min(userCoords!.lng, selectedMarker.position.lng);
      if (north !== south || east !== west) {
        map.fitBounds({ north, south, east, west }, 52);
        return;
      }
    }

    const target = computeHubSelectorViewport(markers, selectedHubId);
    if (target.mode === 'default' || target.mode === 'single') {
      map.panTo(target.center);
      map.setZoom(target.zoom);
      return;
    }

    map.fitBounds(target.bounds, target.padding);
  }, [map, viewportKey, markers, selectedHubId, hasValidUser, userCoords, activeRoute]);

  return null;
}

function HubSelectorMapCanvas({
  hubs,
  selectedHubId,
  selectedState,
  selectedCity,
  userCoords = null,
  activeRoute = null,
  routeSummary = null,
  loading = false,
  onSelectHub,
  heightClassName = 'h-[280px] sm:h-[310px]',
}: HubSelectorMapProps) {
  const status = useApiLoadingStatus();
  const map = useMap();

  const markers = useMemo(
    () => buildHubSelectorMarkers(hubs, selectedHubId),
    [hubs, selectedHubId],
  );

  const hasValidUser = isValidGeoPoint(userCoords);

  const [inspectedHubId, setInspectedHubId] = useState<string | null>(null);
  const [inspectedMarkerEl, setInspectedMarkerEl] =
    useState<google.maps.marker.AdvancedMarkerElement | null>(null);
  const [fitTrigger, setFitTrigger] = useState(0);

  const markerRegistryRef = useRef<
    Record<string, google.maps.marker.AdvancedMarkerElement | null>
  >({});

  const registerMarker = useCallback(
    (hubId: string, marker: google.maps.marker.AdvancedMarkerElement | null) => {
      markerRegistryRef.current[hubId] = marker;
    },
    [],
  );

  useEffect(() => {
    if (inspectedHubId && !markers.some((m) => m.hub.id === inspectedHubId)) {
      setInspectedHubId(null);
      setInspectedMarkerEl(null);
    }
  }, [markers, inspectedHubId]);

  useEffect(() => {
    if (status === APILoadingStatus.AUTH_FAILURE) {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    }
  }, [status]);

  const inspectedItem = useMemo(
    () => markers.find((m) => m.hub.id === inspectedHubId) ?? null,
    [markers, inspectedHubId],
  );

  const handleInspectHub = useCallback(
    (
      hub: RentalLocation,
      explicitMarker?: google.maps.marker.AdvancedMarkerElement | null,
    ) => {
      const resolvedMarker = explicitMarker ?? markerRegistryRef.current[hub.id] ?? null;
      setInspectedHubId(hub.id);
      setInspectedMarkerEl(resolvedMarker);
      if (map && typeof hub.lat === 'number' && typeof hub.lng === 'number') {
        map.panTo({ lat: hub.lat, lng: hub.lng });
      }
    },
    [map],
  );

  const emptyNotice = useMemo(
    () =>
      describeHubMapEmptyNotice({
        state: selectedState,
        city: selectedCity,
        loading,
        mappableCount: markers.length,
        totalCount: hubs.length,
      }),
    [selectedState, selectedCity, loading, markers.length, hubs.length],
  );

  const scopeLabel =
    selectedCity !== 'all'
      ? `${selectedCity}${selectedState !== 'all' ? `, ${selectedState}` : ''}`
      : selectedState !== 'all'
        ? selectedState
        : 'All Active Indian Hubs';

  if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) {
    return (
      <div
        data-testid="hub-selector-map-error"
        role="status"
        className="px-3 py-2.5 bg-amber-50/70 border border-amber-200 rounded-lg flex items-center gap-2 text-xs text-amber-900"
      >
        <AlertCircle className="w-4 h-4 shrink-0 text-amber-700" aria-hidden="true" />
        <span>
          Unable to load interactive Google Map right now. You can continue selecting pickup hubs
          from the dropdowns above.
        </span>
      </div>
    );
  }

  return (
    <div
      data-testid="hub-selector-map"
      data-markers-count={markers.length}
      className="border border-slate-200 rounded-lg overflow-hidden bg-white"
    >
      <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <MapPin className="w-3.5 h-3.5 text-blue-700 shrink-0" aria-hidden="true" />
          <span className="font-semibold text-slate-900 truncate">
            Hub Map · {scopeLabel}
          </span>
          <span
            data-testid="hub-selector-map-count"
            className="px-1.5 py-0.5 text-[11px] font-semibold bg-blue-50 text-blue-800 border border-blue-200 rounded tabular-nums shrink-0"
          >
            {markers.length} {markers.length === 1 ? 'hub' : 'hubs'}
          </span>
          {routeSummary && selectedHubId === routeSummary.hubId && (
            <span
              data-testid="hub-map-route-badge"
              className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 rounded tabular-nums shrink-0"
            >
              <Navigation className="w-3 h-3 text-emerald-700" aria-hidden="true" />
              <span>
                {routeSummary.distanceText} · {routeSummary.durationText}
              </span>
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setFitTrigger((t) => t + 1)}
          disabled={markers.length === 0}
          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
        >
          <Maximize2 className="w-3 h-3" aria-hidden="true" />
          <span>Fit Hubs</span>
        </button>
      </div>

      <div
        role="region"
        aria-label={`Google Map of available pickup hubs in ${scopeLabel}`}
        className={`relative w-full ${heightClassName} bg-slate-100`}
      >
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={INDIA_HUB_SELECTOR_CENTER}
          defaultZoom={INDIA_HUB_SELECTOR_ZOOM}
          gestureHandling="greedy"
          mapTypeControl={false}
          streetViewControl={false}
          fullscreenControl={false}
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          onClick={() => {
            setInspectedHubId(null);
            setInspectedMarkerEl(null);
          }}
          style={{ width: '100%', height: '100%' }}
        >
          <HubMapViewportSync
            markers={markers}
            selectedHubId={selectedHubId}
            userCoords={userCoords}
            activeRoute={activeRoute}
            fitTrigger={fitTrigger}
          />

          <HubRoutePolylineLayer activeRoute={activeRoute} />

          {hasValidUser && (
            <AdvancedMarker
              position={userCoords!}
              zIndex={1100}
              title="Your Current GPS Location"
              collisionBehavior={CollisionBehavior.REQUIRED_AND_HIDES_OPTIONAL}
            >
              <div className="flex flex-col items-center">
                <div className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-700 text-white text-[10px] font-bold border-2 border-white shadow-md whitespace-nowrap">
                  <Navigation className="w-2.5 h-2.5" aria-hidden="true" />
                  <span>You</span>
                </div>
                <div
                  className="w-2 h-2 -mt-1 rotate-45 bg-emerald-700 border-r border-b border-white"
                  aria-hidden="true"
                />
              </div>
            </AdvancedMarker>
          )}

          {markers.map((item) => (
            <HubMarkerPin
              key={item.hub.id}
              item={item}
              isInspected={inspectedHubId === item.hub.id}
              onInspect={handleInspectHub}
              onRegisterMarker={registerMarker}
            />
          ))}

          {inspectedItem && (inspectedMarkerEl || inspectedItem.position) && (
            <InfoWindow
              anchor={inspectedMarkerEl ?? undefined}
              position={inspectedMarkerEl ? undefined : inspectedItem.position}
              pixelOffset={inspectedMarkerEl ? [0, -6] : undefined}
              maxWidth={250}
              onCloseClick={() => {
                setInspectedHubId(null);
                setInspectedMarkerEl(null);
              }}
            >
              <div className="w-52 text-slate-900 space-y-1">
                <div className="flex flex-wrap items-center gap-1">
                  {inspectedItem.hub.hubCode && (
                    <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold bg-slate-900 text-white rounded">
                      {inspectedItem.hub.hubCode}
                    </span>
                  )}
                  {inspectedItem.hub.isDemo && (
                    <span className="px-1 py-0.5 text-[10px] font-semibold bg-amber-50 border border-amber-200 text-amber-800 rounded">
                      Demo
                    </span>
                  )}
                  <span className="text-[11px] font-semibold text-emerald-700 tabular-nums">
                    {inspectedItem.hub.availableVehicleCount ??
                      inspectedItem.hub.vehicleCount ??
                      0}{' '}
                    ready
                  </span>
                </div>

                <h4 className="text-xs font-bold text-slate-900 leading-tight truncate">
                  {inspectedItem.hub.name}
                </h4>

                <p className="text-[11px] text-slate-600 leading-snug line-clamp-2">
                  {inspectedItem.hub.address}
                </p>

                {routeSummary && routeSummary.hubId === inspectedItem.hub.id && (
                  <p className="text-[11px] font-semibold text-blue-800 tabular-nums">
                    Route: {routeSummary.distanceText} · {routeSummary.durationText}
                  </p>
                )}

                {(() => {
                  const hubStatus = computeHubOperationalStatus(inspectedItem.hub);
                  return (
                    <div className="flex items-center justify-between gap-2 text-[10px] text-slate-600">
                      <span className="inline-flex items-center gap-1 truncate">
                        <Clock className="w-3 h-3 text-blue-700 shrink-0" aria-hidden="true" />
                        <span className="truncate font-medium">
                          {hubStatus.formattedWindow} · {hubStatus.operatingDays}
                        </span>
                      </span>
                      <span
                        className={`shrink-0 font-semibold ${
                          hubStatus.isOpenNow ? 'text-emerald-700' : 'text-slate-500'
                        }`}
                      >
                        {hubStatus.statusLabel}
                      </span>
                    </div>
                  );
                })()}

                <button
                  type="button"
                  onClick={() => {
                    onSelectHub(inspectedItem.hub);
                    setInspectedHubId(null);
                    setInspectedMarkerEl(null);
                  }}
                  className={`w-full py-1 px-2 text-xs font-semibold rounded-md inline-flex items-center justify-center gap-1 cursor-pointer ${
                    selectedHubId === inspectedItem.hub.id
                      ? 'bg-emerald-700 text-white'
                      : 'bg-blue-700 hover:bg-blue-800 text-white'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {selectedHubId === inspectedItem.hub.id
                      ? 'Selected Hub'
                      : 'Select Pickup Hub'}
                  </span>
                </button>
              </div>
            </InfoWindow>
          )}
        </GoogleMap>

        {emptyNotice && (
          <div
            role="status"
            className="absolute inset-0 bg-white/88 backdrop-blur-[1px] flex flex-col items-center justify-center p-4 text-center z-10 pointer-events-none"
          >
            <MapPin className="w-6 h-6 text-slate-400 mb-1.5" aria-hidden="true" />
            <p className="text-xs font-semibold text-slate-800">{emptyNotice}</p>
            <p className="mt-0.5 text-[11px] text-slate-500 max-w-sm">
              Select another city or state marked with active hubs to view pickup pins on the map.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export function HubSelectorMap(props: HubSelectorMapProps) {
  const existingProvider = useContext(APIProviderContext);
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

  if (!apiKey) {
    const emptyNotice = describeHubMapEmptyNotice({
      state: props.selectedState,
      city: props.selectedCity,
      loading: Boolean(props.loading),
      mappableCount: buildHubSelectorMarkers(props.hubs, props.selectedHubId).length,
      totalCount: props.hubs.length,
    });

    return (
      <div
        data-testid="hub-selector-map-fallback"
        className="px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700"
      >
        <div className="flex items-center gap-2">
          <MapPin className="w-4 h-4 text-blue-700 shrink-0" aria-hidden="true" />
          <span>
            {emptyNotice ??
              `${props.hubs.length} active pickup ${props.hubs.length === 1 ? 'hub' : 'hubs'} available for ${
                props.selectedCity !== 'all'
                  ? props.selectedCity
                  : props.selectedState !== 'all'
                    ? props.selectedState
                    : 'India'
              }. Configure VITE_GOOGLE_MAPS_API_KEY to enable the interactive Google Map preview.`}
          </span>
        </div>
      </div>
    );
  }

  if (existingProvider) {
    return <HubSelectorMapCanvas {...props} />;
  }

  return (
    <APIProvider apiKey={apiKey} libraries={['marker', 'routes']} language="en" region="IN">
      <HubSelectorMapCanvas {...props} />
    </APIProvider>
  );
}
