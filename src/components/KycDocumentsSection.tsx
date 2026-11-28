import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Eye,
  FileText,
  Lock,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  apiFetch,
  authXhrPost,
  fetchProtectedBlobUrl,
  readFileAsBase64,
} from '../lib/api.ts';
import {
  KYC_DOC_META,
  MAX_KYC_FILE_BYTES,
  OPTIONAL_KYC_TYPES,
  maskAadhaarNumber,
} from '../shared/kyc.ts';
import type { KycDocument, KycDocumentType, KycSummary } from '../shared/types.ts';
import { StatusBadge } from './StatusBadge.tsx';
import { CameraCaptureModal } from './CameraCaptureModal.tsx';
import { ProtectedImage } from './ProtectedImage.tsx';

interface KycResponse {
  documents: KycDocument[];
  summary: KycSummary;
}

interface SlotLocalState {
  progress: number | null;
  uploading: boolean;
  localPreviewUrl: string | null;
  localMime: string | null;
  localName: string | null;
  error: string | null;
}

const EMPTY_SLOT: SlotLocalState = {
  progress: null,
  uploading: false,
  localPreviewUrl: null,
  localMime: null,
  localName: null,
  error: null,
};

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function uploadWithProgress(
  url: string,
  payload: Record<string, unknown>,
  onProgress: (pct: number) => void,
): Promise<KycResponse & { message?: string }> {
  return authXhrPost<KycResponse & { message?: string }>(url, payload, onProgress);
}

function isClientFileValid(file: File): { valid: boolean; mime: string; error?: string } {
  const nameLower = file.name.toLowerCase();
  const ext = nameLower.split('.').pop() ?? '';
  const mime = (file.type || '').toLowerCase();

  const allowedMime = ['image/jpeg', 'image/jpg', 'image/png', 'application/pdf'].includes(mime);
  const allowedExt = ['jpg', 'jpeg', 'png', 'pdf'].includes(ext);

  if (!allowedMime && !allowedExt) {
    return {
      valid: false,
      mime,
      error: 'Unsupported format. Please upload a JPG, JPEG, PNG, or PDF file.',
    };
  }
  if (file.size <= 0) {
    return { valid: false, mime, error: 'The selected file is empty.' };
  }
  if (file.size > MAX_KYC_FILE_BYTES) {
    return { valid: false, mime, error: 'File size exceeds the 5 MB limit.' };
  }

  let normalizedMime = mime;
  if (!allowedMime) {
    normalizedMime = ext === 'pdf' ? 'application/pdf' : ext === 'png' ? 'image/png' : 'image/jpeg';
  }
  return { valid: true, mime: normalizedMime };
}

interface SlotCardProps {
  docType: KycDocumentType;
  doc: KycDocument | undefined;
  state: SlotLocalState;
  customLabel?: string;
  onCustomLabelChange?: (val: string) => void;
  onSelectFile: (docType: KycDocumentType, file: File) => void;
  onOpenCamera: (docType: KycDocumentType) => void;
  onRemoveDoc: (doc: KycDocument) => void;
  onOpenPreview: (title: string, url: string, mimeType: string) => void;
}

