import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CANONICAL_IDENTITY } from '@portfolio/shared';
import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  adminApi,
  ApiClientError,
  type AdminProjectRecord,
  type MediaAssetRecord,
} from '../lib/apiClient.js';
import { prepareMediaForUpload } from '../lib/imageOptimizer.js';
import {
  Badge,
  Button,
  CompactToolbar,
  FilterDrawer,
  FloatingAddButton,
  FormSheet,
  LazyImage,
  SafeMarkdownPreview,
  StatePanel,
  ToggleSwitch,
} from '../components/ui/Primitives.js';
import { SkeletonBlock } from '../components/ui/Skeletons.js';
import {
  ChevronDownIcon,
  ChevronUpIcon,
  CopyIcon,
  EditIcon,
  ExternalLinkIcon,
  ImageIcon,
  PlusIcon,
  ProjectsIcon,
  TrashIcon,
  UploadIcon,
} from '../components/ui/Icons.js';
import { useToast } from '../components/ui/ToastProvider.js';

interface ProjectFormDraft {
  editingId: string | null;
  version: number | null;
  title: string;
  slug: string;
  subtitle: string;
  category: string;
  status: AdminProjectRecord['status'];
  editorialState: AdminProjectRecord['editorialState'];
  summary: string;
  problemMd: string;
  solutionMd: string;
  architectureMd: string;
  implementationMd: string;
  securityMd: string;
  caseStudyMd: string;
  highlights: string[];
  techStack: string[];
  integrations: string[];
  githubUrl: string;
  liveUrl: string;
  featured: boolean;
  sortOrder: number;
  coverMediaAssetId: string | null;
  coverImageUrl: string | null;
}

function makeEmptyDraft(nextSortOrder: number): ProjectFormDraft {
  return {
    editingId: null,
    version: null,
    title: '',
    slug: '',
    subtitle: '',
    category: 'Full-Stack Web',
    status: 'completed',
    editorialState: 'draft',
    summary: '',
    problemMd: '',
    solutionMd: '',
    architectureMd: '',
    implementationMd: '',
    securityMd: '',
    caseStudyMd: '',
    highlights: [],
    techStack: [],
    integrations: [],
    githubUrl: '',
    liveUrl: '',
    featured: false,
    sortOrder: nextSortOrder,
    coverMediaAssetId: null,
    coverImageUrl: null,
  };
}

function fromRecord(p: AdminProjectRecord): ProjectFormDraft {
  return {
    editingId: p.id,
    version: p.version,
    title: p.title,
    slug: p.slug,
    subtitle: p.subtitle || '',
    category: p.category,
    status: p.status,
    editorialState: p.editorialState,
    summary: p.summary,
    problemMd: p.problemMd ?? '',
    solutionMd: p.solutionMd ?? '',
    architectureMd: p.architectureMd ?? '',
    implementationMd: p.implementationMd ?? '',
    securityMd: p.securityMd ?? '',
    caseStudyMd: p.caseStudyMd ?? '',
    highlights: p.highlights ?? [],
    techStack: p.techStack ?? [],
    integrations: p.integrations ?? [],
    githubUrl: p.githubUrl ?? '',
    liveUrl: p.liveUrl ?? '',
    featured: p.featured,
    sortOrder: p.sortOrder,
    coverMediaAssetId: p.coverMediaAssetId ?? null,
    coverImageUrl: p.coverImageUrl ?? null,
  };
}

function slugifyTitle(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
}

