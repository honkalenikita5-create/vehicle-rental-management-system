import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, Gift, RefreshCw } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { formatINR } from '../shared/validation.ts';
import { LOYALTY_TIERS } from '../shared/loyalty.ts';
import type { LoyaltySummary } from '../shared/types.ts';
import { RewardsCatalogModal } from './RewardsCatalogModal.tsx';

interface LoyaltyPointsCardProps {
  initialSummary?: LoyaltySummary | null;
  dashboardLoading?: boolean;
}

export function LoyaltyPointsCard({
  initialSummary,
  dashboardLoading = false,
}: LoyaltyPointsCardProps) {
  const [summary, setSummary] = useState<LoyaltySummary | null>(initialSummary ?? null);
  const [loading, setLoading] = useState<boolean>(
    initialSummary === undefined ? true : dashboardLoading,
  );
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [catalogOpen, setCatalogOpen] = useState(false);

  useEffect(() => {
    if (initialSummary !== undefined) {
      setSummary(initialSummary);
      setLoading(dashboardLoading);
      if (initialSummary) setError(null);
    }
  }, [initialSummary, dashboardLoading]);

  const loadLoyalty = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const res = await apiFetch<{ loyalty: LoyaltySummary }>('/api/customer/loyalty');
      setSummary(res.loyalty);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load loyalty points.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (initialSummary === undefined && !dashboardLoading) {
      void loadLoyalty(false);
    }
  }, [initialSummary, dashboardLoading, loadLoyalty]);

  const nextTargetPoints = summary?.nextTier?.minPoints ?? LOYALTY_TIERS[LOYALTY_TIERS.length - 1].minPoints;

  return (
    <section
      aria-label="Loyalty Points"
      data-testid="loyalty-points-widget"
      className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Award className="w-4 h-4 text-blue-700 shrink-0" aria-hidden="true" />
            Loyalty Points
          </h2>
          <p className="mt-1 text-xs text-slate-600 leading-relaxed">
            Earn 1 point per ₹10 rental spend on completed and paid PRUVO trips.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            void loadLoyalty(true);
          }}
          disabled={loading || refreshing}
          aria-label="Refresh loyalty points"
          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 hover:text-slate-900 cursor-pointer disabled:opacity-50 shrink-0"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>Refresh</span>
        </button>
      </div>

      {loading ? (
        <div className="space-y-3" aria-busy="true">
          <div className="h-24 bg-slate-100 rounded-lg animate-pulse" />
          <div className="h-16 bg-slate-100 rounded-lg animate-pulse" />
        </div>
      ) : error ? (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 space-y-2">
          <p>{error}</p>
          <button
            type="button"
            onClick={() => {
              void loadLoyalty(true);
            }}
            className="font-semibold underline cursor-pointer"
          >
            Try Again
          </button>
        </div>
      ) : summary ? (
        <>
          {/* Current Point Balance & Tier Summary */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-3">
            <div className="flex items-baseline justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Current Point Balance
                </p>
                <p
                  data-testid="loyalty-points-balance"
                  className="mt-0.5 text-2xl font-bold font-mono text-slate-900 tabular-nums"
                >
                  {summary.currentBalance.toLocaleString('en-IN')}{' '}
                  <span className="text-sm font-sans font-semibold text-slate-600">pts</span>
                </p>
              </div>
              <div className="text-right">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Current Tier
                </p>
                <p
                  data-testid="loyalty-current-tier"
                  className="mt-0.5 text-base font-bold text-blue-800"
                >
                  {summary.currentTier.name}
                </p>
              </div>
            </div>

            <div className="space-y-1 text-xs text-slate-600">
              <p>{summary.currentTier.perkSummary}</p>
              {summary.pendingBalance > 0 && (
                <p className="font-medium text-amber-800 tabular-nums">
                  +{summary.pendingBalance.toLocaleString('en-IN')} pts pending trip completion
                </p>
              )}
            </div>

            {/* Tier Progress Bar */}
            <div className="pt-2.5 border-t border-slate-200 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-800">
                  {summary.nextTier
                    ? `Progress to ${summary.nextTier.name}`
                    : 'Platinum Tier Unlocked'}
                </span>
                <span className="font-mono font-medium text-slate-700 tabular-nums">
                  {summary.currentBalance.toLocaleString('en-IN')} /{' '}
                  {nextTargetPoints.toLocaleString('en-IN')} pts
                </span>
              </div>

              <div
                role="progressbar"
                aria-label="Progress toward next loyalty reward tier"
                aria-valuenow={summary.progressPercent}
                aria-valuemin={0}
                aria-valuemax={100}
                data-testid="loyalty-progress-bar"
                className="w-full h-2.5 bg-slate-200 rounded-sm overflow-hidden"
              >
                <div
                  className="h-full bg-blue-700 transition-all duration-300"
                  style={{ width: `${summary.progressPercent}%` }}
                />
              </div>

              <p className="text-[11px] text-slate-600 leading-relaxed">
                {summary.nextTier ? (
                  <>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {summary.pointsToNextTier.toLocaleString('en-IN')} pts
                    </span>{' '}
                    more to unlock {summary.nextTier.name} ({summary.nextTier.perkSummary})
                  </>
                ) : (
                  'You have reached the highest PRUVO loyalty tier.'
                )}
              </p>

              <div className="pt-1.5">
                <button
                  type="button"
                  onClick={() => setCatalogOpen(true)}
                  data-testid="open-rewards-catalog-btn"
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer"
                >
                  <Gift className="w-3.5 h-3.5" aria-hidden="true" />
                  View Rewards Catalog
                </button>
              </div>
            </div>
          </div>

          {/* Points Earned History from Recent Bookings */}
          <div className="space-y-2 pt-1 border-t border-slate-100">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Points From Recent Bookings
              </h3>
              <span className="text-[11px] text-slate-500 tabular-nums">
                {summary.recentHistory.length} recent
              </span>
            </div>

            {summary.recentHistory.length === 0 ? (
              <div className="space-y-2 py-1">
                <p className="text-xs text-slate-500 leading-relaxed">
                  No loyalty points recorded yet. Complete your first PRUVO self-drive trip to start
                  building your balance toward Silver tier.
                </p>
                <Link
                  to="/vehicles"
                  className="inline-block text-xs font-semibold text-blue-700 hover:underline"
                >
                  Browse Vehicles &rarr;
                </Link>
              </div>
            ) : (
              <ul
                data-testid="loyalty-history-list"
                className="divide-y divide-slate-100 max-h-64 overflow-y-auto"
              >
                {summary.recentHistory.map((entry) => (
                  <li
                    key={entry.bookingId}
                    className="py-2.5 first:pt-1 last:pb-0 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">{entry.vehicleName}</p>
                      <p className="text-[11px] text-slate-500 truncate">
                        <span className="font-mono">{entry.bookingCode}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{new Date(entry.earnedAt).toLocaleDateString('en-IN')}</span>
                        <span aria-hidden="true"> · </span>
                        <span className="tabular-nums">{formatINR(entry.qualifyingSpend)}</span>
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p
                        className={`font-mono font-bold tabular-nums ${
                          entry.status === 'Earned' ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        +{entry.points.toLocaleString('en-IN')} pts
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {entry.status === 'Earned' ? 'Credited' : 'Pending trip'}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      ) : null}

      {summary && (
        <RewardsCatalogModal
          open={catalogOpen}
          summary={summary}
          onClose={() => setCatalogOpen(false)}
        />
      )}
    </section>
  );
}
