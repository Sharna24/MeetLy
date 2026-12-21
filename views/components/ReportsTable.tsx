import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, CheckCircle2, RefreshCw } from 'lucide-react';
import { listAdminReports } from '../../controllers/client/services/adminReportsApi';
import { errorMessage } from '../../controllers/client/services/api';
import {
  AdminReportQuery,
  AdminReportRow,
  REPORT_CATEGORIES,
  REPORT_ITEM_TYPES,
  REPORT_VALIDATED_STATUSES,
  ReportCategory,
  ReportItemType,
  ReportValidatedStatus,
} from '../../models/types/reports';
import FullReportModal from './FullReportModal';

const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString([], {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

// Admin reports table: filters (status, category, item type), date sorting, and the
// "See full report" button that opens FullReportModal.
export default function ReportsTable() {
  const [status, setStatus] = useState<'' | ReportValidatedStatus>('');
  const [category, setCategory] = useState<'' | ReportCategory>('');
  const [itemType, setItemType] = useState<'' | ReportItemType>('');
  const [sort, setSort] = useState<'asc' | 'desc'>('desc');

  const [rows, setRows] = useState<AdminReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [flash, setFlash] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();

  // "New report received" notifications link to /admin/reports?report=<id>.
  // Open that report's full popup straight away.
  useEffect(() => {
    const reportId = searchParams.get('report');
    if (reportId) setSelectedId(reportId);
  }, [searchParams]);

  const load = useCallback(
    async (showSpinner = true) => {
      if (showSpinner) setLoading(true);
      try {
        const query: AdminReportQuery = { sort };
        if (status) query.status = status;
        if (category) query.category = category;
        if (itemType) query.itemType = itemType;
        setRows(await listAdminReports(query));
        setError('');
      } catch (e) {
        setError(errorMessage(e, 'Could not load reports.'));
      } finally {
        if (showSpinner) setLoading(false);
      }
    },
    [status, category, itemType, sort],
  );

  useEffect(() => {
    load();
  }, [load]);

  const hasFilters = Boolean(status || category || itemType || sort !== 'desc');

  function clearFilters() {
    setStatus('');
    setCategory('');
    setItemType('');
    setSort('desc');
  }

  return (
    <div className="reports-table-card">
      <div className="reports-filters">
        <label className="filter-field">
          Status
          <select value={status} onChange={(e) => setStatus(e.target.value as '' | ReportValidatedStatus)}>
            <option value="">All statuses</option>
            {REPORT_VALIDATED_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s.charAt(0).toUpperCase() + s.slice(1)}
              </option>
            ))}
          </select>
        </label>

        <label className="filter-field">
          Category
          <select value={category} onChange={(e) => setCategory(e.target.value as '' | ReportCategory)}>
            <option value="">All categories</option>
            {REPORT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>

        <label className="filter-field">
          Item type
          <select value={itemType} onChange={(e) => setItemType(e.target.value as '' | ReportItemType)}>
            <option value="">All items</option>
            {REPORT_ITEM_TYPES.map((t) => (
              <option key={t} value={t}>
                {t.charAt(0).toUpperCase() + t.slice(1)}
              </option>
            ))}
          </select>
        </label>

        <div className="reports-filter-actions">
          <button type="button" className="secondary" onClick={() => load(false)} disabled={loading}>
            <RefreshCw size={15} /> Refresh
          </button>
          {hasFilters && (
            <button type="button" className="secondary" onClick={clearFilters}>
              Clear filters
            </button>
          )}
        </div>
      </div>

      <div className="reports-count muted small">
        {loading ? 'Loading reports…' : `${rows.length} report${rows.length === 1 ? '' : 's'}`}
        {hasFilters ? ' (filtered)' : ''}
      </div>

      {flash && (
        <p className="success-note" role="status">
          <CheckCircle2 size={16} /> {flash}
        </p>
      )}

      {error && (
        <div className="inline-error-row" role="alert">
          <p className="error" style={{ margin: 0, flex: 1 }}>
            {error}
          </p>
          <button type="button" className="secondary" onClick={() => load()}>
            Retry
          </button>
        </div>
      )}

      {!error && !loading && rows.length === 0 && (
        <div className="reports-empty muted">
          <p style={{ margin: '0 0 8px' }}>
            {hasFilters ? 'No reports match these filters.' : 'No reports yet.'}
          </p>
          {hasFilters && (
            <button type="button" className="secondary" onClick={clearFilters}>
              Clear filters
            </button>
          )}
        </div>
      )}

      {(rows.length > 0 || (loading && !error)) && (
        <div className="reports-table-wrap" aria-busy={loading}>
          <table className={`reports-table ${loading ? 'is-loading' : ''}`}>
            <thead>
              <tr>
                <th>Report ID</th>
                <th>Reporter</th>
                <th>Accused</th>
                <th>Category</th>
                <th>Item type</th>
                <th aria-sort={sort === 'asc' ? 'ascending' : 'descending'}>
                  <button
                    type="button"
                    className="th-sort"
                    onClick={() => setSort((s) => (s === 'desc' ? 'asc' : 'desc'))}
                    title="Sort by date"
                  >
                    <span className="th-sort-label">Date {sort === 'desc' ? <ArrowDown size={13} /> : <ArrowUp size={13} />}</span>
                    <span className="th-sort-sub">{sort === 'desc' ? 'Newest first' : 'Oldest first'}</span>
                  </button>
                </th>
                <th>Status</th>
                <th>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <span className="mono report-id-short" title={r.id} aria-label={`Report ID ${r.id}`}>
                      #{r.id.slice(0, 8)}
                    </span>
                  </td>
                  <td>
                    <div className="report-person-cell">
                      <strong>{r.reporterUsername || r.reporter.username || r.reporter.email || '—'}</strong>
                      {r.reporter.email && <span className="muted small">{r.reporter.email}</span>}
                    </div>
                  </td>
                  <td>
                    <div className="report-person-cell">
                      <strong>{r.accusedUsername || r.accused.username || r.accused.email || '—'}</strong>
                      {r.accused.email && <span className="muted small">{r.accused.email}</span>}
                    </div>
                  </td>
                  <td>
                    <span className="report-cat-text">{r.category}</span>
                  </td>
                  <td>
                    <span className={`item-type-pill item-${r.itemType}`}>{r.itemType}</span>
                  </td>
                  <td className="report-date-cell">{fmtDateTime(r.date)}</td>
                  <td>
                    <span className={`status-pill status-${r.status}`}>{r.status}</span>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="see-report-btn"
                      onClick={() => {
                        setFlash('');
                        setSelectedId(r.id);
                      }}
                    >
                      See full report
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selectedId && (
        <FullReportModal
          reportId={selectedId}
          onClose={() => {
            setSelectedId(null);
            if (searchParams.has('report')) {
              const next = new URLSearchParams(searchParams);
              next.delete('report');
              setSearchParams(next, { replace: true });
            }
            load(false); // opening the full report may have moved it to "reviewed"
          }}
          onChanged={(msg) => {
            setFlash(msg);
            load(false);
          }}
        />
      )}
    </div>
  );
}
