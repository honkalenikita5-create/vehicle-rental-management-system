import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import {
  INSPECTION_UPLOADS_DIR,
  KYC_UPLOADS_DIR,
  LICENCE_UPLOADS_DIR,
  attachSupportedLocations,
  consumeOneReferralReward,
  db,
  getAvailableReferralRewardsCount,
  getCustomerKycData,
  getCustomerReferralsData,
  mapBookingRow,
  mapExtensionRequestRow,
  mapKycDocumentRow,
  mapLicenceRow,
  mapLocationRow,
  mapNotificationRow,
  mapPaymentRow,
  mapPickupRow,
  mapRefundRow,
  mapReturnRow,
  mapSavedRecommendationRow,
  mapSupportInquiryRow,
  mapUserRow,
  mapVehicleReviewRow,
  mapVehicleRow,
  recordKycAccessLog,
  restoreRedeemedReferralIfAny,
  runTransaction,
} from '../db.ts';
import { hashPassword, requireAuth, verifyPassword, type AuthenticatedRequest } from '../auth.ts';
import {
  calculateRentalBreakdown,
  normalizeIndianPhone,
  validateBookingDates,
  validateEmail,
  validateIndianPhone,
  validatePasswordStrength,
  validatePickupLocationSelection,
} from '../../src/shared/validation.ts';
import {
  KYC_DOC_META,
  isValidKycDocumentType,
  maskAadhaarNumber,
  validateKycFileBytes,
} from '../../src/shared/kyc.ts';
import { calculateReferralDiscount } from '../../src/shared/referrals.ts';
import { computeLoyaltySummary } from '../../src/shared/loyalty.ts';
import { summarizeVehicleReviews, validateReviewInput } from '../../src/shared/reviews.ts';
import type { Payment, PaymentMethod } from '../../src/shared/types.ts';

export const customerRouter = Router();

const ALLOWED_LICENCE_MIMES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

function enrichBooking(bookingRow: Record<string, unknown>) {
  const booking = mapBookingRow(bookingRow);
  const payRow = db
    .prepare('SELECT * FROM payments WHERE booking_id = ? ORDER BY created_at DESC LIMIT 1')
    .get(booking.id) as Record<string, unknown> | undefined;
  const pickupRow = db
    .prepare('SELECT * FROM pickup_records WHERE booking_id = ?')
    .get(booking.id) as Record<string, unknown> | undefined;
  const returnRow = db
    .prepare('SELECT * FROM return_records WHERE booking_id = ?')
    .get(booking.id) as Record<string, unknown> | undefined;
  const extRows = db
    .prepare(
      `SELECT r.*, b.booking_code, v.name AS vehicle_name
       FROM rental_extension_requests r
       JOIN bookings b ON r.booking_id = b.id
       JOIN vehicles v ON b.vehicle_id = v.id
       WHERE r.booking_id = ?
       ORDER BY r.created_at DESC`,
    )
    .all(booking.id) as Array<Record<string, unknown>>;

  booking.payment = payRow ? mapPaymentRow(payRow) : null;
  booking.pickupRecord = pickupRow ? mapPickupRow(pickupRow) : null;
  booking.returnRecord = returnRow ? mapReturnRow(returnRow) : null;
  booking.customerKycSummary = getCustomerKycData(booking.customerId).summary;
  booking.extensionRequests = extRows.map(mapExtensionRequestRow);
  return booking;
}

const BOOKING_ENRICHED_SELECT = `
  SELECT b.*, v.name AS vehicle_name, v.brand AS vehicle_brand, v.model AS vehicle_model,
         v.images_json AS vehicle_images_json, v.category_slug, c.name AS category_name,
         v.fuel_type AS vehicle_fuel_type, v.transmission AS vehicle_transmission,
         v.seating_capacity AS vehicle_seating_capacity,
         v.registration_number AS vehicle_registration_number, v.price_per_day AS vehicle_price_per_day,
         l.name AS pickup_location_name, l.city AS pickup_location_city, l.address AS pickup_location_address,
         l.hours AS pickup_location_hours, l.phone AS pickup_location_phone
  FROM bookings b
  JOIN vehicles v ON b.vehicle_id = v.id
  LEFT JOIN vehicle_categories c ON v.category_slug = c.slug
  JOIN rental_locations l ON b.pickup_location_id = l.id
`;

function ensureReturnGuardReminders(userId: string, bookings: ReturnType<typeof enrichBooking>[]): void {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  for (const b of bookings) {
    if (b.status !== 'Active' && b.status !== 'Pickup Confirmed') continue;
    const returnMs = Date.parse(b.returnAt);
    if (!Number.isFinite(returnMs)) continue;
    const diffMs = returnMs - nowMs;

    if (diffMs <= 0) {
      const existing = db
        .prepare(
          "SELECT id FROM notifications WHERE user_id = ? AND related_id = ? AND title = 'ReturnGuard: Return Deadline Passed'",
        )
        .get(userId, b.id);
      if (!existing) {
        db.prepare(
          'INSERT INTO notifications (id, user_id, title, message, type, is_read, related_id, created_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)',
        ).run(
          `ntf-${crypto.randomUUID()}`,
          userId,
          'ReturnGuard: Return Deadline Passed',
          `Your scheduled return for ${b.vehicleName ?? 'your rental'} (${b.bookingCode}) has passed. Return immediately to ${b.pickupLocationName ?? 'your pickup hub'} to limit hourly late-return charges.`,
          'warning',
          b.id,
          nowIso,
        );
      }
    } else if (diffMs <= 24 * 60 * 60 * 1000) {
      const existing = db
        .prepare(
          "SELECT id FROM notifications WHERE user_id = ? AND related_id = ? AND title LIKE 'ReturnGuard:%'",
        )
        .get(userId, b.id);
      if (!existing) {
        const hoursLeft = Math.max(1, Math.round(diffMs / (60 * 60 * 1000)));
        db.prepare(
          'INSERT INTO notifications (id, user_id, title, message, type, is_read, related_id, created_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)',
        ).run(
          `ntf-${crypto.randomUUID()}`,
          userId,
          'ReturnGuard: Upcoming Vehicle Return Reminder',
          `Return reminder for ${b.vehicleName ?? 'your vehicle'} (${b.bookingCode}): ~${hoursLeft}h remaining. Drop off at ${b.pickupLocationName ?? 'pickup hub'} (${b.pickupLocationAddress ?? ''}).`,
          'info',
          b.id,
          nowIso,
        );
      }
    }
  }
}

customerRouter.get('/customer/dashboard', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;

  const bookingRows = db
    .prepare(`${BOOKING_ENRICHED_SELECT} WHERE b.customer_id = ? ORDER BY b.created_at DESC`)
    .all(userId) as Array<Record<string, unknown>>;

  const bookings = bookingRows.map(enrichBooking);
  ensureReturnGuardReminders(userId, bookings);

  const payments = (
    db
      .prepare(
        `SELECT p.*, b.booking_code, v.name AS vehicle_name
         FROM payments p
         JOIN bookings b ON p.booking_id = b.id
         JOIN vehicles v ON b.vehicle_id = v.id
         WHERE p.customer_id = ?
         ORDER BY p.created_at DESC`,
      )
      .all(userId) as Array<Record<string, unknown>>
  ).map(mapPaymentRow);

  const notifications = (
    db
      .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 20')
      .all(userId) as Array<Record<string, unknown>>
  ).map(mapNotificationRow);

  const licenceRow = db
    .prepare('SELECT * FROM driving_licences WHERE user_id = ?')
    .get(userId) as Record<string, unknown> | undefined;

  const favouriteRows = db
    .prepare(
      `SELECT v.*, c.name AS category_name, l.name AS location_name, l.city AS location_city
       FROM saved_vehicles sv
       JOIN vehicles v ON sv.vehicle_id = v.id
       LEFT JOIN vehicle_categories c ON v.category_slug = c.slug
       LEFT JOIN rental_locations l ON v.location_id = l.id
       WHERE sv.user_id = ? AND v.status != 'Inactive'
       ORDER BY sv.created_at DESC`,
    )
    .all(userId) as Array<Record<string, unknown>>;

  const recRows = db
    .prepare('SELECT * FROM recommendation_history WHERE user_id = ? ORDER BY created_at DESC LIMIT 6')
    .all(userId) as Array<Record<string, unknown>>;

  const extRows = db
    .prepare(
      `SELECT r.*, b.booking_code, v.name AS vehicle_name
       FROM rental_extension_requests r
       JOIN bookings b ON r.booking_id = b.id
       JOIN vehicles v ON b.vehicle_id = v.id
       WHERE r.customer_id = ?
       ORDER BY r.created_at DESC`,
    )
    .all(userId) as Array<Record<string, unknown>>;

  const inquiryRows = db
    .prepare(
      `SELECT * FROM contact_inquiries
       WHERE user_id = ? OR LOWER(email) = LOWER(?)
       ORDER BY created_at DESC LIMIT 20`,
    )
    .all(userId, req.user!.email) as Array<Record<string, unknown>>;

  const counts = {
    total: bookings.length,
    upcoming: bookings.filter(
      (b) => b.status === 'Pending' || b.status === 'Approved' || b.status === 'Pickup Confirmed',
    ).length,
    active: bookings.filter((b) => b.status === 'Active' || b.status === 'Returned').length,
    completed: bookings.filter((b) => b.status === 'Completed').length,
    cancelled: bookings.filter((b) => b.status === 'Cancelled' || b.status === 'Rejected').length,
  };

  const { summary: kycSummary, documents: kycDocuments } = getCustomerKycData(userId);
  const loyalty = computeLoyaltySummary(bookings);

  res.json({
    profile: req.user,
    licence: licenceRow ? mapLicenceRow(licenceRow) : null,
    kycSummary,
    kycDocuments,
    counts,
    bookings,
    payments,
    notifications,
    favourites: attachSupportedLocations(favouriteRows.map(mapVehicleRow), false),
    recommendations: recRows.map(mapSavedRecommendationRow),
    extensionRequests: extRows.map(mapExtensionRequestRow),
    inquiries: inquiryRows.map(mapSupportInquiryRow),
    loyalty,
  });
});

