import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import * as d3 from 'd3';
import {
  Compass,
  Crosshair,
  ExternalLink,
  Fuel,
  LocateFixed,
  MapPin,
  Minus,
  Navigation,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Users,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import {
  CITY_COORDINATE_PRESETS,
  DEFAULT_USER_COORDS,
  formatDistanceKm,
} from '../shared/vicinity.ts';
import { formatINR } from '../shared/validation.ts';
import type {
  GeoPoint,
  NearbyVehicleItem,
  NearbyVehiclesResponse,
  RentalLocation,
} from '../shared/types.ts';

interface NearbyVehiclesMapProps {
  mode?: 'customer' | 'admin';
  initialRadiusKm?: number | null;
}

const RADIUS_OPTIONS: Array<{ label: string; value: number | null }> = [
  { label: '10 km', value: 10 },
  { label: '25 km', value: 25 },
  { label: '100 km', value: 100 },
  { label: 'All India', value: null },
];

// Clockwise exterior ring required by d3-geo spherical polygon convention
const INDIA_OUTLINE_GEOJSON: GeoJSON.Feature<GeoJSON.Polygon> = {
  type: 'Feature',
  properties: { name: 'India' },
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [68.18, 23.65],
        [69.0, 22.3],
        [70.4, 20.9],
        [72.6, 21.2],
        [72.82, 19.05],
        [73.8, 15.4],
        [74.85, 12.85],
        [76.2, 9.95],
        [77.54, 8.08],
        [78.9, 9.2],
        [79.85, 10.3],
        [80.28, 13.08],
        [80.3, 15.3],
        [82.3, 17.0],
        [84.9, 19.1],
        [86.9, 20.6],
        [89.0, 21.7],
        [91.4, 23.6],
        [92.8, 22.8],
        [94.2, 24.1],
        [95.4, 26.3],
        [96.9, 28.1],
        [92.7, 27.9],
        [89.8, 26.8],
        [88.1, 27.1],
        [84.5, 27.4],
        [81.1, 28.9],
        [79.6, 31.1],
        [77.8, 35.4],
        [75.4, 32.5],
        [73.9, 30.2],
        [70.2, 27.9],
        [70.9, 24.75],
        [68.18, 23.65],
      ],
    ],
  },
};

function getCategoryColor(item: NearbyVehicleItem): string {
  if (item.vehicle.status !== 'Available') return '#64748b';
  if (item.vehicle.fuelType === 'Electric' || item.vehicle.fuelType === 'Hybrid') return '#059669';
  if (item.vehicle.categorySlug === 'luxury' || item.vehicle.categorySlug === 'vans') return '#4f46e5';
  if (item.vehicle.categorySlug === 'bikes' || item.vehicle.categorySlug === 'scooters') return '#d97706';
  return '#1d4ed8';
}

function getCategoryShortBadge(item: NearbyVehicleItem): string {
  if (item.vehicle.fuelType === 'Electric') return 'EV';
  if (item.vehicle.categorySlug === 'suvs') return 'SUV';
  if (item.vehicle.categorySlug === 'luxury') return 'LUX';
  if (item.vehicle.categorySlug === 'vans') return 'VAN';
  if (item.vehicle.categorySlug === 'bikes') return 'BIKE';
  if (item.vehicle.categorySlug === 'scooters') return 'SCOOT';
  return 'CAR';
}

interface PlacedVehicleMarker {
  item: NearbyVehicleItem;
  rawX: number;
  rawY: number;
  drawX: number;
  drawY: number;
  wasOffset: boolean;
}

function separateOverlappingMarkers(
  items: NearbyVehicleItem[],
  projection: d3.GeoProjection,
  scaleK: number,
  avoidPoints: Array<[number, number]>,
): PlacedVehicleMarker[] {
  const projected = items
    .map((item) => {
      const pt = projection([item.liveCoords.lng, item.liveCoords.lat]);
      if (!pt) return null;
      return { item, rawX: pt[0], rawY: pt[1] };
    })
    .filter((p): p is { item: NearbyVehicleItem; rawX: number; rawY: number } => p !== null);

  const minDx = 82 / scaleK;
  const minDy = 42 / scaleK;
  const avoidDx = 76 / scaleK;
  const avoidDy = 38 / scaleK;
  const placed: PlacedVehicleMarker[] = [];

  for (const entry of projected) {
    let drawX = entry.rawX;
    let drawY = entry.rawY;
    let attempts = 0;

    const collides = (x: number, y: number) =>
      placed.some((other) => Math.abs(other.drawX - x) < minDx && Math.abs(other.drawY - y) < minDy) ||
      avoidPoints.some((anchor) => Math.abs(anchor[0] - x) < avoidDx && Math.abs(anchor[1] - y) < avoidDy);

    while (attempts < 32 && collides(drawX, drawY)) {
      attempts += 1;
      const ring = Math.ceil(attempts / 6);
      const angle = ((attempts * 60 + 28) * Math.PI) / 180;
      drawX = entry.rawX + Math.cos(angle) * (minDx * 0.92 * ring);
      drawY = entry.rawY + Math.sin(angle) * (minDy * 1.15 * ring);
    }

    const distMoved = Math.hypot(drawX - entry.rawX, drawY - entry.rawY) * scaleK;
    placed.push({
      item: entry.item,
      rawX: entry.rawX,
      rawY: entry.rawY,
      drawX,
      drawY,
      wasOffset: distMoved > 6,
    });
  }

  return placed;
}

