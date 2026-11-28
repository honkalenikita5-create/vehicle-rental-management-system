import crypto from 'node:crypto';
import { Router } from 'express';
import {
  attachSupportedLocations,
  db,
  ensureVehiclePriceHistory,
  getAvailableReferralRewardsCount,
  mapCategoryRow,
  mapLocationRow,
  mapVehicleReviewRow,
  mapVehicleRow,
} from '../db.ts';
import type { AuthenticatedRequest } from '../auth.ts';
import { MapsGroundingServiceError, queryMapsGroundingForHub } from '../mapsGrounding.ts';
import { MapsRouteDistanceError, computeHubRouteDistance } from '../mapsRouteDistance.ts';
import { recommendVehicles } from '../../src/shared/recommendation.ts';
import { summarizePriceTrend } from '../../src/shared/priceTrend.ts';
import { summarizeVehicleReviews } from '../../src/shared/reviews.ts';
import { calculateReferralDiscount, normalizeReferralCode } from '../../src/shared/referrals.ts';
import {
  DEFAULT_USER_COORDS,
  haversineDistanceKm,
  inferHubCoordinates,
  resolveNearbyVehicles,
} from '../../src/shared/vicinity.ts';
import { filterHubsByCriteria, hasValidCoordinates, rankHubsByDistance } from '../../src/shared/hubMap.ts';
import { buildPopularCategorySuggestions } from '../../src/shared/searchSuggestions.ts';
import {
  OPTIONAL_ADDONS,
  calculateRentalBreakdown,
  computeNextAvailableSlots,
  validateBookingDates,
  validateEmail,
  validateIndianPhone,
} from '../../src/shared/validation.ts';
import {
  parseVehicleSearchParams,
  type VehicleDatasetFacets,
} from '../../src/shared/vehicleQuery.ts';
import type {
  AvailabilityAlternatives,
  FuelType,
  LuggageCapacity,
  TransmissionType,
  TripPurpose,
  Vehicle,
  VehicleStatus,
} from '../../src/shared/types.ts';

export const publicRouter = Router();

const BLOCKING_BOOKING_STATUSES = "('Pending', 'Approved', 'Pickup Confirmed', 'Active', 'Returned')";

export function getUnavailableVehicleIdsForRange(pickupAt: string, returnAt: string): Set<string> {
  const rows = db
    .prepare(
      `SELECT DISTINCT vehicle_id FROM bookings
       WHERE status IN ${BLOCKING_BOOKING_STATUSES}
         AND pickup_at < ?
         AND return_at > ?`,
    )
    .all(returnAt, pickupAt) as Array<{ vehicle_id: string }>;
  return new Set(rows.map((r) => r.vehicle_id));
}

function attachVehicleRatings(vehicles: Vehicle[]): Vehicle[] {
  if (vehicles.length === 0) return vehicles;
  const rows = db
    .prepare(
      `SELECT vehicle_id, AVG(rating) AS avg_rating, COUNT(*) AS review_count
       FROM vehicle_reviews
       GROUP BY vehicle_id`,
    )
    .all() as Array<{ vehicle_id: string; avg_rating: number; review_count: number }>;

  const statsMap = new Map<string, { averageRating: number; reviewCount: number }>();
  for (const r of rows) {
    const count = Number(r.review_count ?? 0);
    const avg = count > 0 ? Math.round(Number(r.avg_rating ?? 0) * 10) / 10 : 0;
    statsMap.set(String(r.vehicle_id), { averageRating: avg, reviewCount: count });
  }

  return vehicles.map((v) => {
    const s = statsMap.get(v.id);
    return {
      ...v,
      averageRating: s?.averageRating ?? 0,
      reviewCount: s?.reviewCount ?? 0,
    };
  });
}

function queryFullVehicles(includeInactive = false): Vehicle[] {
  const sql = `
    SELECT v.*, c.name AS category_name, l.name AS location_name, l.city AS location_city
    FROM vehicles v
    LEFT JOIN vehicle_categories c ON v.category_slug = c.slug
    LEFT JOIN rental_locations l ON v.location_id = l.id
    ${includeInactive ? '' : "WHERE v.status NOT IN ('Inactive', 'Maintenance')"}
    ORDER BY v.is_featured DESC, v.created_at DESC
  `;
  const rows = db.prepare(sql).all() as Array<Record<string, unknown>>;
  return attachVehicleRatings(attachSupportedLocations(rows.map(mapVehicleRow), false));
}

publicRouter.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'pruvo-api', timestamp: new Date().toISOString() });
});

publicRouter.get('/categories', (_req, res) => {
  const rows = db
    .prepare(
      `SELECT c.*,
              COUNT(DISTINCT CASE WHEN v.status NOT IN ('Inactive', 'Maintenance') THEN v.id END) AS vehicle_count,
              COUNT(DISTINCT CASE WHEN v.status = 'Available' THEN v.id END) AS available_vehicle_count,
              (
                SELECT COUNT(*)
                FROM bookings b
                JOIN vehicles bv ON b.vehicle_id = bv.id
                WHERE bv.category_slug = c.slug
                  AND b.status NOT IN ('Cancelled', 'Rejected')
              ) AS booking_count
       FROM vehicle_categories c
       LEFT JOIN vehicles v ON v.category_slug = c.slug
       GROUP BY c.id
       ORDER BY c.sort_order ASC`,
    )
    .all() as Array<Record<string, unknown>>;
  res.json({ categories: rows.map(mapCategoryRow) });
});

publicRouter.get('/locations/states', (_req, res) => {
  const rows = db
    .prepare(
      `SELECT s.code,
              s.name,
              s.is_union_territory,
              (SELECT COUNT(*)
               FROM rental_locations l
               WHERE l.is_active = 1
                 AND COALESCE(l.is_archived, 0) = 0
                 AND LOWER(l.state) = LOWER(s.name)) AS active_branch_count,
              (SELECT COUNT(DISTINCT vl.vehicle_id)
               FROM rental_locations l
               JOIN vehicle_locations vl ON vl.location_id = l.id
               JOIN vehicles v ON vl.vehicle_id = v.id
               WHERE l.is_active = 1
                 AND COALESCE(l.is_archived, 0) = 0
                 AND LOWER(l.state) = LOWER(s.name)
                 AND v.status = 'Available') AS available_vehicle_count
       FROM indian_states s
       ORDER BY s.name ASC`,
    )
    .all() as Array<Record<string, unknown>>;

  const states = rows.map((r) => {
    const activeBranchCount = Number(r.active_branch_count ?? 0);
    return {
      code: String(r.code),
      name: String(r.name),
      unionTerritory: Boolean(r.is_union_territory),
      activeBranchCount,
      availableVehicleCount: Number(r.available_vehicle_count ?? 0),
      hasActiveBranches: activeBranchCount > 0,
    };
  });

  res.json({ states, total: states.length });
});

publicRouter.get('/locations/cities', (req, res) => {
  const rawState = typeof req.query.state === 'string' ? req.query.state.trim() : '';
  let resolvedStateName: string | null = null;

  if (rawState && rawState.toLowerCase() !== 'all') {
    const stateRow = db
      .prepare('SELECT name FROM indian_states WHERE LOWER(name) = LOWER(?) OR LOWER(code) = LOWER(?) LIMIT 1')
      .get(rawState, rawState) as { name: string } | undefined;
    if (!stateRow) {
      res.status(404).json({ error: `Indian State or Union Territory not found: ${rawState}` });
      return;
    }
    resolvedStateName = stateRow.name;
  }

  const rows = db
    .prepare(
      `SELECT c.id,
              c.state_name,
              c.city_name,
              c.is_major,
              (SELECT COUNT(*)
               FROM rental_locations l
               WHERE l.is_active = 1
                 AND COALESCE(l.is_archived, 0) = 0
                 AND LOWER(l.state) = LOWER(c.state_name)
                 AND LOWER(l.city) = LOWER(c.city_name)) AS active_branch_count,
              (SELECT COUNT(DISTINCT vl.vehicle_id)
               FROM rental_locations l
               JOIN vehicle_locations vl ON vl.location_id = l.id
               JOIN vehicles v ON vl.vehicle_id = v.id
               WHERE l.is_active = 1
                 AND COALESCE(l.is_archived, 0) = 0
                 AND LOWER(l.state) = LOWER(c.state_name)
                 AND LOWER(l.city) = LOWER(c.city_name)
                 AND v.status = 'Available') AS available_vehicle_count
       FROM indian_cities c
       WHERE (? IS NULL OR LOWER(c.state_name) = LOWER(?))
       ORDER BY c.state_name ASC, c.city_name ASC`,
    )
    .all(resolvedStateName, resolvedStateName) as Array<Record<string, unknown>>;

  const cities = rows.map((r) => {
    const activeBranchCount = Number(r.active_branch_count ?? 0);
    return {
      id: String(r.id),
      state: String(r.state_name),
      city: String(r.city_name),
      major: Boolean(r.is_major),
      supported: true,
      activeBranchCount,
      hasActiveBranches: activeBranchCount > 0,
      availableVehicleCount: Number(r.available_vehicle_count ?? 0),
    };
  });

  res.json({ cities, total: cities.length });
});

