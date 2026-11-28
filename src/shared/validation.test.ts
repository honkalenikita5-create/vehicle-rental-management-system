import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInspectionReportText,
  buildRentalAgreementText,
  calculateLateFee,
  calculateRentalBreakdown,
  computeNextAvailableSlots,
  computePassportDiff,
  evaluateVehicleComplianceAlerts,
  formatLuggageLabel,
  formatVehicleModelVariant,
  normalizeIndianPhone,
  validateBookingDates,
  validateEmail,
  validateIndianPhone,
  validatePasswordStrength,
  validatePickupLocationSelection,
  validatePreTripInspectionInput,
} from './validation.ts';
import type { Booking, PickupRecord, ReturnRecord } from './types.ts';

test('validateEmail accepts standard emails and rejects malformed ones', () => {
  assert.equal(validateEmail('aarav.sharma@example.in').valid, true);
  assert.equal(validateEmail('').valid, false);
  assert.equal(validateEmail('not-an-email').valid, false);
  assert.equal(validateEmail('user@domain').valid, false);
});

test('validateIndianPhone accepts valid Indian mobile numbers and normalizes them', () => {
  assert.equal(validateIndianPhone('9876543210').valid, true);
  assert.equal(validateIndianPhone('+91 98765-43210').valid, true);
  assert.equal(normalizeIndianPhone('9876543210'), '+919876543210');
  assert.equal(validateIndianPhone('5123456789').valid, false);
  assert.equal(validateIndianPhone('98765').valid, false);
});

test('validatePasswordStrength enforces strong password policy', () => {
  assert.equal(validatePasswordStrength('Drive@2026').valid, true);
  assert.equal(validatePasswordStrength('short1!').valid, false);
  assert.equal(validatePasswordStrength('lowercase1!').valid, false);
  assert.equal(validatePasswordStrength('NoNumber!').valid, false);
  assert.equal(validatePasswordStrength('NoSpecial1').valid, false);
});

test('validateBookingDates rejects past or inverted ranges and computes rental days', () => {
  const now = Date.parse('2026-11-20T10:00:00.000Z');
  const past = validateBookingDates('2026-11-19T10:00:00.000Z', '2026-11-21T10:00:00.000Z', now);
  assert.equal(past.valid, false);

  const inverted = validateBookingDates('2026-11-22T10:00:00.000Z', '2026-11-21T10:00:00.000Z', now);
  assert.equal(inverted.valid, false);

  const threeDays = validateBookingDates('2026-11-21T10:00:00.000Z', '2026-11-24T10:00:00.000Z', now);
  assert.equal(threeDays.valid, true);
  assert.equal(threeDays.rentalDays, 3);
});

test('calculateRentalBreakdown applies FairFare discounts, optional add-ons, and late-rate estimates', () => {
  const threeDay = calculateRentalBreakdown({
    pricePerDay: 2000,
    securityDeposit: 5000,
    rentalDays: 3,
    optionalAddonIds: ['addon-child-seat', 'addon-extra-driver'],
  });
  assert.equal(threeDay.baseRentalAmount, 6000);
  assert.equal(threeDay.discountAmount, 300); // 5% off
  // 150/day * 3 + 350 flat = 800
  assert.equal(threeDay.additionalCharges, 800);
  assert.equal(threeDay.optionalCharges.length, 2);
  assert.equal(threeDay.hourlyLateFeeRate, 300);
  assert.equal(threeDay.totalPayableAtBooking, 11500);

  const sevenDay = calculateRentalBreakdown({
    pricePerDay: 2000,
    securityDeposit: 5000,
    rentalDays: 7,
  });
  assert.equal(sevenDay.baseRentalAmount, 14000);
  assert.equal(sevenDay.discountAmount, 1400); // 10% off
  assert.equal(sevenDay.totalPayableAtBooking, 17600);
});

test('calculateLateFee grants 1 hour grace and charges 15% per extra hour', () => {
  const onTime = calculateLateFee('2026-11-25T10:00:00Z', '2026-11-25T10:45:00Z', 2000);
  assert.equal(onTime.lateHours, 0);
  assert.equal(onTime.lateFeeCharges, 0);

  const threeHoursLate = calculateLateFee('2026-11-25T10:00:00Z', '2026-11-25T13:15:00Z', 2000);
  assert.equal(threeHoursLate.lateHours, 3);
  assert.equal(threeHoursLate.lateFeeCharges, 900);
});

