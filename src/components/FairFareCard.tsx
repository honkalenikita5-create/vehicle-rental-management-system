import { Calculator, Clock, Gift, ShieldCheck } from 'lucide-react';
import { OPTIONAL_ADDONS, formatINR, type PriceBreakdown } from '../shared/validation.ts';

interface FairFareCardProps {
  breakdown: PriceBreakdown;
  selectedAddonIds: string[];
  onToggleAddon?: (addonId: string) => void;
  interactive?: boolean;
  availableReferralCredits?: number;
  rewardPerReferral?: number;
  applyReferralCredit?: boolean;
  onToggleReferralCredit?: (apply: boolean) => void;
}

export function FairFareCard({
  breakdown,
  selectedAddonIds,
  onToggleAddon,
  interactive = true,
  availableReferralCredits = 0,
  rewardPerReferral = 500,
  applyReferralCredit = false,
  onToggleReferralCredit,
}: FairFareCardProps) {
  const multiDayDiscount = breakdown.multiDayDiscountAmount ?? breakdown.discountAmount;
  const referralDiscount = breakdown.referralDiscountAmount ?? 0;

  return (
    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-4">
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
        <div className="flex items-center gap-2">
          <Calculator className="w-4 h-4 text-blue-700 shrink-0" aria-hidden="true" />
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-900">
            FairFare Transparent Breakdown
          </h3>
        </div>
        <span className="text-[11px] font-medium text-emerald-700 flex items-center gap-1">
          <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
          Zero hidden fees
        </span>
      </div>

      {interactive && availableReferralCredits > 0 && onToggleReferralCredit && (
        <label
          className={`flex items-start justify-between gap-2.5 p-2.5 rounded-lg border text-xs cursor-pointer transition-colors ${
            applyReferralCredit
              ? 'bg-emerald-50/80 border-emerald-300 text-emerald-950'
              : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
          }`}
        >
          <span className="flex items-start gap-2">
            <input
              type="checkbox"
              checked={applyReferralCredit}
              onChange={(e) => onToggleReferralCredit(e.target.checked)}
              className="mt-0.5 accent-emerald-700"
            />
            <span>
              <span className="font-semibold flex items-center gap-1.5">
                <Gift className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                Apply Referral Reward Credit
              </span>
              <span className="text-[11px] text-slate-600 block mt-0.5">
                {availableReferralCredits} unlocked reward{availableReferralCredits > 1 ? 's' : ''}{' '}
                available ({formatINR(rewardPerReferral)} off base rental)
              </span>
            </span>
          </span>
          <span className="font-mono font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
            -{formatINR(rewardPerReferral)}
          </span>
        </label>
      )}

      {interactive && onToggleAddon && (
        <div className="space-y-2">
          <p className="text-[11px] font-semibold text-slate-700">
            Optional Add-Ons (Pre-Selected FairFare Extras)
          </p>
          <div className="space-y-1.5">
            {OPTIONAL_ADDONS.map((addon) => {
              const checked = selectedAddonIds.includes(addon.id);
              const estimatedAmt =
                addon.pricingType === 'per_day' ? addon.price * breakdown.rentalDays : addon.price;
              return (
                <label
                  key={addon.id}
                  className={`flex items-start justify-between gap-2.5 p-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                    checked
                      ? 'bg-blue-50/70 border-blue-300 text-slate-900'
                      : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <span className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => onToggleAddon(addon.id)}
                      className="mt-0.5 accent-blue-700"
                    />
                    <span>
                      <span className="font-medium block">{addon.label}</span>
                      <span className="text-[11px] text-slate-500">{addon.description}</span>
                    </span>
                  </span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                    +{formatINR(estimatedAmt)}
                  </span>
                </label>
              );
            })}
          </div>
        </div>
      )}

      <dl className="space-y-1.5 text-xs text-slate-700">
        <div className="flex justify-between">
          <dt>
            Daily Rate × {breakdown.rentalDays} day{breakdown.rentalDays > 1 ? 's' : ''} ({formatINR(breakdown.dailyRate)}/day)
          </dt>
          <dd className="font-mono tabular-nums text-slate-900">{formatINR(breakdown.baseRentalAmount)}</dd>
        </div>

        {multiDayDiscount > 0 && (
          <div className="flex justify-between text-emerald-700">
            <dt>Multi-Day Discount ({breakdown.discountRatePct}%)</dt>
            <dd className="font-mono tabular-nums">-{formatINR(multiDayDiscount)}</dd>
          </div>
        )}

        {referralDiscount > 0 && (
          <div className="flex justify-between text-emerald-700 font-medium">
            <dt>Referral Reward Discount</dt>
            <dd className="font-mono tabular-nums">-{formatINR(referralDiscount)}</dd>
          </div>
        )}

        {breakdown.optionalCharges.map((item) => (
          <div key={item.id} className="flex justify-between text-blue-800">
            <dt>{item.label}</dt>
            <dd className="font-mono tabular-nums">+{formatINR(item.amount)}</dd>
          </div>
        ))}

        {breakdown.additionalCharges > 0 && breakdown.optionalCharges.length === 0 && (
          <div className="flex justify-between text-blue-800">
            <dt>Optional Add-On Charges</dt>
            <dd className="font-mono tabular-nums">+{formatINR(breakdown.additionalCharges)}</dd>
          </div>
        )}

        <div className="flex justify-between">
          <dt>Refundable Security Deposit</dt>
          <dd className="font-mono tabular-nums text-slate-900">{formatINR(breakdown.securityDeposit)}</dd>
        </div>

        <div className="flex justify-between text-[11px] text-slate-600 pt-1 border-t border-slate-200/70">
          <dt>Net Taxable Rental (Excl. GST)</dt>
          <dd className="font-mono tabular-nums text-slate-800">{formatINR(breakdown.taxableRentalAmount)}</dd>
        </div>

        <div className="flex justify-between text-[11px] text-slate-600">
          <dt>Included GST ({breakdown.gstRatePct}%)</dt>
          <dd className="font-mono tabular-nums text-emerald-700 font-medium">
            {formatINR(breakdown.includedGstAmount)} (Included)
          </dd>
        </div>

        <div className="flex justify-between pt-2 border-t border-slate-200 font-bold text-sm text-slate-900">
          <dt>Total Payable Amount</dt>
          <dd className="font-mono tabular-nums">{formatINR(breakdown.totalPayableAtBooking)}</dd>
        </div>
      </dl>

      <div className="bg-white border border-slate-200 rounded-lg p-2.5 space-y-1.5 text-[11px] text-slate-600">
        <div className="flex items-start gap-2">
          <Clock className="w-3.5 h-3.5 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <span className="font-semibold text-slate-800">Estimated Late-Return Policy:</span>{' '}
            First 1 hour after scheduled return is free (grace period). Beyond 1 hour:{' '}
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {formatINR(breakdown.hourlyLateFeeRate)}/hr
            </span>{' '}
            (15% of daily rate per late hour).
          </div>
        </div>
        <p className="text-[11px] text-slate-600 pl-5">
          <span className="font-semibold text-slate-800">Cancellation &amp; Deposit:</span>{' '}
          {breakdown.cancellationPolicySummary}
        </p>
      </div>
    </div>
  );
}

