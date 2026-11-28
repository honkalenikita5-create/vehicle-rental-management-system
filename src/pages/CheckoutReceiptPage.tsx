import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Download, Printer } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { formatINR } from '../shared/validation.ts';
import type { Booking, Payment, PaymentMethod } from '../shared/types.ts';
import { StatusBadge } from '../components/StatusBadge.tsx';
import { PruvoLogo } from '../components/PruvoLogo.tsx';

export function CheckoutPage() {
  const { bookingId } = useParams();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();

  const [booking, setBooking] = useState<Booking | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI_SIM');
  const [upiHandle, setUpiHandle] = useState('customer@upi');
  const [simulateOutcome, setSimulateOutcome] = useState<'SUCCESS' | 'FAILED'>('SUCCESS');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!bookingId || !user) return;
    apiFetch<{ booking: Booking }>(`/api/bookings/${bookingId}`)
      .then((res) => setBooking(res.booking))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load booking.'))
      .finally(() => setLoading(false));
  }, [bookingId, user]);

  if (authLoading) return <div className="max-w-3xl mx-auto p-8 text-sm text-slate-500">Loading checkout...</div>;
  if (!user) {
    return (
      <Navigate
        to={`/login?redirect=${encodeURIComponent(`/checkout/${bookingId ?? ''}`)}`}
        replace
      />
    );
  }
  if (user.role === 'ADMIN') return <Navigate to="/admin" replace />;

  const handleSimulate = async (e: FormEvent) => {
    e.preventDefault();
    if (!booking) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ payment: Payment }>('/api/payments/simulate', {
        method: 'POST',
        body: JSON.stringify({
          bookingId: booking.id,
          paymentMethod,
          simulateOutcome,
        }),
      });
      navigate(`/receipt/${res.payment.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment simulation failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <div className="max-w-3xl mx-auto p-8 text-sm text-slate-500">Loading payment summary...</div>;
  if (!booking) {
    return (
      <div className="max-w-2xl mx-auto p-12 text-center">
        <p className="text-sm text-red-700">{error ?? 'Booking not found.'}</p>
        <Link to="/dashboard" className="mt-4 inline-block text-sm font-semibold text-blue-700 underline">Back to Dashboard</Link>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="text-xs text-amber-950">
          <p className="font-semibold">Simulated Payment Gateway — College Prototype Only</p>
          <p className="mt-0.5 leading-relaxed">
            This module simulates UPI, Card, and Cash payment workflows through validated server-side transactions. Do NOT enter real card numbers, CVVs, UPI PINs, or banking passwords.
          </p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <p className="text-xs font-mono text-slate-500">Booking {booking.bookingCode}</p>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">{booking.vehicleName}</h1>
            <p className="text-xs text-slate-600 mt-0.5">
              Pickup Hub: <span className="font-semibold text-slate-800">{booking.pickupLocationName}</span> · {booking.rentalDays} day(s)
            </p>
            <p className="text-xs text-slate-600 mt-0.5">
              Return Hub: <span className="font-semibold text-slate-800">Same as Pickup Hub ({booking.pickupLocationName})</span>
            </p>
            {booking.pickupLocationAddress && (
              <p className="text-[11px] text-slate-500 mt-0.5">{booking.pickupLocationAddress}</p>
            )}
          </div>
          <StatusBadge status={booking.status} />
        </div>

        {booking.customerKycSummary && !booking.customerKycSummary.isKycApproved && (
          <div
            className={`p-3.5 rounded-lg border text-xs flex flex-wrap items-center justify-between gap-2 ${
              booking.customerKycSummary.overallStatus === 'Rejected'
                ? 'bg-red-50 border-red-200 text-red-800'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            <span>
              {booking.customerKycSummary.overallStatus === 'Rejected'
                ? booking.customerKycSummary.statusMessage
                : 'Your documents are under verification. Your booking will be confirmed after admin approval.'}
            </span>
            <Link to="/profile#kyc" className="font-semibold underline shrink-0">
              {booking.customerKycSummary.overallStatus === 'Rejected' ? 'Re-upload Documents' : 'Upload / View KYC'}
            </Link>
          </div>
        )}

        <dl className="space-y-2 text-sm bg-slate-50 border border-slate-200 rounded-lg p-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pb-2.5 mb-1 border-b border-slate-200 text-xs">
            <div>
              <dt className="text-slate-500">Pickup Date &amp; Time</dt>
              <dd className="font-medium text-slate-900">{new Date(booking.pickupAt).toLocaleString('en-IN')}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Return Date &amp; Time</dt>
              <dd className="font-medium text-slate-900">{new Date(booking.returnAt).toLocaleString('en-IN')}</dd>
            </div>
          </div>
          <div className="flex justify-between">
            <dt className="text-slate-600">Base Rental Amount ({booking.rentalDays} day{booking.rentalDays > 1 ? 's' : ''})</dt>
            <dd className="font-mono tabular-nums text-slate-900">{formatINR(booking.baseAmount)}</dd>
          </div>
          {booking.discountAmount > 0 && (
            <div className="flex justify-between text-emerald-700">
              <dt>Discounts Applied</dt>
              <dd className="font-mono tabular-nums">-{formatINR(booking.discountAmount)}</dd>
            </div>
          )}
          {booking.optionalCharges?.map((addon) => (
            <div key={addon.id} className="flex justify-between text-blue-800">
              <dt>{addon.label}</dt>
              <dd className="font-mono tabular-nums">+{formatINR(addon.amount)}</dd>
            </div>
          ))}
          {booking.additionalCharges > 0 && (!booking.optionalCharges || booking.optionalCharges.length === 0) && (
            <div className="flex justify-between text-blue-800">
              <dt>Optional Add-On Charges</dt>
              <dd className="font-mono tabular-nums">+{formatINR(booking.additionalCharges)}</dd>
            </div>
          )}
          <div className="flex justify-between">
            <dt className="text-slate-600">Refundable Security Deposit</dt>
            <dd className="font-mono tabular-nums text-slate-900">{formatINR(booking.securityDeposit)}</dd>
          </div>
          {(() => {
            const netRental = Math.max(0, booking.baseAmount - booking.discountAmount);
            const taxable = Math.round(netRental / 1.18);
            const gst = Math.max(0, netRental - taxable);
            return (
              <>
                <div className="flex justify-between text-xs text-slate-600">
                  <dt>Net Taxable Rental (Excl. GST)</dt>
                  <dd className="font-mono tabular-nums text-slate-800">{formatINR(taxable)}</dd>
                </div>
                <div className="flex justify-between text-xs text-slate-600">
                  <dt>Included GST (18%)</dt>
                  <dd className="font-mono tabular-nums text-emerald-700 font-medium">{formatINR(gst)} (Included)</dd>
                </div>
              </>
            );
          })()}
          <div className="flex justify-between pt-2 border-t border-slate-200 font-bold text-base text-slate-900">
            <dt>Total Payable</dt>
            <dd className="font-mono tabular-nums">{formatINR(booking.totalEstimatedAmount)}</dd>
          </div>
          <p className="text-[11px] text-slate-500 pt-1">
            Free cancellation before pickup handover; security deposit is 100% refundable upon clean return.
          </p>
        </dl>

        <form onSubmit={handleSimulate} className="space-y-5">
          <div>
            <p className="text-xs font-semibold text-slate-700 mb-2">Select Simulated Payment Method</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { id: 'UPI_SIM' as const, title: 'UPI Simulation', desc: 'Instant virtual UPI confirmation' },
                { id: 'CARD_SIM' as const, title: 'Card Simulation', desc: 'Prototype card authorization' },
                { id: 'CASH_RECORD' as const, title: 'Cash at Hub', desc: 'Record pay-on-pickup at station' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPaymentMethod(opt.id)}
                  className={`p-3.5 text-left rounded-lg border transition-colors cursor-pointer ${
                    paymentMethod === opt.id
                      ? 'border-blue-700 bg-blue-50/70'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <p className="text-sm font-semibold text-slate-900">{opt.title}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{opt.desc}</p>
                </button>
              ))}
            </div>
          </div>

          {paymentMethod === 'UPI_SIM' && (
            <div>
              <label htmlFor="sim-upi" className="block text-xs font-semibold text-slate-700 mb-1">
                Virtual Test UPI ID (Simulated — No PIN Collected)
              </label>
              <input
                id="sim-upi"
                type="text"
                value={upiHandle}
                onChange={(e) => setUpiHandle(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
          )}

          {paymentMethod === 'CARD_SIM' && (
            <p className="p-3 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-600">
              Card Simulation uses a server-generated test reference without collecting real PAN, expiry, or CVV data.
            </p>
          )}

          {paymentMethod !== 'CASH_RECORD' && (
            <div>
              <label htmlFor="sim-outcome" className="block text-xs font-semibold text-slate-700 mb-1">
                Simulation Test Scenario
              </label>
              <select
                id="sim-outcome"
                value={simulateOutcome}
                onChange={(e) => setSimulateOutcome(e.target.value as 'SUCCESS' | 'FAILED')}
                className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="SUCCESS">Simulate Successful Authorization</option>
                <option value="FAILED">Simulate Declined / Failed Transaction</option>
              </select>
            </div>
          )}

          {error && (
            <div className="p-3 text-xs bg-red-50 border border-red-200 text-red-800 rounded-lg">{error}</div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <Link to="/dashboard" className="text-xs font-semibold text-slate-600 hover:underline">
              Pay Later from Dashboard
            </Link>
            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
            >
              {submitting ? 'Recording on Server...' : 'Execute Simulated Payment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface ReceiptResponse {
  receipt: {
    payment: Payment;
    bookingCode: string;
    bookingStatus?: string;
    pickupAt: string;
    returnAt: string;
    rentalDays: number;
    customerPhone: string;
    registrationNumber: string;
    pickupLocationName: string;
    prototypeDisclaimer: string;
  };
}

export function ReceiptPage() {
  const { paymentId, bookingId } = useParams();
  const { user, loading: authLoading } = useAuth();
  const [data, setData] = useState<ReceiptResponse['receipt'] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if ((!paymentId && !bookingId) || !user) return;
    const endpoint = paymentId
      ? `/api/payments/${paymentId}/receipt`
      : `/api/bookings/${bookingId}/receipt`;
    apiFetch<ReceiptResponse>(endpoint)
      .then((res) => setData(res.receipt))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load receipt.'))
      .finally(() => setLoading(false));
  }, [paymentId, bookingId, user]);

  if (authLoading) return <div className="max-w-3xl mx-auto p-8 text-sm text-slate-500">Loading receipt...</div>;
  if (!user) {
    const redirectTarget = paymentId
      ? `/receipt/${paymentId}`
      : `/receipt/booking/${bookingId ?? ''}`;
    return (
      <Navigate
        to={`/login?redirect=${encodeURIComponent(redirectTarget)}`}
        replace
      />
    );
  }
  if (loading) return <div className="max-w-3xl mx-auto p-8 text-sm text-slate-500">Loading payment receipt...</div>;
  if (!data) {
    return (
      <div className="max-w-2xl mx-auto p-12 text-center">
        <p className="text-sm text-red-700">{error ?? 'Receipt not found.'}</p>
        <Link to="/dashboard" className="mt-4 inline-block text-sm font-semibold text-blue-700 underline">Back to Dashboard</Link>
      </div>
    );
  }

  const { payment } = data;

  const netRental = Math.max(0, payment.baseRentalAmount - payment.discountAmount);
  const taxableRental = Math.round(netRental / 1.18);
  const includedGst = Math.max(0, netRental - taxableRental);

  const handleDownloadReceipt = () => {
    const lines = [
      'PRUVO — Your Journey. Your Choice.',
      'BOOKING & PAYMENT RECEIPT',
      '============================================================',
      `Transaction Ref  : ${payment.transactionRef}`,
      `Booking Code     : ${data.bookingCode}`,
      `Booking Status   : ${data.bookingStatus ?? 'Pending'}`,
      `Payment Status   : ${payment.status} (${payment.paymentMethod})`,
      '------------------------------------------------------------',
      `Customer         : ${payment.customerName ?? user.fullName}`,
      `Email / Phone    : ${payment.customerEmail ?? user.email} / ${data.customerPhone}`,
      `Vehicle          : ${payment.vehicleName ?? 'Vehicle'} (${data.registrationNumber})`,
      `Pickup Hub       : ${data.pickupLocationName}`,
      `Return Hub       : Same as Pickup Hub (${data.pickupLocationName})`,
      `Pickup Schedule  : ${new Date(data.pickupAt).toLocaleString('en-IN')}`,
      `Return Schedule  : ${new Date(data.returnAt).toLocaleString('en-IN')}`,
      `Rental Duration  : ${data.rentalDays} day(s)`,
      '------------------------------------------------------------',
      `Base Rental      : ${formatINR(payment.baseRentalAmount)}`,
      `Security Deposit : ${formatINR(payment.securityDeposit)}`,
      ...(payment.discountAmount > 0 ? [`Discount         : -${formatINR(payment.discountAmount)}`] : []),
      `Taxable Rental   : ${formatINR(taxableRental)}`,
      `Included GST 18% : ${formatINR(includedGst)} (Included in rental tariff)`,
      ...(payment.additionalCharges > 0 ? [`Add-on Charges   : +${formatINR(payment.additionalCharges)}`] : []),
      ...(payment.lateReturnCharges > 0 ? [`Late Charges     : +${formatINR(payment.lateReturnCharges)}`] : []),
      ...(payment.damageCharges > 0 ? [`Damage Charges   : +${formatINR(payment.damageCharges)}`] : []),
      `FINAL SETTLEMENT : ${formatINR(payment.finalAmount)}`,
      '============================================================',
      payment.simulationNote,
      data.prototypeDisclaimer,
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `PRUVO-Receipt-${data.bookingCode}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          to={user.role === 'ADMIN' ? '/admin' : '/dashboard'}
          className="text-sm font-semibold text-blue-700 hover:underline"
        >
          &larr; Back to {user.role === 'ADMIN' ? 'Admin Portal' : 'My Dashboard'}
        </Link>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadReceipt}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            Download Receipt
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <Printer className="w-4 h-4" aria-hidden="true" />
            Print Receipt
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <PruvoLogo variant="dark" size="sm" showTagline />
            <p className="text-xs text-slate-500 mt-2">Payment Receipt &amp; Rental Breakdown</p>
          </div>
          <div className="text-right space-y-1">
            <div className="flex flex-wrap justify-end gap-2">
              {data.bookingStatus && <StatusBadge status={data.bookingStatus} />}
              <StatusBadge status={payment.status} />
            </div>
            <p className="text-xs font-mono text-slate-600">{payment.transactionRef}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="space-y-1">
            <p className="text-slate-500">Customer</p>
            <p className="font-semibold text-slate-900">{payment.customerName ?? user.fullName}</p>
            <p className="text-slate-600">{payment.customerEmail ?? user.email} · {data.customerPhone}</p>
            <p className="text-slate-500 pt-1">Trip Schedule ({data.rentalDays} day{data.rentalDays > 1 ? 's' : ''})</p>
            <p className="text-slate-700">Pickup: {new Date(data.pickupAt).toLocaleString('en-IN')}</p>
            <p className="text-slate-700">Return: {new Date(data.returnAt).toLocaleString('en-IN')}</p>
          </div>
          <div className="space-y-1">
            <p className="text-slate-500">Booking, Vehicle &amp; Pickup Location</p>
            <p className="font-semibold text-slate-900">{payment.vehicleName} ({data.registrationNumber})</p>
            <p className="text-slate-600 font-mono">{data.bookingCode}</p>
            <p className="text-slate-700 font-medium mt-0.5">Pickup Hub: {data.pickupLocationName}</p>
            <p className="text-slate-600">Return Hub: Same as Pickup Hub ({data.pickupLocationName})</p>
          </div>
        </div>

        <dl className="space-y-2 text-sm border-t border-slate-200 pt-4">
          <div className="flex justify-between">
            <dt className="text-slate-600">Base Rental ({data.rentalDays} day{data.rentalDays > 1 ? 's' : ''})</dt>
            <dd className="font-mono tabular-nums">{formatINR(payment.baseRentalAmount)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-slate-600">Security Deposit (100% Refundable)</dt>
            <dd className="font-mono tabular-nums">{formatINR(payment.securityDeposit)}</dd>
          </div>
          {payment.discountAmount > 0 && (
            <div className="flex justify-between text-emerald-700">
              <dt>Discount</dt>
              <dd className="font-mono tabular-nums">-{formatINR(payment.discountAmount)}</dd>
            </div>
          )}
          {payment.additionalCharges > 0 && (
            <div className="flex justify-between">
              <dt className="text-slate-600">Additional Charges</dt>
              <dd className="font-mono tabular-nums">{formatINR(payment.additionalCharges)}</dd>
            </div>
          )}
          {payment.lateReturnCharges > 0 && (
            <div className="flex justify-between text-amber-800">
              <dt>Late Return Charges</dt>
              <dd className="font-mono tabular-nums">{formatINR(payment.lateReturnCharges)}</dd>
            </div>
          )}
          {payment.damageCharges > 0 && (
            <div className="flex justify-between text-red-700">
              <dt>Damage Charges</dt>
              <dd className="font-mono tabular-nums">{formatINR(payment.damageCharges)}</dd>
            </div>
          )}
          <div className="flex justify-between text-xs text-slate-600">
            <dt>Net Taxable Rental (Excl. GST)</dt>
            <dd className="font-mono tabular-nums text-slate-800">{formatINR(taxableRental)}</dd>
          </div>
          <div className="flex justify-between text-xs text-slate-600">
            <dt>Included GST (18%)</dt>
            <dd className="font-mono tabular-nums text-emerald-700 font-medium">{formatINR(includedGst)} (Included)</dd>
          </div>
          <div className="flex justify-between pt-3 border-t border-slate-200 text-base font-bold text-slate-900">
            <dt>Final Settlement Amount</dt>
            <dd className="font-mono tabular-nums">{formatINR(payment.finalAmount)}</dd>
          </div>
        </dl>

        <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-medium">{payment.simulationNote}</p>
            <p className="mt-1 text-slate-500">
              Method: {payment.paymentMethod} · {data.prototypeDisclaimer}
            </p>
          </div>
        </div>

        {payment.refunds && payment.refunds.length > 0 && (
          <div className="border-t border-slate-200 pt-4 space-y-2">
            <p className="text-xs font-semibold text-slate-900">Refund Records</p>
            {payment.refunds.map((r) => (
              <div key={r.id} className="flex justify-between text-xs bg-blue-50 border border-blue-200 rounded-lg p-2.5">
                <span><strong className="font-mono">{r.refundRef}</strong> — {r.reason}</span>
                <span className="font-mono font-semibold tabular-nums">{formatINR(r.amount)}</span>
              </div>
            ))}
          </div>
        )}

        {payment.status === 'Failed' && (
          <div className="text-right">
            <Link to={`/checkout/${payment.bookingId}`} className="inline-block px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg">
              Retry Simulated Payment
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
