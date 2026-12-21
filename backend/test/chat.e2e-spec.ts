import { INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { SocketIoAdapter } from '../src/common/socket-io.adapter';
import { GoogleProfile, GoogleVerifier } from '../../controllers/services/google-verifier.service';

const names = ['a', 'b', 'c', 'd', 'e', 'f'] as const;
const FAKE: Record<string, GoogleProfile> = {};
for (const k of names) {
  FAKE[k] = { sub: `ch-${k}`, email: `e2e-chat-${k}@g.bracu.ac.bd`, emailVerified: true, name: `Zzchat ${k.toUpperCase()}` };
}
const fakeVerifier = {
  async verify(token: string) {
    if (!FAKE[token]) throw new UnauthorizedException('Invalid Google token');
    return FAKE[token];
  },
};

describe('Chat API', () => {
  let app: INestApplication;
  let db: DataSource;
  let port: number;
  const agent: Record<string, ReturnType<typeof request.agent>> = {};
  const id: Record<string, string> = {};
  const token: Record<string, string> = {};

  const befriend = async (from: string, to: string) => {
    await agent[from].post('/friends/requests').send({ userId: id[to] }).expect(201);
    const incoming = (await agent[to].get('/friends').expect(200)).body.incoming[0].id;
    await agent[to].post(`/friends/requests/${incoming}/accept`).expect(200);
  };
  const say = (from: string, to: string, body: string) => agent[from].post(`/chat/with/${id[to]}`).send({ body });
  const thread = async (who: string, friend: string, before?: string) =>
    (await agent[who].get(`/chat/with/${id[friend]}${before ? `?before=${before}` : ''}`).expect(200)).body;
  const convs = async (who: string) => (await agent[who].get('/chat/conversations').expect(200)).body;
  const unread = async (who: string) => (await agent[who].get('/chat/unread').expect(200)).body.unread as number;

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
    await app.listen(0); // a real port, so we can also test the live connection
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
    // a is friends with b, c and f. a and d are strangers. e is friends with b only.
    for (const k of ['b', 'c', 'f']) await befriend('a', k);
    await befriend('e', 'b');
  });

  afterAll(async () => {
    await db.query(`DELETE FROM users WHERE email LIKE 'e2e-%'`);
    await app.close();
  });

  it('needs a login for every route (401)', async () => {
    const s = request(app.getHttpServer());
    const x = '00000000-0000-4000-8000-000000000000';
    await s.get('/chat/conversations').expect(401);
    await s.get('/chat/unread').expect(401);
    await s.get(`/chat/with/${x}`).expect(401);
    await s.post(`/chat/with/${x}`).send({ body: 'hi' }).expect(401);
    await s.post(`/chat/with/${x}/read`).expect(401);
    await s.delete(`/chat/messages/${x}`).expect(401);
  });

  describe('sending and reading', () => {
    it('lists my friends even before any message, and not strangers', async () => {
      const list = await convs('a');
      expect(list.map((c: any) => c.friend.id).sort()).toEqual([id.b, id.c, id.f].sort());
      expect(list.every((c: any) => c.lastMessage === null && c.unread === 0)).toBe(true);
    });

    it('sends a message to a friend', async () => {
      const res = await say('a', 'b', '  Hello Zzchat B!  ').expect(201);
      expect(res.body).toMatchObject({ senderId: id.a, receiverId: id.b, body: 'Hello Zzchat B!', read: false });
    });

    it('shows the message to both people, in order', async () => {
      await say('b', 'a', 'Hi A, how are you?').expect(201);
      const t = await thread('a', 'b');
      expect(t.friend.id).toBe(id.b);
      expect(t.hasMore).toBe(false);
      expect(t.messages.map((m: any) => m.body)).toEqual(['Hello Zzchat B!', 'Hi A, how are you?']);
      expect((await thread('b', 'a')).messages).toHaveLength(2);
    });

    it('counts unread messages for the receiver only', async () => {
      expect(await unread('b')).toBe(1);
      expect(await unread('a')).toBe(1);
      const forB = (await convs('b')).find((c: any) => c.friend.id === id.a);
      expect(forB.unread).toBe(1);
      expect(forB.lastMessage.body).toBe('Hi A, how are you?');
    });

    it('marks messages as read, and the sender sees them as read', async () => {
      const r = await agent.b.post(`/chat/with/${id.a}/read`).expect(200);
      expect(r.body.marked).toBe(1);
      expect(await unread('b')).toBe(0);
      expect(await unread('a')).toBe(1); // a has not read b's message yet
      const t = await thread('a', 'b');
      expect(t.messages.find((m: any) => m.senderId === id.a).read).toBe(true);
      expect(t.messages.find((m: any) => m.senderId === id.b).read).toBe(false);
      expect((await agent.b.post(`/chat/with/${id.a}/read`).expect(200)).body.marked).toBe(0); // second time: nothing left
    });

    it('puts the newest conversation first', async () => {
      await say('a', 'c', 'Hey C').expect(201);
      const list = await convs('a');
      expect(list[0].friend.id).toBe(id.c);
      expect(list[1].friend.id).toBe(id.b);
      expect(list[2].friend.id).toBe(id.f); // friends without messages come last
    });
  });

  describe('rules', () => {
    it('is only for friends (403) and not for yourself (400)', async () => {
      await say('a', 'd', 'hi').expect(403);
      await agent.a.get(`/chat/with/${id.d}`).expect(403);
      await say('a', 'a', 'hi').expect(400);
      await agent.a.get(`/chat/with/${id.a}`).expect(400);
    });

    it('keeps a conversation private (a stranger cannot read it)', async () => {
      await agent.c.get(`/chat/with/${id.b}`).expect(403); // c is not friends with b
      await agent.e.get(`/chat/with/${id.a}`).expect(403);
    });

    it('rejects empty, blank or too long messages (400)', async () => {
      await say('a', 'b', '').expect(400);
      await say('a', 'b', '     ').expect(400);
      await agent.a.post(`/chat/with/${id.b}`).send({}).expect(400);
      await agent.a.post(`/chat/with/${id.b}`).send({ body: 12345 }).expect(400);
      await say('a', 'b', 'x'.repeat(1001)).expect(400);
      await say('a', 'b', 'x'.repeat(1000)).expect(201); // exactly 1000 is fine
    });

    it('checks ids (400)', async () => {
      await agent.a.get('/chat/with/not-an-id').expect(400);
      await agent.a.get(`/chat/with/${id.b}?before=nope`).expect(400);
      await agent.a.delete('/chat/messages/not-an-id').expect(400);
    });

    it('keeps text as text (no HTML is interpreted by the server)', async () => {
      const res = await say('a', 'b', '<script>alert(1)</script>').expect(201);
      expect(res.body.body).toBe('<script>alert(1)</script>');
    });

    it('hides blocked friends and refuses to chat with them', async () => {
      await db.query(`UPDATE users SET status = 'blocked' WHERE id = $1`, [id.f]);
      expect((await convs('a')).map((c: any) => c.friend.id)).not.toContain(id.f);
      await say('a', 'f', 'hi').expect(403);
      await db.query(`UPDATE users SET status = 'active' WHERE id = $1`, [id.f]);
      expect((await convs('a')).map((c: any) => c.friend.id)).toContain(id.f);
    });

    it('stops chat after unfriending, and keeps the old messages if they become friends again', async () => {
      const link = (await agent.a.get('/friends').expect(200)).body.friends.find((f: any) => f.user.id === id.c);
      await say('c', 'a', 'unread one').expect(201);
      expect(await unread('a')).toBeGreaterThan(0);
      const before = await unread('a');
      await agent.a.delete(`/friends/${link.friendshipId}`).expect(200);
      await say('a', 'c', 'hi').expect(403);
      expect((await convs('a')).map((c: any) => c.friend.id)).not.toContain(id.c);
      expect(await unread('a')).toBe(before - 1); // the unfriended person no longer counts
      await befriend('a', 'c');
      expect((await thread('a', 'c')).messages.map((m: any) => m.body)).toEqual(['Hey C', 'unread one']);
    });
  });

  describe('older messages and unsending', () => {
    it('loads long chats in pages of 50 with ?before=', async () => {
      await db.query(
        `INSERT INTO messages ("senderId", "receiverId", body, "createdAt", "readAt")
         SELECT $1, $2, 'old ' || lpad(g::text, 3, '0'), now() - ((200 - g) || ' minutes')::interval, now()
         FROM generate_series(1, 120) g`,
        [id.e, id.b],
      );
      const first = await thread('b', 'e');
      expect(first.messages).toHaveLength(50);
      expect(first.hasMore).toBe(true);
      expect(first.messages[49].body).toBe('old 120'); // newest at the bottom
      const second = await thread('b', 'e', first.messages[0].id);
      expect(second.messages).toHaveLength(50);
      expect(second.messages[49].body).toBe('old 070');
      const third = await thread('b', 'e', second.messages[0].id);
      expect(third.messages).toHaveLength(20);
      expect(third.hasMore).toBe(false);
      expect(third.messages[0].body).toBe('old 001');
    });

    it('does not accept a "before" message from another conversation (400)', async () => {
      const other = (await thread('a', 'b')).messages[0].id;
      await agent.b.get(`/chat/with/${id.e}?before=${other}`).expect(400);
    });

    it('lets me unsend my own message, but not someone else\'s', async () => {
      const sent = (await say('a', 'b', 'oops wrong chat').expect(201)).body;
      await agent.b.delete(`/chat/messages/${sent.id}`).expect(404); // b cannot delete a's message
      await agent.a.delete(`/chat/messages/${sent.id}`).expect(200);
      expect((await thread('b', 'a')).messages.map((m: any) => m.id)).not.toContain(sent.id);
      await agent.a.delete(`/chat/messages/${sent.id}`).expect(404); // already gone
    });
  });

  describe('real time (Socket.IO)', () => {
    const open = (who: string, headers: Record<string, string> = {}) =>
      new Promise<Socket>((resolve, reject) => {
        const s = io(`http://localhost:${port}`, {
          transports: ['websocket'], forceNew: true, reconnection: false,
          extraHeaders: { cookie: `token=${token[who]}`, ...headers },
        });
        s.on('ready', () => resolve(s));
        s.on('connect_error', reject);
        s.on('disconnect', () => reject(new Error('refused')));
      });
    const nextEvent = (s: Socket, name: string, ms = 2000) =>
      new Promise<any>((resolve, reject) => {
        const t = setTimeout(() => reject(new Error(`no "${name}" event`)), ms);
        s.once(name, (data) => { clearTimeout(t); resolve(data); });
      });
    const noEvent = (s: Socket, name: string, ms = 400) =>
      new Promise<void>((resolve, reject) => {
        const t = setTimeout(resolve, ms);
        s.once(name, () => { clearTimeout(t); reject(new Error(`unexpected "${name}" event`)); });
      });
    const sockets: Socket[] = [];
    afterEach(() => { sockets.splice(0).forEach((s) => s.close()); });
    const connect = async (who: string, headers?: Record<string, string>) => { const s = await open(who, headers); sockets.push(s); return s; };

    it('refuses a connection without a login', async () => {
      const s = io(`http://localhost:${port}`, { transports: ['websocket'], forceNew: true, reconnection: false });
      sockets.push(s);
      await new Promise<void>((resolve, reject) => {
        const t = setTimeout(() => reject(new Error('was not disconnected')), 2000);
        s.on('disconnect', () => { clearTimeout(t); resolve(); });
        s.on('ready', () => { clearTimeout(t); reject(new Error('should not be ready')); });
      });
    });

    it('refuses a bad login cookie', async () => {
      await expect(connect('a', { cookie: 'token=not-a-real-token' })).rejects.toThrow();
    });

    it('pushes a new message to the receiver and to my other tabs, but to nobody else', async () => {
      const sa1 = await connect('a');  // sender, tab 1
      const sa2 = await connect('a');  // sender, tab 2
      const sb = await connect('b');   // receiver
      const sc = await connect('c');   // someone else
      const gotB = nextEvent(sb, 'chat:new');
      const gotA1 = nextEvent(sa1, 'chat:new');
      const gotA2 = nextEvent(sa2, 'chat:new');
      const nothing = noEvent(sc, 'chat:new');
      await say('a', 'b', 'live message').expect(201);
      expect(await gotB).toMatchObject({ senderId: id.a, receiverId: id.b, body: 'live message' });
      expect(await gotA1).toMatchObject({ body: 'live message' });
      expect(await gotA2).toMatchObject({ body: 'live message' });
      await nothing;
    });

    it('tells the sender when their messages are read, and both people when one is deleted', async () => {
      const sa = await connect('a');
      const sb = await connect('b');
      const read = nextEvent(sa, 'chat:read');
      await agent.b.post(`/chat/with/${id.a}/read`).expect(200);
      expect(await read).toMatchObject({ readerId: id.b, friendId: id.a });

      const msg = (await say('a', 'b', 'to be deleted').expect(201)).body;
      const goneA = nextEvent(sa, 'chat:deleted');
      const goneB = nextEvent(sb, 'chat:deleted');
      await agent.a.delete(`/chat/messages/${msg.id}`).expect(200);
      expect(await goneA).toMatchObject({ id: msg.id });
      expect(await goneB).toMatchObject({ id: msg.id });
    });

    it('only accepts connections from our own website when CLIENT_URL is set', async () => {
      process.env.CLIENT_URL = 'http://localhost:5173';
      try {
        await connect('a', { origin: 'http://localhost:5173' }); // our website: fine
        await expect(connect('a', { origin: 'http://evil.example' })).rejects.toThrow(); // another website: refused
      } finally {
        delete process.env.CLIENT_URL;
      }
    });
  });

  // This one is last: it fills the "10 messages in 10 seconds" limit for user f.
  it('slows down someone who sends too many messages (429)', async () => {
    for (let i = 0; i < 10; i++) await say('f', 'a', `spam ${i}`).expect(201);
    await say('f', 'a', 'one too many').expect(429);
    await say('a', 'f', 'other people are not affected').expect(201);
  });
});
