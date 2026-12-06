import { lazy, Suspense, useState } from 'react';
import type {
  AnalyticsTab,
  CoreReportPayload,
  MetricSummary,
  RealtimePayload,
} from '@portfolio/shared';
import { Badge, Button, Card, ProgressiveStage, StatePanel } from '../ui/Primitives.js';
import { RefreshIcon } from '../ui/Icons.js';
import { SkeletonBlock } from '../ui/Skeletons.js';
import {
  DonutChartCard,
  HorizontalBarList,
  RealtimeMinuteChart,
  TrendLineChart,
} from './AnalyticsCharts.js';

const WorldVisitorMap = lazy(() => import('./WorldVisitorMap.js'));

function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return m > 0 ? `${m}m ${rem}s` : `${rem}s`;
}

function DeltaBadge({
  delta,
  invertColors = false,
}: {
  delta: number | null;
  invertColors?: boolean;
}) {
  if (delta === null) {
    return <span className="font-mono text-[11px] text-[var(--text-muted)]">—</span>;
  }
  const positiveGood = !invertColors;
  const isUp = delta > 0;
  const isZero = delta === 0;
  const isGood = isZero ? null : positiveGood ? isUp : !isUp;

  const cls =
    isGood === null
      ? 'bg-[var(--bg-muted)] text-[var(--text-muted)]'
      : isGood
        ? 'bg-emerald-500/15 text-emerald-500'
        : 'bg-rose-500/15 text-rose-500';

  const arrow = isZero ? '' : isUp ? '↗ ' : '↘ ';
  return (
    <span
      className={`inline-flex rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${cls}`}
    >
      {arrow}
      {delta > 0 ? `+${delta}%` : `${delta}%`}
    </span>
  );
}

