import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGoogleMapsDirectionsUrl,
  defaultTravelModeForCategory,
  formatRouteDistanceMeters,
  formatRouteDurationMillis,
  isMapsQuotaError,
  isValidGeoPoint,
  normalizeHubTravelMode,
  normalizeMapsRouteError,
  parseRestDurationSeconds,
  resolveHubDestination,
  supportsTrafficAwareRouting,
} from './routeDistance.ts';

test('normalizeHubTravelMode maps valid modes and defaults safely', () => {
  assert.equal(normalizeHubTravelMode('two_wheeler'), 'TWO_WHEELER');
  assert.equal(normalizeHubTravelMode('TRANSIT'), 'TRANSIT');
  assert.equal(normalizeHubTravelMode('walk'), 'WALKING');
  assert.equal(normalizeHubTravelMode('WALKING'), 'WALKING');
  assert.equal(normalizeHubTravelMode('drive'), 'DRIVING');
  assert.equal(normalizeHubTravelMode('invalid'), 'DRIVING');
});

test('defaultTravelModeForCategory prefers TWO_WHEELER for bikes and scooters', () => {
  assert.equal(defaultTravelModeForCategory('bikes'), 'TWO_WHEELER');
  assert.equal(defaultTravelModeForCategory('Scooters'), 'TWO_WHEELER');
  assert.equal(defaultTravelModeForCategory('suvs'), 'DRIVING');
  assert.equal(defaultTravelModeForCategory(undefined), 'DRIVING');
});

test('supportsTrafficAwareRouting returns true only for DRIVING and TWO_WHEELER', () => {
  assert.equal(supportsTrafficAwareRouting('DRIVING'), true);
  assert.equal(supportsTrafficAwareRouting('TWO_WHEELER'), true);
  assert.equal(supportsTrafficAwareRouting('TRANSIT'), false);
  assert.equal(supportsTrafficAwareRouting('WALKING'), false);
});

test('isValidGeoPoint validates ranges and rejects invalid inputs', () => {
  assert.equal(isValidGeoPoint({ lat: 12.9716, lng: 77.5946 }), true);
  assert.equal(isValidGeoPoint({ lat: 95, lng: 77.5 }), false);
  assert.equal(isValidGeoPoint({ lat: 12.9, lng: -181 }), false);
  assert.equal(isValidGeoPoint({ lat: Number.NaN, lng: 77 }), false);
  assert.equal(isValidGeoPoint(null), false);
});

test('resolveHubDestination prefers explicit hub coordinates and falls back cleanly', () => {
  const explicit = resolveHubDestination({
    id: 'loc-custom',
    name: 'PRUVO Hub',
    address: '100 Feet Road',
    city: 'Bengaluru',
    state: 'Karnataka',
    pinCode: '560038',
    lat: 12.9784,
    lng: 77.6408,
  });
  assert.deepEqual(explicit.coords, { lat: 12.9784, lng: 77.6408 });
  assert.equal(explicit.usedInferredCoords, false);
  assert.ok(explicit.addressLabel.includes('Karnataka'));

  const inferred = resolveHubDestination({
    id: 'loc-blr-ind',
    name: 'PRUVO Bengaluru Indiranagar',
    address: '100 Feet Road',
    city: 'Bengaluru',
    state: 'Karnataka',
    pinCode: '560038',
    lat: null,
    lng: null,
  });
  assert.deepEqual(inferred.coords, { lat: 12.9784, lng: 77.6408 });
  assert.equal(inferred.usedInferredCoords, true);
});

test('formatRouteDistanceMeters and formatRouteDurationMillis format accurately', () => {
  assert.equal(formatRouteDistanceMeters(650), '650 m');
  assert.equal(formatRouteDistanceMeters(12430), '12.4 km');
  assert.equal(formatRouteDistanceMeters(145600), '146 km');
  assert.equal(formatRouteDistanceMeters(12430, '12.4 km'), '12.4 km');

  assert.equal(parseRestDurationSeconds('1845s'), 1845);
  assert.equal(parseRestDurationSeconds('bad'), null);

  assert.equal(formatRouteDurationMillis(30000), '< 1 min');
  assert.equal(formatRouteDurationMillis(1800000), '30 mins');
  assert.equal(formatRouteDurationMillis(4500000), '1 hr 15 mins');
  assert.equal(formatRouteDurationMillis(4500000, '1 hour 15 mins'), '1 hour 15 mins');
});

test('isMapsQuotaError and normalizeMapsRouteError detect quota and permission failures', () => {
  assert.equal(isMapsQuotaError(new Error('RESOURCE_EXHAUSTED: quota limit reached')), true);
  assert.equal(isMapsQuotaError({ status: 429 }), true);
  assert.equal(isMapsQuotaError(new Error('ZERO_RESULTS')), false);

  assert.ok(normalizeMapsRouteError({ status: 429 }).toLowerCase().includes('quota'));
  assert.ok(normalizeMapsRouteError(new Error('ZERO_RESULTS')).toLowerCase().includes('no drivable route'));
});

test('buildGoogleMapsDirectionsUrl generates valid Google Maps deep link', () => {
  const url = buildGoogleMapsDirectionsUrl({
    origin: { lat: 12.9716, lng: 77.5946 },
    destination: { lat: 12.9784, lng: 77.6408 },
    travelMode: 'TRANSIT',
  });
  assert.ok(url.startsWith('https://www.google.com/maps/dir/?'));
  const parsed = new URL(url);
  assert.equal(parsed.searchParams.get('api'), '1');
  assert.equal(parsed.searchParams.get('origin'), '12.971600,77.594600');
  assert.equal(parsed.searchParams.get('destination'), '12.978400,77.640800');
  assert.equal(parsed.searchParams.get('travelmode'), 'transit');
});
