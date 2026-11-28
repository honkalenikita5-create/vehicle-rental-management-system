import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  Booking,
  DamageClaimStatus,
  DrivingLicence,
  ExtensionRequestStatus,
  KycAccessLog,
  KycDocument,
  KycSummary,
  LuggageCapacity,
  MaintenanceRecord,
  NotificationItem,
  Payment,
  PickupRecord,
  PriceHistoryPoint,
  ReferralDashboardData,
  ReferralItem,
  Refund,
  RentalExtensionRequest,
  RentalLocation,
  ReturnRecord,
  SavedRecommendation,
  SelectedOptionalCharge,
  SupportInquiry,
  SupportInquiryStatus,
  UserPublic,
  Vehicle,
  VehicleCategory,
  VehicleReview,
  VehicleSpecs,
  VehicleTransferLog,
} from '../src/shared/types.ts';
import {
  DEFAULT_HUB_CATEGORIES,
  buildGeneratedHubCode,
  parseHubCategories,
} from '../src/shared/hubMap.ts';
import {
  DEFAULT_CLOSING_TIME,
  DEFAULT_OPENING_TIME,
  DEFAULT_OPERATING_DAYS,
  computeHubOperationalStatus,
  formatBusinessHours,
  isValid24HourTime,
  normalizeOperatingDays,
} from '../src/shared/hubHours.ts';
import { computeKycSummary } from '../src/shared/kyc.ts';
import { inferStateFromCity } from '../src/shared/indiaLocations.ts';
import {
  REFERRAL_REWARD_AMOUNT,
  generateReferralCodeCandidate,
  summarizeReferrals,
} from '../src/shared/referrals.ts';
import {
  classifyDayTypeFromDate,
  formatIsoDateUTC,
  generate30DayPriceSeries,
  getLastNDatesUTC,
} from '../src/shared/priceTrend.ts';
import { inferHubCoordinates } from '../src/shared/vicinity.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
export const LICENCE_UPLOADS_DIR = path.join(UPLOADS_DIR, 'licences');
export const VEHICLE_UPLOADS_DIR = path.join(UPLOADS_DIR, 'vehicles');
export const INSPECTION_UPLOADS_DIR = path.join(UPLOADS_DIR, 'inspections');
export const KYC_UPLOADS_DIR = path.join(UPLOADS_DIR, 'kyc');

fs.mkdirSync(LICENCE_UPLOADS_DIR, { recursive: true });
fs.mkdirSync(VEHICLE_UPLOADS_DIR, { recursive: true });
fs.mkdirSync(INSPECTION_UPLOADS_DIR, { recursive: true });
fs.mkdirSync(KYC_UPLOADS_DIR, { recursive: true });

const DB_PATH = process.env.DRIVEEASE_DB_PATH
  ? path.resolve(process.env.DRIVEEASE_DB_PATH)
  : path.join(DATA_DIR, 'driveease.db');

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA busy_timeout = 5000;');

