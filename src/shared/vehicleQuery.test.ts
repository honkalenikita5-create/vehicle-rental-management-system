import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildVehicleSearchParams,
  filterAndSortVehicles,
  parseVehicleSearchParams,
  sortVehiclesList,
  validatePriceBounds,
} from './vehicleQuery.ts';
import type { Vehicle } from './types.ts';

function makeVehicle(overrides: Partial<Vehicle>): Vehicle {
  return {
    id: 'veh-test',
    name: 'Test Vehicle',
    brand: 'PRUVO',
    model: 'Model X',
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
    registrationNumber: 'KA03AB1234',
    mileageKmplOrRange: '18 km/l',
    description: 'Test fleet unit',
    specs: {
      engineOrBattery: '1.5L',
      mileageOrRange: '18 km/l',
      airbags: '6 Airbags',
      bootSpace: '350 L',
      ac: true,
      gps: true,
      abs: true,
    },
    images: [],
    isFeatured: false,
    isDemo: true,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

test('parseVehicleSearchParams and buildVehicleSearchParams round-trip active criteria cleanly', () => {
  const input = new URLSearchParams(
    'category=suvs&state=Karnataka&city=Bengaluru&fuel=Diesel&transmission=Automatic&priceMin=2000&priceMax=5000&sort=price_asc&page=2',
  );
  const parsed = parseVehicleSearchParams(input);
  assert.equal(parsed.category, 'suvs');
  assert.equal(parsed.state, 'Karnataka');
  assert.equal(parsed.city, 'Bengaluru');
  assert.equal(parsed.fuel, 'Diesel');
  assert.equal(parsed.transmission, 'Automatic');
  assert.equal(parsed.priceMin, 2000);
  assert.equal(parsed.priceMax, 5000);
  assert.equal(parsed.sort, 'price_asc');
  assert.equal(parsed.page, 2);

  const built = buildVehicleSearchParams(parsed);
  assert.equal(built.get('category'), 'suvs');
  assert.equal(built.get('state'), 'Karnataka');
  assert.equal(built.get('city'), 'Bengaluru');
  assert.equal(built.get('fuel'), 'Diesel');
  assert.equal(built.get('transmission'), 'Automatic');
  assert.equal(built.get('priceMin'), '2000');
  assert.equal(built.get('priceMax'), '5000');
  assert.equal(built.get('sort'), 'price_asc');
  assert.equal(built.get('page'), '2');

  // Default values omit clutter keys unless requested
  const defaultBuilt = buildVehicleSearchParams({ category: 'all', state: 'all', city: 'all', fuel: 'All', sort: 'featured', page: 1 });
  assert.equal(defaultBuilt.toString(), '');
});

test('validatePriceBounds rejects negative or inverted bounds and accepts valid ranges', () => {
  assert.equal(validatePriceBounds(-100, 2000).valid, false);
  assert.equal(validatePriceBounds(5000, 2000).valid, false);
  assert.equal(validatePriceBounds(1500, 4000).valid, true);
  assert.deepEqual(validatePriceBounds('', '3000'), {
    valid: true,
    min: null,
    max: 3000,
    error: null,
  });
});

test('filterAndSortVehicles dynamically queries by price, fuel, transmission, rating, availability, and sort order', () => {
  const fleet: Vehicle[] = [
    makeVehicle({
      id: 'v1',
      name: 'Polo GT',
      pricePerDay: 1850,
      fuelType: 'Petrol',
      transmission: 'Automatic',
      averageRating: 4.7,
      reviewCount: 3,
      isFeatured: true,
    }),
    makeVehicle({
      id: 'v2',
      name: 'Creta Turbo',
      categorySlug: 'suvs',
      pricePerDay: 2650,
      fuelType: 'Petrol',
      transmission: 'Manual',
      averageRating: 4.2,
      reviewCount: 2,
    }),
    makeVehicle({
      id: 'v3',
      name: 'BYD Seal EV',
      categorySlug: 'electric',
      pricePerDay: 4200,
      fuelType: 'Electric',
      transmission: 'Automatic',
      averageRating: 4.9,
      reviewCount: 5,
    }),
    makeVehicle({
      id: 'v4',
      name: 'Retired Sedan',
      status: 'Inactive',
      pricePerDay: 900,
      fuelType: 'Petrol',
      transmission: 'Automatic',
    }),
    makeVehicle({
      id: 'v5',
      name: 'Workshop SUV',
      status: 'Maintenance',
      pricePerDay: 1100,
      fuelType: 'Petrol',
      transmission: 'Automatic',
    }),
  ];

  // Filter by Petrol + Automatic + Price ceiling (must exclude Inactive & Maintenance)
  const petrolAuto = filterAndSortVehicles(fleet, {
    fuel: 'Petrol',
    transmission: 'Automatic',
    priceMax: 2500,
  });
  assert.equal(petrolAuto.total, 1);
  assert.equal(petrolAuto.vehicles[0].id, 'v1');

  // Sort by price ascending excludes Inactive
  const priceAsc = filterAndSortVehicles(fleet, { sort: 'price_asc' });
  assert.deepEqual(
    priceAsc.vehicles.map((v) => v.id),
    ['v1', 'v2', 'v3'],
  );

  // Sort by price descending
  const priceDesc = filterAndSortVehicles(fleet, { sort: 'price_desc' });
  assert.deepEqual(
    priceDesc.vehicles.map((v) => v.id),
    ['v3', 'v2', 'v1'],
  );

  // Filter by minRating & sort rating_desc
  const topRated = filterAndSortVehicles(fleet, { minRating: 4.5, sort: 'rating_desc' });
  assert.deepEqual(
    topRated.vehicles.map((v) => v.id),
    ['v3', 'v1'],
  );

  // Filter out date-conflicted vehicles when pickupAt/returnAt provided
  const availableOnly = filterAndSortVehicles(
    fleet,
    { pickupAt: '2026-12-01T10:00:00Z', returnAt: '2026-12-02T10:00:00Z', sort: 'price_asc' },
    new Set(['v1']),
  );
  assert.deepEqual(
    availableOnly.vehicles.map((v) => v.id),
    ['v2', 'v3'],
  );
});

test('sortVehiclesList sorts current results dynamically by price, rating, seats, and name without mutating input', () => {
  const input = [
    makeVehicle({ id: 'a', name: 'Creta', pricePerDay: 2650, seatingCapacity: 5, averageRating: 4.3, reviewCount: 2 }),
    makeVehicle({ id: 'b', name: 'Ather', pricePerDay: 650, seatingCapacity: 2, averageRating: 4.9, reviewCount: 1 }),
    makeVehicle({ id: 'c', name: 'XUV700', pricePerDay: 3600, seatingCapacity: 7, averageRating: 4.6, reviewCount: 4, isFeatured: true }),
  ];
  const originalOrder = input.map((v) => v.id);

  assert.deepEqual(sortVehiclesList(input, 'price_asc').map((v) => v.id), ['b', 'a', 'c']);
  assert.deepEqual(sortVehiclesList(input, 'price_desc').map((v) => v.id), ['c', 'a', 'b']);
  assert.deepEqual(sortVehiclesList(input, 'rating_desc').map((v) => v.id), ['b', 'c', 'a']);
  assert.deepEqual(sortVehiclesList(input, 'seats_desc').map((v) => v.id), ['c', 'a', 'b']);
  assert.deepEqual(sortVehiclesList(input, 'name_asc').map((v) => v.id), ['b', 'a', 'c']);
  assert.deepEqual(sortVehiclesList(input, 'featured').map((v) => v.id), ['c', 'b', 'a']);
  assert.deepEqual(input.map((v) => v.id), originalOrder);
});

test('filterAndSortVehicles filters vehicles by state and city via supportedLocations', () => {
  const blrLoc = {
    id: 'loc-blr-ind',
    state: 'Karnataka',
    name: 'Bengaluru — Indiranagar Hub',
    city: 'Bengaluru',
    address: '100 Feet Road, Indiranagar',
    hours: '06:00 AM - 11:00 PM',
    phone: '+91 80 4111 2200',
    isActive: true,
  };
  const mumLoc = {
    id: 'loc-mum-bkc',
    state: 'Maharashtra',
    name: 'Mumbai — BKC Hub',
    city: 'Mumbai',
    address: 'G Block, BKC',
    hours: '06:00 AM - 11:00 PM',
    phone: '+91 22 4111 2200',
    isActive: true,
  };
  const punLoc = {
    id: 'loc-pun-kp',
    state: 'Maharashtra',
    name: 'Pune — Koregaon Park Hub',
    city: 'Pune',
    address: 'Lane 7, Koregaon Park',
    hours: '06:00 AM - 11:00 PM',
    phone: '+91 20 4111 2200',
    isActive: true,
  };

  const fleet: Vehicle[] = [
    makeVehicle({
      id: 'v-blr',
      locationId: 'loc-blr-ind',
      locationCity: 'Bengaluru',
      supportedLocationIds: ['loc-blr-ind'],
      supportedLocations: [blrLoc],
    }),
    makeVehicle({
      id: 'v-mum',
      locationId: 'loc-mum-bkc',
      locationCity: 'Mumbai',
      supportedLocationIds: ['loc-mum-bkc'],
      supportedLocations: [mumLoc],
    }),
    makeVehicle({
      id: 'v-pun',
      locationId: 'loc-pun-kp',
      locationCity: 'Pune',
      supportedLocationIds: ['loc-pun-kp'],
      supportedLocations: [punLoc],
    }),
  ];

  const mhVehicles = filterAndSortVehicles(fleet, { state: 'Maharashtra' });
  assert.deepEqual(mhVehicles.vehicles.map((v) => v.id).sort(), ['v-mum', 'v-pun']);

  const mumVehicles = filterAndSortVehicles(fleet, { state: 'Maharashtra', city: 'Mumbai' });
  assert.deepEqual(mumVehicles.vehicles.map((v) => v.id), ['v-mum']);

  const goaVehicles = filterAndSortVehicles(fleet, { state: 'Goa', city: 'Panaji' });
  assert.equal(goaVehicles.total, 0);
});

test('filterAndSortVehicles and search params support GPS coordinates and radiusKm filtering', () => {
  const input = new URLSearchParams('lat=19.076&lng=72.8777&radiusKm=50');
  const parsed = parseVehicleSearchParams(input);
  assert.equal(parsed.lat, 19.076);
  assert.equal(parsed.lng, 72.8777);
  assert.equal(parsed.radiusKm, 50);

  const built = buildVehicleSearchParams(parsed);
  assert.equal(built.get('lat'), '19.076');
  assert.equal(built.get('lng'), '72.8777');
  assert.equal(built.get('radiusKm'), '50');

  const blrLoc = {
    id: 'loc-blr-ind',
    state: 'Karnataka',
    name: 'Bengaluru — Indiranagar Hub',
    city: 'Bengaluru',
    address: '100 Feet Road, Indiranagar',
    hours: '06:00 AM - 11:00 PM',
    phone: '+91 80 4111 2200',
    lat: 12.9784,
    lng: 77.6408,
    isActive: true,
  };
  const mumLoc = {
    id: 'loc-mum-bkc',
    state: 'Maharashtra',
    name: 'Mumbai — BKC Hub',
    city: 'Mumbai',
    address: 'G Block, BKC',
    hours: '06:00 AM - 11:00 PM',
    phone: '+91 22 4111 2200',
    lat: 19.0653,
    lng: 72.8685,
    isActive: true,
  };

  const fleet: Vehicle[] = [
    makeVehicle({
      id: 'v-blr',
      isFeatured: true,
      supportedLocationIds: ['loc-blr-ind'],
      supportedLocations: [blrLoc],
    }),
    makeVehicle({
      id: 'v-mum',
      isFeatured: false,
      supportedLocationIds: ['loc-mum-bkc'],
      supportedLocations: [mumLoc],
    }),
  ];

  // Near Mumbai (19.076, 72.8777) -> v-mum sorts first even if v-blr is featured
  const sortedNearMumbai = filterAndSortVehicles(fleet, { lat: 19.076, lng: 72.8777 });
  assert.deepEqual(sortedNearMumbai.vehicles.map((v) => v.id), ['v-mum', 'v-blr']);

  // Radius filter excludes Bengaluru
  const within50 = filterAndSortVehicles(fleet, { lat: 19.076, lng: 72.8777, radiusKm: 50 });
  assert.deepEqual(within50.vehicles.map((v) => v.id), ['v-mum']);
});



