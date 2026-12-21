import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { Friendship } from '../src/models/friendship.entity';
import { SosAlert } from '../src/models/sos-alert.entity';
import { SosResponse } from '../src/models/sos-response.entity';
import { User } from '../src/models/user.entity';
import cookieParser from 'cookie-parser';

const COOKIE_NAME =  'token'; 

jest.setTimeout(20000);

describe('SOS: trusted friends and emergency alerts', () => {
  let app: INestApplication;
  let db: DataSource;
  let jwt: JwtService;
  let counter = 0;

  // ---------- helpers ----------

  const as = (u: User) => `${COOKIE_NAME}=${jwt.sign({ sub: u.id })}`;
  const http = () => request(app.getHttpServer());
  const token = (u: User) => jwt.sign({ sub: u.id });
    const get = (u: User, path: string) => http().get(path).set('Authorization', `Bearer ${token(u)}`);
    const post = (u: User, path: string, body: object = {}) =>
    http().post(path).set('Authorization', `Bearer ${token(u)}`).send(body);
    const put = (u: User, path: string, body: object = {}) =>
    http().put(path).set('Authorization', `Bearer ${token(u)}`).send(body);
    const del = (u: User, path: string) => http().delete(path).set('Authorization', `Bearer ${token(u)}`);

  // Every test makes its own users, so tests never depend on each other's leftovers.
  const makeUser = (name: string) => {
    const users = db.getRepository(User);
    counter += 1;
    return users.save(
      users.create({
        email: `e2e-sos-${name}-${Date.now()}-${counter}@g.bracu.ac.bd`,
        name,
        profileComplete: true,
      }),
    );
  };

  // The only helper that touches the Friendship entity. Adapt it if your entity differs.
  const befriend = async (a: User, b: User) => {
    const friendships = db.getRepository(Friendship);
    await friendships.save(friendships.create({ requester: a, addressee: b, status: 'accepted' }));
  };

  const trust = (owner: User, friend: User) => post(owner, '/sos/trusted', { userId: friend.id }).expect(201);

  const alertsInDb = (u: User) => db.getRepository(SosAlert).findBy({ userId: u.id });

  /**
   * alice: the person who may send an SOS
   * bob:   alice's friend, and a trusted friend
   * carol: alice's friend, NOT trusted
   * dave:  not a friend of anyone
   */
  const scenario = async () => {
    const alice = await makeUser('alice');
    const bob = await makeUser('bob');
    const carol = await makeUser('carol');
    const dave = await makeUser('dave');
    await befriend(alice, bob);
    await befriend(alice, carol);
    await trust(alice, bob);
    return { alice, bob, carol, dave };
  };

  const HERE = { latitude: 23.78, longitude: 90.4, accuracy: 12 };

  // ---------- setup and cleanup ----------

  beforeAll(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
    process.env.DATABASE_URL =
      process.env.DATABASE_URL || 'postgres://meetly:meetly@localhost:5432/meetly';
    process.env.STUDENT_DOMAIN = 'g.bracu.ac.bd';

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.use((req: any, _res: any, next: () => void) => {
      console.log('COOKIE HEADER:', req.headers.cookie, '| PARSED:', req.cookies);
      next();
    });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true })); // copy your main.ts pipes here
    await app.init();

    db = app.get(DataSource);
    jwt = app.get(JwtService, { strict: false });

    await db.query(`DELETE FROM users WHERE email LIKE 'e2e-sos-%'`); // leftovers from an aborted run
  }, 30000);

  afterAll(async () => {
    // Cascades remove friendships, trusted contacts, alerts and responses.
    await db?.query(`DELETE FROM users WHERE email LIKE 'e2e-sos-%'`);
    await app?.close();
  });

  // ---------- access ----------

  it('blocks all SOS routes when not logged in (401)', async () => {
    await http().get('/sos/trusted').expect(401);
    await http().post('/sos/alerts').send({}).expect(401);
    await http().get('/sos/alerts/incoming').expect(401);
  });

  // ---------- 1. triggering ----------

  describe('1. triggering an alert', () => {
    it('returns 400 when the user has no trusted friends', async () => {
      const alice = await makeUser('alice');

      await post(alice, '/sos/alerts', HERE).expect(400);
      expect(await alertsInDb(alice)).toHaveLength(0);
    });
      it('DEBUG login', async () => {
    const user = await makeUser('debug');
    const res = await get(user, '/sos/trusted');
    console.log('STATUS', res.status, 'BODY', JSON.stringify(res.body));
    });

    it('still sends the alert when GPS is unavailable (no coordinates)', async () => {
      const { alice, bob } = await scenario();

      const res = await post(alice, '/sos/alerts', {}).expect(201);
      expect(res.body.alert.latitude).toBeNull();

      const seen = await get(bob, '/sos/alerts/incoming').expect(200);
      expect(seen.body).toHaveLength(1);
    });

    it('rejects a latitude without a longitude (400)', async () => {
      const { alice } = await scenario();
      await post(alice, '/sos/alerts', { latitude: 23.78 }).expect(400);
    });
  });

  // ---------- 2. trusted friends ----------

  describe('2. choosing trusted friends', () => {
    it('rejects adding a non-friend (400)', async () => {
      const alice = await makeUser('alice');
      const stranger = await makeUser('stranger');

      await post(alice, '/sos/trusted', { userId: stranger.id }).expect(400);

      const list = await get(alice, '/sos/trusted').expect(200);
      expect(list.body).toEqual([]);
    });

    it('rejects adding yourself (400)', async () => {
      const alice = await makeUser('alice');
      await post(alice, '/sos/trusted', { userId: alice.id }).expect(400);
    });

    it('allows five trusted friends and rejects the sixth (400)', async () => {
      const alice = await makeUser('alice');
      const friends: User[] = [];
      for (let i = 1; i <= 6; i++) {
        const f = await makeUser(`friend${i}`);
        await befriend(alice, f);
        friends.push(f);
      }

      for (const f of friends.slice(0, 5)) await trust(alice, f);
      await post(alice, '/sos/trusted', { userId: friends[5].id }).expect(400);

      const list = await get(alice, '/sos/trusted').expect(200);
      expect(list.body).toHaveLength(5);
    });

    it('adding the same friend twice does not create a duplicate', async () => {
      const { alice, bob } = await scenario(); // bob is already trusted
      await trust(alice, bob);

      const list = await get(alice, '/sos/trusted').expect(200);
      expect(list.body).toHaveLength(1);
    });
  });

  // ---------- 3. one active alert ----------

  describe('3. one active alert per user', () => {
    it('triggering twice leaves one active alert', async () => {
      const { alice } = await scenario();

      const first = await post(alice, '/sos/alerts', HERE).expect(201);
      const second = await post(alice, '/sos/alerts', HERE).expect(201);

      expect(second.body.alert.id).toBe(first.body.alert.id);
      expect(await db.getRepository(SosAlert).countBy({ userId: alice.id, status: 'active' })).toBe(1);
    });

    it('survives two taps at the same moment', async () => {
      const { alice } = await scenario();

      const [a, b] = await Promise.all([post(alice, '/sos/alerts', HERE), post(alice, '/sos/alerts', HERE)]);

      expect([a.status, b.status]).toEqual([201, 201]);
      expect(await db.getRepository(SosAlert).countBy({ userId: alice.id, status: 'active' })).toBe(1);
    });
  });

  // ---------- 4. who sees the alert ----------

  describe('4. who receives the alert', () => {
    it('shows it to a trusted friend, but not to a friend who is not trusted', async () => {
      const { alice, bob, carol, dave } = await scenario();
      await post(alice, '/sos/alerts', HERE).expect(201);

      const bobSees = await get(bob, '/sos/alerts/incoming').expect(200);
      expect(bobSees.body).toHaveLength(1);
      expect(bobSees.body[0].user.id).toBe(alice.id);
      expect(bobSees.body[0].latitude).toBeCloseTo(HERE.latitude);
      expect(bobSees.body[0].longitude).toBeCloseTo(HERE.longitude);
      expect(bobSees.body[0].iAmOnMyWay).toBe(false);
      expect(bobSees.body[0].user).not.toHaveProperty('email');

      expect((await get(carol, '/sos/alerts/incoming').expect(200)).body).toEqual([]);
      expect((await get(dave, '/sos/alerts/incoming').expect(200)).body).toEqual([]);
    });

    it('shows the newest location after an update', async () => {
      const { alice, bob } = await scenario();
      await post(alice, '/sos/alerts', HERE).expect(201);

      await put(alice, '/sos/alerts/active/location', { latitude: 23.79, longitude: 90.41 }).expect(204);

      const res = await get(bob, '/sos/alerts/incoming').expect(200);
      expect(res.body[0].latitude).toBeCloseTo(23.79);
      expect(res.body[0].longitude).toBeCloseTo(90.41);
    });

    it('still reaches trusted friends when the sender is in ghost mode', async () => {
      // Needs the ghostMode column from your teammate. Delete this test if it is not merged yet.
      const { alice, bob } = await scenario();
      await db.query(`UPDATE users SET "ghostMode" = true WHERE id = $1`, [alice.id]);

      await post(alice, '/sos/alerts', HERE).expect(201);

      const res = await get(bob, '/sos/alerts/incoming').expect(200);
      expect(res.body).toHaveLength(1);
    });
  });

  // ---------- 5. unfriending ----------

  describe('5. unfriending', () => {
    it('stops a former trusted friend from seeing the alert', async () => {
      const { alice, bob } = await scenario();
      await post(alice, '/sos/alerts', HERE).expect(201);
      expect((await get(bob, '/sos/alerts/incoming').expect(200)).body).toHaveLength(1);

      // Unfriend through the API, the way a user would.
      const friends = await get(alice, '/friends').expect(200);
      const link = friends.body.find((f: { user: { id: string } }) => f.user.id === bob.id);
      await del(alice, `/friends/${link.friendshipId}`).expect(200);

      expect((await get(bob, '/sos/alerts/incoming').expect(200)).body).toEqual([]);
      expect((await get(alice, '/sos/trusted').expect(200)).body).toEqual([]);
      await post(bob, `/sos/alerts/${(await alertsInDb(alice))[0].id}/respond`).expect(404);
    });

    it('refuses to send a new alert when the only trusted friend is gone (400)', async () => {
      const { alice, bob } = await scenario();
      const friends = await get(alice, '/friends').expect(200);
      const link = friends.body.find((f: { user: { id: string } }) => f.user.id === bob.id);
      await del(alice, `/friends/${link.friendshipId}`).expect(200);

      await post(alice, '/sos/alerts', HERE).expect(400);
    });
  });

  // ---------- 6. responding ----------

  describe('6. responding "on my way"', () => {
    it('works for a trusted friend and is visible to both sides', async () => {
      const { alice, bob } = await scenario();
      const created = await post(alice, '/sos/alerts', HERE).expect(201);
      const alertId = created.body.alert.id;

      const res = await post(bob, `/sos/alerts/${alertId}/respond`).expect(200);
      expect(res.body.iAmOnMyWay).toBe(true);

      const bobSees = await get(bob, '/sos/alerts/incoming').expect(200);
      expect(bobSees.body[0].iAmOnMyWay).toBe(true);

      const aliceSees = await get(alice, '/sos/alerts/active').expect(200);
      expect(aliceSees.body.alert.responders).toHaveLength(1);
      expect(aliceSees.body.alert.responders[0].user.id).toBe(bob.id);
    });

    it('is safe to repeat: it does not create a second reply', async () => {
      const { alice, bob } = await scenario();
      const alertId = (await post(alice, '/sos/alerts', HERE).expect(201)).body.alert.id;

      await post(bob, `/sos/alerts/${alertId}/respond`).expect(200);
      await post(bob, `/sos/alerts/${alertId}/respond`).expect(200);

      expect(await db.getRepository(SosResponse).countBy({ alertId })).toBe(1);
    });

    it('returns 404 for anyone who is not a trusted friend', async () => {
      const { alice, carol, dave } = await scenario();
      const alertId = (await post(alice, '/sos/alerts', HERE).expect(201)).body.alert.id;

      await post(carol, `/sos/alerts/${alertId}/respond`).expect(404); // friend, not trusted
      await post(dave, `/sos/alerts/${alertId}/respond`).expect(404); // stranger
      await post(alice, `/sos/alerts/${alertId}/respond`).expect(404); // the sender herself
      expect(await db.getRepository(SosResponse).countBy({ alertId })).toBe(0);
    });

    it('returns 404 for an unknown alert, and 400 for a malformed id', async () => {
      const { bob } = await scenario();
      await post(bob, '/sos/alerts/00000000-0000-4000-8000-000000000000/respond').expect(404);
      await post(bob, '/sos/alerts/not-a-uuid/respond').expect(400);
    });
  });

  // ---------- 7. marking safe ----------

  describe('7. marking safe', () => {
    it('removes the alert from /incoming and erases the coordinates', async () => {
      const { alice, bob } = await scenario();
      await post(alice, '/sos/alerts', HERE).expect(201);
      expect((await get(bob, '/sos/alerts/incoming').expect(200)).body).toHaveLength(1);

      await post(alice, '/sos/alerts/active/safe').expect(204);

      expect((await get(bob, '/sos/alerts/incoming').expect(200)).body).toEqual([]);
      expect((await get(alice, '/sos/alerts/active').expect(200)).body.alert).toBeNull();

      const [row] = await alertsInDb(alice);
      expect(row.status).toBe('safe');
      expect(row.latitude).toBeNull();
      expect(row.longitude).toBeNull();
      expect(row.accuracy).toBeNull();
      expect(row.resolvedAt).not.toBeNull();
    });

    it('is safe to call twice, and a new alert can be sent afterwards', async () => {
      const { alice } = await scenario();
      await post(alice, '/sos/alerts', HERE).expect(201);

      await post(alice, '/sos/alerts/active/safe').expect(204);
      await post(alice, '/sos/alerts/active/safe').expect(204);

      await post(alice, '/sos/alerts', HERE).expect(201);
      expect(await db.getRepository(SosAlert).countBy({ userId: alice.id, status: 'active' })).toBe(1);
      expect(await alertsInDb(alice)).toHaveLength(2); // one finished, one active
    });

    it('rejects a reply to an alert that is already resolved (404)', async () => {
      const { alice, bob } = await scenario();
      const alertId = (await post(alice, '/sos/alerts', HERE).expect(201)).body.alert.id;
      await post(alice, '/sos/alerts/active/safe').expect(204);

      await post(bob, `/sos/alerts/${alertId}/respond`).expect(404);
    });
  });

  // ---------- 8. location updates ----------

  describe('8. location updates', () => {
    it('returns 404 when there is no active alert', async () => {
      const alice = await makeUser('alice');
      await put(alice, '/sos/alerts/active/location', { latitude: 23.8, longitude: 90.4 }).expect(404);
    });

    it('returns 404 after the user marked themselves safe', async () => {
      const { alice } = await scenario();
      await post(alice, '/sos/alerts', HERE).expect(201);
      await post(alice, '/sos/alerts/active/safe').expect(204);

      await put(alice, '/sos/alerts/active/location', { latitude: 23.8, longitude: 90.4 }).expect(404);
    });

    it('rejects impossible coordinates (400)', async () => {
      const { alice } = await scenario();
      await post(alice, '/sos/alerts', HERE).expect(201);

      await put(alice, '/sos/alerts/active/location', { latitude: 200, longitude: 90.4 }).expect(400);
      await put(alice, '/sos/alerts/active/location', { latitude: 23.8 }).expect(400);
    });
  });
});