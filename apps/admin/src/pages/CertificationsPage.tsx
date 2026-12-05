import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { adminApi, type CertificationRecord } from '../lib/apiClient.js';
import { Badge, Button, Card, StatePanel } from '../components/ui/Primitives.js';
import { useToast } from '../components/ui/ToastProvider.js';

export function CertificationsPage() {
  const qc = useQueryClient();
  const { pushToast } = useToast();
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
        title="Add Certification or Learning Path"
        description="Separate accredited certifications, courses, and learning paths honestly without inventing dates or credential IDs."
      >
        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium">Title</label>
            <input
              required
              className="admin-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Issuer</label>
            <input
              required
              className="admin-input"
              value={issuer}
              onChange={(e) => setIssuer(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Classification</label>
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
            <label className="mb-1 block text-xs font-medium">Verification URL (optional)</label>
            <input
              type="url"
              className="admin-input font-mono"
              value={credentialUrl}
              onChange={(e) => setCredentialUrl(e.target.value)}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium">Description</label>
            <textarea
              rows={2}
              className="admin-input"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div className="sm:col-span-2 flex justify-end">
            <Button type="submit" variant="primary" disabled={createMutation.isPending}>
              {createMutation.isPending ? 'Saving...' : 'Add Record'}
            </Button>
          </div>
        </form>
      </Card>

      <div className="flex flex-wrap gap-2">
        {(['all', 'certification', 'course', 'learning_path', 'workshop'] as const).map((cls) => (
          <Button
            key={cls}
            size="sm"
            variant={filter === cls ? 'primary' : 'secondary'}
            onClick={() => setFilter(cls)}
          >
            {cls.replace('_', ' ')}
          </Button>
        ))}
      </div>

      {listQuery.isLoading ? (
        <StatePanel kind="loading" title="Loading credentials..." />
      ) : listQuery.isError ? (
        <StatePanel
          kind="error"
          title="Failed to load credentials"
          message={listQuery.error.message}
        />
      ) : items.length === 0 ? (
        <StatePanel kind="empty" title="No credentials match this filter" />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {items.map((cert) => (
            <Card
              key={cert.id}
              title={cert.title}
              description={`${cert.issuer} · ${cert.classification}`}
              actions={
                <>
                  <Badge tone={cert.visible ? 'success' : 'neutral'}>
                    {cert.visible ? 'Visible' : 'Hidden'}
                  </Badge>
                  <Button size="sm" variant="secondary" onClick={() => toggleMutation.mutate(cert)}>
                    {cert.visible ? 'Hide' : 'Show'}
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => deleteMutation.mutate(cert.id)}>
                    Delete
                  </Button>
                </>
              }
            >
              <p className="text-xs text-[var(--text-secondary)]">
                {cert.description || 'No description'}
              </p>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