publicRouter.get('/locations/search', (req, res) => {
  const keyword = typeof req.query.keyword === 'string' ? req.query.keyword.trim() : '';
  if (!keyword) {
    const allRows = db
      .prepare(
        `SELECT l.*,
                (SELECT COUNT(DISTINCT vl.vehicle_id)
                 FROM vehicle_locations vl
                 JOIN vehicles v ON vl.vehicle_id = v.id
                 WHERE vl.location_id = l.id AND v.status NOT IN ('Inactive', 'Maintenance')) AS vehicle_count,
                (SELECT COUNT(DISTINCT vl.vehicle_id)
                 FROM vehicle_locations vl
                 JOIN vehicles v ON vl.vehicle_id = v.id
                 WHERE vl.location_id = l.id AND v.status = 'Available') AS available_vehicle_count
         FROM rental_locations l
         WHERE l.is_active = 1 AND COALESCE(l.is_archived, 0) = 0
         ORDER BY l.state ASC, l.city ASC, l.name ASC`,
      )
      .all() as Array<Record<string, unknown>>;
    const branches = allRows.map((r) => ({
      ...mapLocationRow(r),
      vehicleCount: Number(r.vehicle_count ?? 0),
      availableVehicleCount: Number(r.available_vehicle_count ?? 0),
    }));
    res.json({ keyword: '', branches, cities: [], totalBranches: branches.length, totalCities: 0 });
    return;
  }

  const pattern = `%${keyword.toLowerCase()}%`;
  const branchRows = db
    .prepare(
      `SELECT l.*,
              (SELECT COUNT(DISTINCT vl.vehicle_id)
               FROM vehicle_locations vl
               JOIN vehicles v ON vl.vehicle_id = v.id
               WHERE vl.location_id = l.id AND v.status NOT IN ('Inactive', 'Maintenance')) AS vehicle_count,
              (SELECT COUNT(DISTINCT vl.vehicle_id)
               FROM vehicle_locations vl
               JOIN vehicles v ON vl.vehicle_id = v.id
               WHERE vl.location_id = l.id AND v.status = 'Available') AS available_vehicle_count
       FROM rental_locations l
       WHERE l.is_active = 1
         AND COALESCE(l.is_archived, 0) = 0
         AND (
           LOWER(l.state) LIKE ? OR
           LOWER(l.city) LIKE ? OR
           LOWER(COALESCE(l.district, '')) LIKE ? OR
           LOWER(COALESCE(l.hub_code, '')) LIKE ? OR
           LOWER(l.name) LIKE ? OR
           LOWER(l.address) LIKE ? OR
           LOWER(COALESCE(l.pin_code, '')) LIKE ?
         )
       ORDER BY l.state ASC, l.city ASC, l.name ASC`,
    )
    .all(pattern, pattern, pattern, pattern, pattern, pattern, pattern) as Array<Record<string, unknown>>;

  const branches = branchRows.map((r) => ({
    ...mapLocationRow(r),
    vehicleCount: Number(r.vehicle_count ?? 0),
    availableVehicleCount: Number(r.available_vehicle_count ?? 0),
  }));

  const cityRows = db
    .prepare(
      `SELECT c.id,
              c.state_name,
              c.city_name,
              c.is_major,
              (SELECT COUNT(*)
               FROM rental_locations l
               WHERE l.is_active = 1
                 AND COALESCE(l.is_archived, 0) = 0
                 AND LOWER(l.state) = LOWER(c.state_name)
                 AND LOWER(l.city) = LOWER(c.city_name)) AS active_branch_count,
              (SELECT COUNT(DISTINCT vl.vehicle_id)
               FROM rental_locations l
               JOIN vehicle_locations vl ON vl.location_id = l.id
               JOIN vehicles v ON vl.vehicle_id = v.id
               WHERE l.is_active = 1
                 AND COALESCE(l.is_archived, 0) = 0
                 AND LOWER(l.state) = LOWER(c.state_name)
                 AND LOWER(l.city) = LOWER(c.city_name)
                 AND v.status = 'Available') AS available_vehicle_count
       FROM indian_cities c
       WHERE LOWER(c.city_name) LIKE ? OR LOWER(c.state_name) LIKE ?
       ORDER BY c.state_name ASC, c.city_name ASC`,
    )
    .all(pattern, pattern) as Array<Record<string, unknown>>;

  const cities = cityRows.map((r) => {
    const activeBranchCount = Number(r.active_branch_count ?? 0);
    return {
      id: String(r.id),
      state: String(r.state_name),
      city: String(r.city_name),
      major: Boolean(r.is_major),
      supported: true,
      activeBranchCount,
      hasActiveBranches: activeBranchCount > 0,
      availableVehicleCount: Number(r.available_vehicle_count ?? 0),
    };
  });

  res.json({
    keyword,
    branches,
    cities,
    totalBranches: branches.length,
    totalCities: cities.length,
  });
});

publicRouter.get('/locations', (req, res) => {
  const rawState = typeof req.query.state === 'string' ? req.query.state.trim() : '';
  const rawCity = typeof req.query.city === 'string' ? req.query.city.trim() : '';
  const stateFilter = rawState && rawState.toLowerCase() !== 'all' ? rawState : null;
  const cityFilter = rawCity && rawCity.toLowerCase() !== 'all' ? rawCity : null;

  const rawLat = typeof req.query.lat === 'string' ? req.query.lat.trim() : '';
  const rawLng = typeof req.query.lng === 'string' ? req.query.lng.trim() : '';
  const rawRadius = typeof req.query.radiusKm === 'string' ? req.query.radiusKm.trim() : '';
  const rawSort = typeof req.query.sort === 'string' ? req.query.sort.trim().toLowerCase() : '';

  if ((rawLat && !rawLng) || (!rawLat && rawLng)) {
    res.status(400).json({ error: 'Both lat and lng must be provided together.' });
    return;
  }

  let userCoords: { lat: number; lng: number } | null = null;
  if (rawLat && rawLng) {
    const parsedLat = Number(rawLat);
    const parsedLng = Number(rawLng);
    if (
      !Number.isFinite(parsedLat) ||
      parsedLat < -90 ||
      parsedLat > 90 ||
      !Number.isFinite(parsedLng) ||
      parsedLng < -180 ||
      parsedLng > 180
    ) {
      res.status(400).json({ error: 'Valid lat (-90..90) and lng (-180..180) coordinates are required.' });
      return;
    }
    userCoords = { lat: Number(parsedLat.toFixed(6)), lng: Number(parsedLng.toFixed(6)) };
  }

  let radiusKm: number | null = null;
  if (rawRadius && rawRadius.toLowerCase() !== 'all') {
    const parsedRadius = Number(rawRadius);
    if (!Number.isFinite(parsedRadius) || parsedRadius <= 0) {
      res.status(400).json({ error: 'radiusKm must be a positive number.' });
      return;
    }
    radiusKm = parsedRadius;
  }

  if (rawSort === 'distance' && !userCoords) {
    res.status(400).json({ error: 'lat and lng are required when sorting by distance.' });
    return;
  }

  const rows = db
    .prepare(
      `SELECT l.*,
              (SELECT COUNT(DISTINCT vl.vehicle_id)
               FROM vehicle_locations vl
               JOIN vehicles v ON vl.vehicle_id = v.id
               WHERE vl.location_id = l.id AND v.status NOT IN ('Inactive', 'Maintenance')) AS vehicle_count,
              (SELECT COUNT(DISTINCT vl.vehicle_id)
               FROM vehicle_locations vl
               JOIN vehicles v ON vl.vehicle_id = v.id
               WHERE vl.location_id = l.id AND v.status = 'Available') AS available_vehicle_count
       FROM rental_locations l
       WHERE l.is_active = 1
         AND COALESCE(l.is_archived, 0) = 0
         AND (? IS NULL OR LOWER(l.state) = LOWER(?))
         AND (? IS NULL OR LOWER(l.city) = LOWER(?))
       ORDER BY l.state ASC, l.city ASC, l.name ASC`,
    )
    .all(stateFilter, stateFilter, cityFilter, cityFilter) as Array<Record<string, unknown>>;

  let locations = rows.map((r) => {
    const mapped = mapLocationRow(r);
    const coords =
      mapped.lat !== null &&
      mapped.lat !== undefined &&
      mapped.lng !== null &&
      mapped.lng !== undefined
        ? { lat: mapped.lat, lng: mapped.lng }
        : inferHubCoordinates(mapped.id, mapped.city, mapped.lat, mapped.lng);
    const distanceKm =
      userCoords && coords ? haversineDistanceKm(userCoords, coords) : null;
    return {
      ...mapped,
      distanceKm,
      vehicleCount: Number(r.vehicle_count ?? 0),
      availableVehicleCount: Number(r.available_vehicle_count ?? 0),
    };
  });

  if (userCoords && radiusKm !== null) {
    locations = locations.filter(
      (loc) => loc.distanceKm !== null && loc.distanceKm !== undefined && loc.distanceKm <= radiusKm!,
    );
  }

  const sortedByDistance = Boolean(userCoords && (!rawSort || rawSort === 'distance'));
  if (sortedByDistance) {
    locations.sort((a, b) => {
      const da = a.distanceKm;
      const dbDist = b.distanceKm;
      if (da != null && dbDist != null && da !== dbDist) return da - dbDist;
      if (da != null && dbDist == null) return -1;
      if (da == null && dbDist != null) return 1;
      return (
        (a.state ?? '').localeCompare(b.state ?? '') ||
        a.city.localeCompare(b.city) ||
        a.name.localeCompare(b.name)
      );
    });
  }

  res.json({
    locations,
    total: locations.length,
    ...(userCoords ? { userCoords, sortedByDistance } : {}),
  });
});

