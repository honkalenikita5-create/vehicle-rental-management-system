import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Camera, CalendarPlus2, FileCheck2, Search, Upload, X } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import {
  DEFAULT_ACCESSORIES_CHECKLIST,
  formatINR,
  INSPECTION_IMAGE_SLOTS,
} from '../../shared/validation.ts';
import type { Booking, DamageClaimStatus, RentalExtensionRequest } from '../../shared/types.ts';
import { StatusBadge } from '../../components/StatusBadge.tsx';
import { PassportModal } from '../../components/PassportModal.tsx';

interface AdminOperationsTabProps {
  mode: 'bookings' | 'pickups' | 'returns';
  bookings: Booking[];
  onRefresh: () => Promise<void>;
  onNavigateTab?: (tab: 'kyc') => void;
}

type ExteriorCond = 'Good' | 'Minor Wear' | 'Scratched' | 'Damaged';
type InteriorCond = 'Clean' | 'Minor Wear' | 'Stained' | 'Damaged';

function toLocalDateTimeInput(iso?: string | null): string {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

async function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Failed to read selected image file.'));
    reader.readAsDataURL(file);
  });
}

export function AdminOperationsTab({ mode, bookings, onRefresh, onNavigateTab }: AdminOperationsTabProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [busy, setBusy] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Reject / Cancel reason modal
  const [rejectTarget, setRejectTarget] = useState<{ booking: Booking; action: 'reject' | 'cancel' } | null>(null);
  const [reason, setReason] = useState('');

  // Digital Pickup Passport modal
  const [pickupTarget, setPickupTarget] = useState<Booking | null>(null);
  const [pickupRegNo, setPickupRegNo] = useState('');
  const [verifiedIdentity, setVerifiedIdentity] = useState(true);
  const [verifiedLicence, setVerifiedLicence] = useState(true);
  const [odometerStart, setOdometerStart] = useState(12500);
  const [fuelLevelStart, setFuelLevelStart] = useState('Full');
  const [pickupExterior, setPickupExterior] = useState<ExteriorCond>('Good');
  const [pickupInterior, setPickupInterior] = useState<InteriorCond>('Clean');
  const [pickupScratches, setPickupScratches] = useState('');
  const [pickupPhotos, setPickupPhotos] = useState<string[]>([]);
  const [pickupAccessories, setPickupAccessories] = useState<string[]>([...DEFAULT_ACCESSORIES_CHECKLIST]);
  const [customerConfirmed, setCustomerConfirmed] = useState(true);
  const [activateImmediately, setActivateImmediately] = useState(false);
  const [pickupNotes, setPickupNotes] = useState('');

  // Return inspection modal
  const [returnTarget, setReturnTarget] = useState<Booking | null>(null);
  const [odometerEnd, setOdometerEnd] = useState(12850);
  const [fuelLevelEnd, setFuelLevelEnd] = useState('Full');
  const [returnExterior, setReturnExterior] = useState<ExteriorCond>('Good');
  const [returnInterior, setReturnInterior] = useState<InteriorCond>('Clean');
  const [conditionStatus, setConditionStatus] = useState<'Good' | 'Minor Wear' | 'Damaged'>('Good');
  const [returnClaimStatus, setReturnClaimStatus] = useState<DamageClaimStatus>('None');
  const [returnScratches, setReturnScratches] = useState('');
  const [damageNotes, setDamageNotes] = useState('');
  const [actualReturnedAt, setActualReturnedAt] = useState(toLocalDateTimeInput());
  const [returnPhotos, setReturnPhotos] = useState<string[]>([]);
  const [returnAccessories, setReturnAccessories] = useState<string[]>([...DEFAULT_ACCESSORIES_CHECKLIST]);
  const [damageCharges, setDamageCharges] = useState(0);
  const [additionalCharges, setAdditionalCharges] = useState(0);
  const [sendToMaintenance, setSendToMaintenance] = useState(false);
  const [finalizeImmediately, setFinalizeImmediately] = useState(true);

  // Rental Extension Requests queue
  const [extensions, setExtensions] = useState<RentalExtensionRequest[]>([]);
  const [extNoteDrafts, setExtNoteDrafts] = useState<Record<string, string>>({});

  // Digital Pickup & Return Passport Viewer
  const [passportTarget, setPassportTarget] = useState<Booking | null>(null);

  const loadExtensions = useCallback(async () => {
    if (mode !== 'bookings') return;
    try {
      const res = await apiFetch<{ extensionRequests: RentalExtensionRequest[] }>('/api/admin/extensions');
      setExtensions(res.extensionRequests);
    } catch {
      setExtensions([]);
    }
  }, [mode]);

  useEffect(() => {
    void loadExtensions();
  }, [loadExtensions, bookings]);

  const visibleBookings = bookings.filter((b) => {
    if (mode === 'pickups' && b.status !== 'Approved' && b.status !== 'Pickup Confirmed') return false;
    if (mode === 'returns' && b.status !== 'Active' && b.status !== 'Returned') return false;
    if (mode === 'bookings' && statusFilter !== 'All' && b.status !== statusFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      b.bookingCode.toLowerCase().includes(q) ||
      (b.customerName ?? '').toLowerCase().includes(q) ||
      (b.vehicleName ?? '').toLowerCase().includes(q)
    );
  });

  const handleUploadInspectionPhoto = async (
    e: ChangeEvent<HTMLInputElement>,
    target: 'pickup' | 'return',
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingPhoto(true);
    setError(null);
    try {
      const imageBase64 = await fileToBase64(file);
      const res = await apiFetch<{ url: string }>('/api/admin/uploads/inspection', {
        method: 'POST',
        body: JSON.stringify({ imageBase64, mimeType: file.type }),
      });
      if (target === 'pickup') {
        setPickupPhotos((prev) => [...prev, res.url].slice(0, 6));
      } else {
        setReturnPhotos((prev) => [...prev, res.url].slice(0, 6));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Inspection photo upload failed.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleApprove = async (booking: Booking) => {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/admin/bookings/${booking.id}/approve`, { method: 'POST' });
      setSuccess(`Booking ${booking.bookingCode} approved.`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Approval failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleStartTrip = async (booking: Booking) => {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/admin/bookings/${booking.id}/start-trip`, { method: 'POST' });
      setSuccess(`Booking ${booking.bookingCode} trip started and marked Active.`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start trip.');
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteReturned = async (booking: Booking) => {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/admin/bookings/${booking.id}/complete`, { method: 'POST' });
      setSuccess(`Booking ${booking.bookingCode} finalized and marked Completed.`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not finalize booking.');
    } finally {
      setBusy(false);
    }
  };

  const handleRejectOrCancel = async (e: FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/admin/bookings/${rejectTarget.booking.id}/${rejectTarget.action}`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      });
      setSuccess(`Booking ${rejectTarget.booking.bookingCode} updated.`);
      setRejectTarget(null);
      setReason('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleExtensionDecision = async (ext: RentalExtensionRequest, decision: 'approve' | 'reject') => {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiFetch<{ message: string }>(`/api/admin/extensions/${ext.id}/${decision}`, {
        method: 'POST',
        body: JSON.stringify({ adminNotes: extNoteDrafts[ext.id] ?? '' }),
      });
      setSuccess(res.message);
      await loadExtensions();
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process extension request.');
    } finally {
      setBusy(false);
    }
  };

  const handleDamageClaimUpdate = async (bookingId: string, nextClaim: DamageClaimStatus) => {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiFetch<{ message: string }>(`/api/admin/bookings/${bookingId}/damage-claim`, {
        method: 'PATCH',
        body: JSON.stringify({ damageClaimStatus: nextClaim }),
      });
      setSuccess(res.message);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update damage claim status.');
    } finally {
      setBusy(false);
    }
  };

  const toggleAccessory = (target: 'pickup' | 'return', item: string) => {
    if (target === 'pickup') {
      setPickupAccessories((prev) =>
        prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item],
      );
    } else {
      setReturnAccessories((prev) =>
        prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item],
      );
    }
  };

  const handlePickupSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!pickupTarget) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ message: string }>(`/api/admin/bookings/${pickupTarget.id}/pickup`, {
        method: 'POST',
        body: JSON.stringify({
          registrationNumber: pickupRegNo,
          verifiedIdentity,
          verifiedLicence,
          odometerStart,
          fuelLevelStart,
          exteriorCondition: pickupExterior,
          interiorCondition: pickupInterior,
          scratchesNotes: pickupScratches,
          accessories: pickupAccessories,
          photos: pickupPhotos,
          customerConfirmed,
          activateImmediately,
          notes: pickupNotes,
        }),
      });
      setSuccess(res.message);
      setPickupTarget(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Pickup failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleReturnSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!returnTarget) return;
    setBusy(true);
    setError(null);
    try {
      const isoReturned = actualReturnedAt ? new Date(actualReturnedAt).toISOString() : undefined;
      const res = await apiFetch<{
        message: string;
        settlement: { lateFeeCharges: number; finalSettlementAmount: number };
      }>(`/api/admin/bookings/${returnTarget.id}/return`, {
        method: 'POST',
        body: JSON.stringify({
          odometerEnd,
          fuelLevelEnd,
          exteriorCondition: returnExterior,
          interiorCondition: returnInterior,
          conditionStatus,
          damageClaimStatus: returnClaimStatus,
          scratchesNotes: returnScratches,
          damageNotes,
          accessories: returnAccessories,
          photos: returnPhotos,
          actualReturnedAt: isoReturned,
          damageCharges,
          additionalCharges,
          sendToMaintenance,
          finalizeImmediately,
        }),
      });
      setSuccess(
        `${res.message} Final settlement: ${formatINR(res.settlement.finalSettlementAmount)}.`,
      );
      setReturnTarget(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Return recording failed.');
    } finally {
      setBusy(false);
    }
  };

  const title =
    mode === 'pickups'
      ? 'Digital Pickup Passport & Handover'
      : mode === 'returns'
        ? 'Active Rentals & Return Inspection'
        : 'All Bookings Management';

  const subtitle =
    mode === 'pickups'
      ? 'Issue Digital Pickup Passports, verify customer ID/licence, capture pre-trip condition photos, and launch active trips.'
      : mode === 'returns'
        ? 'Record return odometer, inspect before-and-after condition, apply late/damage charges, and finalize settlements.'
        : 'Review, approve, issue pickup passports, track active/returned trips, and complete bookings.';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">{title}</h2>
          <p className="text-xs text-slate-500">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-56">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search code, customer..."
              className="w-full h-9 pl-8 pr-3 text-xs bg-white border border-slate-300 rounded-lg"
            />
          </div>
          {mode === 'bookings' && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="All">All Statuses</option>
              <option value="Pending">Pending</option>
              <option value="Approved">Approved</option>
              <option value="Pickup Confirmed">Pickup Confirmed</option>
              <option value="Active">Active</option>
              <option value="Returned">Returned</option>
              <option value="Completed">Completed</option>
              <option value="Rejected">Rejected</option>
              <option value="Cancelled">Cancelled</option>
            </select>
          )}
        </div>
      </div>

      {error && <div className="p-3 text-xs bg-red-50 border border-red-200 text-red-800 rounded-lg">{error}</div>}
      {success && <div className="p-3 text-xs bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg">{success}</div>}

      {mode === 'bookings' && extensions.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <CalendarPlus2 className="w-4 h-4 text-blue-700" aria-hidden="true" />
              Rental Extension Requests ({extensions.filter((e) => e.status === 'Pending').length} Pending)
            </h3>
            <span className="text-[11px] text-slate-500">Auto-checks schedule conflicts &amp; FairFare recalculation</span>
          </div>
          <div className="space-y-2.5">
            {extensions.slice(0, 6).map((ext) => (
              <div
                key={ext.id}
                className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg border border-slate-200 bg-slate-50/60 text-xs"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-slate-900">{ext.bookingCode}</span>
                    <span className="font-semibold text-slate-800">{ext.vehicleName}</span>
                    <span className="text-slate-500">· {ext.customerName}</span>
                    <StatusBadge status={ext.status} />
                  </div>
                  <p className="text-slate-600">
                    Current Return: {new Date(ext.currentReturnAt).toLocaleString('en-IN')} &rarr;{' '}
                    <strong className="text-slate-900">
                      Requested: {new Date(ext.requestedReturnAt).toLocaleString('en-IN')}
                    </strong>{' '}
                    (+{ext.additionalDays} day{ext.additionalDays === 1 ? '' : 's'} · +{formatINR(ext.additionalAmount)})
                  </p>
                  {ext.reason && <p className="text-[11px] text-slate-500">Reason: {ext.reason}</p>}
                  {ext.adminNotes && ext.status !== 'Pending' && (
                    <p className="text-[11px] text-slate-500">Hub Note: {ext.adminNotes}</p>
                  )}
                </div>

                {ext.status === 'Pending' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={extNoteDrafts[ext.id] ?? ''}
                      onChange={(e) =>
                        setExtNoteDrafts((prev) => ({ ...prev, [ext.id]: e.target.value }))
                      }
                      placeholder="Optional hub note"
                      className="h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-md w-40"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleExtensionDecision(ext, 'approve')}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer disabled:opacity-50"
                    >
                      Approve Extension
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleExtensionDecision(ext, 'reject')}
                      className="px-3 py-1.5 text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-md cursor-pointer disabled:opacity-50"
                    >
                      Decline
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-3 px-4 font-semibold">Booking</th>
                <th className="py-3 px-4 font-semibold">Customer</th>
                <th className="py-3 px-4 font-semibold">Vehicle &amp; Hub</th>
                <th className="py-3 px-4 font-semibold">Schedule</th>
                <th className="py-3 px-4 font-semibold text-right">Charges</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleBookings.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    {mode === 'pickups'
                      ? 'No Approved or Pickup Confirmed bookings waiting for handover.'
                      : mode === 'returns'
                        ? 'No Active or Returned rentals currently awaiting inspection or settlement.'
                        : 'No bookings match the current filter.'}
                  </td>
                </tr>
              ) : (
                visibleBookings.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">{b.bookingCode}</td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">{b.customerName}</p>
                      <p className="text-slate-500">{b.customerPhone}</p>
                      {b.customerKycSummary && (
                        <span
                          className={`inline-block mt-1 px-1.5 py-0.5 text-[10px] font-semibold rounded border ${
                            b.customerKycSummary.isKycApproved
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                              : b.customerKycSummary.overallStatus === 'Rejected'
                                ? 'bg-red-50 border-red-200 text-red-800'
                                : 'bg-amber-50 border-amber-200 text-amber-800'
                          }`}
                        >
                          KYC: {b.customerKycSummary.overallStatus}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">{b.vehicleName}</p>
                      <p className="text-slate-500">{b.pickupLocationName}</p>
                    </td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                      <p>{new Date(b.pickupAt).toLocaleDateString('en-IN')}</p>
                      <p className="text-slate-400">to {new Date(b.returnAt).toLocaleDateString('en-IN')}</p>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      <p className="font-semibold text-slate-900">{formatINR(b.payment?.finalAmount ?? b.totalEstimatedAmount)}</p>
                      <p className="text-[11px] text-slate-500">{b.payment?.status ?? 'Pending'}</p>
                    </td>
                    <td className="py-3 px-4"><StatusBadge status={b.status} /></td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                      {b.pickupRecord && (
                        <button
                          type="button"
                          onClick={() => setPassportTarget(b)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-slate-700 border border-slate-300 rounded font-semibold hover:bg-slate-50 cursor-pointer"
                        >
                          <FileCheck2 className="w-3 h-3" aria-hidden="true" />
                          Passport
                        </button>
                      )}
                      {b.status === 'Pending' && (
                        <>
                          {b.customerKycSummary?.isKycApproved ? (
                            <button type="button" disabled={busy} onClick={() => handleApprove(b)} className="text-emerald-700 font-semibold hover:underline cursor-pointer">
                              Approve
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled
                                title="Customer Aadhaar & Driving Licence KYC must be verified before confirming booking"
                                className="text-slate-400 font-semibold cursor-not-allowed"
                              >
                                Approve (KYC Required)
                              </button>
                              {onNavigateTab && (
                                <button
                                  type="button"
                                  onClick={() => onNavigateTab('kyc')}
                                  className="text-blue-700 font-semibold hover:underline cursor-pointer"
                                >
                                  Review KYC
                                </button>
                              )}
                            </>
                          )}
                          <button type="button" onClick={() => setRejectTarget({ booking: b, action: 'reject' })} className="text-red-700 font-semibold hover:underline cursor-pointer">
                            Reject
                          </button>
                        </>
                      )}
                      {b.status === 'Approved' && (
                        <>
                          <button
                            type="button"
                            disabled={Boolean(b.customerKycSummary && !b.customerKycSummary.isKycApproved)}
                            title={
                              b.customerKycSummary && !b.customerKycSummary.isKycApproved
                                ? 'Customer KYC must be verified before pickup approval'
                                : undefined
                            }
                            onClick={() => {
                              setPickupTarget(b);
                              setPickupRegNo(b.vehicleRegistrationNumber ?? '');
                              setOdometerStart(12500);
                              setFuelLevelStart('Full');
                              setPickupExterior('Good');
                              setPickupInterior('Clean');
                              setPickupScratches('');
                              setPickupPhotos([]);
                              setPickupAccessories([...DEFAULT_ACCESSORIES_CHECKLIST]);
                              setPickupNotes('');
                              setVerifiedIdentity(true);
                              setVerifiedLicence(true);
                              setCustomerConfirmed(true);
                              setActivateImmediately(false);
                            }}
                            className="px-2.5 py-1 bg-blue-700 text-white rounded font-semibold hover:bg-blue-800 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            Pickup Passport
                          </button>
                          {mode === 'bookings' && (
                            <button type="button" onClick={() => setRejectTarget({ booking: b, action: 'cancel' })} className="text-red-700 font-semibold hover:underline cursor-pointer">
                              Cancel
                            </button>
                          )}
                        </>
                      )}
                      {b.status === 'Pickup Confirmed' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleStartTrip(b)}
                          className="px-2.5 py-1 bg-emerald-700 text-white rounded font-semibold hover:bg-emerald-800 cursor-pointer"
                        >
                          Start Trip
                        </button>
                      )}
                      {(b.status === 'Active' || b.status === 'Pickup Confirmed') && (
                        <button
                          type="button"
                          onClick={() => {
                            setReturnTarget(b);
                            setOdometerEnd((b.pickupRecord?.odometerStart ?? 12500) + 180);
                            setFuelLevelEnd('Full');
                            setReturnExterior('Good');
                            setReturnInterior('Clean');
                            setConditionStatus('Good');
                            setReturnClaimStatus('None');
                            setReturnScratches('');
                            setDamageNotes('');
                            setReturnPhotos([]);
                            setReturnAccessories(
                              b.pickupRecord?.accessories && b.pickupRecord.accessories.length > 0
                                ? [...b.pickupRecord.accessories]
                                : [...DEFAULT_ACCESSORIES_CHECKLIST],
                            );
                            setActualReturnedAt(toLocalDateTimeInput());
                            setDamageCharges(0);
                            setAdditionalCharges(0);
                            setSendToMaintenance(false);
                            setFinalizeImmediately(true);
                          }}
                          className="px-2.5 py-1 bg-slate-900 text-white rounded font-semibold hover:bg-slate-800 cursor-pointer"
                        >
                          Record Return
                        </button>
                      )}
                      {b.status === 'Returned' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleCompleteReturned(b)}
                          className="px-2.5 py-1 bg-blue-700 text-white rounded font-semibold hover:bg-blue-800 cursor-pointer"
                        >
                          Finalize &amp; Complete
                        </button>
                      )}
                      {(b.status === 'Returned' || b.status === 'Completed') && b.returnRecord && (
                        <select
                          aria-label={`Damage claim status for ${b.bookingCode}`}
                          value={b.returnRecord.damageClaimStatus ?? 'None'}
                          disabled={busy}
                          onChange={(e) => {
                            void handleDamageClaimUpdate(b.id, e.target.value as DamageClaimStatus);
                          }}
                          className="h-7 px-2 text-[11px] font-medium border border-slate-300 rounded bg-white text-slate-800 cursor-pointer"
                        >
                          <option value="None">Claim: None</option>
                          <option value="Pending Review">Claim: Pending Review</option>
                          <option value="Settled">Claim: Settled</option>
                        </select>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Reject / Cancel Modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" role="dialog" aria-modal="true">
          <form onSubmit={handleRejectOrCancel} className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {rejectTarget.action === 'reject' ? 'Reject Booking' : 'Cancel Booking'} ({rejectTarget.booking.bookingCode})
              </h3>
              <button type="button" onClick={() => setRejectTarget(null)} className="text-slate-500 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Reason</label>
              <input type="text" required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="State operational reason..." className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRejectTarget(null)} className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg cursor-pointer">Back</button>
              <button type="submit" disabled={busy} className="px-3 py-1.5 text-xs font-semibold text-white bg-red-700 rounded-lg cursor-pointer">Confirm</button>
            </div>
          </form>
        </div>
      )}

      {/* Digital Pickup Passport Modal */}
      {pickupTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 overflow-y-auto" role="dialog" aria-modal="true">
          <form onSubmit={handlePickupSubmit} className="w-full max-w-xl bg-white border border-slate-200 rounded-xl p-6 space-y-4 my-8">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Digital Pickup Passport · {pickupTarget.bookingCode}</h3>
                <p className="text-xs text-slate-500">{pickupTarget.customerName} — {pickupTarget.vehicleName}</p>
              </div>
              <button type="button" onClick={() => setPickupTarget(null)} className="text-slate-500 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Registration Number</label>
                <input type="text" required value={pickupRegNo} onChange={(e) => setPickupRegNo(e.target.value)} className="w-full h-9 px-3 text-xs font-mono border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Start Odometer (km)</label>
                <input type="number" min={0} required value={odometerStart} onChange={(e) => setOdometerStart(Number(e.target.value))} className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Fuel / Charge Level</label>
                <select value={fuelLevelStart} onChange={(e) => setFuelLevelStart(e.target.value)} className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg bg-white">
                  <option value="Full">Full (100%)</option>
                  <option value="75%">3/4 Tank (75%)</option>
                  <option value="50%">Half (50%)</option>
                  <option value="25%">Quarter (25%)</option>
                  <option value="Low">Low (&lt;15%)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Exterior Condition</label>
                <select value={pickupExterior} onChange={(e) => setPickupExterior(e.target.value as ExteriorCond)} className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg bg-white">
                  <option value="Good">Good</option>
                  <option value="Minor Wear">Minor Wear</option>
                  <option value="Scratched">Scratched</option>
                  <option value="Damaged">Damaged</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Interior Condition</label>
                <select value={pickupInterior} onChange={(e) => setPickupInterior(e.target.value as InteriorCond)} className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg bg-white">
                  <option value="Clean">Clean</option>
                  <option value="Minor Wear">Minor Wear</option>
                  <option value="Stained">Stained</option>
                  <option value="Damaged">Damaged</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Existing Scratches / Marks</label>
                <input type="text" value={pickupScratches} onChange={(e) => setPickupScratches(e.target.value)} placeholder="e.g., Minor scuff on rear bumper" className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg" />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Handover Notes</label>
              <input type="text" value={pickupNotes} onChange={(e) => setPickupNotes(e.target.value)} placeholder="Pre-trip walkaround completed with customer" className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg" />
            </div>

            <div>
              <p className="text-xs font-semibold text-slate-700 mb-1.5">
                Accessories &amp; Hub Kit Checklist ({pickupAccessories.length}/{DEFAULT_ACCESSORIES_CHECKLIST.length} verified)
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                {DEFAULT_ACCESSORIES_CHECKLIST.map((item) => (
                  <label key={item} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pickupAccessories.includes(item)}
                      onChange={() => toggleAccessory('pickup', item)}
                      className="accent-blue-700"
                    />
                    <span>{item}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">Pre-Trip Inspection Image Placeholders ({pickupPhotos.length}/4)</span>
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-blue-700 border border-blue-200 bg-blue-50 rounded-lg cursor-pointer hover:bg-blue-100">
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{uploadingPhoto ? 'Uploading...' : 'Upload Photo'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={uploadingPhoto || pickupPhotos.length >= 6}
                    onChange={(e) => void handleUploadInspectionPhoto(e, 'pickup')}
                    className="hidden"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {INSPECTION_IMAGE_SLOTS.map((slot, idx) => {
                  const url = pickupPhotos[idx];
                  return url ? (
                    <div key={slot.id} className="relative aspect-video rounded-lg overflow-hidden border border-slate-200 bg-slate-100">
                      <img src={url} alt={slot.label} className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setPickupPhotos((prev) => prev.filter((_, i) => i !== idx))}
                        aria-label={`Remove ${slot.label} photo`}
                        className="absolute top-1 right-1 p-0.5 bg-slate-900/75 text-white rounded cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ) : (
                    <div
                      key={slot.id}
                      className="aspect-video rounded-lg border border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center p-1.5 text-center"
                    >
                      <Camera className="w-4 h-4 text-slate-400 mb-0.5" aria-hidden="true" />
                      <span className="text-[10px] font-medium text-slate-500 leading-tight">{slot.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 pt-1 border-t border-slate-100">
              <label className="flex items-center gap-2 text-xs text-slate-800 cursor-pointer">
                <input type="checkbox" checked={verifiedIdentity} onChange={(e) => setVerifiedIdentity(e.target.checked)} className="accent-blue-700" />
                Customer government photo ID verified
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-800 cursor-pointer">
                <input type="checkbox" checked={verifiedLicence} onChange={(e) => setVerifiedLicence(e.target.checked)} className="accent-blue-700" />
                Original driving licence verified
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-800 cursor-pointer">
                <input type="checkbox" checked={customerConfirmed} onChange={(e) => setCustomerConfirmed(e.target.checked)} className="accent-blue-700" />
                Customer confirmed handover condition at hub
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-800 cursor-pointer">
                <input type="checkbox" checked={activateImmediately} onChange={(e) => setActivateImmediately(e.target.checked)} className="accent-blue-700" />
                Start trip immediately (skip Pickup Confirmed wait &rarr; Active)
              </label>
            </div>

            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPickupTarget(null)} className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg cursor-pointer">Cancel</button>
              <button type="submit" disabled={busy || uploadingPhoto} className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg cursor-pointer disabled:opacity-60">
                {busy ? 'Issuing Passport...' : activateImmediately ? 'Issue Passport & Start Trip' : 'Issue Digital Pickup Passport'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Return Inspection Modal */}
      {returnTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 overflow-y-auto" role="dialog" aria-modal="true">
          <form onSubmit={handleReturnSubmit} className="w-full max-w-xl bg-white border border-slate-200 rounded-xl p-6 space-y-4 my-8">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Return Inspection · {returnTarget.bookingCode}</h3>
                <p className="text-xs text-slate-500">
                  Pickup Odometer: {returnTarget.pickupRecord?.odometerStart.toLocaleString('en-IN') ?? '—'} km · Scheduled Return:{' '}
                  {new Date(returnTarget.returnAt).toLocaleString('en-IN')}
                </p>
              </div>
              <button type="button" onClick={() => setReturnTarget(null)} className="text-slate-500 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">End Odometer (km)</label>
                <input type="number" min={0} required value={odometerEnd} onChange={(e) => setOdometerEnd(Number(e.target.value))} className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Fuel / Charge Level</label>
                <select value={fuelLevelEnd} onChange={(e) => setFuelLevelEnd(e.target.value)} className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg bg-white">
                  <option value="Full">Full (100%)</option>
                  <option value="75%">3/4 Tank (75%)</option>
                  <option value="50%">Half (50%)</option>
                  <option value="25%">Low (25%)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Exterior Condition</label>
                <select value={returnExterior} onChange={(e) => setReturnExterior(e.target.value as ExteriorCond)} className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg bg-white">
                  <option value="Good">Good</option>
                  <option value="Minor Wear">Minor Wear</option>
                  <option value="Scratched">Scratched</option>
                  <option value="Damaged">Damaged</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Interior Condition</label>
                <select value={returnInterior} onChange={(e) => setReturnInterior(e.target.value as InteriorCond)} className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg bg-white">
                  <option value="Clean">Clean</option>
                  <option value="Minor Wear">Minor Wear</option>
                  <option value="Stained">Stained</option>
                  <option value="Damaged">Damaged</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Overall Condition</label>
                <select value={conditionStatus} onChange={(e) => setConditionStatus(e.target.value as 'Good' | 'Minor Wear' | 'Damaged')} className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg bg-white">
                  <option value="Good">Good</option>
                  <option value="Minor Wear">Minor Wear</option>
                  <option value="Damaged">Damaged</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Actual Return Timestamp</label>
                <input type="datetime-local" value={actualReturnedAt} onChange={(e) => setActualReturnedAt(e.target.value)} className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Damage Charges (INR)</label>
                <input type="number" min={0} value={damageCharges} onChange={(e) => setDamageCharges(Number(e.target.value))} className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Extra Charges (Fuel/Toll)</label>
                <input type="number" min={0} value={additionalCharges} onChange={(e) => setAdditionalCharges(Number(e.target.value))} className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Damage Claim Workflow</label>
                <select value={returnClaimStatus} onChange={(e) => setReturnClaimStatus(e.target.value as DamageClaimStatus)} className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg bg-white">
                  <option value="None">None</option>
                  <option value="Pending Review">Pending Review</option>
                  <option value="Settled">Settled</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">New Scratches / Wear</label>
                <input type="text" value={returnScratches} onChange={(e) => setReturnScratches(e.target.value)} placeholder="No new scratches" className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Return Inspection Notes</label>
                <input type="text" value={damageNotes} onChange={(e) => setDamageNotes(e.target.value)} placeholder="Clean return" className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg" />
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold text-slate-700 mb-1.5">
                Returned Accessories Checklist ({returnAccessories.length}/{DEFAULT_ACCESSORIES_CHECKLIST.length} returned)
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                {DEFAULT_ACCESSORIES_CHECKLIST.map((item) => (
                  <label key={item} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={returnAccessories.includes(item)}
                      onChange={() => toggleAccessory('return', item)}
                      className="accent-blue-700"
                    />
                    <span>{item}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">Return Inspection Photos ({returnPhotos.length}/6)</span>
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-blue-700 border border-blue-200 bg-blue-50 rounded-lg cursor-pointer hover:bg-blue-100">
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{uploadingPhoto ? 'Uploading...' : 'Upload Photo'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={uploadingPhoto || returnPhotos.length >= 6}
                    onChange={(e) => void handleUploadInspectionPhoto(e, 'return')}
                    className="hidden"
                  />
                </label>
              </div>
              {returnPhotos.length > 0 && (
                <div className="grid grid-cols-4 gap-2">
                  {returnPhotos.map((url, idx) => (
                    <div key={url + idx} className="relative aspect-video rounded-lg overflow-hidden border border-slate-200 bg-slate-100">
                      <img src={url} alt={`Return ${idx + 1}`} className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setReturnPhotos((prev) => prev.filter((_, i) => i !== idx))}
                        aria-label="Remove photo"
                        className="absolute top-1 right-1 p-0.5 bg-slate-900/75 text-white rounded cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2 pt-1 border-t border-slate-100">
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input type="checkbox" checked={sendToMaintenance} onChange={(e) => setSendToMaintenance(e.target.checked)} className="accent-blue-700" />
                Place vehicle under Maintenance after return
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input type="checkbox" checked={finalizeImmediately} onChange={(e) => setFinalizeImmediately(e.target.checked)} className="accent-blue-700" />
                Finalize settlement &amp; mark Completed immediately (uncheck to leave in Returned status)
              </label>
            </div>

            <p className="text-[11px] text-slate-500">
              Late-return fees are automatically calculated by the server if returned more than 1 hour past scheduled return time.
            </p>

            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReturnTarget(null)} className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg cursor-pointer">Cancel</button>
              <button type="submit" disabled={busy || uploadingPhoto} className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg cursor-pointer disabled:opacity-60">
                {busy ? 'Recording...' : finalizeImmediately ? 'Complete Return & Finalize Receipt' : 'Log Return Inspection (Returned)'}
              </button>
            </div>
          </form>
        </div>
      )}

      <PassportModal booking={passportTarget} onClose={() => setPassportTarget(null)} />
    </div>
  );
}
