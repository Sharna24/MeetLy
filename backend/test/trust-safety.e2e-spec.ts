import { INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { clock } from '../src/common/dates';
import { EvidenceCleanupScheduler } from '../../controllers/services/evidence-cleanup.scheduler';
import { GoogleProfile, GoogleVerifier } from '../../controllers/services/google-verifier.service';

const names = ['admin', 'alice', 'bob', 'carol', 'dave', 'rate'] as const;
const FAKE: Record<string, GoogleProfile> = {};
for (const k of names) {
  FAKE[k] = {
    sub: `ts-${k}`,
    email: `e2e-trust-${k}@g.bracu.ac.bd`,
    emailVerified: true,
    name: `Trust ${k[0].toUpperCase()}${k.slice(1)}`,
  };
}
const fakeVerifier = {
  async verify(token: string) {
    if (!FAKE[token]) throw new UnauthorizedException('Invalid Google token');
    return FAKE[token];
  },
};

// The test pretends it is Sunday 13 December 2026, 10:00 in Dhaka (04:00 UTC).
const NOW = '2026-12-13T04:00:00Z';
const SUN = '2026-12-13';
const MON = '2026-12-14';
const h = (hour: number, min = 0) => hour * 60 + min;
const DAY = 24 * 60 * 60 * 1000;

describe('Trust & Safety API (reports, evidence, blocks, moderation)', () => {
  let app: INestApplication;
  let db: DataSource;
  let cleanupScheduler: EvidenceCleanupScheduler;
  const agent: Record<string, ReturnType<typeof request.agent>> = {};
  const id: Record<string, string> = {};
  const realNow = clock.now;

  // Ids shared between ordered tests.
  const st: Record<string, any> = {};

  const cleanUp = async () => {
    await db.query(
      `DELETE FROM admin_audit_logs WHERE "adminId" IN (SELECT id FROM users WHERE email LIKE 'e2e-trust-%')
         OR "reportId" IN (SELECT id FROM reports WHERE "reporterId" IN (SELECT id::text FROM users WHERE email LIKE 'e2e-trust-%')
            OR "reportedUserId" IN (SELECT id::text FROM users WHERE email LIKE 'e2e-trust-%'))`,
    );
    await db.query(
      `DELETE FROM admin_tasks WHERE "relatedReportId" IN (SELECT id FROM reports WHERE "reporterId" IN (SELECT id::text FROM users WHERE email LIKE 'e2e-trust-%')
            OR "reportedUserId" IN (SELECT id::text FROM users WHERE email LIKE 'e2e-trust-%'))
         OR "relatedUserId" IN (SELECT id FROM users WHERE email LIKE 'e2e-trust-%')
         OR "createdById" IN (SELECT id FROM users WHERE email LIKE 'e2e-trust-%')
         OR "assignedToId" IN (SELECT id FROM users WHERE email LIKE 'e2e-trust-%')`,
    );
    await db.query(`DELETE FROM block_review_requests WHERE "userId" IN (SELECT id FROM users WHERE email LIKE 'e2e-trust-%')`);
    await db.query(`DELETE FROM warnings WHERE "userId" IN (SELECT id FROM users WHERE email LIKE 'e2e-trust-%') OR "adminId" IN (SELECT id FROM users WHERE email LIKE 'e2e-trust-%')`);
    await db.query(
      `DELETE FROM reports WHERE "reporterId" IN (SELECT id::text FROM users WHERE email LIKE 'e2e-trust-%')
         OR "reportedUserId" IN (SELECT id::text FROM users WHERE email LIKE 'e2e-trust-%')`,
    );
    await db.query(`DELETE FROM users WHERE email LIKE 'e2e-trust-%'`);
  };

  const insertMessage = async (senderId: string, receiverId: string, body: string, createdAt: Date) => {
    const rows = await db.query(
      `INSERT INTO messages ("senderId", "receiverId", body, "createdAt") VALUES ($1, $2, $3, $4) RETURNING id`,
      [senderId, receiverId, body, createdAt],
    );
    return rows[0].id as string;
  };

  const notificationsOf = async (who: ReturnType<typeof request.agent>) =>
    (await who.get('/notifications').expect(200)).body.items as { type: string; message: string; link: string }[];

  beforeAll(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
    process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://meetly:meetly@localhost:5432/meetly';
    process.env.STUDENT_DOMAIN = 'g.bracu.ac.bd';
    process.env.FACULTY_DOMAIN = 'bracu.ac.bd';
    process.env.CURRENT_SEMESTER = 'FALL 2026';
    process.env.NODE_ENV = 'test';
    clock.now = () => new Date(NOW);

    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(GoogleVerifier).useValue(fakeVerifier).compile();
    app = mod.createNestApplication();
    app.use(cookieParser());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
    db = app.get(DataSource);
    cleanupScheduler = app.get(EvidenceCleanupScheduler);
    await cleanUp();

    for (const k of names) {
      agent[k] = request.agent(app.getHttpServer());
      const res = await agent[k].post('/auth/google').send({ credential: k }).expect(200);
      id[k] = res.body.user?.id ?? res.body.id;
    }
    await db.query(`UPDATE users SET role = 'admin' WHERE id = $1`, [id.admin]);
    await agent.admin.post('/auth/google').send({ credential: 'admin' }).expect(200);

    // Friendships: alice-bob, alice-carol, bob-carol. Dave is a stranger to everyone.
    const accept = async (a: string, b: string) => {
      await agent[a].post('/friends/requests').send({ userId: id[b] }).expect(201);
      const incoming = (await agent[b].get('/friends').expect(200)).body.incoming.find((r: any) => r.user.id === id[a]);
      await agent[b].post(`/friends/requests/${incoming.id}/accept`).expect(200);
    };
    await accept('alice', 'bob');
    await accept('alice', 'carol');
    await accept('bob', 'carol');

    // Routines so availability / poke free-time checks have data for today (SUN) and Monday.
    await agent.alice.post('/routine/entries').send({ courseCode: 'TS100', type: 'class', days: ['SUN'], startMin: h(11), endMin: h(12) }).expect(201);
    await agent.bob.post('/routine/entries').send({ courseCode: 'TS200', type: 'class', days: ['SUN'], startMin: h(11), endMin: h(12) }).expect(201);
    await agent.alice.post('/routine/entries').send({ courseCode: 'TS101', type: 'class', days: ['MON'], startMin: h(9, 30), endMin: h(10, 50) }).expect(201);
    await agent.bob.post('/routine/entries').send({ courseCode: 'TS201', type: 'class', days: ['MON'], startMin: h(11), endMin: h(12, 20) }).expect(201);
  });

  afterAll(async () => {
    clock.now = realNow;
    await cleanUp();
    await app.close();
  });

  it('validates category, reason and item ids on POST /reports', async () => {
    const base = new Date(NOW).getTime();
    const msgId = await insertMessage(id.bob, id.alice, 'Validation target message', new Date(base));

    await request(app.getHttpServer()).post('/reports').send({ itemType: 'message', itemId: msgId, category: 'Spam' }).expect(401);
    await agent.alice.post('/reports').send({ itemType: 'message', itemId: msgId }).expect(400); // category missing
    await agent.alice.post('/reports').send({ itemType: 'message', itemId: msgId, category: 'Not a real category' }).expect(400);
    await agent.alice.post('/reports').send({ itemType: 'message', itemId: msgId, category: 'Other' }).expect(400); // reason required for Other
    await agent.alice.post('/reports').send({ itemType: 'message', itemId: msgId, category: 'Other', reason: '   ' }).expect(400);
    await agent.alice.post('/reports').send({ itemType: 'message', itemId: msgId, category: 'Spam', reason: 'x'.repeat(501) }).expect(400);
    await agent.alice.post('/reports').send({ itemType: 'message', category: 'Spam' }).expect(400); // itemId missing
    await agent.alice.post('/reports').send({ itemId: msgId, category: 'Spam' }).expect(400); // itemType missing
    // A message id is not a post: post reporting looks up a real post and returns 404.
    await agent.alice.post('/reports').send({ itemType: 'post', itemId: msgId, category: 'Spam' }).expect(404);
    // A message's sender cannot report their own message.
    const ownMsgId = await insertMessage(id.alice, id.bob, 'My own message', new Date(base + 1000));
    await agent.alice.post('/reports').send({ itemType: 'message', itemId: ownMsgId, category: 'Spam' }).expect(400);

    // Nothing was stored for the invalid attempts.
    const rows = await db.query(`SELECT id FROM reports WHERE "itemId" = ANY($1::text[])`, [[msgId, ownMsgId]]);
    expect(rows).toHaveLength(0);
    await db.query(`DELETE FROM messages WHERE id = ANY($1::uuid[])`, [[msgId, ownMsgId]]);
  });

  it('reports a chat message and snapshots the item plus 5 messages before and after', async () => {
    const base = new Date(NOW).getTime();
    const beforeIds: string[] = [];
    for (let i = 1; i <= 7; i++) {
      const fromBob = i % 2 === 1;
      beforeIds.push(await insertMessage(fromBob ? id.bob : id.alice, fromBob ? id.alice : id.bob, `Before message ${i}`, new Date(base - (8 - i) * 60_000)));
    }
    st.targetMsgId = await insertMessage(id.bob, id.alice, 'You will regret this', new Date(base));
    const afterIds: string[] = [];
    for (let i = 1; i <= 7; i++) {
      const fromAlice = i % 2 === 1;
      afterIds.push(await insertMessage(fromAlice ? id.alice : id.bob, fromAlice ? id.bob : id.alice, `After message ${i}`, new Date(base + i * 60_000)));
    }
    st.afterIds = afterIds;

    const res = await agent.alice
      .post('/reports')
      .send({ itemType: 'message', itemId: st.targetMsgId, category: 'Harassment' })
      .expect(201);
    st.reportAId = res.body.id;
    expect(res.body).toMatchObject({
      id: st.reportAId,
      itemType: 'message',
      itemId: st.targetMsgId,
      validatedStatus: 'pending',
      category: 'Harassment',
      reportedUserId: id.bob,
      reason: '',
      accused: { id: id.bob, email: FAKE.bob.email },
    });

    // Same reporter + same item = duplicate.
    await agent.alice.post('/reports').send({ itemType: 'message', itemId: st.targetMsgId, category: 'Spam' }).expect(409);
    // Someone who is not part of the conversation cannot report the message.
    await agent.carol.post('/reports').send({ itemType: 'message', itemId: st.targetMsgId, category: 'Spam' }).expect(403);
    // A missing message is 404.
    await agent.alice.post('/reports').send({ itemType: 'message', itemId: '00000000-0000-4000-8000-000000000000', category: 'Spam' }).expect(404);

    const evidence = await db.query(`SELECT * FROM report_evidence WHERE "reportId" = $1 ORDER BY "isContext" ASC, "contextDirection" DESC, "contextIndex" ASC`, [st.reportAId]);
    expect(evidence).toHaveLength(11);
    const primary = evidence.find((e: any) => !e.isContext);
    expect(primary).toMatchObject({
      itemType: 'message',
      originalItemId: st.targetMsgId,
      senderId: id.bob,
      receiverId: id.alice,
      textContent: 'You will regret this',
    });
    expect(primary.capturedAt).toBeTruthy();
    expect(primary.senderLabel).toBe('Trust Bob');
    expect(primary.receiverLabel).toBe('Trust Alice');
    const contexts = evidence.filter((e: any) => e.isContext);
    expect(contexts).toHaveLength(10);
    expect(contexts.filter((e: any) => e.contextDirection === 'before').map((e: any) => e.contextIndex).sort()).toEqual([1, 2, 3, 4, 5]);
    expect(contexts.filter((e: any) => e.contextDirection === 'after').map((e: any) => e.contextIndex).sort()).toEqual([1, 2, 3, 4, 5]);
    const texts = contexts.map((e: any) => e.textContent);
    expect(texts).toContain('Before message 3');
    expect(texts).not.toContain('Before message 2'); // only the nearest 5 before
    expect(texts).toContain('After message 5');
    expect(texts).not.toContain('After message 6'); // only the nearest 5 after
  });

  it('keeps the evidence intact after the original message is edited and deleted', async () => {
    await db.query(`UPDATE messages SET body = 'EDITED BY ACCUSED' WHERE id = $1`, [st.targetMsgId]);
    await db.query(`DELETE FROM messages WHERE id = $1`, [st.targetMsgId]);
    await db.query(`DELETE FROM messages WHERE id = $1`, [st.afterIds[0]]); // also delete a context message

    const primary = await db.query(`SELECT "textContent" FROM report_evidence WHERE "reportId" = $1 AND "isContext" = false`, [st.reportAId]);
    expect(primary[0].textContent).toBe('You will regret this');
    const context = await db.query(`SELECT "textContent" FROM report_evidence WHERE "reportId" = $1 AND "originalItemId" = $2`, [st.reportAId, st.afterIds[0]]);
    expect(context[0].textContent).toBe('After message 1');
  });

  it('protects the admin reports endpoints and lists/filters reports', async () => {
    const anon = request(app.getHttpServer());
    await anon.get('/admin/reports').expect(401);
    await anon.get(`/admin/reports/${st.reportAId}`).expect(401);
    await anon.patch(`/admin/reports/${st.reportAId}/action`).send({ action: 'dismiss', note: 'x' }).expect(401);
    await agent.alice.get('/admin/reports').expect(403);
    await agent.alice.get(`/admin/reports/${st.reportAId}`).expect(403);
    await agent.alice.patch(`/admin/reports/${st.reportAId}/action`).send({ action: 'dismiss', note: 'x' }).expect(403);

    const list = await agent.admin.get('/admin/reports').expect(200);
    const row = list.body.find((r: any) => r.id === st.reportAId);
    expect(row).toMatchObject({
      reporterUsername: 'Trust Alice',
      accusedUsername: 'Trust Bob',
      category: 'Harassment',
      itemType: 'message',
      status: 'pending',
      hasEvidence: true,
    });
    expect(row.reporter).toMatchObject({ id: id.alice, email: FAKE.alice.email, username: 'Trust Alice' });
    expect(row.accused).toMatchObject({ id: id.bob, email: FAKE.bob.email, username: 'Trust Bob' });
    expect(row.date).toBeTruthy();

    // Invalid filter values are rejected.
    await agent.admin.get('/admin/reports?status=bogus').expect(400);
    await agent.admin.get('/admin/reports?category=bogus').expect(400);
  });

  it('shows the full report with evidence, history, severity and audit-logs the view', async () => {
    const detail = await agent.admin.get(`/admin/reports/${st.reportAId}`).expect(200);
    expect(detail.body).toMatchObject({
      id: st.reportAId,
      status: 'reviewed', // opening the full report marks it reviewed
      category: 'Harassment',
      itemType: 'message',
      reason: '',
    });
    expect(detail.body.reporter).toMatchObject({ id: id.alice, email: FAKE.alice.email, username: 'Trust Alice', name: 'Trust Alice' });
    expect(detail.body.accused).toMatchObject({ id: id.bob, email: FAKE.bob.email, username: 'Trust Bob', name: 'Trust Bob' });

    const ev = detail.body.evidence;
    expect(ev.contextBeforeCount).toBe(5);
    expect(ev.contextAfterCount).toBe(5);
    expect(ev.items).toHaveLength(11);
    expect(ev.primary).toMatchObject({ itemType: 'message', textContent: 'You will regret this', isContext: false });
    expect(ev.items[5].id).toBe(ev.primary.id); // 5 before, primary, 5 after
    expect(ev.items.slice(0, 5).map((e: any) => e.textContent)).toEqual([
      'Before message 3', 'Before message 4', 'Before message 5', 'Before message 6', 'Before message 7',
    ]);
    expect(ev.items.slice(6).map((e: any) => e.textContent)).toEqual([
      'After message 1', 'After message 2', 'After message 3', 'After message 4', 'After message 5',
    ]);
    expect(ev.items[0]).toMatchObject({ isContext: true, contextDirection: 'before', contextIndex: 5 });

    // First-time harassment report with no history: Low severity.
    expect(detail.body.history).toMatchObject({
      previousReports: [],
      dismissedCount: 0,
      warningsReceived: 0,
      everSuspended: false,
      blockedByCount: 0,
      reporterBlockedAccused: false,
    });
    expect(detail.body.severity.level).toBe('Low');
    expect(detail.body.auditLog[0].action).toBe('view_evidence');

    const auditRows = await db.query(`SELECT * FROM admin_audit_logs WHERE "reportId" = $1 AND action = 'view_evidence'`, [st.reportAId]);
    expect(auditRows).toHaveLength(1);
    expect(auditRows[0].adminId).toBe(id.admin);
    expect(auditRows[0].createdAt).toBeTruthy();

    // Viewing again writes another audit row and does not change the status.
    const again = await agent.admin.get(`/admin/reports/${st.reportAId}`).expect(200);
    expect(again.body.status).toBe('reviewed');
    const auditRows2 = await db.query(`SELECT id FROM admin_audit_logs WHERE "reportId" = $1 AND action = 'view_evidence'`, [st.reportAId]);
    expect(auditRows2).toHaveLength(2);
  });

  it('validates admin actions, warns the accused, notifies both sides and logs the action', async () => {
    await agent.admin.patch(`/admin/reports/${st.reportAId}/action`).send({ action: 'warn' }).expect(400);
    await agent.admin.patch(`/admin/reports/${st.reportAId}/action`).send({ action: 'warn', note: '   ' }).expect(400);
    await agent.admin.patch(`/admin/reports/${st.reportAId}/action`).send({ action: 'nuke', note: 'x' }).expect(400);

    const warned = await agent.admin
      .patch(`/admin/reports/${st.reportAId}/action`)
      .send({ action: 'warn', note: 'Confirmed harassment in chat', message: 'Please stop sending abusive messages.' })
      .expect(200);
    expect(warned.body).toMatchObject({
      id: st.reportAId,
      action: 'warn',
      status: 'resolved',
      actionTaken: 'warned',
      adminNote: 'Confirmed harassment in chat',
      reporterNotified: true,
      accusedNotified: true,
    });
    expect(warned.body.warning).toMatchObject({ message: 'Please stop sending abusive messages.', category: 'Harassment' });
    expect(warned.body.resolvedAt).toBeTruthy();

    const warningRows = await db.query(`SELECT * FROM warnings WHERE "reportId" = $1`, [st.reportAId]);
    expect(warningRows).toHaveLength(1);
    expect(warningRows[0]).toMatchObject({ userId: id.bob, adminId: id.admin, message: 'Please stop sending abusive messages.' });

    const audit = await db.query(`SELECT * FROM admin_audit_logs WHERE "reportId" = $1 AND action = 'warn'`, [st.reportAId]);
    expect(audit).toHaveLength(1);
    expect(audit[0].adminId).toBe(id.admin);

    // Accused gets an in-app warning notification.
    const bobItems = await notificationsOf(agent.bob);
    expect(bobItems.some((n) => n.type === 'account_warning' && n.message.includes('Please stop sending abusive messages.'))).toBe(true);

    // Reporter gets "action taken" WITHOUT private moderation details.
    const aliceItems = await notificationsOf(agent.alice);
    const outcome = aliceItems.find((n) => n.type === 'report_outcome');
    expect(outcome?.message).toBe('Thanks for your report. After review, action was taken.');
    expect(outcome?.message).not.toContain('Confirmed harassment');

    // Review task is completed automatically.
    const tasks = await db.query(`SELECT status FROM admin_tasks WHERE "relatedReportId" = $1`, [st.reportAId]);
    expect(tasks.length).toBeGreaterThan(0);
    expect(tasks.every((t: any) => t.status === 'done')).toBe(true);

    // The same report cannot be acted on twice.
    await agent.admin.patch(`/admin/reports/${st.reportAId}/action`).send({ action: 'dismiss', note: 'again' }).expect(409);
  });

  it('reports a poke, requires a reason for Other, filters/sorts the table and dismisses with a reporter outcome', async () => {
    const pokeRes = await agent.bob
      .post('/pokes')
      .send({ friendId: id.alice, motive: 'Meet me alone after class', date: MON, startMin: h(13), endMin: h(14) })
      .expect(201);
    st.pokeId = pokeRes.body.id;

    // The sender cannot report their own poke.
    await agent.bob.post('/reports').send({ itemType: 'poke', itemId: st.pokeId, category: 'Spam' }).expect(400);

    await agent.alice.post('/reports').send({ itemType: 'poke', itemId: st.pokeId, category: 'Other' }).expect(400);
    const reportP = await agent.alice
      .post('/reports')
      .send({ itemType: 'poke', itemId: st.pokeId, category: 'Other', reason: 'Unwanted repeated pokes' })
      .expect(201);
    st.reportPId = reportP.body.id;
    expect(reportP.body).toMatchObject({ itemType: 'poke', itemId: st.pokeId, reportedUserId: id.bob, validatedStatus: 'pending' });

    // Table sorting and filters with two reports: A (resolved) and P (pending).
    const desc = (await agent.admin.get('/admin/reports?sort=desc').expect(200)).body;
    const asc = (await agent.admin.get('/admin/reports?sort=asc').expect(200)).body;
    const idsOf = (rows: any[]) => rows.map((r) => r.id);
    expect(idsOf(desc).indexOf(st.reportPId)).toBeGreaterThanOrEqual(0);
    expect(idsOf(desc).indexOf(st.reportAId)).toBeGreaterThanOrEqual(0);
    expect(idsOf(desc).indexOf(st.reportPId)).toBeLessThan(idsOf(desc).indexOf(st.reportAId));
    expect(idsOf(asc).indexOf(st.reportAId)).toBeLessThan(idsOf(asc).indexOf(st.reportPId));

    const pending = (await agent.admin.get('/admin/reports?status=pending').expect(200)).body;
    expect(idsOf(pending)).toContain(st.reportPId);
    expect(idsOf(pending)).not.toContain(st.reportAId);

    const resolved = (await agent.admin.get('/admin/reports?status=resolved').expect(200)).body;
    expect(idsOf(resolved)).toContain(st.reportAId);
    expect(idsOf(resolved)).not.toContain(st.reportPId);

    const byCategory = (await agent.admin.get('/admin/reports?category=Other').expect(200)).body;
    expect(idsOf(byCategory)).toContain(st.reportPId);

    const byType = (await agent.admin.get('/admin/reports?itemType=poke').expect(200)).body;
    expect(idsOf(byType)).toContain(st.reportPId);

    // Full report snapshot for the poke.
    const detail = await agent.admin.get(`/admin/reports/${st.reportPId}`).expect(200);
    expect(detail.body.reason).toBe('Unwanted repeated pokes');
    expect(detail.body.itemType).toBe('poke');
    expect(detail.body.evidence.items).toHaveLength(1);
    expect(detail.body.evidence.primary).toMatchObject({
      itemType: 'poke',
      originalItemId: st.pokeId,
      senderId: id.bob,
      receiverId: id.alice,
      textContent: 'Meet me alone after class',
      isContext: false,
    });
    expect(detail.body.evidence.primary.metadata).toMatchObject({ motive: 'Meet me alone after class', date: MON, startMin: h(13), endMin: h(14) });
    expect(detail.body.evidence.hasContext).toBe(false);

    // Dismiss: reporter gets "no action needed", accused gets nothing new.
    const bobBefore = (await db.query(`SELECT COUNT(*)::int AS n FROM notifications WHERE "userId" = $1`, [id.bob]))[0].n;
    const dismissed = await agent.admin
      .patch(`/admin/reports/${st.reportPId}/action`)
      .send({ action: 'dismiss', note: 'Poke was not a policy violation' })
      .expect(200);
    expect(dismissed.body).toMatchObject({ action: 'dismiss', status: 'dismissed', actionTaken: 'dismissed', reporterNotified: true, accusedNotified: false });

    const aliceItems = await notificationsOf(agent.alice);
    expect(aliceItems.some((n) => n.type === 'report_outcome' && n.message === 'Thanks for your report. After review, no action was needed.')).toBe(true);
    const bobAfter = (await db.query(`SELECT COUNT(*)::int AS n FROM notifications WHERE "userId" = $1`, [id.bob]))[0].n;
    expect(bobAfter).toBe(bobBefore);

    const audit = await db.query(`SELECT * FROM admin_audit_logs WHERE "reportId" = $1 AND action = 'dismiss'`, [st.reportPId]);
    expect(audit).toHaveLength(1);

    const dismissedList = (await agent.admin.get('/admin/reports?status=dismissed').expect(200)).body;
    expect(idsOf(dismissedList)).toContain(st.reportPId);
    expect(idsOf(dismissedList)).not.toContain(st.reportAId);
  });

  it('blocks a user manually and hides chat, pokes, routine/free time and friendship in both directions', async () => {
    // Alice blocks Bob from the report prompt.
    await agent.alice.post('/blocks').send({ userId: id.alice }).expect(400);
    await agent.alice.post('/blocks').send({ userId: '00000000-0000-4000-8000-000000000000' }).expect(404);
    const blocked = await agent.alice.post('/blocks').send({ userId: id.bob }).expect(201);
    expect(blocked.body).toMatchObject({ blocked: true });
    // Blocking twice is idempotent.
    await agent.alice.post('/blocks').send({ userId: id.bob }).expect(201);

    const list = await agent.alice.get('/blocks').expect(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0].user).toMatchObject({ id: id.bob, name: 'Trust Bob', email: FAKE.bob.email });
    expect(list.body[0].createdAt).toBeTruthy();
    expect((await agent.bob.get('/blocks').expect(200)).body).toEqual([]); // Bob did not block Alice

    // Friendship row is hidden, not deleted.
    const links = await db.query(
      `SELECT id FROM friendships WHERE ("requesterId" = $1 AND "addresseeId" = $2) OR ("requesterId" = $2 AND "addresseeId" = $1)`,
      [id.alice, id.bob],
    );
    expect(links).toHaveLength(1);

    // Friends list and search hide the pair in both directions; new requests are refused.
    expect((await agent.alice.get('/friends').expect(200)).body.friends.some((f: any) => f.user.id === id.bob)).toBe(false);
    expect((await agent.bob.get('/friends').expect(200)).body.friends.some((f: any) => f.user.id === id.alice)).toBe(false);
    expect((await agent.alice.get('/friends/search?q=Trust%20Bob').expect(200)).body.people.some((p: any) => p.id === id.bob)).toBe(false);
    expect((await agent.bob.get('/friends/search?q=Trust%20Alice').expect(200)).body.people.some((p: any) => p.id === id.alice)).toBe(false);
    await agent.alice.post('/friends/requests').send({ userId: id.bob }).expect(403);
    await agent.bob.post('/friends/requests').send({ userId: id.alice }).expect(403);

    // Chat: no new messages, no thread, no conversation, unread hidden.
    await agent.alice.post(`/chat/with/${id.bob}`).send({ body: 'hello?' }).expect(403);
    await agent.bob.post(`/chat/with/${id.alice}`).send({ body: 'hello?' }).expect(403);
    await agent.alice.get(`/chat/with/${id.bob}`).expect(403);
    await agent.bob.get(`/chat/with/${id.alice}`).expect(403);
    expect((await agent.alice.get('/chat/conversations').expect(200)).body.some((c: any) => c.friend.id === id.bob)).toBe(false);
    expect((await agent.bob.get('/chat/conversations').expect(200)).body.some((c: any) => c.friend.id === id.alice)).toBe(false);
    expect((await agent.bob.get('/chat/unread').expect(200)).body.unread).toBe(0);

    // Pokes: hidden from both overviews, cannot plan or answer, free time hidden.
    const allPokes = (o: any) => [...o.needsMyAnswer, ...o.waitingForThem, ...o.upcoming, ...o.history];
    expect(allPokes((await agent.alice.get('/pokes').expect(200)).body).some((p: any) => p.id === st.pokeId)).toBe(false);
    expect(allPokes((await agent.bob.get('/pokes').expect(200)).body).some((p: any) => p.id === st.pokeId)).toBe(false);
    await agent.alice.get(`/pokes/free-with/${id.bob}?date=${MON}`).expect(403);
    await agent.bob.get(`/pokes/free-with/${id.alice}?date=${MON}`).expect(403);
    await agent.bob.post('/pokes').send({ friendId: id.alice, motive: 'Lunch?', date: MON, startMin: h(13), endMin: h(14) }).expect(403);
    await agent.alice.post('/pokes').send({ friendId: id.bob, motive: 'Lunch?', date: MON, startMin: h(13), endMin: h(14) }).expect(403);
    await agent.alice.post(`/pokes/${st.pokeId}/accept`).expect(403);
    await agent.bob.post(`/pokes/${st.pokeId}/reject`).expect(403);

    // Routine / free time / availability hidden.
    const nowAlice = (await agent.alice.get('/availability/now').expect(200)).body;
    expect(nowAlice.totalFriends).toBe(1); // Carol stays visible; Bob is hidden
    expect([...nowAlice.free, ...nowAlice.later].some((p: any) => p.person.id === id.bob)).toBe(false);
    const nowBob = (await agent.bob.get('/availability/now').expect(200)).body;
    expect([...nowBob.free, ...nowBob.later].some((p: any) => p.person.id === id.alice)).toBe(false);
    await agent.alice.get(`/availability/together?friendIds=${id.bob}&date=${MON}`).expect(403);
  });

  it('unblocking restores normal visibility immediately (friendship included)', async () => {
    await agent.alice.delete(`/blocks/${id.bob}`).expect(200);
    expect((await agent.alice.get('/blocks').expect(200)).body).toEqual([]);

    expect((await agent.alice.get('/friends').expect(200)).body.friends.some((f: any) => f.user.id === id.bob)).toBe(true);
    expect((await agent.bob.get('/friends').expect(200)).body.friends.some((f: any) => f.user.id === id.alice)).toBe(true);

    // Chat works again.
    await agent.alice.post(`/chat/with/${id.bob}`).send({ body: 'Friends again' }).expect(201);
    await agent.alice.get(`/chat/with/${id.bob}`).expect(200);

    // Free time and availability are back.
    const nowAlice = (await agent.alice.get('/availability/now').expect(200)).body;
    expect([...nowAlice.free, ...nowAlice.later].some((p: any) => p.person.id === id.bob)).toBe(true);
    await agent.bob.get(`/pokes/free-with/${id.alice}?date=${MON}`).expect(200);

    // Block again so the report history can show "reporter blocked the accused".
    await agent.alice.post('/blocks').send({ userId: id.bob }).expect(201);
    expect((await agent.alice.get('/blocks').expect(200)).body).toHaveLength(1);
  });

  it('suspends the accused with duration and reason, notifies both sides, and shows the full history/severity', async () => {
    // Bob (still friends with Carol) sends Carol a message; Carol reports it. This report is
    // used for the suspension below.
    const msgRes = await agent.bob.post(`/chat/with/${id.carol}`).send({ body: 'Abusive message to Carol' }).expect(201);
    const reportC = await agent.carol
      .post('/reports')
      .send({ itemType: 'message', itemId: msgRes.body.id, category: 'Harassment' })
      .expect(201);
    st.reportCId = reportC.body.id;
    expect(reportC.body).toMatchObject({ itemType: 'message', reportedUserId: id.bob, validatedStatus: 'pending' });

    // Alice also reports a second message from Bob; this one stays pending so its full report
    // can show the accused history after the suspension.
    const secondMsgId = await insertMessage(id.bob, id.alice, 'Another message from Bob', new Date(new Date(NOW).getTime() + 30 * 60_000));
    const reportA2 = await agent.alice
      .post('/reports')
      .send({ itemType: 'message', itemId: secondMsgId, category: 'Hate speech' })
      .expect(201);
    st.reportA2Id = reportA2.body.id;

    await agent.admin.patch(`/admin/reports/${st.reportCId}/action`).send({ action: 'suspend', note: 'Suspending the account' }).expect(400);
    await agent.admin.patch(`/admin/reports/${st.reportCId}/action`).send({ action: 'suspend', note: 'x', durationDays: 0 }).expect(400);
    await agent.admin.patch(`/admin/reports/${st.reportCId}/action`).send({ action: 'suspend', note: 'x', durationDays: 999 }).expect(400);

    const before = Date.now();
    const suspended = await agent.admin
      .patch(`/admin/reports/${st.reportCId}/action`)
      .send({ action: 'suspend', note: 'Suspending for repeated abuse', durationDays: 3, reason: 'Harassment and spam' })
      .expect(200);
    expect(suspended.body).toMatchObject({
      action: 'suspend',
      status: 'resolved',
      actionTaken: 'suspended',
      legacyStatus: 'blocked',
      reporterNotified: true,
      accusedNotified: true,
    });
    expect(suspended.body.suspension).toMatchObject({ durationDays: 3, reason: 'Harassment and spam' });

    const [bobRow] = await db.query(`SELECT status, "suspendedAt", "suspendedUntil", "suspensionReason" FROM users WHERE id = $1`, [id.bob]);
    expect(bobRow.status).toBe('blocked');
    expect(bobRow.suspensionReason).toBe('Harassment and spam');
    expect(new Date(bobRow.suspendedAt).getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect(new Date(bobRow.suspendedUntil).getTime() - new Date(bobRow.suspendedAt).getTime()).toBe(3 * DAY);

    const suspNotif = await db.query(`SELECT type, message FROM notifications WHERE "userId" = $1 AND type = 'account_suspended'`, [id.bob]);
    expect(suspNotif).toHaveLength(1);
    expect(suspNotif[0].message).toContain('3 days');
    expect(suspNotif[0].message).toContain('Harassment and spam');

    const carolItems = await notificationsOf(agent.carol);
    expect(carolItems.some((n) => n.type === 'report_outcome' && n.message.includes('action was taken'))).toBe(true);

    // Suspended user cannot log in or keep using the app.
    await request(app.getHttpServer()).post('/auth/google').send({ credential: 'bob' }).expect(403);
    await agent.bob.get('/notifications').expect(403);

    // The blocked report is linked to the block-review appeal flow.
    const appeal = await request(app.getHttpServer()).post('/block-reviews').send({ email: FAKE.bob.email }).expect(201);
    st.appealId = appeal.body.id;
    const appealDetail = await agent.admin.get(`/admin/block-reviews/${appeal.body.id}`).expect(200);
    expect(appealDetail.body.report?.id).toBe(st.reportCId);

    // Audit log captured the suspend action.
    const audit = await db.query(`SELECT * FROM admin_audit_logs WHERE "reportId" = $1 AND action = 'suspend'`, [st.reportCId]);
    expect(audit).toHaveLength(1);

    // Full report for Alice's still-pending report shows the complete accused history.
    const detail = await agent.admin.get(`/admin/reports/${st.reportA2Id}`).expect(200);
    expect(detail.body.status).toBe('reviewed');
    const hist = detail.body.history;
    expect(hist.dismissedCount).toBe(1); // report P was dismissed
    expect(hist.previousReports).toHaveLength(2); // report A (warned) + report C (suspended)
    expect(hist.previousReports.some((r: any) => r.id === st.reportAId && r.category === 'Harassment' && r.status === 'resolved')).toBe(true);
    expect(hist.previousReports.some((r: any) => r.id === st.reportCId && r.status === 'resolved' && r.actionTaken === 'suspended')).toBe(true);
    expect(hist.previousReports.some((r: any) => r.id === st.reportPId)).toBe(false); // dismissed reports are not "valid"
    expect(hist.previousValidCount).toBe(2);
    expect(hist.warningsReceived).toBe(1);
    expect(hist.warnings).toHaveLength(1);
    expect(hist.everSuspended).toBe(true);
    expect(hist.suspendedAt).toBeTruthy();
    expect(hist.suspendedUntil).toBeTruthy();
    expect(hist.currentlySuspended).toBe(true);
    expect(hist.blockedByCount).toBeGreaterThanOrEqual(1);
    expect(hist.reporterBlockedAccused).toBe(true);
    expect(detail.body.severity.level).toBe('High');
    expect(detail.body.severity.reasons.join(' ')).toContain('suspended');

    // Mark resolved closes the report and notifies the reporter.
    const resolved = await agent.admin
      .patch(`/admin/reports/${st.reportA2Id}/action`)
      .send({ action: 'mark_resolved', note: 'Handled through the related report' })
      .expect(200);
    expect(resolved.body).toMatchObject({ action: 'mark_resolved', status: 'resolved', actionTaken: 'resolved', reporterNotified: true, accusedNotified: false });
    const audit2 = await db.query(`SELECT * FROM admin_audit_logs WHERE "reportId" = $1 AND action = 'mark_resolved'`, [st.reportA2Id]);
    expect(audit2).toHaveLength(1);

    // Admin unblock clears the suspension end time; the user can log in again.
    await agent.admin.patch(`/admin/users/${id.bob}/unblock`).expect(200);
    const [bobAfter] = await db.query(`SELECT status, "suspendedAt", "suspendedUntil" FROM users WHERE id = $1`, [id.bob]);
    expect(bobAfter.status).toBe('active');
    expect(bobAfter.suspendedUntil).toBeNull();
    expect(bobAfter.suspendedAt).toBeTruthy(); // history keeps "ever suspended"
    await request(app.getHttpServer()).post('/auth/google').send({ credential: 'bob' }).expect(200);
  });

  it('rate-limits reports per reporter after 5 reports in the window', async () => {
    const base = new Date(NOW).getTime();
    const msgIds: string[] = [];
    for (let i = 1; i <= 6; i++) {
      msgIds.push(await insertMessage(id.bob, id.rate, `Rate-limit message ${i}`, new Date(base + i * 60_000)));
    }
    for (let i = 0; i < 5; i++) {
      const res = await agent.rate.post('/reports').send({ itemType: 'message', itemId: msgIds[i], category: 'Spam' }).expect(201);
      if (i === 0) st.rateReportId = res.body.id;
    }
    await agent.rate.post('/reports').send({ itemType: 'message', itemId: msgIds[5], category: 'Spam' }).expect(429);
    // Another reporter is not affected by this user's limit.
    await agent.carol.post('/reports').send({ itemType: 'message', itemId: msgIds[5], category: 'Spam' }).expect(403); // Carol is not in this chat
  });

  it('deletes evidence 90 days after resolution but keeps pending evidence, reports and warnings', async () => {
    const countEvidence = async (reportId: string) =>
      (await db.query(`SELECT COUNT(*)::int AS n FROM report_evidence WHERE "reportId" = $1`, [reportId]))[0].n as number;
    const now = Date.now();

    expect(await countEvidence(st.reportAId)).toBe(11);
    const pendingEvidenceBefore = await countEvidence(st.rateReportId);
    expect(pendingEvidenceBefore).toBeGreaterThan(0);
    const resolvedIds = [st.reportAId, st.reportPId, st.reportCId, st.reportA2Id];
    const evidenceBefore: Record<string, number> = {};
    for (const rid of resolvedIds) {
      evidenceBefore[rid] = await countEvidence(rid);
      expect(evidenceBefore[rid]).toBeGreaterThan(0);
    }
    const expectedDeleted = Object.values(evidenceBefore).reduce((a, b) => a + b, 0);

    // One day short of 90 days: nothing resolved yet is deleted.
    const early = await cleanupScheduler.runCleanup(new Date(now + 89 * DAY));
    expect(early.reportsCleaned).toBe(0);
    expect(early.evidenceDeleted).toBe(0);
    expect(await countEvidence(st.reportAId)).toBe(11);

    // Past 90 days: evidence of the 4 resolved/dismissed reports (A, P, C, A2) is removed
    // (shared dev DBs may also contain other resolved reports eligible for cleanup).
    const result = await cleanupScheduler.runCleanup(new Date(now + 91 * DAY));
    expect(result.reportsCleaned).toBeGreaterThanOrEqual(4);
    expect(result.evidenceDeleted).toBeGreaterThanOrEqual(expectedDeleted);
    expect(result.filesDeleted).toBe(0);

    expect(await countEvidence(st.reportAId)).toBe(0);
    expect(await countEvidence(st.reportPId)).toBe(0);
    expect(await countEvidence(st.reportCId)).toBe(0);
    expect(await countEvidence(st.reportA2Id)).toBe(0);

    // Report rows, warnings, audit log and pending-report evidence remain.
    const reportRows = await db.query(`SELECT id, "validatedStatus" FROM reports WHERE id = ANY($1::uuid[])`, [[st.reportAId, st.reportPId, st.reportCId, st.reportA2Id]]);
    expect(reportRows).toHaveLength(4);
    expect(reportRows.find((r: any) => r.id === st.reportAId).validatedStatus).toBe('resolved');
    expect((await db.query(`SELECT id FROM warnings WHERE "reportId" = $1`, [st.reportAId]))).toHaveLength(1);
    expect((await db.query(`SELECT id FROM admin_audit_logs WHERE "reportId" = $1`, [st.reportAId])).length).toBeGreaterThanOrEqual(3);
    expect(await countEvidence(st.rateReportId)).toBe(pendingEvidenceBefore);

    // Opening the resolved report afterwards shows the evidence is gone while the report stays.
    const afterCleanup = await agent.admin.get(`/admin/reports/${st.reportAId}`).expect(200);
    expect(afterCleanup.body.evidence.items).toHaveLength(0);
    expect(afterCleanup.body.status).toBe('resolved');
  });
});
