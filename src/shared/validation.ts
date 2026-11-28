import type {
  Booking,
  OptionalAddon,
  PickupRecord,
  ReturnRecord,
  SelectedOptionalCharge,
  Vehicle,
} from './types.ts';

export interface ValidationResult {
  valid: boolean;
  error?: string;
}

export const OPTIONAL_ADDONS: OptionalAddon[] = [
  {
    id: 'addon-child-seat',
    label: 'ISOFIX Child Safety Seat',
    description: 'Certified rear-facing or forward child seat fitted before pickup.',
    pricingType: 'per_day',
    price: 150,
  },
  {
    id: 'addon-dashcam-gps',
    label: 'Dual-Channel Dashcam + Offline GPS Kit',
    description: 'HD road recorder and dedicated route mount for highway trips.',
    pricingType: 'per_day',
    price: 120,
  },
  {
    id: 'addon-extra-driver',
    label: 'Additional Authorized Driver Cover',
    description: 'Register a second licensed driver on the rental agreement.',
    pricingType: 'flat',
    price: 350,
  },
  {
    id: 'addon-fastag-pack',
    label: 'Preloaded Highway FASTag Convenience Pack',
    description: 'Skip cash toll queues with ₹250 service & instant pass setup.',
    pricingType: 'flat',
    price: 250,
  },
];

export function validateEmail(email: string): ValidationResult {
  const trimmed = (email ?? '').trim().toLowerCase();
  if (!trimmed) {
    return { valid: false, error: 'Email address is required.' };
  }
  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  if (!emailRegex.test(trimmed) || trimmed.length > 160) {
    return { valid: false, error: 'Enter a valid email address.' };
  }
  return { valid: true };
}

export function normalizeIndianPhone(phone: string): string {
  const digits = (phone ?? '').replace(/[\s\-()]/g, '');
  if (digits.startsWith('+91')) return digits;
  if (digits.startsWith('91') && digits.length === 12) return `+${digits}`;
  if (digits.startsWith('0') && digits.length === 11) return `+91${digits.slice(1)}`;
  if (/^[6-9]\d{9}$/.test(digits)) return `+91${digits}`;
  return digits;
}

export function validateIndianPhone(phone: string): ValidationResult {
  const raw = (phone ?? '').trim();
  if (!raw) {
    return { valid: false, error: 'Phone number is required.' };
  }
  const normalized = normalizeIndianPhone(raw);
  if (!/^\+91[6-9]\d{9}$/.test(normalized)) {
    return {
      valid: false,
      error: 'Enter a valid 10-digit Indian mobile number (starting with 6–9).',
    };
  }
  return { valid: true };
}

export function validatePasswordStrength(password: string): ValidationResult {
  if (!password || password.length < 8) {
    return { valid: false, error: 'Password must be at least 8 characters long.' };
  }
  if (password.length > 128) {
    return { valid: false, error: 'Password must be 128 characters or fewer.' };
  }
  if (!/[A-Z]/.test(password)) {
    return { valid: false, error: 'Password must include at least one uppercase letter.' };
  }
  if (!/[a-z]/.test(password)) {
    return { valid: false, error: 'Password must include at least one lowercase letter.' };
  }
  if (!/[0-9]/.test(password)) {
    return { valid: false, error: 'Password must include at least one number.' };
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return { valid: false, error: 'Password must include at least one special character.' };
  }
  return { valid: true };
}

