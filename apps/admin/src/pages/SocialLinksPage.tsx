import { LUCIDE_ICON_BASE, SOCIAL_PROVIDER_SLOTS } from '@portfolio/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import { adminApi, type SocialLinkRecord } from '../lib/apiClient.js';
import { prepareMediaForUpload } from '../lib/imageOptimizer.js';
import {
  Button,
  FloatingAddButton,
  FormSheet,
  StatePanel,
  ToggleSwitch,
} from '../components/ui/Primitives.js';
import { SkeletonBlock } from '../components/ui/Skeletons.js';
import {
  ChevronDownIcon,
  ChevronUpIcon,
  EditIcon,
  ExternalLinkIcon,
  GripVerticalIcon,
  PlusIcon,
  RefreshIcon,
  ShareIcon,
  SocialBrandBadge,
  TrashIcon,
  UploadIcon,
} from '../components/ui/Icons.js';
import { useToast } from '../components/ui/ToastProvider.js';

const LUCIDE_SOCIAL_ICON_PRESETS: Array<{ label: string; slug: string; url: string }> = [
  { label: 'GitHub', slug: 'github', url: `${LUCIDE_ICON_BASE}/github.svg` },
  { label: 'Shield', slug: 'shield-check', url: `${LUCIDE_ICON_BASE}/shield-check.svg` },
  { label: 'LinkedIn', slug: 'linkedin', url: `${LUCIDE_ICON_BASE}/linkedin.svg` },
  { label: 'Instagram', slug: 'instagram', url: `${LUCIDE_ICON_BASE}/instagram.svg` },
  {
    label: 'Message Circle',
    slug: 'message-circle',
    url: `${LUCIDE_ICON_BASE}/message-circle.svg`,
  },
  { label: 'Send (Telegram)', slug: 'send', url: `${LUCIDE_ICON_BASE}/send.svg` },
  { label: 'Twitter / X', slug: 'twitter', url: `${LUCIDE_ICON_BASE}/twitter.svg` },
  { label: 'YouTube', slug: 'youtube', url: `${LUCIDE_ICON_BASE}/youtube.svg` },
  { label: 'Discord', slug: 'message-square', url: `${LUCIDE_ICON_BASE}/message-square.svg` },
  { label: 'GitLab', slug: 'gitlab', url: `${LUCIDE_ICON_BASE}/gitlab.svg` },
  { label: 'Facebook', slug: 'facebook', url: `${LUCIDE_ICON_BASE}/facebook.svg` },
  { label: 'Threads', slug: 'at-sign', url: `${LUCIDE_ICON_BASE}/at-sign.svg` },
  { label: 'Website', slug: 'globe', url: `${LUCIDE_ICON_BASE}/globe.svg` },
  { label: 'Code', slug: 'code-2', url: `${LUCIDE_ICON_BASE}/code-2.svg` },
  { label: 'Terminal', slug: 'terminal', url: `${LUCIDE_ICON_BASE}/terminal.svg` },
  { label: 'Link', slug: 'link', url: `${LUCIDE_ICON_BASE}/link.svg` },
  { label: 'Mail', slug: 'mail', url: `${LUCIDE_ICON_BASE}/mail.svg` },
];

function getDefaultLucideIcon(provider: string): string {
  const slot = SOCIAL_PROVIDER_SLOTS.find((s) => s.provider === provider);
  if (slot) return slot.iconUrl;
  return `${LUCIDE_ICON_BASE}/globe.svg`;
}

function slugifyProvider(label: string): string {
  return label
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^[^a-z0-9]+|[-_]+$/g, '')
    .slice(0, 48);
}

interface SocialFormState {
  isNew: boolean;
  provider: string;
  label: string;
  url: string;
  iconUrl: string;
  enabled: boolean;
  showInHeader: boolean;
  showInFooter: boolean;
  showInContact: boolean;
  sortOrder: number;
}

