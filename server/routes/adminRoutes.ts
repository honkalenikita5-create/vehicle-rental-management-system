import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import {
  INSPECTION_UPLOADS_DIR,
  KYC_UPLOADS_DIR,
  VEHICLE_UPLOADS_DIR,
  attachSupportedLocations,
  db,
  ensureVehiclePriceHistory,
  getCustomerKycData,
  mapBookingRow,
  mapExtensionRequestRow,
  mapKycAccessLogRow,
  mapLicenceRow,
  mapLocationRow,
  mapMaintenanceRow,
  mapPaymentRow,
  mapPickupRow,
  mapRefundRow,
  mapReturnRow,
  mapSupportInquiryRow,
  mapUserRow,
  mapVehicleRow,
  mapVehicleTransferRow,
  recordKycAccessLog,
  restoreRedeemedReferralIfAny,
  runTransaction,
  unlockReferralRewardOnFirstRental,
  upsertTodayVehiclePrice,
} from '../db.ts';
import { requireAuth, requireRole, type AuthenticatedRequest } from '../auth.ts';
import {
  calculateLateFee,
  calculateRentalBreakdown,
  validatePreTripInspectionInput,
} from '../../src/shared/validation.ts';
import { KYC_DOC_META } from '../../src/shared/kyc.ts';
import {
  DEFAULT_HUB_CATEGORIES,
  buildGeneratedHubCode,
  parseHubCategories,
} from '../../src/shared/hubMap.ts';
import {
  formatBusinessHours,
  validateHubBusinessHours,
} from '../../src/shared/hubHours.ts';
import { inferStateFromCity } from '../../src/shared/indiaLocations.ts';
import type { DamageClaimStatus, SmartFleetInsights, VehicleSpecs } from '../../src/shared/types.ts';

export const adminRouter = Router();

adminRouter.use(requireAuth, requireRole('ADMIN'));

const ALLOWED_IMG_MIMES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