customerRouter.get('/customer/loyalty', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const bookingRows = db
    .prepare(`${BOOKING_ENRICHED_SELECT} WHERE b.customer_id = ? ORDER BY b.created_at DESC`)
    .all(userId) as Array<Record<string, unknown>>;
  const bookings = bookingRows.map(enrichBooking);
  res.json({ loyalty: computeLoyaltySummary(bookings) });
});

customerRouter.get('/customer/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  const licenceRow = db
    .prepare('SELECT * FROM driving_licences WHERE user_id = ?')
    .get(req.user!.id) as Record<string, unknown> | undefined;
  const { documents: kycDocuments, summary: kycSummary } = getCustomerKycData(req.user!.id);
  res.json({
    profile: req.user,
    licence: licenceRow ? mapLicenceRow(licenceRow) : null,
    kycDocuments,
    kycSummary,
  });
});

customerRouter.put('/customer/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  const { fullName, email, phone } = req.body as {
    fullName?: string;
    email?: string;
    phone?: string;
  };
  if (!fullName || fullName.trim().length < 2 || fullName.trim().length > 100) {
    res.status(400).json({ error: 'Full name must be between 2 and 100 characters.' });
    return;
  }
  const emailCheck = validateEmail(email ?? '');
  if (!emailCheck.valid) {
    res.status(400).json({ error: emailCheck.error });
    return;
  }
  const phoneCheck = validateIndianPhone(phone ?? '');
  if (!phoneCheck.valid) {
    res.status(400).json({ error: phoneCheck.error });
    return;
  }

  const normalizedEmail = (email ?? '').trim().toLowerCase();
  const duplicate = db
    .prepare('SELECT id FROM users WHERE email = ? AND id != ?')
    .get(normalizedEmail, req.user!.id);
  if (duplicate) {
    res.status(409).json({ error: 'Another account already uses this email address.' });
    return;
  }

  const now = new Date().toISOString();
  db.prepare('UPDATE users SET full_name = ?, email = ?, phone = ?, updated_at = ? WHERE id = ?').run(
    fullName.trim(),
    normalizedEmail,
    normalizeIndianPhone(phone ?? ''),
    now,
    req.user!.id,
  );

  const row = db
    .prepare('SELECT id, full_name, email, phone, role, is_active, created_at, updated_at FROM users WHERE id = ?')
    .get(req.user!.id) as Record<string, unknown>;
  res.json({ profile: mapUserRow(row) });
});

customerRouter.put('/customer/password', requireAuth, (req: AuthenticatedRequest, res) => {
  const { currentPassword, newPassword, confirmPassword } = req.body as {
    currentPassword?: string;
    newPassword?: string;
    confirmPassword?: string;
  };

  if (!currentPassword) {
    res.status(400).json({ error: 'Current password is required.' });
    return;
  }
  const passCheck = validatePasswordStrength(newPassword ?? '');
  if (!passCheck.valid) {
    res.status(400).json({ error: passCheck.error });
    return;
  }
  if (newPassword !== confirmPassword) {
    res.status(400).json({ error: 'New password and confirmation do not match.' });
    return;
  }

  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user!.id) as
    | { password_hash: string }
    | undefined;
  if (!row || !verifyPassword(currentPassword, row.password_hash)) {
    res.status(400).json({ error: 'Current password is incorrect.' });
    return;
  }

  db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
    hashPassword(newPassword!),
    new Date().toISOString(),
    req.user!.id,
  );
  res.json({ message: 'Password updated successfully.' });
});

customerRouter.get('/customer/licence', requireAuth, (req: AuthenticatedRequest, res) => {
  const row = db
    .prepare('SELECT * FROM driving_licences WHERE user_id = ?')
    .get(req.user!.id) as Record<string, unknown> | undefined;
  res.json({ licence: row ? mapLicenceRow(row) : null });
});

customerRouter.post('/customer/licence', requireAuth, (req: AuthenticatedRequest, res) => {
  const { licenceNumber, issuingState, expiryDate, documentBase64, documentMime } = req.body as {
    licenceNumber?: string;
    issuingState?: string;
    expiryDate?: string;
    documentBase64?: string;
    documentMime?: string;
  };

  const cleanLic = (licenceNumber ?? '').trim().toUpperCase();
  if (cleanLic.length < 8 || cleanLic.length > 32) {
    res.status(400).json({ error: 'Enter a valid driving licence number (8–32 characters).' });
    return;
  }
  if (!issuingState || issuingState.trim().length < 2) {
    res.status(400).json({ error: 'Issuing state / RTO is required.' });
    return;
  }
  const expMs = Date.parse(expiryDate ?? '');
  if (!Number.isFinite(expMs) || expMs <= Date.now()) {
    res.status(400).json({ error: 'Driving licence expiry date must be in the future.' });
    return;
  }

  const existing = db
    .prepare('SELECT * FROM driving_licences WHERE user_id = ?')
    .get(req.user!.id) as Record<string, unknown> | undefined;

  let storedFileName: string | null = existing?.document_path ? String(existing.document_path) : null;
  let storedMime: string | null = existing?.document_mime ? String(existing.document_mime) : null;

  if (documentBase64 && documentMime) {
    const ext = ALLOWED_LICENCE_MIMES[documentMime];
    if (!ext) {
      res.status(400).json({ error: 'Licence document must be JPEG, PNG, WebP, or PDF.' });
      return;
    }
    const base64Clean = documentBase64.includes(',') ? documentBase64.split(',')[1] : documentBase64;
    const buf = Buffer.from(base64Clean, 'base64');
    if (buf.length === 0 || buf.length > 4 * 1024 * 1024) {
      res.status(400).json({ error: 'Licence file must be under 4 MB.' });
      return;
    }
    storedFileName = `${req.user!.id}-${Date.now()}.${ext}`;
    storedMime = documentMime;
    fs.writeFileSync(path.join(LICENCE_UPLOADS_DIR, storedFileName), buf);
  } else if (!storedFileName) {
    res.status(400).json({ error: 'Please upload a scan or photo of your driving licence.' });
    return;
  }

  const now = new Date().toISOString();
  if (existing) {
    db.prepare(
      `UPDATE driving_licences
       SET licence_number = ?, issuing_state = ?, expiry_date = ?, document_path = ?, document_mime = ?,
           status = 'Pending', reviewer_notes = NULL, reviewed_by = NULL, reviewed_at = NULL, updated_at = ?
       WHERE user_id = ?`,
    ).run(cleanLic, issuingState.trim(), expiryDate!, storedFileName, storedMime, now, req.user!.id);
  } else {
    db.prepare(
      `INSERT INTO driving_licences (
        id, user_id, licence_number, issuing_state, expiry_date, document_path, document_mime,
        status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'Pending', ?, ?)`,
    ).run(
      `lic-${crypto.randomUUID()}`,
      req.user!.id,
      cleanLic,
      issuingState.trim(),
      expiryDate!,
      storedFileName,
      storedMime,
      now,
      now,
    );
  }

  const updated = db
    .prepare('SELECT * FROM driving_licences WHERE user_id = ?')
    .get(req.user!.id) as Record<string, unknown>;
  res.json({ licence: mapLicenceRow(updated) });
});

