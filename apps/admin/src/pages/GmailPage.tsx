import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Badge, Button, Card, StatePanel } from '../components/ui/Primitives.js';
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
    return <StatePanel kind="loading" title="Checking Gmail connector status..." />;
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

  return (
    <div className="space-y-6">
      {callbackConnected === '1' ? (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300">
          Gmail OAuth authorization completed. Refresh token encrypted at rest in `app_private`.
        </div>
      ) : null}
      {callbackError ? (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
          Gmail OAuth callback error: <strong>{callbackError}</strong>
        </div>
      ) : null}

      <Card
        title="Gmail Connector (Optional Google OAuth)"
        description="Your personal Gmail mailbox via Google OAuth 2.0 + AES-256-GCM encrypted token storage. Strictly separate from Resend Portfolio Mail."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={connected ? 'success' : status.oauthConfigured ? 'warning' : 'neutral'}>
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
                  {syncMutation.isPending ? 'Syncing...' : 'Sync Now'}
                </Button>
                {status.capabilities.canSend ? (
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => {
                      setReplyThreadId(undefined);
                      setComposeOpen((p) => !p);
                    }}
                  >
                    {composeOpen ? 'Close Compose' : 'Compose Gmail'}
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
            message="Set GMAIL_INTEGRATION_ENABLED=true, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI, and OAUTH_TOKEN_ENCRYPTION_KEY in apps/api to enable Gmail controls."
          />
        ) : !connected ? (
          <div className="space-y-4">
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              Connect only the minimum Gmail OAuth scopes needed. Tokens remain encrypted
              server-side with AES-256-GCM and are never exposed to the browser.
            </p>
            <div className="flex flex-wrap gap-4 text-xs">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={includeSend}
                  onChange={(e) => setIncludeSend(e.target.checked)}
                />
                <span>Allow sending/replying via Gmail (`gmail.send`)</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={includeModify}
                  onChange={(e) => setIncludeModify(e.target.checked)}
                />
                <span>Allow marking messages read/unread (`gmail.modify`)</span>
              </label>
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

      {connected && composeOpen && status.capabilities.canSend ? (
        <Card
          title={replyThreadId ? 'Reply via Gmail' : 'Send via Connected Gmail'}
          description={`From ${status.accountEmail}`}
        >
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              sendMutation.mutate();
            }}
          >
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <input
                type="email"
                required
                placeholder="Recipient email"
                value={toEmail}
                onChange={(e) => setToEmail(e.target.value)}
                className="admin-surface min-h-[38px] rounded-lg px-3 text-xs outline-none focus:border-[var(--accent)]"
              />
              <input
                type="text"
                required
                placeholder="Subject"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="admin-surface min-h-[38px] rounded-lg px-3 text-xs outline-none focus:border-[var(--accent)]"
              />
            </div>
            <textarea
              rows={5}
              required
              placeholder="Plain-text message..."
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="admin-surface w-full rounded-lg p-3 text-xs outline-none focus:border-[var(--accent)]"
            />
            <Button type="submit" size="sm" variant="primary" disabled={sendMutation.isPending}>
              {sendMutation.isPending ? 'Sending...' : 'Send via Gmail'}
            </Button>
          </form>
        </Card>
      ) : null}

      {connected ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-1.5" role="tablist" aria-label="Gmail filter">
              {(['all', 'inbound', 'outbound'] as const).map((dir) => (
                <button
                  key={dir}
                  type="button"
                  role="tab"
                  aria-selected={direction === dir}
                  onClick={() => setDirection(dir)}
                  className={`min-h-[36px] rounded-lg px-3 text-xs font-medium capitalize transition ${
                    direction === dir
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'bg-[var(--bg-muted)] text-[var(--text-secondary)]'
                  }`}
                >
                  {dir}
                </button>
              ))}
            </div>
            <input
              type="search"
              placeholder="Search synced Gmail messages..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="admin-surface min-h-[38px] w-full max-w-xs rounded-lg px-3 text-xs outline-none focus:border-[var(--accent)]"
            />
          </div>

          {listQuery.isLoading ? (
            <StatePanel kind="loading" title="Loading synced Gmail messages..." />
          ) : (listQuery.data?.items.length ?? 0) === 0 ? (
            <StatePanel
              kind="empty"
              title="No synced Gmail messages yet"
              message="Click 'Sync Now' above to fetch recent Gmail threads incrementally."
            />
          ) : (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="space-y-2.5 lg:col-span-5">
                {listQuery.data!.items.map((msg) => (
                  <button
                    key={msg.id}
                    type="button"
                    onClick={() => setSelectedId(msg.id)}
                    className={`admin-surface w-full rounded-xl p-4 text-left transition ${
                      selectedId === msg.id
                        ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]'
                        : 'hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-mono text-xs font-medium">
                        {msg.fromEmail}
                      </span>
                      <Badge tone={msg.isRead ? 'neutral' : 'info'}>
                        {msg.isRead ? msg.direction : 'unread'}
                      </Badge>
                    </div>
                    <p className="mt-1 truncate text-sm font-semibold">{msg.subject}</p>
                    <p className="mt-1 line-clamp-2 text-xs text-[var(--text-secondary)]">
                      {msg.previewText}
                    </p>
                  </button>
                ))}
              </div>

              <div className="lg:col-span-7">
                {!selectedId ? (
                  <StatePanel
                    kind="empty"
                    title="Select a Gmail message"
                    message="Inspect sanitized plain-text body, Gmail thread history, and on-demand attachment downloads."
                  />
                ) : detailQuery.isLoading ? (
                  <StatePanel kind="loading" title="Loading Gmail message..." />
                ) : detailQuery.isError || !detailQuery.data?.message ? (
                  <StatePanel
                    kind="error"
                    title="Unable to load Gmail message"
                    message={detailQuery.error?.message ?? 'Error loading message'}
                  />
                ) : (
                  <Card
                    title={detailQuery.data.message.subject}
                    description={`${detailQuery.data.message.fromEmail} → ${detailQuery.data.message.toEmails.join(', ')}`}
                    actions={
                      <div className="flex flex-wrap gap-2">
                        {status.capabilities.canModify ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() =>
                              modifyReadMutation.mutate({
                                id: detailQuery.data!.message.id,
                                isRead: !detailQuery.data!.message.isRead,
                              })
                            }
                          >
                            {detailQuery.data.message.isRead ? 'Mark Unread' : 'Mark Read'}
                          </Button>
                        ) : null}
                        {status.capabilities.canSend ? (
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={() => openReply(detailQuery.data!.message)}
                          >
                            Reply
                          </Button>
                        ) : null}
                      </div>
                    }
                  >
                    <div className="space-y-4">
                      <pre className="whitespace-pre-wrap rounded-lg bg-[var(--bg-muted)] p-4 font-sans text-sm leading-relaxed">
                        {detailQuery.data.message.bodyText}
                      </pre>
                      {detailQuery.data.message.attachments.length > 0 ? (
                        <ul className="space-y-2 text-xs">
                          {detailQuery.data.message.attachments.map((att) => (
                            <li
                              key={att.id}
                              className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] px-3 py-2"
                            >
                              <span>
                                {att.filename} ({(att.sizeBytes / 1024).toFixed(1)} KB)
                              </span>
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() =>
                                  void adminApi.downloadGmailAttachment(att.id, att.filename)
                                }
                              >
                                Download
                              </Button>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  </Card>
                )}
              </div>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
