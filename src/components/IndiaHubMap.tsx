import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import {
  Building2,
  CheckCircle2,
  Clock,
  Layers,
  MapPin,
  Minus,
  Navigation,
  Phone,
  Plus,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import {
  HUB_CATEGORY_OPTIONS,
  filterHubsByCriteria,
  filterMappableHubs,
  summarizeStateCoverage,
} from '../shared/hubMap.ts';
import type { IndianStateSummary, RentalLocation } from '../shared/types.ts';

// Clockwise exterior ring required by d3-geo spherical polygon convention
const INDIA_OUTLINE_GEOJSON: GeoJSON.Feature<GeoJSON.Polygon> = {
  type: 'Feature',
  properties: { name: 'India' },
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [68.18, 23.65],
        [70.9, 24.75],
        [70.2, 27.9],
        [73.9, 30.2],
        [75.4, 32.5],
        [77.8, 35.4],
        [79.6, 31.1],
        [81.1, 28.9],
        [84.5, 27.4],
        [88.1, 27.1],
        [89.8, 26.8],
        [92.7, 27.9],
        [96.9, 28.1],
        [95.4, 26.3],
        [94.2, 24.1],
        [92.8, 22.8],
        [91.4, 23.6],
        [89.0, 21.7],
        [86.9, 20.6],
        [84.9, 19.1],
        [82.3, 17.0],
        [80.3, 15.3],
        [80.28, 13.08],
        [79.85, 10.3],
        [78.9, 9.2],
        [77.54, 8.08],
        [76.2, 9.95],
        [74.85, 12.85],
        [73.8, 15.4],
        [72.82, 19.05],
        [72.6, 21.2],
        [70.4, 20.9],
        [69.0, 22.3],
        [68.18, 23.65],
      ],
    ],
  },
};

interface IndiaHubMapProps {
  hubs?: RentalLocation[];
  selectedHubId?: string | null;
  onSelectHub?: (hub: RentalLocation) => void;
  selectActionLabel?: string;
  compact?: boolean;
  title?: string;
}

