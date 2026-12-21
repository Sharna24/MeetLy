import { Person } from './friends';

export type PostKind = 'post' | 'instant';

// One post or 24-hour instant in the feed (same shape the backend sends). R10 + R17.
export interface FeedPost {
  id: string;
  kind: PostKind;
  body: string | null;
  imageUrl: string | null; // a path like /posts/ID/image; show it with postImageSrc()
  createdAt: string;
  expiresAt: string | null; // instants only
  author: Person;
  mine: boolean;
  likeCount: number;
  likedByMe: boolean;
  commentCount: number;
}

export interface PostComment {
  id: string;
  body: string;
  createdAt: string;
  author: Person;
  mine: boolean; // I wrote it (so I cannot report it)
  canDelete: boolean; // I wrote it, or it is on my post
}
