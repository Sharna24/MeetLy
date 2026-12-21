import { FormEvent, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText, ImagePlus, Images, Lock, PenLine, Send, Timer, Trash2 } from 'lucide-react';
import PostCard from '../components/PostCard';
import ReportFlow from '../components/ReportFlow';
import { errorMessage } from '../../controllers/client/services/api';
import { createPost, getFeed } from '../../controllers/client/services/postsApi';
import { FeedPost, PostKind } from '../../models/types/posts';
import { ReportTarget } from '../../models/types/reports';

const MAX_MB = 5;

// R10: share text or picture posts, or 24-hour instants, with your friends,
// and read theirs, newest first. Likes and comments (R17) live on each PostCard.
export default function Feed() {
  const [posts, setPosts] = useState<FeedPost[] | null>(null);
  const [body, setBody] = useState('');
  const [kind, setKind] = useState<PostKind>('post');
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null); // post/comment being reported
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    getFeed().then(setPosts).catch((e) => setError(errorMessage(e, 'Could not load the feed')));
  }, []);

  // Show the picture before it is posted, and free its memory afterwards.
  useEffect(() => {
    if (!image) return setPreview(null);
    const url = URL.createObjectURL(image);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);

  function pick(file: File | undefined) {
    setError('');
    if (!file) return setImage(null);
    if (!file.type.startsWith('image/')) return setError('Choose a picture (JPG, PNG or WebP)');
    if (file.size > MAX_MB * 1024 * 1024) return setError(`A picture can be at most ${MAX_MB} MB`);
    setImage(file);
  }

  function clearImage() {
    setImage(null);
    if (fileInput.current) fileInput.current.value = '';
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!body.trim() && !image) return setError('Write something or add a picture');
    setBusy(true);
    setError('');
    try {
      const created = await createPost(body, kind, image);
      setPosts((list) => [created, ...(list ?? [])]);
      setBody('');
      setKind('post');
      clearImage();
    } catch (err) {
      setError(errorMessage(err, 'Could not share your post'));
    } finally {
      setBusy(false);
    }
  }

  const replace = (p: FeedPost) => setPosts((list) => (list ?? []).map((x) => (x.id === p.id ? p : x)));
  const remove = (id: string) => setPosts((list) => (list ?? []).filter((x) => x.id !== id));

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Feed</h1>
          <p className="page-sub">Posts and 24-hour instants from you and your friends.</p>
        </div>
      </div>

      <form className="panel composer" onSubmit={submit}>
        <h2><PenLine size={18} /> Share with your friends</h2>
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="What's up? Free for chai after class?"
          maxLength={1000}
          rows={3}
          aria-label="Post text"
        />
        {preview && (
          <div className="composer-preview">
            <img src={preview} alt="The picture you are about to post" />
            <button type="button" className="secondary sm" onClick={clearImage}><Trash2 size={15} /> Remove picture</button>
          </div>
        )}
        <div className="composer-row">
          <label className="file-pick">
            <ImagePlus size={17} /> {image ? 'Change picture' : 'Add a picture'}
            <input ref={fileInput} type="file" accept="image/*" onChange={(e) => pick(e.target.files?.[0])} />
          </label>
          <div className="seg" role="radiogroup" aria-label="Post type">
            <label className={kind === 'post' ? 'on' : ''}>
              <input type="radio" name="kind" checked={kind === 'post'} onChange={() => setKind('post')} />
              <FileText size={15} /> Post
            </label>
            <label className={kind === 'instant' ? 'on' : ''}>
              <input type="radio" name="kind" checked={kind === 'instant'} onChange={() => setKind('instant')} />
              <Timer size={15} /> Instant · 24h
            </label>
          </div>
          <button disabled={busy}><Send size={16} /> {busy ? 'Sharing…' : 'Share'}</button>
        </div>
        <p className="muted small composer-note"><Lock size={14} /> Only your friends see it. Location and camera details are removed from every picture.</p>
        {error && <p className="error">{error}</p>}
      </form>

      {posts === null && !error && <p className="center muted">Loading the feed…</p>}
      {posts && posts.length === 0 && (
        <div className="panel center empty-state">
          <div className="empty-icon pink"><Images /></div>
          <h2>Nothing here yet</h2>
          <p className="muted">Share the first post, or <Link to="/friends">add some friends</Link> to see theirs.</p>
        </div>
      )}
      {posts && posts.length > 0 && (
        <div className="feed">
          {posts.map((p) => (
            <PostCard key={p.id} post={p} onChange={replace} onDelete={remove} onReport={setReportTarget} />
          ))}
        </div>
      )}

      {/* Report popup + optional "Do you also want to block...?" prompt */}
      <ReportFlow
        target={reportTarget}
        onClose={() => setReportTarget(null)}
        onBlocked={() => {
          // Blocking hides the blocked person's posts from the feed.
          getFeed().then(setPosts).catch(() => undefined);
        }}
      />
    </div>
  );
}
