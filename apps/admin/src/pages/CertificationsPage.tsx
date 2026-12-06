import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import { adminApi, type CertificationRecord, type MediaAssetRecord } from '../lib/apiClient.js';
import { prepareMediaForUpload } from '../lib/imageOptimizer.js';
import { Badge, Button, Card, FormSheet, StatePanel } from '../components/ui/Primitives.js';
import {
  AwardIcon,
  EditIcon,
  ExternalLinkIcon,
  ImageIcon,
  PlusIcon,
  TrashIcon,
  UploadIcon,
} from '../components/ui/Icons.js';
import { useToast } from '../components/ui/ToastProvider.js';

interface CertFormState {
  editingId: string | null;
  version: number | null;
  title: string;
  issuer: string;
  classification: CertificationRecord['classification'];
  credentialUrl: string;
  description: string;
  mediaAssetId: string | null;
  previewImageUrl: string | null;
}

const EMPTY_FORM: CertFormState = {
  editingId: null,
  version: null,
  title: '',
  issuer: '',
  classification: 'certification',
  credentialUrl: '',
  description: '',
  mediaAssetId: null,
  previewImageUrl: null,
};

export function CertificationsPage() {
  const qc = useQueryClient();
  const { pushToast } = useToast();
  const [formOpen, setFormOpen] = useState(false);
  const [pickerExpanded, setPickerExpanded] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [filter, setFilter] = useState<'all' | CertificationRecord['classification']>('all');
  const [form, setForm] = useState<CertFormState>(EMPTY_FORM);

  const listQuery = useQuery({
    queryKey: ['admin', 'certifications'],
    queryFn: () => adminApi.listCertifications(),
  });

  const mediaQuery = useQuery({
    queryKey: ['admin', 'media', 'public', 'image'],
    queryFn: () => adminApi.listMedia({ bucketScope: 'public', kind: 'image', status: 'ready' }),
    enabled: formOpen,
  });

  const invalidate = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['admin', 'certifications'] }),
      qc.invalidateQueries({ queryKey: ['admin', 'overview'] }),
      qc.invalidateQueries({ queryKey: ['admin', 'media'] }),
    ]);
  };

  const openCreateModal = () => {
    setForm(EMPTY_FORM);
    setPickerExpanded(false);
    setFormOpen(true);
  };

  const openEditModal = (cert: CertificationRecord) => {
    setForm({
      editingId: cert.id,
      version: cert.version,
      title: cert.title,
      issuer: cert.issuer,
      classification: cert.classification,
      credentialUrl: cert.credentialUrl || '',
      description: cert.description || '',
      mediaAssetId: cert.mediaAssetId ?? null,
      previewImageUrl: cert.imageUrl ?? null,
    });
    setPickerExpanded(false);
    setFormOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (form.editingId && form.version !== null) {
        return adminApi.updateCertification(form.editingId, {
          version: form.version,
          title: form.title,
          issuer: form.issuer,
          classification: form.classification,
          credentialUrl: form.credentialUrl || '',
          mediaAssetId: form.mediaAssetId,
          description: form.description,
        });
      }
      return adminApi.createCertification({
        title: form.title,
        issuer: form.issuer,
        classification: form.classification,
        issueDate: null,
        expiryDate: null,
        credentialId: null,
        credentialUrl: form.credentialUrl || '',
        mediaAssetId: form.mediaAssetId,
        description: form.description,
        editorialState: 'published',
        visible: true,
        sortOrder: (listQuery.data?.items.length ?? 0) + 1,
      });
    },
    onSuccess: async () => {
      setForm(EMPTY_FORM);
      setFormOpen(false);
      await invalidate();
      pushToast({
        tone: 'success',
        title: form.editingId ? 'Credential updated' : 'Credential added',
      });
    },
    onError: (err) => pushToast({ tone: 'error', title: 'Save failed', detail: err.message }),
  });

  const toggleMutation = useMutation({
    mutationFn: (cert: CertificationRecord) =>
      adminApi.updateCertification(cert.id, {
        version: cert.version,
        visible: !cert.visible,
      }),
    onSuccess: async () => {
      await invalidate();
      pushToast({ tone: 'success', title: 'Visibility updated' });
    },
    onError: (err) => pushToast({ tone: 'error', title: 'Update failed', detail: err.message }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => adminApi.deleteCertification(id),
    onSuccess: async () => {
      await invalidate();
      pushToast({ tone: 'info', title: 'Record deleted' });
    },
    onError: (err) => pushToast({ tone: 'error', title: 'Delete failed', detail: err.message }),
  });

  const handleCertificateImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    try {
      const prepared = await prepareMediaForUpload(file, 'project-cover');
      const intentRes = await adminApi.createMediaUploadIntent({
        bucketScope: 'public',
        category: 'certificate',
        filename: prepared.preparedFile.name,
        declaredMime: prepared.declaredMime as
          'image/webp' | 'image/jpeg' | 'image/png' | 'image/avif' | 'image/gif',
        sizeBytes: prepared.finalBytes,
        originalBytes: prepared.originalBytes,
        checksumSha256: prepared.checksumSha256,
        preset: 'project-cover',
        width: prepared.width,
        height: prepared.height,
        isMultipart: false,
        altText: form.title.trim() || prepared.preparedFile.name,
      });

      if (!intentRes.upload.url) {
        throw new Error('Presigned upload URL missing (check Cloudflare R2 configuration)');
      }
      const putRes = await fetch(intentRes.upload.url, {
        method: 'PUT',
        headers: intentRes.upload.requiredHeaders,
        body: prepared.preparedFile,
      });
      if (!putRes.ok) {
        await adminApi.abortMediaUploadIntent(intentRes.intent.id).catch(() => {});
        throw new Error(`Upload failed with HTTP ${putRes.status}`);
      }

      const completed = await adminApi.completeMediaUploadIntent(intentRes.intent.id, {
        altText: form.title.trim() || prepared.preparedFile.name,
        width: prepared.width,
        height: prepared.height,
      });

      setForm((prev) => ({
        ...prev,
        mediaAssetId: completed.asset.id,
        previewImageUrl: completed.asset.publicUrl || prepared.previewUrl,
      }));
      await qc.invalidateQueries({ queryKey: ['admin', 'media'] });
      pushToast({ tone: 'success', title: 'Certificate image uploaded to R2' });
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'Image upload failed',
        detail: err instanceof Error ? err.message : 'Unable to upload certificate image',
      });
    } finally {
      setUploadingImage(false);
    }
  };

  const selectLibraryImage = (asset: MediaAssetRecord, publicBaseUrl?: string) => {
    const fallbackUrl = publicBaseUrl
      ? `${publicBaseUrl.replace(/\/+$/, '')}/${asset.objectKey}`
      : null;
    setForm((prev) => ({
      ...prev,
      mediaAssetId: asset.id,
      previewImageUrl: asset.publicUrl || fallbackUrl,
    }));
    setPickerExpanded(false);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    saveMutation.mutate();
  };

  const items = (listQuery.data?.items ?? []).filter(
    (c) => filter === 'all' || c.classification === filter,
  );
  const storageConfigured = mediaQuery.data?.storageConfigured ?? false;

  return (
    <div className="space-y-6">
      <Card
        title="Certifications & Certificate Images"
        description="Starts empty for manual curation. Attach uploaded R2 certificate images to render the classic visual showcase cards on your public site."
        actions={
          <Button variant="primary" size="sm" onClick={openCreateModal}>
            <PlusIcon className="h-3.5 w-3.5" />
            <span>Add Credential</span>
          </Button>
        }
      >
        <div className="flex flex-wrap gap-1.5">
          {(['all', 'certification', 'course', 'learning_path', 'workshop'] as const).map((cls) => (
            <button
              key={cls}
              type="button"
              onClick={() => setFilter(cls)}
              className={`min-h-[34px] rounded-lg px-3 text-xs font-medium capitalize transition ${
                filter === cls
                  ? 'bg-[var(--accent)] text-white shadow-sm shadow-blue-600/20'
                  : 'bg-[var(--bg-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {cls.replace('_', ' ')}
            </button>
          ))}
        </div>
      </Card>

      {listQuery.isLoading ? (
        <StatePanel kind="loading" title="Loading credentials..." />
      ) : listQuery.isError ? (
        <StatePanel
          kind="error"
          title="Failed to load credentials"
          message={listQuery.error.message}
        />
      ) : items.length === 0 ? (
        <StatePanel
          kind="empty"
          title="No credentials added yet"
          message="Add your certificates manually and upload their certificate images so they showcase on your portfolio."
          action={
            <Button variant="primary" size="sm" onClick={openCreateModal}>
              <PlusIcon className="h-3.5 w-3.5" />
              <span>Add First Credential</span>
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((cert) => (
            <article
              key={cert.id}
              className="admin-surface flex flex-col overflow-hidden rounded-2xl transition hover:border-[var(--border-strong)]"
            >
              <div className="relative aspect-[16/9] w-full overflow-hidden bg-[var(--bg-muted)]">
                {cert.imageUrl ? (
                  <img
                    src={cert.imageUrl}
                    alt={cert.title}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-[var(--text-muted)]">
                    <AwardIcon className="h-7 w-7 opacity-60" />
                    <span className="text-[11px]">No certificate image</span>
                  </div>
                )}
                <span className="absolute top-2.5 left-2.5 rounded-md bg-black/75 px-2 py-0.5 text-[10px] font-semibold text-white capitalize backdrop-blur-xs">
                  {cert.classification.replace('_', ' ')}
                </span>
                <span className="absolute top-2.5 right-2.5">
                  <Badge dot tone={cert.visible ? 'success' : 'neutral'}>
                    {cert.visible ? 'Visible' : 'Hidden'}
                  </Badge>
                </span>
              </div>

              <div className="flex flex-1 flex-col justify-between p-4">
                <div className="min-w-0 space-y-1">
                  <h3 className="truncate text-sm font-semibold text-[var(--text-primary)]">
                    {cert.title}
                  </h3>
                  <p className="truncate text-xs font-medium text-[var(--accent)]">{cert.issuer}</p>
                  <p className="line-clamp-2 pt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {cert.description || 'No description'}
                  </p>
                  {cert.credentialUrl ? (
                    <a
                      href={cert.credentialUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 pt-1 font-mono text-[11px] text-[var(--accent)] hover:underline"
                    >
                      <span>Verify credential</span>
                      <ExternalLinkIcon className="h-3 w-3" />
                    </a>
                  ) : null}
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
                  <div className="flex items-center gap-1.5">
                    <Button size="sm" variant="secondary" onClick={() => openEditModal(cert)}>
                      <EditIcon className="h-3.5 w-3.5" />
                      <span>Edit</span>
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={toggleMutation.isPending}
                      onClick={() => toggleMutation.mutate(cert)}
                    >
                      {cert.visible ? 'Hide' : 'Show'}
                    </Button>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-rose-500 hover:bg-rose-500/10 hover:text-rose-500"
                    disabled={deleteMutation.isPending}
                    onClick={() => deleteMutation.mutate(cert.id)}
                  >
                    <TrashIcon className="h-3.5 w-3.5" />
                    <span>Delete</span>
                  </Button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <FormSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={form.editingId ? 'Edit Certification' : 'Add Certification'}
        description="Upload or attach a certificate image from Cloudflare R2 to showcase it in your portfolio card grid."
        maxWidthClass="sm:max-w-xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Certificate Image Upload / Preview Block */}
          <div className="admin-muted space-y-3 rounded-xl p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                Certificate Image (16:9 Showcase Preview)
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => setPickerExpanded((p) => !p)}
                >
                  <ImageIcon className="h-3.5 w-3.5" />
                  <span>{pickerExpanded ? 'Close R2 Picker' : 'Choose from R2'}</span>
                </Button>
                {form.mediaAssetId ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="text-rose-500 hover:text-rose-500"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        mediaAssetId: null,
                        previewImageUrl: null,
                      }))
                    }
                  >
                    Remove
                  </Button>
                ) : null}
              </div>
            </div>

            {form.previewImageUrl ? (
              <div className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                <img
                  src={form.previewImageUrl}
                  alt="Certificate preview"
                  className="aspect-[16/9] w-full object-cover"
                />
              </div>
            ) : (
              <label
                className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-5 text-center transition ${
                  storageConfigured
                    ? 'hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]'
                    : 'opacity-70'
                }`}
              >
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/avif"
                  disabled={!storageConfigured || uploadingImage}
                  onChange={(e) => void handleCertificateImageUpload(e)}
                  className="sr-only"
                  aria-label="Upload certificate image"
                />
                <UploadIcon className="mb-1.5 h-5 w-5 text-[var(--accent)]" />
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  {uploadingImage
                    ? 'Uploading certificate image...'
                    : storageConfigured
                      ? 'Click to upload certificate image to R2'
                      : 'Configure R2 credentials on API to upload directly'}
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                  PNG, JPG, WebP, or AVIF (auto-optimized before upload)
                </p>
              </label>
            )}

            {pickerExpanded ? (
              mediaQuery.data?.items.length ? (
                <div className="grid grid-cols-2 gap-2.5 pt-2 sm:grid-cols-3">
                  {mediaQuery.data.items.map((asset) => {
                    const thumb =
                      asset.publicUrl ||
                      (mediaQuery.data?.publicBaseUrl
                        ? `${mediaQuery.data.publicBaseUrl.replace(/\/+$/, '')}/${asset.objectKey}`
                        : '');
                    return (
                      <button
                        key={asset.id}
                        type="button"
                        onClick={() => selectLibraryImage(asset, mediaQuery.data?.publicBaseUrl)}
                        className={`overflow-hidden rounded-lg border text-left transition ${
                          form.mediaAssetId === asset.id
                            ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]'
                            : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        {thumb ? (
                          <img
                            src={thumb}
                            alt={asset.altText || asset.displayFilename}
                            className="aspect-[16/10] w-full object-cover"
                          />
                        ) : null}
                        <p className="truncate p-1.5 text-[10px] font-medium">
                          {asset.displayFilename}
                        </p>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-[var(--text-muted)]">
                  No ready public images found in Media Library yet.
                </p>
              )
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                Title
              </label>
              <input
                required
                className="admin-input"
                placeholder="Credential title"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                Issuer
              </label>
              <input
                required
                className="admin-input"
                placeholder="Issuing organization"
                value={form.issuer}
                onChange={(e) => setForm({ ...form, issuer: e.target.value })}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                Classification
              </label>
              <select
                className="admin-input"
                value={form.classification}
                onChange={(e) =>
                  setForm({
                    ...form,
                    classification: e.target.value as CertificationRecord['classification'],
                  })
                }
              >
                <option value="certification">Professional Certification</option>
                <option value="course">Course Credential</option>
                <option value="learning_path">Learning Path</option>
                <option value="workshop">Workshop</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                Verification URL (optional)
              </label>
              <input
                type="url"
                className="admin-input font-mono"
                placeholder="https://..."
                value={form.credentialUrl}
                onChange={(e) => setForm({ ...form, credentialUrl: e.target.value })}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                Description
              </label>
              <textarea
                rows={3}
                className="admin-input"
                placeholder="Brief notes on covered skills or curriculum..."
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
            <Button type="button" variant="ghost" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={saveMutation.isPending || uploadingImage}
            >
              {saveMutation.isPending
                ? 'Saving...'
                : form.editingId
                  ? 'Save Changes'
                  : 'Add Record'}
            </Button>
          </div>
        </form>
      </FormSheet>
    </div>
  );
}