function enrichAdminBooking(row: Record<string, unknown>) {
  const booking = mapBookingRow(row);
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

adminRouter.get('/stats', (_req, res) => {
  const totalVehicles = (db.prepare("SELECT COUNT(*) as c FROM vehicles WHERE status != 'Inactive'").get() as { c: number }).c;
  const availableVehicles = (db.prepare("SELECT COUNT(*) as c FROM vehicles WHERE status = 'Available'").get() as { c: number }).c;
  const rentedVehicles = (db.prepare("SELECT COUNT(*) as c FROM vehicles WHERE status = 'Rented'").get() as { c: number }).c;
  const maintenanceVehicles = (db.prepare("SELECT COUNT(*) as c FROM vehicles WHERE status = 'Maintenance'").get() as { c: number }).c;
  const totalCustomers = (db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'CUSTOMER'").get() as { c: number }).c;
  const totalBookings = (db.prepare('SELECT COUNT(*) as c FROM bookings').get() as { c: number }).c;
  const pendingBookings = (db.prepare("SELECT COUNT(*) as c FROM bookings WHERE status = 'Pending'").get() as { c: number }).c;
  const activeBookings = (
    db.prepare("SELECT COUNT(*) as c FROM bookings WHERE status IN ('Pickup Confirmed', 'Active', 'Returned')").get() as {
      c: number;
    }
  ).c;
  const completedBookings = (db.prepare("SELECT COUNT(*) as c FROM bookings WHERE status = 'Completed'").get() as { c: number }).c;

  const revRow = db
    .prepare("SELECT COALESCE(SUM(final_amount), 0) as total FROM payments WHERE status = 'Completed'")
    .get() as { total: number };
  const pendPayRow = db
    .prepare("SELECT COUNT(*) as cnt, COALESCE(SUM(final_amount), 0) as total FROM payments WHERE status = 'Pending'")
    .get() as { cnt: number; total: number };

  const monthlyRows = db
    .prepare(
      `SELECT substr(created_at, 1, 7) AS month,
              COALESCE(SUM(CASE WHEN status = 'Completed' THEN final_amount ELSE 0 END), 0) AS revenue,
              COUNT(*) AS bookings
       FROM payments
       GROUP BY substr(created_at, 1, 7)
       ORDER BY month ASC
       LIMIT 12`,
    )
    .all() as Array<{ month: string; revenue: number; bookings: number }>;

  const catRows = db
    .prepare(
      `SELECT c.name AS category,
              COUNT(v.id) AS count,
              SUM(CASE WHEN v.status = 'Rented' THEN 1 ELSE 0 END) AS rented
       FROM vehicle_categories c
       LEFT JOIN vehicles v ON v.category_slug = c.slug AND v.status != 'Inactive'
       GROUP BY c.id
       ORDER BY c.sort_order ASC`,
    )
    .all() as Array<{ category: string; count: number; rented: number }>;

  const recentBookings = (
    db
      .prepare(
        `SELECT b.*, v.name AS vehicle_name, v.brand AS vehicle_brand, v.model AS vehicle_model,
                v.images_json AS vehicle_images_json, v.registration_number AS vehicle_registration_number,
                v.price_per_day AS vehicle_price_per_day,
                u.full_name AS customer_name, u.email AS customer_email, u.phone AS customer_phone,
                l.name AS pickup_location_name, l.city AS pickup_location_city, l.address AS pickup_location_address,
                l.hours AS pickup_location_hours, l.phone AS pickup_location_phone
         FROM bookings b
         JOIN vehicles v ON b.vehicle_id = v.id
         JOIN users u ON b.customer_id = u.id
         JOIN rental_locations l ON b.pickup_location_id = l.id
         ORDER BY b.created_at DESC LIMIT 6`,
      )
      .all() as Array<Record<string, unknown>>
  ).map(enrichAdminBooking);

  const recentCustomers = (
    db
      .prepare(
        "SELECT id, full_name, email, phone, role, is_active, created_at, updated_at FROM users WHERE role = 'CUSTOMER' ORDER BY created_at DESC LIMIT 6",
      )
      .all() as Array<Record<string, unknown>>
  ).map(mapUserRow);

  const utilizationRate = totalVehicles > 0 ? Math.round((rentedVehicles / totalVehicles) * 100) : 0;
  const pendingLicenceVerifications = (
    db
      .prepare(
        `SELECT COUNT(*) AS c FROM (
           SELECT user_id FROM driving_licences WHERE status = 'Pending'
           UNION
           SELECT customer_id AS user_id FROM kyc_documents WHERE verification_status IN ('Submitted', 'Under Review')
         )`,
      )
      .get() as { c: number }
  ).c;

  res.json({
    stats: {
      totalVehicles,
      availableVehicles,
      rentedVehicles,
      maintenanceVehicles,
      totalCustomers,
      totalBookings,
      pendingBookings,
      activeBookings,
      completedBookings,
      totalRevenue: Number(revRow.total),
      pendingPaymentsCount: Number(pendPayRow.cnt),
      pendingPaymentsAmount: Number(pendPayRow.total),
      monthlyRevenue: monthlyRows,
      categoryDistribution: catRows,
      utilizationRate,
      pendingLicenceVerifications,
    },
    recentBookings,
    recentCustomers,
  });
});

function resolveValidIndianState(stateInput?: string | null, cityFallback?: string): string | null {
  const trimmed = (stateInput ?? '').trim();
  if (trimmed) {
    const matched = db
      .prepare('SELECT name FROM indian_states WHERE LOWER(name) = LOWER(?) OR LOWER(code) = LOWER(?) LIMIT 1')
      .get(trimmed, trimmed) as { name: string } | undefined;
    return matched ? matched.name : null;
  }
  if (cityFallback && cityFallback.trim()) {
    return inferStateFromCity(cityFallback.trim());
  }
  return null;
}

function ensureCityInCatalog(stateName: string, cityName: string, isMajor = false): void {
  const existing = db
    .prepare('SELECT id FROM indian_cities WHERE LOWER(state_name) = LOWER(?) AND LOWER(city_name) = LOWER(?) LIMIT 1')
    .get(stateName, cityName);
  if (existing) return;

  const now = new Date().toISOString();
  const slug = cityName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 20);
  const id = `city-${slug || 'custom'}-${crypto.randomUUID().slice(0, 6)}`;
  db.prepare(
    'INSERT OR IGNORE INTO indian_cities (id, state_name, city_name, is_major, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(id, stateName, cityName, isMajor ? 1 : 0, now, now);
}

function extractPinCode(pinInput?: string | null, address?: string, fallback = '560001'): string {
  const raw = (pinInput ?? '').trim();
  if (/^\d{6}$/.test(raw)) return raw;
  const fromAddr = (address ?? '').match(/\b(\d{6})\b/);
  if (fromAddr?.[1]) return fromAddr[1];
  return fallback;
}

// Admin Pickup Locations & Supported Cities CRUD
adminRouter.get('/locations', (_req, res) => {
  const rows = db
    .prepare(
      `SELECT l.*,
              (SELECT COUNT(*) FROM vehicle_locations vl WHERE vl.location_id = l.id) AS vehicle_count,
              (SELECT COUNT(*) FROM bookings b WHERE b.pickup_location_id = l.id) AS booking_count
       FROM rental_locations l
       ORDER BY COALESCE(l.is_archived, 0) ASC, l.is_active DESC, l.state ASC, l.city ASC, l.name ASC`,
    )
    .all() as Array<Record<string, unknown>>;

  const locations = rows.map((r) => ({
    ...mapLocationRow(r),
    vehicleCount: Number(r.vehicle_count ?? 0),
    bookingCount: Number(r.booking_count ?? 0),
  }));
  res.json({ locations });
});

adminRouter.post('/locations/cities', (req, res) => {
  const { state, city, major } = req.body as {
    state?: string;
    city?: string;
    major?: boolean;
  };
  const resolvedState = resolveValidIndianState(state);
  if (!resolvedState) {
    res.status(400).json({ error: 'Please select a valid Indian State or Union Territory.' });
    return;
  }
  const cleanCity = (city ?? '').trim();
  if (cleanCity.length < 2 || cleanCity.length > 100) {
    res.status(400).json({ error: 'City name must be between 2 and 100 characters.' });
    return;
  }

  ensureCityInCatalog(resolvedState, cleanCity, Boolean(major));
  const row = db
    .prepare('SELECT id, state_name, city_name, is_major FROM indian_cities WHERE LOWER(state_name) = LOWER(?) AND LOWER(city_name) = LOWER(?) LIMIT 1')
    .get(resolvedState, cleanCity) as { id: string; state_name: string; city_name: string; is_major: number };

  res.status(201).json({
    city: {
      id: row.id,
      state: row.state_name,
      city: row.city_name,
      major: Boolean(row.is_major),
      supported: true,
    },
  });
});

adminRouter.post('/locations', (req, res) => {
  const body = req.body as {
    name?: string;
    branchName?: string;
    hubName?: string;
    hubCode?: string;
    state?: string;
    city?: string;
    district?: string;
    address?: string;
    completeAddress?: string;
    pinCode?: string;
    hours?: string;
    openingTime?: string;
    closingTime?: string;
    operatingDays?: string;
    businessHours?: string;
    phone?: string;
    contactNumber?: string;
    availableVehicleCategories?: string[] | string;
    isActive?: boolean;
    isDemo?: boolean;
    lat?: number | null;
    lng?: number | null;
  };

  const trimmedName = (body.name ?? body.branchName ?? body.hubName ?? '').trim();
  const trimmedCity = (body.city ?? '').trim();
  const trimmedDistrict = (body.district ?? trimmedCity).trim() || trimmedCity;
  const trimmedAddress = (body.address ?? body.completeAddress ?? '').trim();
  const hoursValidation = validateHubBusinessHours({
    openingTime: body.openingTime ?? '06:00',
    closingTime: body.closingTime ?? '23:00',
    operatingDays: body.operatingDays ?? 'Mon – Sun',
  });
  if (!hoursValidation.valid) {
    res.status(400).json({ error: hoursValidation.error });
    return;
  }
  const { openingTime, closingTime, operatingDays } = hoursValidation;
  const computedBusinessHours =
    body.businessHours && body.businessHours.trim()
      ? body.businessHours.trim()
      : formatBusinessHours({ openingTime, closingTime, operatingDays });
  const trimmedHours = (body.hours && body.hours.trim() ? body.hours : computedBusinessHours).trim();
  const trimmedPhone = (body.phone ?? body.contactNumber ?? '').trim();

  if (trimmedName.length < 2 || trimmedCity.length < 2 || trimmedAddress.length < 5) {
    res.status(400).json({ error: 'Hub name, city, and full street address are required.' });
    return;
  }
  if (trimmedHours.length < 3 || trimmedPhone.length < 6) {
    res.status(400).json({ error: 'Operating hours and hub contact phone are required.' });
    return;
  }

  const resolvedState = resolveValidIndianState(body.state, trimmedCity);
  if (!resolvedState) {
    res.status(400).json({ error: `Unsupported Indian State or Union Territory: ${body.state ?? ''}` });
    return;
  }
  if (body.pinCode !== undefined && body.pinCode.trim().length > 0 && !/^\d{6}$/.test(body.pinCode.trim())) {
    res.status(400).json({ error: 'PIN code must be a valid 6-digit Indian postal code.' });
    return;
  }

  const hasLat = body.lat !== undefined && body.lat !== null && String(body.lat).trim() !== '';
  const hasLng = body.lng !== undefined && body.lng !== null && String(body.lng).trim() !== '';
  if ((hasLat && !hasLng) || (!hasLat && hasLng)) {
    res.status(400).json({ error: 'Both latitude and longitude must be provided together.' });
    return;
  }
  const latVal = hasLat ? Number(body.lat) : null;
  const lngVal = hasLng ? Number(body.lng) : null;
  if (latVal !== null && (!Number.isFinite(latVal) || latVal < -90 || latVal > 90)) {
    res.status(400).json({ error: 'Latitude must be between -90 and 90.' });
    return;
  }
  if (lngVal !== null && (!Number.isFinite(lngVal) || lngVal < -180 || lngVal > 180)) {
    res.status(400).json({ error: 'Longitude must be between -180 and 180.' });
    return;
  }

  const dup = db
    .prepare('SELECT id FROM rental_locations WHERE LOWER(name) = LOWER(?)')
    .get(trimmedName);
  if (dup) {
    res.status(409).json({ error: `A pickup location named "${trimmedName}" already exists.` });
    return;
  }

  const now = new Date().toISOString();
  const id = `loc-${crypto.randomUUID().slice(0, 8)}`;
  const normalizedHubCode = body.hubCode && body.hubCode.trim()
    ? body.hubCode.trim().toUpperCase()
    : buildGeneratedHubCode(trimmedCity, id);

  if (normalizedHubCode.length < 3 || normalizedHubCode.length > 32) {
    res.status(400).json({ error: 'Hub code must be between 3 and 32 characters.' });
    return;
  }

  const dupCode = db
    .prepare('SELECT id FROM rental_locations WHERE LOWER(hub_code) = LOWER(?)')
    .get(normalizedHubCode);
  if (dupCode) {
    res.status(409).json({ error: `Hub code "${normalizedHubCode}" is already assigned to another hub.` });
    return;
  }

  const categoriesList = parseHubCategories(body.availableVehicleCategories);
  const categoriesCsv =
    categoriesList.length > 0 ? categoriesList.join(',') : DEFAULT_HUB_CATEGORIES;

  const activeFlag = body.isActive === false ? 0 : 1;
  const demoFlag = body.isDemo === true ? 1 : 0;
  const resolvedPin = extractPinCode(body.pinCode, trimmedAddress);

  runTransaction(() => {
    ensureCityInCatalog(resolvedState, trimmedCity, false);
    db.prepare(
      `INSERT INTO rental_locations (
        id, hub_code, state, name, city, district, address, pin_code, hours,
        opening_time, closing_time, operating_days, business_hours, phone, available_vehicle_categories,
        lat, lng, is_active, is_demo, is_archived, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    ).run(
      id,
      normalizedHubCode,
      resolvedState,
      trimmedName,
      trimmedCity,
      trimmedDistrict,
      trimmedAddress,
      resolvedPin,
      trimmedHours,
      openingTime,
      closingTime,
      operatingDays,
      computedBusinessHours,
      trimmedPhone,
      categoriesCsv,
      latVal,
      lngVal,
      activeFlag,
      demoFlag,
      now,
      now,
    );
  });

  const row = db
    .prepare(
      `SELECT l.*, 0 AS vehicle_count, 0 AS booking_count
       FROM rental_locations l
       WHERE l.id = ?`,
    )
    .get(id) as Record<string, unknown>;
  const mapped = {
    ...mapLocationRow(row),
    vehicleCount: 0,
    bookingCount: 0,
  };
  res.status(201).json({ location: mapped, hub: mapped });
});

adminRouter.put('/locations/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM rental_locations WHERE id = ?').get(req.params.id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Pickup location not found.' });
    return;
  }

  const body = req.body as {
    name?: string;
    branchName?: string;
    hubName?: string;
    hubCode?: string;
    state?: string;
    city?: string;
    district?: string;
    address?: string;
    completeAddress?: string;
    pinCode?: string;
    hours?: string;
    openingTime?: string;
    closingTime?: string;
    operatingDays?: string;
    businessHours?: string;
    phone?: string;
    contactNumber?: string;
    availableVehicleCategories?: string[] | string;
    isActive?: boolean;
    isDemo?: boolean;
    lat?: number | null;
    lng?: number | null;
  };

  const nextName = (body.name ?? body.branchName ?? body.hubName ?? String(existing.name)).trim();
  const nextCity = (body.city ?? String(existing.city)).trim();
  const nextDistrict =
    (body.district ?? (existing.district ? String(existing.district) : nextCity)).trim() || nextCity;
  const nextAddress = (body.address ?? body.completeAddress ?? String(existing.address)).trim();
  const hoursValidation = validateHubBusinessHours({
    openingTime: body.openingTime ?? String(existing.opening_time ?? '06:00'),
    closingTime: body.closingTime ?? String(existing.closing_time ?? '23:00'),
    operatingDays: body.operatingDays ?? String(existing.operating_days ?? 'Mon – Sun'),
  });
  if (!hoursValidation.valid) {
    res.status(400).json({ error: hoursValidation.error });
    return;
  }
  const {
    openingTime: nextOpeningTime,
    closingTime: nextClosingTime,
    operatingDays: nextOperatingDays,
  } = hoursValidation;
  const nextBusinessHours =
    body.businessHours && body.businessHours.trim()
      ? body.businessHours.trim()
      : formatBusinessHours({
          openingTime: nextOpeningTime,
          closingTime: nextClosingTime,
          operatingDays: nextOperatingDays,
        });
  const nextHours = (body.hours && body.hours.trim() ? body.hours : nextBusinessHours).trim();
  const nextPhone = (body.phone ?? body.contactNumber ?? String(existing.phone)).trim();
  const nextActive = body.isActive !== undefined ? (body.isActive ? 1 : 0) : Number(existing.is_active);
  const nextDemo = body.isDemo !== undefined ? (body.isDemo ? 1 : 0) : Number(existing.is_demo ?? 0);
  const nextArchived = body.isActive === true ? 0 : Number(existing.is_archived ?? 0);

  if (nextName.length < 2 || nextCity.length < 2 || nextAddress.length < 5) {
    res.status(400).json({ error: 'Hub name, city, and full street address are required.' });
    return;
  }
  if (nextHours.length < 3 || nextPhone.length < 6) {
    res.status(400).json({ error: 'Operating hours and hub contact phone are required.' });
    return;
  }

  const stateInput = body.state !== undefined ? body.state : String(existing.state ?? '');
  const resolvedState = resolveValidIndianState(stateInput, nextCity);
  if (!resolvedState) {
    res.status(400).json({ error: `Unsupported Indian State or Union Territory: ${stateInput}` });
    return;
  }
  if (body.pinCode !== undefined && body.pinCode.trim().length > 0 && !/^\d{6}$/.test(body.pinCode.trim())) {
    res.status(400).json({ error: 'PIN code must be a valid 6-digit Indian postal code.' });
    return;
  }

  const nextPin = extractPinCode(
    body.pinCode ?? (existing.pin_code ? String(existing.pin_code) : undefined),
    nextAddress,
    String(existing.pin_code ?? '560001'),
  );

  const dup = db
    .prepare('SELECT id FROM rental_locations WHERE LOWER(name) = LOWER(?) AND id != ?')
    .get(nextName, req.params.id);
  if (dup) {
    res.status(409).json({ error: `Another pickup location is already named "${nextName}".` });
    return;
  }

  const nextHubCode =
    body.hubCode !== undefined && body.hubCode.trim()
      ? body.hubCode.trim().toUpperCase()
      : existing.hub_code
        ? String(existing.hub_code)
        : buildGeneratedHubCode(nextCity, req.params.id);

  if (nextHubCode.length < 3 || nextHubCode.length > 32) {
    res.status(400).json({ error: 'Hub code must be between 3 and 32 characters.' });
    return;
  }

  const dupCode = db
    .prepare('SELECT id FROM rental_locations WHERE LOWER(hub_code) = LOWER(?) AND id != ?')
    .get(nextHubCode, req.params.id);
  if (dupCode) {
    res.status(409).json({ error: `Hub code "${nextHubCode}" is already assigned to another hub.` });
    return;
  }

  const nextLat =
    body.lat !== undefined
      ? body.lat !== null && String(body.lat).trim() !== ''
        ? Number(body.lat)
        : null
      : existing.lat !== null && existing.lat !== undefined
        ? Number(existing.lat)
        : null;
  const nextLng =
    body.lng !== undefined
      ? body.lng !== null && String(body.lng).trim() !== ''
        ? Number(body.lng)
        : null
      : existing.lng !== null && existing.lng !== undefined
        ? Number(existing.lng)
        : null;

  if ((nextLat !== null && nextLng === null) || (nextLat === null && nextLng !== null)) {
    res.status(400).json({ error: 'Both latitude and longitude must be provided together.' });
    return;
  }
  if (nextLat !== null && (!Number.isFinite(nextLat) || nextLat < -90 || nextLat > 90)) {
    res.status(400).json({ error: 'Latitude must be between -90 and 90.' });
    return;
  }
  if (nextLng !== null && (!Number.isFinite(nextLng) || nextLng < -180 || nextLng > 180)) {
    res.status(400).json({ error: 'Longitude must be between -180 and 180.' });
    return;
  }

  const nextCategoriesList =
    body.availableVehicleCategories !== undefined
      ? parseHubCategories(body.availableVehicleCategories)
      : parseHubCategories(String(existing.available_vehicle_categories ?? DEFAULT_HUB_CATEGORIES));
  const nextCategoriesCsv =
    nextCategoriesList.length > 0 ? nextCategoriesList.join(',') : DEFAULT_HUB_CATEGORIES;

  const now = new Date().toISOString();
  runTransaction(() => {
    ensureCityInCatalog(resolvedState, nextCity, false);
    db.prepare(
      `UPDATE rental_locations
       SET hub_code = ?, state = ?, name = ?, city = ?, district = ?, address = ?, pin_code = ?,
           hours = ?, opening_time = ?, closing_time = ?, operating_days = ?, business_hours = ?,
           phone = ?, available_vehicle_categories = ?,
           lat = ?, lng = ?, is_active = ?, is_demo = ?, is_archived = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      nextHubCode,
      resolvedState,
      nextName,
      nextCity,
      nextDistrict,
      nextAddress,
      nextPin,
      nextHours,
      nextOpeningTime,
      nextClosingTime,
      nextOperatingDays,
      nextBusinessHours,
      nextPhone,
      nextCategoriesCsv,
      nextLat,
      nextLng,
      nextActive,
      nextDemo,
      nextArchived,
      now,
      req.params.id,
    );
  });

  const row = db
    .prepare(
      `SELECT l.*,
              (SELECT COUNT(*) FROM vehicle_locations vl WHERE vl.location_id = l.id) AS vehicle_count,
              (SELECT COUNT(*) FROM bookings b WHERE b.pickup_location_id = l.id) AS booking_count
       FROM rental_locations l
       WHERE l.id = ?`,
    )
    .get(req.params.id) as Record<string, unknown>;

  const mapped = {
    ...mapLocationRow(row),
    vehicleCount: Number(row.vehicle_count ?? 0),
    bookingCount: Number(row.booking_count ?? 0),
  };
  res.json({ location: mapped, hub: mapped });
});

adminRouter.patch('/locations/:id/status', (req, res) => {
  const existing = db.prepare('SELECT * FROM rental_locations WHERE id = ?').get(req.params.id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Pickup location not found.' });
    return;
  }

  const { isActive } = req.body as { isActive?: boolean };
  if (typeof isActive !== 'boolean') {
    res.status(400).json({ error: 'isActive boolean status is required.' });
    return;
  }

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE rental_locations
     SET is_active = ?, is_archived = CASE WHEN ? = 1 THEN 0 ELSE COALESCE(is_archived, 0) END, updated_at = ?
     WHERE id = ?`,
  ).run(isActive ? 1 : 0, isActive ? 1 : 0, now, req.params.id);

  const row = db
    .prepare(
      `SELECT l.*,
              (SELECT COUNT(*) FROM vehicle_locations vl WHERE vl.location_id = l.id) AS vehicle_count,
              (SELECT COUNT(*) FROM bookings b WHERE b.pickup_location_id = l.id) AS booking_count
       FROM rental_locations l
       WHERE l.id = ?`,
    )
    .get(req.params.id) as Record<string, unknown>;

  res.json({
    location: {
      ...mapLocationRow(row),
      vehicleCount: Number(row.vehicle_count ?? 0),
      bookingCount: Number(row.booking_count ?? 0),
    },
  });
});

adminRouter.delete('/locations/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM rental_locations WHERE id = ?').get(req.params.id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Pickup location not found.' });
    return;
  }

  const bookingRefs = db
    .prepare('SELECT COUNT(*) as c FROM bookings WHERE pickup_location_id = ?')
    .get(req.params.id) as { c: number };
  const primaryVehicleRefs = db
    .prepare('SELECT COUNT(*) as c FROM vehicles WHERE location_id = ?')
    .get(req.params.id) as { c: number };

  if (bookingRefs.c > 0) {
    if (req.query.archiveOnConflict === '1' || req.query.archiveOnConflict === 'true') {
      const now = new Date().toISOString();
      db.prepare('UPDATE rental_locations SET is_active = 0, is_archived = 1, updated_at = ? WHERE id = ?').run(
        now,
        req.params.id,
      );
      const archivedRow = db
        .prepare(
          `SELECT l.*,
                  (SELECT COUNT(*) FROM vehicle_locations vl WHERE vl.location_id = l.id) AS vehicle_count,
                  (SELECT COUNT(*) FROM bookings b WHERE b.pickup_location_id = l.id) AS booking_count
           FROM rental_locations l
           WHERE l.id = ?`,
        )
        .get(req.params.id) as Record<string, unknown>;
      res.json({
        archived: true,
        deleted: false,
        message: `Pickup location "${String(existing.name)}" has ${bookingRefs.c} dependent booking(s) and was archived instead of deleted.`,
        location: {
          ...mapLocationRow(archivedRow),
          vehicleCount: Number(archivedRow.vehicle_count ?? 0),
          bookingCount: Number(archivedRow.booking_count ?? 0),
        },
      });
      return;
    }

    res.status(409).json({
      error: `Cannot delete "${String(existing.name)}" because ${bookingRefs.c} booking(s) reference it. Set it to Inactive instead.`,
    });
    return;
  }

  const fallbackHub = db
    .prepare('SELECT id FROM rental_locations WHERE id != ? ORDER BY is_active DESC, created_at ASC LIMIT 1')
    .get(req.params.id) as { id: string } | undefined;

  if (primaryVehicleRefs.c > 0 && !fallbackHub) {
    res.status(409).json({
      error: 'Cannot delete the only remaining pickup location while vehicles exist in the fleet.',
    });
    return;
  }

  runTransaction(() => {
    if (primaryVehicleRefs.c > 0 && fallbackHub) {
      db.prepare('UPDATE vehicles SET location_id = ? WHERE location_id = ?').run(
        fallbackHub.id,
        req.params.id,
      );
    }
    db.prepare('DELETE FROM vehicle_locations WHERE location_id = ?').run(req.params.id);
    db.prepare('DELETE FROM rental_locations WHERE id = ?').run(req.params.id);
  });

  res.json({ deleted: true, archived: false, message: `Pickup location "${String(existing.name)}" deleted.` });
});

// Admin Hub Management & Fleet Transfer Routes (/api/admin/hubs/** parity with AdminHubController.java)
adminRouter.get('/hubs', (req, res) => {
  const state = typeof req.query.state === 'string' ? req.query.state.trim() : '';
  const city = typeof req.query.city === 'string' ? req.query.city.trim() : '';
  const rows = db
    .prepare(
      `SELECT l.*,
              (SELECT COUNT(*) FROM vehicle_locations vl WHERE vl.location_id = l.id) AS vehicle_count,
              (SELECT COUNT(*) FROM bookings b WHERE b.pickup_location_id = l.id) AS booking_count
       FROM rental_locations l
       WHERE (? = '' OR LOWER(l.state) = LOWER(?))
         AND (? = '' OR LOWER(l.city) = LOWER(?))
       ORDER BY COALESCE(l.is_archived, 0) ASC, l.is_active DESC, l.state ASC, l.city ASC, l.name ASC`,
    )
    .all(state, state, city, city) as Array<Record<string, unknown>>;

  const hubs = rows.map((r) => ({
    ...mapLocationRow(r),
    vehicleCount: Number(r.vehicle_count ?? 0),
    bookingCount: Number(r.booking_count ?? 0),
  }));
  res.json({ hubs, locations: hubs, total: hubs.length });
});

adminRouter.post('/hubs', (req, res, next) => {
  req.url = '/locations';
  adminRouter(req, res, next);
});

adminRouter.put('/hubs/:id', (req, res, next) => {
  req.url = `/locations/${encodeURIComponent(req.params.id)}`;
  adminRouter(req, res, next);
});

adminRouter.patch('/hubs/:id/status', (req, res, next) => {
  req.url = `/locations/${encodeURIComponent(req.params.id)}/status`;
  adminRouter(req, res, next);
});

adminRouter.delete('/hubs/:id', (req, res, next) => {
  req.url = `/locations/${encodeURIComponent(req.params.id)}${req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : ''}`;
  adminRouter(req, res, next);
});

adminRouter.get('/hubs/transfers', (req, res) => {
  const hubId = typeof req.query.hubId === 'string' ? req.query.hubId.trim() : '';
  const vehicleId = typeof req.query.vehicleId === 'string' ? req.query.vehicleId.trim() : '';

  let rows: Array<Record<string, unknown>>;
  if (vehicleId) {
    rows = db
      .prepare('SELECT * FROM vehicle_transfer_logs WHERE vehicle_id = ? ORDER BY transferred_at DESC')
      .all(vehicleId) as Array<Record<string, unknown>>;
  } else if (hubId) {
    rows = db
      .prepare(
        'SELECT * FROM vehicle_transfer_logs WHERE from_location_id = ? OR to_location_id = ? ORDER BY transferred_at DESC',
      )
      .all(hubId, hubId) as Array<Record<string, unknown>>;
  } else {
    rows = db
      .prepare('SELECT * FROM vehicle_transfer_logs ORDER BY transferred_at DESC LIMIT 100')
      .all() as Array<Record<string, unknown>>;
  }

  const transfers = rows.map(mapVehicleTransferRow);
  res.json({ transfers, total: transfers.length });
});

adminRouter.post('/hubs/transfer-vehicle', (req: AuthenticatedRequest, res) => {
  const { vehicleId, fromHubId, toHubId, reason } = req.body as {
    vehicleId?: string;
    fromHubId?: string;
    toHubId?: string;
    reason?: string;
  };

  const cleanVehId = (vehicleId ?? '').trim();
  const cleanToHubId = (toHubId ?? '').trim();
  if (!cleanVehId || !cleanToHubId) {
    res.status(400).json({ error: 'Vehicle ID and destination hub ID are required.' });
    return;
  }

  const vehicle = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(cleanVehId) as
    | Record<string, unknown>
    | undefined;
  if (!vehicle) {
    res.status(404).json({ error: `Vehicle not found: ${cleanVehId}` });
    return;
  }

  const toHub = db.prepare('SELECT * FROM rental_locations WHERE id = ?').get(cleanToHubId) as
    | Record<string, unknown>
    | undefined;
  if (!toHub) {
    res.status(404).json({ error: `Destination hub not found: ${cleanToHubId}` });
    return;
  }
  if (!toHub.is_active || toHub.is_archived) {
    res.status(403).json({ error: 'Destination hub is inactive and cannot receive fleet transfers.' });
    return;
  }

  const resolvedFromHubId = (fromHubId ?? '').trim() || String(vehicle.location_id ?? '');
  if (resolvedFromHubId && resolvedFromHubId === cleanToHubId) {
    res.status(409).json({ error: 'Source and destination hubs must be different for a fleet transfer.' });
    return;
  }

  const fromHub = resolvedFromHubId
    ? (db.prepare('SELECT * FROM rental_locations WHERE id = ?').get(resolvedFromHubId) as
        | Record<string, unknown>
        | undefined)
    : undefined;

  const now = new Date().toISOString();
  const transferId = `xfr-${crypto.randomUUID().slice(0, 8)}`;
  const cleanReason = (reason ?? '').trim() || 'Admin fleet rebalancing';

  runTransaction(() => {
    if (resolvedFromHubId) {
      db.prepare('DELETE FROM vehicle_locations WHERE vehicle_id = ? AND location_id = ?').run(
        cleanVehId,
        resolvedFromHubId,
      );
    }
    db.prepare('UPDATE vehicles SET location_id = ?, updated_at = ? WHERE id = ?').run(
      cleanToHubId,
      now,
      cleanVehId,
    );
    db.prepare(
      'INSERT OR IGNORE INTO vehicle_locations (vehicle_id, location_id, created_at) VALUES (?, ?, ?)',
    ).run(cleanVehId, cleanToHubId, now);

    const existingCats = parseHubCategories(
      toHub.available_vehicle_categories ? String(toHub.available_vehicle_categories) : '',
    );
    const vehCat = String(vehicle.category_slug ?? '').trim().toLowerCase();
    if (vehCat && !existingCats.includes(vehCat)) {
      db.prepare(
        'UPDATE rental_locations SET available_vehicle_categories = ?, updated_at = ? WHERE id = ?',
      ).run([...existingCats, vehCat].join(','), now, cleanToHubId);
    }

    db.prepare(
      `INSERT INTO vehicle_transfer_logs (
        id, vehicle_id, vehicle_name, registration_number,
        from_location_id, from_hub_name, to_location_id, to_hub_name,
        transferred_by_admin_id, reason, transferred_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      transferId,
      cleanVehId,
      String(vehicle.name),
      String(vehicle.registration_number),
      fromHub ? String(fromHub.id) : resolvedFromHubId || null,
      fromHub ? String(fromHub.name) : resolvedFromHubId || 'Unassigned',
      cleanToHubId,
      String(toHub.name),
      req.user?.id ?? 'admin',
      cleanReason,
      now,
      now,
    );
  });

  const savedLog = db
    .prepare('SELECT * FROM vehicle_transfer_logs WHERE id = ?')
    .get(transferId) as Record<string, unknown>;
  res.json({ transfer: mapVehicleTransferRow(savedLog) });
});

