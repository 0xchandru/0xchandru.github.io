import { useMemo, useState } from 'react';

function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(Math.round(n));
}

function formatShortDate(ymd: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd;
  const d = new Date(`${ymd}T00:00:00Z`);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

export interface TrendPoint {
  date: string;
  prevDate: string | null;
  value: number;
  prevValue: number | null;
}

export function TrendLineChart({
  points,
  valueFormatter = (v) => v.toLocaleString(),
}: {
  points: TrendPoint[];
  valueFormatter?: (v: number) => string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (points.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
        No trend data for this range.
      </div>
    );
  }

  // Single-Day Auto-Switch: side-by-side rounded bars for Today / Yesterday comparison
  if (points.length === 1) {
    const pt = points[0]!;
    const maxVal = Math.max(1, pt.value, pt.prevValue ?? 0);
    const curPct = Math.max(6, Math.round((pt.value / maxVal) * 100));
    const prevPct =
      pt.prevValue !== null ? Math.max(6, Math.round((pt.prevValue / maxVal) * 100)) : 0;

    return (
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-5">
        <div className="mx-auto flex h-44 max-w-sm items-end justify-center gap-10">
          <div className="flex h-full flex-col items-center justify-end gap-2">
            <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
              {valueFormatter(pt.value)}
            </span>
            <div className="flex h-32 w-16 items-end rounded-xl bg-[var(--bg-muted)] p-1">
              <div
                className="w-full rounded-lg bg-[var(--accent)] transition-all duration-300"
                style={{ height: `${curPct}%` }}
              />
            </div>
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">
              {formatShortDate(pt.date)}
            </span>
          </div>

          {pt.prevValue !== null ? (
            <div className="flex h-full flex-col items-center justify-end gap-2">
              <span className="font-mono text-xs font-semibold text-[var(--text-secondary)]">
                {valueFormatter(pt.prevValue)}
              </span>
              <div className="flex h-32 w-16 items-end rounded-xl bg-[var(--bg-muted)] p-1">
                <div
                  className="w-full rounded-lg bg-slate-500/55 transition-all duration-300"
                  style={{ height: `${prevPct}%` }}
                />
              </div>
              <span className="text-[11px] text-[var(--text-muted)]">
                {pt.prevDate ? formatShortDate(pt.prevDate) : 'Previous'}
              </span>
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  const W = 720;
  const H = 230;
  const padL = 40;
  const padR = 16;
  const padT = 18;
  const padB = 28;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;

  const maxVal = Math.max(1, ...points.map((p) => Math.max(p.value, p.prevValue ?? 0)));
  const niceMax = Math.ceil(maxVal * 1.12);

  const coords = points.map((p, idx) => {
    const x = padL + (idx / (points.length - 1)) * innerW;
    const y = padT + innerH - (p.value / niceMax) * innerH;
    const prevY = p.prevValue !== null ? padT + innerH - (p.prevValue / niceMax) * innerH : null;
    return { x, y, prevY, ...p };
  });

  const linePath = coords
    .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${coords[coords.length - 1]!.x.toFixed(1)} ${(padT + innerH).toFixed(1)} L ${coords[0]!.x.toFixed(1)} ${(padT + innerH).toFixed(1)} Z`;

  const hasPrev = coords.some((c) => c.prevY !== null);
  const prevPath = hasPrev
    ? coords
        .map(
          (c, i) =>
            `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${(c.prevY ?? padT + innerH).toFixed(1)}`,
        )
        .join(' ')
    : '';

  const tickCount = Math.min(6, points.length);
  const xTickIndices = Array.from({ length: tickCount }, (_, i) =>
    tickCount === 1 ? 0 : Math.round((i / (tickCount - 1)) * (points.length - 1)),
  );

  const hovered = hoverIdx !== null ? coords[hoverIdx] : null;
  const sliceW = innerW / points.length;

  return (
    <div className="relative w-full overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-52 w-full overflow-visible sm:h-60"
        onMouseLeave={() => setHoverIdx(null)}
        role="img"
        aria-label="Traffic trend line chart"
      >
        <defs>
          <linearGradient id="ga4AreaFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2563eb" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#2563eb" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const y = padT + innerH - t * innerH;
          return (
            <g key={t}>
              <line
                x1={padL}
                x2={W - padR}
                y1={y}
                y2={y}
                stroke="currentColor"
                strokeOpacity={0.09}
                strokeDasharray="3 4"
              />
              <text
                x={padL - 8}
                y={y + 3.5}
                textAnchor="end"
                fill="currentColor"
                opacity={0.5}
                fontSize={10}
                fontFamily="monospace"
              >
                {formatCompact(niceMax * t)}
              </text>
            </g>
          );
        })}

        {prevPath ? (
          <path
            d={prevPath}
            fill="none"
            stroke="currentColor"
            strokeOpacity={0.35}
            strokeWidth={1.75}
            strokeDasharray="4 4"
          />
        ) : null}

        <path d={areaPath} fill="url(#ga4AreaFill)" />
        <path
          d={linePath}
          fill="none"
          stroke="#2563eb"
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {points.length <= 14
          ? coords.map((c) => (
              <circle
                key={c.date}
                cx={c.x}
                cy={c.y}
                r={3.5}
                fill="#2563eb"
                stroke="var(--bg-canvas)"
                strokeWidth={1.5}
              />
            ))
          : null}

        {xTickIndices.map((idx) => {
          const c = coords[idx]!;
          return (
            <text
              key={`${c.date}-${idx}`}
              x={c.x}
              y={H - 6}
              textAnchor="middle"
              fill="currentColor"
              opacity={0.55}
              fontSize={10}
            >
              {formatShortDate(c.date)}
            </text>
          );
        })}

        {hovered ? (
          <g pointerEvents="none">
            <line
              x1={hovered.x}
              x2={hovered.x}
              y1={padT}
              y2={padT + innerH}
              stroke="#2563eb"
              strokeOpacity={0.45}
              strokeWidth={1.25}
            />
            <circle
              cx={hovered.x}
              cy={hovered.y}
              r={5}
              fill="#2563eb"
              stroke="#fff"
              strokeWidth={2}
            />
          </g>
        ) : null}

        {coords.map((c, idx) => (
          <rect
            key={`hit-${c.date}`}
            x={c.x - sliceW / 2}
            y={padT}
            width={Math.max(8, sliceW)}
            height={innerH}
            fill="transparent"
            onMouseEnter={() => setHoverIdx(idx)}
          />
        ))}
      </svg>

      {hovered ? (
        <div
          className="admin-overlay pointer-events-none absolute top-4 z-10 min-w-[155px] rounded-xl px-3 py-2 text-xs shadow-lg"
          style={
            hovered.x / W > 0.62
              ? { right: `${Math.max(4, ((W - hovered.x) / W) * 100 + 2)}%` }
              : { left: `${Math.max(6, (hovered.x / W) * 100 + 2)}%` }
          }
        >
          <p className="font-semibold text-[var(--text-primary)]">
            {formatShortDate(hovered.date)}
          </p>
          <div className="mt-1 flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
              <span className="h-2 w-2 rounded-full bg-blue-600" />
              Current
            </span>
            <span className="font-mono font-semibold text-[var(--text-primary)]">
              {valueFormatter(hovered.value)}
            </span>
          </div>
          {hovered.prevValue !== null ? (
            <div className="mt-0.5 flex items-center justify-between gap-4 text-[var(--text-muted)]">
              <span>Prev{hovered.prevDate ? ` (${formatShortDate(hovered.prevDate)})` : ''}</span>
              <span className="font-mono">{valueFormatter(hovered.prevValue)}</span>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

const DONUT_COLORS = ['#2563eb', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4', '#64748b'];

export function DonutChartCard({
  title,
  centerSubtitle = 'Total',
  slices,
  emptyLabel = 'No breakdown data in selected range.',
}: {
  title: string;
  centerSubtitle?: string;
  slices: Array<{ label: string; value: number }>;
  emptyLabel?: string;
}) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const normalized = useMemo(() => slices.filter((s) => s.value > 0).slice(0, 7), [slices]);
  const total = useMemo(() => normalized.reduce((sum, s) => sum + s.value, 0), [normalized]);

  const r = 56;
  const circ = 2 * Math.PI * r;
  const segments = useMemo(() => {
    if (total === 0) return [];
    let running = 0;
    return normalized.map((slice, idx) => {
      const frac = slice.value / total;
      const dashLen = frac * circ;
      const offset = -running * circ;
      running += frac;
      return {
        ...slice,
        idx,
        color: DONUT_COLORS[idx % DONUT_COLORS.length]!,
        dashLen,
        offset,
        pct: (frac * 100).toFixed(1),
      };
    });
  }, [normalized, total, circ]);

  return (
    <div className="admin-surface flex h-full flex-col rounded-2xl p-4 sm:p-5">
      <h3 className="text-sm font-semibold text-[var(--text-primary)]">{title}</h3>
      {total === 0 ? (
        <div className="mt-4 flex flex-1 items-center justify-center rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-xs text-[var(--text-muted)]">
          {emptyLabel}
        </div>
      ) : (
        <div className="mt-4 flex flex-1 flex-col items-center gap-4 sm:flex-row sm:items-center">
          <div className="relative h-36 w-36 shrink-0">
            <svg
              viewBox="0 0 144 144"
              className="h-full w-full -rotate-90"
              role="img"
              aria-label={title}
            >
              {segments.map((seg) => {
                const isActive = activeIndex === seg.idx;

                return (
                  <circle
                    key={seg.label}
                    cx="72"
                    cy="72"
                    r={r}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth={isActive ? 21 : 18}
                    strokeDasharray={`${seg.dashLen} ${circ}`}
                    strokeDashoffset={seg.offset}
                    className="cursor-pointer transition-all duration-150"
                    onMouseEnter={() => setActiveIndex(seg.idx)}
                    onMouseLeave={() => setActiveIndex(null)}
                  />
                );
              })}
            </svg>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-4 text-center">
              {activeIndex !== null && normalized[activeIndex] ? (
                <>
                  <span className="font-mono text-base font-bold text-[var(--text-primary)]">
                    {((normalized[activeIndex]!.value / total) * 100).toFixed(1)}%
                  </span>
                  <span className="max-w-[78px] truncate text-[10px] text-[var(--text-muted)]">
                    {normalized[activeIndex]!.label}
                  </span>
                </>
              ) : (
                <>
                  <span className="font-mono text-lg font-bold text-[var(--text-primary)]">
                    {total.toLocaleString()}
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)]">{centerSubtitle}</span>
                </>
              )}
            </div>
          </div>

          <ul className="w-full min-w-0 flex-1 space-y-1.5 text-xs">
            {segments.map((seg) => {
              const isActive = activeIndex === seg.idx;
              return (
                <li
                  key={seg.label}
                  onMouseEnter={() => setActiveIndex(seg.idx)}
                  onMouseLeave={() => setActiveIndex(null)}
                  className={`flex items-center justify-between gap-2 rounded-lg px-2 py-1 transition ${
                    isActive ? 'bg-[var(--bg-muted)]' : ''
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: seg.color }}
                    />
                    <span className="truncate font-medium text-[var(--text-primary)]">
                      {seg.label}
                    </span>
                  </span>
                  <span className="shrink-0 font-mono tabular-nums text-[var(--text-secondary)]">
                    <strong className="text-[var(--text-primary)]">
                      {seg.value.toLocaleString()}
                    </strong>{' '}
                    <span className="text-[var(--text-muted)]">({seg.pct}%)</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

export function HorizontalBarList({
  title,
  items,
  emptyLabel = 'No items recorded in this range.',
  barColorClass = 'bg-[var(--accent)]',
  onSelect,
}: {
  title: string;
  items: Array<{
    key?: string;
    label: string;
    subLabel?: string;
    value: number;
    rightLabel: string;
  }>;
  emptyLabel?: string;
  barColorClass?: string;
  onSelect?: (label: string) => void;
}) {
  const maxVal = Math.max(1, ...items.map((i) => i.value));

  return (
    <div className="admin-surface flex h-full flex-col rounded-2xl p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">{title}</h3>
        {items.length > 0 ? (
          <span className="font-mono text-[10px] text-[var(--text-muted)]">
            {items.length} items
          </span>
        ) : null}
      </div>

      {items.length === 0 ? (
        <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-xs text-[var(--text-muted)]">
          {emptyLabel}
        </div>
      ) : (
        <div className="admin-scroll-area max-h-[300px] space-y-2.5 pr-1">
          {items.map((item, idx) => {
            const pct = Math.max(2, (item.value / maxVal) * 100);
            return (
              <button
                key={item.key || `${item.label}-${idx}`}
                type="button"
                disabled={!onSelect}
                onClick={() => onSelect?.(item.label)}
                className={`block w-full rounded-lg p-1 text-left transition ${
                  onSelect ? 'hover:bg-[var(--bg-surface-hover)] cursor-pointer' : 'cursor-default'
                }`}
              >
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="min-w-0 truncate font-medium text-[var(--text-primary)]">
                    {item.label}
                  </span>
                  <span className="shrink-0 font-mono text-[11px] font-semibold tabular-nums text-[var(--text-primary)]">
                    {item.rightLabel}
                  </span>
                </div>
                {item.subLabel ? (
                  <p className="mt-0.5 truncate text-[10px] text-[var(--text-muted)]">
                    {item.subLabel}
                  </p>
                ) : null}
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-muted)]">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${barColorClass}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function RealtimeMinuteChart({
  perMinute,
}: {
  perMinute: Array<{
    minutesAgo: number;
    activeUsers: number;
    pageViews: number;
    eventCount: number;
  }>;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const maxActive = Math.max(1, ...perMinute.map((m) => m.activeUsers));
  const activeHover = hoverIdx !== null ? perMinute[hoverIdx] : null;

  return (
    <div className="admin-surface flex h-full flex-col justify-between rounded-2xl p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">Users Per Minute</h3>
        {activeHover ? (
          <span className="font-mono text-[11px] text-[var(--text-secondary)]">
            {activeHover.minutesAgo === 0 ? 'Now' : `${activeHover.minutesAgo}m ago`} ·{' '}
            {activeHover.activeUsers} active · {activeHover.pageViews} views ·{' '}
            {activeHover.eventCount} events
          </span>
        ) : null}
      </div>

      <div className="mt-6 flex h-36 items-end gap-1" onMouseLeave={() => setHoverIdx(null)}>
        {perMinute.map((m, idx) => {
          const isEmpty = m.activeUsers === 0;
          const heightPct = isEmpty
            ? 4
            : Math.max(8, Math.round((m.activeUsers / maxActive) * 100));
          return (
            <button
              key={m.minutesAgo}
              type="button"
              onMouseEnter={() => setHoverIdx(idx)}
              aria-label={`${m.minutesAgo}m ago: ${m.activeUsers} active users`}
              className="group flex h-full flex-1 items-end"
            >
              <span
                className={`w-full rounded-t-sm transition-all ${
                  isEmpty
                    ? 'bg-[var(--border-subtle)] group-hover:bg-[var(--border-strong)]'
                    : 'bg-emerald-500 group-hover:bg-emerald-400'
                }`}
                style={{ height: `${heightPct}%` }}
              />
            </button>
          );
        })}
      </div>

      <div className="mt-2 flex items-center justify-between text-[11px] text-[var(--text-muted)]">
        <span>30m ago</span>
        <span>15m ago</span>
        <span>Now</span>
      </div>
    </div>
  );
}
