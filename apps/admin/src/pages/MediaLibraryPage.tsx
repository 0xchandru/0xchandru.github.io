import {
  IMAGE_OPTIMIZATION_PROFILES,
  type CompressionPreset,
  type MediaUploadIntentRequest,
} from '@portfolio/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type ChangeEvent, type ClipboardEvent, type DragEvent } from 'react';
import { adminApi, ApiClientError, type MediaAssetRecord } from '../lib/apiClient.js';

type MediaReconcileResponse = Awaited<ReturnType<typeof adminApi.reconcileMedia>>;
import { prepareMediaForUpload, type PreparedMediaFile } from '../lib/imageOptimizer.js';
import {
  Badge,
  Button,
  CompactToolbar,
  FilterDrawer,
  FloatingAddButton,
  FormSheet,
  LazyImage,
  StatePanel,
} from '../components/ui/Primitives.js';
import { SkeletonBlock } from '../components/ui/Skeletons.js';
import {
  DownloadIcon,
  EditIcon,
  FileTextIcon,
  ImageIcon,
  PlusIcon,
  RefreshIcon,
  TrashIcon,
  UploadIcon,
} from '../components/ui/Icons.js';
import { useToast } from '../components/ui/ToastProvider.js';

const MULTIPART_THRESHOLD_BYTES = 5 * 1024 * 1024;
const MULTIPART_CHUNK_BYTES = 5 * 1024 * 1024;