publicRouter.get('/locations/:id/available-vehicles', (req, res) => {
  const locRow = db
    .prepare('SELECT * FROM rental_locations WHERE id = ?')
    .get(req.params.id) as Record<string, unknown> | undefined;

  if (!locRow) {
    res.status(404).json({ error: 'Pickup location not found.' });
    return;
  }
  if (!locRow.is_active || locRow.is_archived) {
    res.status(403).json({ error: 'This pickup branch is currently inactive.' });
    return;
  }

  const pickupAt = typeof req.query.pickupAt === 'string' ? req.query.pickupAt.trim() : '';
  const returnAt = typeof req.query.returnAt === 'string' ? req.query.returnAt.trim() : '';
  if ((pickupAt && !returnAt) || (!pickupAt && returnAt)) {
    res.status(400).json({ error: 'Both pickupAt and returnAt must be supplied together.' });
    return;
  }
  if (pickupAt && returnAt && Date.parse(returnAt) <= Date.parse(pickupAt)) {
    res.status(400).json({ error: 'Return date/time must be after pickup date/time.' });
    return;
  }

  const unavailableIds =
    pickupAt && returnAt ? getUnavailableVehicleIdsForRange(pickupAt, returnAt) : new Set<string>();

  const rows = db
    .prepare(
      `SELECT DISTINCT v.*, c.name AS category_name, l.name AS location_name, l.city AS location_city
       FROM vehicles v
       LEFT JOIN vehicle_categories c ON v.category_slug = c.slug
       LEFT JOIN rental_locations l ON v.location_id = l.id
       WHERE v.status = 'Available'
         AND EXISTS (
           SELECT 1
           FROM vehicle_locations vl
           WHERE vl.vehicle_id = v.id AND vl.location_id = ?
         )
       ORDER BY v.is_featured DESC, v.price_per_day ASC, v.name ASC`,
    )
    .all(req.params.id) as Array<Record<string, unknown>>;

  const mapped = attachSupportedLocations(rows.map(mapVehicleRow), false).filter(
    (v) => !unavailableIds.has(v.id),
  );
  const location = mapLocationRow(locRow);
  const message =
    mapped.length === 0
      ? `No vehicles are currently available at ${location.name} for the selected rental period.`
      : `${mapped.length} vehicle(s) available at ${location.name}.`;

  res.json({
    location,
    pickupAt: pickupAt || null,
    returnAt: returnAt || null,
    availableCount: mapped.length,
    vehicles: mapped,
    message,
  });
});

publicRouter.get('/locations/:id', (req: AuthenticatedRequest, res) => {
  const row = db
    .prepare(
      `SELECT l.*,
              (SELECT COUNT(DISTINCT vl.vehicle_id)
               FROM vehicle_locations vl
               JOIN vehicles v ON vl.vehicle_id = v.id
               WHERE vl.location_id = l.id AND v.status NOT IN ('Inactive', 'Maintenance')) AS vehicle_count,
              (SELECT COUNT(DISTINCT vl.vehicle_id)
               FROM vehicle_locations vl
               JOIN vehicles v ON vl.vehicle_id = v.id
               WHERE vl.location_id = l.id AND v.status = 'Available') AS available_vehicle_count
       FROM rental_locations l
       WHERE l.id = ?`,
    )
    .get(req.params.id) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Pickup location not found.' });
    return;
  }
  if ((!row.is_active || row.is_archived) && req.user?.role !== 'ADMIN') {
    res.status(req.user ? 403 : 401).json({
      error: req.user
        ? 'This pickup branch is inactive and restricted to administrators.'
        : 'Authentication required to access inactive pickup branch details.',
    });
    return;
  }

  res.json({
    location: {
      ...mapLocationRow(row),
      vehicleCount: Number(row.vehicle_count ?? 0),
      availableVehicleCount: Number(row.available_vehicle_count ?? 0),
    },
  });
});

// India-wide Rental Hub REST API parity (/api/hubs/** matching HubController.java)
publicRouter.get('/hubs/states', (req, res, next) => {
  req.url = '/locations/states';
  publicRouter(req, res, next);
});

publicRouter.get('/hubs/cities', (req, res, next) => {
  const qs = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
  req.url = `/locations/cities${qs}`;
  publicRouter(req, res, next);
});

publicRouter.get('/hubs/nearby', (req, res) => {
  const rawLat = typeof req.query.latitude === 'string' ? req.query.latitude : req.query.lat;
  const rawLng = typeof req.query.longitude === 'string' ? req.query.longitude : req.query.lng;
  const rawRadius = typeof req.query.radiusKm === 'string' ? req.query.radiusKm : undefined;

  const lat = Number(rawLat);
  const lng = Number(rawLng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    res.status(400).json({ error: 'Valid latitude and longitude are required.' });
    return;
  }

  let radiusKm: number | null = null;
  if (rawRadius !== undefined && String(rawRadius).trim() !== '' && String(rawRadius).trim().toLowerCase() !== 'all') {
    const parsedRadius = Number(rawRadius);
    if (!Number.isFinite(parsedRadius) || parsedRadius <= 0) {
      res.status(400).json({ error: 'radiusKm must be a positive number.' });
      return;
    }
    radiusKm = parsedRadius;
  }

  const rows = db
    .prepare(
      `SELECT l.*,
              (SELECT COUNT(DISTINCT vl.vehicle_id)
               FROM vehicle_locations vl
               JOIN vehicles v ON vl.vehicle_id = v.id
               WHERE vl.location_id = l.id AND v.status NOT IN ('Inactive', 'Maintenance')) AS vehicle_count,
              (SELECT COUNT(DISTINCT vl.vehicle_id)
               FROM vehicle_locations vl
               JOIN vehicles v ON vl.vehicle_id = v.id
               WHERE vl.location_id = l.id AND v.status = 'Available') AS available_vehicle_count
       FROM rental_locations l
       WHERE l.is_active = 1 AND COALESCE(l.is_archived, 0) = 0`,
    )
    .all() as Array<Record<string, unknown>>;

  const mapped = rows.map((r) => ({
    ...mapLocationRow(r),
    vehicleCount: Number(r.vehicle_count ?? 0),
    availableVehicleCount: Number(r.available_vehicle_count ?? 0),
  }));

  const hubs = rankHubsByDistance(mapped, { lat, lng }, radiusKm);
  res.json({ hubs, locations: hubs, total: hubs.length, userCoords: { lat, lng } });
});

publicRouter.get('/hubs/search', (req, res, next) => {
  const keyword = typeof req.query.keyword === 'string' ? req.query.keyword.trim() : '';
  const city = typeof req.query.city === 'string' ? req.query.city.trim() : '';
  const state = typeof req.query.state === 'string' ? req.query.state.trim() : '';
  const pincode = typeof req.query.pincode === 'string' ? req.query.pincode.trim() : '';

  if (keyword && !city && !state && !pincode) {
    req.url = `/locations/search?keyword=${encodeURIComponent(keyword)}`;
    publicRouter(req, res, next);
    return;
  }

  if (pincode && !/^[1-9][0-9]{5}$/.test(pincode)) {
    res.status(400).json({ error: 'PIN code must be a valid 6-digit Indian postal code.' });
    return;
  }

  const rows = db
    .prepare(
      `SELECT l.*,
              (SELECT COUNT(DISTINCT vl.vehicle_id)
               FROM vehicle_locations vl
               JOIN vehicles v ON vl.vehicle_id = v.id
               WHERE vl.location_id = l.id AND v.status NOT IN ('Inactive', 'Maintenance')) AS vehicle_count,
              (SELECT COUNT(DISTINCT vl.vehicle_id)
               FROM vehicle_locations vl
               JOIN vehicles v ON vl.vehicle_id = v.id
               WHERE vl.location_id = l.id AND v.status = 'Available') AS available_vehicle_count
       FROM rental_locations l
       WHERE l.is_active = 1
         AND COALESCE(l.is_archived, 0) = 0
         AND (? = '' OR LOWER(l.city) = LOWER(?))
         AND (? = '' OR LOWER(l.state) = LOWER(?))
         AND (? = '' OR l.pin_code = ?)
       ORDER BY l.state ASC, l.city ASC, l.name ASC`,
    )
    .all(city, city, state, state, pincode, pincode) as Array<Record<string, unknown>>;

  const hubs = rows.map((r) => ({
    ...mapLocationRow(r),
    vehicleCount: Number(r.vehicle_count ?? 0),
    availableVehicleCount: Number(r.available_vehicle_count ?? 0),
  }));

  res.json({ hubs, branches: hubs, total: hubs.length, totalBranches: hubs.length });
});

