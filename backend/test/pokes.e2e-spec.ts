import { INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { clock } from '../src/common/dates';
import { GoogleProfile, GoogleVerifier } from '../../controllers/services/google-verifier.service';

const FAKE: Record<string, GoogleProfile> = {
  a: { sub: 'p-a', email: 'e2e-pokes-a@g.bracu.ac.bd', emailVerified: true, name: 'Zzpoke Alpha' },
  b: { sub: 'p-b', email: 'e2e-pokes-b@g.bracu.ac.bd', emailVerified: true, name: 'Zzpoke Bravo' },
  c: { sub: 'p-c', email: 'e2e-pokes-c@g.bracu.ac.bd', emailVerified: true, name: 'Zzpoke Charlie' },
};
const fakeVerifier = {
  async verify(token: string) {
    if (!FAKE[token]) throw new UnauthorizedException('Invalid Google token');
    return FAKE[token];
  },
};

// The test pretends it is Sunday 13 December 2026, 10:00 in Dhaka (04:00 UTC).
//   Sun 13 = today, Mon 14, Tue 15, Wed 16, Thu 17.  The last allowed day is Sun 27.
const NOW = '2026-12-13T04:00:00Z';
const TODAY = '2026-12-13', MON = '2026-12-14', TUE = '2026-12-15', WED = '2026-12-16', THU = '2026-12-17';
const h = (hour: number, min = 0) => hour * 60 + min; // h(13) = 780 = 1:00 pm

describe('Pokes API', () => {
  let app: INestApplication;
  let db: DataSource;
  let a: ReturnType<typeof request.agent>;
  let b: ReturnType<typeof request.agent>;
  let c: ReturnType<typeof request.agent>;
  const id: Record<string, string> = {};
  const realNow = clock.now;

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

    const agents: Record<string, ReturnType<typeof request.agent>> = {};
    for (const k of Object.keys(FAKE)) {
      agents[k] = request.agent(app.getHttpServer());
      const res = await agents[k].post('/auth/google').send({ credential: k }).expect(200);
      id[k] = res.body.user?.id ?? res.body.id;
    }
    ({ a, b, c } = agents as any);

    // A and B become friends. C stays a stranger.
    await a.post('/friends/requests').send({ userId: id.b }).expect(201);
    const incoming = (await b.get('/friends').expect(200)).body.incoming[0].id;
    await b.post(`/friends/requests/${incoming}/accept`).expect(200);

    // Their classes on Monday: A is busy 9:30-10:50, B is busy 11:00-12:20.
    await a.post('/routine/entries').send({ courseCode: 'AAA100', type: 'class', days: ['MON'], startMin: h(9, 30), endMin: h(10, 50) }).expect(201);
    await b.post('/routine/entries').send({ courseCode: 'BBB200', type: 'class', days: ['MON'], startMin: h(11), endMin: h(12, 20) }).expect(201);
  });

  afterAll(async () => {
    clock.now = realNow;
    await db.query(`DELETE FROM users WHERE email LIKE 'e2e-%'`); // pokes go with their users
    await app.close();
  });

  const send = (who: typeof a, body: object) => who.post('/pokes').send(body);
  const poke = (over: object = {}) => ({ friendId: id.b, motive: 'Lunch?', date: MON, startMin: h(13), endMin: h(14), ...over });
  const overview = async (who = a) => (await who.get('/pokes').expect(200)).body;
  const summary = async (who = a) => (await who.get('/pokes/summary').expect(200)).body.needsAnswer;
  const newPoke = async (over: object = {}) => (await send(a, poke(over)).expect(201)).body.id as string;

  it('needs a login for every poke route (401)', async () => {
    const s = request(app.getHttpServer());
    const anyId = '00000000-0000-4000-8000-000000000000';
    await s.get('/pokes').expect(401);
    await s.get('/pokes/summary').expect(401);
    await s.get(`/pokes/free-with/${anyId}?date=${MON}`).expect(401);
    await s.post('/pokes').send({}).expect(401);
    await s.post(`/pokes/${anyId}/accept`).expect(401);
    await s.post(`/pokes/${anyId}/reject`).expect(401);
    await s.post(`/pokes/${anyId}/counter`).send({}).expect(401);
    await s.delete(`/pokes/${anyId}`).expect(401);
  });

  it('starts empty, and says what "today" is', async () => {
    const o = await overview();
    expect(o).toMatchObject({ today: TODAY, lastDay: '2026-12-27', needsMyAnswer: [], waitingForThem: [], upcoming: [], history: [] });
    expect(await summary()).toBe(0);
  });

  describe('when are we both free?', () => {
    const free = (who: typeof a, friend: string, date: string) => who.get(`/pokes/free-with/${friend}?date=${date}`);

    it('shows only the time BOTH friends are free (10-minute gaps are left out)', async () => {
      const res = await free(a, id.b, MON).expect(200);
      expect(res.body).toEqual({ date: MON, day: 'MON', slots: [{ startMin: h(8), endMin: h(9, 30) }, { startMin: h(12, 20), endMin: h(18, 30) }] });
      // B sees the same thing
      expect((await free(b, id.a, MON).expect(200)).body.slots).toEqual(res.body.slots);
    });

    it('a day without classes is free all day', async () => {
      expect((await free(a, id.b, TUE).expect(200)).body.slots).toEqual([{ startMin: h(8), endMin: h(18, 30) }]);
    });

    it('today, the time that has already passed is not offered', async () => {
      // it is 10:00 now, so the first allowed start is 10:05
      expect((await free(a, id.b, TODAY).expect(200)).body.slots).toEqual([{ startMin: h(10, 5), endMin: h(18, 30) }]);
    });

    it('refuses: strangers (403), yourself (400), bad or missing dates (400), the past, too far ahead (400)', async () => {
      await free(a, id.c, MON).expect(403);
      await free(a, id.a, MON).expect(400);
      await free(a, id.b, '2026-02-31').expect(400);
      await free(a, id.b, 'tomorrow').expect(400);
      await a.get(`/pokes/free-with/${id.b}`).expect(400);
      await free(a, id.b, '2026-12-12').expect(400);
      await free(a, id.b, '2026-12-28').expect(400);
      await free(a, id.b, '2026-12-27').expect(200); // the last allowed day
      await a.get('/pokes/free-with/not-an-id?date=' + MON).expect(400);
    });
  });

  describe('sending a poke', () => {
    it('refuses a poke that is not allowed', async () => {
      await send(a, poke({ friendId: id.c })).expect(403);                     // not your friend
      await send(a, poke({ friendId: id.a })).expect(400);                     // yourself
      await send(a, poke({ friendId: 'nope' })).expect(400);                   // not an id
      await send(a, poke({ motive: '   ' })).expect(400);                      // no reason
      await send(a, poke({ motive: 'x'.repeat(141) })).expect(400);            // reason too long
      await send(a, poke({ date: '2026-02-31' })).expect(400);                 // not a real date
      await send(a, poke({ date: '2026-12-12' })).expect(400);                 // yesterday
      await send(a, poke({ date: '2026-12-28' })).expect(400);                 // too far ahead
      await send(a, poke({ startMin: h(14), endMin: h(13) })).expect(400);     // ends before it starts
      await send(a, poke({ startMin: h(13), endMin: h(13, 20) })).expect(400); // under 30 minutes
      await send(a, poke({ startMin: h(13), endMin: h(18) })).expect(400);     // over 4 hours
      await send(a, poke({ startMin: 'one pm' })).expect(400);                 // not a number
      await send(a, { friendId: id.b }).expect(400);                           // everything missing
      await send(a, poke({ date: TODAY, startMin: h(9), endMin: h(10) })).expect(400);   // earlier today
      await send(a, poke({ date: TODAY, startMin: h(10), endMin: h(11) })).expect(400);  // starts right now
      expect((await overview()).waitingForThem).toEqual([]); // nothing was saved
    });

    it('refuses a time when one of you has class (409), even only partly', async () => {
      await send(a, poke({ startMin: h(10), endMin: h(11) })).expect(409);       // A has class 9:30-10:50
      await send(a, poke({ startMin: h(11, 30), endMin: h(12, 30) })).expect(409); // B has class 11:00-12:20
      await send(a, poke({ startMin: h(9), endMin: h(10) })).expect(409);       // overlaps the start of A's class
      await send(a, poke({ startMin: h(8), endMin: h(9, 30) })).expect(201);     // exactly the free gap: fine
      const id1 = (await overview()).waitingForThem[0].id;
      await a.delete(`/pokes/${id1}`).expect(200);
    });

    it('sends a poke: the sender is waiting, the friend has to answer', async () => {
      const res = await send(a, poke({ motive: '  Lunch?  ' })).expect(201);
      expect(res.body.status).toBe('pending');
      const mine = await overview(a);
      expect(mine.waitingForThem).toHaveLength(1);
      expect(mine.waitingForThem[0]).toMatchObject({
        motive: 'Lunch?', date: MON, day: 'MON', startMin: h(13), endMin: h(14), status: 'pending', iAmSender: true, proposedByMe: true,
        other: { id: id.b, name: 'Zzpoke Bravo' },
      });
      const theirs = await overview(b);
      expect(theirs.needsMyAnswer).toHaveLength(1);
      expect(theirs.needsMyAnswer[0]).toMatchObject({ iAmSender: false, proposedByMe: false, other: { id: id.a } });
      expect(theirs.waitingForThem).toEqual([]);
      expect(await summary(b)).toBe(1);
      expect(await summary(a)).toBe(0);
    });

    it('only shows safe fields about the other person', async () => {
      const other = (await overview(a)).waitingForThem[0].other;
      expect(Object.keys(other).sort()).toEqual(['avatarUrl', 'department', 'email', 'ghostMode', 'id', 'name', 'role']);
    });

    it('allows at most 3 unanswered pokes for one friend', async () => {
      const ids = [
        await newPoke({ date: WED, startMin: h(8), endMin: h(9) }),
        await newPoke({ date: WED, startMin: h(9), endMin: h(10) }),
      ];
      // the first Lunch poke + these two = 3
      await send(a, poke({ date: WED, startMin: h(10), endMin: h(11) })).expect(409);
      for (const x of ids) await a.delete(`/pokes/${x}`).expect(200);
    });
  });

  describe('answering', () => {
    let lunch: string;
    beforeAll(async () => { lunch = (await overview(a)).waitingForThem[0].id; });

    it('the sender cannot answer their own poke (403), and a stranger cannot even see it (404)', async () => {
      await a.post(`/pokes/${lunch}/accept`).expect(403);
      await a.post(`/pokes/${lunch}/reject`).expect(403);
      await a.post(`/pokes/${lunch}/counter`).send({ date: TUE, startMin: h(13), endMin: h(14) }).expect(403);
      await c.post(`/pokes/${lunch}/accept`).expect(404);
      await c.post(`/pokes/${lunch}/reject`).expect(404);
      await c.post(`/pokes/${lunch}/counter`).send({ date: TUE, startMin: h(13), endMin: h(14) }).expect(404);
      await c.delete(`/pokes/${lunch}`).expect(404);
      await a.post('/pokes/00000000-0000-4000-8000-000000000000/accept').expect(404);
    });

    it('only the sender can cancel (403 for the friend)', async () => {
      await b.delete(`/pokes/${lunch}`).expect(403);
    });

    it('suggesting another time: it must be a time you are BOTH free, and not the same time', async () => {
      await b.post(`/pokes/${lunch}/counter`).send({ date: MON, startMin: h(13), endMin: h(14) }).expect(400); // same time
      await b.post(`/pokes/${lunch}/counter`).send({ date: MON, startMin: h(10), endMin: h(11) }).expect(409); // A has class
      await b.post(`/pokes/${lunch}/counter`).send({ date: '2026-12-12', startMin: h(13), endMin: h(14) }).expect(400); // the past
      await b.post(`/pokes/${lunch}/counter`).send({ date: TUE }).expect(400);
    });

    it('B suggests Tuesday: the turn passes to A, and the time on the poke changes', async () => {
      const res = await b.post(`/pokes/${lunch}/counter`).send({ date: TUE, startMin: h(13), endMin: h(14) }).expect(200);
      expect(res.body).toMatchObject({ status: 'pending', round: 1 });
      const mine = await overview(a);
      expect(mine.needsMyAnswer[0]).toMatchObject({ id: lunch, date: TUE, day: 'TUE', round: 1, proposedByMe: false });
      expect(mine.waitingForThem).toEqual([]);
      expect((await overview(b)).waitingForThem[0]).toMatchObject({ id: lunch, proposedByMe: true });
      expect(await summary(a)).toBe(1);
      expect(await summary(b)).toBe(0);
      // B cannot answer their own suggestion
      await b.post(`/pokes/${lunch}/accept`).expect(403);
    });

    it('A accepts: it becomes a plan for both, and that time is no longer free', async () => {
      const res = await a.post(`/pokes/${lunch}/accept`).expect(200);
      expect(res.body.status).toBe('accepted');
      for (const who of [a, b]) {
        const o = await overview(who);
        expect(o.upcoming).toHaveLength(1);
        expect(o.upcoming[0]).toMatchObject({ id: lunch, status: 'accepted', date: TUE, startMin: h(13), endMin: h(14), motive: 'Lunch?' });
        expect(o.needsMyAnswer).toEqual([]);
        expect(o.waitingForThem).toEqual([]);
        expect(await summary(who)).toBe(0);
      }
      const tue = (await a.get(`/pokes/free-with/${id.b}?date=${TUE}`).expect(200)).body.slots;
      expect(tue).toEqual([{ startMin: h(8), endMin: h(13) }, { startMin: h(14), endMin: h(18, 30) }]);
    });

    it('a finished poke cannot be answered again (409)', async () => {
      await b.post(`/pokes/${lunch}/accept`).expect(409);
      await a.post(`/pokes/${lunch}/reject`).expect(409);
      await b.post(`/pokes/${lunch}/counter`).send({ date: WED, startMin: h(13), endMin: h(14) }).expect(409);
      await a.delete(`/pokes/${lunch}`).expect(409);
    });

    it('a new poke cannot overlap a plan you already agreed (409), but can touch it', async () => {
      await send(a, poke({ date: TUE, startMin: h(13, 30), endMin: h(14, 30) })).expect(409);
      await send(a, poke({ date: TUE, startMin: h(14), endMin: h(15) })).expect(201);
      const open = (await overview(a)).waitingForThem[0].id;
      await a.delete(`/pokes/${open}`).expect(200);
    });
  });

  describe('saying no, and taking a poke back', () => {
    it('rejecting ends the poke; it moves to history and nobody can answer it again', async () => {
      const p = await newPoke({ date: WED });
      await b.post(`/pokes/${p}/reject`).expect(200);
      expect((await overview(b)).needsMyAnswer).toEqual([]);
      expect((await overview(a)).history.map((x: any) => [x.id, x.status])).toContainEqual([p, 'rejected']);
      await b.post(`/pokes/${p}/accept`).expect(409);
      await a.delete(`/pokes/${p}`).expect(409);
    });

    it('cancelling removes it from the friend\'s list, and keeps it in your history', async () => {
      const p = await newPoke({ date: WED });
      expect(await summary(b)).toBe(1);
      await a.delete(`/pokes/${p}`).expect(200);
      expect(await summary(b)).toBe(0);
      expect((await overview(a)).history.map((x: any) => [x.id, x.status])).toContainEqual([p, 'cancelled']);
      await b.post(`/pokes/${p}/accept`).expect(409);
    });

    it('the time can only be changed 5 times, then the last person must answer yes or no', async () => {
      const p = await newPoke({ date: WED, startMin: h(9), endMin: h(10) });
      const times = [h(10), h(11), h(12), h(13), h(14)];
      for (let i = 0; i < 5; i++) {
        const who = i % 2 === 0 ? b : a; // B, A, B, A, B
        await who.post(`/pokes/${p}/counter`).send({ date: WED, startMin: times[i], endMin: times[i] + 60 }).expect(200);
      }
      await a.post(`/pokes/${p}/counter`).send({ date: WED, startMin: h(15), endMin: h(16) }).expect(409);
      await a.post(`/pokes/${p}/reject`).expect(200);
    });
  });

  describe('when things change after the poke was sent', () => {
    it('if your routine changed so you are no longer both free, accepting is refused (409)', async () => {
      const p = await newPoke({ date: WED, startMin: h(13), endMin: h(14) });
      await b.post('/routine/entries').send({ courseCode: 'BBB300', type: 'class', days: ['WED'], startMin: h(13, 30), endMin: h(14, 30) }).expect(201);
      await b.post(`/pokes/${p}/accept`).expect(409);
      await b.post(`/pokes/${p}/reject`).expect(200);
    });

    it('if you are no longer friends, nobody can answer (403)', async () => {
      const p = await newPoke({ date: THU });
      const link = (await a.get('/friends').expect(200)).body.friends[0].friendshipId;
      await a.delete(`/friends/${link}`).expect(200);
      await b.post(`/pokes/${p}/accept`).expect(403);
      await send(a, poke({ date: THU, startMin: h(15), endMin: h(16) })).expect(403);
      await a.delete(`/pokes/${p}`).expect(200); // the sender can still take it back
      // become friends again for the next tests
      await a.post('/friends/requests').send({ userId: id.b }).expect(201);
      const again = (await b.get('/friends').expect(200)).body.incoming[0].id;
      await b.post(`/friends/requests/${again}/accept`).expect(200);
    });
  });

  describe('time passes', () => {
    it('an unanswered poke whose start time has passed expires: it cannot be answered and leaves the lists', async () => {
      const p = await newPoke({ date: MON, startMin: h(13), endMin: h(14) });
      expect(await summary(b)).toBe(1);
      clock.now = () => new Date('2026-12-14T08:10:00Z'); // Monday 14:10 in Dhaka
      expect(await summary(b)).toBe(0);
      await b.post(`/pokes/${p}/accept`).expect(409);
      await b.post(`/pokes/${p}/reject`).expect(409);
      const o = await overview(b);
      expect(o.needsMyAnswer).toEqual([]);
      expect(o.history.find((x: any) => x.id === p)).toMatchObject({ status: 'pending', expired: true });
      // the sender may still clear it away
      await a.delete(`/pokes/${p}`).expect(200);
    });

    it('a plan moves from "upcoming" to history after it has happened', async () => {
      expect((await overview(a)).upcoming).toHaveLength(1); // Tuesday 13:00-14:00 lunch, still ahead
      clock.now = () => new Date('2026-12-15T07:30:00Z'); // Tuesday 13:30: it is happening now
      expect((await overview(a)).upcoming).toHaveLength(1);
      clock.now = () => new Date('2026-12-15T08:30:00Z'); // Tuesday 14:30: it is over
      const o = await overview(a);
      expect(o.upcoming).toEqual([]);
      expect(o.history.find((x: any) => x.status === 'accepted')).toMatchObject({ motive: 'Lunch?', finished: true });
    });
  });

  it('deleting a user removes their pokes too', async () => {
    expect((await overview(a)).history.length).toBeGreaterThan(0);
    await db.query(`DELETE FROM users WHERE email = 'e2e-pokes-b@g.bracu.ac.bd'`);
    expect(await db.query(`SELECT 1 FROM pokes WHERE "senderId" = $1 OR "receiverId" = $1`, [id.b])).toEqual([]);
    expect((await overview(a)).history).toEqual([]);
  });
});
