import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  FloatingAddButton,
  FormSheet,
  SearchBar,
  StatePanel,
  ToggleSwitch,
} from '../components/ui/Primitives.js';
import { EmailBodyReader } from '../components/ui/EmailBodyReader.js';
import { InboxSplitSkeleton, TablePageSkeleton } from '../components/ui/Skeletons.js';
import {
  CloseIcon,
  DownloadIcon,
  EditIcon,
  MailIcon,
  RefreshIcon,
  SendIcon,
} from '../components/ui/Icons.js';
import { useToast } from '../components/ui/ToastProvider.js';
import { adminApi, type GmailMessageRecord } from '../lib/apiClient.js';
import { formatEmailPreviewSnippet, parseSenderDisplay } from '../lib/emailFormat.js';

function useIsDesktop(minWidthPx = 1024): boolean {
  const [isDesktop, setIsDesktop] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return true;
    }
    return window.matchMedia(`(min-width: ${minWidthPx}px)`).matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(`(min-width: ${minWidthPx}px)`);
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, [minWidthPx]);

  return isDesktop;
}

function formatShortTimestamp(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const sameDay =
    d.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }) ===
    now.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' });
  if (sameDay) {
    return d.toLocaleTimeString('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: 'numeric',
      minute: '2-digit',
    });
  }
  return d.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
  });
}