publicRouter.get('/hubs', (req, res) => {
  const state = typeof req.query.state === 'string' ? req.query.state.trim() : '';
  const city = typeof req.query.city === 'string' ? req.query.city.trim() : '';
  const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
  const keyword = typeof req.query.keyword === 'string' ? req.query.keyword.trim() : '';

  const rows = db
    .prepare(
      `SELECT l.*,
              (SELECT COUNT(DISTINCT vl.vehicle_id)
               FROM vehicle_locations vl
               JOIN vehicles v ON vl.vehicle_id = v.id
               WHERE vl.location_id = l.id AND v.status NOT IN ('Inactive', 'Maintenance')) AS vehicle_count,
              (SELECT COUNT(DISTINCT vl.vehicle_id)
               FROM vehicle_locations vl
               JOIN vehicles v ON vl.vehicle_id = v.id
               WHERE vl.location_id = l.id AND v.status = 'Available') AS available_vehicle_count
       FROM rental_locations l
       WHERE l.is_active = 1 AND COALESCE(l.is_archived, 0) = 0
       ORDER BY l.state ASC, l.city ASC, l.name ASC`,
    )
    .all() as Array<Record<string, unknown>>;

  const mapped = rows.map((r) => ({
    ...mapLocationRow(r),
    vehicleCount: Number(r.vehicle_count ?? 0),
    availableVehicleCount: Number(r.available_vehicle_count ?? 0),
  }));

  const hubs = filterHubsByCriteria(mapped, { state, city, category, keyword });
  res.json({
    hubs,
    locations: hubs,
    total: hubs.length,
    mappableCount: hubs.filter((h) => hasValidCoordinates(h)).length,
  });
});

publicRouter.get('/hubs/:id/available-vehicles', (req, res, next) => {
  const qs = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
  req.url = `/locations/${encodeURIComponent(req.params.id)}/available-vehicles${qs}`;
  publicRouter(req, res, next);
});

publicRouter.get('/hubs/:id', (req, res, next) => {
  req.url = `/locations/${encodeURIComponent(req.params.id)}`;
  publicRouter(req, res, next);
});

publicRouter.get('/addons', (_req, res) => {
  res.json({ addons: OPTIONAL_ADDONS });
});

publicRouter.get('/referrals/validate', (req, res) => {
  const rawCode = String(req.query.code ?? '');
  const normalized = normalizeReferralCode(rawCode);
  if (!normalized) {
    res.json({ valid: false });
    return;
  }
  const row = db
    .prepare(
      `SELECT rc.code, u.full_name
       FROM user_referral_codes rc
       JOIN users u ON rc.user_id = u.id
       WHERE rc.code = ? AND u.role = 'CUSTOMER' AND u.is_active = 1
       LIMIT 1`,
    )
    .get(normalized) as { code: string; full_name: string } | undefined;

  if (!row) {
    res.json({ valid: false });
    return;
  }
  const firstName = row.full_name.trim().split(/\s+/)[0] || 'a friend';
  res.json({ valid: true, code: row.code, referrerFirstName: firstName });
});

publicRouter.post('/pricing/fairfare', (req: AuthenticatedRequest, res) => {
  const { vehicleId, pickupAt, returnAt, rentalDays, optionalAddonIds, expectedLateHours, applyReferralCredit } =
    req.body as {
      vehicleId?: string;
      pickupAt?: string;
      returnAt?: string;
      rentalDays?: number;
      optionalAddonIds?: string[];
      expectedLateHours?: number;
      applyReferralCredit?: boolean;
    };

  if (!vehicleId) {
    res.status(400).json({ error: 'Vehicle ID is required.' });
    return;
  }

  const row = db
    .prepare(
      "SELECT price_per_day, security_deposit FROM vehicles WHERE id = ? AND status NOT IN ('Inactive', 'Maintenance')",
    )
    .get(vehicleId) as { price_per_day: number; security_deposit: number } | undefined;

  if (!row) {
    res.status(404).json({ error: 'Vehicle is unavailable or under maintenance.' });
    return;
  }

  let days = Math.max(1, Math.min(60, Math.floor(Number(rentalDays ?? 1) || 1)));
  if (pickupAt && returnAt) {
    const check = validateBookingDates(pickupAt, returnAt);
    if (!check.valid) {
      res.status(400).json({ error: check.error });
      return;
    }
    days = check.rentalDays;
  }

  const baseBreakdown = calculateRentalBreakdown({
    pricePerDay: Number(row.price_per_day),
    securityDeposit: Number(row.security_deposit),
    rentalDays: days,
    optionalAddonIds: Array.isArray(optionalAddonIds) ? optionalAddonIds : [],
    expectedLateHours: Number(expectedLateHours ?? 0),
  });

  let referralDiscountAmount = 0;
  if (applyReferralCredit && req.user?.role === 'CUSTOMER') {
    const availableCount = getAvailableReferralRewardsCount(req.user.id);
    referralDiscountAmount = calculateReferralDiscount({
      baseRentalAmount: baseBreakdown.baseRentalAmount,
      multiDayDiscountAmount: baseBreakdown.multiDayDiscountAmount,
      availableRewardsCount: availableCount,
      applyReferralCredit: true,
    }).appliedDiscount;
  }

  const breakdown =
    referralDiscountAmount > 0
      ? calculateRentalBreakdown({
          pricePerDay: Number(row.price_per_day),
          securityDeposit: Number(row.security_deposit),
          rentalDays: days,
          optionalAddonIds: Array.isArray(optionalAddonIds) ? optionalAddonIds : [],
          expectedLateHours: Number(expectedLateHours ?? 0),
          referralDiscountAmount,
        })
      : baseBreakdown;

  res.json({ breakdown, addonsCatalog: OPTIONAL_ADDONS });
});

function getActiveVehicleDatasetFacets(): VehicleDatasetFacets {
  const fuelRows = db
    .prepare(
      `SELECT DISTINCT fuel_type
       FROM vehicles
       WHERE status NOT IN ('Inactive', 'Maintenance')
       ORDER BY CASE fuel_type
         WHEN 'Petrol' THEN 1
         WHEN 'Diesel' THEN 2
         WHEN 'Electric' THEN 3
         WHEN 'Hybrid' THEN 4
         WHEN 'CNG' THEN 5
         ELSE 6
       END, fuel_type ASC`,
    )
    .all() as Array<{ fuel_type: string }>;

  const transRows = db
    .prepare(
      `SELECT DISTINCT transmission
       FROM vehicles
       WHERE status NOT IN ('Inactive', 'Maintenance')
       ORDER BY CASE transmission
         WHEN 'Automatic' THEN 1
         WHEN 'Manual' THEN 2
         ELSE 3
       END, transmission ASC`,
    )
    .all() as Array<{ transmission: string }>;

  const statusRows = db
    .prepare(
      `SELECT DISTINCT status
       FROM vehicles
       WHERE status NOT IN ('Inactive', 'Maintenance')
       ORDER BY CASE status
         WHEN 'Available' THEN 1
         WHEN 'Rented' THEN 2
         ELSE 3
       END, status ASC`,
    )
    .all() as Array<{ status: string }>;

  const statsRow = db
    .prepare(
      `SELECT COALESCE(MIN(price_per_day), 0) AS min_price,
              COALESCE(MAX(price_per_day), 0) AS max_price,
              COUNT(*) AS total_count
       FROM vehicles
       WHERE status NOT IN ('Inactive', 'Maintenance')`,
    )
    .get() as { min_price: number; max_price: number; total_count: number };

  return {
    fuels: fuelRows.map((r) => r.fuel_type as FuelType),
    transmissions: transRows.map((r) => r.transmission as TransmissionType),
    statuses: statusRows.map((r) => r.status as Exclude<VehicleStatus, 'Inactive'>),
    minPricePerDay: Math.round(Number(statsRow?.min_price ?? 0)),
    maxPricePerDay: Math.round(Number(statsRow?.max_price ?? 0)),
    totalCatalogCount: Number(statsRow?.total_count ?? 0),
  };
}