export function validateBookingDates(
  pickupAtIso: string,
  returnAtIso: string,
  referenceNowMs: number = Date.now(),
): { valid: boolean; error?: string; rentalDays: number; durationHours: number } {
  const pickupMs = Date.parse(pickupAtIso);
  const returnMs = Date.parse(returnAtIso);

  if (!Number.isFinite(pickupMs) || !Number.isFinite(returnMs)) {
    return { valid: false, error: 'Valid pickup and return dates/times are required.', rentalDays: 0, durationHours: 0 };
  }

  // Allow 15 minutes clock tolerance for immediate bookings
  if (pickupMs < referenceNowMs - 15 * 60 * 1000) {
    return { valid: false, error: 'Pickup date and time cannot be in the past.', rentalDays: 0, durationHours: 0 };
  }

  const diffMs = returnMs - pickupMs;
  if (diffMs < 60 * 60 * 1000) {
    return { valid: false, error: 'Return time must be at least 1 hour after pickup time.', rentalDays: 0, durationHours: 0 };
  }

  const durationHours = diffMs / (1000 * 60 * 60);
  if (durationHours > 24 * 60) {
    return { valid: false, error: 'Single booking duration cannot exceed 60 days.', rentalDays: 0, durationHours: 0 };
  }

  const rentalDays = Math.max(1, Math.ceil(durationHours / 24));
  return { valid: true, rentalDays, durationHours };
}

export interface PriceBreakdown {
  dailyRate: number;
  rentalDays: number;
  baseRentalAmount: number;
  discountRatePct: number;
  multiDayDiscountAmount: number;
  referralDiscountAmount: number;
  discountAmount: number;
  taxableRentalAmount: number;
  includedGstAmount: number;
  gstRatePct: number;
  securityDeposit: number;
  optionalCharges: SelectedOptionalCharge[];
  additionalCharges: number;
  lateReturnCharges: number;
  damageCharges: number;
  hourlyLateFeeRate: number;
  estimatedLateReturnChargeSample: number;
  totalPayableAtBooking: number;
  cancellationPolicySummary: string;
}

export function resolveOptionalCharges(
  addonIds: string[] = [],
  rentalDays: number,
): { items: SelectedOptionalCharge[]; total: number } {
  const days = Math.max(1, Math.floor(rentalDays));
  const uniqueIds = Array.from(new Set(addonIds));
  const items: SelectedOptionalCharge[] = [];
  for (const id of uniqueIds) {
    const addon = OPTIONAL_ADDONS.find((a) => a.id === id);
    if (!addon) continue;
    const amount = addon.pricingType === 'per_day' ? addon.price * days : addon.price;
    items.push({ id: addon.id, label: addon.label, amount });
  }
  const total = items.reduce((acc, item) => acc + item.amount, 0);
  return { items, total };
}

export function calculateRentalBreakdown(params: {
  pricePerDay: number;
  securityDeposit: number;
  rentalDays: number;
  optionalAddonIds?: string[];
  additionalCharges?: number;
  lateReturnCharges?: number;
  damageCharges?: number;
  expectedLateHours?: number;
  referralDiscountAmount?: number;
}): PriceBreakdown {
  const days = Math.max(1, Math.floor(params.rentalDays));
  const dailyRate = Math.round(params.pricePerDay);
  const baseRentalAmount = Math.round(dailyRate * days);
  // Multi-day discount: 10% off base rental for >= 7 days, 5% off for >= 3 days
  let discountRate = 0;
  if (days >= 7) {
    discountRate = 0.1;
  } else if (days >= 3) {
    discountRate = 0.05;
  }
  const discountRatePct = Math.round(discountRate * 100);
  const multiDayDiscountAmount = Math.round(baseRentalAmount * discountRate);
  const remainingBaseAfterMultiDay = Math.max(0, baseRentalAmount - multiDayDiscountAmount);
  const referralDiscountAmount = Math.max(
    0,
    Math.min(remainingBaseAfterMultiDay, Math.round(params.referralDiscountAmount ?? 0)),
  );
  const discountAmount = multiDayDiscountAmount + referralDiscountAmount;
  const securityDeposit = Math.round(params.securityDeposit);

  const resolvedAddons = resolveOptionalCharges(params.optionalAddonIds ?? [], days);
  const additionalCharges = Math.round(
    (params.additionalCharges !== undefined ? params.additionalCharges : resolvedAddons.total),
  );

  const hourlyLateFeeRate = Math.max(100, Math.round(dailyRate * 0.15));
  const lateHoursInput = Math.max(0, Math.ceil(params.expectedLateHours ?? 0));
  const estimatedLateReturnChargeSample =
    lateHoursInput > 1 ? (lateHoursInput - 1) * hourlyLateFeeRate : hourlyLateFeeRate;

  const lateReturnCharges = Math.round(params.lateReturnCharges ?? 0);
  const damageCharges = Math.round(params.damageCharges ?? 0);

  const netRentalAfterDiscount = Math.max(0, baseRentalAmount - discountAmount);
  const gstRatePct = 18;
  const taxableRentalAmount = Math.round(netRentalAfterDiscount / 1.18);
  const includedGstAmount = Math.max(0, netRentalAfterDiscount - taxableRentalAmount);

  const totalPayableAtBooking = Math.max(
    0,
    baseRentalAmount - discountAmount + securityDeposit + additionalCharges + lateReturnCharges + damageCharges,
  );

  return {
    dailyRate,
    rentalDays: days,
    baseRentalAmount,
    discountRatePct,
    multiDayDiscountAmount,
    referralDiscountAmount,
    discountAmount,
    taxableRentalAmount,
    includedGstAmount,
    gstRatePct,
    securityDeposit,
    optionalCharges: resolvedAddons.items,
    additionalCharges,
    lateReturnCharges,
    damageCharges,
    hourlyLateFeeRate,
    estimatedLateReturnChargeSample,
    totalPayableAtBooking,
    cancellationPolicySummary:
      'Free cancellation before pickup handover; security deposit 100% refundable upon clean return.',
  };
}

