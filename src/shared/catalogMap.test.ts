import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAvailableVehicleMarkers, computeMapBoundsLiteral } from './catalogMap.ts';
import type { RentalLocation, Vehicle } from './types.ts';

const LOCATIONS: RentalLocation[] = [
  {
    id: 'loc-blr-ind',
    name: 'PRUVO Bengaluru Hub — Indiranagar',
    city: 'Bengaluru',
    address: '100 Feet Road, Indiranagar, Bengaluru',
    hours: '06:00 AM – 11:00 PM',
    phone: '+91 80 4123 8901',
    isActive: true,
    lat: 12.9784,
    lng: 77.6408,
  },
  {
    id: 'loc-mum-bkc',
    name: 'PRUVO Mumbai Hub — BKC',
    city: 'Mumbai',
    address: 'G Block, Bandra Kurla Complex, Mumbai',
    hours: '06:00 AM – 11:00 PM',
    phone: '+91 22 4123 8902',
    isActive: true,
    lat: 19.0653,
    lng: 72.8685,
  },
];

function makeVehicle(overrides: Partial<Vehicle> & { id: string }): Vehicle {
  return {
    name: 'Test Vehicle',
    brand: 'Brand',
    model: 'Model',
    year: 2025,
    categorySlug: 'cars',
    fuelType: 'Petrol',
    transmission: 'Automatic',
    seatingCapacity: 5,
    pricePerDay: 2500,
    securityDeposit: 5000,
    locationId: 'loc-blr-ind',
    supportedLocationIds: [overrides.locationId ?? 'loc-blr-ind'],
    status: 'Available',
    registrationNumber: 'KA01AB1234',
    mileageKmplOrRange: '18 km/l',
    description: 'Clean test vehicle.',
    specs: {
      engineOrBattery: '1.5L',
      mileageOrRange: '18 km/l',
      airbags: '6',
      bootSpace: '400L',
      ac: true,
      gps: true,
      abs: true,
    },
    images: [],
    isFeatured: true,
    isDemo: true,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

test('buildAvailableVehicleMarkers includes only Available vehicles and excludes Rented/Maintenance/Inactive', () => {
  const vehicles = [
    makeVehicle({ id: 'veh-1', name: 'Honda City', status: 'Available', locationId: 'loc-blr-ind' }),
    makeVehicle({ id: 'veh-2', name: 'Mahindra XUV700', status: 'Rented', locationId: 'loc-blr-ind' }),
    makeVehicle({ id: 'veh-3', name: 'Tata Nexon EV', status: 'Maintenance', locationId: 'loc-mum-bkc' }),
    makeVehicle({ id: 'veh-4', name: 'Swift', status: 'Inactive', locationId: 'loc-mum-bkc' }),
    makeVehicle({ id: 'veh-5', name: 'Toyota Innova', status: 'Available', locationId: 'loc-mum-bkc' }),
  ];

  const markers = buildAvailableVehicleMarkers({ vehicles, locations: LOCATIONS });
  assert.equal(markers.length, 2);
  assert.deepEqual(
    markers.map((m) => m.vehicle.id).sort(),
    ['veh-1', 'veh-5'],
  );
  // Southernmost marker (Bengaluru) gets higher zIndex than Mumbai
  const blrMarker = markers.find((m) => m.vehicle.id === 'veh-1')!;
  const mumMarker = markers.find((m) => m.vehicle.id === 'veh-5')!;
  assert.ok(blrMarker.zIndex > mumMarker.zIndex);
});

test('buildAvailableVehicleMarkers places multi-hub vehicles at the selected hub when filtered', () => {
  const multiHubVehicle = makeVehicle({
    id: 'veh-multi-1',
    name: 'Multi Hub SUV',
    locationId: 'loc-blr-ind',
    supportedLocationIds: ['loc-blr-ind', 'loc-mum-bkc'],
    status: 'Available',
  });

  const markersMumbai = buildAvailableVehicleMarkers({
    vehicles: [multiHubVehicle],
    locations: LOCATIONS,
    selectedLocationId: 'loc-mum-bkc',
  });

  assert.equal(markersMumbai.length, 1);
  assert.equal(markersMumbai[0].hub.id, 'loc-mum-bkc');
  assert.ok(Math.abs(markersMumbai[0].position.lat - 19.0653) < 0.05);
  assert.ok(Math.abs(markersMumbai[0].position.lng - 72.8685) < 0.05);
});

test('computeMapBoundsLiteral returns bounding box across markers or null when empty', () => {
  assert.equal(computeMapBoundsLiteral([]), null);

  const vehicles = [
    makeVehicle({ id: 'veh-a', locationId: 'loc-blr-ind', status: 'Available' }),
    makeVehicle({ id: 'veh-b', locationId: 'loc-mum-bkc', status: 'Available' }),
  ];
  const markers = buildAvailableVehicleMarkers({ vehicles, locations: LOCATIONS });
  const bounds = computeMapBoundsLiteral(markers);
  assert.ok(bounds !== null);
  assert.ok(bounds.north > bounds.south);
  assert.ok(bounds.east > bounds.west);
});
