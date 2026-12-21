import { useEffect, useState } from 'react';
import Icon from '../components/Icon';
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
        <h1>
          <Icon name="megaphone" size={22} /> Noticeboard <span className="badge">{notices.length}</span>
        </h1>
      </div>

      {notices.length === 0 ? (
        <div className="panel center">
          <div className="big-emoji"><Icon name="inbox" size={44} /></div>
          <p className="muted">No notices for you yet.</p>
        </div>
      ) : (
        <div className="panel">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {notices.map((n) => (
              <article
                key={n.id}
                style={{
                  border: '2px solid #fbcfe8',
                  borderRadius: 14,
                  padding: 16,
                  background: '#fffafc',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'baseline',
                    flexWrap: 'wrap',
                    gap: 8,
                  }}
                >
                  <h2 style={{ margin: 0, fontSize: '1.05rem' }}>{n.title}</h2>
                  <span className="muted small">{new Date(n.createdAt).toLocaleString()}</span>
                </div>
                <p style={{ margin: '10px 0 0', whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>
                  {n.body}
                </p>
                {n.attachments.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
                    {n.attachments.map((a) => {
                      const href =
                        a.type === 'pdf'
                          ? `${api.defaults.baseURL ?? ''}/notices/attachments/${a.id}`
                          : a.url;
                      return (
                        <a
                          key={a.id}
                          href={href}
                          target="_blank"
                          rel="noreferrer"
                          style={{
                            padding: '5px 12px',
                            borderRadius: 999,
                            background: '#fce7f3',
                            color: '#9d174d',
                            fontSize: 13,
                            fontWeight: 600,
                            textDecoration: 'none',
                            border: '1px solid #fbcfe8',
                          }}
                        >
                          {a.type === 'pdf' ? <Icon name="file-text" size={14} /> : <Icon name="link" size={14} />} {a.name}
                        </a>
                      );
                    })}
                  </div>
                )}
              </article>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
