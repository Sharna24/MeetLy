import { INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { clock } from '../src/common/dates';
import { GoogleProfile, GoogleVerifier } from '../src/services/google-verifier.service';

const names = ['a', 'b', 'c', 'd'] as const;
const FAKE: Record<string, GoogleProfile> = {};
for (const k of names) {
  FAKE[k] = { sub: `nt-${k}`, email: `e2e-notif-${k}@g.bracu.ac.bd`, emailVerified: true, name: `Zznotif ${k.toUpperCase()}` };
}
const fakeVerifier = {
  async verify(token: string) {
    if (!FAKE[token]) throw new UnauthorizedException('Invalid Google token');
    return FAKE[token];
  },
};

// The test pretends it is Sunday 13 December 2026, 10:00 in Dhaka. Monday 14 is the day we plan for.
const NOW = '2026-12-13T04:00:00Z';
const MON = '2026-12-14';
const h = (hour: number, min = 0) => hour * 60 + min;

describe('Notifications API', () => {
  let app: INestApplication;
  let db: DataSource;
  const agent: Record<string, ReturnType<typeof request.agent>> = {};
  const id: Record<string, string> = {};
  const realNow = clock.now;

  const list = async (who: string) => (await agent[who].get('/notifications').expect(200)).body;
  const unread = async (who: string) => (await agent[who].get('/notifications/summary').expect(200)).body.unread as number;
  const types = async (who: string) => (await list(who)).items.map((i: any) => i.type) as string[];
  const poke = (over: object = {}) => ({ friendId: id.b, motive: 'Lunch?', date: MON, startMin: h(13), endMin: h(14), ...over });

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
    await db.query(`DELETE FROM users WHERE email LIKE 'e2e-%'`);

    for (const k of names) {
      agent[k] = request.agent(app.getHttpServer());
      const res = await agent[k].post('/auth/google').send({ credential: k }).expect(200);
      id[k] = res.body.user?.id ?? res.body.id;
    }
    await agent.a.post('/routine/entries').send({ courseCode: 'AAA100', type: 'class', days: ['MON'], startMin: h(9, 30), endMin: h(10, 50) }).expect(201);
    await agent.b.post('/routine/entries').send({ courseCode: 'BBB100', type: 'class', days: ['MON'], startMin: h(11), endMin: h(12, 20) }).expect(201);
  });

  afterAll(async () => {
    clock.now = realNow;
    await db.query(`DELETE FROM users WHERE email LIKE 'e2e-%'`); // alerts go with their users
    await app.close();
  });

  it('needs a login for every route (401)', async () => {
    const s = request(app.getHttpServer());
    const anyId = '00000000-0000-4000-8000-000000000000';
    await s.get('/notifications').expect(401);
    await s.get('/notifications/summary').expect(401);
    await s.post('/notifications/read-all').expect(401);
    await s.delete('/notifications/read').expect(401);
    await s.post(`/notifications/${anyId}/read`).expect(401);
    await s.delete(`/notifications/${anyId}`).expect(401);
  });

  it('starts empty', async () => {
    expect(await list('a')).toEqual({ unread: 0, items: [] });
  });

  describe('friend alerts', () => {
    it('tells the other person about a friend request, and only them', async () => {
      await agent.a.post('/friends/requests').send({ userId: id.b }).expect(201);
      const b = await list('b');
      expect(b.unread).toBe(1);
      expect(b.items[0]).toMatchObject({
        type: 'friend_request', message: 'Zznotif A sent you a friend request', link: '/friends', read: false,
      });
      expect(b.items[0].actor).toMatchObject({ id: id.a, name: 'Zznotif A' });
      expect(await list('a')).toMatchObject({ unread: 0, items: [] }); // the sender gets nothing
    });

    it('tells the sender when the request is accepted', async () => {
      const incoming = (await agent.b.get('/friends').expect(200)).body.incoming[0].id;
      await agent.b.post(`/friends/requests/${incoming}/accept`).expect(200);
      const a = await list('a');
      expect(a.items[0]).toMatchObject({ type: 'friend_accepted', message: 'Zznotif B accepted your friend request' });
    });

    it('treats "I ask someone who already asked me" as an accept', async () => {
      await agent.c.post('/friends/requests').send({ userId: id.a }).expect(201);
      expect(await types('a')).toContain('friend_request');
      await agent.a.post('/friends/requests').send({ userId: id.c }).expect(201);
      expect((await list('c')).items[0]).toMatchObject({ type: 'friend_accepted' });
    });

    it('does not alert anyone about a declined or failed request', async () => {
      const before = await unread('d');
      await agent.a.post('/friends/requests').send({ userId: id.a }).expect(400); // cannot add yourself
      await agent.a.post('/friends/requests').send({ userId: id.d }).expect(201);
      expect(await unread('d')).toBe(before + 1);
      const sent = (await agent.a.get('/friends').expect(200)).body.outgoing[0].id;
      await agent.a.delete(`/friends/requests/${sent}`).expect(200); // cancelled: no extra alert
      expect(await unread('d')).toBe(before + 1);
    });
  });

  describe('poke alerts', () => {
    let pokeId: string;

    it('tells the friend about a new poke, with the motive', async () => {
      pokeId = (await agent.a.post('/pokes').send(poke()).expect(201)).body.id;
      const b = await list('b');
      expect(b.items[0]).toMatchObject({ type: 'poke_received', message: 'Zznotif A poked you: "Lunch?"', link: '/pokes' });
    });

    it('tells the other person when a new time is suggested', async () => {
      await agent.b.post(`/pokes/${pokeId}/counter`).send({ date: MON, startMin: h(15), endMin: h(16) }).expect(200);
      expect((await list('a')).items[0]).toMatchObject({ type: 'poke_counter', message: 'Zznotif B suggested another time for your poke' });
      await agent.a.post(`/pokes/${pokeId}/counter`).send({ date: MON, startMin: h(16), endMin: h(17) }).expect(200);
      expect((await list('b')).items[0]).toMatchObject({ type: 'poke_counter', message: 'Zznotif A suggested another time for your poke' });
    });

    it('tells whoever made the last proposal when it is accepted', async () => {
      await agent.b.post(`/pokes/${pokeId}/accept`).expect(200);
      expect((await list('a')).items[0]).toMatchObject({ type: 'poke_accepted', message: 'Zznotif B accepted your poke' });
    });

    it('tells the sender when a poke is turned down', async () => {
      const p = (await agent.a.post('/pokes').send(poke({ startMin: h(13), endMin: h(14) })).expect(201)).body.id;
      await agent.b.post(`/pokes/${p}/reject`).expect(200);
      expect((await list('a')).items[0]).toMatchObject({ type: 'poke_rejected', message: 'Zznotif B turned down your poke' });
    });

    it('tells the friend when a poke is taken back', async () => {
      const p = (await agent.a.post('/pokes').send(poke({ startMin: h(13), endMin: h(14) })).expect(201)).body.id;
      await agent.a.delete(`/pokes/${p}`).expect(200);
      expect((await list('b')).items[0]).toMatchObject({ type: 'poke_cancelled', message: 'Zznotif A took back their poke' });
    });

    it('creates nothing when the poke itself is refused', async () => {
      const before = (await list('b')).items.length;
      await agent.a.post('/pokes').send(poke({ startMin: h(10), endMin: h(11) })).expect(409); // not both free
      await agent.a.post('/pokes').send(poke({ friendId: id.d })).expect(403);                 // not a friend
      expect((await list('b')).items.length).toBe(before);
    });
  });

  describe('reading and tidying up', () => {
    it('lists newest first and counts the unread ones', async () => {
      const b = await list('b');
      const times = b.items.map((i: any) => new Date(i.createdAt).getTime());
      expect([...times].sort((x, y) => y - x)).toEqual(times);
      expect(b.unread).toBe(b.items.filter((i: any) => !i.read).length);
      expect(b.unread).toBeGreaterThan(1);
    });

    it('marks one alert as read (and doing it twice is fine)', async () => {
      const before = await unread('b');
      const first = (await list('b')).items[0].id;
      await agent.b.post(`/notifications/${first}/read`).expect(200);
      await agent.b.post(`/notifications/${first}/read`).expect(200);
      expect(await unread('b')).toBe(before - 1);
    });

    it('keeps other people out of my alerts (404)', async () => {
      const mine = (await list('b')).items[0].id;
      await agent.a.post(`/notifications/${mine}/read`).expect(404);
      await agent.a.delete(`/notifications/${mine}`).expect(404);
      expect((await list('b')).items.map((i: any) => i.id)).toContain(mine);
    });

    it('checks the id (400)', async () => {
      await agent.b.post('/notifications/not-an-id/read').expect(400);
      await agent.b.delete('/notifications/not-an-id').expect(400);
    });

    it('marks everything as read', async () => {
      await agent.b.post('/notifications/read-all').expect(200);
      expect(await unread('b')).toBe(0);
      expect((await list('b')).items.every((i: any) => i.read)).toBe(true);
    });

    it('deletes one alert, then clears all the read ones', async () => {
      const items = (await list('b')).items;
      await agent.b.delete(`/notifications/${items[0].id}`).expect(200);
      expect((await list('b')).items).toHaveLength(items.length - 1);
      // a fresh unread alert must survive "clear read"
      await agent.a.post('/pokes').send(poke({ startMin: h(13), endMin: h(14) })).expect(201);
      await agent.b.delete('/notifications/read').expect(200);
      const left = await list('b');
      expect(left.items).toHaveLength(1);
      expect(left.items[0]).toMatchObject({ type: 'poke_received', read: false });
    });

    it('keeps only the newest 100 alerts per person', async () => {
      await db.query(
        `INSERT INTO notifications ("userId", "actorId", type, message, link, "createdAt")
         SELECT $1, $2, 'poke_received', 'old ' || g, '/pokes', now() - (g || ' minutes')::interval FROM generate_series(1, 105) g`,
        [id.a, id.b],
      );
      await agent.b.post('/pokes').send({ friendId: id.a, motive: 'Coffee?', date: MON, startMin: h(15), endMin: h(16) }).expect(201);
      const [{ count }] = await db.query(`SELECT count(*)::int AS count FROM notifications WHERE "userId" = $1`, [id.a]);
      expect(count).toBe(100);
      expect((await list('a')).items[0].message).toContain('Coffee?'); // the newest one is kept
    });
  });

  it('keeps the alert (with no person) when the person who caused it is deleted', async () => {
    await agent.d.post('/friends/requests').send({ userId: id.c }).expect(201);
    expect((await list('c')).items[0].actor).toMatchObject({ id: id.d });
    await db.query(`DELETE FROM users WHERE id = $1`, [id.d]);
    expect((await list('c')).items[0].actor).toBeNull();
  });
});