function resolveSafeUploadPath(baseDir: string, storedFileName: string): string | null {
  const safeBase = path.basename(storedFileName);
  const resolved = path.resolve(baseDir, safeBase);
  if (!resolved.startsWith(baseDir + path.sep)) {
    return null;
  }
  return resolved;
}

// Protected private driving licence document download/preview
customerRouter.get('/files/licence/:userId', requireAuth, (req: AuthenticatedRequest, res) => {
  const targetUserId = req.params.userId;
  if (req.user!.id !== targetUserId && req.user!.role !== 'ADMIN') {
    res.status(403).json({ error: 'Access denied. Licence documents are private.' });
    return;
  }
  const row = db
    .prepare('SELECT id, document_path, document_mime FROM driving_licences WHERE user_id = ?')
    .get(targetUserId) as { id: string; document_path: string | null; document_mime: string | null } | undefined;

  if (!row || !row.document_path) {
    res.status(404).json({ error: 'Licence document not found.' });
    return;
  }

  const fullPath = resolveSafeUploadPath(LICENCE_UPLOADS_DIR, row.document_path);
  if (!fullPath || !fs.existsSync(fullPath)) {
    res.status(404).json({ error: 'Document file missing on server.' });
    return;
  }

  recordKycAccessLog({
    documentId: row.id,
    customerId: targetUserId,
    actorId: req.user!.id,
    actorRole: req.user!.role,
    action: 'VIEW',
    details: 'Viewed legacy driving licence document',
  });

  res.setHeader('Content-Type', row.document_mime ?? 'application/octet-stream');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  res.sendFile(fullPath);
});

function resolveSafeKycPath(storedFileName: string): string | null {
  return resolveSafeUploadPath(KYC_UPLOADS_DIR, storedFileName);
}

// Customer KYC / Identity Documents
customerRouter.get('/customer/kyc', requireAuth, (req: AuthenticatedRequest, res) => {
  const data = getCustomerKycData(req.user!.id);
  res.json(data);
});

customerRouter.post('/customer/kyc/upload', requireAuth, (req: AuthenticatedRequest, res) => {
  const {
    documentType,
    documentLabel,
    maskedAadhaarLast4,
    fileName,
    mimeType,
    fileBase64,
    consentAccepted,
  } = req.body as {
    documentType?: string;
    documentLabel?: string;
    maskedAadhaarLast4?: string;
    fileName?: string;
    mimeType?: string;
    fileBase64?: string;
    consentAccepted?: boolean;
  };

  if (!documentType || !isValidKycDocumentType(documentType)) {
    res.status(400).json({ error: 'Select a valid KYC document type.' });
    return;
  }
  if (!consentAccepted) {
    res.status(400).json({
      error: 'Explicit customer consent is required before collecting or storing identity documents.',
    });
    return;
  }
  if (!fileBase64 || typeof fileBase64 !== 'string') {
    res.status(400).json({ error: 'Please select a JPG, JPEG, PNG, or PDF file to upload.' });
    return;
  }

  let maskedIdentifier: string | null = null;
  if (documentType === 'AADHAAR_FRONT' || documentType === 'AADHAAR_BACK') {
    const maskCheck = maskAadhaarNumber(maskedAadhaarLast4 ?? '');
    if (!maskCheck.valid) {
      res.status(400).json({ error: maskCheck.error });
      return;
    }
    maskedIdentifier = maskCheck.masked;
  }

  const base64Clean = fileBase64.includes(',') ? fileBase64.split(',')[1] : fileBase64;
  let bytes: Buffer;
  try {
    bytes = Buffer.from(base64Clean, 'base64');
  } catch {
    res.status(400).json({ error: 'Invalid file encoding.' });
    return;
  }

  const cleanOrigName = path
    .basename((fileName ?? `${documentType.toLowerCase()}.dat`).trim())
    .replace(/[^\w.-]/g, '_')
    .slice(0, 120);

  const fileCheck = validateKycFileBytes({
    mimeType: mimeType ?? '',
    filename: cleanOrigName,
    bytes,
  });
  if (!fileCheck.valid || !fileCheck.normalizedMime || !fileCheck.ext) {
    res.status(400).json({ error: fileCheck.error ?? 'Invalid KYC file.' });
    return;
  }

  const storedName = `kyc-${req.user!.id}-${documentType.toLowerCase()}-${crypto.randomUUID()}.${fileCheck.ext}`;
  const targetPath = resolveSafeKycPath(storedName);
  if (!targetPath) {
    res.status(400).json({ error: 'Invalid storage path.' });
    return;
  }

  const existing = db
    .prepare('SELECT document_id, file_storage_path FROM kyc_documents WHERE customer_id = ? AND document_type = ?')
    .get(req.user!.id, documentType) as { document_id: string; file_storage_path: string } | undefined;

  fs.writeFileSync(targetPath, bytes, { mode: 0o600 });

  const now = new Date().toISOString();
  const normalizedMime = fileCheck.normalizedMime;
  const cleanLabel =
    documentType === 'OTHER_GOV_ID' && documentLabel?.trim()
      ? documentLabel.trim().slice(0, 80)
      : KYC_DOC_META[documentType].label;

  try {
    runTransaction(() => {
      if (existing) {
        db.prepare(
          `UPDATE kyc_documents
           SET document_label = ?, masked_identifier = COALESCE(?, masked_identifier),
               original_filename = ?, file_storage_path = ?, mime_type = ?, file_size_bytes = ?,
               upload_date = ?, verification_status = 'Submitted',
               verified_by = NULL, verification_date = NULL, rejection_reason = NULL,
               consent_accepted = 1, consent_accepted_at = ?, updated_at = ?
           WHERE document_id = ?`,
        ).run(
          cleanLabel,
          maskedIdentifier,
          cleanOrigName,
          storedName,
          normalizedMime,
          bytes.length,
          now,
          now,
          now,
          existing.document_id,
        );
      } else {
        db.prepare(
          `INSERT INTO kyc_documents (
            document_id, customer_id, document_type, document_label, masked_identifier,
            original_filename, file_storage_path, mime_type, file_size_bytes, upload_date,
            verification_status, verified_by, verification_date, rejection_reason,
            consent_accepted, consent_accepted_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Submitted', NULL, NULL, NULL, 1, ?, ?, ?)`,
        ).run(
          `kyc-${crypto.randomUUID()}`,
          req.user!.id,
          documentType,
          cleanLabel,
          maskedIdentifier,
          cleanOrigName,
          storedName,
          normalizedMime,
          bytes.length,
          now,
          now,
          now,
          now,
        );
      }

      if ((documentType === 'DL_FRONT' || documentType === 'DL_BACK')) {
        db.prepare(
          "UPDATE driving_licences SET status = 'Pending', reviewer_notes = NULL, reviewed_by = NULL, reviewed_at = NULL, updated_at = ? WHERE user_id = ? AND status = 'Rejected'",
        ).run(now, req.user!.id);
      }
    });
  } catch (err) {
    try {
      if (fs.existsSync(targetPath)) fs.unlinkSync(targetPath);
    } catch {
      // ignore cleanup error
    }
    throw err;
  }

  // Delete superseded old file safely
  if (existing?.file_storage_path) {
    const oldPath = resolveSafeKycPath(existing.file_storage_path);
    if (oldPath && oldPath !== targetPath && fs.existsSync(oldPath)) {
      try {
        fs.unlinkSync(oldPath);
      } catch {
        // ignore stale file cleanup error
      }
    }
  }

  const data = getCustomerKycData(req.user!.id);
  const savedDoc = data.documents.find((d) => d.documentType === documentType) ?? null;
  res.status(201).json({
    message: `${KYC_DOC_META[documentType].label} uploaded securely.`,
    document: savedDoc,
    ...data,
  });
});

