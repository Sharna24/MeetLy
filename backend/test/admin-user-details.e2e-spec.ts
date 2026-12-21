import { INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { GoogleProfile, GoogleVerifier } from '../../controllers/services/google-verifier.service';

const users = ['admin', 'target'] as const;
const FAKE: Record<string, GoogleProfile> = {};
for (const k of users) {
  FAKE[k] = {
    sub: `aud-${k}`,
    email: `e2e-aud-${k}@g.bracu.ac.bd`,
    emailVerified: true,
    name: `AuditTest ${k}`,
  };
}

const fakeVerifier = {
  async verify(token: string) {
    if (!FAKE[token]) throw new UnauthorizedException('Invalid Google token');
    return FAKE[token];
  },
};

describe('Admin User Details API', () => {
  let app: INestApplication;
  let db: DataSource;
  const agent: Record<string, ReturnType<typeof request.agent>> = {};
  const id: Record<string, string> = {};

  const cleanup = async () => {
    await db.query(
      `DELETE FROM admin_audit_logs WHERE details LIKE '[user:%' AND "adminId" IN (SELECT id FROM users WHERE email LIKE 'e2e-aud-%')`,
    );
    await db.query(`DELETE FROM users WHERE email LIKE 'e2e-aud-%'`);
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

    await db.query(`UPDATE users SET role = 'admin' WHERE id = $1`, [id.admin]);
    await agent.admin.post('/auth/google').send({ credential: 'admin' }).expect(200);
  });

  afterAll(async () => {
    if (db) await cleanup();
    if (app) await app.close();
  });

  it('requires admin access (401/403) and validates UUID (400)', async () => {
    await request(app.getHttpServer()).get(`/admin/users/${id.target}/details`).expect(401);
    await agent.target.get(`/admin/users/${id.target}/details`).expect(403);
    await agent.admin.get('/admin/users/not-a-uuid/details').expect(400);
  });

  it('returns live post/comment/chat counts, badges, deduplicated warnings, and block/unblock history', async () => {
    // Seed 2 posts, 3 comments, 1 direct message.
    const postRows = await db.query<{ id: string }[]>(
      `INSERT INTO posts ("authorId", kind, body)
       SELECT $1, 'post', 'Post ' || g FROM generate_series(1, 2) g
       RETURNING id`,
      [id.target],
    );
    await db.query(
      `INSERT INTO post_comments ("postId", "authorId", body)
       SELECT $1, $2, 'Comment ' || g FROM generate_series(1, 3) g`,
      [postRows[0].id, id.target],
    );
    await db.query(
      `INSERT INTO messages ("senderId", "receiverId", body) VALUES ($1, $2, 'Hello admin')`,
      [id.target, id.admin],
    );

    // Send & accept a badge request.
    const br = await agent.admin
      .post('/admin/badges/requests')
      .send({ userId: id.target, title: 'Top Helper', category: 'overall', reason: 'Very active' })
      .expect(201);
    await agent.target.post(`/badges/requests/${br.body.id}/accept`).expect(200);

    // Issue a warning, block with reason, then unblock.
    await agent.admin
      .patch(`/admin/users/${id.target}/warn`)
      .send({ category: 'Spam', message: 'Please stop posting duplicates' })
      .expect(200);
    await agent.admin
      .patch(`/admin/users/${id.target}/block`)
      .send({ reason: 'Repeated spam' })
      .expect(200);
    await agent.admin
      .patch(`/admin/users/${id.target}/unblock`)
      .expect(200);

    const res = await agent.admin.get(`/admin/users/${id.target}/details`).expect(200);

    expect(res.body.activity).toEqual({
      postCount: 2,
      commentCount: 3,
      directChatCount: 1,
      groupChatCount: 0,
      chatCount: 1,
      overallScore: 2 * 3 + 3 * 2 + 1,
    });

    expect(res.body.badges.current).toBe('Top Helper');
    expect(res.body.badges.history).toHaveLength(1);
    expect(res.body.badges.history[0].status).toBe('accepted');

    // Warning stored in both users.warnings and warnings table must NOT be duplicated.
    expect(res.body.user.warningCount).toBe(1);
    expect(res.body.warnings).toHaveLength(1);
    expect(res.body.warnings[0]).toMatchObject({
      category: 'Spam',
      message: 'Please stop posting duplicates',
      source: 'table',
    });

    // Block + unblock entries recorded with actor and reason.
    expect(res.body.user.status).toBe('active');
    expect(res.body.user.blockCount).toBe(1);
    expect(res.body.blockHistory.some((b: any) => b.type === 'blocked' && b.reason === 'Repeated spam')).toBe(true);
    expect(res.body.blockHistory.some((b: any) => b.type === 'unblocked')).toBe(true);
  });
});
