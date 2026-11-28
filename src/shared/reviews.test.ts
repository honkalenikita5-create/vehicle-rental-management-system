import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeVehicleReviews, validateReviewInput } from './reviews.ts';

test('validateReviewInput validates star ratings, optional headline, and comment bounds', () => {
  assert.equal(validateReviewInput({ rating: 0, comment: 'Great ride overall.' }).valid, false);
  assert.equal(validateReviewInput({ rating: 6, comment: 'Great ride overall.' }).valid, false);
  assert.equal(validateReviewInput({ rating: 4.5, comment: 'Great ride overall.' }).valid, false);
  assert.equal(validateReviewInput({ rating: 5, comment: 'Too short' }).valid, false);
  assert.equal(
    validateReviewInput({
      rating: 5,
      title: 'x'.repeat(101),
      comment: 'Super smooth drive and spotless pickup.',
    }).valid,
    false,
  );

  const valid = validateReviewInput({
    rating: 5,
    title: '  Smooth weekend drive  ',
    comment: '  Pickup was punctual and the car felt brand new on the highway.  ',
  });
  assert.equal(valid.valid, true);
  if (valid.valid) {
    assert.equal(valid.rating, 5);
    assert.equal(valid.title, 'Smooth weekend drive');
    assert.equal(valid.comment, 'Pickup was punctual and the car felt brand new on the highway.');
  }

  const noTitle = validateReviewInput({
    rating: 4,
    title: '   ',
    comment: 'Reliable engine and clean cabin.',
  });
  assert.equal(noTitle.valid, true);
  if (noTitle.valid) {
    assert.equal(noTitle.title, null);
  }
});

test('summarizeVehicleReviews computes average rating, total count, and 1-5 distribution', () => {
  const empty = summarizeVehicleReviews([]);
  assert.equal(empty.averageRating, 0);
  assert.equal(empty.totalReviews, 0);
  assert.deepEqual(empty.ratingCounts, { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 });

  const summary = summarizeVehicleReviews([
    { rating: 5 },
    { rating: 5 },
    { rating: 4 },
    { rating: 3 },
  ]);
  assert.equal(summary.totalReviews, 4);
  assert.equal(summary.averageRating, 4.3);
  assert.deepEqual(summary.ratingCounts, { 1: 0, 2: 0, 3: 1, 4: 1, 5: 2 });
});