customerRouter.post('/customer/kyc/submit', requireAuth, (req: AuthenticatedRequest, res) => {
  const { consentAccepted, maskedAadhaarLast4 } = req.body as {
    consentAccepted?: boolean;
    maskedAadhaarLast4?: string;
  };
  if (!consentAccepted) {
    res.status(400).json({ error: 'Please accept the identity verification consent statement before submitting.' });
    return;
  }

  if (maskedAadhaarLast4) {
    const maskCheck = maskAadhaarNumber(maskedAadhaarLast4);
    if (!maskCheck.valid) {
      res.status(400).json({ error: maskCheck.error });
      return;
    }
    if (maskCheck.masked) {
      db.prepare(
        "UPDATE kyc_documents SET masked_identifier = ?, updated_at = ? WHERE customer_id = ? AND document_type IN ('AADHAAR_FRONT', 'AADHAAR_BACK')",
      ).run(maskCheck.masked, new Date().toISOString(), req.user!.id);
    }
  }

  const current = getCustomerKycData(req.user!.id);
  if (current.summary.missingMandatoryTypes.length > 0) {
    res.status(400).json({
      error: `Upload all 4 mandatory sides (Aadhaar Front & Back, Driving Licence Front & Back) before submitting. Missing: ${current.summary.missingMandatoryTypes
        .map((t) => KYC_DOC_META[t].label)
        .join(', ')}.`,
    });
    return;
  }

  const now = new Date().toISOString();
  runTransaction(() => {
    db.prepare(
      "UPDATE kyc_documents SET verification_status = 'Under Review', consent_accepted = 1, consent_accepted_at = ?, updated_at = ? WHERE customer_id = ? AND verification_status IN ('Submitted', 'Rejected')",
    ).run(now, now, req.user!.id);

    db.prepare(
      'INSERT INTO notifications (id, user_id, title, message, type, is_read, related_id, created_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)',
    ).run(
      `ntf-${crypto.randomUUID()}`,
      req.user!.id,
      'KYC Documents Submitted for Review',
      'Your Aadhaar Card and Driving Licence documents are under verification. Your booking will be confirmed after admin approval.',
      'info',
      null,
      now,
    );
  });

  const updated = getCustomerKycData(req.user!.id);
  res.json({
    message: 'Your documents are under verification. Your booking will be confirmed after admin approval.',
    ...updated,
  });
});

customerRouter.delete('/customer/kyc/documents/:documentId', requireAuth, (req: AuthenticatedRequest, res) => {
  const doc = db
    .prepare('SELECT * FROM kyc_documents WHERE document_id = ?')
    .get(req.params.documentId) as Record<string, unknown> | undefined;

  if (!doc) {
    res.status(404).json({ error: 'Document not found.' });
    return;
  }
  if (String(doc.customer_id) !== req.user!.id) {
    res.status(403).json({ error: 'Access denied. You can only remove your own KYC documents.' });
    return;
  }

  const stored = resolveSafeKycPath(String(doc.file_storage_path));
  db.prepare('DELETE FROM kyc_documents WHERE document_id = ? AND customer_id = ?').run(
    req.params.documentId,
    req.user!.id,
  );
  if (stored && fs.existsSync(stored)) {
    try {
      fs.unlinkSync(stored);
    } catch {
      // ignore disk cleanup error
    }
  }

  const updated = getCustomerKycData(req.user!.id);
  res.json({ message: 'Document removed.', ...updated });
});

// Protected private KYC document download/preview (owner or authorized ADMIN only)
customerRouter.get('/files/kyc/:documentId', requireAuth, (req: AuthenticatedRequest, res) => {
  const row = db
    .prepare('SELECT * FROM kyc_documents WHERE document_id = ?')
    .get(req.params.documentId) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'KYC document not found.' });
    return;
  }
  if (String(row.customer_id) !== req.user!.id && req.user!.role !== 'ADMIN') {
    res.status(403).json({ error: 'Access denied. Identity documents are private.' });
    return;
  }

  const fullPath = resolveSafeKycPath(String(row.file_storage_path));
  if (!fullPath || !fs.existsSync(fullPath)) {
    res.status(404).json({ error: 'KYC document file not found in private storage.' });
    return;
  }

  const mapped = mapKycDocumentRow(row);
  recordKycAccessLog({
    documentId: mapped.documentId,
    customerId: mapped.customerId,
    actorId: req.user!.id,
    actorRole: req.user!.role,
    action: 'VIEW',
    details: `Viewed ${mapped.documentType} (${mapped.originalFilename})`,
  });

  res.setHeader('Content-Type', mapped.mimeType || 'application/octet-stream');
  res.setHeader('Content-Disposition', `inline; filename="${path.basename(mapped.originalFilename)}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  res.sendFile(fullPath);
});

// Protected private inspection photograph download/preview
customerRouter.get('/files/inspection/:filename', requireAuth, (req: AuthenticatedRequest, res) => {
  const safeFile = path.basename(req.params.filename);
  const fullPath = resolveSafeUploadPath(INSPECTION_UPLOADS_DIR, safeFile);
  if (!fullPath || !fs.existsSync(fullPath)) {
    res.status(404).json({ error: 'Inspection photo not found.' });
    return;
  }

  if (req.user!.role !== 'ADMIN') {
    const expectedUrl = `/api/files/inspection/${safeFile}`;
    const pickupOwner = db
      .prepare(
        `SELECT b.customer_id
         FROM pickup_records p
         JOIN bookings b ON p.booking_id = b.id
         WHERE b.customer_id = ? AND p.photos_json LIKE ?
         LIMIT 1`,
      )
      .get(req.user!.id, `%${expectedUrl}%`);

    const returnOwner = db
      .prepare(
        `SELECT b.customer_id
         FROM return_records r
         JOIN bookings b ON r.booking_id = b.id
         WHERE b.customer_id = ? AND r.photos_json LIKE ?
         LIMIT 1`,
      )
      .get(req.user!.id, `%${expectedUrl}%`);

    if (!pickupOwner && !returnOwner) {
      res.status(403).json({ error: 'Access denied. Inspection photos belong to the booking owner.' });
      return;
    }
  }

  const ext = path.extname(safeFile).toLowerCase();
  const mime =
    ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  res.setHeader('Content-Type', mime);
  res.setHeader('Cache-Control', 'private, no-store');
  res.sendFile(fullPath);
});

customerRouter.get('/customer/favourites', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT v.*, c.name AS category_name, l.name AS location_name, l.city AS location_city
       FROM saved_vehicles sv
       JOIN vehicles v ON sv.vehicle_id = v.id
       LEFT JOIN vehicle_categories c ON v.category_slug = c.slug
       LEFT JOIN rental_locations l ON v.location_id = l.id
       WHERE sv.user_id = ? AND v.status != 'Inactive'
       ORDER BY sv.created_at DESC`,
    )
    .all(req.user!.id) as Array<Record<string, unknown>>;
  const vehicles = attachSupportedLocations(rows.map(mapVehicleRow), false);
  res.json({ vehicleIds: vehicles.map((v) => v.id), vehicles });
});

customerRouter.post('/customer/favourites/:vehicleId', requireAuth, (req: AuthenticatedRequest, res) => {
  const veh = db
    .prepare("SELECT id FROM vehicles WHERE id = ? AND status != 'Inactive'")
    .get(req.params.vehicleId);
  if (!veh) {
    res.status(404).json({ error: 'Vehicle not found.' });
    return;
  }
  const existing = db
    .prepare('SELECT id FROM saved_vehicles WHERE user_id = ? AND vehicle_id = ?')
    .get(req.user!.id, req.params.vehicleId);
  if (!existing) {
    db.prepare('INSERT INTO saved_vehicles (id, user_id, vehicle_id, created_at) VALUES (?, ?, ?, ?)').run(
      `fav-${crypto.randomUUID()}`,
      req.user!.id,
      req.params.vehicleId,
      new Date().toISOString(),
    );
  }
  res.status(201).json({ saved: true, vehicleId: req.params.vehicleId });
});

customerRouter.delete('/customer/favourites/:vehicleId', requireAuth, (req: AuthenticatedRequest, res) => {
  db.prepare('DELETE FROM saved_vehicles WHERE user_id = ? AND vehicle_id = ?').run(
    req.user!.id,
    req.params.vehicleId,
  );
  res.json({ saved: false, vehicleId: req.params.vehicleId });
});

customerRouter.get('/customer/referrals', requireAuth, (req: AuthenticatedRequest, res) => {
  if (req.user!.role !== 'CUSTOMER') {
    res.status(403).json({ error: 'Referrals are available for customer accounts only.' });
    return;
  }
  const data = getCustomerReferralsData(req.user!.id, req.user!.fullName);
  res.json(data);
});

customerRouter.get('/bookings', requireAuth, (req: AuthenticatedRequest, res) => {
  const scope = typeof req.query.scope === 'string' ? req.query.scope.trim().toLowerCase() : 'all';
  const whereHistory =
    scope === 'history'
      ? "AND b.status IN ('Completed', 'Returned', 'Cancelled', 'Rejected')"
      : '';
  const rows = db
    .prepare(`${BOOKING_ENRICHED_SELECT} WHERE b.customer_id = ? ${whereHistory} ORDER BY b.created_at DESC`)
    .all(req.user!.id) as Array<Record<string, unknown>>;
  res.json({ bookings: rows.map(enrichBooking) });
});

