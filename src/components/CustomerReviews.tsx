import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Pencil, Star, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { validateReviewInput } from '../shared/reviews.ts';
import type {
  VehicleReview,
  VehicleReviewSummary,
  VehicleReviewsResponse,
} from '../shared/types.ts';

interface CustomerReviewsProps {
  vehicleId: string;
  vehicleName: string;
}

type SortOption = 'recent' | 'highest' | 'lowest';

const RATING_LABELS: Record<number, string> = {
  1: '1 / 5 — Poor',
  2: '2 / 5 — Fair',
  3: '3 / 5 — Good',
  4: '4 / 5 — Very Good',
  5: '5 / 5 — Excellent',
};

function formatReviewDate(iso: string): string {
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return iso;
  return new Date(parsed).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function StarDisplay({ rating, size = 'sm' }: { rating: number; size?: 'sm' | 'md' }) {
  const iconClass = size === 'md' ? 'w-4 h-4' : 'w-3.5 h-3.5';
  const rounded = Math.round(rating);
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          aria-hidden="true"
          className={`${iconClass} ${
            star <= rounded ? 'fill-amber-400 text-amber-400' : 'fill-slate-100 text-slate-300'
          }`}
        />
      ))}
    </span>
  );
}

export function CustomerReviews({ vehicleId, vehicleName }: CustomerReviewsProps) {
  const { user } = useAuth();

  const [reviews, setReviews] = useState<VehicleReview[]>([]);
  const [summary, setSummary] = useState<VehicleReviewSummary | null>(null);
  const [sort, setSort] = useState<SortOption>('recent');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [rating, setRating] = useState<number>(0);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [title, setTitle] = useState('');
  const [comment, setComment] = useState('');
  const [editingReviewId, setEditingReviewId] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const fetchReviews = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiFetch<VehicleReviewsResponse>(
        `/api/vehicles/${vehicleId}/reviews?sort=${encodeURIComponent(sort)}`,
      );
      setReviews(res.reviews);
      setSummary(res.summary);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load customer reviews.');
    } finally {
      setLoading(false);
    }
  }, [vehicleId, sort]);

  useEffect(() => {
    void fetchReviews();
  }, [fetchReviews]);

  useEffect(() => {
    setRating(0);
    setHoverRating(0);
    setTitle('');
    setComment('');
    setEditingReviewId(null);
    setFormError(null);
    setFormSuccess(null);
    setConfirmDeleteId(null);
  }, [vehicleId]);

  const myReview =
    user && reviews.length > 0
      ? reviews.find((r) => r.userId !== null && r.userId === user.id) ?? null
      : null;

  const startEditingOwnReview = (rev: VehicleReview) => {
    setEditingReviewId(rev.id);
    setRating(rev.rating);
    setHoverRating(0);
    setTitle(rev.title ?? '');
    setComment(rev.comment);
    setFormError(null);
    setFormSuccess(null);
  };

  const cancelEditing = () => {
    setEditingReviewId(null);
    setRating(0);
    setHoverRating(0);
    setTitle('');
    setComment('');
    setFormError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    const check = validateReviewInput({ rating, title, comment });
    if (!check.valid) {
      setFormError(check.error);
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{
        message: string;
        review: VehicleReview;
        summary: VehicleReviewSummary;
      }>(`/api/vehicles/${vehicleId}/reviews`, {
        method: 'POST',
        body: JSON.stringify({
          rating: check.rating,
          title: check.title ?? '',
          comment: check.comment,
        }),
      });
      setFormSuccess(res.message);
      setEditingReviewId(null);
      setRating(0);
      setHoverRating(0);
      setTitle('');
      setComment('');
      await fetchReviews();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not publish your review.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (reviewId: string) => {
    setDeletingId(reviewId);
    setFormError(null);
    setFormSuccess(null);
    try {
      const res = await apiFetch<{ message: string; summary: VehicleReviewSummary }>(
        `/api/vehicles/${vehicleId}/reviews/${reviewId}`,
        { method: 'DELETE' },
      );
      setConfirmDeleteId(null);
      if (editingReviewId === reviewId) {
        cancelEditing();
      }
      setFormSuccess(res.message);
      await fetchReviews();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not delete review.');
    } finally {
      setDeletingId(null);
    }
  };

  const activeStarValue = hoverRating || rating;
  const totalReviews = summary?.totalReviews ?? 0;
  const averageRating = summary?.averageRating ?? 0;

  return (
    <section
      aria-labelledby="customer-reviews-heading"
      className="bg-white border border-slate-200 rounded-xl p-6 space-y-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="customer-reviews-heading" className="text-base font-semibold text-slate-900">
            Customer Reviews
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Driver ratings and feedback for {vehicleName}
          </p>
        </div>
        {totalReviews > 0 && (
          <p className="text-xs font-medium text-slate-600 tabular-nums">
            {averageRating.toFixed(1)} out of 5 · {totalReviews}{' '}
            {totalReviews === 1 ? 'review' : 'reviews'}
          </p>
        )}
      </div>

      {/* Rating Summary & Breakdown */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-6 py-4 border-y border-slate-100 items-center">
        <div className="sm:col-span-4 space-y-1.5">
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-bold text-slate-900 tabular-nums">
              {totalReviews > 0 ? averageRating.toFixed(1) : '—'}
            </span>
            <span className="text-sm text-slate-500 tabular-nums">/ 5</span>
          </div>
          <StarDisplay rating={averageRating} size="md" />
          <p className="text-xs text-slate-500 tabular-nums">
            {totalReviews > 0
              ? `Based on ${totalReviews} ${totalReviews === 1 ? 'review' : 'reviews'}`
              : 'No ratings yet'}
          </p>
        </div>

        <div className="sm:col-span-8 space-y-1.5">
          {([5, 4, 3, 2, 1] as const).map((star) => {
            const count = summary?.ratingCounts[star] ?? 0;
            const pct = totalReviews > 0 ? Math.round((count / totalReviews) * 100) : 0;
            return (
              <div key={star} className="flex items-center gap-3 text-xs">
                <span className="w-8 text-slate-600 font-medium tabular-nums shrink-0">
                  {star} ★
                </span>
                <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-amber-400 rounded-full transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className="w-8 text-right text-slate-500 tabular-nums shrink-0">
                  {count}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Review Composer / Auth Prompt */}
      {!user ? (
        <div className="bg-slate-50 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-slate-900">Share your driving experience</p>
            <p className="text-xs text-slate-600 mt-0.5">
              Sign in to leave a star rating and review for this vehicle.
            </p>
          </div>
          <Link
            to={`/login?redirect=${encodeURIComponent(`/vehicles/${vehicleId}`)}`}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Sign In to Write a Review
          </Link>
        </div>
      ) : myReview && !editingReviewId ? (
        <div className="bg-slate-50 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-slate-900">You reviewed this vehicle</p>
            <p className="text-xs text-slate-600 mt-0.5">
              Rated {myReview.rating} / 5 stars on {formatReviewDate(myReview.updatedAt)}.
            </p>
          </div>
          <button
            type="button"
            onClick={() => startEditingOwnReview(myReview)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
            Edit Your Review
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="bg-slate-50 rounded-lg p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">
              {editingReviewId ? 'Edit Your Review' : 'Write a Review'}
            </h3>
            {editingReviewId && (
              <button
                type="button"
                onClick={cancelEditing}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Cancel
              </button>
            )}
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-700 mb-1.5">
              Star Rating
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <div
                className="inline-flex items-center gap-1"
                role="group"
                aria-label="Select star rating"
                onMouseLeave={() => setHoverRating(0)}
              >
                {[1, 2, 3, 4, 5].map((star) => {
                  const active = star <= activeStarValue;
                  return (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRating(star)}
                      onMouseEnter={() => setHoverRating(star)}
                      aria-label={`Rate ${star} ${star === 1 ? 'star' : 'stars'}`}
                      aria-pressed={rating === star}
                      className="w-10 h-10 flex items-center justify-center rounded-lg hover:bg-white transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-700"
                    >
                      <Star
                        aria-hidden="true"
                        className={`w-6 h-6 transition-colors ${
                          active
                            ? 'fill-amber-400 text-amber-400'
                            : 'fill-white text-slate-300'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
              <span className="text-xs font-medium text-slate-600 tabular-nums">
                {activeStarValue > 0 ? RATING_LABELS[activeStarValue] : 'Select a rating (1–5)'}
              </span>
            </div>
          </div>

          <div>
            <label htmlFor="review-title" className="block text-xs font-semibold text-slate-700 mb-1">
              Review Headline (Optional)
            </label>
            <input
              id="review-title"
              type="text"
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Smooth highway cruise and spotless interior"
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="review-comment" className="block text-xs font-semibold text-slate-700">
                Your Review
              </label>
              <span className="text-[11px] text-slate-500 tabular-nums">
                {comment.trim().length} / 1000
              </span>
            </div>
            <textarea
              id="review-comment"
              rows={3}
              maxLength={1000}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Tell future drivers about vehicle condition, pickup experience, comfort, and mileage..."
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 resize-y"
            />
          </div>

          {formError && (
            <div role="alert" className="p-3 text-xs bg-red-50 border border-red-200 text-red-800 rounded-lg">
              {formError}
            </div>
          )}

          <div className="flex items-center justify-end gap-3">
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {submitting
                ? 'Saving Review...'
                : editingReviewId
                  ? 'Update Review'
                  : 'Submit Review'}
            </button>
          </div>
        </form>
      )}

      {formSuccess && (
        <div
          role="status"
          className="flex items-center gap-2 p-3 text-xs bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-lg"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
          <span>{formSuccess}</span>
        </div>
      )}

      {formError && myReview && !editingReviewId && (
        <div role="alert" className="p-3 text-xs bg-red-50 border border-red-200 text-red-800 rounded-lg">
          {formError}
        </div>
      )}

      {/* Reviews List */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-900 tabular-nums">
            All Reviews ({reviews.length})
          </h3>
          <div className="flex items-center gap-2">
            <label htmlFor="reviews-sort" className="text-xs text-slate-500">
              Sort by
            </label>
            <select
              id="reviews-sort"
              value={sort}
              onChange={(e) => setSort(e.target.value as SortOption)}
              className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-700"
            >
              <option value="recent">Most Recent</option>
              <option value="highest">Highest Rated</option>
              <option value="lowest">Lowest Rated</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div className="space-y-3">
            <div className="h-20 rounded-lg bg-slate-100 animate-pulse" />
            <div className="h-20 rounded-lg bg-slate-100 animate-pulse" />
          </div>
        ) : loadError ? (
          <div className="p-4 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
            {loadError}
          </div>
        ) : reviews.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 border-t border-slate-100">
            No customer reviews yet. Be the first to share your experience with {vehicleName}.
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 border-t border-slate-100">
            {reviews.map((rev) => {
              const isOwner = Boolean(user && rev.userId && user.id === rev.userId);
              const canDelete = Boolean(isOwner || user?.role === 'ADMIN');

              return (
                <li key={rev.id} className="py-4 space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        <span className="font-semibold text-slate-900 text-sm">
                          {rev.authorName}
                        </span>
                        {rev.isVerifiedRenter && (
                          <>
                            <span className="text-slate-300" aria-hidden="true">
                              ·
                            </span>
                            <span className="font-medium text-emerald-700">Verified Renter</span>
                          </>
                        )}
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-slate-500 tabular-nums">
                          {formatReviewDate(rev.updatedAt || rev.createdAt)}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <StarDisplay rating={rev.rating} />
                        <span className="text-xs font-semibold text-slate-700 tabular-nums">
                          {rev.rating.toFixed(1)}
                        </span>
                      </div>
                    </div>

                    {(isOwner || canDelete) && (
                      <div className="flex items-center gap-2">
                        {isOwner && (
                          <button
                            type="button"
                            onClick={() => startEditingOwnReview(rev)}
                            aria-label={`Edit review by ${rev.authorName}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-blue-700 rounded-md hover:bg-slate-50 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                            Edit
                          </button>
                        )}
                        {canDelete &&
                          (confirmDeleteId === rev.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={deletingId === rev.id}
                                onClick={() => {
                                  void handleDelete(rev.id);
                                }}
                                aria-label={`Confirm delete review by ${rev.authorName}`}
                                className="px-2.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md cursor-pointer disabled:opacity-50"
                              >
                                {deletingId === rev.id ? 'Deleting...' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(rev.id)}
                              aria-label={`Delete review by ${rev.authorName}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:text-red-700 rounded-md hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              Delete
                            </button>
                          ))}
                      </div>
                    )}
                  </div>

                  {rev.title && (
                    <h4 className="text-sm font-semibold text-slate-900">{rev.title}</h4>
                  )}
                  <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                    {rev.comment}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
