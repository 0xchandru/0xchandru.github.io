import { Router, type Request, type Response } from 'express';
import {
  adminCertificationCreateSchema,
  adminCertificationUpdateSchema,
  adminEducationUpdateSchema,
  adminExperienceCreateSchema,
  adminExperienceUpdateSchema,
  adminProfileUpdateSchema,
  adminProjectCreateSchema,
  adminProjectReorderSchema,
  adminProjectUpdateSchema,
  adminSiteSettingsUpdateSchema,
  adminSkillCreateSchema,
  adminSkillUpdateSchema,
  adminSocialLinkCreateSchema,
  adminSocialLinksReorderSchema,
  adminSocialLinkUpdateSchema,
  auditLogFilterQuerySchema,
  projectMediaAttachSchema,
  socialProviderSchema,
  uuidSchema,
  type AdminCertificationCreate,
  type AdminCertificationUpdate,
  type AdminEducationUpdate,
  type AdminExperienceCreate,
  type AdminExperienceUpdate,
  type AdminProfileUpdate,
  type AdminProjectCreate,
  type AdminProjectUpdate,
  type AdminSkillCreate,
  type AdminSkillUpdate,
  type AdminSocialLinkCreate,
  type AdminSocialLinksReorder,
  type AdminSocialLinkUpdate,
  type AuditLogFilterQuery,
  type ProjectMediaAttachRequest,
} from '@portfolio/shared';
import { z } from 'zod';
import {
  clearSessionCookie,
  type AuthenticatedAdminContext,
  type createAuthMiddleware,
} from '../../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { ConflictError, NotFoundError } from '../../observability/errors.js';
import type { PortfolioStore } from '../../repositories/portfolioStore.js';
import type { ApiEnv } from '../../config/env.js';
import type { RuntimeFlagController } from '../../config/runtimeFlags.js';
import type { EmailProvider } from '../../integrations/emailProvider.js';
import type { GmailProvider } from '../../integrations/gmailProvider.js';
import type { IdentityProvider } from '../../integrations/identityProvider.js';
import type { StorageProvider } from '../../integrations/r2Storage.js';
import type { TurnstileVerifier } from '../../integrations/turnstile.js';
import { createGmailAdminRoutes } from './gmail.routes.js';
import { createMailAdminRoutes } from './mail.routes.js';
import { createMediaAdminRoutes } from './media.routes.js';
import { createOpsAdminRoutes } from './ops.routes.js';

