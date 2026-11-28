import type { VehicleReviewSummary } from './types.ts';

export type ReviewValidationResult =
  | {
      valid: true;
      rating: number;
      title: string | null;
      comment: string;
    }
  | {
      valid: false;
      error: string;
    };

export function validateReviewInput(input: {
  rating?: unknown;
  title?: unknown;
  comment?: unknown;
}): ReviewValidationResult {
  const ratingNum = Number(input.rating);
  if (!Number.isInteger(ratingNum) || ratingNum < 1 || ratingNum > 5) {
    return { valid: false, error: 'Please select a star rating between 1 and 5.' };
  }

  const rawTitle = typeof input.title === 'string' ? input.title.trim() : '';
  if (rawTitle.length > 100) {
    return { valid: false, error: 'Review headline must be 100 characters or fewer.' };
  }

  const rawComment = typeof input.comment === 'string' ? input.comment.trim() : '';
  if (rawComment.length < 10) {
    return { valid: false, error: 'Please write at least 10 characters in your review.' };
  }
  if (rawComment.length > 1000) {
    return { valid: false, error: 'Review comment must be 1000 characters or fewer.' };
  }

  return {
    valid: true,
    rating: ratingNum,
    title: rawTitle.length > 0 ? rawTitle : null,
    comment: rawComment,
  };
}

export function summarizeVehicleReviews(
  reviews: ReadonlyArray<{ rating: number }>,
): VehicleReviewSummary {
  const ratingCounts: Record<1 | 2 | 3 | 4 | 5, number> = {
    1: 0,
    2: 0,
    3: 0,
    4: 0,
    5: 0,
  };

  if (reviews.length === 0) {
    return {
      averageRating: 0,
      totalReviews: 0,
      ratingCounts,
    };
  }

  let sum = 0;
  let validCount = 0;

  for (const r of reviews) {
    const score = Math.round(Number(r.rating));
    if (score >= 1 && score <= 5) {
      const key = score as 1 | 2 | 3 | 4 | 5;
      ratingCounts[key] += 1;
      sum += score;
      validCount += 1;
    }
  }

  if (validCount === 0) {
    return {
      averageRating: 0,
      totalReviews: 0,
      ratingCounts,
    };
  }

  return {
    averageRating: Number((sum / validCount).toFixed(1)),
    totalReviews: validCount,
    ratingCounts,
  };
}
