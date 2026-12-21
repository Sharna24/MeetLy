import { INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { existsSync, unlinkSync } from 'fs';
import { join } from 'path';
import sharp from 'sharp';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { EVIDENCE_UPLOAD_DIR } from '../src/common/storage';
import { GoogleProfile, GoogleVerifier } from '../../controllers/services/google-verifier.service';

// Reporting posts/instants (R10) and comments (R17) through the same trust & safety flow
// as chat messages and pokes: server-side evidence snapshot, admin notification, review task.
const names = ['admin', 'author', 'friend', 'friend2', 'stranger'] as const;
const FAKE: Record<string, GoogleProfile> = {};
for (const k of names) {
  FAKE[k] = {
    sub: `pr-${k}`,
    email: `e2e-postreport-${k}@g.bracu.ac.bd`,
    emailVerified: true,
    name: `Postreport ${k[0].toUpperCase()}${k.slice(1)}`,
  };
}
const fakeVerifier = {
  async verify(token: string) {
    if (!FAKE[token]) throw new UnauthorizedException('Invalid Google token');
    return FAKE[token];
  },
};

const photo = () =>
  sharp({ create: { width: 96, height: 64, channels: 3, background: '#88aaff' } })
    .jpeg()
    .withExif({ IFD0: { Make: 'ReportCam', Model: 'Phone' } })
    .toBuffer();

describe('Reporting posts and comments', () => {
  let app: INestApplication;
  let db: DataSource;
  const agent: Record<string, ReturnType<typeof request.agent>> = {};
  const id: Record<string, string> = {};
  const state: Record<string, any> = {};

  const notificationsOf = async (who: ReturnType<typeof request.agent>) =>
    (await who.get('/notifications').expect(200)).body.items as { type: string; message: string; link: string }[];

  const evidenceFilesOfUsers = async () => {
    const rows = await db.query(
      `SELECT e."evidenceImageFile" AS file FROM report_evidence e
         JOIN reports r ON r.id = e."reportId"
        WHERE r."reporterId" IN (SELECT id::text FROM users WHERE email LIKE 'e2e-postreport-%')`,
    );
    return rows.map((r: any) => r.evidenceImageFile ?? r.file).filter(Boolean) as string[];
  };

  const cleanUp = async () => {
    const files = await evidenceFilesOfUsers();
    for (const file of files) {
      const path = join(EVIDENCE_UPLOAD_DIR, file);
      if (existsSync(path)) unlinkSync(path);
    }
    await db.query(
      `DELETE FROM admin_audit_logs WHERE "adminId" IN (SELECT id FROM users WHERE email LIKE 'e2e-postreport-%')
         OR "reportId" IN (SELECT id FROM reports WHERE "reporterId" IN (SELECT id::text FROM users WHERE email LIKE 'e2e-postreport-%')
            OR "reportedUserId" IN (SELECT id::text FROM users WHERE email LIKE 'e2e-postreport-%'))`,
    );
    await db.query(
      `DELETE FROM admin_tasks WHERE "relatedReportId" IN (SELECT id FROM reports WHERE "reporterId" IN (SELECT id::text FROM users WHERE email LIKE 'e2e-postreport-%')
            OR "reportedUserId" IN (SELECT id::text FROM users WHERE email LIKE 'e2e-postreport-%'))
         OR "relatedUserId" IN (SELECT id FROM users WHERE email LIKE 'e2e-postreport-%')
         OR "createdById" IN (SELECT id FROM users WHERE email LIKE 'e2e-postreport-%')
         OR "assignedToId" IN (SELECT id FROM users WHERE email LIKE 'e2e-postreport-%')`,
    );
    await db.query(`DELETE FROM block_review_requests WHERE "userId" IN (SELECT id FROM users WHERE email LIKE 'e2e-postreport-%')`);
    await db.query(`DELETE FROM warnings WHERE "userId" IN (SELECT id FROM users WHERE email LIKE 'e2e-postreport-%') OR "adminId" IN (SELECT id FROM users WHERE email LIKE 'e2e-postreport-%')`);
    await db.query(
      `DELETE FROM reports WHERE "reporterId" IN (SELECT id::text FROM users WHERE email LIKE 'e2e-postreport-%')
         OR "reportedUserId" IN (SELECT id::text FROM users WHERE email LIKE 'e2e-postreport-%')`,
    );
    await db.query(`DELETE FROM admin_notifications WHERE "userId" IN (SELECT id FROM users WHERE email LIKE 'e2e-postreport-%')`);
    await db.query(`DELETE FROM notifications WHERE "userId" IN (SELECT id FROM users WHERE email LIKE 'e2e-postreport-%')`);
    // Posts and comments cascade with the user rows.
    await db.query(`DELETE FROM users WHERE email LIKE 'e2e-postreport-%'`);
  };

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
    await cleanUp();

    for (const k of names) {
      agent[k] = request.agent(app.getHttpServer());
      id[k] = (await agent[k].post('/auth/google').send({ credential: k }).expect(200)).body.id;
    }
    await db.query(`UPDATE users SET role = 'admin' WHERE id = $1`, [id.admin]);
    await agent.admin.post('/auth/google').send({ credential: 'admin' }).expect(200);

    // The author is friends with friend and friend2. The stranger is nobody's friend.
    for (const f of ['friend', 'friend2']) {
      await agent.author.post('/friends/requests').send({ userId: id[f] }).expect(201);
      const incoming = (await agent[f].get('/friends').expect(200)).body.incoming.find((r: any) => r.user.id === id.author);
      await agent[f].post(`/friends/requests/${incoming.id}/accept`).expect(200);
    }
  });

  afterAll(async () => {
    await cleanUp();
    await app.close();
  });

  it('reports a post only by a friend who can see it, copies the picture and keeps it after deletion', async () => {
    const photoPost = await agent.author
      .post('/posts')
      .field('body', 'Check out this picture')
      .attach('image', await photo(), 'post.jpg')
      .expect(201);
    state.photoPostId = photoPost.body.id;

    const textPost = await agent.author.post('/posts').send({ body: 'Hidden friends only' }).expect(201);
    state.textPostId = textPost.body.id;

    // Validation: only a real post id, a category and the item type are accepted.
    await request(app.getHttpServer())
      .post('/reports')
      .send({ itemType: 'post', itemId: state.photoPostId, category: 'Spam' })
      .expect(401);
    await agent.friend.post('/reports').send({ itemType: 'post', itemId: state.photoPostId }).expect(400);
    await agent.friend
      .post('/reports')
      .send({ itemType: 'post', itemId: '00000000-0000-4000-8000-000000000000', category: 'Spam' })
      .expect(404);

    // The author cannot report their own post, and a stranger cannot report a post they cannot see.
    await agent.author.post('/reports').send({ itemType: 'post', itemId: state.photoPostId, category: 'Spam' }).expect(400);
    await agent.stranger.post('/reports').send({ itemType: 'post', itemId: state.photoPostId, category: 'Spam' }).expect(403);

    // A blocked friend no longer sees the post, so they cannot report it either.
    await agent.friend2.post('/blocks').send({ userId: id.author }).expect(201);
    await agent.friend2.post('/reports').send({ itemType: 'post', itemId: state.textPostId, category: 'Spam' }).expect(403);
    await agent.friend2.delete(`/blocks/${id.author}`).expect(200);

    const created = await agent.friend
      .post('/reports')
      .send({ itemType: 'post', itemId: state.photoPostId, category: 'Harassment', reason: 'Mean caption' })
      .expect(201);
    state.postReportId = created.body.id;
    expect(created.body).toMatchObject({
      id: state.postReportId,
      itemType: 'post',
      itemId: state.photoPostId,
      reportedUserId: id.author,
      category: 'Harassment',
      reason: 'Mean caption',
      validatedStatus: 'pending',
      accused: { id: id.author, name: 'Postreport Author', email: FAKE.author.email },
    });

    // The same reporter cannot report the same post twice.
    await agent.friend.post('/reports').send({ itemType: 'post', itemId: state.photoPostId, category: 'Spam' }).expect(409);

    // Snapshot: the real post text plus a private copy of the cleaned image.
    const rows = await db.query(`SELECT * FROM report_evidence WHERE "reportId" = $1`, [state.postReportId]);
    expect(rows).toHaveLength(1);
    const ev = rows[0];
    expect(ev).toMatchObject({
      itemType: 'post',
      originalItemId: state.photoPostId,
      senderId: id.author,
      receiverId: null,
      senderLabel: 'Postreport Author',
      textContent: 'Check out this picture',
      imageUrl: `/posts/${state.photoPostId}/image`,
      isContext: false,
    });
    expect(ev.evidenceImageFile).toMatch(/^[0-9a-f-]+\.jpg$/i);
    state.evidenceImageFile = ev.evidenceImageFile;
    const copied = join(EVIDENCE_UPLOAD_DIR, ev.evidenceImageFile);
    expect(existsSync(copied)).toBe(true);
    const [postRow] = await db.query(`SELECT image FROM posts WHERE id = $1`, [state.photoPostId]);
    expect((await sharp(copied).metadata()).exif).toBeUndefined();
    expect((await sharp(copied).metadata()).width).toBe((await sharp(postRow.image).metadata()).width);

    // Admins were notified on the separate admin channel with a link straight to this report, and a review task exists.
    const adminItems = (await agent.admin.get('/admin/notifications').expect(200)).body.items as { type: string; message: string; link: string }[];
    const received = adminItems.find((n) => n.type === 'report_received' && n.message.includes('Postreport Friend reported Postreport Author'));
    expect(received?.link).toBe(`/admin/reports?report=${state.postReportId}`);
    expect(received?.message).toContain('Harassment (post)');
    // The admin's user notifications endpoint must NOT include admin alerts.
    expect((await notificationsOf(agent.admin)).some((n) => n.type === 'report_received')).toBe(false);
    const tasks = await db.query(`SELECT status FROM admin_tasks WHERE "relatedReportId" = $1`, [state.postReportId]);
    expect(tasks.length).toBeGreaterThan(0);
    expect(tasks.every((t: any) => t.status === 'pending')).toBe(true);

    // The admin table lists and filters it as a post report.
    const list = (await agent.admin.get('/admin/reports?itemType=post').expect(200)).body;
    const listed = list.find((r: any) => r.id === state.postReportId);
    expect(listed).toMatchObject({
      itemType: 'post',
      reporterUsername: 'Postreport Friend',
      accusedUsername: 'Postreport Author',
      hasEvidence: true,
    });

    // Deleting the original post must not remove the evidence or its copied picture.
    await agent.author.delete(`/posts/${state.photoPostId}`).expect(200);
    await db.query(`DELETE FROM posts WHERE id = $1`, [state.photoPostId]);
    expect(existsSync(copied)).toBe(true);

    const detail = await agent.admin.get(`/admin/reports/${state.postReportId}`).expect(200);
    expect(detail.body).toMatchObject({ itemType: 'post', status: 'reviewed', reason: 'Mean caption' });
    expect(detail.body.evidence.items).toHaveLength(1);
    expect(detail.body.evidence.primary).toMatchObject({
      itemType: 'post',
      textContent: 'Check out this picture',
      imageUrl: `/posts/${state.photoPostId}/image`,
      evidenceImageUrl: `/admin/reports/evidence-image/${state.evidenceImageFile}`,
    });

    // The copied picture is served to admins through the evidence route only.
    const imageRes = await agent.admin
      .get(`/admin/reports/evidence-image/${state.evidenceImageFile}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(imageRes.headers['content-type']).toMatch(/image\/jpeg/);
    expect((await sharp(imageRes.body).metadata()).format).toBe('jpeg');
  });

  it('reports a comment against its writer from the post owner or a friend, not the writer or a stranger', async () => {
    const post = await agent.author.post('/posts').send({ body: 'A post with comments' }).expect(201);
    state.commentedPostId = post.body.id;

    const added = await agent.friend2.post(`/posts/${state.commentedPostId}/comments`).send({ body: 'Rude comment' }).expect(201);
    state.commentId = added.body.id;
    expect(added.body.mine).toBe(true);

    // Seen by the post owner: the same comment has mine: false for them.
    const byOwner = (await agent.author.get(`/posts/${state.commentedPostId}/comments`).expect(200)).body.comments;
    expect(byOwner.find((c: any) => c.id === state.commentId).mine).toBe(false);

    // The writer cannot report their own comment; a stranger cannot report it; a missing id is 404.
    await agent.friend2.post('/reports').send({ itemType: 'comment', itemId: state.commentId, category: 'Harassment' }).expect(400);
    await agent.stranger.post('/reports').send({ itemType: 'comment', itemId: state.commentId, category: 'Harassment' }).expect(403);
    await agent.author
      .post('/reports')
      .send({ itemType: 'comment', itemId: '00000000-0000-4000-8000-000000000000', category: 'Harassment' })
      .expect(404);

    // The post owner reports it: the report is against the comment writer.
    const byPostOwner = await agent.author
      .post('/reports')
      .send({ itemType: 'comment', itemId: state.commentId, category: 'Harassment' })
      .expect(201);
    state.commentReportByOwner = byPostOwner.body.id;
    expect(byPostOwner.body).toMatchObject({
      id: state.commentReportByOwner,
      itemType: 'comment',
      itemId: state.commentId,
      reportedUserId: id.friend2,
      validatedStatus: 'pending',
      accused: { id: id.friend2, name: 'Postreport Friend2', email: FAKE.friend2.email },
    });

    // A friend who can see the post reports the same comment too (one report per reporter).
    const byFriend = await agent.friend
      .post('/reports')
      .send({ itemType: 'comment', itemId: state.commentId, category: 'Spam' })
      .expect(201);
    state.commentReportByFriend = byFriend.body.id;
    expect(byFriend.body.reportedUserId).toBe(id.friend2);
    await agent.friend.post('/reports').send({ itemType: 'comment', itemId: state.commentId, category: 'Spam' }).expect(409);

    // Evidence snapshot is against the comment writer and names the post it was written on.
    const rows = await db.query(`SELECT * FROM report_evidence WHERE "reportId" = $1`, [state.commentReportByOwner]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      itemType: 'comment',
      originalItemId: state.commentId,
      senderId: id.friend2,
      receiverId: id.author,
      senderLabel: 'Postreport Friend2',
      receiverLabel: 'Postreport Author',
      textContent: 'Rude comment',
      imageUrl: null,
      isContext: false,
    });
    expect(JSON.parse(rows[0].metadata)).toMatchObject({
      postId: state.commentedPostId,
      postAuthorId: id.author,
      postAuthorLabel: 'Postreport Author',
    });

    // The comment writer gets the report notification when it is submitted, and admins do too (admin channel).
    const adminItems = (await agent.admin.get('/admin/notifications').expect(200)).body.items as { type: string; message: string; link: string }[];
    expect(
      adminItems.some((n) => n.type === 'report_received' && n.link === `/admin/reports?report=${state.commentReportByOwner}`),
    ).toBe(true);
    expect(
      adminItems.some((n) => n.type === 'report_received' && n.link === `/admin/reports?report=${state.commentReportByFriend}`),
    ).toBe(true);

    // Deleting the original comment keeps the captured text in the evidence snapshot.
    await agent.friend2.delete(`/posts/${state.commentedPostId}/comments/${state.commentId}`).expect(200);
    const stillThere = await db.query(`SELECT "textContent" FROM report_evidence WHERE "reportId" = $1`, [state.commentReportByOwner]);
    expect(stillThere[0].textContent).toBe('Rude comment');

    // The admin table filters comment reports by item type.
    const filtered = (await agent.admin.get('/admin/reports?itemType=comment').expect(200)).body;
    expect(filtered.map((r: any) => r.id)).toEqual(
      expect.arrayContaining([state.commentReportByOwner, state.commentReportByFriend]),
    );

    const detail = await agent.admin.get(`/admin/reports/${state.commentReportByOwner}`).expect(200);
    expect(detail.body).toMatchObject({ itemType: 'comment', category: 'Harassment' });
    expect(detail.body.evidence.primary).toMatchObject({
      itemType: 'comment',
      textContent: 'Rude comment',
      senderLabel: 'Postreport Friend2',
    });

    // Resolving the comment report runs the normal flow: outcome notifications + task completion.
    const warned = await agent.admin
      .patch(`/admin/reports/${state.commentReportByOwner}/action`)
      .send({ action: 'warn', note: 'Abusive comment', message: 'Please keep comments respectful.' })
      .expect(200);
    expect(warned.body).toMatchObject({ status: 'resolved', reporterNotified: true, accusedNotified: true });
    const friend2Items = await notificationsOf(agent.friend2);
    expect(friend2Items.some((n) => n.type === 'account_warning' && n.message.includes('Please keep comments respectful.'))).toBe(true);
    const ownerItems = await notificationsOf(agent.author);
    expect(ownerItems.some((n) => n.type === 'report_outcome')).toBe(true);
    const task = await db.query(`SELECT status FROM admin_tasks WHERE "relatedReportId" = $1`, [state.commentReportByOwner]);
    expect(task.every((t: any) => t.status === 'done')).toBe(true);
  });
});