export function Ga4TabsView({
  activeTab,
  report,
  realtime,
  realtimeLoading,
  autoRealtime,
  onToggleAutoRealtime,
  onRefreshRealtime,
  selectedCountry,
  onFilterCountry,
  onFilterSource,
}: {
  activeTab: AnalyticsTab;
  report: CoreReportPayload;
  realtime: RealtimePayload | null;
  realtimeLoading: boolean;
  autoRealtime: boolean;
  onToggleAutoRealtime: () => void;
  onRefreshRealtime: () => void;
  selectedCountry: string;
  onFilterCountry: (country: string) => void;
  onFilterSource: (source: string) => void;
}) {
  const [trendMetric, setTrendMetric] = useState<'users' | 'sessions' | 'views' | 'conversions'>(
    'users',
  );

  if (activeTab === 'overview') {
    const o = report.overview;
    const kpiCards: Array<{
      label: string;
      metric: MetricSummary;
      format?: (v: number) => string;
      invert?: boolean;
    }> = [
      { label: 'Total Users', metric: o.totalUsers },
      { label: 'Active Users', metric: o.activeUsers },
      { label: 'New Users', metric: o.newUsers },
      { label: 'Returning Users', metric: o.returningUsers },
      { label: 'Total Sessions', metric: o.sessions },
      { label: 'Page Views', metric: o.pageViews },
      { label: 'Views / Session', metric: o.viewsPerSession, format: (v) => v.toFixed(2) },
      { label: 'Avg Engagement', metric: o.avgEngagementSeconds, format: formatDuration },
      { label: 'Engagement Rate', metric: o.engagementRate, format: (v) => `${v}%` },
      { label: 'Bounce Rate', metric: o.bounceRate, format: (v) => `${v}%`, invert: true },
      { label: 'Event Count', metric: o.eventCount },
      { label: 'Key Events', metric: o.conversions },
    ];

    const trendPoints = report.trends.map((t) => ({
      date: t.date,
      prevDate: t.prevDate,
      value:
        trendMetric === 'users'
          ? t.activeUsers
          : trendMetric === 'sessions'
            ? t.sessions
            : trendMetric === 'views'
              ? t.pageViews
              : t.conversions,
      prevValue:
        trendMetric === 'users'
          ? t.prevActiveUsers
          : trendMetric === 'sessions'
            ? t.prevSessions
            : trendMetric === 'views'
              ? t.prevPageViews
              : t.prevConversions,
    }));

    return (
      <div className="space-y-5">
        <ProgressiveStage index={0}>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {kpiCards.map((k) => (
              <div key={k.label} className="admin-surface rounded-2xl p-4">
                <p className="text-[11px] font-medium text-[var(--text-secondary)]">{k.label}</p>
                <p className="mt-2 font-mono text-2xl font-bold tracking-tight tabular-nums text-[var(--text-primary)]">
                  {k.format ? k.format(k.metric.value) : k.metric.value.toLocaleString()}
                </p>
                <div className="mt-2">
                  <DeltaBadge delta={k.metric.delta} invertColors={Boolean(k.invert)} />
                </div>
              </div>
            ))}
          </div>
        </ProgressiveStage>

        <ProgressiveStage index={1}>
          <Card
            title="Traffic Trend"
            description={`Daily performance in ${report.timezone} (${report.range.preset.toUpperCase()}).`}
            actions={
              <div className="flex flex-wrap items-center gap-1 rounded-xl bg-[var(--bg-muted)] p-1 text-xs">
                {(
                  [
                    ['users', 'Users'],
                    ['sessions', 'Sessions'],
                    ['views', 'Views'],
                    ['conversions', 'Key Events'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setTrendMetric(key)}
                    className={`rounded-lg px-2.5 py-1 font-medium transition ${
                      trendMetric === key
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
            <TrendLineChart points={trendPoints} />
          </Card>
        </ProgressiveStage>

        <ProgressiveStage index={2}>
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            <DonutChartCard
              title="Traffic Channels"
              centerSubtitle="Sessions"
              slices={report.traffic.channels.map((c) => ({ label: c.channel, value: c.sessions }))}
            />
            <HorizontalBarList
              title="Top Pages"
              items={report.pages.topPages.map((p, idx) => ({
                key: `${p.path}-${idx}`,
                label: p.path,
                ...(p.title ? { subLabel: p.title } : {}),
                value: p.views,
                rightLabel: `${p.views.toLocaleString()} views`,
              }))}
            />
            <HorizontalBarList
              title="Top Countries"
              barColorClass="bg-emerald-500"
              items={report.geography.countries.map((c) => ({
                label: c.country,
                value: c.activeUsers,
                rightLabel: `${c.activeUsers.toLocaleString()} users`,
              }))}
              onSelect={onFilterCountry}
            />
          </div>
        </ProgressiveStage>
      </div>
    );
  }

  if (activeTab === 'realtime') {
    const rt = realtime;
    const summary = rt?.summary ?? {
      activeUsersLast30Min: 0,
      pageViewsLast30Min: 0,
      eventsLast30Min: 0,
      conversionsLast30Min: 0,
    };
    const minutes =
      rt?.perMinute ??
      Array.from({ length: 30 }, (_, i) => ({
        minutesAgo: 29 - i,
        activeUsers: 0,
        pageViews: 0,
        eventCount: 0,
      }));

    return (
      <div className="space-y-5">
        <div className="admin-surface flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3.5">
          <div className="flex items-center gap-3">
            <span
              className="h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-500"
              aria-hidden="true"
            />
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Realtime Activity (Last 30 Minutes)
              </h3>
              <p className="text-[11px] text-[var(--text-muted)]">
                Updated:{' '}
                {rt?.lastUpdatedAt
                  ? new Date(rt.lastUpdatedAt).toLocaleString('en-IN', {
                      timeZone: report.timezone,
                    })
                  : 'Waiting for snapshot'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleAutoRealtime}
              className="admin-muted inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3 text-xs font-medium text-[var(--text-primary)]"
            >
              <span
                className={`h-2 w-2 rounded-full ${autoRealtime ? 'bg-emerald-500' : 'bg-[var(--text-muted)]'}`}
              />
              <span>{autoRealtime ? 'Auto 30s' : 'Paused'}</span>
            </button>
            <Button
              size="sm"
              variant="secondary"
              onClick={onRefreshRealtime}
              disabled={realtimeLoading}
            >
              <RefreshIcon className={`h-3.5 w-3.5 ${realtimeLoading ? 'animate-spin' : ''}`} />
              <span>Refresh Live</span>
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="admin-surface rounded-2xl p-4">
            <p className="text-xs text-[var(--text-secondary)]">Active Users (30m)</p>
            <p className="mt-2 font-mono text-2xl font-bold text-emerald-500">
              {summary.activeUsersLast30Min.toLocaleString()}
            </p>
          </div>
          <div className="admin-surface rounded-2xl p-4">
            <p className="text-xs text-[var(--text-secondary)]">Views (30m)</p>
            <p className="mt-2 font-mono text-2xl font-bold text-[var(--text-primary)]">
              {summary.pageViewsLast30Min.toLocaleString()}
            </p>
          </div>
          <div className="admin-surface rounded-2xl p-4">
            <p className="text-xs text-[var(--text-secondary)]">Events (30m)</p>
            <p className="mt-2 font-mono text-2xl font-bold text-[var(--text-primary)]">
              {summary.eventsLast30Min.toLocaleString()}
            </p>
          </div>
          <div className="admin-surface rounded-2xl p-4">
            <p className="text-xs text-[var(--text-secondary)]">Key Events (30m)</p>
            <p className="mt-2 font-mono text-2xl font-bold text-[var(--accent)]">
              {summary.conversionsLast30Min.toLocaleString()}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <RealtimeMinuteChart perMinute={minutes} />
          <DonutChartCard
            title="Active Users by Device"
            centerSubtitle="Active"
            emptyLabel="No active devices in the last 30 minutes."
            slices={(rt?.devices ?? []).map((d) => ({ label: d.device, value: d.activeUsers }))}
          />
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <HorizontalBarList
            title="Currently Viewed Pages"
            emptyLabel="No active views in the last 30 minutes."
            items={(rt?.activePages ?? []).map((p) => ({
              label: p.page,
              value: p.pageViews,
              rightLabel: `${p.activeUsers}u · ${p.pageViews}v`,
            }))}
          />
          <HorizontalBarList
            title="Visitors by Country & City"
            emptyLabel="No active locations recorded."
            barColorClass="bg-emerald-500"
            items={(rt?.locations ?? []).map((l, i) => ({
              key: `${l.country}-${l.city}-${i}`,
              label: `${l.city} · ${l.country}`,
              value: l.activeUsers,
              rightLabel: `${l.activeUsers} active`,
            }))}
          />
          <HorizontalBarList
            title="Realtime Event Activity"
            emptyLabel="No events in the last 30 minutes."
            items={(rt?.events ?? []).map((e) => ({
              label: e.eventName,
              value: e.eventCount,
              rightLabel: `${e.eventCount}x`,
            }))}
          />
        </div>
      </div>
    );
  }

  if (activeTab === 'audience') {
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <DonutChartCard
            title="New vs Returning Visitors"
            centerSubtitle="Users"
            slices={[
              { label: 'New Users', value: report.audience.newUsers },
              { label: 'Returning Users', value: report.audience.returningUsers },
            ]}
          />
          <HorizontalBarList
            title="Audience Languages"
            items={report.audience.languages.map((l) => ({
              label: l.language,
              value: l.activeUsers,
              rightLabel: `${l.activeUsers.toLocaleString()} users`,
            }))}
          />
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Card title="Country-wise Visitors">
            <div className="admin-scroll-area overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 bg-[var(--bg-surface)]">
                  <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                    <th className="py-2 pr-3 font-semibold">Country</th>
                    <th className="py-2 pr-3 text-right font-semibold">Active</th>
                    <th className="py-2 pr-3 text-right font-semibold">Sessions</th>
                    <th className="py-2 text-right font-semibold">Eng %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {report.geography.countries.map((c) => (
                    <tr key={c.country} className="hover:bg-[var(--bg-surface-hover)]">
                      <td className="py-2 pr-3 font-medium text-[var(--text-primary)]">
                        {c.country}
                      </td>
                      <td className="py-2 pr-3 text-right font-mono">
                        {c.activeUsers.toLocaleString()}
                      </td>
                      <td className="py-2 pr-3 text-right font-mono">
                        {c.sessions.toLocaleString()}
                      </td>
                      <td className="py-2 text-right font-mono">{c.engagementRate}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card title="City-wise Visitors">
            <div className="admin-scroll-area overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 bg-[var(--bg-surface)]">
                  <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                    <th className="py-2 pr-3 font-semibold">City</th>
                    <th className="py-2 pr-3 font-semibold">Country</th>
                    <th className="py-2 pr-3 text-right font-semibold">Active</th>
                    <th className="py-2 text-right font-semibold">Sessions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {report.geography.cities.map((c, i) => (
                    <tr
                      key={`${c.city}-${c.country}-${i}`}
                      className="hover:bg-[var(--bg-surface-hover)]"
                    >
                      <td className="py-2 pr-3 font-medium text-[var(--text-primary)]">{c.city}</td>
                      <td className="py-2 pr-3 text-[var(--text-secondary)]">{c.country}</td>
                      <td className="py-2 pr-3 text-right font-mono">
                        {c.activeUsers.toLocaleString()}
                      </td>
                      <td className="py-2 text-right font-mono">{c.sessions.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      </div>
    );
  }

  if (activeTab === 'traffic') {
    const sourceTotals = new Map<string, number>();
    for (const s of report.traffic.sources) {
      sourceTotals.set(s.source, (sourceTotals.get(s.source) ?? 0) + s.sessions);
    }
    const topSources = Array.from(sourceTotals.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 15);

    return (
      <div className="space-y-5">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <DonutChartCard
            title="Channel Distribution"
            centerSubtitle="Sessions"
            slices={report.traffic.channels.map((c) => ({ label: c.channel, value: c.sessions }))}
          />
          <HorizontalBarList
            title="Top Sources (Click to Filter)"
            items={topSources.map(([src, sessions]) => ({
              label: src,
              value: sessions,
              rightLabel: `${sessions.toLocaleString()} sessions`,
            }))}
            onSelect={onFilterSource}
          />
        </div>

        <Card title="Source / Medium / Campaign Breakdown">
          <div className="admin-scroll-area overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 bg-[var(--bg-surface)]">
                <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                  <th className="py-2 pr-3 font-semibold">Channel</th>
                  <th className="py-2 pr-3 font-semibold">Source / Medium</th>
                  <th className="py-2 pr-3 font-semibold">Campaign</th>
                  <th className="py-2 pr-3 text-right font-semibold">Sessions</th>
                  <th className="py-2 pr-3 text-right font-semibold">Users</th>
                  <th className="py-2 pr-3 text-right font-semibold">Eng %</th>
                  <th className="py-2 text-right font-semibold">Key Events</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {report.traffic.sources.map((s, idx) => (
                  <tr
                    key={`${s.channel}-${s.source}-${s.campaign}-${idx}`}
                    className="hover:bg-[var(--bg-surface-hover)]"
                  >
                    <td className="py-2 pr-3 font-medium text-[var(--text-primary)]">
                      {s.channel}
                    </td>
                    <td className="py-2 pr-3 font-mono text-[var(--text-secondary)]">
                      {s.source} / {s.medium}
                    </td>
                    <td className="py-2 pr-3 text-[var(--text-muted)]">{s.campaign}</td>
                    <td className="py-2 pr-3 text-right font-mono">
                      {s.sessions.toLocaleString()}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono">
                      {s.activeUsers.toLocaleString()}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono">{s.engagementRate}%</td>
                    <td className="py-2 text-right font-mono">{s.conversions.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    );
  }

  if (activeTab === 'pages') {
    return (
      <div className="space-y-5">
        <HorizontalBarList
          title="Most Visited Pages (Top 10)"
          items={report.pages.topPages.slice(0, 10).map((p, idx) => ({
            key: `${p.path}-${idx}`,
            label: p.path,
            subLabel: `${p.title ? `${p.title} · ` : ''}Avg ${formatDuration(p.avgEngagementSeconds)}`,
            value: p.views,
            rightLabel: `${p.views.toLocaleString()} views`,
          }))}
        />

        <Card title="Page Views, Unique Visitors & Engagement">
          <div className="admin-scroll-area overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 bg-[var(--bg-surface)]">
                <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                  <th className="py-2 pr-3 font-semibold">Path</th>
                  <th className="py-2 pr-3 font-semibold">Title</th>
                  <th className="py-2 pr-3 text-right font-semibold">Views</th>
                  <th className="py-2 pr-3 text-right font-semibold">Unique</th>
                  <th className="py-2 pr-3 text-right font-semibold">Avg Time</th>
                  <th className="py-2 pr-3 text-right font-semibold">Eng %</th>
                  <th className="py-2 text-right font-semibold">Bounce %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {report.pages.topPages.map((p, i) => (
                  <tr key={`${p.path}-${i}`} className="hover:bg-[var(--bg-surface-hover)]">
                    <td className="py-2 pr-3 font-mono font-medium text-[var(--text-primary)]">
                      {p.path}
                    </td>
                    <td className="max-w-[220px] truncate py-2 pr-3 text-[var(--text-secondary)]">
                      {p.title || '—'}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono">{p.views.toLocaleString()}</td>
                    <td className="py-2 pr-3 text-right font-mono">
                      {p.uniqueVisitors.toLocaleString()}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono">
                      {formatDuration(p.avgEngagementSeconds)}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono">{p.engagementRate}%</td>
                    <td className="py-2 text-right font-mono">{p.bounceRate}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card title="Landing Pages">
          <div className="admin-scroll-area overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 bg-[var(--bg-surface)]">
                <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                  <th className="py-2 pr-3 font-semibold">Landing URL</th>
                  <th className="py-2 pr-3 text-right font-semibold">Sessions</th>
                  <th className="py-2 pr-3 text-right font-semibold">Users</th>
                  <th className="py-2 pr-3 text-right font-semibold">Eng %</th>
                  <th className="py-2 pr-3 text-right font-semibold">Bounce %</th>
                  <th className="py-2 text-right font-semibold">Key Events</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {report.pages.landingPages.map((lp, i) => (
                  <tr key={`${lp.landingPage}-${i}`} className="hover:bg-[var(--bg-surface-hover)]">
                    <td className="py-2 pr-3 font-mono text-[var(--text-primary)]">
                      {lp.landingPage}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono">
                      {lp.sessions.toLocaleString()}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono">
                      {lp.activeUsers.toLocaleString()}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono">{lp.engagementRate}%</td>
                    <td className="py-2 pr-3 text-right font-mono">{lp.bounceRate}%</td>
                    <td className="py-2 text-right font-mono">{lp.conversions.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    );
  }

  if (activeTab === 'devices') {
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <DonutChartCard
            title="Device Categories"
            centerSubtitle="Users"
            slices={report.devices.categories.map((c) => ({
              label: c.device,
              value: c.activeUsers,
            }))}
          />
          <HorizontalBarList
            title="Operating Systems"
            items={report.devices.operatingSystems.map((o) => ({
              label: o.os,
              value: o.activeUsers,
              rightLabel: `${o.activeUsers.toLocaleString()} users`,
            }))}
          />
          <HorizontalBarList
            title="Browsers"
            items={report.devices.browsers.map((b) => ({
              label: b.browser,
              value: b.activeUsers,
              rightLabel: `${b.activeUsers.toLocaleString()} users`,
            }))}
          />
        </div>

        <Card title="Screen Resolutions">
          <div className="admin-scroll-area overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 bg-[var(--bg-surface)]">
                <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                  <th className="py-2 pr-3 font-semibold">Resolution</th>
                  <th className="py-2 pr-3 text-right font-semibold">Active Users</th>
                  <th className="py-2 text-right font-semibold">Sessions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {report.devices.screenResolutions.map((sr) => (
                  <tr key={sr.resolution} className="hover:bg-[var(--bg-surface-hover)]">
                    <td className="py-2 pr-3 font-mono text-[var(--text-primary)]">
                      {sr.resolution}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono">
                      {sr.activeUsers.toLocaleString()}
                    </td>
                    <td className="py-2 text-right font-mono">{sr.sessions.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    );
  }

  if (activeTab === 'engagement') {
    const enhancedNames = ['scroll', 'click', 'file_download', 'form_submit'];
    const eventLookup = new Map(report.engagement.events.map((e) => [e.eventName, e]));

    return (
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {enhancedNames.map((name) => {
            const match = eventLookup.get(name);
            return (
              <div key={name} className="admin-surface rounded-2xl p-4">
                <p className="font-mono text-xs text-[var(--text-secondary)]">{name}</p>
                <p className="mt-2 font-mono text-2xl font-bold text-[var(--text-primary)]">
                  {(match?.eventCount ?? 0).toLocaleString()}
                </p>
                <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                  {(match?.users ?? 0).toLocaleString()} users
                </p>
              </div>
            );
          })}
        </div>

        <Card title="Daily Event Count Trend">
          <TrendLineChart
            points={report.trends.map((t) => ({
              date: t.date,
              prevDate: t.prevDate,
              value: t.eventCount,
              prevValue: null,
            }))}
          />
        </Card>

        <Card title="Events by Event Name">
          <div className="admin-scroll-area overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 bg-[var(--bg-surface)]">
                <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                  <th className="py-2 pr-3 font-semibold">Event Name</th>
                  <th className="py-2 pr-3 text-right font-semibold">Count</th>
                  <th className="py-2 pr-3 text-right font-semibold">Total Users</th>
                  <th className="py-2 text-right font-semibold">Key Events</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {report.engagement.events.map((ev) => (
                  <tr key={ev.eventName} className="hover:bg-[var(--bg-surface-hover)]">
                    <td className="py-2 pr-3 font-mono font-medium text-[var(--text-primary)]">
                      {ev.eventName}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono">
                      {ev.eventCount.toLocaleString()}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono">{ev.users.toLocaleString()}</td>
                    <td className="py-2 text-right font-mono">{ev.conversions.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    );
  }

  if (activeTab === 'conversions') {
    return (
      <div className="space-y-5">
        <div className="admin-surface flex flex-wrap items-center justify-between gap-3 rounded-2xl p-5">
          <div>
            <p className="text-xs font-medium text-[var(--text-secondary)]">Total Key Events</p>
            <p className="mt-1 font-mono text-3xl font-bold text-[var(--text-primary)]">
              {report.conversions.totalConversions.toLocaleString()}
            </p>
          </div>
          <DeltaBadge delta={report.overview.conversions.delta} />
        </div>

        <Card title="Conversion Trends">
          <TrendLineChart
            points={report.trends.map((t) => ({
              date: t.date,
              prevDate: t.prevDate,
              value: t.conversions,
              prevValue: t.prevConversions,
            }))}
          />
        </Card>

        <Card title="Event-wise Conversion Performance">
          {report.conversions.keyEvents.length === 0 ? (
            <StatePanel
              kind="empty"
              title="No GA4 Key Events recorded in this range"
              message="Mark important events (such as contact_submit, resume_download, or project_open) as Key Events inside your Google Analytics 4 Property settings to track conversions here."
            />
          ) : (
            <div className="admin-scroll-area overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 bg-[var(--bg-surface)]">
                  <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                    <th className="py-2 pr-3 font-semibold">Event Name</th>
                    <th className="py-2 pr-3 text-right font-semibold">Key Events</th>
                    <th className="py-2 pr-3 text-right font-semibold">Total Count</th>
                    <th className="py-2 text-right font-semibold">Users</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {report.conversions.keyEvents.map((k) => (
                    <tr key={k.eventName} className="hover:bg-[var(--bg-surface-hover)]">
                      <td className="py-2 pr-3 font-mono font-medium text-[var(--text-primary)]">
                        {k.eventName}
                      </td>
                      <td className="py-2 pr-3 text-right font-mono">
                        {k.conversions.toLocaleString()}
                      </td>
                      <td className="py-2 pr-3 text-right font-mono">
                        {k.eventCount.toLocaleString()}
                      </td>
                      <td className="py-2 text-right font-mono">{k.users.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    );
  }

  // Geography tab (Lazy-loaded interactive SVG map + Top Countries & Cities)
  return (
    <div className="space-y-5">
      <Card
        title="Global Visitor Distribution"
        actions={
          selectedCountry ? <Badge tone="info">Filtered: {selectedCountry}</Badge> : undefined
        }
      >
        <Suspense fallback={<SkeletonBlock className="h-72 w-full rounded-xl" />}>
          <WorldVisitorMap
            countries={report.geography.countries}
            selectedCountry={selectedCountry}
            onSelectCountry={onFilterCountry}
          />
        </Suspense>
      </Card>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <HorizontalBarList
          title="Top Countries (Click to Filter)"
          barColorClass="bg-emerald-500"
          items={report.geography.countries.map((c) => ({
            label: c.country,
            value: c.activeUsers,
            rightLabel: `${c.activeUsers.toLocaleString()} users`,
          }))}
          onSelect={onFilterCountry}
        />
        <HorizontalBarList
          title="Top Cities"
          items={report.geography.cities.map((c, idx) => ({
            key: `${c.city}-${c.country}-${idx}`,
            label: c.city,
            subLabel: c.country,
            value: c.activeUsers,
            rightLabel: `${c.activeUsers.toLocaleString()} users`,
          }))}
        />
      </div>
    </div>
  );
}