function computeReorderPlacement(
  rows: SocialLinkRecord[],
  sourceProvider: string,
  target: { provider: string; position: 'before' | 'after' } | null,
): SocialLinkRecord[] | null {
  if (!target || sourceProvider === target.provider) {
    return null;
  }

  const fromIdx = rows.findIndex((r) => r.provider === sourceProvider);
  if (fromIdx < 0) return null;

  const moved = rows[fromIdx];
  if (!moved) return null;

  const next = rows.filter((_, idx) => idx !== fromIdx);
  const adjustedTargetIdx = next.findIndex((r) => r.provider === target.provider);
  if (adjustedTargetIdx < 0) return null;

  const insertIdx = target.position === 'after' ? adjustedTargetIdx + 1 : adjustedTargetIdx;
  if (insertIdx === fromIdx) {
    return null;
  }

  next.splice(insertIdx, 0, moved);
  return next;
}

function DropPlacementSlot({
  draggingLabel,
  onDrop,
}: {
  draggingLabel: string;
  onDrop: () => void;
}) {
  return (
    <div
      onDragOver={(e: DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = 'move';
      }}
      onDrop={(e: DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        e.stopPropagation();
        onDrop();
      }}
      className="flex h-14 items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[var(--accent)] bg-[var(--accent-soft)] px-4 text-xs font-semibold text-[var(--accent)] transition-all"
    >
      <span>Place &ldquo;{draggingLabel}&rdquo; here</span>
    </div>
  );
}

