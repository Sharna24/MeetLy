import ReportsTable from '../../components/ReportsTable';

// Admin -> All Reports page. The table, filters, full report popup and moderation actions
// live in ReportsTable + FullReportModal.
export default function ReportsPage() {
  return (
    <div className="admin-reports-page">
      <div className="page-head">
        <div>
          <h1 style={{ color: '#9d174d' }}>Reports</h1>
          <p className="muted small" style={{ margin: 0, color: '#be185d' }}>
            Review reported chat messages, pokes, posts, comments and users. Open a report to see the captured
            evidence snapshot and the accused user’s history, then dismiss, warn, suspend or mark it resolved.
          </p>
        </div>
      </div>
      <ReportsTable />
    </div>
  );
}
