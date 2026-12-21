import { INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import sharp from 'sharp';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { GoogleProfile, GoogleVerifier } from '../../controllers/services/google-verifier.service';

// R10 posts and 24-hour instants (EXIF and location removed from every picture),
// R17 likes and comments.
const FAKE: Record<string, GoogleProfile> = {
  me: { sub: 'po-me', email: 'e2e-posts-me@g.bracu.ac.bd', emailVerified: true, name: 'Zzposts Me' },
  friend: { sub: 'po-f', email: 'e2e-posts-friend@g.bracu.ac.bd', emailVerified: true, name: 'Zzposts Friend' },
  friend2: { sub: 'po-f2', email: 'e2e-posts-friend2@g.bracu.ac.bd', emailVerified: true, name: 'Zzposts Friend Two' },
  stranger: { sub: 'po-s', email: 'e2e-posts-stranger@g.bracu.ac.bd', emailVerified: true, name: 'Zzposts Stranger' },
};
const fakeVerifier = {
  async verify(token: string) {
    if (!FAKE[token]) throw new UnauthorizedException('Invalid Google token');
    return FAKE[token];
  },
};

// A small JPEG that carries camera details and a GPS location in its EXIF data, like a phone photo.
const photoWithLocation = () =>
  sharp({ create: { width: 64, height: 48, channels: 3, background: '#ff8899' } })
    .jpeg()
    .withExif({
      IFD0: { Make: 'TestCam', Model: 'MeetlyPhone' },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '23/1 46/1 0/1', GPSLongitudeRef: 'E', GPSLongitude: '90/1 24/1 0/1' },
    })
    .toBuffer();

