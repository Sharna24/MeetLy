import { INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { AdminTasksScheduler } from '../../controllers/services/admin-tasks.scheduler';
import { GoogleProfile, GoogleVerifier } from '../../controllers/services/google-verifier.service';

const FAKE: Record<string, GoogleProfile> = {
  admin: { sub: 'br-admin', email: 'e2e-block-admin@g.bracu.ac.bd', emailVerified: true, name: 'Zzblock Admin' },
  reporter: { sub: 'br-reporter', email: 'e2e-block-reporter@g.bracu.ac.bd', emailVerified: true, name: 'Zzblock Reporter' },
  target: { sub: 'br-target', email: 'e2e-block-target@g.bracu.ac.bd', emailVerified: true, name: 'Zzblock Target' },
  direct: { sub: 'br-direct', email: 'e2e-block-direct@g.bracu.ac.bd', emailVerified: true, name: 'Zzblock Direct' },
};

const fakeVerifier = {
  async verify(token: string) {
    if (!FAKE[token]) throw new UnauthorizedException('Invalid Google token');
    return FAKE[token];
  },
};

const HOUR = 60 * 60 * 1000;
const UUID_ZERO = '00000000-0000-4000-8000-000000000000';

describe('Block Review API', () => {
  let app: INestApplication;
  let db: DataSource;
  let scheduler: AdminTasksScheduler;
  const agent: Record<string, ReturnType<typeof request.agent>> = {};
  const id: Record<string, string> = {};
  const state: {
    reportId?: string;
    requestId?: string;
    taskId?: string;
    newRequestId?: string;
    newTaskId?: string;
    directRequestId?: string;
  } = {};

  const cleanUp = async () => {
    await db.query('DELETE FROM admin_tasks');
    await db.query('DELETE FROM block_review_requests');
    await db.query(
      `DELETE FROM reports WHERE "reporterId" IN (SELECT id::text FROM users WHERE email LIKE 'e2e-block-%')
         OR "reportedUserId" IN (SELECT id::text FROM users WHERE email LIKE 'e2e-block-%')`,
    );
    await db.query(`DELETE FROM users WHERE email LIKE 'e2e-block-%'`);
  };

  const adminNotifications = async () =>
    (await agent.admin.get('/admin/notifications').expect(200)).body as {
      unread: number;
      items: { id: string; type: string; message: string; link: string; read: boolean }[];
    };

  const clearReadNotifications = async () => {
    await agent.admin.post('/admin/notifications/read-all').expect(200);
    await agent.admin.delete('/admin/notifications/read').expect(200);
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
    scheduler = app.get(AdminTasksScheduler);
    await cleanUp();

    for (const k of ['admin', 'reporter', 'target', 'direct']) {
      agent[k] = request.agent(app.getHttpServer());
      const res = await agent[k].post('/auth/google').send({ credential: k }).expect(200);
      id[k] = res.body.id;
    }

    await db.query(`UPDATE users SET role = 'admin' WHERE id = $1`, [id.admin]);
    await agent.admin.post('/auth/google').send({ credential: 'admin' }).expect(200);

    // Reporter reports the target, and the admin suspends (blocks) the target from the report,
    // giving a separate suspension reason and admin note.
    const report = await agent.reporter
      .post('/reports')
      .send({ reportedUserId: id.target, category: 'Harassment', note: 'Threatening messages after a poke.' })
      .expect(201);
    state.reportId = report.body.id;
    await agent.admin
      .patch(`/admin/reports/${state.reportId}/action`)
      .send({
        action: 'suspend',
        durationDays: 7,
        note: 'Confirmed harassment.',
        reason: 'Sent threatening messages after a poke.',
      })
      .expect(200);

    // A second user is blocked directly (without a report), with a reason note.
    await agent.admin
      .patch(`/admin/users/${id.direct}/block`)
      .send({ reason: 'Repeated spam in pokes.' })
      .expect(200);
  });

  afterAll(async () => {
    await cleanUp();
    await app.close();
  });

  it('protects the admin routes and validates the public appeal form', async () => {
    const s = request(app.getHttpServer());
    await s.get('/admin/block-reviews').expect(401);
    await s.get(`/admin/block-reviews/${UUID_ZERO}`).expect(401);
    await s.patch(`/admin/block-reviews/${UUID_ZERO}/unblock`).expect(401);
    await s.patch(`/admin/block-reviews/${UUID_ZERO}/reject`).expect(401);

    await agent.reporter.get('/admin/block-reviews').expect(403);
    await agent.target.patch(`/admin/block-reviews/${UUID_ZERO}/unblock`).expect(403);
    await agent.target.patch(`/admin/block-reviews/${UUID_ZERO}/reject`).expect(403);

    // The appeal endpoint is public, but only accepts a valid email of a currently blocked account.
    await s.post('/block-reviews').send({}).expect(400);
    await s.post('/block-reviews').send({ email: 'not-an-email' }).expect(400);
    await s.post('/block-reviews').send({ email: FAKE.reporter.email }).expect(400);
    await s.post('/block-reviews').send({ email: 'nobody-here@g.bracu.ac.bd' }).expect(400);
  });

  it('tells a blocked user on login that they are blocked and can ask for a review', async () => {
    const fresh = request(app.getHttpServer());
    const res = await fresh.post('/auth/google').send({ credential: 'target' }).expect(403);
    expect(res.body).toMatchObject({
      blocked: true,
      reviewStatus: 'none',
    });
    expect(String(res.body.message)).toContain('blocked');

    const directRes = await request(app.getHttpServer())
      .post('/auth/google')
      .send({ credential: 'direct' })
      .expect(403);
    expect(directRes.body).toMatchObject({ blocked: true, reviewStatus: 'none' });
  });

  it('accepts an appeal and shows it to admins with the report that caused the block', async () => {
    // Email is trimmed and lower-cased before matching.
    const submitted = await request(app.getHttpServer())
      .post('/block-reviews')
      .send({ email: '  E2E-BLOCK-TARGET@g.bracu.ac.bd ' })
      .expect(201);
    expect(submitted.body.status).toBe('pending');
    state.requestId = submitted.body.id;

    // Only one pending appeal per user.
    await request(app.getHttpServer())
      .post('/block-reviews')
      .send({ email: FAKE.target.email })
      .expect(409);

    // Admin list shows the user and the linked report (with reporter details).
    const list = await agent.admin.get('/admin/block-reviews').expect(200);
    const row = list.body.find((r: any) => r.id === state.requestId);
    expect(row).toMatchObject({
      status: 'pending',
      email: FAKE.target.email,
      reviewedAt: null,
      reviewedBy: null,
    });
    expect(row.user).toMatchObject({
      id: id.target,
      status: 'blocked',
      name: 'Zzblock Target',
      suspensionReason: 'Sent threatening messages after a poke.',
    });
    expect(row.user.suspendedAt).toBeTruthy();
    expect(row.user.suspendedUntil).toBeTruthy();
    expect(row.report).toMatchObject({
      id: state.reportId,
      category: 'Harassment',
      note: 'Threatening messages after a poke.',
      status: 'blocked',
      adminNote: 'Confirmed harassment.',
      actionTaken: 'suspended',
      handledBy: { id: id.admin },
    });
    expect(row.report.handledAt).toBeTruthy();
    expect(row.report.reporter).toMatchObject({
      id: id.reporter,
      email: FAKE.reporter.email,
    });

    // Filtering by status works.
    const pending = await agent.admin.get('/admin/block-reviews?status=pending').expect(200);
    expect(pending.body.map((r: any) => r.id)).toContain(state.requestId);
    const rejected = await agent.admin.get('/admin/block-reviews?status=rejected').expect(200);
    expect(rejected.body.map((r: any) => r.id)).not.toContain(state.requestId);

    const single = await agent.admin.get(`/admin/block-reviews/${state.requestId}`).expect(200);
    expect(single.body.report.category).toBe('Harassment');
    await agent.admin.get(`/admin/block-reviews/${UUID_ZERO}`).expect(404);

    // A task + notification were created for every admin.
    const tasks = await agent.admin.get('/admin/tasks?type=block_review&status=pending').expect(200);
    const task = tasks.body.find((t: any) => t.relatedUserId === id.target);
    expect(task).toBeDefined();
    expect(task).toMatchObject({
      type: 'block_review',
      status: 'pending',
      priority: 'high',
      relatedUserId: id.target,
      assignedToId: null,
    });
    expect(task.title).toContain('Zzblock Target');
    const due = new Date(task.dueDate).getTime();
    expect(due).toBeGreaterThan(Date.now() + 23 * HOUR);
    expect(due).toBeLessThan(Date.now() + 25 * HOUR);
    state.taskId = task.id;

    const alerts = await adminNotifications();
    const alert = alerts.items.find(
      (n) => n.type === 'task_assigned' && n.message.includes('Review block appeal: Zzblock Target'),
    );
    expect(alert).toBeDefined();
    expect(alert?.link).toBe('/admin/block-reviews');
    expect(alert?.read).toBe(false);

    // Trying to sign in while the appeal is pending reports "pending".
    const login = await request(app.getHttpServer())
      .post('/auth/google')
      .send({ credential: 'target' })
      .expect(403);
    expect(login.body).toMatchObject({ blocked: true, reviewStatus: 'pending' });
  });

  it('keeps reminding admins about the pending appeal like any other task', async () => {
    const now = new Date();
    await agent.admin
      .patch(`/admin/tasks/${state.taskId}`)
      .send({ dueDate: new Date(now.getTime() - HOUR).toISOString() })
      .expect(200);

    await clearReadNotifications();
    expect((await adminNotifications()).items).toHaveLength(0);

    // The task cannot be checked off manually while the appeal is still pending.
    await agent.admin.patch(`/admin/tasks/${state.taskId}/done`).expect(400);
    await agent.admin.patch(`/admin/tasks/${state.taskId}`).send({ status: 'done' }).expect(400);
    expect((await agent.admin.get(`/admin/tasks/${state.taskId}`).expect(200)).body.status).toBe('pending');

    const first = await scheduler.runChecks(now);
    expect(first.overdue).toBe(1);

    const afterFirst = (await adminNotifications()).items;
    const overdueAlerts = afterFirst.filter(
      (n) => n.message === 'Task overdue: Review block appeal: Zzblock Target',
    );
    expect(overdueAlerts).toHaveLength(1);
    expect(overdueAlerts[0]).toMatchObject({ type: 'task_overdue', link: '/admin/block-reviews', read: false });

    // No duplicate on the next pass.
    expect((await scheduler.runChecks(now)).overdue).toBe(0);
    expect(
      (await adminNotifications()).items.filter(
        (n) => n.message === 'Task overdue: Review block appeal: Zzblock Target',
      ),
    ).toHaveLength(1);

    // Still open 24 hours later: one repeat reminder, then silence until the next day.
    const nextDay = new Date(now.getTime() + 25 * HOUR);
    expect((await scheduler.runChecks(nextDay)).overdue).toBe(1);
    expect(
      (await adminNotifications()).items.filter(
        (n) => n.message === 'Task overdue: Review block appeal: Zzblock Target',
      ),
    ).toHaveLength(2);
    expect((await scheduler.runChecks(nextDay)).overdue).toBe(0);
  });

  it('rejects an appeal, tells the user on login, and stops the reminders', async () => {
    const rejected = await agent.admin
      .patch(`/admin/block-reviews/${state.requestId}/reject`)
      .expect(200);
    expect(rejected.body.status).toBe('rejected');
    expect(rejected.body.reviewedAt).toBeTruthy();
    expect(rejected.body.reviewedBy).toMatchObject({ id: id.admin });

    // Already-processed requests cannot be processed again.
    await agent.admin.patch(`/admin/block-reviews/${state.requestId}/reject`).expect(409);
    await agent.admin.patch(`/admin/block-reviews/${state.requestId}/unblock`).expect(409);

    // The linked task is done, so the scheduler will not remind about it again.
    const task = await agent.admin.get(`/admin/tasks/${state.taskId}`).expect(200);
    expect(task.body.status).toBe('done');
    expect(task.body.completedAt).toBeTruthy();

    const afterResolve = new Date(Date.now() + 100 * HOUR);
    await scheduler.runChecks(afterResolve);
    expect(
      (await adminNotifications()).items.filter(
        (n) => n.message === 'Task overdue: Review block appeal: Zzblock Target',
      ),
    ).toHaveLength(2);

    // The user stays blocked and sees the rejection popup data on the next login attempt.
    const res = await request(app.getHttpServer())
      .post('/auth/google')
      .send({ credential: 'target' })
      .expect(403);
    expect(res.body).toMatchObject({ blocked: true, reviewStatus: 'rejected' });

    // A rejected user may submit a fresh appeal, which creates a fresh task.
    const again = await request(app.getHttpServer())
      .post('/block-reviews')
      .send({ email: FAKE.target.email })
      .expect(201);
    state.newRequestId = again.body.id;
    expect(state.newRequestId).not.toBe(state.requestId);

    const pendingTasks = await agent.admin.get('/admin/tasks?type=block_review&status=pending').expect(200);
    const newTask = pendingTasks.body.find((t: any) => t.relatedUserId === id.target);
    expect(newTask).toBeDefined();
    expect(newTask.id).not.toBe(state.taskId);
    state.newTaskId = newTask.id;
  });

  it('unblocks the user when the admin approves the appeal, so they can sign in again', async () => {
    const approved = await agent.admin
      .patch(`/admin/block-reviews/${state.newRequestId}/unblock`)
      .expect(200);
    expect(approved.body.status).toBe('approved');
    expect(approved.body.reviewedBy).toMatchObject({ id: id.admin });
    expect(approved.body.user).toMatchObject({ id: id.target, status: 'active' });

    const newTask = await agent.admin.get(`/admin/tasks/${state.newTaskId}`).expect(200);
    expect(newTask.body.status).toBe('done');

    // The user can log in again.
    const login = await request(app.getHttpServer())
      .post('/auth/google')
      .send({ credential: 'target' })
      .expect(200);
    expect(login.body.id).toBe(id.target);
    expect(login.body.status).toBe('active');

    // Already-processed request cannot be rejected afterwards.
    await agent.admin.patch(`/admin/block-reviews/${state.newRequestId}/reject`).expect(409);
  });

  it('handles an appeal for a directly blocked user with no report', async () => {
    const submitted = await request(app.getHttpServer())
      .post('/block-reviews')
      .send({ email: FAKE.direct.email })
      .expect(201);
    state.directRequestId = submitted.body.id;

    const list = await agent.admin.get('/admin/block-reviews?status=pending').expect(200);
    const row = list.body.find((r: any) => r.id === state.directRequestId);
    expect(row).toBeDefined();
    expect(row.report).toBeNull();
    expect(row.user).toMatchObject({
      id: id.direct,
      status: 'blocked',
      suspensionReason: 'Repeated spam in pokes.',
    });
    expect(row.user.suspendedAt).toBeTruthy();
    expect(row.user.suspendedUntil).toBeNull();

    // The review task also carries the reason note for admins working from the Tasks board.
    const tasks = await agent.admin.get('/admin/tasks?type=block_review&status=pending').expect(200);
    const task = tasks.body.find((t: any) => t.relatedUserId === id.direct);
    expect(task).toBeDefined();
    expect(task.description).toContain('Repeated spam in pokes.');

    // Unblocking from the All Users page also approves the pending appeal and closes the task.
    await agent.admin.patch(`/admin/users/${id.direct}/unblock`).expect(200);
    const settled = await agent.admin.get(`/admin/block-reviews/${state.directRequestId}`).expect(200);
    expect(settled.body.status).toBe('approved');
    expect(settled.body.reviewedBy).toMatchObject({ id: id.admin });

    const doneTask = await agent.admin.get(`/admin/tasks/${task.id}`).expect(200);
    expect(doneTask.body.status).toBe('done');

    const login = await request(app.getHttpServer())
      .post('/auth/google')
      .send({ credential: 'direct' })
      .expect(200);
    expect(login.body.id).toBe(id.direct);

    // Blocking the same account again without a reason must not show the old reason.
    await agent.admin.patch(`/admin/users/${id.direct}/block`).send({}).expect(200);
    const [reblocked] = await db.query(`SELECT "suspensionReason" FROM users WHERE id = $1`, [id.direct]);
    expect(reblocked.suspensionReason).toBe('Blocked by admin');
  });
});
