import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NO_ACTIVE_HUBS_CITY_MESSAGE,
  buildVehicleBrowseQueryParams,
  describeCityHubAvailability,
  formatHubSubtitle,
  formatHubTriggerLabel,
} from './locationSelection.ts';
import type { IndianCitySummary, RentalLocation } from './types.ts';

const SAMPLE_LOCATIONS: RentalLocation[] = [
  {
    id: 'loc-blr-ind',
    state: 'Karnataka',
    name: 'Bengaluru — Indiranagar Hub',
    city: 'Bengaluru',
    address: '100 Feet Road, HAL 2nd Stage, Indiranagar, Bengaluru 560038',
    pinCode: '560038',
    hours: '06:00 AM – 11:00 PM Daily',
    phone: '+91 80 4123 9001',
    isActive: true,
  },
  {
    id: 'loc-che-tnagar',
    state: 'Tamil Nadu',
    name: 'Chennai — T. Nagar Hub',
    city: 'Chennai',
    address: '24 North Usman Road, T. Nagar, Chennai',
    pinCode: '600017',
    hours: '06:00 AM – 11:00 PM Daily',
    phone: '+91 44 4812 5500',
    isActive: true,
  },
];

test('formatHubTriggerLabel formats hub, city, state, and default reset labels accurately', () => {
  assert.equal(
    formatHubTriggerLabel({ locationId: 'all', state: 'all', city: 'all' }, SAMPLE_LOCATIONS),
    'All Pickup Hubs',
  );
  assert.equal(
    formatHubTriggerLabel({ locationId: 'any', state: 'all', city: 'all' }, SAMPLE_LOCATIONS, 'any', 'Any City Hub'),
    'Any City Hub',
  );
  assert.equal(
    formatHubTriggerLabel({ locationId: 'loc-che-tnagar', state: 'Tamil Nadu', city: 'Chennai' }, SAMPLE_LOCATIONS),
    'Chennai · Chennai — T. Nagar Hub',
  );
  assert.equal(
    formatHubTriggerLabel({ locationId: 'all', state: 'Karnataka', city: 'Bengaluru' }, SAMPLE_LOCATIONS),
    'Bengaluru, Karnataka · All Hubs',
  );
  assert.equal(
    formatHubTriggerLabel({ locationId: 'all', state: 'Rajasthan', city: 'all' }, SAMPLE_LOCATIONS),
    'Rajasthan · All Hubs',
  );
});

test('formatHubSubtitle appends PIN code only when not already included in address', () => {
  assert.equal(
    formatHubSubtitle(SAMPLE_LOCATIONS[0]),
    '100 Feet Road, HAL 2nd Stage, Indiranagar, Bengaluru 560038',
  );
  assert.equal(
    formatHubSubtitle(SAMPLE_LOCATIONS[1]),
    '24 North Usman Road, T. Nagar, Chennai · PIN 600017',
  );
});

test('buildVehicleBrowseQueryParams preserves state, city, locationId, category, and dates cleanly', () => {
  const params = buildVehicleBrowseQueryParams({
    state: 'Tamil Nadu',
    city: 'Chennai',
    locationId: 'loc-che-tnagar',
    categorySlug: 'suvs',
    pickupAt: '2026-12-01T09:00:00.000Z',
    returnAt: '2026-12-03T09:00:00.000Z',
  });
  assert.equal(params.get('state'), 'Tamil Nadu');
  assert.equal(params.get('city'), 'Chennai');
  assert.equal(params.get('locationId'), 'loc-che-tnagar');
  assert.equal(params.get('category'), 'suvs');

  const resetParams = buildVehicleBrowseQueryParams({
    state: 'all',
    city: 'all',
    locationId: 'any',
    categorySlug: 'any',
    allLocationValue: 'any',
    allCategoryValue: 'any',
  });
  assert.equal(resetParams.toString(), '');
});

test('describeCityHubAvailability distinguishes supported cities with 0 hubs from active hub cities', () => {
  const jaipur: IndianCitySummary = {
    id: 'city-rj-jaipur',
    state: 'Rajasthan',
    city: 'Jaipur',
    major: true,
    supported: true,
    activeBranchCount: 0,
    hasActiveBranches: false,
    availableVehicleCount: 0,
  };
  const bengaluru: IndianCitySummary = {
    id: 'city-ka-bengaluru',
    state: 'Karnataka',
    city: 'Bengaluru',
    major: true,
    supported: true,
    activeBranchCount: 1,
    hasActiveBranches: true,
    availableVehicleCount: 6,
  };

  assert.deepEqual(describeCityHubAvailability(jaipur), {
    selectable: false,
    statusLabel: 'Supported city · No active pickup hubs available',
    emptyNotice: NO_ACTIVE_HUBS_CITY_MESSAGE,
  });
  assert.deepEqual(describeCityHubAvailability(bengaluru), {
    selectable: true,
    statusLabel: '1 active hub',
    emptyNotice: null,
  });
});
