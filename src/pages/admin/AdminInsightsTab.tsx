import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, BarChart3, CalendarRange, MapPin, TrendingUp, Wrench } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { formatINR } from '../../shared/validation.ts';
import type { SmartFleetInsights } from '../../shared/types.ts';

export function AdminInsightsTab() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [insights, setInsights] = useState<SmartFleetInsights | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadInsights = useCallback(async (fromDate: string, toDate: string) => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (fromDate) qs.set('from', fromDate);
      if (toDate) qs.set('to', toDate);
      const query = qs.toString();
      const res = await apiFetch<{ insights: SmartFleetInsights }>(
        `/api/admin/insights${query ? `?${query}` : ''}`,
      );
      setInsights(res.insights);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Smart Fleet Insights.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadInsights('', '');
  }, [loadInsights]);

  const handleApplyFilter = (e: FormEvent) => {
    e.preventDefault();
    void loadInsights(from, to);
  };

  const handleClearFilter = () => {
    setFrom('');
    setTo('');
    void loadInsights('', '');
  };

  const maxMonthlyRev = Math.max(1, ...(insights?.monthlyTrends.map((m) => m.revenue) ?? [1]));
  const maxCatCount = Math.max(1, ...(insights?.popularCategories.map((c) => c.bookingsCount) ?? [1]));

  return (
    <div className="space-y-6">
      {/* Header + Date Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-700">
            <TrendingUp className="w-4 h-4" aria-hidden="true" />
            <span>Smart Fleet Insights &amp; Operational Analytics</span>
          </div>
          <h2 className="mt-1 text-xl font-bold text-slate-900">Fleet Performance &amp; Demand Forecast</h2>
          <p className="text-xs text-slate-500">
            Analyze booking frequency, category popularity, vehicle utilization, maintenance costs, and historical demand trends.
          </p>
        </div>

        <form onSubmit={handleApplyFilter} className="flex flex-wrap items-end gap-2">
          <div>
            <label htmlFor="insights-from" className="block text-[11px] font-semibold text-slate-600 mb-1">
              From Date
            </label>
            <input
              id="insights-from"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="insights-to" className="block text-[11px] font-semibold text-slate-600 mb-1">
              To Date
            </label>
            <input
              id="insights-to"
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="h-9 px-3.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer disabled:opacity-60"
          >
            Apply Filter
          </button>
          {(from || to) && (
            <button
              type="button"
              onClick={handleClearFilter}
              className="h-9 px-3 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Clear
            </button>
          )}
        </form>
      </div>

      {error && (
        <div className="p-4 text-xs bg-red-50 border border-red-200 text-red-800 rounded-xl">{error}</div>
      )}

      {loading && !insights ? (
        <div className="h-72 bg-slate-200/70 rounded-xl animate-pulse" />
      ) : insights ? (
        <>
          {/* KPI Summary Strip */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            {[
              {
                label: 'Total Bookings',
                value: insights.summary.totalBookings,
                sub: `${insights.summary.completedBookings} completed`,
              },
              {
                label: 'Avg Rental Duration',
                value: `${insights.summary.averageRentalDays} days`,
                sub: 'Non-cancelled trips',
              },
              {
                label: 'Fleet Utilization',
                value: `${insights.summary.fleetUtilizationRatePct}%`,
                sub: 'Currently rented share',
              },
              {
                label: 'Cancellation Rate',
                value: `${insights.summary.cancellationRatePct}%`,
                sub: `${insights.summary.cancelledBookings} cancelled · ${insights.summary.rejectedBookings} rejected`,
              },
              {
                label: 'Completed Revenue',
                value: formatINR(insights.summary.totalRevenue),
                sub: insights.range.from || insights.range.to ? 'Filtered period' : 'All recorded periods',
              },
              {
                label: 'Maintenance Spend',
                value: formatINR(insights.summary.totalMaintenanceCost),
                sub: `${insights.summary.totalMaintenanceEvents} service events`,
              },
            ].map((kpi) => (
              <div key={kpi.label} className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-[11px] font-medium text-slate-500">{kpi.label}</p>
                <p className="mt-1 text-xl font-bold text-slate-900 tabular-nums">{kpi.value}</p>
                <p className="mt-1 text-[11px] text-slate-500">{kpi.sub}</p>
              </div>
            ))}
          </div>

          {/* Statistical Demand Forecast Banner */}
          <section className="bg-slate-900 text-white rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1 max-w-2xl">
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-300">
                  <CalendarRange className="w-4 h-4" aria-hidden="true" />
                  <span>Demand Forecasting · {insights.forecast.nextMonthLabel} (Statistical Estimate)</span>
                </div>
                <h3 className="text-lg font-bold">
                  Estimate Only — Not Guaranteed Demand
                </h3>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {insights.forecast.disclaimer}
                </p>
                <p className="text-[11px] text-slate-400">
                  Methodology: {insights.forecast.methodology}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-3 shrink-0 w-full sm:w-auto">
                <div className="bg-slate-800 border border-slate-700 rounded-lg px-4 py-3">
                  <p className="text-[11px] text-slate-400">Est. Bookings</p>
                  <p className="mt-0.5 text-xl font-bold tabular-nums">{insights.forecast.projectedBookings}</p>
                </div>
                <div className="bg-slate-800 border border-slate-700 rounded-lg px-4 py-3">
                  <p className="text-[11px] text-slate-400">Est. Revenue</p>
                  <p className="mt-0.5 text-xl font-bold tabular-nums">{formatINR(insights.forecast.projectedRevenue)}</p>
                </div>
                <div className="bg-slate-800 border border-slate-700 rounded-lg px-4 py-3">
                  <p className="text-[11px] text-slate-400">Historical Trend</p>
                  <p className="mt-0.5 text-sm font-bold text-blue-300">{insights.forecast.trendDirection}</p>
                </div>
              </div>
            </div>

            {insights.forecast.topDemandCategories.length > 0 && (
              <div className="pt-3 border-t border-slate-800">
                <p className="text-xs font-semibold text-slate-300 mb-2">
                  Projected High-Demand Categories (Statistical Estimate)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {insights.forecast.topDemandCategories.map((cat) => (
                    <div key={cat.category} className="bg-slate-800/80 border border-slate-700 rounded-lg px-3.5 py-2.5 text-xs">
                      <div className="flex items-center justify-between font-semibold">
                        <span>{cat.category}</span>
                        <span className="text-blue-300 tabular-nums">~{cat.projectedBookings} bookings</span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-400">{cat.basis}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Monthly Trends + Popular Categories */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-blue-700" aria-hidden="true" />
                  Monthly Revenue &amp; Booking Trends
                </h3>
                <span className="text-[11px] text-slate-500">By booking month</span>
              </div>

              {insights.monthlyTrends.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">No booking records in the selected date window.</p>
              ) : (
                <div className="space-y-3">
                  {insights.monthlyTrends.map((row) => {
                    const widthPct = Math.max(4, Math.round((row.revenue / maxMonthlyRev) * 100));
                    return (
                      <div key={row.month} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-mono font-semibold text-slate-800">{row.month}</span>
                          <span className="text-slate-600 tabular-nums">
                            {row.bookings} bookings ({row.cancelled} cancelled) ·{' '}
                            <strong className="text-slate-900">{formatINR(row.revenue)}</strong>
                          </span>
                        </div>
                        <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-blue-700 rounded-full"
                            style={{ width: `${row.revenue > 0 ? widthPct : 2}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Popular Vehicle Categories</h3>
                <span className="text-[11px] text-slate-500">Completed &amp; active demand</span>
              </div>

              {insights.popularCategories.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">No category activity in the selected range.</p>
              ) : (
                <div className="space-y-3">
                  {insights.popularCategories.map((cat) => {
                    const widthPct = Math.max(6, Math.round((cat.bookingsCount / maxCatCount) * 100));
                    return (
                      <div key={cat.category} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-800">{cat.category}</span>
                          <span className="text-slate-600 tabular-nums">
                            {cat.bookingsCount} bookings · {cat.daysBooked} days ·{' '}
                            <strong className="text-slate-900">{formatINR(cat.revenue)}</strong>
                          </span>
                        </div>
                        <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                          <div className="h-full bg-slate-900 rounded-full" style={{ width: `${widthPct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* Tables: Most Rented Vehicles + Maintenance Frequency */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Most Frequently Rented Vehicles</h3>
                <span className="text-[11px] text-slate-500">Top {insights.mostRentedVehicles.length}</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2.5 px-4 font-semibold">Vehicle</th>
                      <th className="py-2.5 px-4 font-semibold">Category</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Bookings</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Days</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Utilization</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {insights.mostRentedVehicles.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-6 text-center text-slate-500">
                          No vehicle rental history found.
                        </td>
                      </tr>
                    ) : (
                      insights.mostRentedVehicles.map((v) => (
                        <tr key={v.vehicleId} className="hover:bg-slate-50">
                          <td className="py-2.5 px-4">
                            <p className="font-semibold text-slate-900">{v.vehicleName}</p>
                            <p className="text-[11px] font-mono text-slate-500">{v.registrationNumber}</p>
                          </td>
                          <td className="py-2.5 px-4 text-slate-600">{v.categoryName}</td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums">{v.bookingsCount}</td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums">{v.daysBooked}</td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-blue-700">
                            {v.utilizationPct}%
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                            {formatINR(v.revenue)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Wrench className="w-4 h-4 text-slate-700" aria-hidden="true" />
                  Maintenance Frequency &amp; Cost by Vehicle
                </h3>
                <span className="text-[11px] text-slate-500">{insights.maintenanceFrequency.length} vehicles</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2.5 px-4 font-semibold">Vehicle</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Services</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Total Cost</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Last Service</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {insights.maintenanceFrequency.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-slate-500">
                          No maintenance events logged in this range.
                        </td>
                      </tr>
                    ) : (
                      insights.maintenanceFrequency.map((m) => (
                        <tr key={m.vehicleId} className="hover:bg-slate-50">
                          <td className="py-2.5 px-4">
                            <p className="font-semibold text-slate-900">{m.vehicleName}</p>
                            <p className="text-[11px] font-mono text-slate-500">{m.registrationNumber}</p>
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">
                            {m.serviceCount}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                            {formatINR(m.totalCost)}
                          </td>
                          <td className="py-2.5 px-4 text-right text-slate-600 whitespace-nowrap">
                            {m.lastServiceDate ? new Date(m.lastServiceDate).toLocaleDateString('en-IN') : '—'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          {/* Hub Performance Breakdown */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <MapPin className="w-4 h-4 text-blue-700" aria-hidden="true" />
                Hub Performance Breakdown
              </h3>
              <span className="text-[11px] text-slate-500">
                {insights.hubPerformance.length} pickup hub{insights.hubPerformance.length === 1 ? '' : 's'}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Pickup Hub</th>
                    <th className="py-2.5 px-4 font-semibold">City</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Fleet Units</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Bookings</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Completed</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Demand Share</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {insights.hubPerformance.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-slate-500">
                        No hub activity recorded in the selected window.
                      </td>
                    </tr>
                  ) : (
                    insights.hubPerformance.map((hub) => (
                      <tr key={hub.locationId} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-semibold text-slate-900">{hub.locationName}</td>
                        <td className="py-2.5 px-4 text-slate-600">{hub.city}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">{hub.fleetCount}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums">{hub.bookingsCount}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">{hub.completedCount}</td>
                        <td className="py-2.5 px-4 text-right">
                          <div className="inline-flex items-center gap-2 justify-end">
                            <div className="w-16 h-2 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-blue-700 rounded-full"
                                style={{ width: `${Math.min(100, Math.max(hub.bookingsCount > 0 ? 6 : 0, hub.utilizationPct))}%` }}
                              />
                            </div>
                            <span className="font-mono tabular-nums font-semibold text-blue-700 w-9 text-right">
                              {hub.utilizationPct}%
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {formatINR(hub.revenue)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <div className="flex items-center gap-2 text-[11px] text-slate-500">
            <AlertCircle className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
            <span>
              Demand forecasts and projected category demand are statistical estimates computed from historical database booking logs and are not guaranteed future demand.
            </span>
          </div>
        </>
      ) : null}
    </div>
  );
}
