import { INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { GoogleProfile, GoogleVerifier } from '../../controllers/services/google-verifier.service';

const FAKE: Record<string, GoogleProfile> = {
  admin: { sub: 'n-admin', email: 'e2e-notice-admin@g.bracu.ac.bd', emailVerified: true, name: 'Zznotice Admin' },
  first: { sub: 'n-first', email: 'e2e-notice-first@g.bracu.ac.bd', emailVerified: true, name: 'Zznotice First' },
  second: { sub: 'n-second', email: 'e2e-notice-second@g.bracu.ac.bd', emailVerified: true, name: 'Zznotice Second' },
};
const fakeVerifier = {
  async verify(token: string) {
    if (!FAKE[token]) throw new UnauthorizedException('Invalid Google token');
    return FAKE[token];
  },
};

describe('Noticeboard API', () => {
  let app: INestApplication;
  let db: DataSource;
  let admin: ReturnType<typeof request.agent>;
  let first: ReturnType<typeof request.agent>;
  let second: ReturnType<typeof request.agent>;
  const id: Record<string, string> = {};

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
    await db.query(`DELETE FROM notices WHERE "createdById"::uuid IN (SELECT id FROM users WHERE email LIKE 'e2e-%')`);
    await db.query(`DELETE FROM users WHERE email LIKE 'e2e-%'`);

    const agents: Record<string, ReturnType<typeof request.agent>> = {};
    for (const k of Object.keys(FAKE)) {
      agents[k] = request.agent(app.getHttpServer());
      const res = await agents[k].post('/auth/google').send({ credential: k }).expect(200);
      id[k] = res.body.id;
    }
    admin = agents.admin;
    first = agents.first;
    second = agents.second;

    // Promote the first account to admin, then log in again so the token carries the admin role.
    await db.query(`UPDATE users SET role = 'admin' WHERE id = $1`, [id.admin]);
    await admin.post('/auth/google').send({ credential: 'admin' }).expect(200);

    await first.patch('/users/me').send({ department: 'CSE' }).expect(200);
    await second.patch('/users/me').send({ department: 'BBA' }).expect(200);
  });

  afterAll(async () => {
    await db.query(`DELETE FROM notices WHERE "createdById"::uuid IN (SELECT id FROM users WHERE email LIKE 'e2e-%')`);
    await db.query(`DELETE FROM users WHERE email LIKE 'e2e-%'`);
    await app.close();
  });

  it('needs a login and admin rights for the admin noticeboard', async () => {
    await request(app.getHttpServer()).get('/notices').expect(401);
    await request(app.getHttpServer()).get('/admin/notices').expect(401);
    await first.get('/admin/notices').expect(403);
    await first.post('/admin/notices').send({ title: 'x', body: 'y', audienceType: 'all' }).expect(403);
  });

  it('validates the notice payload', async () => {
    const base = { title: 'x', body: 'y' };
    await admin.post('/admin/notices').send({ ...base, audienceType: 'all', title: '' }).expect(400);
    await admin.post('/admin/notices').send({ ...base }).expect(400); // missing audienceType
    await admin.post('/admin/notices').send({ ...base, audienceType: 'groups' }).expect(400);
    await admin.post('/admin/notices').send({ ...base, audienceType: 'departments', departments: [] }).expect(400);
    await admin.post('/admin/notices').send({ ...base, audienceType: 'departments', departments: ['NOPE'] }).expect(400);
  });

  it('shows a department notice only to users in that department', async () => {
    const created = await admin.post('/admin/notices').send({
      title: 'Midterm room change',
      body: 'CSE midterm moved to room 402.',
      audienceType: 'departments',
      departments: ['CSE'],
    }).expect(201);
    expect(created.body.audienceType).toBe('departments');
    expect(created.body.departments).toEqual(['CSE']);
    // Other real CSE users in the database may exist, so check membership rather than exact count.
    expect(created.body.recipientIds).toContain(id.first);
    expect(created.body.recipientIds).not.toContain(id.second);

    const mine = await first.get('/notices').expect(200);
    expect(mine.body).toHaveLength(1);
    expect(mine.body[0]).toMatchObject({ title: 'Midterm room change', body: 'CSE midterm moved to room 402.' });

    const other = await second.get('/notices').expect(200);
    expect(other.body).toHaveLength(0);

    const adminList = await admin.get('/admin/notices').expect(200);
    const cseNotice = adminList.body.find((n: any) => n.title === 'Midterm room change');
    expect(cseNotice.recipients).toEqual(
      expect.arrayContaining([
        { id: id.first, name: 'Zznotice First', email: 'e2e-notice-first@g.bracu.ac.bd' },
      ]),
    );
    expect(cseNotice.recipientIds).not.toContain(id.second);
  });

  it('shows an all-users notice to everyone including an admin viewing the user noticeboard', async () => {
    await admin.post('/admin/notices').send({
      title: 'Campus closed tomorrow',
      body: 'All classes are cancelled due to weather.',
      audienceType: 'all',
    }).expect(201);

    const mine = await first.get('/notices').expect(200);
    expect(mine.body.map((n: any) => n.title)).toContain('Campus closed tomorrow');

    const other = await second.get('/notices').expect(200);
    expect(other.body.map((n: any) => n.title)).toEqual(['Campus closed tomorrow']);

    const adminAsUser = await admin.get('/notices').expect(200);
    expect(adminAsUser.body.map((n: any) => n.title)).toContain('Campus closed tomorrow');
  });

  it('lets an admin edit a notice (including its audience) and delete it', async () => {
    const created = await admin.post('/admin/notices').send({
      title: 'Temporary notice',
      body: 'First version',
      audienceType: 'departments',
      departments: ['CSE'],
    }).expect(201);
    const noticeId = created.body.id;

    // Re-target to everyone and change the text.
    await admin.patch(`/admin/notices/${noticeId}`).send({
      title: 'Temporary notice v2',
      body: 'Second version',
      audienceType: 'all',
    }).expect(200);

    const secondAfterAll = await second.get('/notices').expect(200);
    const secondTitles = secondAfterAll.body.map((n: any) => n.title);
    expect(secondTitles).toContain('Temporary notice v2');
    expect(secondTitles).not.toContain('Temporary notice');

    // Re-target to the BBA department only.
    await admin.patch(`/admin/notices/${noticeId}`).send({
      title: 'Temporary notice v3',
      body: 'Third version',
      audienceType: 'departments',
      departments: ['BBA'],
    }).expect(200);

    const secondAfterDept = await second.get('/notices').expect(200);
    expect(secondAfterDept.body.map((n: any) => n.title)).toContain('Temporary notice v3');
    const firstAfterDept = await first.get('/notices').expect(200);
    expect(firstAfterDept.body.map((n: any) => n.title)).not.toContain('Temporary notice v3');

    // Only admins can edit/delete, and update payloads are validated.
    await first.patch(`/admin/notices/${noticeId}`)
      .send({ title: 'x', body: 'y', audienceType: 'all' }).expect(403);
    await first.delete(`/admin/notices/${noticeId}`).expect(403);
    await admin.patch(`/admin/notices/${noticeId}`)
      .send({ title: 'x', body: 'y', audienceType: 'departments', departments: [] }).expect(400);

    await admin.delete(`/admin/notices/${noticeId}`).expect(200);
    const secondAfterDelete = await second.get('/notices').expect(200);
    expect(secondAfterDelete.body.map((n: any) => n.title)).not.toContain('Temporary notice v3');

    await admin.delete(`/admin/notices/${noticeId}`).expect(404);
    await admin.patch(`/admin/notices/${noticeId}`)
      .send({ title: 'x', body: 'y', audienceType: 'all' }).expect(404);
  });

  it('supports PDF attachments and links on notices', async () => {
    // Only admins may upload, and only real PDFs are accepted.
    await first.post('/admin/notices/attachments')
      .attach('file', Buffer.from('%PDF-1.4 test'), { filename: 'nope.pdf', contentType: 'application/pdf' })
      .expect(403);
    await admin.post('/admin/notices/attachments')
      .attach('file', Buffer.from('not a pdf'), { filename: 'fake.pdf', contentType: 'application/pdf' })
      .expect(400);

    const uploaded = await admin.post('/admin/notices/attachments')
      .attach('file', Buffer.from('%PDF-1.4\n%test notice\n'), {
        filename: 'notice.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);
    expect(uploaded.body).toMatchObject({ type: 'pdf', name: 'notice.pdf' });
    const pdfId: string = uploaded.body.id;

    const created = await admin.post('/admin/notices').send({
      title: 'Notice with files',
      body: 'See the attached PDF and link.',
      audienceType: 'departments',
      departments: ['BBA'],
      attachments: [
        { id: pdfId, type: 'pdf', name: 'notice.pdf' },
        { type: 'link', name: 'Course page', url: 'https://example.com/course' },
      ],
    }).expect(201);
    const noticeId: string = created.body.id;
    expect(created.body.attachments).toHaveLength(2);
    expect(created.body.attachments[0]).toEqual({ id: pdfId, type: 'pdf', name: 'notice.pdf' });
    expect(created.body.attachments[1]).toMatchObject({
      type: 'link',
      name: 'Course page',
      url: 'https://example.com/course',
    });

    // Recipient sees the attachments and can preview or download the PDF.
    const mine = await second.get('/notices').expect(200);
    const notice = mine.body.find((n: any) => n.id === noticeId);
    expect(notice.attachments).toHaveLength(2);
    const preview = await second.get(`/notices/attachments/${pdfId}`).expect(200);
    expect(preview.headers['content-type']).toContain('application/pdf');
    expect(preview.headers['content-disposition']).toContain('inline');
    expect(preview.headers['content-disposition']).toContain('notice.pdf');

    const download = await second.get(`/notices/attachments/${pdfId}?download=1`).expect(200);
    expect(download.headers['content-type']).toContain('application/pdf');
    expect(download.headers['content-disposition']).toContain('attachment');
    expect(download.headers['content-disposition']).toContain('notice.pdf');

    // Non-recipient and guest cannot download it.
    await first.get(`/notices/attachments/${pdfId}`).expect(404);
    await first.get(`/notices/attachments/${pdfId}?download=1`).expect(404);
    await request(app.getHttpServer()).get(`/notices/attachments/${pdfId}`).expect(401);
    await request(app.getHttpServer()).get(`/notices/attachments/${pdfId}?download=1`).expect(401);

    // Links must be http(s).
    await admin.patch(`/admin/notices/${noticeId}`).send({
      title: 'Notice with files',
      body: 'Bad link',
      audienceType: 'departments',
      departments: ['BBA'],
      attachments: [{ type: 'link', url: 'javascript:alert(1)' }],
    }).expect(400);

    // Editing can drop the PDF; deleting the notice removes it too.
    await admin.delete(`/admin/notices/${noticeId}`).expect(200);
    await admin.get('/admin/notices').expect(200);
    await second.get(`/notices/attachments/${pdfId}`).expect(404);
  });
});
