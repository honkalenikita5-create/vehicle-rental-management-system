import test from 'node:test';
import assert from 'node:assert/strict';
import { recommendVehicles } from './recommendation.ts';
import type { Vehicle } from './types.ts';

const suvSpecs = {
  engineOrBattery: '2.2L Diesel',
  mileageOrRange: '15 km/l',
  airbags: '7 Airbags',
  bootSpace: '480 L',
  ac: true,
  gps: true,
  abs: true,
};

const evSpecs = {
  engineOrBattery: '82.5 kWh',
  mileageOrRange: '520 km',
  airbags: '8 Airbags',
  bootSpace: '400 L',
  ac: true,
  gps: true,
  abs: true,
};

const bikeSpecs = {
  engineOrBattery: '350cc',
  mileageOrRange: '36 km/l',
  airbags: 'ABS',
  bootSpace: '50 L Pannier',
  ac: false,
  gps: true,
  abs: true,
};

const sampleVehicles: Vehicle[] = [
  {
    id: 'veh-suv',
    name: 'Mahindra XUV700 AX7',
    brand: 'Mahindra',
    model: 'XUV700',
    year: 2025,
    categorySlug: 'suvs',
    categoryName: 'SUVs',
    fuelType: 'Diesel',
    transmission: 'Automatic',
    seatingCapacity: 7,
    pricePerDay: 3600,
    securityDeposit: 5000,
    locationId: 'loc-blr',
    locationName: 'Bengaluru — Indiranagar Hub',
    status: 'Available',
    registrationNumber: 'KA01DE1001',
    mileageKmplOrRange: '15 km/l',
    description: '7-seater highway SUV',
    specs: suvSpecs,
    images: [],
    isFeatured: true,
    isDemo: true,
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 'veh-ev',
    name: 'BYD Seal Executive EV',
    brand: 'BYD',
    model: 'Seal',
    year: 2025,
    categorySlug: 'electric',
    categoryName: 'Electric Vehicles',
    fuelType: 'Electric',
    transmission: 'Automatic',
    seatingCapacity: 5,
    pricePerDay: 4200,
    securityDeposit: 6000,
    locationId: 'loc-blr',
    locationName: 'Bengaluru — Indiranagar Hub',
    status: 'Available',
    registrationNumber: 'KA01DE1002',
    mileageKmplOrRange: '520 km/charge',
    description: 'Long-range electric fastback',
    specs: evSpecs,
    images: [],
    isFeatured: true,
    isDemo: true,
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 'veh-bike',
    name: 'Royal Enfield Meteor 350',
    brand: 'Royal Enfield',
    model: 'Meteor 350',
    year: 2025,
    categorySlug: 'bikes',
    categoryName: 'Bikes',
    fuelType: 'Petrol',
    transmission: 'Manual',
    seatingCapacity: 2,
    pricePerDay: 1100,
    securityDeposit: 2000,
    locationId: 'loc-pun',
    locationName: 'Pune — Koregaon Park Hub',
    status: 'Available',
    registrationNumber: 'MH12DE2001',
    mileageKmplOrRange: '36 km/l',
    description: 'Cruiser motorcycle',
    specs: bikeSpecs,
    images: [],
    isFeatured: false,
    isDemo: true,
    createdAt: '',
    updatedAt: '',
  },
];

test('recommendVehicles ranks exact SmartFit trip purpose, luggage, category, seat, fuel, and budget highest', () => {
  const results = recommendVehicles(
    sampleVehicles,
    {
      tripPurpose: 'Family trip',
      budgetPerDay: 3800,
      categorySlug: 'suvs',
      passengers: 6,
      luggageCapacity: 'Large',
      fuelPreference: 'Diesel',
      transmissionPreference: 'Automatic',
      locationId: 'loc-blr',
    },
    new Set(),
    { rentalDays: 3 },
  );

  assert.equal(results.length, 3);
  assert.equal(results[0].vehicle.id, 'veh-suv');
  assert.equal(results[0].totalScore, 100);
  assert.equal(results[0].matchLabel, 'Excellent Match');
  assert.ok(results[0].summarySentence.includes('Recommended because'));
  assert.equal(results[0].estimatedRentalDays, 3);
  assert.ok(results[0].estimatedTotalCost > results[0].vehicle.pricePerDay);
});

test('recommendVehicles excludes vehicles unavailable for requested dates', () => {
  const unavailable = new Set(['veh-suv']);
  const results = recommendVehicles(
    sampleVehicles,
    {
      tripPurpose: 'Business travel',
      budgetPerDay: 4500,
      categorySlug: 'any',
      passengers: 4,
      luggageCapacity: 'Medium',
      fuelPreference: 'Any',
      transmissionPreference: 'Automatic',
      locationId: 'loc-blr',
    },
    unavailable,
  );

  assert.equal(results[0].vehicle.id, 'veh-ev');
  assert.equal(results[0].isAvailableForDates, true);
  assert.equal(results.some((r) => r.vehicle.id === 'veh-suv'), false);
});

test('recommendVehicles supports EV-only filtering and Group travel trip purpose', () => {
  const evOnly = recommendVehicles(sampleVehicles, {
    tripPurpose: 'Business travel',
    budgetPerDay: 5000,
    categorySlug: 'any',
    passengers: 4,
    fuelPreference: 'Any',
    evPreference: 'only',
    transmissionPreference: 'Any',
    locationId: 'loc-blr',
  });
  assert.equal(evOnly.length, 1);
  assert.equal(evOnly[0].vehicle.id, 'veh-ev');

  const groupResults = recommendVehicles(sampleVehicles, {
    tripPurpose: 'Group travel',
    budgetPerDay: 4000,
    categorySlug: 'any',
    passengers: 7,
    luggageCapacity: 'Large',
    fuelPreference: 'Any',
    transmissionPreference: 'Any',
    locationId: 'loc-blr',
  });
  assert.equal(groupResults[0].vehicle.id, 'veh-suv');
  assert.ok(groupResults[0].breakdown.tripPurposeScore >= 7);
});

test('recommendVehicles strictly excludes vehicles marked Maintenance even when includeUnavailable is true', () => {
  const fleetWithMaint = sampleVehicles.map((v) =>
    v.id === 'veh-suv' ? { ...v, status: 'Maintenance' as const } : v,
  );
  const results = recommendVehicles(
    fleetWithMaint,
    {
      budgetPerDay: 5000,
      categorySlug: 'any',
      passengers: 4,
      fuelPreference: 'Any',
      transmissionPreference: 'Any',
      locationId: 'any',
    },
    new Set(),
    { includeUnavailable: true },
  );
  assert.equal(results.some((r) => r.vehicle.id === 'veh-suv'), false);
});


