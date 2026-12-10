import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  AVAILABILITY_END_MINUTES,
  AVAILABILITY_START_MINUTES,
  DAYS_OF_WEEK,
  formatMinutes,
  getAcademicYearFromAuid,
  getCurrentMinutesIst,
  getDayOfWeekFromDate,
  getDegreeFromAuid,
  getDepartmentFromAuid,
  getDepartmentFullName,
  getPersonWorkingHours,
  getSlotRange,
  getSlotsTouchingInterval,
  getTodayDateString,
  HOLIDAY_CLASSES_MSG,
  HOLIDAY_FACULTY_MSG,
  MAX_MEETING_DURATION_ERROR,
  MAX_STUDENT_MEETING_MINUTES,
  parseTimeRangeToMinutes,
  parseTimeToMinutes,
  PAST_DATE_ERROR,
  roomMatchesCell,
  shiftIsoDate,
  TIME_SLOTS,
  validateEmergencyMeetingDateTime,
  validateFacultyAuid,
  validateFutureOrTodayDate,
  validateHodAuid,
  validateRoomBookingDateTime,
  validateStudentAuid,
  type DayOfWeek,
  type RoomStatus,
  type RoomType,
  type ServerRoom,
  type ServerRoomBooking,
  type ServerTimetableCell,
  type ServerWeeklyTimetable,
  type UserRole,
  type WorkingHoursRange,
} from './schedule.ts';
import {
  buildWeeklyTimetable,
  SEED_BOOKINGS,
  SEED_PRINCIPAL,
  SEED_ROOMS,
  SEED_STAFF,
  SEED_STUDENTS,
  SEED_TIMETABLES,
} from './seed.ts';

export type ServerDateTimetableOverrides = Record<string, Record<string, Record<string, ServerTimetableCell>>>;

export interface ServerParticipantResponse {
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED';
  reason?: string;
  respondedAt?: string;
}

export interface AuthUserSummary {
  id: string;
  auid: string | null;
  role: UserRole;
  roles: UserRole[];
  name: string;
  department: string | null;
  departmentFullName?: string;
  section?: string;
  avatar?: string;
  email?: string;
  phone?: string;
  designation?: string;
  subjects?: string[];
  assignedSections?: string[];
  cabin?: string;
  semester?: string;
  academicYear?: string;
  degree?: string;
  collegeName?: string;
  workingHours?: WorkingHoursRange;
}

export type ServerAppointmentStatus =
  | 'PENDING'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'RESCHEDULED_EMERGENCY'
  | 'CANCELLED';

export interface ServerStudentAppointment {
  id: string;
  studentId: string;
  studentName: string;
  studentAuid: string;
  studentDepartment: string;
  facultyId: string;
  facultyName: string;
  facultyDepartment: string;
  day: DayOfWeek;
  date: string;
  slotId: string;
  subSlotId: string;
  slotIds?: string[];
  startMinutes?: number;
  endMinutes?: number;
  durationMinutes?: number;
  timeRange: string;
  reason: string;
  status: ServerAppointmentStatus;
  facultyMessage?: string;
  createdAt: string;
  affectedByEmergencyMeetingId?: string;
  affectedByEmergencyTitle?: string;
  affectedByEmergencyReason?: string;
  rescheduledAt?: string;
  rescheduleReason?: string;
  previousDate?: string;
  previousTimeRange?: string;
  cancelledAt?: string;
  cancellationReason?: string;
}

export interface ReservedAppointmentSlot {
  facultyId: string;
  date: string;
  slotId: string;
  subSlotId: string;
  slotIds?: string[];
  startMinutes?: number;
  endMinutes?: number;
  timeRange?: string;
}

export interface ServerGroupMeeting {
  id: string;
  title: string;
  purpose: string;
  description?: string;
  organizerId: string;
  organizerName: string;
  organizerRole: 'FACULTY' | 'HOD' | 'PRINCIPAL';
  participantIds: string[];
  participantResponses?: Record<string, ServerParticipantResponse>;
  day: DayOfWeek;
  date: string;
  startSlotId: string;
  endSlotId: string;
  slotIds: string[];
  startMinutes?: number;
  endMinutes?: number;
  timeRange: string;
  venue: string;
  createdAt: string;
  reminderMinutes: 5 | 10;
  isEmergency?: boolean;
  emergencyReason?: string;
  meetingType?: 'PRINCIPAL' | 'FACULTY' | 'STUDENT' | 'EMERGENCY';
  status: 'SCHEDULED' | 'CANCELLED';
  cancelledAt?: string;
  cancelledBy?: string;
  cancellationReason?: string;
  rescheduledAt?: string;
}

export interface ServerNotification {
  id: string;
  recipientId: string;
  title: string;
  message: string;
  category: 'APPOINTMENT' | 'MEETING' | 'TIMETABLE' | 'ROOM' | 'REMINDER' | 'EMERGENCY';
  read: boolean;
  createdAt: string;
  meta?: string;
  relatedAppointmentId?: string;
  relatedMeetingId?: string;
  isEmergency?: boolean;
}

export interface ServerTimetableChangeRecord {
  id: string;
  ownerId: string;
  ownerName: string;
  ownerRole: 'FACULTY' | 'HOD' | 'PRINCIPAL';
  department: string;
  day: DayOfWeek;
  slotId: string;
  slotLabel: string;
  action: string;
  previousState: string;
  newState: string;
  affectedAppointmentsCount: number;
  timestamp: string;
  reason?: string;
  isEmergency?: boolean;
}

interface UserDbRow {
  id: string;
  auid: string | null;
  role: UserRole;
  name: string;
  department: string | null;
  section?: string | null;
  profile_photo?: string | null;
  email: string | null;
  phone: string | null;
  designation?: string | null;
  subjects_json?: string | null;
  assigned_sections_json?: string | null;
  cabin?: string | null;
  semester?: string | null;
  academic_year?: string | null;
  degree?: string | null;
  college_name?: string | null;
  working_hours_json?: string | null;
  password_hash?: string;
  password_salt?: string;
}

interface BookingRow {
  id: string;
  room_id: string;
  room_number: string;
  room_name: string;
  room_type: RoomType;
  department: string;
  section: string;
  faculty_id: string;
  faculty_name: string;
  faculty_role: 'FACULTY' | 'HOD' | 'PRINCIPAL';
  day: ServerRoomBooking['day'];
  booking_date: string;
  start_slot_id: string;
  end_slot_id: string;
  slot_ids: string;
  start_minutes: number;
  end_minutes: number;
  start_time: string;
  end_time: string;
  time_range: string;
  purpose: string;
  description: string | null;
  status: 'BOOKED' | 'CANCELLED';
  created_at: string;
  cancelled_at: string | null;
}

const dataDir = path.resolve(process.cwd(), 'data');
fs.mkdirSync(dataDir, { recursive: true });
const dbPath = path.resolve(dataDir, 'faculty_connect.db');