// supertest's agent gives back the picture bytes when asked to buffer the answer.
const bytes = (res: request.Response, callback: (err: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on('data', (c: Buffer) => chunks.push(c));
  res.on('end', () => callback(null, Buffer.concat(chunks)));
};

describe('Posts, instants, likes and comments (R10, R17)', () => {
  let app: INestApplication;
  let db: DataSource;
  const agent: Record<string, ReturnType<typeof request.agent>> = {};
  const id: Record<string, string> = {};
  const post: Record<string, string> = {};

  const feedIds = async (who: string) =>
    (await agent[who].get('/posts').expect(200)).body.posts.map((p: any) => p.id) as string[];

  beforeAll(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
    process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://meetly:meetly@localhost:5432/meetly';
    process.env.STUDENT_DOMAIN = 'g.bracu.ac.bd';
    process.env.FACULTY_DOMAIN = 'bracu.ac.bd';
    process.env.NODE_ENV = 'test';

    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(GoogleVerifier).useValue(fakeVerifier).compile();
    app = mod.createNestApplication();
    app.use(cookieParser());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
    db = app.get(DataSource);
    await db.query(`DELETE FROM users WHERE email LIKE 'e2e-posts-%'`);

    for (const k of Object.keys(FAKE)) {
      agent[k] = request.agent(app.getHttpServer());
      id[k] = (await agent[k].post('/auth/google').send({ credential: k }).expect(200)).body.id;
    }
    // "me" is friends with friend and friend2. The stranger is nobody's friend.
    for (const f of ['friend', 'friend2']) {
      await agent.me.post('/friends/requests').send({ userId: id[f] }).expect(201);
      const incoming = (await agent[f].get('/friends').expect(200)).body.incoming[0].id;
      await agent[f].post(`/friends/requests/${incoming}/accept`).expect(200);
    }
  });

  afterAll(async () => {
    await db.query(`DELETE FROM users WHERE email LIKE 'e2e-posts-%'`);
    await app.close();
  });

  describe('R10 posts and instants', () => {
    it('needs a login', async () => {
      await request(app.getHttpServer()).get('/posts').expect(401);
      await request(app.getHttpServer()).post('/posts').send({ body: 'hi' }).expect(401);
    });

    it('posts text, a picture, or both; an instant lasts 24 hours', async () => {
      const text = await agent.me.post('/posts').send({ body: '  Free after 2pm, chai anyone?  ' }).expect(201);
      expect(text.body).toMatchObject({
        kind: 'post', body: 'Free after 2pm, chai anyone?', imageUrl: null, expiresAt: null,
        mine: true, likeCount: 0, likedByMe: false, commentCount: 0, author: { id: id.me },
      });
      expect(text.body.author.email).toBe('e2e-posts-me@g.bracu.ac.bd');
      post.text = text.body.id;

      const photo = await agent.me.post('/posts')
        .field('body', 'Sunset from the rooftop')
        .attach('image', await photoWithLocation(), { filename: 'IMG_0001.jpg', contentType: 'image/jpeg' })
        .expect(201);
      expect(photo.body.imageUrl).toBe(`/posts/${photo.body.id}/image`);
      post.photo = photo.body.id;

      const instant = await agent.me.post('/posts').field('kind', 'instant')
        .attach('image', await photoWithLocation(), 'instant.jpg').expect(201);
      expect(instant.body).toMatchObject({ kind: 'instant', body: null });
      const hoursLeft = (new Date(instant.body.expiresAt).getTime() - Date.now()) / 3600_000;
      expect(hoursLeft).toBeGreaterThan(23.9);
      expect(hoursLeft).toBeLessThanOrEqual(24);
      post.instant = instant.body.id;

      // Newest first.
      expect(await feedIds('me')).toEqual([post.instant, post.photo, post.text]);
    });

    it('removes the EXIF data and GPS location from every picture', async () => {
      const original = await sharp(await photoWithLocation()).metadata();
      expect(original.exif).toBeDefined(); // the upload really carried a location

      const res = await agent.friend.get(`/posts/${post.photo}/image`).buffer(true).parse(bytes).expect(200);
      expect(res.headers['content-type']).toBe('image/jpeg');
      const saved: Buffer = res.body;
      const meta = await sharp(saved).metadata();
      expect(meta.format).toBe('jpeg');
      expect(meta.exif).toBeUndefined();
      expect(meta.xmp).toBeUndefined();
      expect(saved.includes('MeetlyPhone')).toBe(false);

      // Nothing with EXIF ever reached the database either.
      const [row] = await db.query(`SELECT image FROM posts WHERE id = $1`, [post.photo]);
      expect((await sharp(row.image).metadata()).exif).toBeUndefined();
    });

    it('friends see my posts; strangers see nothing, not even that they exist', async () => {
      expect(await feedIds('friend')).toEqual(expect.arrayContaining([post.text, post.photo, post.instant]));
      expect(await feedIds('stranger')).not.toContain(post.text);

      await agent.stranger.get(`/posts/${post.photo}/image`).expect(404);
      await agent.stranger.post(`/posts/${post.text}/like`).expect(404);
      await agent.stranger.get(`/posts/${post.text}/comments`).expect(404);
      await agent.stranger.get('/posts').query({ authorId: id.me }).expect(403);

      const mine = (await agent.friend.get('/posts').query({ authorId: id.me }).expect(200)).body.posts;
      expect(mine.every((p: any) => p.author.id === id.me && p.mine === false)).toBe(true);
    });

    it('refuses empty posts, unknown kinds and files that are not pictures', async () => {
      const empty = await agent.me.post('/posts').send({ body: '   ' }).expect(400);
      expect(empty.body.message).toMatch(/Write something or add a picture/);
      await agent.me.post('/posts').send({ body: 'hi', kind: 'story' }).expect(400);
      await agent.me.post('/posts').send({ body: 'x'.repeat(1001) }).expect(400);
      const notPicture = await agent.me.post('/posts')
        .attach('image', Buffer.from('this is not a picture'), 'notes.jpg').expect(400);
      expect(notPicture.body.message).toMatch(/not a picture/);
    });

    it('an instant disappears after 24 hours', async () => {
      await db.query(`UPDATE posts SET "expiresAt" = now() - interval '1 minute' WHERE id = $1`, [post.instant]);
      expect(await feedIds('me')).not.toContain(post.instant);
      expect(await feedIds('friend')).not.toContain(post.instant);
      await agent.friend.get(`/posts/${post.instant}/image`).expect(404);
      await agent.friend.post(`/posts/${post.instant}/like`).expect(404);
    });

    it('counts posts for the admin activity score', async () => {
      const [row] = await db.query(`SELECT "postCount" FROM users WHERE id = $1`, [id.me]);
      expect(row.postCount).toBe(3);
    });
  });

  describe('R17 likes and comments', () => {
    it('one like per person, and you can take it back', async () => {
      expect((await agent.friend.post(`/posts/${post.text}/like`).expect(200)).body).toEqual({ liked: true, likeCount: 1 });
      expect((await agent.friend.post(`/posts/${post.text}/like`).expect(200)).body).toEqual({ liked: true, likeCount: 1 });
      expect((await agent.me.post(`/posts/${post.text}/like`).expect(200)).body).toEqual({ liked: true, likeCount: 2 });

      const inFeed = (await agent.friend.get('/posts').expect(200)).body.posts.find((p: any) => p.id === post.text);
      expect(inFeed).toMatchObject({ likeCount: 2, likedByMe: true });

      expect((await agent.friend.delete(`/posts/${post.text}/like`).expect(200)).body).toEqual({ liked: false, likeCount: 1 });
    });

    it('friends comment; the writer and the post owner can delete, nobody else', async () => {
      await agent.friend.post(`/posts/${post.text}/comments`).send({ body: '   ' }).expect(400);
      await agent.friend.post(`/posts/${post.text}/comments`).send({ body: 'x'.repeat(501) }).expect(400);
      await agent.stranger.post(`/posts/${post.text}/comments`).send({ body: 'hello' }).expect(404);

      const c1 = (await agent.friend.post(`/posts/${post.text}/comments`).send({ body: ' Count me in! ' }).expect(201)).body;
      expect(c1).toMatchObject({ body: 'Count me in!', canDelete: true, author: { id: id.friend } });
      const c2 = (await agent.friend2.post(`/posts/${post.text}/comments`).send({ body: 'Me too' }).expect(201)).body;

      // Oldest first. Friend can delete only their own comment; the post owner can delete both.
      const seenByFriend = (await agent.friend.get(`/posts/${post.text}/comments`).expect(200)).body.comments;
      expect(seenByFriend.map((c: any) => [c.body, c.canDelete])).toEqual([['Count me in!', true], ['Me too', false]]);
      const seenByOwner = (await agent.me.get(`/posts/${post.text}/comments`).expect(200)).body.comments;
      expect(seenByOwner.every((c: any) => c.canDelete)).toBe(true);

      const refused = await agent.friend.delete(`/posts/${post.text}/comments/${c2.id}`).expect(403);
      expect(refused.body.message).toMatch(/owner of the post/);
      await agent.me.delete(`/posts/${post.text}/comments/${c2.id}`).expect(200);
      await agent.friend.delete(`/posts/${post.text}/comments/${c1.id}`).expect(200);
      await agent.friend.delete(`/posts/${post.text}/comments/${c1.id}`).expect(404);

      expect((await agent.me.get(`/posts/${post.text}/comments`).expect(200)).body.comments).toEqual([]);
      const inFeed = (await agent.me.get('/posts').expect(200)).body.posts.find((p: any) => p.id === post.text);
      expect(inFeed.commentCount).toBe(0);
    });

    it('only the author can delete a post; its likes and comments go with it', async () => {
      await agent.friend.post(`/posts/${post.photo}/comments`).send({ body: 'Wow' }).expect(201);
      await agent.friend.post(`/posts/${post.photo}/like`).expect(200);

      await agent.friend.delete(`/posts/${post.photo}`).expect(404);
      await agent.me.delete(`/posts/${post.photo}`).expect(200);
      expect(await feedIds('friend')).not.toContain(post.photo);

      const [left] = await db.query(
        `SELECT (SELECT COUNT(*) FROM post_comments WHERE "postId" = $1)::int AS comments,
                (SELECT COUNT(*) FROM post_likes WHERE "postId" = $1)::int AS likes`, [post.photo]);
      expect(left).toEqual({ comments: 0, likes: 0 });
    });
  });
});
