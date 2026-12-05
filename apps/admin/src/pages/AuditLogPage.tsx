import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Badge, Button, Card, StatePanel } from '../components/ui/Primitives.js';
import { SearchIcon } from '../components/ui/Icons.js';
import { adminApi } from '../lib/apiClient.js';

export function AuditLogPage() {
  const [search, setSearch] = useState('');
  const [resultFilter, setResultFilter] = useState<'all' | 'success' | 'denied' | 'failure'>('all');
  const [targetFilter, setTargetFilter] = useState('');

  const query = useQuery({
    queryKey: ['admin', 'audit-logs', resultFilter, search, targetFilter],
    queryFn: () =>
      adminApi.listAuditLogs({
        result: resultFilter,
        ...(search.trim() ? { search: search.trim() } : {}),
        ...(targetFilter.trim() ? { targetType: targetFilter.trim() } : {}),
        limit: 100,
      }),
  });

  if (query.isLoading) {
    return <StatePanel kind="loading" title="Loading audit logs..." />;
  }

  if (query.isError) {
    return (
      <StatePanel
        kind="error"
        title="Unable to fetch audit log"
        message={query.error.message}
        action={
          <Button size="sm" variant="secondary" onClick={() => void query.refetch()}>
            Retry
          </Button>
        }
      />
    );
  }

  const items = query.data?.items ?? [];

  return (
    <Card
      title="Append-Only Activity & Security Log"
      description="Server-filtered trail of authentication, OTP challenges, session revocations, CMS mutations, enquiry replies, and operations."
    >
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative min-w-[200px] flex-1 max-w-xs">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="search"
            placeholder="Search action, target, or ID..."
            className="admin-input pl-9"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select
          className="admin-input w-auto"
          value={targetFilter}
          onChange={(e) => setTargetFilter(e.target.value)}
          aria-label="Filter by target table"
        >
          <option value="">All targets</option>
          <option value="projects">projects</option>
          <option value="contact_enquiries">contact_enquiries</option>
          <option value="email_messages">email_messages</option>
          <option value="media_assets">media_assets</option>
          <option value="admin_sessions">admin_sessions</option>
          <option value="integration_connections">integration_connections</option>
          <option value="system_maintenance">system_maintenance</option>
          <option value="cms_export">cms_export</option>
        </select>
        <select
          className="admin-input w-auto"
          value={resultFilter}
          onChange={(e) => setResultFilter(e.target.value as typeof resultFilter)}
          aria-label="Filter by result"
        >
          <option value="all">All results</option>
          <option value="success">success</option>
          <option value="denied">denied</option>
          <option value="failure">failure</option>
        </select>
      </div>

      {items.length === 0 ? (
        <StatePanel kind="empty" title="No matching audit entries" />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)]">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-muted)] text-[var(--text-muted)]">
                <th className="px-4 py-3 font-semibold">Timestamp (IST)</th>
                <th className="px-4 py-3 font-semibold">Action</th>
                <th className="px-4 py-3 font-semibold">Target</th>
                <th className="px-4 py-3 font-semibold">Result</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {items.map((item) => (
                <tr key={item.id} className="transition hover:bg-[var(--bg-surface-hover)]">
                  <td className="px-4 py-3 font-mono whitespace-nowrap text-[var(--text-muted)]">
                    {new Date(item.createdAt).toLocaleString('en-IN', {
                      timeZone: 'Asia/Kolkata',
                    })}
                  </td>
                  <td className="px-4 py-3 font-mono font-semibold text-[var(--text-primary)]">
                    {item.action}
                  </td>
                  <td className="px-4 py-3 font-mono text-[var(--text-secondary)]">
                    {item.targetType}
                    {item.targetId ? `:${item.targetId}` : ''}
                  </td>
                  <td className="px-4 py-3">
                    <Badge dot tone={item.result === 'success' ? 'success' : 'danger'}>
                      {item.result}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