export const db = new DatabaseSync(dbPath);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA busy_timeout = 5000;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS app_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    auid TEXT UNIQUE,
    name TEXT NOT NULL,
    department TEXT,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    phone TEXT,
    profile_photo TEXT,
    working_hours_json TEXT,
    primary_role TEXT NOT NULL CHECK(primary_role IN ('STUDENT', 'FACULTY', 'HOD', 'PRINCIPAL')),
    password_hash TEXT NOT NULL,
    password_salt TEXT NOT NULL
  );

  CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower
    ON users (LOWER(email));

  CREATE TABLE IF NOT EXISTS user_roles (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK(role IN ('STUDENT', 'FACULTY', 'HOD', 'PRINCIPAL')),
    PRIMARY KEY (user_id, role)
  );

  CREATE INDEX IF NOT EXISTS idx_user_roles_role
    ON user_roles (role, user_id);

  CREATE TABLE IF NOT EXISTS faculty_profiles (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    designation TEXT NOT NULL,
    subjects_json TEXT NOT NULL DEFAULT '[]',
    assigned_sections_json TEXT NOT NULL DEFAULT '[]',
    cabin TEXT
  );

  CREATE TABLE IF NOT EXISTS student_profiles (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    section TEXT NOT NULL,
    semester TEXT,
    academic_year TEXT NOT NULL,
    degree TEXT
  );

  CREATE TABLE IF NOT EXISTS principal_profiles (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    designation TEXT,
    college_name TEXT
  );

  CREATE TABLE IF NOT EXISTS rooms (
    id TEXT PRIMARY KEY,
    room_number TEXT NOT NULL,
    name TEXT NOT NULL,
    department TEXT NOT NULL,
    block TEXT DEFAULT '',
    allocated_section TEXT NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('LAB', 'CLASSROOM')),
    capacity INTEGER NOT NULL,
    current_status TEXT NOT NULL DEFAULT 'FREE',
    schedule_json TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS owner_timetables (
    owner_id TEXT PRIMARY KEY,
    owner_name TEXT NOT NULL,
    role TEXT NOT NULL,
    timetable_json TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS room_bookings (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL,
    room_number TEXT NOT NULL,
    room_name TEXT NOT NULL,
    room_type TEXT NOT NULL CHECK(room_type IN ('LAB', 'CLASSROOM')),
    department TEXT NOT NULL,
    section TEXT NOT NULL,
    faculty_id TEXT NOT NULL,
    faculty_name TEXT NOT NULL,
    faculty_role TEXT NOT NULL,
    day TEXT NOT NULL,
    booking_date TEXT NOT NULL,
    start_slot_id TEXT NOT NULL,
    end_slot_id TEXT NOT NULL,
    slot_ids TEXT NOT NULL,
    start_minutes INTEGER NOT NULL,
    end_minutes INTEGER NOT NULL,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    time_range TEXT NOT NULL,
    purpose TEXT NOT NULL,
    description TEXT,
    status TEXT NOT NULL CHECK(status IN ('BOOKED', 'CANCELLED')) DEFAULT 'BOOKED',
    created_at TEXT NOT NULL,
    cancelled_at TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_room_bookings_lookup
    ON room_bookings (room_id, booking_date, status);

  CREATE INDEX IF NOT EXISTS idx_room_bookings_faculty
    ON room_bookings (faculty_id, status);

  CREATE TABLE IF NOT EXISTS student_appointments (
    id TEXT PRIMARY KEY,
    student_id TEXT NOT NULL,
    student_name TEXT NOT NULL,
    student_auid TEXT NOT NULL,
    student_department TEXT NOT NULL,
    faculty_id TEXT NOT NULL,
    faculty_name TEXT NOT NULL,
    faculty_department TEXT NOT NULL,
    day TEXT NOT NULL,
    appointment_date TEXT NOT NULL,
    slot_id TEXT NOT NULL,
    sub_slot_id TEXT NOT NULL,
    slot_ids_json TEXT,
    start_minutes INTEGER,
    end_minutes INTEGER,
    duration_minutes INTEGER,
    time_range TEXT NOT NULL,
    reason TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('PENDING', 'ACCEPTED', 'REJECTED', 'RESCHEDULED_EMERGENCY', 'CANCELLED')) DEFAULT 'PENDING',
    faculty_message TEXT,
    created_at TEXT NOT NULL,
    affected_emergency_id TEXT,
    affected_emergency_title TEXT,
    affected_emergency_reason TEXT,
    rescheduled_at TEXT,
    cancelled_at TEXT,
    cancellation_reason TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_student_appts_student
    ON student_appointments (student_id, created_at);

  CREATE INDEX IF NOT EXISTS idx_student_appts_faculty_slot
    ON student_appointments (faculty_id, appointment_date, sub_slot_id, status);

  CREATE TABLE IF NOT EXISTS group_meetings (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    purpose TEXT NOT NULL,
    description TEXT,
    organizer_id TEXT NOT NULL,
    organizer_name TEXT NOT NULL,
    organizer_role TEXT NOT NULL,
    participant_ids_json TEXT NOT NULL,
    day TEXT NOT NULL,
    meeting_date TEXT NOT NULL,
    start_slot_id TEXT NOT NULL,
    end_slot_id TEXT NOT NULL,
    slot_ids_json TEXT NOT NULL,
    start_minutes INTEGER,
    end_minutes INTEGER,
    time_range TEXT NOT NULL,
    venue TEXT NOT NULL,
    created_at TEXT NOT NULL,
    reminder_minutes INTEGER NOT NULL DEFAULT 10,
    is_emergency INTEGER NOT NULL DEFAULT 0,
    emergency_reason TEXT,
    meeting_type TEXT,
    status TEXT NOT NULL CHECK(status IN ('SCHEDULED', 'CANCELLED')) DEFAULT 'SCHEDULED',
    cancelled_at TEXT,
    cancelled_by TEXT,
    cancellation_reason TEXT,
    rescheduled_at TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_group_meetings_date
    ON group_meetings (meeting_date, status);

  CREATE TABLE IF NOT EXISTS app_notifications (
    id TEXT PRIMARY KEY,
    recipient_id TEXT NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    category TEXT NOT NULL,
    read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    meta TEXT,
    related_appointment_id TEXT,
    related_meeting_id TEXT,
    is_emergency INTEGER NOT NULL DEFAULT 0,
    dedup_key TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_notifications_recipient
    ON app_notifications (recipient_id, created_at);

  CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_dedup
    ON app_notifications (recipient_id, dedup_key)
    WHERE dedup_key IS NOT NULL;

  CREATE TABLE IF NOT EXISTS timetable_change_history (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    owner_name TEXT NOT NULL,
    owner_role TEXT NOT NULL,
    department TEXT NOT NULL,
    day TEXT NOT NULL,
    slot_id TEXT NOT NULL,
    slot_label TEXT NOT NULL,
    action TEXT NOT NULL,
    previous_state TEXT NOT NULL,
    new_state TEXT NOT NULL,
    affected_appointments_count INTEGER NOT NULL DEFAULT 0,
    timestamp TEXT NOT NULL,
    reason TEXT,
    is_emergency INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS date_timetable_overrides (
    owner_id TEXT NOT NULL,
    override_date TEXT NOT NULL,
    slot_id TEXT NOT NULL,
    cell_json TEXT NOT NULL,
    PRIMARY KEY (owner_id, override_date, slot_id)
  );

  CREATE INDEX IF NOT EXISTS idx_date_overrides_date
    ON date_timetable_overrides (override_date, owner_id);
`);

function ensureColumn(tableName: string, columnName: string, columnDef: string): void {
  const cols = db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === columnName)) {
    db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnDef};`);
  }
}

ensureColumn('rooms', 'block', "TEXT DEFAULT ''");
ensureColumn('room_bookings', 'description', 'TEXT');
ensureColumn('student_appointments', 'reschedule_reason', 'TEXT');
ensureColumn('student_appointments', 'previous_date', 'TEXT');
ensureColumn('student_appointments', 'previous_time_range', 'TEXT');
ensureColumn('group_meetings', 'participant_responses_json', 'TEXT');

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  const actual = Buffer.from(hashPassword(password, salt), 'hex');
  const expected = Buffer.from(expectedHash, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function sanitizeWeeklyTimetable(
  raw: Record<string, Record<string, Partial<ServerTimetableCell> & { type: string; title: string }>>
): ServerWeeklyTimetable {
  const cleaned = {} as ServerWeeklyTimetable;
  for (const day of DAYS_OF_WEEK) {
    cleaned[day] = {};
    const dayRaw = raw[day] ?? {};
    for (const slot of TIME_SLOTS) {
      if (slot.isBreak) {
        const isLunch = slot.startMinutes >= 12 * 60;
        cleaned[day][slot.id] = {
          slotId: slot.id,
          type: isLunch ? 'LUNCH_BREAK' : 'TEA_BREAK',
          title: isLunch ? 'Lunch Break' : 'Tea Break',
          subtitle: isLunch ? 'Midday Break' : 'Morning Recess',
        };
      } else {
        const existing = dayRaw[slot.id];
        if (existing && !(slot.availabilityOnly && existing.type === 'CLASS')) {
          cleaned[day][slot.id] = { ...(existing as ServerTimetableCell), slotId: slot.id };
        } else {
          cleaned[day][slot.id] = {
            slotId: slot.id,
            type: 'FREE',
            title: 'Free Period',
            subtitle: 'Available',
          };
        }
      }
    }
  }
  return cleaned;
}

function getDateOverridesMap(): ServerDateTimetableOverrides {
  const rows = db
    .prepare(`SELECT owner_id, override_date, slot_id, cell_json FROM date_timetable_overrides`)
    .all() as Array<{ owner_id: string; override_date: string; slot_id: string; cell_json: string }>;
  const map: ServerDateTimetableOverrides = {};
  for (const r of rows) {
    if (!map[r.owner_id]) map[r.owner_id] = {};
    if (!map[r.owner_id][r.override_date]) map[r.owner_id][r.override_date] = {};
    try {
      map[r.owner_id][r.override_date][r.slot_id] = JSON.parse(r.cell_json) as ServerTimetableCell;
    } catch {
      // ignore malformed
    }
  }
  return map;
}

function setDateOverrideCell(
  ownerId: string,
  overrideDate: string,
  slotId: string,
  cell: ServerTimetableCell & Record<string, unknown>
): void {
  db.prepare(
    `INSERT INTO date_timetable_overrides (owner_id, override_date, slot_id, cell_json)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(owner_id, override_date, slot_id) DO UPDATE SET cell_json = excluded.cell_json`
  ).run(ownerId, overrideDate, slotId, JSON.stringify({ ...cell, slotId }));
}

function clearDateOverridesForMeeting(meetingId: string, ownerIdFilter?: string): void {
  const rows = ownerIdFilter
    ? (db
        .prepare(`SELECT owner_id, override_date, slot_id, cell_json FROM date_timetable_overrides WHERE owner_id = ?`)
        .all(ownerIdFilter) as Array<{ owner_id: string; override_date: string; slot_id: string; cell_json: string }>)
    : (db
        .prepare(`SELECT owner_id, override_date, slot_id, cell_json FROM date_timetable_overrides`)
        .all() as Array<{ owner_id: string; override_date: string; slot_id: string; cell_json: string }>);
  const del = db.prepare(
    `DELETE FROM date_timetable_overrides WHERE owner_id = ? AND override_date = ? AND slot_id = ?`
  );
  for (const r of rows) {
    try {
      const parsed = JSON.parse(r.cell_json) as { meetingId?: string };
      if (parsed.meetingId === meetingId) {
        del.run(r.owner_id, r.override_date, r.slot_id);
      }
    } catch {
      // ignore
    }
  }
}

function clearDateOverridesForAppointment(
  appointmentId: string,
  fallbackMeta?: { facultyId: string; date: string; slotIds: string[] }
): void {
  const rows = db
    .prepare(`SELECT owner_id, override_date, slot_id, cell_json FROM date_timetable_overrides`)
    .all() as Array<{ owner_id: string; override_date: string; slot_id: string; cell_json: string }>;
  const del = db.prepare(
    `DELETE FROM date_timetable_overrides WHERE owner_id = ? AND override_date = ? AND slot_id = ?`
  );
  for (const r of rows) {
    try {
      const parsed = JSON.parse(r.cell_json) as { appointmentId?: string; type?: string };
      if (parsed.appointmentId === appointmentId) {
        del.run(r.owner_id, r.override_date, r.slot_id);
        continue;
      }
      if (
        fallbackMeta &&
        r.owner_id === fallbackMeta.facultyId &&
        r.override_date === fallbackMeta.date &&
        fallbackMeta.slotIds.includes(r.slot_id) &&
        parsed.type === 'STUDENT_MEETING' &&
        !parsed.appointmentId
      ) {
        del.run(r.owner_id, r.override_date, r.slot_id);
      }
    } catch {
      // ignore
    }
  }
}

function getEffectiveTimetableCellServer(
  ownerId: string,
  dateStr: string,
  workingDay: DayOfWeek,
  slotId: string,
  baseTimetable?: ServerWeeklyTimetable
): (ServerTimetableCell & { appointmentId?: string; appointmentDate?: string; meetingId?: string }) | undefined {
  let tt = baseTimetable;
  if (!tt) {
    const ttRow = db
      .prepare(`SELECT timetable_json FROM owner_timetables WHERE owner_id = ?`)
      .get(ownerId) as { timetable_json: string } | undefined;
    if (ttRow) {
      tt = sanitizeWeeklyTimetable(JSON.parse(ttRow.timetable_json));
    }
  }
  const baseCell = tt?.[workingDay]?.[slotId] as
    | (ServerTimetableCell & { appointmentId?: string; appointmentDate?: string; meetingId?: string })
    | undefined;

  const ovRow = db
    .prepare(
      `SELECT cell_json FROM date_timetable_overrides
       WHERE owner_id = ? AND override_date = ? AND slot_id = ?`
    )
    .get(ownerId, dateStr, slotId) as { cell_json: string } | undefined;
  if (ovRow) {
    try {
      const parsedOv = JSON.parse(ovRow.cell_json) as ServerTimetableCell & {
        appointmentId?: string;
        appointmentDate?: string;
        meetingId?: string;
      };
      if (parsedOv.type === 'STUDENT_MEETING' && parsedOv.appointmentId) {
        const apptRow = db
          .prepare(
            `SELECT status, appointment_date, slot_id, slot_ids_json, start_minutes, end_minutes, time_range
             FROM student_appointments WHERE id = ?`
          )
          .get(parsedOv.appointmentId) as
          | {
              status: string;
              appointment_date: string;
              slot_id: string;
              slot_ids_json: string | null;
              start_minutes: number | null;
              end_minutes: number | null;
              time_range: string;
            }
          | undefined;
        let stillMatchesSlot = false;
        if (apptRow && apptRow.status === 'ACCEPTED' && apptRow.appointment_date === dateStr) {
          const slotDef = TIME_SLOTS.find((s) => s.id === slotId);
          const parsedRange = parseTimeRangeToMinutes(apptRow.time_range);
          const sMin = apptRow.start_minutes ?? parsedRange?.startMinutes;
          const eMin = apptRow.end_minutes ?? parsedRange?.endMinutes;
          if (slotDef && sMin !== undefined && eMin !== undefined) {
            stillMatchesSlot = sMin < slotDef.endMinutes && slotDef.startMinutes < eMin;
          } else {
            const sIds = apptRow.slot_ids_json ? (JSON.parse(apptRow.slot_ids_json) as string[]) : [apptRow.slot_id];
            stillMatchesSlot = sIds.includes(slotId) || apptRow.slot_id === slotId;
          }
        }
        if (!stillMatchesSlot) {
          return baseCell && baseCell.type !== 'STUDENT_MEETING'
            ? baseCell
            : { slotId, type: 'FREE', title: 'Free Period', subtitle: 'Available' };
        }
      }
      return parsedOv;
    } catch {
      // fall through
    }
  }
  if (!baseCell) return undefined;
  // Never let appointment/meeting cells in base template block unrelated future weeks
  if (baseCell.type === 'STUDENT_MEETING' && (baseCell.appointmentId || baseCell.appointmentDate)) {
    if (baseCell.appointmentDate !== dateStr) {
      return { slotId, type: 'FREE', title: 'Free Period', subtitle: 'Available' };
    }
  }
  return baseCell;
}

function tableExists(name: string): boolean {
  const row = db
    .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`)
    .get(name) as { name: string } | undefined;
  return Boolean(row);
}

function mergeJsonStringLists(aJson: string | null | undefined, bJson: string | null | undefined): string[] {
  const parse = (raw: string | null | undefined): string[] => {
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  };
  return Array.from(new Set([...parse(aJson), ...parse(bJson)]));
}

function mergeWeeklyTimetablesNonDestructive(
  primaryTt: ServerWeeklyTimetable,
  secondaryTt: ServerWeeklyTimetable
): ServerWeeklyTimetable {
  const merged = sanitizeWeeklyTimetable(primaryTt);
  const secondary = sanitizeWeeklyTimetable(secondaryTt);
  const relocated: Array<{ cell: ServerTimetableCell }> = [];

  for (const day of DAYS_OF_WEEK) {
    for (const slot of TIME_SLOTS) {
      if (slot.isBreak) continue;
      const secCell = secondary[day]?.[slot.id];
      if (!secCell || secCell.type === 'FREE' || secCell.type === 'CANCELLED') continue;
      const curCell = merged[day]?.[slot.id];
      if (!curCell || curCell.type === 'FREE' || curCell.type === 'CANCELLED') {
        merged[day][slot.id] = { ...secCell, slotId: slot.id };
      } else if (
        curCell.title.toLowerCase() !== secCell.title.toLowerCase() ||
        (curCell.subtitle ?? '').toLowerCase() !== (secCell.subtitle ?? '').toLowerCase()
      ) {
        relocated.push({ cell: secCell });
      }
    }
  }

  for (const item of relocated) {
    let placed = false;
    // Prefer Tuesday morning/regular slots first to keep schedules balanced
    const preferredOrder: DayOfWeek[] = ['Tuesday', 'Thursday', 'Monday', 'Wednesday', 'Friday'];
    for (const day of preferredOrder) {
      for (const slot of TIME_SLOTS) {
        if (slot.isBreak || slot.availabilityOnly) continue;
        const cur = merged[day]?.[slot.id];
        if (!cur || cur.type === 'FREE') {
          merged[day][slot.id] = { ...item.cell, slotId: slot.id };
          placed = true;
          break;
        }
      }
      if (placed) break;
    }
  }
  return merged;
}

function seedDatabaseIfNeeded(): void {
  const v11Row = db.prepare(`SELECT value FROM app_meta WHERE key = 'migrated_v11_centralized_multi_role_users'`).get() as
    | { value: string }
    | undefined;

  if (!v11Row) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const hasLegacyTables =
        tableExists('students') || tableExists('faculty') || tableExists('hods') || tableExists('principal');

      const hashCache = new Map<string, { salt: string; hash: string }>();
      const getCred = (password: string, scopeKey: string) => {
        const cacheKey = `${scopeKey}:${password}`;
        let cred = hashCache.get(cacheKey);
        if (!cred) {
          const salt = crypto.randomBytes(16).toString('hex');
          const hash = hashPassword(password, salt);
          cred = { salt, hash };
          hashCache.set(cacheKey, cred);
        }
        return cred;
      };

      const upsertUserStmt = db.prepare(`
        INSERT INTO users (
          id, auid, name, department, email, phone, profile_photo,
          working_hours_json, primary_role, password_hash, password_salt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          department = COALESCE(excluded.department, users.department),
          phone = COALESCE(excluded.phone, users.phone),
          working_hours_json = COALESCE(excluded.working_hours_json, users.working_hours_json)
      `);
      const insertUserRoleStmt = db.prepare(`
        INSERT OR IGNORE INTO user_roles (user_id, role) VALUES (?, ?)
      `);
      const upsertStudentProfileStmt = db.prepare(`
        INSERT INTO student_profiles (user_id, section, semester, academic_year, degree)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          section = excluded.section,
          semester = excluded.semester,
          academic_year = excluded.academic_year,
          degree = excluded.degree
      `);
      const upsertFacultyProfileStmt = db.prepare(`
        INSERT INTO faculty_profiles (user_id, designation, subjects_json, assigned_sections_json, cabin)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          designation = excluded.designation,
          subjects_json = excluded.subjects_json,
          assigned_sections_json = excluded.assigned_sections_json,
          cabin = COALESCE(excluded.cabin, faculty_profiles.cabin)
      `);
      const upsertPrincipalProfileStmt = db.prepare(`
        INSERT INTO principal_profiles (user_id, designation, college_name)
        VALUES (?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          designation = excluded.designation,
          college_name = excluded.college_name
      `);

      const idAliasMap = new Map<string, string>();
      const canonicalNameMap = new Map<string, string>();

      if (hasLegacyTables) {
        // 1. Migrate Students
        if (tableExists('students')) {
          const oldStudents = db.prepare(`SELECT * FROM students`).all() as Array<{
            id: string;
            auid: string;
            name: string;
            department: string;
            section: string;
            semester: string | null;
            academic_year: string;
            degree: string | null;
            email: string;
            phone: string | null;
            profile_photo: string;
            working_hours_json: string | null;
            password_hash: string;
            password_salt: string;
          }>;
          for (const s of oldStudents) {
            upsertUserStmt.run(
              s.id,
              s.auid,
              s.name,
              s.department,
              s.email.trim().toLowerCase(),
              s.phone,
              s.profile_photo,
              s.working_hours_json,
              'STUDENT',
              s.password_hash,
              s.password_salt
            );
            insertUserRoleStmt.run(s.id, 'STUDENT');
            upsertStudentProfileStmt.run(
              s.id,
              s.section,
              s.semester,
              s.academic_year,
              s.degree
            );
          }
        }

        // 2. Collect & deduplicate Faculty + HODs by lowercase email
        type LegacyStaffRow = {
          id: string;
          auid: string | null;
          name: string;
          department: string;
          email: string;
          phone: string | null;
          designation: string | null;
          subjects_json: string | null;
          assigned_sections_json: string | null;
          cabin: string | null;
          working_hours_json: string | null;
          password_hash: string;
          password_salt: string;
        };

        const oldFaculty = tableExists('faculty')
          ? (db.prepare(`SELECT * FROM faculty`).all() as LegacyStaffRow[])
          : [];
        const oldHods = tableExists('hods')
          ? (db.prepare(`SELECT * FROM hods`).all() as LegacyStaffRow[])
          : [];

        const emailToRecord = new Map<
          string,
          {
            canonicalId: string;
            auid: string | null;
            name: string;
            department: string;
            email: string;
            phone: string | null;
            designation: string;
            subjects: string[];
            assignedSections: string[];
            cabin: string | null;
            workingHoursJson: string | null;
            primaryRole: UserRole;
            roles: Set<UserRole>;
            passwordHash: string;
            passwordSalt: string;
          }
        >();

        for (const f of oldFaculty) {
          const emailKey = f.email.trim().toLowerCase();
          const seedRef = SEED_STAFF.find((s) => s.id === f.id || s.email.toLowerCase() === emailKey);
          emailToRecord.set(emailKey, {
            canonicalId: f.id,
            auid: f.auid,
            name: seedRef?.name ?? f.name,
            department: f.department,
            email: emailKey,
            phone: f.phone,
            designation: f.designation ?? seedRef?.designation ?? 'Assistant Professor',
            subjects: mergeJsonStringLists(f.subjects_json, null),
            assignedSections: mergeJsonStringLists(f.assigned_sections_json, null),
            cabin: f.cabin,
            workingHoursJson: f.working_hours_json,
            primaryRole: 'FACULTY',
            roles: new Set<UserRole>(['FACULTY']),
            passwordHash: f.password_hash,
            passwordSalt: f.password_salt,
          });
          canonicalNameMap.set(f.id, seedRef?.name ?? f.name);
        }

        for (const h of oldHods) {
          const emailKey = h.email.trim().toLowerCase();
          const existing = emailToRecord.get(emailKey);
          const seedRef = SEED_STAFF.find((s) => s.email.toLowerCase() === emailKey || s.id === h.id);
          if (existing) {
            idAliasMap.set(h.id, existing.canonicalId);
            existing.roles.add('HOD');
            existing.subjects = Array.from(
              new Set([
                ...existing.subjects,
                ...mergeJsonStringLists(h.subjects_json, null),
                ...(seedRef?.subjects ?? []),
              ])
            );
            existing.assignedSections = Array.from(
              new Set([
                ...existing.assignedSections,
                ...mergeJsonStringLists(h.assigned_sections_json, null),
                ...(seedRef?.assignedSections ?? []),
              ])
            );
            existing.designation =
              seedRef?.designation ?? `Professor | Head of Department (${existing.department})`;
            existing.cabin = h.cabin ?? seedRef?.cabin ?? existing.cabin;
            existing.workingHoursJson = existing.workingHoursJson ?? h.working_hours_json;
            existing.name = seedRef?.name ?? existing.name;
            canonicalNameMap.set(existing.canonicalId, existing.name);
          } else {
            emailToRecord.set(emailKey, {
              canonicalId: h.id,
              auid: h.auid,
              name: seedRef?.name ?? h.name,
              department: h.department,
              email: emailKey,
              phone: h.phone,
              designation: seedRef?.designation ?? h.designation ?? `Professor | Head of Department (${h.department})`,
              subjects: mergeJsonStringLists(h.subjects_json, null),
              assignedSections: mergeJsonStringLists(h.assigned_sections_json, null),
              cabin: h.cabin,
              workingHoursJson: h.working_hours_json,
              primaryRole: 'HOD',
              roles: new Set<UserRole>(['HOD']),
              passwordHash: h.password_hash,
              passwordSalt: h.password_salt,
            });
            canonicalNameMap.set(h.id, seedRef?.name ?? h.name);
          }
        }

        for (const rec of emailToRecord.values()) {
          upsertUserStmt.run(
            rec.canonicalId,
            rec.auid,
            rec.name,
            rec.department,
            rec.email,
            rec.phone,
            null,
            rec.workingHoursJson,
            rec.primaryRole,
            rec.passwordHash,
            rec.passwordSalt
          );
          for (const role of rec.roles) {
            insertUserRoleStmt.run(rec.canonicalId, role);
          }
          upsertFacultyProfileStmt.run(
            rec.canonicalId,
            rec.designation,
            JSON.stringify(rec.subjects),
            JSON.stringify(rec.assignedSections),
            rec.cabin
          );
        }

        // 3. Migrate Principal
        if (tableExists('principal')) {
          const oldPrincipals = db.prepare(`SELECT * FROM principal`).all() as Array<{
            id: string;
            auid: string | null;
            name: string;
            department: string | null;
            email: string;
            phone: string | null;
            designation: string | null;
            college_name: string | null;
            working_hours_json: string | null;
            password_hash: string;
            password_salt: string;
          }>;
          for (const p of oldPrincipals) {
            upsertUserStmt.run(
              p.id,
              p.auid,
              p.name,
              p.department,
              p.email.trim().toLowerCase(),
              p.phone,
              null,
              p.working_hours_json,
              'PRINCIPAL',
              p.password_hash,
              p.password_salt
            );
            insertUserRoleStmt.run(p.id, 'PRINCIPAL');
            upsertPrincipalProfileStmt.run(
              p.id,
              p.designation ?? 'Principal',
              p.college_name ?? 'Acharya Institute of Technology'
            );
          }
        }

        // 4. Merge timetables and migrate all referencing tables for merged duplicate IDs
        const ttGetStmt = db.prepare(`SELECT owner_name, role, timetable_json FROM owner_timetables WHERE owner_id = ?`);
        const ttUpsertStmt = db.prepare(`
          INSERT INTO owner_timetables (owner_id, owner_name, role, timetable_json)
          VALUES (?, ?, ?, ?)
          ON CONFLICT(owner_id) DO UPDATE SET
            owner_name = excluded.owner_name,
            role = excluded.role,
            timetable_json = excluded.timetable_json
        `);

        for (const [oldId, newId] of idAliasMap.entries()) {
          const canonicalName = canonicalNameMap.get(newId) ?? newId;
          const oldTtRow = ttGetStmt.get(oldId) as
            | { owner_name: string; role: UserRole; timetable_json: string }
            | undefined;
          const newTtRow = ttGetStmt.get(newId) as
            | { owner_name: string; role: UserRole; timetable_json: string }
            | undefined;

          if (oldTtRow) {
            const baseTt = newTtRow
              ? (JSON.parse(newTtRow.timetable_json) as ServerWeeklyTimetable)
              : buildWeeklyTimetable({});
            const oldTt = JSON.parse(oldTtRow.timetable_json) as ServerWeeklyTimetable;
            const mergedTt = mergeWeeklyTimetablesNonDestructive(baseTt, oldTt);
            ttUpsertStmt.run(newId, canonicalName, newTtRow?.role ?? 'FACULTY', JSON.stringify(mergedTt));
            db.prepare(`DELETE FROM owner_timetables WHERE owner_id = ?`).run(oldId);
          } else if (newTtRow) {
            db.prepare(`UPDATE owner_timetables SET owner_name = ? WHERE owner_id = ?`).run(canonicalName, newId);
          }

          // Date timetable overrides
          const oldOverrides = db
            .prepare(`SELECT override_date, slot_id, cell_json FROM date_timetable_overrides WHERE owner_id = ?`)
            .all(oldId) as Array<{ override_date: string; slot_id: string; cell_json: string }>;
          const insertOverride = db.prepare(`
            INSERT OR IGNORE INTO date_timetable_overrides (owner_id, override_date, slot_id, cell_json)
            VALUES (?, ?, ?, ?)
          `);
          for (const ov of oldOverrides) {
            insertOverride.run(newId, ov.override_date, ov.slot_id, ov.cell_json);
          }
          db.prepare(`DELETE FROM date_timetable_overrides WHERE owner_id = ?`).run(oldId);

          // Student appointments
          db.prepare(`UPDATE student_appointments SET faculty_id = ?, faculty_name = ? WHERE faculty_id = ?`).run(
            newId,
            canonicalName,
            oldId
          );
          db.prepare(`UPDATE student_appointments SET faculty_name = ? WHERE faculty_id = ?`).run(
            canonicalName,
            newId
          );

          // Room bookings
          db.prepare(`UPDATE room_bookings SET faculty_id = ?, faculty_name = ? WHERE faculty_id = ?`).run(
            newId,
            canonicalName,
            oldId
          );
          db.prepare(`UPDATE room_bookings SET faculty_name = ? WHERE faculty_id = ?`).run(canonicalName, newId);

          // Timetable change history
          db.prepare(`UPDATE timetable_change_history SET owner_id = ?, owner_name = ? WHERE owner_id = ?`).run(
            newId,
            canonicalName,
            oldId
          );
          db.prepare(`UPDATE timetable_change_history SET owner_name = ? WHERE owner_id = ?`).run(
            canonicalName,
            newId
          );

          // Group meetings (organizer, cancelled_by, participant_ids_json, participant_responses_json)
          db.prepare(`UPDATE group_meetings SET organizer_id = ?, organizer_name = ? WHERE organizer_id = ?`).run(
            newId,
            canonicalName,
            oldId
          );
          db.prepare(`UPDATE group_meetings SET organizer_name = ? WHERE organizer_id = ?`).run(
            canonicalName,
            newId
          );
          db.prepare(`UPDATE group_meetings SET cancelled_by = ? WHERE cancelled_by = ?`).run(newId, oldId);

          const allMeetings = db
            .prepare(`SELECT id, participant_ids_json, participant_responses_json FROM group_meetings`)
            .all() as Array<{
            id: string;
            participant_ids_json: string;
            participant_responses_json: string | null;
          }>;
          const updateMtgParts = db.prepare(
            `UPDATE group_meetings SET participant_ids_json = ?, participant_responses_json = ? WHERE id = ?`
          );
          for (const m of allMeetings) {
            let changed = false;
            const pIds = (JSON.parse(m.participant_ids_json) as string[]).map((id) => {
              if (id === oldId) {
                changed = true;
                return newId;
              }
              return id;
            });
            const dedupPIds = Array.from(new Set(pIds));
            let responses: Record<string, ServerParticipantResponse> | null = m.participant_responses_json
              ? (JSON.parse(m.participant_responses_json) as Record<string, ServerParticipantResponse>)
              : null;
            if (responses && responses[oldId]) {
              if (!responses[newId] || responses[newId].status === 'PENDING') {
                responses[newId] = responses[oldId];
              }
              delete responses[oldId];
              changed = true;
            }
            if (changed) {
              updateMtgParts.run(
                JSON.stringify(dedupPIds),
                responses ? JSON.stringify(responses) : null,
                m.id
              );
            }
          }

          // App notifications (respecting unique dedup_key per recipient)
          const oldNotifs = db
            .prepare(`SELECT id, dedup_key FROM app_notifications WHERE recipient_id = ?`)
            .all(oldId) as Array<{ id: string; dedup_key: string | null }>;
          for (const n of oldNotifs) {
            if (n.dedup_key) {
              const dup = db
                .prepare(`SELECT id FROM app_notifications WHERE recipient_id = ? AND dedup_key = ?`)
                .get(newId, n.dedup_key) as { id: string } | undefined;
              if (dup) {
                db.prepare(`DELETE FROM app_notifications WHERE id = ?`).run(n.id);
                continue;
              }
            }
            db.prepare(`UPDATE app_notifications SET recipient_id = ? WHERE id = ?`).run(newId, n.id);
          }
        }

        // Ensure CSE-C301/Tue S2 consistency for merged FAC_CSE_03 if legacy HOD_CSE used CSE-C201
        const cseHodTtRow = db
          .prepare(`SELECT timetable_json FROM owner_timetables WHERE owner_id = 'FAC_CSE_03'`)
          .get() as { timetable_json: string } | undefined;
        if (cseHodTtRow) {
          const parsedCseTt = sanitizeWeeklyTimetable(JSON.parse(cseHodTtRow.timetable_json));
          if (parsedCseTt.Tuesday?.S2?.title === 'Software Architecture' && parsedCseTt.Tuesday.S2.room === 'CSE-C201') {
            parsedCseTt.Tuesday.S2.room = 'CSE-C301';
            db.prepare(`UPDATE owner_timetables SET timetable_json = ? WHERE owner_id = 'FAC_CSE_03'`).run(
              JSON.stringify(parsedCseTt)
            );
          }
        }

        // 5. Remove legacy duplicate role tables only after successful migration
        db.exec(`
          DROP TABLE IF EXISTS students;
          DROP TABLE IF EXISTS faculty;
          DROP TABLE IF EXISTS hods;
          DROP TABLE IF EXISTS principal;
        `);
      }

      // 6. Idempotently ensure all seed users, roles, profiles, rooms, timetables & seed booking exist
      const insertSeedUserStmt = db.prepare(`
        INSERT OR IGNORE INTO users (
          id, auid, name, department, email, phone, profile_photo,
          working_hours_json, primary_role, password_hash, password_salt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)
      `);
      const insertSeedRoleStmt = db.prepare(`
        INSERT OR IGNORE INTO user_roles (user_id, role) VALUES (?, ?)
      `);
      const insertSeedStudentStmt = db.prepare(`
        INSERT OR IGNORE INTO student_profiles (user_id, section, semester, academic_year, degree)
        VALUES (?, ?, ?, ?, ?)
      `);
      const insertSeedFacultyStmt = db.prepare(`
        INSERT OR IGNORE INTO faculty_profiles (user_id, designation, subjects_json, assigned_sections_json, cabin)
        VALUES (?, ?, ?, ?, ?)
      `);
      const insertSeedPrincipalStmt = db.prepare(`
        INSERT OR IGNORE INTO principal_profiles (user_id, designation, college_name)
        VALUES (?, ?, ?)
      `);

      for (const s of SEED_STUDENTS) {
        const cred = getCred(s.password, 'STUDENT');
        insertSeedUserStmt.run(
          s.id,
          s.auid!,
          s.name,
          'ISE',
          s.email.toLowerCase(),
          s.phone,
          s.profilePhoto ?? `/api/avatar/${s.id}.svg`,
          'STUDENT',
          cred.hash,
          cred.salt
        );
        insertSeedRoleStmt.run(s.id, 'STUDENT');
        insertSeedStudentStmt.run(
          s.id,
          s.section ?? 'Section A',
          s.semester ?? '5th Semester (Sec A)',
          s.academicYear ?? '2024–2028',
          s.degree ?? 'B.E. (Bachelor of Engineering)'
        );
      }

      for (const f of SEED_STAFF) {
        const cred = getCred(f.password, `STAFF_${f.id}`);
        insertSeedUserStmt.run(
          f.id,
          f.auid ?? null,
          f.name,
          f.department!,
          f.email.toLowerCase(),
          f.phone,
          null,
          f.role,
          cred.hash,
          cred.salt
        );
        for (const r of f.roles) {
          insertSeedRoleStmt.run(f.id, r);
        }
        insertSeedFacultyStmt.run(
          f.id,
          f.designation ?? 'Assistant Professor',
          JSON.stringify(f.subjects ?? []),
          JSON.stringify(f.assignedSections ?? []),
          f.cabin ?? null
        );
      }

      const princCred = getCred(SEED_PRINCIPAL.password, 'PRINC001');
      insertSeedUserStmt.run(
        SEED_PRINCIPAL.id,
        SEED_PRINCIPAL.auid ?? null,
        SEED_PRINCIPAL.name,
        SEED_PRINCIPAL.department ?? null,
        SEED_PRINCIPAL.email.toLowerCase(),
        SEED_PRINCIPAL.phone,
        null,
        'PRINCIPAL',
        princCred.hash,
        princCred.salt
      );
      insertSeedRoleStmt.run(SEED_PRINCIPAL.id, 'PRINCIPAL');
      insertSeedPrincipalStmt.run(
        SEED_PRINCIPAL.id,
        SEED_PRINCIPAL.designation ?? 'Principal',
        SEED_PRINCIPAL.collegeName ?? 'Acharya Institute of Technology'
      );

      const upsertRoom = db.prepare(`
        INSERT INTO rooms (id, room_number, name, department, block, allocated_section, type, capacity, current_status, schedule_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO NOTHING
      `);
      for (const r of SEED_ROOMS) {
        upsertRoom.run(
          r.id,
          r.roomNumber,
          r.name,
          r.department,
          r.block ?? `${r.department} Block`,
          r.allocatedSection,
          r.type,
          r.capacity,
          r.currentStatus,
          JSON.stringify(r.schedule)
        );
      }

      const insertTt = db.prepare(`
        INSERT OR IGNORE INTO owner_timetables (owner_id, owner_name, role, timetable_json)
        VALUES (?, ?, ?, ?)
      `);
      for (const t of SEED_TIMETABLES) {
        insertTt.run(t.ownerId, t.ownerName, t.role, JSON.stringify(t.timetable));
      }

      if (!hasLegacyTables) {
        const insertBooking = db.prepare(`
          INSERT OR IGNORE INTO room_bookings (
            id, room_id, room_number, room_name, room_type, department, section,
            faculty_id, faculty_name, faculty_role, day, booking_date,
            start_slot_id, end_slot_id, slot_ids, start_minutes, end_minutes,
            start_time, end_time, time_range, purpose, description, status, created_at, cancelled_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        for (const b of SEED_BOOKINGS) {
          insertBooking.run(
            b.id,
            b.roomId,
            b.roomNumber,
            b.roomName,
            b.roomType,
            b.department,
            b.section,
            b.facultyId,
            b.facultyName,
            b.facultyRole,
            b.day,
            b.date,
            b.startSlotId,
            b.endSlotId,
            JSON.stringify(b.slotIds),
            b.startMinutes,
            b.endMinutes,
            b.startTime,
            b.endTime,
            b.timeRange,
            b.purpose,
            b.description ?? null,
            b.status,
            b.createdAt,
            b.cancelledAt ?? null
          );
        }
      }

      db.prepare(`INSERT OR REPLACE INTO app_meta (key, value) VALUES ('migrated_v11_centralized_multi_role_users', '1')`).run();
      db.exec('COMMIT');
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore rollback error
      }
      throw err;
    }
  }
}

seedDatabaseIfNeeded();

export function hasRole(user: { role?: UserRole; roles?: UserRole[] } | null | undefined, role: UserRole): boolean {
  if (!user) return false;
  if (Array.isArray(user.roles) && user.roles.length > 0) {
    return user.roles.includes(role);
  }
  return user.role === role;
}

export function hasAnyRole(user: { role?: UserRole; roles?: UserRole[] } | null | undefined, roles: UserRole[]): boolean {
  return roles.some((r) => hasRole(user, r));
}

function getUserRolesForIds(userIds?: string[]): Map<string, UserRole[]> {
  const rows =
    userIds && userIds.length > 0
      ? (db
          .prepare(`SELECT user_id, role FROM user_roles WHERE user_id IN (${userIds.map(() => '?').join(', ')})`)
          .all(...userIds) as Array<{ user_id: string; role: UserRole }>)
      : (db.prepare(`SELECT user_id, role FROM user_roles`).all() as Array<{ user_id: string; role: UserRole }>);
  const map = new Map<string, UserRole[]>();
  const order: Record<UserRole, number> = { STUDENT: 0, FACULTY: 1, HOD: 2, PRINCIPAL: 3 };
  for (const r of rows) {
    const existing = map.get(r.user_id) ?? [];
    if (!existing.includes(r.role)) {
      existing.push(r.role);
      existing.sort((a, b) => order[a] - order[b]);
    }
    map.set(r.user_id, existing);
  }
  return map;
}

function mapUserRow(row: UserDbRow, roles?: UserRole[]): AuthUserSummary {
  const resolvedRoles = roles && roles.length > 0 ? roles : [row.role];
  const auidDept = row.auid ? getDepartmentFromAuid(row.auid)?.deptCode : null;
  const resolvedDept = row.department ?? auidDept ?? null;
  const resolvedAcademicYear =
    row.role === 'STUDENT'
      ? row.academic_year ?? (row.auid ? getAcademicYearFromAuid(row.auid) : '2024–2028')
      : row.academic_year ?? undefined;
  const resolvedDegree =
    row.role === 'STUDENT'
      ? row.degree ?? (row.auid ? getDegreeFromAuid(row.auid) : 'B.E. (Bachelor of Engineering)')
      : row.degree ?? undefined;
  let workingHours: WorkingHoursRange | undefined;
  if (row.working_hours_json) {
    try {
      const parsed = JSON.parse(row.working_hours_json) as WorkingHoursRange;
      if (typeof parsed.startMinutes === 'number' && typeof parsed.endMinutes === 'number') {
        workingHours = parsed;
      }
    } catch {
      // ignore
    }
  }
  return {
    id: row.id,
    auid: row.auid,
    role: row.role,
    roles: resolvedRoles,
    name: row.name,
    department: resolvedDept,
    departmentFullName: resolvedDept ? getDepartmentFullName(resolvedDept) : 'Administration',
    section: row.section ?? undefined,
    avatar: row.profile_photo ?? undefined,
    email: row.email ?? undefined,
    phone: row.phone ?? undefined,
    designation: row.designation ?? undefined,
    subjects: row.subjects_json ? (JSON.parse(row.subjects_json) as string[]) : undefined,
    assignedSections: row.assigned_sections_json ? (JSON.parse(row.assigned_sections_json) as string[]) : undefined,
    cabin: row.cabin ?? undefined,
    semester: row.semester ?? undefined,
    academicYear: resolvedAcademicYear,
    degree: resolvedDegree,
    collegeName: row.college_name ?? undefined,
    workingHours,
  };
}

function mapBookingRow(row: BookingRow): ServerRoomBooking {
  return {
    id: row.id,
    roomId: row.room_id,
    roomNumber: row.room_number,
    roomName: row.room_name,
    roomType: row.room_type,
    department: row.department,
    section: row.section,
    facultyId: row.faculty_id,
    facultyName: row.faculty_name,
    facultyRole: row.faculty_role,
    day: row.day,
    date: row.booking_date,
    startSlotId: row.start_slot_id,
    endSlotId: row.end_slot_id,
    slotIds: JSON.parse(row.slot_ids) as string[],
    startMinutes: row.start_minutes,
    endMinutes: row.end_minutes,
    startTime: row.start_time,
    endTime: row.end_time,
    timeRange: row.time_range,
    purpose: row.purpose,
    description: row.description ?? undefined,
    status: row.status,
    createdAt: row.created_at,
    cancelledAt: row.cancelled_at ?? undefined,
  };
}

function queryUserRowById(userId: string): (UserDbRow & { primary_role: UserRole }) | undefined {
  return db
    .prepare(
      `SELECT u.id, u.auid, u.primary_role AS role, u.primary_role, u.name, u.department, u.email, u.phone,
              u.profile_photo, u.working_hours_json,
              sp.section, sp.semester, sp.academic_year, sp.degree,
              COALESCE(fp.designation, pp.designation) AS designation,
              fp.subjects_json, fp.assigned_sections_json, fp.cabin,
              pp.college_name
       FROM users u
       LEFT JOIN student_profiles sp ON sp.user_id = u.id
       LEFT JOIN faculty_profiles fp ON fp.user_id = u.id
       LEFT JOIN principal_profiles pp ON pp.user_id = u.id
       WHERE u.id = ?`
    )
    .get(userId) as (UserDbRow & { primary_role: UserRole }) | undefined;
}

export function getUserById(userId: string, roleHint?: UserRole): AuthUserSummary | null {
  const row = queryUserRowById(userId);
  if (!row) return null;
  const roles = getUserRolesForIds([row.id]).get(row.id) ?? [row.primary_role];
  const activeRole = roleHint && roles.includes(roleHint) ? roleHint : row.primary_role;
  return mapUserRow({ ...row, role: activeRole }, roles);
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getStudentAvatarSvg(studentId: string): string | null {
  if (!/^STU_AIT24BEIS(?:00[1-9]|0[1-9]\d|1\d{2}|2[0-4]\d|250)$/.test(studentId)) {
    return null;
  }
  const row = db
    .prepare(
      `SELECT u.auid, u.name, sp.section
       FROM users u
       INNER JOIN student_profiles sp ON sp.user_id = u.id
       WHERE u.id = ?`
    )
    .get(studentId) as { auid: string; name: string; section: string } | undefined;
  if (!row) return null;

  const num = Number(row.auid.slice(-3)) || 1;
  const palettes = [
    ['#1e3a8a', '#3b82f6'],
    ['#0f766e', '#14b8a6'],
    ['#4338ca', '#6366f1'],
    ['#9a3412', '#f97316'],
    ['#065f46', '#10b981'],
    ['#6b21a8', '#a855f7'],
    ['#1d4ed8', '#0ea5e9'],
    ['#881337', '#f43f5e'],
  ];
  const [c1, c2] = palettes[(num - 1) % palettes.length];
  const parts = row.name.trim().split(/\s+/);
  const initials = ((parts[0]?.[0] ?? 'A') + (parts[parts.length - 1]?.[0] ?? 'S')).toUpperCase();
  const safeInitials = escapeXml(initials);
  const safeCode = escapeXml(row.auid.slice(-3));

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${c1}"/>
      <stop offset="100%" stop-color="${c2}"/>
    </linearGradient>
  </defs>
  <rect width="128" height="128" rx="28" fill="url(#g)"/>
  <circle cx="64" cy="52" r="24" fill="rgba(255,255,255,0.16)"/>
  <text x="64" y="61" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-size="30" font-weight="700" fill="#ffffff">${safeInitials}</text>
  <rect x="34" y="88" width="60" height="22" rx="11" fill="rgba(15,23,42,0.32)"/>
  <text x="64" y="103" text-anchor="middle" font-family="ui-monospace,monospace" font-size="12" font-weight="600" fill="#f8fafc">IS-${safeCode}</text>
</svg>`;
}

export function authenticateUser(
  role: UserRole,
  identifier: string,
  password: string
): { ok: true; user: AuthUserSummary } | { ok: false; message: string } {
  const trimmed = identifier.trim();
  if (!trimmed && !password) {
    return {
      ok: false,
      message: 'Incorrect Username and Password',
    };
  }
  if (!trimmed) {
    return {
      ok: false,
      message: 'Incorrect Username',
    };
  }
  if (!password) {
    return {
      ok: false,
      message: 'Incorrect Password',
    };
  }

  let row: (UserDbRow & { password_hash: string; password_salt: string }) | undefined;

  const baseSelect = `
    SELECT u.id, u.auid, ? AS role, u.name, u.department, u.email, u.phone,
           u.profile_photo, u.working_hours_json, u.password_hash, u.password_salt,
           sp.section, sp.semester, sp.academic_year, sp.degree,
           COALESCE(fp.designation, pp.designation) AS designation,
           fp.subjects_json, fp.assigned_sections_json, fp.cabin,
           pp.college_name
    FROM users u
    INNER JOIN user_roles ur ON ur.user_id = u.id AND ur.role = ?
    LEFT JOIN student_profiles sp ON sp.user_id = u.id
    LEFT JOIN faculty_profiles fp ON fp.user_id = u.id
    LEFT JOIN principal_profiles pp ON pp.user_id = u.id
  `;

  if (role === 'STUDENT') {
    const auidCheck = validateStudentAuid(trimmed);
    if (auidCheck.ok) {
      row = db
        .prepare(`${baseSelect} WHERE UPPER(u.auid) = ?`)
        .get('STUDENT', 'STUDENT', auidCheck.canonicalAuid) as typeof row;
    }
  } else if (role === 'FACULTY') {
    const facultyCheck = validateFacultyAuid(trimmed);
    if (facultyCheck.ok) {
      row = db
        .prepare(`${baseSelect} WHERE LOWER(u.email) = ?`)
        .get('FACULTY', 'FACULTY', facultyCheck.canonicalAuid) as typeof row;
    }
  } else if (role === 'HOD') {
    const hodCheck = validateHodAuid(trimmed);
    if (hodCheck.ok) {
      row = db
        .prepare(`${baseSelect} WHERE LOWER(u.email) = ?`)
        .get('HOD', 'HOD', hodCheck.canonicalAuid) as typeof row;
    }
  } else if (role === 'PRINCIPAL') {
    const cleanEmail = trimmed.toLowerCase();
    row = db
      .prepare(`${baseSelect} WHERE LOWER(u.email) = ?`)
      .get('PRINCIPAL', 'PRINCIPAL', cleanEmail) as typeof row;
  }

  if (!row) {
    const refCred = db
      .prepare(
        `SELECT u.password_hash, u.password_salt
         FROM users u
         INNER JOIN user_roles ur ON ur.user_id = u.id
         WHERE ur.role = ?
         LIMIT 1`
      )
      .get(role) as { password_hash: string; password_salt: string } | undefined;
    const passwordValid =
      refCred !== undefined && verifyPassword(password, refCred.password_salt, refCred.password_hash);
    return {
      ok: false,
      message: passwordValid ? 'Incorrect Username' : 'Incorrect Username and Password',
    };
  }

  if (!row.password_hash || !row.password_salt || !verifyPassword(password, row.password_salt, row.password_hash)) {
    return {
      ok: false,
      message: 'Incorrect Password',
    };
  }

  const assignedRoles = getUserRolesForIds([row.id]).get(row.id) ?? [role];
  return { ok: true, user: mapUserRow({ ...row, role }, assignedRoles) };
}

export function getBootstrapDirectory(actor: AuthUserSummary): {
  currentUser: AuthUserSummary;
  facultyAndHods: Array<AuthUserSummary & { timetable: ServerWeeklyTimetable }>;
  principal: (AuthUserSummary & { timetable: ServerWeeklyTimetable }) | null;
  dateOverrides: ServerDateTimetableOverrides;
  rooms: ServerRoom[];
  bookings: ServerRoomBooking[];
  appointments: ServerStudentAppointment[];
  reservedAppointmentSlots: ReservedAppointmentSlot[];
  meetings: ServerGroupMeeting[];
  notifications: ServerNotification[];
  changeHistory: ServerTimetableChangeRecord[];
} {
  const ttRows = db
    .prepare(`SELECT owner_id, timetable_json FROM owner_timetables`)
    .all() as Array<{ owner_id: string; timetable_json: string }>;
  const ttMap = new Map<string, ServerWeeklyTimetable>();
  for (const r of ttRows) {
    ttMap.set(r.owner_id, sanitizeWeeklyTimetable(JSON.parse(r.timetable_json)));
  }

  const rolesMap = getUserRolesForIds();

  const staffRows = db
    .prepare(
      `SELECT u.id, u.auid, u.primary_role AS role, u.name, u.department, u.email, u.phone,
              fp.designation, fp.subjects_json, fp.assigned_sections_json, fp.cabin, u.working_hours_json
       FROM users u
       INNER JOIN faculty_profiles fp ON fp.user_id = u.id
       WHERE EXISTS (
         SELECT 1 FROM user_roles ur
         WHERE ur.user_id = u.id AND ur.role IN ('FACULTY', 'HOD')
       )
       ORDER BY u.id ASC`
    )
    .all() as unknown as UserDbRow[];

  const principalRows = db
    .prepare(
      `SELECT u.id, u.auid, 'PRINCIPAL' AS role, u.name, u.department, u.email, u.phone,
              pp.designation, pp.college_name, u.working_hours_json
       FROM users u
       INNER JOIN principal_profiles pp ON pp.user_id = u.id
       INNER JOIN user_roles ur ON ur.user_id = u.id AND ur.role = 'PRINCIPAL'`
    )
    .all() as unknown as UserDbRow[];

  const facultyAndHods: Array<AuthUserSummary & { timetable: ServerWeeklyTimetable }> = [];
  for (const r of staffRows) {
    const roles = rolesMap.get(r.id) ?? [r.role];
    const summary = mapUserRow(r, roles);
    const tt = ttMap.get(r.id) ?? buildWeeklyTimetable({});
    facultyAndHods.push({ ...summary, timetable: tt });
  }

  let principal: (AuthUserSummary & { timetable: ServerWeeklyTimetable }) | null = null;
  if (principalRows[0]) {
    const roles = rolesMap.get(principalRows[0].id) ?? ['PRINCIPAL'];
    const summary = mapUserRow(principalRows[0], roles);
    const tt = ttMap.get(principalRows[0].id) ?? buildWeeklyTimetable({});
    principal = { ...summary, timetable: tt };
  }

  const roomRows = db.prepare(`SELECT * FROM rooms`).all() as Array<{
    id: string;
    room_number: string;
    name: string;
    department: string;
    block: string;
    allocated_section: string;
    type: RoomType;
    capacity: number;
    current_status: RoomStatus;
    schedule_json: string;
  }>;

  const rooms: ServerRoom[] = roomRows.map((r) => ({
    id: r.id,
    roomNumber: r.room_number,
    name: r.name,
    department: r.department,
    block: r.block,
    allocatedSection: r.allocated_section,
    type: r.type,
    capacity: r.capacity,
    currentStatus: r.current_status,
    schedule: JSON.parse(r.schedule_json) as ServerRoom['schedule'],
  }));

  const dateOverrides = getDateOverridesMap();
  const bookings = listBookings();
  const { appointments, reservedSlots } = listStudentAppointmentsDb(actor);
  const meetings = listGroupMeetingsDb(actor);
  const notifications = listNotificationsDb(actor);
  const changeHistory = listTimetableChangeHistoryDb();

  return {
    currentUser: actor,
    facultyAndHods,
    principal,
    dateOverrides,
    rooms,
    bookings,
    appointments,
    reservedAppointmentSlots: reservedSlots,
    meetings,
    notifications,
    changeHistory,
  };
}

export function updateUserProfileDb(
  actor: AuthUserSummary,
  updates: {
    targetUserId?: string;
    email?: string;
    phone?: string;
    cabin?: string;
    designation?: string;
    subjects?: string[];
    assignedSections?: string[];
    workingHours?: WorkingHoursRange;
  }
): { ok: true; user: AuthUserSummary } | { ok: false; status: number; message: string } {
  if (
    actor.role === 'FACULTY' ||
    actor.role === 'STUDENT' ||
    !hasAnyRole(actor, ['HOD', 'PRINCIPAL']) ||
    !hasRole(actor, actor.role)
  ) {
    return {
      ok: false,
      status: 403,
      message: 'Faculty profiles are maintained by the department or authorized administrator and cannot be edited by faculty members.',
    };
  }

  const targetUserId = updates.targetUserId?.trim() || actor.id;
  const existing = queryUserRowById(targetUserId);
  if (!existing) {
    return { ok: false, status: 404, message: 'Account not found.' };
  }

  if (
    targetUserId !== actor.id &&
    actor.role === 'HOD' &&
    existing.department &&
    actor.department &&
    existing.department !== actor.department
  ) {
    return {
      ok: false,
      status: 403,
      message: 'Department HODs can only update faculty profiles within their own department.',
    };
  }

  const targetSummary = getUserById(targetUserId);
  if (!targetSummary) {
    return { ok: false, status: 404, message: 'Account not found.' };
  }

  const nextEmail = (updates.email !== undefined ? updates.email.trim() : existing.email ?? '').toLowerCase();
  if (!nextEmail) {
    return { ok: false, status: 400, message: 'Institutional email is required.' };
  }
  const nextPhone = updates.phone !== undefined ? updates.phone.trim() : existing.phone;
  const nextWorkingHours =
    updates.workingHours && updates.workingHours.endMinutes > updates.workingHours.startMinutes
      ? JSON.stringify(updates.workingHours)
      : existing.working_hours_json ?? null;

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(`UPDATE users SET email = ?, phone = ?, working_hours_json = ? WHERE id = ?`).run(
      nextEmail,
      nextPhone,
      nextWorkingHours,
      targetUserId
    );

    if (hasRole(targetSummary, 'PRINCIPAL') && !hasAnyRole(targetSummary, ['FACULTY', 'HOD'])) {
      const nextDesignation =
        updates.designation !== undefined ? updates.designation.trim() : existing.designation ?? null;
      db.prepare(`UPDATE principal_profiles SET designation = ? WHERE user_id = ?`).run(
        nextDesignation,
        targetUserId
      );
    } else if (hasAnyRole(targetSummary, ['FACULTY', 'HOD'])) {
      const nextCabin = updates.cabin !== undefined ? updates.cabin.trim() : existing.cabin ?? null;
      const nextDesignation =
        updates.designation !== undefined ? updates.designation.trim() : existing.designation ?? 'Assistant Professor';
      const nextSubjects =
        updates.subjects !== undefined ? JSON.stringify(updates.subjects) : existing.subjects_json ?? '[]';
      const nextSections =
        updates.assignedSections !== undefined
          ? JSON.stringify(updates.assignedSections)
          : existing.assigned_sections_json ?? '[]';

      db.prepare(
        `UPDATE faculty_profiles
         SET cabin = ?, designation = ?, subjects_json = ?, assigned_sections_json = ?
         WHERE user_id = ?`
      ).run(nextCabin, nextDesignation, nextSubjects, nextSections, targetUserId);
    }

    db.exec('COMMIT');
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore
    }
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE')) {
      return { ok: false, status: 409, message: 'Institutional email is already assigned to another account.' };
    }
    throw err;
  }

  const updated = getUserById(targetUserId, targetUserId === actor.id ? actor.role : undefined);
  return { ok: true, user: updated ?? targetSummary };
}

function matchesStaffRowSearch(user: AuthUserSummary, rawSearch: string): boolean {
  const q = rawSearch.trim().toLowerCase();
  if (!q) return true;
  const compactQ = q.replace(/\s+/g, '');
  const fields = [
    user.name,
    user.email ?? '',
    user.auid ?? '',
    user.id,
    user.department ?? '',
    user.departmentFullName ?? '',
    user.designation ?? '',
    ...(user.subjects ?? []),
  ];
  return fields.some((f) => {
    const lower = f.toLowerCase();
    return lower.includes(q) || (compactQ.length > 0 && lower.replace(/\s+/g, '').includes(compactQ));
  });
}

export function searchFacultyDirectoryServer(params: {
  query?: string;
  department?: string;
  includeHods?: boolean;
}): AuthUserSummary[] {
  const allowedRoles = params.includeHods === false ? `('FACULTY')` : `('FACULTY', 'HOD')`;
  const staffRows = db
    .prepare(
      `SELECT u.id, u.auid, u.primary_role AS role, u.name, u.department, u.email, u.phone,
              fp.designation, fp.subjects_json, fp.assigned_sections_json, fp.cabin, u.working_hours_json
       FROM users u
       INNER JOIN faculty_profiles fp ON fp.user_id = u.id
       WHERE EXISTS (
         SELECT 1 FROM user_roles ur
         WHERE ur.user_id = u.id AND ur.role IN ${allowedRoles}
       )
       ORDER BY u.id ASC`
    )
    .all() as unknown as UserDbRow[];

  const rolesMap = getUserRolesForIds(staffRows.map((r) => r.id));
  const deptFilter = params.department && params.department !== 'ALL' ? params.department.toUpperCase() : null;
  const searchStr = params.query ?? '';

  return staffRows
    .map((r) => mapUserRow(r, rolesMap.get(r.id) ?? [r.role]))
    .filter((u) => {
      if (deptFilter && u.department?.toUpperCase() !== deptFilter) return false;
      return matchesStaffRowSearch(u, searchStr);
    });
}

export function checkFacultyAvailabilityServer(params: {
  date: string;
  department?: string;
  slotId?: string;
  search?: string;
  includeHods?: boolean;
  nowDate?: Date;
}): {
  ok: boolean;
  status: number;
  message?: string;
  isHoliday: boolean;
  dayName: string;
  available: AuthUserSummary[];
  busy: Array<{ user: AuthUserSummary; activityTitle: string; activityType: string }>;
  unavailable: Array<{ user: AuthUserSummary; reason: string }>;
} {
  const nowDate = params.nowDate ?? new Date();
  const dateCheck = validateFutureOrTodayDate(params.date, nowDate);
  if (!dateCheck.valid) {
    return {
      ok: false,
      status: 400,
      message: dateCheck.error ?? PAST_DATE_ERROR,
      isHoliday: false,
      dayName: '',
      available: [],
      busy: [],
      unavailable: [],
    };
  }

  if (dateCheck.isHoliday || !dateCheck.workingDay) {
    return {
      ok: true,
      status: 200,
      isHoliday: true,
      dayName: dateCheck.dayName,
      message: HOLIDAY_FACULTY_MSG,
      available: [],
      busy: [],
      unavailable: [],
    };
  }

  const slot = TIME_SLOTS.find((s) => s.id === (params.slotId ?? 'S1'));
  if (!slot || slot.isBreak) {
    return {
      ok: false,
      status: 400,
      message: 'Please select a valid faculty availability time slot between 08:45 AM and 04:25 PM.',
      isHoliday: false,
      dayName: dateCheck.dayName,
      available: [],
      busy: [],
      unavailable: [],
    };
  }

  const matchingStaff = searchFacultyDirectoryServer({
    query: params.search,
    department: params.department,
    includeHods: params.includeHods,
  });

  const ttRows = db.prepare(`SELECT owner_id, timetable_json FROM owner_timetables`).all() as Array<{
    owner_id: string;
    timetable_json: string;
  }>;
  const ttMap = new Map(ttRows.map((r) => [r.owner_id, sanitizeWeeklyTimetable(JSON.parse(r.timetable_json))]));

  const meetingRows = db
    .prepare(
      `SELECT id, title, organizer_id, participant_ids_json, participant_responses_json, start_minutes, end_minutes, slot_ids_json
       FROM group_meetings WHERE meeting_date = ? AND status = 'SCHEDULED'`
    )
    .all(params.date) as Array<{
    id: string;
    title: string;
    organizer_id: string;
    participant_ids_json: string;
    participant_responses_json: string | null;
    start_minutes: number | null;
    end_minutes: number | null;
    slot_ids_json: string;
  }>;

  const apptRows = db
    .prepare(
      `SELECT faculty_id, student_name, slot_id, slot_ids_json, start_minutes, end_minutes, time_range
       FROM student_appointments
       WHERE appointment_date = ? AND status NOT IN ('REJECTED', 'RESCHEDULED_EMERGENCY', 'CANCELLED')`
    )
    .all(params.date) as Array<{
    faculty_id: string;
    student_name: string;
    slot_id: string;
    slot_ids_json: string | null;
    start_minutes: number | null;
    end_minutes: number | null;
    time_range: string;
  }>;

  const todayStr = getTodayDateString(nowDate);
  const nowMins = getCurrentMinutesIst(nowDate);

  const available: AuthUserSummary[] = [];
  const busy: Array<{ user: AuthUserSummary; activityTitle: string; activityType: string }> = [];
  const unavailable: Array<{ user: AuthUserSummary; reason: string }> = [];

  for (const user of matchingStaff) {
    const wh = getPersonWorkingHours(user);
    if (slot.startMinutes < wh.startMinutes || slot.endMinutes > wh.endMinutes) {
      unavailable.push({
        user,
        reason: `Outside official working hours (${formatMinutes(wh.startMinutes)} – ${formatMinutes(wh.endMinutes)} IST)`,
      });
      continue;
    }
    if (params.date === todayStr && (nowMins >= wh.endMinutes || nowMins >= slot.endMinutes)) {
      unavailable.push({
        user,
        reason: nowMins >= wh.endMinutes ? 'Official working hours have ended for today' : 'Time slot has already passed',
      });
      continue;
    }

    // Active meeting check (skipping if user explicitly rejected)
    const activeM = meetingRows.find((m) => {
      const participants = JSON.parse(m.participant_ids_json) as string[];
      const responses = m.participant_responses_json
        ? (JSON.parse(m.participant_responses_json) as Record<string, ServerParticipantResponse>)
        : {};
      const isOrg = m.organizer_id === user.id;
      const isPart = participants.includes(user.id);
      if (!isOrg && !isPart) return false;
      if (!isOrg && responses[user.id]?.status === 'REJECTED') return false;
      const sIds = JSON.parse(m.slot_ids_json) as string[];
      if (sIds.includes(slot.id)) return true;
      if (m.start_minutes !== null && m.end_minutes !== null) {
        return m.start_minutes < slot.endMinutes && slot.startMinutes < m.end_minutes;
      }
      return false;
    });
    if (activeM) {
      busy.push({ user, activityTitle: activeM.title, activityType: 'MEETING' });
      continue;
    }

    // Active student appointment check
    const activeAppt = apptRows.find((a) => {
      if (a.faculty_id !== user.id) return false;
      const parsed = parseTimeRangeToMinutes(a.time_range);
      const sMin = a.start_minutes ?? parsed?.startMinutes;
      const eMin = a.end_minutes ?? parsed?.endMinutes;
      if (sMin !== undefined && eMin !== undefined) {
        return sMin < slot.endMinutes && slot.startMinutes < eMin;
      }
      return a.slot_id === slot.id;
    });
    if (activeAppt) {
      busy.push({
        user,
        activityTitle: `Student: ${activeAppt.student_name} (${activeAppt.time_range})`,
        activityType: 'STUDENT_MEETING',
      });
      continue;
    }

    const cell = getEffectiveTimetableCellServer(
      user.id,
      params.date,
      dateCheck.workingDay,
      slot.id,
      ttMap.get(user.id)
    );
    if (!cell || cell.type === 'FREE' || cell.type === 'CANCELLED') {
      available.push(user);
    } else {
      busy.push({ user, activityTitle: cell.title, activityType: cell.type });
    }
  }

  return {
    ok: true,
    status: 200,
    isHoliday: false,
    dayName: dateCheck.dayName,
    available,
    busy,
    unavailable,
  };
}

export function listBookings(filters?: { facultyId?: string; roomType?: RoomType }): ServerRoomBooking[] {
  const conditions: string[] = [];
  const params: string[] = [];

  if (filters?.facultyId) {
    conditions.push('faculty_id = ?');
    params.push(filters.facultyId);
  }
  if (filters?.roomType) {
    conditions.push('room_type = ?');
    params.push(filters.roomType);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const sql = `SELECT * FROM room_bookings ${whereClause} ORDER BY created_at DESC`;
  const rows = db.prepare(sql).all(...params) as unknown as BookingRow[];
  return rows.map(mapBookingRow);
}

export function createBookingAtomic(input: {
  actor: AuthUserSummary;
  roomId: string;
  date: string;
  startSlotId: string;
  endSlotId: string;
  section?: string;
  purpose: string;
  description?: string;
}):
  | { ok: true; status: number; booking: ServerRoomBooking; message: string }
  | { ok: false; status: number; message: string; detail?: string } {
  const { actor, roomId, date, startSlotId, endSlotId, section, purpose, description } = input;

  if (!hasAnyRole(actor, ['FACULTY', 'HOD', 'PRINCIPAL'])) {
    return { ok: false, status: 403, message: 'Only Faculty, HOD, or Principal accounts can book rooms or labs.' };
  }

  const nowDate = new Date();
  const dateCheck = validateFutureOrTodayDate(date, nowDate);
  if (!dateCheck.valid) {
    return { ok: false, status: 400, message: dateCheck.error ?? PAST_DATE_ERROR };
  }
  if (dateCheck.isHoliday || !dateCheck.workingDay) {
    return { ok: false, status: 400, message: HOLIDAY_CLASSES_MSG };
  }

  if (!purpose || !purpose.trim()) {
    return { ok: false, status: 400, message: 'Please enter the academic purpose or session title.' };
  }

  const rawSlots = getSlotRange(startSlotId, endSlotId, { includeAvailabilityOnly: false });
  const instructionalSlots = rawSlots.filter((s) => !s.isBreak);
  if (rawSlots.length === 0 || instructionalSlots.length === 0) {
    return {
      ok: false,
      status: 400,
      message: 'Classrooms and laboratories can only be scheduled between 08:45 AM and 04:25 PM, with end time >= start time.',
    };
  }

  const day = dateCheck.workingDay;
  const startMinutes = instructionalSlots[0].startMinutes;
  const endMinutes = instructionalSlots[instructionalSlots.length - 1].endMinutes;
  const startTime = instructionalSlots[0].startTime;
  const endTime = instructionalSlots[instructionalSlots.length - 1].endTime;
  const timeRange = `${startTime} – ${endTime}`;
  const slotIds = instructionalSlots.map((s) => s.id);

  const dateTimeCheck = validateRoomBookingDateTime(date, startMinutes, endMinutes, nowDate);
  if (!dateTimeCheck.allowed) {
    return { ok: false, status: 400, message: dateTimeCheck.message };
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    const roomRow = db
      .prepare(`SELECT * FROM rooms WHERE id = ?`)
      .get(roomId) as
      | {
          id: string;
          room_number: string;
          name: string;
          department: string;
          allocated_section: string;
          type: RoomType;
          capacity: number;
          current_status: RoomStatus;
          schedule_json: string;
        }
      | undefined;

    if (!roomRow) {
      db.exec('ROLLBACK');
      return { ok: false, status: 404, message: 'Selected classroom or laboratory was not found.' };
    }

    const room: ServerRoom = {
      id: roomRow.id,
      roomNumber: roomRow.room_number,
      name: roomRow.name,
      department: roomRow.department,
      allocatedSection: roomRow.allocated_section,
      type: roomRow.type,
      capacity: roomRow.capacity,
      currentStatus: roomRow.current_status,
      schedule: JSON.parse(roomRow.schedule_json) as ServerRoom['schedule'],
    };

    if (room.currentStatus === 'MAINTENANCE') {
      db.exec('ROLLBACK');
      return {
        ok: false,
        status: 409,
        message: 'This classroom/laboratory is unavailable for the selected time slot.',
        detail: `${room.roomNumber} is currently under maintenance.`,
      };
    }

    for (const slot of instructionalSlots) {
      const override = room.schedule[day]?.[slot.id];
      if (override === 'MAINTENANCE' || override === 'RESERVED' || override === 'OCCUPIED') {
        db.exec('ROLLBACK');
        return {
          ok: false,
          status: 409,
          message: 'This classroom/laboratory is unavailable for the selected time slot.',
          detail: `${room.roomNumber} is marked ${override.toLowerCase()} during ${slot.shortLabel}.`,
        };
      }
    }

    const ttRows = db
      .prepare(`SELECT owner_name, timetable_json FROM owner_timetables`)
      .all() as Array<{ owner_name: string; timetable_json: string }>;

    for (const ttRow of ttRows) {
      const timetable = JSON.parse(ttRow.timetable_json) as ServerWeeklyTimetable;
      for (const slot of instructionalSlots) {
        const cell = timetable[day]?.[slot.id];
        if (
          cell &&
          cell.type !== 'FREE' &&
          cell.type !== 'CANCELLED' &&
          cell.type !== 'TEA_BREAK' &&
          cell.type !== 'LUNCH_BREAK' &&
          roomMatchesCell(room, cell.room)
        ) {
          db.exec('ROLLBACK');
          return {
            ok: false,
            status: 409,
            message: 'This classroom/laboratory is unavailable for the selected time slot.',
            detail: `${room.roomNumber} is occupied at ${slot.shortLabel} by ${cell.title} (${ttRow.owner_name}).`,
          };
        }
      }
    }

    const overlapping = db
      .prepare(
        `SELECT id, faculty_name, time_range FROM room_bookings
         WHERE room_id = ?
           AND booking_date = ?
           AND status = 'BOOKED'
           AND start_minutes < ?
           AND ? < end_minutes
         LIMIT 1`
      )
      .get(room.id, date, endMinutes, startMinutes) as
      | { id: string; faculty_name: string; time_range: string }
      | undefined;

    if (overlapping) {
      db.exec('ROLLBACK');
      return {
        ok: false,
        status: 409,
        message:
          room.type === 'CLASSROOM'
            ? 'Sorry, this classroom has already been booked for the selected time.'
            : 'Sorry, this laboratory has already been booked for the selected time.',
        detail: `${room.roomNumber} is already booked by ${overlapping.faculty_name} (${overlapping.time_range}).`,
      };
    }

    const id = `BK-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const createdAt = new Date().toISOString();
    const cleanSection = (section ?? '').trim() || room.allocatedSection;
    const cleanPurpose = purpose.trim();
    const cleanDesc = description?.trim() || null;
    const actorRole = actor.role as 'FACULTY' | 'HOD' | 'PRINCIPAL';

    db.prepare(
      `INSERT INTO room_bookings (
        id, room_id, room_number, room_name, room_type, department, section,
        faculty_id, faculty_name, faculty_role, day, booking_date,
        start_slot_id, end_slot_id, slot_ids, start_minutes, end_minutes,
        start_time, end_time, time_range, purpose, description, status, created_at, cancelled_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'BOOKED', ?, NULL)`
    ).run(
      id,
      room.id,
      room.roomNumber,
      room.name,
      room.type,
      room.department,
      cleanSection,
      actor.id,
      actor.name,
      actorRole,
      day,
      date,
      startSlotId,
      endSlotId,
      JSON.stringify(slotIds),
      startMinutes,
      endMinutes,
      startTime,
      endTime,
      timeRange,
      cleanPurpose,
      cleanDesc,
      createdAt
    );

    db.exec('COMMIT');

    const booking: ServerRoomBooking = {
      id,
      roomId: room.id,
      roomNumber: room.roomNumber,
      roomName: room.name,
      roomType: room.type,
      department: room.department,
      section: cleanSection,
      facultyId: actor.id,
      facultyName: actor.name,
      facultyRole: actorRole,
      day,
      date,
      startSlotId,
      endSlotId,
      slotIds,
      startMinutes,
      endMinutes,
      startTime,
      endTime,
      timeRange,
      purpose: cleanPurpose,
      description: cleanDesc ?? undefined,
      status: 'BOOKED',
      createdAt,
    };

    return {
      ok: true,
      status: 201,
      booking,
      message: `${room.type === 'LAB' ? 'Laboratory' : 'Classroom'} ${room.roomNumber} booked for ${day}, ${date} (${timeRange}).`,
    };
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback error
    }
    throw err;
  }
}

export function cancelBookingById(
  bookingId: string,
  actor: AuthUserSummary
):
  | { ok: true; status: number; booking: ServerRoomBooking; message: string }
  | { ok: false; status: number; message: string } {
  if (!hasAnyRole(actor, ['FACULTY', 'HOD', 'PRINCIPAL'])) {
    return { ok: false, status: 403, message: 'Unauthorized to cancel room bookings.' };
  }

  const row = db
    .prepare(`SELECT * FROM room_bookings WHERE id = ?`)
    .get(bookingId) as unknown as BookingRow | undefined;

  if (!row || row.status !== 'BOOKED') {
    return { ok: false, status: 404, message: 'Active booking not found or already cancelled.' };
  }

  if (row.faculty_id !== actor.id && !hasAnyRole(actor, ['HOD', 'PRINCIPAL'])) {
    return {
      ok: false,
      status: 403,
      message: `Only ${row.faculty_name}, HOD, or Principal can cancel this booking.`,
    };
  }

  const cancelledAt = new Date().toISOString();
  db.prepare(`UPDATE room_bookings SET status = 'CANCELLED', cancelled_at = ? WHERE id = ?`).run(
    cancelledAt,
    bookingId
  );

  const updatedRow = db
    .prepare(`SELECT * FROM room_bookings WHERE id = ?`)
    .get(bookingId) as unknown as BookingRow;
  const booking = mapBookingRow(updatedRow);

  return {
    ok: true,
    status: 200,
    booking,
    message: `Booking cancelled for ${booking.roomNumber} (${booking.date} · ${booking.timeRange}). The ${booking.roomType === 'LAB' ? 'laboratory' : 'classroom'} is now available.`,
  };
}

export function syncScheduleState(
  payload: {
    timetables?: Array<{ ownerId: string; ownerName: string; role: UserRole; timetable: ServerWeeklyTimetable }>;
    dateOverrides?: Array<{ ownerId: string; date: string; slotId: string; cell: ServerTimetableCell }>;
    rooms?: Array<{ id: string; currentStatus: RoomStatus; schedule: ServerRoom['schedule'] }>;
  },
  actor: AuthUserSummary
): { ok: boolean; message?: string } {
  if (payload.dateOverrides && Array.isArray(payload.dateOverrides)) {
    for (const ov of payload.dateOverrides) {
      if (ov.ownerId === actor.id || hasAnyRole(actor, ['HOD', 'PRINCIPAL'])) {
        if (!ov.date || !ov.slotId || !ov.cell) continue;
        setDateOverrideCell(ov.ownerId, ov.date, ov.slotId, ov.cell as ServerTimetableCell & Record<string, unknown>);
      }
    }
  }

  if (payload.timetables && Array.isArray(payload.timetables)) {
    const updateTt = db.prepare(`
      INSERT INTO owner_timetables (owner_id, owner_name, role, timetable_json)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(owner_id) DO UPDATE SET
        owner_name = excluded.owner_name,
        role = excluded.role,
        timetable_json = excluded.timetable_json
    `);

    for (const item of payload.timetables) {
      if (item.ownerId === actor.id || hasAnyRole(actor, ['HOD', 'PRINCIPAL'])) {
        const raw = item.timetable as unknown as Record<string, Record<string, { type?: string }>>;
        if (raw.Saturday || raw.Sunday) {
          for (const wkDay of ['Saturday', 'Sunday']) {
            if (raw[wkDay]) {
              const hasClass = Object.values(raw[wkDay]).some(
                (c) => c && c.type && c.type !== 'FREE' && c.type !== 'TEA_BREAK' && c.type !== 'LUNCH_BREAK'
              );
              if (hasClass) {
                return { ok: false, message: HOLIDAY_CLASSES_MSG };
              }
            }
          }
        }
        const cleaned = sanitizeWeeklyTimetable(item.timetable);
        updateTt.run(item.ownerId, item.ownerName, item.role, JSON.stringify(cleaned));
      }
    }
  }

  if (payload.rooms && Array.isArray(payload.rooms) && hasAnyRole(actor, ['HOD', 'PRINCIPAL'])) {
    const updateRoom = db.prepare(`
      UPDATE rooms SET current_status = ?, schedule_json = ? WHERE id = ?
    `);
    for (const r of payload.rooms) {
      updateRoom.run(r.currentStatus, JSON.stringify(r.schedule), r.id);
    }
  }

  return { ok: true };
}

interface StudentAppointmentRow {
  id: string;
  student_id: string;
  student_name: string;
  student_auid: string;
  student_department: string;
  faculty_id: string;
  faculty_name: string;
  faculty_department: string;
  day: DayOfWeek;
  appointment_date: string;
  slot_id: string;
  sub_slot_id: string;
  slot_ids_json: string | null;
  start_minutes: number | null;
  end_minutes: number | null;
  duration_minutes: number | null;
  time_range: string;
  reason: string;
  status: ServerStudentAppointment['status'];
  faculty_message: string | null;
  created_at: string;
  affected_emergency_id: string | null;
  affected_emergency_title: string | null;
  affected_emergency_reason: string | null;
  rescheduled_at: string | null;
  reschedule_reason: string | null;
  previous_date: string | null;
  previous_time_range: string | null;
  cancelled_at: string | null;
  cancellation_reason: string | null;
}

function mapAppointmentRow(row: StudentAppointmentRow): ServerStudentAppointment {
  const parsed = parseTimeRangeToMinutes(row.time_range);
  const startMinutes = row.start_minutes ?? parsed?.startMinutes;
  const endMinutes = row.end_minutes ?? parsed?.endMinutes;
  const durationMinutes =
    row.duration_minutes ?? (startMinutes !== undefined && endMinutes !== undefined ? endMinutes - startMinutes : undefined);
  let slotIds: string[] | undefined;
  if (row.slot_ids_json) {
    try {
      slotIds = JSON.parse(row.slot_ids_json) as string[];
    } catch {
      slotIds = [row.slot_id];
    }
  } else if (startMinutes !== undefined && endMinutes !== undefined) {
    slotIds = getSlotsTouchingInterval(startMinutes, endMinutes).map((s) => s.id);
  }
  return {
    id: row.id,
    studentId: row.student_id,
    studentName: row.student_name,
    studentAuid: row.student_auid,
    studentDepartment: row.student_department,
    facultyId: row.faculty_id,
    facultyName: row.faculty_name,
    facultyDepartment: row.faculty_department,
    day: row.day,
    date: row.appointment_date,
    slotId: row.slot_id,
    subSlotId: row.sub_slot_id,
    slotIds,
    startMinutes,
    endMinutes,
    durationMinutes,
    timeRange: row.time_range,
    reason: row.reason,
    status: row.status,
    facultyMessage: row.faculty_message ?? undefined,
    createdAt: row.created_at,
    affectedByEmergencyMeetingId: row.affected_emergency_id ?? undefined,
    affectedByEmergencyTitle: row.affected_emergency_title ?? undefined,
    affectedByEmergencyReason: row.affected_emergency_reason ?? undefined,
    rescheduledAt: row.rescheduled_at ?? undefined,
    rescheduleReason: row.reschedule_reason ?? undefined,
    previousDate: row.previous_date ?? undefined,
    previousTimeRange: row.previous_time_range ?? undefined,
    cancelledAt: row.cancelled_at ?? undefined,
    cancellationReason: row.cancellation_reason ?? undefined,
  };
}

export interface FreeInterval {
  startMinutes: number;
  endMinutes: number;
  durationMinutes: number;
  label: string;
}

function subtractIntervals(
  base: Array<{ start: number; end: number }>,
  blocked: Array<{ start: number; end: number }>
): Array<{ start: number; end: number }> {
  let result = [...base];
  for (const b of blocked) {
    if (b.end <= b.start) continue;
    const next: Array<{ start: number; end: number }> = [];
    for (const iv of result) {
      if (b.end <= iv.start || b.start >= iv.end) {
        next.push(iv);
      } else {
        if (b.start > iv.start) next.push({ start: iv.start, end: b.start });
        if (b.end < iv.end) next.push({ start: b.end, end: iv.end });
      }
    }
    result = next;
  }
  return result
    .filter((iv) => iv.end > iv.start)
    .sort((a, b) => a.start - b.start)
    .reduce<Array<{ start: number; end: number }>>((acc, cur) => {
      const prev = acc[acc.length - 1];
      if (prev && prev.end === cur.start) {
        prev.end = cur.end;
      } else {
        acc.push({ ...cur });
      }
      return acc;
    }, []);
}

export function computeFacultyFreeIntervalsServer(
  facultyId: string,
  dateStr: string,
  nowDate = new Date(),
  excludeAppointmentId?: string
): FreeInterval[] {
  const dateCheck = validateFutureOrTodayDate(dateStr, nowDate);
  if (!dateCheck.valid || dateCheck.isHoliday || !dateCheck.workingDay) {
    return [];
  }
  const workingDay = dateCheck.workingDay;
  const userObj = getUserById(facultyId);
  const wh = getPersonWorkingHours(userObj);

  const blocked: Array<{ start: number; end: number }> = TIME_SLOTS.filter((s) => s.isBreak).map(
    (s) => ({ start: s.startMinutes, end: s.endMinutes })
  );

  // Block elapsed portion of today in Asia/Kolkata
  if (dateStr === getTodayDateString(nowDate)) {
    const nowMins = getCurrentMinutesIst(nowDate);
    if (nowMins >= wh.endMinutes) {
      return [];
    }
    if (nowMins > wh.startMinutes) {
      blocked.push({
        start: wh.startMinutes,
        end: Math.min(wh.endMinutes, nowMins),
      });
    }
  }

  // Timetable cells (respecting date overrides!)
  const ttRow = db
    .prepare(`SELECT timetable_json FROM owner_timetables WHERE owner_id = ?`)
    .get(facultyId) as { timetable_json: string } | undefined;
  const baseTt = ttRow ? sanitizeWeeklyTimetable(JSON.parse(ttRow.timetable_json)) : undefined;

  for (const slot of TIME_SLOTS) {
    if (slot.isBreak) continue;
    const cell = getEffectiveTimetableCellServer(facultyId, dateStr, workingDay, slot.id, baseTt);
    if (!cell || cell.type === 'FREE' || cell.type === 'CANCELLED') continue;
    if (cell.type === 'STUDENT_MEETING' && cell.appointmentId && cell.appointmentId === excludeAppointmentId) {
      continue;
    }
    if (cell.type === 'STUDENT_MEETING' && (cell.appointmentId || cell.appointmentDate)) {
      // Exact appointment interval is blocked cleanly below unless it belongs to another date
      continue;
    }
    blocked.push({ start: slot.startMinutes, end: slot.endMinutes });
  }

  // Active group meetings for this faculty on dateStr (ignoring rejected participant)
  const meetingRows = db
    .prepare(
      `SELECT organizer_id, participant_ids_json, participant_responses_json, start_minutes, end_minutes, time_range, slot_ids_json
       FROM group_meetings
       WHERE meeting_date = ? AND status = 'SCHEDULED'`
    )
    .all(dateStr) as Array<{
    organizer_id: string;
    participant_ids_json: string;
    participant_responses_json: string | null;
    start_minutes: number | null;
    end_minutes: number | null;
    time_range: string;
    slot_ids_json: string;
  }>;

  for (const m of meetingRows) {
    let participants: string[] = [];
    let responses: Record<string, ServerParticipantResponse> = {};
    try {
      participants = JSON.parse(m.participant_ids_json) as string[];
    } catch {
      participants = [];
    }
    try {
      responses = m.participant_responses_json
        ? (JSON.parse(m.participant_responses_json) as Record<string, ServerParticipantResponse>)
        : {};
    } catch {
      responses = {};
    }
    const isOrganizer = m.organizer_id === facultyId;
    const isParticipant = participants.includes(facultyId);
    if (!isOrganizer && !isParticipant) continue;
    if (!isOrganizer && responses[facultyId]?.status === 'REJECTED') continue;
    let startMin = m.start_minutes;
    let endMin = m.end_minutes;
    if (startMin === null || endMin === null) {
      const parsed = parseTimeRangeToMinutes(m.time_range);
      if (parsed) {
        startMin = parsed.startMinutes;
        endMin = parsed.endMinutes;
      } else {
        try {
          const sIds = JSON.parse(m.slot_ids_json) as string[];
          const slots = TIME_SLOTS.filter((s) => sIds.includes(s.id));
          if (slots.length > 0) {
            startMin = Math.min(...slots.map((s) => s.startMinutes));
            endMin = Math.max(...slots.map((s) => s.endMinutes));
          }
        } catch {
          // ignore
        }
      }
    }
    if (startMin !== null && endMin !== null && endMin > startMin) {
      blocked.push({ start: startMin, end: endMin });
    }
  }

  // Active student appointments for this faculty on dateStr (excluding appointment being rescheduled)
  const apptRows = db
    .prepare(
      `SELECT id, slot_id, time_range, start_minutes, end_minutes
       FROM student_appointments
       WHERE faculty_id = ? AND appointment_date = ?
         AND status NOT IN ('REJECTED', 'RESCHEDULED_EMERGENCY', 'CANCELLED')`
    )
    .all(facultyId, dateStr) as Array<{
    id: string;
    slot_id: string;
    time_range: string;
    start_minutes: number | null;
    end_minutes: number | null;
  }>;

  for (const a of apptRows) {
    if (excludeAppointmentId && a.id === excludeAppointmentId) continue;
    const parsed = parseTimeRangeToMinutes(a.time_range);
    const slotDef = TIME_SLOTS.find((s) => s.id === a.slot_id);
    const sMin = a.start_minutes ?? parsed?.startMinutes ?? slotDef?.startMinutes;
    const eMin = a.end_minutes ?? parsed?.endMinutes ?? slotDef?.endMinutes;
    if (sMin !== undefined && eMin !== undefined && eMin > sMin) {
      blocked.push({ start: sMin, end: eMin });
    }
  }

  const free = subtractIntervals(
    [{ start: wh.startMinutes, end: wh.endMinutes }],
    blocked
  );

  return free.map((iv) => ({
    startMinutes: iv.start,
    endMinutes: iv.end,
    durationMinutes: iv.end - iv.start,
    label: `${formatMinutes(iv.start)} – ${formatMinutes(iv.end)}`,
  }));
}

function findSuggestedFreeSlotServer(
  facultyId: string,
  preferredDate: string,
  durationMinutes: number,
  nowDate = new Date(),
  excludeAppointmentId?: string
): { date: string; day: DayOfWeek; startMinutes: number; endMinutes: number; label: string } | undefined {
  const candidates: string[] = [preferredDate];
  for (let offset = 1; offset <= 7; offset += 1) {
    const iso = shiftIsoDate(preferredDate, offset);
    const chk = validateFutureOrTodayDate(iso, nowDate);
    if (chk.valid && !chk.isHoliday) candidates.push(iso);
  }

  for (const dateStr of candidates) {
    const chk = validateFutureOrTodayDate(dateStr, nowDate);
    if (!chk.valid || chk.isHoliday || !chk.workingDay) continue;
    const intervals = computeFacultyFreeIntervalsServer(facultyId, dateStr, nowDate, excludeAppointmentId);
    const match = intervals.find((iv) => iv.durationMinutes > durationMinutes + 5);
    if (match) {
      const sugStart = match.startMinutes;
      const sugEnd = sugStart + durationMinutes;
      return {
        date: dateStr,
        day: chk.workingDay,
        startMinutes: sugStart,
        endMinutes: sugEnd,
        label: `${formatMinutes(sugStart)} – ${formatMinutes(sugEnd)}`,
      };
    }
  }
  return undefined;
}

export function insertNotificationDb(input: {
  recipientId: string;
  title: string;
  message: string;
  category: ServerNotification['category'];
  meta?: string;
  relatedAppointmentId?: string;
  relatedMeetingId?: string;
  isEmergency?: boolean;
  dedupKey?: string;
  createdAt?: string;
}): ServerNotification | null {
  const id = `NTF-${Date.now().toString().slice(-6)}-${crypto.randomBytes(3).toString('hex')}`;
  const createdAt = input.createdAt ?? new Date().toISOString();
  try {
    const info = db
      .prepare(
        `INSERT OR IGNORE INTO app_notifications (
          id, recipient_id, title, message, category, read, created_at, meta,
          related_appointment_id, related_meeting_id, is_emergency, dedup_key
        ) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.recipientId,
        input.title,
        input.message,
        input.category,
        createdAt,
        input.meta ?? null,
        input.relatedAppointmentId ?? null,
        input.relatedMeetingId ?? null,
        input.isEmergency ? 1 : 0,
        input.dedupKey ?? null
      );
    if (info.changes === 0) return null;
  } catch {
    return null;
  }

  return {
    id,
    recipientId: input.recipientId,
    title: input.title,
    message: input.message,
    category: input.category,
    read: false,
    createdAt,
    meta: input.meta,
    relatedAppointmentId: input.relatedAppointmentId,
    relatedMeetingId: input.relatedMeetingId,
    isEmergency: input.isEmergency,
  };
}

export function clearRemindersForAppointment(appointmentId: string, recipientId?: string): void {
  if (recipientId) {
    db.prepare(
      `DELETE FROM app_notifications
       WHERE category = 'REMINDER' AND related_appointment_id = ? AND recipient_id = ?`
    ).run(appointmentId, recipientId);
  } else {
    db.prepare(
      `DELETE FROM app_notifications
       WHERE category = 'REMINDER' AND related_appointment_id = ?`
    ).run(appointmentId);
  }
}

export function clearRemindersForMeeting(meetingId: string, recipientId?: string): void {
  if (recipientId) {
    db.prepare(
      `DELETE FROM app_notifications
       WHERE category = 'REMINDER' AND related_meeting_id = ? AND recipient_id = ?`
    ).run(meetingId, recipientId);
  } else {
    db.prepare(
      `DELETE FROM app_notifications
       WHERE category = 'REMINDER' AND related_meeting_id = ?`
    ).run(meetingId);
  }
}

/**
 * Automatically evaluates scheduled Student, HOD, and Principal meetings for today (IST)
 * and persists a 10-minute-prior reminder notification into SQLite for each involved user.
 * Uses deterministic dedup_key per (recipient_id, meeting/appointment, date, time) to prevent duplicates.
 */
export function processDueMeetingReminders(
  nowDate: Date = new Date(),
  options?: { immediateMeetingId?: string }
): {
  triggeredCount: number;
  notifications: ServerNotification[];
} {
  const todayStr = getTodayDateString(nowDate);
  const nowMins = getCurrentMinutesIst(nowDate);
  const createdAt = nowDate.toISOString();
  const inserted: ServerNotification[] = [];

  // 1. Student Appointments (Student + concerned Faculty only)
  const apptRows = db
    .prepare(
      `SELECT * FROM student_appointments
       WHERE appointment_date = ? AND status IN ('ACCEPTED', 'PENDING')`
    )
    .all(todayStr) as unknown as StudentAppointmentRow[];

  for (const row of apptRows) {
    const parsed = parseTimeRangeToMinutes(row.time_range);
    const slotDef = TIME_SLOTS.find((s) => s.id === row.slot_id);
    const startMins = row.start_minutes ?? parsed?.startMinutes ?? slotDef?.startMinutes;
    const endMins = row.end_minutes ?? parsed?.endMinutes ?? slotDef?.endMinutes;
    if (startMins === undefined || endMins === undefined) continue;

    // Trigger at exactly 10 minutes before start (and catch up if user/tick hits between T-10 and T)
    const reminderStart = startMins - 10;
    if (nowMins < reminderStart || nowMins >= startMins) continue;

    const facultyUser = getUserById(row.faculty_id);
    const location = facultyUser?.cabin || 'Faculty Office';
    const startTimeLabel = formatMinutes(startMins);
    const minsRemaining = Math.max(1, startMins - nowMins);
    const timingPhrase = minsRemaining === 10 ? 'in 10 minutes' : `at ${startTimeLabel}`;

    const studentNotif = insertNotificationDb({
      recipientId: row.student_id,
      title: 'Meeting Reminder (10 Mins Prior)',
      message: `Upcoming meeting with ${row.faculty_name} (${row.faculty_department}) starts ${timingPhrase} (${startTimeLabel}) on ${row.day}, ${row.appointment_date} (${row.time_range}) at ${location}. Student: ${row.student_name}.`,
      category: 'REMINDER',
      meta: `${row.day}, ${row.appointment_date} · ${row.time_range} · ${location}`,
      relatedAppointmentId: row.id,
      dedupKey: `rem-10m-apt-${row.id}-${row.appointment_date}-${startMins}-${endMins}-${row.student_id}`,
      createdAt,
    });
    if (studentNotif) inserted.push(studentNotif);

    const facultyNotif = insertNotificationDb({
      recipientId: row.faculty_id,
      title: 'Student Meeting Reminder (10 Mins Prior)',
      message: `Upcoming student meeting: ${row.student_name} (${row.student_auid}) with ${row.faculty_name} starts ${timingPhrase} (${startTimeLabel}) on ${row.day}, ${row.appointment_date} (${row.time_range}) at ${location}. Purpose: ${row.reason}`,
      category: 'REMINDER',
      meta: `${row.day}, ${row.appointment_date} · ${row.time_range} · ${location}`,
      relatedAppointmentId: row.id,
      dedupKey: `rem-10m-apt-${row.id}-${row.appointment_date}-${startMins}-${endMins}-${row.faculty_id}`,
      createdAt,
    });
    if (facultyNotif) inserted.push(facultyNotif);
  }

  // 2. HOD, Principal, and Faculty Group Meetings (Organizer + non-rejected Participants only)
  const meetingRows = db
    .prepare(
      `SELECT * FROM group_meetings
       WHERE meeting_date = ? AND status = 'SCHEDULED'`
    )
    .all(todayStr) as Array<{
    id: string;
    title: string;
    purpose: string;
    organizer_id: string;
    organizer_name: string;
    organizer_role: 'FACULTY' | 'HOD' | 'PRINCIPAL';
    participant_ids_json: string;
    participant_responses_json: string | null;
    day: DayOfWeek;
    meeting_date: string;
    start_slot_id: string;
    end_slot_id: string;
    start_minutes: number | null;
    end_minutes: number | null;
    time_range: string;
    venue: string;
    is_emergency: number;
    emergency_reason: string | null;
    meeting_type: 'PRINCIPAL' | 'FACULTY' | 'STUDENT' | 'EMERGENCY' | null;
  }>;

  for (const row of meetingRows) {
    const parsed = parseTimeRangeToMinutes(row.time_range);
    const startSlotDef = TIME_SLOTS.find((s) => s.id === row.start_slot_id);
    const endSlotDef = TIME_SLOTS.find((s) => s.id === row.end_slot_id);
    const startMins = row.start_minutes ?? parsed?.startMinutes ?? startSlotDef?.startMinutes;
    const endMins = row.end_minutes ?? parsed?.endMinutes ?? endSlotDef?.endMinutes;
    if (startMins === undefined || endMins === undefined) continue;

    const diffMins = startMins - nowMins;
    const isImmediateTarget = options?.immediateMeetingId === row.id;
    if (diffMins < 0 || diffMins > 10) continue;
    if (diffMins === 0 && !isImmediateTarget) continue;

    let participantIds: string[] = [];
    try {
      participantIds = JSON.parse(row.participant_ids_json) as string[];
    } catch {
      participantIds = [];
    }

    let responses: Record<string, ServerParticipantResponse> = {};
    if (row.participant_responses_json) {
      try {
        responses = JSON.parse(row.participant_responses_json) as Record<
          string,
          ServerParticipantResponse
        >;
      } catch {
        responses = {};
      }
    }

    const recipients = new Set<string>([row.organizer_id]);
    for (const pId of participantIds) {
      if (responses[pId]?.status !== 'REJECTED') {
        recipients.add(pId);
      }
    }
    if (row.organizer_role === 'HOD' && row.meeting_type !== 'PRINCIPAL') {
      for (const rId of Array.from(recipients)) {
        const u = getUserById(rId);
        if (u && hasRole(u, 'PRINCIPAL') && rId !== row.organizer_id) {
          recipients.delete(rId);
        }
      }
    }

    const isEmergency = row.is_emergency === 1 || row.meeting_type === 'EMERGENCY';
    const isPrincipalMeeting = row.organizer_role === 'PRINCIPAL' || row.meeting_type === 'PRINCIPAL';
    const isHodMeeting = row.organizer_role === 'HOD';
    const startTimeLabel = formatMinutes(startMins);
    const timingPhrase =
      diffMins === 0
        ? 'immediately'
        : diffMins === 10
          ? 'in 10 minutes'
          : `in ${diffMins} minute${diffMins === 1 ? '' : 's'}`;
    const reminderSuffix =
      diffMins === 0
        ? '(Starting Now)'
        : diffMins < 10
          ? `(Starting in ${diffMins}m)`
          : '(10 Mins Prior)';
    const detailsText =
      row.purpose && row.purpose.trim() && row.purpose.trim() !== row.title.trim()
        ? `${row.title} — ${row.purpose}`
        : row.title;

    let notifTitle = `Meeting Reminder ${reminderSuffix}`;
    let notifMessage = `"${detailsText}" organized by ${row.organizer_name} starts ${timingPhrase} (${startTimeLabel}) on ${row.day}, ${row.meeting_date} (${row.time_range}) at ${row.venue}.`;

    if (isPrincipalMeeting) {
      notifTitle = `${isEmergency ? 'EMERGENCY: ' : ''}Principal Meeting Reminder ${reminderSuffix}`;
      notifMessage = `${row.organizer_name} (Principal) scheduled "${detailsText}" starting ${timingPhrase} (${startTimeLabel}) on ${row.day}, ${row.meeting_date} (${row.time_range}) at ${row.venue}.`;
    } else if (isHodMeeting) {
      notifTitle = `${isEmergency ? 'EMERGENCY: ' : ''}HOD Meeting Reminder ${reminderSuffix}`;
      notifMessage = `${row.organizer_name} (HOD) scheduled "${detailsText}" starting ${timingPhrase} (${startTimeLabel}) on ${row.day}, ${row.meeting_date} (${row.time_range}) at ${row.venue}.`;
    } else if (isEmergency) {
      notifTitle = `EMERGENCY: Meeting Reminder ${reminderSuffix}`;
    }

    for (const recipientId of recipients) {
      const n = insertNotificationDb({
        recipientId,
        title: notifTitle,
        message: notifMessage,
        category: 'REMINDER',
        meta: `${row.day}, ${row.meeting_date} · ${row.time_range} · ${row.venue}`,
        relatedMeetingId: row.id,
        isEmergency,
        dedupKey: `rem-10m-mtg-${row.id}-${row.meeting_date}-${startMins}-${endMins}-${recipientId}`,
        createdAt,
      });
      if (n) inserted.push(n);
    }
  }

  return { triggeredCount: inserted.length, notifications: inserted };
}

export function listNotificationsDb(
  actor: AuthUserSummary,
  options?: { skipScheduler?: boolean }
): ServerNotification[] {
  if (!options?.skipScheduler) {
    try {
      processDueMeetingReminders();
    } catch {
      // Never block notification reads if scheduler tick encounters a transient error
    }
  }
  const rows = db
    .prepare(`SELECT * FROM app_notifications WHERE recipient_id = ? ORDER BY created_at DESC LIMIT 200`)
    .all(actor.id) as Array<{
    id: string;
    recipient_id: string;
    title: string;
    message: string;
    category: ServerNotification['category'];
    read: number;
    created_at: string;
    meta: string | null;
    related_appointment_id: string | null;
    related_meeting_id: string | null;
    is_emergency: number;
  }>;

  const isPrincipalActor = hasRole(actor, 'PRINCIPAL');
  const filteredRows = isPrincipalActor
    ? rows.filter((r) => {
        if (!r.related_meeting_id) return true;
        const mtg = db
          .prepare(`SELECT organizer_id, participant_ids_json FROM group_meetings WHERE id = ?`)
          .get(r.related_meeting_id) as
          | { organizer_id: string; participant_ids_json: string }
          | undefined;
        if (!mtg) return true;
        if (mtg.organizer_id === actor.id) return true;
        try {
          const pIds = JSON.parse(mtg.participant_ids_json) as string[];
          return pIds.includes(actor.id);
        } catch {
          return false;
        }
      })
    : rows;

  return filteredRows.map((r) => ({
    id: r.id,
    recipientId: r.recipient_id,
    title: r.title,
    message: r.message,
    category: r.category,
    read: r.read === 1,
    createdAt: r.created_at,
    meta: r.meta ?? undefined,
    relatedAppointmentId: r.related_appointment_id ?? undefined,
    relatedMeetingId: r.related_meeting_id ?? undefined,
    isEmergency: r.is_emergency === 1,
  }));
}

export function markNotificationReadDb(actor: AuthUserSummary, target: string): { ok: true } {
  if (target === 'ALL') {
    db.prepare(`UPDATE app_notifications SET read = 1 WHERE recipient_id = ?`).run(actor.id);
  } else {
    db.prepare(`UPDATE app_notifications SET read = 1 WHERE id = ? AND recipient_id = ?`).run(target, actor.id);
  }
  return { ok: true };
}

export function listTimetableChangeHistoryDb(): ServerTimetableChangeRecord[] {
  const rows = db
    .prepare(`SELECT * FROM timetable_change_history ORDER BY timestamp DESC LIMIT 150`)
    .all() as Array<{
    id: string;
    owner_id: string;
    owner_name: string;
    owner_role: 'FACULTY' | 'HOD' | 'PRINCIPAL';
    department: string;
    day: DayOfWeek;
    slot_id: string;
    slot_label: string;
    action: string;
    previous_state: string;
    new_state: string;
    affected_appointments_count: number;
    timestamp: string;
    reason: string | null;
    is_emergency: number;
  }>;

  return rows.map((r) => ({
    id: r.id,
    ownerId: r.owner_id,
    ownerName: r.owner_name,
    ownerRole: r.owner_role,
    department: r.department,
    day: r.day,
    slotId: r.slot_id,
    slotLabel: r.slot_label,
    action: r.action,
    previousState: r.previous_state,
    newState: r.new_state,
    affectedAppointmentsCount: r.affected_appointments_count,
    timestamp: r.timestamp,
    reason: r.reason ?? undefined,
    isEmergency: r.is_emergency === 1,
  }));
}

function recordHistoryDb(entry: Omit<ServerTimetableChangeRecord, 'id'> & { id?: string }): void {
  const id = entry.id ?? `CHG-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex')}`;
  db.prepare(
    `INSERT OR IGNORE INTO timetable_change_history (
      id, owner_id, owner_name, owner_role, department, day, slot_id, slot_label,
      action, previous_state, new_state, affected_appointments_count, timestamp, reason, is_emergency
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    entry.ownerId,
    entry.ownerName,
    entry.ownerRole,
    entry.department,
    entry.day,
    entry.slotId,
    entry.slotLabel,
    entry.action,
    entry.previousState,
    entry.newState,
    entry.affectedAppointmentsCount,
    entry.timestamp,
    entry.reason ?? null,
    entry.isEmergency ? 1 : 0
  );
}

export function listGroupMeetingsDb(actor: AuthUserSummary): ServerGroupMeeting[] {
  const rows = db
    .prepare(`SELECT * FROM group_meetings ORDER BY created_at DESC`)
    .all() as Array<{
    id: string;
    title: string;
    purpose: string;
    description: string | null;
    organizer_id: string;
    organizer_name: string;
    organizer_role: 'FACULTY' | 'HOD' | 'PRINCIPAL';
    participant_ids_json: string;
    participant_responses_json: string | null;
    day: DayOfWeek;
    meeting_date: string;
    start_slot_id: string;
    end_slot_id: string;
    slot_ids_json: string;
    start_minutes: number | null;
    end_minutes: number | null;
    time_range: string;
    venue: string;
    created_at: string;
    reminder_minutes: number;
    is_emergency: number;
    emergency_reason: string | null;
    meeting_type: 'PRINCIPAL' | 'FACULTY' | 'STUDENT' | 'EMERGENCY' | null;
    status: 'SCHEDULED' | 'CANCELLED';
    cancelled_at: string | null;
    cancelled_by: string | null;
    cancellation_reason: string | null;
    rescheduled_at: string | null;
  }>;

  const mapped: ServerGroupMeeting[] = rows.map((r) => {
    let participantResponses: Record<string, ServerParticipantResponse> | undefined;
    if (r.participant_responses_json) {
      try {
        participantResponses = JSON.parse(r.participant_responses_json) as Record<
          string,
          ServerParticipantResponse
        >;
      } catch {
        participantResponses = undefined;
      }
    }
    return {
      id: r.id,
      title: r.title,
      purpose: r.purpose,
      description: r.description ?? undefined,
      organizerId: r.organizer_id,
      organizerName: r.organizer_name,
      organizerRole: r.organizer_role,
      participantIds: JSON.parse(r.participant_ids_json) as string[],
      participantResponses,
      day: r.day,
      date: r.meeting_date,
      startSlotId: r.start_slot_id,
      endSlotId: r.end_slot_id,
      slotIds: JSON.parse(r.slot_ids_json) as string[],
      startMinutes: r.start_minutes ?? undefined,
      endMinutes: r.end_minutes ?? undefined,
      timeRange: r.time_range,
      venue: r.venue,
      createdAt: r.created_at,
      reminderMinutes: 10 as 5 | 10,
      isEmergency: r.is_emergency === 1,
      emergencyReason: r.emergency_reason ?? undefined,
      meetingType: r.meeting_type ?? undefined,
      status: r.status,
      cancelledAt: r.cancelled_at ?? undefined,
      cancelledBy: r.cancelled_by ?? undefined,
      cancellationReason: r.cancellation_reason ?? undefined,
      rescheduledAt: r.rescheduled_at ?? undefined,
    };
  });

  if (!hasAnyRole(actor, ['FACULTY', 'HOD', 'PRINCIPAL'])) {
    return mapped.filter((m) => m.participantIds.includes(actor.id));
  }
  return mapped;
}

function resolveMeetingInterval(
  input: {
    startSlotId?: string;
    endSlotId?: string;
    startTime?: string;
    endTime?: string;
    startMinutes?: number;
    endMinutes?: number;
  },
  allowCustomOutsideSlots: boolean
):
  | {
      ok: true;
      startMinutes: number;
      endMinutes: number;
      startSlotId: string;
      endSlotId: string;
      slotIds: string[];
      slots: ReturnType<typeof getSlotRange>;
      timeRange: string;
    }
  | { ok: false; message: string } {
  let startMinutes: number | null = null;
  let endMinutes: number | null = null;

  if (typeof input.startMinutes === 'number' && typeof input.endMinutes === 'number') {
    startMinutes = Math.round(input.startMinutes);
    endMinutes = Math.round(input.endMinutes);
  } else if (typeof input.startTime === 'string' && typeof input.endTime === 'string') {
    startMinutes = parseTimeToMinutes(input.startTime);
    endMinutes = parseTimeToMinutes(input.endTime);
  } else if (input.startSlotId && input.endSlotId) {
    const rangeSlots = getSlotRange(input.startSlotId, input.endSlotId, {
      includeAvailabilityOnly: true,
    }).filter((s) => !s.isBreak);
    if (rangeSlots.length > 0) {
      startMinutes = rangeSlots[0].startMinutes;
      endMinutes = rangeSlots[rangeSlots.length - 1].endMinutes;
    }
  }

  if (
    startMinutes === null ||
    endMinutes === null ||
    !Number.isFinite(startMinutes) ||
    !Number.isFinite(endMinutes) ||
    startMinutes < 0 ||
    startMinutes >= 24 * 60 ||
    endMinutes <= startMinutes ||
    endMinutes > 24 * 60
  ) {
    return {
      ok: false,
      message: 'Please select a valid start and end time (end time must be after start time).',
    };
  }

  const touchingSlots = getSlotsTouchingInterval(startMinutes, endMinutes);
  if (!allowCustomOutsideSlots && touchingSlots.length === 0) {
    return {
      ok: false,
      message: 'Please choose a valid time slot range (end time >= start time).',
    };
  }

  return {
    ok: true,
    startMinutes,
    endMinutes,
    startSlotId: touchingSlots[0]?.id ?? input.startSlotId ?? 'CUSTOM',
    endSlotId: touchingSlots[touchingSlots.length - 1]?.id ?? input.endSlotId ?? 'CUSTOM',
    slotIds: touchingSlots.map((s) => s.id),
    slots: touchingSlots,
    timeRange: `${formatMinutes(startMinutes)} – ${formatMinutes(endMinutes)}`,
  };
}

export function createGroupMeetingDb(
  actor: AuthUserSummary,
  input: {
    title: string;
    purpose?: string;
    description?: string;
    participantIds: string[];
    date: string;
    startSlotId?: string;
    endSlotId?: string;
    startTime?: string;
    endTime?: string;
    startMinutes?: number;
    endMinutes?: number;
    venue: string;
    reminderMinutes?: 5 | 10;
    isEmergency?: boolean;
    emergencyReason?: string;
    meetingType?: 'PRINCIPAL' | 'FACULTY' | 'STUDENT' | 'EMERGENCY';
  },
  nowDate: Date = new Date()
):
  | {
      ok: true;
      status: number;
      meeting: ServerGroupMeeting;
      affectedAppointmentIds: string[];
      immediateRemindersTriggered: number;
      message: string;
    }
  | { ok: false; status: number; message: string } {
  const isEmergency = Boolean(input.isEmergency || input.meetingType === 'EMERGENCY');
  if (isEmergency) {
    if (!hasAnyRole(actor, ['HOD', 'PRINCIPAL'])) {
      return {
        ok: false,
        status: 403,
        message: 'Only the Principal or HOD can schedule Emergency Meetings.',
      };
    }
  } else if (!hasAnyRole(actor, ['FACULTY', 'HOD', 'PRINCIPAL'])) {
    return { ok: false, status: 403, message: 'Only Faculty, HOD, or Principal can schedule meetings.' };
  }

  const resolvedInterval = resolveMeetingInterval(input, isEmergency);
  if (!resolvedInterval.ok) {
    return { ok: false, status: 400, message: resolvedInterval.message };
  }
  const { startMinutes, endMinutes, startSlotId, endSlotId, slotIds, slots, timeRange } =
    resolvedInterval;

  if (isEmergency) {
    const emgValidation = validateEmergencyMeetingDateTime(
      input.date,
      startMinutes,
      endMinutes,
      nowDate
    );
    if (!emgValidation.allowed) {
      return { ok: false, status: 400, message: emgValidation.message };
    }
  } else {
    const dateCheck = validateFutureOrTodayDate(input.date, nowDate);
    if (!dateCheck.valid) {
      return { ok: false, status: 400, message: dateCheck.error ?? PAST_DATE_ERROR };
    }
    if (dateCheck.isHoliday || !dateCheck.workingDay) {
      return {
        ok: false,
        status: 400,
        message: `${HOLIDAY_CLASSES_MSG}. Regular faculty meetings cannot be scheduled on Saturdays or Sundays.`,
      };
    }
  }

  const day = getDayOfWeekFromDate(input.date);
  const cleanTitle = input.title.trim();
  const cleanReason = (input.emergencyReason ?? input.description ?? input.purpose ?? '').trim();
  const cleanPurpose = (input.purpose || cleanReason || cleanTitle).trim();
  const cleanDescription = input.description?.trim() || (isEmergency ? cleanReason : undefined);
  const cleanVenue = input.venue.trim() || 'Seminar Hall';
  if (!cleanTitle) {
    return { ok: false, status: 400, message: 'Meeting title is required.' };
  }
  if (isEmergency && !cleanReason) {
    return {
      ok: false,
      status: 400,
      message: 'Meeting description or emergency reason is required.',
    };
  }
  if (isEmergency && !input.venue.trim()) {
    return { ok: false, status: 400, message: 'Meeting location / venue is required.' };
  }

  const actorRole = actor.role as 'FACULTY' | 'HOD' | 'PRINCIPAL';
  const excludePrincipalParticipants =
    actorRole === 'HOD' && input.meetingType !== 'PRINCIPAL';

  const uniqueParticipants = Array.from(new Set(input.participantIds.filter(Boolean))).filter(
    (id) => {
      if (id === actor.id) return false;
      if (excludePrincipalParticipants) {
        const u = getUserById(id);
        if (u && hasRole(u, 'PRINCIPAL')) return false;
      }
      return true;
    }
  );
  if (uniqueParticipants.length === 0) {
    return {
      ok: false,
      status: 400,
      message: excludePrincipalParticipants
        ? 'Select at least one faculty participant for the meeting.'
        : 'Select at least one other participant for the meeting.',
    };
  }

  for (const pId of uniqueParticipants) {
    const pUser = getUserById(pId);
    if (!pUser || !hasAnyRole(pUser, ['FACULTY', 'HOD', 'PRINCIPAL'])) {
      return { ok: false, status: 400, message: 'One or more selected participants are invalid.' };
    }
  }

  const initialResponses: Record<string, ServerParticipantResponse> = {};
  for (const pId of uniqueParticipants) {
    initialResponses[pId] = { status: 'PENDING' };
  }

  const id = `${isEmergency ? 'EMG' : 'MTG'}-${Date.now().toString().slice(-6)}-${crypto
    .randomBytes(2)
    .toString('hex')
    .toUpperCase()}`;
  const createdAt = nowDate.toISOString();
  const meetingType = isEmergency
    ? 'EMERGENCY'
    : (input.meetingType ?? (actorRole === 'PRINCIPAL' ? 'PRINCIPAL' : 'FACULTY'));
  const cellType = isEmergency
    ? 'EMERGENCY_MEETING'
    : actorRole === 'PRINCIPAL'
      ? 'PRINCIPAL_MEETING'
      : actorRole === 'HOD'
        ? 'HOD_MEETING'
        : 'FACULTY_MEETING';

  const allInvolvedIds = [actor.id, ...uniqueParticipants];

  db.exec('BEGIN IMMEDIATE');
  try {
    // Check date-specific conflicts for non-emergency meetings
    if (!isEmergency) {
      const todayStr = getTodayDateString(nowDate);
      const nowMins = getCurrentMinutesIst(nowDate);
      if (input.date === todayStr && nowMins >= endMinutes) {
        db.exec('ROLLBACK');
        return {
          ok: false,
          status: 400,
          message: 'Selected time slot has already ended for today.',
        };
      }

      const ttRows = db
        .prepare(
          `SELECT owner_id, owner_name, timetable_json FROM owner_timetables
           WHERE owner_id IN (${allInvolvedIds.map(() => '?').join(',')})`
        )
        .all(...allInvolvedIds) as Array<{ owner_id: string; owner_name: string; timetable_json: string }>;

      for (const row of ttRows) {
        const baseTt = sanitizeWeeklyTimetable(JSON.parse(row.timetable_json));
        for (const sl of slots) {
          const cell = getEffectiveTimetableCellServer(row.owner_id, input.date, day, sl.id, baseTt);
          if (cell && cell.type !== 'FREE' && cell.type !== 'CANCELLED') {
            db.exec('ROLLBACK');
            return {
              ok: false,
              status: 409,
              message: `${row.owner_name} is occupied during ${sl.shortLabel} (${cell.title}).`,
            };
          }
        }
      }
    }

    const duplicateMeeting = db
      .prepare(
        `SELECT id FROM group_meetings
         WHERE status = 'SCHEDULED'
           AND organizer_id = ?
           AND meeting_date = ?
           AND start_minutes = ?
           AND end_minutes = ?
           AND is_emergency = ?
           AND lower(trim(title)) = lower(?)
         LIMIT 1`
      )
      .get(
        actor.id,
        input.date,
        startMinutes,
        endMinutes,
        isEmergency ? 1 : 0,
        cleanTitle
      ) as { id: string } | undefined;

    if (duplicateMeeting) {
      db.exec('ROLLBACK');
      return {
        ok: false,
        status: 409,
        message: 'An identical meeting is already scheduled for this date and time.',
      };
    }

    db.prepare(
      `INSERT INTO group_meetings (
        id, title, purpose, description, organizer_id, organizer_name, organizer_role,
        participant_ids_json, participant_responses_json, day, meeting_date, start_slot_id, end_slot_id, slot_ids_json,
        start_minutes, end_minutes, time_range, venue, created_at, reminder_minutes,
        is_emergency, emergency_reason, meeting_type, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SCHEDULED')`
    ).run(
      id,
      cleanTitle,
      cleanPurpose,
      cleanDescription ?? null,
      actor.id,
      actor.name,
      actorRole,
      JSON.stringify(uniqueParticipants),
      JSON.stringify(initialResponses),
      day,
      input.date,
      startSlotId,
      endSlotId,
      JSON.stringify(slotIds),
      startMinutes,
      endMinutes,
      timeRange,
      cleanVenue,
      createdAt,
      10,
      isEmergency ? 1 : 0,
      isEmergency ? cleanReason : input.emergencyReason?.trim() ?? null,
      meetingType
    );

    // Block ONLY the exact calendar date overlapping slots in date_timetable_overrides
    for (const ownerId of allInvolvedIds) {
      for (const sl of slots) {
        setDateOverrideCell(ownerId, input.date, sl.id, {
          slotId: sl.id,
          type: cellType,
          title: isEmergency ? `EMERGENCY: ${cleanTitle}` : cleanTitle,
          subtitle: `Called by ${actor.name} · ${cleanVenue}`,
          room: cleanVenue,
          meetingId: id,
          isEmergency,
        });
      }
    }

    // Handle affected student appointments if Emergency Meeting
    const affectedAppointmentIds: string[] = [];
    if (isEmergency) {
      const activeAppts = db
        .prepare(
          `SELECT * FROM student_appointments
           WHERE appointment_date = ?
             AND status IN ('PENDING', 'ACCEPTED')`
        )
        .all(input.date) as unknown as StudentAppointmentRow[];

      for (const a of activeAppts) {
        if (!allInvolvedIds.includes(a.faculty_id)) continue;
        const parsed = parseTimeRangeToMinutes(a.time_range);
        const sDef = TIME_SLOTS.find((s) => s.id === a.slot_id);
        const aStart = a.start_minutes ?? parsed?.startMinutes ?? sDef?.startMinutes ?? 0;
        const aEnd = a.end_minutes ?? parsed?.endMinutes ?? sDef?.endMinutes ?? 0;
        if (aStart < endMinutes && startMinutes < aEnd) {
          affectedAppointmentIds.push(a.id);
          db.prepare(
            `UPDATE student_appointments
             SET status = 'RESCHEDULED_EMERGENCY',
                 affected_emergency_id = ?,
                 affected_emergency_title = ?,
                 affected_emergency_reason = ?,
                 rescheduled_at = ?
             WHERE id = ?`
          ).run(
            id,
            cleanTitle,
            cleanReason || cleanPurpose,
            createdAt,
            a.id
          );

          clearRemindersForAppointment(a.id);

          insertNotificationDb({
            recipientId: a.student_id,
            title: `Appointment Rescheduled — Emergency Meeting`,
            message: `Your appointment with ${a.faculty_name} on ${a.day}, ${a.appointment_date} (${a.time_range}) must be rescheduled due to "${cleanTitle}". Please select another available slot.`,
            category: 'EMERGENCY',
            meta: `${a.appointment_date} · ${a.time_range}`,
            relatedAppointmentId: a.id,
            relatedMeetingId: id,
            isEmergency: true,
            dedupKey: `emg-appt-${id}-${a.id}`,
            createdAt,
          });
        }
      }
    }

    // Notify participants
    for (const pId of uniqueParticipants) {
      insertNotificationDb({
        recipientId: pId,
        title: isEmergency ? `EMERGENCY MEETING: ${cleanTitle}` : `New Meeting Scheduled: ${cleanTitle}`,
        message: `${actor.name} (${actorRole}) scheduled "${cleanTitle}" on ${day}, ${input.date} (${timeRange}) at ${cleanVenue}.${
          cleanReason ? ` Details: ${cleanReason}` : ''
        }`,
        category: isEmergency ? 'EMERGENCY' : 'MEETING',
        meta: `${day}, ${input.date} · ${timeRange} · ${cleanVenue}`,
        relatedMeetingId: id,
        isEmergency,
        dedupKey: `mtg-create-${id}-${pId}`,
        createdAt,
      });
    }

    if (isEmergency) {
      insertNotificationDb({
        recipientId: actor.id,
        title: `EMERGENCY: "${cleanTitle}" Confirmed`,
        message: `Emergency meeting scheduled on ${day}, ${input.date} (${timeRange}) at ${cleanVenue} with ${uniqueParticipants.length} participant(s). Details: ${cleanReason}`,
        category: 'EMERGENCY',
        meta: `${day}, ${input.date} · ${timeRange} · ${cleanVenue}`,
        relatedMeetingId: id,
        isEmergency: true,
        dedupKey: `mtg-create-org-${id}-${actor.id}`,
        createdAt,
      });
    }

    recordHistoryDb({
      ownerId: actor.id,
      ownerName: actor.name,
      ownerRole: actorRole,
      department: actor.department ?? 'Administration',
      day,
      slotId: slotIds.length > 0 ? slotIds.join(', ') : 'CUSTOM',
      slotLabel: timeRange,
      action: isEmergency ? 'Emergency Meeting Scheduled' : 'Meeting Scheduled',
      previousState: 'Available Slots',
      newState: `${cleanTitle} (${cleanVenue})`,
      affectedAppointmentsCount: affectedAppointmentIds.length,
      timestamp: createdAt,
      reason: cleanReason || cleanPurpose,
      isEmergency,
    });

    db.exec('COMMIT');

    const reminderRes = processDueMeetingReminders(nowDate, { immediateMeetingId: id });

    const meeting: ServerGroupMeeting = {
      id,
      title: cleanTitle,
      purpose: cleanPurpose,
      description: cleanDescription,
      organizerId: actor.id,
      organizerName: actor.name,
      organizerRole: actorRole,
      participantIds: uniqueParticipants,
      participantResponses: initialResponses,
      day,
      date: input.date,
      startSlotId,
      endSlotId,
      slotIds,
      startMinutes,
      endMinutes,
      timeRange,
      venue: cleanVenue,
      createdAt,
      reminderMinutes: 10 as 5 | 10,
      isEmergency,
      emergencyReason: isEmergency ? cleanReason : input.emergencyReason?.trim() ?? undefined,
      meetingType,
      status: 'SCHEDULED',
    };

    return {
      ok: true,
      status: 201,
      meeting,
      affectedAppointmentIds,
      immediateRemindersTriggered: reminderRes.triggeredCount,
      message: `${isEmergency ? 'Emergency meeting' : 'Meeting'} "${cleanTitle}" scheduled for ${day}, ${input.date} (${timeRange}).`,
    };
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore
    }
    throw err;
  }
}

export function respondGroupMeetingDb(
  actor: AuthUserSummary,
  meetingId: string,
  decision: 'ACCEPTED' | 'REJECTED',
  reason?: string
):
  | { ok: true; status: number; meeting: ServerGroupMeeting; message: string }
  | { ok: false; status: number; message: string } {
  const row = db
    .prepare(`SELECT * FROM group_meetings WHERE id = ?`)
    .get(meetingId) as
    | {
        id: string;
        title: string;
        purpose: string;
        description: string | null;
        organizer_id: string;
        organizer_name: string;
        organizer_role: 'FACULTY' | 'HOD' | 'PRINCIPAL';
        participant_ids_json: string;
        participant_responses_json: string | null;
        day: DayOfWeek;
        meeting_date: string;
        start_slot_id: string;
        end_slot_id: string;
        slot_ids_json: string;
        start_minutes: number | null;
        end_minutes: number | null;
        time_range: string;
        venue: string;
        created_at: string;
        reminder_minutes: number;
        is_emergency: number;
        emergency_reason: string | null;
        meeting_type: 'PRINCIPAL' | 'FACULTY' | 'STUDENT' | 'EMERGENCY' | null;
        status: 'SCHEDULED' | 'CANCELLED';
      }
    | undefined;

  if (!row) {
    return { ok: false, status: 404, message: 'Meeting not found.' };
  }
  if (row.status === 'CANCELLED') {
    return { ok: false, status: 400, message: 'This meeting has been cancelled.' };
  }

  const participantIds = JSON.parse(row.participant_ids_json) as string[];
  if (!participantIds.includes(actor.id)) {
    return { ok: false, status: 403, message: 'Only invited participants can respond to this meeting.' };
  }

  const isEmergency = row.is_emergency === 1 || row.meeting_type === 'EMERGENCY';
  if (isEmergency && decision === 'REJECTED') {
    return {
      ok: false,
      status: 403,
      message: 'Emergency meetings are mandatory and cannot be rejected.',
    };
  }

  const cleanReason = reason?.trim() || undefined;
  if (decision === 'REJECTED' && !cleanReason) {
    return {
      ok: false,
      status: 400,
      message: 'Please provide a reason for rejecting the meeting.',
    };
  }

  const nowIso = new Date().toISOString();
  let responses: Record<string, ServerParticipantResponse> = {};
  if (row.participant_responses_json) {
    try {
      responses = JSON.parse(row.participant_responses_json) as Record<
        string,
        ServerParticipantResponse
      >;
    } catch {
      responses = {};
    }
  }
  responses[actor.id] = {
    status: decision,
    reason: cleanReason,
    respondedAt: nowIso,
  };

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(`UPDATE group_meetings SET participant_responses_json = ? WHERE id = ?`).run(
      JSON.stringify(responses),
      meetingId
    );

    if (decision === 'REJECTED') {
      // Remove any meeting reminder for the participant who declined and free their timetable slots
      clearRemindersForMeeting(meetingId, actor.id);
      clearDateOverridesForMeeting(meetingId, actor.id);
      const ttRow = db
        .prepare(`SELECT timetable_json FROM owner_timetables WHERE owner_id = ?`)
        .get(actor.id) as { timetable_json: string } | undefined;
      if (ttRow) {
        const tt = sanitizeWeeklyTimetable(JSON.parse(ttRow.timetable_json));
        let changed = false;
        for (const day of DAYS_OF_WEEK) {
          for (const sId of Object.keys(tt[day] ?? {})) {
            const cell = tt[day][sId] as ServerTimetableCell & { meetingId?: string };
            if (cell?.meetingId === meetingId) {
              tt[day][sId] = { slotId: sId, type: 'FREE', title: 'Free Period', subtitle: 'Available' };
              changed = true;
            }
          }
        }
        if (changed) {
          db.prepare(`UPDATE owner_timetables SET timetable_json = ? WHERE owner_id = ?`).run(
            JSON.stringify(tt),
            actor.id
          );
        }
      }
    }

    // Notify organizer
    insertNotificationDb({
      recipientId: row.organizer_id,
      title:
        decision === 'ACCEPTED'
          ? `Meeting Accepted: ${row.title}`
          : `Meeting Rejected: ${row.title}`,
      message:
        decision === 'ACCEPTED'
          ? `${actor.name} accepted "${row.title}" scheduled on ${row.day}, ${row.meeting_date} (${row.time_range}).`
          : `${actor.name} rejected "${row.title}" scheduled on ${row.day}, ${row.meeting_date} (${row.time_range}). Reason: ${cleanReason}`,
      category: 'MEETING',
      meta: `${row.day}, ${row.meeting_date} · ${row.time_range}`,
      relatedMeetingId: meetingId,
      dedupKey: `mtg-resp-${meetingId}-${actor.id}-${nowIso}`,
      createdAt: nowIso,
    });

    db.exec('COMMIT');
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore
    }
    throw err;
  }

  const slotIds = JSON.parse(row.slot_ids_json) as string[];
  const updated: ServerGroupMeeting = {
    id: row.id,
    title: row.title,
    purpose: row.purpose,
    description: row.description ?? undefined,
    organizerId: row.organizer_id,
    organizerName: row.organizer_name,
    organizerRole: row.organizer_role,
    participantIds,
    participantResponses: responses,
    day: row.day,
    date: row.meeting_date,
    startSlotId: row.start_slot_id,
    endSlotId: row.end_slot_id,
    slotIds,
    startMinutes: row.start_minutes ?? undefined,
    endMinutes: row.end_minutes ?? undefined,
    timeRange: row.time_range,
    venue: row.venue,
    createdAt: row.created_at,
    reminderMinutes: 10 as 5 | 10,
    isEmergency,
    emergencyReason: row.emergency_reason ?? undefined,
    meetingType: row.meeting_type ?? undefined,
    status: row.status,
  };

  return {
    ok: true,
    status: 200,
    meeting: updated,
    message:
      decision === 'ACCEPTED'
        ? `You accepted "${row.title}".`
        : `You declined "${row.title}" and the organizer has been notified.`,
  };
}

export function cancelGroupMeetingDb(
  actor: AuthUserSummary,
  meetingId: string,
  cancellationReason?: string
):
  | { ok: true; status: number; meeting: ServerGroupMeeting; message: string }
  | { ok: false; status: number; message: string } {
  const row = db
    .prepare(`SELECT * FROM group_meetings WHERE id = ?`)
    .get(meetingId) as
    | {
        id: string;
        title: string;
        purpose: string;
        description: string | null;
        organizer_id: string;
        organizer_name: string;
        organizer_role: 'FACULTY' | 'HOD' | 'PRINCIPAL';
        participant_ids_json: string;
        participant_responses_json: string | null;
        day: DayOfWeek;
        meeting_date: string;
        start_slot_id: string;
        end_slot_id: string;
        slot_ids_json: string;
        start_minutes: number | null;
        end_minutes: number | null;
        time_range: string;
        venue: string;
        created_at: string;
        reminder_minutes: number;
        is_emergency: number;
        emergency_reason: string | null;
        meeting_type: 'PRINCIPAL' | 'FACULTY' | 'STUDENT' | 'EMERGENCY' | null;
        status: 'SCHEDULED' | 'CANCELLED';
      }
    | undefined;

  if (!row) {
    return { ok: false, status: 404, message: 'Meeting not found.' };
  }
  if (row.status === 'CANCELLED') {
    return { ok: false, status: 400, message: 'This meeting has already been cancelled.' };
  }
  if (row.organizer_id !== actor.id && !hasRole(actor, 'PRINCIPAL')) {
    return {
      ok: false,
      status: 403,
      message: 'Only the meeting organizer or the Principal can cancel this meeting.',
    };
  }

  const cleanReason = cancellationReason?.trim() || '';
  if (!cleanReason) {
    return {
      ok: false,
      status: 400,
      message: 'Cancellation reason is mandatory. Please provide a reason.',
    };
  }

  const cancelledAt = new Date().toISOString();
  const participantIds = JSON.parse(row.participant_ids_json) as string[];
  const participantResponses = row.participant_responses_json
    ? (JSON.parse(row.participant_responses_json) as Record<string, ServerParticipantResponse>)
    : undefined;
  const slotIds = JSON.parse(row.slot_ids_json) as string[];

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(
      `UPDATE group_meetings
       SET status = 'CANCELLED', cancelled_at = ?, cancelled_by = ?, cancellation_reason = ?
       WHERE id = ?`
    ).run(cancelledAt, actor.id, cleanReason, meetingId);

    // Remove pending/previous reminders & restore blocked timetable slots
    clearRemindersForMeeting(meetingId);
    clearDateOverridesForMeeting(meetingId);

    const ttRows = db
      .prepare(`SELECT owner_id, timetable_json FROM owner_timetables`)
      .all() as Array<{ owner_id: string; timetable_json: string }>;
    const updateTtStmt = db.prepare(`UPDATE owner_timetables SET timetable_json = ? WHERE owner_id = ?`);

    for (const t of ttRows) {
      const tt = JSON.parse(t.timetable_json) as ServerWeeklyTimetable;
      let changed = false;
      for (const day of DAYS_OF_WEEK) {
        for (const sId of Object.keys(tt[day] ?? {})) {
          const cell = tt[day][sId] as ServerTimetableCell & { meetingId?: string };
          if (cell?.meetingId === meetingId) {
            tt[day][sId] = {
              slotId: sId,
              type: 'FREE',
              title: 'Free Period',
              subtitle: 'Available',
            };
            changed = true;
          }
        }
      }
      if (changed) {
        updateTtStmt.run(JSON.stringify(tt), t.owner_id);
      }
    }

    const recipients = new Set<string>(participantIds);
    if (row.organizer_id !== actor.id) {
      recipients.add(row.organizer_id);
    }

    for (const rId of recipients) {
      insertNotificationDb({
        recipientId: rId,
        title: `Meeting Cancelled: ${row.title}`,
        message: `"${row.title}" scheduled for ${row.day}, ${row.meeting_date} (${row.time_range}) organized by ${row.organizer_name} has been cancelled by ${actor.name}. Reason: ${cleanReason}`,
        category: 'MEETING',
        meta: `${row.day}, ${row.meeting_date} · ${row.time_range}`,
        relatedMeetingId: meetingId,
        dedupKey: `mtg-cancel-${meetingId}-${rId}`,
        createdAt: cancelledAt,
      });
    }

    recordHistoryDb({
      ownerId: actor.id,
      ownerName: actor.name,
      ownerRole: (actor.role === 'STUDENT' ? 'FACULTY' : actor.role) as 'FACULTY' | 'HOD' | 'PRINCIPAL',
      department: actor.department ?? 'Administration',
      day: row.day,
      slotId: slotIds.join(', '),
      slotLabel: row.time_range,
      action: 'Meeting Cancelled',
      previousState: row.title,
      newState: 'Cancelled · Slots Restored to Free',
      affectedAppointmentsCount: 0,
      timestamp: cancelledAt,
      reason: cleanReason,
    });

    db.exec('COMMIT');

    const updatedMeeting: ServerGroupMeeting = {
      id: row.id,
      title: row.title,
      purpose: row.purpose,
      description: row.description ?? undefined,
      organizerId: row.organizer_id,
      organizerName: row.organizer_name,
      organizerRole: row.organizer_role,
      participantIds,
      participantResponses,
      day: row.day,
      date: row.meeting_date,
      startSlotId: row.start_slot_id,
      endSlotId: row.end_slot_id,
      slotIds,
      startMinutes: row.start_minutes ?? undefined,
      endMinutes: row.end_minutes ?? undefined,
      timeRange: row.time_range,
      venue: row.venue,
      createdAt: row.created_at,
      reminderMinutes: 10 as 5 | 10,
      isEmergency: row.is_emergency === 1,
      emergencyReason: row.emergency_reason ?? undefined,
      meetingType: row.meeting_type ?? undefined,
      status: 'CANCELLED',
      cancelledAt,
      cancelledBy: actor.id,
      cancellationReason: cleanReason,
    };

    return {
      ok: true,
      status: 200,
      meeting: updatedMeeting,
      message: `Meeting "${row.title}" cancelled and blocked timetable slots restored.`,
    };
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore
    }
    throw err;
  }
}

