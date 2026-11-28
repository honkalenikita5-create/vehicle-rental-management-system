import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import {
  Bell,
  CalendarPlus,
  Clock,
  CreditCard,
  Download,
  Eye,
  FileCheck2,
  FileText,
  Heart,
  MapPin,
  MessageSquare,
  Phone,
  PhoneCall,
  Scale,
  ShieldAlert,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useCompare } from '../context/CompareContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { buildRentalAgreementText, calculateLateFee, formatINR } from '../shared/validation.ts';
import { getBookingReceiptPath } from '../shared/rentalHistory.ts';
import type {
  Booking,
  DrivingLicence,
  KycDocument,
  KycSummary,
  LoyaltySummary,
  NotificationItem,
  Payment,
  RentalExtensionRequest,
  SavedRecommendation,
  SupportInquiry,
  Vehicle,
} from '../shared/types.ts';
import { StatusBadge } from '../components/StatusBadge.tsx';
import { ReferFriendCard } from '../components/ReferFriendCard.tsx';
import { LoyaltyPointsCard } from '../components/LoyaltyPointsCard.tsx';
import { ConfirmDialog } from '../components/ConfirmDialog.tsx';
import { BookingTimeline } from '../components/BookingTimeline.tsx';
import { PassportModal } from '../components/PassportModal.tsx';
import { PruvoLogo } from '../components/PruvoLogo.tsx';
import { NearbyVehiclesMap } from '../components/NearbyVehiclesMap.tsx';
import { RentalHistory } from '../components/RentalHistory.tsx';
import { BookingStatusMonitor } from '../components/BookingStatusMonitor.tsx';

interface DashboardData {
  licence: DrivingLicence | null;
  kycSummary?: KycSummary | null;
  kycDocuments?: KycDocument[];
  loyalty?: LoyaltySummary | null;
  counts: {
    total: number;
    upcoming: number;
    active: number;
    completed: number;
    cancelled: number;
  };
  bookings: Booking[];
  payments: Payment[];
  notifications: NotificationItem[];
  favourites: Vehicle[];
  recommendations: SavedRecommendation[];
  extensionRequests?: RentalExtensionRequest[];
  inquiries?: SupportInquiry[];
}

function formatCountdown(ms: number): string {
  const abs = Math.abs(ms);
  const totalMins = Math.floor(abs / 60000);
  const days = Math.floor(totalMins / (60 * 24));
  const hours = Math.floor((totalMins % (60 * 24)) / 60);
  const mins = totalMins % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  parts.push(`${hours}h`);
  parts.push(`${mins}m`);
  return parts.join(' ');
}

