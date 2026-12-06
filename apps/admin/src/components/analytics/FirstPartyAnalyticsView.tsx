import { useState } from 'react';
import type { AnalyticsSummaryResponse } from '../../lib/apiClient.js';
import { Badge, Card, StatePanel } from '../ui/Primitives.js';

export function FirstPartyAnalyticsView({
  data,
  windowLabel,
}: {
  data: AnalyticsSummaryResponse;
  windowLabel: string;
}) {
  const [seriesMetric, setSeriesMetric] = useState<'combined' | 'pageViews' | 'interactions'>(
    'combined',
  );

  if (data.totals.totalEvents === 0) {
    return (
      <StatePanel
        kind="empty"
        title={`No first-party events recorded in the last ${windowLabel}`}
        message="First-party PostgreSQL telemetry respects visitor DNT and privacy opt-out choices."
      />
    );
  }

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
    { label: 'Total Events', value: data.totals.totalEvents, hint: `${windowLabel} real events` },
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

  return (
    <div className="space-y-5">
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
        title="First-Party Traffic & Interaction Trend"
        description={`PostgreSQL real-time events (${engagementRatio}% interactions-to-views ratio).`}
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
          <div className="w-full overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
            <svg
              viewBox={`0 0 ${chartW} ${chartH}`}
              className="h-48 w-full overflow-visible sm:h-56"
              role="img"
              aria-label="First-party analytics trend"
            >
              <defs>
                <linearGradient id="fpAreaGrad" x1="0" y1="0" x2="0" y2="1">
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
                  <path d={areaPath} fill="url(#fpAreaGrad)" />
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
                <circle
                  key={p.day}
                  cx={p.x}
                  cy={p.y}
                  r={pts.length > 20 ? 3 : 4.5}
                  fill="#2563eb"
                  stroke="var(--bg-surface)"
                  strokeWidth={1.5}
                >
                  <title>{`${p.day} — Views: ${p.pageViews}, Interactions: ${p.interactions}`}</title>
                </circle>
              ))}
            </svg>
          </div>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card title="Popular Paths" description="Top visited routes inside the selected window.">
          {data.popularPaths.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">No path data yet.</p>
          ) : (
            <ul className="admin-scroll-area max-h-[260px] space-y-2.5 pr-1 text-xs">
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

        <Card title="Project Engagement" description="Views and outbound code/demo clicks.">
          {data.topProjects.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">No project interactions yet.</p>
          ) : (
            <ul className="admin-scroll-area max-h-[260px] space-y-2.5 pr-1 text-xs">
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

        <Card title="Top Referring Domains" description="Hostnames only (never full query URLs).">
          {data.topReferrers.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">No external referrers recorded yet.</p>
          ) : (
            <ul className="admin-scroll-area max-h-[260px] space-y-2.5 pr-1 text-xs">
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

        <Card title="Device Categories" description="Coarse viewport bucket only.">
          {data.deviceBreakdown.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">No device stats yet.</p>
          ) : (
            <ul className="admin-scroll-area max-h-[260px] space-y-3 pr-1 text-xs">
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
          <div className="admin-scroll-area overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 bg-[var(--bg-surface)]">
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
    </div>
  );
}
