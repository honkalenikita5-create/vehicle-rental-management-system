import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INDIA_HUB_SELECTOR_CENTER,
  INDIA_HUB_SELECTOR_ZOOM,
  buildHubSelectorMarkers,
  computeHubSelectorViewport,
  describeHubMapEmptyNotice,
} from './hubSelectorMap.ts';
import type { RentalLocation } from './types.ts';

function makeHub(overrides: Partial<RentalLocation>): RentalLocation {
  return {
    id: 'loc-test',
    state: 'Maharashtra',
    name: 'Mumbai — BKC Hub',
    city: 'Mumbai',
    address: 'BKC, Mumbai 400051',
    hours: '06:00 AM – 11:00 PM Daily',
    phone: '+91 22 4000 1000',
    lat: 19.0653,
    lng: 72.8685,
    isActive: true,
    ...overrides,
  };
}

test('buildHubSelectorMarkers excludes hubs without valid coordinates and flags selected hub', () => {
  const hubs: RentalLocation[] = [
    makeHub({ id: 'loc-mum', city: 'Mumbai', lat: 19.0653, lng: 72.8685 }),
    makeHub({ id: 'loc-pun', city: 'Pune', lat: 18.5362, lng: 73.8939 }),
    makeHub({ id: 'loc-no-coords', city: 'Nashik', lat: undefined, lng: undefined }),
  ];

  const markers = buildHubSelectorMarkers(hubs, 'loc-pun');
  assert.equal(markers.length, 2);
  assert.equal(markers[0].hub.id, 'loc-mum');
  assert.equal(markers[0].isSelected, false);
  assert.equal(markers[1].hub.id, 'loc-pun');
  assert.equal(markers[1].isSelected, true);
  assert.ok(markers[1].zIndex > markers[0].zIndex);
});

test('computeHubSelectorViewport returns default, single, and multi-hub bounds appropriately', () => {
  const emptyViewport = computeHubSelectorViewport([]);
  assert.deepEqual(emptyViewport, {
    mode: 'default',
    center: INDIA_HUB_SELECTOR_CENTER,
    zoom: INDIA_HUB_SELECTOR_ZOOM,
  });

  const singleMarker = buildHubSelectorMarkers([
    makeHub({ id: 'loc-jbp', city: 'Jabalpur', state: 'Madhya Pradesh', lat: 23.1686, lng: 79.9339 }),
  ]);
  const singleViewport = computeHubSelectorViewport(singleMarker);
  assert.deepEqual(singleViewport, {
    mode: 'single',
    center: { lat: 23.1686, lng: 79.9339 },
    zoom: 12,
  });

  const multiMarkers = buildHubSelectorMarkers([
    makeHub({ id: 'loc-mum', lat: 19.0653, lng: 72.8685 }),
    makeHub({ id: 'loc-pun', lat: 18.5362, lng: 73.8939 }),
  ]);
  const multiViewport = computeHubSelectorViewport(multiMarkers);
  assert.equal(multiViewport.mode, 'bounds');
  if (multiViewport.mode === 'bounds') {
    assert.equal(multiViewport.bounds.north, 19.0653);
    assert.equal(multiViewport.bounds.south, 18.5362);
    assert.equal(multiViewport.bounds.east, 73.8939);
    assert.equal(multiViewport.bounds.west, 72.8685);
  }

  const selectedFocus = computeHubSelectorViewport(multiMarkers, 'loc-pun');
  assert.deepEqual(selectedFocus, {
    mode: 'single',
    center: { lat: 18.5362, lng: 73.8939 },
    zoom: 12,
  });
});

test('describeHubMapEmptyNotice returns accurate messages for empty city/state/coords states', () => {
  assert.equal(
    describeHubMapEmptyNotice({
      state: 'Maharashtra',
      city: 'Nagpur',
      loading: false,
      mappableCount: 0,
      totalCount: 0,
    }),
    'No active pickup hubs available in Nagpur.',
  );
  assert.equal(
    describeHubMapEmptyNotice({
      state: 'Goa',
      city: 'all',
      loading: false,
      mappableCount: 0,
      totalCount: 0,
    }),
    'No active pickup hubs available in Goa.',
  );
  assert.equal(
    describeHubMapEmptyNotice({
      state: 'Karnataka',
      city: 'Bengaluru',
      loading: false,
      mappableCount: 0,
      totalCount: 1,
    }),
    '1 active hub found, but coordinates are not configured for map display.',
  );
  assert.equal(
    describeHubMapEmptyNotice({
      state: 'Madhya Pradesh',
      city: 'Jabalpur',
      loading: false,
      mappableCount: 1,
      totalCount: 1,
    }),
    null,
  );
});