adminRouter.post('/hubs/:id/assign-vehicle', (req, res) => {
  const hubId = req.params.id;
  const hub = db.prepare('SELECT * FROM rental_locations WHERE id = ?').get(hubId) as
    | Record<string, unknown>
    | undefined;
  if (!hub) {
    res.status(404).json({ error: `Pickup hub not found: ${hubId}` });
    return;
  }
  if (!hub.is_active || hub.is_archived) {
    res.status(403).json({ error: 'Cannot assign vehicles to an inactive or archived hub.' });
    return;
  }

  const { vehicleIds, replaceExisting } = req.body as {
    vehicleIds?: string[];
    replaceExisting?: boolean;
  };
  const requestedIds = Array.isArray(vehicleIds)
    ? Array.from(new Set(vehicleIds.map((id) => String(id).trim()).filter(Boolean)))
    : [];
  if (requestedIds.length === 0 && !replaceExisting) {
    res.status(400).json({ error: 'At least one valid vehicle ID must be specified.' });
    return;
  }

  const now = new Date().toISOString();
  try {
    runTransaction(() => {
      if (replaceExisting) {
        const existingLinks = db
          .prepare('SELECT vehicle_id FROM vehicle_locations WHERE location_id = ?')
          .all(hubId) as Array<{ vehicle_id: string }>;
        for (const link of existingLinks) {
          if (!requestedIds.includes(link.vehicle_id)) {
            const veh = db
              .prepare('SELECT location_id FROM vehicles WHERE id = ?')
              .get(link.vehicle_id) as { location_id: string } | undefined;
            if (veh && veh.location_id !== hubId) {
              db.prepare('DELETE FROM vehicle_locations WHERE vehicle_id = ? AND location_id = ?').run(
                link.vehicle_id,
                hubId,
              );
            }
          }
        }
      }

      const categoriesSet = new Set(
        parseHubCategories(
          hub.available_vehicle_categories ? String(hub.available_vehicle_categories) : '',
        ),
      );
      const insertStmt = db.prepare(
        'INSERT OR IGNORE INTO vehicle_locations (vehicle_id, location_id, created_at) VALUES (?, ?, ?)',
      );

      for (const vehId of requestedIds) {
        const veh = db
          .prepare('SELECT id, category_slug FROM vehicles WHERE id = ?')
          .get(vehId) as { id: string; category_slug: string } | undefined;
        if (!veh) {
          throw Object.assign(new Error(`Vehicle not found: ${vehId}`), { status: 400 });
        }
        insertStmt.run(vehId, hubId, now);
        if (veh.category_slug) {
          categoriesSet.add(veh.category_slug.trim().toLowerCase());
        }
      }

      if (categoriesSet.size > 0) {
        db.prepare(
          'UPDATE rental_locations SET available_vehicle_categories = ?, updated_at = ? WHERE id = ?',
        ).run(Array.from(categoriesSet).join(','), now, hubId);
      }
    });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status ?? 500).json({ error: e.message });
    return;
  }

  const assignedRows = db
    .prepare(
      `SELECT v.*, c.name AS category_name, l.name AS location_name, l.city AS location_city
       FROM vehicles v
       JOIN vehicle_locations vl ON vl.vehicle_id = v.id
       LEFT JOIN vehicle_categories c ON v.category_slug = c.slug
       LEFT JOIN rental_locations l ON v.location_id = l.id
       WHERE vl.location_id = ?
       ORDER BY v.name ASC`,
    )
    .all(hubId) as Array<Record<string, unknown>>;
  const assignedVehicles = attachSupportedLocations(assignedRows.map(mapVehicleRow), true);

  res.json({ hubId, assignedVehicles, total: assignedVehicles.length });
});

adminRouter.get('/hubs/:id/bookings', (req, res) => {
  const hubId = req.params.id;
  const hub = db.prepare('SELECT id FROM rental_locations WHERE id = ?').get(hubId);
  if (!hub) {
    res.status(404).json({ error: `Pickup hub not found: ${hubId}` });
    return;
  }

  const rows = db
    .prepare(
      `SELECT b.id, b.booking_code, b.pickup_location_id, b.pickup_at, b.return_at,
              b.rental_days, b.total_estimated_amount, b.status, b.created_at,
              u.full_name AS customer_name, u.email AS customer_email,
              v.id AS vehicle_id, v.name AS vehicle_name, v.registration_number
       FROM bookings b
       JOIN users u ON b.customer_id = u.id
       JOIN vehicles v ON b.vehicle_id = v.id
       WHERE b.pickup_location_id = ?
       ORDER BY b.created_at DESC`,
    )
    .all(hubId) as Array<Record<string, unknown>>;

  const bookings = rows.map((r) => ({
    id: String(r.id),
    bookingCode: String(r.booking_code),
    customerName: String(r.customer_name),
    customerEmail: r.customer_email ? String(r.customer_email) : null,
    vehicleId: String(r.vehicle_id),
    vehicleName: String(r.vehicle_name),
    registrationNumber: r.registration_number ? String(r.registration_number) : null,
    pickupLocationId: String(r.pickup_location_id),
    returnLocationId: String(r.pickup_location_id),
    pickupAt: String(r.pickup_at),
    returnAt: String(r.return_at),
    rentalDays: Number(r.rental_days),
    totalEstimatedAmount: Number(r.total_estimated_amount),
    status: String(r.status),
    createdAt: String(r.created_at),
  }));

  res.json({ hubId, bookings, total: bookings.length });
});

// Vehicle CRUD & image upload
adminRouter.get('/vehicles', (_req, res) => {
  const rows = db
    .prepare(
      `SELECT v.*, c.name AS category_name, l.name AS location_name, l.city AS location_city
       FROM vehicles v
       LEFT JOIN vehicle_categories c ON v.category_slug = c.slug
       LEFT JOIN rental_locations l ON v.location_id = l.id
       ORDER BY v.created_at DESC`,
    )
    .all() as Array<Record<string, unknown>>;
  res.json({ vehicles: attachSupportedLocations(rows.map(mapVehicleRow), true) });
});

adminRouter.post('/uploads/vehicle', (req, res) => {
  const { imageBase64, mimeType } = req.body as { imageBase64?: string; mimeType?: string };
  const ext = ALLOWED_IMG_MIMES[mimeType ?? ''];
  if (!ext || !imageBase64) {
    res.status(400).json({ error: 'Vehicle image must be JPEG, PNG, or WebP.' });
    return;
  }
  const clean = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;
  const buf = Buffer.from(clean, 'base64');
  if (buf.length === 0 || buf.length > 5 * 1024 * 1024) {
    res.status(400).json({ error: 'Vehicle image must be under 5 MB.' });
    return;
  }
  const filename = `veh-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(VEHICLE_UPLOADS_DIR, filename), buf);
  res.status(201).json({ url: `/api/public-uploads/vehicles/${filename}` });
});

adminRouter.post('/uploads/inspection', (req, res) => {
  const { imageBase64, mimeType } = req.body as { imageBase64?: string; mimeType?: string };
  const ext = ALLOWED_IMG_MIMES[mimeType ?? ''];
  if (!ext || !imageBase64) {
    res.status(400).json({ error: 'Inspection photo must be JPEG, PNG, or WebP.' });
    return;
  }
  const clean = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;
  const buf = Buffer.from(clean, 'base64');
  if (buf.length === 0 || buf.length > 5 * 1024 * 1024) {
    res.status(400).json({ error: 'Inspection photo must be under 5 MB.' });
    return;
  }
  const filename = `insp-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(INSPECTION_UPLOADS_DIR, filename), buf);
  res.status(201).json({ url: `/api/files/inspection/${filename}` });
});

adminRouter.post('/vehicles', (req, res) => {
  const body = req.body as {
    name?: string;
    brand?: string;
    model?: string;
    variant?: string | null;
    year?: number;
    categorySlug?: string;
    fuelType?: string;
    transmission?: string;
    seatingCapacity?: number;
    luggageCapacity?: string | null;
    pricePerDay?: number;
    securityDeposit?: number;
    locationId?: string;
    supportedLocationIds?: string[];
    status?: string;
    registrationNumber?: string;
    mileageKmplOrRange?: string;
    nextServiceDue?: string | null;
    insuranceExpiry?: string | null;
    registrationExpiry?: string | null;
    pollutionCertExpiry?: string | null;
    description?: string;
    specs?: Partial<VehicleSpecs>;
    images?: string[];
    isFeatured?: boolean;
  };

  if (!body.name || !body.brand || !body.model || !body.registrationNumber) {
    res.status(400).json({ error: 'Name, brand, model, and registration number are required.' });
    return;
  }
  if (!body.categorySlug) {
    res.status(400).json({ error: 'Vehicle category is required.' });
    return;
  }
  const requestedLocIds = Array.isArray(body.supportedLocationIds)
    ? Array.from(new Set(body.supportedLocationIds.map((x) => String(x).trim()).filter(Boolean)))
    : body.locationId
      ? [body.locationId.trim()]
      : [];

  if (!Array.isArray(body.supportedLocationIds) && requestedLocIds.length === 0) {
    res.status(400).json({ error: 'Select at least one pickup hub location or pass supportedLocationIds.' });
    return;
  }

  for (const locId of requestedLocIds) {
    const exists = db.prepare('SELECT id FROM rental_locations WHERE id = ?').get(locId);
    if (!exists) {
      res.status(400).json({ error: `Invalid pickup location ID: ${locId}` });
      return;
    }
  }

  const fallbackLocRow = db
    .prepare('SELECT id FROM rental_locations ORDER BY is_active DESC, created_at ASC LIMIT 1')
    .get() as { id: string } | undefined;
  const primaryLocationId = requestedLocIds[0] ?? body.locationId ?? fallbackLocRow?.id;
  if (!primaryLocationId) {
    res.status(400).json({ error: 'At least one pickup location must exist in the system first.' });
    return;
  }

  const price = Number(body.pricePerDay ?? 0);
  const deposit = Number(body.securityDeposit ?? 0);
  const seats = Number(body.seatingCapacity ?? 5);
  if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(deposit) || deposit < 0) {
    res.status(400).json({ error: 'Valid daily price and security deposit are required.' });
    return;
  }

  const regNo = body.registrationNumber.trim().toUpperCase();
  const dup = db.prepare('SELECT id FROM vehicles WHERE registration_number = ?').get(regNo);
  if (dup) {
    res.status(409).json({ error: `Registration number ${regNo} is already assigned to another vehicle.` });
    return;
  }

  const now = new Date().toISOString();
  const id = `veh-${crypto.randomUUID().slice(0, 8)}`;
  const specs: VehicleSpecs = {
    engineOrBattery: body.specs?.engineOrBattery || 'Standard Powertrain',
    mileageOrRange: body.mileageKmplOrRange || '18 km/l',
    airbags: body.specs?.airbags || '2 Airbags',
    bootSpace: body.specs?.bootSpace || '350 L',
    ac: body.specs?.ac ?? true,
    gps: body.specs?.gps ?? true,
    abs: body.specs?.abs ?? true,
  };
  const images =
    Array.isArray(body.images) && body.images.length > 0
      ? body.images
      : ['/src/assets/images/vehicle_car_royal_1795184661941.jpg'];
  const luggageCap =
    body.luggageCapacity && ['light', 'medium', 'heavy'].includes(body.luggageCapacity)
      ? body.luggageCapacity
      : null;

  runTransaction(() => {
    db.prepare(
      `INSERT INTO vehicles (
        id, name, brand, model, variant, year, category_slug, fuel_type, transmission,
        seating_capacity, luggage_capacity, price_per_day, security_deposit, location_id, status,
        registration_number, mileage_kmpl_or_range, next_service_due, insurance_expiry,
        registration_expiry, pollution_cert_expiry, description, specs_json,
        images_json, is_featured, is_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    ).run(
      id,
      body.name!.trim(),
      body.brand!.trim(),
      body.model!.trim(),
      body.variant ? body.variant.trim() : null,
      Number(body.year ?? new Date().getFullYear()),
      body.categorySlug!,
      body.fuelType || 'Petrol',
      body.transmission || 'Manual',
      seats,
      luggageCap,
      price,
      deposit,
      primaryLocationId,
      body.status || 'Available',
      regNo,
      body.mileageKmplOrRange || '18 km/l',
      body.nextServiceDue ? body.nextServiceDue.trim() : null,
      body.insuranceExpiry ? body.insuranceExpiry.trim() : null,
      body.registrationExpiry ? body.registrationExpiry.trim() : null,
      body.pollutionCertExpiry ? body.pollutionCertExpiry.trim() : null,
      (body.description || 'Well-maintained self-drive vehicle ready for pickup.').trim(),
      JSON.stringify(specs),
      JSON.stringify(images),
      body.isFeatured ? 1 : 0,
      now,
      now,
    );

    const locInsert = db.prepare(
      'INSERT OR IGNORE INTO vehicle_locations (vehicle_id, location_id, created_at) VALUES (?, ?, ?)',
    );
    for (const locId of requestedLocIds) {
      locInsert.run(id, locId, now);
    }
  });

  ensureVehiclePriceHistory(id, price);

  const row = db
    .prepare(
      `SELECT v.*, c.name AS category_name, l.name AS location_name, l.city AS location_city
       FROM vehicles v
       LEFT JOIN vehicle_categories c ON v.category_slug = c.slug
       LEFT JOIN rental_locations l ON v.location_id = l.id
       WHERE v.id = ?`,
    )
    .get(id) as Record<string, unknown>;
  const [vehicle] = attachSupportedLocations([mapVehicleRow(row)], true);
  res.status(201).json({ vehicle });
});

adminRouter.put('/vehicles/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(req.params.id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Vehicle not found.' });
    return;
  }

  const body = req.body as Record<string, unknown>;
  const now = new Date().toISOString();
  const nextStatus = String(body.status ?? existing.status);
  if (!['Available', 'Rented', 'Maintenance', 'Inactive'].includes(nextStatus)) {
    res.status(400).json({ error: 'Invalid vehicle status.' });
    return;
  }

  const hasSupportedIds = Array.isArray(body.supportedLocationIds);
  const nextSupportedIds = hasSupportedIds
    ? Array.from(
        new Set((body.supportedLocationIds as unknown[]).map((x) => String(x).trim()).filter(Boolean)),
      )
    : null;

  if (nextSupportedIds) {
    for (const locId of nextSupportedIds) {
      const exists = db.prepare('SELECT id FROM rental_locations WHERE id = ?').get(locId);
      if (!exists) {
        res.status(400).json({ error: `Invalid pickup location ID: ${locId}` });
        return;
      }
    }
  } else if (body.locationId !== undefined) {
    const locId = String(body.locationId).trim();
    const exists = db.prepare('SELECT id FROM rental_locations WHERE id = ?').get(locId);
    if (!exists) {
      res.status(400).json({ error: `Invalid pickup location ID: ${locId}` });
      return;
    }
  }

  const nextPrimaryLocationId =
    nextSupportedIds && nextSupportedIds.length > 0
      ? nextSupportedIds[0]
      : body.locationId !== undefined
        ? String(body.locationId).trim()
        : String(existing.location_id);

  const vehicleId = req.params.id;
  const nextLuggage =
    body.luggageCapacity !== undefined
      ? body.luggageCapacity && ['light', 'medium', 'heavy'].includes(String(body.luggageCapacity))
        ? String(body.luggageCapacity)
        : null
      : existing.luggage_capacity
        ? String(existing.luggage_capacity)
        : null;
  const optDate = (val: unknown, prev: unknown) =>
    val !== undefined ? (val && String(val).trim() ? String(val).trim() : null) : prev ? String(prev) : null;

  runTransaction(() => {
    db.prepare(
      `UPDATE vehicles
       SET name = ?, brand = ?, model = ?, variant = ?, year = ?, category_slug = ?, fuel_type = ?,
           transmission = ?, seating_capacity = ?, luggage_capacity = ?, price_per_day = ?, security_deposit = ?,
           location_id = ?, status = ?, mileage_kmpl_or_range = ?, next_service_due = ?,
           insurance_expiry = ?, registration_expiry = ?, pollution_cert_expiry = ?,
           description = ?, specs_json = ?, images_json = ?, is_featured = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      String(body.name ?? existing.name).trim(),
      String(body.brand ?? existing.brand).trim(),
      String(body.model ?? existing.model).trim(),
      optDate(body.variant, existing.variant),
      Number(body.year ?? existing.year),
      String(body.categorySlug ?? existing.category_slug),
      String(body.fuelType ?? existing.fuel_type),
      String(body.transmission ?? existing.transmission),
      Number(body.seatingCapacity ?? existing.seating_capacity),
      nextLuggage,
      Number(body.pricePerDay ?? existing.price_per_day),
      Number(body.securityDeposit ?? existing.security_deposit),
      nextPrimaryLocationId,
      nextStatus,
      String(body.mileageKmplOrRange ?? existing.mileage_kmpl_or_range),
      optDate(body.nextServiceDue, existing.next_service_due),
      optDate(body.insuranceExpiry, existing.insurance_expiry),
      optDate(body.registrationExpiry, existing.registration_expiry),
      optDate(body.pollutionCertExpiry, existing.pollution_cert_expiry),
      String(body.description ?? existing.description).trim(),
      body.specs ? JSON.stringify(body.specs) : String(existing.specs_json),
      Array.isArray(body.images) && body.images.length > 0
        ? JSON.stringify(body.images)
        : String(existing.images_json),
      body.isFeatured !== undefined ? (body.isFeatured ? 1 : 0) : Number(existing.is_featured),
      now,
      vehicleId,
    );

    if (nextSupportedIds !== null) {
      db.prepare('DELETE FROM vehicle_locations WHERE vehicle_id = ?').run(vehicleId);
      const locInsert = db.prepare(
        'INSERT OR IGNORE INTO vehicle_locations (vehicle_id, location_id, created_at) VALUES (?, ?, ?)',
      );
      for (const locId of nextSupportedIds) {
        locInsert.run(vehicleId, locId, now);
      }
    } else if (body.locationId !== undefined) {
      const locId = String(body.locationId).trim();
      db.prepare(
        'INSERT OR IGNORE INTO vehicle_locations (vehicle_id, location_id, created_at) VALUES (?, ?, ?)',
      ).run(vehicleId, locId, now);
    }
  });

  if (body.pricePerDay !== undefined) {
    upsertTodayVehiclePrice(vehicleId, Number(body.pricePerDay));
  }

  const updated = db
    .prepare(
      `SELECT v.*, c.name AS category_name, l.name AS location_name, l.city AS location_city
       FROM vehicles v
       LEFT JOIN vehicle_categories c ON v.category_slug = c.slug
       LEFT JOIN rental_locations l ON v.location_id = l.id
       WHERE v.id = ?`,
    )
    .get(req.params.id) as Record<string, unknown>;
  const [vehicle] = attachSupportedLocations([mapVehicleRow(updated)], true);
  res.json({ vehicle });
});

