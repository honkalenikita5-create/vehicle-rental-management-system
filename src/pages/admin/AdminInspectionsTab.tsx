import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  Fuel,
  Gauge,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import {
  computePassportDiff,
  DEFAULT_ACCESSORIES_CHECKLIST,
  INSPECTION_IMAGE_SLOTS,
  validatePreTripInspectionInput,
} from '../../shared/validation.ts';
import type { Booking, DamageClaimStatus } from '../../shared/types.ts';
import { StatusBadge } from '../../components/StatusBadge.tsx';
import { PassportModal } from '../../components/PassportModal.tsx';

interface AdminInspectionsTabProps {
  bookings: Booking[];
  onRefresh: () => Promise<void>;
  onNavigateTab: (tab: 'bookings' | 'pickups') => void;
}

type ExteriorCond = 'Good' | 'Minor Wear' | 'Scratched' | 'Damaged';
type InteriorCond = 'Clean' | 'Minor Wear' | 'Stained' | 'Damaged';
type FuelLevel = 'Full' | '75%' | '50%' | '25%' | 'Low';

async function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Failed to read selected image file.'));
    reader.readAsDataURL(file);
  });
}

export function AdminInspectionsTab({ bookings, onRefresh, onNavigateTab }: AdminInspectionsTabProps) {
  const approvedForInspection = bookings.filter((b) => b.status === 'Approved' && !b.pickupRecord);
  const readyToActivate = bookings.filter((b) => b.status === 'Pickup Confirmed' && b.pickupRecord);
  const linkedHistory = bookings.filter((b) => Boolean(b.pickupRecord));

  const [selectedBookingId, setSelectedBookingId] = useState<string>('');
  const [registrationNumber, setRegistrationNumber] = useState<string>('');
  const [odometerStart, setOdometerStart] = useState<number>(12500);
  const [fuelLevelStart, setFuelLevelStart] = useState<FuelLevel>('Full');
  const [exteriorCondition, setExteriorCondition] = useState<ExteriorCond>('Good');
  const [interiorCondition, setInteriorCondition] = useState<InteriorCond>('Clean');
  const [scratchesNotes, setScratchesNotes] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [accessories, setAccessories] = useState<string[]>([...DEFAULT_ACCESSORIES_CHECKLIST]);
  const [verifiedIdentity, setVerifiedIdentity] = useState<boolean>(true);
  const [verifiedLicence, setVerifiedLicence] = useState<boolean>(true);
  const [customerConfirmed, setCustomerConfirmed] = useState<boolean>(true);

  // 4 structured image placeholder slots (front, rear, interior, odometer)
  const [slotPhotos, setSlotPhotos] = useState<Record<string, string | null>>({
    front: null,
    rear: null,
    interior: null,
    odometer: null,
  });
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [passportTarget, setPassportTarget] = useState<Booking | null>(null);

  // Default to the first Approved booking awaiting inspection when list changes
  useEffect(() => {
    if (approvedForInspection.length === 0) {
      setSelectedBookingId('');
      setRegistrationNumber('');
      return;
    }
    const stillValid = approvedForInspection.find((b) => b.id === selectedBookingId);
    const chosen = stillValid ?? approvedForInspection[0];
    setSelectedBookingId(chosen.id);
    setRegistrationNumber(chosen.vehicleRegistrationNumber ?? '');
  }, [bookings, selectedBookingId, approvedForInspection.length]);

  const selectedBooking = approvedForInspection.find((b) => b.id === selectedBookingId) ?? null;

  const handleBookingChange = (nextId: string) => {
    setSelectedBookingId(nextId);
    const match = approvedForInspection.find((b) => b.id === nextId);
    setRegistrationNumber(match?.vehicleRegistrationNumber ?? '');
    setError(null);
    setSuccess(null);
  };

  const handleSlotUpload = async (slotId: string, e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingSlot(slotId);
    setError(null);
    try {
      const imageBase64 = await fileToBase64(file);
      const res = await apiFetch<{ url: string }>('/api/admin/uploads/inspection', {
        method: 'POST',
        body: JSON.stringify({ imageBase64, mimeType: file.type }),
      });
      setSlotPhotos((prev) => ({ ...prev, [slotId]: res.url }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload inspection photo.');
    } finally {
      setUploadingSlot(null);
    }
  };

  const resetFormFields = () => {
    setOdometerStart(12500);
    setFuelLevelStart('Full');
    setExteriorCondition('Good');
    setInteriorCondition('Clean');
    setScratchesNotes('');
    setNotes('');
    setAccessories([...DEFAULT_ACCESSORIES_CHECKLIST]);
    setVerifiedIdentity(true);
    setVerifiedLicence(true);
    setCustomerConfirmed(true);
    setSlotPhotos({ front: null, rear: null, interior: null, odometer: null });
  };

  const submitInspection = async (activateImmediately: boolean) => {
    setError(null);
    setSuccess(null);

    const validation = validatePreTripInspectionInput({
      bookingId: selectedBooking?.id,
      bookingStatus: selectedBooking?.status,
      odometerStart,
      fuelLevelStart,
      exteriorCondition,
      interiorCondition,
      verifiedIdentity,
      verifiedLicence,
    });
    if (!validation.valid || !selectedBooking) {
      setError(validation.error ?? 'Select an Approved booking before submitting.');
      return;
    }

    const photos = INSPECTION_IMAGE_SLOTS.map((slot) => slotPhotos[slot.id]).filter(
      (u): u is string => Boolean(u),
    );

    setBusy(true);
    try {
      const res = await apiFetch<{ status: string; message: string }>(
        `/api/admin/bookings/${selectedBooking.id}/pickup`,
        {
          method: 'POST',
          body: JSON.stringify({
            registrationNumber,
            verifiedIdentity,
            verifiedLicence,
            odometerStart,
            fuelLevelStart,
            exteriorCondition,
            interiorCondition,
            scratchesNotes,
            accessories,
            photos,
            customerConfirmed,
            activateImmediately,
            notes,
          }),
        },
      );
      setSuccess(
        `${selectedBooking.bookingCode}: ${res.message} Linked odometer (${odometerStart.toLocaleString('en-IN')} km) and ${fuelLevelStart} fuel record stored.`,
      );
      resetFormFields();
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save inspection record.');
    } finally {
      setBusy(false);
    }
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitInspection(false);
  };

  const handleMoveToActive = async (booking: Booking) => {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/admin/bookings/${booking.id}/start-trip`, { method: 'POST' });
      setSuccess(
        `Booking ${booking.bookingCode} moved to Active using linked inspection record (${booking.pickupRecord?.odometerStart.toLocaleString('en-IN')} km · ${booking.pickupRecord?.fuelLevelStart} fuel).`,
      );
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to move booking to Active.');
    } finally {
      setBusy(false);
    }
  };

  const handleClaimChange = async (bookingId: string, nextStatus: DamageClaimStatus) => {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiFetch<{ message: string }>(`/api/admin/bookings/${bookingId}/damage-claim`, {
        method: 'PATCH',
        body: JSON.stringify({ damageClaimStatus: nextStatus }),
      });
      setSuccess(res.message);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update damage claim status.');
    } finally {
      setBusy(false);
    }
  };

  const uploadedCount = Object.values(slotPhotos).filter(Boolean).length;

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-700">
            <ClipboardCheck className="w-4 h-4" aria-hidden="true" />
            <span>Pre-Trip Vehicle Inspection Gate</span>
          </div>
          <h2 className="mt-1 text-xl font-bold text-slate-900">
            Pre-Trip Inspection Form &amp; Active Handover Queue
          </h2>
          <p className="text-xs text-slate-500">
            Record odometer reading, fuel level, exterior/interior condition, and walkaround photos linked to an Approved booking before it can transition to Active status.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span className="px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-900 tabular-nums">
            {approvedForInspection.length} Awaiting Inspection
          </span>
          <span className="px-3 py-1.5 rounded-lg bg-blue-50 border border-blue-200 text-xs font-semibold text-blue-900 tabular-nums">
            {readyToActivate.length} Ready for Active
          </span>
        </div>
      </div>

      {error && (
        <div className="p-3.5 text-xs bg-red-50 border border-red-200 text-red-800 rounded-xl flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="p-3.5 text-xs bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{success}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT: Pre-Trip Vehicle Inspection Form */}
        <form
          onSubmit={handleFormSubmit}
          className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">Record Pre-Trip Vehicle Inspection</h3>
              <p className="text-xs text-slate-500">
                Bookings cannot move to Active status without a linked inspection record.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 bg-slate-100 px-2.5 py-1 rounded-md whitespace-nowrap shrink-0">
              <ShieldCheck className="w-3.5 h-3.5 text-blue-700 shrink-0" aria-hidden="true" />
              Mandatory Pre-Active Link
            </span>
          </div>

          {/* 1. Specific Booking Selector */}
          <div className="space-y-2">
            <label htmlFor="insp-booking-select" className="block text-xs font-semibold text-slate-700">
              Link to Approved Booking *
            </label>
            {approvedForInspection.length === 0 ? (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-semibold text-slate-800">No Approved bookings waiting for inspection.</p>
                  <p className="text-slate-500 mt-0.5">
                    Approve a Pending booking first before logging its pre-trip inspection.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateTab('bookings')}
                  className="px-3 py-1.5 font-semibold text-blue-700 bg-white border border-blue-200 rounded-lg hover:bg-blue-50 cursor-pointer"
                >
                  Review Pending Bookings
                </button>
              </div>
            ) : (
              <select
                id="insp-booking-select"
                value={selectedBookingId}
                onChange={(e) => handleBookingChange(e.target.value)}
                className="w-full h-10 px-3 text-xs font-medium bg-white border border-slate-300 rounded-lg"
              >
                {approvedForInspection.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.bookingCode} — {b.vehicleName} ({b.vehicleRegistrationNumber}) · {b.customerName}
                  </option>
                ))}
              </select>
            )}

            {selectedBooking && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 bg-blue-50/60 border border-blue-200 rounded-lg text-xs">
                <div>
                  <p className="text-[11px] text-slate-500">Booking</p>
                  <p className="font-mono font-bold text-slate-900">{selectedBooking.bookingCode}</p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Customer</p>
                  <p className="font-semibold text-slate-900 truncate">{selectedBooking.customerName}</p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Pickup Hub</p>
                  <p className="font-semibold text-slate-900 truncate">{selectedBooking.pickupLocationName}</p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Current Status</p>
                  <div className="mt-0.5">
                    <StatusBadge status={selectedBooking.status} />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 2. Odometer, Fuel Level & Registration */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="insp-reg" className="block text-xs font-semibold text-slate-700 mb-1">
                Vehicle Registration No.
              </label>
              <input
                id="insp-reg"
                type="text"
                required
                value={registrationNumber}
                onChange={(e) => setRegistrationNumber(e.target.value)}
                placeholder="KA01DE1024"
                className="w-full h-10 px-3 text-xs font-mono border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="insp-odometer" className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1">
                <Gauge className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
                <span>Odometer Reading (km) *</span>
              </label>
              <input
                id="insp-odometer"
                type="number"
                min={0}
                max={9999999}
                required
                value={odometerStart}
                onChange={(e) => setOdometerStart(Number(e.target.value))}
                className="w-full h-10 px-3 text-xs font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="insp-fuel" className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1">
                <Fuel className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
                <span>Fuel / Charge Level *</span>
              </label>
              <select
                id="insp-fuel"
                value={fuelLevelStart}
                onChange={(e) => setFuelLevelStart(e.target.value as FuelLevel)}
                className="w-full h-10 px-3 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option value="Full">Full (100%)</option>
                <option value="75%">3/4 Tank (75%)</option>
                <option value="50%">Half Tank (50%)</option>
                <option value="25%">Quarter Tank (25%)</option>
                <option value="Low">Low (&lt;15%)</option>
              </select>
            </div>
          </div>

          {/* 3. Vehicle Exterior & Interior Condition */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="insp-exterior" className="block text-xs font-semibold text-slate-700 mb-1">
                Exterior Vehicle Condition *
              </label>
              <select
                id="insp-exterior"
                value={exteriorCondition}
                onChange={(e) => setExteriorCondition(e.target.value as ExteriorCond)}
                className="w-full h-10 px-3 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option value="Good">Good — No visible marks</option>
                <option value="Minor Wear">Minor Wear — Light road dust / wear</option>
                <option value="Scratched">Scratched — Pre-existing surface scratches</option>
                <option value="Damaged">Damaged — Dent or panel damage logged</option>
              </select>
            </div>

            <div>
              <label htmlFor="insp-interior" className="block text-xs font-semibold text-slate-700 mb-1">
                Interior Cabin Condition *
              </label>
              <select
                id="insp-interior"
                value={interiorCondition}
                onChange={(e) => setInteriorCondition(e.target.value as InteriorCond)}
                className="w-full h-10 px-3 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option value="Clean">Clean — Sanitized &amp; odor-free</option>
                <option value="Minor Wear">Minor Wear — Normal upholstery wear</option>
                <option value="Stained">Stained — Pre-existing upholstery mark</option>
                <option value="Damaged">Damaged — Trim or fixture issue</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="insp-scratches" className="block text-xs font-semibold text-slate-700 mb-1">
                Pre-Existing Scratches / Dents Notes
              </label>
              <input
                id="insp-scratches"
                type="text"
                value={scratchesNotes}
                onChange={(e) => setScratchesNotes(e.target.value)}
                placeholder="e.g., Light hairline scuff on rear left bumper"
                className="w-full h-10 px-3 text-xs border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="insp-notes" className="block text-xs font-semibold text-slate-700 mb-1">
                Inspector Walkaround Notes
              </label>
              <input
                id="insp-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Spare tyre, toolkit, and FASTag checked"
                className="w-full h-10 px-3 text-xs border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-slate-800">
              Handover Accessories Checklist ({accessories.length}/{DEFAULT_ACCESSORIES_CHECKLIST.length} included)
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 p-3 bg-slate-50 border border-slate-200 rounded-xl">
              {DEFAULT_ACCESSORIES_CHECKLIST.map((item) => (
                <label key={item} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={accessories.includes(item)}
                    onChange={() =>
                      setAccessories((prev) =>
                        prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item],
                      )
                    }
                    className="accent-blue-700"
                  />
                  <span>{item}</span>
                </label>
              ))}
            </div>
          </div>

          {/* 4. Inspection Image Placeholders (4 structured walkaround slots) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-800">
                  Walkaround Inspection Image Placeholders ({uploadedCount}/4 Photos Attached)
                </p>
                <p className="text-[11px] text-slate-500">
                  Structured vehicle inspection angles. Click any placeholder to upload a JPEG, PNG, or WebP photo.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {INSPECTION_IMAGE_SLOTS.map((slot) => {
                const photoUrl = slotPhotos[slot.id];
                const isUploading = uploadingSlot === slot.id;
                return (
                  <div
                    key={slot.id}
                    className="border border-dashed border-slate-300 rounded-xl p-3 bg-slate-50/70 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-800">{slot.label}</span>
                      {photoUrl ? (
                        <button
                          type="button"
                          onClick={() => setSlotPhotos((prev) => ({ ...prev, [slot.id]: null }))}
                          aria-label={`Remove ${slot.label} photo`}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-700 hover:underline cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                          Remove
                        </button>
                      ) : (
                        <span className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                          Placeholder
                        </span>
                      )}
                    </div>

                    {photoUrl ? (
                      <div className="relative aspect-[16/9] rounded-lg overflow-hidden border border-slate-200 bg-slate-200">
                        <img
                          src={photoUrl}
                          alt={`${slot.label} inspection preview`}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    ) : (
                      <label className="flex flex-col items-center justify-center aspect-[16/9] rounded-lg border border-dashed border-slate-300 bg-white hover:border-blue-500 hover:bg-blue-50/40 transition-colors cursor-pointer px-3 text-center">
                        <Camera className="w-6 h-6 text-slate-400 mb-1.5" aria-hidden="true" />
                        <span className="text-xs font-semibold text-blue-700 flex items-center gap-1">
                          <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                          {isUploading ? 'Uploading...' : `Upload ${slot.label}`}
                        </span>
                        <span className="text-[11px] text-slate-500 mt-0.5">{slot.hint}</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          disabled={isUploading || !selectedBooking}
                          onChange={(e) => void handleSlotUpload(slot.id, e)}
                          className="hidden"
                        />
                      </label>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 5. Mandatory Verification Checkboxes */}
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <label className="flex items-center gap-2 text-xs text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={verifiedIdentity}
                onChange={(e) => setVerifiedIdentity(e.target.checked)}
                className="accent-blue-700"
              />
              Customer government photo ID verified at pickup hub
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={verifiedLicence}
                onChange={(e) => setVerifiedLicence(e.target.checked)}
                className="accent-blue-700"
              />
              Original driving licence verified and valid
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={customerConfirmed}
                onChange={(e) => setCustomerConfirmed(e.target.checked)}
                className="accent-blue-700"
              />
              Customer reviewed &amp; confirmed odometer, fuel, and exterior/interior condition
            </label>
          </div>

          {/* Submit Buttons */}
          <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
            <button
              type="submit"
              disabled={busy || uploadingSlot !== null || !selectedBooking}
              className="px-4 py-2.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer disabled:opacity-50"
            >
              {busy ? 'Saving...' : 'Save Linked Inspection (Pickup Confirmed)'}
            </button>
            <button
              type="button"
              disabled={busy || uploadingSlot !== null || !selectedBooking}
              onClick={() => void submitInspection(true)}
              className="px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer disabled:opacity-50"
            >
              {busy ? 'Processing...' : 'Record Inspection & Move to Active'}
            </button>
          </div>
        </form>

        {/* RIGHT: Inspected Bookings Ready to Move to Active */}
        <div className="xl:col-span-5 space-y-5">
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Ready to Move to &lsquo;Active&rsquo;</h3>
                <p className="text-[11px] text-slate-500">
                  Bookings with completed, linked pre-trip inspections awaiting trip activation.
                </p>
              </div>
              <span className="text-xs font-mono font-bold text-blue-700 tabular-nums">
                {readyToActivate.length}
              </span>
            </div>

            {readyToActivate.length === 0 ? (
              <div className="p-5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-500 text-center">
                No bookings in Pickup Confirmed status. Save a linked inspection record using the form to unlock Active transition.
              </div>
            ) : (
              <div className="space-y-3">
                {readyToActivate.map((b) => (
                  <div key={b.id} className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/50">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono text-xs font-bold text-slate-900">{b.bookingCode}</p>
                        <p className="text-sm font-semibold text-slate-900">{b.vehicleName}</p>
                        <p className="text-xs text-slate-500">{b.customerName} · {b.pickupLocationName}</p>
                      </div>
                      <StatusBadge status={b.status} />
                    </div>

                    {b.pickupRecord && (
                      <div className="grid grid-cols-2 gap-2 text-[11px] bg-white border border-slate-200 rounded-lg p-2.5">
                        <div>
                          <span className="text-slate-500">Odometer:</span>{' '}
                          <strong className="font-mono text-slate-900 tabular-nums">
                            {b.pickupRecord.odometerStart.toLocaleString('en-IN')} km
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-500">Fuel:</span>{' '}
                          <strong className="text-slate-900">{b.pickupRecord.fuelLevelStart}</strong>
                        </div>
                        <div>
                          <span className="text-slate-500">Exterior:</span>{' '}
                          <strong className="text-slate-900">{b.pickupRecord.exteriorCondition}</strong>
                        </div>
                        <div>
                          <span className="text-slate-500">Interior:</span>{' '}
                          <strong className="text-slate-900">{b.pickupRecord.interiorCondition}</strong>
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setPassportTarget(b)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                      >
                        <FileCheck2 className="w-3.5 h-3.5" aria-hidden="true" />
                        View Record
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleMoveToActive(b)}
                        className="px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer disabled:opacity-50"
                      >
                        Move to Active
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Linked Inspection Records Audit List */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Linked Inspection Records</h3>
              <span className="text-[11px] text-slate-500 tabular-nums">{linkedHistory.length} linked</span>
            </div>
            {linkedHistory.length === 0 ? (
              <p className="py-6 px-4 text-center text-xs text-slate-500">
                No inspection records linked yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {linkedHistory.map((b) => {
                  const diff = computePassportDiff(b.pickupRecord, b.returnRecord);
                  return (
                    <div key={b.id} className="p-4 hover:bg-slate-50 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-mono text-xs font-bold text-slate-900">{b.bookingCode}</p>
                          <p className="text-xs text-slate-600 truncate">{b.vehicleName}</p>
                        </div>
                        <StatusBadge status={b.status} />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span className="font-mono font-semibold text-slate-900 whitespace-nowrap tabular-nums">
                            {b.pickupRecord?.odometerStart.toLocaleString('en-IN')} km
                            {diff ? ` (+${diff.distanceDrivenKm.toLocaleString('en-IN')} km)` : ''}
                          </span>
                          <span className="whitespace-nowrap">Fuel: {b.pickupRecord?.fuelLevelStart}</span>
                          <span className="whitespace-nowrap">
                            {b.pickupRecord?.exteriorCondition} / {b.pickupRecord?.interiorCondition}
                          </span>
                          <span className="whitespace-nowrap text-slate-500">
                            {b.pickupRecord?.photos.length ?? 0} photo(s)
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPassportTarget(b)}
                          className="text-blue-700 font-semibold hover:underline cursor-pointer shrink-0"
                        >
                          View Passport
                        </button>
                      </div>
                      {diff && (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <StatusBadge status={diff.damageClaimStatus} />
                            {diff.missingAccessories.length > 0 && (
                              <span className="px-2 py-0.5 rounded bg-red-50 border border-red-200 text-red-800 font-medium">
                                Missing: {diff.missingAccessories.join(', ')}
                              </span>
                            )}
                          </div>
                          {b.returnRecord && (
                            <select
                              aria-label={`Claim status for ${b.bookingCode}`}
                              value={b.returnRecord.damageClaimStatus ?? 'None'}
                              disabled={busy}
                              onChange={(e) =>
                                void handleClaimChange(b.id, e.target.value as DamageClaimStatus)
                              }
                              className="h-7 px-2 text-[11px] border border-slate-300 rounded bg-white text-slate-800 cursor-pointer"
                            >
                              <option value="None">None</option>
                              <option value="Pending Review">Pending Review</option>
                              <option value="Settled">Settled</option>
                            </select>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>

      <PassportModal booking={passportTarget} onClose={() => setPassportTarget(null)} />
    </div>
  );
}