publicRouter.get('/vehicles', (req, res) => {
  const criteria = parseVehicleSearchParams(req.query as Record<string, unknown>, 9);
  const facets = getActiveVehicleDatasetFacets();

  if (
    criteria.priceMin !== null &&
    criteria.priceMax !== null &&
    criteria.priceMin > criteria.priceMax
  ) {
    res.json({
      vehicles: [],
      total: 0,
      page: 1,
      limit: criteria.limit,
      totalPages: 1,
      facets,
      appliedCriteria: criteria,
    });
    return;
  }

  const whereClauses: string[] = ["v.status NOT IN ('Inactive', 'Maintenance')"];
  const params: Array<string | number> = [];

  if (criteria.q) {
    const likePattern = `%${criteria.q.toLowerCase()}%`;
    whereClauses.push(
      `(
        LOWER(v.name) LIKE ? OR
        LOWER(v.brand) LIKE ? OR
        LOWER(v.model) LIKE ? OR
        LOWER(COALESCE(v.variant, '')) LIKE ? OR
        LOWER(COALESCE(c.name, '')) LIKE ? OR
        LOWER(COALESCE(l.city, '')) LIKE ? OR
        LOWER(v.registration_number) LIKE ? OR
        EXISTS (
          SELECT 1
          FROM vehicle_locations vl_q
          JOIN rental_locations rl_q ON vl_q.location_id = rl_q.id
          WHERE vl_q.vehicle_id = v.id
            AND rl_q.is_active = 1
            AND (LOWER(rl_q.city) LIKE ? OR LOWER(rl_q.name) LIKE ?)
        )
      )`,
    );
    params.push(
      likePattern,
      likePattern,
      likePattern,
      likePattern,
      likePattern,
      likePattern,
      likePattern,
      likePattern,
      likePattern,
    );
  }

  if (criteria.category && criteria.category !== 'all') {
    whereClauses.push('LOWER(v.category_slug) = ?');
    params.push(criteria.category.toLowerCase());
  }

  if (criteria.fuel && criteria.fuel !== 'All') {
    whereClauses.push('LOWER(v.fuel_type) = LOWER(?)');
    params.push(criteria.fuel);
  }

  if (criteria.transmission && criteria.transmission !== 'All') {
    whereClauses.push('LOWER(v.transmission) = LOWER(?)');
    params.push(criteria.transmission);
  }

  if (criteria.state && criteria.state.toLowerCase() !== 'all') {
    whereClauses.push(
      `EXISTS (
        SELECT 1
        FROM vehicle_locations vl_s
        JOIN rental_locations rl_s ON vl_s.location_id = rl_s.id
        WHERE vl_s.vehicle_id = v.id
          AND rl_s.is_active = 1
          AND COALESCE(rl_s.is_archived, 0) = 0
          AND LOWER(rl_s.state) = LOWER(?)
      )`,
    );
    params.push(criteria.state);
  }

  if (criteria.city && criteria.city.toLowerCase() !== 'all') {
    whereClauses.push(
      `EXISTS (
        SELECT 1
        FROM vehicle_locations vl_c
        JOIN rental_locations rl_c ON vl_c.location_id = rl_c.id
        WHERE vl_c.vehicle_id = v.id
          AND rl_c.is_active = 1
          AND COALESCE(rl_c.is_archived, 0) = 0
          AND LOWER(rl_c.city) = LOWER(?)
      )`,
    );
    params.push(criteria.city);
  }

  if (criteria.locationId && criteria.locationId !== 'all') {
    whereClauses.push(
      `EXISTS (
        SELECT 1
        FROM vehicle_locations vl_f
        JOIN rental_locations rl_f ON vl_f.location_id = rl_f.id
        WHERE vl_f.vehicle_id = v.id
          AND rl_f.is_active = 1
          AND COALESCE(rl_f.is_archived, 0) = 0
          AND vl_f.location_id = ?
      )`,
    );
    params.push(criteria.locationId);
  }

  if (criteria.status && criteria.status !== 'All') {
    whereClauses.push('v.status = ?');
    params.push(criteria.status);
  }

  if (criteria.featuredOnly) {
    whereClauses.push('v.is_featured = 1');
  }

  if (criteria.priceMin !== null && criteria.priceMin > 0) {
    whereClauses.push('v.price_per_day >= ?');
    params.push(criteria.priceMin);
  }

  if (criteria.priceMax !== null && criteria.priceMax > 0) {
    whereClauses.push('v.price_per_day <= ?');
    params.push(criteria.priceMax);
  }

  if (criteria.seatsMin > 0) {
    whereClauses.push('v.seating_capacity >= ?');
    params.push(criteria.seatsMin);
  }

  if (criteria.minRating > 0) {
    whereClauses.push('COALESCE(rs.avg_rating, 0) >= ?');
    params.push(criteria.minRating);
  }

  if (criteria.pickupAt && criteria.returnAt) {
    const check = validateBookingDates(criteria.pickupAt, criteria.returnAt);
    if (check.valid) {
      whereClauses.push(
        `v.status = 'Available'
         AND NOT EXISTS (
           SELECT 1
           FROM bookings bk
           WHERE bk.vehicle_id = v.id
             AND bk.status IN ${BLOCKING_BOOKING_STATUSES}
             AND bk.pickup_at < ?
             AND bk.return_at > ?
         )`,
      );
      params.push(criteria.returnAt, criteria.pickupAt);
    }
  }

  let orderBySql = 'v.is_featured DESC, v.price_per_day ASC, v.name ASC';
  switch (criteria.sort) {
    case 'price_asc':
      orderBySql = 'v.price_per_day ASC, v.is_featured DESC, v.name ASC';
      break;
    case 'price_desc':
      orderBySql = 'v.price_per_day DESC, v.is_featured DESC, v.name ASC';
      break;
    case 'seats_desc':
      orderBySql = 'v.seating_capacity DESC, v.price_per_day ASC, v.name ASC';
      break;
    case 'rating_desc':
      orderBySql =
        'COALESCE(rs.avg_rating, 0) DESC, COALESCE(rs.review_count, 0) DESC, v.price_per_day ASC';
      break;
    case 'name_asc':
      orderBySql = 'v.name ASC';
      break;
    default:
      orderBySql = 'v.is_featured DESC, v.price_per_day ASC, v.name ASC';
      break;
  }

  const baseFromSql = `
    FROM vehicles v
    LEFT JOIN vehicle_categories c ON v.category_slug = c.slug
    LEFT JOIN rental_locations l ON v.location_id = l.id
    LEFT JOIN (
      SELECT vehicle_id,
             ROUND(AVG(rating), 1) AS avg_rating,
             COUNT(*) AS review_count
      FROM vehicle_reviews
      GROUP BY vehicle_id
    ) rs ON rs.vehicle_id = v.id
    WHERE ${whereClauses.join(' AND ')}
  `;

  const hasUserCoords = criteria.lat !== null && criteria.lng !== null;

  if (!hasUserCoords) {
    const countRow = db
      .prepare(`SELECT COUNT(*) AS cnt ${baseFromSql}`)
      .get(...params) as { cnt: number };

    const total = Number(countRow?.cnt ?? 0);
    const totalPages = Math.max(1, Math.ceil(total / criteria.limit));
    const safePage = Math.min(criteria.page, totalPages);
    const offset = (safePage - 1) * criteria.limit;

    const rows = db
      .prepare(
        `SELECT v.*,
                c.name AS category_name,
                l.name AS location_name,
                l.city AS location_city,
                COALESCE(rs.avg_rating, 0) AS avg_rating,
                COALESCE(rs.review_count, 0) AS review_count
         ${baseFromSql}
         ORDER BY ${orderBySql}
         LIMIT ? OFFSET ?`,
      )
      .all(...params, criteria.limit, offset) as Array<Record<string, unknown>>;

    const mappedVehicles = attachSupportedLocations(rows.map(mapVehicleRow), false).map((v, idx) => {
      const raw = rows[idx];
      const count = Number(raw?.review_count ?? 0);
      const avg = count > 0 ? Math.round(Number(raw?.avg_rating ?? 0) * 10) / 10 : 0;
      return {
        ...v,
        averageRating: avg,
        reviewCount: count,
      };
    });

    res.json({
      vehicles: mappedVehicles,
      total,
      page: safePage,
      limit: criteria.limit,
      totalPages,
      facets,
      appliedCriteria: { ...criteria, page: safePage },
    });
    return;
  }

  const userPoint = { lat: criteria.lat!, lng: criteria.lng! };
  const allRows = db
    .prepare(
      `SELECT v.*,
              c.name AS category_name,
              l.name AS location_name,
              l.city AS location_city,
              COALESCE(rs.avg_rating, 0) AS avg_rating,
              COALESCE(rs.review_count, 0) AS review_count
       ${baseFromSql}
       ORDER BY ${orderBySql}`,
    )
    .all(...params) as Array<Record<string, unknown>>;

  const getMinHubDistance = (v: Vehicle): number | null => {
    const hubs = v.supportedLocations ?? [];
    let best: number | null = null;
    for (const h of hubs) {
      const coords = inferHubCoordinates(h.id, h.city, h.lat, h.lng);
      if (!coords) continue;
      const dist = haversineDistanceKm(userPoint, coords);
      if (best === null || dist < best) {
        best = dist;
      }
    }
    return best;
  };

  let geoVehicles = attachSupportedLocations(allRows.map(mapVehicleRow), false).map((v, idx) => {
    const raw = allRows[idx];
    const count = Number(raw?.review_count ?? 0);
    const avg = count > 0 ? Math.round(Number(raw?.avg_rating ?? 0) * 10) / 10 : 0;
    return {
      ...v,
      averageRating: avg,
      reviewCount: count,
    };
  });

  if (criteria.radiusKm !== null && criteria.radiusKm > 0) {
    geoVehicles = geoVehicles.filter((v) => {
      const dist = getMinHubDistance(v);
      return dist !== null && dist <= criteria.radiusKm!;
    });
  }

  if (criteria.sort === 'featured') {
    geoVehicles.sort((a, b) => {
      const da = getMinHubDistance(a);
      const dbDist = getMinHubDistance(b);
      if (da !== null && dbDist !== null && da !== dbDist) return da - dbDist;
      if (da !== null && dbDist === null) return -1;
      if (da === null && dbDist != null) return 1;
      return (
        Number(b.isFeatured) - Number(a.isFeatured) ||
        a.pricePerDay - b.pricePerDay ||
        a.name.localeCompare(b.name)
      );
    });
  }

  const total = geoVehicles.length;
  const totalPages = Math.max(1, Math.ceil(total / criteria.limit));
  const safePage = Math.min(criteria.page, totalPages);
  const offset = (safePage - 1) * criteria.limit;

  res.json({
    vehicles: geoVehicles.slice(offset, offset + criteria.limit),
    total,
    page: safePage,
    limit: criteria.limit,
    totalPages,
    facets,
    appliedCriteria: { ...criteria, page: safePage },
  });
});

