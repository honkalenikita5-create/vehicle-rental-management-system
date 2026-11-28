import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, CheckCircle2, Clock, Copy, Gift, Link2 } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { formatINR } from '../shared/validation.ts';
import type { ReferralDashboardData } from '../shared/types.ts';

function copyTextWithFallback(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    return navigator.clipboard
      .writeText(text)
      .then(() => true)
      .catch(() => false);
  }
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', '');
    el.style.position = 'absolute';
    el.style.left = '-9999px';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return Promise.resolve(ok);
  } catch {
    return Promise.resolve(false);
  }
}

export function ReferFriendCard() {
  const [data, setData] = useState<ReferralDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const loadReferrals = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<ReferralDashboardData>('/api/customer/referrals');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load referral details.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReferrals();
  }, [loadReferrals]);

  const inviteUrl =
    typeof window !== 'undefined' && data
      ? `${window.location.origin}${data.sharePath}`
      : data?.sharePath ?? '';

  const handleCopyCode = async () => {
    if (!data) return;
    await copyTextWithFallback(data.referralCode);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleCopyLink = async () => {
    if (!inviteUrl) return;
    await copyTextWithFallback(inviteUrl);
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 2000);
  };

  return (
    <section
      aria-label="Refer a Friend"
      className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Gift className="w-4 h-4 text-blue-700 shrink-0" aria-hidden="true" />
            Refer a Friend
          </h2>
          <p className="mt-1 text-xs text-slate-600 leading-relaxed">
            Share your unique PRUVO code. Earn{' '}
            <span className="font-semibold text-slate-900 tabular-nums">
              {formatINR(data?.summary.rewardPerReferral ?? 500)}
            </span>{' '}
            off your next booking when your friend completes their first rental.
          </p>
        </div>
      </div>

      {loading ? (
        <div className="space-y-3" aria-busy="true">
          <div className="h-20 bg-slate-100 rounded-lg animate-pulse" />
          <div className="h-12 bg-slate-100 rounded-lg animate-pulse" />
        </div>
      ) : error ? (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 space-y-2">
          <p>{error}</p>
          <button
            type="button"
            onClick={() => {
              void loadReferrals();
            }}
            className="font-semibold underline cursor-pointer"
          >
            Try Again
          </button>
        </div>
      ) : data ? (
        <>
          {/* Referral Code & Invite Link */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Your Unique Referral Code
                </p>
                <p
                  data-testid="referral-code-value"
                  className="mt-0.5 text-lg font-mono font-bold tracking-wider text-slate-900 tabular-nums"
                >
                  {data.referralCode}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  void handleCopyCode();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer"
              >
                {copiedCode ? (
                  <>
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    Copy Code
                  </>
                )}
              </button>
            </div>

            <div className="pt-2.5 border-t border-slate-200 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] text-slate-500">Shareable Invite Link</p>
                <p className="text-xs font-mono text-slate-700 truncate">{inviteUrl}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  void handleCopyLink();
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg shrink-0 cursor-pointer"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                    Link Copied
                  </>
                ) : (
                  <>
                    <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Copy Link
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Metrics Strip */}
          <div className="grid grid-cols-3 gap-3 pt-1 border-t border-slate-100">
            <div>
              <p className="text-[11px] text-slate-500">Invited</p>
              <p className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums">
                {data.summary.totalReferred}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500">Pending Trip</p>
              <p className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums">
                {data.summary.pendingCount}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500">Available Credit</p>
              <p
                data-testid="referral-available-credit"
                className={`mt-0.5 text-lg font-bold font-mono tabular-nums ${
                  data.summary.availableCreditAmount > 0 ? 'text-emerald-700' : 'text-slate-900'
                }`}
              >
                {formatINR(data.summary.availableCreditAmount)}
              </p>
            </div>
          </div>

          {data.summary.availableCreditAmount > 0 && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-emerald-900 font-medium">
                {data.summary.availableRewardsCount} reward
                {data.summary.availableRewardsCount > 1 ? 's' : ''} ready — applies{' '}
                {formatINR(data.summary.rewardPerReferral)} off your next booking.
              </span>
              <Link
                to="/vehicles"
                className="font-semibold text-emerald-800 hover:underline shrink-0"
              >
                Book Now &rarr;
              </Link>
            </div>
          )}

          {/* Referral Activity */}
          <div className="space-y-2 pt-1 border-t border-slate-100">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Referral Activity
              </h3>
              {data.summary.redeemedCount > 0 && (
                <span className="text-[11px] text-slate-500 tabular-nums">
                  {data.summary.redeemedCount} redeemed
                </span>
              )}
            </div>

            {data.referrals.length === 0 ? (
              <p className="text-xs text-slate-500 leading-relaxed">
                No friends have signed up with your code yet. Once a friend registers and completes
                their first PRUVO trip, your discount unlocks automatically.
              </p>
            ) : (
              <ul className="space-y-2 max-h-56 overflow-y-auto">
                {data.referrals.map((ref) => (
                  <li
                    key={ref.id}
                    className="p-2.5 border border-slate-200 rounded-lg flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">{ref.referredName}</p>
                      <p className="text-[11px] text-slate-500">
                        Joined {new Date(ref.createdAt).toLocaleDateString('en-IN')}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      {ref.rewardStatus === 'Available' ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 tabular-nums">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          {formatINR(ref.rewardAmount)} Unlocked
                        </span>
                      ) : ref.rewardStatus === 'Redeemed' ? (
                        <span className="inline-flex items-center gap-1 font-medium text-slate-600 tabular-nums">
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          Redeemed ({formatINR(ref.rewardAmount)})
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                          <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                          Pending First Rental
                        </span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      ) : null}
    </section>
  );
}
