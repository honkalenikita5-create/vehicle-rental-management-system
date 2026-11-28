import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveBookingProgress } from './bookingProgress.ts';

test('resolveBookingProgress maps Pending to stage 1 (Pending) at 25%', () => {
  const result = resolveBookingProgress('Pending');
  assert.equal(result.isClosed, false);
  assert.equal(result.currentStageIndex, 0);
  assert.equal(result.currentStageLabel, 'Pending');
  assert.equal(result.progressPercent, 25);
  assert.equal(result.trackFillPercent, 0);
  assert.deepEqual(
    result.stages.map((s) => ({ label: s.label, state: s.state })),
    [
      { label: 'Pending', state: 'current' },
      { label: 'Confirmed', state: 'upcoming' },
      { label: 'Picked Up', state: 'upcoming' },
      { label: 'Completed', state: 'upcoming' },
    ],
  );
});

test('resolveBookingProgress maps Approved to stage 2 (Confirmed) at 50%', () => {
  const result = resolveBookingProgress('Approved');
  assert.equal(result.isClosed, false);
  assert.equal(result.currentStageIndex, 1);
  assert.equal(result.currentStageLabel, 'Confirmed');
  assert.equal(result.progressPercent, 50);
  assert.equal(result.trackFillPercent, 33.33);
  assert.deepEqual(
    result.stages.map((s) => ({ label: s.label, state: s.state })),
    [
      { label: 'Pending', state: 'done' },
      { label: 'Confirmed', state: 'current' },
      { label: 'Picked Up', state: 'upcoming' },
      { label: 'Completed', state: 'upcoming' },
    ],
  );
});

test('resolveBookingProgress maps Pickup Confirmed and Active to stage 3 (Picked Up) at 75%', () => {
  for (const status of ['Pickup Confirmed', 'Active'] as const) {
    const result = resolveBookingProgress(status);
    assert.equal(result.isClosed, false);
    assert.equal(result.currentStageIndex, 2);
    assert.equal(result.currentStageLabel, 'Picked Up');
    assert.equal(result.progressPercent, 75);
    assert.equal(result.trackFillPercent, 66.67);
    assert.deepEqual(
      result.stages.map((s) => ({ label: s.label, state: s.state })),
      [
        { label: 'Pending', state: 'done' },
        { label: 'Confirmed', state: 'done' },
        { label: 'Picked Up', state: 'current' },
        { label: 'Completed', state: 'upcoming' },
      ],
    );
  }
});

test('resolveBookingProgress maps Returned to Picked Up stage awaiting completion', () => {
  const result = resolveBookingProgress('Returned');
  assert.equal(result.isClosed, false);
  assert.equal(result.currentStageIndex, 2);
  assert.equal(result.progressPercent, 85);
  assert.equal(result.trackFillPercent, 83);
  assert.match(result.statusDescription, /returned/i);
});

test('resolveBookingProgress maps Completed to all 4 stages done at 100%', () => {
  const result = resolveBookingProgress('Completed');
  assert.equal(result.isClosed, false);
  assert.equal(result.currentStageIndex, 3);
  assert.equal(result.currentStageLabel, 'Completed');
  assert.equal(result.progressPercent, 100);
  assert.equal(result.trackFillPercent, 100);
  assert.deepEqual(
    result.stages.map((s) => ({ label: s.label, state: s.state })),
    [
      { label: 'Pending', state: 'done' },
      { label: 'Confirmed', state: 'done' },
      { label: 'Picked Up', state: 'done' },
      { label: 'Completed', state: 'done' },
    ],
  );
});

test('resolveBookingProgress handles Cancelled and Rejected as closed states', () => {
  for (const status of ['Cancelled', 'Rejected'] as const) {
    const result = resolveBookingProgress(status);
    assert.equal(result.isClosed, true);
    assert.equal(result.closedStatus, status);
    assert.equal(result.progressPercent, 0);
    assert.equal(result.trackFillPercent, 0);
    assert.ok(result.stages.every((s) => s.state === 'upcoming'));
  }
});