customerRouter.get('/bookings/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const row = db
    .prepare(
      `SELECT b.*, v.name AS vehicle_name, v.brand AS vehicle_brand, v.model AS vehicle_model,
              v.images_json AS vehicle_images_json, v.category_slug,
              v.registration_number AS vehicle_registration_number, v.price_per_day AS vehicle_price_per_day,
              u.full_name AS customer_name, u.email AS customer_email, u.phone AS customer_phone,
              l.name AS pickup_location_name, l.city AS pickup_location_city, l.address AS pickup_location_address,
              l.hours AS pickup_location_hours, l.phone AS pickup_location_phone
       FROM bookings b
       JOIN vehicles v ON b.vehicle_id = v.id
       JOIN users u ON b.customer_id = u.id
       JOIN rental_locations l ON b.pickup_location_id = l.id
       WHERE b.id = ?`,
    )
    .get(req.params.id) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Booking not found.' });
    return;
  }
  if (String(row.customer_id) !== req.user!.id && req.user!.role !== 'ADMIN') {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  res.json({ booking: enrichBooking(row) });
});

customerRouter.post('/bookings', requireAuth, (req: AuthenticatedRequest, res) => {
  if (req.user!.role !== 'CUSTOMER') {
    res.status(403).json({ error: 'Only customer accounts can submit vehicle bookings.' });
    return;
  }

  const { vehicleId, pickupLocationId, pickupAt, returnAt, notes, optionalAddonIds, applyReferralCredit } =
    req.body as {
      vehicleId?: string;
      pickupLocationId?: string;
      pickupAt?: string;
      returnAt?: string;
      notes?: string;
      optionalAddonIds?: string[];
      applyReferralCredit?: boolean;
    };

  if (!vehicleId || !pickupLocationId) {
    res.status(400).json({ error: 'Vehicle and pickup location are required.' });
    return;
  }

  const dateCheck = validateBookingDates(pickupAt ?? '', returnAt ?? '');
  if (!dateCheck.valid) {
    res.status(400).json({ error: dateCheck.error });
    return;
  }

  try {
    const result = runTransaction(() => {
      const vehicle = db
        .prepare('SELECT * FROM vehicles WHERE id = ?')
        .get(vehicleId) as Record<string, unknown> | undefined;
      if (!vehicle) {
        throw Object.assign(new Error('Selected vehicle not found.'), { status: 404 });
      }
      if (String(vehicle.status) !== 'Available') {
        throw Object.assign(
          new Error(`Vehicle is currently ${String(vehicle.status)} and cannot be booked.`),
          { status: 409 },
        );
      }

      const supportedRows = db
        .prepare(
          `SELECT l.*
           FROM vehicle_locations vl
           JOIN rental_locations l ON vl.location_id = l.id
           WHERE vl.vehicle_id = ? AND l.is_active = 1
           ORDER BY l.city ASC, l.name ASC`,
        )
        .all(vehicleId) as Array<Record<string, unknown>>;
      const supportedLocations = supportedRows.map(mapLocationRow);
      const locCheck = validatePickupLocationSelection(pickupLocationId, supportedLocations);
      if (!locCheck.valid || !locCheck.locationId) {
        throw Object.assign(
          new Error(locCheck.error || 'Selected pickup location is not available for this vehicle.'),
          { status: 400 },
        );
      }
      const verifiedLocationId = locCheck.locationId;

      // Prevent duplicate submission by same customer for exact same vehicle & schedule
      const duplicate = db
        .prepare(
          `SELECT id FROM bookings
           WHERE customer_id = ? AND vehicle_id = ? AND pickup_at = ? AND return_at = ?
             AND status IN ('Pending', 'Approved', 'Pickup Confirmed', 'Active', 'Returned')`,
        )
        .get(req.user!.id, vehicleId, pickupAt!, returnAt!);
      if (duplicate) {
        throw Object.assign(
          new Error('You already have an active or pending booking for this vehicle and schedule.'),
          { status: 409 },
        );
      }

      // Prevent overlapping bookings across all customers
      const overlap = db
        .prepare(
          `SELECT id FROM bookings
           WHERE vehicle_id = ?
             AND status IN ('Pending', 'Approved', 'Pickup Confirmed', 'Active', 'Returned')
             AND pickup_at < ?
             AND return_at > ?
           LIMIT 1`,
        )
        .get(vehicleId, returnAt!, pickupAt!);
      if (overlap) {
        throw Object.assign(
          new Error('This vehicle is already reserved for an overlapping time window.'),
          { status: 409 },
        );
      }

      const baseBreakdown = calculateRentalBreakdown({
        pricePerDay: Number(vehicle.price_per_day),
        securityDeposit: Number(vehicle.security_deposit),
        rentalDays: dateCheck.rentalDays,
        optionalAddonIds: Array.isArray(optionalAddonIds) ? optionalAddonIds : [],
      });

      const now = new Date().toISOString();
      const bookingId = `bkg-${crypto.randomUUID()}`;
      const bookingCode = `DE-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

      let appliedReferralDiscount = 0;
      if (applyReferralCredit) {
        const availableCount = getAvailableReferralRewardsCount(req.user!.id);
        const calc = calculateReferralDiscount({
          baseRentalAmount: baseBreakdown.baseRentalAmount,
          multiDayDiscountAmount: baseBreakdown.multiDayDiscountAmount,
          availableRewardsCount: availableCount,
          applyReferralCredit: true,
        });
        if (calc.appliedDiscount > 0) {
          const consumed = consumeOneReferralReward(req.user!.id, bookingId, now);
          if (consumed) {
            appliedReferralDiscount = Math.min(
              consumed.rewardAmount,
              Math.max(0, baseBreakdown.baseRentalAmount - baseBreakdown.multiDayDiscountAmount),
            );
          }
        }
      }

      const breakdown =
        appliedReferralDiscount > 0
          ? calculateRentalBreakdown({
              pricePerDay: Number(vehicle.price_per_day),
              securityDeposit: Number(vehicle.security_deposit),
              rentalDays: dateCheck.rentalDays,
              optionalAddonIds: Array.isArray(optionalAddonIds) ? optionalAddonIds : [],
              referralDiscountAmount: appliedReferralDiscount,
            })
          : baseBreakdown;

      db.prepare(
        `INSERT INTO bookings (
          id, booking_code, customer_id, vehicle_id, pickup_location_id, pickup_at, return_at,
          rental_days, base_amount, security_deposit, discount_amount, additional_charges,
          optional_charges_json, total_estimated_amount, status, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?, ?, ?)`,
      ).run(
        bookingId,
        bookingCode,
        req.user!.id,
        vehicleId,
        verifiedLocationId,
        pickupAt!,
        returnAt!,
        breakdown.rentalDays,
        breakdown.baseRentalAmount,
        breakdown.securityDeposit,
        breakdown.discountAmount,
        breakdown.additionalCharges,
        JSON.stringify(breakdown.optionalCharges),
        breakdown.totalPayableAtBooking,
        notes ? notes.trim().slice(0, 400) : null,
        now,
        now,
      );

      // Create initial Pending payment record ready for simulation checkout
      const paymentId = `pay-${crypto.randomUUID()}`;
      const txRef = `TXN-PEND-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      db.prepare(
        `INSERT INTO payments (
          id, transaction_ref, booking_id, customer_id, payment_method,
          base_rental_amount, security_deposit, additional_charges, late_return_charges,
          damage_charges, discount_amount, final_amount, status, simulation_note,
          paid_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'UPI_SIM', ?, ?, ?, 0, 0, ?, ?, 'Pending', ?, NULL, ?, ?)`,
      ).run(
        paymentId,
        txRef,
        bookingId,
        req.user!.id,
        breakdown.baseRentalAmount,
        breakdown.securityDeposit,
        breakdown.additionalCharges,
        breakdown.discountAmount,
        breakdown.totalPayableAtBooking,
        appliedReferralDiscount > 0
          ? `Awaiting customer payment simulation (includes ₹${appliedReferralDiscount} referral reward discount).`
          : 'Awaiting customer payment simulation.',
        now,
        now,
      );

      const kyc = getCustomerKycData(req.user!.id).summary;
      const referralNote =
        appliedReferralDiscount > 0
          ? ` ₹${appliedReferralDiscount} referral discount applied.`
          : '';
      const bookingNotifMessage = kyc.isKycApproved
        ? `Booking ${bookingCode} for ${String(vehicle.name)} is pending admin review. Your KYC is verified.${referralNote}`
        : kyc.overallStatus === 'Rejected'
          ? `Booking ${bookingCode} submitted, but KYC documents need re-upload. Update Aadhaar/DL in your Profile.${referralNote}`
          : `Booking ${bookingCode} submitted. Your documents are under verification. Your booking will be confirmed after admin approval.${referralNote}`;

      db.prepare(
        'INSERT INTO notifications (id, user_id, title, message, type, is_read, related_id, created_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)',
      ).run(
        `ntf-${crypto.randomUUID()}`,
        req.user!.id,
        'Booking Request Submitted',
        bookingNotifMessage,
        kyc.isKycApproved ? 'info' : 'warning',
        bookingId,
        now,
      );

      const createdRow = db
        .prepare(`${BOOKING_ENRICHED_SELECT} WHERE b.id = ?`)
        .get(bookingId) as Record<string, unknown>;

      return enrichBooking(createdRow);
    });

    res.status(201).json({ booking: result });
  } catch (err) {
    const error = err as Error & { status?: number };
    res.status(error.status ?? 500).json({ error: error.message || 'Failed to create booking.' });
  }
});

