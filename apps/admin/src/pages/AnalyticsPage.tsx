import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Badge, Button, Card, StatePanel } from '../components/ui/Primitives.js';
import { adminApi } from '../lib/apiClient.js';

export function AnalyticsPage() {
  const [days, setDays] = useState<7 | 30 | 90>(30);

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
  const maxDaily = Math.max(1, ...data.dailySeries.map((d) => d.pageViews + d.interactions));

  const kpis = [
    { label: 'Total Events', value: data.totals.totalEvents },
    { label: 'Page Views', value: data.totals.pageViews },
    { label: 'Project Opens / Views', value: data.totals.projectViews },
    { label: 'GitHub Clicks', value: data.totals.githubClicks },
    { label: 'Live Demo Clicks', value: data.totals.liveClicks },
    { label: 'Resume Downloads', value: data.totals.resumeDownloads },
    { label: 'Social Clicks', value: data.totals.socialClicks },
    { label: 'Contact Submissions', value: data.totals.contactSubmits },
  ];

  return (
    <div className="space-y-6">
      <Card
        title="Privacy-First Portfolio Analytics"
        description={`${data.privacyMode} · Source: ${data.dataSource}`}
        actions={
          <div className="flex items-center gap-1.5" role="group" aria-label="Analytics window">
            {([7, 30, 90] as const).map((w) => (
              <Button
                key={w}
                size="sm"
                variant={days === w ? 'primary' : 'secondary'}
                onClick={() => setDays(w)}
              >
                {w}d
              </Button>
            ))}
          </div>
        }
      >
        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
          <Badge tone="info">Last {data.windowDays} days</Badge>
          <span>
            {new Date(data.fromDate).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })} →{' '}
            {new Date(data.toDate).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })} (IST)
          </span>
        </div>
      </Card>

      {data.totals.totalEvents === 0 ? (
        <StatePanel
          kind="empty"
          title={`No real analytics events recorded in the last ${days} days`}
          message="This view intentionally stays empty until real visitors browse the public site (DNT & opt-out choices are respected; no sample metrics are synthesized)."
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {kpis.map((item) => (
              <div key={item.label} className="admin-surface rounded-xl p-4">
                <p className="text-xs text-[var(--text-secondary)]">{item.label}</p>
                <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">{item.value}</p>
              </div>
            ))}
          </div>

          <Card
            title="Daily Activity Trend"
            description="UTC day rollups combining page views and interaction clicks."
          >
            {data.dailySeries.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">No daily activity yet.</p>
            ) : (
              <div className="space-y-2.5">
                {data.dailySeries.map((row) => {
                  const total = row.pageViews + row.interactions;
                  const pct = Math.max(4, Math.round((total / maxDaily) * 100));
                  return (
                    <div key={row.day} className="grid grid-cols-12 items-center gap-3 text-xs">
                      <span className="col-span-3 font-mono text-[var(--text-muted)] sm:col-span-2">
                        {row.day}
                      </span>
                      <div className="col-span-6 h-3 overflow-hidden rounded-full bg-[var(--bg-muted)] sm:col-span-8">
                        <div
                          className="h-full rounded-full bg-[var(--accent)]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="col-span-3 text-right font-mono tabular-nums sm:col-span-2">
                        {row.pageViews}v · {row.interactions}c
                      </span>
                    </div>
                  );
                })}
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
                <ul className="space-y-2 text-xs">
                  {data.popularPaths.map((p) => (
                    <li
                      key={p.path}
                      className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2 last:border-b-0 last:pb-0"
                    >
                      <span className="truncate font-mono">{p.path}</span>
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
                <ul className="space-y-2 text-xs">
                  {data.topProjects.map((proj) => (
                    <li
                      key={proj.projectSlug}
                      className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2 last:border-b-0 last:pb-0"
                    >
                      <span className="truncate font-mono font-medium">{proj.projectSlug}</span>
                      <div className="flex gap-1.5">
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
                <ul className="space-y-2 text-xs">
                  {data.topReferrers.map((r) => (
                    <li
                      key={r.referrerHost}
                      className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2 last:border-b-0 last:pb-0"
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
                <ul className="space-y-2 text-xs">
                  {data.deviceBreakdown.map((d) => (
                    <li
                      key={d.deviceCategory}
                      className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2 last:border-b-0 last:pb-0"
                    >
                      <span className="capitalize">{d.deviceCategory}</span>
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
