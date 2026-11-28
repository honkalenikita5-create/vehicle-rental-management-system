import { useEffect, useMemo, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Clock, Sparkles } from 'lucide-react';
import type { BookedWindow } from '../shared/types.ts';
import {
  addDaysToDateKey,
  buildMonthGrid,
  buildTimeSlots,
  clampPickupTimeForDate,
  combineDateAndTime,
  diffCalendarDays,
  doesRangeOverlapBookedWindows,
  estimateBookingDuration,
  extractDateKey,
  extractTimePart,
  formatAccessibleDayLabel,
  formatDateKey,
  formatDisplayDate,
  formatMonthYearLabel,
  parseDateKey,
  type CalendarDayCell,
} from '../shared/bookingCalendar.ts';

interface BookingCalendarPickerProps {
  pickupLocal: string;
  returnLocal: string;
  bookedWindows?: BookedWindow[];
  openingTime?: string;
  closingTime?: string;
  onChangeRange: (nextPickupLocal: string, nextReturnLocal: string) => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

const DURATION_PRESETS = [
  { days: 1, label: '1 Day' },
  { days: 3, label: '3 Days (5% Off)' },
  { days: 7, label: '7 Days (10% Off)' },
] as const;

export function BookingCalendarPicker({
  pickupLocal,
  returnLocal,
  bookedWindows = [],
  openingTime,
  closingTime,
  onChangeRange,
}: BookingCalendarPickerProps) {
  const now = new Date();
  const todayKey = formatDateKey(now);
  const maxDateKey = addDaysToDateKey(todayKey, 180);

  const pickupKey = extractDateKey(pickupLocal, now);
  const returnKey = extractDateKey(returnLocal, new Date(now.getTime() + 48 * 60 * 60 * 1000));
  const pickupTime = extractTimePart(pickupLocal, '10:00');
  const returnTime = extractTimePart(returnLocal, '10:00');

  const initialMonth = parseDateKey(pickupKey) ?? now;
  const [visibleYear, setVisibleYear] = useState(initialMonth.getFullYear());
  const [visibleMonth0, setVisibleMonth0] = useState(initialMonth.getMonth());
  const [selectionMode, setSelectionMode] = useState<'pickup' | 'return'>('pickup');
  const [hoverDateKey, setHoverDateKey] = useState<string | null>(null);
  const [overlapMessage, setOverlapMessage] = useState<string | null>(null);

  // Sync visible calendar month whenever pickup date jumps externally (e.g. suggested slot button)
  useEffect(() => {
    const parsed = parseDateKey(pickupKey);
    if (parsed) {
      setVisibleYear(parsed.getFullYear());
      setVisibleMonth0(parsed.getMonth());
    }
  }, [pickupKey]);

  const monthCells = useMemo(
    () =>
      buildMonthGrid({
        year: visibleYear,
        monthIndex0: visibleMonth0,
        todayKey,
        maxDateKey,
        pickupKey,
        returnKey,
        hoverKey: hoverDateKey,
        selectionMode,
        bookedWindows,
      }),
    [
      visibleYear,
      visibleMonth0,
      todayKey,
      maxDateKey,
      pickupKey,
      returnKey,
      hoverDateKey,
      selectionMode,
      bookedWindows,
    ],
  );

  const pickupTimeOptions = useMemo(
    () => buildTimeSlots(openingTime, closingTime, pickupTime),
    [openingTime, closingTime, pickupTime],
  );

  const returnTimeOptions = useMemo(
    () => buildTimeSlots(openingTime, closingTime, returnTime),
    [openingTime, closingTime, returnTime],
  );

  const durationSummary = useMemo(
    () => estimateBookingDuration(pickupLocal, returnLocal),
    [pickupLocal, returnLocal],
  );

  const canGoPrevMonth =
    visibleYear > now.getFullYear() ||
    (visibleYear === now.getFullYear() && visibleMonth0 > now.getMonth());

  const maxDate = parseDateKey(maxDateKey) ?? now;
  const canGoNextMonth =
    visibleYear < maxDate.getFullYear() ||
    (visibleYear === maxDate.getFullYear() && visibleMonth0 < maxDate.getMonth());

  const handlePrevMonth = () => {
    if (!canGoPrevMonth) return;
    if (visibleMonth0 === 0) {
      setVisibleYear((y) => y - 1);
      setVisibleMonth0(11);
    } else {
      setVisibleMonth0((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (!canGoNextMonth) return;
    if (visibleMonth0 === 11) {
      setVisibleYear((y) => y + 1);
      setVisibleMonth0(0);
    } else {
      setVisibleMonth0((m) => m + 1);
    }
  };

  const handleDaySelect = (cell: CalendarDayCell) => {
    if (cell.isDisabled) return;
    setOverlapMessage(null);

    const startFromClickedDate = () => {
      const nextPickupTime = clampPickupTimeForDate(cell.dateKey, pickupTime, new Date());
      const nextPickup = combineDateAndTime(cell.dateKey, nextPickupTime);
      const currentSpanDays = Math.max(1, diffCalendarDays(pickupKey, returnKey));
      let nextReturnKey =
        returnKey > cell.dateKey ? returnKey : addDaysToDateKey(cell.dateKey, currentSpanDays);
      let nextReturn = combineDateAndTime(nextReturnKey, returnTime);

      // If previous return spanned into a booked date, pull back to a 1-day range
      if (doesRangeOverlapBookedWindows(nextPickup, nextReturn, bookedWindows)) {
        nextReturnKey = addDaysToDateKey(cell.dateKey, 1);
        nextReturn = combineDateAndTime(nextReturnKey, returnTime);
      }

      setSelectionMode('return');
      onChangeRange(nextPickup, nextReturn);
    };

    if (selectionMode === 'pickup' || cell.dateKey < pickupKey) {
      startFromClickedDate();
      return;
    }

    // Selecting return date >= pickupKey
    let nextReturnTime = returnTime;
    if (cell.dateKey === pickupKey) {
      const [pH, pM] = pickupTime.split(':').map(Number);
      const [rH, rM] = returnTime.split(':').map(Number);
      if (rH * 60 + rM <= pH * 60 + pM + 60) {
        const bumpedHour = Math.min(23, pH + 4);
        nextReturnTime = `${String(bumpedHour).padStart(2, '0')}:00`;
      }
    }

    const nextReturn = combineDateAndTime(cell.dateKey, nextReturnTime);
    const conflict = doesRangeOverlapBookedWindows(pickupLocal, nextReturn, bookedWindows);
    if (conflict) {
      setOverlapMessage(
        'Selected range crosses an existing booking. Choose a return date before the blocked dates.',
      );
      return;
    }

    setSelectionMode('pickup');
    setHoverDateKey(null);
    onChangeRange(pickupLocal, nextReturn);
  };

  const handlePickupTimeChange = (nextTime: string) => {
    setOverlapMessage(null);
    const clamped = clampPickupTimeForDate(pickupKey, nextTime, new Date());
    const nextPickup = combineDateAndTime(pickupKey, clamped);
    let nextReturn = returnLocal;
    if (Date.parse(nextReturn) <= Date.parse(nextPickup) + 60 * 60 * 1000) {
      nextReturn = combineDateAndTime(addDaysToDateKey(pickupKey, 1), clamped);
    }
    const conflict = doesRangeOverlapBookedWindows(nextPickup, nextReturn, bookedWindows);
    if (conflict) {
      setOverlapMessage('Updated pickup time overlaps an existing booking.');
    }
    onChangeRange(nextPickup, nextReturn);
  };

  const handleReturnTimeChange = (nextTime: string) => {
    setOverlapMessage(null);
    let nextReturnKey = returnKey;
    const candidateSameDay = combineDateAndTime(nextReturnKey, nextTime);
    if (Date.parse(candidateSameDay) <= Date.parse(pickupLocal) + 60 * 60 * 1000) {
      nextReturnKey = addDaysToDateKey(pickupKey, 1);
    }
    const nextReturn = combineDateAndTime(nextReturnKey, nextTime);
    const conflict = doesRangeOverlapBookedWindows(pickupLocal, nextReturn, bookedWindows);
    if (conflict) {
      setOverlapMessage('Updated return time overlaps an existing booking.');
    }
    onChangeRange(pickupLocal, nextReturn);
  };

  const handleApplyPreset = (days: number) => {
    setOverlapMessage(null);
    const nextReturnKey = addDaysToDateKey(pickupKey, days);
    const nextReturn = combineDateAndTime(nextReturnKey, pickupTime);
    const conflict = doesRangeOverlapBookedWindows(pickupLocal, nextReturn, bookedWindows);
    if (conflict) {
      setOverlapMessage(
        `A ${days}-day rental from ${formatDisplayDate(pickupKey)} overlaps an existing reservation.`,
      );
      return;
    }
    setSelectionMode('pickup');
    onChangeRange(pickupLocal, nextReturn);
  };

  return (
    <div className="space-y-3" data-testid="booking-calendar-picker">
      {/* Pickup & Return Summary + Time Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div
          className={`p-2.5 rounded-lg border transition-colors ${
            selectionMode === 'pickup'
              ? 'border-blue-600 bg-blue-50/50'
              : 'border-slate-200 bg-slate-50'
          }`}
        >
          <button
            type="button"
            onClick={() => setSelectionMode('pickup')}
            aria-pressed={selectionMode === 'pickup'}
            className="w-full text-left cursor-pointer focus:outline-none"
          >
            <span className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <span>Pickup Date</span>
              {selectionMode === 'pickup' && (
                <span className="text-blue-700 normal-case tracking-normal font-semibold">
                  Picking start
                </span>
              )}
            </span>
            <span className="mt-0.5 block text-xs font-bold text-slate-900">
              {formatDisplayDate(pickupKey)}
            </span>
          </button>
          <div className="mt-2 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
            <label htmlFor="detail-pickup-time" className="sr-only">
              Pickup time
            </label>
            <select
              id="detail-pickup-time"
              aria-label="Pickup time"
              value={pickupTime}
              onChange={(e) => handlePickupTimeChange(e.target.value)}
              className="w-full h-8 px-2 text-xs bg-white border border-slate-300 rounded-md text-slate-800"
            >
              {pickupTimeOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div
          className={`p-2.5 rounded-lg border transition-colors ${
            selectionMode === 'return'
              ? 'border-blue-600 bg-blue-50/50'
              : 'border-slate-200 bg-slate-50'
          }`}
        >
          <button
            type="button"
            onClick={() => setSelectionMode('return')}
            aria-pressed={selectionMode === 'return'}
            className="w-full text-left cursor-pointer focus:outline-none"
          >
            <span className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <span>Return Date</span>
              {selectionMode === 'return' && (
                <span className="text-blue-700 normal-case tracking-normal font-semibold">
                  Pick end date
                </span>
              )}
            </span>
            <span className="mt-0.5 block text-xs font-bold text-slate-900">
              {formatDisplayDate(returnKey)}
            </span>
          </button>
          <div className="mt-2 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
            <label htmlFor="detail-return-time" className="sr-only">
              Return time
            </label>
            <select
              id="detail-return-time"
              aria-label="Return time"
              value={returnTime}
              onChange={(e) => handleReturnTimeChange(e.target.value)}
              className="w-full h-8 px-2 text-xs bg-white border border-slate-300 rounded-md text-slate-800"
            >
              {returnTimeOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Live Duration + Quick Presets */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
          <Calendar className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
          <span>{durationSummary.label}</span>
          {durationSummary.discountPct > 0 && (
            <Sparkles className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {DURATION_PRESETS.map((preset) => {
            const active =
              durationSummary.valid &&
              diffCalendarDays(pickupKey, returnKey) === preset.days;
            return (
              <button
                key={preset.days}
                type="button"
                onClick={() => handleApplyPreset(preset.days)}
                className={`px-2 py-1 text-[11px] font-semibold rounded-md border transition-colors cursor-pointer ${
                  active
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Interactive Month Grid */}
      <div className="border border-slate-200 rounded-xl bg-white p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handlePrevMonth}
            disabled={!canGoPrevMonth}
            aria-label="Previous month"
            className="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>

          <div className="text-center">
            <h3 className="text-sm font-bold text-slate-900">
              {formatMonthYearLabel(visibleYear, visibleMonth0)}
            </h3>
            <p className="text-[11px] text-slate-500">
              {selectionMode === 'return'
                ? 'Click a return date on the calendar'
                : 'Click a date to set pickup, then return'}
            </p>
          </div>

          <button
            type="button"
            onClick={handleNextMonth}
            disabled={!canGoNextMonth}
            aria-label="Next month"
            className="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center" aria-hidden="true">
          {WEEKDAYS.map((day) => (
            <span
              key={day}
              className="py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500"
            >
              {day}
            </span>
          ))}
        </div>

        <div
          role="grid"
          aria-label={`Rental calendar for ${formatMonthYearLabel(visibleYear, visibleMonth0)}`}
          className="grid grid-cols-7 gap-1"
          onMouseLeave={() => setHoverDateKey(null)}
        >
          {monthCells.map((cell) => {
            const isSelectedEdge = cell.isSelectedStart || cell.isSelectedEnd;
            let cellStyle =
              'bg-white text-slate-800 hover:bg-blue-50 hover:text-blue-800 border-transparent';

            if (isSelectedEdge) {
              cellStyle = 'bg-blue-700 text-white font-bold border-blue-700 shadow-xs';
            } else if (cell.isBooked) {
              cellStyle =
                'bg-rose-50 text-rose-500 line-through border-rose-200 cursor-not-allowed';
            } else if (cell.isPast || cell.isBeyondLimit) {
              cellStyle = 'bg-transparent text-slate-300 border-transparent cursor-not-allowed';
            } else if (cell.isInRange) {
              cellStyle = 'bg-blue-50 text-blue-900 font-semibold border-blue-200';
            } else if (cell.isInHoverPreview) {
              cellStyle = 'bg-blue-50/70 text-blue-800 border-blue-200 border-dashed';
            } else if (!cell.isCurrentMonth) {
              cellStyle =
                'bg-slate-50/60 text-slate-500 hover:bg-blue-50 hover:text-blue-800 border-transparent';
            }

            const todayRing =
              cell.isToday && !isSelectedEdge && !cell.isBooked
                ? 'ring-1 ring-blue-500'
                : '';

            return (
              <button
                key={cell.dateKey}
                type="button"
                disabled={cell.isDisabled}
                data-date={cell.dateKey}
                aria-label={formatAccessibleDayLabel(cell.dateKey, cell)}
                aria-pressed={isSelectedEdge}
                onClick={() => handleDaySelect(cell)}
                onMouseEnter={() => {
                  if (!cell.isDisabled && selectionMode === 'return') {
                    setHoverDateKey(cell.dateKey);
                  }
                }}
                className={`relative h-9 rounded-lg border text-xs tabular-nums transition-colors flex items-center justify-center ${cellStyle} ${todayRing} ${
                  cell.isDisabled ? '' : 'cursor-pointer'
                }`}
              >
                <span>{cell.dayNumber}</span>
                {cell.isPartiallyBooked && !isSelectedEdge && !cell.isDisabled && (
                  <span
                    title="Partial booking on this day — select exact turnaround time"
                    className="absolute bottom-1 w-1 h-1 rounded-full bg-amber-500"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Compact Legend */}
        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-blue-700 inline-block" aria-hidden="true" />
            Selected
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-sm bg-blue-100 border border-blue-300 inline-block"
              aria-hidden="true"
            />
            Rental range
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-sm bg-rose-100 border border-rose-300 inline-block"
              aria-hidden="true"
            />
            Booked
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-sm ring-1 ring-blue-500 bg-white inline-block"
              aria-hidden="true"
            />
            Today
          </span>
        </div>
      </div>

      {overlapMessage && (
        <p
          role="alert"
          className="px-3 py-2 text-xs bg-red-50 border border-red-200 text-red-800 rounded-lg"
        >
          {overlapMessage}
        </p>
      )}
    </div>
  );
}