export function IndiaHubMap({
  hubs: providedHubs,
  selectedHubId = null,
  onSelectHub,
  selectActionLabel = 'Select This Pickup Hub',
  compact = false,
  title = 'PRUVO India Pickup Hub Network',
}: IndiaHubMapProps) {
  const mapBoxRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const zoomBehaviorRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);

  const [mapSize, setMapSize] = useState({ width: 680, height: compact ? 340 : 440 });
  const [zoomTransform, setZoomTransform] = useState<d3.ZoomTransform>(() => d3.zoomIdentity);

  const [fetchedHubs, setFetchedHubs] = useState<RentalLocation[]>([]);
  const [states, setStates] = useState<IndianStateSummary[]>([]);
  const [loading, setLoading] = useState(!providedHubs);
  const [error, setError] = useState<string | null>(null);

  const [stateFilter, setStateFilter] = useState('all');
  const [cityFilter, setCityFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [keyword, setKeyword] = useState('');
  const [activeHubId, setActiveHubId] = useState<string | null>(selectedHubId);

  useEffect(() => {
    if (selectedHubId) {
      setActiveHubId(selectedHubId);
    }
  }, [selectedHubId]);

  const loadHubData = useCallback(async () => {
    setError(null);
    if (!providedHubs) setLoading(true);
    try {
      const [hubsRes, statesRes] = await Promise.all([
        providedHubs
          ? Promise.resolve({ hubs: providedHubs })
          : apiFetch<{ hubs: RentalLocation[] }>('/api/hubs'),
        apiFetch<{ states: IndianStateSummary[] }>('/api/hubs/states'),
      ]);
      if (!providedHubs) {
        setFetchedHubs(Array.isArray(hubsRes.hubs) ? hubsRes.hubs : []);
      }
      setStates(Array.isArray(statesRes.states) ? statesRes.states : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load India hub directory.');
    } finally {
      setLoading(false);
    }
  }, [providedHubs]);

  useEffect(() => {
    void loadHubData();
  }, [loadHubData]);

  const allHubs = useMemo(
    () => (providedHubs ? providedHubs : fetchedHubs),
    [providedHubs, fetchedHubs],
  );

  const availableCities = useMemo(() => {
    const relevant =
      stateFilter === 'all'
        ? allHubs
        : allHubs.filter((h) => (h.state ?? '').toLowerCase() === stateFilter.toLowerCase());
    return Array.from(new Set(relevant.map((h) => h.city).filter(Boolean))).sort((a, b) =>
      a.localeCompare(b),
    );
  }, [allHubs, stateFilter]);

  const filteredHubs = useMemo(
    () =>
      filterHubsByCriteria(allHubs, {
        state: stateFilter,
        city: cityFilter,
        category: categoryFilter,
        keyword,
      }),
    [allHubs, stateFilter, cityFilter, categoryFilter, keyword],
  );

  // Strictly plot only hubs that have valid stored database coordinates
  const mappableHubs = useMemo(() => filterMappableHubs(filteredHubs), [filteredHubs]);
  const unplottedCount = filteredHubs.length - mappableHubs.length;

  useEffect(() => {
    if (filteredHubs.length === 0) {
      setActiveHubId(null);
      return;
    }
    if (activeHubId && filteredHubs.some((h) => h.id === activeHubId)) {
      return;
    }
    setActiveHubId(mappableHubs[0]?.id ?? filteredHubs[0]?.id ?? null);
  }, [filteredHubs, mappableHubs, activeHubId]);

  const activeHub = useMemo(
    () => filteredHubs.find((h) => h.id === activeHubId) ?? null,
    [filteredHubs, activeHubId],
  );

  const coverage = useMemo(() => summarizeStateCoverage(states), [states]);

  useEffect(() => {
    const el = mapBoxRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      const nextW = Math.floor(rect.width);
      const nextH = Math.floor(rect.height);
      if (nextW > 120 && nextH > 120) {
        setMapSize((prev) =>
          prev.width === nextW && prev.height === nextH ? prev : { width: nextW, height: nextH },
        );
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const projection = useMemo(() => {
    const padX = 28;
    const padY = 24;
    return d3
      .geoMercator()
      .fitExtent(
        [
          [padX, padY],
          [mapSize.width - padX, mapSize.height - padY],
        ],
        INDIA_OUTLINE_GEOJSON,
      );
  }, [mapSize.width, mapSize.height]);

  const geoPath = useMemo(() => d3.geoPath(projection), [projection]);
  const indiaPath = useMemo(() => geoPath(INDIA_OUTLINE_GEOJSON), [geoPath]);
  const graticulePath = useMemo(() => {
    const graticule = d3
      .geoGraticule()
      .extent([
        [64, 6],
        [100, 38],
      ])
      .step([4, 4]);
    return geoPath(graticule());
  }, [geoPath]);

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const svg = d3.select(svgEl);
    const zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.85, 7])
      .on('zoom', (event: d3.D3ZoomEvent<SVGSVGElement, unknown>) => {
        setZoomTransform(event.transform);
      });
    zoomBehaviorRef.current = zoom;
    svg.call(zoom);
    return () => {
      svg.on('.zoom', null);
    };
  }, []);

  const handleZoomBy = (factor: number) => {
    const svgEl = svgRef.current;
    const zoom = zoomBehaviorRef.current;
    if (!svgEl || !zoom) return;
    d3.select(svgEl).transition().duration(200).call(zoom.scaleBy, factor);
  };

  const handleResetView = () => {
    const svgEl = svgRef.current;
    const zoom = zoomBehaviorRef.current;
    if (!svgEl || !zoom) return;
    d3.select(svgEl).transition().duration(220).call(zoom.transform, d3.zoomIdentity);
  };

  const resetFilters = () => {
    setStateFilter('all');
    setCityFilter('all');
    setCategoryFilter('all');
    setKeyword('');
  };

  return (
    <section
      aria-label="India Rental Hub Network Map"
      data-testid="india-hub-map"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs"
    >
      {/* Header + Coverage Metrics */}
      <div className="px-4 sm:px-5 py-3.5 bg-slate-50/80 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base sm:text-lg font-bold text-slate-900">{title}</h2>
            <span className="px-2 py-0.5 text-[11px] font-semibold bg-blue-50 text-blue-800 border border-blue-200 rounded">
              {mappableHubs.length} Plotted Hub{mappableHubs.length === 1 ? '' : 's'}
            </span>
            {coverage.totalStatesAndUTs > 0 && (
              <span className="px-2 py-0.5 text-[11px] font-medium bg-white text-slate-600 border border-slate-200 rounded">
                {coverage.statesWithActiveHubs} / {coverage.totalStatesAndUTs} States &amp; UTs Active
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-600">
            Click any operational hub marker on the map to inspect hub code, timings, categories, and ready fleet.
          </p>
        </div>

        {(stateFilter !== 'all' || cityFilter !== 'all' || categoryFilter !== 'all' || keyword) && (
          <button
            type="button"
            onClick={resetFilters}
            className="self-start lg:self-auto inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Reset Filters
          </button>
        )}
      </div>

      {/* Filter Bar */}
      <div className="p-3.5 border-b border-slate-200 bg-white grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="relative">
          <Search
            className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="Search city, PIN, hub code..."
            aria-label="Filter hubs by keyword, hub code, or PIN"
            className="w-full h-9 pl-8 pr-7 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-2 focus:outline-blue-700"
          />
          {keyword && (
            <button
              type="button"
              onClick={() => setKeyword('')}
              aria-label="Clear hub map search"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <div>
          <label htmlFor="hub-map-state" className="sr-only">
            Filter by Indian State or UT
          </label>
          <select
            id="hub-map-state"
            aria-label="Filter map hubs by State or UT"
            value={stateFilter}
            onChange={(e) => {
              setStateFilter(e.target.value);
              setCityFilter('all');
            }}
            className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900"
          >
            <option value="all">All States &amp; UTs</option>
            {states.map((st) => (
              <option key={st.code} value={st.name}>
                {st.name}
                {st.hasActiveBranches ? ` (${st.activeBranchCount})` : ' (0 hubs)'}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="hub-map-city" className="sr-only">
            Filter by City
          </label>
          <select
            id="hub-map-city"
            aria-label="Filter map hubs by city"
            value={cityFilter}
            onChange={(e) => setCityFilter(e.target.value)}
            className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900"
          >
            <option value="all">All Operational Cities</option>
            {availableCities.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="hub-map-category" className="sr-only">
            Filter by Vehicle Category
          </label>
          <select
            id="hub-map-category"
            aria-label="Filter map hubs by vehicle category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900"
          >
            <option value="all">All Vehicle Categories</option>
            {HUB_CATEGORY_OPTIONS.map((cat) => (
              <option key={cat.slug} value={cat.slug}>
                {cat.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div role="alert" className="px-4 py-2.5 text-xs bg-red-50 border-b border-red-200 text-red-800">
          {error}
        </div>
      )}

      {/* Map + Details Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* Left: Interactive D3 Map */}
        <div className="lg:col-span-7 flex flex-col border-b lg:border-b-0 lg:border-r border-slate-200">
          <div
            ref={mapBoxRef}
            className={`relative ${compact ? 'h-[320px] sm:h-[360px]' : 'h-[360px] sm:h-[440px]'} bg-gradient-to-br from-sky-50 via-slate-50 to-blue-50/70 overflow-hidden select-none`}
          >
            <svg
              ref={svgRef}
              width={mapSize.width}
              height={mapSize.height}
              viewBox={`0 0 ${mapSize.width} ${mapSize.height}`}
              className="w-full h-full touch-none cursor-grab active:cursor-grabbing"
              role="img"
              aria-label="Interactive geographic map of operational PRUVO hubs across India"
            >
              <g transform={zoomTransform.toString()}>
                {indiaPath && (
                  <path
                    d={indiaPath}
                    fill="#ffffff"
                    fillOpacity={0.96}
                    stroke="#64748b"
                    strokeWidth={1.3 / zoomTransform.k}
                    className="pointer-events-none"
                  />
                )}
                {graticulePath && (
                  <path
                    d={graticulePath}
                    fill="none"
                    stroke="#cbd5e1"
                    strokeOpacity={0.5}
                    strokeWidth={0.75 / zoomTransform.k}
                    className="pointer-events-none"
                  />
                )}

                {(() => {
                  const placedMarkers: Array<{
                    hub: (typeof mappableHubs)[number];
                    pt: [number, number];
                    labelBelow: boolean;
                  }> = [];

                  for (const hub of mappableHubs) {
                    const pt = projection([hub.lng, hub.lat]);
                    if (!pt) continue;
                    const collidesAbove = placedMarkers.some(
                      (prev) =>
                        !prev.labelBelow &&
                        Math.abs(prev.pt[0] - pt[0]) < 72 &&
                        Math.abs(prev.pt[1] - pt[1]) < 26,
                    );
                    placedMarkers.push({ hub, pt, labelBelow: collidesAbove });
                  }

                  return placedMarkers.map(({ hub, pt, labelBelow }) => {
                    const isSelected = activeHub?.id === hub.id;
                    const invK = 1 / zoomTransform.k;
                    const readyCount = hub.availableVehicleCount ?? hub.vehicleCount ?? 0;
                    const labelY = labelBelow ? (isSelected ? 20 : 18) : isSelected ? -13 : -11;

                    return (
                      <g
                        key={hub.id}
                        transform={`translate(${pt[0]}, ${pt[1]}) scale(${invK})`}
                        className="cursor-pointer focus:outline-none"
                        role="button"
                        tabIndex={0}
                        aria-label={`Inspect ${hub.name} in ${hub.city}, ${hub.state ?? 'India'}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveHubId(hub.id);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setActiveHubId(hub.id);
                          }
                        }}
                      >
                        <circle cy={labelBelow ? 4 : -4} r={18} fill="transparent" />
                        {isSelected && (
                          <circle
                            r={16}
                            fill="#1d4ed8"
                            fillOpacity={0.18}
                            stroke="#1d4ed8"
                            strokeWidth={1.5}
                          />
                        )}
                        <circle
                          r={isSelected ? 8 : 6.5}
                          fill={isSelected ? '#0f172a' : '#1d4ed8'}
                          stroke="#ffffff"
                          strokeWidth={2}
                        />
                        <text
                          x={0}
                          y={labelY}
                          textAnchor="middle"
                          className="text-[10px] font-bold fill-slate-900 pointer-events-none"
                          style={{ paintOrder: 'stroke', stroke: '#ffffff', strokeWidth: 3 }}
                        >
                          {hub.city} ({readyCount})
                        </text>
                      </g>
                    );
                  });
                })()}
              </g>
            </svg>

            {/* Legend */}
            <div className="absolute top-3 left-3 bg-white/95 border border-slate-200 rounded-lg px-2.5 py-1.5 text-[11px] text-slate-700 shadow-xs flex items-center gap-3 pointer-events-none">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-700" aria-hidden="true" />
                Operational Hub
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium">
                <span className="w-2.5 h-2.5 rounded-full bg-slate-900" aria-hidden="true" />
                Selected Hub
              </span>
            </div>

            {/* Zoom controls */}
            <div className="absolute top-3 right-3 flex flex-col gap-1 bg-white/95 border border-slate-200 rounded-lg p-1 shadow-xs">
              <button
                type="button"
                onClick={() => handleZoomBy(1.4)}
                aria-label="Zoom in India hub map"
                className="w-7 h-7 flex items-center justify-center rounded-md text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => handleZoomBy(0.72)}
                aria-label="Zoom out India hub map"
                className="w-7 h-7 flex items-center justify-center rounded-md text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <Minus className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleResetView}
                aria-label="Reset India hub map view"
                className="w-7 h-7 flex items-center justify-center rounded-md text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {unplottedCount > 0 && (
              <div className="absolute bottom-3 left-3 bg-white/95 border border-amber-200 text-amber-900 rounded-md px-2.5 py-1 text-[11px] font-medium shadow-xs">
                {unplottedCount} hub{unplottedCount === 1 ? '' : 's'} without stored coordinates excluded from map pins.
              </div>
            )}
          </div>
        </div>

        {/* Right: Selected Hub Spotlight + Scrollable Operational Hub Directory */}
        <div className="lg:col-span-5 flex flex-col bg-white max-h-[440px]">
          {activeHub ? (
            <div
              data-testid="selected-hub-popover"
              className="p-4 border-b border-slate-200 bg-slate-50/70 space-y-2.5 shrink-0"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {activeHub.hubCode && (
                      <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold bg-slate-900 text-white rounded">
                        {activeHub.hubCode}
                      </span>
                    )}
                    {activeHub.isDemo && (
                      <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 rounded">
                        Demo Hub
                      </span>
                    )}
                    <span className="text-[11px] font-mono font-semibold text-emerald-700 tabular-nums">
                      {activeHub.availableVehicleCount ?? activeHub.vehicleCount ?? 0} ready
                    </span>
                  </div>
                  <h3 className="mt-1 text-sm font-bold text-slate-900 truncate">
                    {activeHub.name}
                  </h3>
                  <p className="text-xs text-slate-600">
                    {activeHub.district && activeHub.district !== activeHub.city
                      ? `${activeHub.district} · `
                      : ''}
                    {activeHub.city}
                    {activeHub.state ? `, ${activeHub.state}` : ''}
                    {activeHub.pinCode ? ` — PIN ${activeHub.pinCode}` : ''}
                  </p>
                </div>
              </div>

              <div className="space-y-1 text-xs text-slate-600">
                <p className="flex items-start gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{activeHub.address}</span>
                </p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3 h-3 text-slate-400" aria-hidden="true" />
                    {activeHub.hours}
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono">
                    <Phone className="w-3 h-3 text-slate-400" aria-hidden="true" />
                    {activeHub.phone}
                  </span>
                  {typeof activeHub.lat === 'number' && typeof activeHub.lng === 'number' && (
                    <span className="inline-flex items-center gap-1 font-mono">
                      <Navigation className="w-3 h-3 text-slate-400" aria-hidden="true" />
                      {activeHub.lat.toFixed(3)}, {activeHub.lng.toFixed(3)}
                    </span>
                  )}
                </div>
              </div>

              {activeHub.availableVehicleCategories && activeHub.availableVehicleCategories.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  <Layers className="w-3 h-3 text-slate-400 mr-0.5" aria-hidden="true" />
                  {activeHub.availableVehicleCategories.map((cat) => (
                    <span
                      key={cat}
                      className="px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide bg-white border border-slate-200 text-slate-700 rounded"
                    >
                      {cat}
                    </span>
                  ))}
                </div>
              )}

              {onSelectHub && (
                <button
                  type="button"
                  onClick={() => onSelectHub(activeHub)}
                  className="w-full py-2 px-3 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{selectActionLabel}</span>
                </button>
              )}
            </div>
          ) : (
            <div className="p-4 border-b border-slate-200 bg-slate-50 text-xs text-slate-600 shrink-0">
              {loading
                ? 'Loading verified PRUVO hubs across India...'
                : 'No operational hubs match your current filter criteria.'}
            </div>
          )}

          {/* Hub Directory List */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 p-2 space-y-1">
            {loading && allHubs.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">Loading hub directory...</div>
            ) : filteredHubs.length === 0 ? (
              <div className="p-6 text-center space-y-2">
                <Building2 className="w-6 h-6 text-slate-400 mx-auto" aria-hidden="true" />
                <p className="text-xs font-semibold text-slate-800">No active pickup hubs in this filter</p>
                <p className="text-[11px] text-slate-500">
                  PRUVO only marks verified operational cities as hubs. Clear filters to view active hubs.
                </p>
              </div>
            ) : (
              filteredHubs.map((hub) => {
                const isSelected = activeHub?.id === hub.id;
                return (
                  <button
                    key={hub.id}
                    type="button"
                    onClick={() => setActiveHubId(hub.id)}
                    aria-pressed={isSelected}
                    className={`w-full text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-blue-50/80 border-blue-300'
                        : 'bg-white border-transparent hover:bg-slate-50 hover:border-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold text-slate-900 truncate">
                            {hub.name}
                          </span>
                          {hub.isDemo && (
                            <span className="px-1.5 py-0.2 text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 rounded">
                              Demo
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 truncate">
                          {hub.hubCode ? `${hub.hubCode} · ` : ''}
                          {hub.city}
                          {hub.state ? `, ${hub.state}` : ''}
                          {hub.pinCode ? ` · ${hub.pinCode}` : ''}
                        </p>
                      </div>
                      <span className="text-[11px] font-mono font-semibold text-emerald-700 shrink-0 tabular-nums">
                        {hub.availableVehicleCount ?? hub.vehicleCount ?? 0} ready
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
