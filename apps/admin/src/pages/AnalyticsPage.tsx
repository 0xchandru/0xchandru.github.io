import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Badge, Button, Card, StatePanel } from '../components/ui/Primitives.js';
import { RefreshIcon } from '../components/ui/Icons.js';
import { adminApi } from '../lib/apiClient.js';

export function AnalyticsPage() {
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [seriesMetric, setSeriesMetric] = useState<'combined' | 'pageViews' | 'interactions'>(
    'combined',
  );

  const query = useQuery({
    queryKey: ['admin', 'analytics', days],
    queryFn: () => adminApi.getAnalytics(days),
  });

  if (query.isLoading) {
    return <StatePanel kind="loading" title="Loading aggregate analytics..." />;
  }

  if (query.isError) {
    return (
      <StatePanel
        kind="error"
        title="Unable to load analytics"
        message={query.error.message}
        action={
          <Button size="sm" variant="secondary" onClick={() => void query.refetch()}>
            Retry
          </Button>
        }
      />
    );
  }

  const data = query.data!;
  const seriesValues = data.dailySeries.map((d) =>
    seriesMetric === 'pageViews'
      ? d.pageViews
      : seriesMetric === 'interactions'
        ? d.interactions
        : d.pageViews + d.interactions,
  );
  const maxDaily = Math.max(1, ...seriesValues);

  const kpis = [
    { label: 'Total Events', value: data.totals.totalEvents },
    { label: 'Page Views', value: data.totals.pageViews },
    { label: 'Project Views', value: data.totals.projectViews },
    { label: 'GitHub Clicks', value: data.totals.githubClicks },
    { label: 'Live Demo Clicks', value: data.totals.liveClicks },
    { label: 'Resume Downloads', value: data.totals.resumeDownloads },
    { label: 'Social Clicks', value: data.totals.socialClicks },
    { label: 'Contact Submissions', value: data.totals.contactSubmits },
  ];

  // Build crisp responsive SVG chart coordinates when series data exists
  const chartW = 720;
  const chartH = 200;
  const padX = 24;
  const padY = 18;
  const innerW = chartW - padX * 2;
  const innerH = chartH - padY * 2;
  const pts = data.dailySeries.map((row, idx) => {
    const val = seriesValues[idx] ?? 0;
    const x =
      data.dailySeries.length <= 1
        ? padX + innerW / 2
        : padX + (idx / (data.dailySeries.length - 1)) * innerW;
    const y = padY + innerH - (val / maxDaily) * innerH;
    return { x, y, val, day: row.day };
  });

  const linePath = pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath =
    pts.length > 0
      ? `${linePath} L ${pts[pts.length - 1]!.x.toFixed(1)} ${(padY + innerH).toFixed(1)} L ${pts[0]!.x.toFixed(1)} ${(padY + innerH).toFixed(1)} Z`
      : '';

  return (
    <div className="space-y-6">
      {/* Control bar matching reference */}
      <div className="admin-surface rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Analytics window"
          >
            {([7, 30, 90] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setDays(w)}
                className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold transition ${
                  days === w
                    ? 'bg-[var(--accent)] text-white shadow-sm shadow-blue-600/25'
                    : 'bg-[var(--bg-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {w}D
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="info" dot>
              Last {data.windowDays} days
            </Badge>
            <Button
              size="sm"
              variant="primary"
              onClick={() => void query.refetch()}
              disabled={query.isFetching}
            >
              <RefreshIcon className={`h-3.5 w-3.5 ${query.isFetching ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </Button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--text-muted)]">
          <span>
            {new Date(data.fromDate).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })} →{' '}
            {new Date(data.toDate).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })} (IST)
            · {data.privacyMode}
          </span>
          <span className="font-mono">Source: {data.dataSource}</span>
        </div>
      </div>

      {data.totals.totalEvents === 0 ? (
        <StatePanel
          kind="empty"
          title={`No real analytics events recorded in the last ${days} days`}
          message="This view intentionally stays empty until real visitors browse the public site (DNT & opt-out choices are respected; no sample metrics are synthesized)."
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
            {kpis.map((item) => (
              <div key={item.label} className="admin-surface rounded-2xl p-4 sm:p-5">
                <p className="text-xs font-medium text-[var(--text-secondary)]">{item.label}</p>
                <p className="mt-2.5 font-mono text-2xl font-bold tracking-tight tabular-nums text-[var(--text-primary)] sm:text-3xl">
                  {item.value.toLocaleString()}
                </p>
              </div>
            ))}
          </div>

          <Card
            title="Traffic Trend"
            description="Daily performance across page views and portfolio interactions."
            actions={
              <div className="flex items-center gap-1 rounded-xl bg-[var(--bg-muted)] p-1 text-xs">
                {(
                  [
                    ['combined', 'All'],
                    ['pageViews', 'Views'],
                    ['interactions', 'Clicks'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSeriesMetric(key)}
                    className={`rounded-lg px-2.5 py-1 font-medium transition ${
                      seriesMetric === key
                        ? 'bg-[var(--accent)] text-white shadow-xs'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            }
          >
            {data.dailySeries.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">No daily activity yet.</p>
            ) : (
              <div className="space-y-4">
                <div className="w-full overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                  <svg
                    viewBox={`0 0 ${chartW} ${chartH}`}
                    className="h-48 w-full overflow-visible"
                    role="img"
                    aria-label="Daily analytics trend chart"
                  >
                    <defs>
                      <linearGradient id="analyticsAreaGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#2563eb" stopOpacity="0.38" />
                        <stop offset="100%" stopColor="#2563eb" stopOpacity="0.02" />
                      </linearGradient>
                    </defs>
                    {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                      const y = padY + innerH - t * innerH;
                      return (
                        <g key={t}>
                          <line
                            x1={padX}
                            x2={chartW - padX}
                            y1={y}
                            y2={y}
                            stroke="currentColor"
                            strokeOpacity={0.08}
                            strokeDasharray="3 4"
                          />
                          <text
                            x={4}
                            y={y + 3}
                            fill="currentColor"
                            opacity={0.45}
                            fontSize={10}
                            fontFamily="monospace"
                          >
                            {Math.round(maxDaily * t)}
                          </text>
                        </g>
                      );
                    })}
                    {pts.length > 1 ? (
                      <>
                        <path d={areaPath} fill="url(#analyticsAreaGrad)" />
                        <path
                          d={linePath}
                          fill="none"
                          stroke="#2563eb"
                          strokeWidth={2.5}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </>
                    ) : null}
                    {pts.map((p) => (
                      <g key={p.day}>
                        <circle
                          cx={p.x}
                          cy={p.y}
                          r={pts.length > 20 ? 3 : 4}
                          fill="#2563eb"
                          stroke="var(--bg-surface)"
                          strokeWidth={1.5}
                        >
                          <title>{`${p.day}: ${p.val}`}</title>
                        </circle>
                      </g>
                    ))}
                  </svg>
                </div>

                <div className="space-y-2">
                  {data.dailySeries.map((row) => {
                    const total = row.pageViews + row.interactions;
                    const pct = Math.max(4, Math.round((total / maxDaily) * 100));
                    return (
                      <div key={row.day} className="grid grid-cols-12 items-center gap-3 text-xs">
                        <span className="col-span-3 font-mono text-[var(--text-muted)] sm:col-span-2">
                          {row.day}
                        </span>
                        <div className="col-span-6 h-2.5 overflow-hidden rounded-full bg-[var(--bg-muted)] sm:col-span-8">
                          <div
                            className="h-full rounded-full bg-[var(--accent)]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="col-span-3 text-right font-mono tabular-nums text-[var(--text-secondary)] sm:col-span-2">
                          {row.pageViews}v · {row.interactions}c
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </Card>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card
              title="Popular Paths"
              description="Top visited routes inside the selected window."
            >
              {data.popularPaths.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">No path data yet.</p>
              ) : (
                <ul className="space-y-2.5 text-xs">
                  {data.popularPaths.map((p) => (
                    <li
                      key={p.path}
                      className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2.5 last:border-b-0 last:pb-0"
                    >
                      <span className="truncate font-mono font-medium">{p.path}</span>
                      <Badge tone="neutral">{p.count}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card
              title="Project Engagement"
              description="Views and outbound code/demo clicks per project slug."
            >
              {data.topProjects.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">No project interactions yet.</p>
              ) : (
                <ul className="space-y-2.5 text-xs">
                  {data.topProjects.map((proj) => (
                    <li
                      key={proj.projectSlug}
                      className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5 last:border-b-0 last:pb-0"
                    >
                      <span className="truncate font-mono font-semibold">{proj.projectSlug}</span>
                      <div className="flex flex-wrap gap-1.5">
                        <Badge tone="info">{proj.views} views</Badge>
                        <Badge tone="neutral">{proj.githubClicks} GH</Badge>
                        <Badge tone="neutral">{proj.liveClicks} Live</Badge>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card
              title="Top Referring Domains"
              description="Hostnames only (never full query URLs)."
            >
              {data.topReferrers.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  No external referrers recorded yet.
                </p>
              ) : (
                <ul className="space-y-2.5 text-xs">
                  {data.topReferrers.map((r) => (
                    <li
                      key={r.referrerHost}
                      className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2.5 last:border-b-0 last:pb-0"
                    >
                      <span className="truncate font-mono">{r.referrerHost}</span>
                      <Badge tone="neutral">{r.count}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card
              title="Device Categories"
              description="Coarse viewport bucket only; no OS/fingerprinting."
            >
              {data.deviceBreakdown.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">No device stats yet.</p>
              ) : (
                <ul className="space-y-2.5 text-xs">
                  {data.deviceBreakdown.map((d) => (
                    <li
                      key={d.deviceCategory}
                      className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2.5 last:border-b-0 last:pb-0"
                    >
                      <span className="font-medium capitalize">{d.deviceCategory}</span>
                      <Badge tone="neutral">{d.count}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
