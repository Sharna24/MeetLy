import { INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { addDays, nowInZone } from '../src/common/dates';
import { POKE_TIMEZONE } from '../src/config/poke.config';
import { GoogleProfile, GoogleVerifier } from '../../controllers/services/google-verifier.service';
import { routineAccess } from '../../controllers/services/visibility.service';

// R4 Routine sharing: share with all friends, picked friends or nobody,
// showing the classes themselves or only busy/free.
const FAKE: Record<string, GoogleProfile> = {
  owner: { sub: 'rs-owner', email: 'e2e-share-owner@g.bracu.ac.bd', emailVerified: true, name: 'Zzshare Owner' },
  b: { sub: 'rs-b', email: 'e2e-share-b@g.bracu.ac.bd', emailVerified: true, name: 'Zzshare Bravo' },
  c: { sub: 'rs-c', email: 'e2e-share-c@g.bracu.ac.bd', emailVerified: true, name: 'Zzshare Charlie' },
  stranger: { sub: 'rs-s', email: 'e2e-share-stranger@g.bracu.ac.bd', emailVerified: true, name: 'Zzshare Stranger' },
};
const fakeVerifier = {
  async verify(token: string) {
    if (!FAKE[token]) throw new UnauthorizedException('Invalid Google token');
    return FAKE[token];
  },
};

const h = (hour: number, min = 0) => hour * 60 + min;

describe('Routine sharing (R4)', () => {
  let app: INestApplication;
  let db: DataSource;
  const agent: Record<string, ReturnType<typeof request.agent>> = {};
  const id: Record<string, string> = {};
  let tomorrow = '';

  const sharing = () => agent.owner.patch('/users/me/routine-sharing');
  const view = (who: string) => agent[who].get(`/routine/friends/${id.owner}`);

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
    await db.query(`DELETE FROM users WHERE email LIKE 'e2e-share-%'`);

    for (const k of Object.keys(FAKE)) {
      agent[k] = request.agent(app.getHttpServer());
      id[k] = (await agent[k].post('/auth/google').send({ credential: k }).expect(200)).body.id;
    }
    // The owner is friends with B and C, not with the stranger.
    for (const friend of ['b', 'c']) {
      await agent.owner.post('/friends/requests').send({ userId: id[friend] }).expect(201);
      const incoming = (await agent[friend].get('/friends').expect(200)).body.incoming[0].id;
      await agent[friend].post(`/friends/requests/${incoming}/accept`).expect(200);
    }
    await agent.owner.post('/routine/entries').send({
      courseCode: 'CSE470', section: '06', room: '09G-31T', type: 'class', days: ['SUN'], startMin: h(9, 30), endMin: h(10, 50),
    }).expect(201);
    tomorrow = addDays(nowInZone(POKE_TIMEZONE).date, 1);
  });

  afterAll(async () => {
    await db.query(`DELETE FROM users WHERE email LIKE 'e2e-share-%'`);
    await app.close();
  });

  it('the rule itself: all friends, picked friends or nobody; busy/free or details', () => {
    const owner = (v: 'friends' | 'selected' | 'nobody', d: 'busy' | 'details', list: string[] = []) =>
      ({ id: 'o', routineVisibility: v, routineDetail: d, routineSharedWith: list });
    expect(routineAccess(owner('friends', 'busy'), 'x')).toBe('busy');
    expect(routineAccess(owner('friends', 'details'), 'x')).toBe('details');
    expect(routineAccess(owner('selected', 'details', ['x']), 'x')).toBe('details');
    expect(routineAccess(owner('selected', 'details', ['y']), 'x')).toBe('none');
    expect(routineAccess(owner('nobody', 'details'), 'x')).toBe('none');
    expect(routineAccess(owner('nobody', 'busy'), 'o')).toBe('details'); // you always see your own
  });

  it('starts as "all friends, busy/free only", and needs a login', async () => {
    await request(app.getHttpServer()).get('/users/me/routine-sharing').expect(401);
    await request(app.getHttpServer()).get(`/routine/friends/${id.owner}`).expect(401);
    expect((await agent.owner.get('/users/me/routine-sharing').expect(200)).body)
      .toEqual({ visibility: 'friends', detail: 'busy', friendIds: [] });
  });

  it('by default a friend sees when you are busy or free, but never the class itself', async () => {
    const r = (await view('b').expect(200)).body;
    expect(r).toMatchObject({ access: 'busy', person: { id: id.owner } });
    expect(r.busy).toEqual([{ dayOfWeek: 'SUN', startMin: h(9, 30), endMin: h(10, 50) }]);
    expect(r.entries).toEqual([]);
    expect(JSON.stringify(r)).not.toMatch(/CSE470|09G-31T/);
    expect(r.slots).toContainEqual({ day: 'SUN', startMin: h(8), endMin: h(9, 30) });
  });

  it('with "show class details" a friend also sees the course, section and room', async () => {
    await sharing().send({ detail: 'details' }).expect(200);
    const r = (await view('b').expect(200)).body;
    expect(r.access).toBe('details');
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0]).toMatchObject({ courseCode: 'CSE470', section: '06', room: '09G-31T', dayOfWeek: 'SUN' });
  });

  it('only friends can look, and the settings are checked before saving', async () => {
    await view('stranger').expect(403);
    await agent.b.get('/routine/friends/00000000-0000-4000-8000-000000000000').expect(404);
    await sharing().send({}).expect(400);
    await sharing().send({ visibility: 'everyone' }).expect(400);
    await sharing().send({ friendIds: ['not-an-id'] }).expect(400);
    const notFriend = await sharing().send({ visibility: 'selected', friendIds: [id.stranger] }).expect(400);
    expect(notFriend.body.message).toMatch(/only share your routine with your friends/);
    // Nothing was saved by the refused requests.
    expect((await agent.owner.get('/users/me/routine-sharing').expect(200)).body.visibility).toBe('friends');
  });

  it('"selected friends": only the friends you pick can see it', async () => {
    const res = await sharing().send({ visibility: 'selected', friendIds: [id.b, id.b] }).expect(200);
    expect(res.body).toEqual({ visibility: 'selected', detail: 'details', friendIds: [id.b] });
    await view('b').expect(200);
    const blocked = await view('c').expect(403);
    expect(blocked.body.message).toMatch(/keeps their routine private/);
  });

  it('"nobody": also hidden from Home, Find a time and pokes', async () => {
    await sharing().send({ visibility: 'nobody' }).expect(200);
    await view('b').expect(403);

    const now = (await agent.b.get('/availability/now').expect(200)).body;
    expect(now.notSharedCount).toBe(1);
    expect([...now.free, ...now.later].map((x: any) => x.person.id)).not.toContain(id.owner);

    const together = (await agent.b.get('/availability/together').query({ friendIds: id.owner, date: tomorrow }).expect(200)).body;
    expect(together.notShared.map((p: any) => p.id)).toEqual([id.owner]);
    expect(together.people).toEqual([]);

    const free = await agent.b.get(`/pokes/free-with/${id.owner}`).query({ date: tomorrow }).expect(403);
    expect(free.body.message).toMatch(/keeps their routine private/);
    const poke = await agent.b.post('/pokes')
      .send({ friendId: id.owner, motive: 'Lunch?', date: tomorrow, startMin: h(12), endMin: h(13) }).expect(403);
    expect(poke.body.message).toMatch(/keeps their routine private/);
  });

  it('back to "all friends" shows it again, and Ghost Mode still hides everything', async () => {
    await sharing().send({ visibility: 'friends', detail: 'busy' }).expect(200);
    await view('b').expect(200);
    await view('c').expect(200);

    await agent.owner.patch('/users/me/privacy').send({ ghostMode: true }).expect(200);
    const ghost = await view('b').expect(403);
    expect(ghost.body.message).toMatch(/Ghost Mode/);
    await agent.owner.patch('/users/me/privacy').send({ ghostMode: false }).expect(200);
    await view('b').expect(200);
  });

  it('unfriending removes someone from "selected friends", so re-friending does not bring access back', async () => {
    await sharing().send({ visibility: 'selected', friendIds: [id.c] }).expect(200);
    const link = (await agent.owner.get('/friends').expect(200)).body.friends.find((f: any) => f.user.id === id.c).friendshipId;
    await agent.owner.delete(`/friends/${link}`).expect(200);
    await agent.c.post('/friends/requests').send({ userId: id.owner }).expect(201);
    const incoming = (await agent.owner.get('/friends').expect(200)).body.incoming[0].id;
    await agent.owner.post(`/friends/requests/${incoming}/accept`).expect(200);
    await view('c').expect(403);
    const [row] = await db.query(`SELECT "routineSharedWith" FROM users WHERE id = $1`, [id.owner]);
    expect(JSON.parse(row.routineSharedWith)).toEqual([]);
  });
});
