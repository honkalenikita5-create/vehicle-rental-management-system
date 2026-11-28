import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Check, Scale, Sparkles } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { formatINR } from '../shared/validation.ts';
import { useCompare } from '../context/CompareContext.tsx';
import type {
  LuggageCapacity,
  RecommendationResult,
  RentalLocation,
  TripPurpose,
  VehicleCategory,
} from '../shared/types.ts';
import { StatusBadge } from '../components/StatusBadge.tsx';
import { PickupLocationDropdown } from '../components/PickupLocationDropdown.tsx';

function isoToLocalInput(iso: string | null): string {
  if (!iso || Number.isNaN(Date.parse(iso))) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const TRIP_PURPOSES: TripPurpose[] = [
  'Daily commute',
  'Family trip',
  'Business travel',
  'Weekend getaway',
  'Long-distance travel',
  'Adventure trip',
  'Group travel',
];

export function RecommendationPage() {
  const [searchParams] = useSearchParams();
  const { isCompared, toggleCompare } = useCompare();
  const [categories, setCategories] = useState<VehicleCategory[]>([]);
  const [locations, setLocations] = useState<RentalLocation[]>([]);

  const [tripPurpose, setTripPurpose] = useState<TripPurpose>('Family trip');
  const [budgetPerDay, setBudgetPerDay] = useState(3500);
  const [categorySlug, setCategorySlug] = useState(() => searchParams.get('category') || 'any');
  const [passengers, setPassengers] = useState(5);
  const [luggageCapacity, setLuggageCapacity] = useState<LuggageCapacity>('Medium');
  const [fuelPreference, setFuelPreference] = useState('Any');
  const [evPreference, setEvPreference] = useState<'any' | 'prefer' | 'only'>('any');
  const [transmissionPreference, setTransmissionPreference] = useState('Any');
  const [locationId, setLocationId] = useState(() => searchParams.get('locationId') || 'any');
  const [selectedState, setSelectedState] = useState(() => searchParams.get('state') || 'all');
  const [selectedCity, setSelectedCity] = useState(() => searchParams.get('city') || 'all');
  const [pickupAt, setPickupAt] = useState(() => isoToLocalInput(searchParams.get('pickupAt')));
  const [returnAt, setReturnAt] = useState(() => isoToLocalInput(searchParams.get('returnAt')));

  const [results, setResults] = useState<RecommendationResult[]>([]);
  const [algorithmName, setAlgorithmName] = useState('');
  const [rentalDays, setRentalDays] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runRecommendation = async () => {
    setLoading(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = {
        tripPurpose,
        budgetPerDay,
        categorySlug,
        passengers,
        luggageCapacity,
        fuelPreference,
        evPreference,
        transmissionPreference,
        locationId,
        limit: 3,
      };
      if (pickupAt && returnAt) {
        payload.pickupAt = new Date(pickupAt).toISOString();
        payload.returnAt = new Date(returnAt).toISOString();
      }
      const res = await apiFetch<{
        algorithm: string;
        rentalDays: number;
        recommendations: RecommendationResult[];
      }>('/api/recommendations', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setAlgorithmName(res.algorithm);
      setRentalDays(res.rentalDays ?? 1);
      setResults(res.recommendations);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate recommendations.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    Promise.all([
      apiFetch<{ categories: VehicleCategory[] }>('/api/categories'),
      apiFetch<{ locations: RentalLocation[] }>('/api/locations'),
    ])
      .then(([c, l]) => {
        setCategories(c.categories);
        setLocations(l.locations);
      })
      .catch(() => {});
    void runRecommendation();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runRecommendation();
  };

  const dateQuery =
    pickupAt && returnAt
      ? `?pickupAt=${encodeURIComponent(new Date(pickupAt).toISOString())}&returnAt=${encodeURIComponent(new Date(returnAt).toISOString())}`
      : '';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="max-w-3xl">
        <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-700">
          <Sparkles className="w-4 h-4" aria-hidden="true" />
          <span>PRUVO SmartFit AI · Weighted 9-Factor Recommendation Engine</span>
        </div>
        <h1 className="mt-2 text-3xl font-bold text-slate-900">
          Find My Perfect Ride
        </h1>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
          Tell SmartFit AI about your trip purpose, budget, passengers, luggage, and schedule. We score every live available unit in our fleet and return your top three compatible matches—never unavailable vehicles.
        </p>
      </div>

      <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div>
            <label htmlFor="ai-purpose" className="block text-xs font-semibold text-slate-700 mb-1">
              Trip Purpose
            </label>
            <select
              id="ai-purpose"
              value={tripPurpose}
              onChange={(e) => setTripPurpose(e.target.value as TripPurpose)}
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {TRIP_PURPOSES.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="ai-budget" className="block text-xs font-semibold text-slate-700 mb-1">
              Target Daily Budget (INR): <span className="font-mono tabular-nums">{formatINR(budgetPerDay)}</span>
            </label>
            <input
              id="ai-budget"
              type="range"
              min={500}
              max={12000}
              step={250}
              value={budgetPerDay}
              onChange={(e) => setBudgetPerDay(Number(e.target.value))}
              className="w-full accent-blue-700"
            />
            <div className="flex justify-between text-xs text-slate-500 font-mono tabular-nums">
              <span>₹500</span>
              <span>₹12,000</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="ai-passengers" className="block text-xs font-semibold text-slate-700 mb-1">
                Passengers
              </label>
              <input
                id="ai-passengers"
                type="number"
                min={1}
                max={12}
                value={passengers}
                onChange={(e) => setPassengers(Number(e.target.value))}
                className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="ai-luggage" className="block text-xs font-semibold text-slate-700 mb-1">
                Luggage Needed
              </label>
              <select
                id="ai-luggage"
                value={luggageCapacity}
                onChange={(e) => setLuggageCapacity(e.target.value as LuggageCapacity)}
                className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Light">Light (Backpacks)</option>
                <option value="Medium">Medium (2–3 Bags)</option>
                <option value="Large">Large (4+ Suitcases)</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="ai-category" className="block text-xs font-semibold text-slate-700 mb-1">
              Preferred Vehicle Category
            </label>
            <select
              id="ai-category"
              value={categorySlug}
              onChange={(e) => setCategorySlug(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="any">Any Category</option>
              {categories.map((c) => (
                <option key={c.id} value={c.slug}>{c.name}</option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="ai-fuel" className="block text-xs font-semibold text-slate-700 mb-1">
                Fuel Preference
              </label>
              <select
                id="ai-fuel"
                value={fuelPreference}
                onChange={(e) => setFuelPreference(e.target.value)}
                className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Any">Any Fuel</option>
                <option value="Petrol">Petrol</option>
                <option value="Diesel">Diesel</option>
                <option value="Electric">Electric</option>
                <option value="Hybrid">Hybrid</option>
              </select>
            </div>

            <div>
              <label htmlFor="ai-trans" className="block text-xs font-semibold text-slate-700 mb-1">
                Transmission
              </label>
              <select
                id="ai-trans"
                value={transmissionPreference}
                onChange={(e) => setTransmissionPreference(e.target.value)}
                className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Any">Any</option>
                <option value="Automatic">Automatic</option>
                <option value="Manual">Manual</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="ai-ev" className="block text-xs font-semibold text-slate-700 mb-1">
              EV Preference
            </label>
            <select
              id="ai-ev"
              value={evPreference}
              onChange={(e) => setEvPreference(e.target.value as 'any' | 'prefer' | 'only')}
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="any">Any Powertrain</option>
              <option value="prefer">Prefer Electric / Hybrid</option>
              <option value="only">Only Electric (EV)</option>
            </select>
          </div>

          <div>
            <label htmlFor="ai-location" className="block text-xs font-semibold text-slate-700 mb-1">
              Pickup Location Hub
            </label>
            <PickupLocationDropdown
              id="ai-location"
              value={locationId}
              stateValue={selectedState}
              cityValue={selectedCity}
              allValue="any"
              allLabel="Any City Hub"
              size="sm"
              initialLocations={locations}
              ariaLabel="Pickup Location Hub"
              onChange={(next) => {
                setLocationId(next.locationId);
                setSelectedState(next.state);
                setSelectedCity(next.city);
              }}
            />
          </div>

          <div className="pt-2 border-t border-slate-100 space-y-3">
            <p className="text-xs font-semibold text-slate-700">Rental Dates (For Live Availability &amp; Total Estimate)</p>
            <div>
              <label htmlFor="ai-pickup" className="block text-xs text-slate-500 mb-1">Rental Start Date &amp; Time</label>
              <input
                id="ai-pickup"
                type="datetime-local"
                value={pickupAt}
                onChange={(e) => setPickupAt(e.target.value)}
                className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="ai-return" className="block text-xs text-slate-500 mb-1">Rental Return Date &amp; Time</label>
              <input
                id="ai-return"
                type="datetime-local"
                value={returnAt}
                onChange={(e) => setReturnAt(e.target.value)}
                className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {error && (
            <div className="p-3 text-xs bg-red-50 border border-red-200 text-red-800 rounded-lg">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
          >
            {loading ? 'Running SmartFit AI...' : 'Find My Top 3 Matches'}
          </button>
        </form>

        <div className="lg:col-span-8 space-y-5">
          {algorithmName && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>{algorithmName}</span>
              <span className="tabular-nums">
                Showing top {results.length} available vehicle{results.length === 1 ? '' : 's'}
                {rentalDays > 1 ? ` · ${rentalDays}-day estimate` : ''}
              </span>
            </div>
          )}

          {loading ? (
            <div className="space-y-4">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-52 bg-slate-200/70 rounded-xl animate-pulse" />
              ))}
            </div>
          ) : results.length === 0 ? (
            <div className="p-10 bg-white border border-slate-200 rounded-xl text-center text-sm text-slate-600">
              No vehicles are currently available for that exact schedule. Try adjusting your dates or widening your hub preference.
            </div>
          ) : (
            results.map((rec, index) => {
              const compared = isCompared(rec.vehicle.id);
              return (
                <article
                  key={rec.vehicle.id}
                  className={`bg-white border rounded-xl overflow-hidden grid grid-cols-1 md:grid-cols-12 ${
                    index === 0 ? 'border-blue-300 shadow-sm' : 'border-slate-200'
                  }`}
                >
                  <div className="md:col-span-4 bg-slate-100 aspect-[4/3] md:aspect-auto">
                    <img
                      src={rec.vehicle.images[0]}
                      alt={rec.vehicle.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>

                  <div className="md:col-span-8 p-5 flex flex-col justify-between">
                    <div>
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <p className="text-xs font-semibold text-blue-700">
                            Top #{index + 1} · {rec.matchLabel}
                          </p>
                          <h2 className="mt-0.5 text-xl font-bold text-slate-900">{rec.vehicle.name}</h2>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {rec.vehicle.categoryName ?? rec.vehicle.categorySlug} · {rec.vehicle.fuelType} · {rec.vehicle.transmission} · {rec.vehicle.seatingCapacity} Seats · {rec.vehicle.specs.bootSpace} · {rec.vehicle.locationCity}
                          </p>
                        </div>

                        <div className="text-right">
                          <p className="text-xs text-slate-500">Compatibility</p>
                          <p className="text-2xl font-bold font-mono text-blue-700 tabular-nums">
                            {rec.totalScore}%
                          </p>
                        </div>
                      </div>

                      <p className="mt-3 p-3 bg-blue-50/70 border border-blue-100 rounded-lg text-xs text-slate-800 leading-relaxed">
                        {rec.summarySentence}
                      </p>

                      {/* 9-Factor SmartFit Breakdown */}
                      <div className="mt-3 grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-1.5 text-center bg-slate-50 border border-slate-100 rounded-lg p-2 text-[11px]">
                        <div>
                          <p className="text-slate-500">Budget</p>
                          <p className="font-mono font-semibold text-slate-900 tabular-nums">{rec.breakdown.budgetScore}/22</p>
                        </div>
                        <div>
                          <p className="text-slate-500">Cat</p>
                          <p className="font-mono font-semibold text-slate-900 tabular-nums">{rec.breakdown.categoryScore}/16</p>
                        </div>
                        <div>
                          <p className="text-slate-500">Seats</p>
                          <p className="font-mono font-semibold text-slate-900 tabular-nums">{rec.breakdown.passengerScore}/15</p>
                        </div>
                        <div>
                          <p className="text-slate-500">Boot</p>
                          <p className="font-mono font-semibold text-slate-900 tabular-nums">{rec.breakdown.luggageScore}/12</p>
                        </div>
                        <div>
                          <p className="text-slate-500">Trip</p>
                          <p className="font-mono font-semibold text-slate-900 tabular-nums">{rec.breakdown.tripPurposeScore}/10</p>
                        </div>
                        <div>
                          <p className="text-slate-500">Fuel</p>
                          <p className="font-mono font-semibold text-slate-900 tabular-nums">{rec.breakdown.fuelScore}/8</p>
                        </div>
                        <div>
                          <p className="text-slate-500">Gear</p>
                          <p className="font-mono font-semibold text-slate-900 tabular-nums">{rec.breakdown.transmissionScore}/7</p>
                        </div>
                        <div>
                          <p className="text-slate-500">Hub</p>
                          <p className="font-mono font-semibold text-slate-900 tabular-nums">{rec.breakdown.locationScore}/6</p>
                        </div>
                        <div>
                          <p className="text-slate-500">Ready</p>
                          <p className="font-mono font-semibold text-slate-900 tabular-nums">{rec.breakdown.availabilityScore}/4</p>
                        </div>
                      </div>

                      <ul className="mt-3 space-y-1">
                        {rec.reasons.slice(0, 3).map((reason) => (
                          <li key={reason} className="flex items-start gap-2 text-xs text-slate-700">
                            <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                            <span>{reason}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-4">
                        <div>
                          <p className="text-[11px] text-slate-500">Daily Rate</p>
                          <p className="text-base font-bold text-slate-900 font-mono tabular-nums">
                            {formatINR(rec.vehicle.pricePerDay)}/day
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-slate-500">
                            Est. Total ({rec.estimatedRentalDays}d incl. deposit)
                          </p>
                          <p className="text-base font-bold text-blue-700 font-mono tabular-nums">
                            {formatINR(rec.estimatedTotalCost)}
                          </p>
                        </div>
                        <StatusBadge status="Available" />
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => toggleCompare(rec.vehicle.id)}
                          className={`inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold rounded-lg border cursor-pointer ${
                            compared
                              ? 'bg-blue-50 border-blue-300 text-blue-800'
                              : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <Scale className="w-3.5 h-3.5" aria-hidden="true" />
                          {compared ? 'In Compare' : 'Compare'}
                        </button>
                        <Link
                          to={`/vehicles/${rec.vehicle.id}${dateQuery}`}
                          className="px-3.5 py-2 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                        >
                          Details
                        </Link>
                        <Link
                          to={`/vehicles/${rec.vehicle.id}${dateQuery ? `${dateQuery}&book=1` : '?book=1'}`}
                          className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                        >
                          Book Now
                        </Link>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