publicRouter.get('/vehicles/suggestions', (req, res) => {
  const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const limitNum = Number(req.query.limit ?? 5);
  const limit = Number.isFinite(limitNum) ? Math.min(7, Math.max(1, Math.floor(limitNum))) : 5;

  const catRows = db
    .prepare(
      `SELECT c.*,
              COUNT(DISTINCT CASE WHEN v.status NOT IN ('Inactive', 'Maintenance') THEN v.id END) AS vehicle_count,
              COUNT(DISTINCT CASE WHEN v.status = 'Available' THEN v.id END) AS available_vehicle_count,
              (
                SELECT COUNT(*)
                FROM bookings b
                JOIN vehicles bv ON b.vehicle_id = bv.id
                WHERE bv.category_slug = c.slug
                  AND b.status NOT IN ('Cancelled', 'Rejected')
              ) AS booking_count
       FROM vehicle_categories c
       LEFT JOIN vehicles v ON v.category_slug = c.slug
       GROUP BY c.id
       ORDER BY c.sort_order ASC`,
    )
    .all() as Array<Record<string, unknown>>;

  const categories = catRows.map(mapCategoryRow);
  const matchedCountsBySlug: Record<string, number> = {};

  if (rawQ) {
    const likePattern = `%${rawQ.toLowerCase()}%`;
    const matchRows = db
      .prepare(
        `SELECT v.category_slug, COUNT(*) AS cnt
         FROM vehicles v
         LEFT JOIN vehicle_categories c ON v.category_slug = c.slug
         LEFT JOIN rental_locations l ON v.location_id = l.id
         WHERE v.status NOT IN ('Inactive', 'Maintenance')
           AND (
             LOWER(v.name) LIKE ? OR
             LOWER(v.brand) LIKE ? OR
             LOWER(v.model) LIKE ? OR
             LOWER(COALESCE(v.variant, '')) LIKE ? OR
             LOWER(COALESCE(c.name, '')) LIKE ? OR
             LOWER(COALESCE(l.city, '')) LIKE ? OR
             LOWER(v.registration_number) LIKE ?
           )
         GROUP BY v.category_slug`,
      )
      .all(
        likePattern,
        likePattern,
        likePattern,
        likePattern,
        likePattern,
        likePattern,
        likePattern,
      ) as Array<{ category_slug: string; cnt: number }>;

    for (const r of matchRows) {
      matchedCountsBySlug[String(r.category_slug)] = Number(r.cnt ?? 0);
    }
  }

  const suggestions = buildPopularCategorySuggestions({
    categories,
    query: rawQ,
    limit,
    matchedCountsBySlug,
  });

  res.json({ query: rawQ, suggestions });
});

publicRouter.get('/vehicles/nearby', (req, res) => {
  const rawLat = req.query.lat !== undefined ? Number(req.query.lat) : NaN;
  const rawLng = req.query.lng !== undefined ? Number(req.query.lng) : NaN;
  const hasValidCoords =
    Number.isFinite(rawLat) &&
    Number.isFinite(rawLng) &&
    rawLat >= -90 &&
    rawLat <= 90 &&
    rawLng >= -180 &&
    rawLng <= 180;

  const userCoords = hasValidCoords ? { lat: rawLat, lng: rawLng } : DEFAULT_USER_COORDS;

  const rawRadius = String(req.query.radiusKm ?? '').trim().toLowerCase();
  let radiusKm: number | null = null;
  if (rawRadius && rawRadius !== 'all' && rawRadius !== 'null') {
    const parsed = Number(rawRadius);
    if (Number.isFinite(parsed) && parsed > 0) {
      radiusKm = Math.min(5000, Math.max(1, parsed));
    }
  }

  const tick =
    req.query.tick !== undefined && Number.isFinite(Number(req.query.tick))
      ? Math.max(0, Math.floor(Number(req.query.tick)))
      : Math.floor(Date.now() / 15000);

  const includeUnavailable = req.query.includeUnavailable === '1';

  const locRows = db
    .prepare(
      `SELECT l.*,
              (SELECT COUNT(DISTINCT vl.vehicle_id)
               FROM vehicle_locations vl
               JOIN vehicles v ON vl.vehicle_id = v.id
               WHERE vl.location_id = l.id AND v.status NOT IN ('Inactive', 'Maintenance')) AS vehicle_count,
              (SELECT COUNT(DISTINCT vl.vehicle_id)
               FROM vehicle_locations vl
               JOIN vehicles v ON vl.vehicle_id = v.id
               WHERE vl.location_id = l.id AND v.status = 'Available') AS available_vehicle_count
       FROM rental_locations l
       WHERE l.is_active = 1
       ORDER BY l.city ASC, l.name ASC`,
    )
    .all() as Array<Record<string, unknown>>;

  const hubs = locRows.map((r) => ({
    ...mapLocationRow(r),
    vehicleCount: Number(r.vehicle_count ?? 0),
    availableVehicleCount: Number(r.available_vehicle_count ?? 0),
  }));

  const vehicles = queryFullVehicles(false);
  const resolved = resolveNearbyVehicles({
    vehicles,
    locations: hubs,
    userCoords,
    radiusKm,
    tick,
    includeUnavailable,
  });

  res.json({
    userCoords,
    radiusKm,
    totalAvailableFleet: resolved.totalAvailableFleet,
    nearbyVehicles: resolved.nearbyVehicles,
    hubs: resolved.resolvedHubs,
    updatedAt: new Date().toISOString(),
  });
});

publicRouter.get('/vehicles/:id', (req, res) => {
  const row = db
    .prepare(
      `SELECT v.*, c.name AS category_name, l.name AS location_name, l.city AS location_city
       FROM vehicles v
       LEFT JOIN vehicle_categories c ON v.category_slug = c.slug
       LEFT JOIN rental_locations l ON v.location_id = l.id
       WHERE v.id = ? AND v.status != 'Inactive'`,
    )
    .get(req.params.id) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Vehicle not found.' });
    return;
  }
  const [vehicle] = attachVehicleRatings(attachSupportedLocations([mapVehicleRow(row)], false));
  const bookedRows = db
    .prepare(
      `SELECT pickup_at, return_at FROM bookings
       WHERE vehicle_id = ?
         AND status IN ${BLOCKING_BOOKING_STATUSES}
         AND return_at >= ?
       ORDER BY pickup_at ASC`,
    )
    .all(vehicle.id, new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()) as Array<{
    pickup_at: string;
    return_at: string;
  }>;

  res.json({
    vehicle: {
      ...vehicle,
      bookedWindows: bookedRows.map((b) => ({
        pickupAt: b.pickup_at,
        returnAt: b.return_at,
      })),
    },
  });
});

