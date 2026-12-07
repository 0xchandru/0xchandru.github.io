import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import {
  Badge,
  Button,
  Card,
  FloatingAddButton,
  FormSheet,
  SearchBar,
  StatePanel,
} from '../components/ui/Primitives.js';
import { EmailBodyReader } from '../components/ui/EmailBodyReader.js';
import { SkeletonBlock } from '../components/ui/Skeletons.js';
import { DownloadIcon, EditIcon, MailIcon, RefreshIcon, SendIcon } from '../components/ui/Icons.js';
import { useToast } from '../components/ui/ToastProvider.js';
import { adminApi, type PortfolioMailMessageRecord } from '../lib/apiClient.js';
import { formatEmailPreviewSnippet } from '../lib/emailFormat.js';

function useIsDesktop(minWidthPx = 1024): boolean {
  const [isDesktop, setIsDesktop] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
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
  const isDesktop = useIsDesktop();

  const [tab, setTab] = useState<'all' | 'inbound' | 'outbound' | 'webhooks'>('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeTo, setComposeTo] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [composeThreadId, setComposeThreadId] = useState<string | undefined>(undefined);
  const [attachmentMediaIds, setAttachmentMediaIds] = useState<string[]>([]);

  const mailQuery = useQuery({
    queryKey: ['admin', 'mail', 'messages', tab === 'webhooks' ? 'all' : tab, search],
    queryFn: () =>
      adminApi.listMailMessages({
        direction: tab === 'webhooks' ? 'all' : tab,
        search: search.trim(),
      }),
    placeholderData: (prev) => prev,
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

  const attachableMediaQuery = useQuery({
    queryKey: ['admin', 'media', 'mail-attachable'],
    enabled: composeOpen,
    queryFn: () => adminApi.listMedia({ status: 'ready', limit: 30 }),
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
        ...(attachmentMediaIds.length > 0 ? { attachmentMediaIds } : {}),
      }),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'mail'] });
      if (res.sendStatus === 'sent') {
        setComposeOpen(false);
        setComposeTo('');
        setComposeSubject('');
        setComposeBody('');
        setComposeThreadId(undefined);
        setAttachmentMediaIds([]);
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

  const renderMessageDetail = () => {
    if (!selectedId) {
      return (
        <div className="admin-surface flex min-h-[340px] flex-col items-center justify-center rounded-2xl px-6 py-16 text-center">
          <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <MailIcon className="h-5 w-5" />
          </span>
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            Select an email to read
          </p>
          <p className="mt-1 max-w-sm text-xs text-[var(--text-secondary)]">
            Read full messages, download attachments, inspect threads, or reply directly via Resend.
          </p>
        </div>
      );
    }

    if (detailQuery.isLoading) {
      return <StatePanel kind="loading" title="Loading message..." />;
    }

    if (detailQuery.isError || !detail) {
      return (
        <StatePanel
          kind="error"
          title="Unable to load message"
          message={detailQuery.error?.message ?? 'Unable to retrieve message details'}
        />
      );
    }

    return (
      <Card
        title={detail.subject || '(No subject)'}
        description={`${detail.fromEmail} → ${detail.toEmails.join(', ')}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Badge dot tone={deliveryTone(detail.deliveryStatus)}>
              {detail.deliveryStatus}
            </Badge>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => markReadMutation.mutate({ id: detail.id, isRead: !detail.isRead })}
            >
              {detail.isRead ? 'Mark Unread' : 'Mark Read'}
            </Button>
            {detail.direction === 'inbound' ? (
              <Button size="sm" variant="primary" onClick={() => openReplyCompose(detail)}>
                <SendIcon className="h-3.5 w-3.5" />
                <span>Reply</span>
              </Button>
            ) : null}
          </div>
        }
      >
        <div className="space-y-4">
          <div className="admin-muted rounded-xl p-4">
            <EmailBodyReader bodyText={detail.bodyText} sanitizedHtml={detail.sanitizedHtml} />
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
                    className="admin-muted flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[var(--text-primary)]">{att.filename}</p>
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
                      <DownloadIcon className="h-3.5 w-3.5" />
                      <span>Download</span>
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
                    className="admin-muted flex items-center justify-between rounded-xl px-3.5 py-2.5"
                  >
                    <span className="truncate">
                      {tm.direction}: {tm.fromEmail}
                    </span>
                    <Badge tone={deliveryTone(tm.deliveryStatus)}>{tm.deliveryStatus}</Badge>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </Card>
    );
  };

  return (
    <div className="space-y-4">
      {/* Top Mailbox Bar matching Reference Image 4 */}
      <div className="admin-surface rounded-2xl p-4">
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
                className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold transition ${
                  tab === key
                    ? 'bg-[var(--accent)] text-white shadow-sm shadow-blue-600/20'
                    : 'bg-[var(--bg-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {config?.fromEmail ? (
              <span className="admin-muted rounded-lg px-2.5 py-1 font-mono text-[11px] text-[var(--text-secondary)]">
                {config.fromEmail}
              </span>
            ) : null}
            <Badge dot tone={config?.resendConfigured ? 'success' : 'warning'}>
              Resend: {config?.resendConfigured ? 'On' : 'Disabled'}
            </Badge>
            <Button
              size="sm"
              variant="primary"
              className="hidden sm:inline-flex"
              onClick={() => {
                setComposeThreadId(undefined);
                setComposeOpen(true);
              }}
            >
              <EditIcon className="h-3.5 w-3.5" />
              <span>Compose</span>
            </Button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3 text-xs">
          {config ? (
            <>
              <Badge tone={config.inboundEnabled ? 'success' : 'neutral'}>
                Inbound Domain: {config.inboundEnabled ? 'Enabled' : 'Disabled'}
              </Badge>
              <Badge tone={config.webhookConfigured ? 'success' : 'warning'}>
                Svix Webhook Secret: {config.webhookConfigured ? 'Configured' : 'Missing'}
              </Badge>
            </>
          ) : (
            <>
              <SkeletonBlock className="h-6 w-36 rounded-full" />
              <SkeletonBlock className="h-6 w-40 rounded-full" />
            </>
          )}
        </div>
      </div>

      {tab !== 'webhooks' ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SearchBar
            ariaLabel="Search portfolio mail"
            placeholder="Search sender, recipient, subject..."
            value={search}
            onChange={setSearch}
          />
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void mailQuery.refetch()}
            disabled={mailQuery.isFetching}
          >
            <RefreshIcon className={`h-3.5 w-3.5 ${mailQuery.isFetching ? 'animate-spin' : ''}`} />
            <span>Sync</span>
          </Button>
        </div>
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
                <ul className="admin-scroll-area max-h-[420px] space-y-2.5 pr-1">
                  {webhooksQuery.data.webhooks.map((w) => (
                    <li key={w.id} className="admin-muted rounded-xl p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold">{w.eventType}</span>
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
                <ul className="admin-scroll-area max-h-[420px] space-y-2.5 pr-1">
                  {webhooksQuery.data.jobs.map((job) => (
                    <li key={job.id} className="admin-muted rounded-xl p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold">{job.eventType}</span>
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
      ) : mailQuery.isLoading ? (
        <div
          className="grid grid-cols-1 gap-5 lg:grid-cols-12"
          role="status"
          aria-label="Loading portfolio mail"
        >
          <div className="admin-surface space-y-2.5 rounded-2xl p-4 lg:col-span-5">
            {Array.from({ length: 5 }).map((_, idx) => (
              <SkeletonBlock key={idx} className="h-16 w-full rounded-xl" />
            ))}
          </div>
          <div className="admin-surface hidden space-y-3 rounded-2xl p-6 lg:col-span-7 lg:block">
            <SkeletonBlock className="h-5 w-48" />
            <SkeletonBlock className="h-4 w-64" />
            <SkeletonBlock className="h-40 w-full rounded-xl" />
          </div>
        </div>
      ) : items.length === 0 ? (
        <StatePanel
          kind="empty"
          title="No Portfolio Mail messages yet"
          message="Outbound replies, visitor acknowledgements, and Resend inbound emails appear here once triggered."
        />
      ) : (
        <div className="admin-stage grid grid-cols-1 gap-4 lg:h-[calc(100vh-280px)] lg:min-h-[520px] lg:max-h-[760px] lg:grid-cols-12 lg:items-stretch">
          <div className="admin-surface flex min-h-0 flex-col overflow-hidden rounded-2xl lg:col-span-5">
            <div className="flex shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-4 py-2.5 text-xs text-[var(--text-muted)]">
              <span className="font-medium">Messages</span>
              <span className="font-mono">{items.length} shown</span>
            </div>
            <div className="admin-scroll-area max-h-[460px] min-h-0 flex-1 divide-y divide-[var(--border-subtle)] overflow-y-auto lg:max-h-none">
              {items.map((msg) => {
                const displayAddr =
                  msg.direction === 'inbound' ? msg.fromEmail : msg.toEmails.join(', ');
                const initial = displayAddr.slice(0, 2).toUpperCase() || '@';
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
                          <span className="truncate font-mono text-xs font-semibold text-[var(--text-primary)]">
                            {displayAddr}
                          </span>
                          <Badge tone={deliveryTone(msg.deliveryStatus)}>
                            {msg.deliveryStatus}
                          </Badge>
                        </div>
                        <p className="mt-1 truncate text-sm font-semibold text-[var(--text-primary)]">
                          {msg.subject || '(No subject)'}
                        </p>
                        <p className="mt-0.5 line-clamp-1 text-xs text-[var(--text-secondary)]">
                          {formatEmailPreviewSnippet(msg.previewText || '') ||
                            'No preview available'}
                        </p>
                        <p className="mt-1.5 font-mono text-[10px] text-[var(--text-muted)]">
                          {new Date(msg.receivedAt || msg.sentAt || msg.createdAt).toLocaleString(
                            'en-IN',
                            { timeZone: 'Asia/Kolkata' },
                          )}{' '}
                          IST
                          {msg.attachmentCount ? ` · ${msg.attachmentCount} attachment(s)` : ''}
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="hidden min-h-0 flex-col overflow-y-auto lg:col-span-7 lg:flex">
            {renderMessageDetail()}
          </div>
        </div>
      )}

      {/* Mobile reading sheet (never renders on lg desktop) */}
      <FormSheet
        open={Boolean(!isDesktop && selectedId && mobileDetailOpen && tab !== 'webhooks')}
        onClose={() => setMobileDetailOpen(false)}
        title={detail ? detail.subject || '(No subject)' : 'Message Detail'}
        description={detail ? detail.fromEmail : undefined}
        confirmOnDirtyClose={false}
      >
        {renderMessageDetail()}
      </FormSheet>

      {/* Responsive Compose Modal / Bottom Sheet Drawer */}
      <FormSheet
        open={composeOpen}
        onClose={() => setComposeOpen(false)}
        title={composeThreadId ? 'Reply in Thread' : 'Compose Portfolio Mail'}
        description={`Delivered via Resend from ${config?.fromEmail || 'verified domain'}.`}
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
              <label
                htmlFor="compose-to"
                className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]"
              >
                Recipient Email
              </label>
              <input
                id="compose-to"
                type="email"
                required
                value={composeTo}
                onChange={(e) => setComposeTo(e.target.value)}
                className="admin-input"
              />
            </div>
            <div>
              <label
                htmlFor="compose-subject"
                className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]"
              >
                Subject
              </label>
              <input
                id="compose-subject"
                type="text"
                required
                value={composeSubject}
                onChange={(e) => setComposeSubject(e.target.value)}
                className="admin-input"
              />
            </div>
          </div>
          <div>
            <label
              htmlFor="compose-body"
              className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]"
            >
              Plain-Text Message Body
            </label>
            <textarea
              id="compose-body"
              rows={5}
              required
              value={composeBody}
              onChange={(e) => setComposeBody(e.target.value)}
              className="admin-input"
            />
          </div>
          {attachableMediaQuery.data?.items.length ? (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                Attach R2 Assets ({attachmentMediaIds.length}/5 selected)
              </label>
              <div className="admin-muted max-h-28 space-y-1.5 overflow-y-auto rounded-xl p-2.5 text-xs">
                {attachableMediaQuery.data.items.map((asset) => {
                  const checked = attachmentMediaIds.includes(asset.id);
                  return (
                    <label key={asset.id} className="flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={!checked && attachmentMediaIds.length >= 5}
                        onChange={(e) => {
                          setAttachmentMediaIds((prev) =>
                            e.target.checked
                              ? [...prev, asset.id].slice(0, 5)
                              : prev.filter((id) => id !== asset.id),
                          );
                        }}
                        className="h-3.5 w-3.5 rounded accent-[var(--accent)]"
                      />
                      <span className="truncate font-medium">{asset.displayFilename}</span>
                      <span className="shrink-0 font-mono text-[10px] text-[var(--text-muted)]">
                        {asset.bucketScope}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
            <Button type="button" variant="ghost" onClick={() => setComposeOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={sendMutation.isPending}>
              <SendIcon className="h-3.5 w-3.5" />
              <span>{sendMutation.isPending ? 'Sending...' : 'Send Email'}</span>
            </Button>
          </div>
        </form>
      </FormSheet>

      <FloatingAddButton
        onClick={() => {
          setComposeThreadId(undefined);
          setComposeOpen(true);
        }}
        label="Compose Email"
      />
    </div>
  );
}
