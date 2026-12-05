import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Badge, Button, Card, StatePanel } from '../components/ui/Primitives.js';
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
        <input
          type="search"
          placeholder="Search action, target, or ID..."
          className="admin-input max-w-xs"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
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
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                <th className="py-2 pr-4 font-medium">Timestamp (IST)</th>
                <th className="py-2 pr-4 font-medium">Action</th>
                <th className="py-2 pr-4 font-medium">Target</th>
                <th className="py-2 pr-4 font-medium">Result</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr
                  key={item.id}
                  className="border-b border-[var(--border-subtle)] last:border-b-0"
                >
                  <td className="py-2.5 pr-4 font-mono whitespace-nowrap text-[var(--text-muted)]">
                    {new Date(item.createdAt).toLocaleString('en-IN', {
                      timeZone: 'Asia/Kolkata',
                    })}
                  </td>
                  <td className="py-2.5 pr-4 font-mono font-medium">{item.action}</td>
                  <td className="py-2.5 pr-4 font-mono text-[var(--text-secondary)]">
                    {item.targetType}
                    {item.targetId ? `:${item.targetId}` : ''}
                  </td>
                  <td className="py-2.5 pr-4">
                    <Badge tone={item.result === 'success' ? 'success' : 'danger'}>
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
