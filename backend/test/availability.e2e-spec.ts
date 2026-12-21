import { INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { clock } from '../src/common/dates';
import { GoogleProfile, GoogleVerifier } from '../../controllers/services/google-verifier.service';

const names = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const FAKE: Record<string, GoogleProfile> = {};
for (const k of names) {
  FAKE[k] = { sub: `av-${k}`, email: `e2e-avail-${k}@g.bracu.ac.bd`, emailVerified: true, name: `Zzavail ${k.toUpperCase()}` };
}
const fakeVerifier = {
  async verify(token: string) {
    if (!FAKE[token]) throw new UnauthorizedException('Invalid Google token');
    return FAKE[token];
  },
};

// The test pretends it is Sunday 13 December 2026, 10:00 in Dhaka (04:00 UTC).
const NOW = '2026-12-13T04:00:00Z';
const SUN = '2026-12-13', MON = '2026-12-14';
const h = (hour: number, min = 0) => hour * 60 + min;

describe('Availability API (who is free)', () => {
  let app: INestApplication;
  let db: DataSource;
  const agent: Record<string, ReturnType<typeof request.agent>> = {};
  const id: Record<string, string> = {};
  const realNow = clock.now;

  const addClass = (who: string, code: string, day: string, start: number, end: number) =>
    agent[who].post('/routine/entries').send({ courseCode: code, type: 'class', days: [day], startMin: start, endMin: end }).expect(201);

  const befriend = async (from: string, to: string) => {
    await agent[from].post('/friends/requests').send({ userId: id[to] }).expect(201);
    const incoming = (await agent[to].get('/friends').expect(200)).body.incoming[0].id;
    await agent[to].post(`/friends/requests/${incoming}/accept`).expect(200);
  };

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

    // a is friends with b, c, e (ghost), f (no routine), g (always busy). d is a stranger.
    for (const k of ['b', 'c', 'e', 'f', 'g']) await befriend('a', k);
    await befriend('h', 'b'); // h has no routine

    // SUNDAY (today, 10:00 now)
    await addClass('a', 'AAA100', 'SUN', h(11), h(12, 20));
    await addClass('b', 'BBB100', 'SUN', h(9), h(9, 50));
    await addClass('b', 'BBB101', 'SUN', h(14), h(15, 20));
    await addClass('c', 'CCC100', 'SUN', h(9, 30), h(11));
    await addClass('d', 'DDD100', 'SUN', h(9), h(9, 50));
    await addClass('e', 'EEE100', 'SUN', h(9), h(9, 50));
    await addClass('g', 'GGG100', 'SUN', h(9, 30), h(11, 30));
    await addClass('g', 'GGG101', 'SUN', h(11, 30), h(18, 30));
    // MONDAY
    await addClass('a', 'AAA200', 'MON', h(9, 30), h(10, 50));
    await addClass('b', 'BBB200', 'MON', h(11), h(12, 20));
    await addClass('c', 'CCC200', 'MON', h(13), h(14, 20));
    await addClass('e', 'EEE200', 'MON', h(11), h(12, 20));

    await agent.e.patch('/users/me/privacy').send({ ghostMode: true }).expect(200);
  });

  afterAll(async () => {
    clock.now = realNow;
    await db.query(`DELETE FROM users WHERE email LIKE 'e2e-%'`);
    await app.close();
  });

  const together = (who: string, ids: string[], date: string) =>
    agent[who].get(`/availability/together?friendIds=${ids.join(',')}&date=${date}`);
  const span = (a: number, b: number) => ({ startMin: a, endMin: b });

  it('needs a login (401)', async () => {
    const s = request(app.getHttpServer());
    await s.get('/availability/now').expect(401);
    await s.get(`/availability/together?friendIds=${id.b}&date=${MON}`).expect(401);
  });

  describe('free right now (Home)', () => {
    it('sorts friends into free now, free later, busy, hidden and no routine', async () => {
      const r = (await agent.a.get('/availability/now').expect(200)).body;
      expect(r).toMatchObject({ today: SUN, day: 'SUN', nowMin: h(10), totalFriends: 5, busyCount: 1, hiddenCount: 1, noRoutineCount: 1 });
      // b is between classes: free until the 2 pm class
      expect(r.free).toHaveLength(1);
      expect(r.free[0]).toMatchObject({ freeUntilMin: h(14), minutesLeft: h(14) - h(10) });
      expect(r.free[0].person.id).toBe(id.b);
      // c is in class until 11:00, then free
      expect(r.later).toHaveLength(1);
      expect(r.later[0]).toMatchObject({ freeFromMin: h(11) });
      expect(r.later[0].person.id).toBe(id.c);
    });

    it('never leaks a Ghost Mode friend or a friend without a routine', async () => {
      const text = JSON.stringify((await agent.a.get('/availability/now').expect(200)).body);
      expect(text).not.toContain(id.e);
      expect(text).not.toContain(id.f);
      expect(text).not.toContain(id.g); // busy friends are only counted
    });

    it('does not show strangers, and an empty friend list is fine', async () => {
      const r = (await agent.d.get('/availability/now').expect(200)).body;
      expect(r).toMatchObject({ totalFriends: 0, free: [], later: [], busyCount: 0 });
    });

    it('is not fooled by a friend who has a plan right now', async () => {
      // a and b agree to meet today 1:00-2:00 pm; b is then free only until 1:00 pm.
      const created = await agent.a.post('/pokes').send({ friendId: id.b, motive: 'Lunch?', date: SUN, startMin: h(13), endMin: h(14) }).expect(201);
      await agent.b.post(`/pokes/${created.body.id}/accept`).expect(200);
      const r = (await agent.a.get('/availability/now').expect(200)).body;
      expect(r.free[0].freeUntilMin).toBe(h(13));
    });

    it('hides a friend as soon as they turn Ghost Mode on, and shows them when it is off', async () => {
      await agent.b.patch('/users/me/privacy').send({ ghostMode: true }).expect(200);
      let r = (await agent.a.get('/availability/now').expect(200)).body;
      expect(r.free).toHaveLength(0);
      expect(r.hiddenCount).toBe(2);
      await agent.b.patch('/users/me/privacy').send({ ghostMode: false }).expect(200);
      r = (await agent.a.get('/availability/now').expect(200)).body;
      expect(r.free).toHaveLength(1);
    });

    it('leaves out blocked accounts completely', async () => {
      await db.query(`UPDATE users SET status = 'blocked' WHERE id = $1`, [id.c]);
      let r = (await agent.a.get('/availability/now').expect(200)).body;
      expect(r.totalFriends).toBe(4);
      expect(r.later).toHaveLength(0);
      await db.query(`UPDATE users SET status = 'active' WHERE id = $1`, [id.c]);
      r = (await agent.a.get('/availability/now').expect(200)).body;
      expect(r.later).toHaveLength(1);
    });
  });

  describe('find a time together', () => {
    it('finds the shared free times of me and one friend (30 minutes or more)', async () => {
      const r = (await together('a', [id.b], MON).expect(200)).body;
      expect(r.day).toBe('MON');
      // 10:50-11:00 is only 10 minutes, so it is dropped.
      expect(r.slots).toEqual([span(h(8), h(9, 30)), span(h(12, 20), h(18, 30))]);
      expect(r.people.map((p: any) => p.id)).toEqual([id.b]);
    });

    it('works for several friends at once', async () => {
      const r = (await together('a', [id.b, id.c], MON).expect(200)).body;
      expect(r.slots).toEqual([span(h(8), h(9, 30)), span(h(12, 20), h(13)), span(h(14, 20), h(18, 30))]);
      expect(r.people).toHaveLength(2);
    });

    it('takes out agreed plans and times that have already passed (today)', async () => {
      const r = (await together('a', [id.b], SUN).expect(200)).body;
      // It is 10:00. Free for both: 10:05-11:00 and 12:20-13:00 (1-2 pm is their plan) and 3:20-6:30 pm.
      expect(r.slots).toEqual([span(h(10, 5), h(11)), span(h(12, 20), h(13)), span(h(15, 20), h(18, 30))]);
    });

    it('leaves Ghost Mode friends out of the search and says so', async () => {
      const r = (await together('a', [id.b, id.e], MON).expect(200)).body;
      expect(r.hidden.map((p: any) => p.id)).toEqual([id.e]);
      expect(r.people.map((p: any) => p.id)).toEqual([id.b]);
      expect(r.slots).toEqual([span(h(8), h(9, 30)), span(h(12, 20), h(18, 30))]);
      expect(JSON.stringify(r.slots)).not.toContain(String(h(11))); // nothing from e's routine
    });

    it('leaves friends without a routine out of the search and says so', async () => {
      const r = (await together('a', [id.b, id.f], MON).expect(200)).body;
      expect(r.noRoutine.map((p: any) => p.id)).toEqual([id.f]);
      expect(r.people.map((p: any) => p.id)).toEqual([id.b]);
    });

    it('gives no times when nobody can be searched', async () => {
      const r = (await together('a', [id.e], MON).expect(200)).body;
      expect(r.slots).toEqual([]);
      expect(r.people).toEqual([]);
    });

    it('asks me to add my own routine first', async () => {
      const r = (await together('h', [id.b], MON).expect(200)).body;
      expect(r.needsMyRoutine).toBe(true);
      expect(r.slots).toEqual([]);
    });

    it('is only for friends (403), not for yourself (400)', async () => {
      await together('a', [id.d], MON).expect(403);
      await together('a', [id.b, id.d], MON).expect(403);
      await together('a', [id.a], MON).expect(400);
    });

    it('checks the input (400)', async () => {
      await agent.a.get(`/availability/together?date=${MON}`).expect(400);                         // no friends
      await together('a', ['not-an-id'], MON).expect(400);                                          // bad id
      await together('a', [id.b, id.b], MON).expect(400);                                           // same friend twice
      await together('a', [id.b], '2026-12-12').expect(400);                                        // yesterday
      await together('a', [id.b], '2026-12-28').expect(400);                                        // too far ahead
      await together('a', [id.b], '2026-02-31').expect(400);                                        // not a real date
      const six = Array.from({ length: 6 }, (_, i) => `00000000-0000-4000-8000-00000000000${i}`);
      await together('a', six, MON).expect(400);                                                    // too many
    });
  });
});
