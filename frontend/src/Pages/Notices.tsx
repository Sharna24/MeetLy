import { useEffect, useState } from 'react';
import { Clock3, FileText, Inbox, Link2 } from 'lucide-react';
import { api, errorMessage } from '../services/api';
import { getMyNotices, NoticeItem } from '../services/noticesApi';

// User-facing noticeboard: notices an admin addressed to this user.
export default function Notices() {
  const [notices, setNotices] = useState<NoticeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    getMyNotices()
      .then((list) => setNotices(list || []))
      .catch((e) => setError(errorMessage(e, 'Could not load the noticeboard')))
      .finally(() => setLoading(false));
  }, []);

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
                    const href =
                      a.type === 'pdf'
                        ? `${api.defaults.baseURL ?? ''}/notices/attachments/${a.id}`
                        : a.url;
                    return (
                      <a key={a.id} href={href} target="_blank" rel="noreferrer" className="file-chip">
                        {a.type === 'pdf' ? <FileText size={15} /> : <Link2 size={15} />} {a.name}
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
