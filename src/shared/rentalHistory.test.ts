import test from 'node:test';
import assert from 'node:assert/strict';
import type { Booking } from './types';
import {
  computeRentalHistorySummary,
  filterAndSortRentalHistory,
  getBookingReceiptPath,
  isPastBooking,
  resolveBookingTotalCost,
} from './rentalHistory';

function makeBooking(overrides: Partial<Booking>): Booking {
  return {
    id: 'bkg-1',
    bookingCode: 'DE-2026-AAA111',
    customerId: 'cust-1',
    vehicleId: 'veh-1',
    vehicleName: 'Mahindra XUV700',
    vehicleBrand: 'Mahindra',
    vehicleModel: 'XUV700',
    vehicleRegistrationNumber: 'KA-01-AB-1234',
    vehicleFuelType: 'Diesel',
    vehicleTransmission: 'Automatic',
    vehicleSeatingCapacity: 7,
    pickupLocationId: 'loc-blr',
    pickupLocationName: 'Indiranagar Hub',
    pickupLocationCity: 'Bengaluru',
    pickupAt: '2026-10-01T09:00:00.000Z',
    returnAt: '2026-10-04T09:00:00.000Z',
    rentalDays: 3,
    baseAmount: 11400,
    securityDeposit: 5000,
    discountAmount: 0,
    additionalCharges: 0,
    optionalCharges: [],
    totalEstimatedAmount: 16400,
    status: 'Completed',
    notes: null,
    rejectionReason: null,
    createdAt: '2026-09-28T10:00:00.000Z',
    updatedAt: '2026-10-04T09:30:00.000Z',
    payment: {
      id: 'pay-1',
      transactionRef: 'SIM-UPI-112233',
      bookingId: 'bkg-1',
      customerId: 'cust-1',
      paymentMethod: 'UPI_SIM',
      baseRentalAmount: 11400,
      securityDeposit: 5000,
      additionalCharges: 0,
      lateReturnCharges: 0,
      damageCharges: 0,
      discountAmount: 0,
      finalAmount: 16400,
      status: 'Completed',
      simulationNote: 'Verified',
      paidAt: '2026-09-28T10:05:00.000Z',
      createdAt: '2026-09-28T10:00:00.000Z',
      updatedAt: '2026-09-28T10:05:00.000Z',
    },
    ...overrides,
  };
}

test('isPastBooking identifies Completed, Returned, Cancelled, Rejected only', () => {
  assert.equal(isPastBooking({ status: 'Completed' }), true);
  assert.equal(isPastBooking({ status: 'Returned' }), true);
  assert.equal(isPastBooking({ status: 'Cancelled' }), true);
  assert.equal(isPastBooking({ status: 'Rejected' }), true);
  assert.equal(isPastBooking({ status: 'Pending' }), false);
  assert.equal(isPastBooking({ status: 'Approved' }), false);
  assert.equal(isPastBooking({ status: 'Pickup Confirmed' }), false);
  assert.equal(isPastBooking({ status: 'Active' }), false);
});

test('resolveBookingTotalCost prefers payment finalAmount then returnRecord settlement then estimate', () => {
  const withPayment = makeBooking({
    totalEstimatedAmount: 10000,
    payment: {
      ...makeBooking({}).payment!,
      finalAmount: 11200,
    },
  });
  assert.equal(resolveBookingTotalCost(withPayment), 11200);

  const withoutPaymentWithReturn = makeBooking({
    payment: null,
    totalEstimatedAmount: 10000,
    returnRecord: {
      id: 'ret-1',
      bookingId: 'bkg-1',
      registrationNumber: 'KA-01-AB-1234',
      odometerEnd: 24500,
      fuelLevelEnd: 'Full',
      exteriorCondition: 'Good',
      interiorCondition: 'Clean',
      conditionStatus: 'Good',
      scratchesNotes: null,
      damageNotes: null,
      photos: [],
      damageCharges: 0,
      lateFeeCharges: 500,
      additionalCharges: 0,
      finalSettlementAmount: 10500,
      confirmedBy: 'adm-1',
      returnedAt: '2026-10-04T12:00:00.000Z',
    },
  });
  assert.equal(resolveBookingTotalCost(withoutPaymentWithReturn), 10500);

  const fallbackEstimate = makeBooking({ payment: null, returnRecord: null, totalEstimatedAmount: 9500 });
  assert.equal(resolveBookingTotalCost(fallbackEstimate), 9500);
});

