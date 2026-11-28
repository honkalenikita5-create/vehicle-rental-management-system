import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  FileText,
  History,
  Lock,
  Search,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { KYC_DOC_META } from '../../shared/kyc.ts';
import type { KycAccessLog, KycDocument, KycSummary, UserPublic } from '../../shared/types.ts';
import { StatusBadge } from '../../components/StatusBadge.tsx';
import { ConfirmDialog } from '../../components/ConfirmDialog.tsx';
import { ProtectedImage } from '../../components/ProtectedImage.tsx';

export interface AdminKycCustomerItem {
  customer: UserPublic;
  bookingCount: number;
  kycSummary: KycSummary;
  kycDocuments: KycDocument[];
  lastSubmissionDate: string | null;
  lastVerificationDate: string | null;
}

interface AdminKycTabProps {
  onRefresh: () => Promise<void>;
}

const FILTER_OPTIONS = ['All', 'Pending', 'Verified', 'Rejected', 'Not Uploaded'] as const;

export function AdminKycTab({ onRefresh }: AdminKycTabProps) {
  const [items, setItems] = useState<AdminKycCustomerItem[]>([]);
  const [logs, setLogs] = useState<KycAccessLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<(typeof FILTER_OPTIONS)[number]>('All');
  const [search, setSearch] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [reasonDrafts, setReasonDrafts] = useState<Record<string, string>>({});
  const [busyDocId, setBusyDocId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<KycDocument | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadKycQueue = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [queueRes, logsRes] = await Promise.all([
        apiFetch<{ kycCustomers: AdminKycCustomerItem[] }>('/api/admin/kyc/customers'),
        apiFetch<{ logs: KycAccessLog[] }>('/api/admin/kyc/logs'),
      ]);
      setItems(queueRes.kycCustomers);
      setLogs(logsRes.logs);
      setSelectedCustomerId((cur) => cur ?? queueRes.kycCustomers[0]?.customer.id ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load customer KYC queue.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadKycQueue();
  }, [loadKycQueue]);

  const filteredItems = items.filter((item) => {
    if (statusFilter !== 'All') {
      if (statusFilter === 'Pending') {
        if (
          item.kycSummary.overallStatus !== 'Submitted' &&
          item.kycSummary.overallStatus !== 'Under Review'
        ) {
          return false;
        }
      } else if (item.kycSummary.overallStatus !== statusFilter) {
        return false;
      }
    }
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      item.customer.fullName.toLowerCase().includes(q) ||
      item.customer.email.toLowerCase().includes(q) ||
      item.customer.id.toLowerCase().includes(q)
    );
  });

  const selectedItem =
    items.find((i) => i.customer.id === selectedCustomerId) ?? filteredItems[0] ?? null;

  const handleVerifyDocument = async (
    doc: KycDocument,
    status: 'Under Review' | 'Verified' | 'Rejected',
  ) => {
    setError(null);
    setSuccess(null);
    const reason = (reasonDrafts[doc.documentId] ?? '').trim();
    if (status === 'Rejected' && reason.length < 3) {
      setError(`Enter a rejection reason (minimum 3 characters) before rejecting ${KYC_DOC_META[doc.documentType]?.label ?? doc.documentType}.`);
      return;
    }

    setBusyDocId(doc.documentId);
    try {
      const res = await apiFetch<{ message: string }>(
        `/api/admin/kyc/documents/${doc.documentId}/verify`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            status,
            rejectionReason: status === 'Rejected' ? reason : undefined,
          }),
        },
      );
      setSuccess(res.message);
      await loadKycQueue();
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update document verification status.');
    } finally {
      setBusyDocId(null);
    }
  };

  const handleDeleteDocument = async () => {
    if (!deleteTarget) return;
    setError(null);
    setSuccess(null);
    setBusyDocId(deleteTarget.documentId);
    try {
      const res = await apiFetch<{ message: string }>(
        `/api/admin/kyc/documents/${deleteTarget.documentId}`,
        { method: 'DELETE' },
      );
      setSuccess(res.message);
      setDeleteTarget(null);
      await loadKycQueue();
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete KYC document.');
      setDeleteTarget(null);
    } finally {
      setBusyDocId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Customer KYC Verification</h2>
          <p className="text-xs text-slate-500">
            Verify submitted Aadhaar Card, Driving Licence, and optional identity documents before booking confirmation and vehicle handover.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-60">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, ID..."
              className="w-full h-9 pl-8 pr-3 text-xs bg-white border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {FILTER_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => setStatusFilter(opt)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                  statusFilter === opt
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 text-xs bg-red-50 border border-red-200 text-red-800 rounded-lg flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="p-3 text-xs bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{success}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Customer KYC Queue Table */}
        <div className="xl:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Customer</th>
                  <th className="py-2.5 px-2.5 font-semibold">Docs</th>
                  <th className="py-2.5 px-2.5 font-semibold">KYC Status</th>
                  <th className="py-2.5 px-2.5 font-semibold">Dates</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      Loading KYC submissions...
                    </td>
                  </tr>
                ) : filteredItems.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      No customers match the selected KYC filter.
                    </td>
                  </tr>
                ) : (
                  filteredItems.map((item) => {
                    const isSelected = selectedItem?.customer.id === item.customer.id;
                    return (
                      <tr
                        key={item.customer.id}
                        className={`hover:bg-slate-50 ${isSelected ? 'bg-blue-50/50' : ''}`}
                      >
                        <td className="py-2.5 px-3 max-w-[165px]">
                          <p className="font-semibold text-slate-900 truncate">{item.customer.fullName}</p>
                          <p className="text-[11px] text-slate-500 truncate">{item.customer.email}</p>
                        </td>
                        <td className="py-2.5 px-2.5 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {item.kycSummary.mandatoryVerifiedCount}/4
                          <div className="text-[10px] text-slate-500">
                            {item.kycSummary.mandatoryUploadedCount}/4 up
                          </div>
                        </td>
                        <td className="py-2.5 px-2.5">
                          <StatusBadge status={item.kycSummary.overallStatus} />
                        </td>
                        <td className="py-2.5 px-2.5 text-[11px] text-slate-600 whitespace-nowrap">
                          <p>
                            {item.lastSubmissionDate
                              ? new Date(item.lastSubmissionDate).toLocaleDateString('en-IN')
                              : '—'}
                          </p>
                          <p className="text-[10px] text-slate-400">
                            Ver:{' '}
                            {item.lastVerificationDate
                              ? new Date(item.lastVerificationDate).toLocaleDateString('en-IN')
                              : '—'}
                          </p>
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setSelectedCustomerId(item.customer.id)}
                            className="px-2.5 py-1 text-xs font-semibold text-blue-700 border border-blue-200 bg-blue-50 hover:bg-blue-100 rounded-md cursor-pointer"
                          >
                            Review
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Document Preview & Approval Inspector */}
        <div className="xl:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          {!selectedItem ? (
            <p className="text-xs text-slate-500 py-10 text-center">
              Select a customer from the table to inspect submitted Aadhaar, Driving Licence, and optional KYC documents.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-blue-700" aria-hidden="true" />
                    <h3 className="text-base font-bold text-slate-900">{selectedItem.customer.fullName}</h3>
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {selectedItem.customer.email} · {selectedItem.customer.phone}
                  </p>
                  <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                    Customer ID: {selectedItem.customer.id}
                    {selectedItem.kycSummary.maskedAadhaar
                      ? ` · Aadhaar: ${selectedItem.kycSummary.maskedAadhaar}`
                      : ''}
                  </p>
                </div>
                <StatusBadge status={selectedItem.kycSummary.overallStatus} />
              </div>

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 flex items-start gap-2">
                <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  <strong className="text-slate-800">DEMO VERIFICATION</strong> — Preliminary document review only (no live government API). Ensure clarity of name, photo, and licence validity; physical originals are verified again at hub handover.
                </span>
              </div>

              {selectedItem.kycDocuments.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">
                  This customer has not uploaded any KYC documents yet.
                </p>
              ) : (
                <div className="space-y-4 max-h-[680px] overflow-y-auto pr-1">
                  {[...selectedItem.kycDocuments]
                    .sort((a, b) => {
                      const order = ['AADHAAR_FRONT', 'AADHAAR_BACK', 'DL_FRONT', 'DL_BACK', 'PAN_CARD', 'PASSPORT', 'OTHER_GOV_ID'];
                      return order.indexOf(a.documentType) - order.indexOf(b.documentType);
                    })
                    .map((doc) => {
                    const meta = KYC_DOC_META[doc.documentType];
                    const fileUrl = `/api/files/kyc/${doc.documentId}?v=${encodeURIComponent(doc.uploadDate)}`;
                    const isImage = doc.mimeType.startsWith('image/');
                    const isBusy = busyDocId === doc.documentId;

                    return (
                      <article
                        key={doc.documentId}
                        className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/50"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <h4 className="text-sm font-bold text-slate-900">
                              {doc.documentLabel || meta?.label || doc.documentType}
                            </h4>
                            <p className="text-[11px] text-slate-500">
                              {doc.originalFilename} · Uploaded {new Date(doc.uploadDate).toLocaleString('en-IN')}
                              {doc.verificationDate
                                ? ` · Reviewed ${new Date(doc.verificationDate).toLocaleDateString('en-IN')}`
                                : ''}
                            </p>
                          </div>
                          <StatusBadge status={doc.verificationStatus} />
                        </div>

                        {/* Inline Document Preview */}
                        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
                          {isImage ? (
                            <ProtectedImage
                              src={fileUrl}
                              alt={`${meta?.label ?? doc.documentType} for ${selectedItem.customer.fullName}`}
                              className="w-full max-h-56 object-contain bg-slate-100"
                            />
                          ) : (
                            <object
                              data={fileUrl}
                              type="application/pdf"
                              aria-label={`${meta?.label ?? doc.documentType} PDF`}
                              className="w-full h-44 bg-slate-50"
                            >
                              <div className="h-44 flex flex-col items-center justify-center p-4 text-center text-slate-600">
                                <FileText className="w-8 h-8 text-blue-700 mb-1.5" aria-hidden="true" />
                                <p className="text-xs font-semibold text-slate-800">{doc.originalFilename}</p>
                                <p className="text-[11px] text-slate-500 mt-0.5">
                                  PDF Document ready — click &ldquo;Open Full View&rdquo; below to inspect in viewer.
                                </p>
                              </div>
                            </object>
                          )}
                          <div className="px-3 py-2 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-[11px]">
                            <span className="inline-flex items-center gap-1 text-slate-600">
                              <FileText className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                              {doc.mimeType}
                            </span>
                            <a
                              href={fileUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline"
                            >
                              <ExternalLink className="w-3 h-3" aria-hidden="true" />
                              Open Full View
                            </a>
                          </div>
                        </div>

                        {doc.rejectionReason && (
                          <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-2.5 py-1.5">
                            Current Rejection Reason: {doc.rejectionReason}
                          </p>
                        )}

                        <div className="space-y-2 pt-1">
                          <input
                            type="text"
                            aria-label={`Rejection reason for ${meta?.label ?? doc.documentType}`}
                            value={reasonDrafts[doc.documentId] ?? ''}
                            onChange={(e) =>
                              setReasonDrafts((prev) => ({
                                ...prev,
                                [doc.documentId]: e.target.value,
                              }))
                            }
                            placeholder="Rejection reason (required if rejecting, e.g., Blurry photo or expired licence)"
                            className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
                          />

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleVerifyDocument(doc, 'Verified')}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleVerifyDocument(doc, 'Under Review')}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-lg cursor-pointer disabled:opacity-50"
                            >
                              Mark Under Review
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleVerifyDocument(doc, 'Rejected')}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer disabled:opacity-50"
                            >
                              <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                              Reject
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setDeleteTarget(doc)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-red-50 hover:text-red-700 hover:border-red-200 rounded-lg cursor-pointer disabled:opacity-50 ml-auto"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              Delete Document
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Recent KYC Access & Audit Trail */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <History className="w-4 h-4 text-blue-700" aria-hidden="true" />
            Recent KYC Access &amp; Audit Trail
          </h3>
          <span className="text-[11px] text-slate-500">{logs.length} event{logs.length === 1 ? '' : 's'}</span>
        </div>
        {logs.length === 0 ? (
          <p className="py-6 px-4 text-center text-xs text-slate-500">
            No KYC document view, verification, or deletion events logged yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Action</th>
                  <th className="py-2.5 px-4 font-semibold">Document</th>
                  <th className="py-2.5 px-4 font-semibold">Customer</th>
                  <th className="py-2.5 px-4 font-semibold">Accessed By</th>
                  <th className="py-2.5 px-4 font-semibold">Details</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.slice(0, 20).map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">{log.action}</td>
                    <td className="py-2.5 px-4 text-slate-700">
                      {log.documentType
                        ? KYC_DOC_META[log.documentType as keyof typeof KYC_DOC_META]?.label ?? log.documentType
                        : log.documentId ?? '—'}
                    </td>
                    <td className="py-2.5 px-4 text-slate-800">{log.customerName ?? log.customerId}</td>
                    <td className="py-2.5 px-4 text-slate-700">
                      {log.actorName ?? log.actorId} <span className="text-slate-400">({log.actorRole})</span>
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 max-w-xs truncate">{log.details ?? '—'}</td>
                    <td className="py-2.5 px-4 text-right text-slate-500 whitespace-nowrap font-mono">
                      {new Date(log.createdAt).toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete KYC Document"
        description={
          deleteTarget
            ? `Permanently delete ${KYC_DOC_META[deleteTarget.documentType]?.label ?? deleteTarget.documentType} (${deleteTarget.originalFilename}) from private KYC storage? This action is recorded in the KYC audit log.`
            : ''
        }
        confirmLabel="Delete Document"
        variant="danger"
        loading={Boolean(busyDocId)}
        onConfirm={() => void handleDeleteDocument()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