export function rescheduleGroupMeetingDb(
  actor: AuthUserSummary,
  meetingId: string,
  input: {
    date: string;
    startSlotId?: string;
    endSlotId?: string;
    startTime?: string;
    endTime?: string;
    startMinutes?: number;
    endMinutes?: number;
    venue?: string;
    reason?: string;
  },
  nowDate: Date = new Date()
):
  | { ok: true; status: number; meeting: ServerGroupMeeting; message: string }
  | { ok: false; status: number; message: string } {
  const row = db.prepare(`SELECT * FROM group_meetings WHERE id = ?`).get(meetingId) as
    | {
        id: string;
        title: string;
        purpose: string;
        description: string | null;
        organizer_id: string;
        organizer_name: string;
        organizer_role: 'FACULTY' | 'HOD' | 'PRINCIPAL';
        participant_ids_json: string;
        participant_responses_json: string | null;
        day: DayOfWeek;
        meeting_date: string;
        start_slot_id: string;
        end_slot_id: string;
        slot_ids_json: string;
        start_minutes: number | null;
        end_minutes: number | null;
        time_range: string;
        venue: string;
        created_at: string;
        reminder_minutes: number;
        is_emergency: number;
        emergency_reason: string | null;
        meeting_type: 'PRINCIPAL' | 'FACULTY' | 'STUDENT' | 'EMERGENCY' | null;
        status: 'SCHEDULED' | 'CANCELLED';
      }
    | undefined;

  if (!row || row.status === 'CANCELLED') {
    return { ok: false, status: 404, message: 'Active meeting not found or already cancelled.' };
  }
  if (row.organizer_id !== actor.id && !hasRole(actor, 'PRINCIPAL')) {
    return { ok: false, status: 403, message: 'Only the organizer or Principal can reschedule this meeting.' };
  }

  const isEmergency = row.is_emergency === 1 || row.meeting_type === 'EMERGENCY';
  const resolved = resolveMeetingInterval(input, isEmergency);
  if (!resolved.ok) {
    return { ok: false, status: 400, message: resolved.message };
  }
  const {
    startMinutes,
    endMinutes,
    startSlotId: newStartSlotId,
    endSlotId: newEndSlotId,
    slotIds: newSlotIds,
    slots: newSlots,
    timeRange: newTimeRange,
  } = resolved;

  if (isEmergency) {
    const emgValidation = validateEmergencyMeetingDateTime(
      input.date,
      startMinutes,
      endMinutes,
      nowDate
    );
    if (!emgValidation.allowed) {
      return { ok: false, status: 400, message: emgValidation.message };
    }
  } else {
    const dateCheck = validateFutureOrTodayDate(input.date, nowDate);
    if (!dateCheck.valid) {
      return { ok: false, status: 400, message: dateCheck.error ?? PAST_DATE_ERROR };
    }
    if (dateCheck.isHoliday || !dateCheck.workingDay) {
      return { ok: false, status: 400, message: HOLIDAY_CLASSES_MSG };
    }
    const todayStr = getTodayDateString(nowDate);
    const nowMins = getCurrentMinutesIst(nowDate);
    if (input.date === todayStr && nowMins >= endMinutes) {
      return { ok: false, status: 400, message: 'Selected time slot has already ended for today.' };
    }
  }

  const newDay = getDayOfWeekFromDate(input.date);

  const participantIds = JSON.parse(row.participant_ids_json) as string[];
  const participantResponses = row.participant_responses_json
    ? (JSON.parse(row.participant_responses_json) as Record<string, ServerParticipantResponse>)
    : undefined;
  const allInvolved = [row.organizer_id, ...participantIds];
  const newVenue = input.venue?.trim() || row.venue;
  const rescheduledAt = nowDate.toISOString();

  db.exec('BEGIN IMMEDIATE');
  try {
    const duplicateMeeting = db
      .prepare(
        `SELECT id FROM group_meetings
         WHERE id != ?
           AND status = 'SCHEDULED'
           AND organizer_id = ?
           AND meeting_date = ?
           AND start_minutes = ?
           AND end_minutes = ?
           AND is_emergency = ?
           AND lower(trim(title)) = lower(?)
         LIMIT 1`
      )
      .get(
        meetingId,
        row.organizer_id,
        input.date,
        startMinutes,
        endMinutes,
        isEmergency ? 1 : 0,
        row.title.trim()
      ) as { id: string } | undefined;

    if (duplicateMeeting) {
      db.exec('ROLLBACK');
      return {
        ok: false,
        status: 409,
        message: 'An identical meeting is already scheduled for this date and time.',
      };
    }

    // Clear previous reminders, meeting overrides, and legacy base template blocks
    clearRemindersForMeeting(meetingId);
    clearDateOverridesForMeeting(meetingId);

    const ttRows = db
      .prepare(`SELECT owner_id, timetable_json FROM owner_timetables`)
      .all() as Array<{ owner_id: string; timetable_json: string }>;
    const updateTtStmt = db.prepare(`UPDATE owner_timetables SET timetable_json = ? WHERE owner_id = ?`);

    const cellType =
      isEmergency
        ? 'EMERGENCY_MEETING'
        : row.organizer_role === 'PRINCIPAL'
          ? 'PRINCIPAL_MEETING'
          : row.organizer_role === 'HOD'
            ? 'HOD_MEETING'
            : 'FACULTY_MEETING';

    for (const t of ttRows) {
      const tt = sanitizeWeeklyTimetable(JSON.parse(t.timetable_json));
      let changed = false;
      for (const d of DAYS_OF_WEEK) {
        for (const sId of Object.keys(tt[d] ?? {})) {
          const cell = tt[d][sId] as ServerTimetableCell & { meetingId?: string };
          if (cell?.meetingId === meetingId) {
            tt[d][sId] = {
              slotId: sId,
              type: 'FREE',
              title: 'Free Period',
              subtitle: 'Available',
            };
            changed = true;
          }
        }
      }
      if (changed) {
        updateTtStmt.run(JSON.stringify(tt), t.owner_id);
      }
    }

    // Check conflicts for non-emergency rescheduled slots
    if (!isEmergency) {
      for (const ownerId of allInvolved) {
        for (const sl of newSlots) {
          const cell = getEffectiveTimetableCellServer(ownerId, input.date, newDay, sl.id);
          if (cell && cell.type !== 'FREE' && cell.type !== 'CANCELLED') {
            db.exec('ROLLBACK');
            const ownerUser = getUserById(ownerId);
            return {
              ok: false,
              status: 409,
              message: `${ownerUser?.name ?? ownerId} is occupied during ${sl.shortLabel} (${cell.title}).`,
            };
          }
        }
      }
    }

    for (const ownerId of allInvolved) {
      if (ownerId !== row.organizer_id && participantResponses?.[ownerId]?.status === 'REJECTED') {
        continue;
      }
      for (const sl of newSlots) {
        setDateOverrideCell(ownerId, input.date, sl.id, {
          slotId: sl.id,
          type: cellType,
          title: isEmergency ? `EMERGENCY: ${row.title}` : row.title,
          subtitle: `Called by ${row.organizer_name} · ${newVenue}`,
          room: newVenue,
          meetingId,
          isEmergency,
        });
      }
    }

    db.prepare(
      `UPDATE group_meetings
       SET day = ?, meeting_date = ?, start_slot_id = ?, end_slot_id = ?, slot_ids_json = ?,
           start_minutes = ?, end_minutes = ?, time_range = ?, venue = ?, rescheduled_at = ?
       WHERE id = ?`
    ).run(
      newDay,
      input.date,
      newStartSlotId,
      newEndSlotId,
      JSON.stringify(newSlotIds),
      startMinutes,
      endMinutes,
      newTimeRange,
      newVenue,
      rescheduledAt,
      meetingId
    );

    const recipients = new Set<string>(participantIds);
    if (row.organizer_id !== actor.id) recipients.add(row.organizer_id);

    const reasonText = input.reason?.trim() ? ` Reason: ${input.reason.trim()}` : '';
    for (const rId of recipients) {
      insertNotificationDb({
        recipientId: rId,
        title: `${isEmergency ? 'EMERGENCY ' : ''}Meeting Rescheduled: ${row.title}`,
        message: `"${row.title}" organized by ${row.organizer_name} has been rescheduled to ${newDay}, ${input.date} (${newTimeRange}) at ${newVenue}.${reasonText}`,
        category: isEmergency ? 'EMERGENCY' : 'MEETING',
        meta: `${newDay}, ${input.date} · ${newTimeRange}`,
        relatedMeetingId: meetingId,
        isEmergency,
        dedupKey: `mtg-resched-${meetingId}-${rescheduledAt}-${rId}`,
        createdAt: rescheduledAt,
      });
    }

    recordHistoryDb({
      ownerId: actor.id,
      ownerName: actor.name,
      ownerRole: (actor.role === 'STUDENT' ? 'FACULTY' : actor.role) as 'FACULTY' | 'HOD' | 'PRINCIPAL',
      department: actor.department ?? 'Administration',
      day: newDay,
      slotId: newSlotIds.length > 0 ? newSlotIds.join(', ') : 'CUSTOM',
      slotLabel: newTimeRange,
      action: isEmergency ? 'Emergency Meeting Rescheduled' : 'Meeting Rescheduled',
      previousState: `${row.day}, ${row.meeting_date} (${row.time_range})`,
      newState: `${newDay}, ${input.date} (${newTimeRange})`,
      affectedAppointmentsCount: 0,
      timestamp: rescheduledAt,
      reason: input.reason?.trim(),
      isEmergency,
    });

    db.exec('COMMIT');

    processDueMeetingReminders(nowDate, { immediateMeetingId: meetingId });

    const updated: ServerGroupMeeting = {
      id: row.id,
      title: row.title,
      purpose: row.purpose,
      description: row.description ?? undefined,
      organizerId: row.organizer_id,
      organizerName: row.organizer_name,
      organizerRole: row.organizer_role,
      participantIds,
      participantResponses,
      day: newDay,
      date: input.date,
      startSlotId: newStartSlotId,
      endSlotId: newEndSlotId,
      slotIds: newSlotIds,
      startMinutes,
      endMinutes,
      timeRange: newTimeRange,
      venue: newVenue,
      createdAt: row.created_at,
      reminderMinutes: 10 as 5 | 10,
      isEmergency,
      emergencyReason: row.emergency_reason ?? undefined,
      meetingType: row.meeting_type ?? undefined,
      status: 'SCHEDULED',
      rescheduledAt,
    };

    return {
      ok: true,
      status: 200,
      meeting: updated,
      message: `${isEmergency ? 'Emergency meeting' : 'Meeting'} "${row.title}" rescheduled to ${newDay}, ${input.date} (${newTimeRange}).`,
    };
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore
    }
    throw err;
  }
}

