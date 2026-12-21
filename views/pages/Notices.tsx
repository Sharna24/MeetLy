import { useEffect, useState } from 'react';
import { Clock3, Download, FileText, Inbox, Link2 } from 'lucide-react';
import { api, errorMessage } from '../../controllers/client/services/api';
import { downloadNoticePdf, getMyNotices, NoticeAttachment, NoticeItem } from '../../controllers/client/services/noticesApi';

// User-facing noticeboard: notices an admin addressed to this user.
export default function Notices() {
  const [notices, setNotices] = useState<NoticeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [downloadError, setDownloadError] = useState('');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  useEffect(() => {
    getMyNotices()
      .then((list) => setNotices(list || []))
      .catch((e) => setError(errorMessage(e, 'Could not load the noticeboard')))
      .finally(() => setLoading(false));
  }, []);

  async function handleDownload(attachment: NoticeAttachment) {
    setDownloadingId(attachment.id);
    setDownloadError('');
    try {
      await downloadNoticePdf(attachment);
    } catch (e) {
      setDownloadError(errorMessage(e, `Could not download "${attachment.name}".`));
    } finally {
      setDownloadingId(null);
    }
  }

  if (loading) return <p className="center muted">Loading noticeboard…</p>;
  if (error) return <p className="error">{error}</p>;

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>
            Noticeboard {notices.length > 0 && <span className="badge">{notices.length}</span>}
          </h1>
          <p className="page-sub">Announcements from the Meetly admins.</p>
        </div>
      </div>

      {downloadError && <p className="error" role="alert">{downloadError}</p>}

      {notices.length === 0 ? (
        <div className="panel center empty-state">
          <div className="empty-icon"><Inbox /></div>
          <h2>No notices yet</h2>
          <p className="muted">When an admin posts a notice for you, it shows up here.</p>
        </div>
      ) : (
        <div className="notices">
          {notices.map((n) => (
            <article key={n.id} className="notice">
              <div className="notice-head">
                <h2>{n.title}</h2>
                <span className="notice-time">
                  <Clock3 size={14} /> {new Date(n.createdAt).toLocaleString()}
                </span>
              </div>
              <p className="notice-body">{n.body}</p>
              {n.attachments.length > 0 && (
                <div className="notice-files">
                  {n.attachments.map((a) => {
                    if (a.type === 'pdf') {
                      const href = `${api.defaults.baseURL ?? ''}/notices/attachments/${a.id}`;
                      const busy = downloadingId === a.id;
                      return (
                        <span key={a.id} className="notice-file-group">
                          <a href={href} target="_blank" rel="noreferrer" className="file-chip">
                            <FileText size={15} /> {a.name}
                          </a>
                          <button
                            type="button"
                            className="file-chip-btn"
                            disabled={busy}
                            onClick={() => handleDownload(a)}
                            aria-label={`Download ${a.name}`}
                            title={`Download ${a.name}`}
                          >
                            <Download size={14} /> {busy ? 'Downloading…' : 'Download'}
                          </button>
                        </span>
                      );
                    }
                    return (
                      <a key={a.id} href={a.url} target="_blank" rel="noreferrer" className="file-chip">
                        <Link2 size={15} /> {a.name}
                      </a>
                    );
                  })}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
