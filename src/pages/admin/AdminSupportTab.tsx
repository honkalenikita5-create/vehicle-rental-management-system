import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Mail, MessageSquare, Send } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import type { SupportInquiry, SupportInquiryStatus } from '../../shared/types.ts';
import { StatusBadge } from '../../components/StatusBadge.tsx';

export function AdminSupportTab() {
  const [inquiries, setInquiries] = useState<SupportInquiry[]>([]);
  const [statusFilter, setStatusFilter] = useState<'All' | SupportInquiryStatus>('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [replyStatus, setReplyStatus] = useState<SupportInquiryStatus>('In Progress');
  const [replyText, setReplyText] = useState('');
  const [saving, setSaving] = useState(false);

  const loadInquiries = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ inquiries: SupportInquiry[] }>('/api/admin/inquiries');
      setInquiries(res.inquiries);
      setSelectedId((cur) => cur ?? res.inquiries[0]?.id ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load support inquiries.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadInquiries();
  }, [loadInquiries]);

  const filtered = inquiries.filter((i) => statusFilter === 'All' || i.status === statusFilter);
  const selected = inquiries.find((i) => i.id === selectedId) ?? filtered[0] ?? null;

  useEffect(() => {
    if (selected) {
      setReplyStatus(selected.status === 'Open' ? 'Resolved' : selected.status);
      setReplyText(selected.adminResponse ?? '');
    }
  }, [selected?.id]);

  const handleUpdateInquiry = async (e: FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiFetch<{ inquiry: SupportInquiry }>(`/api/admin/inquiries/${selected.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: replyStatus,
          adminResponse: replyText.trim(),
        }),
      });
      setInquiries((prev) => prev.map((i) => (i.id === res.inquiry.id ? res.inquiry : i)));
      setSuccess(`Updated enquiry "${res.inquiry.subject}" to ${res.inquiry.status}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update support inquiry.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Support &amp; Enquiries Inbox</h2>
          <p className="text-xs text-slate-500">
            Review customer contact form submissions, respond with hub updates, and resolve tickets.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {(['All', 'Open', 'In Progress', 'Resolved'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                statusFilter === tab ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {error && <div className="p-3 text-xs bg-red-50 border border-red-200 text-red-800 rounded-lg">{error}</div>}
      {success && (
        <div className="p-3 text-xs bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{success}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden">
          {loading ? (
            <div className="p-8 text-center text-xs text-slate-500">Loading support enquiries...</div>
          ) : filtered.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">No support enquiries found in this view.</div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
              {filtered.map((inq) => {
                const isSelected = selected?.id === inq.id;
                return (
                  <button
                    key={inq.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(inq.id);
                      setReplyStatus(inq.status === 'Open' ? 'Resolved' : inq.status);
                      setReplyText(inq.adminResponse ?? '');
                      setSuccess(null);
                    }}
                    className={`w-full text-left p-4 hover:bg-slate-50 transition-colors cursor-pointer space-y-1.5 ${
                      isSelected ? 'bg-blue-50/60' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-900">{inq.subject}</p>
                      <StatusBadge status={inq.status} />
                    </div>
                    <p className="text-xs text-slate-600">
                      {inq.name} · {inq.email}
                      {inq.phone ? ` · ${inq.phone}` : ''}
                    </p>
                    <p className="text-xs text-slate-500 line-clamp-2">{inq.message}</p>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5">
          {!selected ? (
            <div className="py-10 text-center text-xs text-slate-500">
              <MessageSquare className="w-6 h-6 text-slate-400 mx-auto mb-2" aria-hidden="true" />
              Select a customer enquiry to view details and send a response.
            </div>
          ) : (
            <form onSubmit={handleUpdateInquiry} className="space-y-4">
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900">{selected.subject}</h3>
                  <p className="text-xs text-slate-600 mt-0.5 flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                    {selected.name} · {selected.email}
                    {selected.phone ? ` · ${selected.phone}` : ''}
                  </p>
                </div>
                <StatusBadge status={selected.status} />
              </div>

              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 leading-relaxed">
                {selected.message}
              </div>

              <div>
                <label htmlFor="support-status" className="block text-xs font-semibold text-slate-700 mb-1">
                  Ticket Status
                </label>
                <select
                  id="support-status"
                  value={replyStatus}
                  onChange={(e) => setReplyStatus(e.target.value as SupportInquiryStatus)}
                  className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Open">Open</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Resolved">Resolved</option>
                </select>
              </div>

              <div>
                <label htmlFor="support-reply" className="block text-xs font-semibold text-slate-700 mb-1">
                  Hub Team Response
                </label>
                <textarea
                  id="support-reply"
                  rows={4}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Write an informative reply for the customer..."
                  className="w-full p-3 text-xs border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer disabled:opacity-60"
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  {saving ? 'Saving Reply...' : 'Save Status & Reply'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
