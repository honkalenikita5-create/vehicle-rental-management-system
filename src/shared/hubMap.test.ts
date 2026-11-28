import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGeneratedHubCode,
  filterHubsByCriteria,
  filterMappableHubs,
  hasValidCoordinates,
  isValidIndianPinCode,
  parseHubCategories,
  rankHubsByDistance,
  summarizeStateCoverage,
} from './hubMap.ts';
import type { IndianStateSummary, RentalLocation } from './types.ts';

const SAMPLE_HUBS: RentalLocation[] = [
  {
    id: 'loc-blr',
    hubCode: 'PRV-BLR-01',
    state: 'Karnataka',
    name: 'Bengaluru — Indiranagar Hub',
    city: 'Bengaluru',
    district: 'Bengaluru Urban',
    address: '100 Feet Road, Indiranagar',
    pinCode: '560038',
    hours: '06:00 AM – 11:00 PM',
    phone: '+91 80 4123 7800',
    availableVehicleCategories: ['cars', 'suvs', 'electric'],
    isActive: true,
    isDemo: true,
    lat: 12.9784,
    lng: 77.6408,
  },
  {
    id: 'loc-jbp',
    hubCode: 'PRV-JBP-01',
    state: 'Madhya Pradesh',
    name: 'Jabalpur — Civil Lines Hub',
    city: 'Jabalpur',
    district: 'Jabalpur',
    address: 'South Civil Lines, Jabalpur',
    pinCode: '482001',
    hours: '07:00 AM – 10:00 PM',
    phone: '+91 761 240 1100',
    availableVehicleCategories: ['cars', 'suvs'],
    isActive: true,
    isDemo: true,
    lat: 23.1686,
    lng: 79.9339,
  },
  {
    id: 'loc-no-coords',
    hubCode: 'PRV-DEL-02',
    state: 'Delhi',
    name: 'New Delhi — Unplotted Hub',
    city: 'New Delhi',
    district: 'New Delhi',
    address: 'Karol Bagh, New Delhi',
    pinCode: '110005',
    hours: '07:00 AM – 10:00 PM',
    phone: '+91 11 4000 0000',
    availableVehicleCategories: ['cars'],
    isActive: true,
    isDemo: false,
    lat: null,
    lng: null,
  },
  {
    id: 'loc-inactive',
    hubCode: 'PRV-PUN-OFF',
    state: 'Maharashtra',
    name: 'Pune — Maintenance Yard',
    city: 'Pune',
    district: 'Pune',
    address: 'Hinjewadi Phase 2',
    pinCode: '411057',
    hours: '08:00 AM – 08:00 PM',
    phone: '+91 20 4000 0000',
    availableVehicleCategories: ['vans'],
    isActive: false,
    lat: 18.5913,
    lng: 73.7389,
  },
];

test('hasValidCoordinates and filterMappableHubs exclude hubs missing stored DB coordinates', () => {
  assert.equal(hasValidCoordinates(SAMPLE_HUBS[0]), true);
  assert.equal(hasValidCoordinates(SAMPLE_HUBS[2]), false);
  assert.equal(hasValidCoordinates({ lat: 95, lng: 77 }), false);

  const mappable = filterMappableHubs(SAMPLE_HUBS);
  assert.deepEqual(
    mappable.map((h) => h.id),
    ['loc-blr', 'loc-jbp', 'loc-inactive'],
  );
});

test('filterHubsByCriteria filters by state, city, keyword/hubCode/PIN, category, and active status', () => {
  const active = filterHubsByCriteria(SAMPLE_HUBS, {});
  assert.equal(active.length, 3);

  const byPin = filterHubsByCriteria(SAMPLE_HUBS, { keyword: '482001' });
  assert.deepEqual(byPin.map((h) => h.id), ['loc-jbp']);

  const byCode = filterHubsByCriteria(SAMPLE_HUBS, { keyword: 'PRV-BLR-01' });
  assert.deepEqual(byCode.map((h) => h.id), ['loc-blr']);

  const byCategory = filterHubsByCriteria(SAMPLE_HUBS, { category: 'electric' });
  assert.deepEqual(byCategory.map((h) => h.id), ['loc-blr']);

  const adminAll = filterHubsByCriteria(SAMPLE_HUBS, { includeInactive: true, state: 'Maharashtra' });
  assert.deepEqual(adminAll.map((h) => h.id), ['loc-inactive']);
});

test('rankHubsByDistance orders active hubs with valid DB coordinates nearest first', () => {
  const ranked = rankHubsByDistance(SAMPLE_HUBS, { lat: 23.1815, lng: 79.9864 });
  assert.deepEqual(ranked.map((h) => h.id), ['loc-jbp', 'loc-blr']);
  assert.ok((ranked[0].distanceKm ?? 999) < 10);

  const within50 = rankHubsByDistance(SAMPLE_HUBS, { lat: 23.1815, lng: 79.9864 }, 50);
  assert.deepEqual(within50.map((h) => h.id), ['loc-jbp']);
});

test('hub helpers normalize categories, generate hub codes, validate PIN codes, and summarize coverage', () => {
  assert.deepEqual(parseHubCategories('Cars, SUVs, electric, cars '), ['cars', 'suvs', 'electric']);
  assert.equal(buildGeneratedHubCode('Jabalpur', 'loc-mp-jbp1'), 'PRV-JAB-MPJBP1');
  assert.equal(isValidIndianPinCode('482001'), true);
  assert.equal(isValidIndianPinCode('082001'), false);
  assert.equal(isValidIndianPinCode('48201'), false);

  const states: IndianStateSummary[] = [
    { code: 'KA', name: 'Karnataka', unionTerritory: false, activeBranchCount: 1, availableVehicleCount: 3, hasActiveBranches: true },
    { code: 'GA', name: 'Goa', unionTerritory: false, activeBranchCount: 0, availableVehicleCount: 0, hasActiveBranches: false },
  ];
  assert.deepEqual(summarizeStateCoverage(states), {
    totalStatesAndUTs: 2,
    statesWithActiveHubs: 1,
    totalActiveHubs: 1,
    totalReadyVehicles: 3,
  });
});
