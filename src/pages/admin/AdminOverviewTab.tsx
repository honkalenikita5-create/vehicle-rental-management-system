import { formatINR } from '../../shared/validation.ts';
import type { AdminDashboardStats, Booking, UserPublic } from '../../shared/types.ts';
import { StatusBadge } from '../../components/StatusBadge.tsx';
import { NearbyVehiclesMap } from '../../components/NearbyVehiclesMap.tsx';

interface AdminOverviewTabProps {
  stats: AdminDashboardStats;
  recentBookings: Booking[];
  recentCustomers: UserPublic[];
  onNavigateTab: (tab: 'vehicles' | 'customers' | 'bookings' | 'pickups' | 'returns' | 'payments' | 'maintenance' | 'reports') => void;
}

export function AdminOverviewTab({
  stats,
  recentBookings,
  recentCustomers,
  onNavigateTab,
}: AdminOverviewTabProps) {
  const maxRev = Math.max(1, ...stats.monthlyRevenue.map((m) => m.revenue));
  const maxCat = Math.max(1, ...stats.categoryDistribution.map((c) => c.count));

  return (
    <div className="space-y-6">
      {/* KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        {[
          { label: 'Total Vehicles', value: stats.totalVehicles, sub: `${stats.utilizationRate}% utilized` },
          { label: 'Available Fleet', value: stats.availableVehicles, sub: 'Ready for pickup' },
          { label: 'Rented Out', value: stats.rentedVehicles, sub: `${stats.activeBookings} active trips` },
          { label: 'Under Maintenance', value: stats.maintenanceVehicles, sub: 'Service bay' },
          { label: 'Total Customers', value: stats.totalCustomers, sub: 'Registered drivers' },
          {
            label: 'Pending Licence Verification',
            value: stats.pendingLicenceVerifications ?? 0,
            sub: 'Review KYC & DL',
            onClick: () => onNavigateTab('customers'),
          },
          { label: 'Total Bookings', value: stats.totalBookings, sub: `${stats.completedBookings} completed` },
          { label: 'Pending Bookings', value: stats.pendingBookings, sub: 'Awaiting review', onClick: () => onNavigateTab('bookings') },
          { label: 'Total Revenue', value: formatINR(stats.totalRevenue), sub: 'Completed payments' },
          { label: 'Pending Payments', value: formatINR(stats.pendingPaymentsAmount), sub: `${stats.pendingPaymentsCount} invoices` },
          { label: 'Fleet Utilization', value: `${stats.utilizationRate}%`, sub: 'Live active share' },
        ].map((kpi) =>
          kpi.onClick ? (
            <button
              key={kpi.label}
              type="button"
              onClick={kpi.onClick}
              className="text-left bg-white border border-slate-200 hover:border-blue-600 rounded-xl p-4 transition-colors cursor-pointer"
            >
              <p className="text-xs text-slate-500">{kpi.label}</p>
              <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">{kpi.value}</p>
              <p className="mt-1 text-[11px] font-medium text-blue-700">{kpi.sub} &rarr;</p>
            </button>
          ) : (
            <div key={kpi.label} className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">{kpi.label}</p>
              <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">{kpi.value}</p>
              <p className="mt-1 text-[11px] text-slate-500">{kpi.sub}</p>
            </div>
          ),
        )}
      </div>

      {/* Live Fleet & Hub Coverage Map */}
      <NearbyVehiclesMap mode="admin" initialRadiusKm={null} />

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">Monthly Revenue</h2>
              <p className="text-xs text-slate-500">Completed INR transactions grouped by month</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('reports')}
              className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
            >
              Export Reports &rarr;
            </button>
          </div>

          {stats.monthlyRevenue.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-xs text-slate-500">
              No payment transactions recorded yet. Monthly revenue bars appear automatically once bookings are paid.
            </div>
          ) : (
            <div className="mt-6 h-52 flex items-end gap-4 border-b border-slate-200 pb-2 px-2">
              {stats.monthlyRevenue.map((item) => {
                const heightPct = Math.max(8, Math.round((item.revenue / maxRev) * 100));
                return (
                  <div key={item.month} className="flex-1 flex flex-col items-center gap-2 min-w-[44px]">
                    <span className="text-[11px] font-mono text-slate-700 tabular-nums">
                      {formatINR(item.revenue)}
                    </span>
                    <div className="w-full max-w-[48px] h-36 flex items-end bg-slate-100 rounded-t-md overflow-hidden">
                      <div
                        className="w-full bg-blue-700 rounded-t-md transition-all"
                        style={{ height: `${heightPct}%` }}
                        title={`${item.month}: ${formatINR(item.revenue)} (${item.bookings} bookings)`}
                      />
                    </div>
                    <span className="text-[11px] font-mono text-slate-500">{item.month}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-base font-bold text-slate-900">Vehicle Category Breakdown</h2>
          <p className="text-xs text-slate-500">Fleet distribution and active rentals by category</p>

          <div className="mt-5 space-y-3">
            {stats.categoryDistribution.map((cat) => {
              const widthPct = Math.round((cat.count / maxCat) * 100);
              return (
                <div key={cat.category}>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-medium text-slate-800">{cat.category}</span>
                    <span className="font-mono text-slate-600 tabular-nums">
                      {cat.count} total · {cat.rented} rented
                    </span>
                  </div>
                  <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-slate-900 rounded-full"
                      style={{ width: `${Math.max(cat.count > 0 ? 6 : 0, widthPct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Recent Bookings & Customers */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-slate-900">Recent Bookings</h2>
            <button
              type="button"
              onClick={() => onNavigateTab('bookings')}
              className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
            >
              Manage All &rarr;
            </button>
          </div>
          {recentBookings.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No customer bookings submitted yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Code</th>
                    <th className="py-2 pr-3 font-medium">Customer</th>
                    <th className="py-2 pr-3 font-medium">Vehicle</th>
                    <th className="py-2 pr-3 font-medium">Pickup Hub</th>
                    <th className="py-2 pr-3 font-medium text-right">Amount</th>
                    <th className="py-2 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentBookings.map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50">
                      <td className="py-2.5 pr-3 font-mono text-slate-800 whitespace-nowrap">{b.bookingCode}</td>
                      <td className="py-2.5 pr-3 text-slate-700">{b.customerName}</td>
                      <td className="py-2.5 pr-3 text-slate-700">{b.vehicleName}</td>
                      <td className="py-2.5 pr-3 text-slate-600">{b.pickupLocationName ?? '—'}</td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-900">
                        {formatINR(b.totalEstimatedAmount)}
                      </td>
                      <td className="py-2.5 text-right"><StatusBadge status={b.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-slate-900">Recent Customers</h2>
            <button
              type="button"
              onClick={() => onNavigateTab('customers')}
              className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
            >
              View Directory &rarr;
            </button>
          </div>
          {recentCustomers.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No customers registered yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {recentCustomers.map((c) => (
                <li key={c.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 truncate">{c.fullName}</p>
                    <p className="text-slate-500 truncate">{c.email}</p>
                  </div>
                  <span className="font-mono text-slate-500 shrink-0">{c.phone}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
