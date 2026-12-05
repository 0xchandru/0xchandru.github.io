import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { adminApi, type CertificationRecord } from '../lib/apiClient.js';
import { Badge, Button, Card, FormSheet, StatePanel } from '../components/ui/Primitives.js';
import { AwardIcon, ExternalLinkIcon, PlusIcon, TrashIcon } from '../components/ui/Icons.js';
import { useToast } from '../components/ui/ToastProvider.js';

export function CertificationsPage() {
  const qc = useQueryClient();
  const { pushToast } = useToast();
  const [formOpen, setFormOpen] = useState(false);
  const [filter, setFilter] = useState<'all' | CertificationRecord['classification']>('all');
  const [title, setTitle] = useState('');
  const [issuer, setIssuer] = useState('');
  const [classification, setClassification] =
    useState<CertificationRecord['classification']>('certification');
  const [credentialUrl, setCredentialUrl] = useState('');
  const [description, setDescription] = useState('');

  const listQuery = useQuery({
    queryKey: ['admin', 'certifications'],
    queryFn: () => adminApi.listCertifications(),
  });

  const invalidate = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['admin', 'certifications'] }),
      qc.invalidateQueries({ queryKey: ['admin', 'overview'] }),
    ]);
  };

  const createMutation = useMutation({
    mutationFn: () =>
      adminApi.createCertification({
        title,
        issuer,
        classification,
        issueDate: null,
        expiryDate: null,
        credentialId: null,
        credentialUrl: credentialUrl || '',
        description,
        editorialState: 'published',
        visible: true,
        sortOrder: (listQuery.data?.items.length ?? 0) + 1,
      }),
    onSuccess: async () => {
      setTitle('');
      setIssuer('');
      setCredentialUrl('');
      setDescription('');
      setFormOpen(false);
      await invalidate();
      pushToast({ tone: 'success', title: 'Credential saved' });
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
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => adminApi.deleteCertification(id),
    onSuccess: async () => {
      await invalidate();
      pushToast({ tone: 'info', title: 'Record deleted' });
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    createMutation.mutate();
  };

  const items = (listQuery.data?.items ?? []).filter(
    (c) => filter === 'all' || c.classification === filter,
  );

  return (
    <div className="space-y-6">
      <Card
        title="Certifications & Learning Paths"
        description="Separate accredited certifications, courses, and learning paths honestly without inventing dates or credential IDs."
        actions={
          <Button variant="primary" size="sm" onClick={() => setFormOpen(true)}>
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
          title="No credentials match this filter"
          action={
            <Button variant="primary" size="sm" onClick={() => setFormOpen(true)}>
              <PlusIcon className="h-3.5 w-3.5" />
              <span>Add Credential</span>
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {items.map((cert) => (
            <Card
              key={cert.id}
              title={cert.title}
              description={`${cert.issuer} · ${cert.classification.replace('_', ' ')}`}
              actions={
                <>
                  <Badge dot tone={cert.visible ? 'success' : 'neutral'}>
                    {cert.visible ? 'Visible' : 'Hidden'}
                  </Badge>
                  <Button size="sm" variant="secondary" onClick={() => toggleMutation.mutate(cert)}>
                    {cert.visible ? 'Hide' : 'Show'}
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => deleteMutation.mutate(cert.id)}>
                    <TrashIcon className="h-3.5 w-3.5" />
                    <span>Delete</span>
                  </Button>
                </>
              }
            >
              <div className="flex items-start gap-3">
                <span className="admin-muted mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-amber-500">
                  <AwardIcon className="h-4 w-4" />
                </span>
                <div className="min-w-0 space-y-1.5">
                  <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                    {cert.description || 'No description'}
                  </p>
                  {cert.credentialUrl ? (
                    <a
                      href={cert.credentialUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--accent)] hover:underline"
                    >
                      <span>Verify credential</span>
                      <ExternalLinkIcon className="h-3 w-3" />
                    </a>
                  ) : null}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <FormSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title="Add Certification or Learning Path"
        description="Publishes a verified certification, course, or learning path record."
      >
        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Title
            </label>
            <input
              required
              className="admin-input"
              placeholder="Credential title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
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
              value={issuer}
              onChange={(e) => setIssuer(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Classification
            </label>
            <select
              className="admin-input"
              value={classification}
              onChange={(e) =>
                setClassification(e.target.value as CertificationRecord['classification'])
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
              value={credentialUrl}
              onChange={(e) => setCredentialUrl(e.target.value)}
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
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div className="sm:col-span-2 flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
            <Button type="button" variant="ghost" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={createMutation.isPending}>
              {createMutation.isPending ? 'Saving...' : 'Add Record'}
            </Button>
          </div>
        </form>
      </FormSheet>
    </div>
  );
}