customerRouter.post('/bookings/:id/confirm-pickup-passport', requireAuth, (req: AuthenticatedRequest, res) => {
  const row = db.prepare('SELECT * FROM bookings WHERE id = ?').get(req.params.id) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Booking not found.' });
    return;
  }
  if (String(row.customer_id) !== req.user!.id) {
    res.status(403).json({ error: 'You can only confirm pickup inspection for your own bookings.' });
    return;
  }
  const pickupRow = db
    .prepare('SELECT * FROM pickup_records WHERE booking_id = ?')
    .get(req.params.id) as Record<string, unknown> | undefined;
  if (!pickupRow) {
    res.status(400).json({ error: 'Pickup inspection record has not been created by the hub team yet.' });
    return;
  }

  const now = new Date().toISOString();
  runTransaction(() => {
    db.prepare(
      'UPDATE pickup_records SET customer_confirmed = 1, customer_confirmed_at = COALESCE(customer_confirmed_at, ?) WHERE booking_id = ?',
    ).run(now, req.params.id);
    db.prepare(
      'UPDATE bookings SET customer_pickup_confirmed_at = COALESCE(customer_pickup_confirmed_at, ?), updated_at = ? WHERE id = ?',
    ).run(now, now, req.params.id);
    db.prepare(
      'INSERT INTO notifications (id, user_id, title, message, type, is_read, related_id, created_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)',
    ).run(
      `ntf-${crypto.randomUUID()}`,
      req.user!.id,
      'Digital Pickup Passport Confirmed',
      `You confirmed the pre-trip inspection conditions for booking ${String(row.booking_code)}.`,
      'success',
      req.params.id,
      now,
    );
  });

  const updated = db
    .prepare(`${BOOKING_ENRICHED_SELECT} WHERE b.id = ?`)
    .get(req.params.id) as Record<string, unknown>;
  res.json({ message: 'Digital Pickup Passport confirmed.', booking: enrichBooking(updated) });
});

customerRouter.post('/bookings/:id/cancel', requireAuth, (req: AuthenticatedRequest, res) => {
  const row = db.prepare('SELECT * FROM bookings WHERE id = ?').get(req.params.id) as
    | Record<string, unknown>
    | undefined;

  if (!row) {
    res.status(404).json({ error: 'Booking not found.' });
    return;
  }
  if (String(row.customer_id) !== req.user!.id) {
    res.status(403).json({ error: 'You can only cancel your own bookings.' });
    return;
  }
  const status = String(row.status);
  if (status !== 'Pending' && status !== 'Approved') {
    res.status(400).json({ error: `Cannot cancel a booking that is already ${status}.` });
    return;
  }

  const now = new Date().toISOString();
  runTransaction(() => {
    db.prepare("UPDATE bookings SET status = 'Cancelled', updated_at = ? WHERE id = ?").run(
      now,
      req.params.id,
    );
    restoreRedeemedReferralIfAny(req.params.id);
    db.prepare(
      'INSERT INTO notifications (id, user_id, title, message, type, is_read, related_id, created_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)',
    ).run(
      `ntf-${crypto.randomUUID()}`,
      req.user!.id,
      'Booking Cancelled',
      `Your booking ${String(row.booking_code)} has been cancelled.`,
      'warning',
      req.params.id,
      now,
    );
  });

  res.json({ message: 'Booking cancelled successfully.' });
});