export function calculateLateFee(
  scheduledReturnIso: string,
  actualReturnIso: string,
  pricePerDay: number,
): { lateHours: number; lateFeeCharges: number } {
  const scheduledMs = Date.parse(scheduledReturnIso);
  const actualMs = Date.parse(actualReturnIso);
  if (!Number.isFinite(scheduledMs) || !Number.isFinite(actualMs) || actualMs <= scheduledMs) {
    return { lateHours: 0, lateFeeCharges: 0 };
  }
  const diffHours = (actualMs - scheduledMs) / (1000 * 60 * 60);
  // 1 hour grace period
  if (diffHours <= 1) {
    return { lateHours: 0, lateFeeCharges: 0 };
  }
  const chargeableLateHours = Math.ceil(diffHours - 1);
  // Hourly late penalty = 15% of daily rate per late hour
  const hourlyPenalty = Math.max(100, Math.round(pricePerDay * 0.15));
  return {
    lateHours: chargeableLateHours,
    lateFeeCharges: chargeableLateHours * hourlyPenalty,
  };
}

export function computeNextAvailableSlots(
  existingBookings: Array<{ pickupAt: string; returnAt: string }>,
  requestedDurationHours: number,
  referenceStartIso?: string,
  count: number = 3,
): Array<{ pickupAt: string; returnAt: string; label: string }> {
  const durationMs = Math.max(2, Math.min(24 * 14, Math.ceil(requestedDurationHours || 48))) * 60 * 60 * 1000;
  const intervals = existingBookings
    .map((b) => ({ start: Date.parse(b.pickupAt), end: Date.parse(b.returnAt) }))
    .filter((i) => Number.isFinite(i.start) && Number.isFinite(i.end))
    .sort((a, b) => a.start - b.start);

  const nowPlusBuffer = Date.now() + 2 * 60 * 60 * 1000;
  const baseStart = referenceStartIso && Number.isFinite(Date.parse(referenceStartIso))
    ? Math.max(nowPlusBuffer, Date.parse(referenceStartIso))
    : nowPlusBuffer;

  // Round to next whole hour
  let cursor = Math.ceil(baseStart / (60 * 60 * 1000)) * 60 * 60 * 1000;
  const slots: Array<{ pickupAt: string; returnAt: string; label: string }> = [];
  let safety = 0;

  while (slots.length < count && safety < 60) {
    safety += 1;
    const candidateEnd = cursor + durationMs;
    const conflict = intervals.find((iv) => iv.start < candidateEnd && iv.end > cursor);
    if (!conflict) {
      const startD = new Date(cursor);
      const endD = new Date(candidateEnd);
      const fmt = (d: Date) =>
        d.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
      slots.push({
        pickupAt: startD.toISOString(),
        returnAt: endD.toISOString(),
        label: `${fmt(startD)} – ${fmt(endD)}`,
      });
      cursor = candidateEnd + 2 * 60 * 60 * 1000;
    } else {
      cursor = Math.ceil((conflict.end + 60 * 60 * 1000) / (60 * 60 * 1000)) * 60 * 60 * 1000;
    }
  }
  return slots;
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export const INSPECTION_IMAGE_SLOTS = [
  { id: 'front', label: 'Front Exterior', hint: 'Bumper, grille, headlights & windshield' },
  { id: 'rear', label: 'Rear Exterior', hint: 'Tailgate, rear bumper, tail lamps & plate' },
  { id: 'interior', label: 'Cabin & Interior', hint: 'Seats, dashboard, steering & cleanliness' },
  { id: 'odometer', label: 'Odometer & Fuel Gauge', hint: 'Cluster showing km reading & fuel level' },
] as const;

export function validatePreTripInspectionInput(input: {
  bookingId?: string;
  bookingStatus?: string;
  odometerStart?: number;
  fuelLevelStart?: string;
  exteriorCondition?: string;
  interiorCondition?: string;
  verifiedIdentity?: boolean;
  verifiedLicence?: boolean;
}): ValidationResult {
  if (!input.bookingId || !input.bookingId.trim()) {
    return { valid: false, error: 'Select an Approved booking to link this inspection record.' };
  }
  if (input.bookingStatus && input.bookingStatus !== 'Approved') {
    return {
      valid: false,
      error: `Only Approved bookings can undergo pre-trip inspection (current status: ${input.bookingStatus}).`,
    };
  }
  if (!input.verifiedIdentity || !input.verifiedLicence) {
    return {
      valid: false,
      error: 'Both customer government ID and original driving licence must be verified.',
    };
  }
  const odo = Number(input.odometerStart);
  if (!Number.isFinite(odo) || odo < 0 || odo > 9999999) {
    return { valid: false, error: 'Odometer reading must be a valid non-negative number (0–9,999,999 km).' };
  }
  if (!['Full', '75%', '50%', '25%', 'Low'].includes(input.fuelLevelStart ?? '')) {
    return { valid: false, error: 'Select a valid fuel / charge level (Full, 75%, 50%, 25%, or Low).' };
  }
  if (!['Good', 'Minor Wear', 'Scratched', 'Damaged'].includes(input.exteriorCondition ?? '')) {
    return { valid: false, error: 'Select a valid exterior vehicle condition.' };
  }
  if (!['Clean', 'Minor Wear', 'Stained', 'Damaged'].includes(input.interiorCondition ?? '')) {
    return { valid: false, error: 'Select a valid interior vehicle condition.' };
  }
  return { valid: true };
}

export function validatePickupLocationSelection(
  pickupLocationId: string | undefined | null,
  supportedLocations: Array<{ id: string; isActive?: boolean }>,
): { valid: boolean; error?: string; locationId?: string } {
  const activeSupported = supportedLocations.filter((loc) => loc.isActive !== false);
  if (activeSupported.length === 0) {
    return {
      valid: false,
      error: 'No pickup locations available for this vehicle.',
    };
  }
  const trimmed = (pickupLocationId ?? '').trim();
  if (!trimmed) {
    return {
      valid: false,
      error: 'Please select an available pickup location.',
    };
  }
  const matched = activeSupported.find((loc) => loc.id === trimmed);
  if (!matched) {
    return {
      valid: false,
      error: 'Selected pickup location is not available for this vehicle.',
    };
  }
  return { valid: true, locationId: matched.id };
}

export const DEFAULT_ACCESSORIES_CHECKLIST = [
  'Spare Tyre',
  'Jack & Toolkit',
  'First-Aid Kit',
  'Original RC & Insurance Copy',
  'Active FASTag',
  'Charging Cable / Helmet Kit',
] as const;

export interface PassportDiffSummary {
  distanceDrivenKm: number;
  fuelChanged: boolean;
  exteriorChanged: boolean;
  interiorChanged: boolean;
  missingAccessories: string[];
  returnedExtras: string[];
  damageClaimStatus: 'None' | 'Pending Review' | 'Settled';
  hasWarnings: boolean;
}

export function computePassportDiff(
  pickup?: PickupRecord | null,
  ret?: ReturnRecord | null,
): PassportDiffSummary | null {
  if (!pickup || !ret) return null;
  const distanceDrivenKm = Math.max(0, Number(ret.odometerEnd) - Number(pickup.odometerStart));
  const fuelChanged =
    String(pickup.fuelLevelStart).trim().toLowerCase() !== String(ret.fuelLevelEnd).trim().toLowerCase();
  const exteriorChanged = pickup.exteriorCondition !== ret.exteriorCondition;
  const interiorChanged = pickup.interiorCondition !== ret.interiorCondition;
  const pickupAccessories = Array.isArray(pickup.accessories) ? pickup.accessories : [];
  const returnAccessories = Array.isArray(ret.accessories) ? ret.accessories : [];
  const hasStructuredCheck = pickupAccessories.length > 0 || returnAccessories.length > 0;
  const missingAccessories = hasStructuredCheck
    ? pickupAccessories.filter((item) => !returnAccessories.includes(item))
    : [];
  const returnedExtras = hasStructuredCheck
    ? returnAccessories.filter((item) => !pickupAccessories.includes(item))
    : [];
  const damageClaimStatus =
    ret.damageClaimStatus ?? (ret.damageCharges > 0 ? 'Pending Review' : 'None');
  const hasWarnings =
    exteriorChanged ||
    interiorChanged ||
    missingAccessories.length > 0 ||
    ret.conditionStatus !== 'Good' ||
    ret.damageCharges > 0 ||
    ret.lateFeeCharges > 0;

  return {
    distanceDrivenKm,
    fuelChanged,
    exteriorChanged,
    interiorChanged,
    missingAccessories,
    returnedExtras,
    damageClaimStatus,
    hasWarnings,
  };
}

export interface VehicleComplianceAlert {
  field: 'nextServiceDue' | 'insuranceExpiry' | 'registrationExpiry' | 'pollutionCertExpiry';
  label: string;
  dueDate: string;
  severity: 'expired' | 'soon';
  daysRemaining: number;
}

export function evaluateVehicleComplianceAlerts(
  vehicle: Pick<
    Vehicle,
    'nextServiceDue' | 'insuranceExpiry' | 'registrationExpiry' | 'pollutionCertExpiry'
  >,
  referenceDateIso: string = new Date().toISOString().slice(0, 10),
): VehicleComplianceAlert[] {
  const refMs = Date.parse(`${referenceDateIso.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(refMs)) return [];
  const checks: Array<{
    field: VehicleComplianceAlert['field'];
    label: string;
    value?: string | null;
  }> = [
    { field: 'nextServiceDue', label: 'Scheduled Service Due', value: vehicle.nextServiceDue },
    { field: 'insuranceExpiry', label: 'Motor Insurance', value: vehicle.insuranceExpiry },
    { field: 'registrationExpiry', label: 'Registration (RC)', value: vehicle.registrationExpiry },
    { field: 'pollutionCertExpiry', label: 'PUC / Emission Cert', value: vehicle.pollutionCertExpiry },
  ];

  const alerts: VehicleComplianceAlert[] = [];
  for (const c of checks) {
    if (!c.value) continue;
    const dueMs = Date.parse(`${c.value.slice(0, 10)}T00:00:00Z`);
    if (!Number.isFinite(dueMs)) continue;
    const daysRemaining = Math.ceil((dueMs - refMs) / (24 * 60 * 60 * 1000));
    if (daysRemaining < 0) {
      alerts.push({
        field: c.field,
        label: c.label,
        dueDate: c.value.slice(0, 10),
        severity: 'expired',
        daysRemaining,
      });
    } else if (daysRemaining <= 30) {
      alerts.push({
        field: c.field,
        label: c.label,
        dueDate: c.value.slice(0, 10),
        severity: 'soon',
        daysRemaining,
      });
    }
  }
  return alerts;
}

export function buildRentalAgreementText(booking: Booking, customerFallbackName = 'PRUVO Customer'): string {
  const netRental = Math.max(0, booking.baseAmount - booking.discountAmount);
  const taxableVal = Math.round(netRental / 1.18);
  const includedGst = Math.max(0, netRental - taxableVal);
  const hourlyLateRate = booking.vehiclePricePerDay
    ? Math.max(100, Math.round(booking.vehiclePricePerDay * 0.15))
    : Math.max(100, Math.round((booking.baseAmount / Math.max(1, booking.rentalDays)) * 0.15));

  const lines = [
    'PRUVO — SELF-DRIVE RENTAL AGREEMENT',
    'Your Journey. Your Choice.',
    '================================================================',
    `Booking Code      : ${booking.bookingCode}`,
    `Agreement Status  : ${booking.status}`,
    `Generated On      : ${new Date().toISOString()}`,
    '----------------------------------------------------------------',
    `Renter Name       : ${booking.customerName ?? customerFallbackName}`,
    ...(booking.customerEmail ? [`Renter Email      : ${booking.customerEmail}`] : []),
    ...(booking.customerPhone ? [`Renter Phone      : ${booking.customerPhone}`] : []),
    `Vehicle           : ${booking.vehicleName ?? 'Fleet Vehicle'} (${booking.vehicleRegistrationNumber ?? 'Assigned at hub'})`,
    `Pickup Hub        : ${booking.pickupLocationName ?? booking.pickupLocationId}`,
    `Return Hub Rule   : Same as Pickup Hub (${booking.pickupLocationName ?? booking.pickupLocationId})`,
    ...(booking.pickupLocationAddress ? [`Hub Address       : ${booking.pickupLocationAddress}`] : []),
    ...(booking.pickupLocationPhone ? [`Hub Support Desk  : ${booking.pickupLocationPhone}`] : []),
    `Pickup Schedule   : ${booking.pickupAt}`,
    `Return Schedule   : ${booking.returnAt} (${booking.rentalDays} day(s))`,
    '----------------------------------------------------------------',
    'FAIRFARE TARIFF & TAX SUMMARY',
    `Base Rental Tariff       : ${formatINR(booking.baseAmount)}`,
    ...(booking.discountAmount > 0 ? [`Discounts Applied        : -${formatINR(booking.discountAmount)}`] : []),
    `Taxable Rental Value     : ${formatINR(taxableVal)}`,
    `Included GST (18%)       : ${formatINR(includedGst)} (included in rental tariff)`,
    ...(booking.additionalCharges > 0 ? [`Optional Add-Ons         : +${formatINR(booking.additionalCharges)}`] : []),
    `Refundable Security Dep. : ${formatINR(booking.securityDeposit)}`,
    `Total Estimated/Settled  : ${formatINR(booking.payment?.finalAmount ?? booking.totalEstimatedAmount)}`,
    '----------------------------------------------------------------',
    'TERMS, GRACE WINDOW & CANCELLATION POLICY',
    '1. Return Hub: Vehicle must be returned to the same pickup hub listed above.',
    `2. Late Return: 1-hour grace window included; thereafter ${formatINR(hourlyLateRate)}/hr.`,
    '3. Cancellation: Free cancellation before pickup handover; deposit is 100% refundable upon clean inspection.',
    '4. KYC & Handover: Valid original Driving Licence and Aadhaar must match digital KYC at pickup.',
    '================================================================',
  ];
  return lines.join('\n');
}

export function buildInspectionReportText(booking: Booking): string {
  const pickup = booking.pickupRecord;
  const ret = booking.returnRecord;
  const diff = computePassportDiff(pickup, ret);
  const lines = [
    'PRUVO — DIGITAL PICKUP & RETURN INSPECTION REPORT',
    '================================================================',
    `Booking Code : ${booking.bookingCode}`,
    `Vehicle      : ${booking.vehicleName ?? 'Vehicle'} (${pickup?.registrationNumber || booking.vehicleRegistrationNumber || '—'})`,
    `Pickup Hub   : ${booking.pickupLocationName ?? booking.pickupLocationId}`,
    `Return Hub   : Same as Pickup Hub`,
    '----------------------------------------------------------------',
    'BEFORE TRIP — PICKUP PASSPORT',
    ...(pickup
      ? [
          `Picked Up At : ${pickup.pickedUpAt}`,
          `Odometer     : ${pickup.odometerStart.toLocaleString('en-IN')} km`,
          `Fuel/Charge  : ${pickup.fuelLevelStart}`,
          `Exterior     : ${pickup.exteriorCondition}`,
          `Interior     : ${pickup.interiorCondition}`,
          `Accessories  : ${pickup.accessories && pickup.accessories.length > 0 ? pickup.accessories.join(', ') : 'Standard hub kit verified'}`,
          `Customer Ack : ${pickup.customerConfirmed ? `Confirmed (${pickup.customerConfirmedAt ?? 'Yes'})` : 'Pending'}`,
          ...(pickup.scratchesNotes ? [`Scratches    : ${pickup.scratchesNotes}`] : []),
          ...(pickup.notes ? [`Notes        : ${pickup.notes}`] : []),
        ]
      : ['Pickup inspection not yet recorded.']),
    '----------------------------------------------------------------',
    'AFTER TRIP — RETURN INSPECTION',
    ...(ret
      ? [
          `Returned At  : ${ret.returnedAt}`,
          `Odometer     : ${ret.odometerEnd.toLocaleString('en-IN')} km${diff ? ` (+${diff.distanceDrivenKm.toLocaleString('en-IN')} km driven)` : ''}`,
          `Fuel/Charge  : ${ret.fuelLevelEnd}`,
          `Exterior     : ${ret.exteriorCondition}`,
          `Interior     : ${ret.interiorCondition}`,
          `Overall Cond : ${ret.conditionStatus}`,
          `Damage Claim : ${diff?.damageClaimStatus ?? ret.damageClaimStatus ?? 'None'}`,
          `Accessories  : ${ret.accessories && ret.accessories.length > 0 ? ret.accessories.join(', ') : 'Not individually itemized'}`,
          ...(diff && diff.missingAccessories.length > 0
            ? [`MISSING ITEMS: ${diff.missingAccessories.join(', ')}`]
            : []),
          `Late Fee     : ${formatINR(ret.lateFeeCharges)}`,
          `Damage Fee   : ${formatINR(ret.damageCharges)}`,
          `Extra Charges: ${formatINR(ret.additionalCharges)}`,
          `Final Total  : ${formatINR(ret.finalSettlementAmount)}`,
          ...(ret.scratchesNotes ? [`Scratches    : ${ret.scratchesNotes}`] : []),
          ...(ret.damageNotes ? [`Return Notes : ${ret.damageNotes}`] : []),
        ]
      : ['Return inspection not yet recorded.']),
    '================================================================',
  ];
  return lines.join('\n');
}

export function formatVehicleModelVariant(model: string, variant?: string | null): string {
  const cleanModel = (model ?? '').trim();
  const cleanVariant = (variant ?? '').trim();
  if (!cleanVariant) return cleanModel;
  if (!cleanModel) return cleanVariant;

  const modelLower = cleanModel.toLowerCase();
  const variantLower = cleanVariant.toLowerCase();
  if (variantLower === modelLower || modelLower.includes(variantLower)) {
    return cleanModel;
  }
  if (variantLower.startsWith(modelLower)) {
    return cleanVariant;
  }

  const seenTokens = new Set(cleanModel.toLowerCase().split(/\s+/).filter(Boolean));
  const extraTokens = cleanVariant
    .split(/\s+/)
    .filter((token) => token && !seenTokens.has(token.toLowerCase()));

  return extraTokens.length > 0 ? `${cleanModel} ${extraTokens.join(' ')}` : cleanModel;
}

export function formatLuggageLabel(value?: string | null): string | null {
  const clean = (value ?? '').trim();
  if (!clean) return null;
  if (clean.toLowerCase() === 'light') return 'Light';
  if (clean.toLowerCase() === 'medium') return 'Medium';
  if (clean.toLowerCase() === 'heavy') return 'Heavy';
  return clean;
}

