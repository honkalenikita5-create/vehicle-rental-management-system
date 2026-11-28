import { useState } from 'react';
import { ExternalLink, Search } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import type { Booking, KycSummary, UserPublic } from '../../shared/types.ts';
import { StatusBadge } from '../../components/StatusBadge.tsx';

export interface AdminCustomerRow extends UserPublic {
  bookingCount: number;
  kycSummary?: KycSummary | null;
  licence: {
    id: string;
    userId: string;
    licenceNumber: string;
    issuingState: string;
    expiryDate: string;
    documentPath: string | null;
    status: string;
    reviewerNotes: string | null;
  } | null;
}

interface AdminCustomersTabProps {
  customers: AdminCustomerRow[];
  onRefresh: () => Promise<void>;
}

export function AdminCustomersTab({ customers, onRefresh }: AdminCustomersTabProps) {
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailBookings, setDetailBookings] = useState<Booking[]>([]);
  const [reviewerNotes, setReviewerNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const filtered = customers.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return c.fullName.toLowerCase().includes(q) || c.email.toLowerCase().includes(q) || c.phone.includes(q);
  });

  const selectedCustomer = customers.find((c) => c.id === selectedId) ?? null;

  const inspectCustomer = async (id: string) => {
    setSelectedId(id);
    setReviewerNotes('');
    setMsg(null);
    try {
      const res = await apiFetch<{ bookings: Booking[] }>(`/api/admin/customers/${id}`);
      setDetailBookings(res.bookings);
    } catch {
      setDetailBookings([]);
    }
  };

  const handleToggleActive = async (c: AdminCustomerRow) => {
    setBusy(true);
    try {
      await apiFetch(`/api/admin/customers/${c.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !c.isActive }),
      });
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyLicence = async (licenceId: string, status: 'Verified' | 'Rejected') => {
    setBusy(true);
    setMsg(null);
    try {
      await apiFetch(`/api/admin/licences/${licenceId}/verify`, {
        method: 'PATCH',
        body: JSON.stringify({ status, reviewerNotes }),
      });
      setMsg(`Driving licence marked as ${status}.`);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Customers &amp; Driving Licences</h2>
          <p className="text-xs text-slate-500">Review customer records, booking histories, and verify uploaded driving licences.</p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, phone..."
            className="w-full h-9 pl-9 pr-3 text-xs bg-white border border-slate-300 rounded-lg"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-semibold">Customer</th>
                  <th className="py-3 px-4 font-semibold">Bookings</th>
                  <th className="py-3 px-4 font-semibold">KYC / Licence</th>
                  <th className="py-3 px-4 font-semibold">Account</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">No customers found.</td>
                  </tr>
                ) : (
                  filtered.map((c) => (
                    <tr key={c.id} className={`hover:bg-slate-50 ${selectedId === c.id ? 'bg-blue-50/50' : ''}`}>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900">{c.fullName}</p>
                        <p className="text-slate-500">{c.email}</p>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums">{c.bookingCount}</td>
                      <td className="py-3 px-4">
                        {c.kycSummary ? (
                          <StatusBadge status={c.kycSummary.overallStatus} />
                        ) : c.licence ? (
                          <StatusBadge status={c.licence.status === 'Pending' ? 'Pending Verification' : c.licence.status} />
                        ) : (
                          <span className="text-slate-400">Not Uploaded</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`text-xs font-medium ${c.isActive ? 'text-emerald-700' : 'text-red-700'}`}>
                          {c.isActive ? 'Active' : 'Deactivated'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                        <button type="button" onClick={() => inspectCustomer(c.id)} className="text-blue-700 font-semibold hover:underline cursor-pointer">
                          Inspect
                        </button>
                        <button type="button" disabled={busy} onClick={() => handleToggleActive(c)} className="text-slate-600 font-semibold hover:underline cursor-pointer">
                          {c.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Customer Inspector */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
          {!selectedCustomer ? (
            <p className="text-xs text-slate-500 py-10 text-center">
              Select a customer from the table to inspect driving licence documents and booking history.
            </p>
          ) : (
            <div className="space-y-4">
              <div className="border-b border-slate-100 pb-3 flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900">{selectedCustomer.fullName}</h3>
                  <p className="text-xs text-slate-600">{selectedCustomer.email} · {selectedCustomer.phone}</p>
                </div>
                {selectedCustomer.kycSummary && (
                  <StatusBadge status={selectedCustomer.kycSummary.overallStatus} />
                )}
              </div>

              {selectedCustomer.licence ? (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-slate-900">Driving Licence</span>
                      <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase bg-amber-100 text-amber-900 border border-amber-300 rounded">
                        DEMO VERIFICATION
                      </span>
                    </div>
                    <StatusBadge status={selectedCustomer.licence.status === 'Pending' ? 'Pending Verification' : selectedCustomer.licence.status} />
                  </div>
                  <p className="font-mono text-slate-800">
                    {selectedCustomer.licence.licenceNumber} · {selectedCustomer.licence.issuingState}
                  </p>
                  <p className="text-slate-600">Expires: {selectedCustomer.licence.expiryDate}</p>

                  {selectedCustomer.licence.documentPath && (
                    <a
                      href={`/api/files/licence/${selectedCustomer.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 font-semibold text-blue-700 hover:underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      Open Protected Licence Document
                    </a>
                  )}

                  <div className="pt-2 border-t border-slate-200 space-y-2">
                    <input
                      type="text"
                      value={reviewerNotes}
                      onChange={(e) => setReviewerNotes(e.target.value)}
                      placeholder="Reviewer notes (optional for approval, recommended for rejection)"
                      className="w-full h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleVerifyLicence(selectedCustomer.licence!.id, 'Verified')}
                        className="flex-1 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
                      >
                        Approve Licence
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleVerifyLicence(selectedCustomer.licence!.id, 'Rejected')}
                        className="flex-1 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer"
                      >
                        Reject Licence
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500">Customer has not uploaded a driving licence yet.</p>
              )}

              {msg && <p className="text-xs text-emerald-700 font-medium">{msg}</p>}

              <div>
                <h4 className="text-xs font-bold text-slate-900 mb-2">Booking History ({detailBookings.length})</h4>
                {detailBookings.length === 0 ? (
                  <p className="text-xs text-slate-500">No bookings recorded.</p>
                ) : (
                  <ul className="space-y-2 max-h-56 overflow-y-auto">
                    {detailBookings.map((b) => (
                      <li key={b.id} className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between text-xs">
                        <div>
                          <p className="font-mono font-semibold text-slate-900">{b.bookingCode}</p>
                          <p className="text-slate-600">{b.vehicleName}</p>
                        </div>
                        <StatusBadge status={b.status} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