export function SocialLinksPage() {
  const qc = useQueryClient();
  const { pushToast } = useToast();

  const [rowsDraft, setRowsDraft] = useState<SocialLinkRecord[] | null>(null);
  const [draggingProvider, setDraggingProvider] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    provider: string;
    position: 'before' | 'after';
  } | null>(null);
  const [queueSaving, setQueueSaving] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [moreOptionsOpen, setMoreOptionsOpen] = useState(true);
  const [uploadingIcon, setUploadingIcon] = useState(false);
  const [form, setForm] = useState<SocialFormState | null>(null);
  const [initialSnapshot, setInitialSnapshot] = useState<string>('');

  // Serialized queue + rollback snapshot for instant optimistic drag-and-drop ordering
  const queuedOrderRef = useRef<Array<{ provider: string; sortOrder: number }> | null>(null);
  const rollbackRowsRef = useRef<SocialLinkRecord[] | null>(null);
  const workerRunningRef = useRef(false);

  const listQuery = useQuery({
    queryKey: ['admin', 'social-links'],
    queryFn: () => adminApi.listSocialLinks(),
  });

  const mediaStatusQuery = useQuery({
    queryKey: ['admin', 'media', 'r2-check'],
    queryFn: () => adminApi.listMedia({ limit: 1 }),
    enabled: modalOpen,
  });

  const rows = rowsDraft ?? listQuery.data?.items ?? [];

  const invalidate = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['admin', 'social-links'] }),
      qc.invalidateQueries({ queryKey: ['admin', 'overview'] }),
    ]);

  const flushReorderQueue = async () => {
    if (workerRunningRef.current) return;
    workerRunningRef.current = true;
    setQueueSaving(true);
    try {
      while (queuedOrderRef.current) {
        const batch = queuedOrderRef.current;
        queuedOrderRef.current = null;
        await adminApi.reorderSocialLinks({ items: batch });
      }
      rollbackRowsRef.current = null;
      setRowsDraft(null);
      await invalidate();
    } catch (err) {
      const rollback = rollbackRowsRef.current;
      rollbackRowsRef.current = null;
      queuedOrderRef.current = null;
      if (rollback) {
        qc.setQueryData<{ items: SocialLinkRecord[] }>(['admin', 'social-links'], {
          items: rollback,
        });
      }
      setRowsDraft(null);
      pushToast({
        tone: 'error',
        title: 'Failed to save order — reverted',
        detail: err instanceof Error ? err.message : 'Unable to save order',
      });
    } finally {
      workerRunningRef.current = false;
      setQueueSaving(false);
    }
  };

  const enqueueReorder = (nextRows: SocialLinkRecord[]) => {
    if (!rollbackRowsRef.current) {
      rollbackRowsRef.current = [...rows];
    }
    const normalized = nextRows.map((item, idx) => ({ ...item, sortOrder: idx + 1 }));
    setRowsDraft(normalized);
    qc.setQueryData<{ items: SocialLinkRecord[] }>(['admin', 'social-links'], {
      items: normalized,
    });
    pushToast({ tone: 'success', title: 'Display order updated' });
    queuedOrderRef.current = normalized.map((r) => ({
      provider: r.provider,
      sortOrder: r.sortOrder,
    }));
    void flushReorderQueue();
  };

  const moveRow = (provider: string, delta: -1 | 1) => {
    const idx = rows.findIndex((r) => r.provider === provider);
    const targetIdx = idx + delta;
    if (idx < 0 || targetIdx < 0 || targetIdx >= rows.length) return;
    const next = [...rows];
    const [moved] = next.splice(idx, 1);
    next.splice(targetIdx, 0, moved!);
    enqueueReorder(next);
  };

  const saveRowMutation = useMutation({
    mutationFn: async (payload: SocialFormState) => {
      const normalizedProvider = payload.isNew
        ? slugifyProvider(payload.provider || payload.label) || `link-${Date.now().toString(36)}`
        : payload.provider;
      const body = {
        provider: normalizedProvider,
        label: payload.label.trim(),
        url: payload.url.trim(),
        iconUrl: payload.iconUrl.trim() || getDefaultLucideIcon(normalizedProvider),
        enabled: payload.enabled,
        showInHeader: payload.showInHeader,
        showInFooter: payload.showInFooter,
        showInContact: payload.showInContact,
        sortOrder: payload.sortOrder,
      };
      return payload.isNew ? adminApi.createSocialLink(body) : adminApi.updateSocialLink(body);
    },
    onSuccess: async (res) => {
      setRowsDraft(null);
      setModalOpen(false);
      setForm(null);
      await invalidate();
      pushToast({ tone: 'success', title: `Saved ${res.socialLink.label}` });
    },
    onError: (err) => pushToast({ tone: 'error', title: 'Validation error', detail: err.message }),
  });

  const quickToggleMutation = useMutation({
    mutationFn: (row: SocialLinkRecord) =>
      adminApi.updateSocialLink({
        provider: row.provider,
        label: row.label,
        url: row.url.trim(),
        iconUrl: row.iconUrl || getDefaultLucideIcon(row.provider),
        enabled: !row.enabled,
        showInHeader: row.showInHeader,
        showInFooter: row.showInFooter,
        showInContact: row.showInContact,
        sortOrder: row.sortOrder,
      }),
    onSuccess: async (res) => {
      setRowsDraft(null);
      await invalidate();
      pushToast({
        tone: 'success',
        title: `${res.socialLink.label} ${res.socialLink.enabled ? 'enabled' : 'disabled'}`,
      });
    },
    onError: (err) => pushToast({ tone: 'error', title: 'Toggle failed', detail: err.message }),
  });

  const deleteMutation = useMutation({
    mutationFn: (provider: string) => adminApi.deleteSocialLink(provider),
    onSuccess: async () => {
      setRowsDraft(null);
      setModalOpen(false);
      setForm(null);
      await invalidate();
      pushToast({ tone: 'info', title: 'Social link removed' });
    },
    onError: (err) => pushToast({ tone: 'error', title: 'Delete failed', detail: err.message }),
  });

  const resetDefaultsMutation = useMutation({
    mutationFn: async () => {
      for (const slot of SOCIAL_PROVIDER_SLOTS) {
        const current = rows.find((r) => r.provider === slot.provider);
        await adminApi.createSocialLink({
          provider: slot.provider,
          label: slot.label,
          url: current?.url ?? slot.url,
          iconUrl: slot.iconUrl,
          enabled: current ? current.enabled : slot.enabled,
          showInHeader: current?.showInHeader ?? false,
          showInFooter: current?.showInFooter ?? true,
          showInContact: current?.showInContact ?? true,
          sortOrder: slot.sortOrder,
        });
      }
    },
    onSuccess: async () => {
      setRowsDraft(null);
      await invalidate();
      pushToast({ tone: 'success', title: 'Default Lucide platform slots synced' });
    },
    onError: (err) => pushToast({ tone: 'error', title: 'Reset failed', detail: err.message }),
  });

  const openEditModal = (row: SocialLinkRecord) => {
    const next: SocialFormState = {
      isNew: false,
      provider: row.provider,
      label: row.label,
      url: row.url,
      iconUrl: row.iconUrl || getDefaultLucideIcon(row.provider),
      enabled: row.enabled,
      showInHeader: row.showInHeader,
      showInFooter: row.showInFooter,
      showInContact: row.showInContact,
      sortOrder: row.sortOrder,
    };
    setForm(next);
    setInitialSnapshot(JSON.stringify(next));
    setMoreOptionsOpen(true);
    setModalOpen(true);
  };

  const openAddCustomModal = () => {
    const next: SocialFormState = {
      isNew: true,
      provider: '',
      label: '',
      url: '',
      iconUrl: `${LUCIDE_ICON_BASE}/globe.svg`,
      enabled: true,
      showInHeader: false,
      showInFooter: true,
      showInContact: true,
      sortOrder: rows.length + 1,
    };
    setForm(next);
    setInitialSnapshot(JSON.stringify(next));
    setMoreOptionsOpen(true);
    setModalOpen(true);
  };

  const handleIconUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !form) return;
    setUploadingIcon(true);
    try {
      const prepared = await prepareMediaForUpload(file, 'avatar-square');
      const intentRes = await adminApi.createMediaUploadIntent({
        bucketScope: 'public',
        category: 'social_icon',
        filename: prepared.preparedFile.name,
        declaredMime: prepared.declaredMime as
          'image/webp' | 'image/jpeg' | 'image/png' | 'image/avif' | 'image/gif',
        sizeBytes: prepared.finalBytes,
        originalBytes: prepared.originalBytes,
        checksumSha256: prepared.checksumSha256,
        preset: 'avatar-square',
        width: prepared.width,
        height: prepared.height,
        isMultipart: false,
        altText: `${form.label || 'Platform'} icon`,
      });
      if (!intentRes.upload.url) {
        throw new Error('Configure Cloudflare R2 credentials on API to upload custom icons');
      }
      const putRes = await fetch(intentRes.upload.url, {
        method: 'PUT',
        headers: intentRes.upload.requiredHeaders,
        body: prepared.preparedFile,
      });
      if (!putRes.ok) {
        await adminApi.abortMediaUploadIntent(intentRes.intent.id).catch(() => {});
        throw new Error(`Upload failed (HTTP ${putRes.status})`);
      }
      const completed = await adminApi.completeMediaUploadIntent(intentRes.intent.id, {
        altText: `${form.label || 'Platform'} icon`,
        width: prepared.width,
        height: prepared.height,
      });
      const resolvedUrl = completed.asset.publicUrl || '';
      setForm((prev) => (prev ? { ...prev, iconUrl: resolvedUrl } : prev));
      pushToast({ tone: 'success', title: 'Custom icon uploaded to R2' });
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'Icon upload failed',
        detail: err instanceof Error ? err.message : 'Unable to upload icon',
      });
    } finally {
      setUploadingIcon(false);
    }
  };

  // Full-row hold & drag reorder
  const commitReorder = (
    sourceProvider: string,
    target: { provider: string; position: 'before' | 'after' } | null,
  ) => {
    const next = computeReorderPlacement(rows, sourceProvider, target);
    setDraggingProvider(null);
    setDropTarget(null);
    if (!next) {
      return;
    }
    enqueueReorder(next);
  };

  const resolveDropTargetAtY = (clientY: number, sourceProvider: string) => {
    const els = document.querySelectorAll<HTMLElement>('[data-social-row]');
    for (const el of els) {
      const provider = el.dataset.socialRow;
      if (!provider || provider === sourceProvider) continue;
      const rect = el.getBoundingClientRect();
      if (clientY >= rect.top - 12 && clientY <= rect.bottom + 12) {
        const position: 'before' | 'after' =
          clientY < rect.top + rect.height / 2 ? 'before' : 'after';
        const candidate = { provider, position };
        return computeReorderPlacement(rows, sourceProvider, candidate) ? candidate : null;
      }
    }
    return null;
  };

  useEffect(() => {
    return () => {
      queuedOrderRef.current = null;
    };
  }, []);

  if (listQuery.isError) {
    return (
      <StatePanel
        kind="error"
        title="Failed to load social links"
        message={listQuery.error.message}
        action={
          <Button size="sm" variant="secondary" onClick={() => void listQuery.refetch()}>
            Retry
          </Button>
        }
      />
    );
  }

  const r2Configured = mediaStatusQuery.data?.storageConfigured ?? false;
  const isFormDirty = Boolean(modalOpen && form && JSON.stringify(form) !== initialSnapshot);

  return (
    <div className="space-y-4">
      {/* Clean Edge-to-Edge Header Matching Reference Screenshot 2 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <ShareIcon className="h-4 w-4 text-[var(--accent)]" />
            <h2 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
              Social Media & Platform Links
            </h2>
            {queueSaving ? (
              <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 font-mono text-[10px] font-medium text-[var(--accent)]">
                Saving order...
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Hold and drag any link row to reorder smoothly, toggle switches rapidly, or edit/upload
            custom Lucide icons.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={resetDefaultsMutation.isPending}
            onClick={() => resetDefaultsMutation.mutate()}
          >
            <RefreshIcon
              className={`h-3.5 w-3.5 ${resetDefaultsMutation.isPending ? 'animate-spin' : ''}`}
            />
            <span>Reset Defaults</span>
          </Button>
          <Button
            size="sm"
            variant="primary"
            className="hidden sm:inline-flex"
            onClick={openAddCustomModal}
          >
            <PlusIcon className="h-3.5 w-3.5" />
            <span>Add Custom Platform</span>
          </Button>
        </div>
      </div>

      {/* Draggable Rows with Left 6-Dot Handle + Visual Drop-Placing Slot */}
      {listQuery.isLoading ? (
        <div className="space-y-2.5" role="status" aria-label="Loading social links">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="admin-surface flex items-center justify-between gap-3 rounded-2xl px-4 py-3.5"
            >
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <SkeletonBlock className="h-6 w-5 rounded" />
                <SkeletonBlock className="h-10 w-10 rounded-xl" />
                <div className="flex-1 space-y-1.5">
                  <SkeletonBlock className="h-4 w-28" />
                  <SkeletonBlock className="h-3 w-48 max-w-full" />
                </div>
              </div>
              <SkeletonBlock className="h-8 w-24 rounded-lg" />
            </div>
          ))}
        </div>
      ) : (
        <div
          className="admin-stage space-y-2.5"
          onDragOver={(e: DragEvent<HTMLDivElement>) => {
            if (!draggingProvider) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
          }}
          onDragLeave={(e: DragEvent<HTMLDivElement>) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setDropTarget(null);
            }
          }}
          onDrop={(e: DragEvent<HTMLDivElement>) => {
            if (!draggingProvider) return;
            e.preventDefault();
            commitReorder(draggingProvider, dropTarget);
          }}
        >
          {rows.map((row, rowIndex) => {
            const isDragging = draggingProvider === row.provider;
            const showBeforeSlot =
              Boolean(draggingProvider) &&
              !isDragging &&
              dropTarget?.provider === row.provider &&
              dropTarget.position === 'before';
            const showAfterSlot =
              Boolean(draggingProvider) &&
              !isDragging &&
              dropTarget?.provider === row.provider &&
              dropTarget.position === 'after';
            const displayIconUrl = row.iconUrl || getDefaultLucideIcon(row.provider);
            const draggingLabel =
              rows.find((r) => r.provider === draggingProvider)?.label || 'Platform';

            return (
              <div key={row.provider} className="space-y-2">
                {showBeforeSlot ? (
                  <DropPlacementSlot
                    draggingLabel={draggingLabel}
                    onDrop={() => {
                      if (draggingProvider) {
                        commitReorder(draggingProvider, {
                          provider: row.provider,
                          position: 'before',
                        });
                      }
                    }}
                  />
                ) : null}

                <div
                  data-social-row={row.provider}
                  draggable
                  onDragStart={(e: DragEvent<HTMLDivElement>) => {
                    setDraggingProvider(row.provider);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', row.provider);
                  }}
                  onDragOver={(e: DragEvent<HTMLDivElement>) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (!draggingProvider) return;
                    if (draggingProvider === row.provider) {
                      if (dropTarget !== null) setDropTarget(null);
                      return;
                    }
                    const rect = e.currentTarget.getBoundingClientRect();
                    if (!Number.isFinite(e.clientY)) return;
                    const position: 'before' | 'after' =
                      e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                    const candidate = { provider: row.provider, position };
                    if (!computeReorderPlacement(rows, draggingProvider, candidate)) {
                      if (dropTarget !== null) setDropTarget(null);
                      return;
                    }
                    if (dropTarget?.provider !== row.provider || dropTarget.position !== position) {
                      setDropTarget(candidate);
                    }
                  }}
                  onDrop={(e: DragEvent<HTMLDivElement>) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (!draggingProvider) return;
                    if (draggingProvider === row.provider) {
                      commitReorder(draggingProvider, null);
                      return;
                    }
                    const rect = e.currentTarget.getBoundingClientRect();
                    if (!Number.isFinite(e.clientY)) {
                      commitReorder(draggingProvider, dropTarget);
                      return;
                    }
                    const position: 'before' | 'after' =
                      e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                    commitReorder(draggingProvider, { provider: row.provider, position });
                  }}
                  onDragEnd={() => {
                    setDraggingProvider(null);
                    setDropTarget(null);
                  }}
                  className={`admin-surface group flex items-center justify-between gap-2.5 rounded-2xl px-3 py-3 transition select-none sm:gap-3 sm:px-4 sm:py-3.5 ${
                    isDragging
                      ? 'scale-[0.985] opacity-40 ring-2 ring-[var(--accent)]'
                      : 'hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)]'
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
                    <button
                      type="button"
                      aria-label={`Drag to reorder ${row.label}`}
                      title="Hold and drag to reorder"
                      onTouchStart={() => setDraggingProvider(row.provider)}
                      onTouchMove={(e) => {
                        if (!draggingProvider || !e.touches[0]) return;
                        setDropTarget(resolveDropTargetAtY(e.touches[0].clientY, draggingProvider));
                      }}
                      onTouchEnd={() => {
                        if (draggingProvider) {
                          commitReorder(draggingProvider, dropTarget);
                        } else {
                          setDraggingProvider(null);
                          setDropTarget(null);
                        }
                      }}
                      onTouchCancel={() => {
                        setDraggingProvider(null);
                        setDropTarget(null);
                      }}
                      className="inline-flex h-8 w-6 shrink-0 touch-none items-center justify-center rounded-lg text-[var(--text-muted)] transition hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] sm:w-7 cursor-grab active:cursor-grabbing"
                    >
                      <GripVerticalIcon className="h-4 w-4" />
                    </button>

                    <SocialBrandBadge
                      provider={row.provider}
                      iconUrl={displayIconUrl}
                      label={row.label}
                    />

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                          {row.label}
                        </span>
                        <span className="hidden font-mono text-[10px] text-[var(--text-muted)] sm:inline">
                          {row.provider}
                        </span>
                      </div>
                      {row.url ? (
                        <a
                          href={row.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          draggable={false}
                          className="mt-0.5 hidden max-w-full items-center gap-1 truncate font-mono text-xs text-[var(--accent)] hover:underline sm:inline-flex"
                        >
                          <span className="truncate">{row.url}</span>
                          <ExternalLinkIcon className="h-3 w-3 shrink-0" />
                        </a>
                      ) : (
                        <p className="mt-0.5 hidden text-xs italic text-[var(--text-muted)] sm:block">
                          No verified URL configured yet
                        </p>
                      )}
                    </div>
                  </div>

                  <div
                    className="flex shrink-0 items-center gap-1.5 sm:gap-2.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="hidden items-center gap-1 sm:flex">
                      <button
                        type="button"
                        onClick={() => moveRow(row.provider, -1)}
                        disabled={rowIndex === 0}
                        aria-label={`Move ${row.label} up`}
                        title="Move up"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-muted)] text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-35"
                      >
                        <ChevronUpIcon className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveRow(row.provider, 1)}
                        disabled={rowIndex === rows.length - 1}
                        aria-label={`Move ${row.label} down`}
                        title="Move down"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-muted)] text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-35"
                      >
                        <ChevronDownIcon className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <Button
                      size="sm"
                      variant="secondary"
                      aria-label={`Edit ${row.label}`}
                      className="!h-9 !w-9 !px-0 sm:!h-auto sm:!w-auto sm:!px-3"
                      onClick={() => openEditModal(row)}
                    >
                      <EditIcon className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Edit</span>
                    </Button>

                    <ToggleSwitch
                      checked={row.enabled}
                      showStateText="desktop"
                      disabled={quickToggleMutation.isPending}
                      label=""
                      ariaLabel={`Toggle ${row.label} visibility`}
                      onChange={() => quickToggleMutation.mutate(row)}
                    />
                  </div>
                </div>

                {showAfterSlot ? (
                  <DropPlacementSlot
                    draggingLabel={draggingLabel}
                    onDrop={() => {
                      if (draggingProvider) {
                        commitReorder(draggingProvider, {
                          provider: row.provider,
                          position: 'after',
                        });
                      }
                    }}
                  />
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      {/* Edit / Add Custom Platform Modal Matching Reference Screenshot 1 + 3 Toggles */}
      <FormSheet
        open={modalOpen && Boolean(form)}
        onClose={() => {
          setModalOpen(false);
          setForm(null);
        }}
        isDirty={isFormDirty}
        title={form ? (form.isNew ? 'Add Custom Platform' : form.label) : 'Social Link'}
        description="Change name, URL, or upload/paste a custom Lucide icon URL."
      >
        {form ? (
          <form
            className="space-y-4"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              saveRowMutation.mutate(form);
            }}
          >
            <div className="admin-muted flex items-center gap-3 rounded-xl p-3">
              <SocialBrandBadge
                provider={form.provider || slugifyProvider(form.label) || 'website'}
                iconUrl={form.iconUrl}
                label={form.label || 'Preview'}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                  {form.label || 'New Platform'}
                </p>
                <p className="truncate font-mono text-[10px] text-[var(--text-muted)]">
                  {form.iconUrl || 'Default icon'}
                </p>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                Platform Name *
              </label>
              <input
                required
                className="admin-input"
                placeholder="e.g. GitHub, Hugging Face, CodePen"
                value={form.label}
                onChange={(e) => {
                  const nextLabel = e.target.value;
                  setForm({
                    ...form,
                    label: nextLabel,
                    provider: form.isNew ? slugifyProvider(nextLabel) : form.provider,
                  });
                }}
              />
            </div>

            {form.isNew ? (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                  Platform Key (slug) *
                </label>
                <input
                  required
                  className="admin-input font-mono"
                  placeholder="e.g. huggingface"
                  value={form.provider}
                  onChange={(e) => setForm({ ...form, provider: slugifyProvider(e.target.value) })}
                />
              </div>
            ) : null}

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                Link URL *
              </label>
              <input
                type="url"
                className="admin-input font-mono"
                placeholder="https://..."
                value={form.url}
                onChange={(e) => setForm({ ...form, url: e.target.value })}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                Icon (Paste URL or Upload)
              </label>
              <div className="flex flex-wrap gap-2">
                <input
                  type="url"
                  className="admin-input min-w-0 flex-1 font-mono text-xs"
                  placeholder="https://cdn.jsdelivr.net/npm/lucide-static@0.577.0/icons/globe.svg"
                  value={form.iconUrl}
                  onChange={(e) => setForm({ ...form, iconUrl: e.target.value })}
                />
                <label
                  className={`admin-surface inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition hover:border-[var(--border-strong)] ${
                    uploadingIcon ? 'opacity-60' : ''
                  }`}
                >
                  <input
                    type="file"
                    accept="image/png,image/webp,image/jpeg,image/avif"
                    disabled={!r2Configured || uploadingIcon}
                    onChange={(e) => void handleIconUpload(e)}
                    className="sr-only"
                    aria-label="Upload custom social icon"
                  />
                  <UploadIcon className="h-3.5 w-3.5 text-[var(--accent)]" />
                  <span>{uploadingIcon ? 'Uploading...' : 'Upload'}</span>
                </label>
              </div>

              {/* Quick Lucide Icon URL Picker from lucide.dev */}
              <div className="mt-2.5">
                <p className="mb-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                  Lucide.dev Icon Presets (click to apply URL):
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {LUCIDE_SOCIAL_ICON_PRESETS.map((preset) => {
                    const active = form.iconUrl === preset.url;
                    return (
                      <button
                        key={preset.slug}
                        type="button"
                        title={preset.label}
                        onClick={() => setForm({ ...form, iconUrl: preset.url })}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                          active
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <img
                          src={preset.url}
                          alt=""
                          loading="lazy"
                          className="h-3.5 w-3.5 dark:invert"
                        />
                        <span>{preset.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Expandable More Options preserving all 3 placement & visibility toggles */}
            <div className="admin-muted rounded-xl">
              <button
                type="button"
                onClick={() => setMoreOptionsOpen((o) => !o)}
                className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-semibold text-[var(--text-secondary)]"
              >
                <span>More options (Visibility & placement switches)</span>
                <ChevronDownIcon
                  className={`h-4 w-4 transition-transform ${moreOptionsOpen ? 'rotate-180' : ''}`}
                />
              </button>

              {moreOptionsOpen ? (
                <div className="space-y-3 border-t border-[var(--border-subtle)] px-3.5 py-3">
                  <ToggleSwitch
                    checked={form.enabled}
                    onChange={(enabled) => setForm({ ...form, enabled })}
                    label="Enable publicly"
                    description="Enabling a slot requires a valid HTTPS URL."
                  />
                  <ToggleSwitch
                    checked={form.showInFooter}
                    onChange={(showInFooter) => setForm({ ...form, showInFooter })}
                    label="Show in Footer"
                  />
                  <ToggleSwitch
                    checked={form.showInContact}
                    onChange={(showInContact) => setForm({ ...form, showInContact })}
                    label="Show in Profiles / Contact"
                  />
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-4">
              {!form.isNew ? (
                <Button
                  type="button"
                  size="sm"
                  variant="danger"
                  disabled={deleteMutation.isPending}
                  onClick={() => deleteMutation.mutate(form.provider)}
                >
                  <TrashIcon className="h-3.5 w-3.5" />
                  <span>Delete</span>
                </Button>
              ) : (
                <span />
              )}

              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setModalOpen(false);
                    setForm(null);
                  }}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={saveRowMutation.isPending || uploadingIcon}
                >
                  {saveRowMutation.isPending ? 'Saving...' : 'Save'}
                </Button>
              </div>
            </div>
          </form>
        ) : null}
      </FormSheet>

      <FloatingAddButton onClick={openAddCustomModal} label="Add Custom Platform" />
    </div>
  );
}
