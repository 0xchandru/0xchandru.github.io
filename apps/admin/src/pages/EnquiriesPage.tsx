import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import {
  Badge,
  Button,
  Card,
  FormSheet,
  SearchBar,
  StatePanel,
} from '../components/ui/Primitives.js';
import { SkeletonBlock } from '../components/ui/Skeletons.js';
import { DownloadIcon, InboxIcon, SendIcon } from '../components/ui/Icons.js';
import { useToast } from '../components/ui/ToastProvider.js';
import { adminApi, type EnquiryListItem } from '../lib/apiClient.js';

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
  const isDesktop = useIsDesktop();

  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [replyOpen, setReplyOpen] = useState(false);
  const [notesDraft, setNotesDraft] = useState('');
  const [replySubject, setReplySubject] = useState('');
  const [replyMessage, setReplyMessage] = useState('');

  const listQuery = useQuery({
    queryKey: ['admin', 'enquiries', statusFilter, search],
    queryFn: () => adminApi.listEnquiries({ status: statusFilter, search: search.trim() }),
    placeholderData: (prev) => prev,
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
        setReplyOpen(false);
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
    setReplySubject(item.subject ? `Re: ${item.subject}` : 'Re: Portfolio Enquiry');
    setReplyMessage('');
    if (!isDesktop) {
      setMobileDetailOpen(true);
    }
  };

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

  const renderDetailContent = () => {
    if (!selectedId) {
      return (
        <div className="admin-surface flex flex-col items-center justify-center rounded-2xl px-6 py-16 text-center">
          <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <InboxIcon className="h-5 w-5" />
          </span>
          <p className="text-sm font-semibold">Select an enquiry to read</p>
          <p className="mt-1 max-w-sm text-xs text-[var(--text-secondary)]">
            Inspect full message text, outbox notification state, internal notes, or reply via
            Resend.
          </p>
        </div>
      );
    }

    if (detailQuery.isLoading) {
      return <StatePanel kind="loading" title="Loading enquiry details..." />;
    }

    if (detailQuery.isError || !detail) {
      return (
        <StatePanel
          kind="error"
          title="Failed to load enquiry detail"
          message={detailQuery.error?.message ?? 'Unable to retrieve enquiry detail'}
        />
      );
    }

    return (
      <div className="space-y-4">
        <Card
          title={detail.name}
          description={`${detail.email} · Source ${detail.sourcePage}`}
          actions={
            <div className="flex flex-wrap gap-1.5">
              <Badge dot tone={statusTone(detail.status)}>
                {detail.status}
              </Badge>
              <Button size="sm" variant="primary" onClick={() => setReplyOpen(true)}>
                <SendIcon className="h-3.5 w-3.5" />
                <span>Reply</span>
              </Button>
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
                  onClick={() => updateMutation.mutate({ id: detail.id, status: 'archived' })}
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
          <div className="space-y-4">
            <div className="admin-muted rounded-xl p-4 text-xs">
              <p className="font-semibold text-[var(--text-secondary)]">
                {detail.purpose} {detail.company ? `· ${detail.company}` : ''}
              </p>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[var(--text-primary)]">
                {detail.message}
              </p>
            </div>

            {detail.notificationJobId ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] px-3.5 py-2.5 text-xs">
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

            <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
              <label
                htmlFor="enquiry-admin-notes"
                className="block text-xs font-semibold text-[var(--text-secondary)]"
              >
                Internal Admin Notes
              </label>
              <textarea
                id="enquiry-admin-notes"
                rows={2}
                value={notesDraft}
                onChange={(e) => setNotesDraft(e.target.value)}
                className="admin-input"
                placeholder="Private notes about follow-up or context..."
              />
              <Button
                size="sm"
                variant="secondary"
                disabled={updateMutation.isPending}
                onClick={() => updateMutation.mutate({ id: detail.id, adminNotes: notesDraft })}
              >
                Save Notes
              </Button>
            </div>

            {detail.messages.length > 0 ? (
              <div className="border-t border-[var(--border-subtle)] pt-4">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Related Email History ({detail.messages.length})
                </p>
                <ul className="space-y-2">
                  {detail.messages.map((m) => (
                    <li key={m.id} className="admin-muted rounded-xl p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold">{m.subject}</span>
                        <Badge
                          tone={
                            m.deliveryStatus === 'delivered' || m.deliveryStatus === 'sent'
                              ? 'success'
                              : m.deliveryStatus === 'bounced' || m.deliveryStatus === 'failed'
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
          </div>
        </Card>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Top Toolbar */}
      <div className="admin-surface flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Enquiry status filter">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={statusFilter === tab.key}
              onClick={() => setStatusFilter(tab.key)}
              className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold transition ${
                statusFilter === tab.key
                  ? 'bg-[var(--accent)] text-white shadow-sm shadow-blue-600/20'
                  : 'bg-[var(--bg-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <Button
          size="sm"
          variant="secondary"
          disabled={exportMutation.isPending || items.length === 0}
          onClick={() => exportMutation.mutate()}
        >
          <DownloadIcon className="h-3.5 w-3.5" />
          <span>{exportMutation.isPending ? 'Exporting...' : 'Export JSON (Audited)'}</span>
        </Button>
      </div>

      {/* Search bar */}
      <SearchBar
        ariaLabel="Search enquiries"
        placeholder="Search name, email, subject..."
        value={search}
        onChange={setSearch}
      />

      {listQuery.isLoading ? (
        <div
          className="grid grid-cols-1 gap-5 lg:grid-cols-12"
          role="status"
          aria-label="Loading enquiries"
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
          title="No contact enquiries match"
          message="Submissions from your public contact form appear here immediately, even during Resend outages."
        />
      ) : (
        <div className="admin-stage grid grid-cols-1 gap-4 lg:h-[calc(100vh-280px)] lg:min-h-[520px] lg:max-h-[760px] lg:grid-cols-12 lg:items-stretch">
          <div className="admin-surface flex min-h-0 flex-col overflow-hidden rounded-2xl lg:col-span-5">
            <div className="flex shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-4 py-2.5 text-xs text-[var(--text-muted)]">
              <span className="font-medium">Inbox</span>
              <span className="font-mono">{items.length} shown</span>
            </div>
            <div className="admin-scroll-area max-h-[460px] min-h-0 flex-1 divide-y divide-[var(--border-subtle)] overflow-y-auto lg:max-h-none">
              {items.map((item) => {
                const active = selectedId === item.id;
                const initial = item.name.trim().slice(0, 2).toUpperCase() || '?';
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectEnquiry(item)}
                    className={`w-full p-4 text-left transition ${
                      active ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--bg-surface-hover)]'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--bg-muted)] text-xs font-bold text-[var(--text-primary)]">
                        {initial}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                            {item.name}
                          </p>
                          <Badge tone={statusTone(item.status)}>{item.status}</Badge>
                        </div>
                        <p className="truncate font-mono text-[11px] text-[var(--text-muted)]">
                          {item.email}
                        </p>
                        <p className="mt-1 truncate text-xs font-medium text-[var(--text-primary)]">
                          {item.subject || item.purpose}
                        </p>
                        <p className="mt-0.5 line-clamp-1 text-xs text-[var(--text-secondary)]">
                          {item.message}
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="hidden min-h-0 flex-col overflow-y-auto lg:col-span-7 lg:flex">
            {renderDetailContent()}
          </div>
        </div>
      )}

      {/* Mobile bottom-to-top enquiry detail sheet (never opens on lg desktop) */}
      <FormSheet
        open={Boolean(!isDesktop && selectedId && mobileDetailOpen)}
        onClose={() => setMobileDetailOpen(false)}
        title={detail ? detail.name : 'Enquiry Detail'}
        description={detail ? detail.email : undefined}
        confirmOnDirtyClose={false}
      >
        {renderDetailContent()}
      </FormSheet>

      {/* Responsive Reply Modal / Bottom Drawer */}
      <FormSheet
        open={Boolean(detail && replyOpen)}
        onClose={() => setReplyOpen(false)}
        title={detail ? `Reply to ${detail.name}` : 'Reply via Resend'}
        description={
          detail ? `Sends safely escaped email to ${detail.email} via Resend.` : undefined
        }
      >
        {detail ? (
          <form
            className="space-y-4"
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
              <label
                htmlFor="reply-subject"
                className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]"
              >
                Subject
              </label>
              <input
                id="reply-subject"
                type="text"
                required
                value={replySubject}
                onChange={(e) => setReplySubject(e.target.value)}
                className="admin-input"
              />
            </div>
            <div>
              <label
                htmlFor="reply-message"
                className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]"
              >
                Message
              </label>
              <textarea
                id="reply-message"
                rows={5}
                required
                value={replyMessage}
                onChange={(e) => setReplyMessage(e.target.value)}
                placeholder="Write your response..."
                className="admin-input"
              />
            </div>
            <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
              <Button type="button" variant="ghost" onClick={() => setReplyOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={replyMutation.isPending}>
                <SendIcon className="h-3.5 w-3.5" />
                <span>{replyMutation.isPending ? 'Sending Reply...' : 'Send Reply'}</span>
              </Button>
            </div>
          </form>
        ) : null}
      </FormSheet>
    </div>
  );
}
