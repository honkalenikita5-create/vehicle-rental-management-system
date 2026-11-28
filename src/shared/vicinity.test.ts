import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CITY_COORDINATE_PRESETS,
  computeVehicleLivePosition,
  formatDistanceKm,
  haversineDistanceKm,
  inferHubCoordinates,
  resolveNearbyVehicles,
} from './vicinity.ts';
import type { RentalLocation, Vehicle } from './types.ts';

const MOCK_LOCATIONS: RentalLocation[] = [
  {
    id: 'loc-blr-ind',
    name: 'Bengaluru — Indiranagar Hub',
    city: 'Bengaluru',
    address: '100 Feet Road, Indiranagar',
    hours: '06:00 AM – 11:00 PM',
    phone: '+91 80 4123 7800',
    isActive: true,
    lat: 12.9784,
    lng: 77.6408,
  },
  {
    id: 'loc-mum-bkc',
    name: 'Mumbai — Bandra Kurla Hub',
    city: 'Mumbai',
    address: 'G Block, BKC',
    hours: '06:00 AM – 11:30 PM',
    phone: '+91 22 4890 3210',
    isActive: true,
    lat: 19.0653,
    lng: 72.8685,
  },
  {
    id: 'loc-inactive',
    name: 'Closed Hub',
    city: 'Chennai',
    address: 'Closed Street',
    hours: 'Closed',
    phone: '+91 44 0000 0000',
    isActive: false,
    lat: 13.0418,
    lng: 80.2341,
  },
];

function makeVehicle(overrides: Partial<Vehicle> & { id: string; name: string }): Vehicle {
  return {
    brand: 'PRUVO',
    model: 'Test',
    year: 2025,
    categorySlug: 'cars',
    fuelType: 'Petrol',
    transmission: 'Automatic',
    seatingCapacity: 5,
    pricePerDay: 2000,
    securityDeposit: 3000,
    locationId: 'loc-blr-ind',
    supportedLocationIds: ['loc-blr-ind'],
    status: 'Available',
    registrationNumber: `KA01${overrides.id}`,
    mileageKmplOrRange: '18 km/l',
    description: 'Test vehicle',
    specs: {
      engineOrBattery: '1.5L',
      mileageOrRange: '18 km/l',
      airbags: '4 Airbags',
      bootSpace: '350 L',
      ac: true,
      gps: true,
      abs: true,
    },
    images: [],
    isFeatured: false,
    isDemo: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

test('haversineDistanceKm calculates known distances accurately', () => {
  const blr = CITY_COORDINATE_PRESETS.find((c) => c.key === 'bengaluru')!.coords;
  const mum = CITY_COORDINATE_PRESETS.find((c) => c.key === 'mumbai')!.coords;
  const same = haversineDistanceKm(blr, blr);
  const blrToMum = haversineDistanceKm(blr, mum);

  assert.equal(same, 0);
  assert.ok(blrToMum > 800 && blrToMum < 900, `Expected ~845 km, got ${blrToMum}`);
});

test('formatDistanceKm formats sub-km in meters and larger distances cleanly', () => {
  assert.equal(formatDistanceKm(0.45), '450 m');
  assert.equal(formatDistanceKm(4.26), '4.3 km');
  assert.equal(formatDistanceKm(845.7), '846 km');
});

test('inferHubCoordinates resolves explicit, seeded, and city-based hubs safely', () => {
  assert.deepEqual(inferHubCoordinates('custom', 'Unknown', 15.12, 74.12), { lat: 15.12, lng: 74.12 });
  assert.deepEqual(inferHubCoordinates('loc-pun-kp', 'Pune'), { lat: 18.5362, lng: 73.8939 });
  assert.deepEqual(inferHubCoordinates('loc-new-chn', 'Chennai'), { lat: 13.0418, lng: 80.2341 });
  assert.equal(inferHubCoordinates('loc-unknown', 'Atlantis'), null);
});

test('computeVehicleLivePosition places vehicles within 4 km of hub and updates cleanly with tick', () => {
  const blr = { lat: 12.9784, lng: 77.6408 };
  const p0 = computeVehicleLivePosition('veh-01', blr, 0);
  const p1 = computeVehicleLivePosition('veh-01', blr, 3);
  const d0 = haversineDistanceKm(blr, p0.coords);
  assert.ok(d0 > 0 && d0 <= 4, `Expected live offset within 4km, got ${d0}`);
  assert.notEqual(p0.coords.lat, p1.coords.lat);
});

test('resolveNearbyVehicles filters Available vehicles within radius, picks nearest supported hub, and sorts by distance', () => {
  const vehicles: Vehicle[] = [
    makeVehicle({
      id: 'veh-blr',
      name: 'Bengaluru Car',
      locationId: 'loc-blr-ind',
      supportedLocationIds: ['loc-blr-ind'],
      status: 'Available',
    }),
    makeVehicle({
      id: 'veh-multi',
      name: 'Multi-Hub SUV',
      locationId: 'loc-blr-ind',
      supportedLocationIds: ['loc-blr-ind', 'loc-mum-bkc'],
      status: 'Available',
    }),
    makeVehicle({
      id: 'veh-mum',
      name: 'Mumbai Sedan',
      locationId: 'loc-mum-bkc',
      supportedLocationIds: ['loc-mum-bkc'],
      status: 'Available',
    }),
    makeVehicle({
      id: 'veh-rented',
      name: 'Currently Rented Car',
      locationId: 'loc-blr-ind',
      supportedLocationIds: ['loc-blr-ind'],
      status: 'Rented',
    }),
  ];

  // User in Mumbai BKC within 25 km
  const mumUser = { lat: 19.0653, lng: 72.8685 };
  const within25 = resolveNearbyVehicles({
    vehicles,
    locations: MOCK_LOCATIONS,
    userCoords: mumUser,
    radiusKm: 25,
  });

  assert.equal(within25.totalAvailableFleet, 3);
  assert.equal(within25.nearbyVehicles.length, 2);
  assert.deepEqual(
    new Set(within25.nearbyVehicles.map((i) => i.vehicle.id)),
    new Set(['veh-multi', 'veh-mum']),
  );
  assert.ok(within25.nearbyVehicles[0].distanceKm <= within25.nearbyVehicles[1].distanceKm);
  assert.equal(within25.nearbyVehicles[0].hub.id, 'loc-mum-bkc');
  assert.equal(within25.nearbyVehicles[1].hub.id, 'loc-mum-bkc');

  // With All-India (null radius), Bengaluru vehicle also appears, sorted last
  const allIndia = resolveNearbyVehicles({
    vehicles,
    locations: MOCK_LOCATIONS,
    userCoords: mumUser,
    radiusKm: null,
  });
  assert.equal(allIndia.nearbyVehicles.length, 3);
  assert.equal(allIndia.nearbyVehicles[2].vehicle.id, 'veh-blr');
  assert.ok(allIndia.nearbyVehicles[2].distanceKm > 800);
});
