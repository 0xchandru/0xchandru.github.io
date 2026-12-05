import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { adminApi, type SocialLinkRecord } from '../lib/apiClient.js';
import { Badge, Button, Card, StatePanel } from '../components/ui/Primitives.js';
import { useToast } from '../components/ui/ToastProvider.js';

export function SocialLinksPage() {
  const qc = useQueryClient();
  const { pushToast } = useToast();
  const [rowsDraft, setRowsDraft] = useState<SocialLinkRecord[] | null>(null);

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

  const updateRowField = (idx: number, patch: Partial<SocialLinkRecord>) => {
    setRowsDraft(rows.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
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
    <Card
      title="Social Provider Slots"
      description="GitHub and TryHackMe use supplied URLs. Disabled slots never render blank icons publicly. Enabling a provider requires a valid HTTPS URL."
    >
      <div className="space-y-3">
        {rows.map((row, idx) => (
          <div key={row.provider} className="rounded-xl border border-[var(--border-subtle)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-semibold uppercase">{row.provider}</span>
                <Badge tone={row.enabled ? 'success' : 'neutral'}>
                  {row.enabled ? 'Enabled' : 'Disabled'}
                </Badge>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={idx === 0 || reorderMutation.isPending}
                  onClick={() => moveRow(idx, -1)}
                  aria-label={`Move ${row.label} up`}
                >
                  Move Up
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={idx === rows.length - 1 || reorderMutation.isPending}
                  onClick={() => moveRow(idx, 1)}
                  aria-label={`Move ${row.label} down`}
                >
                  Move Down
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={saveRowMutation.isPending}
                  onClick={() => saveRowMutation.mutate(row)}
                >
                  Save
                </Button>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs text-[var(--text-secondary)]">Label</label>
                <input
                  className="admin-input"
                  value={row.label}
                  onChange={(e) => updateRowField(idx, { label: e.target.value })}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs text-[var(--text-secondary)]">
                  Verified Profile URL
                </label>
                <input
                  type="url"
                  className="admin-input font-mono"
                  placeholder="https://..."
                  value={row.url}
                  onChange={(e) => updateRowField(idx, { url: e.target.value })}
                />
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-4 text-xs text-[var(--text-secondary)]">
              <label className="flex items-center gap-2 font-medium text-[var(--text-primary)]">
                <input
                  type="checkbox"
                  checked={row.enabled}
                  onChange={(e) => updateRowField(idx, { enabled: e.target.checked })}
                />
                Enable publicly
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={row.showInFooter}
                  onChange={(e) => updateRowField(idx, { showInFooter: e.target.checked })}
                />
                Show in Footer
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={row.showInContact}
                  onChange={(e) => updateRowField(idx, { showInContact: e.target.checked })}
                />
                Show in Profiles / Contact
              </label>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}