test('computeRentalHistorySummary excludes active/upcoming and sums completed days and spend', () => {
  const bookings: Booking[] = [
    makeBooking({ id: 'b-active', status: 'Active', rentalDays: 5 }),
    makeBooking({ id: 'b-pending', status: 'Pending', rentalDays: 2 }),
    makeBooking({
      id: 'b-comp-1',
      status: 'Completed',
      rentalDays: 3,
      payment: { ...makeBooking({}).payment!, id: 'p-1', finalAmount: 16400, status: 'Completed' },
    }),
    makeBooking({
      id: 'b-ret-1',
      status: 'Returned',
      rentalDays: 2,
      payment: { ...makeBooking({}).payment!, id: 'p-2', finalAmount: 8200, status: 'Completed' },
    }),
    makeBooking({
      id: 'b-canc-1',
      status: 'Cancelled',
      rentalDays: 4,
      payment: { ...makeBooking({}).payment!, id: 'p-3', finalAmount: 14000, status: 'Refunded' },
    }),
    makeBooking({
      id: 'b-rej-1',
      status: 'Rejected',
      rentalDays: 1,
      payment: null,
    }),
  ];

  const summary = computeRentalHistorySummary(bookings);
  assert.equal(summary.totalPastCount, 4);
  assert.equal(summary.completedCount, 1);
  assert.equal(summary.returnedCount, 1);
  assert.equal(summary.cancelledOrRejectedCount, 2);
  assert.equal(summary.totalDaysDriven, 5);
  assert.equal(summary.totalSpent, 24600);
  assert.equal(summary.receiptsAvailableCount, 3);
});

test('filterAndSortRentalHistory filters by status tab, search query, and sorts cleanly', () => {
  const bookings: Booking[] = [
    makeBooking({
      id: 'b1',
      bookingCode: 'DE-2026-001',
      vehicleName: 'Tata Nexon EV',
      vehicleRegistrationNumber: 'MH-02-EV-7788',
      pickupLocationCity: 'Mumbai',
      returnAt: '2026-09-10T10:00:00.000Z',
      status: 'Completed',
      payment: { ...makeBooking({}).payment!, id: 'p1', finalAmount: 7800 },
    }),
    makeBooking({
      id: 'b2',
      bookingCode: 'DE-2026-002',
      vehicleName: 'Mahindra XUV700',
      vehicleRegistrationNumber: 'KA-01-XY-9900',
      pickupLocationCity: 'Bengaluru',
      returnAt: '2026-10-15T10:00:00.000Z',
      status: 'Completed',
      payment: { ...makeBooking({}).payment!, id: 'p2', finalAmount: 18900 },
    }),
    makeBooking({
      id: 'b3',
      bookingCode: 'DE-2026-003',
      vehicleName: 'Royal Enfield Classic 350',
      vehicleRegistrationNumber: 'MH-12-RE-3500',
      pickupLocationCity: 'Pune',
      returnAt: '2026-10-20T10:00:00.000Z',
      status: 'Cancelled',
      payment: { ...makeBooking({}).payment!, id: 'p3', finalAmount: 3600 },
    }),
    makeBooking({
      id: 'b4',
      bookingCode: 'DE-2026-004',
      vehicleName: 'Hyundai Creta',
      status: 'Active',
    }),
  ];

  const allNewest = filterAndSortRentalHistory(bookings, {
    filter: 'ALL_PAST',
    query: '',
    sort: 'NEWEST',
  });
  assert.deepEqual(
    allNewest.map((b) => b.id),
    ['b3', 'b2', 'b1'],
  );

  const completedCostDesc = filterAndSortRentalHistory(bookings, {
    filter: 'COMPLETED',
    query: '',
    sort: 'COST_DESC',
  });
  assert.deepEqual(
    completedCostDesc.map((b) => b.id),
    ['b2', 'b1'],
  );

  const searchReg = filterAndSortRentalHistory(bookings, {
    filter: 'ALL_PAST',
    query: 'MH-02-EV',
    sort: 'NEWEST',
  });
  assert.deepEqual(
    searchReg.map((b) => b.id),
    ['b1'],
  );

  const cancelledOnly = filterAndSortRentalHistory(bookings, {
    filter: 'CANCELLED_REJECTED',
    query: '',
    sort: 'OLDEST',
  });
  assert.deepEqual(
    cancelledOnly.map((b) => b.id),
    ['b3'],
  );
});

