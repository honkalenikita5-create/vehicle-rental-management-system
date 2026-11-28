import test from 'node:test';
import assert from 'node:assert/strict';
import { generate30DayPriceSeries, summarizePriceTrend } from './priceTrend.ts';
import type { PriceHistoryPoint } from './types.ts';

test('generate30DayPriceSeries returns 30 sorted chronological days ending at exact current price', () => {
  const ref = new Date('2026-06-15T10:30:00Z');
  const series = generate30DayPriceSeries('veh-01', 1850, ref);

  assert.equal(series.length, 30);
  assert.equal(series[0].date, '2026-05-17');
  assert.equal(series[29].date, '2026-06-15');
  assert.equal(series[29].pricePerDay, 1850);

  for (let i = 1; i < series.length; i += 1) {
    assert.ok(series[i].date > series[i - 1].date, 'dates must be strictly ascending');
    assert.ok(series[i].pricePerDay > 0, 'prices must be positive');
    assert.ok(['Weekday', 'Weekend', 'Peak'].includes(series[i].dayType));
  }

  // Deterministic output for identical inputs
  const repeat = generate30DayPriceSeries('veh-01', 1850, ref);
  assert.deepEqual(series, repeat);

  // Distinct vehicles produce distinct historical price curves
  const other = generate30DayPriceSeries('veh-02', 3600, ref);
  assert.notEqual(series[5].pricePerDay / 1850, other[5].pricePerDay / 3600);
});

test('summarizePriceTrend computes min, max, average, delta, and trend direction accurately', () => {
  const rising: PriceHistoryPoint[] = [
    { date: '2026-05-01', pricePerDay: 2000, dayType: 'Weekday' },
    { date: '2026-05-02', pricePerDay: 2100, dayType: 'Weekend' },
    { date: '2026-05-03', pricePerDay: 2500, dayType: 'Peak' },
  ];
  const risingSummary = summarizePriceTrend(rising);
  assert.equal(risingSummary.currentPrice, 2500);
  assert.equal(risingSummary.minPrice, 2000);
  assert.equal(risingSummary.maxPrice, 2500);
  assert.equal(risingSummary.averagePrice, 2200);
  assert.equal(risingSummary.changeAmount, 500);
  assert.equal(risingSummary.changePct, 25);
  assert.equal(risingSummary.trendDirection, 'up');

  const falling: PriceHistoryPoint[] = [
    { date: '2026-05-03', pricePerDay: 1800, dayType: 'Weekday' },
    { date: '2026-05-01', pricePerDay: 2000, dayType: 'Weekend' },
  ];
  const fallingSummary = summarizePriceTrend(falling);
  assert.equal(fallingSummary.currentPrice, 1800);
  assert.equal(fallingSummary.changeAmount, -200);
  assert.equal(fallingSummary.changePct, -10);
  assert.equal(fallingSummary.trendDirection, 'down');

  const flat: PriceHistoryPoint[] = [
    { date: '2026-05-01', pricePerDay: 1500, dayType: 'Weekday' },
    { date: '2026-05-02', pricePerDay: 1500, dayType: 'Weekday' },
  ];
  assert.equal(summarizePriceTrend(flat).trendDirection, 'flat');
  assert.equal(summarizePriceTrend([]).currentPrice, 0);
});
