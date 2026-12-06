import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  AnalyticsTab,
  ConfigStatusPayload,
  CoreReportPayload,
  DatePreset,
  RealtimePayload,
} from '@portfolio/shared';
import { FirstPartyAnalyticsView } from '../components/analytics/FirstPartyAnalyticsView.js';
import { Ga4TabsView } from '../components/analytics/Ga4TabsView.js';
import {
  ActivityIcon,
  AnalyticsIcon,
  DownloadIcon,
  FileTextIcon,
  FilterIcon,
  GlobeIcon,
  LogOutIcon,
  RefreshIcon,
  SlidersIcon,
  UserIcon,
} from '../components/ui/Icons.js';
import { Badge, Button, Card, ProgressiveStage, StatePanel } from '../components/ui/Primitives.js';
import { AnalyticsBodySkeleton } from '../components/ui/Skeletons.js';
import { useToast } from '../components/ui/ToastProvider.js';
import { adminApi } from '../lib/apiClient.js';

const SWR_TTL_MS = 300_000; // 5 minutes
const SWR_PREFIX = '0xchandru_ga4_swr_v1:';
const memorySwr = new Map<string, { storedAt: number; payload: CoreReportPayload }>();

function getTodayYmd(timeZone = 'Asia/Kolkata'): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function readSwr(key: string): CoreReportPayload | null {
  const mem = memorySwr.get(key);
  if (mem && Date.now() - mem.storedAt < SWR_TTL_MS) {
    return mem.payload;
  }
  try {
    const raw = window.localStorage.getItem(`${SWR_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { storedAt: number; payload: CoreReportPayload };
    if (Date.now() - parsed.storedAt < SWR_TTL_MS) {
      memorySwr.set(key, parsed);
      return parsed.payload;
    }
    window.localStorage.removeItem(`${SWR_PREFIX}${key}`);
  } catch {
    // Ignore storage issues
  }
  return null;
}

function writeSwr(key: string, payload: CoreReportPayload): void {
  const entry = { storedAt: Date.now(), payload };
  memorySwr.set(key, entry);
  try {
    window.localStorage.setItem(`${SWR_PREFIX}${key}`, JSON.stringify(entry));
  } catch {
    // Ignore storage quota issues
  }
}

function sanitizeSingleDayReport(report: CoreReportPayload): CoreReportPayload {
  if (report.range.startDate !== report.range.endDate) return report;
  const hasTrendActivity = report.trends.some(
    (t) => t.activeUsers > 0 || t.sessions > 0 || t.pageViews > 0 || t.eventCount > 0,
  );
  const hasBreakdownActivity =
    report.pages.topPages.length > 0 || report.geography.countries.length > 0;
  if (hasTrendActivity || hasBreakdownActivity) return report;

  const zeroSummary = (prev: number | null) => ({ value: 0, prev, delta: prev ? -100 : null });
  return {
    ...report,
    overview: {
      totalUsers: zeroSummary(report.overview.totalUsers.prev),
      activeUsers: zeroSummary(report.overview.activeUsers.prev),
      newUsers: zeroSummary(report.overview.newUsers.prev),
      returningUsers: zeroSummary(report.overview.returningUsers.prev),
      sessions: zeroSummary(report.overview.sessions.prev),
      pageViews: zeroSummary(report.overview.pageViews.prev),
      viewsPerSession: zeroSummary(report.overview.viewsPerSession.prev),
      avgEngagementSeconds: zeroSummary(report.overview.avgEngagementSeconds.prev),
      engagementRate: zeroSummary(report.overview.engagementRate.prev),
      bounceRate: zeroSummary(report.overview.bounceRate.prev),
      eventCount: zeroSummary(report.overview.eventCount.prev),
      conversions: zeroSummary(report.overview.conversions.prev),
    },
  };
}

function mapPresetToDays(preset: DatePreset): 1 | 7 | 30 | 90 {
  if (preset === 'today' || preset === 'yesterday') return 1;
  if (preset === '7d') return 7;
  if (preset === '90d') return 90;
  return 30;
}

const PRESET_BUTTONS: Array<{ key: DatePreset; label: string }> = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: '7d', label: '7D' },
  { key: '28d', label: '28D' },
  { key: '30d', label: '30D' },
  { key: '90d', label: '90D' },
  { key: 'custom', label: 'Custom' },
];

const ANALYTICS_TABS: Array<{
  key: AnalyticsTab;
  label: string;
  icon: typeof AnalyticsIcon;
}> = [
  { key: 'overview', label: 'Overview', icon: AnalyticsIcon },
  { key: 'realtime', label: 'Realtime', icon: ActivityIcon },
  { key: 'audience', label: 'Audience', icon: UserIcon },
  { key: 'traffic', label: 'Traffic Sources', icon: SlidersIcon },
  { key: 'pages', label: 'Pages', icon: FileTextIcon },
  { key: 'devices', label: 'Devices', icon: ActivityIcon },
  { key: 'engagement', label: 'Engagement', icon: AnalyticsIcon },
  { key: 'conversions', label: 'Conversions', icon: AnalyticsIcon },
  { key: 'geography', label: 'Geography', icon: GlobeIcon },
];

function formatRangeDisplay(startYmd: string, endYmd: string): string {
  if (!startYmd || !endYmd) return '';
  const fmt = (s: string) =>
    new Date(`${s}T00:00:00Z`).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    });
  return startYmd === endYmd ? fmt(startYmd) : `${fmt(startYmd)} – ${fmt(endYmd)}`;
}

export function AnalyticsPage() {
  const qc = useQueryClient();
  const { pushToast } = useToast();

  const [activeTab, setActiveTab] = useState<AnalyticsTab>('overview');
  const [preset, setPreset] = useState<DatePreset>('28d');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [appliedCustom, setAppliedCustom] = useState<{ start: string; end: string } | null>(null);
  const [compare, setCompare] = useState(true);

  const [filtersOpen, setFiltersOpen] = useState(false);
  const [countryFilter, setCountryFilter] = useState('');
  const [deviceFilter, setDeviceFilter] = useState('');
  const [sourceFilter, setSourceFilter] = useState('');
  const [landingFilter, setLandingFilter] = useState('');
  const [autoRealtime, setAutoRealtime] = useState(true);
  const forceRefreshRef = useRef(false);

  // Preserve router state when cleaning GA4 OAuth redirect query params
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const connected = sp.get('ga4_connected');
    const err = sp.get('ga4_error');
    if (connected === '1') {
      pushToast({ tone: 'success', title: 'Google Analytics 4 connected via OAuth' });
      window.history.replaceState(window.history.state, '', '/analytics');
      void qc.invalidateQueries({ queryKey: ['admin', 'ga4'] });
    } else if (err) {
      pushToast({ tone: 'error', title: 'Google Analytics OAuth error', detail: err });
      window.history.replaceState(window.history.state, '', '/analytics');
    }
  }, [pushToast, qc]);

  const statusQuery = useQuery({
    queryKey: ['admin', 'ga4', 'status'],
    queryFn: () => adminApi.getGa4Status(),
    placeholderData: (prev) => prev,
  });

  // Lightweight first-party telemetry (kept smooth with keepPreviousData)
  const fpDays = mapPresetToDays(preset);
  const firstPartyQuery = useQuery({
    queryKey: ['admin', 'analytics', fpDays],
    queryFn: () => adminApi.getAnalytics(fpDays),
    placeholderData: (prev) => prev,
  });

  const swrKey = useMemo(
    () =>
      JSON.stringify({
        preset,
        startDate: preset === 'custom' ? (appliedCustom?.start ?? '') : '',
        endDate: preset === 'custom' ? (appliedCustom?.end ?? '') : '',
        compare,
        country: countryFilter,
        device: deviceFilter,
        source: sourceFilter,
        landingPage: landingFilter,
        _day: getTodayYmd(statusQuery.data?.timezone || 'Asia/Kolkata'),
      }),
    [
      preset,
      appliedCustom,
      compare,
      countryFilter,
      deviceFilter,
      sourceFilter,
      landingFilter,
      statusQuery.data?.timezone,
    ],
  );

  const customReady = preset !== 'custom' || Boolean(appliedCustom?.start && appliedCustom?.end);

  const reportQuery = useQuery<CoreReportPayload | ConfigStatusPayload>({
    queryKey: ['admin', 'ga4', 'reports', swrKey],
    enabled: customReady,
    initialData: () => readSwr(swrKey) ?? undefined,
    staleTime: preset === 'today' ? 0 : SWR_TTL_MS,
    placeholderData: (prev) => prev,
    queryFn: async ({ signal }) => {
      const bypass = forceRefreshRef.current;
      forceRefreshRef.current = false;
      const res = await adminApi.getGa4Reports(
        {
          preset,
          ...(preset === 'custom' && appliedCustom
            ? { startDate: appliedCustom.start, endDate: appliedCustom.end }
            : {}),
          compare,
          ...(countryFilter ? { country: countryFilter } : {}),
          ...(deviceFilter ? { device: deviceFilter } : {}),
          ...(sourceFilter ? { source: sourceFilter } : {}),
          ...(landingFilter ? { landingPage: landingFilter } : {}),
          ...(bypass ? { refresh: true } : {}),
        },
        signal,
      );
      if (res.configured) {
        const sanitized = sanitizeSingleDayReport(res);
        writeSwr(swrKey, sanitized);
        return sanitized;
      }
      return res;
    },
  });

  const report = reportQuery.data?.configured ? reportQuery.data : null;
  const configBlocked = reportQuery.data && !reportQuery.data.configured ? reportQuery.data : null;

  const realtimeQuery = useQuery<RealtimePayload>({
    queryKey: ['admin', 'ga4', 'realtime'],
    enabled: activeTab === 'realtime' && Boolean(report),
    refetchInterval: activeTab === 'realtime' && Boolean(report) && autoRealtime ? 30_000 : false,
    refetchIntervalInBackground: false,
    placeholderData: (prev) => prev,
    queryFn: ({ signal }) => adminApi.getGa4Realtime(false, signal),
  });

  const oauthStartMutation = useMutation({
    mutationFn: () => adminApi.startGa4OAuth(window.location.origin),
    onSuccess: (res) => {
      window.location.href = res.authorizationUrl;
    },
    onError: (err) => {
      pushToast({ tone: 'error', title: 'Unable to start Google OAuth', detail: err.message });
    },
  });

  const disconnectMutation = useMutation({
    mutationFn: () => adminApi.disconnectGa4(),
    onSuccess: async () => {
      memorySwr.clear();
      pushToast({ tone: 'info', title: 'Google Analytics disconnected' });
      await qc.invalidateQueries({ queryKey: ['admin', 'ga4'] });
    },
    onError: (err) => pushToast({ tone: 'error', title: 'Disconnect failed', detail: err.message }),
  });

  const activeFilterCount = [countryFilter, deviceFilter, sourceFilter, landingFilter].filter(
    Boolean,
  ).length;

  const clearFilters = () => {
    setCountryFilter('');
    setDeviceFilter('');
    setSourceFilter('');
    setLandingFilter('');
  };

  // Context-aware CSV export
  const exportCsv = () => {
    if (report) {
      let rows: string[] = [];
      if (activeTab === 'pages') {
        rows = [
          'path,title,views,unique_visitors,avg_engagement_seconds,engagement_rate,bounce_rate',
          ...report.pages.topPages.map(
            (p) =>
              `${JSON.stringify(p.path)},${JSON.stringify(p.title)},${p.views},${p.uniqueVisitors},${p.avgEngagementSeconds},${p.engagementRate},${p.bounceRate}`,
          ),
        ];
      } else if (activeTab === 'traffic') {
        rows = [
          'channel,source,medium,campaign,sessions,active_users,engagement_rate,conversions',
          ...report.traffic.sources.map(
            (s) =>
              `${JSON.stringify(s.channel)},${JSON.stringify(s.source)},${JSON.stringify(s.medium)},${JSON.stringify(s.campaign)},${s.sessions},${s.activeUsers},${s.engagementRate},${s.conversions}`,
          ),
        ];
      } else if (activeTab === 'geography' || activeTab === 'audience') {
        rows = [
          'country,country_code,active_users,total_users,sessions,engagement_rate',
          ...report.geography.countries.map(
            (c) =>
              `${JSON.stringify(c.country)},${JSON.stringify(c.countryCode)},${c.activeUsers},${c.totalUsers},${c.sessions},${c.engagementRate}`,
          ),
        ];
      } else {
        rows = [
          'date,active_users,new_users,sessions,page_views,engagement_rate,bounce_rate,event_count,conversions',
          ...report.trends.map(
            (t) =>
              `${JSON.stringify(t.date)},${t.activeUsers},${t.newUsers},${t.sessions},${t.pageViews},${t.engagementRate},${t.bounceRate},${t.eventCount},${t.conversions}`,
          ),
        ];
      }
      const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ga4-${activeTab}-${report.range.startDate}-${report.range.endDate}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }

    if (firstPartyQuery.data) {
      const rows = [
        'bucket,page_views,interactions,total',
        ...firstPartyQuery.data.dailySeries.map(
          (d) =>
            `${JSON.stringify(d.day)},${d.pageViews},${d.interactions},${d.pageViews + d.interactions}`,
        ),
      ];
      const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `portfolio-analytics-${fpDays}d.csv`;
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  const statusInfo = configBlocked?.configStatus ?? statusQuery.data;
  const lastUpdatedTs = report?.lastUpdatedAt || firstPartyQuery.dataUpdatedAt || null;

  return (
    <div className="space-y-4">
      {/* FIXED NON-RELOADABLE CONTROL STRIP */}
      <div className="admin-surface space-y-3 rounded-2xl p-3.5 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Date Presets */}
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Date range">
            {PRESET_BUTTONS.map((btn) => (
              <button
                key={btn.key}
                type="button"
                onClick={() => setPreset(btn.key)}
                className={`min-h-[34px] rounded-full px-3 text-xs font-semibold transition ${
                  preset === btn.key
                    ? 'bg-[var(--accent)] text-white shadow-sm shadow-blue-600/25'
                    : 'admin-muted text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>

          {/* Action Controls */}
          <div className="flex flex-wrap items-center gap-2">
            {report || statusInfo?.connected ? (
              <>
                <label className="admin-muted inline-flex min-h-[34px] cursor-pointer items-center gap-2 rounded-full px-3 text-xs font-medium text-[var(--text-primary)]">
                  <input
                    type="checkbox"
                    checked={compare}
                    onChange={(e) => setCompare(e.target.checked)}
                    className="h-3.5 w-3.5 rounded accent-[var(--accent)]"
                  />
                  <span>Compare prev</span>
                </label>

                <button
                  type="button"
                  onClick={() => setFiltersOpen((v) => !v)}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3 text-xs font-medium transition ${
                    filtersOpen || activeFilterCount > 0
                      ? 'border border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'admin-muted text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <FilterIcon className="h-3.5 w-3.5" />
                  <span>Filters</span>
                  {activeFilterCount > 0 ? (
                    <span className="rounded-full bg-[var(--accent)] px-1.5 py-0.2 font-mono text-[10px] text-white">
                      {activeFilterCount}
                    </span>
                  ) : null}
                </button>
              </>
            ) : null}

            <Button size="sm" variant="secondary" onClick={exportCsv}>
              <DownloadIcon className="h-3.5 w-3.5" />
              <span>CSV</span>
            </Button>

            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                forceRefreshRef.current = true;
                void reportQuery.refetch();
                if (activeTab === 'realtime' && report) void realtimeQuery.refetch();
                void firstPartyQuery.refetch();
              }}
              disabled={reportQuery.isFetching || firstPartyQuery.isFetching}
            >
              <RefreshIcon
                className={`h-3.5 w-3.5 ${
                  reportQuery.isFetching || firstPartyQuery.isFetching ? 'animate-spin' : ''
                }`}
              />
              <span>Refresh</span>
            </Button>

            {statusInfo?.connected ? (
              <button
                type="button"
                title="Disconnect Google Analytics OAuth"
                aria-label="Disconnect Google Analytics OAuth"
                disabled={disconnectMutation.isPending}
                onClick={() => disconnectMutation.mutate()}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-rose-500/30 bg-rose-500/10 text-rose-500 transition hover:bg-rose-500/20"
              >
                <LogOutIcon className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
        </div>

        {/* Custom Range Drawer */}
        {preset === 'custom' ? (
          <div className="flex flex-wrap items-end gap-2 border-t border-[var(--border-subtle)] pt-3">
            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase text-[var(--text-muted)]">
                Start Date
              </label>
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="admin-input min-h-[34px] text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase text-[var(--text-muted)]">
                End Date
              </label>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="admin-input min-h-[34px] text-xs"
              />
            </div>
            <Button
              size="sm"
              variant="primary"
              disabled={!customStart || !customEnd || customStart > customEnd}
              onClick={() => setAppliedCustom({ start: customStart, end: customEnd })}
            >
              Apply
            </Button>
          </div>
        ) : null}

        {/* Collapsible GA4 Dimension Filter Drawer */}
        {filtersOpen && report ? (
          <div className="grid grid-cols-1 gap-2.5 border-t border-[var(--border-subtle)] pt-3 sm:grid-cols-2 lg:grid-cols-5">
            <select
              aria-label="Filter by Country"
              value={countryFilter}
              onChange={(e) => setCountryFilter(e.target.value)}
              className="admin-input min-h-[36px] text-xs"
            >
              <option value="">All Countries</option>
              {report.filterOptions.countries.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by Device"
              value={deviceFilter}
              onChange={(e) => setDeviceFilter(e.target.value)}
              className="admin-input min-h-[36px] text-xs"
            >
              <option value="">All Devices</option>
              {report.filterOptions.devices.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by Source"
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              className="admin-input min-h-[36px] text-xs"
            >
              <option value="">All Sources</option>
              {report.filterOptions.sources.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by Landing Page"
              value={landingFilter}
              onChange={(e) => setLandingFilter(e.target.value)}
              className="admin-input min-h-[36px] text-xs"
            >
              <option value="">All Landing Pages</option>
              {report.filterOptions.landingPages.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>

            <Button
              size="sm"
              variant="ghost"
              onClick={clearFilters}
              disabled={activeFilterCount === 0}
            >
              Clear Filters
            </Button>
          </div>
        ) : null}

        {/* Resolved Date & Timestamp Metadata Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5 text-[11px] text-[var(--text-muted)]">
          <span>
            {report ? (
              <>
                {formatRangeDisplay(report.range.startDate, report.range.endDate)} (
                {report.timezone})
                {report.range.prevStartDate && report.range.prevEndDate
                  ? ` · vs ${formatRangeDisplay(report.range.prevStartDate, report.range.prevEndDate)}`
                  : ''}
              </>
            ) : firstPartyQuery.data ? (
              <>
                {new Date(firstPartyQuery.data.fromDate).toLocaleDateString('en-IN', {
                  timeZone: 'Asia/Kolkata',
                })}{' '}
                –{' '}
                {new Date(firstPartyQuery.data.toDate).toLocaleDateString('en-IN', {
                  timeZone: 'Asia/Kolkata',
                })}{' '}
                (Asia/Kolkata) · First-Party PostgreSQL Telemetry
              </>
            ) : (
              'Preparing telemetry window...'
            )}
          </span>

          <span className="flex items-center gap-2 font-mono">
            {reportQuery.isFetching || firstPartyQuery.isFetching ? (
              <span className="text-[var(--accent)]">Syncing...</span>
            ) : null}
            <span>
              Last updated:{' '}
              {lastUpdatedTs
                ? `${new Date(lastUpdatedTs).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST`
                : 'Syncing...'}
            </span>
          </span>
        </div>
      </div>

      {/* 9-TAB HORIZONTAL RAIL (stays mounted cleanly at 0ms unless GA4 OAuth is unconfigured) */}
      {!configBlocked ? (
        <div
          className="flex items-center gap-1.5 overflow-x-auto pb-1"
          role="tablist"
          aria-label="Analytics sections"
        >
          {ANALYTICS_TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(t.key)}
                className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition ${
                  active
                    ? 'bg-[var(--accent)] text-white shadow-sm shadow-blue-600/25'
                    : 'admin-surface text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      ) : null}

      {/* PARTIALLY RELOADED ANALYTICS BODY */}
      {reportQuery.isLoading && !reportQuery.data ? (
        <AnalyticsBodySkeleton />
      ) : reportQuery.isError ? (
        <StatePanel
          kind="error"
          title="Unable to load Google Analytics 4 reports"
          message={reportQuery.error.message}
          action={
            <Button size="sm" variant="secondary" onClick={() => void reportQuery.refetch()}>
              Retry Report Load
            </Button>
          }
        />
      ) : report ? (
        <ProgressiveStage
          key={activeTab}
          index={0}
          className={`transition-opacity duration-150 ${reportQuery.isFetching ? 'opacity-70' : 'opacity-100'}`}
        >
          <Ga4TabsView
            activeTab={activeTab}
            report={report}
            realtime={realtimeQuery.data ?? null}
            realtimeLoading={realtimeQuery.isFetching}
            autoRealtime={autoRealtime}
            onToggleAutoRealtime={() => setAutoRealtime((v) => !v)}
            onRefreshRealtime={() => void realtimeQuery.refetch()}
            selectedCountry={countryFilter}
            onFilterCountry={(c) => setCountryFilter((prev) => (prev === c ? '' : c))}
            onFilterSource={(s) => setSourceFilter((prev) => (prev === s ? '' : s))}
          />
        </ProgressiveStage>
      ) : (
        /* GA4 OAuth Connect Card + Immediate Live First-Party PostgreSQL Analytics */
        <div className="space-y-5">
          <Card
            title="Connect Google Analytics 4 (9-Tab GA4 & Realtime Suite)"
            description="Authorize read-only Google Analytics Data API access via encrypted server-side OAuth tokens."
            actions={
              <Badge dot tone={statusInfo?.secretsReady ? 'info' : 'warning'}>
                {statusInfo?.secretsReady ? 'OAuth Ready' : 'Env Setup Needed'}
              </Badge>
            }
          >
            <div className="space-y-3 text-xs text-[var(--text-secondary)]">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={statusInfo?.hasClientId ? 'success' : 'warning'}>
                  GOOGLE_CLIENT_ID: {statusInfo?.hasClientId ? 'Set' : 'Missing'}
                </Badge>
                <Badge tone={statusInfo?.hasClientSecret ? 'success' : 'warning'}>
                  GOOGLE_CLIENT_SECRET: {statusInfo?.hasClientSecret ? 'Set' : 'Missing'}
                </Badge>
                <Badge tone={statusInfo?.hasPropertyId ? 'success' : 'warning'}>
                  GA4_PROPERTY_ID: {statusInfo?.hasPropertyId ? 'Set' : 'Missing'}
                </Badge>
                <Badge tone={statusInfo?.migrationRequired ? 'danger' : 'success'}>
                  DB Table:{' '}
                  {statusInfo?.migrationRequired ? 'Migration 202612060005 Needed' : 'Ready'}
                </Badge>
              </div>

              {statusInfo?.redirectUri ? (
                <p className="font-mono text-[11px] text-[var(--text-muted)]">
                  Authorized Redirect URI:{' '}
                  <span className="text-[var(--text-primary)]">{statusInfo.redirectUri}</span>
                </p>
              ) : null}

              {configBlocked?.message ? (
                <p className="text-xs text-amber-500">{configBlocked.message}</p>
              ) : null}

              <div className="pt-1">
                <Button
                  size="sm"
                  variant="primary"
                  disabled={
                    !statusInfo?.secretsReady ||
                    Boolean(statusInfo?.migrationRequired) ||
                    oauthStartMutation.isPending
                  }
                  onClick={() => oauthStartMutation.mutate()}
                >
                  <GlobeIcon className="h-3.5 w-3.5" />
                  <span>
                    {oauthStartMutation.isPending
                      ? 'Redirecting to Google...'
                      : 'Continue with Google Analytics'}
                  </span>
                </Button>
              </div>
            </div>
          </Card>

          {firstPartyQuery.isLoading ? (
            <AnalyticsBodySkeleton />
          ) : firstPartyQuery.data ? (
            <FirstPartyAnalyticsView
              data={firstPartyQuery.data}
              windowLabel={fpDays === 1 ? '24h' : `${fpDays}d`}
            />
          ) : null}
        </div>
      )}
    </div>
  );
}
