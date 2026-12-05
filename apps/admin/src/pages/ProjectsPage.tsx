import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { adminApi, ApiClientError, type AdminProjectRecord } from '../lib/apiClient.js';
import {
  Badge,
  Button,
  Card,
  SafeMarkdownPreview,
  StatePanel,
} from '../components/ui/Primitives.js';
import { useToast } from '../components/ui/ToastProvider.js';

export function ProjectsPage() {
  const qc = useQueryClient();
  const { pushToast } = useToast();
  const [selectedId, setSelectedId] = useState<string | null>(null);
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
              + New Draft
            </Button>
          }
        >
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by title or slug..."
            className="admin-input mb-4"
            aria-label="Filter projects"
          />

          {projects.length === 0 ? (
            <StatePanel kind="empty" title="No matching projects" />
          ) : (
            <ul className="space-y-2">
              {projects.map((project, idx) => {
                const active = project.id === selectedId;
                return (
                  <li
                    key={project.id}
                    className={`rounded-lg border p-3 transition ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                        : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedId(project.id)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="truncate text-sm font-medium">{project.title}</p>
                        <p className="truncate font-mono text-xs text-[var(--text-muted)]">
                          /{project.slug} · v{project.version}
                        </p>
                      </button>

                      <div className="flex shrink-0 items-center gap-1">
                        <Badge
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
                    </div>

                    <div className="mt-2 flex items-center justify-between text-xs text-[var(--text-muted)]">
                      <span>{project.status}</span>
                      <div className="flex gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={idx === 0 || reorderMutation.isPending}
                          onClick={() => moveProject(idx, -1)}
                          aria-label={`Move ${project.title} up`}
                        >
                          ↑
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={idx === projects.length - 1 || reorderMutation.isPending}
                          onClick={() => moveProject(idx, 1)}
                          aria-label={`Move ${project.title} down`}
                        >
                          ↓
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

      <div className="xl:col-span-7">
        {!selectedId || !draftForm ? (
          <StatePanel
            kind="empty"
            title="Select a project to edit"
            message="Choose a project from the list to inspect Markdown fields, publish state, or revision history."
          />
        ) : (
          <div className="space-y-6">
            <Card
              title={`Editing: ${draftForm.title}`}
              description={`Optimistic version ${draftForm.version} · Changing a published slug automatically creates a redirect record.`}
              actions={
                <>
                  <Button size="sm" variant="secondary" onClick={() => setPreviewMode((p) => !p)}>
                    {previewMode ? 'Edit Fields' : 'Preview Markdown'}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={duplicateMutation.isPending}
                    onClick={() => duplicateMutation.mutate(draftForm.id)}
                  >
                    Duplicate
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={saveMutation.isPending}
                    onClick={() => saveMutation.mutate(draftForm)}
                  >
                    {saveMutation.isPending ? 'Saving...' : 'Save Draft'}
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={publishMutation.isPending}
                    onClick={() => publishMutation.mutate(draftForm.id)}
                  >
                    {publishMutation.isPending ? 'Publishing...' : 'Publish'}
                  </Button>
                </>
              }
            >
              {previewMode ? (
                <div className="space-y-4">
                  <h3 className="text-lg font-semibold">{draftForm.title}</h3>
                  <p className="text-sm text-[var(--text-secondary)]">{draftForm.summary}</p>
                  <SafeMarkdownPreview
                    markdown={[
                      draftForm.problemMd && `## Problem\n${draftForm.problemMd}`,
                      draftForm.solutionMd && `## Solution\n${draftForm.solutionMd}`,
                      draftForm.architectureMd && `## Architecture\n${draftForm.architectureMd}`,
                      draftForm.securityMd && `## Security\n${draftForm.securityMd}`,
                      draftForm.caseStudyMd,
                    ]
                      .filter(Boolean)
                      .join('\n\n')}
                  />
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium">Title</label>
                    <input
                      className="admin-input"
                      value={draftForm.title}
                      onChange={(e) => setDraftForm({ ...draftForm, title: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Slug</label>
                    <input
                      className="admin-input font-mono"
                      value={draftForm.slug}
                      onChange={(e) => setDraftForm({ ...draftForm, slug: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Category</label>
                    <input
                      className="admin-input"
                      value={draftForm.category}
                      onChange={(e) => setDraftForm({ ...draftForm, category: e.target.value })}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium">Project Status</label>
                      <select
                        className="admin-input"
                        value={draftForm.status}
                        onChange={(e) =>
                          setDraftForm({
                            ...draftForm,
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
                      <label className="mb-1 block text-xs font-medium">Editorial</label>
                      <select
                        className="admin-input"
                        value={draftForm.editorialState}
                        onChange={(e) =>
                          setDraftForm({
                            ...draftForm,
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
                    <label className="mb-1 block text-xs font-medium">Summary</label>
                    <textarea
                      rows={2}
                      className="admin-input"
                      value={draftForm.summary}
                      onChange={(e) => setDraftForm({ ...draftForm, summary: e.target.value })}
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium">GitHub URL</label>
                    <input
                      className="admin-input font-mono"
                      value={draftForm.githubUrl ?? ''}
                      onChange={(e) => setDraftForm({ ...draftForm, githubUrl: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Live URL</label>
                    <input
                      className="admin-input font-mono"
                      value={draftForm.liveUrl ?? ''}
                      onChange={(e) => setDraftForm({ ...draftForm, liveUrl: e.target.value })}
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium">
                      Tech Stack (comma separated)
                    </label>
                    <input
                      className="admin-input"
                      value={draftForm.techStack.join(', ')}
                      onChange={(e) =>
                        setDraftForm({
                          ...draftForm,
                          techStack: e.target.value
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        })
                      }
                    />
                  </div>
                  <div className="flex items-center gap-2 pt-5">
                    <input
                      id="project-featured-chk"
                      type="checkbox"
                      checked={draftForm.featured}
                      onChange={(e) => setDraftForm({ ...draftForm, featured: e.target.checked })}
                    />
                    <label htmlFor="project-featured-chk" className="text-xs font-medium">
                      Feature in Showcase
                    </label>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium">Case Study Markdown</label>
                    <textarea
                      rows={5}
                      className="admin-input font-mono text-xs"
                      value={draftForm.caseStudyMd ?? ''}
                      onChange={(e) => setDraftForm({ ...draftForm, caseStudyMd: e.target.value })}
                    />
                  </div>
                </div>
              )}
            </Card>

            <Card
              title="Project Media Picker (Ready Public Assets)"
              description="Only verified public assets marked ready appear here. Referenced assets cannot be deleted until detached."
            >
              <div className="space-y-3 text-xs">
                {projectMediaQuery.data?.items.length ? (
                  <ul className="space-y-2">
                    {projectMediaQuery.data.items.map((pm) => (
                      <li
                        key={pm.id}
                        className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] p-2"
                      >
                        <div>
                          <span className="font-mono font-medium uppercase">{pm.role}</span> ·{' '}
                          <span>{pm.displayFilename}</span>
                        </div>
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={detachCoverMutation.isPending}
                          onClick={() =>
                            detachCoverMutation.mutate({
                              projectId: draftForm.id,
                              mediaAssetId: pm.mediaAssetId,
                            })
                          }
                        >
                          Detach
                        </Button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[var(--text-muted)]">No media attached to this project.</p>
                )}

                {readyPublicImagesQuery.data?.items.length ? (
                  <div className="flex flex-wrap gap-2 pt-2">
                    {readyPublicImagesQuery.data.items.map((asset) => (
                      <Button
                        key={asset.id}
                        size="sm"
                        variant="secondary"
                        disabled={attachCoverMutation.isPending}
                        onClick={() =>
                          attachCoverMutation.mutate({
                            projectId: draftForm.id,
                            mediaAssetId: asset.id,
                            altText: asset.altText || draftForm.title,
                          })
                        }
                      >
                        Set Cover: {asset.displayFilename}
                      </Button>
                    ))}
                  </div>
                ) : (
                  <p className="text-[var(--text-muted)]">
                    Upload public images in Media Library to attach a cover.
                  </p>
                )}
              </div>
            </Card>

            <Card title="Revision History" description="Immutable snapshots created on publish.">
              {revisionsQuery.isLoading ? (
                <p className="text-xs text-[var(--text-muted)]">Loading revisions...</p>
              ) : revisionsQuery.data?.items.length ? (
                <ul className="space-y-2 text-xs">
                  {revisionsQuery.data.items.map((rev) => (
                    <li
                      key={rev.id}
                      className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2 last:border-b-0"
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
                <p className="text-xs text-[var(--text-muted)]">
                  No published revisions recorded yet.
                </p>
              )}
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
