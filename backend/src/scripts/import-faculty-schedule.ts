import 'reflect-metadata';
import * as fs from 'fs';
import * as path from 'path';
import { DataSource, In } from 'typeorm';
import { DAYS, Day, DEFAULT_SEMESTER } from '../config/routine.config';
import { FacultyProfile } from '../../../models/entities/faculty-profile.entity';
import { FacultyScheduleEntry } from '../../../models/entities/faculty-schedule-entry.entity';
import { parseBracuSchedulePdf, parseClockTime } from '../../../controllers/services/bracu-schedule-pdf';

// Load backend/.env if DATABASE_URL isn't already in the environment.
function loadDotEnv() {
  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), 'backend/.env'),
    path.resolve(__dirname, '../../../../.env'),
    path.resolve(__dirname, '../../.env'),
  ];
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
      if (process.env[key] === undefined) process.env[key] = val;
    }
    break;
  }
}

interface ArgMap {
  pdf?: string;
  consultations?: string;
  semester?: string;
}

function parseArgs(argv: string[]): ArgMap {
  const out: ArgMap = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--pdf' && argv[i + 1]) out.pdf = argv[++i];
    else if (a === '--consultations' && argv[i + 1]) out.consultations = argv[++i];
    else if (a === '--semester' && argv[i + 1]) out.semester = argv[++i];
  }
  return out;
}

function parseMinValue(val: number | string | undefined): number | null {
  if (typeof val === 'number' && Number.isInteger(val) && val >= 0 && val <= 1440) return val;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    const hm24 = trimmed.match(/^(\d{1,2}):(\d{2})$/);
    if (hm24) return Number(hm24[1]) * 60 + Number(hm24[2]);
    return parseClockTime(trimmed);
  }
  return null;
}

function parseDayValue(val: string | undefined): Day | null {
  if (!val) return null;
  const key = val.trim().slice(0, 3).toUpperCase();
  return (DAYS as readonly string[]).includes(key) ? (key as Day) : null;
}

interface ConsultationSlotInput {
  day: string;
  startMin?: number | string;
  endMin?: number | string;
  start?: string;
  end?: string;
  room?: string;
}

interface ConsultationFacultyInput {
  initial: string;
  name?: string;
  designation?: string;
  department?: string;
  email?: string;
  officeRoom?: string;
  notes?: string;
  slots?: ConsultationSlotInput[];
}

async function readPdfSource(src: string): Promise<Buffer> {
  if (/^https?:\/\//i.test(src)) {
    const res = await fetch(src);
    if (!res.ok) throw new Error(`Failed to download PDF (${res.status} ${res.statusText}): ${src}`);
    return Buffer.from(await res.arrayBuffer());
  }
  return fs.readFileSync(path.resolve(src));
}

async function importPdf(ds: DataSource, pdfSrc: string, semester: string) {
  console.log(`Reading PDF: ${pdfSrc}`);
  const buffer = await readPdfSource(pdfSrc);
  const parsed = await parseBracuSchedulePdf(buffer);
  console.log('Parsed PDF stats:', parsed.stats);

  await ds.transaction(async (manager) => {
    const profileRepo = manager.getRepository(FacultyProfile);
    const entryRepo = manager.getRepository(FacultyScheduleEntry);

    // Preserve richer metadata (name, designation, officeRoom, email, notes) if already imported.
    const existingProfiles = await profileRepo.find();
    const existingByInitial = new Map(existingProfiles.map((p) => [p.initial, p]));

    const toSaveProfiles = parsed.profiles.map((p) => {
      const cur = existingByInitial.get(p.initial);
      if (cur) {
        if (!cur.department && p.department) cur.department = p.department;
        return cur;
      }
      return profileRepo.create({
        initial: p.initial,
        department: p.department,
        source: 'bracu_pdf',
      });
    });

    for (let i = 0; i < toSaveProfiles.length; i += 200) {
      await profileRepo.save(toSaveProfiles.slice(i, i + 200));
    }

    // Replace previous BRACU PDF class entries for this semester cleanly.
    await entryRepo.delete({ semester, source: 'bracu_pdf' });

    const rows = parsed.entries.map((e) =>
      entryRepo.create({
        semester,
        initial: e.initial,
        courseCode: e.courseCode,
        section: e.section,
        room: e.room,
        type: e.type,
        dayOfWeek: e.dayOfWeek,
        startMin: e.startMin,
        endMin: e.endMin,
        source: 'bracu_pdf',
      }),
    );

    for (let i = 0; i < rows.length; i += 400) {
      await entryRepo.save(rows.slice(i, i + 400));
    }
  });

  console.log(
    `Imported ${parsed.stats.uniqueEntries} schedule entries for ${parsed.stats.uniqueFaculty} faculty (${semester}).`,
  );
}

