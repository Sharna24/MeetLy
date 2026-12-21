import { INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import sharp from 'sharp';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { GoogleProfile, GoogleVerifier } from '../../controllers/services/google-verifier.service';

const names = ['a', 'b', 'c', 'd'] as const;
const FAKE: Record<string, GoogleProfile> = {};
for (const k of names) {
  FAKE[k] = { sub: `ci-${k}`, email: `e2e-chatimg-${k}@g.bracu.ac.bd`, emailVerified: true, name: `Zzchatimg ${k.toUpperCase()}` };
}
const fakeVerifier = {
  async verify(token: string) {
    if (!FAKE[token]) throw new UnauthorizedException('Invalid Google token');
    return FAKE[token];
  },
};

// A small JPEG that carries camera details and a GPS location in its EXIF data, like a phone photo.
const photoWithLocation = () =>
  sharp({ create: { width: 64, height: 48, channels: 3, background: '#ff8899' } })
    .jpeg()
    .withExif({
      IFD0: { Make: 'TestCam', Model: 'MeetlyPhone' },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '23/1 46/1 0/1', GPSLongitudeRef: 'E', GPSLongitude: '90/1 24/1 0/1' },
    })
    .toBuffer();

const bytes = (res: request.Response, callback: (err: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on('data', (c: Buffer) => chunks.push(c));
  res.on('end', () => callback(null, Buffer.concat(chunks)));
};

// F9: pictures in one-to-one chat. They are cleaned (no EXIF/GPS) before they are saved.
describe('Chat pictures (F9)', () => {
  let app: INestApplication;
  let db: DataSource;
  const agent: Record<string, ReturnType<typeof request.agent>> = {};
  const id: Record<string, string> = {};

  const befriend = async (from: string, to: string) => {
    await agent[from].post('/friends/requests').send({ userId: id[to] }).expect(201);
    const incoming = (await agent[to].get('/friends').expect(200)).body.incoming[0].id;
    await agent[to].post(`/friends/requests/${incoming}/accept`).expect(200);
  };
  const sendPicture = async (from: string, to: string, text?: string) => {
    const req = agent[from].post(`/chat/with/${id[to]}`).attach('image', await photoWithLocation(), { filename: 'IMG_0001.jpg', contentType: 'image/jpeg' });
    return text === undefined ? req : req.field('body', text);
  };
  const thread = async (who: string, friend: string) => (await agent[who].get(`/chat/with/${id[friend]}`).expect(200)).body;
  const messageCount = async () => Number((await db.query(`SELECT COUNT(*) AS n FROM messages m JOIN users u ON u.id = m."senderId" WHERE u.email LIKE 'e2e-chatimg-%'`))[0].n);

  beforeAll(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
    process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://meetly:meetly@localhost:5432/meetly';
    process.env.STUDENT_DOMAIN = 'g.bracu.ac.bd';
    process.env.FACULTY_DOMAIN = 'bracu.ac.bd';
    process.env.CURRENT_SEMESTER = 'FALL 2026';
    process.env.NODE_ENV = 'test';

    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(GoogleVerifier).useValue(fakeVerifier).compile();
    app = mod.createNestApplication();
    app.use(cookieParser());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
    db = app.get(DataSource);
    await db.query(`DELETE FROM users WHERE email LIKE 'e2e-chatimg-%'`);

    for (const k of names) {
      agent[k] = request.agent(app.getHttpServer());
      const res = await agent[k].post('/auth/google').send({ credential: k }).expect(200);
      id[k] = res.body.user?.id ?? res.body.id;
    }
    await befriend('a', 'b'); // a and b are friends
    await befriend('a', 'd'); // a and d are friends (until the unfriend test)
  });

  afterAll(async () => {
    await db.query(`DELETE FROM users WHERE email LIKE 'e2e-chatimg-%'`);
    await app.close();
  });

  it('sends a picture without any text', async () => {
    const res = await sendPicture('a', 'b').then((r) => r);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ senderId: id.a, receiverId: id.b, body: '' });
    expect(res.body.imageUrl).toBe(`/chat/messages/${res.body.id}/image`);
  });

  it('sends a picture with a caption, and both people see it in the conversation', async () => {
    const res = await sendPicture('b', 'a', '  look at this  ');
    expect(res.status).toBe(201);
    expect(res.body.body).toBe('look at this');
    const forA = await thread('a', 'b');
    expect(forA.messages.map((m: any) => [m.body, m.imageUrl !== null])).toEqual([['', true], ['look at this', true]]);
    expect((await thread('b', 'a')).messages).toHaveLength(2);
    const convs = (await agent.a.get('/chat/conversations').expect(200)).body;
    expect(convs.find((c: any) => c.friend.id === id.b).lastMessage.imageUrl).not.toBeNull();
  });

  it('plain text messages still have no picture', async () => {
    const res = await agent.a.post(`/chat/with/${id.b}`).send({ body: 'just words' }).expect(201);
    expect(res.body.imageUrl).toBeNull();
    await agent.a.get(`/chat/messages/${res.body.id}/image`).expect(404);
  });

  it('still needs a text or a picture (400)', async () => {
    await agent.a.post(`/chat/with/${id.b}`).send({}).expect(400);
    await agent.a.post(`/chat/with/${id.b}`).send({ body: '   ' }).expect(400);
    await agent.a.post(`/chat/with/${id.b}`).field('body', '   ').expect(400);
  });

  it('removes the EXIF data and GPS location from the picture', async () => {
    const original = await sharp(await photoWithLocation()).metadata();
    expect(original.exif).toBeDefined(); // the upload really carried a location
    const msg = (await thread('b', 'a')).messages.find((m: any) => m.imageUrl);
    const res = await agent.b.get(msg.imageUrl).buffer(true).parse(bytes).expect(200);
    expect(res.headers['content-type']).toBe('image/jpeg');
    const saved: Buffer = res.body;
    const meta = await sharp(saved).metadata();
    expect(meta.format).toBe('jpeg');
    expect(meta.exif).toBeUndefined();
    expect(saved.includes('MeetlyPhone')).toBe(false);
    const [row] = await db.query(`SELECT image FROM message_images WHERE "messageId" = $1`, [msg.id]);
    expect((await sharp(row.image).metadata()).exif).toBeUndefined(); // nothing with EXIF reached the database
  });

  it('shows the picture to the two people in the chat only', async () => {
    const msg = (await thread('a', 'b')).messages.find((m: any) => m.imageUrl);
    await agent.a.get(msg.imageUrl).expect(200);
    await agent.b.get(msg.imageUrl).expect(200);
    await agent.c.get(msg.imageUrl).expect(404); // c is a stranger: it looks like it does not exist
    await agent.d.get(msg.imageUrl).expect(404); // d is a's friend, but not part of this chat
    await request(app.getHttpServer()).get(msg.imageUrl).expect(401); // not logged in
    await agent.a.get('/chat/messages/not-an-id/image').expect(400);
  });

  it('refuses a file that is not a picture, and saves nothing', async () => {
    const before = await messageCount();
    await agent.a.post(`/chat/with/${id.b}`).attach('image', Buffer.from('this is not a picture'), 'notes.jpg').expect(400);
    await agent.a.post(`/chat/with/${id.b}`).field('body', 'hi').attach('image', Buffer.from('<svg onload="alert(1)"/>'), 'x.svg').expect(400);
    expect(await messageCount()).toBe(before);
  });

  it('refuses a picture bigger than 5 MB (413)', async () => {
    await agent.a.post(`/chat/with/${id.b}`).attach('image', Buffer.alloc(5 * 1024 * 1024 + 1024), 'big.jpg').expect(413);
  });

  it('keeps pictures only for friends: sending to a stranger is refused (403)', async () => {
    const res = await sendPicture('a', 'c');
    expect(res.status).toBe(403);
  });

  it('removes the picture when the message is unsent, and for the sender only', async () => {
    const sent = (await sendPicture('a', 'b', 'oops')).body;
    await agent.b.delete(`/chat/messages/${sent.id}`).expect(404); // b cannot unsend a's message
    await agent.a.delete(`/chat/messages/${sent.id}`).expect(200);
    await agent.a.get(sent.imageUrl).expect(404);
    const left = await db.query(`SELECT 1 FROM message_images WHERE "messageId" = $1`, [sent.id]);
    expect(left).toHaveLength(0);
  });

  it('stops showing old pictures once the two are no longer friends', async () => {
    const sent = (await sendPicture('a', 'd', 'before we fall out')).body;
    await agent.d.get(sent.imageUrl).expect(200);
    const link = (await agent.a.get('/friends').expect(200)).body.friends.find((f: any) => f.user.id === id.d);
    await agent.a.delete(`/friends/${link.friendshipId}`).expect(200);
    await agent.d.get(sent.imageUrl).expect(403);
    await agent.a.get(sent.imageUrl).expect(403);
  });
});
