import { INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { AdminTasksScheduler } from '../../controllers/services/admin-tasks.scheduler';
import { GoogleProfile, GoogleVerifier } from '../../controllers/services/google-verifier.service';

const FAKE: Record<string, GoogleProfile> = {
  admin: { sub: 't-admin', email: 'e2e-task-admin@g.bracu.ac.bd', emailVerified: true, name: 'Zztask Admin' },
  admin2: { sub: 't-admin2', email: 'e2e-task-admin2@g.bracu.ac.bd', emailVerified: true, name: 'Zztask Admin Two' },
  first: { sub: 't-first', email: 'e2e-task-first@g.bracu.ac.bd', emailVerified: true, name: 'Zztask First' },
  second: { sub: 't-second', email: 'e2e-task-second@g.bracu.ac.bd', emailVerified: true, name: 'Zztask Second' },
  faculty: { sub: 't-faculty', email: 'e2e-task-faculty@bracu.ac.bd', emailVerified: true, name: 'Zztask Faculty' },
};

const fakeVerifier = {
  async verify(token: string) {
    if (!FAKE[token]) throw new UnauthorizedException('Invalid Google token');
    return FAKE[token];
  },
};

const HOUR = 60 * 60 * 1000;
const UUID_ZERO = '00000000-0000-4000-8000-000000000000';

describe('Admin Task Scheduler API', () => {
  let app: INestApplication;
  let db: DataSource;
  let scheduler: AdminTasksScheduler;
  const agent: Record<string, ReturnType<typeof request.agent>> = {};
  const id: Record<string, string> = {};

  const cleanUp = async () => {
    await db.query('DELETE FROM admin_tasks');
    // reports store user ids as text, so cast the uuid column when comparing.
    await db.query(
      `DELETE FROM reports WHERE "reporterId" IN (SELECT id::text FROM users WHERE email LIKE 'e2e-task-%')
         OR "reportedUserId" IN (SELECT id::text FROM users WHERE email LIKE 'e2e-task-%')`,
    );
    await db.query(`DELETE FROM users WHERE email LIKE 'e2e-task-%'`);
  };

  const notifications = async (who: string) =>
    (await agent[who].get('/admin/notifications').expect(200)).body as {
      unread: number;
      items: { id: string; type: string; message: string; link: string; read: boolean }[];
    };

  const clearReadNotifications = async (who: string) => {
    await agent[who].post('/admin/notifications/read-all').expect(200);
    await agent[who].delete('/admin/notifications/read').expect(200);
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

    // Create the two future admins and the students first.
    for (const k of ['admin', 'admin2', 'first', 'second']) {
      agent[k] = request.agent(app.getHttpServer());
      const res = await agent[k].post('/auth/google').send({ credential: k }).expect(200);
      id[k] = res.body.id;
    }

    // Promote two accounts to admin, then log in again so their tokens carry the admin role.
    await db.query(`UPDATE users SET role = 'admin' WHERE id IN ($1, $2)`, [id.admin, id.admin2]);
    await agent.admin.post('/auth/google').send({ credential: 'admin' }).expect(200);
    await agent.admin2.post('/auth/google').send({ credential: 'admin2' }).expect(200);

    // The faculty account signs in while admins already exist, so they get the new-task alert.
    agent.faculty = request.agent(app.getHttpServer());
    const facultyRes = await agent.faculty.post('/auth/google').send({ credential: 'faculty' }).expect(200);
    id.faculty = facultyRes.body.id;
  });

  afterAll(async () => {
    await cleanUp();
    await app.close();
  });

  it('needs a login and admin rights for every task route', async () => {
    const s = request(app.getHttpServer());
    await s.get('/admin/tasks').expect(401);
    await s.get('/admin/tasks/admins').expect(401);
    await s.post('/admin/tasks').send({ title: 'x', dueDate: new Date().toISOString() }).expect(401);
    await s.patch(`/admin/tasks/${UUID_ZERO}`).send({ title: 'x' }).expect(401);
    await s.patch(`/admin/tasks/${UUID_ZERO}/done`).expect(401);
    await s.delete(`/admin/tasks/${UUID_ZERO}`).expect(401);

    await agent.first.get('/admin/tasks').expect(403);
    await agent.first.get('/admin/tasks/admins').expect(403);
    await agent.first.post('/admin/tasks').send({ title: 'x', dueDate: new Date().toISOString() }).expect(403);
    await agent.first.patch(`/admin/tasks/${UUID_ZERO}`).send({ title: 'x' }).expect(403);
    await agent.first.patch(`/admin/tasks/${UUID_ZERO}/done`).expect(403);
    await agent.first.delete(`/admin/tasks/${UUID_ZERO}`).expect(403);
  });

  it('auto-creates one faculty verification task and completes it when the faculty is verified', async () => {
    const list = await agent.admin.get('/admin/tasks?type=faculty_verification').expect(200);
    expect(list.body).toHaveLength(1);
    const task = list.body[0];
    expect(task).toMatchObject({
      type: 'faculty_verification',
      status: 'pending',
      priority: 'medium',
      relatedUserId: id.faculty,
      assignedToId: null,
    });
    expect(task.title).toContain('Zztask Faculty');
    expect(task.relatedUser).toMatchObject({ id: id.faculty, email: 'e2e-task-faculty@bracu.ac.bd' });
    const due = new Date(task.dueDate).getTime();
    expect(due).toBeGreaterThan(Date.now() + 23 * HOUR);
    expect(due).toBeLessThan(Date.now() + 25 * HOUR);

    // The new-task alert reached the admin and links straight to the task.
    const alerts = await notifications('admin');
    const alert = alerts.items.find((n) => n.type === 'task_assigned' && n.message.includes('Zztask Faculty'));
    expect(alert).toBeDefined();
    expect(alert?.link).toBe(`/admin/tasks?task=${task.id}`);
    expect(alert?.read).toBe(false);

    // Logging in again does not create a second task for the same faculty account.
    await agent.faculty.post('/auth/google').send({ credential: 'faculty' }).expect(200);
    const afterLogin = await agent.admin.get('/admin/tasks?type=faculty_verification').expect(200);
    expect(afterLogin.body).toHaveLength(1);

    // Verifying the account completes the task automatically.
    await agent.admin.patch(`/admin/users/${id.faculty}/verify`).expect(200);
    const done = await agent.admin.get(`/admin/tasks/${task.id}`).expect(200);
    expect(done.body.status).toBe('done');
    expect(done.body.completedAt).toBeTruthy();
    expect(done.body.isOverdue).toBe(false);

    // No new task after the account is verified.
    await agent.faculty.post('/auth/google').send({ credential: 'faculty' }).expect(200);
    const afterVerify = await agent.admin.get('/admin/tasks?type=faculty_verification').expect(200);
    expect(afterVerify.body).toHaveLength(1);
  });

  it('auto-creates a 24-hour review task when a report is submitted (high priority for serious categories)', async () => {
    const created = await agent.first
      .post('/reports')
      .send({ reportedUserId: id.second, category: 'Harassment', note: 'Sent abusive messages repeatedly.' })
      .expect(201);

    const serious = await agent.admin.get('/admin/tasks?type=report_review&priority=high').expect(200);
    const task = serious.body.find((t: any) => t.relatedReportId === created.body.id);
    expect(task).toMatchObject({
      status: 'pending',
      priority: 'high',
      type: 'report_review',
      relatedReportId: created.body.id,
      relatedUserId: id.second,
    });
    expect(task.title).toContain('Harassment');
    expect(task.relatedReport).toMatchObject({ category: 'Harassment', status: 'open' });
    expect(task.relatedUser).toMatchObject({ id: id.second });
    const due = new Date(task.dueDate).getTime();
    expect(due).toBeGreaterThan(Date.now() + 23 * HOUR);
    expect(due).toBeLessThan(Date.now() + 25 * HOUR);

    const alerts = await notifications('admin');
    expect(
      alerts.items.some((n) => n.type === 'task_assigned' && n.link === `/admin/tasks?task=${task.id}`),
    ).toBe(true);

    // A report-specific alert opens the full report popup directly, and every admin gets it.
    for (const who of ['admin', 'admin2']) {
      const inbox = (await notifications(who)).items;
      const received = inbox.find((n) => n.type === 'report_received' && n.link === `/admin/reports?report=${created.body.id}`);
      expect(received).toBeDefined();
      expect(received?.message).toContain('New report received: Harassment');
      expect(received?.message).toContain('Zztask First reported Zztask Second');
      expect(received?.read).toBe(false);
    }

    // Resolving the report marks its review task done.
    await agent.admin.patch(`/admin/reports/${created.body.id}`).send({ status: 'dismissed', adminNote: 'Checked' }).expect(200);
    const done = await agent.admin.get(`/admin/tasks/${task.id}`).expect(200);
    expect(done.body.status).toBe('done');
    expect(done.body.completedAt).toBeTruthy();

    // A non-serious category still gets a task, but only medium priority.
    const second = await agent.first
      .post('/reports')
      .send({ reportedUserId: id.second, category: 'Spam', note: 'Posted the same link many times.' })
      .expect(201);
    const allReviews = await agent.admin.get('/admin/tasks?type=report_review&priority=medium').expect(200);
    const medium = allReviews.body.find((t: any) => t.relatedReportId === second.body.id);
    expect(medium).toBeDefined();
    expect(medium.priority).toBe('medium');
    expect(medium.status).toBe('pending');

    // Resolve the second report too, so only the reminder tasks below stay open.
    await agent.admin.patch(`/admin/reports/${second.body.id}`).send({ status: 'dismissed' }).expect(200);
    const mediumDone = await agent.admin.get(`/admin/tasks/${medium.id}`).expect(200);
    expect(mediumDone.body.status).toBe('done');
  });

  it('validates task input and supports create, view, edit, filters and delete', async () => {
    const future = new Date(Date.now() + 48 * HOUR).toISOString();

    // Validation and reference checks.
    await agent.admin.post('/admin/tasks').send({ dueDate: future }).expect(400);
    await agent.admin.post('/admin/tasks').send({ title: 'No due date' }).expect(400);
    await agent.admin.post('/admin/tasks').send({ title: 'x', dueDate: 'not-a-date' }).expect(400);
    await agent.admin.post('/admin/tasks').send({ title: 'x', dueDate: future, priority: 'urgent' }).expect(400);
    await agent.admin.post('/admin/tasks').send({ title: 'x', dueDate: future, type: 'nonsense' }).expect(400);
    await agent.admin.post('/admin/tasks').send({ title: 'x', dueDate: future, assignedToId: id.first }).expect(400);
    await agent.admin.post('/admin/tasks').send({ title: 'x', dueDate: future, relatedReportId: UUID_ZERO }).expect(404);
    await agent.admin.post('/admin/tasks').send({ title: 'x', dueDate: future, relatedUserId: UUID_ZERO }).expect(404);

    const admins = await agent.admin.get('/admin/tasks/admins').expect(200);
    expect(admins.body.map((a: any) => a.id)).toEqual(expect.arrayContaining([id.admin, id.admin2]));
    expect(admins.body.every((a: any) => typeof a.id === 'string' && typeof a.email === 'string')).toBe(true);

    // Create assigned to the second admin.
    const created = await agent.admin.post('/admin/tasks').send({
      title: 'Audit noticeboard',
      description: 'Check the pending notices for broken links.',
      type: 'manual',
      priority: 'low',
      dueDate: future,
      assignedToId: id.admin2,
    }).expect(201);
    const task = created.body;
    expect(task).toMatchObject({
      title: 'Audit noticeboard',
      description: 'Check the pending notices for broken links.',
      type: 'manual',
      status: 'pending',
      priority: 'low',
      assignedToId: id.admin2,
      createdById: id.admin,
      isOverdue: false,
    });
    expect(task.assignedTo).toMatchObject({ id: id.admin2 });
    expect(task.createdBy).toMatchObject({ id: id.admin });

    // The assignee gets the "new task" alert, the creator does not get one for their own action.
    const admin2Alerts = await notifications('admin2');
    expect(admin2Alerts.items.some((n) => n.type === 'task_assigned' && n.link === `/admin/tasks?task=${task.id}`)).toBe(true);

    // View and filters.
    const one = await agent.admin.get(`/admin/tasks/${task.id}`).expect(200);
    expect(one.body.title).toBe('Audit noticeboard');

    const filtered = await agent.admin
      .get('/admin/tasks?status=pending&priority=low&type=manual')
      .expect(200);
    expect(filtered.body.map((t: any) => t.id)).toContain(task.id);
    const wrongPriority = await agent.admin.get('/admin/tasks?priority=high').expect(200);
    expect(wrongPriority.body.map((t: any) => t.id)).not.toContain(task.id);

    const mineAdmin2 = await agent.admin2.get('/admin/tasks?assignedToMe=true').expect(200);
    expect(mineAdmin2.body.map((t: any) => t.id)).toContain(task.id);
    const mineAdmin = await agent.admin.get('/admin/tasks?assignedToMe=true').expect(200);
    expect(mineAdmin.body.map((t: any) => t.id)).not.toContain(task.id);

    // Edit.
    const edited = await agent.admin.patch(`/admin/tasks/${task.id}`).send({
      title: 'Audit noticeboard thoroughly',
      priority: 'high',
      status: 'in_progress',
    }).expect(200);
    expect(edited.body).toMatchObject({
      title: 'Audit noticeboard thoroughly',
      priority: 'high',
      status: 'in_progress',
      completedAt: null,
    });

    // Reassigning alerts the new assignee.
    const beforeReassign = (await notifications('admin')).items.length;
    await agent.admin.patch(`/admin/tasks/${task.id}`).send({ assignedToId: id.admin }).expect(200);
    const afterReassign = await notifications('admin');
    expect(afterReassign.items.length).toBe(beforeReassign + 1);
    expect(afterReassign.items[0]).toMatchObject({ type: 'task_assigned', link: `/admin/tasks?task=${task.id}` });

    // Mark done.
    const done = await agent.admin.patch(`/admin/tasks/${task.id}/done`).expect(200);
    expect(done.body.status).toBe('done');
    expect(done.body.completedAt).toBeTruthy();

    const doneFilter = await agent.admin.get('/admin/tasks?status=done').expect(200);
    expect(doneFilter.body.map((t: any) => t.id)).toContain(task.id);

    // Reopening clears the completion time.
    const reopened = await agent.admin.patch(`/admin/tasks/${task.id}`).send({ status: 'pending' }).expect(200);
    expect(reopened.body.status).toBe('pending');
    expect(reopened.body.completedAt).toBeNull();

    // Delete.
    const removed = await agent.admin.delete(`/admin/tasks/${task.id}`).expect(200);
    expect(removed.body).toEqual({ id: task.id, deleted: true });
    await agent.admin.get(`/admin/tasks/${task.id}`).expect(404);
    await agent.admin.delete(`/admin/tasks/${task.id}`).expect(404);
    await agent.admin.patch(`/admin/tasks/not-a-uuid`).send({ title: 'x' }).expect(400);
  });

  it('marks tasks overdue, sends due-soon and overdue reminders, and never duplicates them', async () => {
    const now = new Date();
    const make = async (title: string, dueDate: Date) => {
      const res = await agent.admin.post('/admin/tasks').send({
        title,
        dueDate: dueDate.toISOString(),
        assignedToId: id.admin,
        priority: 'medium',
      }).expect(201);
      return res.body;
    };

    const dueSoonTask = await make('Reminder due soon', new Date(now.getTime() + HOUR));
    const overdueTask = await make('Reminder overdue', new Date(now.getTime() - HOUR));
    const farTask = await make('Reminder far away', new Date(now.getTime() + 10 * HOUR));

    // Start with a clean inbox so counting reminders is exact.
    await clearReadNotifications('admin');
    expect((await notifications('admin')).items).toHaveLength(0);

    const firstRun = await scheduler.runChecks(now);
    expect(firstRun).toEqual({ dueSoon: 1, overdue: 1 });

    // The due-soon task is not overdue yet; the past-due one is flagged.
    const overdueView = await agent.admin.get(`/admin/tasks/${overdueTask.id}`).expect(200);
    expect(overdueView.body.isOverdue).toBe(true);
    const dueSoonView = await agent.admin.get(`/admin/tasks/${dueSoonTask.id}`).expect(200);
    expect(dueSoonView.body.isOverdue).toBe(false);
    const farView = await agent.admin.get(`/admin/tasks/${farTask.id}`).expect(200);
    expect(farView.body.isOverdue).toBe(false);

    // The overdue filter returns the overdue task, not the others.
    const overdueList = await agent.admin.get('/admin/tasks?overdue=true').expect(200);
    const overdueIds = overdueList.body.map((t: any) => t.id);
    expect(overdueIds).toContain(overdueTask.id);
    expect(overdueIds).not.toContain(dueSoonTask.id);
    expect(overdueIds).not.toContain(farTask.id);

    // Exactly one alert of each kind arrived.
    const firstAlerts = (await notifications('admin')).items;
    expect(firstAlerts.filter((n) => n.message === 'Task due soon: Reminder due soon')).toHaveLength(1);
    expect(firstAlerts.filter((n) => n.message === 'Task overdue: Reminder overdue')).toHaveLength(1);
    expect(firstAlerts.find((n) => n.message === 'Task due soon: Reminder due soon')?.link).toBe(
      `/admin/tasks?task=${dueSoonTask.id}`,
    );
    expect(firstAlerts.find((n) => n.message === 'Task overdue: Reminder overdue')?.link).toBe(
      `/admin/tasks?task=${overdueTask.id}`,
    );

    // Running again right away sends nothing new.
    const secondRun = await scheduler.runChecks(now);
    expect(secondRun).toEqual({ dueSoon: 0, overdue: 0 });
    const afterSecond = (await notifications('admin')).items;
    expect(afterSecond.filter((n) => n.message === 'Task overdue: Reminder overdue')).toHaveLength(1);
    expect(afterSecond.filter((n) => n.message === 'Task due soon: Reminder due soon')).toHaveLength(1);

    // 24 hours later the still-open overdue task gets one repeat reminder (and the others are now overdue too).
    const nextDay = new Date(now.getTime() + 25 * HOUR);
    const thirdRun = await scheduler.runChecks(nextDay);
    expect(thirdRun.dueSoon).toBe(0);
    expect(thirdRun.overdue).toBe(3);
    const dayAlerts = (await notifications('admin')).items;
    expect(dayAlerts.filter((n) => n.message === 'Task overdue: Reminder overdue')).toHaveLength(2);

    // An immediate re-run does not repeat those reminders.
    const fourthRun = await scheduler.runChecks(nextDay);
    expect(fourthRun).toEqual({ dueSoon: 0, overdue: 0 });

    // Once done, no more overdue reminders are sent.
    await agent.admin.patch(`/admin/tasks/${overdueTask.id}/done`).expect(200);
    const later = new Date(now.getTime() + 50 * HOUR);
    await scheduler.runChecks(later);
    const finalAlerts = (await notifications('admin')).items;
    expect(finalAlerts.filter((n) => n.message === 'Task overdue: Reminder overdue')).toHaveLength(2);
    const finalView = await agent.admin.get(`/admin/tasks/${overdueTask.id}`).expect(200);
    expect(finalView.body.isOverdue).toBe(false);
    expect(finalView.body.status).toBe('done');
  });

  it('sends due-soon and overdue reminders for a report review task and stops after the report is resolved', async () => {
    // Clean inboxes so we can count the reminders for this report's task exactly.
    await clearReadNotifications('admin');
    await clearReadNotifications('admin2');

    const report = await agent.first
      .post('/reports')
      .send({ reportedUserId: id.second, category: 'Violence or threats', note: 'Threatened me in a message.' })
      .expect(201);
    const reportId = report.body.id as string;

    const tasks = (await agent.admin.get('/admin/tasks?type=report_review').expect(200)).body;
    const task = tasks.find((t: any) => t.relatedReportId === reportId && t.status !== 'done');
    expect(task).toBeDefined();
    const title = `Review report: Violence or threats`;

    // Both admins got the "new task" and "new report" alerts when the report arrived.
    for (const who of ['admin', 'admin2']) {
      const inbox = (await notifications(who)).items;
      expect(inbox.some((n) => n.type === 'task_assigned' && n.link === `/admin/tasks?task=${task.id}`)).toBe(true);
      expect(inbox.some((n) => n.type === 'report_received' && n.link === `/admin/reports?report=${reportId}`)).toBe(true);
    }

    // Two hours before the 24-hour deadline: due-soon reminder to every admin, only once.
    const dueDate = new Date(task.dueDate);
    const dueSoonAt = new Date(dueDate.getTime() - HOUR);
    await scheduler.runChecks(dueSoonAt);
    for (const who of ['admin', 'admin2']) {
      const inbox = (await notifications(who)).items;
      const dueSoonAlerts = inbox.filter((n) => n.type === 'task_due_soon' && n.message === `Task due soon: ${title}`);
      expect(dueSoonAlerts).toHaveLength(1);
      expect(dueSoonAlerts[0].link).toBe(`/admin/tasks?task=${task.id}`);
    }
    await scheduler.runChecks(dueSoonAt);
    expect(
      (await notifications('admin')).items.filter((n) => n.type === 'task_due_soon' && n.message === `Task due soon: ${title}`),
    ).toHaveLength(1);

    // Past the deadline: overdue reminder to every admin, and the task is flagged overdue.
    const overdueAt = new Date(dueDate.getTime() + HOUR);
    await scheduler.runChecks(overdueAt);
    for (const who of ['admin', 'admin2']) {
      const inbox = (await notifications(who)).items;
      expect(inbox.filter((n) => n.type === 'task_overdue' && n.message === `Task overdue: ${title}`)).toHaveLength(1);
    }
    const overdueTask = await agent.admin.get(`/admin/tasks/${task.id}`).expect(200);
    // The view derives isOverdue from the real clock, so this 24-hour task is still pending
    // here (the reminders above used simulated future timestamps).
    expect(overdueTask.body.status).toBe('pending');

    // Resolving the report completes the task; the next scheduler run sends no more reminders.
    await agent.admin.patch(`/admin/reports/${reportId}`).send({ status: 'dismissed', adminNote: 'Checked' }).expect(200);
    const done = await agent.admin.get(`/admin/tasks/${task.id}`).expect(200);
    expect(done.body.status).toBe('done');
    await scheduler.runChecks(new Date(dueDate.getTime() + 25 * HOUR));
    expect(
      (await notifications('admin')).items.filter((n) => n.type === 'task_overdue' && n.message === `Task overdue: ${title}`),
    ).toHaveLength(1);
  });

  it('does not let a report review task be closed while its report is still open', async () => {
    const created = await agent.first
      .post('/reports')
      .send({ reportedUserId: id.second, category: 'Spam', note: 'Repeated unwanted pokes.' })
      .expect(201);
    const reviews = (await agent.admin.get('/admin/tasks?type=report_review').expect(200)).body;
    const review = reviews.find((t: any) => t.relatedReportId === created.body.id);
    expect(review).toBeDefined();
    expect(review.status).toBe('pending');

    // Neither the quick "Mark done" button nor the edit form may close it early.
    const blockedDone = await agent.admin.patch(`/admin/tasks/${review.id}/done`).expect(400);
    expect(blockedDone.body.message).toContain('Resolve the report');
    await agent.admin.patch(`/admin/tasks/${review.id}`).send({ status: 'done' }).expect(400);
    expect((await agent.admin.get(`/admin/tasks/${review.id}`).expect(200)).body.status).toBe('pending');

    // Creating a finished review task that points at an open report is rejected too.
    await agent.admin
      .post('/admin/tasks')
      .send({
        title: 'Review this report',
        type: 'report_review',
        status: 'done',
        relatedReportId: created.body.id,
        dueDate: new Date(Date.now() + HOUR).toISOString(),
      })
      .expect(400);

    // Resolving the report (with a note) completes the task through the real workflow.
    await agent.admin
      .patch(`/admin/reports/${created.body.id}/action`)
      .send({ action: 'dismiss', note: 'Checked the chat and no rule was broken.' })
      .expect(200);
    const done = await agent.admin.get(`/admin/tasks/${review.id}`).expect(200);
    expect(done.body.status).toBe('done');
    expect(done.body.completedAt).toBeTruthy();
  });
});