export function GmailPage() {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const isDesktop = useIsDesktop();

  const [includeSend, setIncludeSend] = useState(true);
  const [includeModify, setIncludeModify] = useState(false);
  const [direction, setDirection] = useState<'all' | 'inbound' | 'outbound'>('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [disconnectOpen, setDisconnectOpen] = useState(false);
  const [purgeOnDisconnect, setPurgeOnDisconnect] = useState(true);

  const [toEmail, setToEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [replyThreadId, setReplyThreadId] = useState<string | undefined>(undefined);

  const callbackError = searchParams.get('error');
  const callbackConnected = searchParams.get('connected');

  const [oauthNotice, setOauthNotice] = useState<{
    tone: 'success' | 'error';
    message: string;
  } | null>(() => {
    if (callbackConnected === '1') {
      return {
        tone: 'success',
        message: 'Gmail OAuth authorization completed. Refresh token encrypted at rest.',
      };
    }
    if (callbackError) {
      return {
        tone: 'error',
        message: callbackError,
      };
    }
    return null;
  });

  useEffect(() => {
    if (callbackConnected !== '1' && !callbackError) return;
    const next = new URLSearchParams(searchParams);
    next.delete('connected');
    next.delete('error');
    setSearchParams(next, { replace: true });
  }, [callbackConnected, callbackError, searchParams, setSearchParams]);

  useEffect(() => {
    if (oauthNotice?.tone !== 'success') return;
    const timer = window.setTimeout(() => setOauthNotice(null), 6500);
    return () => window.clearTimeout(timer);
  }, [oauthNotice]);

  const statusQuery = useQuery({
    queryKey: ['admin', 'gmail', 'status'],
    queryFn: () => adminApi.getGmailStatus(),
  });

  const status = statusQuery.data;
  const connected = Boolean(status?.oauthConfigured && status?.connected);

  const listQuery = useQuery({
    queryKey: ['admin', 'gmail', 'messages', direction, search],
    enabled: connected,
    queryFn: () => adminApi.listGmailMessages({ direction, search: search.trim() }),
    placeholderData: (prev) => prev,
  });

  const detailQuery = useQuery({
    queryKey: ['admin', 'gmail', 'detail', selectedId],
    enabled: connected && Boolean(selectedId),
    queryFn: () => adminApi.getGmailMessageDetail(selectedId!),
  });

  const connectMutation = useMutation({
    mutationFn: () => adminApi.initiateGmailConnect({ includeSend, includeModify }),
    onSuccess: (res) => {
      window.location.assign(res.authorizeUrl);
    },
    onError: (err) => pushToast({ tone: 'error', title: err.message }),
  });

  const syncMutation = useMutation({
    mutationFn: () => adminApi.syncGmail(),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'gmail'] });
      pushToast({
        tone: 'success',
        title: `Gmail sync complete (${res.syncedCount} new message(s))`,
      });
    },
    onError: (err) => pushToast({ tone: 'error', title: err.message }),
  });

  const disconnectMutation = useMutation({
    mutationFn: (purgeSyncedData: boolean) => adminApi.disconnectGmail({ purgeSyncedData }),
    onSuccess: (res) => {
      setDisconnectOpen(false);
      setSelectedId(null);
      setMobileDetailOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'gmail'] });
      pushToast({
        tone: 'success',
        title: `Gmail disconnected (${res.deletedMessages} synced message(s) removed)`,
      });
    },
    onError: (err) => pushToast({ tone: 'error', title: err.message }),
  });

  const sendMutation = useMutation({
    mutationFn: () =>
      adminApi.sendGmailMessage({
        to: toEmail.trim(),
        subject: subject.trim(),
        message: body.trim(),
        ...(replyThreadId ? { threadId: replyThreadId } : {}),
      }),
    onSuccess: () => {
      setComposeOpen(false);
      setToEmail('');
      setSubject('');
      setBody('');
      setReplyThreadId(undefined);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'gmail'] });
      pushToast({ tone: 'success', title: 'Email sent via connected Gmail account' });
    },
    onError: (err) => pushToast({ tone: 'error', title: err.message }),
  });

  const modifyReadMutation = useMutation({
    mutationFn: (vars: { id: string; isRead: boolean }) =>
      adminApi.modifyGmailRead(vars.id, vars.isRead),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'gmail'] });
      pushToast({ tone: 'success', title: 'Gmail read state updated' });
    },
    onError: (err) => pushToast({ tone: 'error', title: err.message }),
  });

  const openReply = (msg: GmailMessageRecord) => {
    const sender = parseSenderDisplay(msg.fromEmail);
    setToEmail(sender.address);
    setSubject(msg.subject.startsWith('Re:') ? msg.subject : `Re: ${msg.subject}`);
    setBody('');
    setReplyThreadId(msg.gmailThreadId ?? undefined);
    setComposeOpen(true);
  };

  if (statusQuery.isLoading) {
    return <TablePageSkeleton />;
  }

  if (statusQuery.isError || !status) {
    return (
      <StatePanel
        kind="error"
        title="Unable to load Gmail status"
        message={statusQuery.error?.message ?? 'API error'}
        action={
          <Button size="sm" variant="secondary" onClick={() => void statusQuery.refetch()}>
            Retry
          </Button>
        }
      />
    );
  }

  const messages = listQuery.data?.items ?? [];
  const unreadCount = messages.filter((m) => !m.isRead).length;

  const renderGmailDetail = () => {
    if (!selectedId) {
      return (
        <div className="admin-surface flex h-full min-h-[340px] flex-col items-center justify-center rounded-2xl px-6 py-16 text-center">
          <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <MailIcon className="h-5 w-5" />
          </span>
          <p className="text-sm font-semibold text-[var(--text-primary)]">Select a Gmail message</p>
          <p className="mt-1 max-w-sm text-xs text-[var(--text-secondary)]">
            Clean, readable email viewer with clickable links, thread context, and on-demand
            attachment downloads.
          </p>
        </div>
      );
    }

    if (detailQuery.isLoading) {
      return (
        <div className="admin-surface flex h-full min-h-[340px] items-center justify-center rounded-2xl p-6">
          <StatePanel kind="loading" title="Loading Gmail message..." />
        </div>
      );
    }

    if (detailQuery.isError || !detailQuery.data?.message) {
      return (
        <div className="admin-surface flex h-full min-h-[340px] items-center justify-center rounded-2xl p-6">
          <StatePanel
            kind="error"
            title="Unable to load Gmail message"
            message={detailQuery.error?.message ?? 'Error loading message'}
          />
        </div>
      );
    }

    const msg = detailQuery.data.message;
    const sender = parseSenderDisplay(msg.fromEmail);
    const fullTime = new Date(msg.receivedAt || msg.sentAt || msg.createdAt).toLocaleString(
      'en-IN',
      { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' },
    );

    return (
      <div className="admin-surface flex h-full min-h-0 flex-col overflow-hidden rounded-2xl">
        {/* Sticky Message Header */}
        <div className="shrink-0 border-b border-[var(--border-subtle)] px-4 py-3.5 sm:px-5 sm:py-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-bold leading-snug text-[var(--text-primary)] sm:text-base">
                {msg.subject || '(No subject)'}
              </h3>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] font-mono text-[11px] font-bold text-[var(--accent)]">
                  {sender.initials}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline gap-1.5">
                    <span className="font-semibold text-[var(--text-primary)]">
                      {sender.displayName}
                    </span>
                    <span className="truncate font-mono text-[11px] text-[var(--text-muted)]">
                      &lt;{sender.address}&gt;
                    </span>
                  </div>
                  <p className="truncate text-[11px] text-[var(--text-muted)]">
                    To: {msg.toEmails.join(', ') || status.accountEmail} · {fullTime} IST
                  </p>
                </div>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {status.capabilities.canModify ? (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={modifyReadMutation.isPending}
                  onClick={() => modifyReadMutation.mutate({ id: msg.id, isRead: !msg.isRead })}
                >
                  {msg.isRead ? 'Mark Unread' : 'Mark Read'}
                </Button>
              ) : null}
              {status.capabilities.canSend ? (
                <Button size="sm" variant="primary" onClick={() => openReply(msg)}>
                  <SendIcon className="h-3.5 w-3.5" />
                  <span>Reply</span>
                </Button>
              ) : null}
            </div>
          </div>

          {msg.threadMessages.length > 1 ? (
            <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[var(--border-subtle)] pt-2.5">
              <span className="text-[11px] font-medium text-[var(--text-muted)]">
                Thread ({msg.threadMessages.length}):
              </span>
              {msg.threadMessages.map((tm, idx) => (
                <button
                  key={tm.id}
                  type="button"
                  onClick={() => setSelectedId(tm.id)}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                    tm.id === msg.id
                      ? 'bg-[var(--accent)] text-white'
                      : 'bg-[var(--bg-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  #{idx + 1} · {parseSenderDisplay(tm.fromEmail).displayName}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {/* Scrollable Clean Reader Body */}
        <div className="admin-scroll-area min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5 sm:py-5">
          <div className="admin-muted rounded-xl p-4 sm:p-5">
            <EmailBodyReader bodyText={msg.bodyText} sanitizedHtml={msg.sanitizedHtml} />
          </div>
        </div>

        {/* Sticky Attachments Bar */}
        {msg.attachments.length > 0 ? (
          <div className="shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-muted)]/40 px-4 py-3 sm:px-5">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Attachments ({msg.attachments.length})
            </p>
            <div className="flex flex-wrap gap-2">
              {msg.attachments.map((att) => (
                <div
                  key={att.id}
                  className="admin-surface flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs"
                >
                  <span className="max-w-[180px] truncate font-medium text-[var(--text-primary)]">
                    {att.filename}
                  </span>
                  <span className="font-mono text-[10px] text-[var(--text-muted)]">
                    {(att.sizeBytes / 1024).toFixed(1)} KB
                  </span>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void adminApi.downloadGmailAttachment(att.id, att.filename)}
                  >
                    <DownloadIcon className="h-3.5 w-3.5" />
                    <span>Save</span>
                  </Button>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {oauthNotice ? (
        <div
          role={oauthNotice.tone === 'error' ? 'alert' : 'status'}
          className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-2.5 text-xs font-medium ${
            oauthNotice.tone === 'error'
              ? 'border-rose-500/35 bg-rose-500/10 text-rose-600 dark:text-rose-300'
              : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          <span>
            {oauthNotice.tone === 'error' ? (
              <>
                Gmail OAuth callback error: <strong>{oauthNotice.message}</strong>
              </>
            ) : (
              oauthNotice.message
            )}
          </span>
          <button
            type="button"
            onClick={() => setOauthNotice(null)}
            aria-label="Dismiss notification"
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg transition hover:bg-black/10 dark:hover:bg-white/10"
          >
            <CloseIcon className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      <Card
        title="Gmail Connector (Optional Google OAuth)"
        description="Personal Gmail mailbox via Google OAuth 2.0 + AES-256-GCM encrypted token storage."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              dot
              tone={connected ? 'success' : status.oauthConfigured ? 'warning' : 'neutral'}
            >
              {connected
                ? `Connected: ${status.accountEmail}`
                : status.oauthConfigured
                  ? 'Disconnected'
                  : 'OAuth Unconfigured'}
            </Badge>
            {connected ? (
              <>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={syncMutation.isPending}
                  onClick={() => syncMutation.mutate()}
                >
                  <RefreshIcon
                    className={`h-3.5 w-3.5 ${syncMutation.isPending ? 'animate-spin' : ''}`}
                  />
                  <span>{syncMutation.isPending ? 'Syncing...' : 'Sync Now'}</span>
                </Button>
                {status.capabilities.canSend ? (
                  <Button
                    size="sm"
                    variant="primary"
                    className="hidden sm:inline-flex"
                    onClick={() => {
                      setReplyThreadId(undefined);
                      setToEmail('');
                      setSubject('');
                      setBody('');
                      setComposeOpen(true);
                    }}
                  >
                    <EditIcon className="h-3.5 w-3.5" />
                    <span>Compose</span>
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  variant="danger"
                  disabled={disconnectMutation.isPending}
                  onClick={() => setDisconnectOpen(true)}
                >
                  Disconnect
                </Button>
              </>
            ) : null}
          </div>
        }
      >
        {!status.oauthConfigured ? (
          <StatePanel
            kind="empty"
            title="Gmail OAuth is disabled or missing credentials"
            message="Enable Gmail Integration in Site Controls and configure GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI, and OAUTH_TOKEN_ENCRYPTION_KEY in apps/api to enable Gmail controls."
          />
        ) : !connected ? (
          <div className="space-y-4">
            {oauthNotice?.tone === 'error' ? (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300"
              >
                <strong>OAuth Connection Failed:</strong> {oauthNotice.message}. Verify that the
                Authorized Redirect URI below is reachable and added in Google Cloud Console.
              </div>
            ) : null}
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              Connect only the minimum Gmail OAuth scopes needed. Tokens remain encrypted
              server-side with AES-256-GCM and are never exposed to the browser.
            </p>
            {status.redirectUri ? (
              <p className="font-mono text-[11px] text-[var(--text-muted)]">
                Authorized Redirect URI:{' '}
                <span className="break-all text-[var(--text-primary)]">{status.redirectUri}</span>
              </p>
            ) : null}
            <div className="admin-muted space-y-3 rounded-xl p-4">
              <ToggleSwitch
                checked={includeSend}
                onChange={setIncludeSend}
                label="Allow sending/replying via Gmail (`gmail.send`)"
              />
              <ToggleSwitch
                checked={includeModify}
                onChange={setIncludeModify}
                label="Allow marking messages read/unread (`gmail.modify`)"
              />
            </div>
            <Button
              size="sm"
              variant="primary"
              disabled={connectMutation.isPending}
              onClick={() => connectMutation.mutate()}
            >
              {connectMutation.isPending
                ? 'Preparing OAuth Consent...'
                : 'Connect Gmail via Google OAuth'}
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[var(--text-muted)]">Scopes:</span>
            {status.grantedScopes.map((s) => (
              <Badge key={s} tone="info">
                {s.replace('https://www.googleapis.com/auth/', '')}
              </Badge>
            ))}
            {status.syncState.lastSyncedAt ? (
              <Badge tone="neutral">
                Synced {formatShortTimestamp(status.syncState.lastSyncedAt)} IST
              </Badge>
            ) : null}
          </div>
        )}
      </Card>

      {connected ? (
        <>
          <div className="admin-surface flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3">
            <div
              className="flex flex-wrap items-center gap-1.5"
              role="tablist"
              aria-label="Gmail filter"
            >
              {(['all', 'inbound', 'outbound'] as const).map((dir) => (
                <button
                  key={dir}
                  type="button"
                  role="tab"
                  aria-selected={direction === dir}
                  onClick={() => setDirection(dir)}
                  className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold capitalize transition ${
                    direction === dir
                      ? 'bg-[var(--accent)] text-white shadow-sm shadow-blue-600/20'
                      : 'bg-[var(--bg-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {dir}
                </button>
              ))}
              {unreadCount > 0 ? <Badge tone="info">{unreadCount} unread</Badge> : null}
            </div>
            <SearchBar
              placeholder="Search synced Gmail messages..."
              ariaLabel="Search synced Gmail messages"
              value={search}
              onChange={setSearch}
              className="w-full sm:max-w-xs"
            />
          </div>

          {listQuery.isLoading ? (
            <InboxSplitSkeleton />
          ) : messages.length === 0 ? (
            <StatePanel
              kind="empty"
              title="No synced Gmail messages yet"
              message="Click 'Sync Now' above to fetch recent Gmail threads incrementally."
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:h-[calc(100vh-280px)] lg:min-h-[540px] lg:max-h-[760px] lg:grid-cols-12 lg:items-stretch">
              {/* Evenly Sized Left Threads Column */}
              <div className="admin-surface flex min-h-0 flex-col overflow-hidden rounded-2xl lg:col-span-5">
                <div className="flex shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-4 py-2.5 text-xs text-[var(--text-muted)]">
                  <span className="font-semibold text-[var(--text-primary)]">Gmail Threads</span>
                  <span className="font-mono">{messages.length} shown</span>
                </div>
                <div className="admin-scroll-area max-h-[460px] min-h-0 flex-1 divide-y divide-[var(--border-subtle)] overflow-y-auto lg:max-h-none">
                  {messages.map((msg) => {
                    const sender = parseSenderDisplay(msg.fromEmail);
                    const timeLabel = formatShortTimestamp(
                      msg.receivedAt || msg.sentAt || msg.createdAt,
                    );
                    const preview = formatEmailPreviewSnippet(msg.previewText);
                    const isSelected = selectedId === msg.id;

                    return (
                      <button
                        key={msg.id}
                        type="button"
                        onClick={() => {
                          setSelectedId(msg.id);
                          if (!isDesktop) {
                            setMobileDetailOpen(true);
                          }
                        }}
                        className={`w-full px-4 py-3.5 text-left transition ${
                          isSelected
                            ? 'bg-[var(--accent-soft)]'
                            : 'hover:bg-[var(--bg-surface-hover)]'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <div className="relative shrink-0">
                            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-muted)] font-mono text-xs font-bold text-[var(--text-primary)]">
                              {sender.initials}
                            </span>
                            {!msg.isRead ? (
                              <span
                                aria-label="Unread"
                                className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-[var(--accent)] ring-2 ring-[var(--bg-surface)]"
                              />
                            ) : null}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`truncate text-xs ${
                                  !msg.isRead
                                    ? 'font-bold text-[var(--text-primary)]'
                                    : 'font-medium text-[var(--text-secondary)]'
                                }`}
                              >
                                {sender.displayName}
                              </span>
                              <span className="shrink-0 font-mono text-[10px] text-[var(--text-muted)]">
                                {timeLabel}
                              </span>
                            </div>
                            <p
                              className={`mt-0.5 truncate text-sm ${
                                !msg.isRead
                                  ? 'font-semibold text-[var(--text-primary)]'
                                  : 'font-medium text-[var(--text-primary)]'
                              }`}
                            >
                              {msg.subject || '(No subject)'}
                            </p>
                            <p className="mt-0.5 line-clamp-1 text-xs text-[var(--text-secondary)]">
                              {preview || 'No preview available'}
                            </p>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Matched Height Desktop Split-Pane Reader */}
              <div className="hidden min-h-0 flex-col lg:col-span-7 lg:flex">
                {renderGmailDetail()}
              </div>
            </div>
          )}
        </>
      ) : null}

      {/* Mobile-only bottom-to-top reading sheet (never renders on lg desktop) */}
      <FormSheet
        open={Boolean(!isDesktop && connected && selectedId && mobileDetailOpen)}
        onClose={() => setMobileDetailOpen(false)}
        title={detailQuery.data?.message.subject || 'Gmail Message'}
        description={detailQuery.data?.message.fromEmail}
        confirmOnDirtyClose={false}
      >
        {renderGmailDetail()}
      </FormSheet>

      {/* Disconnect Confirmation Sheet */}
      <FormSheet
        open={disconnectOpen}
        onClose={() => setDisconnectOpen(false)}
        title="Disconnect Gmail OAuth?"
        description="Revokes Google OAuth refresh token access immediately."
        maxWidthClass="sm:max-w-md"
        confirmOnDirtyClose={false}
      >
        <div className="space-y-4">
          <div className="admin-muted rounded-xl p-3.5">
            <ToggleSwitch
              checked={purgeOnDisconnect}
              onChange={setPurgeOnDisconnect}
              label="Delete synced Gmail messages cached in Admin database"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setDisconnectOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="danger"
              disabled={disconnectMutation.isPending}
              onClick={() => disconnectMutation.mutate(purgeOnDisconnect)}
            >
              {disconnectMutation.isPending ? 'Disconnecting...' : 'Confirm Disconnect'}
            </Button>
          </div>
        </div>
      </FormSheet>

      {/* Responsive Compose Modal / Bottom Sheet Drawer */}
      <FormSheet
        open={Boolean(connected && composeOpen && status.capabilities.canSend)}
        onClose={() => setComposeOpen(false)}
        title={replyThreadId ? 'Reply via Gmail' : 'Send via Connected Gmail'}
        description={`From ${status.accountEmail}`}
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            sendMutation.mutate();
          }}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                Recipient Email
              </label>
              <input
                type="email"
                required
                placeholder="recipient@example.com"
                value={toEmail}
                onChange={(e) => setToEmail(e.target.value)}
                className="admin-input"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                Subject
              </label>
              <input
                type="text"
                required
                placeholder="Subject"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="admin-input"
              />
            </div>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Plain-Text Message
            </label>
            <textarea
              rows={6}
              required
              placeholder="Write your message..."
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="admin-input"
            />
          </div>
          <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
            <Button type="button" variant="ghost" onClick={() => setComposeOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={sendMutation.isPending}>
              <SendIcon className="h-3.5 w-3.5" />
              <span>{sendMutation.isPending ? 'Sending...' : 'Send via Gmail'}</span>
            </Button>
          </div>
        </form>
      </FormSheet>

      {connected && status.capabilities.canSend ? (
        <FloatingAddButton
          onClick={() => {
            setReplyThreadId(undefined);
            setToEmail('');
            setSubject('');
            setBody('');
            setComposeOpen(true);
          }}
          label="Compose Gmail"
        />
      ) : null}
    </div>
  );
}
