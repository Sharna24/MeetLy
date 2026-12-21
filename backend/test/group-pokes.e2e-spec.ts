import { INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { clock } from '../src/common/dates';
import { GoogleProfile, GoogleVerifier } from '../../controllers/services/google-verifier.service';

const names = ['a', 'b', 'c', 'd', 'e', 'f'] as const;
const FAKE: Record<string, GoogleProfile> = {};
for (const k of names) {
  FAKE[k] = { sub: `gp-${k}`, email: `e2e-gpoke-${k}@g.bracu.ac.bd`, emailVerified: true, name: `Zzgpoke ${k.toUpperCase()}` };
}
const fakeVerifier = {
  async verify(token: string) {
    if (!FAKE[token]) throw new UnauthorizedException('Invalid Google token');
    return FAKE[token];
  },
};

// The test pretends it is Sunday 13 December 2026, 10:00 in Dhaka (04:00 UTC). Mon 14, Tue 15, Wed 16...
const NOW = '2026-12-13T04:00:00Z';
const TODAY = '2026-12-13', MON = '2026-12-14', TUE = '2026-12-15', WED = '2026-12-16';
const h = (hour: number, min = 0) => hour * 60 + min;

// F18: group pokes.
describe('Group pokes (F18)', () => {
  let app: INestApplication;
  let db: DataSource;
  const agent: Record<string, ReturnType<typeof request.agent>> = {};
  const id: Record<string, string> = {};
  const realNow = clock.now;

  const befriend = async (from: string, to: string) => {
    await agent[from].post('/friends/requests').send({ userId: id[to] }).expect(201);
    const incoming = (await agent[to].get('/friends').expect(200)).body.incoming[0].id;
    await agent[to].post(`/friends/requests/${incoming}/accept`).expect(200);
  };
  const body = (over: object = {}) => ({ friendIds: [id.b, id.c, id.d], motive: 'Study together?', date: MON, startMin: h(13), endMin: h(14), ...over });
  const create = (who: string, over: object = {}) => agent[who].post('/group-pokes').send(body(over));
  const newPoke = async (over: object = {}, who = 'a') => (await create(who, over).expect(201)).body.id as string;
  const reply = (who: string, poke: string, answer: string, extra: object = {}) =>
    agent[who].post(`/group-pokes/${poke}/reply`).send({ answer, ...extra });
  const all = async (who: string) => (await agent[who].get('/group-pokes').expect(200)).body.pokes as any[];
  const one = async (who: string, poke: string) => (await all(who)).find((p) => p.id === poke);
  const answerOf = (p: any, who: string) => p.invitees.find((i: any) => i.person.id === id[who]);
  const notes = async (who: string) => (await agent[who].get('/notifications').expect(200)).body.items.map((n: any) => n.message) as string[];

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
    // a is friends with b, c, d and f. e is a stranger to a.
    for (const k of ['b', 'c', 'd', 'f']) await befriend('a', k);

    // Classes on Monday: a is busy 9:30-10:50, b is busy 11:00-12:20.
    await agent.a.post('/routine/entries').send({ courseCode: 'AAA100', type: 'class', days: ['MON'], startMin: h(9, 30), endMin: h(10, 50) }).expect(201);
    await agent.b.post('/routine/entries').send({ courseCode: 'BBB200', type: 'class', days: ['MON'], startMin: h(11), endMin: h(12, 20) }).expect(201);
  });

  afterAll(async () => {
    clock.now = realNow;
    await db.query(`DELETE FROM users WHERE email LIKE 'e2e-%'`);
    await app.close();
  });

  it('needs a login for every route (401)', async () => {
    const s = request(app.getHttpServer());
    const x = '00000000-0000-4000-8000-000000000000';
    await s.get('/group-pokes').expect(401);
    await s.post('/group-pokes').send({}).expect(401);
    await s.post(`/group-pokes/${x}/reply`).send({ answer: 'yes' }).expect(401);
    await s.post(`/group-pokes/${x}/confirm`).expect(401);
    await s.post(`/group-pokes/${x}/cancel`).expect(401);
  });

  describe('making a group poke', () => {
    it('pokes several friends at once', async () => {
      const res = await create('a', { motive: '  Study together?  ' });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({
        iAmOrganizer: true, motive: 'Study together?', date: MON, day: 'MON', startMin: h(13), endMin: h(14),
        status: 'open', expired: false, finished: false, myAnswer: null, counts: { yes: 0, no: 0, suggest: 0, pending: 3 },
      });
      expect(res.body.organizer.id).toBe(id.a);
      expect(res.body.invitees.map((i: any) => i.person.id).sort()).toEqual([id.b, id.c, id.d].sort());
      expect(res.body.invitees.every((i: any) => i.answer === 'pending')).toBe(true);
    });

    it('shows it to the organizer and the invited friends only', async () => {
      const mine = (await all('a'))[0];
      expect(mine.iAmOrganizer).toBe(true);
      const forB = (await all('b'))[0];
      expect(forB).toMatchObject({ id: mine.id, iAmOrganizer: false, myAnswer: 'pending' });
      expect(forB.invitees).toHaveLength(3); // everyone in the poke sees everyone
      expect(await all('e')).toEqual([]);
      expect(await all('f')).toEqual([]); // f is a's friend, but was not invited
    });

    it('tells the invited friends with a notification', async () => {
      expect((await notes('b')).some((m) => m.includes('invited you to a group poke') && m.includes('Study together?'))).toBe(true);
      expect((await notes('f')).some((m) => m.includes('group poke'))).toBe(false);
    });

    it('needs at least 2 different friends, and not yourself (400)', async () => {
      await create('a', { friendIds: [id.b] }).expect(400);
      await create('a', { friendIds: [] }).expect(400);
      await create('a', { friendIds: [id.b, id.b] }).expect(400); // the same friend twice
      await create('a', { friendIds: [id.b, id.a] }).expect(400);
      await create('a', { friendIds: [id.b, 'nope'] }).expect(400);
      await create('a', { friendIds: Array.from({ length: 11 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`) }).expect(400);
    });

    it('is only for friends (403)', async () => {
      await create('a', { friendIds: [id.b, id.e] }).expect(403); // e is not a's friend
    });

    it('cannot reach a friend in Ghost Mode (403), and does not say who', async () => {
      await db.query(`UPDATE users SET "ghostMode" = true WHERE id = $1`, [id.f]);
      try {
        const res = await create('a', { friendIds: [id.b, id.f] });
        expect(res.status).toBe(403);
        expect(res.body.message).not.toMatch(/Zzgpoke|ghost/i);
      } finally {
        await db.query(`UPDATE users SET "ghostMode" = false WHERE id = $1`, [id.f]);
      }
    });

    it('checks the day and the time (400)', async () => {
      await create('a', { motive: '' }).expect(400);
      await create('a', { motive: '   ' }).expect(400);
      await create('a', { date: '2026-12-12' }).expect(400); // yesterday
      await create('a', { date: '2026-02-31' }).expect(400); // not a real date
      await create('a', { date: '2026-12-28' }).expect(400); // more than 14 days away
      await create('a', { startMin: h(14), endMin: h(13) }).expect(400); // ends before it starts
      await create('a', { startMin: h(13), endMin: h(13, 15) }).expect(400); // shorter than 30 minutes
      await create('a', { startMin: h(13), endMin: h(18) }).expect(400); // longer than 4 hours
      await create('a', { date: TODAY, startMin: h(9), endMin: h(10) }).expect(400); // it is already 10:00
    });

    it('refuses a time when the organizer is in class (409)', async () => {
      const res = await create('a', { startMin: h(10), endMin: h(11) }); // a has AAA100 9:30-10:50
      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/AAA100/);
    });
  });

  describe('answering', () => {
    let p: string;
    beforeAll(async () => { p = (await all('a'))[0].id; });

    it('says yes, with a note that everybody can read', async () => {
      const res = await reply('b', p, 'yes', { note: '  I will bring snacks  ' });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ myAnswer: 'yes', counts: { yes: 1, no: 0, suggest: 0, pending: 2 } });
      expect(answerOf(await one('c', p), 'b')).toMatchObject({ answer: 'yes', note: 'I will bring snacks' });
      expect(answerOf(await one('a', p), 'b').respondedAt).not.toBeNull();
    });

    it('says no, or suggests another time', async () => {
      expect((await reply('c', p, 'no', { note: 'exam tomorrow' })).body.counts).toMatchObject({ yes: 1, no: 1, pending: 1 });
      const res = await reply('d', p, 'suggest', { date: TUE, startMin: h(15), endMin: h(16), note: 'Tuesday works better' });
      expect(res.status).toBe(200);
      expect(answerOf(await one('a', p), 'd')).toMatchObject({ answer: 'suggest', suggestDate: TUE, suggestStartMin: h(15), suggestEndMin: h(16), note: 'Tuesday works better' });
      expect((await one('a', p)).counts).toEqual({ yes: 1, no: 1, suggest: 1, pending: 0 });
    });

    it('tells the organizer about each answer', async () => {
      const m = await notes('a');
      expect(m.some((x) => x.includes('Zzgpoke B is in for your group poke'))).toBe(true);
      expect(m.some((x) => x.includes("Zzgpoke C can't make your group poke"))).toBe(true);
      expect(m.some((x) => x.includes('Zzgpoke D suggested another time'))).toBe(true);
    });

    it('lets me change my answer, and forgets the old suggestion', async () => {
      await reply('d', p, 'yes').expect(200);
      expect(answerOf(await one('a', p), 'd')).toMatchObject({ answer: 'yes', note: null, suggestDate: null, suggestStartMin: null, suggestEndMin: null });
      await reply('d', p, 'suggest', { date: TUE, startMin: h(15), endMin: h(16) }).expect(200); // and back again
    });

    it('needs a real, different time for a suggestion (400)', async () => {
      await reply('d', p, 'suggest').expect(400); // no time at all
      await reply('d', p, 'suggest', { date: MON, startMin: h(13), endMin: h(14) }).expect(400); // the same time
      await reply('d', p, 'suggest', { date: '2026-12-12', startMin: h(13), endMin: h(14) }).expect(400); // in the past
      await reply('d', p, 'suggest', { date: TUE, startMin: h(15), endMin: h(15, 10) }).expect(400); // too short
      await reply('d', p, 'maybe').expect(400); // not an answer
      await reply('d', p, 'yes', { note: 'x'.repeat(201) }).expect(400);
      await reply('d', p, 'yes', { note: 5 }).expect(400);
    });

    it('is only for invited friends: the organizer and strangers get 404', async () => {
      await reply('a', p, 'yes').expect(404);
      await reply('e', p, 'yes').expect(404);
      await reply('f', p, 'yes').expect(404);
      await agent.b.post('/group-pokes/not-an-id/reply').send({ answer: 'yes' }).expect(400);
    });

    it('does not let me say yes when I have class then (409), but I can say no', async () => {
      const q = await newPoke({ startMin: h(11, 30), endMin: h(12, 30) }); // b has BBB200 11:00-12:20
      const res = await reply('b', q, 'yes');
      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/BBB200/);
      await reply('b', q, 'suggest', { date: MON, startMin: h(12, 30), endMin: h(13, 30) }).expect(200);
      await reply('b', q, 'suggest', { date: MON, startMin: h(11, 30), endMin: h(12, 45) }).then((r) => expect(r.status).toBe(409)); // suggestions must fit too
      await reply('b', q, 'no').expect(200);
      await agent.a.post(`/group-pokes/${q}/cancel`).expect(200);
    });
  });

  describe('confirming and cancelling', () => {
    it('lets only the organizer confirm, and only when someone said yes', async () => {
      const q = await newPoke({ date: WED });
      await agent.b.post(`/group-pokes/${q}/confirm`).expect(403); // b was invited, but did not make it
      await agent.e.post(`/group-pokes/${q}/confirm`).expect(404);
      expect((await agent.a.post(`/group-pokes/${q}/confirm`)).status).toBe(409); // nobody said yes yet
      await reply('b', q, 'yes').expect(200);
      const done = await agent.a.post(`/group-pokes/${q}/confirm`).expect(200);
      expect(done.body.status).toBe('confirmed');
      expect((await notes('b')).some((m) => m.includes('confirmed the group poke'))).toBe(true);
      expect((await notes('c')).some((m) => m.includes('confirmed the group poke'))).toBe(false); // c has not said yes
      await agent.a.post(`/group-pokes/${q}/confirm`).expect(409); // already confirmed
      await reply('c', q, 'yes').expect(409); // closed: no more answers
    });

    it('lets the organizer cancel, and tells the friends who did not say no', async () => {
      const q = await newPoke({ date: WED, startMin: h(15), endMin: h(16) });
      await reply('c', q, 'no').expect(200);
      await agent.b.post(`/group-pokes/${q}/cancel`).expect(403);
      const res = await agent.a.post(`/group-pokes/${q}/cancel`).expect(200);
      expect(res.body.status).toBe('cancelled');
      expect((await notes('b')).some((m) => m.includes('cancelled the group poke'))).toBe(true);
      await agent.a.post(`/group-pokes/${q}/cancel`).expect(409);
      await reply('b', q, 'yes').expect(409);
      await agent.a.post(`/group-pokes/${q}/confirm`).expect(409);
    });

    it('can still cancel a confirmed plan', async () => {
      const q = await newPoke({ date: WED, startMin: h(16), endMin: h(17) });
      await reply('b', q, 'yes').expect(200);
      await agent.a.post(`/group-pokes/${q}/confirm`).expect(200);
      expect((await agent.a.post(`/group-pokes/${q}/cancel`).expect(200)).body.status).toBe('cancelled');
    });
  });

  describe('time passing', () => {
    afterEach(() => { clock.now = () => new Date(NOW); });

    it('closes a group poke whose start time has passed', async () => {
      const q = await newPoke({ date: TODAY, startMin: h(13), endMin: h(14) });
      clock.now = () => new Date('2026-12-13T08:00:00Z'); // 14:00 in Dhaka
      expect(await one('a', q)).toMatchObject({ expired: true, status: 'open' });
      const res = await reply('b', q, 'yes');
      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/passed/);
      await agent.a.post(`/group-pokes/${q}/confirm`).expect(409);
    });

    it('marks a confirmed plan as finished once it is over', async () => {
      const q = await newPoke({ date: TODAY, startMin: h(15), endMin: h(16) });
      await reply('b', q, 'yes').expect(200);
      await agent.a.post(`/group-pokes/${q}/confirm`).expect(200);
      expect(await one('a', q)).toMatchObject({ finished: false, status: 'confirmed' });
      clock.now = () => new Date('2026-12-13T11:00:00Z'); // 17:00 in Dhaka
      expect(await one('a', q)).toMatchObject({ finished: true });
    });
  });

  describe('rules about people', () => {
    it('stops answers after unfriending, and keeps the poke private', async () => {
      const q = await newPoke({ date: WED, startMin: h(10), endMin: h(11), friendIds: [id.c, id.d] });
      const link = (await agent.a.get('/friends').expect(200)).body.friends.find((f: any) => f.user.id === id.c);
      await agent.a.delete(`/friends/${link.friendshipId}`).expect(200);
      try {
        await reply('c', q, 'yes').then((r) => expect(r.status).toBe(403));
      } finally {
        await befriend('a', 'c'); // friends again for the other tests
      }
    });

    it('hides the poke of someone I blocked, and hides blocked people inside a poke', async () => {
      const q = await newPoke({ date: WED, startMin: h(12), endMin: h(13) });
      await agent.c.post('/blocks').send({ userId: id.a }).expect(201); // c blocks the organizer
      try {
        expect((await all('c')).map((x) => x.id)).not.toContain(q); // c no longer sees the poke of a
        expect(await all('a')).toEqual(expect.arrayContaining([expect.objectContaining({ id: q })]));
        expect((await one('a', q)).invitees.map((i: any) => i.person.id)).not.toContain(id.c); // and a no longer sees c inside the poke
        await reply('c', q, 'yes').then((r) => expect(r.status).toBe(403));
      } finally {
        await agent.c.delete(`/blocks/${id.a}`).expect(200);
      }
    });

    it('allows at most 5 waiting group pokes (409)', async () => {
      // a already has several open ones above: cancel them all, then fill the limit
      for (const x of await all('a')) if (x.iAmOrganizer && x.status !== 'cancelled') await agent.a.post(`/group-pokes/${x.id}/cancel`).expect(200);
      for (let i = 0; i < 5; i++) await newPoke({ date: WED, startMin: h(10 + i), endMin: h(10 + i, 45) });
      const res = await create('a', { date: WED, startMin: h(16), endMin: h(17) });
      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/5 group pokes/);
      const [first] = (await all('a')).filter((x) => x.status === 'open');
      await agent.a.post(`/group-pokes/${first.id}/cancel`).expect(200); // making room works
      await create('a', { date: WED, startMin: h(16), endMin: h(17) }).expect(201);
    });
  });
});