export function listStudentAppointmentsDb(actor: AuthUserSummary): {
  appointments: ServerStudentAppointment[];
  reservedSlots: ReservedAppointmentSlot[];
} {
  let rows: StudentAppointmentRow[] = [];
  if (hasRole(actor, 'STUDENT') && !hasAnyRole(actor, ['FACULTY', 'HOD', 'PRINCIPAL'])) {
    rows = db
      .prepare(`SELECT * FROM student_appointments WHERE student_id = ? ORDER BY created_at DESC`)
      .all(actor.id) as unknown as StudentAppointmentRow[];
  } else if (hasAnyRole(actor, ['HOD', 'PRINCIPAL'])) {
    rows = db
      .prepare(`SELECT * FROM student_appointments ORDER BY created_at DESC`)
      .all() as unknown as StudentAppointmentRow[];
  } else {
    rows = db
      .prepare(`SELECT * FROM student_appointments WHERE faculty_id = ? ORDER BY created_at DESC`)
      .all(actor.id) as unknown as StudentAppointmentRow[];
  }

  const slotRows = db
    .prepare(
      `SELECT faculty_id, appointment_date, slot_id, sub_slot_id, slot_ids_json, start_minutes, end_minutes, time_range
       FROM student_appointments
       WHERE status NOT IN ('REJECTED', 'RESCHEDULED_EMERGENCY', 'CANCELLED')`
    )
    .all() as Array<{
    faculty_id: string;
    appointment_date: string;
    slot_id: string;
    sub_slot_id: string;
    slot_ids_json: string | null;
    start_minutes: number | null;
    end_minutes: number | null;
    time_range: string;
  }>;

  return {
    appointments: rows.map(mapAppointmentRow),
    reservedSlots: slotRows.map((s) => {
      const parsed = parseTimeRangeToMinutes(s.time_range);
      const startMinutes = s.start_minutes ?? parsed?.startMinutes;
      const endMinutes = s.end_minutes ?? parsed?.endMinutes;
      let slotIds: string[] | undefined;
      if (s.slot_ids_json) {
        try {
          slotIds = JSON.parse(s.slot_ids_json) as string[];
        } catch {
          slotIds = [s.slot_id];
        }
      }
      return {
        facultyId: s.faculty_id,
        date: s.appointment_date,
        slotId: s.slot_id,
        subSlotId: s.sub_slot_id,
        slotIds,
        startMinutes,
        endMinutes,
        timeRange: s.time_range,
      };
    }),
  };
}

