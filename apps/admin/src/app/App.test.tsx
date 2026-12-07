import { QueryClient } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setCsrfToken } from '../lib/apiClient.js';
import { App } from './App.js';

function makeJsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Admin Phase 5 Auth Gate & Connected CMS', () => {
  beforeEach(() => {
    setCsrfToken(null);
    window.localStorage.removeItem('0xchandru_admin_ui_hint_v1');
    window.history.pushState({}, '', '/');
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('enforces mandatory password -> 8-digit email OTP flow when unauthenticated', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/v1/auth/session')) {
        return makeJsonResponse({ status: 401, code: 'UNAUTHENTICATED' }, 401);
      }
      if (url.endsWith('/v1/auth/login')) {
        return makeJsonResponse({
          data: {
            challengeId: '11111111-1111-4111-8111-111111111111',
            expiresAt: new Date(Date.now() + 600_000).toISOString(),
            resendCooldownSeconds: 60,
            otpDeliveryStatus: 'sent',
            message: 'Verification code sent to your verified email address.',
          },
        });
      }
      return makeJsonResponse({ data: {} });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <App queryClient={new QueryClient({ defaultOptions: { queries: { retry: false } } })} />,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /0xchandru Admin Console/i })).toBeTruthy();
    });

    expect(screen.getByText(/Email OTP Always ON/i)).toBeTruthy();
    const emailInput = screen.getByLabelText(/Admin Email/i);
    expect(emailInput.getAttribute('placeholder')).toBe('Enter administrator email');
    fireEvent.change(emailInput, {
      target: { value: 'chandraprakash.codes@gmail.com' },
    });
    fireEvent.change(screen.getByLabelText(/Password/i), {
      target: { value: 'CorrectHorseBatteryStaple123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Continue to Email OTP/i }));

    await waitFor(() => {
      expect(screen.getByLabelText(/8-Digit Verification Code/i)).toBeTruthy();
    });
    expect(screen.queryByRole('heading', { name: /Published Projects/i })).toBeNull();
  });

  it('renders Overview, Site Controls availability toggle, and attaches X-CSRF-Token on mutations', async () => {
    let savedAvailability = { enabled: false, label: 'Open to Full-Stack Opportunities' };

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method || 'GET').toUpperCase();
      const headers = new Headers(init?.headers);

      if (url.endsWith('/v1/auth/session')) {
        return makeJsonResponse({
          data: {
            authenticated: true,
            csrfToken: 'csrf_test_token_123',
            session: {
              sessionId: '22222222-2222-4222-8222-222222222222',
              adminId: '11111111-1111-4111-8111-111111111111',
              email: 'chandraprakash.codes@gmail.com',
              displayName: 'Chandraprakash C',
              createdAt: new Date().toISOString(),
              lastSeenAt: new Date().toISOString(),
              lastReauthenticatedAt: new Date().toISOString(),
              idleExpiresAt: new Date(Date.now() + 3600_000).toISOString(),
              absoluteExpiresAt: new Date(Date.now() + 86400_000).toISOString(),
            },
          },
        });
      }
      if (url.endsWith('/v1/admin/overview')) {
        return makeJsonResponse({
          data: {
            counts: {
              publishedProjects: 1,
              draftProjects: 2,
              featuredProjects: 1,
              publishedExperiences: 0,
              publishedCertifications: 4,
              unreadEnquiries: 0,
              publicMediaBytes: 0,
              deadLetterJobs: 0,
            },
            availability: savedAvailability,
          },
        });
      }
      if (url.endsWith('/v1/health')) {
        return makeJsonResponse({ status: 'ok', timestamp: new Date().toISOString() });
      }
      if (url.endsWith('/v1/admin/audit-logs')) {
        return makeJsonResponse({ data: { items: [] } });
      }
      if (url.endsWith('/v1/admin/settings') && method === 'GET') {
        return makeJsonResponse({
          data: {
            availability: savedAvailability,
            emailAck: { enabled: true },
            announcement: { enabled: false, text: '', href: '' },
          },
        });
      }
      if (url.endsWith('/v1/admin/settings') && method === 'PATCH') {
        expect(headers.get('X-CSRF-Token')).toBe('csrf_test_token_123');
        const body = JSON.parse(String(init?.body)) as {
          availability?: { enabled: boolean; label: string };
        };
        if (body.availability) savedAvailability = body.availability;
        return makeJsonResponse({
          data: {
            availability: savedAvailability,
            emailAck: { enabled: true },
            announcement: { enabled: false, text: '', href: '' },
          },
        });
      }
      if (url.includes('/v1/admin/media')) {
        return makeJsonResponse({
          data: {
            items: [],
            usage: {
              totalReadyBytes: 0,
              publicBytes: 0,
              privateBytes: 0,
              totalAssets: 0,
              abandonedIntents: 0,
              quotaBytes: 1024 * 1024 * 1024,
            },
            storageConfigured: false,
            publicBaseUrl: 'https://media.chandraprakash.me',
          },
        });
      }
      if (url.endsWith('/v1/admin/resumes')) {
        return makeJsonResponse({ data: { items: [] } });
      }
      return makeJsonResponse({ data: {} });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <App queryClient={new QueryClient({ defaultOptions: { queries: { retry: false } } })} />,
    );

    await waitFor(
      () => {
        expect(screen.getByText(/Published Projects/i)).toBeTruthy();
      },
      { timeout: 4000 },
    );
    expect(screen.getByText(/OFF \(Hidden on public site\)/i)).toBeTruthy();

    fireEvent.click(screen.getAllByRole('link', { name: /Site Controls/i })[0]!);

    await waitFor(
      () => {
        expect(screen.getByLabelText(/Display availability indicator/i)).toBeTruthy();
      },
      { timeout: 4000 },
    );

    fireEvent.click(screen.getByLabelText(/Display availability indicator/i));
    fireEvent.click(screen.getByRole('button', { name: /Save & Publish Controls/i }));

    await waitFor(() => {
      expect(screen.getByText(/Public Pill Active/i)).toBeTruthy();
    });

    // Verify icon-only Light / Dark theme toggle button updates data-theme without text label
    const themeToggle = screen.getByRole('button', { name: /Switch to (light|dark) mode/i });
    expect(themeToggle.textContent).toBe('');
    const initialTheme = document.documentElement.dataset.theme;
    fireEvent.click(themeToggle);
    expect(document.documentElement.dataset.theme).not.toBe(initialTheme);

    // Navigate to Media Library and verify honest unconfigured R2 notice, Filter Drawer, & FormSheet dirty guard
    fireEvent.click(screen.getAllByRole('link', { name: /Media Library/i })[0]!);
    await waitFor(
      () => {
        expect(screen.getByText(/Cloudflare R2 credentials not configured/i)).toBeTruthy();
      },
      { timeout: 4000 },
    );
    expect(screen.getByText(/R2 Disabled/i)).toBeTruthy();

    // Test smooth inline Filter Drawer opening directly beneath the toolbar
    fireEvent.click(screen.getByRole('button', { name: /Filter media assets/i }));
    const filterRegion = await screen.findByRole('region', { name: /Filter Media Library/i });
    expect(filterRegion.getAttribute('aria-hidden')).toBe('false');
    expect(screen.queryByRole('dialog', { name: /Filter Media Library/i })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Apply & Done/i }));
    expect(filterRegion.getAttribute('aria-hidden')).toBe('true');

    // Open Upload dialog -> click outside unmodified closes directly
    fireEvent.click(screen.getAllByRole('button', { name: /Upload Media/i })[0]!);
    const dialog = await screen.findByRole('dialog', { name: /Upload Media to R2/i });
    fireEvent.click(dialog);
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /Upload Media to R2/i })).toBeNull();
    });

    // Open Upload dialog -> modify Alt Text -> click outside triggers Stay / Leave guard
    fireEvent.click(screen.getAllByRole('button', { name: /Upload Media/i })[0]!);
    await screen.findByRole('dialog', { name: /Upload Media to R2/i });
    fireEvent.change(screen.getByPlaceholderText(/Descriptive alt text/i), {
      target: { value: 'Unsaved architecture diagram' },
    });
    fireEvent.click(screen.getByRole('dialog', { name: /Upload Media to R2/i }));
    await waitFor(() => {
      expect(screen.getByRole('alertdialog', { name: /Discard unsaved changes/i })).toBeTruthy();
    });
    // Stay keeps form open
    fireEvent.click(screen.getByRole('button', { name: /^Stay$/i }));
    expect(screen.queryByRole('alertdialog', { name: /Discard unsaved changes/i })).toBeNull();
    expect(screen.getByRole('dialog', { name: /Upload Media to R2/i })).toBeTruthy();
    // Click outside again -> Leave discards and closes
    fireEvent.click(screen.getByRole('dialog', { name: /Upload Media to R2/i }));
    fireEvent.click(await screen.findByRole('button', { name: /^Leave$/i }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /Upload Media to R2/i })).toBeNull();
    });
  }, 15_000);

  it('keeps user out of false login loop during transient 503 API redeploy and auto-recovers on CSRF refresh', async () => {
    let apiAlive = false;
    let csrfTokenCurrent = 'csrf_stale_before_deploy';

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const headers = new Headers(init?.headers);

      if (url.endsWith('/v1/auth/session')) {
        if (!apiAlive) {
          return makeJsonResponse({ status: 503, detail: 'Deploying new revision' }, 503);
        }
        return makeJsonResponse({
          data: {
            authenticated: true,
            csrfToken: csrfTokenCurrent,
            session: {
              sessionId: '22222222-2222-4222-8222-222222222222',
              adminId: '11111111-1111-4111-8111-111111111111',
              email: 'admin@example.com',
              displayName: 'Chandraprakash C',
              createdAt: new Date().toISOString(),
              lastSeenAt: new Date().toISOString(),
              lastReauthenticatedAt: new Date().toISOString(),
              idleExpiresAt: new Date(Date.now() + 3600_000).toISOString(),
              absoluteExpiresAt: new Date(Date.now() + 86400_000).toISOString(),
            },
          },
        });
      }
      if (url.endsWith('/v1/auth/csrf')) {
        csrfTokenCurrent = 'csrf_fresh_after_deploy';
        return makeJsonResponse({ data: { csrfToken: csrfTokenCurrent } });
      }
      if (url.endsWith('/v1/admin/overview')) {
        return makeJsonResponse({
          data: {
            counts: {
              publishedProjects: 0,
              draftProjects: 0,
              featuredProjects: 0,
              publishedExperiences: 0,
              publishedCertifications: 0,
              unreadEnquiries: 0,
              publicMediaBytes: 0,
              deadLetterJobs: 0,
            },
            availability: { enabled: false, label: 'Off' },
          },
        });
      }
      if (url.endsWith('/v1/health')) {
        return makeJsonResponse({ status: 'ok', timestamp: new Date().toISOString() });
      }
      if (url.endsWith('/v1/admin/settings') && init?.method !== 'PATCH') {
        return makeJsonResponse({
          data: {
            availability: { enabled: false, label: 'Off' },
            emailAck: { enabled: true },
            announcement: { enabled: false, text: '', href: '' },
            runtimeControls: {
              resendInboundEnabled: true,
              gmailIntegrationEnabled: false,
              crossSiteCookieMode: false,
              inlineOutboxPoller: false,
            },
          },
        });
      }
      if (url.endsWith('/v1/admin/settings') && init?.method === 'PATCH') {
        if (headers.get('X-CSRF-Token') !== 'csrf_fresh_after_deploy') {
          return makeJsonResponse({ status: 403, code: 'CSRF_INVALID', detail: 'Stale CSRF' }, 403);
        }
        return makeJsonResponse({
          data: {
            availability: { enabled: true, label: 'Open' },
            emailAck: { enabled: true },
            announcement: { enabled: false, text: '', href: '' },
            runtimeControls: {
              resendInboundEnabled: true,
              gmailIntegrationEnabled: false,
              crossSiteCookieMode: false,
              inlineOutboxPoller: false,
            },
          },
        });
      }
      return makeJsonResponse({ data: { items: [] } });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App queryClient={new QueryClient()} />);

    await waitFor(() => {
      expect(screen.getByText(/Reconnecting to Admin API/i)).toBeTruthy();
    });
    // Must NOT dump user back onto password login screen during temporary 503
    expect(screen.queryByRole('button', { name: /Continue to Email OTP/i })).toBeNull();

    // API finishes deploying; Retry recovers session seamlessly
    apiAlive = true;
    fireEvent.click(screen.getByRole('button', { name: /Retry Session Check/i }));
    await waitFor(
      () => {
        expect(screen.getByText(/Published Projects/i)).toBeTruthy();
      },
      { timeout: 4000 },
    );

    // Simulate stale CSRF on first PATCH; apiClient refreshes /v1/auth/csrf and retries once
    fireEvent.click(screen.getAllByRole('link', { name: /Site Controls/i })[0]!);
    await waitFor(
      () => {
        expect(screen.getByLabelText(/Display availability indicator/i)).toBeTruthy();
      },
      { timeout: 4000 },
    );
    fireEvent.click(screen.getByLabelText(/Display availability indicator/i));
    fireEvent.click(screen.getByRole('button', { name: /Save & Publish Controls/i }));

    await waitFor(() => {
      expect(screen.getByText(/Public Pill Active/i)).toBeTruthy();
    });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/v1/auth/csrf'),
      expect.any(Object),
    );
  });

  it('renders Left Sidebar + Overview shortcuts immediately via session hint and fails closed on 401', async () => {
    window.localStorage.setItem(
      '0xchandru_admin_ui_hint_v1',
      JSON.stringify({ displayName: 'Chandraprakash C', updatedAt: Date.now() }),
    );

    let resolveSession!: (res: Response) => void;
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/v1/auth/session')) {
        return new Promise<Response>((resolve) => {
          resolveSession = resolve;
        });
      }
      if (url.endsWith('/v1/admin/overview')) {
        return new Promise<Response>(() => {});
      }
      return Promise.resolve(makeJsonResponse({ data: { items: [] } }));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <App queryClient={new QueryClient({ defaultOptions: { queries: { retry: false } } })} />,
    );

    // Immediately on Frame 1 before /v1/auth/session resolves: Left Sidebar + Quick Shortcuts render
    expect(screen.getByRole('navigation', { name: /Admin sections/i })).toBeTruthy();
    expect(screen.getByText(/Quick Management Shortcuts/i)).toBeTruthy();

    // If background session check comes back 401, clear hint and fall back cleanly to LoginPage
    resolveSession(makeJsonResponse({ status: 401, code: 'UNAUTHENTICATED' }, 401));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /0xchandru Admin Console/i })).toBeTruthy();
    });
    expect(window.localStorage.getItem('0xchandru_admin_ui_hint_v1')).toBeNull();
  });

  it('shows instant feedback on social link reorder and rolls back cleanly if persistence fails', async () => {
    let rejectReorder!: (res: Response) => void;
    const socialItems = [
      {
        id: '11111111-1111-4111-8111-111111111101',
        provider: 'github',
        label: 'GitHub',
        url: 'https://github.com/0xchandru',
        enabled: true,
        showInHeader: true,
        showInFooter: true,
        showInContact: true,
        iconKey: 'github',
        iconUrl: null,
        sortOrder: 0,
      },
      {
        id: '11111111-1111-4111-8111-111111111102',
        provider: 'linkedin',
        label: 'LinkedIn',
        url: 'https://linkedin.com/in/0xchandru',
        enabled: true,
        showInHeader: true,
        showInFooter: true,
        showInContact: true,
        iconKey: 'linkedin',
        iconUrl: null,
        sortOrder: 1,
      },
    ];

    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/v1/auth/session')) {
        return Promise.resolve(
          makeJsonResponse({
            data: {
              authenticated: true,
              csrfToken: 'csrf_test_social',
              session: {
                adminId: '11111111-1111-4111-8111-111111111111',
                email: 'chandraprakash.codes@gmail.com',
                displayName: 'Chandraprakash C',
                sessionId: '22222222-2222-4222-8222-222222222222',
                emailVerified: true,
                idleExpiresAt: new Date(Date.now() + 600_000).toISOString(),
                absoluteExpiresAt: new Date(Date.now() + 3_600_000).toISOString(),
              },
            },
          }),
        );
      }
      if (url.endsWith('/v1/admin/overview')) {
        return Promise.resolve(
          makeJsonResponse({
            data: {
              counts: {
                publishedProjects: 1,
                featuredProjects: 1,
                publishedExperiences: 0,
                publishedCertifications: 0,
                unreadEnquiries: 0,
                publicMediaBytes: 0,
                deadLetterJobs: 0,
              },
              availability: { enabled: false, label: 'Open' },
            },
          }),
        );
      }
      if (url.endsWith('/v1/admin/social-links')) {
        return Promise.resolve(makeJsonResponse({ data: { items: socialItems } }));
      }
      if (url.endsWith('/v1/admin/social-links/reorder')) {
        return new Promise<Response>((resolve) => {
          rejectReorder = resolve;
        });
      }
      return Promise.resolve(makeJsonResponse({ data: { items: [], counts: {} } }));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <App queryClient={new QueryClient({ defaultOptions: { queries: { retry: false } } })} />,
    );

    await waitFor(
      () => {
        expect(screen.getAllByRole('link', { name: /Social Links/i }).length).toBeGreaterThan(0);
      },
      { timeout: 4000 },
    );

    fireEvent.click(screen.getAllByRole('link', { name: /Social Links/i })[0]!);
    await waitFor(
      () => {
        expect(screen.getByRole('button', { name: /Move GitHub down/i })).toBeTruthy();
      },
      { timeout: 4000 },
    );

    // Pointer dragging GitHub near its original slot shows NO slot pill & triggers NO reorder;
    // crossing LinkedIn's midpoint shows #2 placement indicator and pointerCancel aborts cleanly.
    const githubGrip = screen.getByRole('button', { name: /Drag to reorder GitHub/i });
    fireEvent.pointerDown(githubGrip, { pointerId: 11, pointerType: 'touch', clientY: 34 });
    fireEvent.pointerMove(githubGrip, { pointerId: 11, pointerType: 'touch', clientY: 50 });
    expect(screen.queryByText('#2')).toBeNull();
    fireEvent.pointerMove(githubGrip, { pointerId: 11, pointerType: 'touch', clientY: 130 });
    expect(screen.getByText('#2')).toBeTruthy();
    fireEvent.pointerCancel(githubGrip, { pointerId: 11, pointerType: 'touch' });
    expect(screen.queryByText('#2')).toBeNull();
    expect(screen.queryByText(/Display order updated/i)).toBeNull();

    // Click Move GitHub down -> instant toast & immediate DOM swap BEFORE API resolves
    fireEvent.click(screen.getByRole('button', { name: /Move GitHub down/i }));
    expect(screen.getByText(/Display order updated/i)).toBeTruthy();
    const afterInstantSwap = screen.getAllByRole('button', { name: /Move .* down/i });
    expect(afterInstantSwap[0]!.getAttribute('aria-label')).toBe('Move LinkedIn down');

    // Now simulate Supabase/API failure -> reverts order back cleanly & displays error toast
    rejectReorder(
      makeJsonResponse({ status: 500, code: 'DB_ERROR', message: 'Supabase write rejected' }, 500),
    );
    await waitFor(() => {
      expect(screen.getByText(/Failed to save order — reverted/i)).toBeTruthy();
    });
    const afterRevert = screen.getAllByRole('button', { name: /Move .* down/i });
    expect(afterRevert[0]!.getAttribute('aria-label')).toBe('Move GitHub down');
  });

  it('dismisses Gmail OAuth banner cleanly, prevents desktop reader dialog overlap, and formats HTML entities', async () => {
    window.history.pushState({}, '', '/gmail?connected=1');

    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/v1/auth/session')) {
        return Promise.resolve(
          makeJsonResponse({
            data: {
              authenticated: true,
              csrfToken: 'csrf_gmail_test',
              session: {
                adminId: '11111111-1111-4111-8111-111111111111',
                email: 'chandraprakash.codes@gmail.com',
                displayName: 'Chandraprakash C',
                sessionId: '22222222-2222-4222-8222-222222222222',
                emailVerified: true,
                idleExpiresAt: new Date(Date.now() + 600_000).toISOString(),
                absoluteExpiresAt: new Date(Date.now() + 3_600_000).toISOString(),
              },
            },
          }),
        );
      }
      if (url.endsWith('/v1/admin/gmail/status')) {
        return Promise.resolve(
          makeJsonResponse({
            data: {
              oauthConfigured: true,
              connected: true,
              accountEmail: 'chandraprakash.codes@gmail.com',
              grantedScopes: ['https://www.googleapis.com/auth/gmail.readonly'],
              capabilities: { canRead: true, canSend: true, canModify: true },
              syncState: {
                historyId: '31009',
                lastSyncedAt: new Date().toISOString(),
              },
            },
          }),
        );
      }
      if (url.endsWith('/v1/admin/gmail/messages') || url.includes('/v1/admin/gmail/messages?')) {
        return Promise.resolve(
          makeJsonResponse({
            data: {
              items: [
                {
                  id: '33333333-3333-4333-8333-333333333301',
                  threadId: '44444444-4444-4444-8444-444444444401',
                  gmailThreadId: 'th-1',
                  provider: 'gmail',
                  providerMessageId: 'pm-1',
                  direction: 'inbound',
                  fromEmail: 'Glassdoor Jobs <noreply@glassdoor.com>',
                  toEmails: ['chandraprakash.codes@gmail.com'],
                  subject: 'Senior SOC Analyst - Cyber Security',
                  previewText: 'Radware is hiring &nbsp;&nbsp;&nbsp;&nbsp; Apply now',
                  deliveryStatus: 'delivered',
                  isRead: false,
                  sentAt: null,
                  receivedAt: new Date().toISOString(),
                  createdAt: new Date().toISOString(),
                  attachmentCount: 0,
                },
              ],
            },
          }),
        );
      }
      if (url.endsWith('/v1/admin/gmail/messages/33333333-3333-4333-8333-333333333301')) {
        return Promise.resolve(
          makeJsonResponse({
            data: {
              message: {
                id: '33333333-3333-4333-8333-333333333301',
                threadId: '44444444-4444-4444-8444-444444444401',
                gmailThreadId: 'th-1',
                provider: 'gmail',
                providerMessageId: 'pm-1',
                direction: 'inbound',
                fromEmail: 'Glassdoor Jobs <noreply@glassdoor.com>',
                toEmails: ['chandraprakash.codes@gmail.com'],
                subject: 'Senior SOC Analyst - Cyber Security',
                previewText: 'Radware is hiring',
                bodyText:
                  'Radware is hiring &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;\n\n\n\nJob alert: Soc Analyst',
                sanitizedHtml: '',
                deliveryStatus: 'delivered',
                isRead: false,
                sentAt: null,
                receivedAt: new Date().toISOString(),
                createdAt: new Date().toISOString(),
                attachmentCount: 0,
                attachments: [],
                threadMessages: [],
              },
            },
          }),
        );
      }
      return Promise.resolve(makeJsonResponse({ data: { items: [] } }));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <App queryClient={new QueryClient({ defaultOptions: { queries: { retry: false } } })} />,
    );

    await waitFor(
      () => {
        expect(screen.getByText(/Gmail OAuth authorization completed/i)).toBeTruthy();
      },
      { timeout: 4000 },
    );

    // Query param cleaned from URL automatically and close button dismisses banner
    expect(window.location.search).toBe('');
    fireEvent.click(screen.getByRole('button', { name: /Dismiss notification/i }));
    expect(screen.queryByText(/Gmail OAuth authorization completed/i)).toBeNull();

    // Thread snippet and desktop reader strip &nbsp; without opening mobile FormSheet dialog
    const threadBtn = await screen.findByText(/Senior SOC Analyst - Cyber Security/i);
    expect(screen.getByText(/Radware is hiring Apply now/i)).toBeTruthy();
    fireEvent.click(threadBtn);

    await waitFor(() => {
      expect(screen.getByText(/Job alert: Soc Analyst/i)).toBeTruthy();
    });
    expect(document.body.textContent).not.toContain('&nbsp;');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('reorders social links via smooth pointer drag only on cross-slot move and reverts on API error', async () => {
    let shouldFailReorder = false;
    let reorderCalls = 0;
    const linksState = [
      {
        provider: 'github',
        label: 'GitHub',
        url: 'https://github.com/0xchandru',
        iconUrl: '',
        enabled: true,
        showInHeader: true,
        showInFooter: true,
        showInContact: true,
        sortOrder: 1,
        updatedAt: new Date().toISOString(),
      },
      {
        provider: 'linkedin',
        label: 'LinkedIn',
        url: 'https://linkedin.com/in/chandru',
        iconUrl: '',
        enabled: true,
        showInHeader: true,
        showInFooter: true,
        showInContact: true,
        sortOrder: 2,
        updatedAt: new Date().toISOString(),
      },
    ];

    window.history.pushState({}, '', '/social-links');
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/v1/auth/session')) {
        return Promise.resolve(
          makeJsonResponse({
            data: {
              authenticated: true,
              csrfToken: 'csrf-token-value-123456',
              session: {
                sessionId: '22222222-2222-4222-8222-222222222222',
                adminId: '11111111-1111-4111-8111-111111111111',
                email: 'chandraprakash.codes@gmail.com',
                displayName: 'Chandraprakash C',
                createdAt: new Date().toISOString(),
                lastSeenAt: new Date().toISOString(),
                lastReauthenticatedAt: new Date().toISOString(),
                idleExpiresAt: new Date(Date.now() + 3600_000).toISOString(),
                absoluteExpiresAt: new Date(Date.now() + 86400_000).toISOString(),
              },
            },
          }),
        );
      }
      if (url.endsWith('/v1/admin/site-settings')) {
        return Promise.resolve(makeJsonResponse({ data: { adminPreferences: {} } }));
      }
      if (url.endsWith('/v1/admin/social-links') && (!init?.method || init.method === 'GET')) {
        return Promise.resolve(makeJsonResponse({ data: { items: linksState } }));
      }
      if (url.endsWith('/v1/admin/social-links/reorder')) {
        reorderCalls += 1;
        if (shouldFailReorder) {
          return Promise.resolve(
            makeJsonResponse({ error: { message: 'Supabase unavailable' } }, 500),
          );
        }
        return Promise.resolve(makeJsonResponse({ data: { reordered: true } }));
      }
      return Promise.resolve(makeJsonResponse({ data: { items: [] } }));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <App queryClient={new QueryClient({ defaultOptions: { queries: { retry: false } } })} />,
    );

    const githubGrip = await screen.findByRole('button', { name: /Drag to reorder GitHub/i });

    // Same-position pointer drag must not fire reorder API
    fireEvent.pointerDown(githubGrip, { pointerId: 1, pointerType: 'touch', clientY: 34 });
    fireEvent.pointerMove(githubGrip, { pointerId: 1, pointerType: 'touch', clientY: 42 });
    fireEvent.pointerUp(githubGrip, { pointerId: 1, pointerType: 'touch', clientY: 42 });
    expect(reorderCalls).toBe(0);

    // Drag GitHub past LinkedIn center triggers optimistic reorder, then reverts on 500 error
    shouldFailReorder = true;
    fireEvent.pointerDown(githubGrip, { pointerId: 2, pointerType: 'touch', clientY: 34 });
    fireEvent.pointerMove(githubGrip, { pointerId: 2, pointerType: 'touch', clientY: 130 });
    fireEvent.pointerUp(githubGrip, { pointerId: 2, pointerType: 'touch', clientY: 130 });

    await waitFor(() => {
      expect(reorderCalls).toBe(1);
    });
    await waitFor(() => {
      expect(screen.getByText(/Failed to save order/i)).toBeTruthy();
    });
  });
});
