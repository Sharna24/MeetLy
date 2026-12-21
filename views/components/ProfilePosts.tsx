import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, Images, MessageCircle } from 'lucide-react';
import { api, errorMessage } from '../../controllers/client/services/api';

// ASSUMPTION: these field names match what GET /posts returns. If one is named differently
// in your feed response, change it here and in hasImage() below. Nothing else needs to change.
interface ProfilePost {
  id: string;
  body?: string | null;
  kind?: 'post' | 'instant';
  createdAt: string;
  hasImage?: boolean;
  imageUrl?: string | null;
  likeCount?: number;
  commentCount?: number;
}

const hasImage = (p: ProfilePost) => p.hasImage ?? Boolean(p.imageUrl);

// Accept a plain array, or an object that wraps the array in "items".
function toPosts(data: unknown): ProfilePost[] {
  const list = Array.isArray(data) ? data : (data as { items?: unknown } | null)?.items;
  return Array.isArray(list) ? (list as ProfilePost[]) : [];
}

const formatWhen = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

// The picture endpoint needs the login cookie, so load it through `api` and show it as a blob.
function PostImage({ postId }: { postId: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let url: string | null = null;
    setSrc(null);
    setFailed(false);
    api
      .get<Blob>(`/posts/${postId}/image`, { responseType: 'blob' })
      .then((res) => {
        if (cancelled) return;
        url = URL.createObjectURL(res.data);
        setSrc(url);
      })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url); // free the memory
    };
  }, [postId]);

  if (failed) return <div className="blob-img-failed">Could not load the picture</div>;
  if (!src) return <div className="blob-img-loading">Loading picture…</div>;
  return <img className="post-img" src={src} alt="Attached to the post" loading="lazy" />;
}

export default function ProfilePosts({ userId, isOwn = false }: { userId: string; isOwn?: boolean }) {
  const [posts, setPosts] = useState<ProfilePost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    api
      .get<unknown>('/posts', { params: { authorId: userId } })
      .then((res) => { if (!cancelled) setPosts(toPosts(res.data)); })
      .catch((err) => { if (!cancelled) setError(errorMessage(err, 'Could not load posts')); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [userId]);

  return (
    <div className="panel">
      <h2>
        <Images size={18} /> {isOwn ? 'Your posts' : 'Posts'}
        {!loading && !error && <span className="badge">{posts.length}</span>}
      </h2>
      {isOwn && <p className="muted small">Only you and your friends can see these.</p>}

      {loading && <p className="muted">Loading posts…</p>}
      {error && <p className="error">{error}</p>}

      {!loading && !error && posts.length === 0 && (
        <div className="empty-state">
          <div className="empty-icon"><Images /></div>
          <p className="muted">{isOwn ? 'You have not posted anything yet.' : 'No posts yet.'}</p>
          {isOwn && (
            <div className="form-actions">
              <Link className="btn" to="/feed">Go to the feed</Link>
            </div>
          )}
        </div>
      )}

      {posts.length > 0 && (
        <div className="feed">
          {posts.map((p) => (
            <article key={p.id} className={`post${p.kind === 'instant' ? ' instant' : ''}`}>
              <div className="post-head">
                <div className="post-who">
                  <div className="muted">
                    {formatWhen(p.createdAt)}
                    {p.kind === 'instant' && <span className="tag instant">Instant</span>}
                  </div>
                </div>
              </div>
              {p.body && <p className="post-body">{p.body}</p>}
              {hasImage(p) && <PostImage postId={p.id} />}
              {(typeof p.likeCount === 'number' || typeof p.commentCount === 'number') && (
                <div className="post-actions">
                  <span className="person-status"><Heart size={15} /> {p.likeCount ?? 0}</span>
                  <span className="person-status"><MessageCircle size={15} /> {p.commentCount ?? 0}</span>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}