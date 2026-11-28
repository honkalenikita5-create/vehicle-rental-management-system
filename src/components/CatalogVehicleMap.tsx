/// <reference types="google.maps" />
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  APILoadingStatus,
  APIProvider,
  AdvancedMarker,
  CollisionBehavior,
  InfoWindow,
  Map as GoogleMap,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
} from '@vis.gl/react-google-maps';
import { AlertCircle, Car, MapPin, Maximize2, RotateCcw, Scale, Star } from 'lucide-react';
import type { RentalLocation, Vehicle } from '../shared/types.ts';
import {
  DEFAULT_INDIA_MAP_CENTER,
  DEFAULT_INDIA_MAP_ZOOM,
  buildAvailableVehicleMarkers,
  computeMapBoundsLiteral,
  type VehicleMapMarker,
} from '../shared/catalogMap.ts';
import { formatINR, formatVehicleModelVariant } from '../shared/validation.ts';
import { useCompare } from '../context/CompareContext.tsx';
import { IndiaHubMap } from './IndiaHubMap.tsx';

interface CatalogVehicleMapProps {
  vehicles: Vehicle[];
  locations: RentalLocation[];
  selectedLocationId: string;
  pickupAt?: string;
  returnAt?: string;
  loading?: boolean;
  onResetFilters?: () => void;
  onSwitchToList?: () => void;
  onSelectHub?: (hub: RentalLocation) => void;
}

interface VehicleMarkerPinProps {
  item: VehicleMapMarker;
  isSelected: boolean;
  isHovered: boolean;
  zIndex: number;
  onSelect: (item: VehicleMapMarker, marker: google.maps.marker.AdvancedMarkerElement | null) => void;
  onHover: (vehicleId: string | null) => void;
  onRegisterMarker: (
    vehicleId: string,
    marker: google.maps.marker.AdvancedMarkerElement | null,
  ) => void;
}

function VehicleMarkerPin({
  item,
  isSelected,
  isHovered,
  zIndex,
  onSelect,
  onHover,
  onRegisterMarker,
}: VehicleMarkerPinProps) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  useEffect(() => {
    onRegisterMarker(item.vehicle.id, marker);
    return () => {
      onRegisterMarker(item.vehicle.id, null);
    };
  }, [item.vehicle.id, marker, onRegisterMarker]);

  const active = isSelected || isHovered;

  return (
    <AdvancedMarker
      ref={markerRef}
      position={item.position}
      zIndex={zIndex}
      title={`${item.vehicle.name} — ${formatINR(item.vehicle.pricePerDay)}/day (${item.hub.city})`}
      collisionBehavior={CollisionBehavior.OPTIONAL_AND_HIDES_LOWER_PRIORITY}
      onClick={() => onSelect(item, marker)}
      onMouseEnter={() => onHover(item.vehicle.id)}
      onMouseLeave={() => onHover(null)}
    >
      <div
        className={`flex flex-col items-center transition-transform duration-150 ${
          active ? 'scale-110' : 'scale-100'
        }`}
      >
        <div
          className={`flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-bold shadow-md whitespace-nowrap tabular-nums ${
            isSelected
              ? 'bg-slate-900 text-white border-slate-900'
              : isHovered
                ? 'bg-blue-800 text-white border-blue-800'
                : 'bg-blue-700 text-white border-white'
          }`}
        >
          <Car className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{formatINR(item.vehicle.pricePerDay)}/d</span>
        </div>
        <div
          className={`w-2.5 h-2.5 -mt-1.5 rotate-45 border-r border-b ${
            isSelected
              ? 'bg-slate-900 border-slate-900'
              : isHovered
                ? 'bg-blue-800 border-blue-800'
                : 'bg-blue-700 border-white'
          }`}
          aria-hidden="true"
        />
      </div>
    </AdvancedMarker>
  );
}