customerRouter.get('/payments', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT p.*, b.booking_code, v.name AS vehicle_name
       FROM payments p
       JOIN bookings b ON p.booking_id = b.id
       JOIN vehicles v ON b.vehicle_id = v.id
       WHERE p.customer_id = ?
       ORDER BY p.created_at DESC`,
    )
    .all(req.user!.id) as Array<Record<string, unknown>>;
  res.json({ payments: rows.map(mapPaymentRow) });
});

customerRouter.post('/payments/simulate', requireAuth, (req: AuthenticatedRequest, res) => {
  const { bookingId, paymentMethod, simulateOutcome } = req.body as {
    bookingId?: string;
    paymentMethod?: PaymentMethod;
    simulateOutcome?: 'SUCCESS' | 'FAILED';
  };

  if (!bookingId) {
    res.status(400).json({ error: 'Booking ID is required.' });
    return;
  }
  if (
    paymentMethod !== 'UPI_SIM' &&
    paymentMethod !== 'CARD_SIM' &&
    paymentMethod !== 'CASH_RECORD'
  ) {
    res.status(400).json({ error: 'Select a valid payment option (UPI Simulation, Card Simulation, or Cash Record).' });
    return;
  }
  const outcome = simulateOutcome === 'FAILED' ? 'FAILED' : 'SUCCESS';

  try {
    const payment = runTransaction(() => {
      const booking = db
        .prepare('SELECT * FROM bookings WHERE id = ?')
        .get(bookingId) as Record<string, unknown> | undefined;
      if (!booking) {
        throw Object.assign(new Error('Booking not found.'), { status: 404 });
      }
      if (String(booking.customer_id) !== req.user!.id) {
        throw Object.assign(new Error('Access denied for this booking.'), { status: 403 });
      }
      const bStatus = String(booking.status);
      if (bStatus === 'Cancelled' || bStatus === 'Rejected') {
        throw Object.assign(new Error(`Cannot pay for a ${bStatus.toLowerCase()} booking.`), { status: 400 });
      }

      const existingPay = db
        .prepare('SELECT * FROM payments WHERE booking_id = ? ORDER BY created_at DESC LIMIT 1')
        .get(bookingId) as Record<string, unknown> | undefined;
      if (existingPay && String(existingPay.status) === 'Completed') {
        throw Object.assign(new Error('Payment for this booking has already been completed.'), { status: 409 });
      }

      const now = new Date().toISOString();
      const txRef = `SIM-${paymentMethod.slice(0, 3)}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      const isCash = paymentMethod === 'CASH_RECORD';
      const nextStatus =
        outcome === 'FAILED' ? 'Failed' : isCash ? 'Pending' : 'Completed';
      const simNote =
        outcome === 'FAILED'
          ? `Simulated payment failure via ${paymentMethod} (prototype test).`
          : isCash
            ? 'Cash at Pickup Hub selected — payable upon physical vehicle inspection.'
            : `Simulated ${paymentMethod === 'UPI_SIM' ? 'UPI' : 'Card'} transaction verified by server.`;

      if (existingPay) {
        db.prepare(
          `UPDATE payments
           SET transaction_ref = ?, payment_method = ?, status = ?, simulation_note = ?, paid_at = ?, updated_at = ?
           WHERE id = ?`,
        ).run(
          txRef,
          paymentMethod,
          nextStatus,
          simNote,
          nextStatus === 'Completed' ? now : null,
          now,
          String(existingPay.id),
        );
      } else {
        const payId = `pay-${crypto.randomUUID()}`;
        db.prepare(
          `INSERT INTO payments (
            id, transaction_ref, booking_id, customer_id, payment_method,
            base_rental_amount, security_deposit, additional_charges, late_return_charges,
            damage_charges, discount_amount, final_amount, status, simulation_note,
            paid_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          payId,
          txRef,
          bookingId,
          req.user!.id,
          paymentMethod,
          Number(booking.base_amount),
          Number(booking.security_deposit),
          Number(booking.discount_amount),
          Number(booking.total_estimated_amount),
          nextStatus,
          simNote,
          nextStatus === 'Completed' ? now : null,
          now,
          now,
        );
      }

      db.prepare(
        'INSERT INTO notifications (id, user_id, title, message, type, is_read, related_id, created_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)',
      ).run(
        `ntf-${crypto.randomUUID()}`,
        req.user!.id,
        nextStatus === 'Completed'
          ? 'Payment Receipt Issued (Simulated)'
          : nextStatus === 'Pending'
            ? 'Pay-at-Hub Cash Recorded'
            : 'Simulated Payment Failed',
        `Transaction ${txRef} for booking ${String(booking.booking_code)}: ${nextStatus}.`,
        nextStatus === 'Completed' ? 'success' : nextStatus === 'Pending' ? 'info' : 'error',
        bookingId,
        now,
      );

      const updatedRow = db
        .prepare(
          `SELECT p.*, b.booking_code, v.name AS vehicle_name
           FROM payments p
           JOIN bookings b ON p.booking_id = b.id
           JOIN vehicles v ON b.vehicle_id = v.id
           WHERE p.booking_id = ?
           ORDER BY p.created_at DESC LIMIT 1`,
        )
        .get(bookingId) as Record<string, unknown>;
      return mapPaymentRow(updatedRow);
    });

    res.json({ payment });
  } catch (err) {
    const error = err as Error & { status?: number };
    res.status(error.status ?? 500).json({ error: error.message || 'Payment simulation failed.' });
  }
});

customerRouter.get('/payments/:id/receipt', requireAuth, (req: AuthenticatedRequest, res) => {
  const row = db
    .prepare(
      `SELECT p.*, b.booking_code, b.status AS booking_status, b.pickup_at, b.return_at, b.rental_days,
              u.full_name AS customer_name, u.email AS customer_email, u.phone AS customer_phone,
              v.name AS vehicle_name, v.registration_number, l.name AS pickup_location_name
       FROM payments p
       JOIN bookings b ON p.booking_id = b.id
       JOIN users u ON p.customer_id = u.id
       JOIN vehicles v ON b.vehicle_id = v.id
       JOIN rental_locations l ON b.pickup_location_id = l.id
       WHERE p.id = ?`,
    )
    .get(req.params.id) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Receipt not found.' });
    return;
  }
  if (String(row.customer_id) !== req.user!.id && req.user!.role !== 'ADMIN') {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }

  const payment = mapPaymentRow(row);
  const refundRows = db
    .prepare('SELECT * FROM refunds WHERE payment_id = ? ORDER BY created_at DESC')
    .all(payment.id) as Array<Record<string, unknown>>;
  payment.refunds = refundRows.map(mapRefundRow);

  res.json({
    receipt: {
      payment,
      bookingCode: String(row.booking_code),
      bookingStatus: String(row.booking_status),
      pickupAt: String(row.pickup_at),
      returnAt: String(row.return_at),
      rentalDays: Number(row.rental_days),
      customerPhone: String(row.customer_phone),
      registrationNumber: String(row.registration_number),
      pickupLocationName: String(row.pickup_location_name),
      prototypeDisclaimer: 'College Prototype Simulation — Not a live banking/tax invoice.',
    },
  });
});

customerRouter.get('/bookings/:id/receipt', requireAuth, (req: AuthenticatedRequest, res) => {
  const row = db
    .prepare(
      `SELECT b.*, u.full_name AS customer_name, u.email AS customer_email, u.phone AS customer_phone,
              v.name AS vehicle_name, v.registration_number, l.name AS pickup_location_name
       FROM bookings b
       JOIN users u ON b.customer_id = u.id
       JOIN vehicles v ON b.vehicle_id = v.id
       JOIN rental_locations l ON b.pickup_location_id = l.id
       WHERE b.id = ?`,
    )
    .get(req.params.id) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Receipt not found.' });
    return;
  }
  if (String(row.customer_id) !== req.user!.id && req.user!.role !== 'ADMIN') {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }

  const payRow = db
    .prepare('SELECT * FROM payments WHERE booking_id = ? ORDER BY created_at DESC LIMIT 1')
    .get(String(row.id)) as Record<string, unknown> | undefined;

  let payment: Payment;
  if (payRow) {
    payment = mapPaymentRow({
      ...payRow,
      booking_code: row.booking_code,
      customer_name: row.customer_name,
      customer_email: row.customer_email,
      vehicle_name: row.vehicle_name,
    });
    const refundRows = db
      .prepare('SELECT * FROM refunds WHERE payment_id = ? ORDER BY created_at DESC')
      .all(payment.id) as Array<Record<string, unknown>>;
    payment.refunds = refundRows.map(mapRefundRow);
  } else {
    const returnRow = db
      .prepare('SELECT * FROM return_records WHERE booking_id = ?')
      .get(String(row.id)) as Record<string, unknown> | undefined;
    const lateCharges = returnRow ? Number(returnRow.late_fee_charges ?? 0) : 0;
    const damageCharges = returnRow ? Number(returnRow.damage_charges ?? 0) : 0;
    const finalSettlement = returnRow
      ? Number(returnRow.final_settlement_amount)
      : Number(row.total_estimated_amount);
    payment = {
      id: `pay-summary-${String(row.id)}`,
      transactionRef: `TXN-${String(row.booking_code)}`,
      bookingId: String(row.id),
      bookingCode: String(row.booking_code),
      customerId: String(row.customer_id),
      customerName: String(row.customer_name),
      customerEmail: String(row.customer_email),
      vehicleName: String(row.vehicle_name),
      paymentMethod: 'CASH_RECORD',
      baseRentalAmount: Number(row.base_amount),
      securityDeposit: Number(row.security_deposit),
      additionalCharges: Number(row.additional_charges ?? 0),
      lateReturnCharges: lateCharges,
      damageCharges,
      discountAmount: Number(row.discount_amount ?? 0),
      finalAmount: finalSettlement,
      status: String(row.status) === 'Completed' ? 'Completed' : 'Pending',
      simulationNote: 'Settlement summary generated from booking record.',
      paidAt: row.returned_at ? String(row.returned_at) : String(row.updated_at),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
      refunds: [],
    };
  }

  res.json({
    receipt: {
      payment,
      bookingCode: String(row.booking_code),
      bookingStatus: String(row.status),
      pickupAt: String(row.pickup_at),
      returnAt: String(row.return_at),
      rentalDays: Number(row.rental_days),
      customerPhone: String(row.customer_phone),
      registrationNumber: String(row.registration_number),
      pickupLocationName: String(row.pickup_location_name),
      prototypeDisclaimer: 'College Prototype Simulation — Not a live banking/tax invoice.',
    },
  });
});

customerRouter.get('/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30')
    .all(req.user!.id) as Array<Record<string, unknown>>;
  res.json({ notifications: rows.map(mapNotificationRow) });
});

customerRouter.post('/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(
    req.params.id,
    req.user!.id,
  );
  res.json({ ok: true });
});

customerRouter.post('/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user!.id);
  res.json({ ok: true });
});

customerRouter.post('/vehicles/:id/reviews', requireAuth, (req: AuthenticatedRequest, res) => {
  const vehicle = db
    .prepare("SELECT id FROM vehicles WHERE id = ? AND status != 'Inactive'")
    .get(req.params.id) as { id: string } | undefined;

  if (!vehicle) {
    res.status(404).json({ error: 'Vehicle not found.' });
    return;
  }

  const body = req.body as {
    rating?: unknown;
    title?: unknown;
    comment?: unknown;
  };

  const validation = validateReviewInput(body);
  if (!validation.valid) {
    res.status(400).json({ error: validation.error });
    return;
  }

  const userId = req.user!.id;
  const verifiedRow = db
    .prepare(
      `SELECT 1 FROM bookings
       WHERE customer_id = ? AND vehicle_id = ? AND status IN ('Active', 'Returned', 'Completed')
       LIMIT 1`,
    )
    .get(userId, vehicle.id);
  const isVerifiedRenter = verifiedRow ? 1 : 0;

  const existing = db
    .prepare('SELECT id FROM vehicle_reviews WHERE vehicle_id = ? AND user_id = ?')
    .get(vehicle.id, userId) as { id: string } | undefined;

  const now = new Date().toISOString();
  const reviewId = existing ? existing.id : `rev-${crypto.randomUUID()}`;

  if (existing) {
    db.prepare(
      `UPDATE vehicle_reviews
       SET author_name = ?, rating = ?, title = ?, comment = ?, is_verified_renter = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      req.user!.fullName,
      validation.rating,
      validation.title,
      validation.comment,
      isVerifiedRenter,
      now,
      reviewId,
    );
  } else {
    db.prepare(
      `INSERT INTO vehicle_reviews (
        id, vehicle_id, user_id, author_name, rating, title, comment, is_verified_renter, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      reviewId,
      vehicle.id,
      userId,
      req.user!.fullName,
      validation.rating,
      validation.title,
      validation.comment,
      isVerifiedRenter,
      now,
      now,
    );
  }

  const savedRow = db
    .prepare('SELECT * FROM vehicle_reviews WHERE id = ?')
    .get(reviewId) as Record<string, unknown>;
  const allRows = db
    .prepare('SELECT rating FROM vehicle_reviews WHERE vehicle_id = ?')
    .all(vehicle.id) as Array<{ rating: number }>;

  res.status(existing ? 200 : 201).json({
    message: existing ? 'Your review has been updated.' : 'Thank you! Your review has been published.',
    review: mapVehicleReviewRow(savedRow),
    summary: summarizeVehicleReviews(allRows),
  });
});

customerRouter.delete('/vehicles/:id/reviews/:reviewId', requireAuth, (req: AuthenticatedRequest, res) => {
  const row = db
    .prepare('SELECT id, vehicle_id, user_id FROM vehicle_reviews WHERE id = ? AND vehicle_id = ?')
    .get(req.params.reviewId, req.params.id) as
    | { id: string; vehicle_id: string; user_id: string | null }
    | undefined;

  if (!row) {
    res.status(404).json({ error: 'Review not found.' });
    return;
  }

  if (row.user_id !== req.user!.id && req.user!.role !== 'ADMIN') {
    res.status(403).json({ error: 'You can only delete your own review.' });
    return;
  }

  db.prepare('DELETE FROM vehicle_reviews WHERE id = ?').run(row.id);

  const allRows = db
    .prepare('SELECT rating FROM vehicle_reviews WHERE vehicle_id = ?')
    .all(row.vehicle_id) as Array<{ rating: number }>;

  res.json({
    message: 'Review deleted.',
    summary: summarizeVehicleReviews(allRows),
  });
});

customerRouter.get('/customer/inquiries', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT * FROM contact_inquiries
       WHERE user_id = ? OR LOWER(email) = LOWER(?)
       ORDER BY created_at DESC LIMIT 30`,
    )
    .all(req.user!.id, req.user!.email) as Array<Record<string, unknown>>;
  res.json({ inquiries: rows.map(mapSupportInquiryRow) });
});

