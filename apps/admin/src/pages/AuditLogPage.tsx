import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
  Badge,
  Button,
  CompactToolbar,
  FilterDrawer,
  StatePanel,
} from '../components/ui/Primitives.js';
import { SkeletonBlock } from '../components/ui/Skeletons.js';
import { adminApi } from '../lib/apiClient.js';

export function AuditLogPage() {
  const [search, setSearch] = useState('');
  const [resultFilter, setResultFilter] = useState<'all' | 'success' | 'denied' | 'failure'>('all');
  const [targetFilter, setTargetFilter] = useState('');
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
  const [limit, setLimit] = useState(100);

  const query = useQuery({
    queryKey: ['admin', 'audit-logs', resultFilter, search, targetFilter, limit],
    queryFn: () =>
      adminApi.listAuditLogs({
        result: resultFilter,
        ...(search.trim() ? { search: search.trim() } : {}),
        ...(targetFilter.trim() ? { targetType: targetFilter.trim() } : {}),
        limit,
      }),
    placeholderData: (prev) => prev,
  });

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
  const hasActiveFilters = resultFilter !== 'all' || targetFilter !== '';

  return (
    <div className="space-y-4">
      <CompactToolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search action, target, or ID..."
        searchAriaLabel="Search audit logs"
        hasActiveFilters={hasActiveFilters}
        onOpenFilters={() => setFilterDrawerOpen((v) => !v)}
        filterAriaLabel="Filter audit logs"
      />

      <FilterDrawer
        open={filterDrawerOpen}
        onClose={() => setFilterDrawerOpen(false)}
        title="Filter Audit Trail"
        onReset={() => {
          setTargetFilter('');
          setResultFilter('all');
        }}
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Target Entity Table
            </label>
            <select
              className="admin-input"
              value={targetFilter}
              onChange={(e) => setTargetFilter(e.target.value)}
              aria-label="Filter by target table"
            >
              <option value="">All targets</option>
              <option value="projects">projects</option>
              <option value="certifications">certifications</option>
              <option value="experiences">experiences</option>
              <option value="social_links">social_links</option>
              <option value="contact_enquiries">contact_enquiries</option>
              <option value="email_messages">email_messages</option>
              <option value="media_assets">media_assets</option>
              <option value="admin_sessions">admin_sessions</option>
              <option value="integration_connections">integration_connections</option>
              <option value="system_maintenance">system_maintenance</option>
              <option value="cms_export">cms_export</option>
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Event Outcome
            </label>
            <select
              className="admin-input"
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
        </div>
      </FilterDrawer>

      {query.isLoading ? (
        <div
          className="admin-surface space-y-2.5 rounded-2xl p-4"
          role="status"
          aria-label="Loading audit entries"
        >
          {Array.from({ length: 6 }).map((_, idx) => (
            <SkeletonBlock key={idx} className="h-11 w-full rounded-xl" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <StatePanel kind="empty" title="No matching audit entries" />
      ) : (
        <>
          <div className="admin-stage admin-surface overflow-hidden rounded-2xl">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="bg-[var(--bg-muted)]">
                  <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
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
          </div>

          {items.length >= limit ? (
            <div className="flex justify-center pt-1">
              <Button
                size="sm"
                variant="secondary"
                disabled={query.isFetching}
                onClick={() => setLimit((prev) => prev + 100)}
              >
                {query.isFetching ? 'Loading more...' : 'Load More Entries'}
              </Button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
