import { INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { addDays, nowInZone } from '../src/common/dates';
import { POKE_TIMEZONE } from '../src/config/poke.config';
import { GoogleProfile, GoogleVerifier } from '../../controllers/services/google-verifier.service';

const FAKE: Record<string, GoogleProfile> = {
  a: { sub: 'gh-a', email: 'e2e-ghost-a@g.bracu.ac.bd', emailVerified: true, name: 'Zzghost Alpha' },
  b: { sub: 'gh-b', email: 'e2e-ghost-b@g.bracu.ac.bd', emailVerified: true, name: 'Zzghost Bravo' },
  admin: { sub: 'gh-admin', email: 'e2e-ghost-admin@g.bracu.ac.bd', emailVerified: true, name: 'Zzghost Admin' },
};
const fakeVerifier = {
  async verify(token: string) {
    if (!FAKE[token]) throw new UnauthorizedException('Invalid Google token');
    return FAKE[token];
  },
};

const h = (hour: number, min = 0) => hour * 60 + min;

describe('Ghost Mode (privacy) API', () => {
  let app: INestApplication;
  let db: DataSource;
  let a: ReturnType<typeof request.agent>;
  let b: ReturnType<typeof request.agent>;
  let admin: ReturnType<typeof request.agent>;
  const id: Record<string, string> = {};
  let tomorrow = '';
  let pendingFromB = '';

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
    await db.query(`DELETE FROM users WHERE email LIKE 'e2e-ghost-%'`);

    const agents: Record<string, ReturnType<typeof request.agent>> = {};
    for (const k of Object.keys(FAKE)) {
      agents[k] = request.agent(app.getHttpServer());
      const res = await agents[k].post('/auth/google').send({ credential: k }).expect(200);
      id[k] = res.body.id;
    }
    a = agents.a;
    b = agents.b;
    admin = agents.admin;

    // Promote the admin account and log in again (the guard checks the DB role, but refresh the cookie too).
    await db.query(`UPDATE users SET role = 'admin' WHERE id = $1`, [id.admin]);
    await admin.post('/auth/google').send({ credential: 'admin' }).expect(200);

    // A and B are friends.
    await a.post('/friends/requests').send({ userId: id.b }).expect(201);
    const incoming = (await b.get('/friends').expect(200)).body.incoming[0].id;
    await b.post(`/friends/requests/${incoming}/accept`).expect(200);

    // Pick a day inside the poke booking window when neither has classes.
    const today = nowInZone(POKE_TIMEZONE).date;
    tomorrow = addDays(today, 1);
  });

  afterAll(async () => {
    await db.query(`DELETE FROM users WHERE email LIKE 'e2e-ghost-%'`);
    await app.close();
  });

  const setGhost = (who: typeof a, ghostMode: unknown) =>
    who.patch('/users/me/privacy').send({ ghostMode });
  const freeWith = (who: typeof a, friendId: string) =>
    who.get(`/pokes/free-with/${friendId}?date=${tomorrow}`);
  const poke = (friendId: string, over: object = {}) => ({
    friendId,
    motive: 'Lunch?',
    date: tomorrow,
    startMin: h(13),
    endMin: h(14),
    ...over,
  });

  it('needs a login and validates the privacy payload', async () => {
    await request(app.getHttpServer()).get('/users/me/privacy').expect(401);
    await request(app.getHttpServer())
      .patch('/users/me/privacy').send({ ghostMode: true }).expect(401);

    await a.patch('/users/me/privacy').send({}).expect(400);
    await setGhost(a, 'yes').expect(400);
    await setGhost(a, 1).expect(400);

    // Only ghostMode can be changed; extra fields like role are ignored.
    const res = await a.patch('/users/me/privacy')
      .send({ ghostMode: true, role: 'admin' }).expect(200);
    expect(res.body).toMatchObject({ ghostMode: true, role: 'student' });
    expect((await a.get('/auth/me').expect(200)).body).toMatchObject({ ghostMode: true, role: 'student' });
    expect((await a.get('/users/me/privacy').expect(200)).body).toEqual({ ghostMode: true });

    // Start the scenario with Ghost Mode off.
    const off = await setGhost(a, false).expect(200);
    expect(off.body.ghostMode).toBe(false);
    expect((await b.get('/users/me/privacy').expect(200)).body).toEqual({ ghostMode: false });
  });

  it('hides free slots and blocks incoming pokes while Ghost Mode is on', async () => {
    // Before Ghost Mode: A can see B's free time.
    const baseline = await freeWith(a, id.b).expect(200);
    expect(baseline.body.slots.length).toBeGreaterThan(0);

    // B turns Ghost Mode on.
    const on = await setGhost(b, true).expect(200);
    expect(on.body.ghostMode).toBe(true);
    expect((await b.get('/auth/me').expect(200)).body.ghostMode).toBe(true);

    // Hidden availability is not exposed to the friend...
    await freeWith(a, id.b).expect(403);

    // ...and new incoming pokes are refused.
    await a.post('/pokes').send(poke(id.b)).expect(403);

    // A still sees B as a friend, marked as in Ghost Mode.
    const friends = await a.get('/friends').expect(200);
    expect(friends.body.friends).toHaveLength(1);
    expect(friends.body.friends[0].user).toMatchObject({
      id: id.b,
      name: 'Zzghost Bravo',
      ghostMode: true,
    });

    // Search results mark the person as in Ghost Mode too.
    const found = await a.get('/friends/search?q=bravo').expect(200);
    expect(found.body.people[0]).toMatchObject({ id: id.b, ghostMode: true });

    // Admins still see the account exists and can see its Ghost Mode state.
    const dash = await admin.get('/admin/dashboard').expect(200);
    const row = dash.body.allUsers.find((u: any) => u.id === id.b);
    expect(row).toMatchObject({ email: 'e2e-ghost-b@g.bracu.ac.bd', status: 'active', ghostMode: true });
    expect(row.role).toBe('student');
  });

  it('lets a ghost user keep browsing and send their own pokes', async () => {
    // Own routine and free time are still available to themselves.
    const routine = await b.get('/routine/free-time').expect(200);
    expect(routine.body.slots.length).toBeGreaterThan(0);

    // Notices, pokes, friends and the ability to view a friend's free time keep working.
    await b.get('/notices').expect(200);
    await b.get('/pokes').expect(200);
    await b.get('/friends').expect(200);
    const friendFree = await freeWith(b, id.a).expect(200);
    expect(friendFree.body.slots.length).toBeGreaterThan(0);

    // Outgoing pokes from a ghost user are allowed (they chose to reach out).
    const sent = await b.post('/pokes').send(poke(id.a)).expect(201);
    pendingFromB = sent.body.id;
    const mine = await b.get('/pokes').expect(200);
    expect(mine.body.waitingForThem.map((p: any) => p.id)).toContain(pendingFromB);
  });

  it('blocks counter-proposals to a ghost user and restores everything when turned off', async () => {
    // A is answering B's poke; B is still in Ghost Mode, so a counter (new incoming poke) is blocked.
    await a.post(`/pokes/${pendingFromB}/counter`)
      .send({ date: tomorrow, startMin: h(15), endMin: h(16) }).expect(403);

    // B turns Ghost Mode off.
    const off = await setGhost(b, false).expect(200);
    expect(off.body.ghostMode).toBe(false);
    expect((await b.get('/auth/me').expect(200)).body.ghostMode).toBe(false);

    // Availability is visible again and the counter works.
    const visible = await freeWith(a, id.b).expect(200);
    expect(visible.body.slots.length).toBeGreaterThan(0);
    const counter = await a.post(`/pokes/${pendingFromB}/counter`)
      .send({ date: tomorrow, startMin: h(15), endMin: h(16) }).expect(200);
    expect(counter.body).toMatchObject({ status: 'pending', round: 1 });

    // New incoming pokes work again as well.
    await a.post('/pokes').send(poke(id.b, { startMin: h(16, 30), endMin: h(17, 30) })).expect(201);
  });
});
