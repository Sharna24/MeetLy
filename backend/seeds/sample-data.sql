-- =============================================================================
-- MeetLy sample data: something to see and try on every page.
--
-- HOW TO USE
--   1. Start the backend once, so all tables exist, and sign in once with your account.
--   2. Put your own MeetLy email in "my_emails" below (Part 2). Several emails are fine.
--   3. Local:  psql "postgres://meetly:meetly@localhost:5432/meetly" -f backend/seeds/sample-data.sql
--      Live:   paste this whole file into the Neon SQL Editor and press Run.
--
-- Safe to run again: Part 1 removes the old sample rows (and only those), Part 2 adds fresh
-- ones. Pokes, instants and locations have dates, so run it again shortly before a demo.
-- To remove the sample data for good, run only Part 1.
--
-- Every sample person has an "@example.com" address, so nobody can ever sign in as them.
-- Please never put a real email address in the copy of this file on GitHub.
-- =============================================================================


-- ---------- Part 1: remove old sample rows ----------
-- Deleting a sample person also deletes their friendships, pokes, chats, posts and alerts.
DELETE FROM users WHERE email LIKE '%.sample@example.com';
DELETE FROM chat_groups WHERE id::text LIKE '5a3b1e00-%';
DELETE FROM group_pokes WHERE id::text LIKE '5a3b1e00-%';
DELETE FROM notifications WHERE id::text LIKE '5a3b1e00-%';
DELETE FROM admin_notifications WHERE id::text LIKE '5a3b1e00-%';
DELETE FROM badge_requests WHERE id::text LIKE '5a3b1e00-%';
DELETE FROM routine_entries WHERE id::text LIKE '5a3b1e00-%';
DELETE FROM notices WHERE id::text LIKE '5a3b1e00-%';
DELETE FROM admin_tasks WHERE id::text LIKE '5a3b1e00-%';
DELETE FROM admin_audit_logs WHERE id::text LIKE '5a3b1e00-%';
DELETE FROM reports WHERE id::text LIKE '5a3b1e00-%';
DELETE FROM faculty_schedule_entries WHERE source = 'sample';
DELETE FROM faculty_profiles WHERE source = 'sample';


-- ---------- Part 2: add the sample data ----------
DO $$
DECLARE
  -- CHANGE THIS to your own account. It gets the sample friends, pokes, chats and alerts.
  my_emails text[] := ARRAY['your.name@g.bracu.ac.bd'];
  -- The same value as CURRENT_SEMESTER on the backend.
  v_sem     text   := 'FALL 2026';

  v_today date := (now() AT TIME ZONE 'Asia/Dhaka')::date;
  v_fri1  date; -- the next Friday (nobody has classes, so everyone is free)
  v_fri2  date; -- the Friday after that, still inside the 14-day limit for pokes

  -- sample students
  nadia   uuid := '5a3b1e00-0001-4000-8000-000000000001'; -- close friend, shares class details
  tanvir  uuid := '5a3b1e00-0001-4000-8000-000000000002'; -- close friend, owns the project group
  farhan  uuid := '5a3b1e00-0001-4000-8000-000000000003'; -- shares only busy/free, has an active SOS
  maliha  uuid := '5a3b1e00-0001-4000-8000-000000000004'; -- friend in Ghost Mode
  rafi    uuid := '5a3b1e00-0001-4000-8000-000000000005'; -- friend who keeps the routine private
  sadia   uuid := '5a3b1e00-0001-4000-8000-000000000006'; -- sent you a friend request
  imran   uuid := '5a3b1e00-0001-4000-8000-000000000007'; -- you sent him a friend request
  tasnim  uuid := '5a3b1e00-0001-4000-8000-000000000008'; -- not connected: find her with the search
  shuvo   uuid := '5a3b1e00-0001-4000-8000-000000000009'; -- you blocked him, and he was reported
  kamal   uuid := '5a3b1e00-0001-4000-8000-000000000010'; -- suspended by an admin
  -- sample faculty accounts
  farzana uuid := '5a3b1e00-0001-4000-8000-000000000011'; -- verified
  adnan   uuid := '5a3b1e00-0001-4000-8000-000000000012'; -- verified
  lamia   uuid := '5a3b1e00-0001-4000-8000-000000000013'; -- waiting for verification

  -- things that other rows point to
  v_group   uuid := '5a3b1e00-0002-4000-8000-000000000001';
  v_post1   uuid := '5a3b1e00-0003-4000-8000-000000000001';
  v_post2   uuid := '5a3b1e00-0003-4000-8000-000000000002';
  v_post3   uuid := '5a3b1e00-0003-4000-8000-000000000003';
  v_post4   uuid := '5a3b1e00-0003-4000-8000-000000000004';
  v_post5   uuid := '5a3b1e00-0003-4000-8000-000000000005';
  v_rude1   uuid := '5a3b1e00-0004-4000-8000-000000000001';
  v_rude2   uuid := '5a3b1e00-0004-4000-8000-000000000002';
  v_report1 uuid := '5a3b1e00-0005-4000-8000-000000000001';
  v_report2 uuid := '5a3b1e00-0005-4000-8000-000000000002';
  v_report3 uuid := '5a3b1e00-0005-4000-8000-000000000003';
  v_sos     uuid := '5a3b1e00-0006-4000-8000-000000000001';
  v_gpoke1  uuid := '5a3b1e00-0007-4000-8000-000000000001';
  v_gpoke2  uuid := '5a3b1e00-0007-4000-8000-000000000002';
  v_notice1 uuid := '5a3b1e00-0008-4000-8000-000000000001';
  v_notice2 uuid := '5a3b1e00-0008-4000-8000-000000000002';

  me      record;
  v_admin uuid;   -- one of your accounts, when it is an admin
  v_key   text;   -- makes ids that are different for each account
  v_id    uuid;
