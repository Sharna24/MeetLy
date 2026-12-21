import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource, In } from 'typeorm';
import { AppModule } from '../src/app.module';
import { CheckIn } from '../../models/entities/check-in.entity';
import { Friendship } from '../../models/entities/friendship.entity';
import { User } from '../../models/entities/user.entity';
import cookieParser from 'cookie-parser'; 


const COOKIE_NAME = 'token';

describe('Campus location sharing', () => {
  let app: INestApplication;
  let db: DataSource;
  let jwt: JwtService;
  let alice: User; // the one who checks in
  let bob: User;   // alice's friend
  let carol: User; // not a friend

  // Mint a login token directly, so these tests don't depend on Google login.
  const as = (u: User) => `${COOKIE_NAME}=${jwt.sign({ sub: u.id })}`;
  const checkIn = (u: User, body: object) =>
    request(app.getHttpServer()).put('/location/me').set('Cookie', as(u)).send(body);

  beforeAll(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
    process.env.DATABASE_URL =
      process.env.DATABASE_URL || 'postgres://meetly:meetly@localhost:5432/meetly';
    process.env.STUDENT_DOMAIN = 'g.bracu.ac.bd';

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true })); // copy your main.ts pipes here
    await app.init();

    db = app.get(DataSource);
    jwt = app.get(JwtService, { strict: false });

    const users = db.getRepository(User);
    const make = (name: string) =>
      users.save(users.create({ email: `e2e-loc-${name}@g.bracu.ac.bd`, name, profileComplete: true }));
    [alice, bob, carol] = [await make('alice'), await make('bob'), await make('carol')];

    // alice and bob are accepted friends. carol is nobody's friend.
    const friendships = db.getRepository(Friendship);
    await friendships.save(friendships.create({ requester: alice, addressee: bob, status: 'accepted' }));
  }, 30000);

  afterAll(async () => {
    // Deleting the users also removes their friendships and check-ins (ON DELETE CASCADE).
    await db?.query(`DELETE FROM users WHERE email LIKE 'e2e-loc-%'`);
    await app?.close();
  });

  beforeEach(async () => {
  await db.getRepository(CheckIn).delete({ userId: In([alice.id, bob.id, carol.id]) });
  await db.getRepository(User).update(alice.id, { ghostMode: false });
});

  // ---------- access and validation ----------

  it('blocks all location routes when not logged in (401)', async () => {
    const server = app.getHttpServer();
    await request(server).get('/location/me').expect(401);
    await request(server).put('/location/me').send({}).expect(401);
    await request(server).get('/location/friends').expect(401);
  });

  it('lists the campus buildings', async () => {
    const res = await request(app.getHttpServer()).get('/location/buildings').set('Cookie', as(alice)).expect(200);
    expect(res.body.length).toBeGreaterThan(0);
    expect(res.body[0]).toHaveProperty('id');
    expect(res.body[0]).toHaveProperty('name');
  });

  it('rejects a building that is not on the list (400)', async () => {
    await checkIn(alice, { building: 'moon-base', durationMinutes: 60 }).expect(400);
  });

  it('rejects durations that are too short or too long (400)', async () => {
    await checkIn(alice, { building: 'library', durationMinutes: 5 }).expect(400);
    await checkIn(alice, { building: 'library', durationMinutes: 1000 }).expect(400);
  });

  // ---------- checking in ----------

  it('checks in and sets the expiry from the duration', async () => {
    const res = await checkIn(alice, { building: 'library', room: 'Study room 3', durationMinutes: 60 }).expect(200);

    expect(res.body.checkIn.building).toBe('library');
    expect(res.body.checkIn.room).toBe('Study room 3');

    const minutesLeft = (new Date(res.body.checkIn.expiresAt).getTime() - Date.now()) / 60_000;
    expect(minutesLeft).toBeGreaterThan(59);
    expect(minutesLeft).toBeLessThanOrEqual(60);
  });

  it('replaces the old check-in instead of adding a second one', async () => {
    await checkIn(alice, { building: 'library', durationMinutes: 60 }).expect(200);
    await checkIn(alice, { building: 'cafeteria', durationMinutes: 30 }).expect(200);

    expect(await db.getRepository(CheckIn).countBy({ userId: alice.id })).toBe(1);

    const res = await request(app.getHttpServer()).get('/location/me').set('Cookie', as(alice)).expect(200);
    expect(res.body.checkIn.building).toBe('cafeteria');
  });

  it('stops sharing on DELETE', async () => {
    await checkIn(alice, { building: 'library', durationMinutes: 60 }).expect(200);
    await request(app.getHttpServer()).delete('/location/me').set('Cookie', as(alice)).expect(204);

    const res = await request(app.getHttpServer()).get('/location/me').set('Cookie', as(alice)).expect(200);
    expect(res.body.checkIn).toBeNull();
  });

  // ---------- who can see it ----------

  it('shows a check-in to a friend, without private fields', async () => {
    await checkIn(alice, { building: 'library', durationMinutes: 60 }).expect(200);

    const res = await request(app.getHttpServer()).get('/location/friends').set('Cookie', as(bob)).expect(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].user.id).toBe(alice.id);
    expect(res.body[0].building).toBe('library');
    expect(res.body[0].user).not.toHaveProperty('email');
  });

  it('hides a check-in from someone who is not a friend', async () => {
    await checkIn(alice, { building: 'library', durationMinutes: 60 }).expect(200);

    const res = await request(app.getHttpServer()).get('/location/friends').set('Cookie', as(carol)).expect(200);
    expect(res.body).toEqual([]);
  });

  it('hides a check-in once it has expired', async () => {
    await db.getRepository(CheckIn).insert({
      userId: alice.id,
      building: 'library',
      room: null,
      createdAt: new Date(Date.now() - 2 * 3600_000),
      expiresAt: new Date(Date.now() - 60_000), // expired one minute ago
    });

    const mine = await request(app.getHttpServer()).get('/location/me').set('Cookie', as(alice)).expect(200);
    expect(mine.body.checkIn).toBeNull();

    const seen = await request(app.getHttpServer()).get('/location/friends').set('Cookie', as(bob)).expect(200);
    expect(seen.body).toEqual([]);
  });

  // ---------- ghost mode ----------
    const setGhost = (u: User, on: boolean) => db.getRepository(User).update(u.id, { ghostMode: on });
    const friendsSeenBy = (u: User) =>
    request(app.getHttpServer()).get('/location/friends').set('Cookie', as(u)).expect(200);

    it('hides a ghost-mode user from friends, even with an active check-in', async () => {
    await checkIn(alice, { building: 'library', durationMinutes: 60 }).expect(200);
    await setGhost(alice, true);

    expect((await friendsSeenBy(bob)).body).toEqual([]);
    });

    it('blocks new check-ins while ghost mode is on (403)', async () => {
    await setGhost(alice, true);
    await checkIn(alice, { building: 'library', durationMinutes: 60 }).expect(403);
    expect(await db.getRepository(CheckIn).countBy({ userId: alice.id })).toBe(0);
    });

    it('shows the check-in to friends again once ghost mode is turned off', async () => {
    await checkIn(alice, { building: 'library', durationMinutes: 60 }).expect(200);
    await setGhost(alice, true);
    await setGhost(alice, false);

    const res = await friendsSeenBy(bob);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].user.id).toBe(alice.id);
    });

    it('tells a ghost-mode user that their check-in is hidden', async () => {
    await checkIn(alice, { building: 'library', durationMinutes: 60 }).expect(200);
    await setGhost(alice, true);

    const res = await request(app.getHttpServer()).get('/location/me').set('Cookie', as(alice)).expect(200);
    expect(res.body.checkIn).not.toBeNull();
    expect(res.body.hiddenByGhostMode).toBe(true);
    });

    it('still lets a ghost-mode user stop sharing (204)', async () => {
    await checkIn(alice, { building: 'library', durationMinutes: 60 }).expect(200);
    await setGhost(alice, true);

    await request(app.getHttpServer()).delete('/location/me').set('Cookie', as(alice)).expect(204);
    expect(await db.getRepository(CheckIn).countBy({ userId: alice.id })).toBe(0);
    });

});