publicRouter.get('/vehicles/:id/price-history', (req, res) => {
  const row = db
    .prepare("SELECT id, name, price_per_day FROM vehicles WHERE id = ? AND status != 'Inactive'")
    .get(req.params.id) as { id: string; name: string; price_per_day: number } | undefined;

  if (!row) {
    res.status(404).json({ error: 'Vehicle not found.' });
    return;
  }

  const points = ensureVehiclePriceHistory(String(row.id), Number(row.price_per_day));
  const summary = summarizePriceTrend(points);

  res.json({
    vehicleId: String(row.id),
    vehicleName: String(row.name),
    days: points.length,
    points,
    summary,
  });
});

publicRouter.get('/vehicles/:id/reviews', (req, res) => {
  const vehicle = db
    .prepare("SELECT id FROM vehicles WHERE id = ? AND status != 'Inactive'")
    .get(req.params.id) as { id: string } | undefined;

  if (!vehicle) {
    res.status(404).json({ error: 'Vehicle not found.' });
    return;
  }

  const sort = String(req.query.sort ?? 'recent');
  const orderClause =
    sort === 'highest'
      ? 'rating DESC, created_at DESC'
      : sort === 'lowest'
        ? 'rating ASC, created_at DESC'
        : 'created_at DESC';

  const rows = db
    .prepare(`SELECT * FROM vehicle_reviews WHERE vehicle_id = ? ORDER BY ${orderClause}`)
    .all(vehicle.id) as Array<Record<string, unknown>>;

  const reviews = rows.map(mapVehicleReviewRow);
  const summary = summarizeVehicleReviews(reviews);

  res.json({
    vehicleId: vehicle.id,
    reviews,
    summary,
  });
});

function buildAvailabilityAlternatives(
  targetVehicle: Vehicle,
  pickupAt: string,
  returnAt: string,
): AvailabilityAlternatives {
  const unavailableIds = getUnavailableVehicleIdsForRange(pickupAt, returnAt);
  const availableOthers = queryFullVehicles(false).filter(
    (v) => v.id !== targetVehicle.id && v.status === 'Available' && !unavailableIds.has(v.id),
  );

  const sameCategory = availableOthers
    .filter((v) => v.categorySlug === targetVehicle.categorySlug)
    .sort((a, b) => Math.abs(a.pricePerDay - targetVehicle.pricePerDay) - Math.abs(b.pricePerDay - targetVehicle.pricePerDay))
    .slice(0, 3);

  const maxBudget = targetVehicle.pricePerDay * 1.15;
  const withinBudget = availableOthers
    .filter((v) => v.pricePerDay <= maxBudget && !sameCategory.some((sc) => sc.id === v.id))
    .sort((a, b) => Math.abs(a.pricePerDay - targetVehicle.pricePerDay) - Math.abs(b.pricePerDay - targetVehicle.pricePerDay))
    .slice(0, 3);

  const otherLocations = availableOthers
    .filter(
      (v) =>
        !(v.supportedLocationIds ?? []).includes(targetVehicle.locationId) &&
        (v.supportedLocations?.length ?? 0) > 0,
    )
    .sort((a, b) => {
      const aSameCat = a.categorySlug === targetVehicle.categorySlug ? 0 : 1;
      const bSameCat = b.categorySlug === targetVehicle.categorySlug ? 0 : 1;
      return aSameCat - bSameCat || a.pricePerDay - b.pricePerDay;
    })
    .slice(0, 3);

  return { sameCategory, withinBudget, otherLocations };
}

publicRouter.post('/vehicles/:id/availability', (req: AuthenticatedRequest, res) => {
  const vehicleRow = db
    .prepare(
      `SELECT v.*, c.name AS category_name, l.name AS location_name, l.city AS location_city
       FROM vehicles v
       LEFT JOIN vehicle_categories c ON v.category_slug = c.slug
       LEFT JOIN rental_locations l ON v.location_id = l.id
       WHERE v.id = ?`,
    )
    .get(req.params.id) as Record<string, unknown> | undefined;

  if (!vehicleRow) {
    res.status(404).json({ error: 'Vehicle not found.' });
    return;
  }
  const vehicle = mapVehicleRow(vehicleRow);
  const { pickupAt, returnAt, optionalAddonIds, expectedLateHours, applyReferralCredit } = req.body as {
    pickupAt?: string;
    returnAt?: string;
    optionalAddonIds?: string[];
    expectedLateHours?: number;
    applyReferralCredit?: boolean;
  };

  const dateValidation = validateBookingDates(pickupAt ?? '', returnAt ?? '');
  if (!dateValidation.valid) {
    res.status(400).json({ available: false, error: dateValidation.error });
    return;
  }

  if (vehicle.status !== 'Available') {
    const existingWindows =
      vehicle.status === 'Rented'
        ? (
            db
              .prepare(
                `SELECT pickup_at, return_at FROM bookings
                 WHERE vehicle_id = ? AND status IN ${BLOCKING_BOOKING_STATUSES}
                 ORDER BY pickup_at ASC`,
              )
              .all(vehicle.id) as Array<{ pickup_at: string; return_at: string }>
          ).map((r) => ({ pickupAt: r.pickup_at, returnAt: r.return_at }))
        : [];

    const availableSlots =
      vehicle.status === 'Rented'
        ? computeNextAvailableSlots(existingWindows, dateValidation.durationHours, pickupAt, 3)
        : [];

    res.json({
      available: false,
      reason:
        vehicle.status === 'Maintenance'
          ? 'This vehicle is currently undergoing scheduled maintenance and safety checks.'
          : vehicle.status === 'Rented'
            ? 'This vehicle is currently out on an active trip.'
            : `This vehicle is currently marked as ${vehicle.status}.`,
      breakdown: null,
      availableSlots,
      alternatives: buildAvailabilityAlternatives(vehicle, pickupAt!, returnAt!),
    });
    return;
  }

  const overlap = db
    .prepare(
      `SELECT booking_code, pickup_at, return_at FROM bookings
       WHERE vehicle_id = ?
         AND status IN ${BLOCKING_BOOKING_STATUSES}
         AND pickup_at < ?
         AND return_at > ?
       LIMIT 1`,
    )
    .get(vehicle.id, returnAt!, pickupAt!) as
    | { booking_code: string; pickup_at: string; return_at: string }
    | undefined;

  if (overlap) {
    const existingWindows = (
      db
        .prepare(
          `SELECT pickup_at, return_at FROM bookings
           WHERE vehicle_id = ? AND status IN ${BLOCKING_BOOKING_STATUSES}
           ORDER BY pickup_at ASC`,
        )
        .all(vehicle.id) as Array<{ pickup_at: string; return_at: string }>
    ).map((r) => ({ pickupAt: r.pickup_at, returnAt: r.return_at }));

    const availableSlots = computeNextAvailableSlots(
      existingWindows,
      dateValidation.durationHours,
      pickupAt,
      3,
    );

    res.json({
      available: false,
      reason: `Selected schedule overlaps with an existing reservation (${new Date(overlap.pickup_at).toLocaleDateString('en-IN')} – ${new Date(overlap.return_at).toLocaleDateString('en-IN')}). Pick an available time slot or choose a similar vehicle below.`,
      breakdown: null,
      availableSlots,
      alternatives: buildAvailabilityAlternatives(vehicle, pickupAt!, returnAt!),
    });
    return;
  }

  const baseBreakdown = calculateRentalBreakdown({
    pricePerDay: vehicle.pricePerDay,
    securityDeposit: vehicle.securityDeposit,
    rentalDays: dateValidation.rentalDays,
    optionalAddonIds: Array.isArray(optionalAddonIds) ? optionalAddonIds : [],
    expectedLateHours: Number(expectedLateHours ?? 0),
  });

  let referralDiscountAmount = 0;
  if (applyReferralCredit && req.user?.role === 'CUSTOMER') {
    const availableCount = getAvailableReferralRewardsCount(req.user.id);
    referralDiscountAmount = calculateReferralDiscount({
      baseRentalAmount: baseBreakdown.baseRentalAmount,
      multiDayDiscountAmount: baseBreakdown.multiDayDiscountAmount,
      availableRewardsCount: availableCount,
      applyReferralCredit: true,
    }).appliedDiscount;
  }

  const breakdown =
    referralDiscountAmount > 0
      ? calculateRentalBreakdown({
          pricePerDay: vehicle.pricePerDay,
          securityDeposit: vehicle.securityDeposit,
          rentalDays: dateValidation.rentalDays,
          optionalAddonIds: Array.isArray(optionalAddonIds) ? optionalAddonIds : [],
          expectedLateHours: Number(expectedLateHours ?? 0),
          referralDiscountAmount,
        })
      : baseBreakdown;

  res.json({
    available: true,
    reason: 'Vehicle is available for your selected pickup and return schedule.',
    breakdown,
    availableSlots: [],
    alternatives: null,
  });
});

