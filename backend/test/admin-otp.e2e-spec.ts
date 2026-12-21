import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { GoogleProfile, GoogleVerifier } from '../../controllers/services/google-verifier.service';
import { MailService } from '../../controllers/services/mail.service';

const FAKE: Record<string, GoogleProfile> = {
  admin: { sub: 'otp-1', email: 'e2e-otp-admin@g.bracu.ac.bd', emailVerified: true, name: 'Otp Admin' },
  faculty: { sub: 'otp-2', email: 'e2e-otp-prof@bracu.ac.bd', emailVerified: true, name: 'Otp Professor' },
  student: { sub: 'otp-3', email: 'e2e-otp-student@g.bracu.ac.bd', emailVerified: true, name: 'Otp Student' },
};
const fakeVerifier = {
  async verify(token: string) {
    const p = FAKE[token];
    if (!p) throw new (require('@nestjs/common').UnauthorizedException)('Invalid Google token');
    return p;
  },
};
// A fake mailbox: the "emails" stay in this list so the tests can read the code.
const sent: { to: string; otp: string }[] = [];
const fakeMail = { async sendAdminCode(to: string, otp: string) { sent.push({ to, otp }); } };

describe('Admin sign-in with an emailed code', () => {
  let app: INestApplication;
  let db: DataSource;
  const login = async (who: string) => {
    const agent = request.agent(app.getHttpServer());
    const res = await agent.post('/auth/google').send({ credential: who }).expect(200);
    return { agent, body: res.body };
  };
  const lastCode = () => sent[sent.length - 1].otp;
  const wrong = (otp: string) => (otp === '000000' ? '111111' : '000000');

  beforeAll(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
    process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://meetly:meetly@localhost:5432/meetly';
    process.env.STUDENT_DOMAIN = 'g.bracu.ac.bd';
    process.env.FACULTY_DOMAIN = 'bracu.ac.bd';
    process.env.ADMIN_EMAILS = 'e2e-otp-admin@g.bracu.ac.bd, e2e-otp-prof@bracu.ac.bd';
    process.env.NODE_ENV = 'test';
    process.env.ADMIN_OTP_REQUIRED = 'true'; // switch the code ON for this suite
    delete process.env.ADMIN_ACCESS_CODE;

    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(GoogleVerifier).useValue(fakeVerifier)
      .overrideProvider(MailService).useValue(fakeMail)
      .compile();
    app = mod.createNestApplication();
    app.use(cookieParser());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
    db = app.get(DataSource);
    await db.query(`DELETE FROM users WHERE email LIKE 'e2e-otp-%'`);
  });

  beforeEach(async () => {
    sent.length = 0;
    delete process.env.ADMIN_ACCESS_CODE;
    await db.query(`DELETE FROM admin_otps WHERE "userId" IN (SELECT id FROM users WHERE email LIKE 'e2e-otp-%')`);
  });

  afterAll(async () => {
    await db.query(`DELETE FROM users WHERE email LIKE 'e2e-otp-%'`);
    await app.close();
  });

  it('a Google sign-in alone does not open the admin panel', async () => {
    const { agent, body } = await login('admin');
    expect(body.role).toBe('admin');
    expect(body.adminVerified).toBe(false);
    await agent.get('/admin/dashboard').expect(403);
    const me = await agent.get('/auth/me').expect(200);
    expect(me.body.adminVerified).toBe(false);
  });

  it('students cannot ask for an admin code, and nobody can without signing in', async () => {
    const { agent } = await login('student');
    await agent.post('/auth/admin/request-otp').expect(403);
    await request(app.getHttpServer()).post('/auth/admin/request-otp').expect(401);
    await request(app.getHttpServer()).post('/auth/admin/verify-otp').send({ otp: '123456' }).expect(401);
    expect(sent).toHaveLength(0);
  });

  it('emails a 6-digit code to the admin, and the right code opens the admin panel', async () => {
    const { agent } = await login('admin');
    const r = await agent.post('/auth/admin/request-otp').expect(200);
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe('e2e-otp-admin@g.bracu.ac.bd');
    expect(sent[0].otp).toMatch(/^\d{6}$/);
    expect(r.body.sentTo).toContain('@g.bracu.ac.bd');
    expect(r.body.sentTo).not.toBe('e2e-otp-admin@g.bracu.ac.bd'); // the address is hidden in part
    expect(r.body.codeRequired).toBe(false);

    const v = await agent.post('/auth/admin/verify-otp').send({ otp: lastCode() }).expect(200);
    expect(v.body.adminVerified).toBe(true);
    await agent.get('/admin/dashboard').expect(200);
    const me = await agent.get('/auth/me').expect(200);
    expect(me.body.adminVerified).toBe(true);
  });

  it('a faculty member on the admin list works the same way', async () => {
    const { agent, body } = await login('faculty');
    expect(body.role).toBe('admin');
    await agent.post('/auth/admin/request-otp').expect(200);
    expect(sent[0].to).toBe('e2e-otp-prof@bracu.ac.bd');
    await agent.post('/auth/admin/verify-otp').send({ otp: lastCode() }).expect(200);
    await agent.get('/admin/dashboard').expect(200);
  });

  it('only a hash of the code is stored', async () => {
    const { agent } = await login('admin');
    await agent.post('/auth/admin/request-otp').expect(200);
    const rows = await db.query(`SELECT "codeHash" FROM admin_otps WHERE "userId" = (SELECT id FROM users WHERE email = 'e2e-otp-admin@g.bracu.ac.bd')`);
    expect(rows).toHaveLength(1);
    expect(rows[0].codeHash).toMatch(/^[0-9a-f]{64}$/);
    expect(rows[0].codeHash).not.toContain(lastCode());
  });

  it('a wrong code is refused and tells how many tries are left', async () => {
    const { agent } = await login('admin');
    await agent.post('/auth/admin/request-otp').expect(200);
    const res = await agent.post('/auth/admin/verify-otp').send({ otp: wrong(lastCode()) }).expect(401);
    expect(res.body.message).toContain('4 tries left');
    await agent.get('/admin/dashboard').expect(403);
    await agent.post('/auth/admin/verify-otp').send({ otp: 'abc' }).expect(400); // not 6 digits
  });

  it('a code works only once', async () => {
    const { agent } = await login('admin');
    await agent.post('/auth/admin/request-otp').expect(200);
    const code = lastCode();
    await agent.post('/auth/admin/verify-otp').send({ otp: code }).expect(200);
    const again = await login('admin');
    await again.agent.post('/auth/admin/verify-otp').send({ otp: code }).expect(400);
  });

  it('an expired code is refused', async () => {
    const { agent } = await login('admin');
    await agent.post('/auth/admin/request-otp').expect(200);
    await db.query(`UPDATE admin_otps SET "expiresAt" = now() - interval '1 minute' WHERE "userId" = (SELECT id FROM users WHERE email = 'e2e-otp-admin@g.bracu.ac.bd')`);
    const res = await agent.post('/auth/admin/verify-otp').send({ otp: lastCode() }).expect(400);
    expect(res.body.message).toContain('expired');
  });

  it('after 5 wrong tries even the right code stops working', async () => {
    const { agent } = await login('admin');
    await agent.post('/auth/admin/request-otp').expect(200);
    const code = lastCode();
    for (let i = 0; i < 5; i++) await agent.post('/auth/admin/verify-otp').send({ otp: wrong(code) }).expect(401);
    await agent.post('/auth/admin/verify-otp').send({ otp: code }).expect(429);
    await agent.get('/admin/dashboard').expect(403);
  });

  it('asking for too many codes is limited', async () => {
    const { agent } = await login('admin');
    for (let i = 0; i < 3; i++) await agent.post('/auth/admin/request-otp').expect(200);
    await agent.post('/auth/admin/request-otp').expect(429);
    expect(sent).toHaveLength(3);
  });

  it('only the newest code works', async () => {
    const { agent } = await login('admin');
    await agent.post('/auth/admin/request-otp').expect(200);
    const first = lastCode();
    await agent.post('/auth/admin/request-otp').expect(200);
    const second = lastCode();
    if (first !== second) await agent.post('/auth/admin/verify-otp').send({ otp: first }).expect(401);
    await agent.post('/auth/admin/verify-otp').send({ otp: second }).expect(200);
  });

  it('with ADMIN_ACCESS_CODE set, the secret code is needed as well', async () => {
    process.env.ADMIN_ACCESS_CODE = 'blue-tiger-42';
    const { agent } = await login('admin');
    const r = await agent.post('/auth/admin/request-otp').expect(200);
    expect(r.body.codeRequired).toBe(true);
    const code = lastCode();
    await agent.post('/auth/admin/verify-otp').send({ otp: code }).expect(401);
    await agent.post('/auth/admin/verify-otp').send({ otp: code, code: 'nope' }).expect(401);
    await agent.get('/admin/dashboard').expect(403);
    await agent.post('/auth/admin/verify-otp').send({ otp: code, code: 'blue-tiger-42' }).expect(200);
    await agent.get('/admin/dashboard').expect(200);
  });

  it('signing in again with Google drops back to unverified (the code is needed again)', async () => {
    const first = await login('admin');
    await first.agent.post('/auth/admin/request-otp').expect(200);
    await first.agent.post('/auth/admin/verify-otp').send({ otp: lastCode() }).expect(200);
    await first.agent.get('/admin/dashboard').expect(200);
    const second = await login('admin');
    await second.agent.get('/admin/dashboard').expect(403);
  });

  it('a normal student session never becomes an admin', async () => {
    const { agent, body } = await login('student');
    expect(body.adminVerified).toBe(false);
    await agent.get('/admin/dashboard').expect(403);
  });
});
