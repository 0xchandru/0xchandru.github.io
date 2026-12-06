import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Badge, Button, Card, StatePanel } from '../components/ui/Primitives.js';
import { AnalyticsSkeleton } from '../components/ui/Skeletons.js';
import { DownloadIcon, RefreshIcon } from '../components/ui/Icons.js';
import { adminApi } from '../lib/apiClient.js';

export function AnalyticsPage() {
  const [days, setDays] = useState<1 | 7 | 30 | 90>(30);
  const [seriesMetric, setSeriesMetric] = useState<'combined' | 'pageViews' | 'interactions'>(
    'combined',
  );
  const [livePolling, setLivePolling] = useState(true);

  const query = useQuery({
    queryKey: ['admin', 'analytics', days],
    queryFn: () => adminApi.getAnalytics(days),
    refetchInterval: livePolling ? 15_000 : false,
    refetchIntervalInBackground: false,
  });

  if (query.isLoading) {
    return <AnalyticsSkeleton />;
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

  const totalInteractions =
    data.totals.projectViews +
    data.totals.githubClicks +
    data.totals.liveClicks +
    data.totals.resumeDownloads +
    data.totals.socialClicks +
    data.totals.contactSubmits;

  const engagementRatio =
    data.totals.pageViews > 0 ? Math.round((totalInteractions / data.totals.pageViews) * 100) : 0;

  const kpis = [
    {
      label: 'Total Events',
      value: data.totals.totalEvents,
      hint: `${days === 1 ? '24h' : `${days}d`} real events`,
    },
    { label: 'Page Views', value: data.totals.pageViews, hint: 'Route & landing views' },
    { label: 'Project Views', value: data.totals.projectViews, hint: 'Detail & modal opens' },
    { label: 'GitHub Clicks', value: data.totals.githubClicks, hint: 'Repository outbound' },
    { label: 'Live Demo Clicks', value: data.totals.liveClicks, hint: 'Production demo clicks' },
    {
      label: 'Resume Downloads',
      value: data.totals.resumeDownloads,
      hint: 'CV PDF views/downloads',
    },
    { label: 'Social Clicks', value: data.totals.socialClicks, hint: 'Profile outbound clicks' },
    { label: 'Contact Submits', value: data.totals.contactSubmits, hint: 'Verified form leads' },
  ];

  const totalDevices = Math.max(
    1,
    data.deviceBreakdown.reduce((acc, item) => acc + item.count, 0),
  );

  // Responsive SVG chart geometry
  const chartW = 760;
  const chartH = 210;
  const padX = 28;
  const padY = 20;
  const innerW = chartW - padX * 2;
  const innerH = chartH - padY * 2;
  const pts = data.dailySeries.map((row, idx) => {
    const val = seriesValues[idx] ?? 0;
    const x =
      data.dailySeries.length <= 1
        ? padX + innerW / 2
        : padX + (idx / (data.dailySeries.length - 1)) * innerW;
    const y = padY + innerH - (val / maxDaily) * innerH;
    return { x, y, val, day: row.day, pageViews: row.pageViews, interactions: row.interactions };
  });

  const linePath = pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath =
    pts.length > 0
      ? `${linePath} L ${pts[pts.length - 1]!.x.toFixed(1)} ${(padY + innerH).toFixed(1)} L ${pts[0]!.x.toFixed(1)} ${(padY + innerH).toFixed(1)} Z`
      : '';

  const exportCsv = () => {
    const lines = [
      'bucket,page_views,interactions,total',
      ...data.dailySeries.map(
        (d) =>
          `${JSON.stringify(d.day)},${d.pageViews},${d.interactions},${d.pageViews + d.interactions}`,
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `portfolio-analytics-${days}d-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Compact Edge-to-Edge Real-Time Control Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Analytics window"
        >
          {(
            [
              [1, '24H'],
              [7, '7D'],
              [30, '30D'],
              [90, '90D'],
            ] as const
          ).map(([w, label]) => (
            <button
              key={w}
              type="button"
              onClick={() => setDays(w)}
              className={`min-h-[36px] rounded-full px-3.5 text-xs font-semibold transition ${
                days === w
                  ? 'bg-[var(--accent)] text-white shadow-sm shadow-blue-600/25'
                  : 'admin-surface text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setLivePolling((v) => !v)}
            className="admin-surface inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-3 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)]"
            title="Toggle 15-second live polling"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                livePolling ? 'animate-pulse bg-emerald-500' : 'bg-[var(--text-muted)]'
              }`}
              aria-hidden="true"
            />
            <span>{livePolling ? 'Live · 15s' : 'Paused'}</span>
          </button>

          <Button size="sm" variant="secondary" onClick={exportCsv}>
            <DownloadIcon className="h-3.5 w-3.5" />
            <span>CSV</span>
          </Button>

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

      {/* Meta strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
        <span>
          {new Date(data.fromDate).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} →{' '}
          {new Date(data.toDate).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} (IST) ·{' '}
          {data.privacyMode}
        </span>
        <span className="font-mono">
          Updated{' '}
          {query.dataUpdatedAt
            ? new Date(query.dataUpdatedAt).toLocaleTimeString('en-IN', {
                timeZone: 'Asia/Kolkata',
              })
            : new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })}{' '}
          · {data.dataSource}
        </span>
      </div>

      {data.totals.totalEvents === 0 ? (
        <StatePanel
          kind="empty"
          title={`No real analytics events recorded in the last ${days === 1 ? '24 hours' : `${days} days`}`}
          message="This dashboard displays strictly verified real visitor telemetry from PostgreSQL (DNT & opt-out choices are respected; zero sample data is fabricated)."
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {kpis.map((item) => (
              <div key={item.label} className="admin-surface rounded-2xl p-4">
                <p className="text-xs font-medium text-[var(--text-secondary)]">{item.label}</p>
                <p className="mt-2 font-mono text-2xl font-bold tracking-tight tabular-nums text-[var(--text-primary)] sm:text-3xl">
                  {item.value.toLocaleString()}
                </p>
                <p className="mt-1 text-[11px] text-[var(--text-muted)]">{item.hint}</p>
              </div>
            ))}
          </div>

          <Card
            title="Real-Time Traffic & Interaction Trend"
            description={`${days === 1 ? 'Hourly' : 'Daily'} breakdown (${engagementRatio}% interactions-to-views ratio).`}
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
              <p className="text-xs text-[var(--text-muted)]">No series points yet.</p>
            ) : (
              <div className="space-y-4">
                <div className="w-full overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                  <svg
                    viewBox={`0 0 ${chartW} ${chartH}`}
                    className="h-48 w-full overflow-visible sm:h-56"
                    role="img"
                    aria-label="Analytics trend chart"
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
                            opacity={0.48}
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
                          r={pts.length > 20 ? 3 : 4.5}
                          fill="#2563eb"
                          stroke="var(--bg-surface)"
                          strokeWidth={1.5}
                        >
                          <title>{`${p.day} — Views: ${p.pageViews}, Interactions: ${p.interactions}`}</title>
                        </circle>
                      </g>
                    ))}
                  </svg>
                </div>

                <div className="space-y-2">
                  {data.dailySeries.slice(-10).map((row) => {
                    const total = row.pageViews + row.interactions;
                    const pct = Math.max(4, Math.round((total / maxDaily) * 100));
                    return (
                      <div key={row.day} className="grid grid-cols-12 items-center gap-2 text-xs">
                        <span className="col-span-4 truncate font-mono text-[var(--text-muted)] sm:col-span-2">
                          {row.day}
                        </span>
                        <div className="col-span-5 h-2 overflow-hidden rounded-full bg-[var(--bg-muted)] sm:col-span-8">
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

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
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
                      className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5 last:border-b-0 last:pb-0"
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
                      className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5 last:border-b-0 last:pb-0"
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
                <ul className="space-y-3 text-xs">
                  {data.deviceBreakdown.map((d) => {
                    const pct = Math.round((d.count / totalDevices) * 100);
                    return (
                      <li key={d.deviceCategory} className="space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-medium capitalize">{d.deviceCategory}</span>
                          <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                            {d.count} ({pct}%)
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-[var(--bg-muted)]">
                          <div
                            className="h-full rounded-full bg-[var(--accent)]"
                            style={{ width: `${Math.max(4, pct)}%` }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          </div>

          {data.recentEvents?.length ? (
            <Card
              title="Live Visitor Activity Stream"
              description="Latest privacy-safe events recorded directly from your public portfolio."
            >
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                      <th className="py-2 pr-3 font-semibold">Time (IST)</th>
                      <th className="py-2 pr-3 font-semibold">Event</th>
                      <th className="py-2 pr-3 font-semibold">Path / Target</th>
                      <th className="py-2 pr-3 font-semibold">Referrer</th>
                      <th className="py-2 font-semibold">Device</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {data.recentEvents.map((ev) => (
                      <tr key={ev.id} className="hover:bg-[var(--bg-surface-hover)]">
                        <td className="py-2.5 pr-3 font-mono whitespace-nowrap text-[var(--text-muted)]">
                          {new Date(ev.createdAt).toLocaleTimeString('en-IN', {
                            timeZone: 'Asia/Kolkata',
                          })}
                        </td>
                        <td className="py-2.5 pr-3">
                          <Badge tone={ev.eventType === 'page_view' ? 'info' : 'success'}>
                            {ev.eventType}
                          </Badge>
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[var(--text-primary)]">
                          {ev.projectSlug ? `${ev.path} (${ev.projectSlug})` : ev.path}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[var(--text-secondary)]">
                          {ev.referrerHost || 'Direct'}
                        </td>
                        <td className="py-2.5 capitalize text-[var(--text-secondary)]">
                          {ev.deviceCategory}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          ) : null}
        </>
      )}
    </div>
  );
}