customerRouter.get('/customer/extensions', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT r.*, b.booking_code, v.name AS vehicle_name
       FROM rental_extension_requests r
       JOIN bookings b ON r.booking_id = b.id
       JOIN vehicles v ON b.vehicle_id = v.id
       WHERE r.customer_id = ?
       ORDER BY r.created_at DESC`,
    )
    .all(req.user!.id) as Array<Record<string, unknown>>;
  res.json({ extensionRequests: rows.map(mapExtensionRequestRow) });
});

customerRouter.post('/bookings/:id/extension-request', requireAuth, (req: AuthenticatedRequest, res) => {
  if (req.user!.role !== 'CUSTOMER') {
    res.status(403).json({ error: 'Only customer accounts can request rental extensions.' });
    return;
  }

  const { requestedReturnAt, reason } = req.body as {
    requestedReturnAt?: string;
    reason?: string;
  };

  if (!requestedReturnAt || !Number.isFinite(Date.parse(requestedReturnAt))) {
    res.status(400).json({ error: 'Enter a valid new return date and time.' });
    return;
  }

  const booking = db
    .prepare(
      `SELECT b.*, v.name AS vehicle_name, v.price_per_day, v.security_deposit
       FROM bookings b
       JOIN vehicles v ON b.vehicle_id = v.id
       WHERE b.id = ?`,
    )
    .get(req.params.id) as Record<string, unknown> | undefined;

  if (!booking) {
    res.status(404).json({ error: 'Booking not found.' });
    return;
  }
  if (String(booking.customer_id) !== req.user!.id) {
    res.status(403).json({ error: 'You can only request extensions for your own bookings.' });
    return;
  }

  const bStatus = String(booking.status);
  if (!['Approved', 'Pickup Confirmed', 'Active'].includes(bStatus)) {
    res.status(400).json({
      error: `Extensions are only available for Approved, Pickup Confirmed, or Active rentals (current: ${bStatus}).`,
    });
    return;
  }

  const pendingExisting = db
    .prepare("SELECT id FROM rental_extension_requests WHERE booking_id = ? AND status = 'Pending'")
    .get(req.params.id);
  if (pendingExisting) {
    res.status(409).json({
      error: 'An extension request is already pending review for this booking.',
    });
    return;
  }

  const pickupMs = Date.parse(String(booking.pickup_at));
  const currentReturnMs = Date.parse(String(booking.return_at));
  const requestedReturnMs = Date.parse(requestedReturnAt);

  if (requestedReturnMs <= currentReturnMs) {
    res.status(400).json({ error: 'New return date/time must be after your current scheduled return.' });
    return;
  }

  const totalHours = (requestedReturnMs - pickupMs) / (1000 * 60 * 60);
  const newTotalDays = Math.max(1, Math.ceil(totalHours / 24));
  if (newTotalDays > 60) {
    res.status(400).json({ error: 'Extended rental duration cannot exceed 60 total days.' });
    return;
  }

  const overlap = db
    .prepare(
      `SELECT id FROM bookings
       WHERE vehicle_id = ? AND id != ?
         AND status IN ('Pending', 'Approved', 'Pickup Confirmed', 'Active', 'Returned')
         AND pickup_at < ? AND return_at > ?
       LIMIT 1`,
    )
    .get(
      String(booking.vehicle_id),
      req.params.id,
      new Date(requestedReturnMs).toISOString(),
      String(booking.return_at),
    );
  if (overlap) {
    res.status(409).json({
      error: 'Vehicle has another confirmed/pending reservation during the requested extension window.',
    });
    return;
  }

  let addonIds: string[] = [];
  try {
    const parsedAddons = JSON.parse(String(booking.optional_charges_json ?? '[]')) as Array<{ id?: string }>;
    addonIds = parsedAddons.map((a) => String(a.id ?? '')).filter(Boolean);
  } catch {
    addonIds = [];
  }

  const currentDays = Number(booking.rental_days);
  const additionalDays = Math.max(1, newTotalDays - currentDays);
  const currentBreakdown = calculateRentalBreakdown({
    pricePerDay: Number(booking.price_per_day),
    securityDeposit: Number(booking.security_deposit),
    rentalDays: currentDays,
    optionalAddonIds: addonIds,
  });
  const preservedReferralDiscount = Math.max(
    0,
    Number(booking.discount_amount ?? 0) - currentBreakdown.multiDayDiscountAmount,
  );
  const newBreakdown = calculateRentalBreakdown({
    pricePerDay: Number(booking.price_per_day),
    securityDeposit: Number(booking.security_deposit),
    rentalDays: newTotalDays,
    optionalAddonIds: addonIds,
    referralDiscountAmount: preservedReferralDiscount,
  });
  const additionalAmount = Math.max(
    0,
    Math.round(newBreakdown.totalPayableAtBooking - Number(booking.total_estimated_amount)),
  );

  const extId = `ext-${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  const normalizedRequestedIso = new Date(requestedReturnMs).toISOString();

  runTransaction(() => {
    db.prepare(
      `INSERT INTO rental_extension_requests (
        id, booking_id, customer_id, current_return_at, requested_return_at,
        additional_days, additional_amount, reason, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?, ?)`,
    ).run(
      extId,
      req.params.id,
      req.user!.id,
      String(booking.return_at),
      normalizedRequestedIso,
      additionalDays,
      additionalAmount,
      reason ? reason.trim().slice(0, 300) : null,
      now,
      now,
    );

    db.prepare(
      'INSERT INTO notifications (id, user_id, title, message, type, is_read, related_id, created_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)',
    ).run(
      `ntf-${crypto.randomUUID()}`,
      req.user!.id,
      'Rental Extension Request Submitted',
      `Extension request (+${additionalDays} day${additionalDays === 1 ? '' : 's'}) for ${String(booking.booking_code)} sent to hub operations.`,
      'info',
      req.params.id,
      now,
    );
  });

  const saved = db
    .prepare(
      `SELECT r.*, b.booking_code, v.name AS vehicle_name
       FROM rental_extension_requests r
       JOIN bookings b ON r.booking_id = b.id
       JOIN vehicles v ON b.vehicle_id = v.id
       WHERE r.id = ?`,
    )
    .get(extId) as Record<string, unknown>;

  res.status(201).json({
    message: 'Extension request submitted for hub approval.',
    extensionRequest: mapExtensionRequestRow(saved),
  });
});