adminRouter.delete('/vehicles/:id', (req, res) => {
  const existing = db.prepare('SELECT id, status FROM vehicles WHERE id = ?').get(req.params.id) as
    | { id: string; status: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Vehicle not found.' });
    return;
  }

  const activeBookings = db
    .prepare(
      "SELECT COUNT(*) as c FROM bookings WHERE vehicle_id = ? AND status IN ('Pending', 'Approved', 'Pickup Confirmed', 'Active', 'Returned')",
    )
    .get(req.params.id) as { c: number };
  if (activeBookings.c > 0) {
    res.status(409).json({
      error: 'Cannot deactivate vehicle while it has pending, approved, pickup-confirmed, or active bookings.',
    });
    return;
  }

  db.prepare("UPDATE vehicles SET status = 'Inactive', updated_at = ? WHERE id = ?").run(
    new Date().toISOString(),
    req.params.id,
  );
  res.json({ message: 'Vehicle deactivated from public fleet.' });
});

// Customer & Licence Management
adminRouter.get('/customers', (req, res) => {
  const q = String(req.query.q ?? '').trim().toLowerCase();
  const rows = db
    .prepare(
      `SELECT u.id, u.full_name, u.email, u.phone, u.role, u.is_active, u.created_at, u.updated_at,
              dl.id AS licence_id, dl.licence_number, dl.issuing_state, dl.expiry_date,
              dl.document_path, dl.document_mime, dl.status AS licence_status, dl.reviewer_notes,
              (SELECT COUNT(*) FROM bookings b WHERE b.customer_id = u.id) AS booking_count
       FROM users u
       LEFT JOIN driving_licences dl ON dl.user_id = u.id
       WHERE u.role = 'CUSTOMER'
       ORDER BY u.created_at DESC`,
    )
    .all() as Array<Record<string, unknown>>;

  let customers = rows.map((r) => {
    const kyc = getCustomerKycData(String(r.id));
    return {
      ...mapUserRow(r),
      bookingCount: Number(r.booking_count ?? 0),
      kycSummary: kyc.summary,
      licence: r.licence_id
        ? {
            id: String(r.licence_id),
            userId: String(r.id),
            licenceNumber: String(r.licence_number),
            issuingState: String(r.issuing_state),
            expiryDate: String(r.expiry_date),
            documentPath: r.document_path ? String(r.document_path) : null,
            documentMime: r.document_mime ? String(r.document_mime) : null,
            status: String(r.licence_status),
            reviewerNotes: r.reviewer_notes ? String(r.reviewer_notes) : null,
          }
        : null,
    };
  });

  if (q) {
    customers = customers.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q),
    );
  }
  res.json({ customers });
});

adminRouter.get('/customers/:id', (req, res) => {
  const row = db
    .prepare(
      "SELECT id, full_name, email, phone, role, is_active, created_at, updated_at FROM users WHERE id = ? AND role = 'CUSTOMER'",
    )
    .get(req.params.id) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: 'Customer not found.' });
    return;
  }
  const licenceRow = db
    .prepare('SELECT * FROM driving_licences WHERE user_id = ?')
    .get(req.params.id) as Record<string, unknown> | undefined;
  const kyc = getCustomerKycData(req.params.id);
  const bookingRows = db
    .prepare(
      `SELECT b.*, v.name AS vehicle_name, v.brand AS vehicle_brand, v.model AS vehicle_model,
              v.images_json AS vehicle_images_json, v.registration_number AS vehicle_registration_number,
              v.price_per_day AS vehicle_price_per_day,
              l.name AS pickup_location_name, l.city AS pickup_location_city,
              l.address AS pickup_location_address, l.hours AS pickup_location_hours, l.phone AS pickup_location_phone
       FROM bookings b
       JOIN vehicles v ON b.vehicle_id = v.id
       JOIN rental_locations l ON b.pickup_location_id = l.id
       WHERE b.customer_id = ?
       ORDER BY b.created_at DESC`,
    )
    .all(req.params.id) as Array<Record<string, unknown>>;

  res.json({
    customer: mapUserRow(row),
    licence: licenceRow ? mapLicenceRow(licenceRow) : null,
    kycDocuments: kyc.documents,
    kycSummary: kyc.summary,
    bookings: bookingRows.map(enrichAdminBooking),
  });
});

// Admin Customer KYC Verification Queue
adminRouter.get('/kyc/customers', (req, res) => {
  const q = String(req.query.q ?? '').trim().toLowerCase();
  const statusFilter = String(req.query.status ?? 'All').trim();

  const rows = db
    .prepare(
      `SELECT u.id, u.full_name, u.email, u.phone, u.role, u.is_active, u.created_at, u.updated_at,
              (SELECT COUNT(*) FROM bookings b WHERE b.customer_id = u.id) AS booking_count
       FROM users u
       WHERE u.role = 'CUSTOMER'
       ORDER BY u.created_at DESC`,
    )
    .all() as Array<Record<string, unknown>>;

  let items = rows.map((r) => {
    const customer = mapUserRow(r);
    const { documents, summary } = getCustomerKycData(customer.id);
    const uploadDates = documents.map((d) => d.uploadDate).sort().reverse();
    const verifyDates = documents
      .map((d) => d.verificationDate)
      .filter((d): d is string => Boolean(d))
      .sort()
      .reverse();

    return {
      customer,
      bookingCount: Number(r.booking_count ?? 0),
      kycSummary: summary,
      kycDocuments: documents,
      lastSubmissionDate: uploadDates[0] ?? null,
      lastVerificationDate: verifyDates[0] ?? null,
    };
  });

  if (statusFilter && statusFilter !== 'All') {
    items = items.filter((item) => {
      if (statusFilter === 'Pending') {
        return (
          item.kycSummary.overallStatus === 'Submitted' ||
          item.kycSummary.overallStatus === 'Under Review'
        );
      }
      return item.kycSummary.overallStatus === statusFilter;
    });
  }

  if (q) {
    items = items.filter(
      (item) =>
        item.customer.fullName.toLowerCase().includes(q) ||
        item.customer.email.toLowerCase().includes(q) ||
        item.customer.id.toLowerCase().includes(q),
    );
  }

  res.json({ kycCustomers: items });
});

adminRouter.patch('/kyc/documents/:documentId/verify', (req: AuthenticatedRequest, res) => {
  const { status, rejectionReason } = req.body as {
    status?: 'Under Review' | 'Verified' | 'Rejected';
    rejectionReason?: string;
  };

  if (status !== 'Under Review' && status !== 'Verified' && status !== 'Rejected') {
    res.status(400).json({ error: 'Status must be Under Review, Verified, or Rejected.' });
    return;
  }

  const cleanReason = (rejectionReason ?? '').trim();
  if (status === 'Rejected' && cleanReason.length < 3) {
    res.status(400).json({ error: 'Please provide a clear rejection reason for the customer.' });
    return;
  }

  const doc = db
    .prepare('SELECT * FROM kyc_documents WHERE document_id = ?')
    .get(req.params.documentId) as Record<string, unknown> | undefined;
  if (!doc) {
    res.status(404).json({ error: 'KYC document not found.' });
    return;
  }

  const now = new Date().toISOString();
  const customerId = String(doc.customer_id);
  const docType = String(doc.document_type) as keyof typeof KYC_DOC_META;
  const docLabel = KYC_DOC_META[docType]?.label ?? docType;

  runTransaction(() => {
    db.prepare(
      `UPDATE kyc_documents
       SET verification_status = ?, verified_by = ?, verification_date = ?, rejection_reason = ?, updated_at = ?
       WHERE document_id = ?`,
    ).run(
      status,
      req.user!.id,
      status === 'Under Review' ? null : now,
      status === 'Rejected' ? cleanReason.slice(0, 400) : null,
      now,
      req.params.documentId,
    );

    const kycAfter = getCustomerKycData(customerId);

    // Sync existing driving_licences record if present
    if (docType === 'DL_FRONT' || docType === 'DL_BACK') {
      const dlFront = kycAfter.documents.find((d) => d.documentType === 'DL_FRONT');
      const dlBack = kycAfter.documents.find((d) => d.documentType === 'DL_BACK');
      if (status === 'Rejected') {
        db.prepare(
          "UPDATE driving_licences SET status = 'Rejected', reviewer_notes = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ? WHERE user_id = ?",
        ).run(cleanReason.slice(0, 400), req.user!.id, now, now, customerId);
      } else if (dlFront?.verificationStatus === 'Verified' && dlBack?.verificationStatus === 'Verified') {
        db.prepare(
          "UPDATE driving_licences SET status = 'Verified', reviewer_notes = 'Verified via Customer KYC Verification', reviewed_by = ?, reviewed_at = ?, updated_at = ? WHERE user_id = ?",
        ).run(req.user!.id, now, now, customerId);
      }
    }

    const notifTitle =
      status === 'Verified'
        ? kycAfter.summary.isKycApproved
          ? 'KYC Verification Approved'
          : `${docLabel} Verified`
        : status === 'Rejected'
          ? `${docLabel} Rejected — Re-upload Required`
          : `${docLabel} Under Review`;

    const notifMessage =
      status === 'Verified'
        ? kycAfter.summary.isKycApproved
          ? 'Your Aadhaar Card and Driving Licence are verified. Your pending booking requests can now be confirmed.'
          : `${docLabel} was verified (${kycAfter.summary.mandatoryVerifiedCount}/4 mandatory sides approved).`
        : status === 'Rejected'
          ? `${docLabel} was rejected: ${cleanReason}. Please upload a corrected document in My Documents / KYC Verification.`
          : `${docLabel} is currently under verification by PRUVO staff.`;

    db.prepare(
      'INSERT INTO notifications (id, user_id, title, message, type, is_read, related_id, created_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)',
    ).run(
      `ntf-${crypto.randomUUID()}`,
      customerId,
      notifTitle,
      notifMessage,
      status === 'Verified' ? 'success' : status === 'Rejected' ? 'error' : 'info',
      req.params.documentId,
      now,
    );

    recordKycAccessLog({
      documentId: req.params.documentId,
      customerId,
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: 'VERIFY',
      details: `${docLabel} marked ${status}${status === 'Rejected' ? `: ${cleanReason}` : ''}`,
    });
  });

  const updated = getCustomerKycData(customerId);
  res.json({
    message: `${docLabel} marked as ${status}.`,
    kycDocuments: updated.documents,
    kycSummary: updated.summary,
  });
});