test('filterAndSortRentalHistory supports Pending, Confirmed, Completed, Cancelled, and All dropdown filters', () => {
  const bookings: Booking[] = [
    makeBooking({
      id: 'b-pending',
      bookingCode: 'DE-2026-P01',
      vehicleName: 'Hyundai i20',
      returnAt: '2026-11-01T10:00:00.000Z',
      status: 'Pending',
    }),
    makeBooking({
      id: 'b-approved',
      bookingCode: 'DE-2026-A01',
      vehicleName: 'Tata Harrier',
      returnAt: '2026-11-02T10:00:00.000Z',
      status: 'Approved',
    }),
    makeBooking({
      id: 'b-pickup-confirmed',
      bookingCode: 'DE-2026-C01',
      vehicleName: 'Maruti Swift',
      returnAt: '2026-11-03T10:00:00.000Z',
      status: 'Pickup Confirmed',
    }),
    makeBooking({
      id: 'b-completed',
      bookingCode: 'DE-2026-D01',
      vehicleName: 'Mahindra XUV700',
      returnAt: '2026-11-04T10:00:00.000Z',
      status: 'Completed',
    }),
    makeBooking({
      id: 'b-cancelled',
      bookingCode: 'DE-2026-X01',
      vehicleName: 'Kia Seltos',
      returnAt: '2026-11-05T10:00:00.000Z',
      status: 'Cancelled',
    }),
    makeBooking({
      id: 'b-rejected',
      bookingCode: 'DE-2026-R01',
      vehicleName: 'Honda City',
      returnAt: '2026-11-06T10:00:00.000Z',
      status: 'Rejected',
    }),
  ];

  assert.deepEqual(
    filterAndSortRentalHistory(bookings, { filter: 'ALL', query: '', sort: 'NEWEST' }).map((b) => b.id),
    ['b-rejected', 'b-cancelled', 'b-completed', 'b-pickup-confirmed', 'b-approved', 'b-pending'],
  );

  assert.deepEqual(
    filterAndSortRentalHistory(bookings, { filter: 'PENDING', query: '', sort: 'NEWEST' }).map((b) => b.id),
    ['b-pending'],
  );

  assert.deepEqual(
    filterAndSortRentalHistory(bookings, { filter: 'CONFIRMED', query: '', sort: 'NEWEST' }).map((b) => b.id),
    ['b-pickup-confirmed', 'b-approved'],
  );

  assert.deepEqual(
    filterAndSortRentalHistory(bookings, { filter: 'COMPLETED', query: '', sort: 'NEWEST' }).map((b) => b.id),
    ['b-completed'],
  );

  assert.deepEqual(
    filterAndSortRentalHistory(bookings, { filter: 'CANCELLED', query: '', sort: 'NEWEST' }).map((b) => b.id),
    ['b-cancelled'],
  );

  assert.deepEqual(
    filterAndSortRentalHistory(bookings, { filter: 'CONFIRMED', query: 'Harrier', sort: 'NEWEST' }).map((b) => b.id),
    ['b-approved'],
  );
});

test('getBookingReceiptPath resolves payment receipt route or booking receipt fallback for Completed bookings', () => {
  const completedWithPayment = makeBooking({ id: 'bkg-10', status: 'Completed' });
  assert.equal(getBookingReceiptPath(completedWithPayment), '/receipt/pay-1');

  const completedWithoutPayment = makeBooking({ id: 'bkg-11', status: 'Completed', payment: null });
  assert.equal(getBookingReceiptPath(completedWithoutPayment), '/receipt/booking/bkg-11');

  const pendingWithoutPayment = makeBooking({ id: 'bkg-12', status: 'Pending', payment: null });
  assert.equal(getBookingReceiptPath(pendingWithoutPayment), null);
});

