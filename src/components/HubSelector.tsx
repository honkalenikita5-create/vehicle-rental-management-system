import { useCallback, useContext, useEffect, useId, useMemo, useState } from 'react';
import { APIProvider, APIProviderContext } from '@vis.gl/react-google-maps';
import { Clock, Eye, EyeOff, Info, Loader2, Map as MapIcon, MapPin, Phone, Search, X } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import {
  computeHubOperationalStatus,
  formatHubTimeWindow,
} from '../shared/hubHours.ts';
import { isValidGeoPoint, type HubTravelMode } from '../shared/routeDistance.ts';
import type {
  GeoPoint,
  IndianCitySummary,
  IndianStateSummary,
  RentalLocation,
} from '../shared/types.ts';
import { formatDistanceKm } from '../shared/vicinity.ts';
import {
  HubGpsDistanceCard,
  type HubRouteComputationState,
} from './HubGpsDistanceCard.tsx';
import { HubSelectorMap } from './HubSelectorMap.tsx';
import { MapsGroundingAssistant } from './MapsGroundingAssistant.tsx';

export interface HubSelectionPatch {
  state?: string;
  city?: string;
  locationId?: string;
  hub?: RentalLocation | null;
}

export interface HubSelectorProps {
  state?: string;
  city?: string;
  locationId?: string;
  onChange?: (patch: HubSelectionPatch) => void;
  onHubsLoaded?: (hubs: RentalLocation[]) => void;
  showHubSelect?: boolean;
  showKeywordFilter?: boolean;
  /** Optional pre-filtered hub list (e.g. GPS distance-sorted hubs from parent). */
  externalHubs?: RentalLocation[] | null;
  loadingExternalHubs?: boolean;
  hasGpsSorting?: boolean;
  stateSelectId?: string;
  citySelectId?: string;
  hubSelectId?: string;
  showMap?: boolean;
  defaultMapOpen?: boolean;
  mapHeightClassName?: string;
  userCoords?: GeoPoint | null;
  onUserCoordsChange?: (coords: GeoPoint) => void;
  className?: string;
}

interface HubsStatesResponse {
  states: IndianStateSummary[];
  total?: number;
}

interface HubsCitiesResponse {
  cities: IndianCitySummary[];
  total?: number;
}

interface HubsSearchResponse {
  hubs?: RentalLocation[];
  branches?: RentalLocation[];
  locations?: RentalLocation[];
  total?: number;
}