export function NearbyVehiclesMap({
  mode = 'customer',
  initialRadiusKm = 25,
}: NearbyVehiclesMapProps) {
  const mapBoxRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const zoomBehaviorRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);

  const [mapSize, setMapSize] = useState({ width: 720, height: 380 });
  const [userCoords, setUserCoords] = useState<GeoPoint>(DEFAULT_USER_COORDS);
  const [locationSource, setLocationSource] = useState<'gps' | 'preset'>('preset');
  const [selectedPresetKey, setSelectedPresetKey] = useState<string>('bengaluru');
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsStatusNote, setGpsStatusNote] = useState<string | null>(null);

  const [radiusKm, setRadiusKm] = useState<number | null>(initialRadiusKm);
  const [includeUnavailable, setIncludeUnavailable] = useState(mode === 'admin');
  const [liveSync, setLiveSync] = useState(true);
  const [tick, setTick] = useState(0);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<NearbyVehiclesResponse | null>(null);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null);
  const [zoomTransform, setZoomTransform] = useState<d3.ZoomTransform>(() => d3.zoomIdentity);

  const fetchNearby = useCallback(
    async (coords: GeoPoint, currentRadius: number | null, currentTick: number, showAllFleet: boolean) => {
      try {
        const params = new URLSearchParams({
          lat: String(coords.lat),
          lng: String(coords.lng),
          radiusKm: currentRadius === null ? 'all' : String(currentRadius),
          tick: String(currentTick),
        });
        if (showAllFleet) {
          params.set('includeUnavailable', '1');
        }
        const res = await apiFetch<NearbyVehiclesResponse>(`/api/vehicles/nearby?${params.toString()}`);
        setData(res);
        setError(null);
        setSelectedVehicleId((prev) => {
          if (prev && res.nearbyVehicles.some((item) => item.vehicle.id === prev)) {
            return prev;
          }
          return res.nearbyVehicles[0]?.vehicle.id ?? null;
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load nearby vehicles.');
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  const requestBrowserLocation = useCallback((explicitClick = false) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      if (explicitClick) {
        setGpsStatusNote('Browser geolocation unavailable; showing hub vicinity.');
      }
      return;
    }
    setGpsLoading(true);
    if (explicitClick) setGpsStatusNote(null);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = {
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
        };
        setUserCoords(next);
        setLocationSource('gps');
        setSelectedPresetKey('gps');
        setGpsStatusNote(`Device Coordinates (${next.lat.toFixed(3)}, ${next.lng.toFixed(3)})`);
        setGpsLoading(false);
      },
      () => {
        if (explicitClick) {
          setGpsStatusNote('Location permission declined — select a city hub.');
        }
        setGpsLoading(false);
      },
      { enableHighAccuracy: false, timeout: 4500, maximumAge: 60000 },
    );
  }, []);

  useEffect(() => {
    requestBrowserLocation(false);
  }, [requestBrowserLocation]);

  useEffect(() => {
    void fetchNearby(userCoords, radiusKm, tick, includeUnavailable);
  }, [userCoords, radiusKm, tick, includeUnavailable, fetchNearby]);

  useEffect(() => {
    if (!liveSync) return;
    const id = window.setInterval(() => {
      setTick((t) => t + 1);
    }, 15000);
    return () => window.clearInterval(id);
  }, [liveSync]);

  useEffect(() => {
    const el = mapBoxRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      const nextW = Math.floor(rect.width);
      const nextH = Math.floor(rect.height);
      if (nextW > 120 && nextH > 120) {
        setMapSize((prev) => (prev.width === nextW && prev.height === nextH ? prev : { width: nextW, height: nextH }));
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const nearbyVehicles = data?.nearbyVehicles ?? [];
  const hubs: RentalLocation[] = data?.hubs ?? [];

  // Projection tailored cleanly via d3.geoCircle() (spherical clockwise winding!)
  const projection = useMemo(() => {
    const padX = 48;
    const padY = 44;
    const proj = d3.geoMercator();

    if (radiusKm === null) {
      // Frame active hubs cleanly across India corridor with extra margin
      const validHubs = hubs.filter(
        (h): h is RentalLocation & { lat: number; lng: number } =>
          typeof h.lat === 'number' && typeof h.lng === 'number',
      );
      const pts: Array<[number, number]> =
        validHubs.length > 0
          ? validHubs.map((h) => [h.lng, h.lat])
          : [
              [72.86, 19.07],
              [77.64, 12.98],
              [78.41, 17.43],
            ];
      const lngs = pts.map((p) => p[0]);
      const lats = pts.map((p) => p[1]);
      const minLng = Math.min(...lngs) - 2.4;
      const maxLng = Math.max(...lngs) + 2.4;
      const minLat = Math.min(...lats) - 1.8;
      const maxLat = Math.max(...lats) + 2.2;

      // Clockwise GeoJSON polygon around active PRUVO hub corridor
      const frameFeature: GeoJSON.Feature<GeoJSON.Polygon> = {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [minLng, minLat],
              [minLng, maxLat],
              [maxLng, maxLat],
              [maxLng, minLat],
              [minLng, minLat],
            ],
          ],
        },
      };
      proj.fitExtent(
        [
          [padX, padY],
          [mapSize.width - padX, mapSize.height - padY],
        ],
        frameFeature,
      );
      return proj;
    }

    // Use d3.geoCircle for exact spherical framing of the user's selected radius
    const viewRadiusDeg = (Math.max(5, radiusKm) * 1.15) / 111.32;
    const fitCircle = d3
      .geoCircle()
      .center([userCoords.lng, userCoords.lat])
      .radius(viewRadiusDeg)();

    proj.fitExtent(
      [
        [padX, padY],
        [mapSize.width - padX, mapSize.height - padY],
      ],
      fitCircle,
    );
    return proj;
  }, [hubs, mapSize.height, mapSize.width, radiusKm, userCoords.lat, userCoords.lng]);

  const geoPath = useMemo(() => d3.geoPath(projection), [projection]);

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const svg = d3.select(svgEl);
    const zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.65, 8])
      .on('zoom', (event: d3.D3ZoomEvent<SVGSVGElement, unknown>) => {
        setZoomTransform(event.transform);
      });
    zoomBehaviorRef.current = zoom;
    svg.call(zoom);
    return () => {
      svg.on('.zoom', null);
    };
  }, []);

  useEffect(() => {
    const svgEl = svgRef.current;
    const zoom = zoomBehaviorRef.current;
    if (!svgEl || !zoom) return;
    d3.select(svgEl).call(zoom.transform, d3.zoomIdentity);
  }, [radiusKm, userCoords.lat, userCoords.lng]);

  const handleZoomBy = (factor: number) => {
    const svgEl = svgRef.current;
    const zoom = zoomBehaviorRef.current;
    if (!svgEl || !zoom) return;
    d3.select(svgEl).transition().duration(220).call(zoom.scaleBy, factor);
  };

  const handleResetView = () => {
    const svgEl = svgRef.current;
    const zoom = zoomBehaviorRef.current;
    if (!svgEl || !zoom) return;
    d3.select(svgEl).transition().duration(250).call(zoom.transform, d3.zoomIdentity);
  };

  const handleCityPresetChange = (key: string) => {
    if (key === 'gps') {
      requestBrowserLocation(true);
      return;
    }
    const preset = CITY_COORDINATE_PRESETS.find((p) => p.key === key);
    if (!preset) return;
    setSelectedPresetKey(preset.key);
    setLocationSource('preset');
    setUserCoords(preset.coords);
    setGpsStatusNote(`Centered on ${preset.label}`);
  };

  const handleSelectVehicle = (item: NearbyVehicleItem) => {
    setSelectedVehicleId(item.vehicle.id);
  };

  const selectedItem =
    nearbyVehicles.find((i) => i.vehicle.id === selectedVehicleId) ?? nearbyVehicles[0] ?? null;

  const userPoint = projection([userCoords.lng, userCoords.lat]);

  const radiusRingFeature = useMemo(() => {
    if (radiusKm === null) return null;
    return d3
      .geoCircle()
      .center([userCoords.lng, userCoords.lat])
      .radius(radiusKm / 111.32)();
  }, [radiusKm, userCoords.lat, userCoords.lng]);

  const radiusRingPath = useMemo(
    () => (radiusRingFeature ? geoPath(radiusRingFeature) : null),
    [geoPath, radiusRingFeature],
  );

  const radiusRingLabelPt = useMemo(() => {
    if (radiusKm === null) return null;
    return projection([userCoords.lng, userCoords.lat + radiusKm / 111.32]);
  }, [projection, radiusKm, userCoords.lat, userCoords.lng]);

  const innerRingPath = useMemo(() => {
    if (radiusKm === null || radiusKm < 10) return null;
    const circle = d3
      .geoCircle()
      .center([userCoords.lng, userCoords.lat])
      .radius(radiusKm / 2 / 111.32)();
    return geoPath(circle);
  }, [geoPath, radiusKm, userCoords.lat, userCoords.lng]);

  const innerRingLabelPt = useMemo(() => {
    if (radiusKm === null || radiusKm < 10) return null;
    return projection([userCoords.lng, userCoords.lat + radiusKm / 2 / 111.32]);
  }, [projection, radiusKm, userCoords.lat, userCoords.lng]);

  const graticulePath = useMemo(() => {
    if (radiusKm === null) {
      const graticule = d3
        .geoGraticule()
        .extent([[64, 6], [100, 38]])
        .step([2.5, 2.5]);
      return geoPath(graticule());
    }
    const step = radiusKm >= 100 ? 0.4 : radiusKm >= 25 ? 0.04 : 0.015;
    const degSpan = Math.max(0.18, (radiusKm / 111.32) * 2.2);
    const graticule = d3
      .geoGraticule()
      .extent([
        [userCoords.lng - degSpan, userCoords.lat - degSpan],
        [userCoords.lng + degSpan, userCoords.lat + degSpan],
      ])
      .step([step, step]);
    return geoPath(graticule());
  }, [geoPath, radiusKm, userCoords.lat, userCoords.lng]);

  const indiaPath = useMemo(() => geoPath(INDIA_OUTLINE_GEOJSON), [geoPath]);

  const hubCorridorsPath = useMemo(() => {
    const validHubs = hubs.filter(
      (h): h is RentalLocation & { lat: number; lng: number } =>
        typeof h.lat === 'number' && typeof h.lng === 'number',
    );
    if (validHubs.length < 2) return null;
    const lines: Array<Array<[number, number]>> = [];
    for (let i = 0; i < validHubs.length; i += 1) {
      for (let j = i + 1; j < validHubs.length; j += 1) {
        lines.push([
          [validHubs[i].lng, validHubs[i].lat],
          [validHubs[j].lng, validHubs[j].lat],
        ]);
      }
    }
    return geoPath({
      type: 'Feature',
      properties: {},
      geometry: { type: 'MultiLineString', coordinates: lines },
    });
  }, [geoPath, hubs]);

  const anchorAvoidPoints = useMemo(() => {
    const pts: Array<[number, number]> = [];
    if (userPoint) pts.push([userPoint[0], userPoint[1]]);
    for (const hub of hubs) {
      if (typeof hub.lat === 'number' && typeof hub.lng === 'number') {
        const pt = projection([hub.lng, hub.lat]);
        if (pt) pts.push([pt[0], pt[1]]);
      }
    }
    return pts;
  }, [hubs, projection, userPoint]);

  const placedVehicles = useMemo(
    () => separateOverlappingMarkers(nearbyVehicles, projection, zoomTransform.k, anchorAvoidPoints),
    [nearbyVehicles, projection, zoomTransform.k, anchorAvoidPoints],
  );

  return (
    <section
      aria-label="Simulated Hub Vicinity Vehicles Map"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs"
      data-testid="nearby-vehicles-map-section"
    >
      {/* Top Control Header */}
      <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col xl:flex-row xl:items-center justify-between gap-3 bg-slate-50/70">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-bold uppercase tracking-wider bg-blue-50 text-blue-800 border border-blue-200">
              <span
                className={`w-2 h-2 rounded-full ${liveSync ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`}
                aria-hidden="true"
              />
              {liveSync ? 'Simulated Hub Radar' : 'Radar Paused'}
            </span>
            <h2 className="text-lg font-bold text-slate-900">
              {mode === 'admin' ? 'Fleet & Hub Vicinity Map' : 'Available Vehicles Near You'}
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-600 truncate">
            Showing {nearbyVehicles.length} of {data?.totalAvailableFleet ?? 0} available PRUVO vehicles{' '}
            {radiusKm === null ? 'across all active hubs' : `within ${radiusKm} km of your location`}
            {gpsStatusNote ? ` · ${gpsStatusNote}` : ''}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <label htmlFor="vicinity-preset-select" className="sr-only">
            Select vicinity city
          </label>
          <select
            id="vicinity-preset-select"
            aria-label="Vicinity location"
            value={locationSource === 'gps' ? 'gps' : selectedPresetKey}
            onChange={(e) => handleCityPresetChange(e.target.value)}
            className="h-8 px-2.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            {locationSource === 'gps' && <option value="gps">Device Coordinates</option>}
            {CITY_COORDINATE_PRESETS.map((preset) => (
              <option key={preset.key} value={preset.key}>
                {preset.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => requestBrowserLocation(true)}
            disabled={gpsLoading}
            aria-label="Use my device coordinates"
            className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <LocateFixed className="w-3.5 h-3.5" aria-hidden="true" />
            {gpsLoading ? 'Locating...' : 'Locate Me'}
          </button>

          <div
            className="inline-flex items-center bg-white border border-slate-300 rounded-lg p-0.5"
            role="group"
            aria-label="Search radius"
          >
            {RADIUS_OPTIONS.map((opt) => {
              const active = radiusKm === opt.value;
              return (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => setRadiusKm(opt.value)}
                  aria-pressed={active}
                  className={`px-2 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {mode === 'admin' && (
            <label className="inline-flex items-center gap-1.5 px-2.5 h-8 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={includeUnavailable}
                onChange={(e) => setIncludeUnavailable(e.target.checked)}
                className="accent-blue-700"
              />
              All Fleet
            </label>
          )}

          <button
            type="button"
            onClick={() => setLiveSync((v) => !v)}
            aria-label={liveSync ? 'Pause simulated radar sync' : 'Resume simulated radar sync'}
            className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg cursor-pointer whitespace-nowrap"
          >
            {liveSync ? <Pause className="w-3.5 h-3.5" aria-hidden="true" /> : <Play className="w-3.5 h-3.5" aria-hidden="true" />}
            {liveSync ? 'Sim Live' : 'Paused'}
          </button>

          <button
            type="button"
            onClick={() => setTick((t) => t + 1)}
            aria-label="Refresh simulated hub vehicle positions"
            title="Refresh simulated hub positions"
            className="inline-flex items-center justify-center w-8 h-8 text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {error && (
        <div className="px-5 py-3 text-xs bg-red-50 border-b border-red-200 text-red-800">{error}</div>
      )}

      {/* Map Canvas + Nearby List */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* Left: Interactive D3 Geographic Map + Docked Selected Vehicle Bar */}
        <div className="lg:col-span-8 flex flex-col border-b lg:border-b-0 lg:border-r border-slate-200">
          <div
            ref={mapBoxRef}
            className="relative h-[340px] sm:h-[380px] bg-gradient-to-br from-sky-50 via-slate-50 to-blue-50/70 overflow-hidden select-none"
            data-testid="nearby-map-canvas"
          >
            <svg
              ref={svgRef}
              width={mapSize.width}
              height={mapSize.height}
              viewBox={`0 0 ${mapSize.width} ${mapSize.height}`}
              className="w-full h-full touch-none cursor-grab active:cursor-grabbing"
              role="img"
              aria-label="Interactive map of PRUVO pickup hubs and nearby available vehicles"
            >
              <defs>
                <radialGradient id="pruvo-user-pulse" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#1d4ed8" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#1d4ed8" stopOpacity="0" />
                </radialGradient>
              </defs>

              <g transform={zoomTransform.toString()}>
                {/* Regional Landmass Outline */}
                {indiaPath && (
                  <path
                    d={indiaPath}
                    fill="#ffffff"
                    fillOpacity={0.94}
                    stroke="#94a3b8"
                    strokeWidth={1.3 / zoomTransform.k}
                  />
                )}

                {/* Cartographic / Local Zone Graticule */}
                {graticulePath && (
                  <path
                    d={graticulePath}
                    fill="none"
                    stroke="#cbd5e1"
                    strokeOpacity={radiusKm === null ? 0.55 : 0.4}
                    strokeWidth={0.75 / zoomTransform.k}
                  />
                )}

                {/* Hub Network Corridors */}
                {hubCorridorsPath && (
                  <path
                    d={hubCorridorsPath}
                    fill="none"
                    stroke="#bfdbfe"
                    strokeDasharray={`${4 / zoomTransform.k} ${4 / zoomTransform.k}`}
                    strokeWidth={1.2 / zoomTransform.k}
                  />
                )}

                {/* Vicinity Radius Rings */}
                {radiusRingPath && (
                  <path
                    d={radiusRingPath}
                    fill="#2563eb"
                    fillOpacity={0.07}
                    stroke="#2563eb"
                    strokeOpacity={0.6}
                    strokeDasharray={`${6 / zoomTransform.k} ${4 / zoomTransform.k}`}
                    strokeWidth={1.5 / zoomTransform.k}
                  />
                )}
                {innerRingPath && (
                  <path
                    d={innerRingPath}
                    fill="none"
                    stroke="#60a5fa"
                    strokeOpacity={0.5}
                    strokeDasharray={`${3 / zoomTransform.k} ${4 / zoomTransform.k}`}
                    strokeWidth={1.1 / zoomTransform.k}
                  />
                )}

                {/* Ring Distance Labels */}
                {radiusRingLabelPt && radiusKm !== null && (
                  <g transform={`translate(${radiusRingLabelPt[0]}, ${radiusRingLabelPt[1]}) scale(${1 / zoomTransform.k})`}>
                    <rect x={-22} y={-9} width={44} height={16} rx={8} fill="#eff6ff" stroke="#93c5fd" strokeWidth={1} />
                    <text x={0} y={2.5} textAnchor="middle" className="text-[9px] font-bold fill-blue-800 pointer-events-none">
                      {radiusKm} km
                    </text>
                  </g>
                )}
                {innerRingLabelPt && radiusKm !== null && radiusKm >= 10 && (
                  <g transform={`translate(${innerRingLabelPt[0]}, ${innerRingLabelPt[1]}) scale(${1 / zoomTransform.k})`}>
                    <text
                      x={0}
                      y={-4}
                      textAnchor="middle"
                      className="text-[9px] font-semibold fill-blue-600 pointer-events-none"
                      style={{ paintOrder: 'stroke', stroke: '#ffffff', strokeWidth: 3 }}
                    >
                      {radiusKm / 2} km
                    </text>
                  </g>
                )}

                {/* PRUVO Hub Pins */}
                {hubs.map((hub) => {
                  if (typeof hub.lat !== 'number' || typeof hub.lng !== 'number') return null;
                  const pt = projection([hub.lng, hub.lat]);
                  if (!pt) return null;
                  const invK = 1 / zoomTransform.k;
                  return (
                    <g
                      key={hub.id}
                      transform={`translate(${pt[0]}, ${pt[1]}) scale(${invK})`}
                      className="cursor-pointer"
                      onClick={() => {
                        setLocationSource('preset');
                        const matched = CITY_COORDINATE_PRESETS.find(
                          (c) => c.city.toLowerCase() === hub.city.toLowerCase(),
                        );
                        if (matched) setSelectedPresetKey(matched.key);
                        setUserCoords({ lat: hub.lat as number, lng: hub.lng as number });
                        setGpsStatusNote(`Centered on ${hub.name}`);
                        if (radiusKm === null) setRadiusKm(25);
                      }}
                    >
                      <rect
                        x={-7}
                        y={-7}
                        width={14}
                        height={14}
                        rx={3}
                        transform="rotate(45)"
                        fill="#0f172a"
                        stroke="#ffffff"
                        strokeWidth={1.8}
                      />
                      <text
                        x={0}
                        y={20}
                        textAnchor="middle"
                        className="text-[10px] font-bold fill-slate-800 pointer-events-none"
                        style={{ paintOrder: 'stroke', stroke: '#ffffff', strokeWidth: 3 }}
                      >
                        {hub.city} Hub
                      </text>
                    </g>
                  );
                })}

                {/* User Vicinity Beacon */}
                {userPoint && (
                  <g transform={`translate(${userPoint[0]}, ${userPoint[1]}) scale(${1 / zoomTransform.k})`}>
                    <circle r={22} fill="url(#pruvo-user-pulse)" />
                    <circle r={6.5} fill="#1d4ed8" stroke="#ffffff" strokeWidth={2.2} />
                    <rect x={-16} y={-24} width={32} height={14} rx={7} fill="#ffffff" stroke="#bfdbfe" strokeWidth={1} />
                    <text
                      x={0}
                      y={-14}
                      textAnchor="middle"
                      className="text-[9.5px] font-bold fill-blue-900 pointer-events-none"
                    >
                      You
                    </text>
                  </g>
                )}

                {/* De-overlapped Live Vehicle Markers */}
                {placedVehicles.map(({ item, rawX, rawY, drawX, drawY, wasOffset }) => {
                  const isSelected = selectedItem?.vehicle.id === item.vehicle.id;
                  const color = getCategoryColor(item);
                  const invK = 1 / zoomTransform.k;
                  const badge = getCategoryShortBadge(item);

                  return (
                    <g key={item.vehicle.id}>
                      {wasOffset && (
                        <>
                          <line
                            x1={rawX}
                            y1={rawY}
                            x2={drawX}
                            y2={drawY}
                            stroke={isSelected ? '#0f172a' : color}
                            strokeOpacity={0.55}
                            strokeWidth={1.1 / zoomTransform.k}
                            strokeDasharray={`${2.5 / zoomTransform.k} ${2.5 / zoomTransform.k}`}
                          />
                          <circle
                            cx={rawX}
                            cy={rawY}
                            r={2.5 / zoomTransform.k}
                            fill={color}
                            opacity={0.75}
                          />
                        </>
                      )}

                      <g
                        transform={`translate(${drawX}, ${drawY}) scale(${invK})`}
                        className="cursor-pointer focus:outline-none"
                        role="button"
                        tabIndex={0}
                        aria-label={`Select ${item.vehicle.name} at ${item.hub.name}, ${formatDistanceKm(item.distanceKm)} away, ${formatINR(item.vehicle.pricePerDay)} per day`}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSelectVehicle(item);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleSelectVehicle(item);
                          }
                        }}
                      >
                        {isSelected && (
                          <circle r={22} fill="none" stroke={color} strokeWidth={2} strokeOpacity={0.45} />
                        )}
                        <rect
                          x={isSelected ? -28 : -24}
                          y={isSelected ? -13 : -11}
                          width={isSelected ? 56 : 48}
                          height={isSelected ? 24 : 21}
                          rx={10.5}
                          fill={isSelected ? '#0f172a' : color}
                          stroke="#ffffff"
                          strokeWidth={2}
                        />
                        <text
                          x={0}
                          y={3.5}
                          textAnchor="middle"
                          className="text-[9.5px] font-bold fill-white pointer-events-none"
                        >
                          {formatINR(item.vehicle.pricePerDay)}
                        </text>
                        {(isSelected || (radiusKm !== null && radiusKm <= 100)) && (
                          <text
                            x={0}
                            y={21}
                            textAnchor="middle"
                            className="text-[9.5px] font-semibold fill-slate-800 pointer-events-none"
                            style={{ paintOrder: 'stroke', stroke: '#ffffff', strokeWidth: 3 }}
                          >
                            {badge} · {item.vehicle.model}
                          </text>
                        )}
                      </g>
                    </g>
                  );
                })}
              </g>
            </svg>

            {/* Top-Left Legend */}
            <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1.5 pointer-events-none">
              <div className="bg-white/95 border border-slate-200 rounded-lg px-2.5 py-1.5 text-[11px] text-slate-700 shadow-xs flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center gap-1 font-medium">
                  <span className="w-2.5 h-2.5 rounded-full bg-blue-700" aria-hidden="true" />
                  Cars/SUVs
                </span>
                <span className="inline-flex items-center gap-1 font-medium">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" aria-hidden="true" />
                  EV/Hybrid
                </span>
                <span className="inline-flex items-center gap-1 font-medium">
                  <span className="w-2.5 h-2.5 rounded-full bg-indigo-600" aria-hidden="true" />
                  Luxury/Vans
                </span>
                <span className="inline-flex items-center gap-1 font-medium">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-600" aria-hidden="true" />
                  2-Wheelers
                </span>
              </div>
            </div>

            {/* Top-Right Zoom Controls */}
            <div className="absolute top-3 right-3 flex flex-col gap-1 bg-white/95 border border-slate-200 rounded-lg p-1 shadow-xs">
              <button
                type="button"
                onClick={() => handleZoomBy(1.45)}
                aria-label="Zoom in map"
                className="w-7 h-7 flex items-center justify-center rounded-md text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => handleZoomBy(0.7)}
                aria-label="Zoom out map"
                className="w-7 h-7 flex items-center justify-center rounded-md text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <Minus className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleResetView}
                aria-label="Reset map view"
                className="w-7 h-7 flex items-center justify-center rounded-md text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {/* Simulated Telemetry Note */}
            <div className="hidden sm:flex absolute bottom-3 right-3 bg-white/90 border border-slate-200 rounded-md px-2 py-1 text-[10px] text-slate-500 items-center gap-1 pointer-events-none">
              <Compass className="w-3 h-3 text-slate-400" aria-hidden="true" />
              Simulated Hub Positions (Demo Telemetry)
            </div>
          </div>

          {/* Docked Selected Vehicle Spotlight Bar (Zero Map Pin Overlap) */}
          {selectedItem ? (
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-blue-700">
                  <span className="inline-flex items-center gap-1">
                    <Navigation className="w-3 h-3 shrink-0" aria-hidden="true" />
                    {formatDistanceKm(selectedItem.distanceKm)} away · ~{selectedItem.etaMinutes} min to hub
                  </span>
                  <span className="text-slate-400">·</span>
                  <span className="font-mono text-slate-600">Reg {selectedItem.vehicle.registrationNumber}</span>
                </div>
                <p className="text-sm font-bold text-slate-900 truncate mt-0.5">
                  {selectedItem.vehicle.name}
                  <span className="ml-2 text-xs font-normal text-slate-500">
                    {selectedItem.hub.name} · {selectedItem.vehicle.fuelType} · {selectedItem.vehicle.transmission}
                  </span>
                </p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <div className="text-left sm:text-right">
                  <p className="text-sm font-bold font-mono text-slate-900 tabular-nums">
                    {formatINR(selectedItem.vehicle.pricePerDay)}
                  </p>
                  <p className="text-[10px] text-slate-500">per day</p>
                </div>
                <Link
                  to={`/vehicles/${selectedItem.vehicle.id}`}
                  className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
                >
                  {mode === 'admin' ? 'Inspect Vehicle' : 'View & Book'}
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>
          ) : (
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 text-xs text-slate-500">
              Select a vehicle pin or expand radius to inspect live vehicle availability.
            </div>
          )}
        </div>

        {/* Right: Sorted Nearby Vehicles List */}
        <div className="lg:col-span-4 flex flex-col max-h-[452px]">
          <div className="px-4 py-3 border-b border-slate-200 bg-white flex items-center justify-between">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-600">
              Nearest Ready Fleet ({nearbyVehicles.length})
            </p>
            {data?.updatedAt && (
              <span className="text-[11px] font-mono text-slate-400">
                Synced{' '}
                {new Date(data.updatedAt).toLocaleTimeString('en-IN', {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}
              </span>
            )}
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 p-2 space-y-1">
            {loading && !data ? (
              <div className="p-6 text-center text-xs text-slate-500">Locating nearby PRUVO fleet...</div>
            ) : nearbyVehicles.length === 0 ? (
              <div className="p-6 text-center space-y-3">
                <p className="text-sm font-semibold text-slate-900">
                  No available vehicles within {radiusKm} km
                </p>
                <p className="text-xs text-slate-500">
                  Expand your search radius or switch to a nearby PRUVO city hub to view live fleet availability.
                </p>
                <button
                  type="button"
                  onClick={() => setRadiusKm(null)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
                >
                  <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
                  Show All PRUVO Hubs
                </button>
              </div>
            ) : (
              nearbyVehicles.map((item) => {
                const isSelected = selectedItem?.vehicle.id === item.vehicle.id;
                return (
                  <div
                    key={item.vehicle.id}
                    className={`rounded-lg p-3 border transition-colors ${
                      isSelected
                        ? 'bg-blue-50/70 border-blue-300'
                        : 'bg-white border-transparent hover:bg-slate-50 hover:border-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleSelectVehicle(item)}
                        className="text-left min-w-0 flex-1 cursor-pointer"
                      >
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {item.vehicle.name}
                        </p>
                        <p className="text-[11px] text-slate-500 flex items-center gap-1 truncate mt-0.5">
                          <MapPin className="w-3 h-3 text-blue-700 shrink-0" aria-hidden="true" />
                          {item.hub.name}
                        </p>
                      </button>
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-bold font-mono bg-slate-900 text-white shrink-0 tabular-nums">
                        {formatDistanceKm(item.distanceKm)}
                      </span>
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2.5 text-[11px] text-slate-600">
                        <span className="inline-flex items-center gap-1">
                          <Fuel className="w-3 h-3 text-slate-400" aria-hidden="true" />
                          {item.vehicle.fuelType}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Users className="w-3 h-3 text-slate-400" aria-hidden="true" />
                          {item.vehicle.seatingCapacity}
                        </span>
                        <span className="font-mono font-bold text-slate-900">
                          {formatINR(item.vehicle.pricePerDay)}/d
                        </span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleSelectVehicle(item)}
                          className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                        >
                          Pin
                        </button>
                        <Link
                          to={`/vehicles/${item.vehicle.id}`}
                          className="px-2.5 py-1 text-[11px] font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md"
                        >
                          {mode === 'admin' ? 'View' : 'Book'}
                        </Link>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