export function ProjectsPage() {
  const qc = useQueryClient();
  const { pushToast } = useToast();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | AdminProjectRecord['status']>('all');
  const [editorialFilter, setEditorialFilter] = useState<
    'all' | AdminProjectRecord['editorialState']
  >('all');
  const [featuredOnly, setFeaturedOnly] = useState(false);
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const [pickerExpanded, setPickerExpanded] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AdminProjectRecord | null>(null);
  const [initialSnapshot, setInitialSnapshot] = useState<string>('');
  const [draft, setDraft] = useState<ProjectFormDraft>(() => makeEmptyDraft(1));

  const listQuery = useQuery({
    queryKey: ['admin', 'projects'],
    queryFn: () => adminApi.listProjects(),
  });

  const detailQuery = useQuery({
    queryKey: ['admin', 'projects', 'detail', draft.editingId],
    queryFn: () => adminApi.getProject(draft.editingId!),
    enabled: Boolean(formOpen && draft.editingId),
  });

  const revisionsQuery = useQuery({
    queryKey: ['admin', 'projects', 'revisions', draft.editingId],
    queryFn: () => adminApi.listProjectRevisions(draft.editingId!),
    enabled: Boolean(formOpen && draft.editingId),
  });

  const mediaQuery = useQuery({
    queryKey: ['admin', 'media', 'public', 'image'],
    queryFn: () =>
      adminApi.listMedia({ bucketScope: 'public', kind: 'image', status: 'ready', limit: 60 }),
    enabled: formOpen,
  });

  const projectMediaQuery = useQuery({
    queryKey: ['admin', 'projects', 'media', draft.editingId],
    queryFn: () => adminApi.listProjectMedia(draft.editingId!),
    enabled: Boolean(formOpen && draft.editingId),
  });

  const videoMediaQuery = useQuery({
    queryKey: ['admin', 'media', 'public', 'video'],
    queryFn: () =>
      adminApi.listMedia({ bucketScope: 'public', kind: 'video', status: 'ready', limit: 30 }),
    enabled: Boolean(formOpen && draft.editingId),
  });

  const invalidate = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['admin', 'projects'] }),
      qc.invalidateQueries({ queryKey: ['admin', 'overview'] }),
      qc.invalidateQueries({ queryKey: ['admin', 'media'] }),
    ]);
  };

  const openCreateSheet = () => {
    const empty = makeEmptyDraft((listQuery.data?.items.length ?? 0) + 1);
    setDraft(empty);
    setInitialSnapshot(JSON.stringify(empty));
    setPreviewMode(false);
    setPickerExpanded(false);
    setFormOpen(true);
  };

  const openEditSheet = async (summaryProject: AdminProjectRecord) => {
    const initial = fromRecord(summaryProject);
    setDraft(initial);
    setInitialSnapshot(JSON.stringify(initial));
    setPreviewMode(false);
    setPickerExpanded(false);
    setFormOpen(true);
    try {
      const fullRes = await adminApi.getProject(summaryProject.id);
      const hydrated = fromRecord(fullRes.project);
      setDraft(hydrated);
      setInitialSnapshot(JSON.stringify(hydrated));
    } catch {
      // Summary fields already loaded; detail query shows retry if needed
    }
  };

  const saveMutation = useMutation({
    mutationFn: async (form: ProjectFormDraft) => {
      const normalizedSlug =
        slugifyTitle(form.slug || form.title) || `project-${Date.now().toString(36)}`;
      if (form.editingId && form.version !== null) {
        const res = await adminApi.updateProject(form.editingId, {
          version: form.version,
          slug: normalizedSlug,
          title: form.title.trim(),
          subtitle: form.subtitle.trim(),
          category: form.category.trim() || 'Full-Stack Web',
          status: form.status,
          editorialState: form.editorialState,
          summary: form.summary.trim(),
          problemMd: form.problemMd,
          solutionMd: form.solutionMd,
          architectureMd: form.architectureMd,
          implementationMd: form.implementationMd,
          securityMd: form.securityMd,
          caseStudyMd: form.caseStudyMd,
          highlights: form.highlights,
          techStack: form.techStack,
          integrations: form.integrations,
          githubUrl: form.githubUrl.trim(),
          liveUrl: form.liveUrl.trim(),
          featured: form.featured,
          sortOrder: form.sortOrder,
        });
        return { project: res.project, mode: 'updated' as const };
      }

      const created = await adminApi.createProject({
        slug: normalizedSlug,
        title: form.title.trim(),
        subtitle: form.subtitle.trim(),
        category: form.category.trim() || 'Full-Stack Web',
        status: form.status,
        editorialState: form.editorialState,
        summary: form.summary.trim(),
        problemMd: form.problemMd,
        solutionMd: form.solutionMd,
        architectureMd: form.architectureMd,
        implementationMd: form.implementationMd,
        securityMd: form.securityMd,
        caseStudyMd: form.caseStudyMd,
        highlights: form.highlights,
        techStack: form.techStack,
        integrations: form.integrations,
        githubUrl: form.githubUrl.trim(),
        liveUrl: form.liveUrl.trim(),
        ctaPrimaryLabel: 'View Live',
        ctaSecondaryLabel: 'GitHub',
        featured: form.featured,
        sortOrder: form.sortOrder,
      });

      if (form.coverMediaAssetId) {
        await adminApi.attachProjectMedia(created.project.id, {
          mediaAssetId: form.coverMediaAssetId,
          role: 'cover',
          caption: '',
          altText: form.title.trim(),
          sortOrder: 0,
        });
      }
      return { project: created.project, mode: 'created' as const };
    },
    onSuccess: async (res) => {
      await invalidate();
      setFormOpen(false);
      pushToast({
        tone: 'success',
        title: res.mode === 'created' ? 'Project created' : 'Project updated',
        detail: `/${res.project.slug} · v${res.project.version}`,
      });
    },
    onError: (err) => {
      const msg =
        err instanceof ApiClientError && err.status === 409
          ? 'Version conflict detected. Close and reopen the project to load latest server version.'
          : err.message;
      pushToast({ tone: 'error', title: 'Save failed', detail: msg });
    },
  });

  const publishMutation = useMutation({
    mutationFn: (id: string) => adminApi.publishProject(id),
    onSuccess: async (res) => {
      await invalidate();
      if (formOpen && draft.editingId === res.projectId) {
        const refreshed = await adminApi.getProject(res.projectId);
        const hydrated = fromRecord(refreshed.project);
        setDraft(hydrated);
        setInitialSnapshot(JSON.stringify(hydrated));
        void revisionsQuery.refetch();
      }
      pushToast({
        tone: 'success',
        title: 'Project published',
        detail: `Revision v${res.newVersion} enqueued for public portfolio.`,
      });
    },
    onError: (err) => pushToast({ tone: 'error', title: 'Publish failed', detail: err.message }),
  });

  const restoreRevisionMutation = useMutation({
    mutationFn: ({ projectId, revisionId }: { projectId: string; revisionId: string }) =>
      adminApi.restoreProjectRevision(projectId, revisionId),
    onSuccess: async (res) => {
      await invalidate();
      const hydrated = fromRecord(res.project);
      setDraft(hydrated);
      setInitialSnapshot(JSON.stringify(hydrated));
      void revisionsQuery.refetch();
      pushToast({
        tone: 'success',
        title: 'Project revision restored',
        detail: `Updated to v${res.project.version} from snapshot.`,
      });
    },
    onError: (err) => pushToast({ tone: 'error', title: 'Restore failed', detail: err.message }),
  });

  const duplicateMutation = useMutation({
    mutationFn: (id: string) => adminApi.duplicateProject(id),
    onSuccess: async (res) => {
      await invalidate();
      pushToast({ tone: 'success', title: `Duplicated as ${res.project.title}` });
    },
    onError: (err) => pushToast({ tone: 'error', title: 'Duplicate failed', detail: err.message }),
  });

  const publicWebOrigin = (
    (import.meta.env.VITE_PUBLIC_WEB_URL as string | undefined) || CANONICAL_IDENTITY.websiteUrl
  ).replace(/\/$/, '');

  const previewMutation = useMutation({
    mutationFn: (id: string) => adminApi.createProjectPreviewToken(id),
    onSuccess: async (res) => {
      const targetUrl = `${publicWebOrigin}${res.previewPath}`;
      const opened = window.open(targetUrl, '_blank', 'noopener,noreferrer');
      if (!opened) {
        try {
          await navigator.clipboard?.writeText(targetUrl);
          pushToast({
            tone: 'info',
            title: 'Preview URL copied to clipboard',
            detail: 'Popup was blocked by the browser. Link expires in 15 minutes.',
          });
          return;
        } catch {
          // Ignore clipboard permission errors
        }
      }
      pushToast({
        tone: 'success',
        title: 'Opened signed draft preview',
        detail: `Expires ${new Date(res.expiresAt).toLocaleTimeString()}`,
      });
    },
    onError: (err) =>
      pushToast({ tone: 'error', title: 'Preview generation failed', detail: err.message }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => adminApi.deleteProject(id),
    onSuccess: async () => {
      if (deleteTarget && draft.editingId === deleteTarget.id) {
        setFormOpen(false);
      }
      setDeleteTarget(null);
      await invalidate();
      pushToast({ tone: 'info', title: 'Project deleted permanently' });
    },
    onError: (err) => pushToast({ tone: 'error', title: 'Delete failed', detail: err.message }),
  });

  const detachCoverMutation = useMutation({
    mutationFn: ({ projectId, mediaAssetId }: { projectId: string; mediaAssetId: string }) =>
      adminApi.detachProjectMedia(projectId, mediaAssetId, 'cover'),
    onSuccess: async () => {
      setDraft((prev) => ({ ...prev, coverMediaAssetId: null, coverImageUrl: null }));
      await invalidate();
      pushToast({ tone: 'info', title: 'Cover image detached' });
    },
    onError: (err) => pushToast({ tone: 'error', title: 'Detach failed', detail: err.message }),
  });

  const handleCoverUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingCover(true);
    try {
      const prepared = await prepareMediaForUpload(file, 'project-cover');
      const intentRes = await adminApi.createMediaUploadIntent({
        bucketScope: 'public',
        category: 'project_cover',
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
        altText: draft.title.trim() || prepared.preparedFile.name,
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
        altText: draft.title.trim() || prepared.preparedFile.name,
        width: prepared.width,
        height: prepared.height,
      });

      if (draft.editingId) {
        await adminApi.attachProjectMedia(draft.editingId, {
          mediaAssetId: completed.asset.id,
          role: 'cover',
          caption: '',
          altText: draft.title.trim() || prepared.preparedFile.name,
          sortOrder: 0,
        });
        await invalidate();
      }

      setDraft((prev) => ({
        ...prev,
        coverMediaAssetId: completed.asset.id,
        coverImageUrl: completed.asset.publicUrl || prepared.previewUrl,
      }));
      await qc.invalidateQueries({ queryKey: ['admin', 'media'] });
      pushToast({
        tone: 'success',
        title: 'Project cover uploaded',
        detail: prepared.note,
      });
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'Cover upload failed',
        detail: err instanceof Error ? err.message : 'Unable to upload cover image',
      });
    } finally {
      setUploadingCover(false);
    }
  };

  const selectLibraryImage = async (asset: MediaAssetRecord, publicBaseUrl?: string) => {
    const resolvedUrl =
      asset.publicUrl ||
      (publicBaseUrl ? `${publicBaseUrl.replace(/\/+$/, '')}/${asset.objectKey}` : null);
    if (draft.editingId) {
      try {
        await adminApi.attachProjectMedia(draft.editingId, {
          mediaAssetId: asset.id,
          role: 'cover',
          caption: '',
          altText: draft.title.trim() || asset.altText || asset.displayFilename,
          sortOrder: 0,
        });
        await invalidate();
        pushToast({ tone: 'success', title: 'Cover attached from R2 Media Library' });
      } catch (err) {
        pushToast({
          tone: 'error',
          title: 'Attach failed',
          detail: err instanceof Error ? err.message : 'Unable to attach media',
        });
        return;
      }
    }
    setDraft((prev) => ({
      ...prev,
      coverMediaAssetId: asset.id,
      coverImageUrl: resolvedUrl,
    }));
    setPickerExpanded(false);
  };

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (listQuery.data?.items ?? []).filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (editorialFilter !== 'all' && p.editorialState !== editorialFilter) return false;
      if (featuredOnly && !p.featured) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.techStack.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [listQuery.data?.items, search, statusFilter, editorialFilter, featuredOnly]);

  const attachExtraMediaMutation = useMutation({
    mutationFn: (vars: {
      projectId: string;
      mediaAssetId: string;
      role: 'gallery' | 'demo_video';
      sortOrder: number;
    }) =>
      adminApi.attachProjectMedia(vars.projectId, {
        mediaAssetId: vars.mediaAssetId,
        role: vars.role,
        caption: '',
        altText: draft.title.trim(),
        sortOrder: vars.sortOrder,
      }),
    onSuccess: async () => {
      await Promise.all([projectMediaQuery.refetch(), invalidate()]);
      pushToast({ tone: 'success', title: 'Project media attached' });
    },
    onError: (err) => pushToast({ tone: 'error', title: 'Attach failed', detail: err.message }),
  });

  const detachExtraMediaMutation = useMutation({
    mutationFn: (vars: { projectId: string; mediaAssetId: string; role: string }) =>
      adminApi.detachProjectMedia(vars.projectId, vars.mediaAssetId, vars.role),
    onSuccess: async () => {
      await Promise.all([projectMediaQuery.refetch(), invalidate()]);
      pushToast({ tone: 'info', title: 'Media detached from project' });
    },
    onError: (err) => pushToast({ tone: 'error', title: 'Detach failed', detail: err.message }),
  });

  const reorderMutation = useMutation({
    mutationFn: (items: Array<{ id: string; sortOrder: number }>) =>
      adminApi.reorderProjects(items),
    onMutate: async (items) => {
      await qc.cancelQueries({ queryKey: ['admin', 'projects'] });
      const prev = qc.getQueryData<{ items: AdminProjectRecord[] }>(['admin', 'projects']);
      if (prev) {
        const rankMap = new Map(items.map((item) => [item.id, item.sortOrder]));
        const reordered = [...prev.items]
          .map((p) => ({ ...p, sortOrder: rankMap.get(p.id) ?? p.sortOrder }))
          .sort((a, b) => a.sortOrder - b.sortOrder);
        qc.setQueryData(['admin', 'projects'], { items: reordered });
      }
      pushToast({ tone: 'success', title: 'Project display order updated' });
      return { prev };
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(['admin', 'projects'], ctx.prev);
      pushToast({ tone: 'error', title: 'Reorder failed — reverted', detail: err.message });
    },
    onSettled: () => void invalidate(),
  });

  const moveProject = (projectId: string, delta: -1 | 1) => {
    const fullItems = listQuery.data?.items ?? [];
    const idx = fullItems.findIndex((p) => p.id === projectId);
    const nextIdx = idx + delta;
    if (idx < 0 || nextIdx < 0 || nextIdx >= fullItems.length) return;
    const swapped = [...fullItems];
    const [item] = swapped.splice(idx, 1);
    swapped.splice(nextIdx, 0, item!);
    reorderMutation.mutate(swapped.map((p, i) => ({ id: p.id, sortOrder: i + 1 })));
  };

  if (listQuery.isError) {
    return (
      <StatePanel
        kind="error"
        title="Failed to load projects"
        message={listQuery.error.message}
        action={
          <Button size="sm" variant="secondary" onClick={() => void listQuery.refetch()}>
            Retry
          </Button>
        }
      />
    );
  }

  const storageConfigured = mediaQuery.data?.storageConfigured ?? false;
  const hasActiveFilters = statusFilter !== 'all' || editorialFilter !== 'all' || featuredOnly;
  const isFormDirty = formOpen && JSON.stringify(draft) !== initialSnapshot;

  return (
    <div className="space-y-4">
      {/* Minimal Compact Toolbar: Search + Filter Drawer + Add Project */}
      <CompactToolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search title, slug, or tech..."
        searchAriaLabel="Search projects"
        hasActiveFilters={hasActiveFilters}
        onOpenFilters={() => setFilterDrawerOpen((v) => !v)}
        filterAriaLabel="Filter projects"
        primaryAction={
          <Button size="md" variant="primary" onClick={openCreateSheet}>
            <PlusIcon className="h-4 w-4" />
            <span>Add Project</span>
          </Button>
        }
      />

      <FilterDrawer
        open={filterDrawerOpen}
        onClose={() => setFilterDrawerOpen(false)}
        title="Filter Projects"
        onReset={() => {
          setStatusFilter('all');
          setEditorialFilter('all');
          setFeaturedOnly(false);
        }}
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 sm:items-end">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Build Status
            </label>
            <select
              className="admin-input"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            >
              <option value="all">All statuses</option>
              <option value="completed">Completed</option>
              <option value="ongoing">Ongoing</option>
              <option value="lab">Lab / Prototype</option>
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Editorial Lifecycle
            </label>
            <select
              className="admin-input"
              value={editorialFilter}
              onChange={(e) => setEditorialFilter(e.target.value as typeof editorialFilter)}
            >
              <option value="all">All states</option>
              <option value="published">Published</option>
              <option value="draft">Draft</option>
              <option value="review">In Review</option>
              <option value="archived">Archived</option>
            </select>
          </div>
          <div className="admin-muted rounded-xl p-3">
            <ToggleSwitch
              checked={featuredOnly}
              onChange={setFeaturedOnly}
              label="Featured showcase projects only"
            />
          </div>
        </div>
      </FilterDrawer>

      {listQuery.isLoading ? (
        <div
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
          role="status"
          aria-label="Loading projects"
        >
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="admin-surface overflow-hidden rounded-2xl">
              <SkeletonBlock className="aspect-[16/9] w-full rounded-none" />
              <div className="space-y-3 p-4">
                <SkeletonBlock className="h-4 w-3/4" />
                <SkeletonBlock className="h-3 w-1/2" />
                <SkeletonBlock className="h-8 w-full" />
              </div>
            </div>
          ))}
        </div>
      ) : filteredProjects.length === 0 ? (
        <StatePanel
          kind="empty"
          title={
            hasActiveFilters || search ? 'No projects match your filters' : 'No projects added yet'
          }
          message="Add your verified engineering projects with screenshots, architecture notes, and GitHub/Live URLs."
          action={
            <Button variant="primary" size="sm" onClick={openCreateSheet}>
              <PlusIcon className="h-3.5 w-3.5" />
              <span>Add First Project</span>
            </Button>
          }
        />
      ) : (
        <div className="admin-stage grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredProjects.map((project, idx) => (
            <article
              key={project.id}
              className="admin-surface flex flex-col overflow-hidden rounded-2xl transition hover:border-[var(--border-strong)]"
            >
              <div className="relative aspect-[16/9] w-full overflow-hidden bg-[var(--bg-muted)]">
                <LazyImage
                  src={project.coverImageUrl || ''}
                  alt={project.title}
                  fallback={
                    <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-[var(--text-muted)]">
                      <ProjectsIcon className="h-7 w-7 opacity-55" />
                      <span className="text-[11px]">No cover image</span>
                    </div>
                  }
                />
                <span className="absolute top-2.5 left-2.5 rounded-md bg-black/75 px-2 py-0.5 text-[10px] font-semibold text-white capitalize backdrop-blur-xs">
                  {project.status}
                </span>
                <span className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                  {project.featured ? <Badge tone="info">Featured</Badge> : null}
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
                </span>
              </div>

              <div className="flex flex-1 flex-col justify-between p-4">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="truncate text-sm font-semibold text-[var(--text-primary)]">
                      {project.title}
                    </h3>
                    <span className="shrink-0 font-mono text-[10px] text-[var(--text-muted)]">
                      v{project.version}
                    </span>
                  </div>
                  <p className="truncate font-mono text-[11px] text-[var(--accent)]">
                    /{project.slug} · {project.category}
                  </p>
                  <p className="line-clamp-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {project.summary}
                  </p>

                  {project.techStack.length > 0 ? (
                    <div className="flex flex-wrap gap-1 pt-1">
                      {project.techStack.slice(0, 4).map((tech) => (
                        <span
                          key={tech}
                          className="admin-muted rounded-md px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]"
                        >
                          {tech}
                        </span>
                      ))}
                      {project.techStack.length > 4 ? (
                        <span className="font-mono text-[10px] text-[var(--text-muted)]">
                          +{project.techStack.length - 4}
                        </span>
                      ) : null}
                    </div>
                  ) : null}

                  {project.githubUrl || project.liveUrl ? (
                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      {project.liveUrl ? (
                        <a
                          href={project.liveUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--accent)] hover:underline"
                        >
                          <span>Live Demo</span>
                          <ExternalLinkIcon className="h-3 w-3" />
                        </a>
                      ) : null}
                      {project.githubUrl ? (
                        <a
                          href={project.githubUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline"
                        >
                          <span>GitHub</span>
                          <ExternalLinkIcon className="h-3 w-3" />
                        </a>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-1.5 border-t border-[var(--border-subtle)] pt-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void openEditSheet(project)}
                    >
                      <EditIcon className="h-3.5 w-3.5" />
                      <span>Edit</span>
                    </Button>
                    {project.editorialState !== 'published' ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={publishMutation.isPending}
                        onClick={() => publishMutation.mutate(project.id)}
                      >
                        Publish
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant="ghost"
                      title="Open signed preview"
                      aria-label={`Preview ${project.title}`}
                      disabled={previewMutation.isPending}
                      onClick={() => previewMutation.mutate(project.id)}
                    >
                      <ExternalLinkIcon className="h-3.5 w-3.5" />
                      <span>Preview</span>
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      title="Move earlier"
                      aria-label={`Move ${project.title} earlier`}
                      disabled={
                        idx === 0 ||
                        reorderMutation.isPending ||
                        hasActiveFilters ||
                        Boolean(search)
                      }
                      onClick={() => moveProject(project.id, -1)}
                    >
                      <ChevronUpIcon className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      title="Move later"
                      aria-label={`Move ${project.title} later`}
                      disabled={
                        idx === filteredProjects.length - 1 ||
                        reorderMutation.isPending ||
                        hasActiveFilters ||
                        Boolean(search)
                      }
                      onClick={() => moveProject(project.id, 1)}
                    >
                      <ChevronDownIcon className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      title="Duplicate project"
                      aria-label={`Duplicate ${project.title}`}
                      disabled={duplicateMutation.isPending}
                      onClick={() => duplicateMutation.mutate(project.id)}
                    >
                      <CopyIcon className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-rose-500 hover:bg-rose-500/10 hover:text-rose-500"
                    disabled={deleteMutation.isPending}
                    onClick={() => setDeleteTarget(project)}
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

      {/* Add / Edit Project FormSheet with Automatic Dirty Check Guard */}
      <FormSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        isDirty={isFormDirty}
        title={draft.editingId ? `Edit: ${draft.title || 'Project'}` : 'Add Engineering Project'}
        description={
          draft.editingId
            ? `Version ${draft.version} · Changes sync cleanly to PostgreSQL.`
            : 'Create a project card with optional cover image, case study markdown, and repository links.'
        }
        maxWidthClass="sm:max-w-2xl"
      >
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            saveMutation.mutate(draft);
          }}
          className="space-y-4"
        >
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
            {draft.editingId ? (
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={publishMutation.isPending}
                  onClick={() => publishMutation.mutate(draft.editingId!)}
                >
                  {publishMutation.isPending ? 'Publishing...' : 'Publish Live'}
                </Button>
              </div>
            ) : null}
          </div>

          {previewMode ? (
            <div className="admin-muted space-y-3 rounded-xl p-4">
              <h3 className="text-base font-semibold text-[var(--text-primary)]">{draft.title}</h3>
              <p className="text-xs text-[var(--text-secondary)]">{draft.summary}</p>
              <SafeMarkdownPreview
                markdown={[
                  draft.problemMd && `## Problem\n${draft.problemMd}`,
                  draft.solutionMd && `## Solution\n${draft.solutionMd}`,
                  draft.architectureMd && `## Architecture\n${draft.architectureMd}`,
                  draft.securityMd && `## Security\n${draft.securityMd}`,
                  draft.caseStudyMd,
                ]
                  .filter(Boolean)
                  .join('\n\n')}
              />
            </div>
          ) : (
            <>
              {/* Project Cover Image Upload & R2 Picker */}
              <div className="admin-muted space-y-3 rounded-xl p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--text-secondary)]">
                    Project Cover Image (16:9 Card Showcase)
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
                    {draft.coverMediaAssetId ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="text-rose-500 hover:text-rose-500"
                        disabled={detachCoverMutation.isPending}
                        onClick={() => {
                          if (draft.editingId && draft.coverMediaAssetId) {
                            detachCoverMutation.mutate({
                              projectId: draft.editingId,
                              mediaAssetId: draft.coverMediaAssetId,
                            });
                          } else {
                            setDraft((prev) => ({
                              ...prev,
                              coverMediaAssetId: null,
                              coverImageUrl: null,
                            }));
                          }
                        }}
                      >
                        Remove
                      </Button>
                    ) : null}
                  </div>
                </div>

                {draft.coverImageUrl ? (
                  <div className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                    <img
                      src={draft.coverImageUrl}
                      alt="Project cover preview"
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
                      disabled={!storageConfigured || uploadingCover}
                      onChange={(e) => void handleCoverUpload(e)}
                      className="sr-only"
                      aria-label="Upload project cover image"
                    />
                    <UploadIcon className="mb-1.5 h-5 w-5 text-[var(--accent)]" />
                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                      {uploadingCover
                        ? 'Compressing & uploading to R2...'
                        : storageConfigured
                          ? 'Click to upload project cover to R2'
                          : 'Configure R2 credentials on API to upload directly'}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                      Auto-compressed WebP/AVIF (max 1280px)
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
                            onClick={() =>
                              void selectLibraryImage(asset, mediaQuery.data?.publicBaseUrl)
                            }
                            className={`overflow-hidden rounded-lg border text-left transition ${
                              draft.coverMediaAssetId === asset.id
                                ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]'
                                : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                            }`}
                          >
                            {thumb ? (
                              <img
                                src={thumb}
                                alt={asset.altText || asset.displayFilename}
                                loading="lazy"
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
                      No ready public images in Media Library yet.
                    </p>
                  )
                ) : null}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                    Title *
                  </label>
                  <input
                    required
                    className="admin-input"
                    placeholder="e.g. Zero-Trust Portfolio Control Plane"
                    value={draft.title}
                    onChange={(e) => {
                      const nextTitle = e.target.value;
                      setDraft((prev) => ({
                        ...prev,
                        title: nextTitle,
                        slug: prev.editingId ? prev.slug : slugifyTitle(nextTitle),
                      }));
                    }}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                    URL Slug *
                  </label>
                  <input
                    required
                    className="admin-input font-mono"
                    placeholder="zero-trust-portfolio"
                    value={draft.slug}
                    onChange={(e) => setDraft({ ...draft, slug: e.target.value })}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                    Category
                  </label>
                  <input
                    required
                    className="admin-input"
                    value={draft.category}
                    onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                      Status
                    </label>
                    <select
                      className="admin-input"
                      value={draft.status}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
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
                      value={draft.editorialState}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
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
                    Summary *
                  </label>
                  <textarea
                    required
                    rows={2}
                    className="admin-input"
                    placeholder="Short elevator summary displayed on portfolio cards..."
                    value={draft.summary}
                    onChange={(e) => setDraft({ ...draft, summary: e.target.value })}
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                    GitHub URL
                  </label>
                  <input
                    type="url"
                    className="admin-input font-mono"
                    placeholder="https://github.com/..."
                    value={draft.githubUrl}
                    onChange={(e) => setDraft({ ...draft, githubUrl: e.target.value })}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                    Live URL
                  </label>
                  <input
                    type="url"
                    className="admin-input font-mono"
                    placeholder="https://..."
                    value={draft.liveUrl}
                    onChange={(e) => setDraft({ ...draft, liveUrl: e.target.value })}
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                    Tech Stack (comma separated)
                  </label>
                  <input
                    className="admin-input"
                    placeholder="TypeScript, React, Next.js, PostgreSQL"
                    value={draft.techStack.join(', ')}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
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
                    checked={draft.featured}
                    onChange={(featured) => setDraft({ ...draft, featured })}
                    label="Feature in Showcase"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                    Case Study Markdown
                  </label>
                  <textarea
                    rows={4}
                    className="admin-input font-mono text-xs"
                    placeholder="## Architecture & Key Decisions..."
                    value={draft.caseStudyMd}
                    onChange={(e) => setDraft({ ...draft, caseStudyMd: e.target.value })}
                  />
                </div>
              </div>
            </>
          )}

          {draft.editingId ? (
            <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-xs">
              <p className="font-semibold text-[var(--text-secondary)]">
                Gallery Images &amp; Demo Video (
                {projectMediaQuery.data?.items.filter((m) => m.role !== 'cover').length ?? 0}{' '}
                attached)
              </p>
              {projectMediaQuery.data?.items.filter((m) => m.role !== 'cover').length ? (
                <div className="flex flex-wrap gap-2">
                  {projectMediaQuery.data.items
                    .filter((m) => m.role !== 'cover')
                    .map((link) => (
                      <div
                        key={link.id}
                        className="admin-surface flex items-center gap-2 rounded-lg px-2.5 py-1.5"
                      >
                        <Badge tone={link.role === 'demo_video' ? 'info' : 'neutral'}>
                          {link.role === 'demo_video' ? 'Video' : 'Gallery'}
                        </Badge>
                        <span className="max-w-[140px] truncate font-mono text-[11px]">
                          {link.displayFilename}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            detachExtraMediaMutation.mutate({
                              projectId: draft.editingId!,
                              mediaAssetId: link.mediaAssetId,
                              role: link.role,
                            })
                          }
                          className="text-rose-500 hover:underline"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                </div>
              ) : null}

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <select
                  aria-label="Attach gallery image"
                  className="admin-input text-xs"
                  value=""
                  onChange={(e) => {
                    if (!e.target.value || !draft.editingId) return;
                    attachExtraMediaMutation.mutate({
                      projectId: draft.editingId,
                      mediaAssetId: e.target.value,
                      role: 'gallery',
                      sortOrder:
                        (projectMediaQuery.data?.items.filter((m) => m.role === 'gallery').length ??
                          0) + 1,
                    });
                  }}
                >
                  <option value="">+ Attach Gallery Image from R2...</option>
                  {(mediaQuery.data?.items ?? []).map((asset) => (
                    <option key={asset.id} value={asset.id}>
                      {asset.displayFilename}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Attach demo video"
                  className="admin-input text-xs"
                  value=""
                  onChange={(e) => {
                    if (!e.target.value || !draft.editingId) return;
                    attachExtraMediaMutation.mutate({
                      projectId: draft.editingId,
                      mediaAssetId: e.target.value,
                      role: 'demo_video',
                      sortOrder: 0,
                    });
                  }}
                >
                  <option value="">+ Attach Demo Video from R2...</option>
                  {(videoMediaQuery.data?.items ?? []).map((asset) => (
                    <option key={asset.id} value={asset.id}>
                      {asset.displayFilename}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : null}

          {draft.editingId && revisionsQuery.data?.items.length ? (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-xs">
              <p className="font-semibold text-[var(--text-secondary)]">
                Recent Revisions ({revisionsQuery.data.items.length})
              </p>
              <ul className="mt-2 space-y-2">
                {revisionsQuery.data.items.slice(0, 5).map((rev) => (
                  <li
                    key={rev.id}
                    className="flex flex-wrap items-center justify-between gap-2 text-[11px]"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="font-mono text-[var(--text-primary)]">
                        v{rev.version} · {rev.changeSummary || rev.editorialState}
                      </span>
                      <span className="ml-2 font-mono text-[var(--text-muted)]">
                        {new Date(rev.createdAt).toLocaleDateString('en-IN', {
                          timeZone: 'Asia/Kolkata',
                        })}
                      </span>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="!h-7 !px-2.5 text-[11px]"
                      disabled={restoreRevisionMutation.isPending}
                      onClick={() =>
                        restoreRevisionMutation.mutate({
                          projectId: draft.editingId!,
                          revisionId: rev.id,
                        })
                      }
                    >
                      Restore
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-4">
            {draft.editingId ? (
              <Button
                type="button"
                variant="danger"
                size="sm"
                disabled={deleteMutation.isPending}
                onClick={() => {
                  const found =
                    filteredProjects.find((p) => p.id === draft.editingId) ||
                    detailQuery.data?.project;
                  if (found) setDeleteTarget(found);
                }}
              >
                <TrashIcon className="h-3.5 w-3.5" />
                <span>Delete</span>
              </Button>
            ) : (
              <span />
            )}

            <div className="flex flex-wrap gap-2">
              {draft.editingId ? (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={previewMutation.isPending}
                  onClick={() => draft.editingId && previewMutation.mutate(draft.editingId)}
                >
                  <ExternalLinkIcon className="h-3.5 w-3.5" />
                  <span>Preview</span>
                </Button>
              ) : null}
              <Button type="button" variant="ghost" onClick={() => setFormOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                disabled={saveMutation.isPending || uploadingCover}
              >
                {saveMutation.isPending
                  ? 'Saving...'
                  : draft.editingId
                    ? 'Save Changes'
                    : 'Create Project'}
              </Button>
            </div>
          </div>
        </form>
      </FormSheet>

      {/* Delete Project Confirmation Sheet */}
      <FormSheet
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Project Permanently?"
        description="This removes the project and detaches its cover/gallery links."
        maxWidthClass="sm:max-w-md"
        confirmOnDirtyClose={false}
      >
        {deleteTarget ? (
          <div className="space-y-4">
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              Are you sure you want to delete{' '}
              <strong className="text-[var(--text-primary)]">{deleteTarget.title}</strong> (
              <code className="font-mono">/{deleteTarget.slug}</code>)? This action is logged in the
              audit trail.
            </p>
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={() => setDeleteTarget(null)}>
                Cancel
              </Button>
              <Button
                size="sm"
                variant="danger"
                disabled={deleteMutation.isPending}
                onClick={() => deleteMutation.mutate(deleteTarget.id)}
              >
                {deleteMutation.isPending ? 'Deleting...' : 'Delete Project'}
              </Button>
            </div>
          </div>
        ) : null}
      </FormSheet>

      <FloatingAddButton onClick={openCreateSheet} label="Add Project" />
    </div>
  );
}