adminRouter.get('/kyc/logs', (req, res) => {
  const customerId = String(req.query.customerId ?? '').trim();
  const sql = `
    SELECT k.*, cu.full_name AS customer_name, au.full_name AS actor_name, kd.document_type
    FROM kyc_access_logs k
    LEFT JOIN users cu ON k.customer_id = cu.id
    LEFT JOIN users au ON k.actor_id = au.id
    LEFT JOIN kyc_documents kd ON k.document_id = kd.document_id
    ${customerId ? 'WHERE k.customer_id = ?' : ''}
    ORDER BY k.created_at DESC
    LIMIT 100
  `;
  const rows = (customerId ? db.prepare(sql).all(customerId) : db.prepare(sql).all()) as Array<
    Record<string, unknown>
  >;
  res.json({ logs: rows.map(mapKycAccessLogRow) });
});

adminRouter.delete('/kyc/documents/:documentId', (req: AuthenticatedRequest, res) => {
  const doc = db
    .prepare('SELECT * FROM kyc_documents WHERE document_id = ?')
    .get(req.params.documentId) as Record<string, unknown> | undefined;
  if (!doc) {
    res.status(404).json({ error: 'KYC document not found.' });
    return;
  }

  const customerId = String(doc.customer_id);
  const docType = String(doc.document_type);
  const storedName = path.basename(String(doc.file_storage_path));
  const resolved = path.resolve(KYC_UPLOADS_DIR, storedName);

  runTransaction(() => {
    db.prepare('DELETE FROM kyc_documents WHERE document_id = ?').run(req.params.documentId);
    recordKycAccessLog({
      documentId: req.params.documentId,
      customerId,
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: 'DELETE',
      details: `Deleted ${docType} (${String(doc.original_filename)})`,
    });
  });

  if (resolved.startsWith(KYC_UPLOADS_DIR + path.sep) && fs.existsSync(resolved)) {
    try {
      fs.unlinkSync(resolved);
    } catch {
      // ignore disk cleanup failure
    }
  }

  const updated = getCustomerKycData(customerId);
  res.json({
    message: 'KYC document deleted from private storage.',
    kycDocuments: updated.documents,
    kycSummary: updated.summary,
  });
});

adminRouter.patch('/customers/:id/status', (req, res) => {
  const { isActive } = req.body as { isActive?: boolean };
  const row = db
    .prepare("SELECT id FROM users WHERE id = ? AND role = 'CUSTOMER'")
    .get(req.params.id);
  if (!row) {
    res.status(404).json({ error: 'Customer not found.' });
    return;
  }
  db.prepare('UPDATE users SET is_active = ?, updated_at = ? WHERE id = ?').run(
    isActive ? 1 : 0,
    new Date().toISOString(),
    req.params.id,
  );
  res.json({ message: `Customer account ${isActive ? 'activated' : 'deactivated'}.` });
});

adminRouter.patch('/licences/:id/verify', (req: AuthenticatedRequest, res) => {
  const { status, reviewerNotes } = req.body as {
    status?: 'Verified' | 'Rejected';
    reviewerNotes?: string;
  };
  if (status !== 'Verified' && status !== 'Rejected') {
    res.status(400).json({ error: 'Status must be Verified or Rejected.' });
    return;
  }
  const lic = db.prepare('SELECT * FROM driving_licences WHERE id = ?').get(req.params.id) as
    | Record<string, unknown>
    | undefined;
  if (!lic) {
    res.status(404).json({ error: 'Driving licence record not found.' });
    return;
  }

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE driving_licences
     SET status = ?, reviewer_notes = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ?
     WHERE id = ?`,
  ).run(
    status,
    reviewerNotes ? reviewerNotes.trim() : null,
    req.user!.id,
    now,
    now,
    req.params.id,
  );

  db.prepare(
    'INSERT INTO notifications (id, user_id, title, message, type, is_read, related_id, created_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)',
  ).run(
    `ntf-${crypto.randomUUID()}`,
    String(lic.user_id),
    `Driving Licence ${status}`,
    status === 'Verified'
      ? 'Your driving licence has been verified by the PRUVO team. You are cleared for pickup.'
      : `Your driving licence verification was rejected.${reviewerNotes ? ` Reason: ${reviewerNotes}` : ''}`,
    status === 'Verified' ? 'success' : 'error',
    req.params.id,
    now,
  );

  res.json({ message: `Driving licence marked as ${status}.` });
});

// Booking, Pickup & Return Management
adminRouter.get('/bookings', (req, res) => {
  const q = String(req.query.q ?? '').trim().toLowerCase();
  const status = String(req.query.status ?? '').trim();

  const rows = db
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
       ORDER BY b.created_at DESC`,
    )
    .all() as Array<Record<string, unknown>>;

  let bookings = rows.map(enrichAdminBooking);
  if (status && status !== 'All') {
    bookings = bookings.filter((b) => b.status === status);
  }
  if (q) {
    bookings = bookings.filter(
      (b) =>
        b.bookingCode.toLowerCase().includes(q) ||
        (b.customerName ?? '').toLowerCase().includes(q) ||
        (b.customerEmail ?? '').toLowerCase().includes(q) ||
        (b.vehicleName ?? '').toLowerCase().includes(q),
    );
  }

  res.json({ bookings });
});

adminRouter.post('/bookings/:id/approve', (req, res) => {
  try {
    runTransaction(() => {
      const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(req.params.id) as
        | Record<string, unknown>
        | undefined;
      if (!booking) throw Object.assign(new Error('Booking not found.'), { status: 404 });
      if (String(booking.status) !== 'Pending') {
        throw Object.assign(new Error(`Only Pending bookings can be approved (current: ${String(booking.status)}).`), { status: 400 });
      }
      const vehicle = db.prepare('SELECT status FROM vehicles WHERE id = ?').get(String(booking.vehicle_id)) as
        | { status: string }
        | undefined;
      if (!vehicle || vehicle.status === 'Maintenance' || vehicle.status === 'Inactive') {
        throw Object.assign(new Error('Cannot approve booking while vehicle is inactive or under maintenance.'), { status: 409 });
      }

      // Enforce mandatory Aadhaar Card (front & back) + Driving Licence (front & back) KYC approval
      const kyc = getCustomerKycData(String(booking.customer_id)).summary;
      if (!kyc.isKycApproved) {
        if (kyc.overallStatus === 'Rejected' && kyc.rejectedDocuments.length > 0) {
          throw Object.assign(
            new Error(
              `Booking confirmation blocked: Customer KYC documents were rejected (${kyc.rejectedDocuments
                .map((r) => `${r.label}: ${r.reason}`)
                .join('; ')}). Customer must re-upload corrected documents.`,
            ),
            { status: 409 },
          );
        }
        throw Object.assign(
          new Error(
            'Booking confirmation blocked: Customer must upload and receive admin approval for both Aadhaar Card (front & back) and Driving Licence (front & back) before booking confirmation.',
          ),
          { status: 409 },
        );
      }

      const now = new Date().toISOString();
      db.prepare("UPDATE bookings SET status = 'Approved', updated_at = ? WHERE id = ?").run(now, req.params.id);
      db.prepare(
        'INSERT INTO notifications (id, user_id, title, message, type, is_read, related_id, created_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)',
      ).run(
        `ntf-${crypto.randomUUID()}`,
        String(booking.customer_id),
        'Booking Approved',
        `Your booking ${String(booking.booking_code)} has been confirmed following KYC verification. Bring your original driving licence and Aadhaar to the pickup hub.`,
        'success',
        req.params.id,
        now,
      );
    });
    res.json({ message: 'Booking approved.' });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status ?? 500).json({ error: e.message });
  }
});

adminRouter.post('/bookings/:id/reject', (req, res) => {
  const { reason } = req.body as { reason?: string };
  const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(req.params.id) as
    | Record<string, unknown>
    | undefined;
  if (!booking) {
    res.status(404).json({ error: 'Booking not found.' });
    return;
  }
  if (String(booking.status) !== 'Pending') {
    res.status(400).json({ error: 'Only Pending bookings can be rejected.' });
    return;
  }
  const now = new Date().toISOString();
  const cleanReason = reason?.trim() || 'Vehicle unavailable for operational reasons.';
  runTransaction(() => {
    db.prepare("UPDATE bookings SET status = 'Rejected', rejection_reason = ?, updated_at = ? WHERE id = ?").run(
      cleanReason,
      now,
      req.params.id,
    );
    restoreRedeemedReferralIfAny(req.params.id);
    db.prepare(
      'INSERT INTO notifications (id, user_id, title, message, type, is_read, related_id, created_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)',
    ).run(
      `ntf-${crypto.randomUUID()}`,
      String(booking.customer_id),
      'Booking Rejected',
      `Booking ${String(booking.booking_code)} was rejected: ${cleanReason}`,
      'error',
      req.params.id,
      now,
    );
  });
  res.json({ message: 'Booking rejected.' });
});

adminRouter.post('/bookings/:id/cancel', (req, res) => {
  const { reason } = req.body as { reason?: string };
  const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(req.params.id) as
    | Record<string, unknown>
    | undefined;
  if (!booking) {
    res.status(404).json({ error: 'Booking not found.' });
    return;
  }
  if (!['Pending', 'Approved'].includes(String(booking.status))) {
    res.status(400).json({ error: 'Only Pending or Approved bookings can be cancelled.' });
    return;
  }
  const now = new Date().toISOString();
  runTransaction(() => {
    db.prepare("UPDATE bookings SET status = 'Cancelled', rejection_reason = ?, updated_at = ? WHERE id = ?").run(
      reason?.trim() || 'Cancelled by administrator.',
      now,
      req.params.id,
    );
    restoreRedeemedReferralIfAny(req.params.id);
    db.prepare(
      'INSERT INTO notifications (id, user_id, title, message, type, is_read, related_id, created_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)',
    ).run(
      `ntf-${crypto.randomUUID()}`,
      String(booking.customer_id),
      'Booking Cancelled by Admin',
      `Booking ${String(booking.booking_code)} was cancelled by PRUVO operations.`,
      'warning',
      req.params.id,
      now,
    );
  });
  res.json({ message: 'Booking cancelled.' });
});

