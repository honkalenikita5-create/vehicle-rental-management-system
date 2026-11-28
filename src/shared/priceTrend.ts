import type { PriceDayType, PriceHistoryPoint, PriceTrendSummary } from './types.ts';

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededUnit(seed: number, step: number): number {
  const x = Math.sin(seed * 0.001 + step * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

export function formatIsoDateUTC(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getLastNDatesUTC(days = 30, referenceDate = new Date()): string[] {
  const endUtc = new Date(
    Date.UTC(referenceDate.getUTCFullYear(), referenceDate.getUTCMonth(), referenceDate.getUTCDate()),
  );
  const dates: string[] = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(endUtc);
    d.setUTCDate(endUtc.getUTCDate() - i);
    dates.push(formatIsoDateUTC(d));
  }
  return dates;
}

export function classifyDayTypeFromDate(isoDate: string, multiplier: number): PriceDayType {
  if (multiplier >= 1.075) return 'Peak';
  const d = new Date(`${isoDate}T00:00:00Z`);
  const day = d.getUTCDay();
  if (day === 0 || day === 5 || day === 6) {
    return 'Weekend';
  }
  return 'Weekday';
}

export function generate30DayPriceSeries(
  vehicleId: string,
  currentPricePerDay: number,
  referenceDate = new Date(),
): PriceHistoryPoint[] {
  const basePrice = Math.max(100, Math.round(Number(currentPricePerDay) || 1000));
  const stepUnit = basePrice < 1000 ? 5 : 10;
  const seed = hashString(vehicleId);
  const dates = getLastNDatesUTC(30, referenceDate);

  // Choose 2 deterministic demand peak windows per vehicle so each chart tells a distinct story
  const peakDayA = 7 + (seed % 7);
  const peakDayB = 18 + ((seed >>> 4) % 7);
  const phase = ((seed >>> 8) % 100) / 100;

  return dates.map((dateStr, idx) => {
    // Today (last day) always reflects the current active daily rate
    if (idx === dates.length - 1) {
      return {
        date: dateStr,
        pricePerDay: basePrice,
        dayType: classifyDayTypeFromDate(dateStr, 1),
      };
    }

    const d = new Date(`${dateStr}T00:00:00Z`);
    const dow = d.getUTCDay();
    const isWeekend = dow === 0 || dow === 5 || dow === 6;
    const isMidweekDip = dow === 2 || dow === 3;

    const wave = Math.sin((idx / 30) * Math.PI * 2 + phase * Math.PI * 2) * 0.035;
    const noise = (seededUnit(seed, idx + 1) - 0.5) * 0.045;
    const weekendFactor = isWeekend ? 0.055 : isMidweekDip ? -0.045 : -0.01;

    let peakBoost = 0;
    if (idx === peakDayA || idx === peakDayA + 1) peakBoost = 0.085;
    if (idx === peakDayB || idx === peakDayB + 1) peakBoost = 0.095;

    const rawMultiplier = 1 + wave + noise + weekendFactor + peakBoost;
    const clampedMultiplier = Math.max(0.84, Math.min(1.18, rawMultiplier));
    const roundedPrice = Math.max(
      100,
      Math.round((basePrice * clampedMultiplier) / stepUnit) * stepUnit,
    );

    return {
      date: dateStr,
      pricePerDay: roundedPrice,
      dayType: classifyDayTypeFromDate(dateStr, clampedMultiplier),
    };
  });
}

export function summarizePriceTrend(points: PriceHistoryPoint[]): PriceTrendSummary {
  if (points.length === 0) {
    return {
      currentPrice: 0,
      minPrice: 0,
      maxPrice: 0,
      averagePrice: 0,
      changeAmount: 0,
      changePct: 0,
      trendDirection: 'flat',
    };
  }

  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  const firstPrice = sorted[0].pricePerDay;
  const currentPrice = sorted[sorted.length - 1].pricePerDay;

  let minPrice = Infinity;
  let maxPrice = -Infinity;
  let sum = 0;

  for (const pt of sorted) {
    if (pt.pricePerDay < minPrice) minPrice = pt.pricePerDay;
    if (pt.pricePerDay > maxPrice) maxPrice = pt.pricePerDay;
    sum += pt.pricePerDay;
  }

  const averagePrice = Math.round(sum / sorted.length);
  const changeAmount = Math.round(currentPrice - firstPrice);
  const changePct =
    firstPrice > 0 ? Number((((currentPrice - firstPrice) / firstPrice) * 100).toFixed(1)) : 0;

  const trendDirection: PriceTrendSummary['trendDirection'] =
    changeAmount > 0 ? 'up' : changeAmount < 0 ? 'down' : 'flat';

  return {
    currentPrice,
    minPrice,
    maxPrice,
    averagePrice,
    changeAmount,
    changePct,
    trendDirection,
  };
}