export function HubSelector({
  state: controlledState,
  city: controlledCity,
  locationId: controlledLocationId,
  onChange,
  onHubsLoaded,
  showHubSelect = true,
  showKeywordFilter = false,
  externalHubs = null,
  loadingExternalHubs = false,
  hasGpsSorting = false,
  stateSelectId,
  citySelectId,
  hubSelectId,
  showMap = true,
  defaultMapOpen = true,
  mapHeightClassName,
  userCoords = null,
  onUserCoordsChange,
  className = '',
}: HubSelectorProps) {
  const autoId = useId();
  const resolvedStateId = stateSelectId ?? `hub-selector-state-${autoId}`;
  const resolvedCityId = citySelectId ?? `hub-selector-city-${autoId}`;
  const resolvedHubId = hubSelectId ?? `hub-selector-hub-${autoId}`;
  const resolvedKeywordId = `hub-selector-keyword-${autoId}`;

  const [internalState, setInternalState] = useState('all');
  const [internalCity, setInternalCity] = useState('all');
  const [internalLocationId, setInternalLocationId] = useState('all');

  const state = controlledState ?? internalState;
  const city = controlledCity ?? internalCity;
  const locationId = controlledLocationId ?? internalLocationId;

  const [keyword, setKeyword] = useState('');
  const [debouncedKeyword, setDebouncedKeyword] = useState('');
  const [mapOpen, setMapOpen] = useState(defaultMapOpen);

  const [states, setStates] = useState<IndianStateSummary[]>([]);
  const [cities, setCities] = useState<IndianCitySummary[]>([]);
  const [hubs, setHubs] = useState<RentalLocation[]>([]);

  const [loadingStates, setLoadingStates] = useState(true);
  const [loadingCities, setLoadingCities] = useState(false);
  const [loadingHubs, setLoadingHubs] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [detectedUserCoords, setDetectedUserCoords] = useState<GeoPoint | null>(null);
  const [travelMode, setTravelMode] = useState<HubTravelMode>('DRIVING');
  const [routeState, setRouteState] = useState<HubRouteComputationState>({
    summary: null,
    routeInstance: null,
    loading: false,
    error: null,
  });

  const existingApiProvider = useContext(APIProviderContext);
  const mapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

  const effectiveUserCoords = isValidGeoPoint(userCoords) ? userCoords : detectedUserCoords;

  const handleUserCoordsDetected = useCallback(
    (coords: GeoPoint) => {
      setDetectedUserCoords(coords);
      onUserCoordsChange?.(coords);
    },
    [onUserCoordsChange],
  );

  const emitChange = (patch: HubSelectionPatch) => {
    if (controlledState === undefined && patch.state !== undefined) {
      setInternalState(patch.state);
    }
    if (controlledCity === undefined && patch.city !== undefined) {
      setInternalCity(patch.city);
    }
    if (controlledLocationId === undefined && patch.locationId !== undefined) {
      setInternalLocationId(patch.locationId);
    }
    onChange?.(patch);
  };

  useEffect(() => {
    if (!showKeywordFilter) return;
    const timer = window.setTimeout(() => {
      setDebouncedKeyword(keyword.trim());
    }, 180);
    return () => window.clearTimeout(timer);
  }, [keyword, showKeywordFilter]);

  // 1. Load all 36 Indian States & UTs from /api/hubs/states
  useEffect(() => {
    const controller = new AbortController();
    setLoadingStates(true);
    setErrorMessage(null);

    apiFetch<HubsStatesResponse>('/api/hubs/states', { signal: controller.signal })
      .then((res) => {
        setStates(Array.isArray(res.states) ? res.states : []);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setErrorMessage('Unable to load supported Indian States & Union Territories.');
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingStates(false);
        }
      });

    return () => controller.abort();
  }, []);

  // 2. Load cities for the selected state from /api/hubs/cities?state={state}
  useEffect(() => {
    if (!state || state === 'all') {
      setCities([]);
      setLoadingCities(false);
      return;
    }

    const controller = new AbortController();
    setLoadingCities(true);
    setErrorMessage(null);

    const qs = new URLSearchParams({ state });
    apiFetch<HubsCitiesResponse>(`/api/hubs/cities?${qs.toString()}`, {
      signal: controller.signal,
    })
      .then((res) => {
        setCities(Array.isArray(res.cities) ? res.cities : []);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setCities([]);
        setErrorMessage('Unable to load cities for the selected state.');
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingCities(false);
        }
      });

    return () => controller.abort();
  }, [state]);

  // 3. Call /api/hubs/search whenever state, city, or optional keyword/PIN changes
  useEffect(() => {
    if (externalHubs !== null) {
      setHubs(externalHubs);
      setLoadingHubs(false);
      return;
    }
    if (!showHubSelect && !onHubsLoaded) return;

    const controller = new AbortController();
    setLoadingHubs(true);
    setErrorMessage(null);

    const qs = new URLSearchParams();
    const hasState = Boolean(state && state !== 'all');
    const hasCity = Boolean(city && city !== 'all');

    if (hasState) qs.set('state', state);
    if (hasCity) qs.set('city', city);

    if (debouncedKeyword) {
      if (/^[1-9][0-9]{5}$/.test(debouncedKeyword)) {
        qs.set('pincode', debouncedKeyword);
      } else if (!hasState && !hasCity) {
        qs.set('keyword', debouncedKeyword);
      }
    }

    const queryString = qs.toString();
    const endpoint = queryString ? `/api/hubs/search?${queryString}` : '/api/hubs/search';

    apiFetch<HubsSearchResponse>(endpoint, { signal: controller.signal })
      .then((res) => {
        const rawList = Array.isArray(res.hubs)
          ? res.hubs
          : Array.isArray(res.branches)
            ? res.branches
            : Array.isArray(res.locations)
              ? res.locations
              : [];

        const filteredList =
          debouncedKeyword && (hasState || hasCity) && !/^[1-9][0-9]{5}$/.test(debouncedKeyword)
            ? rawList.filter((h) => {
                const needle = debouncedKeyword.toLowerCase();
                return (
                  h.name.toLowerCase().includes(needle) ||
                  h.city.toLowerCase().includes(needle) ||
                  (h.hubCode ?? '').toLowerCase().includes(needle) ||
                  (h.district ?? '').toLowerCase().includes(needle) ||
                  (h.pinCode ?? '').toLowerCase().includes(needle)
                );
              })
            : rawList;

        setHubs(filteredList);
        onHubsLoaded?.(filteredList);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setHubs([]);
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to search pickup hubs right now.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingHubs(false);
        }
      });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, city, debouncedKeyword, externalHubs, showHubSelect]);

  const effectiveHubs = externalHubs ?? hubs;
  const effectiveLoadingHubs = externalHubs !== null ? loadingExternalHubs : loadingHubs;

  const selectedStateInfo = useMemo(
    () =>
      state && state !== 'all'
        ? states.find((s) => s.name.toLowerCase() === state.toLowerCase()) ?? null
        : null,
    [states, state],
  );

  const selectedCityInfo = useMemo(
    () =>
      city && city !== 'all'
        ? cities.find((c) => c.city.toLowerCase() === city.toLowerCase()) ?? null
        : null,
    [cities, city],
  );

  const selectedHub = useMemo(
    () =>
      locationId && locationId !== 'all'
        ? effectiveHubs.find((h) => h.id === locationId) ?? null
        : null,
    [effectiveHubs, locationId],
  );

  const selectedHubStatus = useMemo(
    () => (selectedHub ? computeHubOperationalStatus(selectedHub) : null),
    [selectedHub],
  );

  useEffect(() => {
    if (!selectedHub) {
      setRouteState({
        summary: null,
        routeInstance: null,
        loading: false,
        error: null,
      });
    }
  }, [selectedHub]);

  const hasCityWithoutBranches =
    city !== 'all' &&
    !loadingCities &&
    selectedCityInfo !== null &&
    !selectedCityInfo.hasActiveBranches;

  const hasStateWithoutBranches =
    city === 'all' &&
    state !== 'all' &&
    !loadingStates &&
    selectedStateInfo !== null &&
    !selectedStateInfo.hasActiveBranches;

  const hasFallbackState =
    state !== 'all' && !states.some((s) => s.name.toLowerCase() === state.toLowerCase());

  const hasFallbackCity =
    city !== 'all' && !cities.some((c) => c.city.toLowerCase() === city.toLowerCase());

  const hasFallbackHub =
    locationId !== 'all' && !effectiveHubs.some((h) => h.id === locationId);

  return (
    <div data-testid="hub-selector" className={`space-y-2.5 ${className}`.trim()}>
      {showKeywordFilter && (
        <div className="relative">
          <Search
            className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            id={resolvedKeywordId}
            type="text"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="Filter hubs by name, hub code, or 6-digit PIN..."
            aria-label="Filter hubs by keyword or PIN code"
            className="w-full h-9 pl-8 pr-8 text-xs border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-2 focus:outline-blue-700"
          />
          {keyword && (
            <button
              type="button"
              onClick={() => {
                setKeyword('');
                setDebouncedKeyword('');
              }}
              aria-label="Clear hub keyword filter"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      <div
        className={`grid grid-cols-1 gap-3 ${
          showHubSelect ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
        }`}
      >
        <div>
          <label
            htmlFor={resolvedStateId}
            className="block text-xs font-medium text-slate-600 mb-1"
          >
            State / Union Territory
          </label>
          <select
            id={resolvedStateId}
            aria-label="Filter by state"
            value={state}
            disabled={loadingStates && states.length === 0}
            onChange={(e) => {
              const nextState = e.target.value;
              emitChange({
                state: nextState,
                city: 'all',
                locationId: 'all',
                hub: null,
              });
            }}
            className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 disabled:bg-slate-50 disabled:text-slate-400"
          >
            <option value="all">
              {loadingStates && states.length === 0
                ? 'Loading states...'
                : 'All States & UTs'}
            </option>
            {hasFallbackState && <option value={state}>{state}</option>}
            {states.map((s) => (
              <option key={s.code} value={s.name}>
                {s.name}
                {s.hasActiveBranches
                  ? ` (${s.activeBranchCount} ${s.activeBranchCount === 1 ? 'hub' : 'hubs'})`
                  : ''}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor={resolvedCityId}
            className="block text-xs font-medium text-slate-600 mb-1"
          >
            City
          </label>
          <select
            id={resolvedCityId}
            aria-label="Filter by city"
            value={city}
            disabled={state === 'all' || loadingCities}
            onChange={(e) => {
              const nextCity = e.target.value;
              emitChange({
                city: nextCity,
                locationId: 'all',
                hub: null,
              });
            }}
            className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 disabled:bg-slate-50 disabled:text-slate-500"
          >
            <option value="all">
              {state === 'all'
                ? 'Select a state first'
                : loadingCities
                  ? 'Loading cities...'
                  : `All Cities in ${state}`}
            </option>
            {hasFallbackCity && <option value={city}>{city}</option>}
            {cities.map((c) => (
              <option key={c.id} value={c.city}>
                {c.city}
                {c.hasActiveBranches
                  ? ` (${c.activeBranchCount} ${c.activeBranchCount === 1 ? 'hub' : 'hubs'})`
                  : ' (No active hubs)'}
              </option>
            ))}
          </select>
        </div>

        {showHubSelect && (
          <div>
            <label
              htmlFor={resolvedHubId}
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              <span className="inline-flex items-center gap-1.5">
                <span>{hasGpsSorting ? 'Pickup Hub (Nearest First)' : 'Pickup Hub'}</span>
                {effectiveLoadingHubs && (
                  <Loader2 className="w-3 h-3 animate-spin text-blue-700" aria-hidden="true" />
                )}
              </span>
            </label>
            <select
              id={resolvedHubId}
              aria-label="Filter by pickup hub"
              value={locationId}
              disabled={effectiveLoadingHubs && effectiveHubs.length === 0}
              onChange={(e) => {
                const nextId = e.target.value;
                const matched =
                  nextId === 'all' ? null : effectiveHubs.find((h) => h.id === nextId) ?? null;
                const patch: HubSelectionPatch = {
                  locationId: nextId,
                  hub: matched,
                };
                if (matched) {
                  if (state === 'all' && matched.state) {
                    patch.state = matched.state;
                  }
                  if (city === 'all' && matched.city) {
                    patch.city = matched.city;
                  }
                }
                emitChange(patch);
              }}
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 disabled:bg-slate-50 disabled:text-slate-500"
            >
              <option value="all">
                {effectiveLoadingHubs
                  ? 'Searching pickup hubs...'
                  : effectiveHubs.length === 0 && (state !== 'all' || city !== 'all' || hasGpsSorting)
                    ? 'No active hubs in selection'
                    : city !== 'all'
                      ? `All Hubs in ${city}`
                      : state !== 'all'
                        ? `All Hubs in ${state}`
                        : hasGpsSorting
                          ? 'All Matching Nearby Hubs'
                          : 'All Active Hubs'}
              </option>
              {hasFallbackHub && <option value={locationId}>{locationId}</option>}
              {effectiveHubs.map((hub) => (
                <option key={hub.id} value={hub.id}>
                  {hub.name}
                  {hub.hubCode ? ` [${hub.hubCode}]` : ''}
                  {` · ${formatHubTimeWindow(hub.openingTime, hub.closingTime)}`}
                  {typeof hub.distanceKm === 'number'
                    ? ` · ${formatDistanceKm(hub.distanceKm)}`
                    : ''}
                  {typeof hub.availableVehicleCount === 'number'
                    ? ` · ${hub.availableVehicleCount} ready`
                    : ''}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {errorMessage && (
        <p className="text-xs text-red-700" role="alert">
          {errorMessage}
        </p>
      )}

      {(hasCityWithoutBranches || hasStateWithoutBranches) && (
        <div
          role="status"
          className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 text-slate-700 rounded-lg flex items-start gap-2"
        >
          <Info className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            {hasCityWithoutBranches
              ? `No active pickup hubs available in this city. ${selectedCityInfo?.city} (${state}) is a supported expansion city — select a city marked with an active hub to view available vehicles.`
              : `No active pickup hubs are open in ${selectedStateInfo?.name} yet. Select a state marked with an active hub to browse available fleet.`}
          </span>
        </div>
      )}

      {selectedHub && selectedHubStatus && (
        <div
          data-testid="selected-hub-hours-banner"
          className="px-3 py-2.5 text-xs bg-blue-50/70 border border-blue-200 text-slate-800 rounded-lg flex flex-wrap items-start justify-between gap-3"
        >
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <MapPin className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <strong className="font-semibold text-slate-900">{selectedHub.name}</strong>
                {selectedHub.hubCode && (
                  <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold bg-white border border-blue-200 text-slate-700 rounded">
                    {selectedHub.hubCode}
                  </span>
                )}
                {selectedHub.isDemo && (
                  <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-amber-50 border border-amber-200 text-amber-800 rounded">
                    Demo Hub
                  </span>
                )}
                <span
                  className={`px-1.5 py-0.5 text-[10px] font-semibold rounded border ${
                    selectedHubStatus.isOpenNow
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-slate-100 border-slate-300 text-slate-700'
                  }`}
                >
                  {selectedHubStatus.statusLabel}
                </span>
              </div>
              <p className="text-slate-600 truncate sm:whitespace-normal">
                {selectedHub.address}
                {selectedHub.pinCode && !selectedHub.address.includes(selectedHub.pinCode)
                  ? ` — PIN ${selectedHub.pinCode}`
                  : ''}
                {typeof selectedHub.distanceKm === 'number'
                  ? ` · ${formatDistanceKm(selectedHub.distanceKm)} away`
                  : ''}
              </p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1 font-medium text-blue-900">
                  <Clock className="w-3.5 h-3.5 text-blue-700 shrink-0" aria-hidden="true" />
                  <span>{selectedHubStatus.businessHours}</span>
                </span>
                <span className="text-slate-500">· {selectedHubStatus.detailLabel}</span>
                {selectedHub.phone && (
                  <span className="inline-flex items-center gap-1 text-slate-600">
                    <Phone className="w-3 h-3 text-slate-400 shrink-0" aria-hidden="true" />
                    <span className="tabular-nums">{selectedHub.phone}</span>
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {showHubSelect && effectiveHubs.length > 0 && (
        <div
          data-testid="hub-business-hours-directory"
          className="border border-slate-200 rounded-lg bg-slate-50/70 p-2.5 space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
              <Clock className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
              <span>Operational Business Hours by Hub ({effectiveHubs.length})</span>
            </span>
            <span className="text-[10px] text-slate-500">
              Click any hub to filter fleet &amp; map
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 max-h-48 overflow-y-auto pr-0.5">
            {effectiveHubs.map((hub) => {
              const status = computeHubOperationalStatus(hub);
              const isSelected = locationId === hub.id;
              return (
                <button
                  key={hub.id}
                  type="button"
                  data-testid={`hub-hours-card-${hub.id}`}
                  aria-pressed={isSelected}
                  onClick={() => {
                    emitChange({
                      state: hub.state ?? state,
                      city: hub.city,
                      locationId: hub.id,
                      hub,
                    });
                  }}
                  className={`text-left p-2 rounded-lg border transition-colors cursor-pointer space-y-1 ${
                    isSelected
                      ? 'bg-blue-50 border-blue-600 ring-1 ring-blue-600/20'
                      : 'bg-white border-slate-200 hover:border-blue-400 hover:bg-blue-50/30'
                  }`}
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <span className="text-[11px] font-semibold text-slate-900 leading-tight line-clamp-1">
                      {hub.name}
                    </span>
                    <span
                      className={`shrink-0 px-1.5 py-0.5 text-[10px] font-semibold rounded border ${
                        status.isOpenNow
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-slate-100 border-slate-300 text-slate-600'
                      }`}
                    >
                      {status.statusLabel}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 text-[11px] font-medium text-blue-800 tabular-nums">
                    <Clock className="w-3 h-3 text-blue-700 shrink-0" aria-hidden="true" />
                    <span className="truncate">{status.formattedWindow}</span>
                  </div>
                  <div className="flex items-center justify-between gap-1 text-[10px] text-slate-500">
                    <span className="truncate">{status.operatingDays}</span>
                    {hub.hubCode && (
                      <span className="font-mono text-slate-600 shrink-0">{hub.hubCode}</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {(() => {
        const visualSection = (
          <div className="space-y-2.5">
            {selectedHub && (
              <HubGpsDistanceCard
                hub={selectedHub}
                userCoords={effectiveUserCoords}
                onUserCoordsDetected={handleUserCoordsDetected}
                travelMode={travelMode}
                onTravelModeChange={setTravelMode}
                onRouteStateChange={setRouteState}
              />
            )}

            {showMap && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
                    <MapIcon className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
                    <span>
                      Visual Hub Locator (
                      {effectiveLoadingHubs
                        ? 'updating...'
                        : `${effectiveHubs.length} ${effectiveHubs.length === 1 ? 'hub' : 'hubs'}`}
                      )
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setMapOpen((prev) => !prev)}
                    aria-expanded={mapOpen}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md cursor-pointer transition-colors"
                  >
                    {mapOpen ? (
                      <>
                        <EyeOff className="w-3 h-3" aria-hidden="true" />
                        <span>Hide Map</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3 h-3" aria-hidden="true" />
                        <span>Show Map</span>
                      </>
                    )}
                  </button>
                </div>

                {mapOpen && (
                  <HubSelectorMap
                    hubs={effectiveHubs}
                    selectedHubId={locationId !== 'all' ? locationId : null}
                    selectedState={state}
                    selectedCity={city}
                    userCoords={effectiveUserCoords}
                    activeRoute={selectedHub ? routeState.routeInstance : null}
                    routeSummary={selectedHub ? routeState.summary : null}
                    loading={effectiveLoadingHubs}
                    heightClassName={mapHeightClassName}
                    onSelectHub={(hub) => {
                      emitChange({
                        state: hub.state ?? state,
                        city: hub.city,
                        locationId: hub.id,
                        hub,
                      });
                    }}
                  />
                )}

                <MapsGroundingAssistant
                  hub={selectedHub ?? (effectiveHubs.length === 1 ? effectiveHubs[0] : null)}
                  state={state !== 'all' ? state : undefined}
                  city={city !== 'all' ? city : undefined}
                />
              </div>
            )}
          </div>
        );

        if (mapsApiKey && !existingApiProvider) {
          return (
            <APIProvider
              apiKey={mapsApiKey}
              libraries={['marker', 'routes']}
              language="en"
              region="IN"
            >
              {visualSection}
            </APIProvider>
          );
        }

        return visualSection;
      })()}
    </div>
  );
}
