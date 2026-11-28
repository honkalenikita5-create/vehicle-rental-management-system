import { useEffect, useMemo, useState } from 'react';
import { Crosshair, Info, Loader2, Navigation, X } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { RentalLocation } from '../shared/types.ts';
import { formatDistanceKm } from '../shared/vicinity.ts';
import { HubSelector } from './HubSelector.tsx';

export interface LocationSelectionPatch {
  state?: string;
  city?: string;
  locationId?: string;
  lat?: number | null;
  lng?: number | null;
  radiusKm?: number | null;
}

interface LocationSelectorProps {
  state: string;
  city: string;
  locationId: string;
  lat?: number | null;
  lng?: number | null;
  radiusKm?: number | null;
  onChange: (patch: LocationSelectionPatch) => void;
  onBranchesLoaded?: (branches: RentalLocation[]) => void;
  showHubSelect?: boolean;
  className?: string;
}

const RADIUS_OPTIONS = [
  { value: 'all', label: 'Nearest first (Any distance)' },
  { value: '25', label: 'Within 25 km' },
  { value: '50', label: 'Within 50 km' },
  { value: '150', label: 'Within 150 km' },
  { value: '500', label: 'Within 500 km' },
];

export function LocationSelector({
  state,
  city,
  locationId,
  lat = null,
  lng = null,
  radiusKm = null,
  onChange,
  onBranchesLoaded,
  showHubSelect = true,
  className = '',
}: LocationSelectorProps) {
  const [gpsBranches, setGpsBranches] = useState<RentalLocation[] | null>(null);
  const [loadingGpsBranches, setLoadingGpsBranches] = useState(false);
  const [locatingGps, setLocatingGps] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  const hasGpsCoords =
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng);

  // When GPS coordinates are active, query /api/hubs/nearby sorted by distance
  useEffect(() => {
    if (!hasGpsCoords) {
      setGpsBranches(null);
      setLoadingGpsBranches(false);
      return;
    }

    const controller = new AbortController();
    setLoadingGpsBranches(true);
    setGpsError(null);

    const qs = new URLSearchParams({
      latitude: String(lat),
      longitude: String(lng),
    });
    if (typeof radiusKm === 'number' && Number.isFinite(radiusKm) && radiusKm > 0) {
      qs.set('radiusKm', String(radiusKm));
    }

    apiFetch<{ hubs?: RentalLocation[]; locations?: RentalLocation[] }>(
      `/api/hubs/nearby?${qs.toString()}`,
      { signal: controller.signal },
    )
      .then((res) => {
        const list = Array.isArray(res.hubs)
          ? res.hubs
          : Array.isArray(res.locations)
            ? res.locations
            : [];
        setGpsBranches(list);
        onBranchesLoaded?.(list);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setGpsBranches([]);
        setGpsError(
          err instanceof Error ? err.message : 'Unable to load nearby pickup hubs.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingGpsBranches(false);
        }
      });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasGpsCoords, lat, lng, radiusKm]);

  const handleUseMyLocation = () => {
    setGpsError(null);
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGpsError('Geolocation is not supported by your browser.');
      return;
    }

    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const nextLat = Number(position.coords.latitude.toFixed(5));
        const nextLng = Number(position.coords.longitude.toFixed(5));
        setLocatingGps(false);
        onChange({
          state: 'all',
          city: 'all',
          locationId: 'all',
          lat: nextLat,
          lng: nextLng,
        });
      },
      (err) => {
        setLocatingGps(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGpsError('Location permission denied. Allow browser location access or select a state manually.');
        } else if (err.code === err.TIMEOUT) {
          setGpsError('GPS lookup timed out. Please try again or pick a state manually.');
        } else {
          setGpsError('Unable to determine your current GPS position.');
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 60000,
      },
    );
  };

  const handleClearGps = () => {
    setGpsError(null);
    onChange({
      lat: null,
      lng: null,
      radiusKm: null,
    });
  };

  const scopedGpsBranches = useMemo(() => {
    if (!gpsBranches) return null;
    const hasStateFilter = Boolean(state && state !== 'all');
    const hasCityFilter = Boolean(city && city !== 'all');
    if (!hasStateFilter && !hasCityFilter) return gpsBranches;

    return gpsBranches.filter((hub) => {
      if (hasStateFilter && (hub.state ?? '').toLowerCase() !== state.toLowerCase()) {
        return false;
      }
      if (hasCityFilter && hub.city.toLowerCase() !== city.toLowerCase()) {
        return false;
      }
      return true;
    });
  }, [gpsBranches, state, city]);

  const nearestBranch = useMemo(
    () =>
      hasGpsCoords &&
      gpsBranches &&
      gpsBranches.length > 0 &&
      typeof gpsBranches[0].distanceKm === 'number'
        ? gpsBranches[0]
        : null,
    [hasGpsCoords, gpsBranches],
  );

  const hasEmptyGpsRadius =
    hasGpsCoords &&
    typeof radiusKm === 'number' &&
    radiusKm > 0 &&
    !loadingGpsBranches &&
    gpsBranches !== null &&
    gpsBranches.length === 0;

  return (
    <div className={`space-y-2.5 ${className}`.trim()}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
          <Navigation className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
          <span>Pickup Location &amp; Proximity</span>
          {hasGpsCoords && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold bg-blue-50 text-blue-800 border border-blue-200 rounded">
              GPS Sorted
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasGpsCoords && (
            <div>
              <label htmlFor="filter-radius" className="sr-only">
                Distance radius
              </label>
              <select
                id="filter-radius"
                aria-label="Filter pickup hubs by distance"
                value={radiusKm !== null && radiusKm > 0 ? String(radiusKm) : 'all'}
                onChange={(e) => {
                  const val = e.target.value;
                  onChange({
                    radiusKm: val === 'all' ? null : Number(val),
                    locationId: 'all',
                  });
                }}
                className="h-8 px-2.5 text-xs font-medium border border-slate-300 rounded-lg bg-white text-slate-800"
              >
                {RADIUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            id="btn-use-my-location"
            type="button"
            disabled={locatingGps}
            onClick={handleUseMyLocation}
            className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
          >
            {locatingGps ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>
              {locatingGps
                ? 'Detecting GPS...'
                : hasGpsCoords
                  ? 'Update GPS'
                  : 'Use My Location'}
            </span>
          </button>

          {hasGpsCoords && (
            <button
              type="button"
              onClick={handleClearGps}
              aria-label="Clear GPS sorting"
              className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-medium border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-lg transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clear GPS</span>
            </button>
          )}
        </div>
      </div>

      <HubSelector
        state={state}
        city={city}
        locationId={locationId}
        showHubSelect={showHubSelect}
        externalHubs={hasGpsCoords ? scopedGpsBranches : null}
        loadingExternalHubs={loadingGpsBranches}
        hasGpsSorting={hasGpsCoords}
        userCoords={hasGpsCoords ? { lat: lat!, lng: lng! } : null}
        onUserCoordsChange={(coords) => {
          onChange({
            lat: coords.lat,
            lng: coords.lng,
          });
        }}
        stateSelectId="filter-state"
        citySelectId="filter-city"
        hubSelectId="filter-location"
        onHubsLoaded={hasGpsCoords ? undefined : onBranchesLoaded}
        onChange={(patch) => {
          const nextPatch: LocationSelectionPatch = {};
          if (patch.state !== undefined) nextPatch.state = patch.state;
          if (patch.city !== undefined) nextPatch.city = patch.city;
          if (patch.locationId !== undefined) nextPatch.locationId = patch.locationId;
          onChange(nextPatch);
        }}
      />

      {gpsError && (
        <p className="text-xs text-red-700" role="alert">
          {gpsError}
        </p>
      )}

      {nearestBranch && locationId !== nearestBranch.id && (
        <div
          role="status"
          className="px-3 py-2 text-xs bg-blue-50/70 border border-blue-200 text-slate-800 rounded-lg flex flex-wrap items-center justify-between gap-2"
        >
          <span>
            Nearest hub:{' '}
            <strong className="font-semibold text-slate-900">{nearestBranch.name}</strong> (
            {formatDistanceKm(nearestBranch.distanceKm!)} away ·{' '}
            {nearestBranch.availableVehicleCount ?? 0} vehicles ready)
          </span>
          <button
            type="button"
            onClick={() =>
              onChange({
                state: nearestBranch.state ?? 'all',
                city: nearestBranch.city,
                locationId: nearestBranch.id,
              })
            }
            className="text-xs font-semibold text-blue-700 hover:text-blue-900 underline cursor-pointer"
          >
            Select nearest hub
          </button>
        </div>
      )}

      {hasEmptyGpsRadius && (
        <div
          role="status"
          className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 text-slate-700 rounded-lg flex items-start gap-2"
        >
          <Info className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            No active PRUVO pickup hubs were found within {radiusKm} km of your GPS location.
            Choose a wider radius or switch to &ldquo;Nearest first (Any distance)&rdquo;.
          </span>
        </div>
      )}
    </div>
  );
}