adminRouter.post('/bookings/:id/pickup', (req: AuthenticatedRequest, res) => {
  const {
    registrationNumber,
    verifiedIdentity,
    verifiedLicence,
    odometerStart,
    fuelLevelStart,
    exteriorCondition,
    interiorCondition,
    scratchesNotes,
    photos,
    accessories,
    customerConfirmed,
    notes,
    pickedUpAt,
    activateImmediately,
  } = req.body as {
    registrationNumber?: string;
    verifiedIdentity?: boolean;
    verifiedLicence?: boolean;
    odometerStart?: number;
    fuelLevelStart?: string;
    exteriorCondition?: 'Good' | 'Minor Wear' | 'Scratched' | 'Damaged';
    interiorCondition?: 'Clean' | 'Minor Wear' | 'Stained' | 'Damaged';
    scratchesNotes?: string;
    photos?: string[];
    accessories?: string[];
    customerConfirmed?: boolean;
    notes?: string;
    pickedUpAt?: string;
    activateImmediately?: boolean;
  };

  const extCond = exteriorCondition ?? 'Good';
  const intCond = interiorCondition ?? 'Clean';
  const fuelLvl = fuelLevelStart || 'Full';
  const odo = Number(odometerStart ?? 0);

  const check = validatePreTripInspectionInput({
    bookingId: req.params.id,
    odometerStart: odo,
    fuelLevelStart: fuelLvl,
    exteriorCondition: extCond,
    interiorCondition: intCond,
    verifiedIdentity,
    verifiedLicence,
  });
  if (!check.valid) {
    res.status(400).json({ error: check.error });
    return;
  }

  try {
    const nextStatus = activateImmediately ? 'Active' : 'Pickup Confirmed';
    runTransaction(() => {
      const booking = db
        .prepare(
          `SELECT b.*, v.registration_number AS vehicle_reg
           FROM bookings b
           JOIN vehicles v ON b.vehicle_id = v.id
           WHERE b.id = ?`,
        )
        .get(req.params.id) as Record<string, unknown> | undefined;
      if (!booking) throw Object.assign(new Error('Booking not found.'), { status: 404 });
      if (String(booking.status) !== 'Approved') {
        throw Object.assign(new Error('Only Approved bookings can proceed to Digital Pickup Passport.'), {
          status: 400,
        });
      }
      const kyc = getCustomerKycData(String(booking.customer_id)).summary;
      if (!kyc.isKycApproved) {
        throw Object.assign(
          new Error(
            'Vehicle pickup approval blocked: Customer Aadhaar Card and Driving Licence must be verified before handover.',
          ),
          { status: 409 },
        );
      }
      const existingInspection = db
        .prepare('SELECT id FROM pickup_records WHERE booking_id = ?')
        .get(req.params.id) as { id: string } | undefined;
      if (existingInspection) {
        throw Object.assign(new Error('An inspection record is already linked to this booking.'), {
          status: 409,
        });
      }

      const now = new Date().toISOString();
      const handoffTime = pickedUpAt && Number.isFinite(Date.parse(pickedUpAt)) ? pickedUpAt : now;
      const regNo = (registrationNumber ?? '').trim().toUpperCase() || String(booking.vehicle_reg ?? '');
      const cleanPhotos = Array.isArray(photos) ? photos.filter((p) => typeof p === 'string').slice(0, 6) : [];
      const cleanAccessories = Array.isArray(accessories)
        ? accessories.map((a) => String(a).trim()).filter(Boolean).slice(0, 12)
        : [];
      const custConf = Boolean(customerConfirmed);

      db.prepare(
        `INSERT INTO pickup_records (
          id, booking_id, registration_number, verified_identity, verified_licence,
          odometer_start, fuel_level_start, exterior_condition, interior_condition,
          scratches_notes, photos_json, accessories_json, customer_confirmed, customer_confirmed_at,
          notes, confirmed_by, picked_up_at
        ) VALUES (?, ?, ?, 1, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        `pck-${crypto.randomUUID()}`,
        req.params.id,
        regNo,
        odo,
        fuelLevelStart || 'Full',
        extCond,
        intCond,
        scratchesNotes?.trim() || null,
        JSON.stringify(cleanPhotos),
        JSON.stringify(cleanAccessories),
        custConf ? 1 : 0,
        custConf ? now : null,
        notes?.trim() || null,
        req.user!.id,
        handoffTime,
      );

      db.prepare(
        `UPDATE bookings
         SET status = ?, pickup_confirmed_at = ?, customer_pickup_confirmed_at = ?, updated_at = ?
         WHERE id = ?`,
      ).run(nextStatus, now, custConf ? now : null, now, req.params.id);

      db.prepare("UPDATE vehicles SET status = 'Rented', updated_at = ? WHERE id = ?").run(
        now,
        String(booking.vehicle_id),
      );

      db.prepare(
        'INSERT INTO notifications (id, user_id, title, message, type, is_read, related_id, created_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)',
      ).run(
        `ntf-${crypto.randomUUID()}`,
        String(booking.customer_id),
        nextStatus === 'Active' ? 'Vehicle Handover & Trip Active' : 'Digital Pickup Passport Issued',
        nextStatus === 'Active'
          ? `Pickup Passport recorded for ${String(booking.booking_code)}. Your rental trip is now Active!`
          : `Digital Pickup Passport issued for ${String(booking.booking_code)}. Review and confirm vehicle inspection in your dashboard.`,
        'success',
        req.params.id,
        now,
      );
    });

    res.json({
      status: nextStatus,
      message:
        nextStatus === 'Active'
          ? 'Digital Pickup Passport recorded and rental trip is now Active.'
          : 'Digital Pickup Passport recorded (Pickup Confirmed).',
    });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status ?? 500).json({ error: e.message });
  }
});

adminRouter.post('/bookings/:id/start-trip', (_req, res) => {
  try {
    runTransaction(() => {
      const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(_req.params.id) as
        | Record<string, unknown>
        | undefined;
      if (!booking) throw Object.assign(new Error('Booking not found.'), { status: 404 });
      const linkedInspection = db
        .prepare('SELECT id FROM pickup_records WHERE booking_id = ?')
        .get(_req.params.id) as { id: string } | undefined;
      if (!linkedInspection) {
        throw Object.assign(
          new Error(
            'Pre-trip vehicle inspection record (odometer, fuel level, and condition) must be linked to this booking before moving it to Active status.',
          ),
          { status: 409 },
        );
      }
      if (String(booking.status) !== 'Pickup Confirmed') {
        throw Object.assign(
          new Error(`Only Pickup Confirmed bookings can transition to Active (current: ${String(booking.status)}).`),
          { status: 400 },
        );
      }

      const now = new Date().toISOString();
      db.prepare("UPDATE bookings SET status = 'Active', updated_at = ? WHERE id = ?").run(now, _req.params.id);
      db.prepare("UPDATE vehicles SET status = 'Rented', updated_at = ? WHERE id = ?").run(
        now,
        String(booking.vehicle_id),
      );
      db.prepare(
        'INSERT INTO notifications (id, user_id, title, message, type, is_read, related_id, created_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)',
      ).run(
        `ntf-${crypto.randomUUID()}`,
        String(booking.customer_id),
        'Rental Trip Active',
        `Your trip for booking ${String(booking.booking_code)} is now Active. ReturnGuard is tracking your scheduled return.`,
        'info',
        _req.params.id,
        now,
      );
    });
    res.json({ message: 'Rental trip is now Active.' });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status ?? 500).json({ error: e.message });
  }
});

adminRouter.post('/bookings/:id/return', (req: AuthenticatedRequest, res) => {
  const {
    odometerEnd,
    fuelLevelEnd,
    exteriorCondition,
    interiorCondition,
    conditionStatus,
    scratchesNotes,
    damageNotes,
    damageClaimStatus,
    photos,
    accessories,
    damageCharges,
    additionalCharges,
    actualReturnedAt,
    sendToMaintenance,
    finalizeImmediately,
  } = req.body as {
    odometerEnd?: number;
    fuelLevelEnd?: string;
    exteriorCondition?: 'Good' | 'Minor Wear' | 'Scratched' | 'Damaged';
    interiorCondition?: 'Clean' | 'Minor Wear' | 'Stained' | 'Damaged';
    conditionStatus?: 'Good' | 'Minor Wear' | 'Damaged';
    scratchesNotes?: string;
    damageNotes?: string;
    damageClaimStatus?: DamageClaimStatus;
    photos?: string[];
    accessories?: string[];
    damageCharges?: number;
    additionalCharges?: number;
    actualReturnedAt?: string;
    sendToMaintenance?: boolean;
    finalizeImmediately?: boolean;
  };

  const odoEnd = Number(odometerEnd ?? 0);
  const dmgFee = Math.max(0, Number(damageCharges ?? 0));
  const addFee = Math.max(0, Number(additionalCharges ?? 0));
  const condition = conditionStatus ?? 'Good';
  const extCond = exteriorCondition ?? (condition === 'Damaged' ? 'Damaged' : condition === 'Minor Wear' ? 'Minor Wear' : 'Good');
  const intCond = interiorCondition ?? (condition === 'Damaged' ? 'Damaged' : condition === 'Minor Wear' ? 'Minor Wear' : 'Clean');

  if (!['Good', 'Minor Wear', 'Damaged'].includes(condition)) {
    res.status(400).json({ error: 'Invalid condition status.' });
    return;
  }

  const resolvedClaimStatus: DamageClaimStatus =
    damageClaimStatus && ['None', 'Pending Review', 'Settled'].includes(damageClaimStatus)
      ? damageClaimStatus
      : dmgFee > 0 || condition === 'Damaged'
        ? 'Pending Review'
        : 'None';

  try {
    const shouldFinalize = finalizeImmediately !== false;
    const settlement = runTransaction(() => {
      const booking = db
        .prepare(
          `SELECT b.*, v.price_per_day, v.registration_number AS vehicle_reg
           FROM bookings b
           JOIN vehicles v ON b.vehicle_id = v.id
           WHERE b.id = ?`,
        )
        .get(req.params.id) as Record<string, unknown> | undefined;
      if (!booking) throw Object.assign(new Error('Booking not found.'), { status: 404 });
      const bStatus = String(booking.status);
      if (bStatus !== 'Active' && bStatus !== 'Pickup Confirmed') {
        throw Object.assign(new Error('Only Active or Pickup Confirmed rentals can be returned.'), {
          status: 400,
        });
      }

      const pickup = db
        .prepare('SELECT odometer_start, registration_number FROM pickup_records WHERE booking_id = ?')
        .get(req.params.id) as { odometer_start: number; registration_number: string } | undefined;
      if (pickup && odoEnd < pickup.odometer_start) {
        throw Object.assign(
          new Error(`Return odometer (${odoEnd}) cannot be less than pickup odometer (${pickup.odometer_start}).`),
          { status: 400 },
        );
      }

      const returnedAt =
        actualReturnedAt && Number.isFinite(Date.parse(actualReturnedAt))
          ? new Date(actualReturnedAt).toISOString()
          : new Date().toISOString();
      const { lateFeeCharges } = calculateLateFee(
        String(booking.return_at),
        returnedAt,
        Number(booking.price_per_day),
      );

      const preBookedAddons = Number(booking.additional_charges ?? 0);
      const totalEstimated = Number(booking.total_estimated_amount);
      const finalSettlementAmount = totalEstimated + dmgFee + lateFeeCharges + addFee;
      const now = new Date().toISOString();
      const regNo = pickup?.registration_number || String(booking.vehicle_reg ?? '');
      const cleanPhotos = Array.isArray(photos) ? photos.filter((p) => typeof p === 'string').slice(0, 6) : [];
      const cleanAccessories = Array.isArray(accessories)
        ? accessories.map((a) => String(a).trim()).filter(Boolean).slice(0, 12)
        : [];

      db.prepare(
        `INSERT INTO return_records (
          id, booking_id, registration_number, odometer_end, fuel_level_end,
          exterior_condition, interior_condition, condition_status, scratches_notes,
          damage_notes, damage_claim_status, photos_json, accessories_json,
          damage_charges, late_fee_charges, additional_charges,
          final_settlement_amount, confirmed_by, returned_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        `ret-${crypto.randomUUID()}`,
        req.params.id,
        regNo,
        odoEnd,
        fuelLevelEnd || 'Full',
        extCond,
        intCond,
        condition,
        scratchesNotes?.trim() || null,
        damageNotes?.trim() || null,
        resolvedClaimStatus,
        JSON.stringify(cleanPhotos),
        JSON.stringify(cleanAccessories),
        dmgFee,
        lateFeeCharges,
        addFee,
        finalSettlementAmount,
        req.user!.id,
        returnedAt,
      );

      const nextBookingStatus = shouldFinalize ? 'Completed' : 'Returned';
      db.prepare('UPDATE bookings SET status = ?, returned_at = ?, updated_at = ? WHERE id = ?').run(
        nextBookingStatus,
        returnedAt,
        now,
        req.params.id,
      );

      const nextVehicleStatus =
        sendToMaintenance || condition === 'Damaged' ? 'Maintenance' : 'Available';
      db.prepare('UPDATE vehicles SET status = ?, updated_at = ? WHERE id = ?').run(
        nextVehicleStatus,
        now,
        String(booking.vehicle_id),
      );

      const payRow = db
        .prepare('SELECT * FROM payments WHERE booking_id = ? ORDER BY created_at DESC LIMIT 1')
        .get(req.params.id) as Record<string, unknown> | undefined;

      if (payRow) {
        db.prepare(
          `UPDATE payments
           SET additional_charges = ?, late_return_charges = ?, damage_charges = ?,
               final_amount = ?,
               status = CASE WHEN ? = 1 THEN 'Completed' ELSE status END,
               paid_at = CASE WHEN ? = 1 THEN COALESCE(paid_at, ?) ELSE paid_at END,
               updated_at = ?
           WHERE id = ?`,
        ).run(
          preBookedAddons + addFee,
          lateFeeCharges,
          dmgFee,
          finalSettlementAmount,
          shouldFinalize ? 1 : 0,
          shouldFinalize ? 1 : 0,
          now,
          now,
          String(payRow.id),
        );
      }

      db.prepare(
        'INSERT INTO notifications (id, user_id, title, message, type, is_read, related_id, created_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)',
      ).run(
        `ntf-${crypto.randomUUID()}`,
        String(booking.customer_id),
        shouldFinalize ? 'Vehicle Return Completed' : 'Vehicle Return Inspected',
        shouldFinalize
          ? `Return inspected for ${String(booking.booking_code)}. Final settlement: ₹${finalSettlementAmount.toLocaleString('en-IN')}.`
          : `Return inspection logged for ${String(booking.booking_code)}. Final settlement pending closure: ₹${finalSettlementAmount.toLocaleString('en-IN')}.`,
        'info',
        req.params.id,
        now,
      );

      if (shouldFinalize) {
        unlockReferralRewardOnFirstRental(String(booking.customer_id), req.params.id, now);
      }

      return {
        status: nextBookingStatus,
        lateFeeCharges,
        dmgFee,
        addFee,
        finalSettlementAmount,
        nextVehicleStatus,
        damageClaimStatus: resolvedClaimStatus,
      };
    });

    res.json({
      message: shouldFinalize
        ? 'Vehicle return recorded and booking completed.'
        : 'Vehicle return inspection recorded (Returned). Finalize settlement to complete.',
      settlement,
    });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status ?? 500).json({ error: e.message });
  }
});

adminRouter.patch('/bookings/:id/damage-claim', (req, res) => {
  const { damageClaimStatus, damageNotes } = req.body as {
    damageClaimStatus?: DamageClaimStatus;
    damageNotes?: string;
  };
  if (!damageClaimStatus || !['None', 'Pending Review', 'Settled'].includes(damageClaimStatus)) {
    res.status(400).json({ error: 'Damage claim status must be None, Pending Review, or Settled.' });
    return;
  }

  const booking = db.prepare('SELECT id, booking_code, customer_id FROM bookings WHERE id = ?').get(req.params.id) as
    | { id: string; booking_code: string; customer_id: string }
    | undefined;
  const retRow = db.prepare('SELECT id FROM return_records WHERE booking_id = ?').get(req.params.id) as
    | { id: string }
    | undefined;
  if (!booking || !retRow) {
    res.status(404).json({ error: 'Return inspection record not found for this booking.' });
    return;
  }

  const now = new Date().toISOString();
  runTransaction(() => {
    db.prepare(
      'UPDATE return_records SET damage_claim_status = ?, damage_notes = COALESCE(?, damage_notes) WHERE booking_id = ?',
    ).run(damageClaimStatus, damageNotes?.trim() ? damageNotes.trim() : null, req.params.id);

    db.prepare(
      'INSERT INTO notifications (id, user_id, title, message, type, is_read, related_id, created_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)',
    ).run(
      `ntf-${crypto.randomUUID()}`,
      booking.customer_id,
      `Damage Claim Status: ${damageClaimStatus}`,
      `Inspection claim status for booking ${booking.booking_code} updated to ${damageClaimStatus}.`,
      damageClaimStatus === 'Settled' ? 'success' : 'info',
      booking.id,
      now,
    );
  });

  res.json({ message: `Damage claim updated to ${damageClaimStatus}.`, damageClaimStatus });
});

adminRouter.post('/bookings/:id/complete', (_req, res) => {
  try {
    runTransaction(() => {
      const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(_req.params.id) as
        | Record<string, unknown>
        | undefined;
      if (!booking) throw Object.assign(new Error('Booking not found.'), { status: 404 });
      if (String(booking.status) !== 'Returned') {
        throw Object.assign(
          new Error(`Only Returned bookings can be marked Completed (current: ${String(booking.status)}).`),
          { status: 400 },
        );
      }
      const now = new Date().toISOString();
      db.prepare("UPDATE bookings SET status = 'Completed', updated_at = ? WHERE id = ?").run(now, _req.params.id);
      const payRow = db
        .prepare('SELECT * FROM payments WHERE booking_id = ? ORDER BY created_at DESC LIMIT 1')
        .get(_req.params.id) as Record<string, unknown> | undefined;
      if (payRow) {
        db.prepare(
          "UPDATE payments SET status = 'Completed', paid_at = COALESCE(paid_at, ?), updated_at = ? WHERE id = ?",
        ).run(now, now, String(payRow.id));
      }
      db.prepare(
        'INSERT INTO notifications (id, user_id, title, message, type, is_read, related_id, created_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)',
      ).run(
        `ntf-${crypto.randomUUID()}`,
        String(booking.customer_id),
        'Rental Booking Completed',
        `Booking ${String(booking.booking_code)} settlement is finalized and closed. Thank you for choosing PRUVO!`,
        'success',
        _req.params.id,
        now,
      );
      unlockReferralRewardOnFirstRental(String(booking.customer_id), _req.params.id, now);
    });
    res.json({ message: 'Booking finalized and marked Completed.' });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status ?? 500).json({ error: e.message });
  }
});

// Rental Extension Request Management
adminRouter.get('/extensions', (req, res) => {
  const statusFilter = String(req.query.status ?? '').trim();
  const rows = db
    .prepare(
      `SELECT r.*, b.booking_code, u.full_name AS customer_name, v.name AS vehicle_name
       FROM rental_extension_requests r
       JOIN bookings b ON r.booking_id = b.id
       JOIN users u ON r.customer_id = u.id
       JOIN vehicles v ON b.vehicle_id = v.id
       ORDER BY CASE WHEN r.status = 'Pending' THEN 0 ELSE 1 END, r.created_at DESC`,
    )
    .all() as Array<Record<string, unknown>>;

  let extensionRequests = rows.map(mapExtensionRequestRow);
  if (statusFilter && statusFilter !== 'All') {
    extensionRequests = extensionRequests.filter((e) => e.status === statusFilter);
  }
  res.json({ extensionRequests });
});

adminRouter.post('/extensions/:id/approve', (req: AuthenticatedRequest, res) => {
  const { adminNotes } = (req.body ?? {}) as { adminNotes?: string };
  try {
    const updatedExt = runTransaction(() => {
      const ext = db
        .prepare('SELECT * FROM rental_extension_requests WHERE id = ?')
        .get(req.params.id) as Record<string, unknown> | undefined;
      if (!ext) throw Object.assign(new Error('Extension request not found.'), { status: 404 });
      if (String(ext.status) !== 'Pending') {
        throw Object.assign(new Error(`Extension request is already ${String(ext.status)}.`), {
          status: 400,
        });
      }

      const booking = db
        .prepare(
          `SELECT b.*, v.price_per_day, v.security_deposit
           FROM bookings b
           JOIN vehicles v ON b.vehicle_id = v.id
           WHERE b.id = ?`,
        )
        .get(String(ext.booking_id)) as Record<string, unknown> | undefined;
      if (!booking) throw Object.assign(new Error('Parent booking not found.'), { status: 404 });

      const bStatus = String(booking.status);
      if (!['Approved', 'Pickup Confirmed', 'Active'].includes(bStatus)) {
        throw Object.assign(
          new Error(`Cannot approve extension while booking is ${bStatus}.`),
          { status: 400 },
        );
      }

      const requestedReturnAt = String(ext.requested_return_at);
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
          String(booking.id),
          requestedReturnAt,
          String(booking.return_at),
        );
      if (overlap) {
        throw Object.assign(
          new Error('Approval blocked: another booking overlaps the requested extension dates.'),
          { status: 409 },
        );
      }

      const pickupMs = Date.parse(String(booking.pickup_at));
      const newReturnMs = Date.parse(requestedReturnAt);
      const newTotalDays = Math.max(1, Math.ceil((newReturnMs - pickupMs) / (1000 * 60 * 60 * 24)));

      let addonIds: string[] = [];
      try {
        const parsedAddons = JSON.parse(String(booking.optional_charges_json ?? '[]')) as Array<{ id?: string }>;
        addonIds = parsedAddons.map((a) => String(a.id ?? '')).filter(Boolean);
      } catch {
        addonIds = [];
      }

      const currentBreakdown = calculateRentalBreakdown({
        pricePerDay: Number(booking.price_per_day),
        securityDeposit: Number(booking.security_deposit),
        rentalDays: Number(booking.rental_days),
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

      const now = new Date().toISOString();
      db.prepare(
        `UPDATE bookings
         SET return_at = ?, rental_days = ?, base_amount = ?, discount_amount = ?,
             additional_charges = ?, optional_charges_json = ?, total_estimated_amount = ?, updated_at = ?
         WHERE id = ?`,
      ).run(
        requestedReturnAt,
        newBreakdown.rentalDays,
        newBreakdown.baseRentalAmount,
        newBreakdown.discountAmount,
        newBreakdown.additionalCharges,
        JSON.stringify(newBreakdown.optionalCharges),
        newBreakdown.totalPayableAtBooking,
        now,
        String(booking.id),
      );

      db.prepare(
        `UPDATE payments
         SET base_rental_amount = ?, discount_amount = ?, additional_charges = ?,
             final_amount = ? + late_return_charges + damage_charges, updated_at = ?
         WHERE booking_id = ?`,
      ).run(
        newBreakdown.baseRentalAmount,
        newBreakdown.discountAmount,
        newBreakdown.additionalCharges,
        newBreakdown.totalPayableAtBooking,
        now,
        String(booking.id),
      );

      db.prepare(
        `UPDATE rental_extension_requests
         SET status = 'Approved', admin_notes = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ?
         WHERE id = ?`,
      ).run(adminNotes?.trim() || 'Approved by hub operations', req.user!.id, now, now, req.params.id);

      db.prepare(
        'INSERT INTO notifications (id, user_id, title, message, type, is_read, related_id, created_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)',
      ).run(
        `ntf-${crypto.randomUUID()}`,
        String(booking.customer_id),
        'Rental Extension Approved',
        `Extension approved for ${String(booking.booking_code)}. New return schedule: ${new Date(requestedReturnAt).toLocaleString('en-IN')}.`,
        'success',
        String(booking.id),
        now,
      );

      const saved = db
        .prepare(
          `SELECT r.*, b.booking_code, u.full_name AS customer_name, v.name AS vehicle_name
           FROM rental_extension_requests r
           JOIN bookings b ON r.booking_id = b.id
           JOIN users u ON r.customer_id = u.id
           JOIN vehicles v ON b.vehicle_id = v.id
           WHERE r.id = ?`,
        )
        .get(req.params.id) as Record<string, unknown>;
      return mapExtensionRequestRow(saved);
    });

    res.json({ message: 'Rental extension approved and FairFare totals updated.', extensionRequest: updatedExt });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status ?? 500).json({ error: e.message });
  }
});

