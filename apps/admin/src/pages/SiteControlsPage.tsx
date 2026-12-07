import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { adminApi, type SiteSettingsRecord } from '../lib/apiClient.js';
import { Badge, Button, Card, StatePanel, ToggleSwitch } from '../components/ui/Primitives.js';
import { TablePageSkeleton } from '../components/ui/Skeletons.js';
import { ArrowRightIcon, FileTextIcon } from '../components/ui/Icons.js';
import { useToast } from '../components/ui/ToastProvider.js';

export function SiteControlsPage() {
  const qc = useQueryClient();
  const { pushToast } = useToast();
  const settingsQuery = useQuery({
    queryKey: ['admin', 'settings'],
    queryFn: () => adminApi.getSiteSettings(),
  });

  const [formDraft, setFormDraft] = useState<SiteSettingsRecord | null>(null);
  const form = formDraft ?? settingsQuery.data ?? null;
  const setForm = setFormDraft;

  const saveMutation = useMutation({
    mutationFn: (next: SiteSettingsRecord) =>
      adminApi.updateSiteSettings({
        availability: next.availability,
        emailAck: next.emailAck,
        announcement: next.announcement,
        ...(next.runtimeControls ? { runtimeControls: next.runtimeControls } : {}),
        ...(next.analyticsConfig ? { analyticsConfig: next.analyticsConfig } : {}),
        ...(next.adminPreferences ? { adminPreferences: next.adminPreferences } : {}),
      }),
    onSuccess: async (updated) => {
      setForm(updated);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['admin', 'settings'] }),
        qc.invalidateQueries({ queryKey: ['admin', 'overview'] }),
        qc.invalidateQueries({ queryKey: ['admin', 'operations'] }),
        qc.invalidateQueries({ queryKey: ['admin', 'mail'] }),
        qc.invalidateQueries({ queryKey: ['admin', 'gmail'] }),
      ]);
      pushToast({
        tone: 'success',
        title: 'Site & runtime controls saved',
        detail: 'Live flags updated and public cache revalidation enqueued.',
      });
    },
    onError: (err) => pushToast({ tone: 'error', title: 'Update failed', detail: err.message }),
  });

  if (settingsQuery.isLoading || !form) {
    return <TablePageSkeleton />;
  }

  if (settingsQuery.isError) {
    return (
      <StatePanel
        kind="error"
        title="Failed to load settings"
        message={settingsQuery.error.message}
      />
    );
  }

  const runtimeControls = form.runtimeControls ?? {
    resendInboundEnabled: false,
    gmailIntegrationEnabled: false,
    crossSiteCookieMode: false,
    inlineOutboxPoller: false,
  };
  const analyticsConfig = form.analyticsConfig ?? {
    enabled: true,
    respectDnt: true,
  };
  const adminPreferences = form.adminPreferences ?? {
    displayTimezone: 'Asia/Kolkata',
    reducedMotionOverride: 'system' as const,
    notifyOnEnquiry: true,
    notifyOnSecurityAlert: true,
    compactDensity: false,
  };

  const patchRuntime = (patch: Partial<typeof runtimeControls>) => {
    setForm({
      ...form,
      runtimeControls: { ...runtimeControls, ...patch },
    });
  };

  const patchAnalytics = (patch: Partial<typeof analyticsConfig>) => {
    setForm({
      ...form,
      analyticsConfig: { ...analyticsConfig, ...patch },
    });
  };

  const patchPreferences = (patch: Partial<typeof adminPreferences>) => {
    setForm({
      ...form,
      adminPreferences: { ...adminPreferences, ...patch },
    });
  };

  return (
    <div className="space-y-6">
      <Card
        title="Job-Seeking Availability Banner"
        description="Defaults OFF. When OFF, the public portfolio omits any availability indicator completely and never displays negative phrasing."
        actions={
          <Badge dot tone={form.availability.enabled ? 'success' : 'neutral'}>
            {form.availability.enabled ? 'Public Pill Active' : 'Hidden (OFF)'}
          </Badge>
        }
      >
        <div className="space-y-4">
          <div className="admin-muted rounded-xl p-4">
            <ToggleSwitch
              checked={form.availability.enabled}
              onChange={(enabled) =>
                setForm({
                  ...form,
                  availability: { ...form.availability, enabled },
                })
              }
              label="Display availability indicator on public Hero section"
            />
          </div>

          <div>
            <label
              htmlFor="availability-label-input"
              className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]"
            >
              Public Availability Label
            </label>
            <input
              id="availability-label-input"
              className="admin-input"
              value={form.availability.label}
              onChange={(e) =>
                setForm({
                  ...form,
                  availability: { ...form.availability, label: e.target.value },
                })
              }
            />
          </div>
        </div>
      </Card>

      <Card
        title="Communications & Announcement Controls"
        description="Control automatic visitor acknowledgements and optional top announcement strip."
      >
        <div className="space-y-4">
          <div className="admin-muted space-y-3.5 rounded-xl p-4">
            <ToggleSwitch
              checked={form.emailAck.enabled}
              onChange={(enabled) => setForm({ ...form, emailAck: { enabled } })}
              label="Send automatic acknowledgement email on valid public contact submission"
            />

            <div className="border-t border-[var(--border-subtle)] pt-3.5">
              <ToggleSwitch
                checked={form.announcement.enabled}
                onChange={(enabled) =>
                  setForm({
                    ...form,
                    announcement: { ...form.announcement, enabled },
                  })
                }
                label="Enable subtle announcement strip"
              />
            </div>
          </div>

          {form.announcement.enabled ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                className="admin-input"
                placeholder="Announcement text"
                value={form.announcement.text}
                onChange={(e) =>
                  setForm({
                    ...form,
                    announcement: { ...form.announcement, text: e.target.value },
                  })
                }
              />
              <input
                type="url"
                className="admin-input font-mono"
                placeholder="Optional HTTPS link"
                value={form.announcement.href}
                onChange={(e) =>
                  setForm({
                    ...form,
                    announcement: { ...form.announcement, href: e.target.value },
                  })
                }
              />
            </div>
          ) : null}
        </div>
      </Card>

      <Card
        title="Runtime Boolean Controls (Live API Flags)"
        description="Moved out of environment variables so you can toggle integrations, background polling, cookies, and analytics directly from Admin."
        actions={<Badge tone="info">Stored in Postgres</Badge>}
      >
        <div className="admin-muted space-y-4 rounded-xl p-4">
          <ToggleSwitch
            checked={runtimeControls.resendInboundEnabled}
            onChange={(resendInboundEnabled) => patchRuntime({ resendInboundEnabled })}
            label="Resend Inbound Domain Mail"
            description="Processes inbound emails received via Svix webhooks for your custom mail domain."
          />

          <div className="border-t border-[var(--border-subtle)] pt-4">
            <ToggleSwitch
              checked={runtimeControls.gmailIntegrationEnabled}
              onChange={(gmailIntegrationEnabled) => patchRuntime({ gmailIntegrationEnabled })}
              label="Gmail OAuth Connector"
              description="Enables Google OAuth connection & sync in the Gmail Mailbox module (requires Google Client ID & Secret)."
            />
          </div>

          <div className="border-t border-[var(--border-subtle)] pt-4">
            <ToggleSwitch
              checked={runtimeControls.inlineOutboxPoller}
              onChange={(inlineOutboxPoller) => patchRuntime({ inlineOutboxPoller })}
              label="Inline Background Outbox Poller"
              description="Runs the background outbox worker inside the API server process for single-instance hosts."
            />
          </div>

          <div className="border-t border-[var(--border-subtle)] pt-4">
            <ToggleSwitch
              checked={runtimeControls.crossSiteCookieMode}
              onChange={(crossSiteCookieMode) => patchRuntime({ crossSiteCookieMode })}
              label="Cross-Site Staging Cookie Mode (SameSite=None)"
              description="Enables cross-origin session cookies across separate domains; keep OFF when Admin & API share .chandraprakash.me."
            />
          </div>

          <div className="border-t border-[var(--border-subtle)] pt-4">
            <ToggleSwitch
              checked={analyticsConfig.enabled}
              onChange={(enabled) => patchAnalytics({ enabled })}
              label="Collect Privacy-Safe Portfolio Analytics"
              description="Records aggregate route views and project/social clicks (zero cookies or IP storage)."
            />
          </div>

          <div className="border-t border-[var(--border-subtle)] pt-4">
            <ToggleSwitch
              checked={analyticsConfig.respectDnt}
              onChange={(respectDnt) => patchAnalytics({ respectDnt })}
              label="Honor Browser Do-Not-Track (DNT) & Opt-Out"
              description="Skips telemetry recording automatically when visitors opt out or send DNT signals."
            />
          </div>
        </div>

        <div className="mt-5 flex justify-end border-t border-[var(--border-subtle)] pt-4">
          <Button
            variant="primary"
            disabled={saveMutation.isPending}
            onClick={() => saveMutation.mutate(form)}
          >
            {saveMutation.isPending ? 'Saving...' : 'Save & Publish Controls'}
          </Button>
        </div>
      </Card>

      <Card
        title="Admin Preferences & Workspace Defaults"
        description="Timezone display defaults, accessibility motion override, and alert preferences persisted cleanly."
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="admin-pref-tz"
                className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]"
              >
                Dashboard Display Timezone
              </label>
              <select
                id="admin-pref-tz"
                className="admin-input"
                value={adminPreferences.displayTimezone}
                onChange={(e) => patchPreferences({ displayTimezone: e.target.value })}
              >
                <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                <option value="UTC">UTC</option>
                <option value="America/New_York">America/New_York</option>
                <option value="Europe/London">Europe/London</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="admin-pref-motion"
                className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]"
              >
                Motion Preference
              </label>
              <select
                id="admin-pref-motion"
                className="admin-input"
                value={adminPreferences.reducedMotionOverride}
                onChange={(e) =>
                  patchPreferences({
                    reducedMotionOverride: e.target
                      .value as typeof adminPreferences.reducedMotionOverride,
                  })
                }
              >
                <option value="system">Follow System Setting</option>
                <option value="reduce">Reduce Motion Always</option>
                <option value="no-preference">Allow Smooth Transitions</option>
              </select>
            </div>
          </div>

          <div className="admin-muted space-y-3 rounded-xl p-4">
            <ToggleSwitch
              checked={adminPreferences.notifyOnEnquiry}
              onChange={(notifyOnEnquiry) => patchPreferences({ notifyOnEnquiry })}
              label="Notify on new public contact enquiries"
            />
            <div className="border-t border-[var(--border-subtle)] pt-3">
              <ToggleSwitch
                checked={adminPreferences.notifyOnSecurityAlert}
                onChange={(notifyOnSecurityAlert) => patchPreferences({ notifyOnSecurityAlert })}
                label="Notify on admin security events (OTP, password, email changes)"
              />
            </div>
            <div className="border-t border-[var(--border-subtle)] pt-3">
              <ToggleSwitch
                checked={adminPreferences.compactDensity}
                onChange={(compactDensity) => patchPreferences({ compactDensity })}
                label="Prefer compact table & card density"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              variant="secondary"
              disabled={saveMutation.isPending}
              onClick={() => saveMutation.mutate(form)}
            >
              {saveMutation.isPending ? 'Saving...' : 'Save Preferences'}
            </Button>
          </div>
        </div>
      </Card>

      <Card
        title="Resume PDF Management"
        description="Managed via Cloudflare R2 Media Library pipeline. No synthetic or placeholder resume URL is set."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge dot tone={form.resume?.url ? 'success' : 'neutral'}>
              {form.resume?.url ? 'Active PDF Live' : 'No Active PDF'}
            </Badge>
            <Link to="/resume">
              <Button size="sm" variant="secondary">
                <FileTextIcon className="h-3.5 w-3.5" />
                <span>Open Resume Manager</span>
                <ArrowRightIcon className="h-3 w-3" />
              </Button>
            </Link>
          </div>
        }
      >
        <p className="admin-muted rounded-xl p-3.5 text-xs text-[var(--text-secondary)]">
          Current public resume URL:{' '}
          <span className="font-mono text-[var(--text-primary)]">
            {form.resume?.url ?? 'None configured (Hero CTA routes to #projects)'}
          </span>
        </p>
      </Card>
    </div>
  );
}
