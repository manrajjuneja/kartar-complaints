import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAsync } from '../hooks/useAsync';
import { api } from '../services/api';
import { addDaysIso, rupees, todayIso } from '../services/format';
import { ChartLegend, SERIES_COLORS, StackedBarChart, TrendChart } from '../components/Charts';
import { ErrorState, SkeletonList, StatCard } from '../components/Ui';

type RangeKey = 'MONTH' | 'DAYS_30' | 'DAYS_90' | 'ALL';

const RANGES: { key: RangeKey; label: string }[] = [
  { key: 'MONTH', label: 'This month' },
  { key: 'DAYS_30', label: 'Last 30 days' },
  { key: 'DAYS_90', label: 'Last 90 days' },
  { key: 'ALL', label: 'All time' },
];

function rangeToDates(key: RangeKey): { from?: string; to?: string } {
  const today = todayIso();
  switch (key) {
    case 'MONTH':
      return { from: `${today.slice(0, 8)}01`, to: today };
    case 'DAYS_30':
      return { from: addDaysIso(today, -29), to: today };
    case 'DAYS_90':
      return { from: addDaysIso(today, -89), to: today };
    default:
      return {};
  }
}

export function AdminDashboardPage() {
  const navigate = useNavigate();
  const [range, setRange] = useState<RangeKey>('MONTH');
  const dates = useMemo(() => rangeToDates(range), [range]);
  const { data, loading, error, reload } = useAsync(
    (signal) => api.adminDashboard(dates, signal),
    [range]
  );

  if (loading && !data) return <SkeletonList rows={4} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return null;

  const { summary } = data;

  return (
    <>
      <div className="chip-row" style={{ marginBottom: 16 }}>
        {RANGES.map((entry) => (
          <button
            key={entry.key}
            type="button"
            className={`chip ${range === entry.key ? 'chip--active' : ''}`}
            onClick={() => setRange(entry.key)}
          >
            {entry.label}
          </button>
        ))}
      </div>

      <div className="stat-grid" style={{ marginBottom: 18 }}>
        <StatCard value={summary.open} label="Open" onClick={() => navigate('/complaints?openOnly=true')} />
        <StatCard value={summary.awaitingClosure} label="To close" tone="info" />
        <StatCard value={summary.closed} label="Closed" />
        <StatCard value={rupees(summary.costTotal)} label="Cost" />
      </div>

      <div className="page-actions" style={{ marginBottom: 18 }}>
        <Link to="/admin/reports" className="button button--secondary">
          Export reports
        </Link>
        <Link to="/admin/catalogs" className="button button--ghost">
          Catalogs
        </Link>
        <Link to="/admin/people" className="button button--ghost">
          People
        </Link>
      </div>

      <section className="card card--padded" style={{ marginBottom: 16 }}>
        <h2 className="section-title">Raised vs closed</h2>
        <TrendChart
          points={data.trend.map((point) => ({ date: point.date, created: point.created, completed: point.closed }))}
        />
        <ChartLegend
          items={[
            { name: 'Raised', color: SERIES_COLORS.created },
            { name: 'Closed', color: SERIES_COLORS.completed },
          ]}
        />
      </section>

      <section className="card card--padded" style={{ marginBottom: 16 }}>
        <h2 className="section-title">By product</h2>
        <StackedBarChart
          emptyMessage="No complaints in this period."
          rows={data.byProduct.map((row) => ({
            label: row.code,
            segments: [
              { name: 'Open', value: row.total - row.closed, color: SERIES_COLORS.pending },
              { name: 'Closed', value: row.closed, color: SERIES_COLORS.completed },
            ],
          }))}
        />
      </section>

      <section className="card card--padded">
        <h2 className="section-title">By RSH</h2>
        <div className="stack">
          {data.rshWise.map((row) => (
            <div key={row.userId} className="row row--between">
              <div>
                <div className="text-bold">{row.fullName}</div>
                <div className="text-small text-muted">
                  {row.createdTotal} raised · {row.open} open · {rupees(row.costTotal)}
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
