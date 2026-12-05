import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Badge, Button, Card, StatePanel } from '../components/ui/Primitives.js';
import { useToast } from '../components/ui/ToastProvider.js';
import { adminApi, type EnquiryListItem } from '../lib/apiClient.js';

const STATUS_TABS: Array<{ key: string; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'new', label: 'New' },
  { key: 'read', label: 'Read' },
  { key: 'replied', label: 'Replied' },
  { key: 'archived', label: 'Archived' },
  { key: 'spam', label: 'Spam' },
];

function statusTone(status: string): 'info' | 'neutral' | 'success' | 'warning' | 'danger' {
  switch (status) {
    case 'new':
      return 'info';
    case 'replied':
      return 'success';
    case 'spam':
      return 'danger';
    case 'archived':
      return 'warning';
    default:
      return 'neutral';
  }
}

export function EnquiriesPage() {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [replySubject, setReplySubject] = useState('');
  const [replyMessage, setReplyMessage] = useState('');

  const listQuery = useQuery({
    queryKey: ['admin', 'enquiries', statusFilter, search],
    queryFn: () => adminApi.listEnquiries({ status: statusFilter, search: search.trim() }),
  });

  const detailQuery = useQuery({
    queryKey: ['admin', 'enquiries', 'detail', selectedId],
    enabled: Boolean(selectedId),
    queryFn: () => adminApi.getEnquiryDetail(selectedId!),
  });

  const updateMutation = useMutation({
    mutationFn: (vars: { id: string; status?: EnquiryListItem['status']; adminNotes?: string }) =>
      adminApi.updateEnquiry(vars.id, {
        ...(vars.status ? { status: vars.status } : {}),
        ...(vars.adminNotes !== undefined ? { adminNotes: vars.adminNotes } : {}),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'enquiries'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'overview'] });
      pushToast({ tone: 'success', title: 'Enquiry updated' });
    },
    onError: (err) => pushToast({ tone: 'error', title: err.message }),
  });

  const replyMutation = useMutation({
    mutationFn: (vars: { id: string; subject: string; message: string }) =>
      adminApi.replyEnquiry(vars.id, { subject: vars.subject, message: vars.message }),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'enquiries'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'mail'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'overview'] });
      if (res.sendStatus === 'sent') {
        setReplyMessage('');
        pushToast({ tone: 'success', title: 'Reply delivered via Resend' });
      } else {
        pushToast({
          tone: 'error',
          title: res.errorSummary || 'Reply saved locally, but Resend delivery failed',
        });
      }
    },
    onError: (err) => pushToast({ tone: 'error', title: err.message }),
  });

  const retryOutboxMutation = useMutation({
    mutationFn: (jobId: string) => adminApi.retryMailOutboxJob(jobId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'enquiries'] });
      pushToast({ tone: 'success', title: 'Notification job re-queued for delivery' });
    },
    onError: (err) => pushToast({ tone: 'error', title: err.message }),
  });

  const exportMutation = useMutation({
    mutationFn: () => adminApi.exportEnquiries(),
    onSuccess: (res) => {
      const blob = new Blob([JSON.stringify(res, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `enquiries-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      pushToast({ tone: 'success', title: `Exported ${res.count} enquiries (audited)` });
    },
    onError: (err) => pushToast({ tone: 'error', title: err.message }),
  });

  const selectEnquiry = (item: EnquiryListItem) => {
    setSelectedId(item.id);
    setNotesDraft(item.adminNotes || '');
    setReplySubject(item.subject ? `Re: ${item.subject}` : `Re: Portfolio Enquiry`);
    setReplyMessage('');
  };

  if (listQuery.isLoading) {
    return <StatePanel kind="loading" title="Loading contact enquiries..." />;
  }

  if (listQuery.isError) {
    return (
      <StatePanel
        kind="error"
        title="Unable to load enquiries"
        message={listQuery.error.message}
        action={
          <Button size="sm" onClick={() => void listQuery.refetch()}>
            Retry
          </Button>
        }
      />
    );
  }

  const items = listQuery.data?.items ?? [];
  const detail = detailQuery.data?.enquiry;

  return (
    <div className="space-y-6">
      <Card
        title="Contact Enquiries"
        description="Persistent submissions stored before email notifications run. Reply via Resend, track status, and keep internal notes."
        actions={
          <Button
            size="sm"
            variant="secondary"
            disabled={exportMutation.isPending || items.length === 0}
            onClick={() => exportMutation.mutate()}
          >
            {exportMutation.isPending ? 'Exporting...' : 'Export JSON (Audited)'}
          </Button>
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Enquiry status filter">
            {STATUS_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={statusFilter === tab.key}
                onClick={() => setStatusFilter(tab.key)}
                className={`min-h-[36px] rounded-lg px-3 text-xs font-medium transition ${
                  statusFilter === tab.key
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'bg-[var(--bg-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <input
            type="search"
            aria-label="Search enquiries"
            placeholder="Search name, email, subject..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="admin-surface min-h-[38px] w-full max-w-xs rounded-lg px-3 text-xs outline-none focus:border-[var(--accent)]"
          />
        </div>
      </Card>

      {items.length === 0 ? (
        <StatePanel
          kind="empty"
          title="No contact enquiries match"
          message="Submissions from your public contact form appear here immediately, even during Resend outages."
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-2.5 lg:col-span-5">
            {items.map((item) => {
              const active = selectedId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectEnquiry(item)}
                  className={`admin-surface w-full rounded-xl p-4 text-left transition ${
                    active
                      ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]'
                      : 'hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{item.name}</p>
                      <p className="truncate font-mono text-xs text-[var(--text-muted)]">
                        {item.email}
                      </p>
                    </div>
                    <Badge tone={statusTone(item.status)}>{item.status}</Badge>
                  </div>
                  <p className="mt-2 truncate text-xs font-medium text-[var(--text-primary)]">
                    {item.subject || item.purpose}
                  </p>
                  <p className="mt-1 line-clamp-2 text-xs text-[var(--text-secondary)]">
                    {item.message}
                  </p>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                    <span>
                      {new Date(item.createdAt).toLocaleString('en-IN', {
                        timeZone: 'Asia/Kolkata',
                      })}{' '}
                      IST
                    </span>
                    {item.notificationStatus && item.notificationStatus !== 'completed' ? (
                      <Badge
                        tone={item.notificationStatus === 'dead_letter' ? 'danger' : 'warning'}
                      >
                        mail: {item.notificationStatus}
                      </Badge>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-7">
            {!selectedId ? (
              <StatePanel
                kind="empty"
                title="Select an enquiry"
                message="Pick an enquiry on the left to inspect its full plain-text message, outbox notification state, internal notes, and send a reply."
              />
            ) : detailQuery.isLoading ? (
              <StatePanel kind="loading" title="Loading enquiry details..." />
            ) : detailQuery.isError || !detail ? (
              <StatePanel
                kind="error"
                title="Failed to load enquiry detail"
                message={detailQuery.error?.message ?? 'Unable to retrieve enquiry detail'}
              />
            ) : (
              <div className="space-y-4">
                <Card
                  title={detail.name}
                  description={`${detail.email} · Source ${detail.sourcePage}`}
                  actions={
                    <div className="flex flex-wrap gap-1.5">
                      <Badge tone={statusTone(detail.status)}>{detail.status}</Badge>
                      {detail.status !== 'read' ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => updateMutation.mutate({ id: detail.id, status: 'read' })}
                        >
                          Mark Read
                        </Button>
                      ) : null}
                      {detail.status !== 'archived' ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            updateMutation.mutate({ id: detail.id, status: 'archived' })
                          }
                        >
                          Archive
                        </Button>
                      ) : null}
                      {detail.status !== 'spam' ? (
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => updateMutation.mutate({ id: detail.id, status: 'spam' })}
                        >
                          Spam
                        </Button>
                      ) : null}
                    </div>
                  }
                >
                  <div className="space-y-3">
                    <div className="rounded-lg bg-[var(--bg-muted)] p-3 text-xs">
                      <p className="font-semibold text-[var(--text-secondary)]">
                        {detail.purpose} {detail.company ? `· ${detail.company}` : ''}
                      </p>
                      <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[var(--text-primary)]">
                        {detail.message}
                      </p>
                    </div>

                    {detail.notificationJobId ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-xs">
                        <span>
                          Outbox notification: <strong>{detail.notificationStatus}</strong>
                          {detail.notificationError ? ` (${detail.notificationError})` : ''}
                        </span>
                        {detail.notificationStatus === 'dead_letter' ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => retryOutboxMutation.mutate(detail.notificationJobId!)}
                          >
                            Retry Notification
                          </Button>
                        ) : null}
                      </div>
                    ) : null}

                    <div className="space-y-2">
                      <label
                        htmlFor="enquiry-admin-notes"
                        className="block text-xs font-medium text-[var(--text-secondary)]"
                      >
                        Internal Admin Notes
                      </label>
                      <textarea
                        id="enquiry-admin-notes"
                        rows={2}
                        value={notesDraft}
                        onChange={(e) => setNotesDraft(e.target.value)}
                        className="admin-surface w-full rounded-lg p-2.5 text-xs outline-none focus:border-[var(--accent)]"
                        placeholder="Private notes about follow-up or context..."
                      />
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={updateMutation.isPending}
                        onClick={() =>
                          updateMutation.mutate({ id: detail.id, adminNotes: notesDraft })
                        }
                      >
                        Save Notes
                      </Button>
                    </div>
                  </div>
                </Card>

                <Card
                  title="Reply via Resend"
                  description={`Sends safely escaped plain-text + HTML email to ${detail.email} from your verified Portfolio Mail sender.`}
                >
                  <form
                    className="space-y-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      replyMutation.mutate({
                        id: detail.id,
                        subject: replySubject,
                        message: replyMessage,
                      });
                    }}
                  >
                    <div>
                      <label htmlFor="reply-subject" className="mb-1 block text-xs font-medium">
                        Subject
                      </label>
                      <input
                        id="reply-subject"
                        type="text"
                        required
                        value={replySubject}
                        onChange={(e) => setReplySubject(e.target.value)}
                        className="admin-surface min-h-[38px] w-full rounded-lg px-3 text-xs outline-none focus:border-[var(--accent)]"
                      />
                    </div>
                    <div>
                      <label htmlFor="reply-message" className="mb-1 block text-xs font-medium">
                        Message
                      </label>
                      <textarea
                        id="reply-message"
                        rows={5}
                        required
                        value={replyMessage}
                        onChange={(e) => setReplyMessage(e.target.value)}
                        placeholder="Write your response..."
                        className="admin-surface w-full rounded-lg p-3 text-xs outline-none focus:border-[var(--accent)]"
                      />
                    </div>
                    <Button
                      type="submit"
                      variant="primary"
                      size="sm"
                      disabled={replyMutation.isPending}
                    >
                      {replyMutation.isPending ? 'Sending Reply...' : 'Send Reply'}
                    </Button>
                  </form>

                  {detail.messages.length > 0 ? (
                    <div className="mt-5 border-t border-[var(--border-subtle)] pt-4">
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Related Email History ({detail.messages.length})
                      </p>
                      <ul className="space-y-2">
                        {detail.messages.map((m) => (
                          <li key={m.id} className="rounded-lg bg-[var(--bg-muted)] p-3 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-medium">{m.subject}</span>
                              <Badge
                                tone={
                                  m.deliveryStatus === 'delivered' || m.deliveryStatus === 'sent'
                                    ? 'success'
                                    : m.deliveryStatus === 'bounced' ||
                                        m.deliveryStatus === 'failed'
                                      ? 'danger'
                                      : 'neutral'
                                }
                              >
                                {m.direction} · {m.deliveryStatus}
                              </Badge>
                            </div>
                            <p className="mt-1 whitespace-pre-wrap text-[var(--text-secondary)]">
                              {m.bodyText}
                            </p>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </Card>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
