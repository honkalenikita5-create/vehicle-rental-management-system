import { Check, XCircle } from 'lucide-react';
import { resolveBookingProgress } from '../shared/bookingProgress.ts';
import type { BookingStatus } from '../shared/types.ts';

function getTrackWidthClass(trackFillPercent: number): string {
  if (trackFillPercent >= 100) return 'w-full';
  if (trackFillPercent >= 80) return 'w-5/6';
  if (trackFillPercent >= 60) return 'w-2/3';
  if (trackFillPercent >= 30) return 'w-1/3';
  return 'w-0';
}

export function BookingTimeline({ status }: { status: BookingStatus }) {
  const progress = resolveBookingProgress(status);

  if (progress.isClosed) {
    return (
      <div
        className="mt-3 flex items-center justify-between gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2"
        role="status"
        aria-label={`Booking ${progress.closedStatus?.toLowerCase() ?? 'closed'}`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="font-medium truncate">
            Booking {progress.closedStatus} — {progress.statusDescription}
          </span>
        </div>
      </div>
    );
  }

  const isCompleted = progress.progressPercent === 100;
  const trackWidthClass = getTrackWidthClass(progress.trackFillPercent);

  return (
    <div
      className="mt-3 pt-3 border-t border-slate-100 space-y-2.5"
      aria-label={`Booking status progress: ${progress.currentStageLabel} (${progress.progressPercent}%)`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span className="text-slate-600 font-medium">{progress.statusDescription}</span>
        <span
          className={`font-semibold tabular-nums ${
            isCompleted ? 'text-emerald-700' : 'text-blue-700'
          }`}
        >
          {isCompleted
            ? '100% Completed'
            : `Step ${progress.currentStageIndex + 1} of ${progress.stages.length} · ${progress.progressPercent}%`}
        </span>
      </div>

      <div className="relative">
        {/* Continuous horizontal connector bar behind the 4 stage markers */}
        <div
          role="progressbar"
          aria-label="Booking progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress.progressPercent}
          aria-valuetext={`${progress.currentStageLabel} (${progress.progressPercent}%)`}
          className="absolute top-3 left-[12.5%] right-[12.5%] h-1.5 rounded-full bg-slate-200 overflow-hidden pointer-events-none"
        >
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              isCompleted ? 'bg-emerald-600' : 'bg-blue-700'
            } ${trackWidthClass}`}
          />
        </div>

        <ol className="relative grid grid-cols-4 gap-1">
          {progress.stages.map((stage) => {
            const isDone = stage.state === 'done';
            const isCurrent = stage.state === 'current';

            return (
              <li
                key={stage.key}
                className="flex flex-col items-center text-center min-w-0"
                aria-current={isCurrent ? 'step' : undefined}
              >
                <span
                  className={`relative z-10 w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold transition-colors ${
                    isDone
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : isCurrent
                        ? 'bg-blue-700 text-white ring-2 ring-blue-200 shadow-xs'
                        : 'bg-white border border-slate-300 text-slate-400'
                  }`}
                >
                  {isDone ? (
                    <Check className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
                  ) : (
                    stage.stepNumber
                  )}
                </span>
                <span
                  className={`mt-1.5 text-[11px] leading-tight px-0.5 ${
                    isDone
                      ? 'font-semibold text-emerald-800'
                      : isCurrent
                        ? 'font-bold text-slate-900'
                        : 'font-medium text-slate-400'
                  }`}
                >
                  {stage.label}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