function KycSlotCard({
  docType,
  doc,
  state,
  customLabel,
  onCustomLabelChange,
  onSelectFile,
  onOpenCamera,
  onRemoveDoc,
  onOpenPreview,
}: SlotCardProps) {
  const meta = KYC_DOC_META[docType];
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const previewUrl =
    state.localPreviewUrl ?? (doc ? `/api/files/kyc/${doc.documentId}?v=${encodeURIComponent(doc.uploadDate)}` : null);
  const previewMime = state.localMime ?? doc?.mimeType ?? '';
  const displayStatus = doc?.verificationStatus ?? 'Not Uploaded';

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onSelectFile(docType, file);
    }
  };

  return (
    <div
      className={`rounded-lg border p-4 space-y-3 transition-colors ${
        displayStatus === 'Rejected'
          ? 'bg-red-50/40 border-red-200'
          : displayStatus === 'Verified'
            ? 'bg-emerald-50/30 border-emerald-200'
            : 'bg-slate-50/70 border-slate-200'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h4 className="text-sm font-semibold text-slate-900">{meta.label}</h4>
            <span className="text-[11px] font-medium text-slate-500">
              {meta.required ? 'Mandatory' : 'Optional'}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">{meta.hint}</p>
        </div>
        <StatusBadge status={displayStatus} />
      </div>

      {docType === 'OTHER_GOV_ID' && onCustomLabelChange && (
        <div>
          <label htmlFor="kyc-other-label" className="block text-[11px] font-semibold text-slate-700 mb-1">
            Document Title (e.g., Voter ID, Govt Employee ID)
          </label>
          <input
            id="kyc-other-label"
            type="text"
            value={customLabel ?? ''}
            onChange={(e) => onCustomLabelChange(e.target.value)}
            placeholder="Voter ID Card"
            className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
          />
        </div>
      )}

      {doc?.verificationStatus === 'Rejected' && doc.rejectionReason && (
        <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold">Rejected by Admin: {doc.rejectionReason}</p>
            <p className="text-[11px] text-red-700 mt-0.5">
              Upload a clearer corrected copy below and click Save &amp; Submit for Verification.
            </p>
          </div>
        </div>
      )}

      {/* Drag and drop zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={`rounded-lg border border-dashed p-3.5 transition-colors ${
          dragging ? 'border-blue-600 bg-blue-50/70' : 'border-slate-300 bg-white'
        }`}
      >
        <input
          ref={inputRef}
          id={`kyc-file-${docType}`}
          type="file"
          accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) onSelectFile(docType, file);
          }}
        />

        {previewUrl && !state.error ? (
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <button
              type="button"
              onClick={() => onOpenPreview(meta.label, previewUrl, previewMime)}
              className="w-full sm:w-28 h-20 rounded-lg border border-slate-200 bg-slate-100 overflow-hidden shrink-0 flex items-center justify-center cursor-pointer hover:border-blue-600"
              aria-label={`Preview ${meta.label}`}
            >
              {previewMime.startsWith('image/') ? (
                <ProtectedImage
                  src={previewUrl}
                  alt={meta.label}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="flex flex-col items-center justify-center text-slate-600 p-2">
                  <FileText className="w-6 h-6 text-blue-700" aria-hidden="true" />
                  <span className="text-[10px] font-semibold mt-1">PDF Document</span>
                </div>
              )}
            </button>

            <div className="flex-1 min-w-0 space-y-1.5">
              <p className="text-xs font-semibold text-slate-900 truncate">
                {doc?.originalFilename ?? state.localName ?? 'Selected document'}
              </p>
              <p className="text-[11px] text-slate-500">
                {doc
                  ? `${formatFileSize(doc.fileSizeBytes)} · Uploaded ${new Date(doc.uploadDate).toLocaleDateString('en-IN')}`
                  : 'Preview ready'}
                {doc?.maskedIdentifier ? ` · ID ${doc.maskedIdentifier}` : ''}
              </p>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenPreview(meta.label, previewUrl, previewMime)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  Preview
                </button>
                <button
                  type="button"
                  disabled={state.uploading}
                  onClick={() => inputRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className="w-3 h-3" aria-hidden="true" />
                  Replace
                </button>
                <button
                  type="button"
                  disabled={state.uploading}
                  onClick={() => onOpenCamera(docType)}
                  aria-label={`Use camera to retake ${meta.label}`}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md cursor-pointer disabled:opacity-50"
                >
                  <Camera className="w-3 h-3" aria-hidden="true" />
                  Camera
                </button>
                {doc && (
                  <button
                    type="button"
                    disabled={state.uploading}
                    onClick={() => onRemoveDoc(doc)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-md cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3 h-3" aria-hidden="true" />
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-start gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-100 flex items-center justify-center shrink-0">
                <Upload className="w-4 h-4 text-blue-700" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-800 leading-snug">
                  Drag &amp; drop file, capture with camera, or browse
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">JPG, JPEG, PNG, or PDF · Max 5 MB</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={state.uploading}
                onClick={() => onOpenCamera(docType)}
                aria-label={`Use camera for ${meta.label}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg cursor-pointer disabled:opacity-50"
              >
                <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                Use Camera
              </button>
              <button
                type="button"
                disabled={state.uploading}
                onClick={() => inputRef.current?.click()}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer disabled:opacity-50"
              >
                Browse Files
              </button>
            </div>
          </div>
        )}

        {(state.uploading || (state.progress !== null && state.progress > 0 && state.progress < 100)) && (
          <div className="mt-3 space-y-1">
            <div className="flex justify-between text-[11px] font-medium text-blue-800">
              <span>Uploading securely...</span>
              <span className="font-mono tabular-nums">{state.progress ?? 15}%</span>
            </div>
            <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
              <div
                className="h-full bg-blue-700 transition-all duration-150"
                style={{ width: `${Math.max(10, state.progress ?? 15)}%` }}
              />
            </div>
          </div>
        )}

        {state.error && (
          <p className="mt-2.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md px-2.5 py-1.5">
            {state.error}
          </p>
        )}
      </div>
    </div>
  );
}