export function createStudentAppointmentDb(
  actor: AuthUserSummary,
  input: {
    facultyId: string;
    date: string;
    slotId?: string;
    subSlotId?: string;
    timeRange?: string;
    startMinutes?: number;
    endMinutes?: number;
    durationMinutes?: number;
    reason: string;
  }
):
  | {
      ok: true;
      status: number;
      appointment: ServerStudentAppointment;
      message: string;
    }
  | {
      ok: false;
      status: number;
      message: string;
      suggestedSlot?: { date: string; day: DayOfWeek; startMinutes: number; endMinutes: number; label: string };
    } {
  if (!hasRole(actor, 'STUDENT')) {
    return { ok: false, status: 403, message: 'Only students can submit faculty appointment requests.' };
  }

  const dateCheck = validateFutureOrTodayDate(input.date);
  if (!dateCheck.valid) {
    return { ok: false, status: 400, message: dateCheck.error ?? PAST_DATE_ERROR };
  }
  if (dateCheck.isHoliday || !dateCheck.workingDay) {
    return {
      ok: false,
      status: 400,
      message: `${HOLIDAY_CLASSES_MSG}. Regular faculty meetings cannot be booked on Saturdays or Sundays.`,
    };
  }

  const cleanReason = input.reason.trim();
  if (!cleanReason) {
    return { ok: false, status: 400, message: 'Please enter the reason for meeting the faculty.' };
  }

  const facultyRow = db
    .prepare(
      `SELECT u.id, u.auid, u.primary_role AS role, u.name, u.department
       FROM users u
       INNER JOIN faculty_profiles fp ON fp.user_id = u.id
       WHERE u.id = ?
         AND EXISTS (
           SELECT 1 FROM user_roles ur WHERE ur.user_id = u.id AND ur.role IN ('FACULTY', 'HOD')
         )`
    )
    .get(input.facultyId) as
    | { id: string; auid: string | null; role: UserRole; name: string; department: string | null }
    | undefined;

  if (!facultyRow) {
    return { ok: false, status: 404, message: 'Selected faculty member not found.' };
  }

  if (
    typeof input.durationMinutes === 'number' &&
    Math.round(input.durationMinutes) > MAX_STUDENT_MEETING_MINUTES
  ) {
    return { ok: false, status: 400, message: MAX_MEETING_DURATION_ERROR };
  }

  // Resolve exact startMinutes & endMinutes
  let reqStart = typeof input.startMinutes === 'number' ? Math.round(input.startMinutes) : undefined;
  let reqEnd = typeof input.endMinutes === 'number' ? Math.round(input.endMinutes) : undefined;

  if ((reqStart === undefined || reqEnd === undefined) && typeof input.durationMinutes === 'number' && reqStart !== undefined) {
    reqEnd = reqStart + Math.round(input.durationMinutes);
  }
  if ((reqStart === undefined || reqEnd === undefined) && input.timeRange) {
    const parsed = parseTimeRangeToMinutes(input.timeRange);
    if (parsed) {
      reqStart = parsed.startMinutes;
      reqEnd = parsed.endMinutes;
    }
  }

  if (reqStart === undefined || reqEnd === undefined || reqEnd <= reqStart) {
    return {
      ok: false,
      status: 400,
      message: 'Please select a valid start time and meeting duration.',
    };
  }

  const durationMinutes = reqEnd - reqStart;
  if (durationMinutes < 1) {
    return { ok: false, status: 400, message: 'Meeting duration must be at least 1 minute.' };
  }
  if (durationMinutes > MAX_STUDENT_MEETING_MINUTES) {
    return { ok: false, status: 400, message: MAX_MEETING_DURATION_ERROR };
  }

  const facultySummary = getUserById(facultyRow.id);
  const wh = getPersonWorkingHours(facultySummary);
  if (reqStart < wh.startMinutes || reqEnd > wh.endMinutes) {
    const sug = findSuggestedFreeSlotServer(facultyRow.id, input.date, durationMinutes);
    return {
      ok: false,
      status: 400,
      message: `Insufficient available time. Requests must fall within working hours (${formatMinutes(wh.startMinutes)} – ${formatMinutes(wh.endMinutes)} IST).`,
      suggestedSlot: sug,
    };
  }

  const touchingSlots = getSlotsTouchingInterval(reqStart, reqEnd);
  if (touchingSlots.length === 0) {
    const sug = findSuggestedFreeSlotServer(facultyRow.id, input.date, durationMinutes);
    return {
      ok: false,
      status: 400,
      message: 'Insufficient available time. Please select another time slot.',
      suggestedSlot: sug,
    };
  }

  const workingDay = dateCheck.workingDay;
  const slotIds = touchingSlots.map((s) => s.id);
  const primarySlotId = input.slotId && slotIds.includes(input.slotId) ? input.slotId : slotIds[0];
  const resolvedSubSlotId = input.subSlotId?.trim() || `FLEX_${reqStart}_${reqEnd}`;
  const resolvedTimeRange = `${formatMinutes(reqStart)} – ${formatMinutes(reqEnd)}`;

  const id = `APT-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex')}`;
  const createdAt = new Date().toISOString();
  const studentAuid = actor.auid ?? actor.id;
  const studentDept = actor.department ?? getDepartmentFromAuid(studentAuid)?.deptCode ?? 'ISE';
  const facultyDept = facultyRow.department ?? 'ISE';

  db.exec('BEGIN IMMEDIATE');
  try {
    // Recompute faculty's uninterrupted free intervals inside the transaction
    const freeIntervals = computeFacultyFreeIntervalsServer(facultyRow.id, input.date);
    const containing = freeIntervals.find(
      (iv) => iv.startMinutes <= reqStart! && reqEnd! <= iv.endMinutes
    );

    // Strict > 5 minute remaining time rule:
    // Available contiguous free window must strictly exceed meeting duration by more than 5 minutes.
    if (!containing || containing.durationMinutes <= durationMinutes + 5 || containing.durationMinutes <= 5) {
      db.exec('ROLLBACK');
      const suggestedSlot = findSuggestedFreeSlotServer(facultyRow.id, input.date, durationMinutes);
      return {
        ok: false,
        status: 409,
        message: 'Insufficient available time. Please select another time slot.',
        suggestedSlot,
      };
    }

    db.prepare(
      `INSERT INTO student_appointments (
        id, student_id, student_name, student_auid, student_department,
        faculty_id, faculty_name, faculty_department,
        day, appointment_date, slot_id, sub_slot_id, slot_ids_json,
        start_minutes, end_minutes, duration_minutes, time_range, reason, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)`
    ).run(
      id,
      actor.id,
      actor.name,
      studentAuid,
      studentDept,
      facultyRow.id,
      facultyRow.name,
      facultyDept,
      workingDay,
      input.date,
      primarySlotId,
      resolvedSubSlotId,
      JSON.stringify(slotIds),
      reqStart,
      reqEnd,
      durationMinutes,
      resolvedTimeRange,
      cleanReason,
      createdAt
    );

    insertNotificationDb({
      recipientId: facultyRow.id,
      title: `New Appointment Request: ${actor.name}`,
      message: `${actor.name} (${studentAuid}) requested a ${durationMinutes}-min meeting on ${workingDay}, ${input.date} (${resolvedTimeRange}) — "${cleanReason}".`,
      category: 'APPOINTMENT',
      meta: `${workingDay}, ${input.date} · ${resolvedTimeRange}`,
      relatedAppointmentId: id,
      dedupKey: `appt-req-${id}-${facultyRow.id}`,
      createdAt,
    });

    db.exec('COMMIT');

    processDueMeetingReminders();

    const appointment: ServerStudentAppointment = {
      id,
      studentId: actor.id,
      studentName: actor.name,
      studentAuid,
      studentDepartment: studentDept,
      facultyId: facultyRow.id,
      facultyName: facultyRow.name,
      facultyDepartment: facultyDept,
      day: workingDay,
      date: input.date,
      slotId: primarySlotId,
      subSlotId: resolvedSubSlotId,
      slotIds,
      startMinutes: reqStart,
      endMinutes: reqEnd,
      durationMinutes,
      timeRange: resolvedTimeRange,
      reason: cleanReason,
      status: 'PENDING',
      createdAt,
    };

    return {
      ok: true,
      status: 201,
      appointment,
      message: `Appointment request sent to ${facultyRow.name} for ${workingDay}, ${input.date} (${resolvedTimeRange}). Status: PENDING.`,
    };
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback failure
    }
    throw err;
  }
}

