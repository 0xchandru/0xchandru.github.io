import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { adminApi, type SiteSettingsRecord } from '../lib/apiClient.js';
import { Badge, Button, Card, StatePanel } from '../components/ui/Primitives.js';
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
          <Badge tone={form.availability.enabled ? 'success' : 'neutral'}>
            {form.availability.enabled ? 'Public Pill Active' : 'Hidden (OFF)'}
          </Badge>
        }
      >
        <div className="space-y-4">
          <label className="flex items-center gap-3 text-sm font-medium">
            <input
              type="checkbox"
              checked={form.availability.enabled}
              onChange={(e) =>
                setForm({
                  ...form,
                  availability: { ...form.availability, enabled: e.target.checked },
                })
              }
            />
            Display availability indicator on public Hero section
          </label>

          <div>
            <label htmlFor="availability-label-input" className="mb-1 block text-xs font-medium">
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
          <label className="flex items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={form.emailAck.enabled}
              onChange={(e) => setForm({ ...form, emailAck: { enabled: e.target.checked } })}
            />
            Send automatic acknowledgement email on valid public contact submission
          </label>

          <label className="flex items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={form.announcement.enabled}
              onChange={(e) =>
                setForm({
                  ...form,
                  announcement: { ...form.announcement, enabled: e.target.checked },
                })
              }
            />
            Enable subtle announcement strip
          </label>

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

          <div className="flex justify-end">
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
          <div className="flex items-center gap-2">
            <Badge tone={form.resume?.url ? 'success' : 'neutral'}>
              {form.resume?.url ? 'Active PDF Live' : 'No Active PDF'}
            </Badge>
            <Link to="/resume">
              <Button size="sm" variant="secondary">
                Open Resume Manager
              </Button>
            </Link>
          </div>
        }
      >
        <p className="text-xs text-[var(--text-secondary)]">
          Current public resume URL:{' '}
          <span className="font-mono">
            {form.resume?.url ?? 'None configured (Hero CTA routes to #projects)'}
          </span>
        </p>
      </Card>
    </div>
  );
}
