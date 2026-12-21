import { FeedPost, PostComment, PostKind } from '../../../models/types/posts';
import { api } from './api';

// All calls to the posts part of the backend: R10 posts and instants, R17 likes and comments.
export async function getFeed(authorId?: string) {
  const r = await api.get<{ posts: FeedPost[] }>('/posts', { params: authorId ? { authorId } : {} });
  return r.data.posts;
}

// Text, a picture, or both. The server removes the picture's location and camera data before saving.
export async function createPost(body: string, kind: PostKind, image: File | null) {
  const form = new FormData();
  if (body.trim()) form.append('body', body.trim());
  form.append('kind', kind);
  if (image) form.append('image', image);
  const r = await api.post<FeedPost>('/posts', form);
  return r.data;
}

export async function deletePost(id: string) {
  await api.delete(`/posts/${id}`);
}

export async function setLike(id: string, like: boolean) {
  const r = like
    ? await api.post<{ liked: boolean; likeCount: number }>(`/posts/${id}/like`)
    : await api.delete<{ liked: boolean; likeCount: number }>(`/posts/${id}/like`);
  return r.data;
}

export async function getComments(id: string) {
  const r = await api.get<{ comments: PostComment[] }>(`/posts/${id}/comments`);
  return r.data.comments;
}

export async function addComment(id: string, body: string) {
  const r = await api.post<PostComment>(`/posts/${id}/comments`, { body });
  return r.data;
}

export async function deleteComment(postId: string, commentId: string) {
  await api.delete(`/posts/${postId}/comments/${commentId}`);
}

// Put the backend address in front of a picture path, for <img src>. The login cookie goes along.
export function postImageSrc(path: string) {
  return `${api.defaults.baseURL ?? ''}${path}`;
}