export function respondStudentAppointmentDb(
  actor: AuthUserSummary,
  appointmentId: string,
  decision: 'ACCEPTED' | 'REJECTED' | 'CANCELLED',
  facultyMessage?: string
): { ok: true; appointment: ServerStudentAppointment } | { ok: false; status: number; message: string } {
  const existing = db
    .prepare(`SELECT * FROM student_appointments WHERE id = ?`)
    .get(appointmentId) as unknown as StudentAppointmentRow | undefined;
  if (!existing) {
    return { ok: false, status: 404, message: 'Appointment not found.' };
  }

  if (decision === 'CANCELLED') {
    if (
      actor.id !== existing.student_id &&
      actor.id !== existing.faculty_id &&
      !hasAnyRole(actor, ['HOD', 'PRINCIPAL'])
    ) {
      return { ok: false, status: 403, message: 'Unauthorized to cancel this appointment.' };
    }
    if (!facultyMessage || !facultyMessage.trim()) {
      return {
        ok: false,
        status: 400,
        message: 'Cancellation reason is mandatory. Please provide a reason.',
      };
    }
  } else {
    if (!hasAnyRole(actor, ['FACULTY', 'HOD', 'PRINCIPAL'])) {
      return { ok: false, status: 403, message: 'Unauthorized to review student appointments.' };
    }
    if (existing.faculty_id !== actor.id && !hasAnyRole(actor, ['HOD', 'PRINCIPAL'])) {
      return { ok: false, status: 403, message: 'Cannot update another faculty member’s appointment.' };
    }
  }

  const nowIso = new Date().toISOString();
  const msg = facultyMessage?.trim() || existing.faculty_message || null;

  db.exec('BEGIN IMMEDIATE');
  try {
    if (decision === 'CANCELLED') {
      db.prepare(
        `UPDATE student_appointments
         SET status = 'CANCELLED', cancelled_at = ?, cancellation_reason = ?
         WHERE id = ?`
      ).run(nowIso, facultyMessage!.trim(), appointmentId);
    } else {
      db.prepare(`UPDATE student_appointments SET status = ?, faculty_message = ? WHERE id = ?`).run(
        decision,
        msg,
        appointmentId
      );
    }

    // Update date-specific overrides & clean up any legacy appointment-linked base cells
    const parsed = parseTimeRangeToMinutes(existing.time_range);
    const sMin = existing.start_minutes ?? parsed?.startMinutes;
    const eMin = existing.end_minutes ?? parsed?.endMinutes;
    const slotIds: string[] = existing.slot_ids_json
      ? (JSON.parse(existing.slot_ids_json) as string[])
      : sMin !== undefined && eMin !== undefined
        ? getSlotsTouchingInterval(sMin, eMin).map((s) => s.id)
        : [existing.slot_id];

    const facultyProfile = getUserById(existing.faculty_id);
    const cabinRoom = facultyProfile?.cabin ?? 'Faculty Office';

    if (decision === 'ACCEPTED') {
      clearDateOverridesForAppointment(existing.id, {
        facultyId: existing.faculty_id,
        date: existing.appointment_date,
        slotIds,
      });
      for (const sId of slotIds) {
        setDateOverrideCell(existing.faculty_id, existing.appointment_date, sId, {
          slotId: sId,
          type: 'STUDENT_MEETING',
          title: `Student: ${existing.student_name}`,
          subtitle: `${existing.time_range} · ${existing.appointment_date}`,
          description: existing.reason,
          room: cabinRoom,
          appointmentId: existing.id,
          appointmentDate: existing.appointment_date,
        });
      }
    } else if (decision === 'CANCELLED' || decision === 'REJECTED') {
      clearRemindersForAppointment(existing.id);
      clearDateOverridesForAppointment(existing.id, {
        facultyId: existing.faculty_id,
        date: existing.appointment_date,
        slotIds,
      });
      const ttRow = db
        .prepare(`SELECT timetable_json FROM owner_timetables WHERE owner_id = ?`)
        .get(existing.faculty_id) as { timetable_json: string } | undefined;
      if (ttRow) {
        const tt = sanitizeWeeklyTimetable(JSON.parse(ttRow.timetable_json));
        let changed = false;
        for (const sId of Object.keys(tt[existing.day] ?? {})) {
          const cur = tt[existing.day][sId] as ServerTimetableCell & { appointmentId?: string };
          if (
            cur?.appointmentId === existing.id ||
            (slotIds.includes(sId) && cur?.type === 'STUDENT_MEETING' && !cur?.appointmentId)
          ) {
            tt[existing.day][sId] = { slotId: sId, type: 'FREE', title: 'Free Period', subtitle: 'Available' };
            changed = true;
          }
        }
        if (changed) {
          db.prepare(`UPDATE owner_timetables SET timetable_json = ? WHERE owner_id = ?`).run(
            JSON.stringify(tt),
            existing.faculty_id
          );
        }
      }
    }

    if (decision === 'ACCEPTED' || decision === 'REJECTED') {
      insertNotificationDb({
        recipientId: existing.student_id,
        title: decision === 'ACCEPTED' ? 'Appointment Approved' : 'Appointment Declined',
        message:
          decision === 'ACCEPTED'
            ? `${existing.faculty_name} confirmed your meeting on ${existing.day}, ${existing.appointment_date} (${existing.time_range}).${
                msg ? ` Note: ${msg}` : ''
              }`
            : `${existing.faculty_name} could not approve your request for ${existing.day}, ${existing.appointment_date} (${existing.time_range}).${
                msg ? ` Reason: ${msg}` : ''
              }`,
        category: 'APPOINTMENT',
        meta: `${existing.appointment_date} · ${existing.time_range}`,
        relatedAppointmentId: existing.id,
        dedupKey: `appt-resp-${existing.id}-${decision}`,
        createdAt: nowIso,
      });
    } else if (decision === 'CANCELLED') {
      const targetRecipient = actor.id === existing.student_id ? existing.faculty_id : existing.student_id;
      insertNotificationDb({
        recipientId: targetRecipient,
        title: 'Appointment Cancelled',
        message: `The meeting scheduled for ${existing.day}, ${existing.appointment_date} (${existing.time_range}) was cancelled by ${actor.name}. Reason: ${facultyMessage!.trim()}`,
        category: 'APPOINTMENT',
        meta: `${existing.appointment_date} · ${existing.time_range}`,
        relatedAppointmentId: existing.id,
        dedupKey: `appt-cancel-${existing.id}-${targetRecipient}`,
        createdAt: nowIso,
      });
    }

    db.exec('COMMIT');

    if (decision === 'ACCEPTED') {
      processDueMeetingReminders();
    }
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore
    }
    throw err;
  }

  const updated = db
    .prepare(`SELECT * FROM student_appointments WHERE id = ?`)
    .get(appointmentId) as unknown as StudentAppointmentRow;
  return { ok: true, appointment: mapAppointmentRow(updated) };
}

