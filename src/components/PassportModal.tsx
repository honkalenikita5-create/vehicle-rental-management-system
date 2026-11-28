import { AlertTriangle, CheckCircle2, Download, FileCheck2, ShieldCheck, X } from 'lucide-react';
import {
  buildInspectionReportText,
  computePassportDiff,
  formatINR,
} from '../shared/validation.ts';
import type { Booking } from '../shared/types.ts';
import { StatusBadge } from './StatusBadge.tsx';
import { ProtectedImage } from './ProtectedImage.tsx';

interface PassportModalProps {
  booking: Booking | null;
  canConfirmPickup?: boolean;
  confirming?: boolean;
  onConfirmPickup?: (bookingId: string) => Promise<void>;
  onClose: () => void;
}

export function PassportModal({
  booking,
  canConfirmPickup = false,
  confirming = false,
  onConfirmPickup,
  onClose,
}: PassportModalProps) {
  if (!booking) return null;

  const pickup = booking.pickupRecord;
  const ret = booking.returnRecord;
  const diff = computePassportDiff(pickup, ret);
  const distanceDriven =
    pickup && ret ? Math.max(0, ret.odometerEnd - pickup.odometerStart) : null;

  const handleDownloadReport = () => {
    const content = buildInspectionReportText(booking);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `PRUVO-Inspection-${booking.bookingCode}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="passport-modal-title"
    >
      <div className="w-full max-w-3xl bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xl my-8">
        <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileCheck2 className="w-5 h-5 text-blue-400 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2 id="passport-modal-title" className="text-base font-bold truncate">
                Digital Pickup &amp; Return Passport · {booking.bookingCode}
              </h2>
              <p className="text-xs text-slate-300 truncate">
                {booking.vehicleName} · Reg {pickup?.registrationNumber || booking.vehicleRegistrationNumber || 'Verified at hub'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close inspection passport"
            className="text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6 max-h-[80vh] overflow-y-auto">
          {diff && (
            <div
              className={`rounded-xl border p-4 space-y-2.5 text-xs ${
                diff.hasWarnings
                  ? 'bg-amber-50/70 border-amber-300 text-amber-950'
                  : 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold flex items-center gap-1.5">
                  {diff.hasWarnings ? (
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                  )}
                  Before vs After Trip Diff Summary
                </p>
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-medium text-slate-600">Damage Claim:</span>
                  <StatusBadge status={diff.damageClaimStatus} />
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                <div className="bg-white/90 border border-slate-200/80 rounded-lg px-2.5 py-1.5">
                  <span className="text-slate-500 block">Distance Driven</span>
                  <strong className="font-mono text-slate-900 tabular-nums">
                    {diff.distanceDrivenKm.toLocaleString('en-IN')} km
                  </strong>
                </div>
                <div className="bg-white/90 border border-slate-200/80 rounded-lg px-2.5 py-1.5">
                  <span className="text-slate-500 block">Fuel / Charge</span>
                  <strong className={diff.fuelChanged ? 'text-amber-800' : 'text-emerald-700'}>
                    {diff.fuelChanged ? `${pickup?.fuelLevelStart} → ${ret?.fuelLevelEnd}` : `Matched (${ret?.fuelLevelEnd})`}
                  </strong>
                </div>
                <div className="bg-white/90 border border-slate-200/80 rounded-lg px-2.5 py-1.5">
                  <span className="text-slate-500 block">Exterior / Interior</span>
                  <strong className={diff.exteriorChanged || diff.interiorChanged ? 'text-amber-800' : 'text-emerald-700'}>
                    {diff.exteriorChanged || diff.interiorChanged ? 'Condition changed' : 'Unchanged'}
                  </strong>
                </div>
                <div className="bg-white/90 border border-slate-200/80 rounded-lg px-2.5 py-1.5">
                  <span className="text-slate-500 block">Accessories</span>
                  <strong className={diff.missingAccessories.length > 0 ? 'text-red-700' : 'text-emerald-700'}>
                    {diff.missingAccessories.length > 0
                      ? `${diff.missingAccessories.length} missing`
                      : 'All verified'}
                  </strong>
                </div>
              </div>
              {diff.missingAccessories.length > 0 && (
                <p className="text-[11px] font-semibold text-red-800 bg-red-50 border border-red-200 rounded-md px-2.5 py-1.5">
                  Missing Return Accessories: {diff.missingAccessories.join(', ')}
                </p>
              )}
            </div>
          )}

          {!pickup ? (
            <div className="p-6 bg-slate-50 border border-slate-200 rounded-xl text-center text-sm text-slate-600">
              Digital Pickup Passport has not been issued yet. It will appear here once hub inspection is completed.
            </div>
          ) : (
            <div className={`grid grid-cols-1 ${ret ? 'md:grid-cols-2' : ''} gap-5`}>
              {/* BEFORE: Pickup Inspection */}
              <section className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2">
                  <h3 className="text-sm font-bold text-slate-900">Before Trip · Pickup Passport</h3>
                  <span className="text-[11px] font-mono text-slate-500">
                    {new Date(pickup.pickedUpAt).toLocaleString('en-IN')}
                  </span>
                </div>

                <dl className="space-y-2 text-xs">
                  <div className="flex justify-between">
                    <dt className="text-slate-500">Registration No.</dt>
                    <dd className="font-mono font-semibold text-slate-900">
                      {pickup.registrationNumber || booking.vehicleRegistrationNumber || '—'}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-500">Starting Odometer</dt>
                    <dd className="font-mono font-semibold text-slate-900 tabular-nums">
                      {pickup.odometerStart.toLocaleString('en-IN')} km
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-500">Fuel / Charge Level</dt>
                    <dd className="font-semibold text-slate-900">{pickup.fuelLevelStart}</dd>
                  </div>
                  <div className="flex justify-between items-center">
                    <dt className="text-slate-500">Exterior Condition</dt>
                    <dd><StatusBadge status={pickup.exteriorCondition} /></dd>
                  </div>
                  <div className="flex justify-between items-center">
                    <dt className="text-slate-500">Interior Condition</dt>
                    <dd><StatusBadge status={pickup.interiorCondition} /></dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-500">ID &amp; Licence Check</dt>
                    <dd className="font-semibold text-emerald-700">
                      {pickup.verifiedIdentity && pickup.verifiedLicence ? 'Verified' : 'Pending'}
                    </dd>
                  </div>
                </dl>

                {pickup.scratchesNotes && (
                  <div className="p-2.5 bg-white border border-slate-200 rounded-lg text-xs">
                    <p className="font-semibold text-slate-700">Pre-Trip Scratches / Marks</p>
                    <p className="text-slate-600 mt-0.5">{pickup.scratchesNotes}</p>
                  </div>
                )}

                {pickup.accessories && pickup.accessories.length > 0 && (
                  <div>
                    <p className="text-[11px] font-semibold text-slate-700 mb-1">Pickup Accessories Checklist</p>
                    <div className="flex flex-wrap gap-1.5">
                      {pickup.accessories.map((item) => (
                        <span
                          key={item}
                          className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[11px] text-slate-700"
                        >
                          ✓ {item}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {pickup.notes && (
                  <p className="text-xs text-slate-600">
                    <strong className="text-slate-800">Handover Note:</strong> {pickup.notes}
                  </p>
                )}

                {pickup.photos.length > 0 && (
                  <div>
                    <p className="text-[11px] font-semibold text-slate-700 mb-1.5">Pickup Inspection Photos</p>
                    <div className="grid grid-cols-3 gap-2">
                      {pickup.photos.map((url, idx) => (
                        <a key={url + idx} href={url} target="_blank" rel="noreferrer" className="block aspect-video bg-slate-200 rounded-lg overflow-hidden border border-slate-200">
                          <ProtectedImage src={url} alt={`Pickup inspection ${idx + 1}`} className="w-full h-full object-cover" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                <div className="pt-2 border-t border-slate-200">
                  {pickup.customerConfirmed ? (
                    <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>
                        Customer confirmed handover
                        {pickup.customerConfirmedAt
                          ? ` on ${new Date(pickup.customerConfirmedAt).toLocaleString('en-IN')}`
                          : ''}
                      </span>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                        Awaiting customer handover confirmation.
                      </p>
                      {canConfirmPickup && onConfirmPickup && (
                        <button
                          type="button"
                          disabled={confirming}
                          onClick={() => onConfirmPickup(booking.id)}
                          className="w-full py-2 px-3 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer disabled:opacity-60"
                        >
                          {confirming ? 'Confirming...' : 'Confirm Pickup Passport Conditions'}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </section>

              {/* AFTER: Return Inspection */}
              {ret && (
                <section className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2">
                    <h3 className="text-sm font-bold text-slate-900">After Trip · Return Inspection</h3>
                    <span className="text-[11px] font-mono text-slate-500">
                      {new Date(ret.returnedAt).toLocaleString('en-IN')}
                    </span>
                  </div>

                  <dl className="space-y-2 text-xs">
                    <div className="flex justify-between">
                      <dt className="text-slate-500">Ending Odometer</dt>
                      <dd className="font-mono font-semibold text-slate-900 tabular-nums">
                        {ret.odometerEnd.toLocaleString('en-IN')} km
                        {distanceDriven !== null && (
                          <span className="text-slate-500 font-normal"> (+{distanceDriven.toLocaleString('en-IN')} km)</span>
                        )}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-500">Fuel / Charge Level</dt>
                      <dd className="font-semibold text-slate-900">{ret.fuelLevelEnd}</dd>
                    </div>
                    <div className="flex justify-between items-center">
                      <dt className="text-slate-500">Exterior Condition</dt>
                      <dd><StatusBadge status={ret.exteriorCondition} /></dd>
                    </div>
                    <div className="flex justify-between items-center">
                      <dt className="text-slate-500">Interior Condition</dt>
                      <dd><StatusBadge status={ret.interiorCondition} /></dd>
                    </div>
                    <div className="flex justify-between items-center">
                      <dt className="text-slate-500">Overall Return Status</dt>
                      <dd><StatusBadge status={ret.conditionStatus} /></dd>
                    </div>
                  </dl>

                  {(ret.scratchesNotes || ret.damageNotes) && (
                    <div className="p-2.5 bg-white border border-slate-200 rounded-lg text-xs">
                      <p className="font-semibold text-slate-700">Return Condition &amp; Damage Notes</p>
                      <p className="text-slate-600 mt-0.5">{ret.scratchesNotes || ret.damageNotes}</p>
                    </div>
                  )}

                  {ret.accessories && ret.accessories.length > 0 && (
                    <div>
                      <p className="text-[11px] font-semibold text-slate-700 mb-1">Returned Accessories Verified</p>
                      <div className="flex flex-wrap gap-1.5">
                        {ret.accessories.map((item) => (
                          <span
                            key={item}
                            className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[11px] text-slate-700"
                          >
                            ✓ {item}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {ret.photos.length > 0 && (
                    <div>
                      <p className="text-[11px] font-semibold text-slate-700 mb-1.5">Return Inspection Photos</p>
                      <div className="grid grid-cols-3 gap-2">
                        {ret.photos.map((url, idx) => (
                          <a key={url + idx} href={url} target="_blank" rel="noreferrer" className="block aspect-video bg-slate-200 rounded-lg overflow-hidden border border-slate-200">
                            <ProtectedImage src={url} alt={`Return inspection ${idx + 1}`} className="w-full h-full object-cover" />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}

                  <dl className="pt-2 border-t border-slate-200 space-y-1 text-xs">
                    <div className="flex justify-between">
                      <dt className="text-slate-500">Late-Return Fee</dt>
                      <dd className="font-mono tabular-nums">{formatINR(ret.lateFeeCharges)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-500">Damage Charges</dt>
                      <dd className="font-mono tabular-nums">{formatINR(ret.damageCharges)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-500">Extra Return Charges</dt>
                      <dd className="font-mono tabular-nums">{formatINR(ret.additionalCharges)}</dd>
                    </div>
                    <div className="flex justify-between pt-1.5 border-t border-slate-200 font-bold text-slate-900">
                      <dt>Final Settlement</dt>
                      <dd className="font-mono tabular-nums">{formatINR(ret.finalSettlementAmount)}</dd>
                    </div>
                  </dl>
                </section>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 text-xs text-slate-500">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-blue-700" aria-hidden="true" />
              Stored securely against booking {booking.bookingCode}
            </span>
            <div className="flex items-center gap-2">
              {pickup && (
                <button
                  type="button"
                  onClick={handleDownloadReport}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  Download Inspection Report
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-1.5 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