test('computeNextAvailableSlots finds conflict-free windows after blocked bookings', () => {
  const start = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const end = new Date(start.getTime() + 48 * 60 * 60 * 1000);
  const slots = computeNextAvailableSlots(
    [{ pickupAt: start.toISOString(), returnAt: end.toISOString() }],
    24,
    start.toISOString(),
    2,
  );
  assert.equal(slots.length, 2);
  assert.ok(Date.parse(slots[0].pickupAt) >= end.getTime());
});

test('validatePreTripInspectionInput requires linked Approved booking, valid odometer, fuel, condition, and verifications', () => {
  assert.equal(
    validatePreTripInspectionInput({
      bookingId: '',
      bookingStatus: 'Approved',
      odometerStart: 12000,
      fuelLevelStart: 'Full',
      exteriorCondition: 'Good',
      interiorCondition: 'Clean',
      verifiedIdentity: true,
      verifiedLicence: true,
    }).valid,
    false,
  );

  assert.equal(
    validatePreTripInspectionInput({
      bookingId: 'bkg-1',
      bookingStatus: 'Pending',
      odometerStart: 12000,
      fuelLevelStart: 'Full',
      exteriorCondition: 'Good',
      interiorCondition: 'Clean',
      verifiedIdentity: true,
      verifiedLicence: true,
    }).valid,
    false,
  );

  assert.equal(
    validatePreTripInspectionInput({
      bookingId: 'bkg-1',
      bookingStatus: 'Approved',
      odometerStart: -5,
      fuelLevelStart: 'Full',
      exteriorCondition: 'Good',
      interiorCondition: 'Clean',
      verifiedIdentity: true,
      verifiedLicence: true,
    }).valid,
    false,
  );

  assert.equal(
    validatePreTripInspectionInput({
      bookingId: 'bkg-1',
      bookingStatus: 'Approved',
      odometerStart: 14250,
      fuelLevelStart: '75%',
      exteriorCondition: 'Minor Wear',
      interiorCondition: 'Clean',
      verifiedIdentity: true,
      verifiedLicence: true,
    }).valid,
    true,
  );
});

test('validatePickupLocationSelection restricts booking pickup to vehicle supported active locations', () => {
  const emptyCheck = validatePickupLocationSelection('loc-blr-ind', []);
  assert.equal(emptyCheck.valid, false);
  assert.equal(emptyCheck.error, 'No pickup locations available for this vehicle.');

  const inactiveOnly = validatePickupLocationSelection('loc-blr-ind', [
    { id: 'loc-blr-ind', isActive: false },
  ]);
  assert.equal(inactiveOnly.valid, false);
  assert.equal(inactiveOnly.error, 'No pickup locations available for this vehicle.');

  const customTyped = validatePickupLocationSelection('Custom Street Address', [
    { id: 'loc-blr-ind', isActive: true },
    { id: 'loc-hyd-jh', isActive: true },
  ]);
  assert.equal(customTyped.valid, false);

  const unsupportedHub = validatePickupLocationSelection('loc-mum-bkc', [
    { id: 'loc-blr-ind', isActive: true },
  ]);
  assert.equal(unsupportedHub.valid, false);

  const validHub = validatePickupLocationSelection('loc-hyd-jh', [
    { id: 'loc-blr-ind', isActive: true },
    { id: 'loc-hyd-jh', isActive: true },
  ]);
  assert.equal(validHub.valid, true);
  assert.equal(validHub.locationId, 'loc-hyd-jh');
});

test('calculateRentalBreakdown computes inclusive 18% GST split and cancellation summary', () => {
  const b = calculateRentalBreakdown({
    pricePerDay: 2360,
    securityDeposit: 4000,
    rentalDays: 1,
  });
  assert.equal(b.gstRatePct, 18);
  assert.equal(b.taxableRentalAmount, 2000);
  assert.equal(b.includedGstAmount, 360);
  assert.equal(b.taxableRentalAmount + b.includedGstAmount, b.baseRentalAmount - b.discountAmount);
  assert.ok(b.cancellationPolicySummary.toLowerCase().includes('free cancellation'));
});

