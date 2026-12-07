import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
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
import { InboxSplitSkeleton, TablePageSkeleton } from '../components/ui/Skeletons.js';
import { DownloadIcon, EditIcon, MailIcon, RefreshIcon, SendIcon } from '../components/ui/Icons.js';
import { useToast } from '../components/ui/ToastProvider.js';
import { adminApi, type GmailMessageRecord } from '../lib/apiClient.js';

export function GmailPage() {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [searchParams] = useSearchParams();

  const [includeSend, setIncludeSend] = useState(true);
  const [includeModify, setIncludeModify] = useState(false);
  const [direction, setDirection] = useState<'all' | 'inbound' | 'outbound'>('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [toEmail, setToEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [replyThreadId, setReplyThreadId] = useState<string | undefined>(undefined);

  const callbackError = searchParams.get('error');
  const callbackConnected = searchParams.get('connected');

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
      setSelectedId(null);
      setMobileDetailOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'gmail'] });
      pushToast({
        tone: 'success',
        title: `Gmail disconnected (${res.deletedMessages} synced message(s) deleted)`,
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
    setToEmail(msg.fromEmail);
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

  const renderGmailDetail = () => {
    if (!selectedId) {
      return (
        <div className="admin-surface flex min-h-[340px] flex-col items-center justify-center rounded-2xl px-6 py-16 text-center">
          <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <MailIcon className="h-5 w-5" />
          </span>
          <p className="text-sm font-semibold text-[var(--text-primary)]">Select a Gmail message</p>
          <p className="mt-1 max-w-sm text-xs text-[var(--text-secondary)]">
            Inspect sanitized plain-text body, Gmail thread history, and on-demand attachment
            downloads.
          </p>
        </div>
      );
    }

    if (detailQuery.isLoading) {
      return <StatePanel kind="loading" title="Loading Gmail message..." />;
    }

    if (detailQuery.isError || !detailQuery.data?.message) {
      return (
        <StatePanel
          kind="error"
          title="Unable to load Gmail message"
          message={detailQuery.error?.message ?? 'Error loading message'}
        />
      );
    }

    const msg = detailQuery.data.message;

    return (
      <Card
        title={msg.subject}
        description={`${msg.fromEmail} → ${msg.toEmails.join(', ')}`}
        actions={
          <div className="flex flex-wrap gap-2">
            {status.capabilities.canModify ? (
              <Button
                size="sm"
                variant="secondary"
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
        }
      >
        <div className="space-y-4">
          <pre className="admin-muted whitespace-pre-wrap rounded-xl p-4 font-sans text-sm leading-relaxed">
            {msg.bodyText}
          </pre>
          {msg.attachments.length > 0 ? (
            <ul className="space-y-2 text-xs">
              {msg.attachments.map((att) => (
                <li
                  key={att.id}
                  className="admin-muted flex items-center justify-between rounded-xl px-3.5 py-2.5"
                >
                  <span>
                    {att.filename} ({(att.sizeBytes / 1024).toFixed(1)} KB)
                  </span>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void adminApi.downloadGmailAttachment(att.id, att.filename)}
                  >
                    <DownloadIcon className="h-3.5 w-3.5" />
                    <span>Download</span>
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </Card>
    );
  };

  return (
    <div className="space-y-5">
      {callbackConnected === '1' ? (
        <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-700 dark:text-emerald-300">
          Gmail OAuth authorization completed. Refresh token encrypted at rest in `app_private`.
        </div>
      ) : null}
      {callbackError ? (
        <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-600 dark:text-rose-300">
          Gmail OAuth callback error: <strong>{callbackError}</strong>
        </div>
      ) : null}

      <Card
        title="Gmail Connector (Optional Google OAuth)"
        description="Your personal Gmail mailbox via Google OAuth 2.0 + AES-256-GCM encrypted token storage. Strictly separate from Resend Portfolio Mail."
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
                      setComposeOpen(true);
                    }}
                  >
                    <EditIcon className="h-3.5 w-3.5" />
                    <span>Compose Gmail</span>
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  variant="danger"
                  disabled={disconnectMutation.isPending}
                  onClick={() => {
                    if (
                      window.confirm(
                        'Revoke Google OAuth token and delete all synced Gmail messages from this Admin database?',
                      )
                    ) {
                      disconnectMutation.mutate(true);
                    }
                  }}
                >
                  Disconnect &amp; Delete Data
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
            {callbackError ? (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300"
              >
                <strong>OAuth Connection Failed:</strong> {callbackError}. Verify that the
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
            <span className="text-[var(--text-muted)]">Granted scopes:</span>
            {status.grantedScopes.map((s) => (
              <Badge key={s} tone="info">
                {s.replace('https://www.googleapis.com/auth/', '')}
              </Badge>
            ))}
            {status.syncState.historyId ? (
              <Badge tone="neutral">historyId: {status.syncState.historyId}</Badge>
            ) : null}
            {status.syncState.lastSyncedAt ? (
              <Badge tone="neutral">
                Synced:{' '}
                {new Date(status.syncState.lastSyncedAt).toLocaleString('en-IN', {
                  timeZone: 'Asia/Kolkata',
                })}{' '}
                IST
              </Badge>
            ) : null}
          </div>
        )}
      </Card>

      {connected ? (
        <>
          <div className="admin-surface flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3">
            <div className="flex gap-1.5" role="tablist" aria-label="Gmail filter">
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
          ) : (listQuery.data?.items.length ?? 0) === 0 ? (
            <StatePanel
              kind="empty"
              title="No synced Gmail messages yet"
              message="Click 'Sync Now' above to fetch recent Gmail threads incrementally."
            />
          ) : (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="admin-surface overflow-hidden rounded-2xl lg:col-span-5">
                <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-2.5 text-xs text-[var(--text-muted)]">
                  <span className="font-medium">Gmail Threads</span>
                  <span className="font-mono">{listQuery.data!.items.length} shown</span>
                </div>
                <div className="admin-scroll-area max-h-[540px] divide-y divide-[var(--border-subtle)]">
                  {listQuery.data!.items.map((msg) => {
                    const initial = msg.fromEmail.slice(0, 2).toUpperCase() || '@';
                    return (
                      <button
                        key={msg.id}
                        type="button"
                        onClick={() => {
                          setSelectedId(msg.id);
                          setMobileDetailOpen(true);
                        }}
                        className={`w-full p-4 text-left transition ${
                          selectedId === msg.id
                            ? 'bg-[var(--accent-soft)]'
                            : 'hover:bg-[var(--bg-surface-hover)]'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--bg-muted)] font-mono text-xs font-bold text-[var(--text-primary)]">
                            {initial}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate font-mono text-xs font-semibold">
                                {msg.fromEmail}
                              </span>
                              <Badge tone={msg.isRead ? 'neutral' : 'info'}>
                                {msg.isRead ? msg.direction : 'unread'}
                              </Badge>
                            </div>
                            <p className="mt-1 truncate text-sm font-semibold">{msg.subject}</p>
                            <p className="mt-0.5 line-clamp-1 text-xs text-[var(--text-secondary)]">
                              {msg.previewText}
                            </p>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="hidden lg:col-span-7 lg:block">{renderGmailDetail()}</div>
            </div>
          )}
        </>
      ) : null}

      {/* Mobile bottom-to-top reading sheet */}
      <div className="lg:hidden">
        <FormSheet
          open={Boolean(connected && selectedId && mobileDetailOpen)}
          onClose={() => setMobileDetailOpen(false)}
          title={detailQuery.data?.message.subject || 'Gmail Message'}
          description={detailQuery.data?.message.fromEmail}
        >
          {renderGmailDetail()}
        </FormSheet>
      </div>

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
              rows={5}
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
            setComposeOpen(true);
          }}
          label="Compose Gmail"
        />
      ) : null}
    </div>
  );
}