adminRouter.post('/extensions/:id/reject', (req: AuthenticatedRequest, res) => {
  const { adminNotes } = (req.body ?? {}) as { adminNotes?: string };
  const ext = db
    .prepare('SELECT * FROM rental_extension_requests WHERE id = ?')
    .get(req.params.id) as Record<string, unknown> | undefined;
  if (!ext) {
    res.status(404).json({ error: 'Extension request not found.' });
    return;
  }
  if (String(ext.status) !== 'Pending') {
    res.status(400).json({ error: `Extension request is already ${String(ext.status)}.` });
    return;
  }
  const cleanNotes = adminNotes?.trim() || 'Vehicle required for another scheduled reservation.';
  const now = new Date().toISOString();

  runTransaction(() => {
    db.prepare(
      `UPDATE rental_extension_requests
       SET status = 'Rejected', admin_notes = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ?
       WHERE id = ?`,
    ).run(cleanNotes, req.user!.id, now, now, req.params.id);

    const bRow = db
      .prepare('SELECT booking_code, customer_id FROM bookings WHERE id = ?')
      .get(String(ext.booking_id)) as { booking_code: string; customer_id: string } | undefined;
    if (bRow) {
      db.prepare(
        'INSERT INTO notifications (id, user_id, title, message, type, is_read, related_id, created_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)',
      ).run(
        `ntf-${crypto.randomUUID()}`,
        bRow.customer_id,
        'Rental Extension Declined',
        `Extension request for ${bRow.booking_code} could not be approved (${cleanNotes}).`,
        'warning',
        String(ext.booking_id),
        now,
      );
    }
  });

  res.json({ message: 'Rental extension request declined.' });
});

// Payments & Refunds
adminRouter.get('/payments', (req, res) => {
  const status = String(req.query.status ?? '').trim();
  const rows = db
    .prepare(
      `SELECT p.*, b.booking_code, u.full_name AS customer_name, u.email AS customer_email, v.name AS vehicle_name
       FROM payments p
       JOIN bookings b ON p.booking_id = b.id
       JOIN users u ON p.customer_id = u.id
       JOIN vehicles v ON b.vehicle_id = v.id
       ORDER BY p.created_at DESC`,
    )
    .all() as Array<Record<string, unknown>>;

  let payments = rows.map((r) => {
    const p = mapPaymentRow(r);
    const refunds = (
      db.prepare('SELECT * FROM refunds WHERE payment_id = ? ORDER BY created_at DESC').all(p.id) as Array<
        Record<string, unknown>
      >
    ).map(mapRefundRow);
    p.refunds = refunds;
    return p;
  });

  if (status && status !== 'All') {
    payments = payments.filter((p) => p.status === status);
  }
  res.json({ payments });
});

adminRouter.post('/payments/:id/refund', (req: AuthenticatedRequest, res) => {
  const { amount, reason } = req.body as { amount?: number; reason?: string };
  const payRow = db.prepare('SELECT * FROM payments WHERE id = ?').get(req.params.id) as
    | Record<string, unknown>
    | undefined;
  if (!payRow) {
    res.status(404).json({ error: 'Payment record not found.' });
    return;
  }
  if (String(payRow.status) !== 'Completed') {
    res.status(400).json({ error: 'Only Completed payments can be refunded.' });
    return;
  }
  const refundAmt = Number(amount ?? 0);
  if (!Number.isFinite(refundAmt) || refundAmt <= 0 || refundAmt > Number(payRow.final_amount)) {
    res.status(400).json({ error: 'Refund amount must be between ₹1 and the paid amount.' });
    return;
  }
  if (!reason || reason.trim().length < 3) {
    res.status(400).json({ error: 'Refund reason is required.' });
    return;
  }

  const now = new Date().toISOString();
  const refundId = `ref-${crypto.randomUUID()}`;
  const refundRef = `RFD-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

  runTransaction(() => {
    db.prepare(
      `INSERT INTO refunds (id, refund_ref, payment_id, booking_id, customer_id, amount, reason, status, processed_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'Processed', ?, ?)`,
    ).run(
      refundId,
      refundRef,
      req.params.id,
      String(payRow.booking_id),
      String(payRow.customer_id),
      refundAmt,
      reason.trim(),
      req.user!.id,
      now,
    );

    if (refundAmt >= Number(payRow.final_amount)) {
      db.prepare("UPDATE payments SET status = 'Refunded', updated_at = ? WHERE id = ?").run(
        now,
        req.params.id,
      );
    }

    db.prepare(
      'INSERT INTO notifications (id, user_id, title, message, type, is_read, related_id, created_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)',
    ).run(
      `ntf-${crypto.randomUUID()}`,
      String(payRow.customer_id),
      'Refund Recorded',
      `Refund ${refundRef} for ₹${refundAmt.toLocaleString('en-IN')} has been processed (${reason.trim()}).`,
      'info',
      String(payRow.booking_id),
      now,
    );
  });

  res.status(201).json({ message: `Refund ${refundRef} recorded.` });
});

// Maintenance Management
adminRouter.get('/maintenance', (_req, res) => {
  const rows = db
    .prepare(
      `SELECT m.*, v.name AS vehicle_name, v.registration_number
       FROM maintenance_records m
       JOIN vehicles v ON m.vehicle_id = v.id
       ORDER BY m.created_at DESC`,
    )
    .all() as Array<Record<string, unknown>>;
  res.json({ records: rows.map(mapMaintenanceRow) });
});

adminRouter.post('/maintenance', (req: AuthenticatedRequest, res) => {
  const { vehicleId, title, description, cost, scheduledDate, nextServiceDue, downtimeHours, markVehicleUnavailable } =
    req.body as {
      vehicleId?: string;
      title?: string;
      description?: string;
      cost?: number;
      scheduledDate?: string;
      nextServiceDue?: string | null;
      downtimeHours?: number;
      markVehicleUnavailable?: boolean;
    };
  if (!vehicleId || !title || !scheduledDate) {
    res.status(400).json({ error: 'Vehicle, maintenance title, and scheduled date are required.' });
    return;
  }
  const vehicle = db.prepare('SELECT id, status FROM vehicles WHERE id = ?').get(vehicleId) as
    | { id: string; status: string }
    | undefined;
  if (!vehicle) {
    res.status(404).json({ error: 'Vehicle not found.' });
    return;
  }
  if (markVehicleUnavailable && vehicle.status === 'Rented') {
    res.status(409).json({ error: 'Vehicle is currently Rented. Complete return before marking under maintenance.' });
    return;
  }

  const now = new Date().toISOString();
  const id = `mnt-${crypto.randomUUID()}`;
  const status = markVehicleUnavailable ? 'In Progress' : 'Scheduled';
  const cleanNextDue = nextServiceDue && nextServiceDue.trim() ? nextServiceDue.trim() : null;
  const cleanDowntime = Math.max(0, Number(downtimeHours ?? 0) || 0);

  runTransaction(() => {
    db.prepare(
      `INSERT INTO maintenance_records (
        id, vehicle_id, title, description, cost, status, scheduled_date,
        next_service_due, downtime_hours, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      vehicleId,
      title.trim(),
      (description ?? '').trim() || 'Routine service & safety inspection.',
      Math.max(0, Number(cost ?? 0)),
      status,
      scheduledDate,
      cleanNextDue,
      cleanDowntime,
      req.user!.id,
      now,
      now,
    );
    if (markVehicleUnavailable) {
      db.prepare("UPDATE vehicles SET status = 'Maintenance', updated_at = ? WHERE id = ?").run(now, vehicleId);
    }
  });

  res.status(201).json({ message: 'Maintenance record created.' });
});

