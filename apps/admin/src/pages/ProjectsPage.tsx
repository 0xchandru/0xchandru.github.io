import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { adminApi, ApiClientError, type AdminProjectRecord } from '../lib/apiClient.js';
import {
  Badge,
  Button,
  Card,
  FormSheet,
  SafeMarkdownPreview,
  StatePanel,
  ToggleSwitch,
} from '../components/ui/Primitives.js';
import {
  ChevronDownIcon,
  ChevronUpIcon,
  ImageIcon,
  PlusIcon,
  SearchIcon,
  TrashIcon,
} from '../components/ui/Icons.js';
import { useToast } from '../components/ui/ToastProvider.js';

export function ProjectsPage() {
  const qc = useQueryClient();
  const { pushToast } = useToast();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileEditorOpen, setMobileEditorOpen] = useState(false);
  const [mediaPickerOpen, setMediaPickerOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [previewMode, setPreviewMode] = useState(false);

  const listQuery = useQuery({
    queryKey: ['admin', 'projects'],
    queryFn: () => adminApi.listProjects(),
  });

  const detailQuery = useQuery({
    queryKey: ['admin', 'projects', 'detail', selectedId],
    queryFn: () => adminApi.getProject(selectedId!),
    enabled: Boolean(selectedId),
  });

  const revisionsQuery = useQuery({
    queryKey: ['admin', 'projects', 'revisions', selectedId],
    queryFn: () => adminApi.listProjectRevisions(selectedId!),
    enabled: Boolean(selectedId),
  });

  const projectMediaQuery = useQuery({
    queryKey: ['admin', 'projects', 'media', selectedId],
    queryFn: () => adminApi.listProjectMedia(selectedId!),
    enabled: Boolean(selectedId),
  });

  const readyPublicImagesQuery = useQuery({
    queryKey: ['admin', 'media', 'public', 'image'],
    queryFn: () => adminApi.listMedia({ bucketScope: 'public', kind: 'image', status: 'ready' }),
    enabled: Boolean(selectedId),
  });

  const attachCoverMutation = useMutation({
    mutationFn: ({
      projectId,
      mediaAssetId,
      altText,
    }: {
      projectId: string;
      mediaAssetId: string;
      altText: string;
    }) =>
      adminApi.attachProjectMedia(projectId, {
        mediaAssetId,
        role: 'cover',
        caption: '',
        altText,
        sortOrder: 0,
      }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['admin', 'projects', 'media', selectedId] });
      setMediaPickerOpen(false);
      pushToast({ tone: 'success', title: 'Cover media attached' });
    },
    onError: (err) => pushToast({ tone: 'error', title: 'Attach failed', detail: err.message }),
  });

  const detachCoverMutation = useMutation({
    mutationFn: ({ projectId, mediaAssetId }: { projectId: string; mediaAssetId: string }) =>
      adminApi.detachProjectMedia(projectId, mediaAssetId, 'cover'),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['admin', 'projects', 'media', selectedId] });
      pushToast({ tone: 'info', title: 'Cover media detached' });
    },
  });

  const [projectDraft, setProjectDraft] = useState<{
    id: string;
    version: number;
    form: AdminProjectRecord;
  } | null>(null);

  const serverProject = detailQuery.data?.project ?? null;
  const draftForm =
    serverProject &&
    projectDraft &&
    projectDraft.id === serverProject.id &&
    projectDraft.version === serverProject.version
      ? projectDraft.form
      : serverProject;

  const setDraftForm = (next: AdminProjectRecord) => {
    setProjectDraft({
      id: next.id,
      version: next.version,
      form: next,
    });
  };

  const invalidate = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['admin', 'projects'] }),
      qc.invalidateQueries({ queryKey: ['admin', 'overview'] }),
    ]);
  };

  const createMutation = useMutation({
    mutationFn: () => {
      const suffix = Math.floor(Date.now() / 1000).toString(36);
      return adminApi.createProject({
        slug: `new-project-${suffix}`,
        title: 'Untitled Engineering Project',
        subtitle: '',
        category: 'Full-Stack Web',
        status: 'completed',
        editorialState: 'draft',
        summary: 'Draft project summary awaiting owner verification.',
        problemMd: '',
        solutionMd: '',
        architectureMd: '',
        implementationMd: '',
        securityMd: '',
        caseStudyMd: '',
        highlights: [],
        techStack: ['TypeScript'],
        integrations: [],
        githubUrl: '',
        liveUrl: '',
        ctaPrimaryLabel: 'View Live',
        ctaSecondaryLabel: 'GitHub',
        featured: false,
        sortOrder: (listQuery.data?.items.length ?? 0) + 1,
      });
    },
    onSuccess: async (res) => {
      await invalidate();
      setSelectedId(res.project.id);
      setMobileEditorOpen(true);
      pushToast({ tone: 'success', title: 'Draft project created' });
    },
    onError: (err) => {
      pushToast({ tone: 'error', title: 'Create failed', detail: err.message });
    },
  });

  const saveMutation = useMutation({
    mutationFn: (form: AdminProjectRecord) =>
      adminApi.updateProject(form.id, {
        version: form.version,
        slug: form.slug,
        title: form.title,
        subtitle: form.subtitle,
        category: form.category,
        status: form.status,
        editorialState: form.editorialState,
        summary: form.summary,
        problemMd: form.problemMd ?? '',
        solutionMd: form.solutionMd ?? '',
        architectureMd: form.architectureMd ?? '',
        implementationMd: form.implementationMd ?? '',
        securityMd: form.securityMd ?? '',
        caseStudyMd: form.caseStudyMd ?? '',
        highlights: form.highlights ?? [],
        techStack: form.techStack ?? [],
        integrations: form.integrations ?? [],
        githubUrl: form.githubUrl ?? '',
        liveUrl: form.liveUrl ?? '',
        seoTitle: form.seoTitle ?? null,
        seoDescription: form.seoDescription ?? null,
        featured: form.featured,
        sortOrder: form.sortOrder,
      }),
    onSuccess: async (res) => {
      setDraftForm(res.project);
      await invalidate();
      pushToast({
        tone: 'success',
        title: 'Project saved',
        detail: `Version ${res.project.version}`,
      });
    },
    onError: (err) => {
      const msg =
        err instanceof ApiClientError && err.status === 409
          ? 'Version conflict detected. Reloading latest server state recommended.'
          : err.message;
      pushToast({ tone: 'error', title: 'Save failed', detail: msg });
    },
  });

  const publishMutation = useMutation({
    mutationFn: (id: string) => adminApi.publishProject(id),
    onSuccess: async (res) => {
      await invalidate();
      await detailQuery.refetch();
      await revisionsQuery.refetch();
      pushToast({
        tone: 'success',
        title: 'Publish requested & revision recorded',
        detail: `Revision v${res.newVersion} enqueued for public revalidation.`,
      });
    },
    onError: (err) => {
      pushToast({ tone: 'error', title: 'Publish failed', detail: err.message });
    },
  });

  const duplicateMutation = useMutation({
    mutationFn: (id: string) => adminApi.duplicateProject(id),
    onSuccess: async (res) => {
      await invalidate();
      setSelectedId(res.project.id);
      pushToast({ tone: 'success', title: 'Draft duplicated' });
    },
  });

  const reorderMutation = useMutation({
    mutationFn: (items: Array<{ id: string; sortOrder: number }>) =>
      adminApi.reorderProjects(items),
    onSuccess: async () => {
      await invalidate();
      pushToast({ tone: 'success', title: 'Project order updated' });
    },
  });

  if (listQuery.isLoading) {
    return <StatePanel kind="loading" title="Loading projects..." />;
  }

  if (listQuery.isError) {
    return (
      <StatePanel kind="error" title="Failed to load projects" message={listQuery.error.message} />
    );
  }

  const projects = (listQuery.data?.items ?? []).filter(
    (p) =>
      p.title.toLowerCase().includes(search.toLowerCase()) ||
      p.slug.toLowerCase().includes(search.toLowerCase()),
  );

  const moveProject = (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= projects.length) return;
    const copy = [...projects];
    const [moved] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, moved!);
    reorderMutation.mutate(copy.map((item, idx) => ({ id: item.id, sortOrder: idx })));
  };

  const renderEditorForm = (form: AdminProjectRecord) => (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center rounded-xl bg-[var(--bg-muted)] p-1 text-xs">
          <button
            type="button"
            onClick={() => setPreviewMode(false)}
            className={`rounded-lg px-2.5 py-1 font-medium transition ${
              !previewMode
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            Edit Fields
          </button>
          <button
            type="button"
            onClick={() => setPreviewMode(true)}
            className={`rounded-lg px-2.5 py-1 font-medium transition ${
              previewMode
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            Preview Markdown
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={duplicateMutation.isPending}
            onClick={() => duplicateMutation.mutate(form.id)}
          >
            Duplicate
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={saveMutation.isPending}
            onClick={() => saveMutation.mutate(form)}
          >
            {saveMutation.isPending ? 'Saving...' : 'Save Draft'}
          </Button>
          <Button
            size="sm"
            variant="primary"
            disabled={publishMutation.isPending}
            onClick={() => publishMutation.mutate(form.id)}
          >
            {publishMutation.isPending ? 'Publishing...' : 'Publish'}
          </Button>
        </div>
      </div>

      {previewMode ? (
        <div className="admin-muted space-y-4 rounded-xl p-5">
          <h3 className="text-lg font-semibold text-[var(--text-primary)]">{form.title}</h3>
          <p className="text-sm text-[var(--text-secondary)]">{form.summary}</p>
          <SafeMarkdownPreview
            markdown={[
              form.problemMd && `## Problem\n${form.problemMd}`,
              form.solutionMd && `## Solution\n${form.solutionMd}`,
              form.architectureMd && `## Architecture\n${form.architectureMd}`,
              form.securityMd && `## Security\n${form.securityMd}`,
              form.caseStudyMd,
            ]
              .filter(Boolean)
              .join('\n\n')}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Title
            </label>
            <input
              className="admin-input"
              value={form.title}
              onChange={(e) => setDraftForm({ ...form, title: e.target.value })}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Slug
            </label>
            <input
              className="admin-input font-mono"
              value={form.slug}
              onChange={(e) => setDraftForm({ ...form, slug: e.target.value })}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Category
            </label>
            <input
              className="admin-input"
              value={form.category}
              onChange={(e) => setDraftForm({ ...form, category: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                Project Status
              </label>
              <select
                className="admin-input"
                value={form.status}
                onChange={(e) =>
                  setDraftForm({
                    ...form,
                    status: e.target.value as AdminProjectRecord['status'],
                  })
                }
              >
                <option value="completed">completed</option>
                <option value="ongoing">ongoing</option>
                <option value="lab">lab</option>
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                Editorial
              </label>
              <select
                className="admin-input"
                value={form.editorialState}
                onChange={(e) =>
                  setDraftForm({
                    ...form,
                    editorialState: e.target.value as AdminProjectRecord['editorialState'],
                  })
                }
              >
                <option value="draft">draft</option>
                <option value="review">review</option>
                <option value="published">published</option>
                <option value="archived">archived</option>
              </select>
            </div>
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Summary
            </label>
            <textarea
              rows={2}
              className="admin-input"
              value={form.summary}
              onChange={(e) => setDraftForm({ ...form, summary: e.target.value })}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              GitHub URL
            </label>
            <input
              className="admin-input font-mono"
              value={form.githubUrl ?? ''}
              onChange={(e) => setDraftForm({ ...form, githubUrl: e.target.value })}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Live URL
            </label>
            <input
              className="admin-input font-mono"
              value={form.liveUrl ?? ''}
              onChange={(e) => setDraftForm({ ...form, liveUrl: e.target.value })}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Tech Stack (comma separated)
            </label>
            <input
              className="admin-input"
              value={form.techStack.join(', ')}
              onChange={(e) =>
                setDraftForm({
                  ...form,
                  techStack: e.target.value
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
            />
          </div>

          <div className="flex items-end pb-1">
            <ToggleSwitch
              id="project-featured-chk"
              checked={form.featured}
              onChange={(featured) => setDraftForm({ ...form, featured })}
              label="Feature in Showcase"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Case Study Markdown
            </label>
            <textarea
              rows={5}
              className="admin-input font-mono text-xs"
              value={form.caseStudyMd ?? ''}
              onChange={(e) => setDraftForm({ ...form, caseStudyMd: e.target.value })}
            />
          </div>
        </div>
      )}

      {/* Cover media block */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Project Cover Media (Cloudflare R2)
            </h3>
            <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
              Only verified public assets marked ready can be attached.
            </p>
          </div>
          <Button size="sm" variant="secondary" onClick={() => setMediaPickerOpen(true)}>
            <ImageIcon className="h-3.5 w-3.5" />
            <span>Select R2 Media</span>
          </Button>
        </div>

        {projectMediaQuery.data?.items.length ? (
          <ul className="mt-3 space-y-2 text-xs">
            {projectMediaQuery.data.items.map((pm) => (
              <li
                key={pm.id}
                className="admin-surface flex items-center justify-between gap-2 rounded-lg p-2.5"
              >
                <div className="min-w-0">
                  <span className="font-mono font-semibold uppercase text-[var(--accent)]">
                    {pm.role}
                  </span>{' '}
                  · <span className="truncate font-medium">{pm.displayFilename}</span>
                </div>
                <Button
                  size="sm"
                  variant="danger"
                  disabled={detachCoverMutation.isPending}
                  onClick={() =>
                    detachCoverMutation.mutate({
                      projectId: form.id,
                      mediaAssetId: pm.mediaAssetId,
                    })
                  }
                >
                  <TrashIcon className="h-3.5 w-3.5" />
                  <span>Detach</span>
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-xs text-[var(--text-muted)]">No media attached yet.</p>
        )}
      </div>

      {/* Revisions block */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          Revision History
        </h3>
        {revisionsQuery.isLoading ? (
          <p className="mt-2 text-xs text-[var(--text-muted)]">Loading revisions...</p>
        ) : revisionsQuery.data?.items.length ? (
          <ul className="mt-3 space-y-2 text-xs">
            {revisionsQuery.data.items.map((rev) => (
              <li
                key={rev.id}
                className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2 last:border-b-0 last:pb-0"
              >
                <div>
                  <span className="font-mono font-semibold">v{rev.version}</span>{' '}
                  <span className="text-[var(--text-secondary)]">
                    {rev.changeSummary || rev.editorialState}
                  </span>
                </div>
                <span className="font-mono text-[var(--text-muted)]">
                  {new Date(rev.createdAt).toLocaleString()}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-xs text-[var(--text-muted)]">
            No published revisions recorded yet.
          </p>
        )}
      </div>
    </div>
  );

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      <div className="xl:col-span-5">
        <Card
          title="Projects & Case Studies"
          description="Sample seeded projects remain drafts until reviewed and published."
          actions={
            <Button
              variant="primary"
              size="sm"
              disabled={createMutation.isPending}
              onClick={() => createMutation.mutate()}
            >
              <PlusIcon className="h-3.5 w-3.5" />
              <span>New Draft</span>
            </Button>
          }
        >
          <div className="relative mb-4">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by title or slug..."
              className="admin-input pl-9"
              aria-label="Filter projects"
            />
          </div>

          {projects.length === 0 ? (
            <StatePanel kind="empty" title="No matching projects" />
          ) : (
            <ul className="space-y-2">
              {projects.map((project, idx) => {
                const active = project.id === selectedId;
                return (
                  <li
                    key={project.id}
                    className={`rounded-xl border p-3.5 transition ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedId(project.id);
                          setMobileEditorOpen(true);
                        }}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                          {project.title}
                        </p>
                        <p className="mt-0.5 truncate font-mono text-xs text-[var(--text-muted)]">
                          /{project.slug} · v{project.version}
                        </p>
                      </button>

                      <Badge
                        dot
                        tone={
                          project.editorialState === 'published'
                            ? 'success'
                            : project.editorialState === 'review'
                              ? 'info'
                              : 'warning'
                        }
                      >
                        {project.editorialState}
                      </Badge>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between text-xs text-[var(--text-muted)]">
                      <span className="capitalize">{project.status}</span>
                      <div className="flex items-center gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={idx === 0 || reorderMutation.isPending}
                          onClick={() => moveProject(idx, -1)}
                          aria-label={`Move ${project.title} up`}
                        >
                          <ChevronUpIcon className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={idx === projects.length - 1 || reorderMutation.isPending}
                          onClick={() => moveProject(idx, 1)}
                          aria-label={`Move ${project.title} down`}
                        >
                          <ChevronDownIcon className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      {/* Desktop project editor pane */}
      <div className="hidden xl:col-span-7 xl:block">
        {!selectedId || !draftForm ? (
          <StatePanel
            kind="empty"
            title="Select a project to edit"
            message="Choose a project from the list to inspect Markdown fields, publish state, cover media, or revision history."
          />
        ) : (
          <Card
            title={`Editing: ${draftForm.title}`}
            description={`Optimistic version ${draftForm.version} · Changing a published slug automatically creates a redirect record.`}
          >
            {renderEditorForm(draftForm)}
          </Card>
        )}
      </div>

      {/* Mobile bottom-to-top project editor drawer */}
      <div className="xl:hidden">
        <FormSheet
          open={Boolean(selectedId && draftForm && mobileEditorOpen)}
          onClose={() => setMobileEditorOpen(false)}
          title={draftForm ? `Edit: ${draftForm.title}` : 'Edit Project'}
          description={draftForm ? `Version ${draftForm.version} · /${draftForm.slug}` : undefined}
          maxWidthClass="sm:max-w-2xl"
        >
          {draftForm ? renderEditorForm(draftForm) : null}
        </FormSheet>
      </div>

      {/* Responsive Cover Media Picker Modal / Bottom Sheet (matching reference image 8) */}
      <FormSheet
        open={Boolean(draftForm && mediaPickerOpen)}
        onClose={() => setMediaPickerOpen(false)}
        title="Select or Attach Media (Cloudflare R2)"
        description="Ready public image assets from Media Library."
        maxWidthClass="sm:max-w-2xl"
      >
        {readyPublicImagesQuery.isLoading ? (
          <StatePanel kind="loading" title="Loading public R2 images..." />
        ) : readyPublicImagesQuery.data?.items.length && draftForm ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {readyPublicImagesQuery.data.items.map((asset) => {
              const publicBase =
                readyPublicImagesQuery.data?.publicBaseUrl?.replace(/\/+$/, '') ?? '';
              const thumbUrl = publicBase ? `${publicBase}/${asset.objectKey}` : '';
              return (
                <button
                  key={asset.id}
                  type="button"
                  disabled={attachCoverMutation.isPending}
                  onClick={() =>
                    attachCoverMutation.mutate({
                      projectId: draftForm.id,
                      mediaAssetId: asset.id,
                      altText: asset.altText || draftForm.title,
                    })
                  }
                  className="admin-surface group overflow-hidden rounded-xl text-left transition hover:border-[var(--accent)]"
                >
                  <div className="relative aspect-[4/3] w-full bg-[var(--bg-muted)]">
                    {thumbUrl ? (
                      <img
                        src={thumbUrl}
                        alt={asset.altText || asset.displayFilename}
                        className="h-full w-full object-cover"
                      />
                    ) : null}
                    <span className="absolute top-2 left-2 rounded-md bg-black/70 px-1.5 py-0.5 font-mono text-[10px] text-white">
                      {asset.bucketScope}
                    </span>
                  </div>
                  <div className="p-2.5">
                    <p className="truncate text-xs font-medium text-[var(--text-primary)] group-hover:text-[var(--accent)]">
                      {asset.displayFilename}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <StatePanel
            kind="empty"
            title="No ready public images"
            message="Upload public images in Media Library first to attach a project cover."
          />
        )}
      </FormSheet>
    </div>
  );
}
