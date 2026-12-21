import { FormEvent, useState } from 'react';
import { Heart, MessageCircle, Send, Timer, Trash2 } from 'lucide-react';
import { errorMessage } from '../../controllers/client/services/api';
import { addComment, deleteComment, deletePost, getComments, postImageSrc, setLike } from '../../controllers/client/services/postsApi';
import { FeedPost, PostComment } from '../../models/types/posts';
import { ReportTarget } from '../../models/types/reports';

// "just now", "5 min ago", "3 h ago", then the date.
function timeAgo(iso: string) {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const hours = Math.round(min / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(iso).toLocaleDateString();
}

const hoursLeft = (iso: string) => Math.max(1, Math.ceil((new Date(iso).getTime() - Date.now()) / 3600000));

// Clicks on buttons/links/inputs inside a reportable post or comment should not open the Report popup.
function isInteractive(target: EventTarget | null) {
  return target instanceof HTMLElement && Boolean(target.closest('button, a, input, select, textarea, label'));
}

interface Props {
  post: FeedPost;
  onChange: (post: FeedPost) => void; // the like or comment count changed
  onDelete: (id: string) => void;
  // Opens the Report popup for this post or one of its comments (double-click).
  onReport?: (target: ReportTarget) => void;
}

// One post in the feed: who, when, text, picture (R10), likes and comments (R17).
// Double-clicking a friend's post or someone else's comment opens the Report popup.
export default function PostCard({ post, onChange, onDelete, onReport }: Props) {
  const [comments, setComments] = useState<PostComment[] | null>(null); // null = comments closed
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false); // "Delete this post?"
  const [error, setError] = useState('');
  const author = post.author.name || post.author.email;
  // Only friends who can see the post can report it: never the author's own post.
  const reportablePost = !post.mine && Boolean(onReport);

  function reportPost() {
    onReport?.({
      itemType: 'post',
      itemId: post.id,
      accusedId: post.author.id,
      accusedName: author,
      preview: post.body || (post.imageUrl ? 'Picture post' : undefined),
    });
  }

  function reportComment(c: PostComment) {
    onReport?.({
      itemType: 'comment',
      itemId: c.id,
      accusedId: c.author.id,
      accusedName: c.author.name || c.author.email,
      preview: c.body,
    });
  }

  async function run(action: () => Promise<void>, fallback: string) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (e) {
      setError(errorMessage(e, fallback));
    } finally {
      setBusy(false);
    }
  }

  const toggleLike = () =>
    run(async () => {
      const r = await setLike(post.id, !post.likedByMe);
      onChange({ ...post, likedByMe: r.liked, likeCount: r.likeCount });
    }, 'Could not update the like');

  const toggleComments = () => {
    if (comments) return setComments(null);
    void run(async () => setComments(await getComments(post.id)), 'Could not load the comments');
  };

  const send = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    void run(async () => {
      const added = await addComment(post.id, draft);
      setComments((list) => [...(list ?? []), added]);
      setDraft('');
      onChange({ ...post, commentCount: post.commentCount + 1 });
    }, 'Could not add the comment');
  };

  const removeComment = (c: PostComment) =>
    run(async () => {
      await deleteComment(post.id, c.id);
      setComments((list) => (list ?? []).filter((x) => x.id !== c.id));
      onChange({ ...post, commentCount: Math.max(0, post.commentCount - 1) });
    }, 'Could not delete the comment');

  const removePost = () =>
    run(async () => {
      await deletePost(post.id);
      onDelete(post.id);
    }, 'Could not delete the post');

  return (
    <article
      className={`post ${post.kind} ${reportablePost ? 'reportable' : ''}`}
      title={reportablePost ? 'Double-click to report' : undefined}
      onDoubleClick={
        reportablePost
          ? (e) => {
              if (isInteractive(e.target)) return;
              // Double-clicks inside the comments area (including my own comments) must not report the post.
              if (e.target instanceof HTMLElement && e.target.closest('.comments')) return;
              reportPost();
            }
          : undefined
      }
    >
      <header className="post-head">
        {post.author.avatarUrl ? (
          <img className="avatar small-avatar" src={post.author.avatarUrl} alt="" referrerPolicy="no-referrer" />
        ) : (
          <div className="avatar small-avatar initial">{author.charAt(0).toUpperCase()}</div>
        )}
        <div className="post-who">
          <strong>{author}</strong>
          <div className="muted small">
            {timeAgo(post.createdAt)}
            {post.kind === 'instant' && post.expiresAt && (
              <span className="tag instant" title="Instants disappear 24 hours after they are posted">
                <Timer /> Instant · {hoursLeft(post.expiresAt)}h left
              </span>
            )}
          </div>
        </div>
        {reportablePost && <span className="report-hint">Double-click to report</span>}
        {post.mine && (confirming ? (
          <>
            <button className="danger sm" disabled={busy} onClick={removePost}>Yes, delete</button>
            <button className="secondary sm" disabled={busy} onClick={() => setConfirming(false)}>Keep</button>
          </>
        ) : (
          <button className="icon-btn" disabled={busy} onClick={() => setConfirming(true)} title="Delete post" aria-label="Delete post">
            <Trash2 size={17} />
          </button>
        ))}
      </header>

      {post.body && <p className="post-body">{post.body}</p>}
      {post.imageUrl && (
        <img className="post-img" src={postImageSrc(post.imageUrl)} alt={`Picture posted by ${author}`} loading="lazy" />
      )}

      <div className="post-actions">
        <button
          className={`secondary like ${post.likedByMe ? 'on' : ''}`}
          disabled={busy}
          onClick={toggleLike}
          aria-pressed={post.likedByMe}
          aria-label={post.likedByMe ? 'Unlike' : 'Like'}
        >
          <Heart size={17} /> {post.likeCount}
        </button>
        <button className="secondary" disabled={busy} onClick={toggleComments} aria-expanded={comments !== null}>
          <MessageCircle size={17} /> {post.commentCount} {post.commentCount === 1 ? 'comment' : 'comments'}
        </button>
      </div>

      {error && <p className="error">{error}</p>}

      {comments && (
        <div className="comments">
          {comments.length === 0 && <p className="muted small">No comments yet. Say something nice!</p>}
          {comments.map((c) => {
            // Anyone who can see the post may report a comment, except its own writer.
            const reportableComment = !c.mine && Boolean(onReport);
            return (
              <div
                className={`comment ${reportableComment ? 'reportable' : ''}`}
                key={c.id}
                title={reportableComment ? 'Double-click to report' : undefined}
                onDoubleClick={
                  reportableComment
                    ? (e) => {
                        if (isInteractive(e.target)) return;
                        e.stopPropagation();
                        reportComment(c);
                      }
                    : undefined
                }
              >
                <div className="comment-top">
                  <strong>{c.author.name || c.author.email}</strong>
                  <span className="muted small">{timeAgo(c.createdAt)}</span>
                  {reportableComment && <span className="report-hint">Double-click to report</span>}
                  {c.canDelete && (
                    <button className="link-btn comment-delete" disabled={busy} onClick={() => removeComment(c)}>
                      Delete
                    </button>
                  )}
                </div>
                <p>{c.body}</p>
              </div>
            );
          })}
          <form className="comment-form" onSubmit={send}>
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Write a comment…"
              maxLength={500}
              aria-label="Write a comment"
            />
            <button disabled={busy || !draft.trim()} aria-label="Send comment"><Send size={16} /></button>
          </form>
        </div>
      )}
    </article>
  );
}
