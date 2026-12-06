import {
  IMAGE_OPTIMIZATION_PROFILES,
  type CompressionPreset,
  type MediaUploadIntentRequest,
} from '@portfolio/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ChangeEvent, type ClipboardEvent, type DragEvent } from 'react';
import { adminApi, type MediaAssetRecord } from '../lib/apiClient.js';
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
  FileTextIcon,
  ImageIcon,
  PlusIcon,
  RefreshIcon,
  TrashIcon,
  UploadIcon,
} from '../components/ui/Icons.js';
import { useToast } from '../components/ui/ToastProvider.js';

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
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
  const [prepared, setPrepared] = useState<PreparedMediaFile | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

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

  const processSelectedFile = async (file: File) => {
    if (prepared?.previewUrl) URL.revokeObjectURL(prepared.previewUrl);

    setPreparing(true);
    try {
      const next = await prepareMediaForUpload(file, preset);
      setPrepared(next);
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'File inspection failed',
        detail: err instanceof Error ? err.message : 'Unable to prepare file',
      });
    } finally {
      setPreparing(false);
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await processSelectedFile(file);
  };

  const handleDrop = async (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file) await processSelectedFile(file);
  };

  const handlePaste = async (e: ClipboardEvent<HTMLDivElement>) => {
    const file = Array.from(e.clipboardData.files)[0];
    if (file) await processSelectedFile(file);
  };

  const uploadMutation = useMutation({
    mutationFn: async (item: PreparedMediaFile) => {
      const intentRes = await adminApi.createMediaUploadIntent({
        bucketScope: uploadScope,
        category: uploadCategory,
        filename: item.preparedFile.name,
        declaredMime: item.declaredMime as MediaUploadIntentRequest['declaredMime'],
        sizeBytes: item.finalBytes,
        originalBytes: item.originalBytes,
        checksumSha256: item.checksumSha256,
        preset,
        width: item.width,
        height: item.height,
        isMultipart: false,
        altText: altText.trim(),
      });

      if (!intentRes.upload.url) {
        throw new Error('Presigned upload URL missing');
      }

      const putRes = await fetch(intentRes.upload.url, {
        method: 'PUT',
        headers: intentRes.upload.requiredHeaders,
        body: item.preparedFile,
      });
      if (!putRes.ok) {
        await adminApi.abortMediaUploadIntent(intentRes.intent.id).catch(() => {});
        throw new Error(`Direct R2 upload failed with HTTP ${putRes.status}`);
      }

      return adminApi.completeMediaUploadIntent(intentRes.intent.id, {
        altText: altText.trim(),
        width: item.width,
        height: item.height,
      });
    },
    onSuccess: async () => {
      if (prepared?.previewUrl) URL.revokeObjectURL(prepared.previewUrl);
      setPrepared(null);
      setAltText('');
      setUploadOpen(false);
      await invalidate();
      pushToast({ tone: 'success', title: 'Media verified and stored in R2' });
    },
    onError: (err) => pushToast({ tone: 'error', title: 'Upload failed', detail: err.message }),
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
  const uploadFormDirty = Boolean(prepared || altText.trim().length > 0);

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
        onOpenFilters={() => setFilterDrawerOpen(true)}
        filterAriaLabel="Filter media assets"
        extraActions={
          <button
            type="button"
            onClick={() => void mediaQuery.refetch()}
            aria-label="Refresh media library"
            title="Refresh media library"
            className="admin-surface inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            <RefreshIcon className={`h-4 w-4 ${mediaQuery.isFetching ? 'animate-spin' : ''}`} />
          </button>
        }
        primaryAction={
          <Button size="md" variant="primary" onClick={() => setUploadOpen(true)}>
            <PlusIcon className="h-4 w-4" />
            <span>Upload Media</span>
          </Button>
        }
      />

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
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={downloadingId === asset.id || !data.storageConfigured}
                        onClick={() => void handleDownload(asset)}
                      >
                        <DownloadIcon className="h-3.5 w-3.5" />
                        <span>{downloadingId === asset.id ? 'Opening...' : 'Download'}</span>
                      </Button>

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

      {/* Media Filters Drawer */}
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
        <div className="space-y-4">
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

      {/* Responsive Upload Modal (Desktop) / Bottom-to-Top Drawer Sheet (Mobile) with Dirty Guard */}
      <FormSheet
        open={uploadOpen}
        onClose={() => {
          if (prepared?.previewUrl) URL.revokeObjectURL(prepared.previewUrl);
          setPrepared(null);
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
              accept="image/jpeg,image/png,image/webp,image/avif,image/gif,video/mp4,video/webm,application/pdf"
              onChange={(e) => void handleFileChange(e)}
              className="sr-only"
              aria-label="Select media file"
            />
            <UploadIcon className="mb-2 h-6 w-6 text-[var(--accent)]" />
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              {preparing ? 'Optimizing & hashing...' : 'Select, drop file, or Ctrl+V to paste'}
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              JPEG, PNG, WebP, AVIF, GIF, MP4, WebM, PDF
            </p>
          </label>

          {prepared ? (
            <div className="admin-muted rounded-xl p-4">
              <div className="flex items-center gap-3.5">
                {prepared.previewUrl ? (
                  <img
                    src={prepared.previewUrl}
                    alt="Prepared upload preview"
                    className="h-14 w-14 shrink-0 rounded-lg object-cover"
                  />
                ) : null}
                <div className="min-w-0 flex-1 text-xs">
                  <p className="truncate font-semibold text-[var(--text-primary)]">
                    {prepared.preparedFile.name}
                  </p>
                  <p className="mt-0.5 text-[var(--text-secondary)]">
                    {formatBytes(prepared.originalBytes)} → {formatBytes(prepared.finalBytes)} (
                    {prepared.savingsPercent}% saved) · {prepared.note}
                  </p>
                  <p className="mt-0.5 truncate font-mono text-[10px] text-[var(--text-muted)]">
                    SHA-256: {prepared.checksumSha256}
                  </p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap justify-end gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    if (prepared.previewUrl) URL.revokeObjectURL(prepared.previewUrl);
                    setPrepared(null);
                  }}
                >
                  Clear
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={!data?.storageConfigured || uploadMutation.isPending}
                  onClick={() => uploadMutation.mutate(prepared)}
                >
                  {uploadMutation.isPending ? 'Uploading...' : 'Upload to R2'}
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </FormSheet>

      <FloatingAddButton onClick={() => setUploadOpen(true)} label="Upload Media" />
    </div>
  );
}