export function createAdminRouter(deps: {
  env: ApiEnv;
  store: PortfolioStore;
  storage: StorageProvider;
  emailProvider: EmailProvider;
  gmailProvider: GmailProvider;
  identityProvider: IdentityProvider;
  turnstile: TurnstileVerifier;
  authMiddleware: ReturnType<typeof createAuthMiddleware>;
  runtimeFlags?: RuntimeFlagController | undefined;
}) {
  const router = Router();

  // Every /v1/admin/* route requires a verified OTP-backed application session + CSRF/Origin check on mutations.
  router.use(deps.authMiddleware.requireAdminSession);
  router.use(deps.authMiddleware.requireCsrfAndOrigin);

  router.get('/overview', async (_req: Request, res: Response) => {
    const overview = await deps.store.getAdminOverview();
    res.status(200).json({ data: overview });
  });

  // Sessions & Security Management
  router.get('/sessions', async (_req: Request, res: Response) => {
    const ctx = res.locals.adminContext as AuthenticatedAdminContext;
    const rows = await deps.store.listAdminSessions(ctx.adminId);
    res.status(200).json({
      data: {
        items: rows.map((s) => ({
          id: s.sessionId,
          userAgentSummary: s.userAgentSummary,
          lastSeenAt: s.lastSeenAt.toISOString(),
          lastReauthenticatedAt: s.lastReauthenticatedAt.toISOString(),
          idleExpiresAt: s.idleExpiresAt.toISOString(),
          absoluteExpiresAt: s.absoluteExpiresAt.toISOString(),
          revokedAt: s.revokedAt?.toISOString() ?? null,
          createdAt: s.createdAt.toISOString(),
          isCurrent: s.sessionId === ctx.sessionId,
        })),
      },
    });
  });

  router.delete(
    '/sessions/:id',
    validateParams(z.object({ id: uuidSchema })),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const { id } = res.locals.validatedParams as { id: string };
      const revoked = await deps.store.revokeSessionById(ctx.adminId, id, 'manual_revoke');
      if (!revoked) {
        throw new NotFoundError('SESSION_NOT_FOUND', 'Active session not found');
      }
      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.session.revoked',
        targetType: 'admin_sessions',
        targetId: id,
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
      });
      if (id === ctx.sessionId) {
        clearSessionCookie(res, deps.env);
      }
      res.status(200).json({ data: { revoked: true } });
    },
  );

  router.post('/sessions/revoke-others', async (_req: Request, res: Response) => {
    const ctx = res.locals.adminContext as AuthenticatedAdminContext;
    const count = await deps.store.revokeOtherSessions(
      ctx.adminId,
      ctx.sessionId,
      'revoke_other_sessions',
    );
    await deps.store.appendAuditLog({
      actorAdminId: ctx.adminId,
      sessionId: ctx.sessionId,
      action: 'admin.sessions.revoked_others',
      targetType: 'admin_sessions',
      result: 'success',
      requestId: (res.locals.requestId as string) ?? null,
      metadata: { count },
    });
    res.status(200).json({ data: { revokedCount: count } });
  });

  router.post(
    '/sessions/revoke-all',
    deps.authMiddleware.requireFreshReauth,
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const count = await deps.store.revokeAllSessions(ctx.adminId, 'global_revoke_all');
      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.sessions.revoked_all',
        targetType: 'admin_sessions',
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
        metadata: { count },
      });
      clearSessionCookie(res, deps.env);
      res.status(200).json({ data: { revokedCount: count } });
    },
  );

  router.get(
    '/audit-logs',
    validateQuery(auditLogFilterQuerySchema),
    async (_req: Request, res: Response) => {
      const q = res.locals.validatedQuery as AuditLogFilterQuery;
      const items = await deps.store.listAuditLogsFiltered({
        ...(q.action ? { action: q.action } : {}),
        ...(q.targetType ? { targetType: q.targetType } : {}),
        result: q.result,
        ...(q.search ? { search: q.search } : {}),
        limit: q.limit,
      });
      res.status(200).json({ data: { items } });
    },
  );

  // Projects CMS
  router.get('/projects', async (_req: Request, res: Response) => {
    const items = await deps.store.listAdminProjects();
    res.status(200).json({ data: { items } });
  });

  router.get(
    '/projects/:id',
    validateParams(z.object({ id: uuidSchema })),
    async (_req: Request, res: Response) => {
      const { id } = res.locals.validatedParams as { id: string };
      const project = await deps.store.getAdminProjectById(id);
      if (!project) {
        throw new NotFoundError('PROJECT_NOT_FOUND', 'Project not found');
      }
      res.status(200).json({ data: { project } });
    },
  );

  router.delete(
    '/projects/:id',
    validateParams(z.object({ id: uuidSchema })),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const { id } = res.locals.validatedParams as { id: string };
      const deleted = await deps.store.deleteAdminProject(id);
      if (!deleted) {
        throw new NotFoundError('PROJECT_NOT_FOUND', 'Project not found');
      }
      await deps.store.enqueueOutboxEvent({
        eventType: 'cms.revalidated',
        aggregateType: 'projects',
        aggregateId: id,
        idempotencyKey: `cms.revalidated:project:del:${id}:${Date.now()}`,
        payload: { scope: 'projects' },
      });
      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.project.deleted',
        targetType: 'projects',
        targetId: id,
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(200).json({ data: { deleted: true } });
    },
  );

  router.get(
    '/projects/:id/revisions',
    validateParams(z.object({ id: uuidSchema })),
    async (_req: Request, res: Response) => {
      const { id } = res.locals.validatedParams as { id: string };
      const items = await deps.store.listProjectRevisions(id);
      res.status(200).json({ data: { items } });
    },
  );

  router.post(
    '/projects',
    validateBody(adminProjectCreateSchema),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const body = res.locals.validatedBody as AdminProjectCreate;
      const project = await deps.store.createAdminProject(body);
      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.project.created',
        targetType: 'projects',
        targetId: String(project.id),
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(201).json({ data: { project } });
    },
  );

  router.post(
    '/projects/:id/duplicate',
    validateParams(z.object({ id: uuidSchema })),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const { id } = res.locals.validatedParams as { id: string };
      const project = await deps.store.duplicateAdminProject(id);
      if (!project) {
        throw new NotFoundError('PROJECT_NOT_FOUND', 'Project not found');
      }
      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.project.duplicated',
        targetType: 'projects',
        targetId: String(project.id),
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
        metadata: { sourceProjectId: id },
      });
      res.status(201).json({ data: { project } });
    },
  );

  router.patch(
    '/projects/reorder',
    validateBody(adminProjectReorderSchema),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const body = res.locals.validatedBody as { items: Array<{ id: string; sortOrder: number }> };
      await deps.store.reorderAdminProjects(body.items);
      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.project.reordered',
        targetType: 'projects',
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(200).json({ data: { reordered: true } });
    },
  );

  router.patch(
    '/projects/:id',
    validateParams(z.object({ id: uuidSchema })),
    validateBody(adminProjectUpdateSchema),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const { id } = res.locals.validatedParams as { id: string };
      const body = res.locals.validatedBody as AdminProjectUpdate;
      const project = await deps.store.updateAdminProject(id, body);
      if (!project) {
        throw new ConflictError('VERSION_CONFLICT', 'Project not found or version mismatch');
      }
      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.project.updated',
        targetType: 'projects',
        targetId: id,
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(200).json({ data: { project } });
    },
  );

  router.delete(
    '/projects/:id',
    validateParams(z.object({ id: uuidSchema })),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const { id } = res.locals.validatedParams as { id: string };
      const deleted = await deps.store.deleteAdminProject(id);
      if (!deleted) {
        throw new NotFoundError('PROJECT_NOT_FOUND', 'Project not found');
      }
      await deps.store.enqueueOutboxEvent({
        eventType: 'cms.revalidated',
        aggregateType: 'projects',
        aggregateId: id,
        idempotencyKey: `cms.revalidated:project:del:${id}:${Date.now()}`,
        payload: { scope: 'projects' },
      });
      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.project.deleted',
        targetType: 'projects',
        targetId: id,
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(200).json({ data: { deleted: true } });
    },
  );

  router.post(
    '/projects/:id/publish',
    validateParams(z.object({ id: uuidSchema })),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const { id } = res.locals.validatedParams as { id: string };
      const published = await deps.store.publishAdminProject(id, ctx.adminId, 'Admin publish');
      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.project.published',
        targetType: 'projects',
        targetId: id,
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
        metadata: { version: published.newVersion },
      });
      res.status(200).json({ data: published });
    },
  );

  router.get(
    '/projects/:id/media',
    validateParams(z.object({ id: uuidSchema })),
    async (_req: Request, res: Response) => {
      const { id } = res.locals.validatedParams as { id: string };
      const items = await deps.store.listProjectMedia(id);
      res.status(200).json({ data: { items } });
    },
  );

  router.post(
    '/projects/:id/media',
    validateParams(z.object({ id: uuidSchema })),
    validateBody(projectMediaAttachSchema),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const { id } = res.locals.validatedParams as { id: string };
      const body = res.locals.validatedBody as ProjectMediaAttachRequest;
      const link = await deps.store.attachProjectMedia(id, body);
      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.project_media.attached',
        targetType: 'project_media',
        targetId: String(link.id),
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(201).json({ data: { projectMedia: link } });
    },
  );

  router.delete(
    '/projects/:id/media/:mediaAssetId',
    validateParams(z.object({ id: uuidSchema, mediaAssetId: uuidSchema })),
    async (req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const { id, mediaAssetId } = res.locals.validatedParams as {
        id: string;
        mediaAssetId: string;
      };
      const role = typeof req.query.role === 'string' && req.query.role ? req.query.role : 'cover';
      const deleted = await deps.store.detachProjectMedia(id, mediaAssetId, role);
      if (!deleted) {
        throw new NotFoundError('PROJECT_MEDIA_NOT_FOUND', 'Project media link not found');
      }
      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.project_media.detached',
        targetType: 'project_media',
        targetId: mediaAssetId,
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(200).json({ data: { detached: true } });
    },
  );

  router.use(
    createMediaAdminRoutes({
      env: deps.env,
      store: deps.store,
      storage: deps.storage,
    }),
  );

  router.use(
    createMailAdminRoutes({
      env: deps.env,
      store: deps.store,
      emailProvider: deps.emailProvider,
      storage: deps.storage,
      runtimeFlags: deps.runtimeFlags,
    }),
  );

  router.use(
    createOpsAdminRoutes({
      env: deps.env,
      store: deps.store,
      storage: deps.storage,
      emailProvider: deps.emailProvider,
      gmailProvider: deps.gmailProvider,
      identityProvider: deps.identityProvider,
      turnstile: deps.turnstile,
      authMiddleware: deps.authMiddleware,
      runtimeFlags: deps.runtimeFlags,
    }),
  );

  router.use(
    createGmailAdminRoutes({
      env: deps.env,
      store: deps.store,
      gmailProvider: deps.gmailProvider,
    }),
  );

  // Experience CMS
  router.get('/experiences', async (_req: Request, res: Response) => {
    const items = await deps.store.listAdminExperiences();
    res.status(200).json({ data: { items } });
  });

  router.post(
    '/experiences',
    validateBody(adminExperienceCreateSchema),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const body = res.locals.validatedBody as AdminExperienceCreate;
      const experience = await deps.store.createAdminExperience(body);
      await deps.store.enqueueOutboxEvent({
        eventType: 'cms.revalidated',
        aggregateType: 'experiences',
        aggregateId: String(experience.id),
        idempotencyKey: `cms.revalidated:exp:${experience.id}:${Date.now()}`,
        payload: { scope: 'experience' },
      });
      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.experience.created',
        targetType: 'experiences',
        targetId: String(experience.id),
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(201).json({ data: { experience } });
    },
  );

  router.patch(
    '/experiences/:id',
    validateParams(z.object({ id: uuidSchema })),
    validateBody(adminExperienceUpdateSchema),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const { id } = res.locals.validatedParams as { id: string };
      const body = res.locals.validatedBody as AdminExperienceUpdate;
      const experience = await deps.store.updateAdminExperience(id, body);
      if (!experience) {
        throw new ConflictError('VERSION_CONFLICT', 'Experience not found or version mismatch');
      }
      await deps.store.enqueueOutboxEvent({
        eventType: 'cms.revalidated',
        aggregateType: 'experiences',
        aggregateId: id,
        idempotencyKey: `cms.revalidated:exp:${id}:${experience.version}`,
        payload: { scope: 'experience' },
      });
      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.experience.updated',
        targetType: 'experiences',
        targetId: id,
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(200).json({ data: { experience } });
    },
  );

  router.delete(
    '/experiences/:id',
    validateParams(z.object({ id: uuidSchema })),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const { id } = res.locals.validatedParams as { id: string };
      const deleted = await deps.store.deleteAdminExperience(id);
      if (!deleted) {
        throw new NotFoundError('EXPERIENCE_NOT_FOUND', 'Experience record not found');
      }
      await deps.store.enqueueOutboxEvent({
        eventType: 'cms.revalidated',
        aggregateType: 'experiences',
        aggregateId: id,
        idempotencyKey: `cms.revalidated:exp:del:${id}:${Date.now()}`,
        payload: { scope: 'experience' },
      });
      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.experience.deleted',
        targetType: 'experiences',
        targetId: id,
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(200).json({ data: { deleted: true } });
    },
  );

  // Certifications & Learning Paths CMS
  router.get('/certifications', async (_req: Request, res: Response) => {
    const items = await deps.store.listAdminCertifications();
    res.status(200).json({ data: { items } });
  });

  router.post(
    '/certifications',
    validateBody(adminCertificationCreateSchema),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const body = res.locals.validatedBody as AdminCertificationCreate;
      const certification = await deps.store.createAdminCertification(body);
      await deps.store.enqueueOutboxEvent({
        eventType: 'cms.revalidated',
        aggregateType: 'certifications',
        aggregateId: String(certification.id),
        idempotencyKey: `cms.revalidated:cert:${certification.id}:${Date.now()}`,
        payload: { scope: 'certifications' },
      });
      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.certification.created',
        targetType: 'certifications',
        targetId: String(certification.id),
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(201).json({ data: { certification } });
    },
  );

  router.patch(
    '/certifications/:id',
    validateParams(z.object({ id: uuidSchema })),
    validateBody(adminCertificationUpdateSchema),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const { id } = res.locals.validatedParams as { id: string };
      const body = res.locals.validatedBody as AdminCertificationUpdate;
      const certification = await deps.store.updateAdminCertification(id, body);
      if (!certification) {
        throw new ConflictError('VERSION_CONFLICT', 'Certification not found or version mismatch');
      }
      await deps.store.enqueueOutboxEvent({
        eventType: 'cms.revalidated',
        aggregateType: 'certifications',
        aggregateId: id,
        idempotencyKey: `cms.revalidated:cert:${id}:${certification.version}`,
        payload: { scope: 'certifications' },
      });
      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.certification.updated',
        targetType: 'certifications',
        targetId: id,
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(200).json({ data: { certification } });
    },
  );

  router.delete(
    '/certifications/:id',
    validateParams(z.object({ id: uuidSchema })),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const { id } = res.locals.validatedParams as { id: string };
      const deleted = await deps.store.deleteAdminCertification(id);
      if (!deleted) {
        throw new NotFoundError('CERTIFICATION_NOT_FOUND', 'Certification not found');
      }
      await deps.store.enqueueOutboxEvent({
        eventType: 'cms.revalidated',
        aggregateType: 'certifications',
        aggregateId: id,
        idempotencyKey: `cms.revalidated:cert:del:${id}:${Date.now()}`,
        payload: { scope: 'certifications' },
      });
      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.certification.deleted',
        targetType: 'certifications',
        targetId: id,
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(200).json({ data: { deleted: true } });
    },
  );

  // Profile, Education & Skills CMS
  router.get('/profile', async (_req: Request, res: Response) => {
    const bundle = await deps.store.getAdminProfileBundle();
    if (!bundle) {
      throw new NotFoundError('PROFILE_NOT_FOUND', 'Primary profile record not found');
    }
    res.status(200).json({ data: bundle });
  });

  router.patch(
    '/profile',
    validateBody(adminProfileUpdateSchema),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const body = res.locals.validatedBody as AdminProfileUpdate;
      const profile = await deps.store.updateAdminProfile(body);
      if (!profile) {
        throw new ConflictError('VERSION_CONFLICT', 'Profile version conflict');
      }
      await deps.store.enqueueOutboxEvent({
        eventType: 'cms.revalidated',
        aggregateType: 'profile',
        aggregateId: String(profile.id),
        idempotencyKey: `cms.revalidated:profile:${profile.version}`,
        payload: { scope: 'profile' },
      });
      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.profile.updated',
        targetType: 'profile',
        targetId: String(profile.id),
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(200).json({ data: { profile } });
    },
  );

  router.patch(
    '/education/:id',
    validateParams(z.object({ id: uuidSchema })),
    validateBody(adminEducationUpdateSchema),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const { id } = res.locals.validatedParams as { id: string };
      const body = res.locals.validatedBody as AdminEducationUpdate;
      const education = await deps.store.updateAdminEducation(id, body);
      if (!education) {
        throw new NotFoundError('EDUCATION_NOT_FOUND', 'Education record not found');
      }
      await deps.store.enqueueOutboxEvent({
        eventType: 'cms.revalidated',
        aggregateType: 'education',
        aggregateId: id,
        idempotencyKey: `cms.revalidated:edu:${id}:${Date.now()}`,
        payload: { scope: 'profile' },
      });
      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.education.updated',
        targetType: 'education',
        targetId: id,
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(200).json({ data: { education } });
    },
  );

  router.post(
    '/skills',
    validateBody(adminSkillCreateSchema),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const body = res.locals.validatedBody as AdminSkillCreate;
      const skill = await deps.store.createAdminSkill(body);
      await deps.store.enqueueOutboxEvent({
        eventType: 'cms.revalidated',
        aggregateType: 'skills',
        aggregateId: String(skill.id),
        idempotencyKey: `cms.revalidated:skill:${skill.id}:${Date.now()}`,
        payload: { scope: 'profile' },
      });
      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.skill.created',
        targetType: 'skills',
        targetId: String(skill.id),
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(201).json({ data: { skill } });
    },
  );

  router.patch(
    '/skills/:id',
    validateParams(z.object({ id: uuidSchema })),
    validateBody(adminSkillUpdateSchema),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const { id } = res.locals.validatedParams as { id: string };
      const body = res.locals.validatedBody as AdminSkillUpdate;
      const skill = await deps.store.updateAdminSkill(id, body);
      if (!skill) {
        throw new NotFoundError('SKILL_NOT_FOUND', 'Skill not found');
      }
      await deps.store.enqueueOutboxEvent({
        eventType: 'cms.revalidated',
        aggregateType: 'skills',
        aggregateId: id,
        idempotencyKey: `cms.revalidated:skill:${id}:${Date.now()}`,
        payload: { scope: 'profile' },
      });
      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.skill.updated',
        targetType: 'skills',
        targetId: id,
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(200).json({ data: { skill } });
    },
  );

  router.delete(
    '/skills/:id',
    validateParams(z.object({ id: uuidSchema })),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const { id } = res.locals.validatedParams as { id: string };
      const deleted = await deps.store.deleteAdminSkill(id);
      if (!deleted) {
        throw new NotFoundError('SKILL_NOT_FOUND', 'Skill not found');
      }
      await deps.store.enqueueOutboxEvent({
        eventType: 'cms.revalidated',
        aggregateType: 'skills',
        aggregateId: id,
        idempotencyKey: `cms.revalidated:skill:del:${id}:${Date.now()}`,
        payload: { scope: 'profile' },
      });
      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.skill.deleted',
        targetType: 'skills',
        targetId: id,
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(200).json({ data: { deleted: true } });
    },
  );

  // Social Links & Site Settings
  router.get('/social-links', async (_req: Request, res: Response) => {
    const items = await deps.store.listAdminSocialLinks();
    res.status(200).json({ data: { items } });
  });

  router.post(
    '/social-links',
    validateBody(adminSocialLinkCreateSchema),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const body = res.locals.validatedBody as AdminSocialLinkCreate;
      const created = await deps.store.createAdminSocialLink(body);
      await deps.store.enqueueOutboxEvent({
        eventType: 'cms.revalidated',
        aggregateType: 'social_links',
        aggregateId: body.provider,
        idempotencyKey: `cms.revalidated:social:add:${body.provider}:${Date.now()}`,
        payload: { scope: 'social_links' },
      });
      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.social_link.created',
        targetType: 'social_links',
        targetId: body.provider,
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(201).json({ data: { socialLink: created } });
    },
  );

  router.put(
    '/social-links',
    validateBody(adminSocialLinkUpdateSchema),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const body = res.locals.validatedBody as AdminSocialLinkUpdate;
      const updated = await deps.store.updateAdminSocialLink(body);
      await deps.store.enqueueOutboxEvent({
        eventType: 'cms.revalidated',
        aggregateType: 'social_links',
        aggregateId: body.provider,
        idempotencyKey: `cms.revalidated:social:${body.provider}:${Date.now()}`,
        payload: { scope: 'social_links' },
      });
      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.social_link.updated',
        targetType: 'social_links',
        targetId: body.provider,
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(200).json({ data: { socialLink: updated } });
    },
  );

  router.delete(
    '/social-links/:provider',
    validateParams(z.object({ provider: socialProviderSchema })),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const { provider } = res.locals.validatedParams as { provider: string };
      const deleted = await deps.store.deleteAdminSocialLink(provider);
      if (!deleted) {
        throw new NotFoundError('SOCIAL_LINK_NOT_FOUND', 'Social link slot not found');
      }
      await deps.store.enqueueOutboxEvent({
        eventType: 'cms.revalidated',
        aggregateType: 'social_links',
        aggregateId: provider,
        idempotencyKey: `cms.revalidated:social:del:${provider}:${Date.now()}`,
        payload: { scope: 'social_links' },
      });
      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.social_link.deleted',
        targetType: 'social_links',
        targetId: provider,
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(200).json({ data: { deleted: true } });
    },
  );

  router.patch(
    '/social-links/reorder',
    validateBody(adminSocialLinksReorderSchema),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const body = res.locals.validatedBody as AdminSocialLinksReorder;
      await deps.store.reorderAdminSocialLinks(body.items);
      await deps.store.enqueueOutboxEvent({
        eventType: 'cms.revalidated',
        aggregateType: 'social_links',
        aggregateId: 'all',
        idempotencyKey: `cms.revalidated:social:reorder:${Date.now()}`,
        payload: { scope: 'social_links' },
      });
      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.social_links.reordered',
        targetType: 'social_links',
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
      });
      res.status(200).json({ data: { reordered: true } });
    },
  );

  router.get('/settings', async (_req: Request, res: Response) => {
    const settings = await deps.store.getAdminSiteSettings();
    const live = deps.runtimeFlags?.get();
    res.status(200).json({
      data: live
        ? {
            ...settings,
            runtimeControls: {
              resendInboundEnabled: live.resendInboundEnabled,
              gmailIntegrationEnabled: live.gmailIntegrationEnabled,
              crossSiteCookieMode: live.crossSiteCookieMode,
              inlineOutboxPoller: live.inlineOutboxPoller,
            },
            analyticsConfig: {
              enabled: live.analyticsEnabled,
              respectDnt: live.respectDnt,
            },
          }
        : settings,
    });
  });

  router.patch(
    '/settings',
    validateBody(adminSiteSettingsUpdateSchema),
    async (_req: Request, res: Response) => {
      const ctx = res.locals.adminContext as AuthenticatedAdminContext;
      const body = res.locals.validatedBody as {
        availability?: { enabled: boolean; label: string };
        emailAck?: { enabled: boolean };
        announcement?: { enabled: boolean; text: string; href: string };
        runtimeControls?: {
          resendInboundEnabled: boolean;
          gmailIntegrationEnabled: boolean;
          crossSiteCookieMode: boolean;
          inlineOutboxPoller: boolean;
        };
        analyticsConfig?: {
          enabled: boolean;
          respectDnt: boolean;
        };
      };
      const updated = await deps.store.updateAdminSiteSettings(body);
      if (deps.runtimeFlags) {
        deps.runtimeFlags.update({
          ...(body.runtimeControls ?? {}),
          ...(body.analyticsConfig
            ? {
                analyticsEnabled: body.analyticsConfig.enabled,
                respectDnt: body.analyticsConfig.respectDnt,
              }
            : {}),
        });
      }
      await deps.store.enqueueOutboxEvent({
        eventType: 'site_settings.updated',
        aggregateType: 'site_settings',
        aggregateId: 'site_settings',
        idempotencyKey: `site_settings.updated:${Date.now()}`,
        payload: { keys: Object.keys(body) },
      });
      await deps.store.appendAuditLog({
        actorAdminId: ctx.adminId,
        sessionId: ctx.sessionId,
        action: 'admin.settings.updated',
        targetType: 'site_settings',
        result: 'success',
        requestId: (res.locals.requestId as string) ?? null,
        metadata: { keys: Object.keys(body) },
      });
      res.status(200).json({ data: updated });
    },
  );

  return router;
}