export function KycDocumentsSection() {
  const [documents, setDocuments] = useState<KycDocument[]>([]);
  const [summary, setSummary] = useState<KycSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const [consentAccepted, setConsentAccepted] = useState(false);
  const [aadhaarLast4, setAadhaarLast4] = useState('');
  const [otherLabel, setOtherLabel] = useState('Voter ID Card');
  const [showOptional, setShowOptional] = useState(false);

  const [slotStates, setSlotStates] = useState<Partial<Record<KycDocumentType, SlotLocalState>>>({});
  const [globalMsg, setGlobalMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [previewModal, setPreviewModal] = useState<{
    title: string;
    url: string;
    mimeType: string;
    ownsBlobUrl?: boolean;
  } | null>(null);
  const [cameraDocType, setCameraDocType] = useState<KycDocumentType | null>(null);

  const openDocumentPreview = useCallback(async (title: string, url: string, mimeType: string) => {
    if (url.startsWith('blob:') || url.startsWith('data:')) {
      setPreviewModal({ title, url, mimeType, ownsBlobUrl: false });
      return;
    }
    try {
      const { blobUrl } = await fetchProtectedBlobUrl(url);
      setPreviewModal({ title, url: blobUrl, mimeType, ownsBlobUrl: true });
    } catch {
      setPreviewModal({ title, url, mimeType, ownsBlobUrl: false });
    }
  }, []);

  const closeDocumentPreview = useCallback(() => {
    setPreviewModal((prev) => {
      if (prev?.ownsBlobUrl && prev.url.startsWith('blob:')) {
        URL.revokeObjectURL(prev.url);
      }
      return null;
    });
  }, []);

  const loadKyc = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<KycResponse>('/api/customer/kyc');
      setDocuments(res.documents);
      setSummary(res.summary);
      if (res.summary.consentAcceptedAt) {
        setConsentAccepted(true);
      }
      if (res.summary.maskedAadhaar) {
        const last4 = res.summary.maskedAadhaar.slice(-4);
        if (/^\d{4}$/.test(last4)) setAadhaarLast4(last4);
      }
      if (res.documents.some((d) => (OPTIONAL_KYC_TYPES as readonly string[]).includes(d.documentType))) {
        setShowOptional(true);
      }
    } catch (err) {
      setGlobalMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to load KYC verification records.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadKyc();
  }, [loadKyc]);

  const docByType = new Map<KycDocumentType, KycDocument>();
  for (const d of documents) {
    docByType.set(d.documentType, d);
  }

  const updateSlot = (docType: KycDocumentType, patch: Partial<SlotLocalState>) => {
    setSlotStates((prev) => ({
      ...prev,
      [docType]: { ...(prev[docType] ?? EMPTY_SLOT), ...patch },
    }));
  };

  const handleSelectFile = async (docType: KycDocumentType, file: File) => {
    setGlobalMsg(null);
    updateSlot(docType, { error: null });

    const check = isClientFileValid(file);
    if (!check.valid) {
      updateSlot(docType, { error: check.error ?? 'Invalid file.' });
      return;
    }

    if (!consentAccepted) {
      updateSlot(docType, {
        error: 'Please check the customer consent box above before uploading identity documents.',
      });
      return;
    }

    if (docType === 'AADHAAR_FRONT' || docType === 'AADHAAR_BACK') {
      const maskCheck = maskAadhaarNumber(aadhaarLast4);
      if (!maskCheck.valid) {
        updateSlot(docType, { error: maskCheck.error ?? 'Invalid Aadhaar digits.' });
        return;
      }
    }

    const blobUrl = URL.createObjectURL(file);
    updateSlot(docType, {
      uploading: true,
      progress: 12,
      localPreviewUrl: blobUrl,
      localMime: check.mime,
      localName: file.name,
      error: null,
    });

    try {
      const fileBase64 = await readFileAsBase64(file);
      const res = await uploadWithProgress(
        '/api/customer/kyc/upload',
        {
          documentType: docType,
          documentLabel: docType === 'OTHER_GOV_ID' ? otherLabel : undefined,
          maskedAadhaarLast4: aadhaarLast4,
          fileName: file.name,
          mimeType: check.mime,
          fileBase64,
          consentAccepted,
        },
        (pct) => updateSlot(docType, { progress: pct }),
      );

      setDocuments(res.documents);
      setSummary(res.summary);
      updateSlot(docType, {
        uploading: false,
        progress: null,
        localPreviewUrl: null,
        localMime: null,
        localName: null,
        error: null,
      });
      setGlobalMsg({
        type: 'success',
        text: res.message ?? `${KYC_DOC_META[docType].label} uploaded. Click "Save & Submit for Verification" when ready.`,
      });
    } catch (err) {
      URL.revokeObjectURL(blobUrl);
      updateSlot(docType, {
        uploading: false,
        progress: null,
        localPreviewUrl: null,
        localMime: null,
        localName: null,
        error: err instanceof Error ? err.message : 'Document upload failed.',
      });
    }
  };

  const handleOpenCamera = (docType: KycDocumentType) => {
    setGlobalMsg(null);
    updateSlot(docType, { error: null });
    if (!consentAccepted) {
      updateSlot(docType, {
        error: 'Please check the customer consent box above before capturing identity documents.',
      });
      return;
    }
    if (docType === 'AADHAAR_FRONT' || docType === 'AADHAAR_BACK') {
      const maskCheck = maskAadhaarNumber(aadhaarLast4);
      if (!maskCheck.valid) {
        updateSlot(docType, { error: maskCheck.error ?? 'Invalid Aadhaar digits.' });
        return;
      }
    }
    setCameraDocType(docType);
  };

  const handleRemoveDoc = async (doc: KycDocument) => {
    setGlobalMsg(null);
    updateSlot(doc.documentType, { uploading: true, error: null });
    try {
      const res = await apiFetch<KycResponse & { message: string }>(
        `/api/customer/kyc/documents/${doc.documentId}`,
        { method: 'DELETE' },
      );
      setDocuments(res.documents);
      setSummary(res.summary);
      updateSlot(doc.documentType, EMPTY_SLOT);
      setGlobalMsg({ type: 'success', text: res.message });
    } catch (err) {
      updateSlot(doc.documentType, {
        uploading: false,
        error: err instanceof Error ? err.message : 'Unable to remove document.',
      });
    }
  };

  const handleSubmitAllForVerification = async () => {
    setGlobalMsg(null);
    if (!consentAccepted) {
      setGlobalMsg({
        type: 'error',
        text: 'Please accept the KYC identity verification consent checkbox before submitting.',
      });
      return;
    }
    if (aadhaarLast4.trim()) {
      const maskCheck = maskAadhaarNumber(aadhaarLast4);
      if (!maskCheck.valid) {
        setGlobalMsg({ type: 'error', text: maskCheck.error ?? 'Enter only the last 4 digits of Aadhaar.' });
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<KycResponse & { message: string }>('/api/customer/kyc/submit', {
        method: 'POST',
        body: JSON.stringify({
          consentAccepted,
          maskedAadhaarLast4: aadhaarLast4,
        }),
      });
      setDocuments(res.documents);
      setSummary(res.summary);
      setGlobalMsg({ type: 'success', text: res.message });
    } catch (err) {
      setGlobalMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not submit KYC documents.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section id="kyc" className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-blue-700" aria-hidden="true" />
            <h2 className="text-lg font-bold text-slate-900">My Documents / KYC Verification</h2>
            <span className="px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide bg-amber-100 text-amber-900 border border-amber-300 rounded">
              DEMO VERIFICATION
            </span>
          </div>
          <p className="text-xs text-slate-600">
            Upload your Aadhaar Card (front &amp; back) and Driving Licence (front &amp; back) so administrators can approve your bookings and vehicle pickup.
          </p>
        </div>

        <div className="flex flex-col sm:items-end gap-1">
          <StatusBadge status={summary?.overallStatus ?? 'Not Uploaded'} />
          <p className="text-[11px] font-medium text-slate-500 tabular-nums">
            {summary?.mandatoryUploadedCount ?? 0}/4 mandatory sides uploaded ·{' '}
            {summary?.mandatoryVerifiedCount ?? 0}/4 verified
          </p>
        </div>
      </div>

      {/* Privacy & Compliance Notice */}
      <div className="p-3.5 rounded-lg bg-blue-50/70 border border-blue-200 text-xs text-slate-700 space-y-2">
        <div className="flex items-start gap-2">
          <Lock className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
          <p className="leading-relaxed">
            <strong className="text-slate-900">Private Encrypted Storage &amp; Verification Notice:</strong> Uploaded files are saved outside public web folders and accessible strictly to you and authorized PRUVO administrators. Document uploads support preliminary admin review only (not UIDAI e-KYC/biometric authentication); original documents must still be presented at hub pickup.
          </p>
        </div>

        <label className="flex items-start gap-2.5 pt-1 cursor-pointer select-none">
          <input
            id="kyc-consent-checkbox"
            type="checkbox"
            checked={consentAccepted}
            onChange={(e) => setConsentAccepted(e.target.checked)}
            className="mt-0.5 accent-blue-700"
          />
          <span className="text-xs font-medium text-slate-900">
            I consent to PRUVO collecting and privately storing my identity and driving licence documents solely for rental eligibility and KYC verification.
          </span>
        </label>
      </div>

      {loading ? (
        <div className="h-36 bg-slate-100 rounded-lg animate-pulse" />
      ) : (
        <div className="space-y-6">
          {/* Card 1: Aadhaar Card */}
          <div className="border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">1. Aadhaar Card (Mandatory)</h3>
                <p className="text-xs text-slate-500">
                  Only masked Aadhaar digits (<span className="font-mono">XXXX-XXXX-1234</span>) are saved. Full 12-digit numbers and OTPs are never stored.
                </p>
              </div>
              <div className="w-full sm:w-56">
                <label htmlFor="kyc-aadhaar-last4" className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Aadhaar Last 4 Digits (Optional Mask)
                </label>
                <div className="flex items-center h-9 rounded-lg border border-slate-300 bg-white px-2.5 gap-1">
                  <span className="text-xs font-mono text-slate-400 select-none">XXXX-XXXX-</span>
                  <input
                    id="kyc-aadhaar-last4"
                    type="text"
                    inputMode="numeric"
                    maxLength={14}
                    value={aadhaarLast4}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '');
                      setAadhaarLast4(digits.length > 4 ? digits.slice(-4) : digits);
                    }}
                    placeholder="1234"
                    className="w-full text-xs font-mono text-slate-900 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <KycSlotCard
                docType="AADHAAR_FRONT"
                doc={docByType.get('AADHAAR_FRONT')}
                state={slotStates.AADHAAR_FRONT ?? EMPTY_SLOT}
                onSelectFile={handleSelectFile}
                onOpenCamera={handleOpenCamera}
                onRemoveDoc={handleRemoveDoc}
                onOpenPreview={(title, url, mimeType) => {
                  void openDocumentPreview(title, url, mimeType);
                }}
              />
              <KycSlotCard
                docType="AADHAAR_BACK"
                doc={docByType.get('AADHAAR_BACK')}
                state={slotStates.AADHAAR_BACK ?? EMPTY_SLOT}
                onSelectFile={handleSelectFile}
                onOpenCamera={handleOpenCamera}
                onRemoveDoc={handleRemoveDoc}
                onOpenPreview={(title, url, mimeType) => {
                  void openDocumentPreview(title, url, mimeType);
                }}
              />
            </div>
          </div>

          {/* Card 2: Driving Licence */}
          <div className="border border-slate-200 rounded-xl p-5 space-y-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">2. Driving Licence (Mandatory)</h3>
              <p className="text-xs text-slate-500">
                Upload or capture with your camera clear front and back photos of your valid Indian or International Driving Licence.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <KycSlotCard
                docType="DL_FRONT"
                doc={docByType.get('DL_FRONT')}
                state={slotStates.DL_FRONT ?? EMPTY_SLOT}
                onSelectFile={handleSelectFile}
                onOpenCamera={handleOpenCamera}
                onRemoveDoc={handleRemoveDoc}
                onOpenPreview={(title, url, mimeType) => {
                  void openDocumentPreview(title, url, mimeType);
                }}
              />
              <KycSlotCard
                docType="DL_BACK"
                doc={docByType.get('DL_BACK')}
                state={slotStates.DL_BACK ?? EMPTY_SLOT}
                onSelectFile={handleSelectFile}
                onOpenCamera={handleOpenCamera}
                onRemoveDoc={handleRemoveDoc}
                onOpenPreview={(title, url, mimeType) => {
                  void openDocumentPreview(title, url, mimeType);
                }}
              />
            </div>
          </div>

          {/* Card 3: Additional Optional Documents */}
          <div className="border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">3. Additional Optional Identity Proofs</h3>
                <p className="text-xs text-slate-500">
                  Optionally attach PAN Card, Passport, or another government-approved photo ID proof.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowOptional((v) => !v)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                {showOptional ? 'Hide Optional Uploads' : 'Add Optional Documents'}
              </button>
            </div>

            {showOptional && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {OPTIONAL_KYC_TYPES.map((optType) => (
                  <KycSlotCard
                    key={optType}
                    docType={optType}
                    doc={docByType.get(optType)}
                    state={slotStates[optType] ?? EMPTY_SLOT}
                    customLabel={optType === 'OTHER_GOV_ID' ? otherLabel : undefined}
                    onCustomLabelChange={optType === 'OTHER_GOV_ID' ? setOtherLabel : undefined}
                    onSelectFile={handleSelectFile}
                    onOpenCamera={handleOpenCamera}
                    onRemoveDoc={handleRemoveDoc}
                    onOpenPreview={(title, url, mimeType) => {
                      void openDocumentPreview(title, url, mimeType);
                    }}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {globalMsg && (
        <div
          className={`p-3.5 text-xs rounded-lg border flex items-start gap-2 ${
            globalMsg.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {globalMsg.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
          ) : (
            <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
          )}
          <span>{globalMsg.text}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-100">
        <p className="text-xs text-slate-600">
          {summary?.statusMessage ?? 'Upload all 4 mandatory sides and submit for admin approval.'}
        </p>

        <button
          type="button"
          disabled={submitting || loading}
          onClick={handleSubmitAllForVerification}
          className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer disabled:opacity-60"
        >
          {submitting ? 'Submitting for Verification...' : 'Save & Submit for Verification'}
        </button>
      </div>

      {/* Document Preview Modal */}
      {previewModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${previewModal.title}`}
        >
          <div className="w-full max-w-3xl bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">{previewModal.title}</h3>
              <button
                type="button"
                onClick={closeDocumentPreview}
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
                aria-label="Close document preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-slate-100 max-h-[75vh] overflow-auto flex items-center justify-center">
              {previewModal.mimeType.startsWith('image/') ? (
                <img
                  src={previewModal.url}
                  alt={previewModal.title}
                  className="max-w-full max-h-[68vh] rounded-lg border border-slate-200 bg-white object-contain"
                />
              ) : (
                <iframe
                  src={previewModal.url}
                  title={previewModal.title}
                  className="w-full h-[68vh] rounded-lg border border-slate-200 bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}
      {/* Camera Capture Modal for KYC Slots */}
      <CameraCaptureModal
        open={Boolean(cameraDocType)}
        title={cameraDocType ? `Capture ${KYC_DOC_META[cameraDocType].label}` : 'Capture Document Photo'}
        subtitle={cameraDocType ? KYC_DOC_META[cameraDocType].hint : undefined}
        filePrefix={cameraDocType ? cameraDocType.toLowerCase() : 'kyc-document'}
        onClose={() => setCameraDocType(null)}
        onConfirm={(result) => {
          const target = cameraDocType;
          setCameraDocType(null);
          if (target) {
            void handleSelectFile(target, result.file);
          }
        }}
      />
    </section>
  );
}
