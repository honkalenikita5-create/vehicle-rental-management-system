import type { KycDocument, KycDocumentType, KycSummary, KycVerificationStatus } from './types.ts';

export const MAX_KYC_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

export const ALLOWED_KYC_MIME_TO_EXT: Record<string, 'jpg' | 'png' | 'pdf'> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'application/pdf': 'pdf',
};

export const MANDATORY_KYC_TYPES: readonly KycDocumentType[] = [
  'AADHAAR_FRONT',
  'AADHAAR_BACK',
  'DL_FRONT',
  'DL_BACK',
] as const;

export const OPTIONAL_KYC_TYPES: readonly KycDocumentType[] = [
  'PAN_CARD',
  'PASSPORT',
  'OTHER_GOV_ID',
] as const;

export const ALL_KYC_TYPES: readonly KycDocumentType[] = [
  ...MANDATORY_KYC_TYPES,
  ...OPTIONAL_KYC_TYPES,
] as const;

export const KYC_DOC_META: Record<
  KycDocumentType,
  {
    label: string;
    group: 'aadhaar' | 'dl' | 'optional';
    required: boolean;
    hint: string;
  }
> = {
  AADHAAR_FRONT: {
    label: 'Aadhaar Card (Front Side)',
    group: 'aadhaar',
    required: true,
    hint: 'Clear front photo or PDF showing name, photo, and masked/visible last 4 digits.',
  },
  AADHAAR_BACK: {
    label: 'Aadhaar Card (Back Side)',
    group: 'aadhaar',
    required: true,
    hint: 'Clear back photo or PDF showing residential address and QR code.',
  },
  DL_FRONT: {
    label: 'Driving Licence (Front Side)',
    group: 'dl',
    required: true,
    hint: 'Front side showing DL number, validity, and driver photograph.',
  },
  DL_BACK: {
    label: 'Driving Licence (Back Side)',
    group: 'dl',
    required: true,
    hint: 'Back side showing vehicle class endorsements and issuing authority details.',
  },
  PAN_CARD: {
    label: 'PAN Card',
    group: 'optional',
    required: false,
    hint: 'Optional secondary government ID proof.',
  },
  PASSPORT: {
    label: 'Passport',
    group: 'optional',
    required: false,
    hint: 'Optional passport identity page (useful for corporate or outstation rentals).',
  },
  OTHER_GOV_ID: {
    label: 'Other Government ID Proof',
    group: 'optional',
    required: false,
    hint: 'Voter ID or other government-issued photo identity card.',
  },
};

export function isValidKycDocumentType(value: string): value is KycDocumentType {
  return (ALL_KYC_TYPES as readonly string[]).includes(value);
}

/**
 * Normalizes and masks Aadhaar numbers so full 12-digit numbers are never stored or echoed.
 * Accepts last 4 digits ("4321") or a 12-digit string ("1234 5678 4321") and returns "XXXX-XXXX-4321".
 */
export function maskAadhaarNumber(input: string): { valid: boolean; masked: string | null; error?: string } {
  const trimmed = (input ?? '').trim();
  if (!trimmed) {
    return { valid: true, masked: null };
  }
  const digitsOnly = trimmed.replace(/[\s-]/g, '');
  if (/^\d{4}$/.test(digitsOnly)) {
    return { valid: true, masked: `XXXX-XXXX-${digitsOnly}` };
  }
  if (/^x{8}\d{4}$/i.test(digitsOnly)) {
    return { valid: true, masked: `XXXX-XXXX-${digitsOnly.slice(-4)}` };
  }
  if (/^\d{12}$/.test(digitsOnly)) {
    return { valid: true, masked: `XXXX-XXXX-${digitsOnly.slice(-4)}` };
  }
  return {
    valid: false,
    masked: null,
    error: 'Enter only the last 4 digits of your Aadhaar number (e.g., 4321).',
  };
}

/**
 * Validates file type, size, and binary magic header (JPEG, PNG, PDF).
 */
