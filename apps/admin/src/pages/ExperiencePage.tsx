import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState, type FormEvent } from 'react';
import { adminApi, type ExperienceRecord } from '../lib/apiClient.js';
import { usePointerReorder } from '../lib/usePointerReorder.js';
import {
  Badge,
  Button,
  CompactToolbar,
  FilterDrawer,
  FloatingAddButton,
  FormSheet,
  StatePanel,
  ToggleSwitch,
} from '../components/ui/Primitives.js';
import { SkeletonBlock } from '../components/ui/Skeletons.js';
import {
  BriefcaseIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  EditIcon,
  GripVerticalIcon,
  PlusIcon,
  TrashIcon,
} from '../components/ui/Icons.js';
import { useToast } from '../components/ui/ToastProvider.js';

interface ExperienceFormState {
  editingId: string | null;
  version: number | null;
  role: string;
  employer: string;
  employmentType: string;
  location: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  summary: string;
  externalUrl: string;
}

const EMPTY_EXP_FORM: ExperienceFormState = {
  editingId: null,
  version: null,
  role: '',
  employer: '',
  employmentType: '',
  location: '',
  startDate: '2026-01-01',
  endDate: '',
  isCurrent: false,
  summary: '',
  externalUrl: '',
};

export function ExperiencePage() {
  const qc = useQueryClient();
  const { pushToast } = useToast();

  const [search, setSearch] = useState('');
  const [visibilityFilter, setVisibilityFilter] = useState<'all' | 'published' | 'draft'>('all');
  const [currentOnly, setCurrentOnly] = useState(false);
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<ExperienceFormState>(EMPTY_EXP_FORM);
  const [initialSnapshot, setInitialSnapshot] = useState<string>(JSON.stringify(EMPTY_EXP_FORM));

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

  const openCreateModal = () => {
    setForm(EMPTY_EXP_FORM);
    setInitialSnapshot(JSON.stringify(EMPTY_EXP_FORM));
    setFormOpen(true);
  };

  const openEditModal = (exp: ExperienceRecord) => {
    const next: ExperienceFormState = {
      editingId: exp.id,
      version: exp.version,
      role: exp.role,
      employer: exp.employer,
      employmentType: exp.employmentType || '',
      location: exp.location || '',
      startDate: exp.startDate,
      endDate: exp.endDate || '',
      isCurrent: exp.isCurrent,
      summary: exp.summary || '',
      externalUrl: exp.externalUrl || '',
    };
    setForm(next);
    setInitialSnapshot(JSON.stringify(next));
    setFormOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: () => {
      if (form.editingId && form.version !== null) {
        return adminApi.updateExperience(form.editingId, {
          version: form.version,
          role: form.role.trim(),
          employer: form.employer.trim(),
          employmentType: form.employmentType.trim(),
          location: form.location.trim(),
          startDate: form.startDate,
          endDate: form.isCurrent ? null : form.endDate || null,
          isCurrent: form.isCurrent,
          summary: form.summary.trim(),
          externalUrl: form.externalUrl.trim(),
        });
      }
      return adminApi.createExperience({
        role: form.role.trim(),
        employer: form.employer.trim(),
        employmentType: form.employmentType.trim(),
        location: form.location.trim(),
        startDate: form.startDate,
        endDate: form.isCurrent ? null : form.endDate || null,
        isCurrent: form.isCurrent,
        summary: form.summary.trim(),
        highlights: [],
        externalUrl: form.externalUrl.trim(),
        editorialState: 'draft',
        visible: false,
        sortOrder: (listQuery.data?.items.length ?? 0) + 1,
      });
    },
    onSuccess: async () => {
      setForm(EMPTY_EXP_FORM);
      setInitialSnapshot(JSON.stringify(EMPTY_EXP_FORM));
      setFormOpen(false);
      await invalidate();
      pushToast({
        tone: 'success',
        title: form.editingId ? 'Experience record updated' : 'Experience saved as draft',
      });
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

  const reorderMutation = useMutation({
    mutationFn: (items: Array<{ id: string; sortOrder: number }>) =>
      adminApi.reorderExperiences(items),
    onError: async (err) => {
      await invalidate();
      pushToast({
        tone: 'error',
        title: 'Failed to save order — reverted',
        detail: err.message,
      });
    },
  });

  const commitExperienceReorder = (nextItems: ExperienceRecord[]) => {
    const normalized = nextItems.map((item, i) => ({ ...item, sortOrder: i + 1 }));
    qc.setQueryData<{ items: ExperienceRecord[] }>(['admin', 'experiences'], { items: normalized });
    pushToast({ tone: 'success', title: 'Experience display order updated' });
    reorderMutation.mutate(normalized.map((item) => ({ id: item.id, sortOrder: item.sortOrder })));
  };

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (listQuery.data?.items ?? []).filter((exp) => {
      const isPub = exp.visible && exp.editorialState === 'published';
      if (visibilityFilter === 'published' && !isPub) return false;
      if (visibilityFilter === 'draft' && isPub) return false;
      if (currentOnly && !exp.isCurrent) return false;
      if (!q) return true;
      return (
        exp.role.toLowerCase().includes(q) ||
        exp.employer.toLowerCase().includes(q) ||
        exp.summary.toLowerCase().includes(q)
      );
    });
  }, [listQuery.data?.items, search, visibilityFilter, currentOnly]);

  const hasActiveFilters = visibilityFilter !== 'all' || currentOnly;
  const canReorder = !hasActiveFilters && !search.trim();

  const {
    containerRef,
    dragVisual,
    renderedItems,
    moveByDelta: moveExperience,
    getItemStyle,
    handleGripPointerDown,
    handleGripPointerMove,
    finishGripDrag,
    handleGripKeyDown,
  } = usePointerReorder({
    items: filteredItems,
    mode: 'vertical',
    disabled: !canReorder || reorderMutation.isPending,
    onCommit: commitExperienceReorder,
  });

  if (listQuery.isError) {
    return (
      <StatePanel
        kind="error"
        title="Failed to load experience"
        message={listQuery.error.message}
        action={
          <Button size="sm" variant="secondary" onClick={() => void listQuery.refetch()}>
            Retry
          </Button>
        }
      />
    );
  }

  const isFormDirty = formOpen && JSON.stringify(form) !== initialSnapshot;

  return (
    <div className="space-y-4">
      <CompactToolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search role or organization..."
        searchAriaLabel="Search experience"
        hasActiveFilters={hasActiveFilters}
        onOpenFilters={() => setFilterDrawerOpen((v) => !v)}
        filterAriaLabel="Filter experience records"
        primaryAction={
          <Button variant="primary" size="md" onClick={openCreateModal}>
            <PlusIcon className="h-4 w-4" />
            <span>Add Experience</span>
          </Button>
        }
      />

      <FilterDrawer
        open={filterDrawerOpen}
        onClose={() => setFilterDrawerOpen(false)}
        title="Filter Experience"
        onReset={() => {
          setVisibilityFilter('all');
          setCurrentOnly(false);
        }}
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:items-end">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Visibility Status
            </label>
            <select
              className="admin-input"
              value={visibilityFilter}
              onChange={(e) => setVisibilityFilter(e.target.value as typeof visibilityFilter)}
            >
              <option value="all">All records</option>
              <option value="published">Published only</option>
              <option value="draft">Draft / hidden only</option>
            </select>
          </div>
          <div className="admin-muted rounded-xl p-3">
            <ToggleSwitch
              checked={currentOnly}
              onChange={setCurrentOnly}
              label="Currently active roles only"
            />
          </div>
        </div>
      </FilterDrawer>

      {listQuery.isLoading ? (
        <div className="space-y-3" role="status" aria-label="Loading experience records">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className="admin-surface space-y-3 rounded-2xl p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1.5">
                  <SkeletonBlock className="h-4 w-48" />
                  <SkeletonBlock className="h-3 w-36" />
                </div>
                <SkeletonBlock className="h-8 w-36 rounded-lg" />
              </div>
              <SkeletonBlock className="h-3.5 w-full" />
            </div>
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <StatePanel
          kind="empty"
          title={
            hasActiveFilters || search
              ? 'No matching experience records'
              : 'No experience records yet'
          }
          message="The public portfolio omits the experience section cleanly until a published verified record exists."
          action={
            <Button variant="primary" size="sm" onClick={openCreateModal}>
              <PlusIcon className="h-3.5 w-3.5" />
              <span>Add Experience</span>
            </Button>
          }
        />
      ) : (
        <div
          ref={containerRef}
          className={`admin-stage space-y-3 ${dragVisual ? 'select-none' : ''}`}
        >
          {renderedItems.map((exp, expIdx) => {
            const isPub = exp.visible && exp.editorialState === 'published';
            const isDragged = dragVisual?.id === exp.id;
            return (
              <article
                key={exp.id}
                data-reorder-item={exp.id}
                style={getItemStyle(exp, expIdx)}
                className={`admin-surface rounded-2xl p-4 sm:p-5 ${
                  isDragged
                    ? 'border-[var(--accent)] ring-2 ring-[var(--accent-soft)] shadow-[0_18px_40px_-14px_rgba(15,23,42,0.35)]'
                    : dragVisual
                      ? 'pointer-events-none opacity-95'
                      : 'transition-colors hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-2.5 sm:gap-3">
                    {canReorder ? (
                      <button
                        type="button"
                        aria-label={`Drag to reorder ${exp.role}`}
                        title="Hold and drag to reorder"
                        onPointerDown={(e) => handleGripPointerDown(e, exp.id, expIdx)}
                        onPointerMove={handleGripPointerMove}
                        onPointerUp={(e) => finishGripDrag(e, false)}
                        onPointerCancel={(e) => finishGripDrag(e, true)}
                        onKeyDown={(e) => handleGripKeyDown(e, exp.id)}
                        className={`mt-0.5 inline-flex h-9 w-8 shrink-0 touch-none items-center justify-center rounded-xl transition cursor-grab active:cursor-grabbing ${
                          isDragged
                            ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                            : 'text-[var(--text-muted)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <GripVerticalIcon className="h-4 w-4" />
                      </button>
                    ) : null}
                    <span className="admin-muted mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[var(--accent)]">
                      <BriefcaseIcon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-[var(--text-primary)] sm:text-base">
                        {exp.role} — {exp.employer}
                      </h3>
                      <p className="mt-0.5 font-mono text-xs text-[var(--text-muted)]">
                        {exp.startDate} → {exp.isCurrent ? 'Present' : exp.endDate || 'N/A'}
                        {exp.location ? ` · ${exp.location}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {canReorder ? (
                      <div className="hidden items-center gap-1 sm:flex">
                        <button
                          type="button"
                          onClick={() => moveExperience(exp.id, -1)}
                          disabled={expIdx === 0 || reorderMutation.isPending}
                          aria-label={`Move ${exp.role} up`}
                          title="Move up"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-muted)] text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-35"
                        >
                          <ChevronUpIcon className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveExperience(exp.id, 1)}
                          disabled={
                            expIdx === renderedItems.length - 1 || reorderMutation.isPending
                          }
                          aria-label={`Move ${exp.role} down`}
                          title="Move down"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-muted)] text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-35"
                        >
                          <ChevronDownIcon className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : null}
                    <Badge dot tone={isPub ? 'success' : 'warning'}>
                      {isPub ? 'Published' : 'Draft / Hidden'}
                    </Badge>
                    <Button size="sm" variant="secondary" onClick={() => openEditModal(exp)}>
                      <EditIcon className="h-3.5 w-3.5" />
                      <span>Edit</span>
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={togglePublishMutation.isPending}
                      onClick={() => togglePublishMutation.mutate(exp)}
                    >
                      {isPub ? 'Hide' : 'Publish'}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-rose-500 hover:bg-rose-500/10 hover:text-rose-500"
                      disabled={deleteMutation.isPending}
                      onClick={() => deleteMutation.mutate(exp.id)}
                    >
                      <TrashIcon className="h-3.5 w-3.5" />
                      <span>Delete</span>
                    </Button>
                  </div>
                </div>
                {exp.summary ? (
                  <p className="mt-3 text-xs leading-relaxed text-[var(--text-secondary)] sm:text-sm">
                    {exp.summary}
                  </p>
                ) : null}
              </article>
            );
          })}
        </div>
      )}

      <FormSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        isDirty={isFormDirty}
        title={form.editingId ? 'Edit Experience' : 'Add Verified Experience'}
        description="Starts as a draft until reviewed and published to the public timeline."
      >
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            saveMutation.mutate();
          }}
          className="grid grid-cols-1 gap-4 sm:grid-cols-2"
        >
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Role Title *
            </label>
            <input
              required
              className="admin-input"
              placeholder="e.g. Full-Stack Engineering Intern"
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Employer / Organization *
            </label>
            <input
              required
              className="admin-input"
              placeholder="Organization name"
              value={form.employer}
              onChange={(e) => setForm({ ...form, employer: e.target.value })}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Employment Type
            </label>
            <input
              className="admin-input"
              placeholder="e.g. Full-time, Internship"
              value={form.employmentType}
              onChange={(e) => setForm({ ...form, employmentType: e.target.value })}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Location
            </label>
            <input
              className="admin-input"
              placeholder="e.g. Remote / Chennai"
              value={form.location}
              onChange={(e) => setForm({ ...form, location: e.target.value })}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Start Date *
            </label>
            <input
              type="date"
              required
              className="admin-input"
              value={form.startDate}
              onChange={(e) => setForm({ ...form, startDate: e.target.value })}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              End Date
            </label>
            <input
              type="date"
              disabled={form.isCurrent}
              className="admin-input disabled:opacity-50"
              value={form.isCurrent ? '' : form.endDate}
              onChange={(e) => setForm({ ...form, endDate: e.target.value })}
            />
          </div>
          <div className="sm:col-span-2 admin-muted rounded-xl p-3">
            <ToggleSwitch
              checked={form.isCurrent}
              onChange={(isCurrent) => setForm({ ...form, isCurrent })}
              label="Currently active role"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Organization URL (optional)
            </label>
            <input
              type="url"
              className="admin-input font-mono"
              placeholder="https://..."
              value={form.externalUrl}
              onChange={(e) => setForm({ ...form, externalUrl: e.target.value })}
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
              value={form.summary}
              onChange={(e) => setForm({ ...form, summary: e.target.value })}
            />
          </div>
          <div className="sm:col-span-2 flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
            <Button type="button" variant="ghost" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={saveMutation.isPending}>
              {saveMutation.isPending
                ? 'Saving...'
                : form.editingId
                  ? 'Save Changes'
                  : 'Save Draft'}
            </Button>
          </div>
        </form>
      </FormSheet>

      <FloatingAddButton onClick={openCreateModal} label="Add Experience" />
    </div>
  );
}
