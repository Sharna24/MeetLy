import { INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { FriendsService } from '../../controllers/services/friends.service';
import { GoogleProfile, GoogleVerifier } from '../../controllers/services/google-verifier.service';

const FAKE: Record<string, GoogleProfile> = {
  a: { sub: 'f-a', email: 'e2e-friends-a@g.bracu.ac.bd', emailVerified: true, name: 'Zzfriend Alpha' },
  b: { sub: 'f-b', email: 'e2e-friends-b@g.bracu.ac.bd', emailVerified: true, name: 'Zzfriend Bravo' },
  c: { sub: 'f-c', email: 'e2e-friends-c@g.bracu.ac.bd', emailVerified: true, name: 'Zzfriend Charlie' },
  d: { sub: 'f-d', email: 'e2e-friends-d@g.bracu.ac.bd', emailVerified: true, name: 'Zzfriend Delta' },
};
const fakeVerifier = {
  async verify(token: string) {
    if (!FAKE[token]) throw new UnauthorizedException('Invalid Google token');
    return FAKE[token];
  },
};

describe('Friends API', () => {
  let app: INestApplication;
  let db: DataSource;
  let friends: FriendsService;
  let a: ReturnType<typeof request.agent>;
  let b: ReturnType<typeof request.agent>;
  let c: ReturnType<typeof request.agent>;
  let d: ReturnType<typeof request.agent>;
  const id: Record<string, string> = {}; // user ids: id.a, id.b ...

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
    friends = app.get(FriendsService);
    await db.query(`DELETE FROM users WHERE email LIKE 'e2e-%'`);

    const agents: Record<string, ReturnType<typeof request.agent>> = {};
    for (const k of Object.keys(FAKE)) {
      agents[k] = request.agent(app.getHttpServer());
      const res = await agents[k].post('/auth/google').send({ credential: k }).expect(200);
      id[k] = res.body.user?.id ?? res.body.id;
    }
    ({ a, b, c, d } = agents as any);
  });

  afterAll(async () => {
    await db.query(`DELETE FROM users WHERE email LIKE 'e2e-%'`); // friendships go with their users
    await app.close();
  });

  const overview = async (who = a) => (await who.get('/friends').expect(200)).body;

  it('needs a login for every friends route (401)', async () => {
    const s = request(app.getHttpServer());
    const anyId = '00000000-0000-4000-8000-000000000000';
    await s.get('/friends').expect(401);
    await s.get('/friends/search?q=zz').expect(401);
    await s.post('/friends/requests').send({ userId: anyId }).expect(401);
    await s.post(`/friends/requests/${anyId}/accept`).expect(401);
    await s.delete(`/friends/requests/${anyId}`).expect(401);
    await s.delete(`/friends/${anyId}`).expect(401);
  });

  it('starts with nothing', async () => {
    expect(await overview()).toEqual({ friends: [], incoming: [], outgoing: [] });
  });

  describe('search', () => {
    it('needs at least 2 letters (400)', async () => {
      await a.get('/friends/search?q=z').expect(400);
      await a.get('/friends/search').expect(400);
    });

    it('finds people by name (any capitals) or by email, but never yourself', async () => {
      const byName = await a.get('/friends/search?q=ZZFRIEND').expect(200);
      expect(byName.body.people.map((p: any) => p.name).sort()).toEqual(['Zzfriend Bravo', 'Zzfriend Charlie', 'Zzfriend Delta']);
      const byEmail = await a.get('/friends/search?q=e2e-friends-c@').expect(200);
      expect(byEmail.body.people.map((p: any) => p.name)).toEqual(['Zzfriend Charlie']);
      expect(byEmail.body.people[0].relation).toBe('none');
    });

    it('shows only safe fields', async () => {
      const res = await a.get('/friends/search?q=bravo').expect(200);
      expect(Object.keys(res.body.people[0]).sort()).toEqual(['avatarUrl', 'department', 'email', 'ghostMode', 'id', 'linkId', 'name', 'relation', 'role']);
    });

    it('treats % and _ as plain letters, not as wildcards', async () => {
      expect((await a.get('/friends/search?q=%25%25').expect(200)).body.people).toEqual([]);
      expect((await a.get('/friends/search?q=zz_riend').expect(200)).body.people).toEqual([]);
    });

    it('does not list people who are not verified yet', async () => {
      await db.query(`UPDATE users SET "isVerified" = false WHERE email = 'e2e-friends-d@g.bracu.ac.bd'`);
      const res = await a.get('/friends/search?q=delta').expect(200);
      expect(res.body.people).toEqual([]);
      await db.query(`UPDATE users SET "isVerified" = true WHERE email = 'e2e-friends-d@g.bracu.ac.bd'`);
    });
  });

  describe('sending a request', () => {
    it('A asks B: A sees it as sent, B sees it as received', async () => {
      const res = await a.post('/friends/requests').send({ userId: id.b }).expect(201);
      expect(res.body.status).toBe('pending');
      const mine = await overview(a);
      expect(mine.outgoing).toHaveLength(1);
      expect(mine.outgoing[0].user).toMatchObject({ id: id.b, name: 'Zzfriend Bravo' });
      expect(mine.incoming).toHaveLength(0);
      const theirs = await overview(b);
      expect(theirs.incoming).toHaveLength(1);
      expect(theirs.incoming[0].user).toMatchObject({ id: id.a });
      expect(theirs.outgoing).toHaveLength(0);
    });

    it('search tells both sides about the pending request', async () => {
      const fromA = (await a.get('/friends/search?q=bravo').expect(200)).body.people[0];
      const fromB = (await b.get('/friends/search?q=alpha').expect(200)).body.people[0];
      expect(fromA.relation).toBe('request_sent');
      expect(fromB.relation).toBe('request_received');
      expect(fromA.linkId).toBe(fromB.linkId);
    });

    it('refuses: yourself (400), a stranger id (404), a bad id (400), a second request (409)', async () => {
      await a.post('/friends/requests').send({ userId: id.a }).expect(400);
      await a.post('/friends/requests').send({ userId: '00000000-0000-4000-8000-000000000000' }).expect(404);
      await a.post('/friends/requests').send({ userId: 'not-an-id' }).expect(400);
      await a.post('/friends/requests').send({}).expect(400);
      await a.post('/friends/requests').send({ userId: id.b }).expect(409);
    });
  });

  describe('answering a request', () => {
    it('the sender cannot accept their own request (403), and a stranger cannot even see it (404)', async () => {
      const linkId = (await overview(a)).outgoing[0].id;
      await a.post(`/friends/requests/${linkId}/accept`).expect(403);
      await c.post(`/friends/requests/${linkId}/accept`).expect(404);
      await c.delete(`/friends/requests/${linkId}`).expect(404);
      expect((await overview(a)).outgoing).toHaveLength(1); // still there
    });

    it('B accepts: both are now friends, and the request is gone', async () => {
      const linkId = (await overview(b)).incoming[0].id;
      const res = await b.post(`/friends/requests/${linkId}/accept`).expect(200);
      expect(res.body.status).toBe('accepted');
      for (const [who, other] of [[a, 'id.b'], [b, 'id.a']] as const) {
        const o = await overview(who);
        expect(o.friends).toHaveLength(1);
        expect(o.friends[0].user.id).toBe(other === 'id.b' ? id.b : id.a);
        expect(o.incoming).toHaveLength(0);
        expect(o.outgoing).toHaveLength(0);
      }
      await b.post(`/friends/requests/${linkId}/accept`).expect(409); // cannot accept twice
    });

    it('friends cannot send a request again (409), and search shows "friends"', async () => {
      await a.post('/friends/requests').send({ userId: id.b }).expect(409);
      await b.post('/friends/requests').send({ userId: id.a }).expect(409);
      expect((await a.get('/friends/search?q=bravo')).body.people[0].relation).toBe('friends');
    });

    it('the friends service answers "are they friends?" for other features', async () => {
      expect(await friends.areFriends(id.a, id.b)).toBe(true);
      expect(await friends.areFriends(id.b, id.a)).toBe(true);
      expect(await friends.areFriends(id.a, id.c)).toBe(false);
      expect(await friends.friendIds(id.a)).toEqual([id.b]);
    });

    it('declining removes the request, and the sender can try again later', async () => {
      await a.post('/friends/requests').send({ userId: id.c }).expect(201);
      const linkId = (await overview(c)).incoming[0].id;
      await c.delete(`/friends/requests/${linkId}`).expect(200);
      expect((await overview(c)).incoming).toHaveLength(0);
      expect((await overview(a)).outgoing).toHaveLength(0);
      await a.post('/friends/requests').send({ userId: id.c }).expect(201); // allowed again
    });

    it('the sender can cancel their own request', async () => {
      const linkId = (await overview(a)).outgoing[0].id;
      await a.delete(`/friends/requests/${linkId}`).expect(200);
      expect((await overview(c)).incoming).toHaveLength(0);
    });

    it('if C asks D and D asks C back, they become friends at once', async () => {
      await c.post('/friends/requests').send({ userId: id.d }).expect(201);
      const res = await d.post('/friends/requests').send({ userId: id.c }).expect(201);
      expect(res.body.status).toBe('accepted');
      expect((await overview(c)).friends.map((f: any) => f.user.id)).toEqual([id.d]);
      expect((await overview(d)).friends.map((f: any) => f.user.id)).toEqual([id.c]);
    });
  });

  describe('unfriending', () => {
    it('a stranger cannot unfriend two other people (404)', async () => {
      const linkId = (await overview(a)).friends[0].friendshipId;
      await c.delete(`/friends/${linkId}`).expect(404);
      expect((await overview(a)).friends).toHaveLength(1);
    });

    it('"decline" cannot be used on a friendship, and "unfriend" cannot be used on a request (409)', async () => {
      const linkId = (await overview(a)).friends[0].friendshipId;
      await a.delete(`/friends/requests/${linkId}`).expect(409);
      await a.post('/friends/requests').send({ userId: id.c }).expect(201);
      const reqId = (await overview(a)).outgoing[0].id;
      await a.delete(`/friends/${reqId}`).expect(409);
      await a.delete(`/friends/requests/${reqId}`).expect(200);
    });

    it('either friend can unfriend; both lists are empty afterwards', async () => {
      const linkId = (await overview(b)).friends[0].friendshipId;
      await b.delete(`/friends/${linkId}`).expect(200);
      expect((await overview(a)).friends).toEqual([]);
      expect((await overview(b)).friends).toEqual([]);
      expect(await friends.areFriends(id.a, id.b)).toBe(false);
    });
  });

  it('deleting a user removes their friendships too', async () => {
    expect((await overview(c)).friends).toHaveLength(1);
    await db.query(`DELETE FROM users WHERE email = 'e2e-friends-d@g.bracu.ac.bd'`);
    expect((await overview(c)).friends).toEqual([]);
  });
});