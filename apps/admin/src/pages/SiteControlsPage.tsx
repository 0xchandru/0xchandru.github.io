import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { adminApi, type SiteSettingsRecord } from '../lib/apiClient.js';
import { Badge, Button, Card, StatePanel, ToggleSwitch } from '../components/ui/Primitives.js';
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
      }),
    onSuccess: async (updated) => {
      setForm(updated);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['admin', 'settings'] }),
        qc.invalidateQueries({ queryKey: ['admin', 'overview'] }),
      ]);
      pushToast({
        tone: 'success',
        title: 'Site settings saved',
        detail: 'Public cache revalidation event enqueued.',
      });
    },
    onError: (err) => pushToast({ tone: 'error', title: 'Update failed', detail: err.message }),
  });

  if (settingsQuery.isLoading || !form) {
    return <StatePanel kind="loading" title="Loading site controls..." />;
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
        title="Contact & Announcement Controls"
        description="Control automatic Resend visitor acknowledgement and optional announcement banner."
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

          <div className="flex justify-end border-t border-[var(--border-subtle)] pt-4">
            <Button
              variant="primary"
              disabled={saveMutation.isPending}
              onClick={() => saveMutation.mutate(form)}
            >
              {saveMutation.isPending ? 'Saving...' : 'Save & Publish Controls'}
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
