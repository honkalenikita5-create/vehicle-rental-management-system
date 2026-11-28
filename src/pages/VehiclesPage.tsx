import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { LayoutGrid, MapPin, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { RentalLocation, Vehicle, VehicleCategory } from '../shared/types.ts';
import { formatINR } from '../shared/validation.ts';
import {
  buildVehicleSearchParams,
  normalizeVehicleSort,
  parseVehicleSearchParams,
  sortVehiclesList,
  validatePriceBounds,
  type VehicleDatasetFacets,
  type VehicleQueryCriteria,
  type VehicleSortOption,
} from '../shared/vehicleQuery.ts';
import { VehicleCard } from '../components/VehicleCard.tsx';
import { CategorySearchInput } from '../components/CategorySearchInput.tsx';
import { CatalogVehicleMap } from '../components/CatalogVehicleMap.tsx';
import { LocationSelector } from '../components/LocationSelector.tsx';
import { IndiaHubMap } from '../components/IndiaHubMap.tsx';

const FALLBACK_CATEGORIES: Array<{ slug: string; name: string }> = [
  { slug: 'cars', name: 'Cars' },
  { slug: 'suvs', name: 'SUVs' },
  { slug: 'electric', name: 'Electric Vehicles' },
  { slug: 'luxury', name: 'Luxury Vehicles' },
  { slug: 'bikes', name: 'Bikes' },
  { slug: 'scooters', name: 'Scooters' },
  { slug: 'vans', name: 'Vans' },
];

const DEFAULT_FUELS = ['Petrol', 'Diesel', 'Electric', 'Hybrid', 'CNG'];
const DEFAULT_TRANSMISSIONS = ['Automatic', 'Manual'];
const DEFAULT_STATUSES = ['Available', 'Rented'];

const SORT_LABELS: Record<VehicleSortOption, string> = {
  featured: 'Recommended',
  rating_desc: 'Highest Rated',
  price_asc: 'Price: Low to High',
  price_desc: 'Price: High to Low',
  seats_desc: 'Seating Capacity',
  name_asc: 'Name (A–Z)',
};

interface VehiclesApiResponse {
  vehicles: Vehicle[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  facets?: VehicleDatasetFacets;
}

export function VehiclesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const searchParamsKey = searchParams.toString();

  const criteria = useMemo(
    () => parseVehicleSearchParams(new URLSearchParams(searchParamsKey), 6),
    [searchParamsKey],
  );

  const [categories, setCategories] = useState<VehicleCategory[]>([]);
  const [locations, setLocations] = useState<RentalLocation[]>([]);
  const [facets, setFacets] = useState<VehicleDatasetFacets | null>(null);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'list' | 'map'>(() =>
    searchParams.get('view') === 'map' ? 'map' : 'list',
  );
  const [hubMapOpen, setHubMapOpen] = useState(false);

  // Draft values for text/numeric typing so inputs stay responsive and debounce URL/API updates
  const [qDraft, setQDraft] = useState(criteria.q);
  const [priceMinDraft, setPriceMinDraft] = useState(
    criteria.priceMin !== null ? String(criteria.priceMin) : '',
  );
  const [priceMaxDraft, setPriceMaxDraft] = useState(
    criteria.priceMax !== null ? String(criteria.priceMax) : '',
  );

  useEffect(() => {
    setQDraft(criteria.q);
    setPriceMinDraft(criteria.priceMin !== null ? String(criteria.priceMin) : '');
    setPriceMaxDraft(criteria.priceMax !== null ? String(criteria.priceMax) : '');
  }, [criteria.q, criteria.priceMin, criteria.priceMax]);

  const priceValidation = useMemo(
    () => validatePriceBounds(priceMinDraft, priceMaxDraft),
    [priceMinDraft, priceMaxDraft],
  );

  const commitCriteria = useCallback(
    (patch: Partial<VehicleQueryCriteria>, resetPage = true) => {
      const pendingQ = patch.q !== undefined ? patch.q : qDraft.trim();
      const pendingMin =
        patch.priceMin !== undefined
          ? patch.priceMin
          : priceValidation.valid
            ? priceValidation.min
            : criteria.priceMin;
      const pendingMax =
        patch.priceMax !== undefined
          ? patch.priceMax
          : priceValidation.valid
            ? priceValidation.max
            : criteria.priceMax;

      const definedPatch = Object.fromEntries(
        Object.entries(patch).filter(([, value]) => value !== undefined),
      ) as Partial<VehicleQueryCriteria>;

      const next: VehicleQueryCriteria = {
        ...criteria,
        q: pendingQ,
        priceMin: pendingMin,
        priceMax: pendingMax,
        ...definedPatch,
        page: resetPage ? 1 : (patch.page ?? criteria.page),
      };
      const params = buildVehicleSearchParams(next);
      setSearchParams(params, { replace: true });
    },
    [
      criteria,
      qDraft,
      priceValidation.valid,
      priceValidation.min,
      priceValidation.max,
      setSearchParams,
    ],
  );

  const handleSortChange = useCallback(
    (nextSortRaw: string) => {
      const nextSort = normalizeVehicleSort(nextSortRaw);
      setVehicles((prev) => sortVehiclesList(prev, nextSort));
      commitCriteria({ sort: nextSort }, totalPages > 1);
    },
    [commitCriteria, totalPages],
  );

  // Debounce text search & valid price changes to keep dynamic querying fast without race flicker
  useEffect(() => {
    const trimmedQ = qDraft.trim();
    const qChanged = trimmedQ !== criteria.q;
    const priceChanged =
      priceValidation.valid &&
      (priceValidation.min !== criteria.priceMin || priceValidation.max !== criteria.priceMax);

    if (!qChanged && !priceChanged) return;

    const timer = window.setTimeout(() => {
      const patch: Partial<VehicleQueryCriteria> = {};
      if (qChanged) patch.q = trimmedQ;
      if (priceChanged) {
        patch.priceMin = priceValidation.min;
        patch.priceMax = priceValidation.max;
      }
      commitCriteria(patch, true);
    }, 200);

    return () => window.clearTimeout(timer);
  }, [
    qDraft,
    criteria.q,
    criteria.priceMin,
    criteria.priceMax,
    priceValidation.valid,
    priceValidation.min,
    priceValidation.max,
    commitCriteria,
  ]);

  useEffect(() => {
    Promise.all([
      apiFetch<{ categories: VehicleCategory[] }>('/api/categories'),
      apiFetch<{ locations: RentalLocation[] }>('/api/locations'),
    ])
      .then(([catRes, locRes]) => {
        setCategories(catRes.categories);
        setLocations(locRes.locations);
      })
      .catch(() => {});
  }, []);

  // Dynamically query the central SQLite vehicle dataset whenever URL criteria change
  useEffect(() => {
    if (!priceValidation.valid) return;

    const controller = new AbortController();
    const isInitialLoad = vehicles.length === 0 && total === 0 && loading;
    if (!isInitialLoad) setRefreshing(true);
    setError(null);

    const apiParams = buildVehicleSearchParams(
      viewMode === 'map' ? { ...criteria, page: 1, limit: 50 } : criteria,
      {
        includePagination: true,
        includeLimit: true,
      },
    );

    apiFetch<VehiclesApiResponse>(`/api/vehicles?${apiParams.toString()}`, {
      signal: controller.signal,
    })
      .then((data) => {
        setVehicles(data.vehicles);
        setTotal(data.total);
        setTotalPages(data.totalPages);
        if (data.facets) {
          setFacets(data.facets);
        }
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setError(err instanceof Error ? err.message : 'Unable to load vehicles.');
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParamsKey, viewMode]);

  const resetFilters = () => {
    setQDraft('');
    setPriceMinDraft('');
    setPriceMaxDraft('');
    setSearchParams({}, { replace: true });
  };

  const fuelOptions = useMemo(() => {
    const base = facets && facets.fuels.length > 0 ? [...facets.fuels] : [...DEFAULT_FUELS];
    if (criteria.fuel !== 'All' && !base.includes(criteria.fuel)) {
      base.push(criteria.fuel);
    }
    return base;
  }, [facets, criteria.fuel]);

  const transmissionOptions = useMemo(() => {
    const base =
      facets && facets.transmissions.length > 0
        ? [...facets.transmissions]
        : [...DEFAULT_TRANSMISSIONS];
    if (criteria.transmission !== 'All' && !base.includes(criteria.transmission)) {
      base.push(criteria.transmission);
    }
    return base;
  }, [facets, criteria.transmission]);

  const statusOptions = useMemo(() => {
    const base =
      facets && facets.statuses.length > 0 ? [...facets.statuses] : [...DEFAULT_STATUSES];
    if (criteria.status !== 'All' && !base.includes(criteria.status)) {
      base.push(criteria.status);
    }
    return base;
  }, [facets, criteria.status]);

  const categoryList = categories.length > 0 ? categories : FALLBACK_CATEGORIES;

  const activeChips = useMemo(() => {
    const chips: Array<{ key: string; label: string; onClear: () => void }> = [];
    if (criteria.q) {
      chips.push({
        key: 'q',
        label: `Search: "${criteria.q}"`,
        onClear: () => {
          setQDraft('');
          commitCriteria({ q: '' });
        },
      });
    }
    if (criteria.category !== 'all') {
      const catName =
        categoryList.find((c) => c.slug === criteria.category)?.name ?? criteria.category;
      chips.push({
        key: 'category',
        label: `Category: ${catName}`,
        onClear: () => commitCriteria({ category: 'all' }),
      });
    }
    if (criteria.state !== 'all') {
      chips.push({
        key: 'state',
        label: `State: ${criteria.state}`,
        onClear: () => commitCriteria({ state: 'all', city: 'all', locationId: 'all' }),
      });
    }
    if (criteria.city !== 'all') {
      chips.push({
        key: 'city',
        label: `City: ${criteria.city}`,
        onClear: () => commitCriteria({ city: 'all', locationId: 'all' }),
      });
    }
    if (criteria.locationId !== 'all') {
      const hubCity =
        locations.find((l) => l.id === criteria.locationId)?.city ?? criteria.locationId;
      chips.push({
        key: 'locationId',
        label: `Hub: ${hubCity}`,
        onClear: () => commitCriteria({ locationId: 'all' }),
      });
    }
    if (criteria.lat !== null && criteria.lng !== null) {
      chips.push({
        key: 'gps',
        label:
          criteria.radiusKm !== null && criteria.radiusKm > 0
            ? `Nearby: Within ${criteria.radiusKm} km`
            : 'Nearby: GPS Sorted',
        onClear: () => commitCriteria({ lat: null, lng: null, radiusKm: null }),
      });
    }
    if (criteria.fuel !== 'All') {
      chips.push({
        key: 'fuel',
        label: `Fuel: ${criteria.fuel}`,
        onClear: () => commitCriteria({ fuel: 'All' }),
      });
    }
    if (criteria.transmission !== 'All') {
      chips.push({
        key: 'transmission',
        label: `Transmission: ${criteria.transmission}`,
        onClear: () => commitCriteria({ transmission: 'All' }),
      });
    }
    if (criteria.priceMin !== null || criteria.priceMax !== null) {
      const minText = criteria.priceMin !== null ? formatINR(criteria.priceMin) : '₹0';
      const maxText = criteria.priceMax !== null ? formatINR(criteria.priceMax) : 'Any';
      chips.push({
        key: 'price',
        label: `Price: ${minText} – ${maxText}/day`,
        onClear: () => {
          setPriceMinDraft('');
          setPriceMaxDraft('');
          commitCriteria({ priceMin: null, priceMax: null });
        },
      });
    }
    if (criteria.seatsMin > 0) {
      chips.push({
        key: 'seatsMin',
        label: `${criteria.seatsMin}+ Seats`,
        onClear: () => commitCriteria({ seatsMin: 0 }),
      });
    }
    if (criteria.status !== 'All') {
      chips.push({
        key: 'status',
        label: `Status: ${criteria.status}`,
        onClear: () => commitCriteria({ status: 'All' }),
      });
    }
    if (criteria.minRating > 0) {
      chips.push({
        key: 'minRating',
        label: `${criteria.minRating}+ Stars`,
        onClear: () => commitCriteria({ minRating: 0 }),
      });
    }
    if (criteria.sort !== 'featured') {
      chips.push({
        key: 'sort',
        label: `Sort: ${SORT_LABELS[criteria.sort]}`,
        onClear: () => commitCriteria({ sort: 'featured' }),
      });
    }
    return chips;
  }, [criteria, categoryList, locations, commitCriteria]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Explore Fleet</h1>
          <p className="mt-1 text-sm text-slate-600">
            Browse available cars, SUVs, electric vehicles, bikes, scooters, and vans across our pickup hubs.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-between md:justify-end gap-3">
          <p className="text-sm font-medium text-slate-700 tabular-nums" aria-live="polite">
            {refreshing
              ? 'Updating results...'
              : viewMode === 'map'
                ? `${vehicles.filter((v) => v.status === 'Available').length} available on map`
                : `Showing ${vehicles.length} of ${total} vehicles`}
          </p>

          <button
            type="button"
            onClick={() => setHubMapOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg cursor-pointer"
          >
            <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
            India Hub Map
          </button>

          <div
            role="group"
            aria-label="View mode"
            className="inline-flex items-center bg-white border border-slate-300 rounded-lg p-0.5 shadow-2xs"
          >
            <button
              type="button"
              aria-pressed={viewMode === 'list'}
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
              List View
            </button>
            <button
              type="button"
              aria-pressed={viewMode === 'map'}
              onClick={() => setViewMode('map')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                viewMode === 'map'
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
              Map View
            </button>
          </div>
        </div>
      </div>

      {/* Clickable Category Buttons */}
      <div className="mt-6 flex flex-wrap items-center gap-2" role="group" aria-label="Vehicle categories">
        <button
          type="button"
          aria-pressed={criteria.category === 'all'}
          onClick={() => commitCriteria({ category: 'all' })}
          className={`px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
            criteria.category === 'all'
              ? 'bg-blue-700 text-white border-blue-700'
              : 'bg-white text-slate-700 border-slate-300 hover:border-blue-600 hover:text-blue-700'
          }`}
        >
          All Vehicles
        </button>
        {categoryList.map((cat) => {
          const active = criteria.category === cat.slug;
          return (
            <button
              key={cat.slug}
              type="button"
              aria-pressed={active}
              onClick={() => commitCriteria({ category: cat.slug })}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                active
                  ? 'bg-blue-700 text-white border-blue-700'
                  : 'bg-white text-slate-700 border-slate-300 hover:border-blue-600 hover:text-blue-700'
              }`}
            >
              {cat.name}
            </button>
          );
        })}
      </div>

      {/* Filter Toolbar */}
      <div className="mt-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <SlidersHorizontal className="w-4 h-4 text-blue-700" aria-hidden="true" />
            <span>Search &amp; Filters</span>
            {facets && facets.maxPricePerDay > 0 && (
              <span className="hidden sm:inline text-xs font-normal text-slate-500">
                · Fleet rates {formatINR(facets.minPricePerDay)} – {formatINR(facets.maxPricePerDay)}/day
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-blue-700 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Reset all
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <CategorySearchInput
            value={qDraft}
            onChange={setQDraft}
            categories={categoryList}
            selectedCategory={criteria.category}
            onSelectCategory={(slug) => {
              setQDraft('');
              commitCriteria({ category: slug, q: '' });
            }}
            onSubmitSearch={(query) => {
              commitCriteria({ q: query.trim() });
            }}
          />

          <div>
            <label htmlFor="filter-category" className="sr-only">
              Category
            </label>
            <select
              id="filter-category"
              value={criteria.category}
              onChange={(e) => commitCriteria({ category: e.target.value })}
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="all">All Categories</option>
              {categoryList.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="filter-fuel" className="sr-only">
              Fuel Type
            </label>
            <select
              id="filter-fuel"
              value={criteria.fuel}
              onChange={(e) => commitCriteria({ fuel: e.target.value })}
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="All">All Fuel Types</option>
              {fuelOptions.map((fuelOption) => (
                <option key={fuelOption} value={fuelOption}>
                  {fuelOption}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="filter-trans" className="sr-only">
              Transmission
            </label>
            <select
              id="filter-trans"
              value={criteria.transmission}
              onChange={(e) => commitCriteria({ transmission: e.target.value })}
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="All">All Transmissions</option>
              {transmissionOptions.map((transOption) => (
                <option key={transOption} value={transOption}>
                  {transOption}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100">
          <LocationSelector
            state={criteria.state}
            city={criteria.city}
            locationId={criteria.locationId}
            lat={criteria.lat}
            lng={criteria.lng}
            radiusKm={criteria.radiusKm}
            onChange={(patch) => commitCriteria(patch)}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 pt-2 border-t border-slate-100">
          <div>
            <label htmlFor="filter-min-price" className="block text-xs font-medium text-slate-600 mb-1">
              Min Price / Day (INR)
            </label>
            <input
              id="filter-min-price"
              type="number"
              min={0}
              step={250}
              value={priceMinDraft}
              onChange={(e) => setPriceMinDraft(e.target.value)}
              placeholder={facets ? `e.g. ${facets.minPricePerDay}` : 'e.g. 1000'}
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label htmlFor="filter-max-price" className="block text-xs font-medium text-slate-600 mb-1">
              Max Price / Day (INR)
            </label>
            <input
              id="filter-max-price"
              type="number"
              min={0}
              step={250}
              value={priceMaxDraft}
              onChange={(e) => setPriceMaxDraft(e.target.value)}
              placeholder={facets ? `e.g. ${facets.maxPricePerDay}` : 'e.g. 4000'}
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label htmlFor="filter-seats" className="block text-xs font-medium text-slate-600 mb-1">
              Seating Capacity
            </label>
            <select
              id="filter-seats"
              value={String(criteria.seatsMin)}
              onChange={(e) => commitCriteria({ seatsMin: Number(e.target.value) || 0 })}
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="0">All Seats</option>
              <option value="2">2+ Seats</option>
              <option value="5">5+ Seats</option>
              <option value="7">7+ Seats</option>
            </select>
          </div>

          <div>
            <label htmlFor="filter-status" className="block text-xs font-medium text-slate-600 mb-1">
              Availability Status
            </label>
            <select
              id="filter-status"
              value={criteria.status}
              onChange={(e) => commitCriteria({ status: e.target.value })}
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="All">All Statuses</option>
              {statusOptions.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="filter-rating" className="block text-xs font-medium text-slate-600 mb-1">
              Minimum Rating
            </label>
            <select
              id="filter-rating"
              value={String(criteria.minRating)}
              onChange={(e) => commitCriteria({ minRating: Number(e.target.value) || 0 })}
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="0">All Ratings</option>
              <option value="4">4+ Stars</option>
              <option value="4.5">4.5+ Stars</option>
            </select>
          </div>

          <div>
            <label htmlFor="filter-sort" className="block text-xs font-medium text-slate-600 mb-1">
              Sort By
            </label>
            <select
              id="filter-sort"
              value={criteria.sort}
              onChange={(e) => handleSortChange(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="featured">Recommended</option>
              <option value="rating_desc">Highest Rated</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
              <option value="seats_desc">Seating Capacity</option>
              <option value="name_asc">Name (A–Z)</option>
            </select>
          </div>
        </div>

        {!priceValidation.valid && priceValidation.error && (
          <div
            role="alert"
            className="px-3 py-2 text-xs font-medium bg-amber-50 border border-amber-200 text-amber-900 rounded-lg"
          >
            {priceValidation.error}
          </div>
        )}

        {activeChips.length > 0 && (
          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-500">Active:</span>
            {activeChips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={chip.onClear}
                aria-label={`Remove filter ${chip.label}`}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-md cursor-pointer transition-colors"
              >
                <span>{chip.label}</span>
                <X className="w-3 h-3 text-slate-500" aria-hidden="true" />
              </button>
            ))}
          </div>
        )}

        {criteria.pickupAt && criteria.returnAt && (
          <div className="min-h-9 py-1.5 px-3 flex items-center justify-between text-xs bg-blue-50 border border-blue-200 text-blue-900 rounded-lg">
            <span className="truncate">
              Showing live available fleet for selected window (
              {new Date(criteria.pickupAt).toLocaleString('en-IN')} –{' '}
              {new Date(criteria.returnAt).toLocaleString('en-IN')})
            </span>
            <button
              type="button"
              onClick={() => commitCriteria({ pickupAt: '', returnAt: '' })}
              className="font-semibold underline ml-2 shrink-0 cursor-pointer"
            >
              Clear Dates
            </button>
          </div>
        )}
      </div>

      {/* Results */}
      <div className="mt-8">
        {viewMode === 'map' ? (
          error ? (
            <div className="p-6 bg-red-50 border border-red-200 text-red-800 rounded-xl text-sm">
              {error}
            </div>
          ) : (
            <CatalogVehicleMap
              vehicles={vehicles}
              locations={locations}
              selectedLocationId={criteria.locationId}
              pickupAt={criteria.pickupAt}
              returnAt={criteria.returnAt}
              loading={loading}
              onResetFilters={resetFilters}
              onSwitchToList={() => setViewMode('list')}
              onSelectHub={(hub) => {
                commitCriteria({
                  state: hub.state ?? 'all',
                  city: hub.city,
                  locationId: hub.id,
                });
              }}
            />
          )
        ) : loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="h-80 bg-slate-200/70 rounded-xl animate-pulse" />
            ))}
          </div>
        ) : error ? (
          <div className="p-6 bg-red-50 border border-red-200 text-red-800 rounded-xl text-sm">
            {error}
          </div>
        ) : vehicles.length === 0 ? (
          <div className="p-12 bg-white border border-slate-200 rounded-xl text-center">
            <h2 className="text-lg font-semibold text-slate-900">
              {criteria.city !== 'all'
                ? `No vehicles available in ${criteria.city}`
                : criteria.state !== 'all'
                  ? `No vehicles available in ${criteria.state}`
                  : criteria.lat !== null && criteria.lng !== null && criteria.radiusKm !== null
                    ? `No vehicles available within ${criteria.radiusKm} km`
                    : 'No vehicles match your filters'}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {criteria.city !== 'all' || criteria.state !== 'all'
                ? 'Select another state, city with an active pickup hub, or reset your filters to view the full fleet.'
                : criteria.lat !== null && criteria.lng !== null && criteria.radiusKm !== null
                  ? 'Try expanding the GPS distance radius or clearing location filters to see all available vehicles.'
                  : 'Try clearing your price ceiling, fuel preference, or hub filter to see all available vehicles.'}
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="mt-4 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
            >
              Show All Vehicles
            </button>
          </div>
        ) : (
          <>
            <div
              className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 transition-opacity ${
                refreshing ? 'opacity-70' : 'opacity-100'
              }`}
            >
              {vehicles.map((v) => (
                <VehicleCard
                  key={v.id}
                  vehicle={v}
                  pickupAt={criteria.pickupAt}
                  returnAt={criteria.returnAt}
                />
              ))}
            </div>

            {totalPages > 1 && (
              <nav className="mt-8 flex items-center justify-center gap-2" aria-label="Pagination">
                <button
                  type="button"
                  disabled={criteria.page <= 1}
                  onClick={() =>
                    commitCriteria({ page: Math.max(1, criteria.page - 1) }, false)
                  }
                  className="px-3 py-2 text-sm font-medium border border-slate-300 bg-white rounded-lg disabled:opacity-50 hover:bg-slate-50 cursor-pointer"
                >
                  Previous
                </button>
                <span className="px-3 text-sm text-slate-700 tabular-nums">
                  Page {criteria.page} of {totalPages}
                </span>
                <button
                  type="button"
                  disabled={criteria.page >= totalPages}
                  onClick={() =>
                    commitCriteria({ page: Math.min(totalPages, criteria.page + 1) }, false)
                  }
                  className="px-3 py-2 text-sm font-medium border border-slate-300 bg-white rounded-lg disabled:opacity-50 hover:bg-slate-50 cursor-pointer"
                >
                  Next
                </button>
              </nav>
            )}
          </>
        )}
      </div>
      {hubMapOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/55 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="PRUVO India Pickup Hub Map"
        >
          <div className="w-full max-w-5xl bg-white rounded-xl shadow-2xl overflow-hidden my-auto">
            <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h2 className="text-sm font-bold text-slate-900">Select Operational Pickup Hub</h2>
              <button
                type="button"
                onClick={() => setHubMapOpen(false)}
                aria-label="Close India hub map"
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <div className="p-4">
              <IndiaHubMap
                hubs={locations.length > 0 ? locations : undefined}
                selectedHubId={criteria.locationId !== 'all' ? criteria.locationId : null}
                selectActionLabel="Filter Vehicles at This Hub"
                onSelectHub={(hub) => {
                  commitCriteria({
                    state: hub.state ?? 'all',
                    city: hub.city,
                    locationId: hub.id,
                  });
                  setHubMapOpen(false);
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
