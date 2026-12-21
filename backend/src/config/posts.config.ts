// Posts, instants, likes and comments (R10, R17): the rules in one place, so they are easy to change.

export const POST_KINDS = ['post', 'instant'] as const;
export type PostKind = (typeof POST_KINDS)[number];

export const MAX_POST_LENGTH = 1000;   // characters in one post
export const MAX_COMMENT_LENGTH = 500; // characters in one comment
export const INSTANT_HOURS = 24;       // an instant disappears this long after it is posted
export const FEED_SIZE = 50;           // posts shown at a time
export const MAX_IMAGE_MB = 5;         // the biggest picture you can upload
export const IMAGE_MAX_SIDE = 1280;    // pictures are shrunk to fit inside 1280 x 1280
