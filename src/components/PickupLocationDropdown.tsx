import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  Loader2,
  MapPin,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import {
  NO_ACTIVE_HUBS_CITY_MESSAGE,
  describeCityHubAvailability,
  formatHubSubtitle,
  formatHubTriggerLabel,
} from '../shared/locationSelection.ts';
import type {
  IndianCitySummary,
  IndianStateSummary,
  RentalLocation,
} from '../shared/types.ts';

export interface PickupLocationChange {
  locationId: string;
  state: string;
  city: string;
  location?: RentalLocation | null;
}

interface PickupLocationDropdownProps {
  id: string;
  value: string;
  stateValue?: string;
  cityValue?: string;
  allValue?: string;
  allLabel?: string;
  size?: 'sm' | 'md';
  initialLocations?: RentalLocation[];
  onChange: (next: PickupLocationChange) => void;
  ariaLabel?: string;
}

export function PickupLocationDropdown({
  id,
  value,
  stateValue = 'all',
  cityValue = 'all',
  allValue = 'all',
  allLabel = 'All Pickup Hubs',
  size = 'md',
  initialLocations = [],
  onChange,
  ariaLabel = 'Pickup Location',
}: PickupLocationDropdownProps) {
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [open, setOpen] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [debouncedKeyword, setDebouncedKeyword] = useState('');

  const [activeHubs, setActiveHubs] = useState<RentalLocation[]>(initialLocations);
  const [states, setStates] = useState<IndianStateSummary[]>([]);
  const [cities, setCities] = useState<IndianCitySummary[]>([]);
  const [cityHubs, setCityHubs] = useState<RentalLocation[]>([]);

  const [searchHubs, setSearchHubs] = useState<RentalLocation[]>([]);
  const [searchCities, setSearchCities] = useState<IndianCitySummary[]>([]);

  const [browseState, setBrowseState] = useState<string | null>(null);
  const [browseCity, setBrowseCity] = useState<IndianCitySummary | null>(null);

  const [loadingRoot, setLoadingRoot] = useState(false);
  const [loadingCities, setLoadingCities] = useState(false);
  const [loadingCityHubs, setLoadingCityHubs] = useState(false);
  const [loadingSearch, setLoadingSearch] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  useEffect(() => {
    if (initialLocations.length > 0) {
      setActiveHubs(initialLocations);
    }
  }, [initialLocations]);

  const loadRootData = useCallback(async (signal?: AbortSignal) => {
    setLoadingRoot(true);
    setErrorMessage(null);
    try {
      const [hubsRes, statesRes] = await Promise.all([
        apiFetch<{ locations: RentalLocation[] }>('/api/locations', { signal }),
        apiFetch<{ states: IndianStateSummary[] }>('/api/locations/states', { signal }),
      ]);
      if (signal?.aborted) return;
      setActiveHubs(Array.isArray(hubsRes.locations) ? hubsRes.locations : []);
      setStates(Array.isArray(statesRes.states) ? statesRes.states : []);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to load pickup locations from the server.',
      );
    } finally {
      if (!signal?.aborted) {
        setLoadingRoot(false);
      }
    }
  }, []);

  // Fetch latest root states & active hubs whenever the dropdown opens
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void loadRootData(controller.signal);
    const focusTimer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 30);
    return () => {
      controller.abort();
      window.clearTimeout(focusTimer);
    };
  }, [open, loadRootData]);

  // Load cities for the drilled-in state
  useEffect(() => {
    if (!open || !browseState) {
      setCities([]);
      return;
    }
    const controller = new AbortController();
    setLoadingCities(true);
    setErrorMessage(null);

    const qs = new URLSearchParams({ state: browseState });
    apiFetch<{ cities: IndianCitySummary[] }>(`/api/locations/cities?${qs.toString()}`, {
      signal: controller.signal,
    })
      .then((res) => {
        if (controller.signal.aborted) return;
        setCities(Array.isArray(res.cities) ? res.cities : []);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setCities([]);
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to load cities for the selected state.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingCities(false);
        }
      });

    return () => controller.abort();
  }, [open, browseState, retryNonce]);

  // Load hubs for the drilled-in city
  useEffect(() => {
    if (!open || !browseState || !browseCity) {
      setCityHubs([]);
      return;
    }
    const controller = new AbortController();
    setLoadingCityHubs(true);
    setErrorMessage(null);

    const qs = new URLSearchParams({
      state: browseState,
      city: browseCity.city,
    });
    apiFetch<{ locations: RentalLocation[] }>(`/api/locations?${qs.toString()}`, {
      signal: controller.signal,
    })
      .then((res) => {
        if (controller.signal.aborted) return;
        setCityHubs(Array.isArray(res.locations) ? res.locations : []);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setCityHubs([]);
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to load pickup hubs for this city.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingCityHubs(false);
        }
      });

    return () => controller.abort();
  }, [open, browseState, browseCity, retryNonce]);

  // Debounce keyword search input
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedKeyword(keyword.trim());
    }, 180);
    return () => window.clearTimeout(timer);
  }, [keyword]);

  // Query /api/locations/search?keyword=...
  useEffect(() => {
    if (!open || !debouncedKeyword) {
      setSearchHubs([]);
      setSearchCities([]);
      setLoadingSearch(false);
      return;
    }
    const controller = new AbortController();
    setLoadingSearch(true);
    setErrorMessage(null);

    const qs = new URLSearchParams({ keyword: debouncedKeyword });
    apiFetch<{ branches: RentalLocation[]; cities: IndianCitySummary[] }>(
      `/api/locations/search?${qs.toString()}`,
      { signal: controller.signal },
    )
      .then((res) => {
        if (controller.signal.aborted) return;
        setSearchHubs(Array.isArray(res.branches) ? res.branches : []);
        setSearchCities(Array.isArray(res.cities) ? res.cities : []);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setSearchHubs([]);
        setSearchCities([]);
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to search pickup locations.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingSearch(false);
        }
      });

    return () => controller.abort();
  }, [open, debouncedKeyword, retryNonce]);

  // Close on click outside or Escape
  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const knownLocations = useMemo(() => {
    const map = new Map<string, RentalLocation>();
    for (const loc of [...initialLocations, ...activeHubs, ...cityHubs, ...searchHubs]) {
      map.set(loc.id, loc);
    }
    return Array.from(map.values());
  }, [initialLocations, activeHubs, cityHubs, searchHubs]);

  const triggerLabel = useMemo(
    () =>
      formatHubTriggerLabel(
        {
          locationId: value,
          state: stateValue,
          city: cityValue,
        },
        knownLocations,
        allValue,
        allLabel,
      ),
    [value, stateValue, cityValue, knownLocations, allValue, allLabel],
  );

  const handleSelectAll = () => {
    onChange({
      locationId: allValue,
      state: 'all',
      city: 'all',
      location: null,
    });
    setOpen(false);
  };

  const handleSelectHub = (loc: RentalLocation) => {
    onChange({
      locationId: loc.id,
      state: loc.state ?? 'all',
      city: loc.city,
      location: loc,
    });
    setOpen(false);
  };

  const handleOpenCityFromSearch = (citySummary: IndianCitySummary) => {
    setKeyword('');
    setDebouncedKeyword('');
    setBrowseState(citySummary.state);
    setBrowseCity(citySummary);
  };

  const handleRetry = () => {
    setErrorMessage(null);
    if (debouncedKeyword || browseState || browseCity) {
      setRetryNonce((prev) => prev + 1);
      return;
    }
    void loadRootData();
  };

  const triggerHeight = size === 'sm' ? 'h-10' : 'h-11';
  const isSearching = debouncedKeyword.length > 0;
  const isLoadingAny = loadingRoot || loadingCities || loadingCityHubs || loadingSearch;

  return (
    <div ref={rootRef} className="relative w-full">
      <button
        id={id}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((prev) => !prev)}
        className={`w-full ${triggerHeight} px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-2 focus:outline-blue-700 flex items-center justify-between gap-2 text-left cursor-pointer`}
      >
        <span className="truncate">{triggerLabel}</span>
        <ChevronDown
          className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-busy={isLoadingAny}
          aria-label="Select Indian State, City, and Active Pickup Hub"
          className="absolute left-0 mt-1.5 z-50 w-full sm:w-[27rem] max-w-[calc(100vw-2rem)] bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden"
        >
          {/* Search Input Header */}
          <div className="p-2.5 border-b border-slate-200 bg-slate-50/80 space-y-2">
            <div className="relative">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="text"
                role="searchbox"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="Search state, city, hub, or PIN..."
                aria-label="Search pickup locations by state, city, or hub name"
                className="w-full h-9 pl-8 pr-8 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-2 focus:outline-blue-700"
              />
              {keyword && (
                <button
                  type="button"
                  onClick={() => {
                    setKeyword('');
                    setDebouncedKeyword('');
                  }}
                  aria-label="Clear location search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            {!isSearching && browseState && (
              <div className="flex items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    if (browseCity) {
                      setBrowseCity(null);
                    } else {
                      setBrowseState(null);
                    }
                  }}
                  className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:text-blue-900 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{browseCity ? `Back to ${browseState}` : 'All 36 States & UTs'}</span>
                </button>
                <span className="text-[11px] font-medium text-slate-500 truncate">
                  {browseCity ? `${browseCity.city}, ${browseState}` : browseState}
                </span>
              </div>
            )}
          </div>

          {/* Error State */}
          {errorMessage && (
            <div
              role="alert"
              className="m-2.5 p-2.5 text-xs bg-red-50 border border-red-200 text-red-800 rounded-lg flex items-center justify-between gap-2"
            >
              <span className="flex items-start gap-1.5 min-w-0">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{errorMessage}</span>
              </span>
              <button
                type="button"
                onClick={handleRetry}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-white border border-red-200 rounded hover:bg-red-100 shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" aria-hidden="true" />
                Retry
              </button>
            </div>
          )}

          {/* Scrollable Results / Navigation Body */}
          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
            {/* Search Results View */}
            {isSearching ? (
              loadingSearch ? (
                <div role="status" className="py-8 px-4 flex items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-700" aria-hidden="true" />
                  <span>Searching Pan-India locations...</span>
                </div>
              ) : errorMessage && searchHubs.length === 0 && searchCities.length === 0 ? null : searchHubs.length === 0 && searchCities.length === 0 ? (
                <div role="status" className="py-6 px-4 text-center text-xs text-slate-600">
                  No matching Indian states, cities, or active pickup hubs found for &ldquo;{debouncedKeyword}&rdquo;.
                </div>
              ) : (
                <div>
                  {searchHubs.length > 0 && (
                    <div className="p-2">
                      <p className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        Active Pickup Hubs ({searchHubs.length})
                      </p>
                      <div className="space-y-1">
                        {searchHubs.map((loc) => (
                          <button
                            key={loc.id}
                            type="button"
                            onClick={() => handleSelectHub(loc)}
                            className={`w-full text-left p-2.5 rounded-lg transition-colors flex items-start justify-between gap-2 cursor-pointer ${
                              value === loc.id
                                ? 'bg-blue-50 border border-blue-200'
                                : 'hover:bg-slate-50 border border-transparent'
                            }`}
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p className="text-xs font-semibold text-slate-900">
                                  {loc.name}
                                </p>
                                {loc.hubCode && (
                                  <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold bg-slate-100 text-slate-700 border border-slate-200 rounded">
                                    {loc.hubCode}
                                  </span>
                                )}
                                {loc.isDemo && (
                                  <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 rounded">
                                    Demo
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-600 leading-snug">
                                {formatHubSubtitle(loc)}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {loc.district && loc.district !== loc.city ? `${loc.district} · ` : ''}
                                {loc.city}{loc.state ? `, ${loc.state}` : ''} · {loc.hours}
                              </p>
                              {loc.availableVehicleCategories && loc.availableVehicleCategories.length > 0 && (
                                <p className="text-[10px] text-slate-500 uppercase tracking-wide">
                                  {loc.availableVehicleCategories.slice(0, 4).join(' · ')}
                                  {loc.availableVehicleCategories.length > 4
                                    ? ` +${loc.availableVehicleCategories.length - 4}`
                                    : ''}
                                </p>
                              )}
                            </div>
                            <span className="shrink-0 text-[11px] font-mono font-semibold text-emerald-700 tabular-nums">
                              {loc.availableVehicleCount ?? loc.vehicleCount ?? 0} ready
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {searchCities.length > 0 && (
                    <div className="p-2 border-t border-slate-100">
                      <p className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        Supported Cities ({searchCities.length})
                      </p>
                      <div className="space-y-1">
                        {searchCities.map((c) => {
                          const info = describeCityHubAvailability(c);
                          return (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => handleOpenCityFromSearch(c)}
                              className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-slate-50 flex items-center justify-between gap-2 cursor-pointer"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-slate-900">
                                  {c.city} <span className="font-normal text-slate-500">· {c.state}</span>
                                </p>
                                <p className="text-[11px] text-slate-500">
                                  {info.emptyNotice ?? info.statusLabel}
                                </p>
                              </div>
                              <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )
            ) : browseCity && browseState ? (
              /* City -> Active Hubs Drill-down */
              loadingCityHubs ? (
                <div role="status" className="py-8 px-4 flex items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-700" aria-hidden="true" />
                  <span>Loading pickup hubs in {browseCity.city}...</span>
                </div>
              ) : errorMessage && cityHubs.length === 0 ? null : cityHubs.length === 0 ? (
                <div role="status" className="p-5 text-center space-y-2">
                  <p className="text-xs font-semibold text-slate-900">
                    {browseCity.city}, {browseState}
                  </p>
                  <p className="text-xs text-slate-600">{NO_ACTIVE_HUBS_CITY_MESSAGE}</p>
                  <button
                    type="button"
                    onClick={() => setBrowseCity(null)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer"
                  >
                    Choose another city
                  </button>
                </div>
              ) : (
                <div className="p-2 space-y-1">
                  <p className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Active Pickup Hubs in {browseCity.city}
                  </p>
                  {cityHubs.map((loc) => (
                    <button
                      key={loc.id}
                      type="button"
                      onClick={() => handleSelectHub(loc)}
                      className={`w-full text-left p-2.5 rounded-lg transition-colors flex items-start justify-between gap-2 cursor-pointer ${
                        value === loc.id
                          ? 'bg-blue-50 border border-blue-200'
                          : 'hover:bg-slate-50 border border-transparent'
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="text-xs font-semibold text-slate-900">{loc.name}</p>
                          {loc.hubCode && (
                            <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold bg-slate-100 text-slate-700 border border-slate-200 rounded">
                              {loc.hubCode}
                            </span>
                          )}
                          {loc.isDemo && (
                            <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 rounded">
                              Demo
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-600 leading-snug">
                          {formatHubSubtitle(loc)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {loc.district && loc.district !== loc.city ? `${loc.district} · ` : ''}
                          {loc.hours} · {loc.phone}
                        </p>
                      </div>
                      <span className="shrink-0 text-[11px] font-mono font-semibold text-emerald-700 tabular-nums">
                        {loc.availableVehicleCount ?? loc.vehicleCount ?? 0} ready
                      </span>
                    </button>
                  ))}
                </div>
              )
            ) : browseState ? (
              /* State -> Supported Cities Drill-down */
              loadingCities ? (
                <div role="status" className="py-8 px-4 flex items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-700" aria-hidden="true" />
                  <span>Loading cities in {browseState}...</span>
                </div>
              ) : errorMessage && cities.length === 0 ? null : cities.length === 0 ? (
                <div role="status" className="p-5 text-center space-y-2">
                  <p className="text-xs text-slate-600">
                    No active pickup hubs available in {browseState} yet.
                  </p>
                  <button
                    type="button"
                    onClick={() => setBrowseState(null)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer"
                  >
                    Browse other states
                  </button>
                </div>
              ) : (
                <div className="p-2 space-y-1">
                  <p className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Cities in {browseState}
                  </p>
                  {cities.map((c) => {
                    const availability = describeCityHubAvailability(c);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setBrowseCity(c)}
                        className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-slate-50 flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900">{c.city}</p>
                          <p
                            className={`text-[11px] ${
                              availability.selectable ? 'text-emerald-700 font-medium' : 'text-slate-500'
                            }`}
                          >
                            {availability.statusLabel}
                          </p>
                        </div>
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                      </button>
                    );
                  })}
                </div>
              )
            ) : (
              /* Root View: Reset + Active Hubs + All 36 States & UTs */
              <div>
                <div className="p-2">
                  <button
                    type="button"
                    onClick={handleSelectAll}
                    className={`w-full text-left px-2.5 py-2 rounded-lg flex items-center justify-between gap-2 cursor-pointer ${
                      value === allValue
                        ? 'bg-blue-50 border border-blue-200 text-blue-900'
                        : 'hover:bg-slate-50 border border-transparent text-slate-800'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2 text-xs font-semibold">
                      <Building2 className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
                      {allLabel}
                    </span>
                    {value === allValue && (
                      <Check className="w-3.5 h-3.5 text-blue-700 shrink-0" aria-hidden="true" />
                    )}
                  </button>
                </div>

                {loadingRoot && states.length === 0 ? (
                  <div role="status" className="py-8 px-4 flex items-center justify-center gap-2 text-xs text-slate-500">
                    <Loader2 className="w-4 h-4 animate-spin text-blue-700" aria-hidden="true" />
                    <span>Loading Pan-India pickup locations...</span>
                  </div>
                ) : errorMessage && activeHubs.length === 0 && states.length === 0 ? null : (
                  <>
                    {/* Active Pickup Hubs */}
                    <div className="p-2">
                      <div className="px-2 py-1 flex items-center justify-between">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                          Active Pickup Hubs ({activeHubs.length})
                        </p>
                        {loadingRoot && (
                          <span role="status" className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                            <Loader2 className="w-3 h-3 animate-spin text-blue-700" aria-hidden="true" />
                            <span>Updating...</span>
                          </span>
                        )}
                      </div>
                      {activeHubs.length === 0 ? (
                        <p role="status" className="px-2.5 py-2 text-xs text-slate-500">
                          No active pickup hubs available.
                        </p>
                      ) : (
                        <div className="space-y-1">
                          {activeHubs.map((loc) => (
                            <button
                              key={loc.id}
                              type="button"
                              onClick={() => handleSelectHub(loc)}
                              className={`w-full text-left p-2.5 rounded-lg transition-colors flex items-start justify-between gap-2 cursor-pointer ${
                                value === loc.id
                                  ? 'bg-blue-50 border border-blue-200'
                                  : 'hover:bg-slate-50 border border-transparent'
                              }`}
                            >
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                                    <MapPin className="w-3.5 h-3.5 text-blue-700 shrink-0" aria-hidden="true" />
                                    <span className="truncate">{loc.name}</span>
                                  </p>
                                  {loc.hubCode && (
                                    <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold bg-slate-100 text-slate-700 border border-slate-200 rounded">
                                      {loc.hubCode}
                                    </span>
                                  )}
                                  {loc.isDemo && (
                                    <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 rounded">
                                      Demo
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-slate-600 leading-snug pl-5">
                                  {formatHubSubtitle(loc)}
                                </p>
                                <p className="text-[11px] text-slate-500 pl-5">
                                  {loc.district && loc.district !== loc.city ? `${loc.district} · ` : ''}
                                  {loc.city}{loc.state ? `, ${loc.state}` : ''} · {loc.hours}
                                </p>
                              </div>
                              <span className="shrink-0 text-[11px] font-mono font-semibold text-emerald-700 tabular-nums">
                                {loc.availableVehicleCount ?? loc.vehicleCount ?? 0} ready
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Pan-India States & UTs */}
                    {states.length > 0 && (
                      <div className="p-2">
                        <p className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                          Browse by State &amp; UT ({states.length})
                        </p>
                        <div className="space-y-0.5">
                          {states.map((st) => (
                            <button
                              key={st.code}
                              type="button"
                              onClick={() => {
                                setBrowseState(st.name);
                                setBrowseCity(null);
                              }}
                              className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-slate-50 flex items-center justify-between gap-2 cursor-pointer"
                            >
                              <div className="min-w-0">
                                <span className="text-xs font-medium text-slate-900">
                                  {st.name}
                                </span>
                                {st.unionTerritory && (
                                  <span className="ml-1.5 text-[10px] font-semibold text-slate-500 uppercase">
                                    UT
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span
                                  className={`text-[11px] ${
                                    st.hasActiveBranches
                                      ? 'font-semibold text-emerald-700'
                                      : 'text-slate-400'
                                  }`}
                                >
                                  {st.hasActiveBranches
                                    ? `${st.activeBranchCount} ${st.activeBranchCount === 1 ? 'hub' : 'hubs'}`
                                    : '0 hubs'}
                                </span>
                                <ChevronRight className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