BEGIN
  v_fri2 := v_today + 8 + ((5 - extract(dow FROM v_today + 8)::int + 7) % 7);
  v_fri1 := v_fri2 - 7;

  SELECT array_agg(lower(trim(e))) INTO my_emails FROM unnest(my_emails) AS e;
  IF NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = ANY (my_emails)) THEN
    RAISE EXCEPTION 'No MeetLy account uses %. Sign in once first, then put your own email in my_emails.', my_emails;
  END IF;
  SELECT id INTO v_admin FROM users WHERE lower(email) = ANY (my_emails) AND role = 'admin' ORDER BY "createdAt" LIMIT 1;

  -- ===== People and profiles =====
  INSERT INTO users (id, email, name, role, "isVerified", department, "studentId", "officeRoom", phone, bio,
                     "profileComplete", "badgeTitle", "ghostMode", "routineVisibility", "routineDetail", "createdAt") VALUES
    (nadia,   'nadia.sample@example.com',   'Nadia Islam',       'student', true,  'CSE', '00000001', NULL,      '+8800000000001', 'Sample account. Algorithms, tea and long library days.', true, 'Top Poster',  false, 'friends',  'details', now() - interval '60 days'),
    (tanvir,  'tanvir.sample@example.com',  'Tanvir Ahmed',      'student', true,  'CSE', '00000002', NULL,      '+8800000000002', 'Sample account. Backend developer and photographer.',    true, 'Team Player', false, 'friends',  'details', now() - interval '58 days'),
    (farhan,  'farhan.sample@example.com',  'Farhan Kabir',      'student', true,  'BBA', '00000003', NULL,      '+8800000000003', 'Sample account. Debate club and good food.',             true, NULL,          false, 'selected', 'busy',    now() - interval '50 days'),
    (maliha,  'maliha.sample@example.com',  'Maliha Chowdhury',  'student', true,  'EEE', '00000004', NULL,      NULL,             'Sample account. Usually in Ghost Mode.',                 true, NULL,          true,  'friends',  'busy',    now() - interval '45 days'),
    (rafi,    'rafi.sample@example.com',    'Rafi Hasan',        'student', true,  'CSE', '00000005', NULL,      NULL,             'Sample account. Football every Friday.',                 true, NULL,          false, 'nobody',   'busy',    now() - interval '44 days'),
    (sadia,   'sadia.sample@example.com',   'Sadia Karim',       'student', true,  'ENH', '00000006', NULL,      NULL,             'Sample account. Reads two books at the same time.',      true, NULL,          false, 'friends',  'busy',    now() - interval '20 days'),
    (imran,   'imran.sample@example.com',   'Imran Hossain',     'student', true,  'PHR', '00000007', NULL,      NULL,             'Sample account. Pharmacy, cricket and photography.',     true, NULL,          false, 'friends',  'busy',    now() - interval '18 days'),
    (tasnim,  'tasnim.sample@example.com',  'Tasnim Akter',      'student', true,  'ARC', '00000008', NULL,      NULL,             'Sample account. Draws buildings all day.',               true, NULL,          false, 'friends',  'busy',    now() - interval '12 days'),
    (shuvo,   'shuvo.sample@example.com',   'Shuvo Das',         'student', true,  'BBA', '00000009', NULL,      NULL,             'Sample account. Posts too many adverts.',                true, NULL,          false, 'friends',  'busy',    now() - interval '30 days'),
    (kamal,   'kamal.sample@example.com',   'Kamal Uddin',       'student', true,  'EEE', '00000010', NULL,      NULL,             'Sample account. Suspended after a report.',              true, NULL,          false, 'friends',  'busy',    now() - interval '35 days'),
    (farzana, 'farzana.sample@example.com', 'Dr. Farzana Haque', 'faculty', true,  'CSE', 'XFH',      '4M-101S', NULL,             'Sample faculty account. Databases and system design.',   true, NULL,          false, 'friends',  'busy',    now() - interval '55 days'),
    (adnan,   'adnan.sample@example.com',   'Adnan Sami',        'faculty', true,  'EEE', 'XAS',      '4M-115S', NULL,             'Sample faculty account. Circuits and signals.',          true, NULL,          false, 'friends',  'busy',    now() - interval '40 days'),
    (lamia,   'lamia.sample@example.com',   'Lamia Noor',        'faculty', false, 'CSE', 'XLN',      '4M-120S', NULL,             'Sample faculty account, waiting for verification.',      true, NULL,          false, 'friends',  'busy',    now() - interval '1 day');

  -- Farhan shares his routine with chosen friends only: you and Tanvir.
  UPDATE users SET "routineSharedWith" = (
      SELECT json_agg(x.id)::text FROM (SELECT id FROM users WHERE lower(email) = ANY (my_emails) UNION SELECT tanvir) AS x)
    WHERE id = farhan;
  UPDATE users SET status = 'blocked', "warningCount" = 1, "blockCount" = 1, "suspendedAt" = now() - interval '2 days',
                   "suspendedUntil" = now() + interval '30 days', "suspensionReason" = 'Harassment in chat'
    WHERE id = kamal;
  UPDATE users SET "warningCount" = 1,
                   warnings = json_build_array(json_build_object('message', 'Please stop posting adverts.', 'category', 'Spam', 'date', to_char(now() - interval '3 days', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')))::text
    WHERE id = shuvo;

  -- ===== Weekly routines (Home, Find a time, a friend's routine, faculty accounts) =====
  INSERT INTO routine_entries ("userId", semester, "courseCode", section, faculty, room, type, "dayOfWeek", "startMin", "endMin")
  SELECT r.who, v_sem, r.course, r.sec, r.fac, r.room, r.kind, d.day, r.s, r.e
    FROM (VALUES
      (nadia,   'CSE370', '03', 'XFH', '09F-24C', 'class',        ARRAY['SAT','THU'], 570, 650),
      (nadia,   'CSE340', '05', 'XAR', '10C-18C', 'class',        ARRAY['MON','WED'], 480, 560),
      (nadia,   'MAT216', '02', 'XTK', '08D-20C', 'class',        ARRAY['SUN','TUE'], 660, 740),
      (nadia,   'CSE370', '03', 'XFH', '09F-25L', 'lab',          ARRAY['SUN'],       840, 1010),
      (tanvir,  'CSE470', '01', 'XFH', '09G-31T', 'class',        ARRAY['SUN','TUE'], 570, 650),
      (tanvir,  'CSE421', '04', 'XAR', '10E-22C', 'class',        ARRAY['MON','WED'], 660, 740),
      (tanvir,  'CSE470', '01', 'XFH', '10E-24L', 'lab',          ARRAY['WED'],       840, 1010),
      (farhan,  'BUS201', '07', 'XNB', '07A-05C', 'class',        ARRAY['SUN','TUE'], 480, 560),
      (farhan,  'ACT201', '02', 'XRJ', '07A-08C', 'class',        ARRAY['SAT','THU'], 750, 830),
      (maliha,  'EEE205', '01', 'XAS', '11B-12C', 'class',        ARRAY['MON','WED'], 570, 650),
      (rafi,    'CSE220', '09', 'XAR', '09D-19C', 'class',        ARRAY['SAT','THU'], 660, 740),
      (farzana, 'CSE370', '03', NULL,  '09F-24C', 'class',        ARRAY['SAT','THU'], 570, 650),
      (farzana, 'CSE470', '01', NULL,  '09G-31T', 'class',        ARRAY['SUN','TUE'], 570, 650),
      (farzana, 'CONSULTATION', NULL, NULL, '4M-101S', 'office_hours', ARRAY['SUN','TUE'], 840, 930),
      (farzana, 'CONSULTATION', NULL, NULL, '4M-101S', 'office_hours', ARRAY['THU'],       840, 930),
      (adnan,   'EEE205', '01', NULL,  '11B-12C', 'class',        ARRAY['MON','WED'], 570, 650),
      (adnan,   'CONSULTATION', NULL, NULL, '4M-115S', 'office_hours', ARRAY['MON','WED'], 660, 750)
    ) AS r(who, course, sec, fac, room, kind, days, s, e)
    CROSS JOIN LATERAL unnest(r.days) AS d(day);

  -- ===== Faculty page: a sample directory with classes and consultation hours =====
  -- The initials all start with X, so they never mix with real faculty from the official PDF.
  INSERT INTO faculty_profiles (initial, name, designation, department, email, "officeRoom", notes, source)
  SELECT f.initial, f.name, f.title, f.dept, lower(f.initial) || '.sample@example.com', f.office, 'Sample data, not a real schedule.', 'sample'
    FROM (VALUES
      ('XAR', 'Dr. Anika Rahman',    'Associate Professor', 'CSE', '4M-103S'),
      ('XMH', 'Mahir Hassan',        'Senior Lecturer',     'CSE', '4M-107S'),
      ('XSN', 'Samira Nawaz',        'Lecturer',            'CSE', '4M-109S'),
      ('XZI', 'Zubair Iqbal',        'Lecturer',            'CSE', '4M-112S'),
      ('XPD', 'Dr. Priya Dutta',     'Professor',           'EEE', '4M-118S'),
      ('XRA', 'Rashid Alam',         'Senior Lecturer',     'EEE', '4M-121S'),
      ('XTK', 'Dr. Tahmina Khatun',  'Associate Professor', 'MNS', '3K-201S'),
      ('XJB', 'Jahid Bashar',        'Lecturer',            'MNS', '3K-204S'),
      ('XNB', 'Dr. Nusrat Begum',    'Assistant Professor', 'BBA', '2F-305S'),
      ('XRJ', 'Rubina Jahan',        'Senior Lecturer',     'BBA', '2F-308S'),
      ('XEC', 'Elina Costa',         'Lecturer',            'ENH', '2D-110S'),
      ('XWM', 'Dr. Wasif Mahmud',    'Assistant Professor', 'ENH', '2D-114S')
    ) AS f(initial, name, title, dept, office);

  INSERT INTO faculty_schedule_entries (semester, initial, "courseCode", section, room, type, "dayOfWeek", "startMin", "endMin", source)
  SELECT v_sem, c.initial, c.course, c.sec, c.room, c.kind, d.day, c.s, c.e, 'sample'
    FROM (VALUES
      ('XAR', 'CSE340', '05', '10C-18C', 'class', ARRAY['MON','WED'], 480, 560),
      ('XAR', 'CSE421', '04', '10E-22C', 'class', ARRAY['MON','WED'], 660, 740),
      ('XAR', 'CSE220', '09', '09D-19C', 'class', ARRAY['SAT','THU'], 660, 740),
      ('XMH', 'CSE110', '12', '09B-13C', 'class', ARRAY['SUN','TUE'], 480, 560),
      ('XMH', 'CSE111', '07', '10B-15L', 'lab',   ARRAY['SAT'],       840, 1010),
      ('XSN', 'CSE230', '03', '09E-21C', 'class', ARRAY['SAT','THU'], 570, 650),
      ('XSN', 'CSE251', '06', '10D-20C', 'class', ARRAY['SUN','TUE'], 750, 830),
      ('XZI', 'CSE331', '02', '09C-16C', 'class', ARRAY['MON','WED'], 750, 830),
      ('XZI', 'CSE360', '01', '12F-30L', 'lab',   ARRAY['TUE'],       480, 650),
      ('XPD', 'EEE301', '01', '11B-14C', 'class', ARRAY['SUN','TUE'], 660, 740),
      ('XPD', 'EEE309', '02', '11C-15C', 'class', ARRAY['SAT','THU'], 480, 560),
      ('XRA', 'EEE101', '05', '11A-10C', 'class', ARRAY['MON','WED'], 930, 1010),
      ('XRA', 'EEE202', '03', '11D-17L', 'lab',   ARRAY['THU'],       840, 1010),
      ('XTK', 'MAT216', '02', '08D-20C', 'class', ARRAY['SUN','TUE'], 660, 740),
      ('XTK', 'MAT120', '08', '08E-22C', 'class', ARRAY['MON','WED'], 570, 650),
      ('XJB', 'PHY111', '10', '08B-12C', 'class', ARRAY['SAT','THU'], 750, 830),
      ('XJB', 'PHY112', '04', '08F-25L', 'lab',   ARRAY['MON'],       840, 1010),
      ('XNB', 'BUS201', '07', '07A-05C', 'class', ARRAY['SUN','TUE'], 480, 560),
      ('XNB', 'MGT211', '03', '07B-09C', 'class', ARRAY['MON','WED'], 660, 740),
      ('XRJ', 'ACT201', '02', '07A-08C', 'class', ARRAY['SAT','THU'], 750, 830),
      ('XRJ', 'FIN301', '01', '07C-11C', 'class', ARRAY['SUN','TUE'], 930, 1010),
      ('XEC', 'ENG102', '14', '06A-02C', 'class', ARRAY['MON','WED'], 480, 560),
      ('XEC', 'ENG103', '06', '06A-03C', 'class', ARRAY['SAT','THU'], 930, 1010),
      ('XWM', 'HUM103', '09', '06B-06C', 'class', ARRAY['SUN','TUE'], 840, 920),
      ('XWM', 'EMB101', '11', '06C-07C', 'class', ARRAY['SAT','THU'], 570, 650),
      -- consultation hours: when students may visit, and where
      ('XAR', 'CONSULTATION', NULL, '4M-103S', 'office_hours', ARRAY['SUN','THU'], 840, 930),
      ('XMH', 'CONSULTATION', NULL, '4M-107S', 'office_hours', ARRAY['MON','WED'], 570, 660),
      ('XSN', 'CONSULTATION', NULL, '4M-109S', 'office_hours', ARRAY['SAT','THU'], 750, 840),
      ('XZI', 'CONSULTATION', NULL, '4M-112S', 'office_hours', ARRAY['SUN','THU'], 930, 1020),
      ('XPD', 'CONSULTATION', NULL, '4M-118S', 'office_hours', ARRAY['MON','THU'], 660, 750),
      ('XRA', 'CONSULTATION', NULL, '4M-121S', 'office_hours', ARRAY['SAT','TUE'], 570, 660),
      ('XTK', 'CONSULTATION', NULL, '3K-201S', 'office_hours', ARRAY['SAT','WED'], 750, 840),
      ('XJB', 'CONSULTATION', NULL, '3K-204S', 'office_hours', ARRAY['TUE','WED'], 660, 750),
      ('XNB', 'CONSULTATION', NULL, '2F-305S', 'office_hours', ARRAY['SAT','MON'], 840, 930),
      ('XRJ', 'CONSULTATION', NULL, '2F-308S', 'office_hours', ARRAY['MON','THU'], 570, 660),
      ('XEC', 'CONSULTATION', NULL, '2D-110S', 'office_hours', ARRAY['SUN','TUE'], 570, 660),
      ('XWM', 'CONSULTATION', NULL, '2D-114S', 'office_hours', ARRAY['MON','WED'], 750, 840)
    ) AS c(initial, course, sec, room, kind, days, s, e)
    CROSS JOIN LATERAL unnest(c.days) AS d(day);

  -- ===== Friendships between the sample people =====
  INSERT INTO friendships ("requesterId", "addresseeId", status, "createdAt", "acceptedAt")
  SELECT f.a, f.b, 'accepted', now() - interval '40 days', now() - interval '39 days'
    FROM (VALUES (nadia, tanvir), (nadia, farhan), (nadia, rafi), (nadia, tasnim), (tanvir, farhan),
                 (tanvir, rafi), (tanvir, shuvo), (farhan, rafi), (kamal, nadia)) AS f(a, b);

  -- ===== Feed: posts, instants, pictures, likes and comments =====
  INSERT INTO posts (id, "authorId", kind, body, image, "hasImage", "expiresAt", "createdAt") VALUES
    (v_post1, nadia,  'post',    'Finally finished my data structures assignment. Tea at the cafeteria, anyone?', NULL, false, NULL, now() - interval '3 hours'),
    (v_post2, tanvir, 'post',    'Evening view from the campus rooftop.', decode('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I+a61CzG78KRl/PZZgZsOMzdQUzdQUzdQUzdQUzdQVHeJ6q77bjKCVf2BcqTibt2ImB/tPYo2A78I+a61CzG78KRl/PZh4Ge0cHYTtaouJ2yhRJx/dqNEm6C7si5UrE3bsRMt/tPYouWfdwj5rrUHMbvwpGX89mHls9o4Owna1RcTtlcmR9SD2n9gqx5RisH5T4pd0uHaFypWJu1uZvkKIWyP6jCexRSJD1/ZTN8hRyPVdag5jd1M3yFSCPTv/PZhlsjOowhTN8hOLZT1F1qikTO6/hTN8hTN8hTN8hTN8hTN8hTN8hTN8hTN8jsBzarwqURM3r+LfIs1lOoTGtcZj0CkCc2pSBSBSBSBSBQaK2I2uY3rkWayosEMeW1qRNbWFIFIFIEyEHPArvXIs1lRaI2GyuYqQKQKX6qlIFIFIFIFIE2hMc1pmPULkWayjQWAH6ynNqCkUgUgUgUGjtiE1krkWayuRZrK5FmsrkWayqPAEaesnouRZrK5FmsrkWaypApApApApAi3qApAuRZrKjUdsMiolSBSBSBSJrawpBwiZb/AGng/wDFqiZZ93CkZzvhG4pl1iDms34UrK+eP72oeWz2jg7Cdk+5C4WKJidtZoP8vx2XYhwFwVLxN2sG4pl3GJlv9p4P/FqiZZ93Ck5zvhG4pl1iBms34UrK+eP72oeWz2jg7C7ZPuQuFih4nbWaB/L8dl2IcBcFTMTdrBuKZdwnZqCiOb6b/qGE8H/i1RHNEM9RiU7NQVII9Z3XwjcUy6xBI9VnX8qdmoKlOb6V4v4/vahub6bPqGEKdmoJz2Sn6hcn3IXCxRCA53UXKdmoKdmoKdmoKdmoKgkD1evhTs1BTs1BTs1C0cQ4B7Kh9QVLILm9RdYNxTLv+U3/xAApEAEBAQABAQcFAAMBAQAAAAAAEQFRYSAwMXGhsfEQIUGR8EBQgYDR/9oACAEBAAE/EP8AeRERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERE/3sRERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERP97EREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREXHjuOgdA6B0DoF5YiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiIiPb+3a9aiIiIiIiIiIiIiIiIiIiIiIiIiIiJ3ns/bteo/zOkdI6R0jpHSOk/xPa+3a9V/iZrdzMy6kQdDw3bz+7dfH9J4frfOPv3/AFzus8M7iNZprwzK6+/p19/Tr7+nX39Ovv6dff06+/ptvAsR7D27XrkREREREREREREZYZ/d6dnczcm5cfDcncY+2eSIiIiJ3Vhj2Xt2vXIiIiIiIiIiIiPvO+H39vHf/ON1m7m+Odx4HkiIiIid17Y9t7dsoiIiIiIiIiIiJciO4h59/fceB5NXG624651zrnXOudd3XvVfp7T27gvG8jqa6muprqa6muprqa6m9z7X2+K7jV8+dx4Hl3Kf2uO49V+nsPbuO8Xydz/a4+vzuPncfO4+dx87jHDO5idvHV/GN3dbu+O7e48Dy7iI/kcdx66j2/t2+jx/J3P8jhHqXa9AYw3w9qn8T1TuPA8u5D+Bx3HqX09v7dw3j+Tuf4HH09S7dZu6zc2bj8Of+48DHSOb7xi/jujwPLuK+Sfyoi5yucrnK5yucrnK5yx3x4nyTZPePZc5XOVzlc5XOWsy+4fJN+5jwLnK5yucrnK5yucrnK5y/lRHyTqmflc5XOVzlc5XOWCuD5J8k+SfJPknyT5J8kucrnK5yucrnK5yucoHFy0RwXOVzlc5XOVzlc5+m/eL6a62sJmutrra62utrra1+8JH03D2tkbjM3brC1dbXW11tb71NT6btM67XW11tR4jra62utrra62vvF8N+m7B4OMLVmNzNuutrra62s1xTOzu7v24vtk7G7vW11tdbXW11tYZZ4utrJU5rquOtrra62txmbt1hautv0/ucdxerfT+ro9A9/tR4nk7n/c4+nrT33oO5r3u7P0HZr0D3/r/AHOO4vXvp/N0ege/2k8Xydz/ALnH09Ye+9B3Je53Z+g7Jege/wDT5PG+fmmcLnONYXOcXOcXOcXOcXOcUPLzPk8b44n/AMNZ4n4az91znFznFznGSmIfJ406m32flc5xc5xcbnOLnOLnOLnOLnOM9/NM4fJ46xX5az92s8T8LnOLnOLnOLzkfJ4+Tx8nj5PH35jLp8nj5PHyeLnOLnOLnOLnOLnON47nOOgPnE52LnOLnOLnONZ4n4az91znP/Uv/8QAMBEAAQMCAwYFBAIDAAAAAAAAAQACEQMSECBxBCExMlGBEyIzUpEUMEFCI2BhcHL/2gAIAQIBAT8A/wB60+PbE8D9+D0UHooPTNa7oVa7oVa7oUQRxCp83bE8D9p7w0Ivcfyg5w4EqnUnceKpfn7AO8ZKnKqXMdMTwOilSpUqVKlSpVQy7JRMgnTIJJgKx/RWP6Kx/RA7xkq8io8x0xdynRM5265Sd5w39Fv6J4hxyUOB7ZKXOMgO8a5K3IqHOdMXcrtFTPnbrlJ3nVbPwdjXEvKIIwa2N5Wz/t2yUfUGQCnI85+MlaLN5gKjbcbXTuxdynRMDL2w88emUinJ85+FQtAdaZxqhl5l0HRRT95+EGsIJvMD/Cin7z8Khb5rTOSkGXiHSdMjT5hqjjtHp91s3qH/AJxfyO0KpH+RmuAxcfMdVs3B+O0eqVKZ6dXspWy/v2yUPVHfINmAIN6lSpVRviNtmFSo+G4m6dylSjvBHUJuzhrgbuBUqVKlHZgSTeqVPwwd8ypUqpQvcXXQvpR70KADXNu4wvpR71Sp+FdvmVKlSqdCx91ylSp/rf8A/8QAMBEAAgIBAAgEBQQDAAAAAAAAABEBAgMEEBIgMjNScRMhMYEUQlFykSMwU2FAQWD/2gAIAQMBAT8A/wA5CEIQhCEIQhCEIQhCEIQhCEIQhCEIQhCEIQhCEIQhCEIQhCEIQhCEIQhCEIQhCEIQhCEIQhCEIQhCEIQhCEIQhCEIQhCEIQhCEIQhCEIQhCEIQhCEIQhCEIQhCEIQhCEIQhCEIQhCEIQhCEIQhCEIQhCEIWryPLUhCEIQhCEIQhCEIQhCEIQhGkcEd9deKvcQhCEIQhCEIRMxHrMG1Xqg2q9UG1XqgQhC1eJj64PEx9cHiY+uCLUtKi0SaTwR92unHXvAhCEIQhCL2ikMtkvb/ZFrR6TJiy7XlPqaV8nvuIQhFuGe25o3N9jSuXH3a6cde8ftZpd5/rW0aTLjHO5NorDmVB4+LqPHxdR4+LqLcM9tzR+Z7Gk8uPu104694MvLv23a8MdhwbUfWDaj6wZoV5n67mkwoxxuZ+VPtuW4Z7bmj8z2NJ4I+7XTjr3gycu/bdrwx2NJ9aa8dIvhgtS1fWCKzPpBjxbMu3qaV8nvuZ+VO5Nsqn9OPzuYZtF/KHKM1rzSHRQ/rrq9qO5e2XYs6Ql9d2LZVH6cfkzzednaqteK2SKQqRMdzay/xx+ScmSJiPDhz/ZtZf44/Jnm87O1VbmW2SccukRHfctwz2J14OZ7GkcEd9deKvcycFu27XhjsaT8uvBy41X5uL31aT8nvuZuXO5OkyuEYxlL7FmjJmm8JDGRZTEltIm0TGyMYxkaTMRwmTL4i8kMZTPNKrZPiZ6Sc8zattn0Z8TPSZMu2vJIYxl882qtkYx/83//2Q==', 'base64'), true, NULL, now() - interval '1 day'),
    (v_post3, farhan, 'instant', 'At the book fair until 4 pm. Come and say hi!', NULL, false, now() + interval '23 hours', now() - interval '1 hour'),
    (v_post4, rafi,   'post',    'Looking for two more players for the Friday football match.', NULL, false, NULL, now() - interval '2 days'),
    (v_post5, shuvo,  'post',    'CHEAP FOLLOWERS!!! Message me now and get 1000 more for free!!!', NULL, false, NULL, now() - interval '4 days');
  INSERT INTO post_likes ("postId", "userId")
  SELECT l.p, l.u FROM (VALUES (v_post1, tanvir), (v_post1, farhan), (v_post2, nadia), (v_post2, farhan), (v_post2, rafi),
                               (v_post3, tanvir), (v_post4, farhan)) AS l(p, u);
  INSERT INTO post_comments ("postId", "authorId", body, "createdAt") VALUES
    (v_post1, tanvir, 'I am in! 5 pm?',                       now() - interval '2 hours 40 minutes'),
    (v_post1, farhan, 'Save me a seat.',                      now() - interval '2 hours 10 minutes'),
    (v_post2, nadia,  'Beautiful! Which floor is this?',      now() - interval '20 hours'),
    (v_post4, farhan, 'Count me in.',                         now() - interval '1 day 20 hours');

  -- ===== Location sharing (Home) =====
  INSERT INTO check_ins ("userId", building, room, "createdAt", "expiresAt") VALUES
    (nadia,  'library',   'Reading room', now() - interval '20 minutes', now() + interval '14 days'),
    (tanvir, 'cafeteria', NULL,           now() - interval '10 minutes', now() + interval '14 days');

  -- ===== SOS: Farhan has an active alert, Nadia had one that ended =====
  INSERT INTO trusted_contacts ("userId", "trustedUserId") VALUES (farhan, tanvir), (nadia, tanvir);
  INSERT INTO sos_alerts (id, "userId", status, latitude, longitude, accuracy, "startedAt", "locationUpdatedAt", "resolvedAt") VALUES
    (v_sos, farhan, 'active', 23.7725, 90.4253, 15, now() - interval '6 minutes', now() - interval '1 minute', NULL);
  INSERT INTO sos_alerts ("userId", status, "startedAt", "resolvedAt") VALUES
    (nadia, 'safe', now() - interval '9 days', now() - interval '9 days' + interval '12 minutes');
  INSERT INTO sos_responses ("alertId", "responderId") VALUES (v_sos, tanvir);

  -- ===== Group chat (you join it in the loop below) =====
  INSERT INTO chat_groups (id, name, "ownerId", "createdAt") VALUES (v_group, 'CSE470 project team', tanvir, now() - interval '3 days');
  INSERT INTO chat_group_members ("groupId", "userId", "joinedAt", "lastReadAt")
  SELECT v_group, u, now() - interval '3 days', now() FROM unnest(ARRAY[tanvir, nadia, farhan]) AS u;
  INSERT INTO group_messages ("groupId", "senderId", body, "createdAt") VALUES
    (v_group, tanvir, 'Welcome to the project group!',       now() - interval '2 days 20 hours'),
    (v_group, nadia,  'I finished the friends page.',        now() - interval '1 day'),
    (v_group, farhan, 'Can someone test the poke page?',     now() - interval '40 minutes'),
    (v_group, tanvir, 'I will do it tonight.',               now() - interval '35 minutes');

  -- ===== Group pokes from friends (you are invited in the loop below) =====
  INSERT INTO group_pokes (id, "organizerId", motive, date, "startMin", "endMin", status, "createdAt") VALUES
    (v_gpoke1, tanvir, 'Practise the project demo together', v_fri2, 840, 930, 'open',      now() - interval '5 hours'),
    (v_gpoke2, nadia,  'Group lunch',                        v_fri1, 720, 780, 'confirmed', now() - interval '2 days');
  INSERT INTO group_poke_invitees ("pokeId", "userId", answer, note, "suggestDate", "suggestStartMin", "suggestEndMin", "respondedAt") VALUES
    (v_gpoke1, nadia,  'yes',     'I will bring the slides.',    NULL,   NULL, NULL, now() - interval '4 hours'),
    (v_gpoke1, farhan, 'suggest', 'Can we start one hour later?', v_fri2, 900,  990,  now() - interval '3 hours'),
    (v_gpoke2, tanvir, 'yes',     NULL,                          NULL,   NULL, NULL, now() - interval '1 day');

  -- ===== Notices =====
  INSERT INTO notices (id, title, body, "createdById", "audienceType", attachments, "createdAt")
  SELECT n.id, n.title, n.body, coalesce(v_admin, farzana), 'selected', n.files, n.at
    FROM (VALUES
      (v_notice1, 'Library stays open until 10 pm in exam week', 'The library is open from 8 am to 10 pm during the exam week. Please carry your student ID card. (Sample notice)',
        NULL::text, now() - interval '6 hours'),
      (v_notice2, 'Project showcase: register your team', 'Teams can show their project to visitors on the ground floor. Register before Thursday. (Sample notice)',
        '[{"id":"5a3b1e00-0009-4000-8000-000000000001","type":"link","name":"University website","url":"https://www.bracu.ac.bd"}]', now() - interval '2 days')
    ) AS n(id, title, body, files, at);
  INSERT INTO notice_recipients ("noticeId", "userId")
  SELECT n, u.id FROM unnest(ARRAY[v_notice1, v_notice2]) AS n, users u
   WHERE u.email LIKE '%.sample@example.com' OR lower(u.email) = ANY (my_emails);

  -- ===== Badges that sample people already accepted =====
  INSERT INTO badge_requests (id, "userId", title, category, reason, status, "respondedAt", "createdAt") VALUES
    ('5a3b1e00-0010-4000-8000-000000000001', nadia,  'Top Poster',  'post',    'Shares helpful posts every week.', 'accepted', now() - interval '7 days', now() - interval '8 days'),
    ('5a3b1e00-0010-4000-8000-000000000002', tanvir, 'Team Player', 'overall', 'Always helps the project team.',   'accepted', now() - interval '5 days', now() - interval '6 days');

  -- ===== Reports, evidence, warnings and appeals (admin panel) =====
  INSERT INTO messages (id, "senderId", "receiverId", body, "readAt", "createdAt") VALUES
    (v_rude1, kamal, nadia, 'Send me your assignment answers.',         now() - interval '3 days', now() - interval '3 days 2 hours'),
    (v_rude2, kamal, nadia, 'Answer me or you will regret it, stupid.', now() - interval '3 days', now() - interval '3 days 1 hour');
  INSERT INTO reports (id, "reporterId", "reportedUserId", category, note, status, "validatedStatus", "itemType", "itemId", "actionTaken", "adminNote", "resolvedAt", "createdAt") VALUES
    (v_report1, nadia,  kamal, 'Harassment', 'He keeps sending me rude messages.', 'blocked', 'resolved', 'message', v_rude2::text, 'suspended', 'Suspended for 30 days.', now() - interval '2 days', now() - interval '3 days'),
    (v_report2, tanvir, shuvo, 'Spam',       'This post is an advert.',            'open',    'pending',  'post',    v_post5::text, NULL,        NULL,                     NULL,                      now() - interval '5 hours'),
    (v_report3, farhan, shuvo, 'Spam',       'He sends the same advert to everyone.', 'warned', 'resolved', NULL,   NULL,          'warned',    'First warning sent.',    now() - interval '3 days', now() - interval '4 days');
  INSERT INTO report_evidence ("reportId", "itemType", "originalItemId", "senderId", "receiverId", "senderLabel", "receiverLabel", "textContent",
                               "originalCreatedAt", "isContext", "contextDirection", "contextIndex") VALUES
    (v_report1, 'message', v_rude1::text, kamal, nadia, 'Kamal Uddin', 'Nadia Islam', 'Send me your assignment answers.',         now() - interval '3 days 2 hours', true,  'before', 1),
    (v_report1, 'message', v_rude2::text, kamal, nadia, 'Kamal Uddin', 'Nadia Islam', 'Answer me or you will regret it, stupid.', now() - interval '3 days 1 hour',  false, NULL,     NULL),
    (v_report2, 'post',    v_post5::text, shuvo, NULL,  'Shuvo Das',   NULL,          'CHEAP FOLLOWERS!!! Message me now and get 1000 more for free!!!', now() - interval '4 days', false, NULL, NULL);
  INSERT INTO warnings ("userId", "reportId", category, message, "createdAt") VALUES
    (shuvo, v_report3, 'Spam', 'Please stop posting adverts.', now() - interval '3 days');
  -- Who handled the report (shown in the report and in the block review).
  INSERT INTO admin_audit_logs (id, "adminId", "reportId", action, details, "createdAt") VALUES
    ('5a3b1e00-0015-4000-8000-000000000001', v_admin, v_report1, 'suspend', 'Sample data: suspended for 30 days.', now() - interval '2 days'),
    ('5a3b1e00-0015-4000-8000-000000000002', v_admin, v_report3, 'warn',    'Sample data: first warning sent.',    now() - interval '3 days');
  INSERT INTO block_review_requests ("userId", email, "reportId", status, "createdAt") VALUES
    (kamal, 'kamal.sample@example.com', v_report1, 'pending', now() - interval '1 day');

  -- ===== Admin tasks =====
  INSERT INTO admin_tasks (id, title, description, type, status, priority, "dueDate", "completedAt", "assignedToId", "relatedReportId", "relatedUserId", "createdAt") VALUES
    ('5a3b1e00-0011-4000-8000-000000000001', 'Review the report about Shuvo Das',   'Tanvir reported an advert in the feed.',              'report_review',        'pending',     'medium', now() + interval '10 days', NULL, v_admin, v_report2, shuvo, now() - interval '5 hours'),
    ('5a3b1e00-0011-4000-8000-000000000002', 'Verify faculty account: Lamia Noor',  'A new faculty account is waiting for verification.',  'faculty_verification', 'pending',     'high',   now() + interval '10 days', NULL, v_admin, NULL,      lamia, now() - interval '1 day'),
    ('5a3b1e00-0011-4000-8000-000000000003', 'Block review: Kamal Uddin',           'Kamal asks for a review of his suspension.',          'block_review',         'pending',     'medium', now() + interval '12 days', NULL, v_admin, v_report1, kamal, now() - interval '1 day'),
    ('5a3b1e00-0011-4000-8000-000000000004', 'Prepare the project showcase',        'Collect the team names and book the space.',          'manual',               'in_progress', 'low',    now() + interval '14 days', NULL, v_admin, NULL,      NULL,  now() - interval '2 days'),
    ('5a3b1e00-0011-4000-8000-000000000005', 'Welcome the new students',            'Post a welcome notice for new accounts.',             'manual',               'done',        'low',    now() + interval '5 days',  now() - interval '1 day', v_admin, NULL, NULL, now() - interval '6 days');

  -- ===== Everything that belongs to YOUR account =====
  FOR me IN SELECT id, role FROM users WHERE lower(email) = ANY (my_emails) LOOP
    v_key := me.id::text;

    -- A routine, only when you have none yet.
    IF NOT EXISTS (SELECT 1 FROM routine_entries WHERE "userId" = me.id) THEN
      INSERT INTO routine_entries (id, "userId", semester, "courseCode", section, faculty, room, type, "dayOfWeek", "startMin", "endMin")
      SELECT ('5a3b1e00-0012-4000-8000-' || substr(md5(v_key || r.course || r.kind || d.day), 1, 12))::uuid,
             me.id, v_sem, r.course, r.sec, r.fac, r.room, r.kind, d.day, r.s, r.e
        FROM (VALUES
          ('CSE470', '01', 'XFH', '09G-31T', 'class', ARRAY['SUN','TUE'], 570, 650),
          ('CSE340', '05', 'XAR', '10C-18C', 'class', ARRAY['MON','WED'], 480, 560),
          ('CSE470', '01', 'XFH', '10E-24L', 'lab',   ARRAY['WED'],       840, 1010),
          ('MAT216', '02', 'XTK', '08D-20C', 'class', ARRAY['SAT','THU'], 660, 740)
        ) AS r(course, sec, fac, room, kind, days, s, e)
        CROSS JOIN LATERAL unnest(r.days) AS d(day);
    END IF;

    -- Friends, one request you received and one you sent. Shuvo is on your blocked list.
    INSERT INTO friendships ("requesterId", "addresseeId", status, "createdAt", "acceptedAt") VALUES
      (nadia,  me.id, 'accepted', now() - interval '38 days', now() - interval '37 days'),
      (me.id, tanvir, 'accepted', now() - interval '36 days', now() - interval '35 days'),
      (farhan, me.id, 'accepted', now() - interval '30 days', now() - interval '29 days'),
      (maliha, me.id, 'accepted', now() - interval '25 days', now() - interval '24 days'),
      (me.id,  rafi,  'accepted', now() - interval '22 days', now() - interval '21 days'),
      (sadia,  me.id, 'pending',  now() - interval '2 hours', NULL),
      (me.id,  imran, 'pending',  now() - interval '1 day',   NULL);
    INSERT INTO blocks ("blockerId", "blockedId", "createdAt") VALUES (me.id, shuvo, now() - interval '3 days');

    -- Pokes in every state. The first and the third wait for YOUR answer.
    INSERT INTO pokes ("senderId", "receiverId", motive, date, "startMin", "endMin", "proposedById", status, round, "createdAt", "updatedAt", "respondedAt") VALUES
      (nadia,  me.id,  'Lunch at the cafeteria?',        v_fri2,      660, 720,  nadia,  'pending',   0, now() - interval '30 minutes', now() - interval '30 minutes', NULL),
      (me.id,  tanvir, 'Study for CSE470 together?',     v_fri2,      720, 810,  me.id,  'pending',   0, now() - interval '4 hours',    now() - interval '4 hours',    NULL),
      (me.id,  farhan, 'Work on the project report?',    v_fri2,      960, 1020, farhan, 'pending',   1, now() - interval '1 day',      now() - interval '2 hours',    NULL),
      (tanvir, me.id,  'Tea break?',                     v_fri1,      600, 660,  tanvir, 'accepted',  0, now() - interval '2 days',     now() - interval '1 day',      now() - interval '1 day'),
      (me.id,  rafi,   'Football after class?',          v_today - 3, 960, 1050, me.id,  'rejected',  0, now() - interval '5 days',     now() - interval '4 days',     now() - interval '4 days'),
      (farhan, me.id,  'Debate practice?',               v_today - 5, 840, 900,  farhan, 'cancelled', 0, now() - interval '7 days',     now() - interval '6 days',     now() - interval '6 days');

    -- Group pokes: two invitations, and one that you organise.
    INSERT INTO group_poke_invitees ("pokeId", "userId", answer, "respondedAt") VALUES
      (v_gpoke1, me.id, 'pending', NULL),
      (v_gpoke2, me.id, 'yes',     now() - interval '1 day');
    v_id := ('5a3b1e00-0007-4000-8000-' || substr(md5(v_key || 'movie'), 1, 12))::uuid;
    INSERT INTO group_pokes (id, "organizerId", motive, date, "startMin", "endMin", status, "createdAt") VALUES
      (v_id, me.id, 'Movie afternoon?', v_fri2, 1020, 1100, 'open', now() - interval '8 hours');
    INSERT INTO group_poke_invitees ("pokeId", "userId", answer, note, "respondedAt") VALUES
      (v_id, nadia,  'yes',     'Great idea!',             now() - interval '7 hours'),
      (v_id, tanvir, 'no',      'I have a family dinner.', now() - interval '6 hours'),
      (v_id, farhan, 'pending', NULL,                      NULL);

    -- One-to-one chats. Two messages from Nadia are unread, and Tanvir sent a picture.
    INSERT INTO messages ("senderId", "receiverId", body, "readAt", "createdAt") VALUES
      (nadia,  me.id, 'Hey! Are you going to the CSE470 class?',                  now() - interval '1 day',  now() - interval '1 day 3 hours'),
      (me.id,  nadia, 'Yes, I will be there at 11.',                              now() - interval '1 day',  now() - interval '1 day 2 hours 50 minutes'),
      (nadia,  me.id, 'Great. Can we go over the class diagram before the demo?', now() - interval '1 day',  now() - interval '1 day 2 hours 45 minutes'),
      (me.id,  nadia, 'Sure, let us meet in the library.',                        now() - interval '1 day',  now() - interval '1 day 2 hours 40 minutes'),
      (nadia,  me.id, 'I just poked you for lunch. Are you free on Friday?',      NULL,                      now() - interval '25 minutes'),
      (nadia,  me.id, 'Also, I found a good example of the MVC pattern.',         NULL,                      now() - interval '24 minutes'),
      (farhan, me.id, 'Thanks for the notes yesterday!',                          now() - interval '2 days', now() - interval '2 days 1 hour');
    v_id := ('5a3b1e00-0004-4000-8000-' || substr(md5(v_key || 'picture'), 1, 12))::uuid;
    INSERT INTO messages (id, "senderId", "receiverId", body, "hasImage", "readAt", "createdAt") VALUES
      (v_id, tanvir, me.id, 'This is my database sketch.', true, now() - interval '4 hours', now() - interval '5 hours');
    INSERT INTO message_images ("messageId", image) VALUES (v_id, decode('/9j/2wBDABISEhITEhQWFhQcHhseHCkmIiImKT4sMCwwLD5eO0U7O0U7XlNlUk1SZVOWdmhodpatkYqRrdK8vNL/+///////2wBDARISEhITEhQWFhQcHhseHCkmIiImKT4sMCwwLD5eO0U7O0U7XlNlUk1SZVOWdmhodpatkYqRrdK8vNL/+///////wgARCAEsAeADASIAAhEBAxEB/8QAGgABAAMBAQEAAAAAAAAAAAAAAAMEBQYCAf/EABkBAQEBAQEBAAAAAAAAAAAAAAABAgQFA//aAAwDAQACEAMQAAAA7YUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAilx9o3NyeregYH2N5gRV0jmx0jmx0jmx0jmx12lw/ccEDmAAAAAAAAAM3S4fpbjF89t3GArfYqNphea33O+a6RzY6RzY7uXH2PKgYAMfYztuQ2rz1bRj0mGXl9Q25d1Dbl3UDl3UDl3UDn+4w9zzoHKAAAAAAAAAcP3GF1Me3pO21INJlnx6grQaCMKp1D7OXdQrl3UBsZ2j48DABSu0i/wDPtSLYAAAAAIJa9etBnq0GeNBnjQZ40GeNBnjQZ40GeNBnjQZ40IqliLRSLqiLMtIXUE4EAAULtK7QACldpF8y41GT9rVEAAAAQSxS0AAAAAAAAAAilhLCpWNRjTGmxxsMuI2RAAFC7RvUAApXaRfMqNVRhrUEAAAAVat2WvHugq+IAAAAAAAAU7gqLYqLYqLYqLYqLYqLYqfLghmAABWsiv4tir8tiv8AZxBHboFhOIE4gTijeB49jNnt16sM26SiAAAAAAAAAAAAAAAAAAAAAFC/Qq+IAAAAAUroztBn1oqV2AAAAAAAAAAAAAAAAAAAAFC/Qq+IAAAAAAAipaSq9irXNJ49wAAAAAAAAAAAAAAAAAAoX6FXxAAAAAAAAAFBf8V7Zs5bEAAAAAAAAAAAAK1nH2z2Pc9e3EEGV5Tp6bEOa02GONhjjYY46Tc4fuPNgcoAAAAABXsDNuy0qus7QPuHucP0tBnyd9uKM0WGV422GOrYY42GONhjjt7OPseNAwAY+xQ24/W33o3m3SI5vP7RpxLtm3Eu2HEu2HEu2HI9xmafBA5gAAAAAAAHzP0RS5Ts87pYnrpXVeb8dOOQg7Z9HEu2VxLthxLthxLthR2KF/yoGACldpF+OSGPvyX5Ufz1KBAAAEEsUtAAAAAAAAAAIpYj3I8lS19FW2+gQAABQu0rtAAKV2kXyhF9U8VeUJyb1naMAAAQSxS0AAAAAAAAAAilgLH2OuXGfoAQAAABQu0b1AAKV2kXzMjTZnytRlasAAAAQSxS0AAAAAAAAAAq2hntBWe0BntAZ7QGe0BntAZ7QHn0QAAgnFNcFNcFNcFNcFNcFNcFNcFK6AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAH//xABJEAACAQICBAcMBwcDBAMAAAABAgMABBESBRUhMhMUMVNUdKMWIDBAQVFSVWNkkpMiNFBhcXPRECNCRIGxwXKRsjNwgKKCoeH/2gAIAQEAAT8A/wC+c00cEbSSNgq1ryDmZK17DzEla9h5iStew8xJWvYeYkrXsPMSVr2HmJK17DzEla9h5iStew8xJWvYeYkrXsPMSVr2HmJK17DzElWulILl+DAZH8gbxe60pBbPwZDO45Qta9h5iStew8xJWvYeYkrXsPMSVr2HmJK17DzEla9h5iStew8xJWvYeYkrXsPMSVr2HmJK17DzEla9h5iSteQczJUMsc8ayRnFW7/TX1RPzR+wwyjNjG4ykA7DsJpoJ0ZUaFwzcgKnE0Le4LsghkzDlGU4ijBMqCRonCekQcPBWf1u3/NXxe8+t3H5rVBaSTRTSjEJGNpwJriswSRnRkyDHAqdu3CjBOCgML4vujKdtGCYFVMTgtujA7aeynUQ/QYtICQgBxGBwpLOeRJSEOZGVSmBzYtQt5CmIVi3CZMuU441wE+ZV4J8zboynE06PGxV0KsOUEYHvtC/VH/NPf6b+qJ+aKBwINSX1vmmeMyBpJo5OQDLlo39sJY2CE7JAxC5d/7sae+jyzKhbbCiIQMvI2NSXcD2nBnEvkVRswIw85B2jwVp9bt/zU/v4vd/W7j81/71DOsdvPGScXKEf0NPfRtLev8ASIky5AfuYGjpGDh45Bmy8PwjDLUN9EqQh85IM2Y+UCQcopb2FeBUO5CxMhLIDjicdoqW8hK3IiDrnaMj/wCNRXkE16mGIDXnCbfNhQvYY+CVXkODSFmKg7+zCryWKWUNECAEAP8A+DE99oT6o/5p7/SMYlW1jPI9yimu5sdL/wDSu5v3zs67m/fOzrub987Ou5v3zs67m/fOzrub987Ou5v3zs67m/fOzrub987Ou5v3zs67m/fOzrub987Ou5v3zs6l0StibWThi7G5jXkw8Xi0St8bqThijC5kXkxrub987Ou5v3zs67m/fOzrub987Ou5v3zs67m/fOzrub987Ou5v3zs67m/fOzrub987Ou5v3zs67m/fOzrub987Ou5sdL/APStHRiJbqMciXLqO/vN+x63HROAJp9IQKIRiC8hjGUHnD4XS25Z9bj8X0TuXnW5KeeGN0R5AGbkBoXlqUZxMuC4Y/1pLmCTclU7Cfh5a41b5kXhVxYAgfjyUb+0ijd+EDFSBgPvOFcat85ThVzAEkUukLZnIDjIIy5fHZsOFQXMdwZsm0IwXHz7Ae/s9++63J395v2PW46YZlYecUmjp4wiB48nCQu3nxjw/TwumQxhtQrZSbqPA1xe+6f2S1xe+6f2S1xe+6f2S1xe+6f2S1xe+6f2S1xe+6f2S1xe+6f2S1xe+6f2S1xe+6f2S1xe+6f2S1xe+6f2S1xe+6f2S1xe+6f2S1xe+6f2S1xe+6f2S1xe+6f2S1xe+6f2S1xe+6f2S1xe+6f2S1xe+6f2S1xe+6f2S1xe+6f2S1oYMIboM2Yi6kxNT2vDSsxbAGB4vipNGTDK5dc6ZMm12Byf6jUVndlpJMUVy8ynEHAiQg4ihoqRSPpgr+6LYs/LGAKGjJwsoEiAEbBtIxDBv6VquUs2LrgXkfeflepdHu4QB1GWBEH4owarWGWJrh5SmMjhsF5BgoHf2e/fdbk7+837Hrcfh9Lbln1uPxfRO5edbk/YzqmGY4YkAfiazqHCY/SIJA+4d7w0fBGXOMgBJP4d/Z7991uTv7zfsetx0+ORsOXA0be4iiQIkpzQRcJtO9jtqO2nbBJElyAzEcq8oXLT212qKEEmBigMvK2JxOatHpKkBEmbfYqCMMB/ufBaW3LPrcfi+id2963JWlI55HAjjcjgmwIxP0v6EVwFwzxl4pjLw0TB/wCEIAK4vOVGEM4l4syyOSdrl15Klt7iO6OTOEDx8EQCcFHLtzUsF1lnTJNgQCTtzb344NTQ3pSPFHCBZAAAx247DhmBFCK+FypkL4h48GyndAGO3NhUltPxZkeGZsYJBGF8jljQ5B31lvXvW5e/vN+x63H4fTSl4bVQxXG6TaK4xc2uy6XPHzyD/ktJIkiB0YMp5CPFWtpFleW3uGhZ98YBlasmkvWHZLWTSXrDslrJpL1h2S1k0l6w7JayaS9YdktZNJesOyWsmkvWHZLWTSXrDslrJpL1h2S1k0l6w7JayaS9YdktZNJesOyWsmkvWHZLRj0iwwOkT/SNQaghSCJY0xwHn2kk+U9/eb9j1uOnYqjMBiQCcKj0heGNQMuLiLAnLszuF8jGheXURxklQoJJk3ObQtjUd7NJKscmBweA7QBvk+iTWjSTYWhPNL4LS25Z9bj/AGPZZXMtq/AueUcqN+IpL3Iwiuk4FzyHlRvwP2VdQNNGAjBZEdXQn0loX9+Bt0eCfulFC6uBjhopBiecWuOXXqsfNWlubhd3RKD8JFoX14oAGjQAParXH771d2wrj996u7YVHpW7lz5NH7jlD+9HKK4/feru2FcfvvV3bCuP33q7thXH771d2wrj996u7YVx++9XdsKc3d5LCZolhiifPlzZizftdEkUo6hlPKDXF7i122rZ4+Zc/wDFqgvIpyU2pKOWN9jD7QsP5zrUnhJ7aG4AEi7RusNjL+BrPeWm+DcQ+kN9f1qGeKdA8Thl+zrD+c61J4aayR3MsTGKb01/yPLQvJICEvEC+aZdw/pQIYAggg8hH2ZYfznWpPDkAggjEGjZyQEvZuE88Tbh/Sob1HcRSqYZvQby/wCk+X7LsP5zrUniM0EU6FJUDLWS8tNwmeH0Dvj8D5aguobgExttG8p2Mv4j7JsP5zrUnic9nFOQ+1JBuyJsYVxi5tdl0uePnkH/ACWkkSRA6MGU8hH2PYfznWpPFXssrmW1fgXPKOVG/EUl7kYRXScC55Dyo34H7GsP5zrUnizokilHUMp5Qa4vcWu21bPHzLn/AItUF5FOSm1JRyxvsYeOXVylrC0rDHyAec1ru55uKtd3XNxVru65uKtd3XNxVru65uKtd3XNxVru65uKodKXEPC4JGc8hf8A3rXd1zcVa7uubirXd1zcVa7uubirXd1zcVa7uubiqy0u00yxSoBm5CPEZ7aG4AEi7RusNjL+BrPeWm+DcQ+kN9f1qGeKdA8Thl7y90u0MzRQoDl5Sa13dc3FWu7rm4q13dc3FWu7rm4q13dc3FWu7rm4q13dc3FWu7rm4q13dc3FWu7rm4q13dc3FWu7rm4q13dc3FWu7nm4qtblLqFZVGHkI8x7/Tf1RPzRQ2mpLC4jxBCkhwpCkEgmotHuZ4UkIyPJkJQg4GuJzZ8pyg5M5xO6PvoWE+L45VC4bSdhzbRRGBI8DZ/W7f8ANT+/ic1kjuZYmMU3pr/keWheSQEJeIF80y7h/SgQwBBBB5CP2Xn1u4/Nf+9Q20kyO6lQqkAljhy0LG4JcEKuV8n0mAxbzCuJzCMu2VQCRgxwJy02j5P3WR1bNFnbbu1IhjcqSCR5jiPBaE+qP+ae/wBN/VE/NFLsIq50ggnma3QfSlD5/PlpdIZHRo4AoEvCMMScTQ0lJnzsuLGMo7ZsCwpNJMkryZG24fxnkFSPnd3wAzMTgPA2n1u3/NT+/ihAIIIxBo2ckBL2bhPPE24f0qG9R3EUqmGb0G8v+k+Wrz63cfmv/ereeGO0uEkXMWdCF2jkxo6QzljLCGHCZ1GJGBpNJOqy4piXLFvpHKc3nFJfZTC3BnMkeTMHINXM5uJmkKgY4eC0J9Uf809/fqr8TRhiDdRgijoGw8z/ABVqCw9p8VagsPafFWoLD2nxVqCw9p8VagsPafFWoLD2nxVqCw9p8VagsPafFWoLD2nxVqCw9p8VagsPafFWoLD2nxVqCw9p8VXejrWzFq0SnMbqMYnxaaCKdCkqBlqw0XaXEdwJAxKXLqGx21qCw9p8VagsPafFWoLD2nxVqCw9p8VagsPafFWoLD2nxVqCw9p8VagsPafFWoLD2nxVqCw9p8VagsPafFWoLD2nxVqCw9p8VDQNh5n+KrBVTjiKMALqQAd/eb9j1uOiQASfIKGlIDEJMj4EqF3duatawFcVjlfBGZgANgQ4GpdIjNGIkYqZkRnI+jtoaXtSpbB8MuYchzDHCkvykkqvE/KiomzNiwJqzmaeDhGGBzyD4WI8Bpbcs+tx+L6J3LzrclT3SWwBdHIwJxGH+SKF9CVLAMcJVj/q4B/zUelZNjyQPk4AyEKBswNC+hDYZHy58mfAZc1JpBQ8UhRliaB5No2nDLhh/vVpcPLLcI0ZQJkwB5do8DZ7991uTv7zfsetx0RiCK1VCMzGRy+KkOQuzLSaPiUMM7ktEyE/c1atiDDCWTIHV8mzAsKXRUCrk4STLgAo2bADjUtlG7tKHZZCysGGGwqMKghEEYQMzbWOLcpLHHwGltyz63H4voncvOtyVc2Mdy4dnYHIU2YchoaOjDqRLJlDI+TZgWQAA0mjolSRDI5DxNH5NitWro82PCyZM+fJswzU2joHSJCXwjgMQ/DZ+lQW/AtIxld2fDEth5Pw8DZ7991uTv7zfsetx/s41bYA8PHgTgDmHLXCxZ+D4Rc/o4jGjdQkBkkRxnCkhhsxoyxAYmRQMubHEcnnrjEGCHhkwfd+kNtaxt1tY5yQM6BlQkBiD4DS25Z9bj8X0TuXnW5KkuYYpVikYJipYEkAUZYg4jMiZzyLiMa47bcMIhKpOUkkMMBgQMD/AL0GBJAIJHL4Oz377rcnf3m/Y9bjpxmRh5wRUujJskITJsthEwzFRRsJ8ksI4LI5J4U7WGK5ai0dPnRnyDK0X8ZbEJTaMlEcn0x9F14L/QhxAq1sHjnSWQJsEuzEsQXK/pQ0ZcpBwQ4Js0MaEk7pj8Bpbcs+tx+L6LdV48hP0hdOSPuaru2nknEkaRMDC8ZDnDDNS6PnTCIFChljkMmODjIBXEZI4sJ8gjjtXhzLiWJJBDVYRyJbqZRhLIS7/ifB2JDcbcbVe6kKnv7zfsetx94HRiQrAkf58Hpbcs+tx+LzWcE7h2Uh8MMysVP/ANVq2D05/mtWrYPTn+a1atg9Of5rVq2D05/mtWrYPTn+a1atg9Of5rVq2D05/mtWrYPTn+a1atg9Of5rVq2D05/mtWrYPTn+a1atg9Of5rVq2D05/mtWrbY8pmI8xlakRY1VEUBQMAB395v2PW46fHI2HLga4G7WPEPclhbRPvN/1KcTvin78yl5RINuTJgcuFRG6iiEsSTMIxFghzfSGXAjbTi/jlVDJKSFjykBiCf4vBaW3LPrcf2bcQLcRGNiRtBBHKCNoIoa1GwXkR+8xVjpbpUHyqx0t0qD5VY6W6VB8qsdLdKg+VWOlulQfKrHS3SoPlVjpbpUHyqx0t0qD5VY6W6VB8qsdLdKg+VWOlulQfKrHS3SoPlVjpbpUHyqEFxLLHLdTiTJtRFXKoP/AIrf/8QAKREAAQMDBAEEAgMBAAAAAAAAAQACAwQRFFFTkaExEhMwUhBwI1Bggf/aAAgBAgEBPwD+9Y31vY3UgLBg1dysOm+x5QooD4LuVgwauWDBq5YMGrlgwauVVC2GQNaTYi/x0sLZpC1xNgLrEprkep1wVh0/2PKxKW1/WeVh032PKwYNXcrBg1csGDVye30Pe3QkfmNwbIxx8BwKfUUr7EyHgoS0Yt/IeCmVNKy4Enk6FZlNudFZlNudFZlNudFZlNudFVcrJZAWG4DbfHSSsikJebAtsjPRkkl/RQkorW9w8FCWjBv7h4Ot17lHuG1tCm1VM1oAk6KzKbc6KzKbc6KkcHSPcPBcT/gbfpSNodIxp8FwCNNStsC0clexR6DkoU1K7w0H/pWJT7fZWHT7fZWHT7fZWHT7fZVXEyKUBgsC2/x0kTJZSHi4Dbo09GCQQOSjBR6DkrEpj4Z2Vh0+32Vh0+32Vh0+32Vh0+32VI0Nke0eA4j8xu9D2O0IKdV0zyC4PWTSfRybV0rTcNcs+DR3Cz4NHcLPg0dws+DR3CqZmzSBzQbAW+OmmbDIXOBsRZGppSSSH3KyaT6uQrqdoAAdYLPg0dws+DR3Cz4NHcLPg0cpHet73akn9bf/xAAZEQEBAAMBAAAAAAAAAAAAAAARABBAcFD/2gAIAQMBAT8A94yREaRHeDtf/9k=', 'base64'));
    INSERT INTO messages ("senderId", "receiverId", body, "readAt", "createdAt") VALUES
      (me.id,  tanvir, 'Looks good. Let us add the SOS table too.', now() - interval '3 hours', now() - interval '4 hours'),
      (tanvir, me.id,  'Done!',                                     now() - interval '3 hours', now() - interval '3 hours 30 minutes');

    -- The project group (the last two messages are unread).
    INSERT INTO chat_group_members ("groupId", "userId", "joinedAt", "lastReadAt") VALUES
      (v_group, me.id, now() - interval '3 days', now() - interval '1 hour');
    INSERT INTO group_messages ("groupId", "senderId", body, "createdAt") VALUES
      (v_group, me.id, 'Nice! I am working on the feed.', now() - interval '23 hours');

    -- SOS: Nadia and Tanvir are your trusted friends (only when you have none yet), and Farhan trusts you.
    IF NOT EXISTS (SELECT 1 FROM trusted_contacts WHERE "userId" = me.id) THEN
      INSERT INTO trusted_contacts ("userId", "trustedUserId") VALUES (me.id, nadia), (me.id, tanvir);
    END IF;
    INSERT INTO trusted_contacts ("userId", "trustedUserId") VALUES (farhan, me.id);

    -- A badge offer: accept or decline it on your Profile page.
    INSERT INTO badge_requests (id, "userId", title, category, reason, status, "createdAt") VALUES
      (('5a3b1e00-0010-4000-8000-' || substr(md5(v_key || 'badge'), 1, 12))::uuid, me.id, 'Helpful Classmate', 'overall', 'Always answers questions in the group.', 'pending', now() - interval '50 minutes');

    -- Notifications of every kind.
    INSERT INTO notifications (id, "userId", "actorId", type, message, link, "readAt", "createdAt")
    SELECT ('5a3b1e00-0013-4000-8000-' || substr(md5(v_key || n.type), 1, 12))::uuid, me.id, n.actor, n.type, n.message, n.link,
           CASE WHEN n.unread THEN NULL ELSE n.at + interval '10 minutes' END, n.at
      FROM (VALUES
        (farhan, 'sos_alert',       'Farhan Kabir needs help and sent you an SOS alert',                      '/sos',     true,  now() - interval '6 minutes'),
        (nadia,  'chat_message',    'Nadia Islam sent you a message',                                         '/chat',    true,  now() - interval '24 minutes'),
        (nadia,  'poke_received',   'Nadia Islam poked you: "Lunch at the cafeteria?"',                       '/pokes',   true,  now() - interval '30 minutes'),
        (NULL,   'badge_request',   'You were offered the "Helpful Classmate" badge! Open your Profile to accept or decline.', '/profile', true, now() - interval '50 minutes'),
        (sadia,  'friend_request',  'Sadia Karim sent you a friend request',                                  '/friends', true,  now() - interval '2 hours'),
        (farhan, 'poke_counter',    'Farhan Kabir suggested another time for your poke',                      '/pokes',   true,  now() - interval '2 hours'),
        (nadia,  'friend_post',     'Nadia Islam shared a new post: "Finally finished my data structures assignment."', '/feed', false, now() - interval '3 hours'),
        (tanvir, 'poke_accepted',   'Tanvir Ahmed accepted your poke',                                        '/pokes',   false, now() - interval '1 day'),
        (rafi,   'poke_rejected',   'Rafi Hasan turned down your poke',                                       '/pokes',   false, now() - interval '4 days'),
        (farhan, 'poke_cancelled',  'Farhan Kabir took back their poke',                                      '/pokes',   false, now() - interval '6 days'),
        (rafi,   'friend_accepted', 'Rafi Hasan accepted your friend request',                                '/friends', false, now() - interval '21 days')
      ) AS n(actor, type, message, link, unread, at);

    IF me.role = 'admin' THEN
      INSERT INTO admin_notifications (id, "userId", "actorId", type, message, link, "createdAt") VALUES
        (('5a3b1e00-0014-4000-8000-' || substr(md5(v_key || 'report'), 1, 12))::uuid, me.id, tanvir, 'report_received', 'Tanvir Ahmed filed a report that needs review', '/admin/reports', now() - interval '5 hours'),
        (('5a3b1e00-0014-4000-8000-' || substr(md5(v_key || 'task'), 1, 12))::uuid,   me.id, NULL,   'task_assigned',   'You have a new task: Verify faculty account: Lamia Noor',  '/admin/tasks',   now() - interval '1 day');
    END IF;
  END LOOP;

  -- ===== The activity numbers of the sample people match the rows above =====
  UPDATE users u SET
      "postCount"    = (SELECT count(*) FROM posts p WHERE p."authorId" = u.id),
      "commentCount" = (SELECT count(*) FROM post_comments c WHERE c."authorId" = u.id),
      "pokeCount"    = (SELECT count(*) FROM pokes k WHERE k."senderId" = u.id)
    WHERE u.email LIKE '%.sample@example.com';
END
$$;


-- ---------- What was added ----------
SELECT 'people' AS sample, count(*) AS rows FROM users WHERE email LIKE '%.sample@example.com'
UNION ALL SELECT 'faculty in the directory', count(*) FROM faculty_profiles WHERE source = 'sample'
UNION ALL SELECT 'faculty classes and consultation hours', count(*) FROM faculty_schedule_entries WHERE source = 'sample'
UNION ALL SELECT 'friendships and requests', count(DISTINCT f.id) FROM friendships f JOIN users u ON u.id = f."requesterId" OR u.id = f."addresseeId" WHERE u.email LIKE '%.sample@example.com'
UNION ALL SELECT 'posts', count(*) FROM posts p JOIN users u ON u.id = p."authorId" WHERE u.email LIKE '%.sample@example.com'
UNION ALL SELECT 'pokes', count(DISTINCT p.id) FROM pokes p JOIN users u ON u.id IN (p."senderId", p."receiverId") WHERE u.email LIKE '%.sample@example.com'
UNION ALL SELECT 'your notifications', count(*) FROM notifications WHERE id::text LIKE '5a3b1e00-%'
UNION ALL SELECT 'reports', count(*) FROM reports WHERE id::text LIKE '5a3b1e00-%'
UNION ALL SELECT 'active SOS alerts', count(*) FROM sos_alerts a JOIN users u ON u.id = a."userId" WHERE a.status = 'active' AND u.email LIKE '%.sample@example.com'
ORDER BY 1;
