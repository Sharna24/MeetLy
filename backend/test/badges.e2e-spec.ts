import { INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { GoogleProfile, GoogleVerifier } from '../../controllers/services/google-verifier.service';

const users = ['admin', 'poster', 'commenter', 'chatter'] as const;
const FAKE: Record<string, GoogleProfile> = {};
for (const k of users) {
  FAKE[k] = {
    sub: `bdg-${k}`,
    email: `e2e-badge-${k}@g.bracu.ac.bd`,
    emailVerified: true,
    name: `BadgeTest ${k}`,
  };
}

const fakeVerifier = {
  async verify(token: string) {
    if (!FAKE[token]) throw new UnauthorizedException('Invalid Google token');
    return FAKE[token];
  },
};

describe('Most Active Users & Badges API', () => {
  let app: INestApplication;
  let db: DataSource;
  const agent: Record<string, ReturnType<typeof request.agent>> = {};
  const id: Record<string, string> = {};
  let basePost = 5;
  let baseComment = 5;
  let baseChat = 5;

  const cleanup = async () => {
    await db.query(`DELETE FROM users WHERE email LIKE 'e2e-badge-%'`);
  };

  beforeAll(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
    process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://meetly:meetly@localhost:5432/meetly';
    process.env.STUDENT_DOMAIN = 'g.bracu.ac.bd';
    process.env.FACULTY_DOMAIN = 'bracu.ac.bd';
    process.env.CURRENT_SEMESTER = 'FALL 2026';
    process.env.NODE_ENV = 'test';

    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(GoogleVerifier)
      .useValue(fakeVerifier)
      .compile();

    app = mod.createNestApplication();
    app.use(cookieParser());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    db = app.get(DataSource);
    await cleanup();

    for (const k of users) {
      agent[k] = request.agent(app.getHttpServer());
      const res = await agent[k].post('/auth/google').send({ credential: k }).expect(200);
      id[k] = res.body.user?.id ?? res.body.id;
    }

    // Promote admin account and refresh session cookie so AdminGuard allows access.
    await db.query(`UPDATE users SET role = 'admin' WHERE id = $1`, [id.admin]);
    await agent.admin.post('/auth/google').send({ credential: 'admin' }).expect(200);

    // Ensure our synthetic leaders beat any pre-existing records in the local dev DB.
    const [{ maxPost }] = await db.query(
      `SELECT COALESCE(MAX(c), 0)::int AS "maxPost" FROM (SELECT COUNT(*) AS c FROM posts GROUP BY "authorId") t`,
    );
    const [{ maxComment }] = await db.query(
      `SELECT COALESCE(MAX(c), 0)::int AS "maxComment" FROM (SELECT COUNT(*) AS c FROM post_comments GROUP BY "authorId") t`,
    );
    const [{ maxChat }] = await db.query(
      `SELECT COALESCE(MAX(c), 0)::int AS "maxChat" FROM (
         SELECT COUNT(*) AS c FROM (
           SELECT "senderId" FROM messages
           UNION ALL
           SELECT "senderId" FROM group_messages
         ) all_msgs
         GROUP BY "senderId"
       ) t`,
    );
    const [{ maxOverall }] = await db.query(
      `SELECT COALESCE(MAX(score), 0)::int AS "maxOverall" FROM (
         SELECT u.id,
           (SELECT COUNT(*) FROM posts p WHERE p."authorId" = u.id) * 3 +
           (SELECT COUNT(*) FROM post_comments pc WHERE pc."authorId" = u.id) * 2 +
           (SELECT COUNT(*) FROM messages m WHERE m."senderId" = u.id) +
           (SELECT COUNT(*) FROM group_messages gm WHERE gm."senderId" = u.id) AS score
         FROM users u
       ) s`,
    );

    baseComment = maxComment + 2;
    baseChat = maxChat + 2;
    // Ensure poster also beats the other seeded test users (commenter: 2*baseComment + 3, chatter: baseChat + 1) on overallScore.
    const targetOverall = Math.max(maxOverall, baseComment * 2 + 3, baseChat + 1) + 5;
    basePost = Math.max(maxPost + 2, Math.ceil(targetOverall / 3));
  });

  afterAll(async () => {
    if (db) await cleanup();
    if (app) await app.close();
  });

  it('requires authentication and admin role appropriately (401/403)', async () => {
    const s = request(app.getHttpServer());
    const anyId = '00000000-0000-4000-8000-000000000000';

    await s.get('/admin/badges/activity').expect(401);
    await s.post('/admin/badges/requests').send({ userId: id.poster, title: 'Star', category: 'post' }).expect(401);
    await s.get('/badges/requests').expect(401);
    await s.post(`/badges/requests/${anyId}/accept`).expect(401);
    await s.post(`/badges/requests/${anyId}/decline`).expect(401);

    await agent.poster.get('/admin/badges/activity').expect(403);
    await agent.poster.post('/admin/badges/requests').send({ userId: id.commenter, title: 'Star', category: 'comment' }).expect(403);
  });

  it('ranks most active users across post, comment, chat (direct + group), and overall', async () => {
    // Seed posts for poster (highest posts & overall via 3x weight).
    const postRows = await db.query<{ id: string }[]>(
      `INSERT INTO posts ("authorId", kind, body)
       SELECT $1, 'post', 'Post ' || g FROM generate_series(1, $2) g
       RETURNING id`,
      [id.poster, basePost],
    );
    const targetPostId = postRows[0].id;

    // Seed comments for commenter (highest comments).
    await db.query(
      `INSERT INTO post_comments ("postId", "authorId", body)
       SELECT $1, $2, 'Comment ' || g FROM generate_series(1, $3) g`,
      [targetPostId, id.commenter, baseComment],
    );

    // Seed direct messages + group messages for chatter (highest combined chat count).
    const directCount = Math.ceil(baseChat / 2);
    const groupCount = baseChat - directCount + 1;
    await db.query(
      `INSERT INTO messages ("senderId", "receiverId", body)
       SELECT $1, $2, 'DM ' || g FROM generate_series(1, $3) g`,
      [id.chatter, id.poster, directCount],
    );
    const [{ id: groupId }] = await db.query<{ id: string }[]>(
      `INSERT INTO chat_groups (name, "ownerId") VALUES ('Badge Test Group', $1) RETURNING id`,
      [id.chatter],
    );
    await db.query(
      `INSERT INTO group_messages ("groupId", "senderId", body)
       SELECT $1, $2, 'Group msg ' || g FROM generate_series(1, $3) g`,
      [groupId, id.chatter, groupCount],
    );

    // Add 1 post for commenter so poster clearly outranks them in posts.
    await db.query(`INSERT INTO posts ("authorId", kind, body) VALUES ($1, 'post', 'One post')`, [id.commenter]);

    const res = await agent.admin.get('/admin/badges/activity').expect(200);
    expect(res.body.leaders.post.id).toBe(id.poster);
    expect(res.body.leaders.post.postCount).toBe(basePost);
    expect(res.body.leaders.comment.id).toBe(id.commenter);
    expect(res.body.leaders.comment.commentCount).toBe(baseComment);
    expect(res.body.leaders.chat.id).toBe(id.chatter);
    expect(res.body.leaders.chat.chatCount).toBe(directCount + groupCount);

    // Check overall score formula: post * 3 + comment * 2 + chat.
    expect(res.body.leaders.overall.id).toBe(id.poster);
    expect(res.body.leaders.overall.overallScore).toBe(basePost * 3);
  });

  it('creates a customizable badge request, notifies user side only, and blocks duplicates', async () => {
    const created = await agent.admin
      .post('/admin/badges/requests')
      .send({
        userId: id.commenter,
        title: '  Top Commenter  ',
        category: 'comment',
        reason: 'Always helping classmates in comments',
      })
      .expect(201);

    expect(created.body).toMatchObject({
      userId: id.commenter,
      title: 'Top Commenter',
      category: 'comment',
      reason: 'Always helping classmates in comments',
      status: 'pending',
    });

    // Duplicate pending request with the same title is rejected (409).
    await agent.admin
      .post('/admin/badges/requests')
      .send({ userId: id.commenter, title: 'Top Commenter', category: 'comment' })
      .expect(409);

    // User notification created in `notifications` (not `admin_notifications`).
    const userNotifs = await agent.commenter.get('/notifications').expect(200);
    expect(
      userNotifs.body.items.some(
        (n: any) =>
          n.type === 'badge_request' &&
          n.link === '/profile' &&
          n.message.includes('Top Commenter'),
      ),
    ).toBe(true);

    const [{ adminLeak }] = await db.query(
      `SELECT count(*)::int AS "adminLeak" FROM admin_notifications WHERE "userId" = $1 AND type = 'badge_request'`,
      [id.commenter],
    );
    expect(adminLeak).toBe(0);

    // Leader now shows hasPendingBadge = true.
    const activity = await agent.admin.get('/admin/badges/activity').expect(200);
    expect(activity.body.leaders.comment.hasPendingBadge).toBe(true);
    expect(activity.body.recentRequests.some((r: any) => r.id === created.body.id)).toBe(true);
  });

  it('allows only the target user to accept or decline, updates badgeTitle on accept, and rejects re-answers', async () => {
    const pending = (await agent.commenter.get('/badges/requests').expect(200)).body;
    expect(pending).toHaveLength(1);
    const reqId = pending[0].id;

    // Wrong user cannot accept or decline.
    await agent.poster.post(`/badges/requests/${reqId}/accept`).expect(404);
    await agent.poster.post(`/badges/requests/${reqId}/decline`).expect(404);

    // Target user accepts -> sets user.badgeTitle.
    const accepted = await agent.commenter.post(`/badges/requests/${reqId}/accept`).expect(200);
    expect(accepted.body.request.status).toBe('accepted');
    expect(accepted.body.user.badgeTitle).toBe('Top Commenter');

    const [{ badgeTitle }] = await db.query(`SELECT "badgeTitle" FROM users WHERE id = $1`, [id.commenter]);
    expect(badgeTitle).toBe('Top Commenter');

    // Already answered -> 409.
    await agent.commenter.post(`/badges/requests/${reqId}/accept`).expect(409);
    await agent.commenter.post(`/badges/requests/${reqId}/decline`).expect(409);

    // Pending list is now empty for commenter.
    expect((await agent.commenter.get('/badges/requests').expect(200)).body).toHaveLength(0);

    // Test decline leaves badgeTitle unchanged.
    const second = await agent.admin
      .post('/admin/badges/requests')
      .send({ userId: id.chatter, title: 'Community Star', category: 'custom', reason: 'Great chats' })
      .expect(201);

    const declined = await agent.chatter.post(`/badges/requests/${second.body.id}/decline`).expect(200);
    expect(declined.body.request.status).toBe('declined');

    const [{ chatterBadge }] = await db.query(`SELECT "badgeTitle" AS "chatterBadge" FROM users WHERE id = $1`, [id.chatter]);
    expect(chatterBadge).toBeNull();
  });
});