test('computePassportDiff identifies distance driven, condition deltas, missing accessories, and claims', () => {
  const pickup: PickupRecord = {
    id: 'p1',
    bookingId: 'b1',
    registrationNumber: 'KA03DE4102',
    verifiedIdentity: true,
    verifiedLicence: true,
    odometerStart: 12000,
    fuelLevelStart: 'Full',
    exteriorCondition: 'Good',
    interiorCondition: 'Clean',
    scratchesNotes: null,
    accessories: ['Spare Tyre', 'Jack & Toolkit', 'Active FASTag'],
    photos: [],
    customerConfirmed: true,
    customerConfirmedAt: '2026-11-20T09:00:00Z',
    notes: null,
    confirmedBy: 'adm-1',
    pickedUpAt: '2026-11-20T09:00:00Z',
  };
  const ret: ReturnRecord = {
    id: 'r1',
    bookingId: 'b1',
    registrationNumber: 'KA03DE4102',
    odometerEnd: 12420,
    fuelLevelEnd: '75%',
    exteriorCondition: 'Minor Wear',
    interiorCondition: 'Clean',
    conditionStatus: 'Minor Wear',
    damageClaimStatus: 'Pending Review',
    scratchesNotes: 'Light scuff',
    damageNotes: 'Check rear bumper',
    accessories: ['Spare Tyre', 'Active FASTag'],
    photos: [],
    damageCharges: 1200,
    lateFeeCharges: 0,
    additionalCharges: 0,
    finalSettlementAmount: 13200,
    confirmedBy: 'adm-1',
    returnedAt: '2026-11-22T09:00:00Z',
  };

  const diff = computePassportDiff(pickup, ret)!;
  assert.equal(diff.distanceDrivenKm, 420);
  assert.equal(diff.fuelChanged, true);
  assert.equal(diff.exteriorChanged, true);
  assert.equal(diff.interiorChanged, false);
  assert.deepEqual(diff.missingAccessories, ['Jack & Toolkit']);
  assert.equal(diff.damageClaimStatus, 'Pending Review');
  assert.equal(diff.hasWarnings, true);
});

test('evaluateVehicleComplianceAlerts flags expired and <=30-day renewals while ignoring healthy dates', () => {
  const alerts = evaluateVehicleComplianceAlerts(
    {
      nextServiceDue: '2026-11-25',
      insuranceExpiry: '2027-06-01',
      registrationExpiry: '2026-11-15',
      pollutionCertExpiry: '2026-12-10',
    },
    '2026-11-20',
  );
  assert.equal(alerts.length, 3);
  assert.equal(alerts.find((a) => a.field === 'nextServiceDue')?.severity, 'soon');
  assert.equal(alerts.find((a) => a.field === 'registrationExpiry')?.severity, 'expired');
  assert.equal(alerts.find((a) => a.field === 'insuranceExpiry'), undefined);
});

test('buildRentalAgreementText and buildInspectionReportText include same-hub rule, GST, and diff summary', () => {
  const booking: Booking = {
    id: 'bkg-sample',
    bookingCode: 'DE-2026-TST01',
    customerId: 'cust-1',
    customerName: 'Aarav Sharma',
    vehicleId: 'veh-01',
    vehicleName: 'Volkswagen Polo GT TSI',
    vehicleRegistrationNumber: 'KA03DE4101',
    vehiclePricePerDay: 1850,
    pickupLocationId: 'loc-blr-ind',
    pickupLocationName: 'Bengaluru — Indiranagar Hub',
    pickupAt: '2026-11-21T09:00:00Z',
    returnAt: '2026-11-23T09:00:00Z',
    rentalDays: 2,
    baseAmount: 3700,
    securityDeposit: 3000,
    discountAmount: 0,
    additionalCharges: 0,
    optionalCharges: [],
    totalEstimatedAmount: 6700,
    status: 'Approved',
    notes: null,
    rejectionReason: null,
    createdAt: '2026-11-20T09:00:00Z',
    updatedAt: '2026-11-20T09:00:00Z',
  };
  const agreement = buildRentalAgreementText(booking);
  assert.ok(agreement.includes('Same as Pickup Hub'));
  assert.ok(agreement.includes('Included GST (18%)'));

  const inspection = buildInspectionReportText(booking);
  assert.ok(inspection.includes('DIGITAL PICKUP & RETURN INSPECTION REPORT'));
  assert.ok(inspection.includes('DE-2026-TST01'));
});

test('formatVehicleModelVariant deduplicates overlapping words and formatLuggageLabel capitalizes tiers', () => {
  assert.equal(formatVehicleModelVariant('450X 3.7 kWh', '450X Pro 3.7 kWh'), '450X 3.7 kWh Pro');
  assert.equal(formatVehicleModelVariant('i7 xDrive60', 'xDrive60 M Sport'), 'i7 xDrive60 M Sport');
  assert.equal(formatVehicleModelVariant('Polo GT', 'GT Line DSG'), 'Polo GT Line DSG');
  assert.equal(formatLuggageLabel('light'), 'Light');
  assert.equal(formatLuggageLabel('medium'), 'Medium');
  assert.equal(formatLuggageLabel('heavy'), 'Heavy');
  assert.equal(formatLuggageLabel(null), null);
});
