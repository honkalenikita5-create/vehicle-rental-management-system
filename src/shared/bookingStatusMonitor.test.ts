import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBookingStatusMap,
  detectPendingToConfirmedTransitions,
  isConfirmedBookingStatus,
  isPendingBookingStatus,
  parseStoredStatusMap,
} from './bookingStatusMonitor';

test('isPendingBookingStatus and isConfirmedBookingStatus normalize status casing', () => {
  assert.equal(isPendingBookingStatus('Pending'), true);
  assert.equal(isPendingBookingStatus('pending'), true);
  assert.equal(isPendingBookingStatus('Approved'), false);

  assert.equal(isConfirmedBookingStatus('Approved'), true);
  assert.equal(isConfirmedBookingStatus('Pickup Confirmed'), true);
  assert.equal(isConfirmedBookingStatus('confirmed'), true);
  assert.equal(isConfirmedBookingStatus('Pending'), false);
  assert.equal(isConfirmedBookingStatus('Cancelled'), false);
});

test('detectPendingToConfirmedTransitions returns empty when no baseline map exists', () => {
  const transitions = detectPendingToConfirmedTransitions(null, [
    {
      id: 'b-1',
      bookingCode: 'DE-2026-001',
      vehicleName: 'Mahindra XUV700',
      status: 'Approved',
    },
  ]);
  assert.equal(transitions.length, 0);
});

test('detectPendingToConfirmedTransitions detects Pending -> Approved and Pending -> Pickup Confirmed only', () => {
  const previousMap = buildBookingStatusMap([
    { id: 'b-1', status: 'Pending' },
    { id: 'b-2', status: 'Pending' },
    { id: 'b-3', status: 'Approved' },
    { id: 'b-4', status: 'Pending' },
  ]);

  const transitions = detectPendingToConfirmedTransitions(previousMap, [
    {
      id: 'b-1',
      bookingCode: 'DE-2026-001',
      vehicleName: 'Mahindra XUV700',
      status: 'Approved',
    },
    {
      id: 'b-2',
      bookingCode: 'DE-2026-002',
      vehicleName: 'Tata Nexon EV',
      status: 'Pickup Confirmed',
    },
    {
      id: 'b-3',
      bookingCode: 'DE-2026-003',
      vehicleName: 'Honda City',
      status: 'Pickup Confirmed',
    },
    {
      id: 'b-4',
      bookingCode: 'DE-2026-004',
      vehicleName: 'Kia Seltos',
      status: 'Cancelled',
    },
    {
      id: 'b-5',
      bookingCode: 'DE-2026-005',
      vehicleName: 'Royal Enfield',
      status: 'Approved',
    },
  ]);

  assert.equal(transitions.length, 2);
  assert.equal(transitions[0].bookingId, 'b-1');
  assert.match(transitions[0].message, /DE-2026-001/);
  assert.match(transitions[0].message, /Mahindra XUV700/);
  assert.match(transitions[0].message, /confirmed/i);

  assert.equal(transitions[1].bookingId, 'b-2');
  assert.equal(transitions[1].nextStatus, 'Pickup Confirmed');
});

test('parseStoredStatusMap handles null, malformed JSON, and valid maps safely', () => {
  assert.equal(parseStoredStatusMap(null), null);
  assert.equal(parseStoredStatusMap('{bad-json'), null);
  assert.equal(parseStoredStatusMap('["Pending"]'), null);
  assert.deepEqual(parseStoredStatusMap('{"b-1":"Pending","b-2":"Approved"}'), {
    'b-1': 'Pending',
    'b-2': 'Approved',
  });
});
