import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Download, X } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { formatINR } from '../../shared/validation.ts';
import type { Payment } from '../../shared/types.ts';
import { StatusBadge } from '../../components/StatusBadge.tsx';

interface AdminFinanceReportsTabProps {
  mode: 'payments' | 'reports';
  payments: Payment[];
  onRefresh: () => Promise<void>;
}

export function AdminFinanceReportsTab({
  mode,
  payments,
  onRefresh,
}: AdminFinanceReportsTabProps) {
  const [payFilter, setPayFilter] = useState('All');
  const [refundTarget, setRefundTarget] = useState<Payment | null>(null);
  const [refundAmount, setRefundAmount] = useState(0);
  const [refundReason, setRefundReason] = useState('Security deposit refund');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Reports state
  const [reportType, setReportType] = useState('monthly_revenue');
  const [reportRows, setReportRows] = useState<Array<Record<string, unknown>>>([]);
  const [loadingReport, setLoadingReport] = useState(false);

  useEffect(() => {
    if (mode !== 'reports') return;
    setLoadingReport(true);
    apiFetch<{ rows: Array<Record<string, unknown>> }>(`/api/admin/reports?type=${reportType}`)
      .then((res) => setReportRows(res.rows))
      .catch(() => setReportRows([]))
      .finally(() => setLoadingReport(false));
  }, [mode, reportType]);

  const handleRefundSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!refundTarget) return;
    setBusy(true);
    setErr(null);
    try {
      await apiFetch(`/api/admin/payments/${refundTarget.id}/refund`, {
        method: 'POST',
        body: JSON.stringify({ amount: refundAmount, reason: refundReason }),
      });
      setMsg('Refund recorded successfully.');
      setRefundTarget(null);
      await onRefresh();
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Refund failed.');
    } finally {
      setBusy(false);
    }
  };

  if (mode === 'payments') {
    const filteredPayments = payments.filter((p) => payFilter === 'All' || p.status === payFilter);
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Payment &amp; Refund Ledger</h2>
            <p className="text-xs text-slate-500">All simulated customer transactions, receipts, and deposit refunds.</p>
          </div>
          <select
            value={payFilter}
            onChange={(e) => setPayFilter(e.target.value)}
            className="h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
          >
            <option value="All">All Transactions</option>
            <option value="Completed">Completed</option>
            <option value="Pending">Pending</option>
            <option value="Failed">Failed</option>
            <option value="Refunded">Refunded</option>
          </select>
        </div>

        {msg && <div className="p-3 text-xs bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg">{msg}</div>}
        {err && <div className="p-3 text-xs bg-red-50 border border-red-200 text-red-800 rounded-lg">{err}</div>}

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-semibold">Transaction Ref</th>
                  <th className="py-3 px-4 font-semibold">Booking &amp; Customer</th>
                  <th className="py-3 px-4 font-semibold">Method</th>
                  <th className="py-3 px-4 font-semibold text-right">Amount</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPayments.length === 0 ? (
                  <tr><td colSpan={6} className="py-8 text-center text-slate-500">No payments found.</td></tr>
                ) : (
                  filteredPayments.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono text-slate-900">{p.transactionRef}</td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900">{p.bookingCode} · {p.customerName}</p>
                        <p className="text-slate-500">{p.vehicleName}</p>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600">{p.paymentMethod}</td>
                      <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums">{formatINR(p.finalAmount)}</td>
                      <td className="py-3 px-4"><StatusBadge status={p.status} /></td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                        <Link to={`/receipt/${p.id}`} className="text-blue-700 font-semibold hover:underline">Receipt</Link>
                        {p.status === 'Completed' && (
                          <button
                            type="button"
                            onClick={() => {
                              setRefundTarget(p);
                              setRefundAmount(p.securityDeposit);
                            }}
                            className="text-amber-700 font-semibold hover:underline cursor-pointer"
                          >
                            Record Refund
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {refundTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" role="dialog" aria-modal="true">
            <form onSubmit={handleRefundSubmit} className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900">Record Refund · {refundTarget.transactionRef}</h3>
                <button type="button" onClick={() => setRefundTarget(null)} className="text-slate-500 cursor-pointer"><X className="w-4 h-4" /></button>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Refund Amount (INR, max {formatINR(refundTarget.finalAmount)})</label>
                <input type="number" min={1} max={refundTarget.finalAmount} required value={refundAmount} onChange={(e) => setRefundAmount(Number(e.target.value))} className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Reason</label>
                <input type="text" required value={refundReason} onChange={(e) => setRefundReason(e.target.value)} className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg" />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setRefundTarget(null)} className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg cursor-pointer">Cancel</button>
                <button type="submit" disabled={busy} className="px-4 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg cursor-pointer">Process Refund</button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // Reports & CSV Export
  const columns = reportRows.length > 0 ? Object.keys(reportRows[0]) : [];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Reports &amp; Analytics</h2>
          <p className="text-xs text-slate-500">Live SQLite operational reports with one-click CSV export.</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={reportType}
            onChange={(e) => setReportType(e.target.value)}
            className="h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
          >
            <option value="daily_revenue">Daily Revenue Report</option>
            <option value="monthly_revenue">Monthly Revenue Report</option>
            <option value="bookings">Booking Report</option>
            <option value="customers">Customer Report</option>
            <option value="utilization">Vehicle Utilization Report</option>
            <option value="maintenance">Maintenance Expense Report</option>
          </select>

          <a
            href={`/api/admin/reports?type=${reportType}&format=csv`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Download CSV
          </a>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loadingReport ? (
          <div className="p-8 text-center text-xs text-slate-500">Generating report...</div>
        ) : reportRows.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">No rows available for this report yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  {columns.map((col) => (
                    <th key={col} className="py-3 px-4 font-semibold uppercase tracking-wide text-[11px]">
                      {col.replace(/_/g, ' ')}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reportRows.map((row, i) => (
                  <tr key={i} className="hover:bg-slate-50">
                    {columns.map((col) => (
                      <td key={col} className="py-2.5 px-4 text-slate-800 font-mono tabular-nums whitespace-nowrap">
                        {String(row[col] ?? '—')}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