export function validateKycFileBytes(params: {
  mimeType: string;
  filename: string;
  bytes: Uint8Array;
}): { valid: boolean; normalizedMime?: 'image/jpeg' | 'image/png' | 'application/pdf'; ext?: 'jpg' | 'png' | 'pdf'; error?: string } {
  const mime = (params.mimeType ?? '').trim().toLowerCase();
  const extFromName = (params.filename ?? '').trim().toLowerCase().split('.').pop() ?? '';

  if (!ALLOWED_KYC_MIME_TO_EXT[mime] && !['jpg', 'jpeg', 'png', 'pdf'].includes(extFromName)) {
    return {
      valid: false,
      error: 'Unsupported file format. Upload JPG, JPEG, PNG, or PDF files only.',
    };
  }

  if (params.bytes.byteLength === 0) {
    return { valid: false, error: 'Uploaded file is empty.' };
  }
  if (params.bytes.byteLength > MAX_KYC_FILE_BYTES) {
    return { valid: false, error: 'File size exceeds the 5 MB limit.' };
  }

  const b = params.bytes;
  const isJpeg = b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  const isPng =
    b.length >= 8 &&
    b[0] === 0x89 &&
    b[1] === 0x50 &&
    b[2] === 0x4e &&
    b[3] === 0x47 &&
    b[4] === 0x0d &&
    b[5] === 0x0a &&
    b[6] === 0x1a &&
    b[7] === 0x0a;
  const isPdf =
    b.length >= 5 &&
    b[0] === 0x25 && // %
    b[1] === 0x50 && // P
    b[2] === 0x44 && // D
    b[3] === 0x46 && // F
    b[4] === 0x2d; // -

  if (isJpeg && (mime === 'image/jpeg' || mime === 'image/jpg' || ['jpg', 'jpeg'].includes(extFromName))) {
    return { valid: true, normalizedMime: 'image/jpeg', ext: 'jpg' };
  }
  if (isPng && (mime === 'image/png' || extFromName === 'png')) {
    return { valid: true, normalizedMime: 'image/png', ext: 'png' };
  }
  if (isPdf && (mime === 'application/pdf' || extFromName === 'pdf')) {
    return { valid: true, normalizedMime: 'application/pdf', ext: 'pdf' };
  }

  return {
    valid: false,
    error: 'Invalid or corrupted file contents. File must be a genuine JPG, JPEG, PNG, or PDF document.',
  };
}

export function computeKycSummary(docs: KycDocument[]): KycSummary {
  const byType = new Map<KycDocumentType, KycDocument>();
  for (const d of docs) {
    byType.set(d.documentType, d);
  }

  const mandatoryDocs = MANDATORY_KYC_TYPES.map((t) => byType.get(t)).filter(
    (d): d is KycDocument => Boolean(d),
  );
  const missingMandatoryTypes = MANDATORY_KYC_TYPES.filter((t) => !byType.has(t));
  const mandatoryUploadedCount = mandatoryDocs.length;
  const mandatoryVerifiedCount = mandatoryDocs.filter((d) => d.verificationStatus === 'Verified').length;

  const rejectedDocuments = docs
    .filter((d) => d.verificationStatus === 'Rejected')
    .map((d) => ({
      documentId: d.documentId,
      documentType: d.documentType,
      label: KYC_DOC_META[d.documentType]?.label ?? d.documentType,
      reason: d.rejectionReason || 'Document image was unclear or mismatched. Please re-upload.',
    }));

  const mandatoryRejected = rejectedDocuments.filter((r) =>
    (MANDATORY_KYC_TYPES as readonly string[]).includes(r.documentType),
  );

  const isKycApproved =
    missingMandatoryTypes.length === 0 && mandatoryVerifiedCount === MANDATORY_KYC_TYPES.length;

  let overallStatus: KycVerificationStatus;
  let statusMessage: string;

  if (isKycApproved) {
    overallStatus = 'Verified';
    statusMessage =
      'Aadhaar Card and Driving Licence verified. Eligible for booking confirmation and vehicle pickup approval.';
  } else if (mandatoryRejected.length > 0) {
    overallStatus = 'Rejected';
    statusMessage = `Document verification rejected (${mandatoryRejected
      .map((r) => `${r.label}: ${r.reason}`)
      .join('; ')}). Please upload corrected documents.`;
  } else if (mandatoryUploadedCount === 0) {
    overallStatus = 'Not Uploaded';
    statusMessage =
      'Upload Aadhaar Card (front & back) and Driving Licence (front & back) in My Documents / KYC Verification.';
  } else if (mandatoryDocs.some((d) => d.verificationStatus === 'Under Review')) {
    overallStatus = 'Under Review';
    statusMessage =
      'Your documents are under verification. Your booking will be confirmed after admin approval.';
  } else if (missingMandatoryTypes.length === 0) {
    overallStatus = 'Submitted';
    statusMessage =
      'Your documents are under verification. Your booking will be confirmed after admin approval.';
  } else {
    overallStatus = 'Submitted';
    statusMessage = `Uploaded ${mandatoryUploadedCount} of 4 mandatory sides. Complete remaining Aadhaar and Driving Licence uploads for admin approval.`;
  }

  const aadhaarFront = byType.get('AADHAAR_FRONT');
  const aadhaarBack = byType.get('AADHAAR_BACK');
  const maskedAadhaar = aadhaarFront?.maskedIdentifier ?? aadhaarBack?.maskedIdentifier ?? null;
  const consentDoc = docs.find((d) => d.consentAcceptedAt);

  return {
    overallStatus,
    isKycApproved,
    mandatoryUploadedCount,
    mandatoryVerifiedCount,
    missingMandatoryTypes,
    rejectedDocuments,
    statusMessage,
    maskedAadhaar,
    consentAcceptedAt: consentDoc?.consentAcceptedAt ?? null,
  };
}