publicRouter.post('/recommendations', (req: AuthenticatedRequest, res) => {
  const body = req.body as {
    tripPurpose?: TripPurpose;
    budgetPerDay?: number;
    categorySlug?: string;
    passengers?: number;
    luggageCapacity?: LuggageCapacity;
    fuelPreference?: string;
    evPreference?: 'any' | 'prefer' | 'only';
    transmissionPreference?: string;
    locationId?: string;
    pickupAt?: string;
    returnAt?: string;
    limit?: number;
  };

  const budgetPerDay = Number(body.budgetPerDay ?? 3000);
  const passengers = Number(body.passengers ?? 4);
  if (!Number.isFinite(budgetPerDay) || budgetPerDay < 200 || budgetPerDay > 100000) {
    res.status(400).json({ error: 'Budget per day must be between ₹200 and ₹1,00,000.' });
    return;
  }
  if (!Number.isFinite(passengers) || passengers < 1 || passengers > 12) {
    res.status(400).json({ error: 'Passenger count must be between 1 and 12.' });
    return;
  }

  let unavailable = new Set<string>();
  let rentalDays = 1;
  if (body.pickupAt && body.returnAt) {
    const dateValidation = validateBookingDates(body.pickupAt, body.returnAt);
    if (!dateValidation.valid) {
      res.status(400).json({ error: dateValidation.error });
      return;
    }
    unavailable = getUnavailableVehicleIdsForRange(body.pickupAt, body.returnAt);
    rentalDays = dateValidation.rentalDays;
  }

  const recInput = {
    tripPurpose: body.tripPurpose,
    budgetPerDay,
    categorySlug: body.categorySlug ?? 'any',
    passengers,
    luggageCapacity: body.luggageCapacity,
    fuelPreference: body.fuelPreference ?? 'Any',
    evPreference: body.evPreference ?? 'any',
    transmissionPreference: body.transmissionPreference ?? 'Any',
    locationId: body.locationId ?? 'any',
    pickupAt: body.pickupAt,
    returnAt: body.returnAt,
  };

  const vehicles = queryFullVehicles(false);
  const allMatches = recommendVehicles(vehicles, recInput, unavailable, { rentalDays });
  const maxItems = Math.min(6, Math.max(1, Number(body.limit ?? 3)));
  const topRecommendations = allMatches.slice(0, maxItems);

  if (req.user && topRecommendations.length > 0) {
    const top = topRecommendations[0];
    try {
      db.prepare(
        `INSERT INTO recommendation_history (
          id, user_id, input_json, top_vehicle_id, top_vehicle_name, top_score, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        `rec-${crypto.randomUUID()}`,
        req.user.id,
        JSON.stringify(recInput),
        top.vehicle.id,
        top.vehicle.name,
        top.totalScore,
        new Date().toISOString(),
      );
    } catch {
      // non-fatal history persistence error
    }
  }

  res.json({
    algorithm: 'PRUVO SmartFit AI v2 (Weighted 9-Factor Model)',
    rentalDays,
    allMatchesCount: allMatches.length,
    recommendations: topRecommendations,
  });
});

publicRouter.post('/compare', (req, res) => {
  const { vehicleIds, criteria } = req.body as {
    vehicleIds?: string[];
    criteria?: {
      tripPurpose?: TripPurpose;
      budgetPerDay?: number;
      passengers?: number;
      luggageCapacity?: LuggageCapacity;
      fuelPreference?: string;
      transmissionPreference?: string;
      locationId?: string;
    };
  };

  if (!Array.isArray(vehicleIds) || vehicleIds.length === 0) {
    res.status(400).json({ error: 'Select at least 1 vehicle to compare.' });
    return;
  }

  const uniqueIds = Array.from(new Set(vehicleIds.map(String))).slice(0, 3);
  const catalog = queryFullVehicles(false);
  const selected = uniqueIds
    .map((id) => catalog.find((v) => v.id === id))
    .filter((v): v is Vehicle => Boolean(v));

  if (selected.length === 0) {
    res.status(404).json({ error: 'No matching vehicles found for comparison.' });
    return;
  }

  const scored = recommendVehicles(
    selected,
    {
      tripPurpose: criteria?.tripPurpose,
      budgetPerDay: Number(criteria?.budgetPerDay ?? 3500),
      categorySlug: 'any',
      passengers: Number(criteria?.passengers ?? 4),
      luggageCapacity: criteria?.luggageCapacity,
      fuelPreference: criteria?.fuelPreference ?? 'Any',
      transmissionPreference: criteria?.transmissionPreference ?? 'Any',
      locationId: criteria?.locationId ?? 'any',
    },
    new Set(),
    { includeUnavailable: true },
  );

  const best = scored[0] ?? null;
  const scoresByVehicleId: Record<string, { score: number; summary: string; reasons: string[] }> = {};
  for (const item of scored) {
    scoresByVehicleId[item.vehicle.id] = {
      score: item.totalScore,
      summary: item.summarySentence,
      reasons: item.reasons,
    };
  }

  res.json({
    vehicles: selected,
    recommendedVehicleId: best ? best.vehicle.id : null,
    recommendedVehicleReason: best ? best.summarySentence : null,
    scoresByVehicleId,
  });
});

publicRouter.post('/contact', (req: AuthenticatedRequest, res) => {
  const { name, email, phone, subject, message } = req.body as {
    name?: string;
    email?: string;
    phone?: string;
    subject?: string;
    message?: string;
  };
  if (!name || name.trim().length < 2) {
    res.status(400).json({ error: 'Please enter your full name.' });
    return;
  }
  const emailCheck = validateEmail(email ?? '');
  if (!emailCheck.valid) {
    res.status(400).json({ error: emailCheck.error });
    return;
  }
  if (phone && phone.trim().length > 0) {
    const phoneCheck = validateIndianPhone(phone);
    if (!phoneCheck.valid) {
      res.status(400).json({ error: phoneCheck.error });
      return;
    }
  }
  if (!subject || subject.trim().length < 3 || !message || message.trim().length < 10) {
    res.status(400).json({ error: 'Please provide a subject and a message (at least 10 characters).' });
    return;
  }

  const normalizedEmail = (email ?? '').trim().toLowerCase();
  const matchedUser = !req.user
    ? (db
        .prepare("SELECT id FROM users WHERE LOWER(email) = ? AND role = 'CUSTOMER' LIMIT 1")
        .get(normalizedEmail) as { id: string } | undefined)
    : undefined;
  const userId = req.user?.id ?? matchedUser?.id ?? null;
  const now = new Date().toISOString();
  const id = `inq-${crypto.randomUUID()}`;

  db.prepare(
    `INSERT INTO contact_inquiries (
      id, user_id, name, email, phone, subject, message, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'Open', ?, ?)`,
  ).run(
    id,
    userId,
    name.trim(),
    normalizedEmail,
    phone ? phone.trim() : null,
    subject.trim(),
    message.trim(),
    now,
    now,
  );

  res.status(201).json({
    message: 'Your inquiry has been submitted successfully.',
    inquiryId: id,
    status: 'Open',
  });
});

publicRouter.post('/maps/grounding', async (req, res) => {
  const { query, locationId, state, city, lat, lng, vehicleName, fuelType } = req.body as {
    query?: unknown;
    locationId?: unknown;
    state?: unknown;
    city?: unknown;
    lat?: unknown;
    lng?: unknown;
    vehicleName?: unknown;
    fuelType?: unknown;
  };

  try {
    const result = await queryMapsGroundingForHub({
      query: typeof query === 'string' ? query : '',
      locationId: typeof locationId === 'string' ? locationId : undefined,
      state: typeof state === 'string' ? state : undefined,
      city: typeof city === 'string' ? city : undefined,
      lat: typeof lat === 'number' ? lat : undefined,
      lng: typeof lng === 'number' ? lng : undefined,
      vehicleName: typeof vehicleName === 'string' ? vehicleName : undefined,
      fuelType: typeof fuelType === 'string' ? fuelType : undefined,
    });
    res.json(result);
  } catch (err) {
    if (err instanceof MapsGroundingServiceError) {
      res.status(err.statusCode).json({ error: err.message, code: err.code });
      return;
    }
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to query Google Maps grounding.',
      code: 'GEMINI_UPSTREAM_ERROR',
    });
  }
});

publicRouter.post('/maps/route-distance', async (req, res) => {
  const { originLat, originLng, locationId, destLat, destLng, travelMode } = req.body as {
    originLat?: unknown;
    originLng?: unknown;
    locationId?: unknown;
    destLat?: unknown;
    destLng?: unknown;
    travelMode?: unknown;
  };

  try {
    const route = await computeHubRouteDistance({
      originLat: Number(originLat),
      originLng: Number(originLng),
      locationId: typeof locationId === 'string' ? locationId : undefined,
      destLat: typeof destLat === 'number' ? destLat : null,
      destLng: typeof destLng === 'number' ? destLng : null,
      travelMode,
    });
    res.json(route);
  } catch (err) {
    if (err instanceof MapsRouteDistanceError) {
      res.status(err.statusCode).json({ error: err.message, code: err.code });
      return;
    }
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to compute Google Maps route distance.',
      code: 'ROUTES_UPSTREAM_ERROR',
    });
  }
});
