import test from 'node:test';
import assert from 'node:assert/strict';
import { computeKycSummary, maskAadhaarNumber, validateKycFileBytes } from './kyc.ts';
import type { KycDocument, KycDocumentType } from './types.ts';

function makeDoc(
  type: KycDocumentType,
  status: KycDocument['verificationStatus'],
  rejectionReason: string | null = null,
  maskedIdentifier: string | null = null,
): KycDocument {
  return {
    documentId: `doc-${type}`,
    customerId: 'usr-1',
    documentType: type,
    documentLabel: null,
    maskedIdentifier,
    originalFilename: `${type.toLowerCase()}.png`,
    mimeType: 'image/png',
    fileSizeBytes: 1024,
    uploadDate: '2026-11-21T00:00:00.000Z',
    verificationStatus: status,
    verifiedBy: status === 'Verified' || status === 'Rejected' ? 'adm-1' : null,
    verificationDate: status === 'Verified' || status === 'Rejected' ? '2026-11-21T01:00:00.000Z' : null,
    rejectionReason,
    consentAccepted: true,
    consentAcceptedAt: '2026-11-21T00:00:00.000Z',
  };
}

test('maskAadhaarNumber masks 12-digit inputs and preserves last 4 digits only', () => {
  assert.deepEqual(maskAadhaarNumber('4321'), { valid: true, masked: 'XXXX-XXXX-4321' });
  assert.deepEqual(maskAadhaarNumber('1234 5678 9012'), { valid: true, masked: 'XXXX-XXXX-9012' });
  assert.deepEqual(maskAadhaarNumber(''), { valid: true, masked: null });
  assert.equal(maskAadhaarNumber('12ab').valid, false);
});

test('validateKycFileBytes accepts genuine JPEG, PNG, PDF and rejects spoofed/invalid files', () => {
  const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
  const jpgHeader = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
  const pdfHeader = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]);
  const exeBytes = new Uint8Array([0x4d, 0x5a, 0x90, 0x00]); // MZ executable disguised as PNG

  assert.equal(
    validateKycFileBytes({ mimeType: 'image/png', filename: 'front.png', bytes: pngHeader }).valid,
    true,
  );
  assert.equal(
    validateKycFileBytes({ mimeType: 'image/jpeg', filename: 'back.jpg', bytes: jpgHeader }).valid,
    true,
  );
  assert.equal(
    validateKycFileBytes({ mimeType: 'application/pdf', filename: 'dl.pdf', bytes: pdfHeader }).valid,
    true,
  );
  assert.equal(
    validateKycFileBytes({ mimeType: 'image/png', filename: 'fake.png', bytes: exeBytes }).valid,
    false,
  );
  assert.equal(
    validateKycFileBytes({ mimeType: 'text/plain', filename: 'notes.txt', bytes: exeBytes }).valid,
    false,
  );
});

test('computeKycSummary enforces all 4 mandatory sides and computes statuses accurately', () => {
  const empty = computeKycSummary([]);
  assert.equal(empty.overallStatus, 'Not Uploaded');
  assert.equal(empty.isKycApproved, false);

  const submitted = computeKycSummary([
    makeDoc('AADHAAR_FRONT', 'Submitted', null, 'XXXX-XXXX-4321'),
    makeDoc('AADHAAR_BACK', 'Submitted'),
    makeDoc('DL_FRONT', 'Submitted'),
    makeDoc('DL_BACK', 'Submitted'),
  ]);
  assert.equal(submitted.overallStatus, 'Submitted');
  assert.equal(submitted.isKycApproved, false);
  assert.equal(submitted.maskedAadhaar, 'XXXX-XXXX-4321');
  assert.equal(
    submitted.statusMessage,
    'Your documents are under verification. Your booking will be confirmed after admin approval.',
  );

  const rejected = computeKycSummary([
    makeDoc('AADHAAR_FRONT', 'Verified'),
    makeDoc('AADHAAR_BACK', 'Rejected', 'Back address blurry'),
    makeDoc('DL_FRONT', 'Verified'),
    makeDoc('DL_BACK', 'Verified'),
  ]);
  assert.equal(rejected.overallStatus, 'Rejected');
  assert.equal(rejected.isKycApproved, false);
  assert.equal(rejected.rejectedDocuments[0]?.reason, 'Back address blurry');

  const approved = computeKycSummary([
    makeDoc('AADHAAR_FRONT', 'Verified'),
    makeDoc('AADHAAR_BACK', 'Verified'),
    makeDoc('DL_FRONT', 'Verified'),
    makeDoc('DL_BACK', 'Verified'),
  ]);
  assert.equal(approved.overallStatus, 'Verified');
  assert.equal(approved.isKycApproved, true);
  assert.equal(approved.mandatoryVerifiedCount, 4);
});