export function CustomerDashboardPage() {
  const { user, loading: authLoading } = useAuth();
  const { compareIds, removeCompare, toggleFavourite } = useCompare();
  const { showToast } = useToast();
  const [data, setData] = useState<DashboardData | null>(null);
  const [compareVehicles, setCompareVehicles] = useState<Vehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [bookingFilter, setBookingFilter] = useState<'ALL' | 'UPCOMING' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED'>('ALL');
  const [cancelTarget, setCancelTarget] = useState<Booking | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [passportBooking, setPassportBooking] = useState<Booking | null>(null);
  const [detailBooking, setDetailBooking] = useState<Booking | null>(null);
  const [confirmingPassport, setConfirmingPassport] = useState(false);
  const [extensionTarget, setExtensionTarget] = useState<Booking | null>(null);
  const [extReturnLocal, setExtReturnLocal] = useState('');
  const [extReason, setExtReason] = useState('');
  const [extSubmitting, setExtSubmitting] = useState(false);
  const [extError, setExtError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);

  const loadDashboard = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) {
      setLoading(true);
    }
    setError(null);
    try {
      const res = await apiFetch<DashboardData>('/api/customer/dashboard');
      setData(res);
      setHistoryRefreshKey((k) => k + 1);
    } catch (err) {
      if (!opts?.silent) {
        setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
      }
    } finally {
      if (!opts?.silent) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (user && user.role === 'CUSTOMER') {
      void loadDashboard();
    }
  }, [user, loadDashboard]);

  useEffect(() => {
    if (compareIds.length === 0) {
      setCompareVehicles([]);
      return;
    }
    apiFetch<{ vehicles: Vehicle[] }>('/api/vehicles?limit=50')
      .then((res) => {
        setCompareVehicles(res.vehicles.filter((v) => compareIds.includes(v.id)));
      })
      .catch(() => {});
  }, [compareIds]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30000);
    return () => window.clearInterval(timer);
  }, []);

  if (authLoading) {
    return <div className="max-w-7xl mx-auto p-8 text-sm text-slate-500">Loading PRUVO account...</div>;
  }
  if (!user) {
    return <Navigate to="/login?redirect=/dashboard" replace />;
  }
  if (user.role === 'ADMIN') {
    return <Navigate to="/admin" replace />;
  }

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      await apiFetch(`/api/bookings/${cancelTarget.id}/cancel`, { method: 'POST' });
      showToast(`Booking ${cancelTarget.bookingCode} cancelled.`, 'success');
      setCancelTarget(null);
      await loadDashboard();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to cancel booking.';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setCancelling(false);
    }
  };

  const handleConfirmPickupPassport = async (bookingId: string) => {
    setConfirmingPassport(true);
    setError(null);
    try {
      const res = await apiFetch<{ booking: Booking }>(`/api/bookings/${bookingId}/confirm-pickup-passport`, {
        method: 'POST',
      });
      setPassportBooking(res.booking);
      showToast('Digital Pickup Passport confirmed.', 'success');
      await loadDashboard();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to confirm Digital Pickup Passport.';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setConfirmingPassport(false);
    }
  };

  const handleRemoveFavourite = async (vehicleId: string) => {
    await toggleFavourite(vehicleId);
    await loadDashboard();
  };

  const handleMarkNotificationRead = async (id: string) => {
    await apiFetch(`/api/notifications/${id}/read`, { method: 'POST' });
    showToast('Notification marked as read.', 'info');
    await loadDashboard();
  };

  const handleDownloadAgreement = (booking: Booking) => {
    const text = buildRentalAgreementText(booking, user.fullName);
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `PRUVO-Agreement-${booking.bookingCode}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast(`Downloaded agreement for ${booking.bookingCode}.`, 'success');
  };

  const openExtensionModal = (booking: Booking) => {
    const baseMs = Date.parse(booking.returnAt);
    const plus24 = new Date((Number.isFinite(baseMs) ? baseMs : Date.now()) + 24 * 60 * 60 * 1000);
    const pad = (n: number) => String(n).padStart(2, '0');
    const formatted = `${plus24.getFullYear()}-${pad(plus24.getMonth() + 1)}-${pad(plus24.getDate())}T${pad(plus24.getHours())}:${pad(plus24.getMinutes())}`;
    setExtensionTarget(booking);
    setExtReturnLocal(formatted);
    setExtReason('');
    setExtError(null);
  };

  const handleExtensionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extensionTarget) return;
    if (!extReturnLocal) {
      setExtError('Please choose a new return date & time.');
      return;
    }
    const parsed = new Date(extReturnLocal);
    if (Number.isNaN(parsed.getTime())) {
      setExtError('Enter a valid return date & time.');
      return;
    }
    setExtSubmitting(true);
    setExtError(null);
    try {
      await apiFetch(`/api/bookings/${extensionTarget.id}/extension-request`, {
        method: 'POST',
        body: JSON.stringify({
          requestedReturnAt: parsed.toISOString(),
          reason: extReason.trim() || undefined,
        }),
      });
      showToast(`Extension request submitted for ${extensionTarget.bookingCode}.`, 'success');
      setExtensionTarget(null);
      await loadDashboard();
    } catch (err) {
      setExtError(err instanceof Error ? err.message : 'Unable to submit extension request.');
    } finally {
      setExtSubmitting(false);
    }
  };

  const licenceStatusLabel = !data?.licence
    ? 'Not Uploaded'
    : data.licence.status === 'Pending'
      ? 'Pending Verification'
      : data.licence.status;

  const returnGuardRentals = (data?.bookings ?? []).filter(
    (b) => b.status === 'Active' || b.status === 'Pickup Confirmed',
  );

  const filteredBookings = (data?.bookings ?? []).filter((b) => {
    if (bookingFilter === 'UPCOMING') {
      return b.status === 'Pending' || b.status === 'Approved' || b.status === 'Pickup Confirmed';
    }
    if (bookingFilter === 'ACTIVE') return b.status === 'Active' || b.status === 'Returned';
    if (bookingFilter === 'COMPLETED') return b.status === 'Completed';
    if (bookingFilter === 'CANCELLED') return b.status === 'Cancelled' || b.status === 'Rejected';
    return true;
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <BookingStatusMonitor
        userId={user.id}
        bookings={data?.bookings}
        onStatusConfirmed={() => {
          void loadDashboard({ silent: true });
        }}
      />

      {/* Header & Quick Actions */}
      <div className="bg-slate-900 text-white rounded-xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <PruvoLogo variant="light" size="sm" />
            <span className="text-xs font-medium text-blue-200">PRUVO Customer Portal · {user.email}</span>
          </div>
          <h1 className="mt-3 text-2xl sm:text-3xl font-bold">Welcome back, {user.fullName}</h1>
          <p className="mt-1 text-sm text-slate-300">
            Track live ReturnGuard countdowns, Digital Pickup Passports, saved vehicles, SmartFit matches, and payment receipts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Link to="/vehicles" className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-600 rounded-lg whitespace-nowrap">
            Browse Vehicles
          </Link>
          <Link to="/find-my-ride" className="px-4 py-2 text-xs font-semibold text-slate-900 bg-white hover:bg-slate-100 rounded-lg whitespace-nowrap">
            Find My Perfect Ride
          </Link>
          <Link to="/profile#kyc" className="px-4 py-2 text-xs font-semibold text-white border border-slate-600 hover:bg-slate-800 rounded-lg whitespace-nowrap">
            Profile &amp; KYC Docs
          </Link>
        </div>
      </div>

      {/* Profile, Driving Licence & Overall KYC Summary */}
      {!loading && data && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="text-sm font-semibold text-slate-900">Profile &amp; Driving Licence</p>
                  <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase bg-amber-100 text-amber-900 border border-amber-300 rounded">
                    DEMO VERIFICATION
                  </span>
                </div>
                <StatusBadge status={licenceStatusLabel} />
              </div>
              <p className="text-xs text-slate-700 font-medium">{user.fullName}</p>
              <p className="text-xs text-slate-500">{user.email} · {user.phone}</p>
              {data.licence && (
                <p className="text-[11px] font-mono text-slate-600">
                  DL: {data.licence.licenceNumber} ({data.licence.issuingState})
                </p>
              )}
            </div>
            <Link to="/profile" className="text-xs font-semibold text-blue-700 hover:underline self-start">
              Manage Profile &amp; Licence &rarr;
            </Link>
          </div>

          {data.kycSummary && (
            <div
              className={`lg:col-span-7 rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                data.kycSummary.isKycApproved
                  ? 'bg-emerald-50/70 border-emerald-200'
                  : data.kycSummary.overallStatus === 'Rejected'
                    ? 'bg-red-50 border-red-200'
                    : 'bg-amber-50 border-amber-200'
              }`}
            >
              <div className="flex items-start gap-3">
                <UserCheck
                  className={`w-5 h-5 shrink-0 mt-0.5 ${
                    data.kycSummary.isKycApproved
                      ? 'text-emerald-700'
                      : data.kycSummary.overallStatus === 'Rejected'
                        ? 'text-red-700'
                        : 'text-amber-700'
                  }`}
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-slate-900">Overall KYC Verification Status:</p>
                    <StatusBadge status={data.kycSummary.overallStatus} />
                    <span className="text-xs text-slate-600 tabular-nums">
                      ({data.kycSummary.mandatoryVerifiedCount}/4 mandatory sides verified)
                    </span>
                  </div>
                  <p className="text-xs text-slate-700">{data.kycSummary.statusMessage}</p>
                </div>
              </div>
              <Link
                to="/profile#kyc"
                className={`px-4 py-2 text-xs font-semibold text-white rounded-lg whitespace-nowrap shrink-0 ${
                  data.kycSummary.isKycApproved
                    ? 'bg-emerald-700 hover:bg-emerald-800'
                    : data.kycSummary.overallStatus === 'Rejected'
                      ? 'bg-red-700 hover:bg-red-800'
                      : 'bg-amber-800 hover:bg-amber-900'
                }`}
              >
                {data.kycSummary.overallStatus === 'Rejected'
                  ? 'Re-upload Rejected Documents'
                  : data.kycSummary.isKycApproved
                    ? 'View KYC Documents'
                    : 'Manage KYC Documents'}
              </Link>
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 text-red-800 rounded-xl text-sm">{error}</div>
      )}

      {/* Real-Time Nearby Vehicles Map */}
      <NearbyVehiclesMap mode="customer" initialRadiusKm={25} />

      {/* ReturnGuard Active Rental Module */}
      {returnGuardRentals.length > 0 && (
        <section className="space-y-4" aria-label="ReturnGuard Active Rental Tracker">
          {returnGuardRentals.map((rental) => {
            const returnMs = Date.parse(rental.returnAt);
            const remainingMs = returnMs - nowMs;
            const isOverdue = remainingMs <= 0;
            const dailyRate = rental.vehiclePricePerDay ?? Math.round(rental.baseAmount / Math.max(1, rental.rentalDays));
            const liveLateFee = isOverdue
              ? calculateLateFee(rental.returnAt, new Date(nowMs).toISOString(), dailyRate)
              : { lateHours: 0, lateFeeCharges: 0 };
            const hourlyRate = Math.max(100, Math.round(dailyRate * 0.15));

            return (
              <div
                key={rental.id}
                className={`rounded-xl border p-5 sm:p-6 ${
                  isOverdue
                    ? 'bg-red-50/70 border-red-300'
                    : remainingMs <= 24 * 60 * 60 * 1000
                      ? 'bg-amber-50/70 border-amber-300'
                      : 'bg-blue-50/60 border-blue-200'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200/80 pb-4">
                  <div className="flex items-start gap-3">
                    {isOverdue ? (
                      <ShieldAlert className="w-6 h-6 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
                    ) : (
                      <Clock className="w-6 h-6 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
                    )}
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wide text-blue-800">
                        ReturnGuard Live Monitor · {rental.bookingCode}
                      </p>
                      <h2 className="text-xl font-bold text-slate-900">
                        {rental.vehicleName}{' '}
                        {rental.vehicleRegistrationNumber && (
                          <span className="text-xs font-mono font-medium text-slate-600">
                            ({rental.vehicleRegistrationNumber})
                          </span>
                        )}
                      </h2>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <div className="bg-white border border-slate-200 rounded-lg px-4 py-2 text-right">
                      <p className="text-[11px] text-slate-500">
                        {isOverdue ? 'Overdue By' : 'Time Remaining Until Return'}
                      </p>
                      <p
                        className={`text-lg font-bold font-mono tabular-nums ${
                          isOverdue ? 'text-red-700' : 'text-blue-800'
                        }`}
                      >
                        {isOverdue ? `+${formatCountdown(remainingMs)}` : formatCountdown(remainingMs)}
                      </p>
                    </div>
                    {rental.pickupRecord && (
                      <button
                        type="button"
                        onClick={() => setPassportBooking(rental)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
                      >
                        <FileCheck2 className="w-4 h-4" aria-hidden="true" />
                        {rental.pickupRecord.customerConfirmed ? 'View Pickup Passport' : 'Confirm Pickup Passport'}
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                  <div className="bg-white border border-slate-200/80 rounded-lg p-3 space-y-1">
                    <p className="font-semibold text-slate-900">Trip Timing</p>
                    <p className="text-slate-600">
                      Pickup: <span className="font-medium text-slate-900">{new Date(rental.pickupRecord?.pickedUpAt ?? rental.pickupAt).toLocaleString('en-IN')}</span>
                    </p>
                    <p className="text-slate-600">
                      Expected Return: <span className="font-medium text-slate-900">{new Date(rental.returnAt).toLocaleString('en-IN')}</span>
                    </p>
                  </div>

                  <div className="bg-white border border-slate-200/80 rounded-lg p-3 space-y-1">
                    <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
                      Return Hub &amp; Support
                    </p>
                    <p className="font-medium text-slate-800">{rental.pickupLocationName}</p>
                    <p className="text-[11px] font-medium text-blue-800">
                      Return Hub: Same as Pickup Hub
                    </p>
                    {rental.pickupLocationAddress && <p className="text-slate-600">{rental.pickupLocationAddress}</p>}
                    <p className="text-slate-500 flex items-center gap-1.5">
                      <Phone className="w-3 h-3" aria-hidden="true" />
                      {rental.pickupLocationPhone ?? 'Hub Desk'} · {rental.pickupLocationHours ?? '7 AM – 10 PM'}
                    </p>
                  </div>

                  <div className="bg-white border border-slate-200/80 rounded-lg p-3 space-y-1">
                    <p className="font-semibold text-slate-900">Return Instructions &amp; Late Fee</p>
                    <p className="text-slate-600">
                      1-hour grace period included. After grace: <span className="font-mono font-semibold text-slate-900">{formatINR(hourlyRate)}/hr</span>.
                    </p>
                    <p className={liveLateFee.lateFeeCharges > 0 ? 'font-semibold text-red-700 font-mono' : 'text-emerald-700 font-medium'}>
                      {liveLateFee.lateFeeCharges > 0
                        ? `Current Est. Late Fee (${liveLateFee.lateHours}h): ${formatINR(liveLateFee.lateFeeCharges)}`
                        : 'On Schedule — ₹0 Late Fee'}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
        {[
          { label: 'Total Bookings', value: data?.counts.total ?? 0 },
          { label: 'Upcoming / Handover', value: data?.counts.upcoming ?? 0 },
          { label: 'Active / Returned', value: data?.counts.active ?? 0 },
          { label: 'Completed', value: data?.counts.completed ?? 0 },
          { label: 'Cancelled / Rejected', value: data?.counts.cancelled ?? 0 },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">{kpi.label}</p>
            <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">{kpi.value}</p>
          </div>
        ))}
      </div>

      {/* Main Split: Bookings + Sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-8 space-y-6">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-bold text-slate-900">My Bookings &amp; Passports</h2>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
                {(['ALL', 'UPCOMING', 'ACTIVE', 'COMPLETED', 'CANCELLED'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setBookingFilter(tab)}
                    className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                      bookingFilter === tab ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab === 'ALL' ? 'All' : tab.charAt(0) + tab.slice(1).toLowerCase()}
                  </button>
                ))}
              </div>
            </div>

            {loading ? (
              <div className="h-48 bg-slate-200/70 rounded-xl animate-pulse" />
            ) : filteredBookings.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
                <p className="text-sm font-semibold text-slate-900">No bookings found in this view</p>
                <p className="mt-1 text-xs text-slate-500">Explore our fleet to book your next self-drive trip.</p>
                <Link to="/vehicles" className="mt-4 inline-block px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg">
                  Browse Vehicles
                </Link>
              </div>
            ) : (
              <div className="space-y-4">
                {filteredBookings.map((b) => (
                  <article key={b.id} className="bg-white border border-slate-200 rounded-xl p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-mono text-slate-500">{b.bookingCode}</p>
                        <h3 className="text-lg font-semibold text-slate-900">{b.vehicleName}</h3>
                        <p className="text-xs text-slate-600 mt-0.5">
                          Pickup Hub: {b.pickupLocationName} · Return Hub: Same as Pickup Hub · {b.rentalDays} day{b.rentalDays > 1 ? 's' : ''}
                        </p>
                      </div>
                      <StatusBadge status={b.status} />
                    </div>

                    <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-slate-50 border border-slate-100 rounded-lg p-3">
                      <div>
                        <p className="text-slate-500">Pickup</p>
                        <p className="font-medium text-slate-900">{new Date(b.pickupAt).toLocaleString('en-IN')}</p>
                      </div>
                      <div>
                        <p className="text-slate-500">Return</p>
                        <p className="font-medium text-slate-900">{new Date(b.returnAt).toLocaleString('en-IN')}</p>
                      </div>
                      <div>
                        <p className="text-slate-500">Total Amount</p>
                        <p className="font-bold font-mono text-slate-900 tabular-nums">
                          {formatINR(b.payment?.finalAmount ?? b.totalEstimatedAmount)}
                        </p>
                      </div>
                    </div>

                    <BookingTimeline status={b.status} />

                    {b.status === 'Pending' && data?.kycSummary && !data.kycSummary.isKycApproved && (
                      <div
                        className={`mt-3 p-3 rounded-lg border text-xs flex flex-wrap items-center justify-between gap-2 ${
                          data.kycSummary.overallStatus === 'Rejected'
                            ? 'bg-red-50 border-red-200 text-red-800'
                            : 'bg-amber-50 border-amber-200 text-amber-900'
                        }`}
                      >
                        <span>
                          {data.kycSummary.overallStatus === 'Rejected'
                            ? `KYC Rejected (${data.kycSummary.rejectedDocuments.map((r) => `${r.label}: ${r.reason}`).join('; ')}). Re-upload corrected documents to confirm this booking.`
                            : data.kycSummary.overallStatus === 'Not Uploaded'
                              ? 'Your documents are not yet uploaded. Upload your Aadhaar Card and Driving Licence — your booking will be confirmed after admin approval.'
                              : 'Your documents are under verification. Your booking will be confirmed after admin approval.'}
                        </span>
                        <Link to="/profile#kyc" className="font-semibold underline shrink-0">
                          {data.kycSummary.overallStatus === 'Rejected' ? 'Fix KYC Documents' : 'Update KYC'}
                        </Link>
                      </div>
                    )}

                    {b.rejectionReason && (
                      <p className="mt-2.5 text-xs text-red-700">Note: {b.rejectionReason}</p>
                    )}

                    {b.extensionRequests && b.extensionRequests.length > 0 && (
                      <div className="mt-2.5 p-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-semibold text-slate-800">
                            Extension Request ({b.extensionRequests[0].additionalDays} extra day{b.extensionRequests[0].additionalDays > 1 ? 's' : ''}):
                          </span>{' '}
                          <span className="text-slate-600">
                            Until {new Date(b.extensionRequests[0].requestedReturnAt).toLocaleString('en-IN')} ·{' '}
                            <strong className="font-mono text-slate-900">+{formatINR(b.extensionRequests[0].additionalAmount)}</strong>
                          </span>
                          {b.extensionRequests[0].adminNotes && (
                            <span className="block text-[11px] text-slate-500 mt-0.5">
                              Admin Note: {b.extensionRequests[0].adminNotes}
                            </span>
                          )}
                        </div>
                        <StatusBadge status={b.extensionRequests[0].status} />
                      </div>
                    )}

                    <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                      <div className="text-xs text-slate-600 flex items-center gap-2">
                        <CreditCard className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                        <span>
                          Payment: <strong className="text-slate-900">{b.payment?.status ?? 'Pending'}</strong>
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setDetailBooking(b)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          View Details
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadAgreement(b)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                          Agreement
                        </button>
                        {['Approved', 'Pickup Confirmed', 'Active'].includes(b.status) &&
                          !b.extensionRequests?.some((req) => req.status === 'Pending') && (
                            <button
                              type="button"
                              onClick={() => openExtensionModal(b)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-blue-700 border border-blue-200 bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer"
                            >
                              <CalendarPlus className="w-3.5 h-3.5" aria-hidden="true" />
                              Request Extension
                            </button>
                          )}
                        {b.pickupRecord && (
                          <button
                            type="button"
                            onClick={() => setPassportBooking(b)}
                            className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                              !b.pickupRecord.customerConfirmed
                                ? 'bg-indigo-50 border-indigo-300 text-indigo-800 hover:bg-indigo-100'
                                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <FileCheck2 className="w-3.5 h-3.5" aria-hidden="true" />
                            {b.returnRecord
                              ? 'Before/After Inspection'
                              : b.pickupRecord.customerConfirmed
                                ? 'Pickup Passport'
                                : 'Confirm Pickup Passport'}
                          </button>
                        )}
                        {b.payment && b.payment.status !== 'Completed' && !['Cancelled', 'Rejected'].includes(b.status) && (
                          <Link
                            to={`/checkout/${b.id}`}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                          >
                            Pay Now (Simulated)
                          </Link>
                        )}
                        {(() => {
                          const receiptPath = getBookingReceiptPath(b);
                          if (!receiptPath) return null;
                          return (
                            <Link
                              to={receiptPath}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                            >
                              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                              View Receipt
                            </Link>
                          );
                        })()}
                        {(b.status === 'Pending' || b.status === 'Approved') && (
                          <button
                            type="button"
                            onClick={() => setCancelTarget(b)}
                            className="px-3 py-1.5 text-xs font-semibold text-red-700 border border-red-200 bg-red-50 hover:bg-red-100 rounded-lg cursor-pointer"
                          >
                            Cancel Booking
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>

          {/* Rental History (Past Bookings & Receipts) */}
          <RentalHistory refreshKey={historyRefreshKey} />

          {/* Saved Favourite Vehicles */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Heart className="w-4 h-4 text-rose-600" aria-hidden="true" />
                Saved Favourite Vehicles
              </h2>
              <Link to="/vehicles" className="text-xs font-semibold text-blue-700 hover:underline">
                Explore Fleet &rarr;
              </Link>
            </div>
            {(data?.favourites ?? []).length === 0 ? (
              <p className="text-xs text-slate-500">
                No saved vehicles yet. Click &ldquo;Favourite&rdquo; on any vehicle card to shortlist it here.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {data?.favourites.map((v) => (
                  <div key={v.id} className="border border-slate-200 rounded-lg p-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">{v.name}</p>
                      <p className="text-xs text-slate-500 truncate">
                        {formatINR(v.pricePerDay)}/day · {v.locationCity}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Link
                        to={`/vehicles/${v.id}`}
                        className="px-2.5 py-1 text-xs font-semibold text-white bg-blue-700 rounded-md"
                      >
                        View
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          void handleRemoveFavourite(v.id);
                        }}
                        className="text-xs font-medium text-red-700 hover:underline cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Compare List */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Scale className="w-4 h-4 text-blue-700" aria-hidden="true" />
                Compare List ({compareIds.length}/3)
              </h2>
              <Link to="/compare" className="text-xs font-semibold text-blue-700 hover:underline">
                Open Comparison &rarr;
              </Link>
            </div>
            {compareIds.length === 0 ? (
              <p className="text-xs text-slate-500">
                No vehicles in your comparison list yet. Click &ldquo;Compare&rdquo; on any vehicle to compare up to 3 rides side-by-side.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {compareVehicles.map((v) => (
                  <div key={v.id} className="border border-slate-200 rounded-lg p-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">{v.name}</p>
                      <p className="text-xs text-slate-500 truncate">
                        {formatINR(v.pricePerDay)}/day · {v.locationCity}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Link
                        to={`/vehicles/${v.id}`}
                        className="px-2.5 py-1 text-xs font-semibold text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50"
                      >
                        View
                      </Link>
                      <button
                        type="button"
                        onClick={() => removeCompare(v.id)}
                        className="text-xs font-medium text-red-700 hover:underline cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Support & Enquiries Tracker */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-blue-700" aria-hidden="true" />
                My Support &amp; Enquiries
              </h2>
              <Link to="/#contact" className="text-xs font-semibold text-blue-700 hover:underline">
                Submit New Enquiry &rarr;
              </Link>
            </div>
            {(data?.inquiries ?? []).length === 0 ? (
              <p className="text-xs text-slate-500">
                No support enquiries submitted under your account yet. Use the Contact Support form on the homepage anytime.
              </p>
            ) : (
              <div className="space-y-3">
                {data?.inquiries?.map((inq) => (
                  <div key={inq.id} className="border border-slate-200 rounded-lg p-3.5 space-y-2 text-xs">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900">{inq.subject}</p>
                        <p className="text-[11px] text-slate-500">
                          Submitted {new Date(inq.createdAt).toLocaleString('en-IN')}
                        </p>
                      </div>
                      <StatusBadge status={inq.status} />
                    </div>
                    <p className="text-slate-600 leading-relaxed">{inq.message}</p>
                    {inq.adminResponse && (
                      <div className="bg-blue-50/70 border border-blue-200 rounded-md p-2.5 text-slate-800">
                        <p className="text-[11px] font-bold text-blue-900">PRUVO Hub Team Response</p>
                        <p className="mt-0.5">{inq.adminResponse}</p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right: Loyalty Points, Refer a Friend, Notifications, SmartFit History, Payment History */}
        <div className="lg:col-span-4 space-y-6">
          <LoyaltyPointsCard initialSummary={data?.loyalty} dashboardLoading={loading} />
          <ReferFriendCard />

          <section className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Bell className="w-4 h-4 text-blue-700" aria-hidden="true" />
                Notifications
              </h2>
              <span className="text-xs text-slate-500 tabular-nums">
                {(data?.notifications ?? []).filter((n) => !n.isRead).length} unread
              </span>
            </div>
            <div className="mt-4 space-y-3 max-h-80 overflow-y-auto">
              {(data?.notifications ?? []).length === 0 ? (
                <p className="text-xs text-slate-500">No notifications yet.</p>
              ) : (
                data?.notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`p-3 rounded-lg border text-xs ${
                      n.isRead ? 'bg-white border-slate-100 text-slate-600' : 'bg-blue-50/70 border-blue-200 text-slate-900'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold">{n.title}</p>
                      {!n.isRead && (
                        <button
                          type="button"
                          onClick={() => handleMarkNotificationRead(n.id)}
                          className="text-[11px] font-semibold text-blue-700 hover:underline shrink-0 cursor-pointer"
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                    <p className="mt-1 leading-relaxed">{n.message}</p>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-blue-700" aria-hidden="true" />
                SmartFit AI Matches
              </h2>
              <Link to="/find-my-ride" className="text-xs font-semibold text-blue-700 hover:underline">
                New Search
              </Link>
            </div>
            <div className="mt-4 space-y-2.5">
              {(data?.recommendations ?? []).length === 0 ? (
                <p className="text-xs text-slate-500">
                  Run Find My Perfect Ride while signed in to save your top SmartFit matches here.
                </p>
              ) : (
                data?.recommendations.slice(0, 4).map((rec) => (
                  <Link
                    key={rec.id}
                    to={`/vehicles/${rec.topVehicleId}`}
                    className="block p-3 bg-slate-50 border border-slate-200 rounded-lg hover:border-blue-600 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 truncate">{rec.topVehicleName}</span>
                      <span className="font-mono font-bold text-blue-700 tabular-nums">{rec.topScore}% match</span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {rec.input.tripPurpose ?? 'Trip'} · Budget {formatINR(rec.input.budgetPerDay)}/day · {rec.input.passengers} seats
                    </p>
                  </Link>
                ))
              )}
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-base font-bold text-slate-900">Recent Payment History</h2>
            <div className="mt-4 space-y-3">
              {(data?.payments ?? []).length === 0 ? (
                <p className="text-xs text-slate-500">No payment records yet.</p>
              ) : (
                data?.payments.slice(0, 6).map((p) => (
                  <div key={p.id} className="pb-3 border-b border-slate-100 last:border-0 last:pb-0 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-mono font-medium text-slate-900 truncate">{p.transactionRef}</p>
                      <p className="text-slate-500 truncate">{p.vehicleName} · {p.status}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono font-semibold text-slate-900 tabular-nums">{formatINR(p.finalAmount)}</p>
                      <Link to={`/receipt/${p.id}`} className="text-[11px] font-semibold text-blue-700 hover:underline">
                        View Receipt
                      </Link>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="bg-slate-900 text-white rounded-xl p-5 space-y-3">
            <div className="flex items-center gap-2">
              <PhoneCall className="w-4 h-4 text-blue-300" aria-hidden="true" />
              <h2 className="text-sm font-bold">24×7 Hub &amp; Breakdown Assistance</h2>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Need roadside help, tyre support, or return delay guidance? Contact your PRUVO city hub desk directly:
            </p>
            <dl className="space-y-1.5 text-xs">
              <div className="flex justify-between">
                <dt className="text-slate-400">Bengaluru Hub</dt>
                <dd className="font-mono font-semibold">+91 80 4123 7700</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-400">Mumbai Hub</dt>
                <dd className="font-mono font-semibold">+91 22 4890 3311</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-400">Pune &amp; Hyderabad</dt>
                <dd className="font-mono font-semibold">+91 40 4210 9900</dd>
              </div>
            </dl>
            <p className="text-[11px] text-blue-200 pt-1 border-t border-slate-800">
              All hubs operate 06:00 AM – 11:00 PM with 24×7 emergency breakdown dispatch.
            </p>
          </section>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel Booking Request"
        description={
          cancelTarget
            ? `Are you sure you want to cancel booking ${cancelTarget.bookingCode} for ${cancelTarget.vehicleName}?`
            : ''
        }
        confirmLabel="Cancel Booking"
        variant="danger"
        loading={cancelling}
        onConfirm={handleConfirmCancel}
        onCancel={() => setCancelTarget(null)}
      />

      <PassportModal
        booking={passportBooking}
        canConfirmPickup={Boolean(passportBooking && passportBooking.pickupRecord && !passportBooking.pickupRecord.customerConfirmed)}
        confirming={confirmingPassport}
        onConfirmPickup={handleConfirmPickupPassport}
        onClose={() => setPassportBooking(null)}
      />

      {detailBooking && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="booking-detail-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <p className="text-xs font-mono text-slate-500">{detailBooking.bookingCode}</p>
                <h2 id="booking-detail-title" className="text-lg font-bold text-slate-900">
                  {detailBooking.vehicleName}
                </h2>
                {detailBooking.vehicleRegistrationNumber && (
                  <p className="text-xs font-mono text-slate-500">Reg {detailBooking.vehicleRegistrationNumber}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setDetailBooking(null)}
                aria-label="Close booking details"
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-600">Booking Status</span>
              <StatusBadge status={detailBooking.status} />
            </div>

            <BookingTimeline status={detailBooking.status} />

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs space-y-1.5">
              <p className="font-semibold text-slate-900">Pickup &amp; Return Schedule ({detailBooking.rentalDays} day{detailBooking.rentalDays > 1 ? 's' : ''})</p>
              <p className="text-slate-600">Pickup: <strong className="text-slate-900">{new Date(detailBooking.pickupAt).toLocaleString('en-IN')}</strong></p>
              <p className="text-slate-600">Return: <strong className="text-slate-900">{new Date(detailBooking.returnAt).toLocaleString('en-IN')}</strong></p>
              <p className="text-slate-600">Pickup Hub: <strong className="text-slate-900">{detailBooking.pickupLocationName}</strong></p>
              <p className="text-slate-600">Return Hub: <strong className="text-slate-900">Same as Pickup Hub ({detailBooking.pickupLocationName})</strong></p>
              {detailBooking.pickupLocationAddress && (
                <p className="text-slate-500">{detailBooking.pickupLocationAddress}</p>
              )}
              {(detailBooking.pickupLocationHours || detailBooking.pickupLocationPhone) && (
                <p className="text-slate-500">
                  {detailBooking.pickupLocationHours} · {detailBooking.pickupLocationPhone}
                </p>
              )}
            </div>

            <dl className="space-y-1.5 text-xs border-t border-slate-100 pt-3">
              <div className="flex justify-between">
                <dt className="text-slate-600">Base Rental Amount</dt>
                <dd className="font-mono tabular-nums text-slate-900">{formatINR(detailBooking.baseAmount)}</dd>
              </div>
              {detailBooking.discountAmount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <dt>Discounts Applied</dt>
                  <dd className="font-mono tabular-nums">-{formatINR(detailBooking.discountAmount)}</dd>
                </div>
              )}
              {detailBooking.additionalCharges > 0 && (
                <div className="flex justify-between text-blue-800">
                  <dt>Optional Add-ons</dt>
                  <dd className="font-mono tabular-nums">+{formatINR(detailBooking.additionalCharges)}</dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt className="text-slate-600">Refundable Security Deposit</dt>
                <dd className="font-mono tabular-nums text-slate-900">{formatINR(detailBooking.securityDeposit)}</dd>
              </div>
              {(() => {
                const netRental = Math.max(0, detailBooking.baseAmount - detailBooking.discountAmount);
                const taxable = Math.round(netRental / 1.18);
                const gst = Math.max(0, netRental - taxable);
                return (
                  <div className="flex justify-between text-slate-600">
                    <dt>Included 18% GST ({formatINR(taxable)} taxable)</dt>
                    <dd className="font-mono tabular-nums text-emerald-700 font-medium">{formatINR(gst)} (Included)</dd>
                  </div>
                );
              })()}
              <div className="flex justify-between pt-2 border-t border-slate-200 font-bold text-sm text-slate-900">
                <dt>Total Payable</dt>
                <dd className="font-mono tabular-nums">{formatINR(detailBooking.payment?.finalAmount ?? detailBooking.totalEstimatedAmount)}</dd>
              </div>
            </dl>

            {(detailBooking.notes || detailBooking.rejectionReason) && (
              <div className="text-xs space-y-1 border-t border-slate-100 pt-3">
                {detailBooking.notes && <p className="text-slate-600">Notes: {detailBooking.notes}</p>}
                {detailBooking.rejectionReason && <p className="text-red-700">Reason: {detailBooking.rejectionReason}</p>}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => handleDownloadAgreement(detailBooking)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Download Agreement
              </button>
              {detailBooking.payment && (
                <Link
                  to={`/receipt/${detailBooking.payment.id}`}
                  className="px-3.5 py-2 text-xs font-semibold text-blue-700 border border-blue-200 bg-blue-50 rounded-lg"
                >
                  Open Receipt
                </Link>
              )}
              <button
                type="button"
                onClick={() => setDetailBooking(null)}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {extensionTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="extension-modal-title"
        >
          <form
            onSubmit={handleExtensionSubmit}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <p className="text-xs font-mono text-slate-500">{extensionTarget.bookingCode}</p>
                <h2 id="extension-modal-title" className="text-lg font-bold text-slate-900">
                  Request Trip Extension
                </h2>
                <p className="text-xs text-slate-600">{extensionTarget.vehicleName}</p>
              </div>
              <button
                type="button"
                onClick={() => setExtensionTarget(null)}
                aria-label="Close extension modal"
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1">
              <p className="text-slate-600">
                Current Return:{' '}
                <strong className="text-slate-900">
                  {new Date(extensionTarget.returnAt).toLocaleString('en-IN')}
                </strong>
              </p>
              <p className="text-slate-600">
                Return Hub: <strong className="text-slate-900">Same as Pickup Hub</strong>
              </p>
            </div>

            <div>
              <label htmlFor="ext-new-return" className="block text-xs font-semibold text-slate-700 mb-1">
                Requested New Return Date &amp; Time
              </label>
              <input
                id="ext-new-return"
                type="datetime-local"
                required
                value={extReturnLocal}
                onChange={(e) => setExtReturnLocal(e.target.value)}
                className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="ext-reason" className="block text-xs font-semibold text-slate-700 mb-1">
                Reason / Trip Update (Optional)
              </label>
              <textarea
                id="ext-reason"
                rows={2}
                value={extReason}
                onChange={(e) => setExtReason(e.target.value)}
                placeholder="e.g., Extending family hill trip by 1 day"
                className="w-full p-2.5 text-xs border border-slate-300 rounded-lg"
              />
            </div>

            {extError && (
              <p role="alert" className="p-2.5 text-xs bg-red-50 border border-red-200 text-red-800 rounded-lg">
                {extError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setExtensionTarget(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={extSubmitting}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer disabled:opacity-60"
              >
                {extSubmitting ? 'Submitting...' : 'Submit Extension Request'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
