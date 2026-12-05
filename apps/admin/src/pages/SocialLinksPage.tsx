import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { adminApi, type SocialLinkRecord } from '../lib/apiClient.js';
import {
  Badge,
  Button,
  Card,
  FormSheet,
  StatePanel,
  ToggleSwitch,
} from '../components/ui/Primitives.js';
import {
  ChevronDownIcon,
  ChevronUpIcon,
  EditIcon,
  ExternalLinkIcon,
  GripIcon,
  SocialBrandBadge,
} from '../components/ui/Icons.js';
import { useToast } from '../components/ui/ToastProvider.js';

export function SocialLinksPage() {
  const qc = useQueryClient();
  const { pushToast } = useToast();
  const [rowsDraft, setRowsDraft] = useState<SocialLinkRecord[] | null>(null);
  const [editingRow, setEditingRow] = useState<SocialLinkRecord | null>(null);

  const listQuery = useQuery({
    queryKey: ['admin', 'social-links'],
    queryFn: () => adminApi.listSocialLinks(),
  });

  const rows = rowsDraft ?? listQuery.data?.items ?? [];

  const invalidate = () => qc.invalidateQueries({ queryKey: ['admin', 'social-links'] });

  const saveRowMutation = useMutation({
    mutationFn: (row: SocialLinkRecord) =>
      adminApi.updateSocialLink({
        provider: row.provider,
        label: row.label,
        url: row.url.trim(),
        enabled: row.enabled,
        showInHeader: row.showInHeader,
        showInFooter: row.showInFooter,
        showInContact: row.showInContact,
        sortOrder: row.sortOrder,
      }),
    onSuccess: async (res) => {
      setRowsDraft(null);
      setEditingRow(null);
      await invalidate();
      pushToast({ tone: 'success', title: `Saved ${res.socialLink.label}` });
    },
    onError: (err) => pushToast({ tone: 'error', title: 'Validation error', detail: err.message }),
  });

  const reorderMutation = useMutation({
    mutationFn: (items: Array<{ provider: SocialLinkRecord['provider']; sortOrder: number }>) =>
      adminApi.reorderSocialLinks({ items }),
    onSuccess: async () => {
      setRowsDraft(null);
      await invalidate();
      pushToast({ tone: 'success', title: 'Social display order updated' });
    },
  });

  const moveRow = (index: number, delta: -1 | 1) => {
    const nextIndex = index + delta;
    if (nextIndex < 0 || nextIndex >= rows.length) return;
    const next = [...rows];
    const [moved] = next.splice(index, 1);
    next.splice(nextIndex, 0, moved!);
    const reordered = next.map((item, idx) => ({ ...item, sortOrder: idx + 1 }));
    setRowsDraft(reordered);
    reorderMutation.mutate(
      reordered.map((r) => ({ provider: r.provider, sortOrder: r.sortOrder })),
    );
  };

  if (listQuery.isLoading) {
    return <StatePanel kind="loading" title="Loading social provider slots..." />;
  }

  if (listQuery.isError) {
    return (
      <StatePanel
        kind="error"
        title="Failed to load social links"
        message={listQuery.error.message}
      />
    );
  }

  return (
    <div className="space-y-6">
      <Card
        title="Social Media & Platform Links"
        description="Reorder slots smoothly, toggle public visibility switches, or edit profile URLs. Disabled slots never render blank icons publicly."
      >
        <div className="space-y-2.5">
          {rows.map((row, idx) => (
            <div
              key={row.provider}
              className="admin-muted flex flex-wrap items-center justify-between gap-4 rounded-xl px-4 py-3.5 transition hover:border-[var(--border-strong)]"
            >
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <div className="flex flex-col items-center gap-0.5">
                  <button
                    type="button"
                    disabled={idx === 0 || reorderMutation.isPending}
                    onClick={() => moveRow(idx, -1)}
                    aria-label={`Move ${row.label} up`}
                    className="rounded p-0.5 text-[var(--text-muted)] transition hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] disabled:opacity-30"
                  >
                    <ChevronUpIcon className="h-3.5 w-3.5" />
                  </button>
                  <GripIcon className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  <button
                    type="button"
                    disabled={idx === rows.length - 1 || reorderMutation.isPending}
                    onClick={() => moveRow(idx, 1)}
                    aria-label={`Move ${row.label} down`}
                    className="rounded p-0.5 text-[var(--text-muted)] transition hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] disabled:opacity-30"
                  >
                    <ChevronDownIcon className="h-3.5 w-3.5" />
                  </button>
                </div>

                <SocialBrandBadge provider={row.provider} />

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-[var(--text-primary)]">
                      {row.label}
                    </span>
                    <Badge tone={row.enabled ? 'success' : 'neutral'}>
                      {row.enabled ? 'Enabled' : 'Off'}
                    </Badge>
                  </div>
                  {row.url ? (
                    <a
                      href={row.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-0.5 inline-flex max-w-full items-center gap-1 truncate font-mono text-xs text-[var(--accent)] hover:underline"
                    >
                      <span className="truncate">{row.url}</span>
                      <ExternalLinkIcon className="h-3 w-3 shrink-0" />
                    </a>
                  ) : (
                    <p className="mt-0.5 text-xs italic text-[var(--text-muted)]">
                      No verified URL configured yet
                    </p>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-3">
                <Button size="sm" variant="secondary" onClick={() => setEditingRow({ ...row })}>
                  <EditIcon className="h-3.5 w-3.5" />
                  <span>Edit</span>
                </Button>

                <ToggleSwitch
                  checked={row.enabled}
                  showStateText
                  disabled={saveRowMutation.isPending}
                  label=""
                  ariaLabel={`Toggle ${row.label} visibility`}
                  onChange={(nextEnabled) =>
                    saveRowMutation.mutate({
                      ...row,
                      enabled: nextEnabled,
                    })
                  }
                />
              </div>
            </div>
          ))}
        </div>
      </Card>

      <FormSheet
        open={Boolean(editingRow)}
        onClose={() => setEditingRow(null)}
        title={editingRow ? `Edit ${editingRow.label}` : 'Edit Social Link'}
        description="Updates label, verified HTTPS profile URL, and placement switches."
      >
        {editingRow ? (
          <form
            className="space-y-4"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              saveRowMutation.mutate(editingRow);
            }}
          >
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                Display Label
              </label>
              <input
                required
                className="admin-input"
                value={editingRow.label}
                onChange={(e) => setEditingRow({ ...editingRow, label: e.target.value })}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                Verified Profile URL (HTTPS)
              </label>
              <input
                type="url"
                className="admin-input font-mono"
                placeholder="https://..."
                value={editingRow.url}
                onChange={(e) => setEditingRow({ ...editingRow, url: e.target.value })}
              />
            </div>

            <div className="admin-muted space-y-3 rounded-xl p-3.5">
              <ToggleSwitch
                checked={editingRow.enabled}
                onChange={(enabled) => setEditingRow({ ...editingRow, enabled })}
                label="Enable publicly"
                description="Enabling a slot requires a valid HTTPS URL."
              />
              <ToggleSwitch
                checked={editingRow.showInFooter}
                onChange={(showInFooter) => setEditingRow({ ...editingRow, showInFooter })}
                label="Show in Footer"
              />
              <ToggleSwitch
                checked={editingRow.showInContact}
                onChange={(showInContact) => setEditingRow({ ...editingRow, showInContact })}
                label="Show in Profiles / Contact"
              />
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
              <Button type="button" variant="ghost" onClick={() => setEditingRow(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={saveRowMutation.isPending}>
                {saveRowMutation.isPending ? 'Saving...' : 'Save Changes'}
              </Button>
            </div>
          </form>
        ) : null}
      </FormSheet>
    </div>
  );
}
