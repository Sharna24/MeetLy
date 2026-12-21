import { INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { clock } from '../src/common/dates';
import { FacultyProfile } from '../../models/entities/faculty-profile.entity';
import { FacultyScheduleEntry } from '../../models/entities/faculty-schedule-entry.entity';
import { User } from '../../models/entities/user.entity';
import { GoogleProfile, GoogleVerifier } from '../../controllers/services/google-verifier.service';

const FAKE: Record<string, GoogleProfile> = {
  student: { sub: 'fa-s', email: 'e2e-fac-student@g.bracu.ac.bd', emailVerified: true, name: 'Student One' },
  verified: { sub: 'fa-v', email: 'e2e-fac-verified@bracu.ac.bd', emailVerified: true, name: 'Dr. Rahman' },
  unverified: { sub: 'fa-u', email: 'e2e-fac-unverified@bracu.ac.bd', emailVerified: true, name: 'New Faculty' },
  ghost: { sub: 'fa-g', email: 'e2e-fac-ghost@bracu.ac.bd', emailVerified: true, name: 'Ghost Faculty' },
  blocked: { sub: 'fa-b', email: 'e2e-fac-blocked@bracu.ac.bd', emailVerified: true, name: 'Blocked Faculty' },
  empty: { sub: 'fa-e', email: 'e2e-fac-empty@bracu.ac.bd', emailVerified: true, name: 'Empty Faculty' },
};

const fakeVerifier = {
  async verify(token: string) {
    if (!FAKE[token]) throw new UnauthorizedException('Invalid Google token');
    return FAKE[token];
  },
};

describe('Faculty Availability API (F6)', () => {
  let app: INestApplication;
  let db: DataSource;
  let student: ReturnType<typeof request.agent>;
  let verified: ReturnType<typeof request.agent>;
  let unverified: ReturnType<typeof request.agent>;
  let ghost: ReturnType<typeof request.agent>;
  let blocked: ReturnType<typeof request.agent>;
  let empty: ReturnType<typeof request.agent>;
  const realNow = clock.now;

  beforeAll(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
    process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://meetly:meetly@localhost:5432/meetly';
    process.env.STUDENT_DOMAIN = 'g.bracu.ac.bd';
    process.env.FACULTY_DOMAIN = 'bracu.ac.bd';
    process.env.CURRENT_SEMESTER = 'FALL 2026';
    process.env.NODE_ENV = 'test';

    // Sunday 2026-12-13 10:15 Asia/Dhaka (04:15 UTC)
    clock.now = () => new Date('2026-12-13T04:15:00Z');

    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(GoogleVerifier)
      .useValue(fakeVerifier)
      .compile();
    app = mod.createNestApplication();
    app.use(cookieParser());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
    db = app.get(DataSource);
    await db.query(`DELETE FROM users WHERE email LIKE 'e2e-fac-%'`);
    await db.query(`DELETE FROM faculty_schedule_entries WHERE initial LIKE 'ZZ%'`);
    await db.query(`DELETE FROM faculty_profiles WHERE initial LIKE 'ZZ%'`);

    student = request.agent(app.getHttpServer());
    verified = request.agent(app.getHttpServer());
    unverified = request.agent(app.getHttpServer());
    ghost = request.agent(app.getHttpServer());
    blocked = request.agent(app.getHttpServer());
    empty = request.agent(app.getHttpServer());

    for (const [agent, cred] of [
      [student, 'student'],
      [verified, 'verified'],
      [unverified, 'unverified'],
      [ghost, 'ghost'],
      [blocked, 'blocked'],
      [empty, 'empty'],
    ] as const) {
      await agent.post('/auth/google').send({ credential: cred }).expect(200);
    }

    // Set profiles (verified faculty sets office room & initial)
    await verified
      .patch('/users/me')
      .send({ department: 'CSE', studentId: 'MMM', officeRoom: '04F-12A' })
      .expect(200);
    await unverified.patch('/users/me').send({ department: 'CSE', studentId: 'UNV' }).expect(200);
    await ghost.patch('/users/me').send({ department: 'EEE', studentId: 'GHO' }).expect(200);
    await blocked.patch('/users/me').send({ department: 'CSE', studentId: 'BLK' }).expect(200);
    await empty.patch('/users/me').send({ department: 'BBA', studentId: 'EMP' }).expect(200);

    const userRepo = db.getRepository(User);
    await userRepo.update({ email: FAKE.verified.email }, { isVerified: true });
    await userRepo.update({ email: FAKE.ghost.email }, { isVerified: true, ghostMode: true });
    await userRepo.update({ email: FAKE.blocked.email }, { isVerified: true });
    await userRepo.update({ email: FAKE.empty.email }, { isVerified: true });

    // Verified faculty routine: SUN class 8:00-9:20 (09G-31T), SUN OH 10:00-11:00 (04F-20B), SUN class 12:30-1:50 (09G-32T)
    await verified.post('/routine/entries').send({
      courseCode: 'CSE425', room: '09G-31T', type: 'class', days: ['SUN'], startMin: 480, endMin: 560,
    }).expect(201);
    await verified.post('/routine/entries').send({
      courseCode: 'OFFICE HOURS', room: '04F-20B', type: 'office_hours', days: ['SUN'], startMin: 600, endMin: 660,
    }).expect(201);
    await verified.post('/routine/entries').send({
      courseCode: 'CSE421', room: '09G-32T', type: 'class', days: ['SUN'], startMin: 750, endMin: 830,
    }).expect(201);

    // Unverified, ghost, blocked faculty add routines too — none should appear.
    await unverified.post('/routine/entries').send({
      courseCode: 'OH', room: '04F-01', type: 'office_hours', days: ['SUN'], startMin: 600, endMin: 660,
    }).expect(201);
    await ghost.post('/routine/entries').send({
      courseCode: 'OH', room: '04F-02', type: 'office_hours', days: ['SUN'], startMin: 600, endMin: 660,
    }).expect(201);
    await blocked.post('/routine/entries').send({
      courseCode: 'OH', room: '04F-03', type: 'office_hours', days: ['SUN'], startMin: 600, endMin: 660,
    }).expect(201);
    // Block after adding routine so JwtAuthGuard doesn't reject the setup call.
    await userRepo.update({ email: FAKE.blocked.email }, { status: 'blocked' });

    // Student routine: busy SUN 8:00-10:15? No, class 8:00-9:20 and 11:00-12:20 so student is free 9:20-11:00 and 12:20-6:30
    await student.post('/routine/entries').send({
      courseCode: 'CSE330', days: ['SUN'], startMin: 480, endMin: 560,
    }).expect(201);
    await student.post('/routine/entries').send({
      courseCode: 'CSE340', days: ['SUN'], startMin: 660, endMin: 740,
    }).expect(201);
  });

  afterAll(async () => {
    clock.now = realNow;
    await db.query(`DELETE FROM users WHERE email LIKE 'e2e-fac-%'`);
    await db.query(`DELETE FROM faculty_schedule_entries WHERE initial LIKE 'ZZ%'`);
    await db.query(`DELETE FROM faculty_profiles WHERE initial LIKE 'ZZ%'`);
    await app.close();
  });

  it('requires authentication (401)', async () => {
    await request(app.getHttpServer()).get('/routine/faculty-availability').expect(401);
  });

  it('shows only verified, active, non-ghost faculty with a routine and matches student free slots', async () => {
    const res = await student.get('/routine/faculty-availability?day=SUN').expect(200);
    expect(res.body.studentHasRoutine).toBe(true);
    expect(res.body.day).toBe('SUN');
    expect(res.body.hiddenCount).toBeGreaterThanOrEqual(1);
    expect(res.body.noRoutineCount).toBeGreaterThanOrEqual(1);

    const emails = res.body.faculty.map((f: any) => f.email);
    expect(emails).toContain(FAKE.verified.email);
    expect(emails).not.toContain(FAKE.unverified.email);
    expect(emails).not.toContain(FAKE.ghost.email);
    expect(emails).not.toContain(FAKE.blocked.email);
    expect(emails).not.toContain(FAKE.empty.email);

    const rahman = res.body.faculty.find((f: any) => f.email === FAKE.verified.email);
    expect(rahman).toMatchObject({
      initial: 'MMM',
      department: 'CSE',
      officeRoom: '04F-12A',
      freeNow: {
        kind: 'office_hours',
        room: '04F-20B',
        roomSource: 'office_hours',
        untilMin: 660,
        minutesLeft: 45,
      },
    });

    // SUN overlap with student free slots [560-660] and [740-1110]:
    //  - gap 560-600 (40m) -> officeRoom 04F-12A, prevClass CSE425 (09G-31T)
    //  - OH  600-660 (60m) -> OH room 04F-20B
    //  - gap 830-1110 (280m) -> officeRoom 04F-12A, prevClass CSE421 (09G-32T)
    expect(rahman.slots).toHaveLength(3);
    expect(rahman.slots[0]).toMatchObject({
      kind: 'gap', startMin: 560, endMin: 600, room: '04F-12A', roomSource: 'office',
      prevClass: { courseCode: 'CSE425', room: '09G-31T', endMin: 560 },
    });
    expect(rahman.slots[1]).toMatchObject({
      kind: 'office_hours', startMin: 600, endMin: 660, room: '04F-20B', roomSource: 'office_hours',
    });
    expect(rahman.slots[2]).toMatchObject({
      kind: 'gap', startMin: 830, endMin: 1110, room: '04F-12A', roomSource: 'office',
      prevClass: { courseCode: 'CSE421', room: '09G-32T', endMin: 830 },
    });
  });

  it('supports filtering by onlyOfficeHours, department, and search query', async () => {
    const ohOnly = await student.get('/routine/faculty-availability?day=SUN&onlyOfficeHours=true').expect(200);
    const rahman = ohOnly.body.faculty.find((f: any) => f.email === FAKE.verified.email);
    expect(rahman.slots).toHaveLength(1);
    expect(rahman.slots[0].kind).toBe('office_hours');

    const byInitial = await student.get('/routine/faculty-availability?day=SUN&q=mmm').expect(200);
    expect(byInitial.body.faculty.some((f: any) => f.email === FAKE.verified.email)).toBe(true);

    const byRoom = await student.get('/routine/faculty-availability?day=SUN&q=04F-20B').expect(200);
    expect(byRoom.body.faculty.some((f: any) => f.email === FAKE.verified.email)).toBe(true);

    const wrongDept = await student.get('/routine/faculty-availability?day=SUN&department=EEE&q=e2e-fac').expect(200);
    expect(wrongDept.body.faculty).toEqual([]);
  });

  it('supports matchMine=false to show full faculty availability', async () => {
    const full = await student.get('/routine/faculty-availability?day=SUN&matchMine=false&q=e2e-fac-verified').expect(200);
    const rahman = full.body.faculty[0];
    // Full SUN windows: 560-600 (gap), 600-660 (OH), 660-750 (gap), 830-1110 (gap)
    expect(rahman.slots).toHaveLength(4);
    expect(rahman.slots[2]).toMatchObject({ kind: 'gap', startMin: 660, endMin: 750 });
  });

  it('merges imported faculty schedule entries, enriches metadata, and respects Ghost Mode', async () => {
    const profileRepo = db.getRepository(FacultyProfile);
    const impRepo = db.getRepository(FacultyScheduleEntry);

    await profileRepo.save([
      profileRepo.create({
        initial: 'ZZONE',
        name: 'Prof. Imported',
        designation: 'Lecturer',
        department: 'CSE',
        officeRoom: '04F-44C',
        email: 'zzone@bracu.ac.bd',
        source: 'cse_consultation',
      }),
      profileRepo.create({
        initial: 'ZZGHO',
        name: 'Imported Ghost',
        department: 'EEE',
        officeRoom: '04F-55C',
        source: 'bracu_pdf',
      }),
    ]);

    await impRepo.save([
      impRepo.create({
        semester: 'FALL 2026', initial: 'ZZONE', courseCode: 'CSE499', section: '01',
        room: '09H-33C', type: 'class', dayOfWeek: 'SUN', startMin: 480, endMin: 560, source: 'bracu_pdf',
      }),
      impRepo.create({
        semester: 'FALL 2026', initial: 'ZZONE', courseCode: 'CONSULTATION', section: null,
        room: '04F-44C', type: 'office_hours', dayOfWeek: 'SUN', startMin: 600, endMin: 660, source: 'cse_consultation',
      }),
      impRepo.create({
        semester: 'FALL 2026', initial: 'ZZGHO', courseCode: 'EEE101', section: '01',
        room: '07A-01C', type: 'class', dayOfWeek: 'SUN', startMin: 480, endMin: 560, source: 'bracu_pdf',
      }),
    ]);

    // Assign ZZGHO as the initial of the ghost-mode faculty user — imported rows must stay hidden.
    await db.getRepository(User).update({ email: FAKE.ghost.email }, { studentId: 'ZZGHO' });

    const res = await student.get('/routine/faculty-availability?day=SUN&q=ZZONE').expect(200);
    expect(res.body.totalMatched).toBe(1);
    expect(res.body.faculty[0]).toMatchObject({
      id: 'import:ZZONE',
      source: 'schedule_import',
      initial: 'ZZONE',
      name: 'Prof. Imported',
      designation: 'Lecturer',
      officeRoom: '04F-44C',
      freeNow: { kind: 'office_hours', room: '04F-44C', roomSource: 'office_hours' },
    });

    const ghostCheck = await student.get('/routine/faculty-availability?day=SUN&q=ZZGHO').expect(200);
    expect(ghostCheck.body.faculty).toEqual([]);
  });
});
