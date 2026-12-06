import { z } from 'zod';

export type AnalyticsTab =
  | 'overview'
  | 'realtime'
  | 'audience'
  | 'traffic'
  | 'pages'
  | 'devices'
  | 'engagement'
  | 'conversions'
  | 'geography';

export const DATE_PRESETS = ['today', 'yesterday', '7d', '28d', '30d', '90d', 'custom'] as const;

export type DatePreset = (typeof DATE_PRESETS)[number];

export const ga4ReportQuerySchema = z.object({
  preset: z.enum(DATE_PRESETS).default('28d'),
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  endDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  compare: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  country: z.string().trim().max(120).optional(),
  device: z.string().trim().max(64).optional(),
  source: z.string().trim().max(160).optional(),
  landingPage: z.string().trim().max(320).optional(),
  refresh: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

export type Ga4ReportQuery = z.infer<typeof ga4ReportQuerySchema>;

export interface MetricSummary {
  value: number;
  prev: number | null;
  delta: number | null;
}

export interface ConfigStatusPayload {
  configured: false;
  reauthRequired?: boolean;
  message?: string;
  configStatus: {
    configured: boolean;
    oauthMode?: boolean;
    secretsReady?: boolean;
    migrationRequired?: boolean;
    hasClientId?: boolean;
    hasClientSecret?: boolean;
    hasPropertyId: boolean;
    connected?: boolean;
    connectedByEmail?: string;
    connectedAt?: string | null;
    redirectUri?: string;
    measurementId: string;
    timezone: string;
  };
}

export interface Ga4StatusResponse {
  configured: boolean;
  oauthMode: boolean;
  secretsReady: boolean;
  migrationRequired: boolean;
  hasClientId: boolean;
  hasClientSecret: boolean;
  hasPropertyId: boolean;
  connected: boolean;
  connectedByEmail: string;
  connectedAt: string | null;
  redirectUri: string;
  measurementId: string;
  timezone: string;
}

export interface CoreReportPayload {
  configured: true;
  measurementId: string;
  timezone: string;
  lastUpdatedAt: string;
  range: {
    preset: DatePreset;
    startDate: string;
    endDate: string;
    prevStartDate: string | null;
    prevEndDate: string | null;
    compare: boolean;
  };
  overview: {
    totalUsers: MetricSummary;
    activeUsers: MetricSummary;
    newUsers: MetricSummary;
    returningUsers: MetricSummary;
    sessions: MetricSummary;
    pageViews: MetricSummary;
    viewsPerSession: MetricSummary;
    avgEngagementSeconds: MetricSummary;
    engagementRate: MetricSummary;
    bounceRate: MetricSummary;
    eventCount: MetricSummary;
    conversions: MetricSummary;
  };
  trends: Array<{
    date: string;
    prevDate: string | null;
    activeUsers: number;
    newUsers: number;
    sessions: number;
    pageViews: number;
    engagementSeconds: number;
    engagementRate: number;
    bounceRate: number;
    eventCount: number;
    conversions: number;
    prevActiveUsers: number | null;
    prevSessions: number | null;
    prevPageViews: number | null;
    prevConversions: number | null;
  }>;
  audience: {
    newUsers: number;
    returningUsers: number;
    languages: Array<{
      language: string;
      activeUsers: number;
      totalUsers: number;
      sessions: number;
    }>;
  };
  traffic: {
    channels: Array<{
      channel: string;
      sessions: number;
      activeUsers: number;
      conversions: number;
    }>;
    sources: Array<{
      channel: string;
      source: string;
      medium: string;
      campaign: string;
      sessions: number;
      activeUsers: number;
      newUsers: number;
      engagementRate: number;
      bounceRate: number;
      conversions: number;
    }>;
  };
  pages: {
    topPages: Array<{
      path: string;
      title: string;
      views: number;
      uniqueVisitors: number;
      avgEngagementSeconds: number;
      engagementRate: number;
      bounceRate: number;
    }>;
    landingPages: Array<{
      landingPage: string;
      sessions: number;
      activeUsers: number;
      engagementRate: number;
      bounceRate: number;
      conversions: number;
    }>;
  };
  devices: {
    categories: Array<{
      device: string;
      activeUsers: number;
      sessions: number;
      pageViews: number;
      engagementRate: number;
      bounceRate: number;
      conversions: number;
    }>;
    operatingSystems: Array<{ os: string; activeUsers: number; sessions: number }>;
    browsers: Array<{ browser: string; activeUsers: number; sessions: number }>;
    screenResolutions: Array<{ resolution: string; activeUsers: number; sessions: number }>;
  };
  engagement: {
    events: Array<{
      eventName: string;
      eventCount: number;
      users: number;
      conversions: number;
    }>;
  };
  conversions: {
    totalConversions: number;
    keyEvents: Array<{
      eventName: string;
      eventCount: number;
      users: number;
      conversions: number;
    }>;
  };
  geography: {
    countries: Array<{
      country: string;
      countryCode: string;
      activeUsers: number;
      totalUsers: number;
      sessions: number;
      engagementRate: number;
    }>;
    cities: Array<{
      city: string;
      country: string;
      countryCode: string;
      activeUsers: number;
      totalUsers: number;
      sessions: number;
      engagementRate: number;
    }>;
  };
  filterOptions: {
    countries: string[];
    devices: string[];
    sources: string[];
    landingPages: string[];
  };
}

export interface RealtimePayload {
  configured: boolean;
  reauthRequired?: boolean;
  lastUpdatedAt?: string;
  summary?: {
    activeUsersLast30Min: number;
    pageViewsLast30Min: number;
    eventsLast30Min: number;
    conversionsLast30Min: number;
  };
  perMinute?: Array<{
    minutesAgo: number;
    activeUsers: number;
    pageViews: number;
    eventCount: number;
  }>;
  locations?: Array<{ country: string; city: string; activeUsers: number }>;
  activePages?: Array<{ page: string; activeUsers: number; pageViews: number }>;
  devices?: Array<{ device: string; activeUsers: number }>;
  events?: Array<{ eventName: string; eventCount: number }>;
}
