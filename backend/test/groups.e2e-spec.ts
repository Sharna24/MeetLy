import { INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { SocketIoAdapter } from '../src/common/socket-io.adapter';
import { GoogleProfile, GoogleVerifier } from '../../controllers/services/google-verifier.service';

const names = ['a', 'b', 'c', 'd', 'e', 'f', 'g'] as const;
const FAKE: Record<string, GoogleProfile> = {};
for (const k of names) {
  FAKE[k] = { sub: `gc-${k}`, email: `e2e-group-${k}@g.bracu.ac.bd`, emailVerified: true, name: `Zzgroup ${k.toUpperCase()}` };
}
const fakeVerifier = {
  async verify(token: string) {
    if (!FAKE[token]) throw new UnauthorizedException('Invalid Google token');
    return FAKE[token];
  },
};

// F18: group chat.
describe('Group chat (F18)', () => {
  let app: INestApplication;
  let db: DataSource;
  let port: number;
  const agent: Record<string, ReturnType<typeof request.agent>> = {};
  const id: Record<string, string> = {};
  const token: Record<string, string> = {};
  let gid: string; // the main group: a (owner), b, c

  const befriend = async (from: string, to: string) => {
    await agent[from].post('/friends/requests').send({ userId: id[to] }).expect(201);
    const incoming = (await agent[to].get('/friends').expect(200)).body.incoming[0].id;
    await agent[to].post(`/friends/requests/${incoming}/accept`).expect(200);
  };
  const make = async (who: string, name: string, members: string[]) =>
    agent[who].post('/groups').send({ name, memberIds: members.map((m) => id[m]) });
  const say = (who: string, group: string, body: string) => agent[who].post(`/groups/${group}/messages`).send({ body });
  const thread = async (who: string, group: string, before?: string) =>
    (await agent[who].get(`/groups/${group}/messages${before ? `?before=${before}` : ''}`).expect(200)).body;
  const list = async (who: string) => (await agent[who].get('/groups').expect(200)).body;
  const unread = async (who: string) => (await agent[who].get('/groups/unread').expect(200)).body.unread as number;
  const bodies = (t: any) => t.messages.map((m: any) => m.body);

  beforeAll(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
    process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://meetly:meetly@localhost:5432/meetly';
    process.env.STUDENT_DOMAIN = 'g.bracu.ac.bd';
    process.env.FACULTY_DOMAIN = 'bracu.ac.bd';
    process.env.CURRENT_SEMESTER = 'FALL 2026';
    process.env.NODE_ENV = 'test';
    delete process.env.CLIENT_URL;

    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(GoogleVerifier).useValue(fakeVerifier).compile();
    app = mod.createNestApplication();
    app.use(cookieParser());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    app.useWebSocketAdapter(new SocketIoAdapter(app));
    await app.listen(0);
    port = (app.getHttpServer().address() as any).port;
    db = app.get(DataSource);
    await db.query(`DELETE FROM users WHERE email LIKE 'e2e-%'`);

    for (const k of names) {
      agent[k] = request.agent(app.getHttpServer());
      const res = await agent[k].post('/auth/google').send({ credential: k }).expect(200);
      id[k] = res.body.user?.id ?? res.body.id;
      const cookie = (res.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith('token='))!;
      token[k] = cookie.split(';')[0].slice('token='.length);
    }
    // a is friends with b, c, d and g. e is friends with b only. f is a stranger to everybody.
    for (const k of ['b', 'c', 'd', 'g']) await befriend('a', k);
    await befriend('e', 'b');
  });

  afterAll(async () => {
    await db.query(`DELETE FROM users WHERE email LIKE 'e2e-%'`);
    await app.close();
  });

  it('needs a login for every route (401)', async () => {
    const s = request(app.getHttpServer());
    const x = '00000000-0000-4000-8000-000000000000';
    await s.get('/groups').expect(401);
    await s.get('/groups/unread').expect(401);
    await s.post('/groups').send({ name: 'x', memberIds: [x] }).expect(401);
    await s.get(`/groups/${x}`).expect(401);
    await s.patch(`/groups/${x}`).send({ name: 'x' }).expect(401);
    await s.delete(`/groups/${x}`).expect(401);
    await s.post(`/groups/${x}/members`).send({ userIds: [x] }).expect(401);
    await s.delete(`/groups/${x}/members/${x}`).expect(401);
    await s.post(`/groups/${x}/leave`).expect(401);
    await s.get(`/groups/${x}/messages`).expect(401);
    await s.post(`/groups/${x}/messages`).send({ body: 'hi' }).expect(401);
    await s.post(`/groups/${x}/read`).expect(401);
    await s.delete(`/groups/${x}/messages/${x}`).expect(401);
  });

  describe('making a group', () => {
    it('creates a group with my friends, and I am the owner', async () => {
      const res = await make('a', '  Project X  ', ['b', 'c']).then((r) => r);
      expect(res.status).toBe(201);
      gid = res.body.id;
      expect(res.body).toMatchObject({ name: 'Project X', ownerId: id.a, iAmOwner: true });
      expect(res.body.members.map((m: any) => m.id).sort()).toEqual([id.a, id.b, id.c].sort());
      expect(res.body.members.find((m: any) => m.id === id.a).isOwner).toBe(true);
    });

    it('shows the group to its members, and to nobody else', async () => {
      expect((await list('b')).map((g: any) => g.id)).toContain(gid);
      expect((await list('c'))[0]).toMatchObject({ id: gid, name: 'Project X', memberCount: 3, lastMessage: null, unread: 0 });
      expect(await list('d')).toEqual([]); // d is a's friend but was not added
      expect(await list('f')).toEqual([]);
    });

    it('only lets members open it: a stranger gets 404', async () => {
      await agent.d.get(`/groups/${gid}`).expect(404);
      await agent.f.get(`/groups/${gid}/messages`).expect(404);
      await say('f', gid, 'hello?').expect(404);
      await agent.d.post(`/groups/${gid}/read`).expect(404);
      expect((await agent.b.get(`/groups/${gid}`).expect(200)).body).toMatchObject({ id: gid, iAmOwner: false });
    });

    it('only adds my friends (403), and needs a name and a friend (400)', async () => {
      await make('a', 'With a stranger', ['f']).then((r) => expect(r.status).toBe(403)); // f is not a's friend
      await make('a', 'Friend of a friend', ['e']).then((r) => expect(r.status).toBe(403)); // e is b's friend, not a's
      await make('a', 'Nobody', []).then((r) => expect(r.status).toBe(400));
      await make('a', 'Only me', ['a']).then((r) => expect(r.status).toBe(400));
      await make('a', '   ', ['b']).then((r) => expect(r.status).toBe(400));
      await make('a', 'x'.repeat(41), ['b']).then((r) => expect(r.status).toBe(400));
      await agent.a.post('/groups').send({ name: 'Bad ids', memberIds: ['nope'] }).expect(400);
      await agent.a.post('/groups').send({ name: 'Too many', memberIds: Array.from({ length: 30 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`) }).expect(400);
    });
  });

  describe('talking', () => {
    it('lets every member write, and every member read, in order', async () => {
      await say('a', gid, '  Hello team  ').then((r) => { expect(r.status).toBe(201); expect(r.body).toMatchObject({ body: 'Hello team', groupId: gid, sender: { id: id.a } }); });
      await say('b', gid, 'Hi A').expect(201);
      await say('c', gid, 'Hi both').expect(201);
      for (const who of ['a', 'b', 'c']) {
        const t = await thread(who, gid);
        expect(bodies(t)).toEqual(['Hello team', 'Hi A', 'Hi both']);
        expect(t.hasMore).toBe(false);
        expect(t.messages[1].sender).toMatchObject({ id: id.b, name: 'Zzgroup B' });
        expect(t.group).toMatchObject({ id: gid, name: 'Project X' });
      }
    });

    it('counts unread messages for the others only, and read clears them', async () => {
      expect(await unread('a')).toBe(2); // b and c wrote after a
      expect(await unread('b')).toBe(1); // only c wrote after b (a's message came earlier... but b never opened the group)
    });

    it('clears the unread number when I open the group', async () => {
      // c wrote last, so for c nothing is unread: writing a message counts as having read the group
      expect((await list('c')).find((g: any) => g.id === gid).unread).toBe(0);
      await say('a', gid, 'One more thing').expect(201);
      expect((await list('c')).find((g: any) => g.id === gid).unread).toBe(1);
      expect(await unread('c')).toBe(1);
      await agent.c.post(`/groups/${gid}/read`).expect(200);
      expect((await list('c')).find((g: any) => g.id === gid).unread).toBe(0);
      expect(await unread('c')).toBe(0);
      const a = (await list('a')).find((g: any) => g.id === gid);
      expect(a.lastMessage).toMatchObject({ body: 'One more thing', senderName: 'Zzgroup A' });
    });

    it('rejects empty, blank or too long messages (400)', async () => {
      await say('a', gid, '').expect(400);
      await say('a', gid, '     ').expect(400);
      await agent.a.post(`/groups/${gid}/messages`).send({}).expect(400);
      await agent.a.post(`/groups/${gid}/messages`).send({ body: 12345 }).expect(400);
      await say('a', gid, 'x'.repeat(1001)).expect(400);
      await say('a', gid, 'x'.repeat(1000)).expect(201); // exactly 1000 is fine
    });

    it('checks ids (400)', async () => {
      await agent.a.get('/groups/not-an-id').expect(400);
      await agent.a.get(`/groups/${gid}/messages?before=nope`).expect(400);
      await agent.a.delete(`/groups/${gid}/messages/not-an-id`).expect(400);
    });

    it('keeps text as text', async () => {
      expect((await say('a', gid, '<script>alert(1)</script>').expect(201)).body.body).toBe('<script>alert(1)</script>');
    });

    it('loads long chats in pages of 50 with ?before=', async () => {
      const [g] = await db.query(`INSERT INTO chat_groups (name, "ownerId") VALUES ('Long chat', $1) RETURNING id`, [id.a]);
      await db.query(`INSERT INTO chat_group_members ("groupId", "userId", "joinedAt") SELECT $1, u, now() - interval '1 day' FROM unnest($2::uuid[]) u`, [g.id, [id.a, id.b]]);
      await db.query(
        `INSERT INTO group_messages ("groupId", "senderId", body, "createdAt")
         SELECT $1, $2, 'old ' || lpad(g::text, 3, '0'), now() - ((200 - g) || ' minutes')::interval FROM generate_series(1, 120) g`,
        [g.id, id.b],
      );
      const first = await thread('a', g.id);
      expect(first.messages).toHaveLength(50);
      expect(first.hasMore).toBe(true);
      expect(first.messages[49].body).toBe('old 120'); // newest at the bottom
      const second = await thread('a', g.id, first.messages[0].id);
      expect(second.messages).toHaveLength(50);
      expect(second.messages[49].body).toBe('old 070');
      const third = await thread('a', g.id, second.messages[0].id);
      expect(third.messages).toHaveLength(20);
      expect(third.hasMore).toBe(false);
      expect(third.messages[0].body).toBe('old 001');
      // a message from another group is not a valid "before"
      await agent.a.get(`/groups/${g.id}/messages?before=${(await thread('a', gid)).messages[0].id}`).expect(400);
    });

    it('lets me unsend my own message, but not someone else\'s', async () => {
      const sent = (await say('b', gid, 'oops wrong group').expect(201)).body;
      await agent.c.delete(`/groups/${gid}/messages/${sent.id}`).expect(404);
      await agent.a.delete(`/groups/${gid}/messages/${sent.id}`).expect(404); // not even the owner can
      await agent.b.delete(`/groups/${gid}/messages/${sent.id}`).expect(200);
      expect(bodies(await thread('c', gid))).not.toContain('oops wrong group');
      await agent.b.delete(`/groups/${gid}/messages/${sent.id}`).expect(404); // already gone
    });
  });

  describe('the people in the group', () => {
    it('lets only the owner rename, add and remove people (403 for others)', async () => {
      await agent.b.patch(`/groups/${gid}`).send({ name: 'Mine now' }).expect(403);
      await agent.b.post(`/groups/${gid}/members`).send({ userIds: [id.d] }).expect(403);
      await agent.b.delete(`/groups/${gid}/members/${id.c}`).expect(403);
      await agent.b.delete(`/groups/${gid}`).expect(403);
      expect((await agent.a.get(`/groups/${gid}`).expect(200)).body.members).toHaveLength(3); // nothing changed
    });

    it('renames the group', async () => {
      const res = await agent.a.patch(`/groups/${gid}`).send({ name: ' Project Y ' }).expect(200);
      expect(res.body.name).toBe('Project Y');
      expect((await list('b')).find((g: any) => g.id === gid).name).toBe('Project Y');
      await agent.a.patch(`/groups/${gid}`).send({ name: '' }).expect(400);
    });

    it('adds a friend: they see only what is written after they joined', async () => {
      await agent.a.post(`/groups/${gid}/members`).send({ userIds: [id.e] }).expect(403); // e is not a's friend
      await agent.a.post(`/groups/${gid}/members`).send({ userIds: [id.b] }).expect(409); // already in
      const res = await agent.a.post(`/groups/${gid}/members`).send({ userIds: [id.d] }).expect(201);
      expect(res.body.members.map((m: any) => m.id)).toContain(id.d);
      expect((await thread('d', gid)).messages).toEqual([]); // the old messages stay private
      await say('a', gid, 'Welcome D').expect(201);
      expect(bodies(await thread('d', gid))).toEqual(['Welcome D']);
      expect(await unread('d')).toBe(1);
    });

    it('removes a person: the group disappears for them', async () => {
      await agent.a.delete(`/groups/${gid}/members/${id.a}`).expect(400); // the owner cannot remove themselves
      await agent.a.delete(`/groups/${gid}/members/${id.f}`).expect(404); // f is not in the group
      await agent.a.delete(`/groups/${gid}/members/${id.d}`).expect(200);
      await agent.d.get(`/groups/${gid}`).expect(404);
      await agent.d.get(`/groups/${gid}/messages`).expect(404);
      expect(await list('d')).toEqual([]);
    });

    it('lets a member leave, and passes the group on when the owner leaves', async () => {
      await agent.c.post(`/groups/${gid}/leave`).expect(200);
      await agent.c.get(`/groups/${gid}`).expect(404);
      await agent.a.post(`/groups/${gid}/leave`).expect(200); // the owner leaves: b is the only one left
      const now = (await agent.b.get(`/groups/${gid}`).expect(200)).body;
      expect(now).toMatchObject({ ownerId: id.b, iAmOwner: true });
      expect(now.members.map((m: any) => m.id)).toEqual([id.b]);
    });

    it('closes the group when the last person leaves', async () => {
      await agent.b.post(`/groups/${gid}/leave`).expect(200);
      const gone = await db.query(`SELECT 1 FROM chat_groups WHERE id = $1`, [gid]);
      expect(gone).toHaveLength(0);
      const msgs = await db.query(`SELECT 1 FROM group_messages WHERE "groupId" = $1`, [gid]);
      expect(msgs).toHaveLength(0); // the messages went with it
    });

    it('lets the owner delete the whole group', async () => {
      const g = (await make('a', 'Short lived', ['b', 'c']).then((r) => r)).body.id;
      await say('b', g, 'bye').expect(201);
      await agent.b.delete(`/groups/${g}`).expect(403);
      await agent.a.delete(`/groups/${g}`).expect(200);
      await agent.b.get(`/groups/${g}`).expect(404);
      await agent.a.delete(`/groups/${g}`).expect(404);
    });
  });

  describe('blocking', () => {
    it('hides the messages of a person I blocked (and mine from them)', async () => {
      const g = (await make('a', 'Blocking test', ['b', 'c']).then((r) => r)).body.id;
      await say('a', g, 'from a').expect(201);
      await say('b', g, 'from b').expect(201);
      await say('c', g, 'from c').expect(201);
      expect(bodies(await thread('a', g))).toEqual(['from a', 'from b', 'from c']);
      await agent.a.post('/blocks').send({ userId: id.b }).expect(201);
      try {
        expect(bodies(await thread('a', g))).toEqual(['from a', 'from c']); // a no longer sees b
        expect(bodies(await thread('b', g))).toEqual(['from b', 'from c']); // b no longer sees a
        expect((await agent.a.get(`/groups/${g}`).expect(200)).body.members.map((m: any) => m.id).sort()).toEqual([id.a, id.c].sort());
        const row = (await list('a')).find((x: any) => x.id === g);
        expect(row.lastMessage.body).toBe('from c');
        expect(row.unread).toBe(1); // only c's message counts, b's does not
      } finally {
        await agent.a.delete(`/blocks/${id.b}`).expect(200); // always lift the block, so the other tests are not affected
      }
    });
  });

  describe('real time (Socket.IO)', () => {
    const open = (who: string) =>
      new Promise<Socket>((resolve, reject) => {
        const s = io(`http://localhost:${port}`, { transports: ['websocket'], forceNew: true, reconnection: false, extraHeaders: { cookie: `token=${token[who]}` } });
        s.on('ready', () => resolve(s));
        s.on('connect_error', reject);
        s.on('disconnect', () => reject(new Error('refused')));
      });
    const nextEvent = (s: Socket, name: string, ms = 2000) =>
      new Promise<any>((resolve, reject) => {
        const t = setTimeout(() => reject(new Error(`no "${name}" event`)), ms);
        s.once(name, (d) => { clearTimeout(t); resolve(d); });
      });
    const noEvent = (s: Socket, name: string, ms = 400) =>
      new Promise<void>((resolve, reject) => {
        const t = setTimeout(resolve, ms);
        s.once(name, () => { clearTimeout(t); reject(new Error(`unexpected "${name}" event`)); });
      });
    const sockets: Socket[] = [];
    afterEach(() => { sockets.splice(0).forEach((s) => s.close()); });
    const connect = async (who: string) => { const s = await open(who); sockets.push(s); return s; };

    it('pushes a new message to every member (and my other tabs), but to nobody else', async () => {
      const g = (await make('a', 'Live', ['b', 'c']).then((r) => r)).body.id;
      const sa1 = await connect('a'), sa2 = await connect('a'), sb = await connect('b'), sd = await connect('d');
      const gotB = nextEvent(sb, 'group:new'), gotA1 = nextEvent(sa1, 'group:new'), gotA2 = nextEvent(sa2, 'group:new');
      const nothing = noEvent(sd, 'group:new');
      await say('a', g, 'live message').expect(201);
      expect(await gotB).toMatchObject({ groupId: g, body: 'live message', sender: { id: id.a } });
      expect(await gotA1).toMatchObject({ body: 'live message' });
      expect(await gotA2).toMatchObject({ body: 'live message' });
      await nothing;
    });

    it('tells members when a message is unsent, and tells everybody when the group changes', async () => {
      const g = (await make('a', 'Live two', ['b', 'c']).then((r) => r)).body.id;
      const sb = await connect('b'), sd = await connect('d');
      const msg = (await say('a', g, 'to be deleted').expect(201)).body;
      const gone = nextEvent(sb, 'group:deleted');
      await agent.a.delete(`/groups/${g}/messages/${msg.id}`).expect(200);
      expect(await gone).toMatchObject({ id: msg.id, groupId: g });

      const changed = nextEvent(sb, 'group:changed');
      const joined = nextEvent(sd, 'group:changed');
      await agent.a.post(`/groups/${g}/members`).send({ userIds: [id.d] }).expect(201);
      expect(await changed).toMatchObject({ groupId: g });
      expect(await joined).toMatchObject({ groupId: g }); // the new member's list updates too
    });

    it('tells only me (my other tabs) when I read a group', async () => {
      const g = (await make('a', 'Live three', ['b']).then((r) => r)).body.id;
      const sb1 = await connect('b'), sb2 = await connect('b'), sa = await connect('a');
      const seen = nextEvent(sb2, 'group:read');
      const nothing = noEvent(sa, 'group:read');
      await agent.b.post(`/groups/${g}/read`).expect(200);
      expect(await seen).toMatchObject({ groupId: g });
      await nothing;
      sb1.close();
    });
  });

  // This one fills the "10 messages in 10 seconds" limit for user g (only g is affected).
  it('slows down someone who writes too many messages (429)', async () => {
    const g = (await make('a', 'Spam test', ['g']).then((r) => r)).body.id;
    for (let i = 0; i < 10; i++) await say('g', g, `spam ${i}`).expect(201);
    await say('g', g, 'one too many').expect(429);
    await say('a', g, 'other people are not affected').expect(201);
  });
});
