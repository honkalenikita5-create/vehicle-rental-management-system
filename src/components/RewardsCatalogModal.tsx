import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, CheckCircle2, Lock, X } from 'lucide-react';
import { evaluateRewardsCatalog } from '../shared/loyalty.ts';
import type { LoyaltyRewardCategory, LoyaltySummary } from '../shared/types.ts';

interface RewardsCatalogModalProps {
  open: boolean;
  summary: LoyaltySummary;
  onClose: () => void;
}

type CatalogFilter = 'ALL' | LoyaltyRewardCategory;

export function RewardsCatalogModal({ open, summary, onClose }: RewardsCatalogModalProps) {
  const [filter, setFilter] = useState<CatalogFilter>('ALL');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (evt: KeyboardEvent) => {
      if (evt.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const evaluatedRewards = useMemo(
    () => evaluateRewardsCatalog(summary.currentBalance, summary.currentTier.name),
    [summary.currentBalance, summary.currentTier.name],
  );

  const visibleRewards = useMemo(() => {
    if (filter === 'ALL') return evaluatedRewards;
    return evaluatedRewards.filter((item) => item.category === filter);
  }, [evaluatedRewards, filter]);

  const unlockedCount = useMemo(
    () => evaluatedRewards.filter((item) => item.canUnlock).length,
    [evaluatedRewards],
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rewards-catalog-title"
      data-testid="rewards-catalog-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full p-6 space-y-5 shadow-xl max-h-[90vh] overflow-y-auto">
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h2
              id="rewards-catalog-title"
              className="text-lg font-bold text-slate-900 flex items-center gap-2"
            >
              <Award className="w-5 h-5 text-blue-700 shrink-0" aria-hidden="true" />
              Rewards Catalog
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Browse rental discounts and complimentary fleet upgrades available with your PRUVO
              loyalty points.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close rewards catalog"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg focus-visible:outline-2 focus-visible:outline-blue-700 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Current Balance & Unlock Summary */}
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Available Balance
            </p>
            <p
              data-testid="rewards-modal-balance"
              className="mt-0.5 text-2xl font-bold font-mono text-slate-900 tabular-nums"
            >
              {summary.currentBalance.toLocaleString('en-IN')}{' '}
              <span className="text-sm font-sans font-semibold text-slate-600">pts</span>
            </p>
          </div>
          <div className="text-left sm:text-right space-y-0.5 text-xs">
            <p className="font-semibold text-slate-900">
              {summary.currentTier.name} Tier
              <span aria-hidden="true"> · </span>
              <span className="text-blue-800 tabular-nums">
                {unlockedCount} of {evaluatedRewards.length} perks unlocked
              </span>
            </p>
            <p className="text-slate-600">
              {summary.nextTier ? (
                <>
                  <span className="font-mono font-medium text-slate-800 tabular-nums">
                    {summary.pointsToNextTier.toLocaleString('en-IN')} pts
                  </span>{' '}
                  away from {summary.nextTier.name} tier perks
                </>
              ) : (
                'All tier requirements unlocked at Platinum level'
              )}
            </p>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
            role="tablist"
            aria-label="Filter rewards by category"
          >
            {(
              [
                { key: 'ALL', label: 'All Perks' },
                { key: 'Discount', label: 'Discounts' },
                { key: 'Upgrade', label: 'Free Upgrades' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={filter === tab.key}
                onClick={() => setFilter(tab.key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  filter === tab.key
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <span className="text-xs text-slate-500 tabular-nums">
            Showing {visibleRewards.length} {visibleRewards.length === 1 ? 'perk' : 'perks'}
          </span>
        </div>

        {/* Perks Grid */}
        <ul
          data-testid="rewards-catalog-list"
          className="grid grid-cols-1 sm:grid-cols-2 gap-3.5"
        >
          {visibleRewards.map((perk) => (
            <li
              key={perk.id}
              data-testid={`reward-card-${perk.id}`}
              className={`rounded-lg border p-4 flex flex-col justify-between gap-3 ${
                perk.canUnlock
                  ? 'bg-white border-emerald-200'
                  : 'bg-slate-50/60 border-slate-200'
              }`}
            >
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500">
                      <span>{perk.category === 'Discount' ? 'Rental Discount' : 'Free Upgrade'}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{perk.minTier}+ Tier</span>
                    </p>
                    <h3 className="mt-0.5 text-sm font-bold text-slate-900">{perk.title}</h3>
                  </div>
                  <span className="font-mono text-xs font-bold text-slate-900 tabular-nums shrink-0">
                    {perk.pointsCost.toLocaleString('en-IN')} pts
                  </span>
                </div>

                <p className="text-xs text-slate-600 leading-relaxed">{perk.description}</p>
                <p className="text-[11px] text-slate-500 leading-relaxed">{perk.terms}</p>
              </div>

              <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                {perk.canUnlock ? (
                  <>
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 whitespace-nowrap">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      Unlocked · {perk.benefitValue}
                    </span>
                    <Link
                      to="/vehicles"
                      onClick={onClose}
                      className="font-semibold text-blue-700 hover:underline shrink-0 whitespace-nowrap"
                    >
                      Book Ride &rarr;
                    </Link>
                  </>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-slate-600 font-medium tabular-nums">
                    <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                    {!perk.unlockedByPoints
                      ? `Need ${perk.pointsRemaining.toLocaleString('en-IN')} more pts`
                      : `Requires ${perk.minTier} tier`}
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>

        {/* Modal Footer */}
        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] text-slate-500">
            Points accrue automatically from completed and paid PRUVO trips (1 pt per ₹10 rental spend).
          </p>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