adminRouter.patch('/maintenance/:id', (req, res) => {
  const { status, cost, downtimeHours, nextServiceDue, restoreVehicleAvailability } = req.body as {
    status?: 'Scheduled' | 'In Progress' | 'Completed';
    cost?: number;
    downtimeHours?: number;
    nextServiceDue?: string | null;
    restoreVehicleAvailability?: boolean;
  };

  const rec = db.prepare('SELECT * FROM maintenance_records WHERE id = ?').get(req.params.id) as
    | Record<string, unknown>
    | undefined;
  if (!rec) {
    res.status(404).json({ error: 'Maintenance record not found.' });
    return;
  }
  if (!status || !['Scheduled', 'In Progress', 'Completed'].includes(status)) {
    res.status(400).json({ error: 'Valid maintenance status is required.' });
    return;
  }

  const now = new Date().toISOString();
  const nextDueVal =
    nextServiceDue !== undefined
      ? nextServiceDue && nextServiceDue.trim()
        ? nextServiceDue.trim()
        : null
      : rec.next_service_due
        ? String(rec.next_service_due)
        : null;
  const nextDowntime =
    downtimeHours !== undefined ? Math.max(0, Number(downtimeHours) || 0) : Number(rec.downtime_hours ?? 0);

  runTransaction(() => {
    db.prepare(
      `UPDATE maintenance_records
       SET status = ?, cost = ?, downtime_hours = ?, next_service_due = ?, completed_at = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      status,
      cost !== undefined ? Math.max(0, Number(cost)) : Number(rec.cost),
      nextDowntime,
      nextDueVal,
      status === 'Completed' ? now : null,
      now,
      req.params.id,
    );

    if (status === 'In Progress') {
      db.prepare("UPDATE vehicles SET status = 'Maintenance', updated_at = ? WHERE id = ? AND status != 'Rented'").run(
        now,
        String(rec.vehicle_id),
      );
    } else if (status === 'Completed') {
      if (restoreVehicleAvailability !== false) {
        db.prepare(
          `UPDATE vehicles
           SET status = CASE WHEN status = 'Maintenance' THEN 'Available' ELSE status END,
               next_service_due = COALESCE(?, next_service_due),
               updated_at = ?
           WHERE id = ?`,
        ).run(nextDueVal, now, String(rec.vehicle_id));
      } else if (nextDueVal) {
        db.prepare('UPDATE vehicles SET next_service_due = ?, updated_at = ? WHERE id = ?').run(
          nextDueVal,
          now,
          String(rec.vehicle_id),
        );
      }
    }
  });

  res.json({ message: `Maintenance record updated to ${status}.` });
});

// Support Inbox Management
adminRouter.get('/inquiries', (req, res) => {
  const statusFilter = String(req.query.status ?? '').trim();
  const rows = db
    .prepare(
      `SELECT * FROM contact_inquiries
       ORDER BY CASE WHEN COALESCE(status, 'Open') = 'Open' THEN 0 WHEN status = 'In Progress' THEN 1 ELSE 2 END, created_at DESC`,
    )
    .all() as Array<Record<string, unknown>>;
  let inquiries = rows.map(mapSupportInquiryRow);
  if (statusFilter && statusFilter !== 'All') {
    inquiries = inquiries.filter((i) => i.status === statusFilter);
  }
  res.json({ inquiries });
});

adminRouter.patch('/inquiries/:id', (req, res) => {
  const { status, adminResponse } = req.body as {
    status?: 'Open' | 'In Progress' | 'Resolved';
    adminResponse?: string;
  };
  const existing = db.prepare('SELECT * FROM contact_inquiries WHERE id = ?').get(req.params.id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Support inquiry not found.' });
    return;
  }

  const nextStatus = status ?? (String(existing.status ?? 'Open') as 'Open' | 'In Progress' | 'Resolved');
  if (!['Open', 'In Progress', 'Resolved'].includes(nextStatus)) {
    res.status(400).json({ error: 'Status must be Open, In Progress, or Resolved.' });
    return;
  }

  const cleanResp =
    adminResponse !== undefined
      ? adminResponse.trim() || null
      : existing.admin_response
        ? String(existing.admin_response)
        : null;
  const now = new Date().toISOString();
  const respondedAt = cleanResp ? now : existing.responded_at ? String(existing.responded_at) : null;

  runTransaction(() => {
    db.prepare(
      'UPDATE contact_inquiries SET status = ?, admin_response = ?, responded_at = ?, updated_at = ? WHERE id = ?',
    ).run(nextStatus, cleanResp, respondedAt, now, req.params.id);

    const targetUserId = existing.user_id
      ? String(existing.user_id)
      : (
          db
            .prepare("SELECT id FROM users WHERE LOWER(email) = LOWER(?) AND role = 'CUSTOMER' LIMIT 1")
            .get(String(existing.email)) as { id: string } | undefined
        )?.id;

    if (targetUserId) {
      db.prepare(
        'INSERT INTO notifications (id, user_id, title, message, type, is_read, related_id, created_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)',
      ).run(
        `ntf-${crypto.randomUUID()}`,
        targetUserId,
        `Support Update: ${String(existing.subject)}`,
        cleanResp
          ? `PRUVO Support (${nextStatus}): ${cleanResp.slice(0, 180)}`
          : `Your inquiry status changed to ${nextStatus}.`,
        nextStatus === 'Resolved' ? 'success' : 'info',
        req.params.id,
        now,
      );
    }
  });

  const updated = db
    .prepare('SELECT * FROM contact_inquiries WHERE id = ?')
    .get(req.params.id) as Record<string, unknown>;
  res.json({ message: `Inquiry updated (${nextStatus}).`, inquiry: mapSupportInquiryRow(updated) });
});

// Reports & CSV Export
function toCsv(rows: Array<Record<string, unknown>>): string {
  if (rows.length === 0) return '';
  const headers = Object.keys(rows[0]);
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? '' : String(v);
    return `"${s.replace(/"/g, '""')}"`;
  };
  return [headers.join(','), ...rows.map((r) => headers.map((h) => esc(r[h])).join(','))].join('\n');
}

adminRouter.get('/reports', (req, res) => {
  const type = String(req.query.type ?? 'revenue');
  const format = String(req.query.format ?? 'json');

  let rows: Array<Record<string, unknown>> = [];
  if (type === 'daily_revenue') {
    rows = db
      .prepare(
        `SELECT substr(created_at, 1, 10) AS date,
                COUNT(*) AS transactions,
                COALESCE(SUM(CASE WHEN status = 'Completed' THEN final_amount ELSE 0 END), 0) AS completed_revenue,
                COALESCE(SUM(CASE WHEN status = 'Pending' THEN final_amount ELSE 0 END), 0) AS pending_amount
         FROM payments
         GROUP BY substr(created_at, 1, 10)
         ORDER BY date DESC`,
      )
      .all() as Array<Record<string, unknown>>;
  } else if (type === 'monthly_revenue' || type === 'revenue') {
    rows = db
      .prepare(
        `SELECT substr(created_at, 1, 7) AS month,
                COUNT(*) AS transactions,
                COALESCE(SUM(CASE WHEN status = 'Completed' THEN final_amount ELSE 0 END), 0) AS completed_revenue,
                COALESCE(SUM(late_return_charges), 0) AS late_fees,
                COALESCE(SUM(damage_charges), 0) AS damage_fees
         FROM payments
         GROUP BY substr(created_at, 1, 7)
         ORDER BY month DESC`,
      )
      .all() as Array<Record<string, unknown>>;
  } else if (type === 'bookings') {
    rows = db
      .prepare(
        `SELECT b.booking_code, u.full_name AS customer_name, u.email AS customer_email,
                v.name AS vehicle_name, l.name AS pickup_hub, b.pickup_at, b.return_at,
                b.rental_days, b.total_estimated_amount, b.status
         FROM bookings b
         JOIN users u ON b.customer_id = u.id
         JOIN vehicles v ON b.vehicle_id = v.id
         JOIN rental_locations l ON b.pickup_location_id = l.id
         ORDER BY b.created_at DESC`,
      )
      .all() as Array<Record<string, unknown>>;
  } else if (type === 'customers') {
    rows = db
      .prepare(
        `SELECT u.full_name, u.email, u.phone, u.is_active,
                COALESCE(dl.status, 'Not Uploaded') AS licence_status,
                COUNT(b.id) AS total_bookings,
                COALESCE(SUM(CASE WHEN p.status = 'Completed' THEN p.final_amount ELSE 0 END), 0) AS lifetime_spend
         FROM users u
         LEFT JOIN driving_licences dl ON dl.user_id = u.id
         LEFT JOIN bookings b ON b.customer_id = u.id
         LEFT JOIN payments p ON p.booking_id = b.id
         WHERE u.role = 'CUSTOMER'
         GROUP BY u.id
         ORDER BY total_bookings DESC`,
      )
      .all() as Array<Record<string, unknown>>;
  } else if (type === 'utilization') {
    rows = db
      .prepare(
        `SELECT v.name AS vehicle_name, v.registration_number, c.name AS category,
                v.status AS current_status, v.price_per_day,
                COUNT(b.id) AS total_bookings,
                COALESCE(SUM(b.rental_days), 0) AS total_days_booked,
                COALESCE(SUM(CASE WHEN p.status = 'Completed' THEN p.final_amount ELSE 0 END), 0) AS revenue_generated
         FROM vehicles v
         LEFT JOIN vehicle_categories c ON v.category_slug = c.slug
         LEFT JOIN bookings b ON b.vehicle_id = v.id AND b.status != 'Cancelled' AND b.status != 'Rejected'
         LEFT JOIN payments p ON p.booking_id = b.id
         GROUP BY v.id
         ORDER BY revenue_generated DESC`,
      )
      .all() as Array<Record<string, unknown>>;
  } else if (type === 'maintenance') {
    rows = db
      .prepare(
        `SELECT v.name AS vehicle_name, v.registration_number, m.title, m.description,
                m.cost, m.downtime_hours, m.status, m.scheduled_date, m.next_service_due, m.completed_at
         FROM maintenance_records m
         JOIN vehicles v ON m.vehicle_id = v.id
         ORDER BY m.created_at DESC`,
      )
      .all() as Array<Record<string, unknown>>;
  } else {
    res.status(400).json({ error: 'Unknown report type.' });
    return;
  }

  if (format === 'csv') {
    const csv = toCsv(rows);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="pruvo-${type}-report.csv"`);
    res.send(csv);
    return;
  }

  res.json({ type, rows });
});

// Smart Fleet Insights & Statistical Demand Forecasting
adminRouter.get('/insights', (req, res) => {
  const from = String(req.query.from ?? '').trim() || null;
  const to = String(req.query.to ?? '').trim() || null;

  const dateFilters: string[] = [];
  const dateParams: string[] = [];
  if (from) {
    dateFilters.push('substr(b.created_at, 1, 10) >= ?');
    dateParams.push(from);
  }
  if (to) {
    dateFilters.push('substr(b.created_at, 1, 10) <= ?');
    dateParams.push(to);
  }
  const whereClause = dateFilters.length > 0 ? `WHERE ${dateFilters.join(' AND ')}` : '';
  const bookingJoinCond = dateFilters.length > 0 ? `AND ${dateFilters.join(' AND ')}` : '';

  const bookingRows = db
    .prepare(
      `SELECT b.id, b.status, b.rental_days, b.total_estimated_amount, b.created_at,
              v.id AS vehicle_id, v.name AS vehicle_name, v.registration_number,
              c.name AS category_name,
              COALESCE(CASE WHEN p.status = 'Completed' THEN p.final_amount ELSE 0 END, 0) AS completed_rev
       FROM bookings b
       JOIN vehicles v ON b.vehicle_id = v.id
       LEFT JOIN vehicle_categories c ON v.category_slug = c.slug
       LEFT JOIN payments p ON p.booking_id = b.id
       ${whereClause}`,
    )
    .all(...dateParams) as Array<{
    id: string;
    status: string;
    rental_days: number;
    total_estimated_amount: number;
    created_at: string;
    vehicle_id: string;
    vehicle_name: string;
    registration_number: string;
    category_name: string | null;
    completed_rev: number;
  }>;

  const totalBookings = bookingRows.length;
  const completedBookings = bookingRows.filter((b) => b.status === 'Completed').length;
  const cancelledBookings = bookingRows.filter((b) => b.status === 'Cancelled').length;
  const rejectedBookings = bookingRows.filter((b) => b.status === 'Rejected').length;
  const nonCancelled = bookingRows.filter((b) => b.status !== 'Cancelled' && b.status !== 'Rejected');
  const cancellationRatePct =
    totalBookings > 0 ? Math.round(((cancelledBookings + rejectedBookings) / totalBookings) * 100) : 0;
  const averageRentalDays =
    nonCancelled.length > 0
      ? Number(
          (
            nonCancelled.reduce((acc, b) => acc + Number(b.rental_days), 0) / nonCancelled.length
          ).toFixed(1),
        )
      : 0;
  const totalRevenue = bookingRows.reduce((acc, b) => acc + Number(b.completed_rev), 0);

  const fleetCountRow = db
    .prepare("SELECT COUNT(*) as total, SUM(CASE WHEN status = 'Rented' THEN 1 ELSE 0 END) as rented FROM vehicles WHERE status != 'Inactive'")
    .get() as { total: number; rented: number };
  const fleetUtilizationRatePct =
    fleetCountRow.total > 0 ? Math.round((Number(fleetCountRow.rented ?? 0) / fleetCountRow.total) * 100) : 0;

  // Vehicle ranking + utilization
  const rangeDays =
    from && to && Number.isFinite(Date.parse(from)) && Number.isFinite(Date.parse(to))
      ? Math.max(1, Math.ceil((Date.parse(to) - Date.parse(from)) / (24 * 60 * 60 * 1000)) + 1)
      : 30;

  const vehRows = db
    .prepare(
      `SELECT v.id AS vehicle_id, v.name AS vehicle_name, v.registration_number,
              COALESCE(c.name, v.category_slug) AS category_name,
              COUNT(b.id) AS bookings_count,
              COALESCE(SUM(CASE WHEN b.status NOT IN ('Cancelled', 'Rejected') THEN b.rental_days ELSE 0 END), 0) AS days_booked,
              COALESCE(SUM(CASE WHEN p.status = 'Completed' THEN p.final_amount ELSE 0 END), 0) AS revenue
       FROM vehicles v
       LEFT JOIN vehicle_categories c ON v.category_slug = c.slug
       LEFT JOIN bookings b ON b.vehicle_id = v.id ${bookingJoinCond}
       LEFT JOIN payments p ON p.booking_id = b.id
       WHERE v.status != 'Inactive'
       GROUP BY v.id
       ORDER BY bookings_count DESC, revenue DESC`,
    )
    .all(...dateParams) as Array<{
    vehicle_id: string;
    vehicle_name: string;
    registration_number: string;
    category_name: string;
    bookings_count: number;
    days_booked: number;
    revenue: number;
  }>;

  const mostRentedVehicles = vehRows.slice(0, 8).map((v) => ({
    vehicleId: v.vehicle_id,
    vehicleName: v.vehicle_name,
    registrationNumber: v.registration_number,
    categoryName: v.category_name,
    bookingsCount: Number(v.bookings_count),
    daysBooked: Number(v.days_booked),
    revenue: Number(v.revenue),
    utilizationPct: Math.min(100, Math.round((Number(v.days_booked) / rangeDays) * 100)),
  }));

  // Popular categories
  const catMap = new Map<string, { bookingsCount: number; daysBooked: number; revenue: number }>();
  for (const b of nonCancelled) {
    const cat = b.category_name || 'Other';
    const cur = catMap.get(cat) ?? { bookingsCount: 0, daysBooked: 0, revenue: 0 };
    cur.bookingsCount += 1;
    cur.daysBooked += Number(b.rental_days);
    cur.revenue += Number(b.completed_rev);
    catMap.set(cat, cur);
  }
  const popularCategories = Array.from(catMap.entries())
    .map(([category, val]) => ({ category, ...val }))
    .sort((a, b) => b.bookingsCount - a.bookingsCount || b.revenue - a.revenue);

  // Monthly trends
  const monthMap = new Map<string, { bookings: number; cancelled: number; revenue: number }>();
  for (const b of bookingRows) {
    const m = String(b.created_at).slice(0, 7);
    const cur = monthMap.get(m) ?? { bookings: 0, cancelled: 0, revenue: 0 };
    cur.bookings += 1;
    if (b.status === 'Cancelled' || b.status === 'Rejected') cur.cancelled += 1;
    cur.revenue += Number(b.completed_rev);
    monthMap.set(m, cur);
  }
  const monthlyTrends = Array.from(monthMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([month, v]) => ({ month, ...v }));

  // Maintenance frequency
  const maintWhere: string[] = [];
  const maintParams: string[] = [];
  if (from) {
    maintWhere.push('m.scheduled_date >= ?');
    maintParams.push(from);
  }
  if (to) {
    maintWhere.push('m.scheduled_date <= ?');
    maintParams.push(to);
  }
  const maintFilterSql = maintWhere.length > 0 ? `WHERE ${maintWhere.join(' AND ')}` : '';
  const maintRows = db
    .prepare(
      `SELECT v.id AS vehicle_id, v.name AS vehicle_name, v.registration_number,
              COUNT(m.id) AS service_count,
              COALESCE(SUM(m.cost), 0) AS total_cost,
              MAX(m.scheduled_date) AS last_service_date
       FROM maintenance_records m
       JOIN vehicles v ON m.vehicle_id = v.id
       ${maintFilterSql}
       GROUP BY v.id
       ORDER BY service_count DESC, total_cost DESC`,
    )
    .all(...maintParams) as Array<{
    vehicle_id: string;
    vehicle_name: string;
    registration_number: string;
    service_count: number;
    total_cost: number;
    last_service_date: string | null;
  }>;

  const maintenanceFrequency = maintRows.map((m) => ({
    vehicleId: m.vehicle_id,
    vehicleName: m.vehicle_name,
    registrationNumber: m.registration_number,
    serviceCount: Number(m.service_count),
    totalCost: Number(m.total_cost),
    lastServiceDate: m.last_service_date,
  }));
  const totalMaintenanceEvents = maintenanceFrequency.reduce((acc, m) => acc + m.serviceCount, 0);
  const totalMaintenanceCost = maintenanceFrequency.reduce((acc, m) => acc + m.totalCost, 0);

  // Statistical Demand Forecast (explicitly marked as estimate based on historical trend)
  const nowDate = new Date();
  const nextMonthDate = new Date(Date.UTC(nowDate.getUTCFullYear(), nowDate.getUTCMonth() + 1, 1));
  const nextMonthLabel = nextMonthDate.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });

  let projectedBookings = 0;
  let projectedRevenue = 0;
  let trendDirection: SmartFleetInsights['forecast']['trendDirection'] = 'Insufficient Data';

  if (monthlyTrends.length >= 2) {
    const recent = monthlyTrends.slice(-4);
    const n = recent.length;
    // Weighted recent moving average + linear slope
    const first = recent[0];
    const last = recent[n - 1];
    const slopeBookings = (last.bookings - first.bookings) / Math.max(1, n - 1);
    const slopeRevenue = (last.revenue - first.revenue) / Math.max(1, n - 1);
    const avgBookings = recent.reduce((acc, m) => acc + m.bookings, 0) / n;
    const avgRevenue = recent.reduce((acc, m) => acc + m.revenue, 0) / n;

    projectedBookings = Math.max(1, Math.round(avgBookings + slopeBookings * 0.65));
    projectedRevenue = Math.max(0, Math.round(avgRevenue + slopeRevenue * 0.65));
    trendDirection = slopeBookings > 0.35 ? 'Growing' : slopeBookings < -0.35 ? 'Softening' : 'Steady';
  } else if (monthlyTrends.length === 1) {
    projectedBookings = Math.max(1, monthlyTrends[0].bookings);
    projectedRevenue = Math.round(monthlyTrends[0].revenue);
    trendDirection = 'Steady';
  }

  const totalNonCancelled = Math.max(1, nonCancelled.length);
  const topDemandCategories = popularCategories.slice(0, 3).map((cat) => {
    const share = cat.bookingsCount / totalNonCancelled;
    return {
      category: cat.category,
      projectedBookings: Math.max(1, Math.round(projectedBookings * share)),
      basis: `${Math.round(share * 100)}% of historical category share`,
    };
  });

  const hubRows = db
    .prepare(
      `SELECT l.id AS location_id, l.name AS location_name, l.city,
              (SELECT COUNT(DISTINCT vl.vehicle_id)
               FROM vehicle_locations vl
               JOIN vehicles v ON vl.vehicle_id = v.id
               WHERE vl.location_id = l.id AND v.status != 'Inactive') AS fleet_count,
              COUNT(CASE WHEN b.id IS NOT NULL AND b.status NOT IN ('Cancelled', 'Rejected') THEN 1 END) AS bookings_count,
              COUNT(CASE WHEN b.id IS NOT NULL AND b.status = 'Completed' THEN 1 END) AS completed_count,
              COALESCE(SUM(CASE WHEN p.status = 'Completed' THEN p.final_amount ELSE 0 END), 0) AS revenue
       FROM rental_locations l
       LEFT JOIN bookings b ON b.pickup_location_id = l.id ${bookingJoinCond}
       LEFT JOIN payments p ON p.booking_id = b.id
       GROUP BY l.id
       ORDER BY bookings_count DESC, revenue DESC, l.city ASC`,
    )
    .all(...dateParams) as Array<{
    location_id: string;
    location_name: string;
    city: string;
    fleet_count: number;
    bookings_count: number;
    completed_count: number;
    revenue: number;
  }>;

  const totalHubBookings = Math.max(
    1,
    hubRows.reduce((acc, h) => acc + Number(h.bookings_count), 0),
  );
  const hubPerformance = hubRows.map((h) => ({
    locationId: h.location_id,
    locationName: h.location_name,
    city: h.city,
    fleetCount: Number(h.fleet_count),
    bookingsCount: Number(h.bookings_count),
    completedCount: Number(h.completed_count),
    revenue: Number(h.revenue),
    utilizationPct: Math.round((Number(h.bookings_count) / totalHubBookings) * 100),
  }));

  const insights: SmartFleetInsights = {
    range: { from, to },
    summary: {
      totalBookings,
      completedBookings,
      cancelledBookings,
      rejectedBookings,
      cancellationRatePct,
      averageRentalDays,
      totalRevenue,
      fleetUtilizationRatePct,
      totalMaintenanceEvents,
      totalMaintenanceCost,
    },
    mostRentedVehicles,
    popularCategories,
    monthlyTrends,
    maintenanceFrequency,
    hubPerformance,
    forecast: {
      isEstimate: true,
      disclaimer:
        'Statistical estimate derived from historical PRUVO booking and payment records — not a guaranteed demand figure.',
      methodology:
        'Weighted recent monthly average combined with linear booking trend slope.',
      nextMonthLabel,
      projectedBookings,
      projectedRevenue,
      trendDirection,
      topDemandCategories,
    },
  };

  res.json({ insights });
});
