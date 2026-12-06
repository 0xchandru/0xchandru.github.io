import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ChangeEvent } from 'react';
import { adminApi, type MediaAssetRecord } from '../lib/apiClient.js';
import { prepareMediaForUpload } from '../lib/imageOptimizer.js';
import {
  Badge,
  Button,
  Card,
  FloatingAddButton,
  FormSheet,
  StatePanel,
} from '../components/ui/Primitives.js';
import { SkeletonBlock } from '../components/ui/Skeletons.js';
import { DownloadIcon, FileTextIcon, PlusIcon, UploadIcon } from '../components/ui/Icons.js';
import { useToast } from '../components/ui/ToastProvider.js';

export function ResumeManagerPage() {
  const qc = useQueryClient();
  const { pushToast } = useToast();
  const [uploadOpen, setUploadOpen] = useState(false);
  const [versionLabel, setVersionLabel] = useState('2026.1');
  const [selectedPdf, setSelectedPdf] = useState<File | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const resumesQuery = useQuery({
    queryKey: ['admin', 'resumes'],
    queryFn: () => adminApi.listResumes(),
  });
  const pdfAssetsQuery = useQuery({
    queryKey: ['admin', 'media', 'public', 'pdf'],
    queryFn: () => adminApi.listMedia({ bucketScope: 'public', kind: 'pdf', status: 'ready' }),
  });

  const invalidate = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['admin', 'resumes'] }),
      qc.invalidateQueries({ queryKey: ['admin', 'media'] }),
      qc.invalidateQueries({ queryKey: ['admin', 'settings'] }),
    ]);
  };

  const uploadAndActivateMutation = useMutation({
    mutationFn: async (file: File) => {
      if (file.type !== 'application/pdf') {
        throw new Error('Only application/pdf files are accepted for resumes');
      }
      const prepared = await prepareMediaForUpload(file, 'original-preserve');
      const intentRes = await adminApi.createMediaUploadIntent({
        bucketScope: 'public',
        category: 'resume_pdf',
        filename: prepared.preparedFile.name,
        declaredMime: 'application/pdf',
        sizeBytes: prepared.finalBytes,
        originalBytes: prepared.originalBytes,
        checksumSha256: prepared.checksumSha256,
        preset: 'original-preserve',
        isMultipart: false,
        altText: 'Chandraprakash C Resume PDF',
      });

      if (!intentRes.upload.url) {
        throw new Error('Presigned upload URL missing');
      }
      const putRes = await fetch(intentRes.upload.url, {
        method: 'PUT',
        headers: intentRes.upload.requiredHeaders,
        body: prepared.preparedFile,
      });
      if (!putRes.ok) {
        throw new Error(`Upload failed (HTTP ${putRes.status})`);
      }

      const completed = await adminApi.completeMediaUploadIntent(intentRes.intent.id, {
        displayFilename: prepared.preparedFile.name,
      });

      return adminApi.activateResume({
        mediaAssetId: completed.asset.id,
        versionLabel: versionLabel.trim() || 'latest',
      });
    },
    onSuccess: async () => {
      setSelectedPdf(null);
      setUploadOpen(false);
      await invalidate();
      pushToast({
        tone: 'success',
        title: 'Resume PDF uploaded and set live',
        detail: 'Public site settings and View Resume button synced.',
      });
    },
    onError: (err) =>
      pushToast({ tone: 'error', title: 'Resume upload failed', detail: err.message }),
  });

  const activateExistingMutation = useMutation({
    mutationFn: (asset: MediaAssetRecord) =>
      adminApi.activateResume({
        mediaAssetId: asset.id,
        versionLabel: versionLabel.trim() || asset.displayFilename,
      }),
    onSuccess: async () => {
      await invalidate();
      pushToast({ tone: 'success', title: 'Active resume version switched' });
    },
    onError: (err) => pushToast({ tone: 'error', title: 'Activation failed', detail: err.message }),
  });

  const handleDownload = async (assetId: string) => {
    if (downloadingId) return;
    setDownloadingId(assetId);
    try {
      const { url } = await adminApi.getMediaDownloadUrl(assetId);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'Download failed',
        detail: err instanceof Error ? err.message : 'Unable to generate download link',
      });
    } finally {
      setDownloadingId(null);
    }
  };

  const storageConfigured = pdfAssetsQuery.data?.storageConfigured ?? false;

  return (
    <div className="space-y-6">
      <Card
        title="Resume PDF Management"
        description="Preserves exact PDF bytes on Cloudflare R2 and updates the public portfolio View Resume CTA atomically."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge dot tone={storageConfigured ? 'success' : 'warning'}>
              {storageConfigured ? 'R2 Ready' : 'R2 Disabled'}
            </Badge>
            <Button
              variant="primary"
              size="sm"
              className="hidden sm:inline-flex"
              onClick={() => setUploadOpen(true)}
            >
              <PlusIcon className="h-3.5 w-3.5" />
              <span>Upload Resume PDF</span>
            </Button>
          </div>
        }
      >
        <p className="text-xs text-[var(--text-secondary)]">
          Upload a verified <code className="font-mono">.pdf</code> file or activate an existing PDF
          stored in your R2 public bucket.
        </p>
      </Card>

      <Card
        title="Resume Version History"
        description="Shows exact recorded publish timestamps only; never invents updated dates."
      >
        {resumesQuery.isLoading ? (
          <div className="space-y-3">
            <SkeletonBlock className="h-16 w-full rounded-xl" />
            <SkeletonBlock className="h-16 w-full rounded-xl" />
          </div>
        ) : resumesQuery.data?.items.length === 0 ? (
          <StatePanel
            kind="empty"
            title="No resume PDF published yet"
            message="While empty, the public Hero displays View Projects instead of a broken PDF modal."
          />
        ) : (
          <div className="space-y-3">
            {resumesQuery.data?.items.map((rv) => (
              <div
                key={rv.id}
                className="admin-muted flex flex-wrap items-center justify-between gap-3 rounded-xl p-4 text-xs"
              >
                <div className="flex items-center gap-3">
                  <span className="admin-surface flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--accent)]">
                    <FileTextIcon className="h-4 w-4" />
                  </span>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[var(--text-primary)]">
                        {rv.displayFilename}
                      </span>
                      <Badge dot tone={rv.isActive ? 'success' : 'neutral'}>
                        {rv.isActive ? `Active · ${rv.versionLabel}` : rv.versionLabel}
                      </Badge>
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                      Published:{' '}
                      {rv.publishedAt ? new Date(rv.publishedAt).toLocaleString() : 'Not published'}
                    </p>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={downloadingId === rv.mediaAssetId || !storageConfigured}
                  onClick={() => void handleDownload(rv.mediaAssetId)}
                >
                  <DownloadIcon className="h-3.5 w-3.5" />
                  <span>{downloadingId === rv.mediaAssetId ? 'Downloading...' : 'Download'}</span>
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>

      {pdfAssetsQuery.data?.items.length ? (
        <Card
          title="Public PDF Library Assets"
          description="Activate an existing verified public PDF."
        >
          <div className="space-y-2">
            {pdfAssetsQuery.data.items.map((asset) => (
              <div
                key={asset.id}
                className="admin-muted flex items-center justify-between gap-3 rounded-xl px-4 py-3 text-xs"
              >
                <span className="truncate font-medium text-[var(--text-primary)]">
                  {asset.displayFilename}
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={activateExistingMutation.isPending}
                  onClick={() => activateExistingMutation.mutate(asset)}
                >
                  Set Active Resume
                </Button>
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      <FormSheet
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        title="Upload New Resume Version (PDF)"
        description="Uploads directly to Cloudflare R2 and switches the live public resume CTA."
      >
        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Version Label
            </label>
            <input
              className="admin-input"
              value={versionLabel}
              onChange={(e) => setVersionLabel(e.target.value)}
            />
          </div>

          <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-7 text-center transition hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]">
            <input
              type="file"
              accept="application/pdf"
              onChange={(e: ChangeEvent<HTMLInputElement>) =>
                setSelectedPdf(e.target.files?.[0] ?? null)
              }
              className="sr-only"
              aria-label="Choose resume PDF"
            />
            <UploadIcon className="mb-2 h-6 w-6 text-[var(--accent)]" />
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              {selectedPdf ? selectedPdf.name : 'Select Resume PDF'}
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">application/pdf only</p>
          </label>

          <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
            <Button type="button" variant="ghost" onClick={() => setUploadOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={!selectedPdf || !storageConfigured || uploadAndActivateMutation.isPending}
              onClick={() => selectedPdf && uploadAndActivateMutation.mutate(selectedPdf)}
            >
              {uploadAndActivateMutation.isPending ? 'Uploading...' : 'Upload & Set Active'}
            </Button>
          </div>
        </div>
      </FormSheet>

      <FloatingAddButton onClick={() => setUploadOpen(true)} label="Upload Resume PDF" />
    </div>
  );
}
