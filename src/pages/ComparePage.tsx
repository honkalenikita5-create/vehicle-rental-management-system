import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Plus, Scale, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { useCompare } from '../context/CompareContext.tsx';
import { formatINR } from '../shared/validation.ts';
import { estimateVehicleLuggageTier } from '../shared/recommendation.ts';
import type { LuggageCapacity, TripPurpose, Vehicle } from '../shared/types.ts';
import { StatusBadge } from '../components/StatusBadge.tsx';

interface CompareResponse {
  vehicles: Vehicle[];
  recommendedVehicleId: string | null;
  recommendedVehicleReason: string | null;
  scoresByVehicleId: Record<string, { score: number; summary: string; reasons: string[] }>;
}

export function ComparePage() {
  const { compareIds, toggleCompare, removeCompare, clearCompare } = useCompare();

  const [catalog, setCatalog] = useState<Vehicle[]>([]);
  const [data, setData] = useState<CompareResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [addVehicleId, setAddVehicleId] = useState('');

  // Quick customer preference controls to highlight "Most Suitable Option"
  const [tripPurpose, setTripPurpose] = useState<TripPurpose>('Family trip');
  const [budgetPerDay, setBudgetPerDay] = useState(3500);
  const [passengers, setPassengers] = useState(5);
  const [luggageCapacity, setLuggageCapacity] = useState<LuggageCapacity>('Medium');

  useEffect(() => {
    apiFetch<{ vehicles: Vehicle[] }>('/api/vehicles?limit=50')
      .then((res) => setCatalog(res.vehicles))
      .catch(() => {});
  }, []);

  const runComparison = useCallback(async () => {
    if (compareIds.length === 0) {
      setData(null);
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<CompareResponse>('/api/compare', {
        method: 'POST',
        body: JSON.stringify({
          vehicleIds: compareIds,
          criteria: { tripPurpose, budgetPerDay, passengers, luggageCapacity },
        }),
      });
      setData(res);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [compareIds, tripPurpose, budgetPerDay, passengers, luggageCapacity]);

  useEffect(() => {
    void runComparison();
  }, [runComparison]);

  const availableToAdd = catalog.filter((v) => !compareIds.includes(v.id));

  const handleAddSelect = () => {
    if (!addVehicleId) return;
    toggleCompare(addVehicleId);
    setAddVehicleId('');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-700">
            <Scale className="w-4 h-4" aria-hidden="true" />
            <span>Side-by-Side Fleet Comparison (Up to 3 Vehicles)</span>
          </div>
          <h1 className="mt-1.5 text-3xl font-bold text-slate-900">Compare Vehicles</h1>
          <p className="mt-1 text-sm text-slate-600">
            Compare pricing, fuel, mileage, seats, luggage space, and pickup hubs side-by-side. Set your trip criteria to highlight the most suitable match.
          </p>
        </div>

        {compareIds.length > 0 && (
          <button
            type="button"
            onClick={clearCompare}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer self-start md:self-auto"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            Clear Selection
          </button>
        )}
      </div>

      {/* Add vehicle picker + Criteria bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
        <div className="lg:col-span-4">
          <label htmlFor="cmp-add" className="block text-xs font-semibold text-slate-700 mb-1">
            Add Vehicle to Compare ({compareIds.length}/3)
          </label>
          <div className="flex gap-2">
            <select
              id="cmp-add"
              value={addVehicleId}
              disabled={compareIds.length >= 3}
              onChange={(e) => setAddVehicleId(e.target.value)}
              className="flex-1 h-10 px-3 text-xs border border-slate-300 rounded-lg bg-white disabled:opacity-50"
            >
              <option value="">
                {compareIds.length >= 3 ? 'Maximum 3 vehicles selected' : 'Select a vehicle...'}
              </option>
              {availableToAdd.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} ({formatINR(v.pricePerDay)}/day)
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!addVehicleId || compareIds.length >= 3}
              onClick={handleAddSelect}
              className="inline-flex items-center gap-1 px-3.5 h-10 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-50 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Add
            </button>
          </div>
        </div>

        <div className="lg:col-span-2">
          <label htmlFor="cmp-purpose" className="block text-xs font-semibold text-slate-700 mb-1">
            Trip Purpose
          </label>
          <select
            id="cmp-purpose"
            value={tripPurpose}
            onChange={(e) => setTripPurpose(e.target.value as TripPurpose)}
            className="w-full h-10 px-2.5 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="Daily commute">Daily commute</option>
            <option value="Family trip">Family trip</option>
            <option value="Business travel">Business travel</option>
            <option value="Weekend getaway">Weekend getaway</option>
            <option value="Long-distance travel">Long-distance travel</option>
            <option value="Adventure trip">Adventure trip</option>
            <option value="Group travel">Group travel</option>
          </select>
        </div>

        <div className="lg:col-span-2">
          <label htmlFor="cmp-budget" className="block text-xs font-semibold text-slate-700 mb-1">
            Target Budget / Day
          </label>
          <input
            id="cmp-budget"
            type="number"
            min={500}
            step={250}
            value={budgetPerDay}
            onChange={(e) => setBudgetPerDay(Number(e.target.value) || 500)}
            className="w-full h-10 px-3 text-xs border border-slate-300 rounded-lg"
          />
        </div>

        <div className="lg:col-span-2">
          <label htmlFor="cmp-passengers" className="block text-xs font-semibold text-slate-700 mb-1">
            Passengers
          </label>
          <input
            id="cmp-passengers"
            type="number"
            min={1}
            max={12}
            value={passengers}
            onChange={(e) => setPassengers(Number(e.target.value) || 1)}
            className="w-full h-10 px-3 text-xs border border-slate-300 rounded-lg"
          />
        </div>

        <div className="lg:col-span-2">
          <label htmlFor="cmp-luggage" className="block text-xs font-semibold text-slate-700 mb-1">
            Luggage Needed
          </label>
          <select
            id="cmp-luggage"
            value={luggageCapacity}
            onChange={(e) => setLuggageCapacity(e.target.value as LuggageCapacity)}
            className="w-full h-10 px-2.5 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="Light">Light</option>
            <option value="Medium">Medium</option>
            <option value="Large">Large</option>
          </select>
        </div>
      </div>

      {compareIds.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3">
          <Scale className="w-10 h-10 text-slate-400 mx-auto" aria-hidden="true" />
          <h2 className="text-lg font-semibold text-slate-900">No vehicles selected for comparison</h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Pick vehicles using the selector above or click &ldquo;Compare&rdquo; on any vehicle card in our fleet catalogue.
          </p>
          <Link
            to="/vehicles"
            className="inline-block mt-2 px-5 py-2.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
          >
            Browse Vehicles
          </Link>
        </div>
      ) : loading && !data ? (
        <div className="h-96 bg-slate-200/70 rounded-xl animate-pulse" />
      ) : data && data.vehicles.length > 0 ? (
        <div className="space-y-4">
          {data.recommendedVehicleReason && (
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex items-start gap-3 text-xs text-blue-950">
              <CheckCircle2 className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-bold">
                  Most Suitable Option:{' '}
                  {data.vehicles.find((v) => v.id === data.recommendedVehicleId)?.name}
                </p>
                <p className="mt-0.5 text-blue-900">{data.recommendedVehicleReason}</p>
              </div>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50">
                    <th className="py-4 px-4 font-semibold text-slate-600 w-44 align-top">Specification</th>
                    {data.vehicles.map((v) => {
                      const isBest = v.id === data.recommendedVehicleId;
                      const scoreInfo = data.scoresByVehicleId[v.id];
                      return (
                        <th
                          key={v.id}
                          className={`py-4 px-4 align-top min-w-[230px] ${
                            isBest ? 'bg-blue-50/60 border-x border-blue-200' : ''
                          }`}
                        >
                          <div className="space-y-3">
                            {isBest && (
                              <div className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-semibold bg-blue-700 text-white rounded-md">
                                <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                                Most Suitable Option ({scoreInfo?.score ?? 0}%)
                              </div>
                            )}
                            {!isBest && scoreInfo && (
                              <div className="text-[11px] font-medium text-slate-500 tabular-nums">
                                Suitability Score: {scoreInfo.score}%
                              </div>
                            )}
                            <div className="aspect-[16/10] bg-slate-100 rounded-lg overflow-hidden border border-slate-200">
                              <img
                                src={v.images[0]}
                                alt={v.name}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="text-sm font-bold text-slate-900">{v.name}</p>
                                <p className="text-[11px] font-normal text-slate-500">
                                  {v.brand} · {v.year}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => removeCompare(v.id)}
                                className="text-[11px] font-medium text-red-700 hover:underline cursor-pointer"
                              >
                                Remove
                              </button>
                            </div>
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {[
                    {
                      label: 'Daily Rental Rate',
                      render: (v: Vehicle) => (
                        <span className="text-base font-bold text-slate-900 font-mono tabular-nums">
                          {formatINR(v.pricePerDay)} / day
                        </span>
                      ),
                    },
                    {
                      label: 'Security Deposit',
                      render: (v: Vehicle) => (
                        <span className="font-mono tabular-nums font-medium">{formatINR(v.securityDeposit)}</span>
                      ),
                    },
                    {
                      label: 'Availability Status',
                      render: (v: Vehicle) => <StatusBadge status={v.status} />,
                    },
                    {
                      label: 'Customer Rating',
                      render: (v: Vehicle) =>
                        v.reviewCount && v.reviewCount > 0 ? (
                          <span className="font-medium text-slate-900 tabular-nums">
                            ★ {v.averageRating?.toFixed(1)} ({v.reviewCount} review{v.reviewCount === 1 ? '' : 's'})
                          </span>
                        ) : (
                          <span className="text-slate-500">No reviews yet</span>
                        ),
                    },
                    {
                      label: 'Category',
                      render: (v: Vehicle) => v.categoryName ?? v.categorySlug,
                    },
                    {
                      label: 'Fuel Type',
                      render: (v: Vehicle) => v.fuelType,
                    },
                    {
                      label: 'Mileage / Range',
                      render: (v: Vehicle) => v.mileageKmplOrRange,
                    },
                    {
                      label: 'Transmission',
                      render: (v: Vehicle) => v.transmission,
                    },
                    {
                      label: 'Seating Capacity',
                      render: (v: Vehicle) => `${v.seatingCapacity} Passengers`,
                    },
                    {
                      label: 'Luggage / Boot Space',
                      render: (v: Vehicle) => `${v.specs.bootSpace} (${estimateVehicleLuggageTier(v)})`,
                    },
                    {
                      label: 'Engine / Battery',
                      render: (v: Vehicle) => v.specs.engineOrBattery,
                    },
                    {
                      label: 'Safety & Tech',
                      render: (v: Vehicle) =>
                        `${v.specs.airbags} · ${[v.specs.ac ? 'AC' : null, v.specs.gps ? 'GPS' : null, v.specs.abs ? 'ABS' : null].filter(Boolean).join(', ')}`,
                    },
                    {
                      label: 'Pickup Hub',
                      render: (v: Vehicle) => v.locationName ?? v.locationCity ?? 'PRUVO Hub',
                    },
                  ].map((row) => (
                    <tr key={row.label} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-semibold text-slate-700">{row.label}</td>
                      {data.vehicles.map((v) => (
                        <td
                          key={v.id}
                          className={`py-3 px-4 text-slate-800 ${
                            v.id === data.recommendedVehicleId ? 'bg-blue-50/30 border-x border-blue-100' : ''
                          }`}
                        >
                          {row.render(v)}
                        </td>
                      ))}
                    </tr>
                  ))}
                  <tr>
                    <td className="py-4 px-4 font-semibold text-slate-700">Action</td>
                    {data.vehicles.map((v) => (
                      <td
                        key={v.id}
                        className={`py-4 px-4 ${
                          v.id === data.recommendedVehicleId ? 'bg-blue-50/30 border-x border-blue-100' : ''
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <Link
                            to={`/vehicles/${v.id}`}
                            className="px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                          >
                            Details
                          </Link>
                          <Link
                            to={`/vehicles/${v.id}?book=1`}
                            className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${
                              v.status === 'Available'
                                ? 'text-white bg-blue-700 hover:bg-blue-800'
                                : 'text-slate-400 bg-slate-100 pointer-events-none'
                            }`}
                          >
                            Book
                          </Link>
                        </div>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
