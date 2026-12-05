import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ChangeEvent } from 'react';
import { adminApi, type MediaAssetRecord } from '../lib/apiClient.js';
import { prepareMediaForUpload } from '../lib/imageOptimizer.js';
import { Badge, Button, Card, StatePanel } from '../components/ui/Primitives.js';
import { useToast } from '../components/ui/ToastProvider.js';

export function ResumeManagerPage() {
  const qc = useQueryClient();
  const { pushToast } = useToast();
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
        title="Upload New Resume Version (PDF)"
        description="Preserves exact PDF bytes on Cloudflare R2 and updates the public portfolio View Resume CTA atomically."
        actions={
          <Badge tone={storageConfigured ? 'success' : 'warning'}>
            {storageConfigured ? 'R2 Ready' : 'R2 Disabled'}
          </Badge>
        }
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium">Version Label</label>
            <input
              className="admin-input"
              value={versionLabel}
              onChange={(e) => setVersionLabel(e.target.value)}
            />
          </div>
          <div className="sm:col-span-2 flex flex-wrap items-end gap-3">
            <input
              type="file"
              accept="application/pdf"
              onChange={(e: ChangeEvent<HTMLInputElement>) =>
                setSelectedPdf(e.target.files?.[0] ?? null)
              }
              className="text-xs"
              aria-label="Choose resume PDF"
            />
            <Button
              variant="primary"
              size="sm"
              disabled={!selectedPdf || !storageConfigured || uploadAndActivateMutation.isPending}
              onClick={() => selectedPdf && uploadAndActivateMutation.mutate(selectedPdf)}
            >
              {uploadAndActivateMutation.isPending ? 'Uploading...' : 'Upload & Set Active'}
            </Button>
          </div>
        </div>
      </Card>

      <Card
        title="Resume Version History"
        description="Shows exact recorded publish timestamps only; never invents updated dates."
      >
        {resumesQuery.isLoading ? (
          <StatePanel kind="loading" title="Loading resume versions..." />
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
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] p-4 text-xs"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold">{rv.displayFilename}</span>
                    <Badge tone={rv.isActive ? 'success' : 'neutral'}>
                      {rv.isActive ? `Active · ${rv.versionLabel}` : rv.versionLabel}
                    </Badge>
                  </div>
                  <p className="mt-1 font-mono text-[var(--text-muted)]">
                    Published:{' '}
                    {rv.publishedAt ? new Date(rv.publishedAt).toLocaleString() : 'Not published'}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={downloadingId === rv.mediaAssetId || !storageConfigured}
                  onClick={() => void handleDownload(rv.mediaAssetId)}
                >
                  {downloadingId === rv.mediaAssetId ? 'Downloading...' : 'Download'}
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
                className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] p-3 text-xs"
              >
                <span className="font-medium">{asset.displayFilename}</span>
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
    </div>
  );
}