export function initSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('CUSTOMER', 'ADMIN')),
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS vehicle_categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS indian_states (
      code TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      is_union_territory INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS indian_cities (
      id TEXT PRIMARY KEY,
      state_name TEXT NOT NULL,
      city_name TEXT NOT NULL,
      is_major INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(state_name, city_name),
      FOREIGN KEY (state_name) REFERENCES indian_states(name)
    );

    CREATE TABLE IF NOT EXISTS rental_locations (
      id TEXT PRIMARY KEY,
      hub_code TEXT,
      state TEXT NOT NULL DEFAULT '',
      name TEXT NOT NULL,
      city TEXT NOT NULL,
      district TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL,
      pin_code TEXT NOT NULL DEFAULT '560001',
      hours TEXT NOT NULL,
      opening_time TEXT NOT NULL DEFAULT '06:00',
      closing_time TEXT NOT NULL DEFAULT '23:00',
      operating_days TEXT NOT NULL DEFAULT 'Mon – Sun',
      business_hours TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL,
      available_vehicle_categories TEXT NOT NULL DEFAULT 'cars,suvs,electric,luxury,bikes,scooters,vans',
      lat REAL,
      lng REAL,
      is_active INTEGER NOT NULL DEFAULT 1,
      is_demo INTEGER NOT NULL DEFAULT 0,
      is_archived INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS vehicles (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      brand TEXT NOT NULL,
      model TEXT NOT NULL,
      year INTEGER NOT NULL,
      category_slug TEXT NOT NULL,
      fuel_type TEXT NOT NULL,
      transmission TEXT NOT NULL,
      seating_capacity INTEGER NOT NULL,
      price_per_day REAL NOT NULL,
      security_deposit REAL NOT NULL,
      location_id TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('Available', 'Rented', 'Maintenance', 'Inactive')),
      registration_number TEXT NOT NULL UNIQUE,
      mileage_kmpl_or_range TEXT NOT NULL,
      description TEXT NOT NULL,
      specs_json TEXT NOT NULL,
      images_json TEXT NOT NULL,
      is_featured INTEGER NOT NULL DEFAULT 0,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (category_slug) REFERENCES vehicle_categories(slug),
      FOREIGN KEY (location_id) REFERENCES rental_locations(id)
    );

    CREATE TABLE IF NOT EXISTS vehicle_locations (
      vehicle_id TEXT NOT NULL,
      location_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (vehicle_id, location_id),
      FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE,
      FOREIGN KEY (location_id) REFERENCES rental_locations(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS driving_licences (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE,
      licence_number TEXT NOT NULL,
      issuing_state TEXT NOT NULL,
      expiry_date TEXT NOT NULL,
      document_path TEXT,
      document_mime TEXT,
      status TEXT NOT NULL CHECK (status IN ('Pending', 'Verified', 'Rejected')),
      reviewer_notes TEXT,
      reviewed_by TEXT,
      reviewed_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY,
      booking_code TEXT NOT NULL UNIQUE,
      customer_id TEXT NOT NULL,
      vehicle_id TEXT NOT NULL,
      pickup_location_id TEXT NOT NULL,
      pickup_at TEXT NOT NULL,
      return_at TEXT NOT NULL,
      rental_days INTEGER NOT NULL,
      base_amount REAL NOT NULL,
      security_deposit REAL NOT NULL,
      discount_amount REAL NOT NULL DEFAULT 0,
      additional_charges REAL NOT NULL DEFAULT 0,
      optional_charges_json TEXT NOT NULL DEFAULT '[]',
      total_estimated_amount REAL NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('Pending', 'Approved', 'Pickup Confirmed', 'Active', 'Returned', 'Completed', 'Rejected', 'Cancelled')),
      notes TEXT,
      rejection_reason TEXT,
      pickup_confirmed_at TEXT,
      customer_pickup_confirmed_at TEXT,
      returned_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (customer_id) REFERENCES users(id),
      FOREIGN KEY (vehicle_id) REFERENCES vehicles(id),
      FOREIGN KEY (pickup_location_id) REFERENCES rental_locations(id)
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      transaction_ref TEXT NOT NULL UNIQUE,
      booking_id TEXT NOT NULL,
      customer_id TEXT NOT NULL,
      payment_method TEXT NOT NULL CHECK (payment_method IN ('UPI_SIM', 'CARD_SIM', 'CASH_RECORD')),
      base_rental_amount REAL NOT NULL,
      security_deposit REAL NOT NULL,
      additional_charges REAL NOT NULL DEFAULT 0,
      late_return_charges REAL NOT NULL DEFAULT 0,
      damage_charges REAL NOT NULL DEFAULT 0,
      discount_amount REAL NOT NULL DEFAULT 0,
      final_amount REAL NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('Pending', 'Completed', 'Failed', 'Refunded')),
      simulation_note TEXT NOT NULL,
      paid_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (booking_id) REFERENCES bookings(id),
      FOREIGN KEY (customer_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS refunds (
      id TEXT PRIMARY KEY,
      refund_ref TEXT NOT NULL UNIQUE,
      payment_id TEXT NOT NULL,
      booking_id TEXT NOT NULL,
      customer_id TEXT NOT NULL,
      amount REAL NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('Processed', 'Pending')),
      processed_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (payment_id) REFERENCES payments(id),
      FOREIGN KEY (booking_id) REFERENCES bookings(id),
      FOREIGN KEY (customer_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS pickup_records (
      id TEXT PRIMARY KEY,
      booking_id TEXT NOT NULL UNIQUE,
      registration_number TEXT NOT NULL DEFAULT '',
      verified_identity INTEGER NOT NULL DEFAULT 0,
      verified_licence INTEGER NOT NULL DEFAULT 0,
      odometer_start REAL NOT NULL,
      fuel_level_start TEXT NOT NULL,
      exterior_condition TEXT NOT NULL DEFAULT 'Good',
      interior_condition TEXT NOT NULL DEFAULT 'Clean',
      scratches_notes TEXT,
      photos_json TEXT NOT NULL DEFAULT '[]',
      customer_confirmed INTEGER NOT NULL DEFAULT 0,
      customer_confirmed_at TEXT,
      notes TEXT,
      confirmed_by TEXT NOT NULL,
      picked_up_at TEXT NOT NULL,
      FOREIGN KEY (booking_id) REFERENCES bookings(id)
    );

    CREATE TABLE IF NOT EXISTS return_records (
      id TEXT PRIMARY KEY,
      booking_id TEXT NOT NULL UNIQUE,
      registration_number TEXT NOT NULL DEFAULT '',
      odometer_end REAL NOT NULL,
      fuel_level_end TEXT NOT NULL,
      exterior_condition TEXT NOT NULL DEFAULT 'Good',
      interior_condition TEXT NOT NULL DEFAULT 'Clean',
      condition_status TEXT NOT NULL CHECK (condition_status IN ('Good', 'Minor Wear', 'Damaged')),
      scratches_notes TEXT,
      damage_notes TEXT,
      photos_json TEXT NOT NULL DEFAULT '[]',
      damage_charges REAL NOT NULL DEFAULT 0,
      late_fee_charges REAL NOT NULL DEFAULT 0,
      additional_charges REAL NOT NULL DEFAULT 0,
      final_settlement_amount REAL NOT NULL,
      confirmed_by TEXT NOT NULL,
      returned_at TEXT NOT NULL,
      FOREIGN KEY (booking_id) REFERENCES bookings(id)
    );

    CREATE TABLE IF NOT EXISTS maintenance_records (
      id TEXT PRIMARY KEY,
      vehicle_id TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      cost REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL CHECK (status IN ('Scheduled', 'In Progress', 'Completed')),
      scheduled_date TEXT NOT NULL,
      completed_at TEXT,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (vehicle_id) REFERENCES vehicles(id)
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('info', 'success', 'warning', 'error')),
      is_read INTEGER NOT NULL DEFAULT 0,
      related_id TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS contact_inquiries (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS saved_vehicles (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      vehicle_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, vehicle_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS recommendation_history (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      input_json TEXT NOT NULL,
      top_vehicle_id TEXT NOT NULL,
      top_vehicle_name TEXT NOT NULL,
      top_score INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS kyc_documents (
      document_id TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL,
      document_type TEXT NOT NULL CHECK (
        document_type IN (
          'AADHAAR_FRONT',
          'AADHAAR_BACK',
          'DL_FRONT',
          'DL_BACK',
          'PAN_CARD',
          'PASSPORT',
          'OTHER_GOV_ID'
        )
      ),
      document_label TEXT,
      masked_identifier TEXT,
      original_filename TEXT NOT NULL,
      file_storage_path TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size_bytes INTEGER NOT NULL,
      upload_date TEXT NOT NULL,
      verification_status TEXT NOT NULL CHECK (
        verification_status IN ('Submitted', 'Under Review', 'Verified', 'Rejected')
      ),
      verified_by TEXT,
      verification_date TEXT,
      rejection_reason TEXT,
      consent_accepted INTEGER NOT NULL DEFAULT 1,
      consent_accepted_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(customer_id, document_type),
      FOREIGN KEY (customer_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS vehicle_price_history (
      id TEXT PRIMARY KEY,
      vehicle_id TEXT NOT NULL,
      recorded_date TEXT NOT NULL,
      price_per_day REAL NOT NULL,
      day_type TEXT NOT NULL CHECK (day_type IN ('Weekday', 'Weekend', 'Peak')),
      created_at TEXT NOT NULL,
      UNIQUE(vehicle_id, recorded_date),
      FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS vehicle_reviews (
      id TEXT PRIMARY KEY,
      vehicle_id TEXT NOT NULL,
      user_id TEXT,
      author_name TEXT NOT NULL,
      rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
      title TEXT,
      comment TEXT NOT NULL,
      is_verified_renter INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS user_referral_codes (
      user_id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS referrals (
      id TEXT PRIMARY KEY,
      referrer_user_id TEXT NOT NULL,
      referred_user_id TEXT NOT NULL UNIQUE,
      referred_name TEXT NOT NULL,
      referral_code TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('Pending', 'Completed')),
      first_booking_id TEXT,
      reward_amount REAL NOT NULL DEFAULT 500,
      reward_status TEXT NOT NULL CHECK (reward_status IN ('Locked', 'Available', 'Redeemed')),
      redeemed_booking_id TEXT,
      created_at TEXT NOT NULL,
      completed_at TEXT,
      redeemed_at TEXT,
      FOREIGN KEY (referrer_user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (referred_user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS rental_extension_requests (
      id TEXT PRIMARY KEY,
      booking_id TEXT NOT NULL,
      customer_id TEXT NOT NULL,
      current_return_at TEXT NOT NULL,
      requested_return_at TEXT NOT NULL,
      additional_days INTEGER NOT NULL,
      additional_amount REAL NOT NULL,
      reason TEXT,
      status TEXT NOT NULL CHECK (status IN ('Pending', 'Approved', 'Rejected')),
      admin_notes TEXT,
      reviewed_by TEXT,
      reviewed_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE,
      FOREIGN KEY (customer_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS kyc_access_logs (
      id TEXT PRIMARY KEY,
      document_id TEXT,
      customer_id TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL CHECK (action IN ('VIEW', 'VERIFY', 'DELETE')),
      details TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS vehicle_transfer_logs (
      id TEXT PRIMARY KEY,
      vehicle_id TEXT NOT NULL,
      vehicle_name TEXT NOT NULL,
      registration_number TEXT NOT NULL,
      from_location_id TEXT,
      from_hub_name TEXT,
      to_location_id TEXT NOT NULL,
      to_hub_name TEXT NOT NULL,
      transferred_by_admin_id TEXT,
      reason TEXT,
      transferred_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_vehicles_category ON vehicles(category_slug);
    CREATE INDEX IF NOT EXISTS idx_vehicles_location ON vehicles(location_id);
    CREATE INDEX IF NOT EXISTS idx_vehicles_status ON vehicles(status);
    CREATE INDEX IF NOT EXISTS idx_vehicle_locations_veh ON vehicle_locations(vehicle_id);
    CREATE INDEX IF NOT EXISTS idx_vehicle_locations_loc ON vehicle_locations(location_id);
    CREATE INDEX IF NOT EXISTS idx_price_history_veh_date ON vehicle_price_history(vehicle_id, recorded_date);
    CREATE INDEX IF NOT EXISTS idx_vehicle_reviews_veh ON vehicle_reviews(vehicle_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_vehicle_reviews_user ON vehicle_reviews(user_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_vehicle_reviews_unique_user ON vehicle_reviews(vehicle_id, user_id) WHERE user_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_bookings_customer ON bookings(customer_id);
    CREATE INDEX IF NOT EXISTS idx_bookings_vehicle_dates ON bookings(vehicle_id, pickup_at, return_at);
    CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status);
    CREATE INDEX IF NOT EXISTS idx_payments_booking ON payments(booking_id);
    CREATE INDEX IF NOT EXISTS idx_payments_customer ON payments(customer_id);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);
    CREATE INDEX IF NOT EXISTS idx_saved_vehicles_user ON saved_vehicles(user_id);
    CREATE INDEX IF NOT EXISTS idx_rec_history_user ON recommendation_history(user_id);
    CREATE INDEX IF NOT EXISTS idx_kyc_customer ON kyc_documents(customer_id);
    CREATE INDEX IF NOT EXISTS idx_kyc_status ON kyc_documents(verification_status);
    CREATE INDEX IF NOT EXISTS idx_user_referral_codes_code ON user_referral_codes(code);
    CREATE INDEX IF NOT EXISTS idx_referrals_referrer ON referrals(referrer_user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_referrals_redeemed_bkg ON referrals(redeemed_booking_id);
    CREATE INDEX IF NOT EXISTS idx_extensions_booking ON rental_extension_requests(booking_id);
    CREATE INDEX IF NOT EXISTS idx_extensions_status ON rental_extension_requests(status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_kyc_logs_doc ON kyc_access_logs(document_id);
    CREATE INDEX IF NOT EXISTS idx_kyc_logs_customer ON kyc_access_logs(customer_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_transfer_logs_vehicle ON vehicle_transfer_logs(vehicle_id, transferred_at DESC);
    CREATE INDEX IF NOT EXISTS idx_transfer_logs_from ON vehicle_transfer_logs(from_location_id);
    CREATE INDEX IF NOT EXISTS idx_transfer_logs_to ON vehicle_transfer_logs(to_location_id);
  `);

  migrateExistingTables();
}

function ensureColumn(tableName: string, columnName: string, columnDefinition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === columnName)) {
    db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnDefinition};`);
  }
}

function migrateExistingTables(): void {
  // Upgrade existing bookings table CHECK constraint if an older DB file already exists
  const bkgTable = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'bookings'")
    .get() as { sql?: string } | undefined;

  if (bkgTable?.sql && !bkgTable.sql.includes("'Pickup Confirmed'")) {
    ensureColumn('bookings', 'additional_charges', 'REAL NOT NULL DEFAULT 0');
    ensureColumn('bookings', 'optional_charges_json', "TEXT NOT NULL DEFAULT '[]'");
    ensureColumn('bookings', 'pickup_confirmed_at', 'TEXT');
    ensureColumn('bookings', 'customer_pickup_confirmed_at', 'TEXT');
    ensureColumn('bookings', 'returned_at', 'TEXT');

    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN IMMEDIATE;');
    try {
      db.exec(`
        CREATE TABLE bookings_new (
          id TEXT PRIMARY KEY,
          booking_code TEXT NOT NULL UNIQUE,
          customer_id TEXT NOT NULL,
          vehicle_id TEXT NOT NULL,
          pickup_location_id TEXT NOT NULL,
          pickup_at TEXT NOT NULL,
          return_at TEXT NOT NULL,
          rental_days INTEGER NOT NULL,
          base_amount REAL NOT NULL,
          security_deposit REAL NOT NULL,
          discount_amount REAL NOT NULL DEFAULT 0,
          additional_charges REAL NOT NULL DEFAULT 0,
          optional_charges_json TEXT NOT NULL DEFAULT '[]',
          total_estimated_amount REAL NOT NULL,
          status TEXT NOT NULL CHECK (status IN ('Pending', 'Approved', 'Pickup Confirmed', 'Active', 'Returned', 'Completed', 'Rejected', 'Cancelled')),
          notes TEXT,
          rejection_reason TEXT,
          pickup_confirmed_at TEXT,
          customer_pickup_confirmed_at TEXT,
          returned_at TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          FOREIGN KEY (customer_id) REFERENCES users(id),
          FOREIGN KEY (vehicle_id) REFERENCES vehicles(id),
          FOREIGN KEY (pickup_location_id) REFERENCES rental_locations(id)
        );
        INSERT INTO bookings_new (
          id, booking_code, customer_id, vehicle_id, pickup_location_id, pickup_at, return_at,
          rental_days, base_amount, security_deposit, discount_amount, additional_charges,
          optional_charges_json, total_estimated_amount, status, notes, rejection_reason,
          pickup_confirmed_at, customer_pickup_confirmed_at, returned_at, created_at, updated_at
        )
        SELECT
          id, booking_code, customer_id, vehicle_id, pickup_location_id, pickup_at, return_at,
          rental_days, base_amount, security_deposit, discount_amount, COALESCE(additional_charges, 0),
          COALESCE(optional_charges_json, '[]'), total_estimated_amount, status, notes, rejection_reason,
          pickup_confirmed_at, customer_pickup_confirmed_at, returned_at, created_at, updated_at
        FROM bookings;
        DROP TABLE bookings;
        ALTER TABLE bookings_new RENAME TO bookings;
        CREATE INDEX IF NOT EXISTS idx_bookings_customer ON bookings(customer_id);
        CREATE INDEX IF NOT EXISTS idx_bookings_vehicle_dates ON bookings(vehicle_id, pickup_at, return_at);
        CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status);
      `);
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  ensureColumn('pickup_records', 'registration_number', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('pickup_records', 'exterior_condition', "TEXT NOT NULL DEFAULT 'Good'");
  ensureColumn('pickup_records', 'interior_condition', "TEXT NOT NULL DEFAULT 'Clean'");
  ensureColumn('pickup_records', 'scratches_notes', 'TEXT');
  ensureColumn('pickup_records', 'photos_json', "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn('pickup_records', 'accessories_json', "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn('pickup_records', 'customer_confirmed', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('pickup_records', 'customer_confirmed_at', 'TEXT');

  ensureColumn('return_records', 'registration_number', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('return_records', 'exterior_condition', "TEXT NOT NULL DEFAULT 'Good'");
  ensureColumn('return_records', 'interior_condition', "TEXT NOT NULL DEFAULT 'Clean'");
  ensureColumn('return_records', 'scratches_notes', 'TEXT');
  ensureColumn('return_records', 'photos_json', "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn('return_records', 'accessories_json', "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn('return_records', 'damage_claim_status', "TEXT NOT NULL DEFAULT 'None'");

  ensureColumn('vehicles', 'variant', 'TEXT');
  ensureColumn('vehicles', 'luggage_capacity', 'TEXT');
  ensureColumn('vehicles', 'next_service_due', 'TEXT');
  ensureColumn('vehicles', 'insurance_expiry', 'TEXT');
  ensureColumn('vehicles', 'registration_expiry', 'TEXT');
  ensureColumn('vehicles', 'pollution_cert_expiry', 'TEXT');

  ensureColumn('maintenance_records', 'next_service_due', 'TEXT');
  ensureColumn('maintenance_records', 'downtime_hours', 'REAL NOT NULL DEFAULT 0');

  ensureColumn('contact_inquiries', 'user_id', 'TEXT');
  ensureColumn('contact_inquiries', 'status', "TEXT NOT NULL DEFAULT 'Open'");
  ensureColumn('contact_inquiries', 'admin_response', 'TEXT');
  ensureColumn('contact_inquiries', 'responded_at', 'TEXT');
  ensureColumn('contact_inquiries', 'updated_at', 'TEXT');

  ensureColumn('rental_locations', 'hub_code', 'TEXT');
  ensureColumn('rental_locations', 'state', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('rental_locations', 'district', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('rental_locations', 'pin_code', "TEXT NOT NULL DEFAULT '560001'");
  ensureColumn('rental_locations', 'opening_time', "TEXT NOT NULL DEFAULT '06:00'");
  ensureColumn('rental_locations', 'closing_time', "TEXT NOT NULL DEFAULT '23:00'");
  ensureColumn('rental_locations', 'operating_days', "TEXT NOT NULL DEFAULT 'Mon – Sun'");
  ensureColumn('rental_locations', 'business_hours', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(
    'rental_locations',
    'available_vehicle_categories',
    `TEXT NOT NULL DEFAULT '${DEFAULT_HUB_CATEGORIES}'`,
  );
  ensureColumn('rental_locations', 'is_demo', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('rental_locations', 'is_archived', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('rental_locations', 'lat', 'REAL');
  ensureColumn('rental_locations', 'lng', 'REAL');

  db.exec(
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_rental_locations_hub_code ON rental_locations(hub_code) WHERE hub_code IS NOT NULL;',
  );

  const seededCoords: Record<string, { lat: number; lng: number }> = {
    'loc-blr-ind': { lat: 12.9784, lng: 77.6408 },
    'loc-mum-bkc': { lat: 19.0653, lng: 72.8685 },
    'loc-pun-kp': { lat: 18.5362, lng: 73.8939 },
    'loc-hyd-jh': { lat: 17.4326, lng: 78.4071 },
  };
  const unlocatedHubs = db
    .prepare("SELECT id, city, state, lat, lng FROM rental_locations WHERE lat IS NULL OR lng IS NULL OR TRIM(COALESCE(state, '')) = ''")
    .all() as Array<{ id: string; city: string; state: string | null; lat: number | null; lng: number | null }>;
  for (const hub of unlocatedHubs) {
    const knownSeed = seededCoords[hub.id] ?? null;
    const resolvedState =
      hub.state && hub.state.trim().length > 0 ? hub.state.trim() : inferStateFromCity(hub.city);
    db.prepare('UPDATE rental_locations SET lat = COALESCE(?, lat), lng = COALESCE(?, lng), state = ? WHERE id = ?').run(
      knownSeed?.lat ?? null,
      knownSeed?.lng ?? null,
      resolvedState,
      hub.id,
    );
  }

  const backfilled = db
    .prepare("SELECT id FROM schema_migrations WHERE id = 'vehicle_locations_backfill_v1'")
    .get();
  if (!backfilled) {
    const now = new Date().toISOString();
    const existingVehicles = db
      .prepare('SELECT id, location_id FROM vehicles')
      .all() as Array<{ id: string; location_id: string }>;
    const insertStmt = db.prepare(
      'INSERT OR IGNORE INTO vehicle_locations (vehicle_id, location_id, created_at) VALUES (?, ?, ?)',
    );
    for (const v of existingVehicles) {
      if (v.location_id) {
        insertStmt.run(v.id, v.location_id, now);
      }
    }
    db.prepare('INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)').run(
      'vehicle_locations_backfill_v1',
      now,
    );
  }

  const pinBackfilled = db
    .prepare("SELECT id FROM schema_migrations WHERE id = 'rental_locations_pincode_backfill_v1'")
    .get();
  if (!pinBackfilled) {
    const now = new Date().toISOString();
    const hubsWithDefaultPin = db
      .prepare("SELECT id, address, pin_code FROM rental_locations WHERE pin_code = '560001'")
      .all() as Array<{ id: string; address: string; pin_code: string }>;
    const updatePinStmt = db.prepare('UPDATE rental_locations SET pin_code = ?, updated_at = ? WHERE id = ?');
    for (const hub of hubsWithDefaultPin) {
      const match = hub.address.match(/\b(\d{6})\b/);
      if (match && match[1] && match[1] !== hub.pin_code) {
        updatePinStmt.run(match[1], now, hub.id);
      }
    }
    db.prepare('INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)').run(
      'rental_locations_pincode_backfill_v1',
      now,
    );
  }

  const hubMetaBackfilled = db
    .prepare("SELECT id FROM schema_migrations WHERE id = 'rental_locations_hub_meta_v1'")
    .get();
  if (!hubMetaBackfilled) {
    const now = new Date().toISOString();
    const seededMeta: Record<string, { hubCode: string; district: string; categories: string; isDemo: number }> = {
      'loc-blr-ind': { hubCode: 'PRV-BLR-01', district: 'Bengaluru Urban', categories: 'cars,suvs,electric,luxury,bikes,scooters', isDemo: 1 },
      'loc-mum-bkc': { hubCode: 'PRV-BOM-01', district: 'Mumbai Suburban', categories: 'cars,suvs,electric,luxury,vans', isDemo: 1 },
      'loc-pun-kp': { hubCode: 'PRV-PNQ-01', district: 'Pune', categories: 'cars,suvs,bikes,scooters', isDemo: 1 },
      'loc-hyd-jh': { hubCode: 'PRV-HYD-01', district: 'Hyderabad', categories: 'cars,suvs,electric,luxury', isDemo: 1 },
    };
    const hubs = db
      .prepare('SELECT id, city, district, hub_code FROM rental_locations')
      .all() as Array<{ id: string; city: string; district: string | null; hub_code: string | null }>;
    const updateStmt = db.prepare(
      `UPDATE rental_locations
       SET hub_code = COALESCE(NULLIF(TRIM(hub_code), ''), ?),
           district = COALESCE(NULLIF(TRIM(district), ''), ?),
           available_vehicle_categories = COALESCE(NULLIF(TRIM(available_vehicle_categories), ''), ?),
           is_demo = CASE WHEN ? = 1 THEN 1 ELSE COALESCE(is_demo, 0) END,
           updated_at = ?
       WHERE id = ?`,
    );
    for (const h of hubs) {
      const preset = seededMeta[h.id];
      updateStmt.run(
        preset?.hubCode ?? buildGeneratedHubCode(h.city, h.id),
        preset?.district ?? h.city,
        preset?.categories ?? DEFAULT_HUB_CATEGORIES,
        preset?.isDemo ?? 0,
        now,
        h.id,
      );
    }
    db.prepare('INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)').run(
      'rental_locations_hub_meta_v1',
      now,
    );
  }

  const hoursBackfilled = db
    .prepare("SELECT id FROM schema_migrations WHERE id = 'rental_locations_business_hours_v1'")
    .get();
  if (!hoursBackfilled) {
    const now = new Date().toISOString();
    const hubsToSync = db
      .prepare('SELECT id, opening_time, closing_time, operating_days, business_hours FROM rental_locations')
      .all() as Array<{
      id: string;
      opening_time: string | null;
      closing_time: string | null;
      operating_days: string | null;
      business_hours: string | null;
    }>;
    const syncStmt = db.prepare(
      'UPDATE rental_locations SET operating_days = ?, business_hours = ?, updated_at = ? WHERE id = ?',
    );
    for (const h of hubsToSync) {
      const days = normalizeOperatingDays(h.operating_days);
      const formatted =
        h.business_hours && h.business_hours.trim().length > 0
          ? h.business_hours.trim()
          : formatBusinessHours({
              openingTime: h.opening_time,
              closingTime: h.closing_time,
              operatingDays: days,
            });
      syncStmt.run(days, formatted, now, h.id);
    }
    db.prepare('INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)').run(
      'rental_locations_business_hours_v1',
      now,
    );
  }
}

export function runTransaction<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback errors
    }
    throw err;
  }
}

export function mapUserRow(row: Record<string, unknown>): UserPublic {
  return {
    id: String(row.id),
    fullName: String(row.full_name),
    email: String(row.email),
    phone: String(row.phone),
    role: String(row.role) as UserPublic['role'],
    isActive: Boolean(row.is_active),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapCategoryRow(row: Record<string, unknown>): VehicleCategory {
  return {
    id: String(row.id),
    name: String(row.name),
    slug: String(row.slug),
    description: String(row.description),
    sortOrder: Number(row.sort_order),
    vehicleCount:
      row.vehicle_count !== undefined && row.vehicle_count !== null
        ? Number(row.vehicle_count)
        : undefined,
    availableVehicleCount:
      row.available_vehicle_count !== undefined && row.available_vehicle_count !== null
        ? Number(row.available_vehicle_count)
        : undefined,
    bookingCount:
      row.booking_count !== undefined && row.booking_count !== null
        ? Number(row.booking_count)
        : undefined,
  };
}

export function mapLocationRow(row: Record<string, unknown>): RentalLocation {
  const id = String(row.id);
  const city = String(row.city);
  const state =
    row.state !== null && row.state !== undefined && String(row.state).trim()
      ? String(row.state).trim()
      : inferStateFromCity(city);
  const name = String(row.name);
  const address = String(row.address);
  const phone = String(row.phone);
  const rawLat = row.lat !== null && row.lat !== undefined ? Number(row.lat) : null;
  const rawLng = row.lng !== null && row.lng !== undefined ? Number(row.lng) : null;
  const lat = rawLat !== null && Number.isFinite(rawLat) ? rawLat : null;
  const lng = rawLng !== null && Number.isFinite(rawLng) ? rawLng : null;
  const hubCode =
    row.hub_code !== null && row.hub_code !== undefined && String(row.hub_code).trim()
      ? String(row.hub_code).trim()
      : buildGeneratedHubCode(city, id);
  const district =
    row.district !== null && row.district !== undefined && String(row.district).trim()
      ? String(row.district).trim()
      : city;
  const categories = parseHubCategories(
    row.available_vehicle_categories !== null && row.available_vehicle_categories !== undefined
      ? String(row.available_vehicle_categories)
      : DEFAULT_HUB_CATEGORIES,
  );
  const openingTime =
    row.opening_time && isValid24HourTime(String(row.opening_time))
      ? String(row.opening_time).trim()
      : DEFAULT_OPENING_TIME;
  const closingTime =
    row.closing_time && isValid24HourTime(String(row.closing_time))
      ? String(row.closing_time).trim()
      : DEFAULT_CLOSING_TIME;
  const operatingDays = normalizeOperatingDays(
    row.operating_days !== null && row.operating_days !== undefined
      ? String(row.operating_days)
      : DEFAULT_OPERATING_DAYS,
  );
  const rawBusinessHours =
    row.business_hours !== null && row.business_hours !== undefined
      ? String(row.business_hours).trim()
      : '';
  const businessHours =
    rawBusinessHours ||
    formatBusinessHours({
      openingTime,
      closingTime,
      operatingDays,
    });
  const hours = row.hours && String(row.hours).trim() ? String(row.hours).trim() : businessHours;
  const isActive = Boolean(row.is_active);
  const isArchived = Boolean(row.is_archived ?? 0);
  const opStatus = computeHubOperationalStatus({
    openingTime,
    closingTime,
    operatingDays,
    businessHours,
    hours,
    isActive,
    isArchived,
  });

  return {
    id,
    locationId: id,
    hubCode,
    state,
    name,
    branchName: name,
    hubName: name,
    city,
    district,
    address,
    completeAddress: address,
    pinCode: row.pin_code ? String(row.pin_code) : '560001',
    hours,
    openingTime,
    closingTime,
    operatingDays,
    businessHours,
    isOpenNow: opStatus.isOpenNow,
    phone,
    contactNumber: phone,
    availableVehicleCategories: categories.length > 0 ? categories : parseHubCategories(DEFAULT_HUB_CATEGORIES),
    lat,
    lng,
    isActive,
    isDemo: Boolean(row.is_demo ?? 0),
    isArchived,
  };
}

export function mapVehicleTransferRow(row: Record<string, unknown>): VehicleTransferLog {
  return {
    id: String(row.id),
    vehicleId: String(row.vehicle_id),
    vehicleName: String(row.vehicle_name),
    registrationNumber: String(row.registration_number),
    fromLocationId: row.from_location_id ? String(row.from_location_id) : null,
    fromHubName: row.from_hub_name ? String(row.from_hub_name) : null,
    toLocationId: String(row.to_location_id),
    toHubName: String(row.to_hub_name),
    transferredByAdminId: row.transferred_by_admin_id ? String(row.transferred_by_admin_id) : null,
    reason: row.reason ? String(row.reason) : null,
    transferredAt: String(row.transferred_at),
  };
}

export function mapVehicleRow(row: Record<string, unknown>): Vehicle {
  let specs: VehicleSpecs = {
    engineOrBattery: '',
    mileageOrRange: '',
    airbags: '2 Airbags',
    bootSpace: 'Standard',
    ac: true,
    gps: true,
    abs: true,
  };
  let images: string[] = [];
  try {
    specs = JSON.parse(String(row.specs_json)) as VehicleSpecs;
  } catch {
    // keep default
  }
  try {
    images = JSON.parse(String(row.images_json)) as string[];
  } catch {
    images = [];
  }
  return {
    id: String(row.id),
    name: String(row.name),
    brand: String(row.brand),
    model: String(row.model),
    variant: row.variant ? String(row.variant) : null,
    year: Number(row.year),
    categorySlug: String(row.category_slug),
    categoryName: row.category_name ? String(row.category_name) : undefined,
    fuelType: String(row.fuel_type) as Vehicle['fuelType'],
    transmission: String(row.transmission) as Vehicle['transmission'],
    seatingCapacity: Number(row.seating_capacity),
    luggageCapacity: row.luggage_capacity ? (String(row.luggage_capacity) as LuggageCapacity) : null,
    pricePerDay: Number(row.price_per_day),
    securityDeposit: Number(row.security_deposit),
    locationId: String(row.location_id),
    locationName: row.location_name ? String(row.location_name) : undefined,
    locationCity: row.location_city ? String(row.location_city) : undefined,
    status: String(row.status) as Vehicle['status'],
    registrationNumber: String(row.registration_number),
    mileageKmplOrRange: String(row.mileage_kmpl_or_range),
    nextServiceDue: row.next_service_due ? String(row.next_service_due) : null,
    insuranceExpiry: row.insurance_expiry ? String(row.insurance_expiry) : null,
    registrationExpiry: row.registration_expiry ? String(row.registration_expiry) : null,
    pollutionCertExpiry: row.pollution_cert_expiry ? String(row.pollution_cert_expiry) : null,
    description: String(row.description),
    specs,
    images,
    isFeatured: Boolean(row.is_featured),
    isDemo: Boolean(row.is_demo),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function attachSupportedLocations(
  vehicles: Vehicle[],
  includeInactiveLocations = false,
): Vehicle[] {
  if (vehicles.length === 0) return vehicles;
  const rows = db
    .prepare(
      `SELECT vl.vehicle_id, l.*
       FROM vehicle_locations vl
       JOIN rental_locations l ON vl.location_id = l.id
       ${includeInactiveLocations ? '' : 'WHERE l.is_active = 1'}
       ORDER BY l.city ASC, l.name ASC`,
    )
    .all() as Array<Record<string, unknown>>;

  const byVehicle = new Map<string, RentalLocation[]>();
  for (const r of rows) {
    const vehId = String(r.vehicle_id);
    const list = byVehicle.get(vehId) ?? [];
    list.push(mapLocationRow(r));
    byVehicle.set(vehId, list);
  }

  return vehicles.map((v) => {
    const locs = byVehicle.get(v.id) ?? [];
    const ids = locs.map((l) => l.id);
    if (includeInactiveLocations) {
      return {
        ...v,
        supportedLocations: locs,
        supportedLocationIds: ids,
      };
    }
    const preferredPrimary = locs.find((l) => l.id === v.locationId) ?? locs[0];
    return {
      ...v,
      locationId: preferredPrimary ? preferredPrimary.id : v.locationId,
      locationName: preferredPrimary ? preferredPrimary.name : 'No pickup locations available',
      locationCity: preferredPrimary ? preferredPrimary.city : 'Unavailable',
      supportedLocations: locs,
      supportedLocationIds: ids,
    };
  });
}

export function mapLicenceRow(row: Record<string, unknown>): DrivingLicence {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    licenceNumber: String(row.licence_number),
    issuingState: String(row.issuing_state),
    expiryDate: String(row.expiry_date),
    documentPath: row.document_path ? String(row.document_path) : null,
    documentMime: row.document_mime ? String(row.document_mime) : null,
    status: String(row.status) as DrivingLicence['status'],
    reviewerNotes: row.reviewer_notes ? String(row.reviewer_notes) : null,
    reviewedBy: row.reviewed_by ? String(row.reviewed_by) : null,
    reviewedAt: row.reviewed_at ? String(row.reviewed_at) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapBookingRow(row: Record<string, unknown>): Booking {
  let vehicleImage: string | undefined;
  if (row.vehicle_images_json) {
    try {
      const imgs = JSON.parse(String(row.vehicle_images_json)) as string[];
      vehicleImage = imgs[0];
    } catch {
      vehicleImage = undefined;
    }
  }
  let optionalCharges: SelectedOptionalCharge[] = [];
  if (row.optional_charges_json) {
    try {
      optionalCharges = JSON.parse(String(row.optional_charges_json)) as SelectedOptionalCharge[];
    } catch {
      optionalCharges = [];
    }
  }
  return {
    id: String(row.id),
    bookingCode: String(row.booking_code),
    customerId: String(row.customer_id),
    customerName: row.customer_name ? String(row.customer_name) : undefined,
    customerEmail: row.customer_email ? String(row.customer_email) : undefined,
    customerPhone: row.customer_phone ? String(row.customer_phone) : undefined,
    vehicleId: String(row.vehicle_id),
    vehicleName: row.vehicle_name ? String(row.vehicle_name) : undefined,
    vehicleBrand: row.vehicle_brand ? String(row.vehicle_brand) : undefined,
    vehicleModel: row.vehicle_model ? String(row.vehicle_model) : undefined,
    vehicleImage,
    vehicleRegistrationNumber: row.vehicle_registration_number
      ? String(row.vehicle_registration_number)
      : undefined,
    vehiclePricePerDay:
      row.vehicle_price_per_day !== undefined && row.vehicle_price_per_day !== null
        ? Number(row.vehicle_price_per_day)
        : undefined,
    vehicleFuelType: row.vehicle_fuel_type
      ? (String(row.vehicle_fuel_type) as Booking['vehicleFuelType'])
      : undefined,
    vehicleTransmission: row.vehicle_transmission
      ? (String(row.vehicle_transmission) as Booking['vehicleTransmission'])
      : undefined,
    vehicleSeatingCapacity:
      row.vehicle_seating_capacity !== undefined && row.vehicle_seating_capacity !== null
        ? Number(row.vehicle_seating_capacity)
        : undefined,
    categorySlug: row.category_slug ? String(row.category_slug) : undefined,
    categoryName: row.category_name ? String(row.category_name) : undefined,
    pickupLocationId: String(row.pickup_location_id),
    pickupLocationName: row.pickup_location_name ? String(row.pickup_location_name) : undefined,
    pickupLocationCity: row.pickup_location_city ? String(row.pickup_location_city) : undefined,
    pickupLocationAddress: row.pickup_location_address ? String(row.pickup_location_address) : undefined,
    pickupLocationHours: row.pickup_location_hours ? String(row.pickup_location_hours) : undefined,
    pickupLocationPhone: row.pickup_location_phone ? String(row.pickup_location_phone) : undefined,
    pickupAt: String(row.pickup_at),
    returnAt: String(row.return_at),
    rentalDays: Number(row.rental_days),
    baseAmount: Number(row.base_amount),
    securityDeposit: Number(row.security_deposit),
    discountAmount: Number(row.discount_amount),
    additionalCharges: Number(row.additional_charges ?? 0),
    optionalCharges,
    totalEstimatedAmount: Number(row.total_estimated_amount),
    status: String(row.status) as Booking['status'],
    notes: row.notes ? String(row.notes) : null,
    rejectionReason: row.rejection_reason ? String(row.rejection_reason) : null,
    pickupConfirmedAt: row.pickup_confirmed_at ? String(row.pickup_confirmed_at) : null,
    customerPickupConfirmedAt: row.customer_pickup_confirmed_at
      ? String(row.customer_pickup_confirmed_at)
      : null,
    returnedAt: row.returned_at ? String(row.returned_at) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapPaymentRow(row: Record<string, unknown>): Payment {
  return {
    id: String(row.id),
    transactionRef: String(row.transaction_ref),
    bookingId: String(row.booking_id),
    bookingCode: row.booking_code ? String(row.booking_code) : undefined,
    customerId: String(row.customer_id),
    customerName: row.customer_name ? String(row.customer_name) : undefined,
    customerEmail: row.customer_email ? String(row.customer_email) : undefined,
    vehicleName: row.vehicle_name ? String(row.vehicle_name) : undefined,
    paymentMethod: String(row.payment_method) as Payment['paymentMethod'],
    baseRentalAmount: Number(row.base_rental_amount),
    securityDeposit: Number(row.security_deposit),
    additionalCharges: Number(row.additional_charges),
    lateReturnCharges: Number(row.late_return_charges),
    damageCharges: Number(row.damage_charges),
    discountAmount: Number(row.discount_amount),
    finalAmount: Number(row.final_amount),
    status: String(row.status) as Payment['status'],
    simulationNote: String(row.simulation_note),
    paidAt: row.paid_at ? String(row.paid_at) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapRefundRow(row: Record<string, unknown>): Refund {
  return {
    id: String(row.id),
    refundRef: String(row.refund_ref),
    paymentId: String(row.payment_id),
    bookingId: String(row.booking_id),
    customerId: String(row.customer_id),
    amount: Number(row.amount),
    reason: String(row.reason),
    status: String(row.status) as Refund['status'],
    processedBy: String(row.processed_by),
    createdAt: String(row.created_at),
  };
}

function safeParseStringArray(raw: unknown): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(String(raw));
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function mapPickupRow(row: Record<string, unknown>): PickupRecord {
  return {
    id: String(row.id),
    bookingId: String(row.booking_id),
    registrationNumber: String(row.registration_number ?? ''),
    verifiedIdentity: Boolean(row.verified_identity),
    verifiedLicence: Boolean(row.verified_licence),
    odometerStart: Number(row.odometer_start),
    fuelLevelStart: String(row.fuel_level_start),
    exteriorCondition: String(row.exterior_condition ?? 'Good') as PickupRecord['exteriorCondition'],
    interiorCondition: String(row.interior_condition ?? 'Clean') as PickupRecord['interiorCondition'],
    scratchesNotes: row.scratches_notes ? String(row.scratches_notes) : null,
    photos: safeParseStringArray(row.photos_json),
    accessories: safeParseStringArray(row.accessories_json),
    customerConfirmed: Boolean(row.customer_confirmed),
    customerConfirmedAt: row.customer_confirmed_at ? String(row.customer_confirmed_at) : null,
    notes: row.notes ? String(row.notes) : null,
    confirmedBy: String(row.confirmed_by),
    pickedUpAt: String(row.picked_up_at),
  };
}

export function mapReturnRow(row: Record<string, unknown>): ReturnRecord {
  const claimRaw = row.damage_claim_status ? String(row.damage_claim_status) : 'None';
  const damageClaimStatus: DamageClaimStatus =
    claimRaw === 'Pending Review' || claimRaw === 'Settled' ? claimRaw : 'None';
  return {
    id: String(row.id),
    bookingId: String(row.booking_id),
    registrationNumber: String(row.registration_number ?? ''),
    odometerEnd: Number(row.odometer_end),
    fuelLevelEnd: String(row.fuel_level_end),
    exteriorCondition: String(row.exterior_condition ?? 'Good') as ReturnRecord['exteriorCondition'],
    interiorCondition: String(row.interior_condition ?? 'Clean') as ReturnRecord['interiorCondition'],
    conditionStatus: String(row.condition_status) as ReturnRecord['conditionStatus'],
    scratchesNotes: row.scratches_notes ? String(row.scratches_notes) : null,
    damageNotes: row.damage_notes ? String(row.damage_notes) : null,
    damageClaimStatus,
    photos: safeParseStringArray(row.photos_json),
    accessories: safeParseStringArray(row.accessories_json),
    damageCharges: Number(row.damage_charges),
    lateFeeCharges: Number(row.late_fee_charges),
    additionalCharges: Number(row.additional_charges),
    finalSettlementAmount: Number(row.final_settlement_amount),
    confirmedBy: String(row.confirmed_by),
    returnedAt: String(row.returned_at),
  };
}

export function mapSavedRecommendationRow(row: Record<string, unknown>): SavedRecommendation {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    input: JSON.parse(String(row.input_json)) as SavedRecommendation['input'],
    topVehicleId: String(row.top_vehicle_id),
    topVehicleName: String(row.top_vehicle_name),
    topScore: Number(row.top_score),
    createdAt: String(row.created_at),
  };
}

export function mapMaintenanceRow(row: Record<string, unknown>): MaintenanceRecord {
  return {
    id: String(row.id),
    vehicleId: String(row.vehicle_id),
    vehicleName: row.vehicle_name ? String(row.vehicle_name) : undefined,
    registrationNumber: row.registration_number ? String(row.registration_number) : undefined,
    title: String(row.title),
    description: String(row.description),
    cost: Number(row.cost),
    status: String(row.status) as MaintenanceRecord['status'],
    scheduledDate: String(row.scheduled_date),
    nextServiceDue: row.next_service_due ? String(row.next_service_due) : null,
    downtimeHours: Number(row.downtime_hours ?? 0),
    completedAt: row.completed_at ? String(row.completed_at) : null,
    createdBy: String(row.created_by),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapNotificationRow(row: Record<string, unknown>): NotificationItem {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    title: String(row.title),
    message: String(row.message),
    type: String(row.type) as NotificationItem['type'],
    isRead: Boolean(row.is_read),
    relatedId: row.related_id ? String(row.related_id) : null,
    createdAt: String(row.created_at),
  };
}

export function mapKycDocumentRow(row: Record<string, unknown>): KycDocument {
  return {
    documentId: String(row.document_id),
    customerId: String(row.customer_id),
    documentType: String(row.document_type) as KycDocument['documentType'],
    documentLabel: row.document_label ? String(row.document_label) : null,
    maskedIdentifier: row.masked_identifier ? String(row.masked_identifier) : null,
    originalFilename: String(row.original_filename),
    mimeType: String(row.mime_type),
    fileSizeBytes: Number(row.file_size_bytes),
    uploadDate: String(row.upload_date),
    verificationStatus: String(row.verification_status) as KycDocument['verificationStatus'],
    verifiedBy: row.verified_by ? String(row.verified_by) : null,
    verificationDate: row.verification_date ? String(row.verification_date) : null,
    rejectionReason: row.rejection_reason ? String(row.rejection_reason) : null,
    consentAccepted: Boolean(row.consent_accepted),
    consentAcceptedAt: String(row.consent_accepted_at),
  };
}

export function getCustomerKycData(customerId: string): { documents: KycDocument[]; summary: KycSummary } {
  const rows = db
    .prepare('SELECT * FROM kyc_documents WHERE customer_id = ? ORDER BY upload_date DESC')
    .all(customerId) as Array<Record<string, unknown>>;
  const documents = rows.map(mapKycDocumentRow);
  const summary = computeKycSummary(documents);
  return { documents, summary };
}

export function ensureVehiclePriceHistory(
  vehicleId: string,
  currentPricePerDay: number,
  referenceDate = new Date(),
): PriceHistoryPoint[] {
  const dates = getLastNDatesUTC(30, referenceDate);
  const startDate = dates[0];
  const endDate = dates[dates.length - 1];

  const existingRows = db
    .prepare(
      `SELECT recorded_date, price_per_day, day_type
       FROM vehicle_price_history
       WHERE vehicle_id = ? AND recorded_date >= ? AND recorded_date <= ?
       ORDER BY recorded_date ASC`,
    )
    .all(vehicleId, startDate, endDate) as Array<{
    recorded_date: string;
    price_per_day: number;
    day_type: PriceHistoryPoint['dayType'];
  }>;

  const existingDates = new Set(existingRows.map((r) => r.recorded_date));
  if (existingDates.size < dates.length) {
    const generated = generate30DayPriceSeries(vehicleId, currentPricePerDay, referenceDate);
    const now = new Date().toISOString();
    const insertStmt = db.prepare(
      `INSERT OR IGNORE INTO vehicle_price_history (id, vehicle_id, recorded_date, price_per_day, day_type, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );
    for (const pt of generated) {
      if (!existingDates.has(pt.date)) {
        insertStmt.run(
          `vph-${vehicleId}-${pt.date}`,
          vehicleId,
          pt.date,
          pt.pricePerDay,
          pt.dayType,
          now,
        );
      }
    }
  }

  // Keep today's price synced to the live daily rate
  db.prepare(
    `INSERT INTO vehicle_price_history (id, vehicle_id, recorded_date, price_per_day, day_type, created_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(vehicle_id, recorded_date) DO UPDATE SET
       price_per_day = excluded.price_per_day`,
  ).run(
    `vph-${vehicleId}-${endDate}`,
    vehicleId,
    endDate,
    Math.round(currentPricePerDay),
    classifyDayTypeFromDate(endDate, 1),
    new Date().toISOString(),
  );

  const finalRows = db
    .prepare(
      `SELECT recorded_date, price_per_day, day_type
       FROM vehicle_price_history
       WHERE vehicle_id = ? AND recorded_date >= ? AND recorded_date <= ?
       ORDER BY recorded_date ASC`,
    )
    .all(vehicleId, startDate, endDate) as Array<{
    recorded_date: string;
    price_per_day: number;
    day_type: PriceHistoryPoint['dayType'];
  }>;

  return finalRows.map((r) => ({
    date: r.recorded_date,
    pricePerDay: Number(r.price_per_day),
    dayType: r.day_type,
  }));
}

export function upsertTodayVehiclePrice(
  vehicleId: string,
  pricePerDay: number,
  referenceDate = new Date(),
): void {
  const todayStr = formatIsoDateUTC(referenceDate);
  ensureVehiclePriceHistory(vehicleId, pricePerDay, referenceDate);
  db.prepare(
    `INSERT INTO vehicle_price_history (id, vehicle_id, recorded_date, price_per_day, day_type, created_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(vehicle_id, recorded_date) DO UPDATE SET
       price_per_day = excluded.price_per_day`,
  ).run(
    `vph-${vehicleId}-${todayStr}`,
    vehicleId,
    todayStr,
    Math.round(pricePerDay),
    classifyDayTypeFromDate(todayStr, 1),
    new Date().toISOString(),
  );
}

export function mapVehicleReviewRow(row: Record<string, unknown>): VehicleReview {
  return {
    id: String(row.id),
    vehicleId: String(row.vehicle_id),
    userId: row.user_id ? String(row.user_id) : null,
    authorName: String(row.author_name),
    rating: Number(row.rating),
    title: row.title ? String(row.title) : null,
    comment: String(row.comment),
    isVerifiedRenter: Boolean(row.is_verified_renter),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapReferralRow(row: Record<string, unknown>): ReferralItem {
  return {
    id: String(row.id),
    referrerUserId: String(row.referrer_user_id),
    referredUserId: String(row.referred_user_id),
    referredName: String(row.referred_name),
    referralCode: String(row.referral_code),
    status: String(row.status) as ReferralItem['status'],
    firstBookingId: row.first_booking_id ? String(row.first_booking_id) : null,
    rewardAmount: Number(row.reward_amount ?? REFERRAL_REWARD_AMOUNT),
    rewardStatus: String(row.reward_status) as ReferralItem['rewardStatus'],
    redeemedBookingId: row.redeemed_booking_id ? String(row.redeemed_booking_id) : null,
    createdAt: String(row.created_at),
    completedAt: row.completed_at ? String(row.completed_at) : null,
    redeemedAt: row.redeemed_at ? String(row.redeemed_at) : null,
  };
}

export function ensureUserReferralCode(userId: string, fullName?: string): string {
  const existing = db
    .prepare('SELECT code FROM user_referral_codes WHERE user_id = ?')
    .get(userId) as { code: string } | undefined;
  if (existing) {
    return existing.code;
  }

  let resolvedName = fullName ?? '';
  if (!resolvedName) {
    const u = db.prepare('SELECT full_name FROM users WHERE id = ?').get(userId) as
      | { full_name: string }
      | undefined;
    resolvedName = u?.full_name ?? 'PRUVO';
  }

  const now = new Date().toISOString();
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const candidate = generateReferralCodeCandidate(
      resolvedName,
      crypto.randomBytes(2).toString('hex'),
    );
    const conflict = db
      .prepare('SELECT user_id FROM user_referral_codes WHERE code = ?')
      .get(candidate);
    if (!conflict) {
      db.prepare(
        'INSERT OR IGNORE INTO user_referral_codes (user_id, code, created_at) VALUES (?, ?, ?)',
      ).run(userId, candidate, now);
      const inserted = db
        .prepare('SELECT code FROM user_referral_codes WHERE user_id = ?')
        .get(userId) as { code: string } | undefined;
      if (inserted) return inserted.code;
    }
  }

  const fallback = `PRUVO-RIDE-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  db.prepare(
    'INSERT OR IGNORE INTO user_referral_codes (user_id, code, created_at) VALUES (?, ?, ?)',
  ).run(userId, fallback, now);
  return fallback;
}

export function getCustomerReferralsData(userId: string, fullName?: string): ReferralDashboardData {
  const referralCode = ensureUserReferralCode(userId, fullName);
  const rows = db
    .prepare(
      `SELECT * FROM referrals
       WHERE referrer_user_id = ?
       ORDER BY created_at DESC`,
    )
    .all(userId) as Array<Record<string, unknown>>;
  const referrals = rows.map(mapReferralRow);
  const summary = summarizeReferrals(referrals);
  return {
    referralCode,
    sharePath: `/register?ref=${encodeURIComponent(referralCode)}`,
    summary,
    referrals,
  };
}

export function getAvailableReferralRewardsCount(userId: string): number {
  const row = db
    .prepare(
      "SELECT COUNT(*) AS cnt FROM referrals WHERE referrer_user_id = ? AND reward_status = 'Available'",
    )
    .get(userId) as { cnt: number };
  return Number(row?.cnt ?? 0);
}

export function consumeOneReferralReward(
  referrerUserId: string,
  bookingId: string,
  now: string,
): { referralId: string; rewardAmount: number } | null {
  const row = db
    .prepare(
      `SELECT id, reward_amount FROM referrals
       WHERE referrer_user_id = ? AND reward_status = 'Available'
       ORDER BY COALESCE(completed_at, created_at) ASC, created_at ASC
       LIMIT 1`,
    )
    .get(referrerUserId) as { id: string; reward_amount: number } | undefined;

  if (!row) return null;

  const updateRes = db
    .prepare(
      `UPDATE referrals
       SET reward_status = 'Redeemed', redeemed_booking_id = ?, redeemed_at = ?
       WHERE id = ? AND reward_status = 'Available'`,
    )
    .run(bookingId, now, row.id);

  if (updateRes.changes === 0) return null;
  return {
    referralId: row.id,
    rewardAmount: Number(row.reward_amount ?? REFERRAL_REWARD_AMOUNT),
  };
}

export function restoreRedeemedReferralIfAny(bookingId: string): void {
  db.prepare(
    `UPDATE referrals
     SET reward_status = 'Available', redeemed_booking_id = NULL, redeemed_at = NULL
     WHERE redeemed_booking_id = ? AND reward_status = 'Redeemed'`,
  ).run(bookingId);
}

export function unlockReferralRewardOnFirstRental(
  referredUserId: string,
  completedBookingId: string,
  now: string,
): boolean {
  const pendingRef = db
    .prepare(
      `SELECT * FROM referrals
       WHERE referred_user_id = ? AND status = 'Pending' AND reward_status = 'Locked'
       LIMIT 1`,
    )
    .get(referredUserId) as Record<string, unknown> | undefined;

  if (!pendingRef) return false;

  const updateRes = db
    .prepare(
      `UPDATE referrals
       SET status = 'Completed',
           first_booking_id = ?,
           reward_status = 'Available',
           completed_at = ?
       WHERE id = ? AND status = 'Pending' AND reward_status = 'Locked'`,
    )
    .run(completedBookingId, now, String(pendingRef.id));

  if (updateRes.changes === 0) return false;

  const rewardAmt = Number(pendingRef.reward_amount ?? REFERRAL_REWARD_AMOUNT);
  const friendName = String(pendingRef.referred_name ?? 'Your friend');

  db.prepare(
    'INSERT INTO notifications (id, user_id, title, message, type, is_read, related_id, created_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)',
  ).run(
    `ntf-${crypto.randomUUID()}`,
    String(pendingRef.referrer_user_id),
    `Referral Reward Unlocked: ₹${rewardAmt} Off`,
    `${friendName} completed their first PRUVO rental! ₹${rewardAmt} referral discount is now ready to apply on your next booking.`,
    'success',
    String(pendingRef.id),
    now,
  );

  return true;
}

export function mapExtensionRequestRow(row: Record<string, unknown>): RentalExtensionRequest {
  return {
    id: String(row.id),
    bookingId: String(row.booking_id),
    bookingCode: row.booking_code ? String(row.booking_code) : undefined,
    customerId: String(row.customer_id),
    customerName: row.customer_name ? String(row.customer_name) : undefined,
    vehicleName: row.vehicle_name ? String(row.vehicle_name) : undefined,
    currentReturnAt: String(row.current_return_at),
    requestedReturnAt: String(row.requested_return_at),
    additionalDays: Number(row.additional_days),
    additionalAmount: Number(row.additional_amount),
    reason: row.reason ? String(row.reason) : null,
    status: String(row.status) as ExtensionRequestStatus,
    adminNotes: row.admin_notes ? String(row.admin_notes) : null,
    reviewedBy: row.reviewed_by ? String(row.reviewed_by) : null,
    reviewedAt: row.reviewed_at ? String(row.reviewed_at) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapSupportInquiryRow(row: Record<string, unknown>): SupportInquiry {
  const statusRaw = row.status ? String(row.status) : 'Open';
  const status: SupportInquiryStatus =
    statusRaw === 'In Progress' || statusRaw === 'Resolved' ? statusRaw : 'Open';
  return {
    id: String(row.id),
    userId: row.user_id ? String(row.user_id) : null,
    name: String(row.name),
    email: String(row.email),
    phone: row.phone ? String(row.phone) : null,
    subject: String(row.subject),
    message: String(row.message),
    status,
    adminResponse: row.admin_response ? String(row.admin_response) : null,
    respondedAt: row.responded_at ? String(row.responded_at) : null,
    createdAt: String(row.created_at),
    updatedAt: row.updated_at ? String(row.updated_at) : String(row.created_at),
  };
}

export function mapKycAccessLogRow(row: Record<string, unknown>): KycAccessLog {
  return {
    id: String(row.id),
    documentId: row.document_id ? String(row.document_id) : null,
    customerId: String(row.customer_id),
    customerName: row.customer_name ? String(row.customer_name) : undefined,
    documentType: row.document_type ? String(row.document_type) : undefined,
    actorId: String(row.actor_id),
    actorName: row.actor_name ? String(row.actor_name) : undefined,
    actorRole: String(row.actor_role),
    action: String(row.action) as KycAccessLog['action'],
    details: row.details ? String(row.details) : null,
    createdAt: String(row.created_at),
  };
}

export function recordKycAccessLog(params: {
  documentId?: string | null;
  customerId: string;
  actorId: string;
  actorRole: 'CUSTOMER' | 'ADMIN';
  action: 'VIEW' | 'VERIFY' | 'DELETE';
  details?: string | null;
}): void {
  try {
    db.prepare(
      `INSERT INTO kyc_access_logs (
        id, document_id, customer_id, actor_id, actor_role, action, details, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      `kyclog-${crypto.randomUUID()}`,
      params.documentId ?? null,
      params.customerId,
      params.actorId,
      params.actorRole,
      params.action,
      params.details ?? null,
      new Date().toISOString(),
    );
  } catch {
    // Non-fatal audit logging failure
  }
}
