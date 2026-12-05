import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Badge, Button, Card, StatePanel } from '../components/ui/Primitives.js';
import { useToast } from '../components/ui/ToastProvider.js';
import { adminApi, type PortfolioMailMessageRecord } from '../lib/apiClient.js';

function deliveryTone(status: string): 'success' | 'danger' | 'warning' | 'info' | 'neutral' {
  switch (status) {
    case 'delivered':
    case 'opened':
    case 'clicked':
    case 'sent':
      return 'success';
    case 'bounced':
    case 'complained':
    case 'failed':
      return 'danger';
    case 'delivery_delayed':
      return 'warning';
    case 'received':
      return 'info';
    default:
      return 'neutral';
  }
}

export function PortfolioMailPage() {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const [tab, setTab] = useState<'all' | 'inbound' | 'outbound' | 'webhooks'>('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeTo, setComposeTo] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [composeThreadId, setComposeThreadId] = useState<string | undefined>(undefined);

  const mailQuery = useQuery({
    queryKey: ['admin', 'mail', 'messages', tab === 'webhooks' ? 'all' : tab, search],
    queryFn: () =>
      adminApi.listMailMessages({
        direction: tab === 'webhooks' ? 'all' : tab,
        search: search.trim(),
      }),
  });

  const detailQuery = useQuery({
    queryKey: ['admin', 'mail', 'detail', selectedId],
    enabled: Boolean(selectedId) && tab !== 'webhooks',
    queryFn: () => adminApi.getMailMessageDetail(selectedId!),
  });

  const webhooksQuery = useQuery({
    queryKey: ['admin', 'mail', 'webhooks'],
    enabled: tab === 'webhooks',
    queryFn: () => adminApi.listMailWebhooks(),
  });

  const markReadMutation = useMutation({
    mutationFn: (vars: { id: string; isRead: boolean }) =>
      adminApi.markMailMessageRead(vars.id, vars.isRead),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'mail'] });
    },
    onError: (err) => pushToast({ tone: 'error', title: err.message }),
  });

  const sendMutation = useMutation({
    mutationFn: () =>
      adminApi.sendPortfolioMail({
        to: composeTo.trim(),
        subject: composeSubject.trim(),
        message: composeBody.trim(),
        ...(composeThreadId ? { threadId: composeThreadId } : {}),
      }),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'mail'] });
      if (res.sendStatus === 'sent') {
        setComposeOpen(false);
        setComposeTo('');
        setComposeSubject('');
        setComposeBody('');
        setComposeThreadId(undefined);
        pushToast({ tone: 'success', title: 'Portfolio Mail sent via Resend' });
      } else {
        pushToast({
          tone: 'error',
          title: res.errorSummary || 'Mail recorded locally, but Resend send failed',
        });
      }
    },
    onError: (err) => pushToast({ tone: 'error', title: err.message }),
  });

  const attachmentDownloadMutation = useMutation({
    mutationFn: (attachmentId: string) => adminApi.getMailAttachmentDownload(attachmentId),
    onSuccess: (res) => {
      window.open(res.downloadUrl, '_blank', 'noopener,noreferrer');
      pushToast({ tone: 'success', title: `Opened secure attachment download (${res.source})` });
    },
    onError: (err) => pushToast({ tone: 'error', title: err.message }),
  });

  const retryOutboxMutation = useMutation({
    mutationFn: (jobId: string) => adminApi.retryMailOutboxJob(jobId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'mail', 'webhooks'] });
      pushToast({ tone: 'success', title: 'Outbox job re-queued' });
    },
    onError: (err) => pushToast({ tone: 'error', title: err.message }),
  });

  const openReplyCompose = (msg: PortfolioMailMessageRecord) => {
    setComposeTo(msg.fromEmail);
    setComposeSubject(msg.subject.startsWith('Re:') ? msg.subject : `Re: ${msg.subject}`);
    setComposeBody('');
    setComposeThreadId(msg.threadId ?? undefined);
    setComposeOpen(true);
  };

  if (mailQuery.isLoading) {
    return <StatePanel kind="loading" title="Loading Portfolio Mail..." />;
  }

  if (mailQuery.isError) {
    return (
      <StatePanel
        kind="error"
        title="Unable to load Portfolio Mail"
        message={mailQuery.error.message}
        action={
          <Button size="sm" onClick={() => void mailQuery.refetch()}>
            Retry
          </Button>
        }
      />
    );
  }

  const config = mailQuery.data?.config;
  const items = mailQuery.data?.items ?? [];
  const detail = detailQuery.data?.message;

  return (
    <div className="space-y-6">
      <Card
        title="Portfolio Mail (Resend)"
        description="Transactional outbound mail, inbound Resend domain messages, and webhook delivery telemetry — strictly separate from Gmail OAuth."
        actions={
          <Button
            size="sm"
            variant="primary"
            onClick={() => {
              setComposeThreadId(undefined);
              setComposeOpen((prev) => !prev);
            }}
          >
            {composeOpen ? 'Close Composer' : 'Compose Mail'}
          </Button>
        }
      >
        <div className="mb-4 flex flex-wrap gap-2 text-xs">
          <Badge tone={config?.resendConfigured ? 'success' : 'warning'}>
            Resend API: {config?.resendConfigured ? 'Configured' : 'Disabled'}
          </Badge>
          <Badge tone={config?.inboundEnabled ? 'success' : 'neutral'}>
            Inbound Domain: {config?.inboundEnabled ? 'Enabled' : 'Disabled'}
          </Badge>
          <Badge tone={config?.webhookConfigured ? 'success' : 'warning'}>
            Svix Webhook Secret: {config?.webhookConfigured ? 'Configured' : 'Missing'}
          </Badge>
          {config?.fromEmail ? <Badge tone="neutral">From: {config.fromEmail}</Badge> : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Portfolio mail views">
            {(
              [
                ['all', 'All Mail'],
                ['inbound', 'Inbound'],
                ['outbound', 'Outbound'],
                ['webhooks', 'Webhooks & Jobs'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                onClick={() => setTab(key)}
                className={`min-h-[36px] rounded-lg px-3 text-xs font-medium transition ${
                  tab === key
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'bg-[var(--bg-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {tab !== 'webhooks' ? (
            <input
              type="search"
              aria-label="Search portfolio mail"
              placeholder="Search sender, recipient, subject..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="admin-surface min-h-[38px] w-full max-w-xs rounded-lg px-3 text-xs outline-none focus:border-[var(--accent)]"
            />
          ) : null}
        </div>
      </Card>

      {composeOpen ? (
        <Card
          title={composeThreadId ? 'Reply in Thread' : 'Compose Portfolio Mail'}
          description={`Delivered via Resend from ${config?.fromEmail || 'verified domain'}.`}
        >
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              sendMutation.mutate();
            }}
          >
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <label htmlFor="compose-to" className="mb-1 block text-xs font-medium">
                  Recipient Email
                </label>
                <input
                  id="compose-to"
                  type="email"
                  required
                  value={composeTo}
                  onChange={(e) => setComposeTo(e.target.value)}
                  className="admin-surface min-h-[38px] w-full rounded-lg px-3 text-xs outline-none focus:border-[var(--accent)]"
                />
              </div>
              <div>
                <label htmlFor="compose-subject" className="mb-1 block text-xs font-medium">
                  Subject
                </label>
                <input
                  id="compose-subject"
                  type="text"
                  required
                  value={composeSubject}
                  onChange={(e) => setComposeSubject(e.target.value)}
                  className="admin-surface min-h-[38px] w-full rounded-lg px-3 text-xs outline-none focus:border-[var(--accent)]"
                />
              </div>
            </div>
            <div>
              <label htmlFor="compose-body" className="mb-1 block text-xs font-medium">
                Plain-Text Message Body
              </label>
              <textarea
                id="compose-body"
                rows={5}
                required
                value={composeBody}
                onChange={(e) => setComposeBody(e.target.value)}
                className="admin-surface w-full rounded-lg p-3 text-xs outline-none focus:border-[var(--accent)]"
              />
            </div>
            <div className="flex gap-2">
              <Button type="submit" size="sm" variant="primary" disabled={sendMutation.isPending}>
                {sendMutation.isPending ? 'Sending...' : 'Send Email'}
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setComposeOpen(false)}>
                Cancel
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      {tab === 'webhooks' ? (
        webhooksQuery.isLoading ? (
          <StatePanel kind="loading" title="Loading Resend webhook and job telemetry..." />
        ) : webhooksQuery.isError ? (
          <StatePanel
            kind="error"
            title="Unable to load webhook telemetry"
            message={webhooksQuery.error.message}
          />
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card
              title="Recent Resend Webhooks"
              description="Signature-verified and deduplicated events."
            >
              {webhooksQuery.data?.webhooks.length ? (
                <ul className="space-y-2.5">
                  {webhooksQuery.data.webhooks.map((w) => (
                    <li
                      key={w.id}
                      className="rounded-lg border border-[var(--border-subtle)] p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-medium">{w.eventType}</span>
                        <Badge
                          tone={
                            w.status === 'processed'
                              ? 'success'
                              : w.status === 'failed'
                                ? 'danger'
                                : 'neutral'
                          }
                        >
                          {w.status}
                        </Badge>
                      </div>
                      <p className="mt-1 truncate font-mono text-[11px] text-[var(--text-muted)]">
                        {w.providerEventId} ·{' '}
                        {new Date(w.receivedAt).toLocaleString('en-IN', {
                          timeZone: 'Asia/Kolkata',
                        })}{' '}
                        IST
                      </p>
                      {w.errorSummary ? (
                        <p className="mt-1 text-rose-500">{w.errorSummary}</p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-[var(--text-muted)]">No Resend webhooks recorded yet.</p>
              )}
            </Card>

            <Card
              title="Mail & Webhook Outbox Jobs"
              description="Retry dead-letter or failed background jobs."
            >
              {webhooksQuery.data?.jobs.length ? (
                <ul className="space-y-2.5">
                  {webhooksQuery.data.jobs.map((job) => (
                    <li
                      key={job.id}
                      className="rounded-lg border border-[var(--border-subtle)] p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-medium">{job.eventType}</span>
                        <Badge
                          tone={
                            job.status === 'completed'
                              ? 'success'
                              : job.status === 'dead_letter'
                                ? 'danger'
                                : 'warning'
                          }
                        >
                          {job.status} ({job.attemptCount}/{job.maxAttempts})
                        </Badge>
                      </div>
                      {job.lastError ? <p className="mt-1 text-rose-500">{job.lastError}</p> : null}
                      {job.status === 'dead_letter' ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          className="mt-2"
                          onClick={() => retryOutboxMutation.mutate(job.id)}
                        >
                          Retry Job
                        </Button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-[var(--text-muted)]">
                  No mail outbox jobs recorded yet.
                </p>
              )}
            </Card>
          </div>
        )
      ) : items.length === 0 ? (
        <StatePanel
          kind="empty"
          title="No Portfolio Mail messages yet"
          message="Outbound replies, visitor acknowledgements, and Resend inbound emails appear here once triggered."
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-2.5 lg:col-span-5">
            {items.map((msg) => (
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
                    {msg.direction === 'inbound' ? msg.fromEmail : msg.toEmails.join(', ')}
                  </span>
                  <Badge tone={deliveryTone(msg.deliveryStatus)}>
                    {msg.direction} · {msg.deliveryStatus}
                  </Badge>
                </div>
                <p className="mt-1.5 truncate text-sm font-semibold">
                  {msg.subject || '(No subject)'}
                </p>
                <p className="mt-1 line-clamp-2 text-xs text-[var(--text-secondary)]">
                  {msg.previewText}
                </p>
                <div className="mt-2 flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                  <span>
                    {new Date(msg.receivedAt || msg.sentAt || msg.createdAt).toLocaleString(
                      'en-IN',
                      {
                        timeZone: 'Asia/Kolkata',
                      },
                    )}{' '}
                    IST
                  </span>
                  {msg.attachmentCount ? <span>{msg.attachmentCount} attachment(s)</span> : null}
                </div>
              </button>
            ))}
          </div>

          <div className="lg:col-span-7">
            {!selectedId ? (
              <StatePanel
                kind="empty"
                title="Select a message"
                message="Inspect full plain-text content, delivery status, provider-verified thread history, and private attachment downloads."
              />
            ) : detailQuery.isLoading ? (
              <StatePanel kind="loading" title="Loading message..." />
            ) : detailQuery.isError || !detail ? (
              <StatePanel
                kind="error"
                title="Unable to load message"
                message={detailQuery.error?.message ?? 'Unable to retrieve message details'}
              />
            ) : (
              <Card
                title={detail.subject || '(No subject)'}
                description={`${detail.fromEmail} → ${detail.toEmails.join(', ')}`}
                actions={
                  <div className="flex flex-wrap gap-2">
                    <Badge tone={deliveryTone(detail.deliveryStatus)}>
                      {detail.deliveryStatus}
                    </Badge>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        markReadMutation.mutate({ id: detail.id, isRead: !detail.isRead })
                      }
                    >
                      {detail.isRead ? 'Mark Unread' : 'Mark Read'}
                    </Button>
                    {detail.direction === 'inbound' ? (
                      <Button size="sm" variant="primary" onClick={() => openReplyCompose(detail)}>
                        Reply
                      </Button>
                    ) : null}
                  </div>
                }
              >
                <div className="space-y-4">
                  <div className="rounded-lg bg-[var(--bg-muted)] p-4">
                    <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-[var(--text-primary)]">
                      {detail.bodyText}
                    </pre>
                  </div>

                  {detail.attachments.length > 0 ? (
                    <div>
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Attachments ({detail.attachments.length})
                      </p>
                      <ul className="space-y-2">
                        {detail.attachments.map((att) => (
                          <li
                            key={att.id}
                            className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-xs"
                          >
                            <div>
                              <p className="font-medium">{att.filename}</p>
                              <p className="font-mono text-[11px] text-[var(--text-muted)]">
                                {att.mimeType} · {(att.sizeBytes / 1024).toFixed(1)} KB
                              </p>
                            </div>
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={attachmentDownloadMutation.isPending}
                              onClick={() => attachmentDownloadMutation.mutate(att.id)}
                            >
                              Download
                            </Button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {detail.threadMessages.length > 1 ? (
                    <div className="border-t border-[var(--border-subtle)] pt-4">
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Provider-Linked Thread ({detail.threadMessages.length})
                      </p>
                      <ul className="space-y-1.5 text-xs">
                        {detail.threadMessages.map((tm) => (
                          <li
                            key={tm.id}
                            className="flex items-center justify-between rounded-lg bg-[var(--bg-muted)] px-3 py-2"
                          >
                            <span className="truncate">
                              {tm.direction}: {tm.fromEmail}
                            </span>
                            <Badge tone={deliveryTone(tm.deliveryStatus)}>
                              {tm.deliveryStatus}
                            </Badge>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              </Card>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
