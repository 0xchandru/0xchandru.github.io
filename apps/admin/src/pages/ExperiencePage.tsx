import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { adminApi, type ExperienceRecord } from '../lib/apiClient.js';
import {
  Badge,
  Button,
  Card,
  FormSheet,
  StatePanel,
  ToggleSwitch,
} from '../components/ui/Primitives.js';
import { BriefcaseIcon, PlusIcon, TrashIcon } from '../components/ui/Icons.js';
import { useToast } from '../components/ui/ToastProvider.js';

export function ExperiencePage() {
  const qc = useQueryClient();
  const { pushToast } = useToast();
  const [formOpen, setFormOpen] = useState(false);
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
      setIsCurrent(false);
      setFormOpen(false);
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
    onError: (err) => pushToast({ tone: 'error', title: 'Delete failed', detail: err.message }),
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    createMutation.mutate();
  };

  return (
    <div className="space-y-6">
      <Card
        title="Verified Experience"
        description="Starts empty unless verified employment, internship, or fellowship records exist."
        actions={
          <Button variant="primary" size="sm" onClick={() => setFormOpen(true)}>
            <PlusIcon className="h-3.5 w-3.5" />
            <span>Add Experience</span>
          </Button>
        }
      >
        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
          <Badge tone="neutral">{listQuery.data?.items.length ?? 0} total record(s)</Badge>
          <span>
            Unpublished drafts remain hidden from the public timeline until explicitly published.
          </span>
        </div>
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
          action={
            <Button variant="primary" size="sm" onClick={() => setFormOpen(true)}>
              <PlusIcon className="h-3.5 w-3.5" />
              <span>Add Experience</span>
            </Button>
          }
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
                    dot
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
                    <TrashIcon className="h-3.5 w-3.5" />
                    <span>Delete</span>
                  </Button>
                </>
              }
            >
              <div className="flex items-start gap-3">
                <span className="admin-muted mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--accent)]">
                  <BriefcaseIcon className="h-4 w-4" />
                </span>
                <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                  {exp.summary || 'No summary'}
                </p>
              </div>
            </Card>
          ))}
        </div>
      )}

      <FormSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title="Add Verified Experience"
        description="Starts as a draft until reviewed and published to the public timeline."
      >
        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Role Title
            </label>
            <input
              required
              className="admin-input"
              placeholder="e.g. Full-Stack Engineering Intern"
              value={role}
              onChange={(e) => setRole(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Employer / Organization
            </label>
            <input
              required
              className="admin-input"
              placeholder="Organization name"
              value={employer}
              onChange={(e) => setEmployer(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Start Date
            </label>
            <input
              type="date"
              required
              className="admin-input"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              End Date
            </label>
            <input
              type="date"
              disabled={isCurrent}
              className="admin-input disabled:opacity-50"
              value={isCurrent ? '' : endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>
          <div className="sm:col-span-2 admin-muted rounded-xl p-3">
            <ToggleSwitch
              checked={isCurrent}
              onChange={setIsCurrent}
              label="Currently active role"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Summary
            </label>
            <textarea
              rows={3}
              className="admin-input"
              placeholder="Concise summary of verified scope and outcomes..."
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
            />
          </div>
          <div className="sm:col-span-2 flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
            <Button type="button" variant="ghost" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={createMutation.isPending}>
              {createMutation.isPending ? 'Saving...' : 'Save Draft'}
            </Button>
          </div>
        </form>
      </FormSheet>
    </div>
  );
}
