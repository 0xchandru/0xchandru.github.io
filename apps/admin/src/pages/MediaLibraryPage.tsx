import {
  IMAGE_OPTIMIZATION_PROFILES,
  type CompressionPreset,
  type MediaUploadIntentRequest,
} from '@portfolio/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ChangeEvent } from 'react';
import { adminApi, type MediaAssetRecord } from '../lib/apiClient.js';
import { prepareMediaForUpload, type PreparedMediaFile } from '../lib/imageOptimizer.js';
import { Badge, Button, Card, StatePanel } from '../components/ui/Primitives.js';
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

  const [uploadScope, setUploadScope] = useState<'public' | 'private'>('public');
  const [uploadCategory, setUploadCategory] =
    useState<MediaUploadIntentRequest['category']>('project_cover');
  const [preset, setPreset] = useState<CompressionPreset>('project-cover');
  const [altText, setAltText] = useState('');
  const [prepared, setPrepared] = useState<PreparedMediaFile | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const mediaQuery = useQuery({
    queryKey: ['admin', 'media', bucketScope, kindFilter, statusFilter, search],
    queryFn: () =>
      adminApi.listMedia({
        ...(bucketScope !== 'all' ? { bucketScope } : {}),
        ...(kindFilter ? { kind: kindFilter } : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(search.trim() ? { search: search.trim() } : {}),
      }),
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ['admin', 'media'] });

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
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

  if (mediaQuery.isLoading) {
    return <StatePanel kind="loading" title="Loading Cloudflare R2 media library..." />;
  }

  if (mediaQuery.isError) {
    return (
      <StatePanel
        kind="error"
        title="Failed to load media library"
        message={mediaQuery.error.message}
      />
    );
  }

  const data = mediaQuery.data!;

  return (
    <div className="space-y-6">
      {!data.storageConfigured ? (
        <div
          role="status"
          className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 text-xs text-amber-700 dark:text-amber-300"
        >
          <strong>Cloudflare R2 credentials not configured:</strong> Set{' '}
          <code className="font-mono">R2_ACCOUNT_ID</code>,{' '}
          <code className="font-mono">R2_ACCESS_KEY_ID</code>, and{' '}
          <code className="font-mono">R2_SECRET_ACCESS_KEY</code> on the API server to enable live
          presigned uploads and downloads.
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <div className="admin-surface rounded-xl p-4">
          <p className="text-xs text-[var(--text-secondary)]">Public R2 Usage</p>
          <p className="tabular-nums mt-1 text-lg font-semibold">
            {formatBytes(data.usage.publicBytes)}
          </p>
        </div>
        <div className="admin-surface rounded-xl p-4">
          <p className="text-xs text-[var(--text-secondary)]">Private R2 Usage</p>
          <p className="tabular-nums mt-1 text-lg font-semibold">
            {formatBytes(data.usage.privateBytes)}
          </p>
        </div>
        <div className="admin-surface rounded-xl p-4">
          <p className="text-xs text-[var(--text-secondary)]">Tracked Assets</p>
          <p className="tabular-nums mt-1 text-lg font-semibold">{data.usage.totalAssets}</p>
        </div>
        <div className="admin-surface rounded-xl p-4">
          <p className="text-xs text-[var(--text-secondary)]">Storage Quota</p>
          <p className="tabular-nums mt-1 text-lg font-semibold">
            {formatBytes(data.usage.quotaBytes)}
          </p>
        </div>
      </div>

      <Card
        title="Direct-to-R2 Upload & Client Optimizer"
        description="Images optimize locally before presigned upload without upscaling; server HEAD + magic-byte checks reject spoofed files and checksum mismatches."
        actions={
          <Badge tone={data.storageConfigured ? 'success' : 'warning'}>
            {data.storageConfigured ? 'R2 Ready' : 'R2 Disabled'}
          </Badge>
        }
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-medium">Bucket Scope</label>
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
            <label className="mb-1 block text-xs font-medium">Category</label>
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
              <option value="profile_avatar">Profile Avatar</option>
              <option value="certificate">Certificate Asset</option>
              <option value="resume_pdf">Resume PDF</option>
              <option value="email_attachment">Private Email Attachment</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Optimization Preset</label>
            <select
              className="admin-input"
              value={preset}
              onChange={(e) => setPreset(e.target.value as CompressionPreset)}
            >
              {Object.values(IMAGE_OPTIMIZATION_PROFILES).map((p) => (
                <option key={p.preset} value={p.preset}>
                  {p.description}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Alt Text</label>
            <input
              className="admin-input"
              placeholder="Descriptive alt text..."
              value={altText}
              onChange={(e) => setAltText(e.target.value)}
            />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif,image/gif,video/mp4,video/webm,application/pdf"
            onChange={(e) => void handleFileChange(e)}
            className="text-xs"
            aria-label="Select media file"
          />
          {preparing ? (
            <span className="text-xs text-[var(--text-muted)]">Optimizing & hashing...</span>
          ) : null}
        </div>

        {prepared ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--border-subtle)] p-4">
            <div className="flex items-center gap-4">
              {prepared.previewUrl ? (
                <img
                  src={prepared.previewUrl}
                  alt="Prepared upload preview"
                  className="h-16 w-16 rounded-lg object-cover"
                />
              ) : null}
              <div className="text-xs">
                <p className="font-medium">{prepared.preparedFile.name}</p>
                <p className="text-[var(--text-secondary)]">
                  Original {formatBytes(prepared.originalBytes)} → Final{' '}
                  {formatBytes(prepared.finalBytes)} ({prepared.savingsPercent}% saved) ·{' '}
                  {prepared.note}
                </p>
                <p className="font-mono text-[10px] text-[var(--text-muted)]">
                  SHA-256: {prepared.checksumSha256}
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  if (prepared.previewUrl) URL.revokeObjectURL(prepared.previewUrl);
                  setPrepared(null);
                }}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                variant="primary"
                disabled={!data.storageConfigured || uploadMutation.isPending}
                onClick={() => uploadMutation.mutate(prepared)}
              >
                {uploadMutation.isPending ? 'Uploading...' : 'Upload to R2'}
              </Button>
            </div>
          </div>
        ) : null}
      </Card>

      <Card
        title="Media Assets"
        description="Published project or resume references are strictly protected from deletion."
      >
        <div className="mb-4 flex flex-wrap gap-3">
          <input
            type="search"
            placeholder="Search filename or alt text..."
            className="admin-input max-w-xs"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            className="admin-input w-auto"
            value={bucketScope}
            onChange={(e) => setBucketScope(e.target.value as typeof bucketScope)}
            aria-label="Filter scope"
          >
            <option value="all">All scopes</option>
            <option value="public">Public bucket</option>
            <option value="private">Private bucket</option>
          </select>
          <select
            className="admin-input w-auto"
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value)}
            aria-label="Filter media kind"
          >
            <option value="">All kinds</option>
            <option value="image">Images</option>
            <option value="video">Videos</option>
            <option value="pdf">PDFs</option>
          </select>
          <select
            className="admin-input w-auto"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter status"
          >
            <option value="ready">Ready</option>
            <option value="trashed">Trash</option>
          </select>
        </div>

        {data.items.length === 0 ? (
          <StatePanel kind="empty" title="No media assets match current filters" />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {data.items.map((asset) => (
              <div
                key={asset.id}
                className="flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] p-4 text-xs"
              >
                <div>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <Badge tone={asset.bucketScope === 'public' ? 'info' : 'warning'}>
                      {asset.bucketScope}
                    </Badge>
                    <span className="font-mono text-[var(--text-muted)]">
                      {asset.kind} · {formatBytes(asset.sizeBytes)}
                    </span>
                  </div>
                  <p className="truncate text-sm font-medium">{asset.displayFilename}</p>
                  <p className="mt-1 truncate font-mono text-[10px] text-[var(--text-muted)]">
                    {asset.objectKey}
                  </p>
                  {asset.altText ? (
                    <p className="mt-1 text-[var(--text-secondary)]">Alt: {asset.altText}</p>
                  ) : null}
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={downloadingId === asset.id || !data.storageConfigured}
                    onClick={() => void handleDownload(asset)}
                  >
                    {downloadingId === asset.id ? 'Downloading...' : 'Download'}
                  </Button>
                  {asset.status === 'trashed' ? (
                    <>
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
                    </>
                  ) : (
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => deleteMutation.mutate({ id: asset.id, purge: false })}
                    >
                      Trash
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
