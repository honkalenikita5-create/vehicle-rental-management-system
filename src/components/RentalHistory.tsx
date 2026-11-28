import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Calendar,
  CarFront,
  FileText,
  History,
  MapPin,
  RefreshCw,
  Search,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { formatINR } from '../shared/validation.ts';
import {
  computeRentalHistorySummary,
  filterAndSortRentalHistory,
  getBookingReceiptPath,
  resolveBookingTotalCost,
  type RentalHistoryFilter,
  type RentalHistorySort,
} from '../shared/rentalHistory.ts';
import type { Booking } from '../shared/types.ts';
import { BookingTimeline } from './BookingTimeline.tsx';
import { StatusBadge } from './StatusBadge.tsx';

interface RentalHistoryProps {
  refreshKey?: number;
}

const STATUS_FILTER_OPTIONS: Array<{ value: RentalHistoryFilter; label: string }> = [
  { value: 'ALL', label: 'All Statuses' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'CONFIRMED', label: 'Confirmed' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

export function RentalHistory({ refreshKey = 0 }: RentalHistoryProps) {
  const navigate = useNavigate();
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<RentalHistoryFilter>('ALL');
  const [sort, setSort] = useState<RentalHistorySort>('NEWEST');
  const [query, setQuery] = useState('');
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  const fetchHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ bookings: Booking[] }>('/api/bookings');
      setBookings(res.bookings ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch rental history.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchHistory();
  }, [fetchHistory, refreshKey]);

  const summary = useMemo(() => computeRentalHistorySummary(bookings), [bookings]);

  const visibleBookings = useMemo(
    () => filterAndSortRentalHistory(bookings, { filter, query, sort }),
    [bookings, filter, query, sort],
  );

  const resetControls = () => {
    setFilter('ALL');
    setQuery('');
    setSort('NEWEST');
  };

  return (
    <section
      id="rental-history"
      aria-label="Rental History"
      className="bg-white border border-slate-200 rounded-xl p-5 space-y-5"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <History className="w-5 h-5 text-blue-700" aria-hidden="true" />
            Rental History
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Self-drive bookings with vehicle specifications, total settlement costs, and payment receipts.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-2.5 py-1 text-xs font-semibold text-slate-700 bg-slate-100 rounded-md tabular-nums">
            {bookings.length} {bookings.length === 1 ? 'booking' : 'bookings'}
          </span>
          <button
            type="button"
            onClick={() => void fetchHistory()}
            disabled={loading}
            aria-label="Refresh rental history"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
        </div>
      </div>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
          <p className="text-[11px] text-slate-500">Past Bookings</p>
          <p className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums">{summary.totalPastCount}</p>
        </div>
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
          <p className="text-[11px] text-slate-500">Completed Trips</p>
          <p className="mt-0.5 text-lg font-bold text-emerald-700 tabular-nums">{summary.completedCount}</p>
        </div>
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
          <p className="text-[11px] text-slate-500">Days Driven</p>
          <p className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums">{summary.totalDaysDriven}</p>
        </div>
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
          <p className="text-[11px] text-slate-500">Total Spent</p>
          <p className="mt-0.5 text-lg font-bold font-mono text-slate-900 tabular-nums">
            {formatINR(summary.totalSpent)}
          </p>
        </div>
      </div>

      {/* Filter, Search & Sort Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-2">
          <label
            htmlFor="rental-history-status-filter"
            className="text-xs font-medium text-slate-700 whitespace-nowrap"
          >
            Filter by Status
          </label>
          <select
            id="rental-history-status-filter"
            value={filter}
            onChange={(e) => setFilter(e.target.value as RentalHistoryFilter)}
            className="h-9 px-2.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-2 focus:outline-blue-700"
          >
            {STATUS_FILTER_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
          <div className="relative flex-1 sm:w-56">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search vehicle, code, hub..."
              aria-label="Search rental history"
              className="w-full h-9 pl-8 pr-2.5 text-xs border border-slate-300 rounded-lg focus:outline-2 focus:outline-blue-700"
            />
          </div>

          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as RentalHistorySort)}
            aria-label="Sort rental history"
            className="h-9 px-2.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-2 focus:outline-blue-700"
          >
            <option value="NEWEST">Newest First</option>
            <option value="OLDEST">Oldest First</option>
            <option value="COST_DESC">Highest Cost</option>
            <option value="COST_ASC">Lowest Cost</option>
          </select>
        </div>
      </div>

      {/* Body States */}
      {error && (
        <div role="alert" className="p-4 bg-red-50 border border-red-200 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs text-red-800">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void fetchHistory()}
            className="px-3 py-1.5 font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {loading && bookings.length === 0 ? (
        <div className="space-y-3" aria-label="Loading rental history">
          <div className="h-28 bg-slate-100 rounded-xl animate-pulse" />
          <div className="h-28 bg-slate-100 rounded-xl animate-pulse" />
        </div>
      ) : bookings.length === 0 ? (
        <div className="border border-dashed border-slate-300 rounded-xl p-8 text-center">
          <CarFront className="w-8 h-8 text-slate-400 mx-auto" aria-hidden="true" />
          <p className="mt-2 text-sm font-semibold text-slate-900">No rentals yet</p>
          <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
            Once you reserve or complete a self-drive trip, your bookings, final costs, and downloadable receipts will appear here.
          </p>
          <Link
            to="/vehicles"
            className="mt-4 inline-block px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
          >
            Explore Vehicles
          </Link>
        </div>
      ) : visibleBookings.length === 0 ? (
        <div className="border border-dashed border-slate-300 rounded-xl p-8 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-900">No bookings match your filter</p>
          <p className="text-xs text-slate-500">
            Try clearing your search query or switching Filter by Status to All Statuses.
          </p>
          <button
            type="button"
            onClick={resetControls}
            className="mt-2 px-3.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleBookings.map((booking) => {
            const totalCost = resolveBookingTotalCost(booking);
            const showImage = Boolean(booking.vehicleImage) && !brokenImages[booking.id];
            const specsParts = [
              booking.categoryName,
              booking.vehicleRegistrationNumber,
              booking.vehicleFuelType,
              booking.vehicleTransmission,
              booking.vehicleSeatingCapacity ? `${booking.vehicleSeatingCapacity} Seats` : null,
              booking.vehiclePricePerDay ? `${formatINR(booking.vehiclePricePerDay)}/day` : null,
            ].filter(Boolean);

            const extraFees =
              (booking.payment?.lateReturnCharges ?? booking.returnRecord?.lateFeeCharges ?? 0) +
              (booking.payment?.damageCharges ?? booking.returnRecord?.damageCharges ?? 0);

            return (
              <article
                key={booking.id}
                className="border border-slate-200 rounded-xl p-4 hover:border-slate-300 transition-colors"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  {/* Left: Vehicle Thumbnail & Details */}
                  <div className="flex items-start gap-3.5 min-w-0">
                    {showImage ? (
                      <img
                        src={booking.vehicleImage}
                        alt={booking.vehicleName ?? 'Rented vehicle'}
                        onError={() => setBrokenImages((prev) => ({ ...prev, [booking.id]: true }))}
                        className="w-24 h-16 sm:w-28 sm:h-20 rounded-lg object-cover border border-slate-200 bg-slate-100 shrink-0"
                      />
                    ) : (
                      <div className="w-24 h-16 sm:w-28 sm:h-20 rounded-lg border border-slate-200 bg-slate-100 flex items-center justify-center shrink-0">
                        <CarFront className="w-6 h-6 text-slate-400" aria-hidden="true" />
                      </div>
                    )}

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-mono font-medium text-slate-500">
                          {booking.bookingCode}
                        </span>
                        <StatusBadge status={booking.status} />
                      </div>

                      <h3 className="text-base font-bold text-slate-900">
                        {booking.vehicleName ?? `${booking.vehicleBrand ?? ''} ${booking.vehicleModel ?? ''}`.trim()}
                      </h3>

                      {specsParts.length > 0 && (
                        <p className="text-xs text-slate-600 leading-relaxed">
                          {specsParts.join(' · ')}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Right: Total Cost */}
                  <div className="sm:text-right shrink-0 border-t sm:border-t-0 border-slate-100 pt-2 sm:pt-0">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                      Total Cost
                    </p>
                    <p className="text-lg font-bold font-mono tabular-nums text-slate-900">
                      {formatINR(totalCost)}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {booking.payment
                        ? `Payment: ${booking.payment.status}`
                        : 'Estimated total'}
                    </p>
                  </div>
                </div>

                {/* Trip Schedule, Hub & Cost Breakdown */}
                <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs bg-slate-50 border border-slate-100 rounded-lg p-3">
                  <div className="flex items-start gap-2">
                    <Calendar className="w-3.5 h-3.5 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-slate-500">
                        Rental Period ({booking.rentalDays} day{booking.rentalDays > 1 ? 's' : ''})
                      </p>
                      <p className="font-medium text-slate-900">
                        {new Date(booking.pickupAt).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}{' '}
                        &rarr;{' '}
                        {new Date(booking.returnAt).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-2">
                    <MapPin className="w-3.5 h-3.5 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-slate-500">Pickup &amp; Return Hub</p>
                      <p className="font-medium text-slate-900">
                        {(() => {
                          const hubName = booking.pickupLocationName ?? 'PRUVO Hub';
                          const city = booking.pickupLocationCity;
                          if (city && !hubName.toLowerCase().includes(city.toLowerCase())) {
                            return `${hubName} · ${city}`;
                          }
                          return hubName;
                        })()}
                      </p>
                    </div>
                  </div>

                  <div>
                    <p className="text-slate-500">Settlement Breakdown</p>
                    <p className="font-medium text-slate-800 font-mono tabular-nums">
                      Base {formatINR(booking.baseAmount)} + Dep. {formatINR(booking.securityDeposit)}
                      {booking.discountAmount > 0 ? ` - ${formatINR(booking.discountAmount)}` : ''}
                      {extraFees > 0 ? ` + ${formatINR(extraFees)} fees` : ''}
                    </p>
                  </div>
                </div>

                <BookingTimeline status={booking.status} />

                {/* Footer & Receipt Link */}
                <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="text-slate-500">
                    {booking.payment ? (
                      <span>
                        Ref:{' '}
                        <span className="font-mono font-medium text-slate-700">
                          {booking.payment.transactionRef}
                        </span>
                      </span>
                    ) : (
                      <span>Updated {new Date(booking.updatedAt).toLocaleDateString('en-IN')}</span>
                    )}
                    {booking.rejectionReason && (
                      <span className="ml-2 text-red-700">· {booking.rejectionReason}</span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={`/vehicles/${booking.vehicleId}`}
                      className="px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                    >
                      Vehicle Details
                    </Link>

                    {(() => {
                      const receiptPath = getBookingReceiptPath(booking);
                      if (receiptPath) {
                        return (
                          <button
                            type="button"
                            onClick={() => navigate(receiptPath)}
                            aria-label={`View receipt for ${booking.bookingCode}`}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                            View Receipt
                          </button>
                        );
                      }
                      return (
                        <span className="text-[11px] font-medium text-slate-500 px-2 py-1 bg-slate-100 rounded-md">
                          No Receipt Issued
                        </span>
                      );
                    })()}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