interface QueuedMediaItem {
  id: string;
  fileName: string;
  prepared: PreparedMediaFile | null;
  status: 'preparing' | 'ready' | 'uploading' | 'done' | 'error' | 'aborted';
  progressPercent: number;
  error?: string | undefined;
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function uploadSinglePreparedItem(
  item: PreparedMediaFile,
  opts: {
    bucketScope: 'public' | 'private';
    category: MediaUploadIntentRequest['category'];
    preset: CompressionPreset;
    altText: string;
    signal: AbortSignal;
    onProgress: (percent: number) => void;
  },
) {
  const isMultipart = item.finalBytes > MULTIPART_THRESHOLD_BYTES;
  const partCount = isMultipart
    ? Math.max(2, Math.ceil(item.finalBytes / MULTIPART_CHUNK_BYTES))
    : undefined;

  const intentRes = await adminApi.createMediaUploadIntent({
    bucketScope: opts.bucketScope,
    category: opts.category,
    filename: item.preparedFile.name,
    declaredMime: item.declaredMime as MediaUploadIntentRequest['declaredMime'],
    sizeBytes: item.finalBytes,
    originalBytes: item.originalBytes,
    checksumSha256: item.checksumSha256,
    preset: opts.preset,
    width: item.width,
    height: item.height,
    ...(typeof item.durationSeconds === 'number' ? { durationSeconds: item.durationSeconds } : {}),
    isMultipart,
    ...(partCount ? { partCount } : {}),
    altText: opts.altText.trim(),
  });

  try {
    if (isMultipart) {
      const partUrls = intentRes.upload.multipart?.partUrls ?? [];
      if (partUrls.length === 0) {
        throw new Error('Multipart presigned part URLs missing');
      }
      const completedParts: Array<{ partNumber: number; etag: string }> = [];
      for (let idx = 0; idx < partUrls.length; idx += 1) {
        if (opts.signal.aborted) {
          throw new DOMException('Upload aborted', 'AbortError');
        }
        const part = partUrls[idx];
        if (!part) continue;
        const start = idx * MULTIPART_CHUNK_BYTES;
        const end = Math.min(item.finalBytes, start + MULTIPART_CHUNK_BYTES);
        const chunk = item.preparedFile.slice(start, end);
        const partRes = await fetch(part.url, {
          method: 'PUT',
          body: chunk,
          signal: opts.signal,
        });
        if (!partRes.ok) {
          throw new Error(`R2 part ${part.partNumber} failed with HTTP ${partRes.status}`);
        }
        const rawEtag = partRes.headers.get('etag') || partRes.headers.get('ETag') || '';
        const etag = rawEtag.trim() || `"part-${part.partNumber}"`;
        completedParts.push({ partNumber: part.partNumber, etag });
        opts.onProgress(Math.min(95, Math.round(((idx + 1) / partUrls.length) * 90)));
      }

      const completed = await adminApi.completeMediaUploadIntent(intentRes.intent.id, {
        parts: completedParts,
        altText: opts.altText.trim(),
        width: item.width,
        height: item.height,
        ...(typeof item.durationSeconds === 'number'
          ? { durationSeconds: item.durationSeconds }
          : {}),
      });
      opts.onProgress(100);
      return completed;
    }

    if (!intentRes.upload.url) {
      throw new Error('Presigned upload URL missing');
    }
    opts.onProgress(35);
    const putRes = await fetch(intentRes.upload.url, {
      method: 'PUT',
      headers: intentRes.upload.requiredHeaders,
      body: item.preparedFile,
      signal: opts.signal,
    });
    if (!putRes.ok) {
      throw new Error(`Direct R2 upload failed with HTTP ${putRes.status}`);
    }
    opts.onProgress(88);

    const completed = await adminApi.completeMediaUploadIntent(intentRes.intent.id, {
      altText: opts.altText.trim(),
      width: item.width,
      height: item.height,
      ...(typeof item.durationSeconds === 'number'
        ? { durationSeconds: item.durationSeconds }
        : {}),
    });

    if (item.posterFile && item.posterChecksumSha256 && !opts.signal.aborted) {
      const posterIntent = await adminApi.createMediaUploadIntent({
        bucketScope: opts.bucketScope,
        category: opts.category === 'email_attachment' ? 'email_attachment' : 'project_gallery',
        filename: item.posterFile.name,
        declaredMime: 'image/webp',
        sizeBytes: item.posterFile.size,
        originalBytes: item.posterFile.size,
        checksumSha256: item.posterChecksumSha256,
        preset: 'gallery-hd',
        width: item.width,
        height: item.height,
        isMultipart: false,
        altText: opts.altText.trim() ? `${opts.altText.trim()} (poster)` : 'Video poster frame',
      });
      if (posterIntent.upload.url) {
        const posterPut = await fetch(posterIntent.upload.url, {
          method: 'PUT',
          headers: posterIntent.upload.requiredHeaders,
          body: item.posterFile,
          signal: opts.signal,
        });
        if (posterPut.ok) {
          await adminApi.completeMediaUploadIntent(posterIntent.intent.id, {
            altText: opts.altText.trim() ? `${opts.altText.trim()} (poster)` : 'Video poster frame',
            width: item.width,
            height: item.height,
          });
        } else {
          await adminApi.abortMediaUploadIntent(posterIntent.intent.id).catch(() => {});
        }
      }
    }

    opts.onProgress(100);
    return completed;
  } catch (err) {
    await adminApi.abortMediaUploadIntent(intentRes.intent.id).catch(() => {});
    throw err;
  }
}

export function MediaLibraryPage() {
  const qc = useQueryClient();
  const { pushToast } = useToast();

  const [bucketScope, setBucketScope] = useState<'all' | 'public' | 'private'>('all');
  const [kindFilter, setKindFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('ready');
  const [search, setSearch] = useState('');
  const [batchLimit, setBatchLimit] = useState(24);
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadScope, setUploadScope] = useState<'public' | 'private'>('public');
  const [uploadCategory, setUploadCategory] =
    useState<MediaUploadIntentRequest['category']>('project_cover');
  const [preset, setPreset] = useState<CompressionPreset>('project-cover');
  const [altText, setAltText] = useState('');
  const [queueItems, setQueueItems] = useState<QueuedMediaItem[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [uploadingQueue, setUploadingQueue] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [reconcileOpen, setReconcileOpen] = useState(false);
  const [reconcileReport, setReconcileReport] = useState<MediaReconcileResponse | null>(null);
  const [editingAsset, setEditingAsset] = useState<{
    id: string;
    displayFilename: string;
    altText: string;
  } | null>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);

  const updateMetaMutation = useMutation({
    mutationFn: (vars: { id: string; displayFilename: string; altText: string }) =>
      adminApi.updateMediaMetadata(vars.id, {
        displayFilename: vars.displayFilename.trim(),
        altText: vars.altText.trim(),
      }),
    onSuccess: async () => {
      setEditingAsset(null);
      await invalidate();
      pushToast({ tone: 'success', title: 'Media metadata updated' });
    },
    onError: (err) => pushToast({ tone: 'error', title: 'Update failed', detail: err.message }),
  });

  const mediaQuery = useQuery({
    queryKey: ['admin', 'media', bucketScope, kindFilter, statusFilter, search, batchLimit],
    queryFn: () =>
      adminApi.listMedia({
        ...(bucketScope !== 'all' ? { bucketScope } : {}),
        ...(kindFilter ? { kind: kindFilter } : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(search.trim() ? { search: search.trim() } : {}),
        limit: batchLimit,
      }),
    placeholderData: (prev) => prev,
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ['admin', 'media'] });

  const clearQueue = () => {
    uploadAbortRef.current?.abort();
    uploadAbortRef.current = null;
    for (const item of queueItems) {
      if (item.prepared?.previewUrl) URL.revokeObjectURL(item.prepared.previewUrl);
    }
    setQueueItems([]);
  };

  const processSelectedFiles = async (files: FileList | File[]) => {
    const picked = Array.from(files);
    if (picked.length === 0) return;

    const placeholders: QueuedMediaItem[] = picked.map((file, idx) => ({
      id: `q-${Date.now().toString(36)}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      fileName: file.name,
      prepared: null,
      status: 'preparing',
      progressPercent: 0,
    }));
    setQueueItems((prev) => [...prev, ...placeholders]);
    setPreparing(true);

    for (let i = 0; i < picked.length; i += 1) {
      const file = picked[i];
      const placeholder = placeholders[i];
      if (!file || !placeholder) continue;
      const targetId = placeholder.id;
      try {
        const next = await prepareMediaForUpload(file, preset);
        setQueueItems((prev) =>
          prev.map((q) =>
            q.id === targetId ? { ...q, prepared: next, status: 'ready', progressPercent: 0 } : q,
          ),
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to prepare file';
        setQueueItems((prev) =>
          prev.map((q) => (q.id === targetId ? { ...q, status: 'error', error: msg } : q)),
        );
      }
    }
    setPreparing(false);
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    await processSelectedFiles(files);
    e.target.value = '';
  };

  const handleDrop = async (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    if (e.dataTransfer.files.length > 0) await processSelectedFiles(e.dataTransfer.files);
  };

  const handlePaste = async (e: ClipboardEvent<HTMLDivElement>) => {
    const files = Array.from(e.clipboardData.files);
    if (files.length > 0) await processSelectedFiles(files);
  };

  const runQueueUpload = async () => {
    const readyItems = queueItems.filter(
      (q) => (q.status === 'ready' || q.status === 'error' || q.status === 'aborted') && q.prepared,
    );
    if (readyItems.length === 0 || uploadingQueue) return;

    const controller = new AbortController();
    uploadAbortRef.current = controller;
    setUploadingQueue(true);

    let successCount = 0;
    for (const qItem of readyItems) {
      if (controller.signal.aborted) break;
      const preparedFile = qItem.prepared;
      if (!preparedFile) continue;

      setQueueItems((prev) =>
        prev.map((q) =>
          q.id === qItem.id
            ? { ...q, status: 'uploading', progressPercent: 5, error: undefined }
            : q,
        ),
      );

      try {
        await uploadSinglePreparedItem(preparedFile, {
          bucketScope: uploadScope,
          category: uploadCategory,
          preset,
          altText,
          signal: controller.signal,
          onProgress: (percent) => {
            setQueueItems((prev) =>
              prev.map((q) => (q.id === qItem.id ? { ...q, progressPercent: percent } : q)),
            );
          },
        });
        successCount += 1;
        setQueueItems((prev) =>
          prev.map((q) => (q.id === qItem.id ? { ...q, status: 'done', progressPercent: 100 } : q)),
        );
      } catch (err) {
        const aborted = err instanceof DOMException && err.name === 'AbortError';
        const message = aborted
          ? 'Cancelled'
          : err instanceof Error
            ? err.message
            : 'Upload failed';
        setQueueItems((prev) =>
          prev.map((q) =>
            q.id === qItem.id ? { ...q, status: aborted ? 'aborted' : 'error', error: message } : q,
          ),
        );
      }
    }

    uploadAbortRef.current = null;
    setUploadingQueue(false);
    if (successCount > 0) {
      await invalidate();
      pushToast({
        tone: 'success',
        title: `${successCount} media file${successCount === 1 ? '' : 's'} stored in R2`,
      });
    }
  };

  const reconcileMutation = useMutation({
    mutationFn: () => adminApi.reconcileMedia(),
    onSuccess: (report) => {
      setReconcileReport(report);
      setReconcileOpen(true);
    },
    onError: (err) => pushToast({ tone: 'error', title: 'R2 audit failed', detail: err.message }),
  });

  const purgeOrphansMutation = useMutation({
    mutationFn: (keys: Array<{ scope: 'public' | 'private'; objectKey: string }>) =>
      adminApi.purgeOrphanMediaObjects(keys),
    onSuccess: async (res) => {
      pushToast({
        tone: 'success',
        title: `Purged ${res.deletedCount} orphan R2 object${res.deletedCount === 1 ? '' : 's'}`,
      });
      const refreshed = await adminApi.reconcileMedia();
      setReconcileReport(refreshed);
      await invalidate();
    },
    onError: (err) => {
      const detail =
        err instanceof ApiClientError && err.status === 403
          ? 'Fresh password/OTP verification required before purging R2 objects. Visit Security -> Refresh Reauth first.'
          : err.message;
      pushToast({ tone: 'error', title: 'Purge blocked', detail });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: ({ id, purge }: { id: string; purge: boolean }) =>
      adminApi.deleteMediaAsset(id, purge),
    onSuccess: async () => {
      await invalidate();
      pushToast({ tone: 'info', title: 'Media asset updated' });
    },
    onError: (err) => pushToast({ tone: 'error', title: 'Action blocked', detail: err.message }),
  });

  const restoreMutation = useMutation({
    mutationFn: (id: string) => adminApi.restoreMediaAsset(id),
    onSuccess: async () => {
      await invalidate();
      pushToast({ tone: 'success', title: 'Media asset restored from trash' });
    },
  });

  const handleDownload = async (asset: MediaAssetRecord) => {
    if (downloadingId) return;
    setDownloadingId(asset.id);
    try {
      const { url } = await adminApi.getMediaDownloadUrl(asset.id);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'Download failed',
        detail: err instanceof Error ? err.message : 'Unable to generate signed download link',
      });
    } finally {
      setDownloadingId(null);
    }
  };

  if (mediaQuery.isError) {
    return (
      <StatePanel
        kind="error"
        title="Failed to load media library"
        message={mediaQuery.error.message}
        action={
          <Button size="sm" variant="secondary" onClick={() => void mediaQuery.refetch()}>
            Retry
          </Button>
        }
      />
    );
  }

  const data = mediaQuery.data;
  const publicBase = data?.publicBaseUrl?.replace(/\/+$/, '') ?? '';
  const hasActiveFilters = bucketScope !== 'all' || kindFilter !== '' || statusFilter !== 'ready';
  const uploadFormDirty = Boolean(queueItems.length > 0 || altText.trim().length > 0);

  return (
    <div className="space-y-4">
      {data && !data.storageConfigured ? (
        <div
          role="status"
          className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-amber-700 dark:text-amber-300"
        >
          <strong>Cloudflare R2 credentials not configured:</strong> Set{' '}
          <code className="font-mono">R2_ACCOUNT_ID</code>,{' '}
          <code className="font-mono">R2_ACCESS_KEY_ID</code>, and{' '}
          <code className="font-mono">R2_SECRET_ACCESS_KEY</code> on the API server to enable live
          presigned uploads and downloads.
        </div>
      ) : null}

      {/* 4 Compact R2 Usage Stat Widgets (Instant Static Shell) */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="admin-surface rounded-2xl p-4">
          <p className="text-xs font-medium text-[var(--text-secondary)]">Public R2 Usage</p>
          {data ? (
            <p className="tabular-nums mt-1.5 font-mono text-lg font-bold sm:text-xl">
              {formatBytes(data.usage.publicBytes)}
            </p>
          ) : (
            <SkeletonBlock className="mt-2 h-6 w-20" />
          )}
        </div>
        <div className="admin-surface rounded-2xl p-4">
          <p className="text-xs font-medium text-[var(--text-secondary)]">Private R2 Usage</p>
          {data ? (
            <p className="tabular-nums mt-1.5 font-mono text-lg font-bold sm:text-xl">
              {formatBytes(data.usage.privateBytes)}
            </p>
          ) : (
            <SkeletonBlock className="mt-2 h-6 w-20" />
          )}
        </div>
        <div className="admin-surface rounded-2xl p-4">
          <p className="text-xs font-medium text-[var(--text-secondary)]">Tracked Assets</p>
          {data ? (
            <p className="tabular-nums mt-1.5 font-mono text-lg font-bold sm:text-xl">
              {data.usage.totalAssets}
            </p>
          ) : (
            <SkeletonBlock className="mt-2 h-6 w-14" />
          )}
        </div>
        <div className="admin-surface rounded-2xl p-4">
          <p className="text-xs font-medium text-[var(--text-secondary)]">Storage Quota</p>
          {data ? (
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1.5">
              <p className="tabular-nums font-mono text-lg font-bold sm:text-xl">
                {formatBytes(data.usage.quotaBytes)}
              </p>
              <Badge tone={data.storageConfigured ? 'success' : 'danger'} dot>
                {data.storageConfigured ? 'R2 Ready' : 'R2 Disabled'}
              </Badge>
            </div>
          ) : (
            <SkeletonBlock className="mt-2 h-6 w-24" />
          )}
        </div>
      </div>

      {/* Minimal Edge-to-Edge Toolbar: SearchBar + Filter Drawer + Upload Media */}
      <CompactToolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search filename or alt text..."
        searchAriaLabel="Search media assets"
        hasActiveFilters={hasActiveFilters}
        onOpenFilters={() => setFilterDrawerOpen((v) => !v)}
        filterAriaLabel="Filter media assets"
        extraActions={
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={reconcileMutation.isPending}
              onClick={() => reconcileMutation.mutate()}
            >
              {reconcileMutation.isPending ? 'Scanning R2...' : 'R2 Sync Audit'}
            </Button>
            <button
              type="button"
              onClick={() => void mediaQuery.refetch()}
              aria-label="Refresh media library"
              title="Refresh media library"
              className="admin-surface inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              <RefreshIcon className={`h-4 w-4 ${mediaQuery.isFetching ? 'animate-spin' : ''}`} />
            </button>
          </div>
        }
        primaryAction={
          <Button size="md" variant="primary" onClick={() => setUploadOpen(true)}>
            <PlusIcon className="h-4 w-4" />
            <span>Upload Media</span>
          </Button>
        }
      />

      {/* Media Inline Filter Panel */}
      <FilterDrawer
        open={filterDrawerOpen}
        onClose={() => setFilterDrawerOpen(false)}
        title="Filter Media Library"
        onReset={() => {
          setBucketScope('all');
          setKindFilter('');
          setStatusFilter('ready');
          setBatchLimit(24);
        }}
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              R2 Bucket Scope
            </label>
            <select
              className="admin-input"
              value={bucketScope}
              onChange={(e) => setBucketScope(e.target.value as typeof bucketScope)}
              aria-label="Filter scope"
            >
              <option value="all">All buckets</option>
              <option value="public">Public media bucket</option>
              <option value="private">Private bucket</option>
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Media Type
            </label>
            <select
              className="admin-input"
              value={kindFilter}
              onChange={(e) => setKindFilter(e.target.value)}
              aria-label="Filter media kind"
            >
              <option value="">All types</option>
              <option value="image">Images</option>
              <option value="video">Videos</option>
              <option value="pdf">PDFs</option>
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Lifecycle Status
            </label>
            <select
              className="admin-input"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter status"
            >
              <option value="ready">Ready</option>
              <option value="trashed">Trash</option>
            </select>
          </div>
        </div>
      </FilterDrawer>

      {/* Full-Width Borderless Media Cards Grid with Lazy Progressive Loading */}
      {!data ? (
        <div
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
          role="status"
          aria-label="Loading media assets"
        >
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="admin-surface overflow-hidden rounded-2xl">
              <SkeletonBlock className="aspect-[16/10] w-full rounded-none" />
              <div className="space-y-2.5 p-4">
                <SkeletonBlock className="h-4 w-2/3" />
                <SkeletonBlock className="h-3 w-1/3" />
              </div>
            </div>
          ))}
        </div>
      ) : data.items.length === 0 ? (
        <StatePanel
          kind="empty"
          title="No media assets match current filters"
          action={
            <Button size="sm" variant="primary" onClick={() => setUploadOpen(true)}>
              <PlusIcon className="h-3.5 w-3.5" />
              <span>Upload Media</span>
            </Button>
          }
        />
      ) : (
        <>
          <div className="admin-stage grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.items.map((asset) => {
              const thumbUrl =
                asset.bucketScope === 'public' && asset.kind === 'image' && publicBase
                  ? asset.publicUrl || `${publicBase}/${asset.objectKey}`
                  : '';

              return (
                <article
                  key={asset.id}
                  className="admin-surface flex flex-col overflow-hidden rounded-2xl transition hover:border-[var(--border-strong)]"
                >
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-[var(--bg-muted)]">
                    <LazyImage
                      src={thumbUrl}
                      alt={asset.altText || asset.displayFilename}
                      fallback={
                        <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-[var(--text-muted)]">
                          {asset.kind === 'pdf' ? (
                            <FileTextIcon className="h-7 w-7" />
                          ) : (
                            <ImageIcon className="h-7 w-7" />
                          )}
                          <span className="font-mono text-[10px] uppercase">{asset.kind}</span>
                        </div>
                      }
                    />
                    <span className="absolute top-2.5 left-2.5 rounded-md bg-black/75 px-2 py-0.5 font-mono text-[10px] font-medium text-white backdrop-blur-xs">
                      R2/{asset.bucketScope}
                    </span>
                    {asset.originalBytes && asset.originalBytes > asset.sizeBytes ? (
                      <span className="absolute top-2.5 right-2.5 rounded-md bg-emerald-600/90 px-2 py-0.5 font-mono text-[10px] font-semibold text-white">
                        -
                        {Math.round(
                          ((asset.originalBytes - asset.sizeBytes) / asset.originalBytes) * 100,
                        )}
                        %
                      </span>
                    ) : null}
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-4 text-xs">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {asset.displayFilename}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-[var(--text-muted)]">
                        {formatBytes(asset.sizeBytes)} · {asset.kind}
                        {asset.width && asset.height ? ` · ${asset.width}x${asset.height}` : ''}
                      </p>
                      {asset.altText ? (
                        <p className="mt-1.5 line-clamp-1 text-[var(--text-secondary)]">
                          {asset.altText}
                        </p>
                      ) : null}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
                      <div className="flex items-center gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={downloadingId === asset.id || !data.storageConfigured}
                          onClick={() => void handleDownload(asset)}
                        >
                          <DownloadIcon className="h-3.5 w-3.5" />
                          <span>{downloadingId === asset.id ? 'Opening...' : 'Download'}</span>
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Edit ${asset.displayFilename}`}
                          onClick={() =>
                            setEditingAsset({
                              id: asset.id,
                              displayFilename: asset.displayFilename,
                              altText: asset.altText || '',
                            })
                          }
                        >
                          <EditIcon className="h-3.5 w-3.5" />
                        </Button>
                      </div>

                      {asset.status === 'trashed' ? (
                        <div className="flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => restoreMutation.mutate(asset.id)}
                          >
                            Restore
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => deleteMutation.mutate({ id: asset.id, purge: true })}
                          >
                            Purge
                          </Button>
                        </div>
                      ) : (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-rose-500 hover:bg-rose-500/10 hover:text-rose-500"
                          onClick={() => deleteMutation.mutate({ id: asset.id, purge: false })}
                        >
                          <TrashIcon className="h-3.5 w-3.5" />
                          <span>Trash</span>
                        </Button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {data.items.length >= batchLimit && batchLimit < 200 ? (
            <div className="flex justify-center pt-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={mediaQuery.isFetching}
                onClick={() => setBatchLimit((prev) => Math.min(200, prev + 24))}
              >
                {mediaQuery.isFetching ? 'Loading more...' : 'Load More Assets'}
              </Button>
            </div>
          ) : null}
        </>
      )}

      {/* Responsive Upload Modal (Desktop) / Bottom-to-Top Drawer Sheet (Mobile) with Dirty Guard */}
      <FormSheet
        open={uploadOpen}
        onClose={() => {
          clearQueue();
          setAltText('');
          setUploadOpen(false);
        }}
        isDirty={uploadFormDirty}
        title="Upload Media to R2"
        description="Adapts dimensions and compresses locally to WebP/AVIF when smaller; server validates magic bytes and SHA-256."
      >
        <div className="space-y-4" onPaste={(e) => void handlePaste(e)}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                Bucket Scope
              </label>
              <select
                className="admin-input"
                value={uploadScope}
                onChange={(e) => setUploadScope(e.target.value as 'public' | 'private')}
              >
                <option value="public">Public (media CDN)</option>
                <option value="private">Private (signed reads only)</option>
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                Category
              </label>
              <select
                className="admin-input"
                value={uploadCategory}
                onChange={(e) =>
                  setUploadCategory(e.target.value as MediaUploadIntentRequest['category'])
                }
              >
                <option value="project_cover">Project Cover</option>
                <option value="project_gallery">Project Gallery</option>
                <option value="project_demo">Demo Video (MP4/WebM)</option>
                <option value="social_icon">Social Platform Icon</option>
                <option value="profile_avatar">Profile Avatar</option>
                <option value="certificate">Certificate Asset</option>
                <option value="resume_pdf">Resume PDF</option>
                <option value="email_attachment">Private Email Attachment</option>
              </select>
            </div>
          </div>

          <div className="admin-muted rounded-xl p-3">
            <label className="mb-2 block text-xs font-semibold text-[var(--text-secondary)]">
              Optimization Preset
            </label>
            <div className="flex flex-wrap gap-1.5">
              {Object.values(IMAGE_OPTIMIZATION_PROFILES).map((p) => (
                <button
                  key={p.preset}
                  type="button"
                  onClick={() => setPreset(p.preset)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                    preset === p.preset
                      ? 'bg-[var(--accent)] text-white shadow-xs'
                      : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {p.preset}
                </button>
              ))}
            </div>
            <p className="mt-2 text-[11px] text-[var(--text-muted)]">
              {IMAGE_OPTIMIZATION_PROFILES[preset].description}
            </p>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Alt Text
            </label>
            <input
              className="admin-input"
              placeholder="Descriptive alt text..."
              value={altText}
              onChange={(e) => setAltText(e.target.value)}
            />
          </div>

          <label
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => void handleDrop(e)}
            className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-7 text-center transition hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]"
          >
            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,image/avif,image/gif,video/mp4,video/webm,application/pdf"
              onChange={(e) => void handleFileChange(e)}
              className="sr-only"
              aria-label="Select media files"
            />
            <UploadIcon className="mb-2 h-6 w-6 text-[var(--accent)]" />
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              {preparing
                ? 'Worker optimizing & hashing files...'
                : 'Select, drop files, or Ctrl+V to queue'}
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Multi-file Web Worker queue · Auto multipart R2 upload over 5 MB · Video poster
              capture
            </p>
          </label>

          {queueItems.length > 0 ? (
            <div className="admin-muted space-y-3 rounded-xl p-4">
              <div className="max-h-60 space-y-2.5 overflow-y-auto pr-1">
                {queueItems.map((qItem) => (
                  <div
                    key={qItem.id}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5"
                  >
                    <div className="flex items-center gap-3">
                      {qItem.prepared?.previewUrl ? (
                        <img
                          src={qItem.prepared.previewUrl}
                          alt="Prepared upload preview"
                          className="h-11 w-11 shrink-0 rounded-md object-cover"
                        />
                      ) : null}
                      <div className="min-w-0 flex-1 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate font-semibold text-[var(--text-primary)]">
                            {qItem.prepared?.preparedFile.name || qItem.fileName}
                          </p>
                          <Badge
                            tone={
                              qItem.status === 'done'
                                ? 'success'
                                : qItem.status === 'error'
                                  ? 'danger'
                                  : qItem.status === 'uploading'
                                    ? 'info'
                                    : 'neutral'
                            }
                          >
                            {qItem.status === 'uploading'
                              ? `${qItem.progressPercent}%`
                              : qItem.status.toUpperCase()}
                          </Badge>
                        </div>
                        {qItem.prepared ? (
                          <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                            {formatBytes(qItem.prepared.originalBytes)} →{' '}
                            {formatBytes(qItem.prepared.finalBytes)} (
                            {qItem.prepared.savingsPercent}% saved) · {qItem.prepared.note}
                          </p>
                        ) : null}
                        {qItem.error ? (
                          <p className="mt-0.5 text-[11px] text-rose-500">{qItem.error}</p>
                        ) : null}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-1">
                {uploadingQueue ? (
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => uploadAbortRef.current?.abort()}
                  >
                    Abort Upload
                  </Button>
                ) : (
                  <Button size="sm" variant="ghost" onClick={clearQueue}>
                    Clear Queue
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="primary"
                  disabled={
                    !data?.storageConfigured ||
                    uploadingQueue ||
                    preparing ||
                    !queueItems.some(
                      (q) =>
                        (q.status === 'ready' || q.status === 'error' || q.status === 'aborted') &&
                        Boolean(q.prepared),
                    )
                  }
                  onClick={() => void runQueueUpload()}
                >
                  {uploadingQueue
                    ? 'Uploading Queue...'
                    : `Upload ${queueItems.filter((q) => q.status !== 'done').length} File(s) to R2`}
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </FormSheet>

      {/* R2 <-> DB Orphan Reconciliation Drawer */}
      <FormSheet
        open={reconcileOpen}
        onClose={() => setReconcileOpen(false)}
        title="R2 Storage Reconciliation Audit"
        description="Compares live Cloudflare R2 objects against tracked PostgreSQL media assets."
        confirmOnDirtyClose={false}
        maxWidthClass="sm:max-w-xl"
      >
        {reconcileReport ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
              <div className="admin-muted rounded-xl p-3">
                <p className="text-[var(--text-secondary)]">R2 Scanned</p>
                <p className="mt-1 font-mono text-base font-bold">
                  {reconcileReport.totalR2Objects}
                </p>
              </div>
              <div className="admin-muted rounded-xl p-3">
                <p className="text-[var(--text-secondary)]">DB Tracked</p>
                <p className="mt-1 font-mono text-base font-bold">
                  {reconcileReport.totalTrackedAssets}
                </p>
              </div>
              <div className="admin-muted rounded-xl p-3">
                <p className="text-[var(--text-secondary)]">Orphan R2 Keys</p>
                <p className="mt-1 font-mono text-base font-bold text-amber-500">
                  {reconcileReport.orphanObjects.length}
                </p>
              </div>
              <div className="admin-muted rounded-xl p-3">
                <p className="text-[var(--text-secondary)]">Missing in R2</p>
                <p className="mt-1 font-mono text-base font-bold text-rose-500">
                  {reconcileReport.missingDbObjects.length}
                </p>
              </div>
            </div>

            {reconcileReport.orphanObjects.length > 0 ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[var(--text-primary)]">
                    Orphan R2 Objects (not tracked in PostgreSQL)
                  </p>
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={purgeOrphansMutation.isPending}
                    onClick={() => purgeOrphansMutation.mutate(reconcileReport.orphanObjects)}
                  >
                    {purgeOrphansMutation.isPending ? 'Purging...' : 'Purge Orphans'}
                  </Button>
                </div>
                <div className="admin-muted max-h-48 space-y-1.5 overflow-y-auto rounded-xl p-3 text-[11px]">
                  {reconcileReport.orphanObjects.map((obj) => (
                    <div
                      key={`${obj.scope}:${obj.objectKey}`}
                      className="flex items-center justify-between gap-3"
                    >
                      <span className="truncate font-mono">{obj.objectKey}</span>
                      <Badge tone="neutral">{obj.scope}</Badge>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
                Zero orphan R2 objects found.
              </p>
            )}

            {reconcileReport.missingDbObjects.length > 0 ? (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  Missing R2 Objects (DB record exists without bucket file)
                </p>
                <div className="admin-muted max-h-40 space-y-1.5 overflow-y-auto rounded-xl p-3 text-[11px]">
                  {reconcileReport.missingDbObjects.map((m) => (
                    <div key={m.id} className="flex items-center justify-between gap-3">
                      <span className="truncate font-medium">{m.displayFilename}</span>
                      <span className="truncate font-mono text-[var(--text-muted)]">
                        {m.objectKey}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </FormSheet>

      <FloatingAddButton onClick={() => setUploadOpen(true)} label="Upload Media" />

      {/* Edit Media Asset Metadata Sheet */}
      <FormSheet
        open={Boolean(editingAsset)}
        onClose={() => setEditingAsset(null)}
        title="Edit Media Metadata"
        description="Update display filename or accessible alt text in PostgreSQL."
        maxWidthClass="sm:max-w-md"
      >
        {editingAsset ? (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              updateMetaMutation.mutate(editingAsset);
            }}
          >
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                Display Filename *
              </label>
              <input
                required
                className="admin-input"
                value={editingAsset.displayFilename}
                onChange={(e) =>
                  setEditingAsset((prev) =>
                    prev ? { ...prev, displayFilename: e.target.value } : prev,
                  )
                }
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                Alt Text
              </label>
              <input
                className="admin-input"
                placeholder="Descriptive alt text..."
                value={editingAsset.altText}
                onChange={(e) =>
                  setEditingAsset((prev) => (prev ? { ...prev, altText: e.target.value } : prev))
                }
              />
            </div>
            <div className="flex justify-end gap-2 border-t border-[var(--border-subtle)] pt-3">
              <Button type="button" size="sm" variant="ghost" onClick={() => setEditingAsset(null)}>
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                variant="primary"
                disabled={updateMetaMutation.isPending}
              >
                {updateMetaMutation.isPending ? 'Saving...' : 'Save Metadata'}
              </Button>
            </div>
          </form>
        ) : null}
      </FormSheet>
    </div>
  );
}
