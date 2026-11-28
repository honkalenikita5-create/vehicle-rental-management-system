import test from 'node:test';
import assert from 'node:assert/strict';
import type { VehicleCategory } from './types';
import { buildPopularCategorySuggestions } from './searchSuggestions';

const SAMPLE_CATEGORIES: VehicleCategory[] = [
  {
    id: 'cat-1',
    name: 'Cars',
    slug: 'cars',
    description: 'Compact hatchbacks and sedans for city rides',
    sortOrder: 1,
    vehicleCount: 3,
    availableVehicleCount: 3,
    bookingCount: 4,
  },
  {
    id: 'cat-2',
    name: 'SUVs',
    slug: 'suvs',
    description: 'Spacious 5 to 7 seater SUVs for family trips',
    sortOrder: 2,
    vehicleCount: 4,
    availableVehicleCount: 4,
    bookingCount: 9,
  },
  {
    id: 'cat-3',
    name: 'Electric Vehicles',
    slug: 'electric',
    description: 'Zero emission EVs for clean urban mobility',
    sortOrder: 3,
    vehicleCount: 3,
    availableVehicleCount: 2,
    bookingCount: 6,
  },
  {
    id: 'cat-4',
    name: 'Luxury Vehicles',
    slug: 'luxury',
    description: 'Executive sedans and premium cars',
    sortOrder: 4,
    vehicleCount: 2,
    availableVehicleCount: 2,
    bookingCount: 2,
  },
  {
    id: 'cat-5',
    name: 'Bikes',
    slug: 'bikes',
    description: 'Cruisers and commuter motorcycles',
    sortOrder: 5,
    vehicleCount: 2,
    availableVehicleCount: 2,
    bookingCount: 1,
  },
  {
    id: 'cat-6',
    name: 'Scooters',
    slug: 'scooters',
    description: 'Easy-to-ride urban scooters',
    sortOrder: 6,
    vehicleCount: 2,
    availableVehicleCount: 2,
    bookingCount: 5,
  },
];

test('buildPopularCategorySuggestions ranks by popularity when query is empty', () => {
  const result = buildPopularCategorySuggestions({
    categories: SAMPLE_CATEGORIES,
    query: '',
    limit: 4,
  });

  assert.equal(result.length, 4);
  assert.deepEqual(
    result.map((r) => r.category.slug),
    ['suvs', 'electric', 'scooters', 'cars'],
  );
  assert.equal(result.every((r) => !r.isDirectMatch), true);
  assert.equal(result[0].isPopular, true);
});

test('buildPopularCategorySuggestions prioritizes direct and synonym category matches while typing', () => {
  const evResult = buildPopularCategorySuggestions({
    categories: SAMPLE_CATEGORIES,
    query: 'ev',
    limit: 5,
  });
  assert.equal(evResult[0].category.slug, 'electric');
  assert.equal(evResult[0].isDirectMatch, true);

  const suvResult = buildPopularCategorySuggestions({
    categories: SAMPLE_CATEGORIES,
    query: 'suv',
    limit: 5,
  });
  assert.equal(suvResult[0].category.slug, 'suvs');
  assert.equal(suvResult[0].isDirectMatch, true);
});

test('buildPopularCategorySuggestions boosts categories with matched vehicles and still surfaces popular categories', () => {
  const brandQueryResult = buildPopularCategorySuggestions({
    categories: SAMPLE_CATEGORIES,
    query: 'mahindra',
    limit: 4,
    matchedCountsBySlug: { suvs: 2 },
  });

  assert.equal(brandQueryResult.length, 4);
  assert.equal(brandQueryResult[0].category.slug, 'suvs');
  assert.equal(brandQueryResult[0].matchedVehicleCount, 2);
  assert.equal(brandQueryResult[0].isDirectMatch, true);
  // Remaining slots stay populated with popular vehicle categories
  assert.equal(brandQueryResult.slice(1).some((r) => r.isPopular), true);
});
