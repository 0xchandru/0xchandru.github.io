import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { adminApi } from '../lib/apiClient.js';
import { Badge, Button, Card, StatePanel } from '../components/ui/Primitives.js';

export function AuditLogPage() {
  const [search, setSearch] = useState('');
  const [resultFilter, setResultFilter] = useState<'all' | 'success' | 'denied' | 'failure'>('all');

  const query = useQuery({
    queryKey: ['admin', 'audit-logs'],
    queryFn: () => adminApi.listAuditLogs(),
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

  const items = (query.data?.items ?? []).filter((item) => {
    if (resultFilter !== 'all' && item.result !== resultFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      item.action.toLowerCase().includes(q) ||
      item.targetType.toLowerCase().includes(q) ||
      (item.targetId ?? '').toLowerCase().includes(q)
    );
  });

  return (
    <Card
      title="Append-Only Activity & Security Log"
      description="Redacted trail of authentication, OTP challenges, session revocations, and CMS mutations."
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
                <th className="py-2 pr-4 font-medium">Timestamp</th>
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
                    {new Date(item.createdAt).toLocaleString()}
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
