import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAsync } from '../hooks/useAsync';
import { useAuth } from '../hooks/useAuth';
import { api } from '../services/api';
import type { ComplaintStatus } from '../types';
import { STATUS_LABELS } from '../services/format';
import { ComplaintList } from '../components/ComplaintCard';
import { EmptyState, ErrorState, Field, SkeletonList } from '../components/Ui';
import { PlusIcon } from '../components/Icons';

const STATUSES: ComplaintStatus[] = [
  'AWAITING_MATERIAL',
  'AWAITING_OBSERVATIONS',
  'OBSERVATIONS',
  'AWAITING_BO_RSH_CONFIRM',
  'AWAITING_CLOSURE',
  'CLOSED',
];

export function ComplaintsPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const scope = params.get('scope') || 'ALL';
  const status = (params.get('status') || '') as ComplaintStatus | '';
  const search = params.get('q') || '';
  const openOnly = params.get('openOnly') === 'true';

  const query = useMemo(
    () => ({
      scope,
      status: status || undefined,
      search: search || undefined,
      openOnly: openOnly || undefined,
      pageSize: 80,
    }),
    [scope, status, search, openOnly]
  );

  const { data, loading, error, reload } = useAsync(
    (signal) => api.listComplaints(query, signal),
    [query]
  );

  function set(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    // Replace so typing/filter changes do not stack history entries; back
    // leaves the list (or the prior page) in one step instead of undoing
    // each keystroke. The URL stays shareable via replaceState.
    setParams(next, { replace: true });
  }

  return (
    <>
      {user?.canCreateComplaints && (
        <div className="page-actions">
          <Link to="/complaints/new" className="button button--primary">
            <PlusIcon /> New complaint
          </Link>
        </div>
      )}

      <div className="stack" style={{ marginBottom: 18 }}>
        <Field label="Search">
          <input
            className="input"
            value={search}
            placeholder="Dealer, product, details"
            onChange={(event) => set('q', event.target.value)}
          />
        </Field>
        <Field label="Status">
          <select className="input" value={status} onChange={(event) => set('status', event.target.value)}>
            <option value="">Any status</option>
            {STATUSES.map((value) => (
              <option key={value} value={value}>
                {STATUS_LABELS[value]}
              </option>
            ))}
          </select>
        </Field>
      </div>

      {loading && !data && <SkeletonList />}
      {error && <ErrorState message={error} onRetry={reload} />}
      {data && data.complaints.length === 0 && (
        <EmptyState title="No complaints" message="Nothing matches these filters." />
      )}
      {data && data.complaints.length > 0 && <ComplaintList complaints={data.complaints} />}
    </>
  );
}