export function rescheduleStudentAppointmentDb(
  actor: AuthUserSummary,
  appointmentId: string,
  input: {
    date: string;
    startMinutes?: number;
    endMinutes?: number;
    durationMinutes?: number;
    slotId?: string;
    timeRange?: string;
    reason?: string;
  }
):
  | { ok: true; status: number; appointment: ServerStudentAppointment; message: string }
  | { ok: false; status: number; message: string } {
  const existing = db
    .prepare(`SELECT * FROM student_appointments WHERE id = ?`)
    .get(appointmentId) as unknown as StudentAppointmentRow | undefined;
  if (!existing) {
    return { ok: false, status: 404, message: 'Appointment not found.' };
  }
  if (!hasAnyRole(actor, ['FACULTY', 'HOD', 'PRINCIPAL'])) {
    return { ok: false, status: 403, message: 'Only Faculty, HOD, or Principal can reschedule student appointments.' };
  }
  if (existing.faculty_id !== actor.id && !hasAnyRole(actor, ['HOD', 'PRINCIPAL'])) {
    return { ok: false, status: 403, message: 'Cannot reschedule another faculty member’s appointment.' };
  }
  if (existing.status === 'CANCELLED' || existing.status === 'REJECTED') {
    return { ok: false, status: 400, message: 'Cancelled or rejected appointments cannot be rescheduled.' };
  }

  const nowDate = new Date();
  const dateCheck = validateFutureOrTodayDate(input.date, nowDate);
  if (!dateCheck.valid) {
    return { ok: false, status: 400, message: dateCheck.error ?? PAST_DATE_ERROR };
  }
  if (dateCheck.isHoliday || !dateCheck.workingDay) {
    return {
      ok: false,
      status: 400,
      message: `${HOLIDAY_CLASSES_MSG}. Appointments cannot be scheduled on Saturdays or Sundays.`,
    };
  }

  const facultySummary = getUserById(existing.faculty_id);
  const wh = getPersonWorkingHours(facultySummary);

  let reqStart = typeof input.startMinutes === 'number' ? Math.round(input.startMinutes) : undefined;
  let reqEnd = typeof input.endMinutes === 'number' ? Math.round(input.endMinutes) : undefined;
  if ((reqStart === undefined || reqEnd === undefined) && typeof input.durationMinutes === 'number' && reqStart !== undefined) {
    reqEnd = reqStart + Math.round(input.durationMinutes);
  }
  if ((reqStart === undefined || reqEnd === undefined) && input.timeRange) {
    const parsed = parseTimeRangeToMinutes(input.timeRange);
    if (parsed) {
      reqStart = parsed.startMinutes;
      reqEnd = parsed.endMinutes;
    }
  }
  if ((reqStart === undefined || reqEnd === undefined) && input.slotId) {
    const slotDef = TIME_SLOTS.find((s) => s.id === input.slotId && !s.isBreak);
    if (slotDef) {
      reqStart = slotDef.startMinutes;
      reqEnd = slotDef.endMinutes;
    }
  }

  if (reqStart === undefined || reqEnd === undefined || reqEnd <= reqStart) {
    return { ok: false, status: 400, message: 'Please select a valid new date, start time, and duration.' };
  }

  const durationMinutes = reqEnd - reqStart;
  if (reqStart < wh.startMinutes || reqEnd > wh.endMinutes) {
    return {
      ok: false,
      status: 400,
      message: `Selected time is outside official working hours (${formatMinutes(wh.startMinutes)} – ${formatMinutes(wh.endMinutes)} IST).`,
    };
  }

  const touchingSlots = getSlotsTouchingInterval(reqStart, reqEnd);
  if (touchingSlots.length === 0) {
    return {
      ok: false,
      status: 400,
      message: 'Selected time falls during a break or non-instructional period.',
    };
  }

  const newDay = dateCheck.workingDay;
  const slotIds = touchingSlots.map((s) => s.id);
  const primarySlotId = input.slotId && slotIds.includes(input.slotId) ? input.slotId : slotIds[0];
  const resolvedSubSlotId = `RESCH_${reqStart}_${reqEnd}`;
  const resolvedTimeRange = `${formatMinutes(reqStart)} – ${formatMinutes(reqEnd)}`;
  const cleanReason = input.reason?.trim() || undefined;
  const nowIso = new Date().toISOString();

  const cabinLocation = facultySummary?.cabin ?? 'Faculty Office';
  const oldParsed = parseTimeRangeToMinutes(existing.time_range);
  const oldSMin = existing.start_minutes ?? oldParsed?.startMinutes;
  const oldEMin = existing.end_minutes ?? oldParsed?.endMinutes;
  const oldSlotIds: string[] = existing.slot_ids_json
    ? (() => {
        try {
          return JSON.parse(existing.slot_ids_json) as string[];
        } catch {
          return [existing.slot_id];
        }
      })()
    : oldSMin !== undefined && oldEMin !== undefined
      ? getSlotsTouchingInterval(oldSMin, oldEMin).map((s) => s.id)
      : [existing.slot_id];

  db.exec('BEGIN IMMEDIATE');
  try {
    // Check faculty availability excluding THIS appointment so freeing the old slot works seamlessly
    const freeIntervals = computeFacultyFreeIntervalsServer(
      existing.faculty_id,
      input.date,
      nowDate,
      appointmentId
    );
    const containing = freeIntervals.find(
      (iv) => iv.startMinutes <= reqStart! && reqEnd! <= iv.endMinutes
    );
    if (!containing) {
      db.exec('ROLLBACK');
      return {
        ok: false,
        status: 409,
        message: 'Selected slot conflicts with classes, breaks, existing meetings, or is outside working hours.',
      };
    }

    // Clear old reminders, slot overrides & any legacy base timetable entry
    clearRemindersForAppointment(appointmentId);
    clearDateOverridesForAppointment(appointmentId, {
      facultyId: existing.faculty_id,
      date: existing.appointment_date,
      slotIds: oldSlotIds,
    });
    const ttRow = db
      .prepare(`SELECT timetable_json FROM owner_timetables WHERE owner_id = ?`)
      .get(existing.faculty_id) as { timetable_json: string } | undefined;
    if (ttRow) {
      const tt = sanitizeWeeklyTimetable(JSON.parse(ttRow.timetable_json));
      let changed = false;
      for (const d of DAYS_OF_WEEK) {
        for (const sId of Object.keys(tt[d] ?? {})) {
          const cur = tt[d][sId] as ServerTimetableCell & { appointmentId?: string };
          if (
            cur?.appointmentId === appointmentId ||
            (d === existing.day && oldSlotIds.includes(sId) && cur?.type === 'STUDENT_MEETING' && !cur?.appointmentId)
          ) {
            tt[d][sId] = { slotId: sId, type: 'FREE', title: 'Free Period', subtitle: 'Available' };
            changed = true;
          }
        }
      }
      if (changed) {
        db.prepare(`UPDATE owner_timetables SET timetable_json = ? WHERE owner_id = ?`).run(
          JSON.stringify(tt),
          existing.faculty_id
        );
      }
    }

    // Occupy new date's slots in date_timetable_overrides
    for (const sId of slotIds) {
      setDateOverrideCell(existing.faculty_id, input.date, sId, {
        slotId: sId,
        type: 'STUDENT_MEETING',
        title: `Student: ${existing.student_name}`,
        subtitle: `${resolvedTimeRange} · ${input.date}`,
        description: existing.reason,
        room: cabinLocation,
        appointmentId: existing.id,
        appointmentDate: input.date,
      });
    }

    db.prepare(
      `UPDATE student_appointments
       SET day = ?, appointment_date = ?, slot_id = ?, sub_slot_id = ?, slot_ids_json = ?,
           start_minutes = ?, end_minutes = ?, duration_minutes = ?, time_range = ?,
           status = 'ACCEPTED', faculty_message = ?, rescheduled_at = ?, reschedule_reason = ?,
           previous_date = ?, previous_time_range = ?
       WHERE id = ?`
    ).run(
      newDay,
      input.date,
      primarySlotId,
      resolvedSubSlotId,
      JSON.stringify(slotIds),
      reqStart,
      reqEnd,
      durationMinutes,
      resolvedTimeRange,
      cleanReason ?? existing.faculty_message ?? null,
      nowIso,
      cleanReason ?? null,
      existing.appointment_date,
      existing.time_range,
      appointmentId
    );

    insertNotificationDb({
      recipientId: existing.student_id,
      title: `Appointment Rescheduled by ${existing.faculty_name}`,
      message: `${existing.faculty_name} rescheduled your meeting (previously ${existing.appointment_date} · ${existing.time_range}) to ${newDay}, ${input.date} (${resolvedTimeRange}) at ${cabinLocation}.${
        cleanReason ? ` Reason: ${cleanReason}` : ''
      }`,
      category: 'APPOINTMENT',
      meta: `${newDay}, ${input.date} · ${resolvedTimeRange} · ${cabinLocation}`,
      relatedAppointmentId: appointmentId,
      dedupKey: `appt-resched-${appointmentId}-${nowIso}-${existing.student_id}`,
      createdAt: nowIso,
    });

    recordHistoryDb({
      ownerId: existing.faculty_id,
      ownerName: existing.faculty_name,
      ownerRole: (facultySummary?.role === 'HOD' ? 'HOD' : facultySummary?.role === 'PRINCIPAL' ? 'PRINCIPAL' : 'FACULTY'),
      department: existing.faculty_department,
      day: newDay,
      slotId: slotIds.join(', '),
      slotLabel: resolvedTimeRange,
      action: `Student Meeting Rescheduled (${existing.student_name})`,
      previousState: `${existing.day}, ${existing.appointment_date} (${existing.time_range})`,
      newState: `${newDay}, ${input.date} (${resolvedTimeRange})`,
      affectedAppointmentsCount: 1,
      timestamp: nowIso,
      reason: cleanReason,
    });

    db.exec('COMMIT');

    processDueMeetingReminders();
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore
    }
    throw err;
  }

  const updated = db
    .prepare(`SELECT * FROM student_appointments WHERE id = ?`)
    .get(appointmentId) as unknown as StudentAppointmentRow;
  return {
    ok: true,
    status: 200,
    appointment: mapAppointmentRow(updated),
    message: `Meeting with ${existing.student_name} rescheduled to ${newDay}, ${input.date} (${resolvedTimeRange}).`,
  };
}