async function importConsultations(ds: DataSource, jsonPath: string, semester: string) {
  console.log(`Reading consultations JSON: ${jsonPath}`);
  const raw = JSON.parse(fs.readFileSync(path.resolve(jsonPath), 'utf8'));
  const items: ConsultationFacultyInput[] = Array.isArray(raw) ? raw : [];
  if (items.length === 0) {
    throw new Error('Consultations JSON must be a non-empty array of { initial, name?, designation?, department?, email?, officeRoom?, notes?, slots? }.');
  }

  let savedProfiles = 0;
  let savedSlots = 0;

  await ds.transaction(async (manager) => {
    const profileRepo = manager.getRepository(FacultyProfile);
    const entryRepo = manager.getRepository(FacultyScheduleEntry);

    const initials = [...new Set(items.map((x) => x.initial?.trim().toUpperCase()).filter(Boolean))];
    const existing = await profileRepo.find({ where: { initial: In(initials) } });
    const byInitial = new Map(existing.map((p) => [p.initial, p]));

    const updatedProfiles: FacultyProfile[] = [];
    const consultationRows: FacultyScheduleEntry[] = [];

    for (const item of items) {
      const initial = item.initial?.trim().toUpperCase();
      if (!initial) continue;

      const profile =
        byInitial.get(initial) ??
        profileRepo.create({ initial, source: 'cse_consultation' });

      if (item.name?.trim()) profile.name = item.name.trim().slice(0, 120);
      if (item.designation?.trim()) profile.designation = item.designation.trim().slice(0, 120);
      if (item.department?.trim()) profile.department = item.department.trim().slice(0, 100);
      if (item.email?.trim()) profile.email = item.email.trim().toLowerCase().slice(0, 180);
      if (item.officeRoom?.trim()) profile.officeRoom = item.officeRoom.trim().slice(0, 60);
      if (item.notes !== undefined) profile.notes = item.notes?.trim().slice(0, 500) || null;
      profile.source = 'cse_consultation';
      updatedProfiles.push(profile);
      savedProfiles++;

      for (const s of item.slots ?? []) {
        const day = parseDayValue(s.day);
        const startMin = parseMinValue(s.startMin ?? s.start);
        const endMin = parseMinValue(s.endMin ?? s.end);
        if (!day || startMin === null || endMin === null || endMin <= startMin) continue;

        consultationRows.push(
          entryRepo.create({
            semester,
            initial,
            courseCode: 'CONSULTATION',
            section: null,
            room: s.room?.trim().slice(0, 30) || profile.officeRoom?.slice(0, 30) || null,
            type: 'office_hours',
            dayOfWeek: day,
            startMin,
            endMin,
            source: 'cse_consultation',
          }),
        );
        savedSlots++;
      }
    }

    if (updatedProfiles.length > 0) {
      for (let i = 0; i < updatedProfiles.length; i += 200) {
        await profileRepo.save(updatedProfiles.slice(i, i + 200));
      }
    }

    if (initials.length > 0) {
      await entryRepo.delete({
        semester,
        source: 'cse_consultation',
        initial: In(initials),
      });
    }

    if (consultationRows.length > 0) {
      for (let i = 0; i < consultationRows.length; i += 400) {
        await entryRepo.save(consultationRows.slice(i, i + 400));
      }
    }
  });

  console.log(`Imported ${savedProfiles} faculty profiles and ${savedSlots} consultation slots (${semester}).`);
}

async function main() {
  loadDotEnv();
  const args = parseArgs(process.argv.slice(2));
  if (!args.pdf && !args.consultations) {
    console.error(
      'Usage:\n' +
      '  npm run import:faculty -- --pdf <path-or-url> [--semester "FALL 2026"]\n' +
      '  npm run import:faculty -- --consultations <file.json> [--semester "FALL 2026"]',
    );
    process.exit(1);
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is not set.');
  const semester = (args.semester ?? process.env.CURRENT_SEMESTER ?? DEFAULT_SEMESTER).trim().toUpperCase();

  const ds = new DataSource({
    type: 'postgres',
    url: databaseUrl,
    entities: [FacultyProfile, FacultyScheduleEntry],
    synchronize: true,
  });

  await ds.initialize();
  try {
    if (args.pdf) await importPdf(ds, args.pdf, semester);
    if (args.consultations) await importConsultations(ds, args.consultations, semester);
  } finally {
    await ds.destroy();
  }
}

main().catch((err) => {
  console.error('Import failed:', err);
  process.exit(1);
});
