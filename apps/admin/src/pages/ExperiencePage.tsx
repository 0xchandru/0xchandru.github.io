import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { adminApi, type ExperienceRecord } from '../lib/apiClient.js';
import { Badge, Button, Card, StatePanel } from '../components/ui/Primitives.js';
import { useToast } from '../components/ui/ToastProvider.js';

export function ExperiencePage() {
  const qc = useQueryClient();
  const { pushToast } = useToast();
  const [role, setRole] = useState('');
  const [employer, setEmployer] = useState('');
  const [startDate, setStartDate] = useState('2026-01-01');
  const [endDate, setEndDate] = useState('');
  const [isCurrent, setIsCurrent] = useState(false);
  const [summary, setSummary] = useState('');

  const listQuery = useQuery({
    queryKey: ['admin', 'experiences'],
    queryFn: () => adminApi.listExperiences(),
  });

  const invalidate = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['admin', 'experiences'] }),
      qc.invalidateQueries({ queryKey: ['admin', 'overview'] }),
    ]);
  };

  const createMutation = useMutation({
    mutationFn: () =>
      adminApi.createExperience({
        role,
        employer,
        employmentType: '',
        location: '',
        startDate,
        endDate: isCurrent ? null : endDate || null,
        isCurrent,
        summary,
        highlights: [],
        externalUrl: '',
        editorialState: 'draft',
        visible: false,
        sortOrder: (listQuery.data?.items.length ?? 0) + 1,
      }),
    onSuccess: async () => {
      setRole('');
      setEmployer('');
      setEndDate('');
      setSummary('');
      await invalidate();
      pushToast({ tone: 'success', title: 'Experience saved as draft' });
    },
    onError: (err) => {
      pushToast({ tone: 'error', title: 'Validation error', detail: err.message });
    },
  });

  const togglePublishMutation = useMutation({
    mutationFn: (exp: ExperienceRecord) => {
      const nextVisible = !(exp.visible && exp.editorialState === 'published');
      return adminApi.updateExperience(exp.id, {
        version: exp.version,
        editorialState: nextVisible ? 'published' : 'draft',
        visible: nextVisible,
      });
    },
    onSuccess: async () => {
      await invalidate();
      pushToast({ tone: 'success', title: 'Experience visibility updated' });
    },
    onError: (err) => pushToast({ tone: 'error', title: 'Update failed', detail: err.message }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => adminApi.deleteExperience(id),
    onSuccess: async () => {
      await invalidate();
      pushToast({ tone: 'info', title: 'Experience record removed' });
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    createMutation.mutate();
  };

  return (
    <div className="space-y-6">
      <Card
        title="Add Verified Experience"
        description="Starts empty unless verified employment, internship, or fellowship records exist."
      >
        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium">Role Title</label>
            <input
              required
              className="admin-input"
              value={role}
              onChange={(e) => setRole(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Employer / Organization</label>
            <input
              required
              className="admin-input"
              value={employer}
              onChange={(e) => setEmployer(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Start Date</label>
            <input
              type="date"
              required
              className="admin-input"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">End Date</label>
            <input
              type="date"
              disabled={isCurrent}
              className="admin-input disabled:opacity-50"
              value={isCurrent ? '' : endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
            <label className="mt-2 flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={isCurrent}
                onChange={(e) => setIsCurrent(e.target.checked)}
              />
              Currently active role
            </label>
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium">Summary</label>
            <textarea
              rows={2}
              className="admin-input"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
            />
          </div>
          <div className="sm:col-span-2 flex justify-end">
            <Button type="submit" variant="primary" disabled={createMutation.isPending}>
              {createMutation.isPending ? 'Saving...' : 'Save Draft'}
            </Button>
          </div>
        </form>
      </Card>

      {listQuery.isLoading ? (
        <StatePanel kind="loading" title="Loading experience records..." />
      ) : listQuery.isError ? (
        <StatePanel
          kind="error"
          title="Failed to load experience"
          message={listQuery.error.message}
        />
      ) : listQuery.data?.items.length === 0 ? (
        <StatePanel
          kind="empty"
          title="No experience records yet"
          message="The public portfolio omits the experience section cleanly until a published verified record exists."
        />
      ) : (
        <div className="space-y-3">
          {listQuery.data?.items.map((exp) => (
            <Card
              key={exp.id}
              title={`${exp.role} — ${exp.employer}`}
              description={`${exp.startDate} to ${exp.isCurrent ? 'Present' : exp.endDate || 'N/A'}`}
              actions={
                <>
                  <Badge
                    tone={exp.visible && exp.editorialState === 'published' ? 'success' : 'warning'}
                  >
                    {exp.visible && exp.editorialState === 'published'
                      ? 'Published'
                      : 'Draft / Hidden'}
                  </Badge>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => togglePublishMutation.mutate(exp)}
                  >
                    {exp.visible && exp.editorialState === 'published' ? 'Hide' : 'Publish'}
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => deleteMutation.mutate(exp.id)}>
                    Delete
                  </Button>
                </>
              }
            >
              <p className="text-sm text-[var(--text-secondary)]">{exp.summary || 'No summary'}</p>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