function MapViewportSync({
  markers,
  fitTrigger,
}: {
  markers: VehicleMapMarker[];
  fitTrigger: number;
}) {
  const map = useMap();
  const markerFingerprint = useMemo(
    () =>
      markers
        .map((m) => `${m.vehicle.id}:${m.position.lat.toFixed(4)},${m.position.lng.toFixed(4)}`)
        .join('|'),
    [markers],
  );

  useEffect(() => {
    if (!map) return;

    if (markers.length === 0) {
      map.panTo(DEFAULT_INDIA_MAP_CENTER);
      map.setZoom(DEFAULT_INDIA_MAP_ZOOM);
      return;
    }

    if (markers.length === 1) {
      map.panTo(markers[0].position);
      map.setZoom(13);
      return;
    }

    const bounds = computeMapBoundsLiteral(markers);
    if (bounds) {
      map.fitBounds(bounds, 56);
    }
  }, [map, markerFingerprint, fitTrigger, markers]);

  return null;
}

function CatalogMapCanvas({
  markers,
  pickupAt,
  returnAt,
  onResetFilters,
  onSwitchToList,
}: {
  markers: VehicleMapMarker[];
  pickupAt?: string;
  returnAt?: string;
  onResetFilters?: () => void;
  onSwitchToList?: () => void;
}) {
  const status = useApiLoadingStatus();
  const map = useMap();
  const { isCompared, toggleCompare } = useCompare();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [selectedMarkerEl, setSelectedMarkerEl] =
    useState<google.maps.marker.AdvancedMarkerElement | null>(null);
  const [fitTrigger, setFitTrigger] = useState(0);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  // Plain object ref dictionary (avoids global Map identifier shadowing per react-google-maps guidelines)
  const markerRegistryRef = useRef<
    Record<string, google.maps.marker.AdvancedMarkerElement | null>
  >({});

  const registerMarker = useCallback(
    (vehicleId: string, marker: google.maps.marker.AdvancedMarkerElement | null) => {
      markerRegistryRef.current[vehicleId] = marker;
    },
    [],
  );

  const selectedItem = useMemo(
    () => markers.find((m) => m.vehicle.id === selectedId) ?? null,
    [markers, selectedId],
  );

  useEffect(() => {
    if (selectedId && !markers.some((m) => m.vehicle.id === selectedId)) {
      setSelectedId(null);
      setSelectedMarkerEl(null);
    }
  }, [markers, selectedId]);

  useEffect(() => {
    if (status === APILoadingStatus.AUTH_FAILURE) {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    }
  }, [status]);

  const handleSelectItem = useCallback(
    (
      item: VehicleMapMarker,
      explicitMarker?: google.maps.marker.AdvancedMarkerElement | null,
    ) => {
      const resolvedMarker = explicitMarker ?? markerRegistryRef.current[item.vehicle.id] ?? null;
      setSelectedId(item.vehicle.id);
      setSelectedMarkerEl(resolvedMarker);
      if (map) {
        map.panTo(item.position);
        const currentZoom = map.getZoom() ?? DEFAULT_INDIA_MAP_ZOOM;
        if (currentZoom < 11) {
          map.setZoom(12);
        }
      }
    },
    [map],
  );

  const dateParams =
    pickupAt && returnAt
      ? `?pickupAt=${encodeURIComponent(pickupAt)}&returnAt=${encodeURIComponent(returnAt)}`
      : '';

  if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
        <AlertCircle className="w-9 h-9 text-amber-600 mx-auto mb-3" aria-hidden="true" />
        <h2 className="text-lg font-semibold text-slate-900">Unable to load interactive map</h2>
        <p className="mt-1 text-sm text-slate-600 max-w-md mx-auto">
          The map view could not connect to Google Maps right now. You can browse all available
          vehicles in List View.
        </p>
        {onSwitchToList && (
          <button
            type="button"
            onClick={onSwitchToList}
            className="mt-4 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
          >
            Switch to List View
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      data-testid="catalog-map-container"
      data-markers-count={markers.length}
      className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs"
    >
      {/* Map Status Bar */}
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs sm:text-sm text-slate-700">
          <MapPin className="w-4 h-4 text-blue-700 shrink-0" aria-hidden="true" />
          <span data-testid="catalog-map-markers-count" className="font-semibold text-slate-900 tabular-nums">
            {markers.length} available {markers.length === 1 ? 'vehicle' : 'vehicles'} on map
          </span>
          <span className="hidden sm:inline text-slate-500">
            · Click any price marker to preview details or book
          </span>
        </div>

        <button
          type="button"
          onClick={() => setFitTrigger((t) => t + 1)}
          disabled={markers.length === 0}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
        >
          <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
          Fit All Markers
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* Map Canvas */}
        <div
          role="region"
          aria-label="Available vehicles map"
          className="lg:col-span-8 relative h-[380px] sm:h-[520px] lg:h-[580px] bg-slate-100"
        >
          <GoogleMap
            mapId="DEMO_MAP_ID"
            defaultCenter={DEFAULT_INDIA_MAP_CENTER}
            defaultZoom={DEFAULT_INDIA_MAP_ZOOM}
            gestureHandling="greedy"
            mapTypeControl={false}
            streetViewControl={false}
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            onClick={() => {
              setSelectedId(null);
              setSelectedMarkerEl(null);
            }}
            style={{ width: '100%', height: '100%' }}
          >
            <MapViewportSync markers={markers} fitTrigger={fitTrigger} />

            {markers.map((item) => {
              let zIndex = item.zIndex;
              if (hoveredId === item.vehicle.id) zIndex = 999;
              if (selectedId === item.vehicle.id) zIndex = 1000;

              return (
                <VehicleMarkerPin
                  key={item.vehicle.id}
                  item={item}
                  isSelected={selectedId === item.vehicle.id}
                  isHovered={hoveredId === item.vehicle.id}
                  zIndex={zIndex}
                  onSelect={handleSelectItem}
                  onHover={setHoveredId}
                  onRegisterMarker={registerMarker}
                />
              );
            })}

            {selectedItem && (selectedMarkerEl || selectedItem.position) && (
              <InfoWindow
                anchor={selectedMarkerEl ?? undefined}
                position={selectedMarkerEl ? undefined : selectedItem.position}
                pixelOffset={selectedMarkerEl ? [0, -10] : undefined}
                maxWidth={272}
                onCloseClick={() => {
                  setSelectedId(null);
                  setSelectedMarkerEl(null);
                }}
              >
                <div className="w-56 sm:w-60 text-slate-900">
                  <div className="h-24 rounded-lg overflow-hidden bg-slate-100 mb-2">
                    {selectedItem.vehicle.images[0] && !failedImages[selectedItem.vehicle.id] ? (
                      <img
                        src={selectedItem.vehicle.images[0]}
                        alt={selectedItem.vehicle.name}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedImages((prev) => ({
                            ...prev,
                            [selectedItem.vehicle.id]: true,
                          }))
                        }
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-slate-400">
                        <Car className="w-7 h-7" aria-hidden="true" />
                      </div>
                    )}
                  </div>

                  <p className="text-[11px] font-medium text-slate-500 truncate">
                    {selectedItem.vehicle.brand} ·{' '}
                    {formatVehicleModelVariant(
                      selectedItem.vehicle.model,
                      selectedItem.vehicle.variant,
                    )}{' '}
                    · {selectedItem.vehicle.year}
                  </p>
                  <h3 className="text-sm font-bold text-slate-900 leading-snug mt-0.5 truncate">
                    {selectedItem.vehicle.name}
                  </h3>

                  <div className="mt-1 flex items-center justify-between text-[11px] text-slate-600">
                    <span className="truncate">
                      {selectedItem.vehicle.fuelType} · {selectedItem.vehicle.transmission} ·{' '}
                      {selectedItem.vehicle.seatingCapacity} Seats
                    </span>
                    {(selectedItem.vehicle.reviewCount ?? 0) > 0 && (
                      <span className="inline-flex items-center gap-0.5 font-semibold text-slate-900 shrink-0 ml-1">
                        <Star
                          className="w-3 h-3 fill-amber-400 text-amber-500"
                          aria-hidden="true"
                        />
                        {Number(selectedItem.vehicle.averageRating ?? 0).toFixed(1)}
                      </span>
                    )}
                  </div>

                  <p className="mt-1 text-[11px] text-slate-500 flex items-center gap-1 truncate">
                    <MapPin className="w-3 h-3 text-blue-700 shrink-0" aria-hidden="true" />
                    <span className="truncate">{selectedItem.hub.name}</span>
                  </p>

                  <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                    <div>
                      <span className="text-sm font-bold text-slate-900 tabular-nums">
                        {formatINR(selectedItem.vehicle.pricePerDay)}
                      </span>
                      <span className="text-[11px] text-slate-500"> / day</span>
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleCompare(selectedItem.vehicle.id)}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded border cursor-pointer ${
                        isCompared(selectedItem.vehicle.id)
                          ? 'bg-blue-50 border-blue-300 text-blue-800'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <Scale className="w-3 h-3" aria-hidden="true" />
                      {isCompared(selectedItem.vehicle.id) ? 'Compared' : 'Compare'}
                    </button>
                  </div>

                  <div className="mt-2 grid grid-cols-2 gap-1.5">
                    <Link
                      to={`/vehicles/${selectedItem.vehicle.id}${dateParams}`}
                      className="px-2 py-1.5 text-center text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                    >
                      View Details
                    </Link>
                    <Link
                      to={`/vehicles/${selectedItem.vehicle.id}${
                        dateParams ? `${dateParams}&book=1` : '?book=1'
                      }`}
                      className="px-2 py-1.5 text-center text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                    >
                      Book Now
                    </Link>
                  </div>
                </div>
              </InfoWindow>
            )}
          </GoogleMap>

          {markers.length === 0 && (
            <div className="absolute inset-0 bg-white/90 backdrop-blur-[2px] flex flex-col items-center justify-center p-6 text-center z-10">
              <MapPin className="w-9 h-9 text-slate-400 mb-2" aria-hidden="true" />
              <h3 className="text-base font-semibold text-slate-900">
                No available vehicles match your current filters
              </h3>
              <p className="mt-1 text-xs sm:text-sm text-slate-600 max-w-md">
                Map markers show vehicles ready for immediate pickup. Try clearing your status,
                price, or category filters to view available fleet across PRUVO hubs.
              </p>
              {onResetFilters && (
                <button
                  type="button"
                  onClick={onResetFilters}
                  className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  Show All Available Vehicles
                </button>
              )}
            </div>
          )}
        </div>

        {/* Interactive Available Fleet Sidebar */}
        <aside
          aria-label="Available vehicles in map view"
          className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-slate-200 bg-white max-h-[360px] lg:max-h-[600px] overflow-y-auto divide-y divide-slate-100"
        >
          <div className="px-4 py-3 bg-slate-50/80 border-b border-slate-100 sticky top-0 z-10">
            <h2 className="text-xs font-bold uppercase tracking-wide text-slate-600">
              Available Fleet ({markers.length})
            </h2>
          </div>

          {markers.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              Adjust filters above to display available vehicles on the map.
            </div>
          ) : (
            markers.map((item) => {
              const active = selectedId === item.vehicle.id;
              return (
                <div
                  key={item.vehicle.id}
                  onMouseEnter={() => setHoveredId(item.vehicle.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  className={`p-3.5 transition-colors ${
                    active ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectItem(item)}
                    aria-pressed={active}
                    className="w-full text-left flex items-start gap-3 cursor-pointer"
                  >
                    <div className="w-16 h-12 rounded-lg overflow-hidden bg-slate-100 shrink-0 border border-slate-200">
                      {item.vehicle.images[0] && !failedImages[item.vehicle.id] ? (
                        <img
                          src={item.vehicle.images[0]}
                          alt=""
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedImages((prev) => ({
                              ...prev,
                              [item.vehicle.id]: true,
                            }))
                          }
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-slate-400">
                          <Car className="w-5 h-5" aria-hidden="true" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {item.vehicle.name}
                        </p>
                        <span className="text-xs font-bold text-blue-700 shrink-0 tabular-nums">
                          {formatINR(item.vehicle.pricePerDay)}/d
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 truncate">
                        {item.vehicle.fuelType} · {item.vehicle.transmission} ·{' '}
                        {item.vehicle.seatingCapacity} Seats
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-600 flex items-center gap-1 truncate">
                        <MapPin className="w-3 h-3 text-blue-700 shrink-0" aria-hidden="true" />
                        <span className="truncate">{item.hub.city} Hub</span>
                      </p>
                    </div>
                  </button>

                  <div className="mt-2.5 flex items-center justify-end gap-2">
                    <Link
                      to={`/vehicles/${item.vehicle.id}${dateParams}`}
                      className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                    >
                      View Details
                    </Link>
                    <Link
                      to={`/vehicles/${item.vehicle.id}${
                        dateParams ? `${dateParams}&book=1` : '?book=1'
                      }`}
                      className="px-2.5 py-1 text-[11px] font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md"
                    >
                      Book Now
                    </Link>
                  </div>
                </div>
              );
            })
          )}
        </aside>
      </div>
    </div>
  );
}

export function CatalogVehicleMap({
  vehicles,
  locations,
  selectedLocationId,
  pickupAt,
  returnAt,
  loading,
  onResetFilters,
  onSwitchToList,
  onSelectHub,
}: CatalogVehicleMapProps) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

  const markers = useMemo(
    () =>
      buildAvailableVehicleMarkers({
        vehicles,
        locations,
        selectedLocationId,
      }),
    [vehicles, locations, selectedLocationId],
  );

  if (loading) {
    return (
      <div
        data-testid="catalog-map-loading"
        className="h-[520px] bg-slate-200/70 rounded-xl animate-pulse"
      />
    );
  }

  if (!apiKey) {
    return (
      <div data-testid="catalog-india-hub-map-view" className="space-y-4">
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs sm:text-sm text-slate-700">
            <MapPin className="w-4 h-4 text-blue-700 shrink-0" aria-hidden="true" />
            <span className="font-semibold text-slate-900 tabular-nums">
              {markers.length} available {markers.length === 1 ? 'vehicle' : 'vehicles'} across operational PRUVO hubs
            </span>
          </div>
          <div className="flex items-center gap-2">
            {onResetFilters && selectedLocationId !== 'all' && (
              <button
                type="button"
                onClick={onResetFilters}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Reset Hub Filter
              </button>
            )}
            {onSwitchToList && (
              <button
                type="button"
                onClick={onSwitchToList}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
              >
                Switch to List View
              </button>
            )}
          </div>
        </div>

        <IndiaHubMap
          hubs={locations.length > 0 ? locations : undefined}
          selectedHubId={selectedLocationId !== 'all' ? selectedLocationId : null}
          onSelectHub={onSelectHub}
          selectActionLabel="Filter Vehicles at This Hub"
          title="India Hub Map — Operational Fleet Locations"
        />
      </div>
    );
  }

  return (
    <APIProvider apiKey={apiKey} libraries={['marker']} language="en" region="IN">
      <CatalogMapCanvas
        markers={markers}
        pickupAt={pickupAt}
        returnAt={returnAt}
        onResetFilters={onResetFilters}
        onSwitchToList={onSwitchToList}
      />
    </APIProvider>
  );
}
