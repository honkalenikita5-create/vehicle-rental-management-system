import { useEffect, useId, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { Minus, TrendingDown, TrendingUp } from 'lucide-react';
import { formatINR } from '../shared/validation.ts';
import type { PriceHistoryPoint, PriceTrendSummary } from '../shared/types.ts';

interface PriceTrendChartProps {
  vehicleName: string;
  points: PriceHistoryPoint[];
  summary: PriceTrendSummary | null;
  loading?: boolean;
  error?: string | null;
}

interface ParsedPoint extends PriceHistoryPoint {
  dateObj: Date;
}

const MARGIN = { top: 18, right: 16, bottom: 30, left: 60 };
const CHART_HEIGHT = 240;

const parseUtcDate = d3.utcParse('%Y-%m-%d');
const formatShortUtcDate = d3.utcFormat('%d %b');
const formatFullUtcDate = d3.utcFormat('%d %b %Y');

export function PriceTrendChart({
  vehicleName,
  points,
  summary,
  loading = false,
  error = null,
}: PriceTrendChartProps) {
  const gradientId = useId().replace(/:/g, '');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const [containerWidth, setContainerWidth] = useState(640);
  const [hovered, setHovered] = useState<{
    point: ParsedPoint;
    x: number;
    y: number;
  } | null>(null);

  const parsedPoints = useMemo<ParsedPoint[]>(() => {
    return points
      .map((pt) => {
        const parsed = parseUtcDate(pt.date);
        return parsed ? { ...pt, dateObj: parsed } : null;
      })
      .filter((pt): pt is ParsedPoint => pt !== null)
      .sort((a, b) => a.dateObj.getTime() - b.dateObj.getTime());
  }, [points]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const next = Math.floor(el.getBoundingClientRect().width);
      if (next > 0) {
        setContainerWidth(next);
      }
    };

    updateWidth();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => updateWidth());
    observer.observe(el);
    return () => observer.disconnect();
  }, [loading, error, parsedPoints.length]);

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || parsedPoints.length === 0) return;

    const width = Math.max(220, containerWidth);
    const leftMargin = width < 420 ? 50 : MARGIN.left;
    const height = CHART_HEIGHT;
    const innerWidth = Math.max(120, width - leftMargin - MARGIN.right);
    const innerHeight = Math.max(100, height - MARGIN.top - MARGIN.bottom);

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();
    svg
      .attr('viewBox', `0 0 ${width} ${height}`)
      .attr('width', width)
      .attr('height', height);

    const defs = svg.append('defs');
    const areaGradient = defs
      .append('linearGradient')
      .attr('id', gradientId)
      .attr('x1', '0%')
      .attr('y1', '0%')
      .attr('x2', '0%')
      .attr('y2', '100%');
    areaGradient
      .append('stop')
      .attr('offset', '0%')
      .attr('stop-color', '#1d4ed8')
      .attr('stop-opacity', 0.18);
    areaGradient
      .append('stop')
      .attr('offset', '100%')
      .attr('stop-color', '#1d4ed8')
      .attr('stop-opacity', 0.0);

    const g = svg
      .append('g')
      .attr('transform', `translate(${leftMargin},${MARGIN.top})`);

    const dateExtent = d3.extent(parsedPoints, (d) => d.dateObj) as [Date, Date];
    const xScale = d3.scaleUtc().domain(dateExtent).range([0, innerWidth]);

    const minVal = d3.min(parsedPoints, (d) => d.pricePerDay) ?? 0;
    const maxVal = d3.max(parsedPoints, (d) => d.pricePerDay) ?? 1000;
    const span = Math.max(50, maxVal - minVal);
    const pad = Math.max(30, Math.round(span * 0.25));
    const yMin = Math.max(0, Math.floor((minVal - pad) / 50) * 50);
    const yMax = Math.ceil((maxVal + pad) / 50) * 50;

    const yScale = d3.scaleLinear().domain([yMin, yMax]).nice(4).range([innerHeight, 0]);

    // Horizontal gridlines
    const yTicks = yScale.ticks(4);
    g.append('g')
      .attr('class', 'price-grid')
      .selectAll('line')
      .data(yTicks)
      .join('line')
      .attr('x1', 0)
      .attr('x2', innerWidth)
      .attr('y1', (d) => yScale(d))
      .attr('y2', (d) => yScale(d))
      .attr('stroke', '#e2e8f0')
      .attr('stroke-dasharray', '3,3');

    // Y axis
    const yAxis = d3
      .axisLeft(yScale)
      .ticks(4)
      .tickSize(0)
      .tickPadding(10)
      .tickFormat((d) => `₹${Number(d).toLocaleString('en-IN')}`);

    const yAxisGroup = g.append('g').call(yAxis);
    yAxisGroup.select('.domain').remove();
    yAxisGroup
      .selectAll('text')
      .attr('fill', '#64748b')
      .attr('font-size', '11px')
      .style('font-variant-numeric', 'tabular-nums');

    // X axis
    const xTickCount = Math.min(6, Math.max(3, Math.floor(innerWidth / 95)));
    const xAxis = d3
      .axisBottom(xScale)
      .ticks(xTickCount)
      .tickSize(0)
      .tickPadding(10)
      .tickFormat((d) => formatShortUtcDate(d as Date));

    const xAxisGroup = g
      .append('g')
      .attr('transform', `translate(0,${innerHeight})`)
      .call(xAxis);
    xAxisGroup.select('.domain').attr('stroke', '#cbd5e1');
    xAxisGroup
      .selectAll('text')
      .attr('fill', '#64748b')
      .attr('font-size', '11px')
      .style('font-variant-numeric', 'tabular-nums');

    // Area fill under the line
    const areaGenerator = d3
      .area<ParsedPoint>()
      .x((d) => xScale(d.dateObj))
      .y0(innerHeight)
      .y1((d) => yScale(d.pricePerDay))
      .curve(d3.curveMonotoneX);

    g.append('path')
      .datum(parsedPoints)
      .attr('fill', `url(#${gradientId})`)
      .attr('d', areaGenerator);

    // Primary D3 line
    const lineGenerator = d3
      .line<ParsedPoint>()
      .x((d) => xScale(d.dateObj))
      .y((d) => yScale(d.pricePerDay))
      .curve(d3.curveMonotoneX);

    g.append('path')
      .datum(parsedPoints)
      .attr('fill', 'none')
      .attr('stroke', '#1d4ed8')
      .attr('stroke-width', 2.25)
      .attr('stroke-linecap', 'round')
      .attr('stroke-linejoin', 'round')
      .attr('d', lineGenerator);

    // Reference points: 30-day low, 30-day high, and latest point
    const minPoint = parsedPoints.reduce((acc, p) => (p.pricePerDay < acc.pricePerDay ? p : acc), parsedPoints[0]);
    const maxPoint = parsedPoints.reduce((acc, p) => (p.pricePerDay > acc.pricePerDay ? p : acc), parsedPoints[0]);
    const latestPoint = parsedPoints[parsedPoints.length - 1];

    if (minPoint !== maxPoint) {
      g.append('circle')
        .attr('cx', xScale(minPoint.dateObj))
        .attr('cy', yScale(minPoint.pricePerDay))
        .attr('r', 3.5)
        .attr('fill', '#059669')
        .attr('stroke', '#ffffff')
        .attr('stroke-width', 1.5);

      g.append('circle')
        .attr('cx', xScale(maxPoint.dateObj))
        .attr('cy', yScale(maxPoint.pricePerDay))
        .attr('r', 3.5)
        .attr('fill', '#d97706')
        .attr('stroke', '#ffffff')
        .attr('stroke-width', 1.5);
    }

    g.append('circle')
      .attr('cx', xScale(latestPoint.dateObj))
      .attr('cy', yScale(latestPoint.pricePerDay))
      .attr('r', 4.5)
      .attr('fill', '#1d4ed8')
      .attr('stroke', '#ffffff')
      .attr('stroke-width', 2);

    // Interactive hover elements
    const hoverLine = g
      .append('line')
      .attr('y1', 0)
      .attr('y2', innerHeight)
      .attr('stroke', '#94a3b8')
      .attr('stroke-width', 1)
      .attr('stroke-dasharray', '3,3')
      .style('opacity', 0);

    const hoverDot = g
      .append('circle')
      .attr('r', 5)
      .attr('fill', '#1d4ed8')
      .attr('stroke', '#ffffff')
      .attr('stroke-width', 2)
      .style('opacity', 0);

    const bisectDate = d3.bisector<ParsedPoint, Date>((d) => d.dateObj).center;

    const handlePointerMove = (event: MouseEvent | TouchEvent) => {
      const [mx] = d3.pointer(event);
      const hoveredDate = xScale.invert(Math.max(0, Math.min(innerWidth, mx)));
      const idx = bisectDate(parsedPoints, hoveredDate);
      const pt = parsedPoints[Math.max(0, Math.min(parsedPoints.length - 1, idx))];
      if (!pt) return;

      const px = xScale(pt.dateObj);
      const py = yScale(pt.pricePerDay);

      hoverLine.attr('x1', px).attr('x2', px).style('opacity', 1);
      hoverDot.attr('cx', px).attr('cy', py).style('opacity', 1);

      setHovered({
        point: pt,
        x: leftMargin + px,
        y: MARGIN.top + py,
      });
    };

    const handlePointerLeave = () => {
      hoverLine.style('opacity', 0);
      hoverDot.style('opacity', 0);
      setHovered(null);
    };

    g.append('rect')
      .attr('width', innerWidth)
      .attr('height', innerHeight)
      .attr('fill', 'transparent')
      .style('cursor', 'crosshair')
      .on('mousemove', handlePointerMove)
      .on('touchmove', handlePointerMove)
      .on('mouseleave', handlePointerLeave);
  }, [parsedPoints, containerWidth, gradientId]);

  const tooltipLeft = hovered
    ? Math.max(8, Math.min(containerWidth - 156, hovered.x - 74))
    : 0;

  return (
    <section
      aria-labelledby="price-trend-heading"
      className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="price-trend-heading" className="text-base font-semibold text-slate-900">
            30-Day Rental Price Trend
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Daily rate movement over the last 30 days for {vehicleName}
          </p>
        </div>

        {summary && (
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold tabular-nums">
            {summary.trendDirection === 'up' && (
              <>
                <TrendingUp className="w-4 h-4 text-amber-600" aria-hidden="true" />
                <span className="text-amber-700">
                  +{summary.changePct.toFixed(1)}% vs 30d ago
                </span>
              </>
            )}
            {summary.trendDirection === 'down' && (
              <>
                <TrendingDown className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                <span className="text-emerald-700">
                  {summary.changePct.toFixed(1)}% vs 30d ago
                </span>
              </>
            )}
            {summary.trendDirection === 'flat' && (
              <>
                <Minus className="w-4 h-4 text-slate-500" aria-hidden="true" />
                <span className="text-slate-600">Stable vs 30d ago</span>
              </>
            )}
          </div>
        )}
      </div>

      {summary && (
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-3 border-y border-slate-100 text-sm">
          <div>
            <dt className="text-xs text-slate-500">Current Rate</dt>
            <dd className="font-semibold text-slate-900 tabular-nums mt-0.5">
              {formatINR(summary.currentPrice)}/day
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">30-Day Average</dt>
            <dd className="font-semibold text-slate-900 tabular-nums mt-0.5">
              {formatINR(summary.averagePrice)}/day
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">30-Day Low</dt>
            <dd className="font-semibold text-emerald-700 tabular-nums mt-0.5">
              {formatINR(summary.minPrice)}/day
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">30-Day High</dt>
            <dd className="font-semibold text-amber-700 tabular-nums mt-0.5">
              {formatINR(summary.maxPrice)}/day
            </dd>
          </div>
        </dl>
      )}

      {loading ? (
        <div className="h-[240px] rounded-lg bg-slate-100 animate-pulse" />
      ) : error ? (
        <div className="p-4 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
          {error}
        </div>
      ) : parsedPoints.length === 0 ? (
        <div className="p-4 text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg">
          No 30-day price history available for this vehicle yet.
        </div>
      ) : (
        <div ref={containerRef} className="relative w-full select-none">
          <svg
            ref={svgRef}
            role="img"
            aria-label={`30-day rental price trend chart for ${vehicleName}${
              summary
                ? `, ranging from ${formatINR(summary.minPrice)} to ${formatINR(summary.maxPrice)} per day`
                : ''
            }`}
            className="w-full h-auto block overflow-visible"
          />

          {hovered && (
            <div
              role="status"
              style={{ left: `${tooltipLeft}px`, top: '4px' }}
              className="absolute z-10 pointer-events-none bg-slate-900 text-white rounded-lg px-3 py-2 shadow-lg text-xs min-w-[144px]"
            >
              <p className="text-[11px] text-slate-300">
                {formatFullUtcDate(hovered.point.dateObj)} · {hovered.point.dayType}
              </p>
              <p className="font-bold text-white tabular-nums mt-0.5">
                {formatINR(hovered.point.pricePerDay)} / day
              </p>
            </div>
          )}

          <div className="mt-2 flex flex-wrap items-center gap-4 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-blue-700 inline-block" aria-hidden="true" />
              Daily Rate (INR)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-600 inline-block" aria-hidden="true" />
              30-Day Low
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-amber-600 inline-block" aria-hidden="true" />
              30-Day High
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
