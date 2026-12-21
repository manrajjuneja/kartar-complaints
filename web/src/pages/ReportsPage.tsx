import { useMemo, useState } from 'react';
import { useAsync } from '../hooks/useAsync';
import { useToast } from '../hooks/useToast';
import { api } from '../services/api';
import type { ComplaintStatus, ProductAnalysisRow, ReportRow } from '../types';
import { addDaysIso, formatDate, rupees, STATUS_LABELS, todayIso } from '../services/format';
import { exportToExcel, exportToPdf, stampedFileName, type ExportColumn } from '../services/exports';
import { ErrorState, Field, SkeletonList } from '../components/Ui';
import { DownloadIcon } from '../components/Icons';

type Tab = 'ANALYSIS' | 'LIST';

const STATUS_OPTIONS: { value: ComplaintStatus | ''; label: string }[] = [
  { value: '', label: 'Any status' },
  ...Object.entries(STATUS_LABELS).map(([value, label]) => ({ value: value as ComplaintStatus, label })),
];

const LIST_COLUMNS: ExportColumn<ReportRow>[] = [
  { header: 'ID', key: 'id', width: 7 },
  { header: 'Reference', key: (row) => row.referenceNumber || '', width: 26 },
  { header: 'Complaint', key: 'title', width: 36 },
  { header: 'Status', key: 'statusLabel', width: 22 },
  { header: 'Dealer', key: 'dealerName', width: 22 },
  { header: 'Product', key: 'productCode', width: 10 },
  { header: 'Size', key: 'size', width: 10 },
  { header: 'Type', key: 'complaintType', width: 18 },
  { header: 'Raised by', key: 'createdBy', width: 20 },
  { header: 'Cost', key: (row) => (row.costAmount == null ? '' : row.costAmount), width: 12 },
  { header: 'Days open', key: 'daysOpen', width: 10 },
  { header: 'Created', key: (row) => formatDate(row.createdAt), width: 14 },
];

const ANALYSIS_COLUMNS: ExportColumn<ProductAnalysisRow>[] = [
  { header: 'Product', key: 'productCode', width: 12 },
  { header: 'Name', key: 'productName', width: 22 },
  { header: 'Size', key: 'size', width: 10 },
  { header: 'Type', key: 'complaintType', width: 18 },
  { header: 'Total', key: 'total', width: 8 },
  { header: 'Closed', key: 'closed', width: 8 },
  { header: 'Cost', key: 'costTotal', width: 12 },
  { header: 'Avg days open', key: (row) => row.avgDaysOpen ?? '', width: 14 },
];

export function ReportsPage() {
  const { showToast, showError } = useToast();
  const [tab, setTab] = useState<Tab>('ANALYSIS');
  const [from, setFrom] = useState(addDaysIso(todayIso(), -29));
  const [to, setTo] = useState(todayIso());
  const [status, setStatus] = useState<ComplaintStatus | ''>('');

  const filters = useMemo(
    () => ({ from, to, status: status || undefined }),
    [from, to, status]
  );

  const list = useAsync(() => api.reportComplaints(filters), [filters]);
  const analysis = useAsync(() => api.productAnalysis({ from, to }), [from, to]);

  function exportList(kind: 'xlsx' | 'pdf') {
    if (!list.data?.rows.length) {
      showToast('Nothing to export.', 'error');
      return;
    }
    const name = stampedFileName('kartar-complaints', kind === 'xlsx' ? 'xlsx' : 'pdf');
    try {
      if (kind === 'xlsx') exportToExcel(list.data.rows, LIST_COLUMNS, name);
      else exportToPdf(list.data.rows, LIST_COLUMNS, name, { title: 'Complaints', subtitle: `${from} to ${to}` });
    } catch (caught) {
      showError(caught);
    }
  }

  function exportAnalysis(kind: 'xlsx' | 'pdf') {
    if (!analysis.data?.rows.length) {
      showToast('Nothing to export.', 'error');
      return;
    }
    const name = stampedFileName('kartar-complaint-analysis', kind === 'xlsx' ? 'xlsx' : 'pdf');
    try {
      if (kind === 'xlsx') exportToExcel(analysis.data.rows, ANALYSIS_COLUMNS, name);
      else
        exportToPdf(analysis.data.rows, ANALYSIS_COLUMNS, name, {
          title: 'Product analysis',
          subtitle: `${from} to ${to}`,
        });
    } catch (caught) {
      showError(caught);
    }
  }

  return (
    <>
      <div className="chip-row" style={{ marginBottom: 16 }}>
        <button type="button" className={`chip ${tab === 'ANALYSIS' ? 'chip--active' : ''}`} onClick={() => setTab('ANALYSIS')}>
          Product analysis
        </button>
        <button type="button" className={`chip ${tab === 'LIST' ? 'chip--active' : ''}`} onClick={() => setTab('LIST')}>
          Complaint list
        </button>
      </div>

      <div className="stack" style={{ marginBottom: 16 }}>
        <Field label="From">
          <input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label="To">
          <input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </Field>
        {tab === 'LIST' && (
          <Field label="Status">
            <select className="input" value={status} onChange={(e) => setStatus(e.target.value as ComplaintStatus | '')}>
              {STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </Field>
        )}
      </div>

      {tab === 'ANALYSIS' && (
        <>
          <div className="page-actions" style={{ marginBottom: 12 }}>
            <button type="button" className="button button--secondary" onClick={() => exportAnalysis('xlsx')}>
              <DownloadIcon /> Excel
            </button>
            <button type="button" className="button button--ghost" onClick={() => exportAnalysis('pdf')}>
              PDF
            </button>
          </div>
          {analysis.loading && !analysis.data && <SkeletonList />}
          {analysis.error && <ErrorState message={analysis.error} onRetry={analysis.reload} />}
          {analysis.data && (
            <div className="card table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Size</th>
                    <th>Type</th>
                    <th>Total</th>
                    <th>Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {analysis.data.rows.map((row, index) => (
                    <tr key={`${row.productId}-${row.size}-${row.complaintType}-${index}`}>
                      <td>{row.productCode}</td>
                      <td>{row.size}</td>
                      <td>{row.complaintType}</td>
                      <td>{row.total}</td>
                      <td>{rupees(row.costTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {tab === 'LIST' && (
        <>
          <div className="page-actions" style={{ marginBottom: 12 }}>
            <button type="button" className="button button--secondary" onClick={() => exportList('xlsx')}>
              <DownloadIcon /> Excel
            </button>
            <button type="button" className="button button--ghost" onClick={() => exportList('pdf')}>
              PDF
            </button>
          </div>
          {list.loading && !list.data && <SkeletonList />}
          {list.error && <ErrorState message={list.error} onRetry={list.reload} />}
          {list.data && (
            <div className="card table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Reference</th>
                    <th>Complaint</th>
                    <th>Status</th>
                    <th>Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.rows.map((row) => (
                    <tr key={row.id}>
                      <td>{row.id}</td>
                      <td style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                        {row.referenceNumber || '—'}
                      </td>
                      <td>{row.title}</td>
                      <td>{row.statusLabel}</td>
                      <td>{rupees(row.costAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </>
  );
}
