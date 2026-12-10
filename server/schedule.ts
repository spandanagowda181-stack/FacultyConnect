export type UserRole = 'STUDENT' | 'FACULTY' | 'HOD' | 'PRINCIPAL';
export type DayOfWeek = 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday';
export type CalendarDayName = DayOfWeek | 'Saturday' | 'Sunday';
export type RoomType = 'LAB' | 'CLASSROOM';
export type RoomStatus = 'FREE' | 'OCCUPIED' | 'MAINTENANCE' | 'RESERVED';
export type RoomBookingStatus = 'BOOKED' | 'CANCELLED';

export interface ServerTimeSlot {
  id: string;
  label: string;
  shortLabel: string;
  startTime: string;
  endTime: string;
  startMinutes: number;
  endMinutes: number;
  isBreak?: boolean;
  availabilityOnly?: boolean;
}

export interface ServerTimetableCell {
  slotId: string;
  type: string;
  title: string;
  subtitle?: string;
  room?: string;
}

export type ServerWeeklyTimetable = Record<DayOfWeek, Record<string, ServerTimetableCell>>;

export interface ServerRoom {
  id: string;
  roomNumber: string;
  name: string;
  department: string;
  block?: string;
  allocatedSection: string;
  type: RoomType;
  capacity: number;
  currentStatus: RoomStatus;
  schedule: Record<DayOfWeek, Record<string, RoomStatus>>;
}

export interface ServerRoomBooking {
  id: string;
  roomId: string;
  roomNumber: string;
  roomName: string;
  roomType: RoomType;
  department: string;
  section: string;
  facultyId: string;
  facultyName: string;
  facultyRole: 'FACULTY' | 'HOD' | 'PRINCIPAL';
  day: DayOfWeek;
  date: string;
  startSlotId: string;
  endSlotId: string;
  slotIds: string[];
  startMinutes: number;
  endMinutes: number;
  startTime: string;
  endTime: string;
  timeRange: string;
  purpose: string;
  description?: string;
  status: RoomBookingStatus;
  createdAt: string;
  cancelledAt?: string;
}

export interface WorkingHoursRange {
  startMinutes: number;
  endMinutes: number;
}

export const DAYS_OF_WEEK: DayOfWeek[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
];

export const INSTITUTION_TIMEZONE = 'Asia/Kolkata';
export const CLASS_START_MINUTES = 8 * 60 + 45; // 08:45 AM (525)
export const CLASS_END_MINUTES = 16 * 60 + 25; // 04:25 PM (985)
export const AVAILABILITY_START_MINUTES = 8 * 60 + 45; // 08:45 AM (525)
export const AVAILABILITY_END_MINUTES = 16 * 60 + 25; // 04:25 PM (985)
export const TEA_BREAK_START_MINUTES = 10 * 60 + 35; // 10:35 AM (635)
export const TEA_BREAK_END_MINUTES = 10 * 60 + 50; // 10:50 AM (650)
export const LUNCH_BREAK_START_MINUTES = 12 * 60 + 40; // 12:40 PM (760)
export const LUNCH_BREAK_END_MINUTES = 13 * 60 + 40; // 01:40 PM (820)

export function getPersonWorkingHours(person?: { workingHours?: WorkingHoursRange } | null): WorkingHoursRange {
  const start = person?.workingHours?.startMinutes;
  const end = person?.workingHours?.endMinutes;
  if (typeof start === 'number' && typeof end === 'number' && end > start) {
    return { startMinutes: start, endMinutes: end };
  }
  return { startMinutes: AVAILABILITY_START_MINUTES, endMinutes: AVAILABILITY_END_MINUTES };
}

export const PAST_DATE_ERROR = 'Please enter a valid date. Past dates are not allowed.';
export const MAX_STUDENT_MEETING_MINUTES = 30;
export const MAX_MEETING_DURATION_ERROR = 'Maximum meeting duration allowed is 30 minutes.';
export const EMERGENCY_MEETING_HOURS_ERROR =
  'Emergency meetings can only be scheduled between 8:45 AM and 4:25 PM, Monday to Friday.';
export const HOLIDAY_CLASSES_MSG = 'Holiday – No Classes Scheduled';
export const HOLIDAY_FACULTY_MSG = 'Holiday – No Faculty Available';

export interface DepartmentMapping {
  auidCode: 'IS' | 'CS' | 'EC' | 'MC';
  deptCode: 'ISE' | 'CSE' | 'ECE' | 'MC';
  fullName: string;
}

export const DEPARTMENT_CODE_MAP: Record<string, DepartmentMapping> = {
  IS: { auidCode: 'IS', deptCode: 'ISE', fullName: 'Information Science and Engineering' },
  ISE: { auidCode: 'IS', deptCode: 'ISE', fullName: 'Information Science and Engineering' },
  CS: { auidCode: 'CS', deptCode: 'CSE', fullName: 'Computer Science and Engineering' },
  CSE: { auidCode: 'CS', deptCode: 'CSE', fullName: 'Computer Science and Engineering' },
  EC: { auidCode: 'EC', deptCode: 'ECE', fullName: 'Electronics and Communication Engineering' },
  ECE: { auidCode: 'EC', deptCode: 'ECE', fullName: 'Electronics and Communication Engineering' },
  MC: { auidCode: 'MC', deptCode: 'MC', fullName: 'Mechanical Engineering' },
  ME: { auidCode: 'MC', deptCode: 'MC', fullName: 'Mechanical Engineering' },
  MECH: { auidCode: 'MC', deptCode: 'MC', fullName: 'Mechanical Engineering' },
};

export const STUDENT_AUID_REGEX =
  /^AIT24BEIS(?:00[1-9]|0[1-9]\d|1\d{2}|2[0-4]\d|250)$/;
export const FACULTY_AUID_REGEX =
  /^AIT\d{2}BE(IS|CS)(?:00[1-9]|0[1-9]\d|[12]\d{2}|300)$/;
export const HOD_AUID_REGEX =
  /^AIT\d{2}BE(IS|CS|EC|MC)(?:00[1-9]|0[1-9]\d|[12]\d{2}|300)$/;

export function normalizeStudentAuid(auid: string): string {
  return auid.trim().toUpperCase();
}

export function validateFacultyAuid(
  auid: string
): { ok: true; canonicalAuid: string } | { ok: false; message: string } {
  const clean = auid.trim().toLowerCase();
  if (/^[^\s@]+@acharya\.ac\.in$/.test(clean)) {
    return { ok: true, canonicalAuid: clean };
  }
  return {
    ok: false,
    message: 'Incorrect Username',
  };
}

export function validateHodAuid(
  auid: string
): { ok: true; canonicalAuid: string } | { ok: false; message: string } {
  const clean = auid.trim().toLowerCase();
  if (/^[^\s@]+@acharya\.ac\.in$/.test(clean)) {
    return { ok: true, canonicalAuid: clean };
  }
  return {
    ok: false,
    message: 'Incorrect Username',
  };
}

export function validateStudentAuid(
  auid: string
): { ok: true; canonicalAuid: string } | { ok: false; message: string } {
  const clean = normalizeStudentAuid(auid);
  if (STUDENT_AUID_REGEX.test(clean)) {
    return { ok: true, canonicalAuid: clean };
  }
  return {
    ok: false,
    message: 'Incorrect Username',
  };
}

export function getDepartmentFromAuid(auid: string): DepartmentMapping | null {
  const clean = normalizeStudentAuid(auid);
  const match = clean.match(/^AIT\d{2}BE(IS|CS|EC|MC)\d{3}$/);
  if (!match) return null;
  return DEPARTMENT_CODE_MAP[match[1]] ?? null;
}

export function getAcademicYearFromAuid(auid: string): string {
  const clean = normalizeStudentAuid(auid);
  const match = clean.match(/^AIT(\d{2})BE/);
  if (!match) return '2024–2028';
  const startYear = 2000 + Number(match[1]);
  return `${startYear}–${startYear + 4}`;
}

export function getDegreeFromAuid(auid: string): string {
  const clean = normalizeStudentAuid(auid);
  if (/^AIT\d{2}BE/.test(clean)) {
    return 'B.E. (Bachelor of Engineering)';
  }
  return 'B.E. (Bachelor of Engineering)';
}

export function getDepartmentFullName(deptCode: string | null | undefined): string {
  if (!deptCode) return 'Administration';
  if (deptCode.toUpperCase() === 'ALL') return 'All Faculties';
  return DEPARTMENT_CODE_MAP[deptCode.toUpperCase()]?.fullName ?? deptCode;
}

export function formatMinutes(totalMins: number): string {
  const hrs24 = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  const period = hrs24 >= 12 ? 'PM' : 'AM';
  const hrs12 = hrs24 % 12 === 0 ? 12 : hrs24 % 12;
  return `${String(hrs12).padStart(2, '0')}:${String(mins).padStart(2, '0')} ${period}`;
}

export function parseTimeToMinutes(timeStr: string): number | null {
  const clean = timeStr.trim().toUpperCase();
  const m12 = clean.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/);
  if (m12) {
    let hrs = Number(m12[1]);
    const mins = Number(m12[2]);
    const period = m12[3];
    if (hrs < 1 || hrs > 12 || mins < 0 || mins > 59) return null;
    if (period === 'AM' && hrs === 12) hrs = 0;
    if (period === 'PM' && hrs !== 12) hrs += 12;
    return hrs * 60 + mins;
  }
  const m24 = clean.match(/^(\d{1,2}):(\d{2})$/);
  if (m24) {
    const hrs = Number(m24[1]);
    const mins = Number(m24[2]);
    if (hrs < 0 || hrs > 23 || mins < 0 || mins > 59) return null;
    return hrs * 60 + mins;
  }
  return null;
}

export function parseTimeRangeToMinutes(rangeStr: string): { startMinutes: number; endMinutes: number } | null {
  const parts = rangeStr.split(/\s*[–—-]\s*/);
  if (parts.length !== 2) return null;
  const startMinutes = parseTimeToMinutes(parts[0]);
  const endMinutes = parseTimeToMinutes(parts[1]);
  if (startMinutes === null || endMinutes === null || endMinutes <= startMinutes) return null;
  return { startMinutes, endMinutes };
}

function makeSlot(
  id: string,
  startMinutes: number,
  endMinutes: number,
  options?: { isBreak?: boolean; availabilityOnly?: boolean }
): ServerTimeSlot {
  const startTime = formatMinutes(startMinutes);
  const endTime = formatMinutes(endMinutes);
  return {
    id,
    label: `${startTime} – ${endTime}`,
    shortLabel: `${startTime.replace(' AM', '').replace(' PM', '')}–${endTime}`,
    startTime,
    endTime,
    startMinutes,
    endMinutes,
    isBreak: options?.isBreak,
    availabilityOnly: options?.availabilityOnly,
  };
}

// Standard College Timetable: 08:45 AM – 04:25 PM (55-minute regular periods + Tea & Lunch breaks)
export const TIME_SLOTS: ServerTimeSlot[] = [
  makeSlot('S1', 8 * 60 + 45, 9 * 60 + 40),
  makeSlot('S2', 9 * 60 + 40, 10 * 60 + 35),
  makeSlot('S3', 10 * 60 + 35, 10 * 60 + 50, { isBreak: true }), // Tea Break (15 mins)
  makeSlot('S4', 10 * 60 + 50, 11 * 60 + 45),
  makeSlot('S5', 11 * 60 + 45, 12 * 60 + 40),
  makeSlot('S6', 12 * 60 + 40, 13 * 60 + 40, { isBreak: true }), // Lunch Break (60 mins)
  makeSlot('S7', 13 * 60 + 40, 14 * 60 + 35),
  makeSlot('S8', 14 * 60 + 35, 15 * 60 + 30),
  makeSlot('S9', 15 * 60 + 30, 16 * 60 + 25),
];

export const CLASS_TIME_SLOTS: ServerTimeSlot[] = TIME_SLOTS.filter((s) => !s.availabilityOnly);
export const CLASS_INSTRUCTIONAL_SLOTS: ServerTimeSlot[] = CLASS_TIME_SLOTS.filter((s) => !s.isBreak);

export function getSlotsTouchingInterval(startMinutes: number, endMinutes: number): ServerTimeSlot[] {
  return TIME_SLOTS.filter(
    (s) => !s.isBreak && s.startMinutes < endMinutes && startMinutes < s.endMinutes
  );
}

const IST_PARTS_FORMATTER = new Intl.DateTimeFormat('en-US', {
  timeZone: INSTITUTION_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  weekday: 'long',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export interface IstDateParts {
  dateStr: string;
  year: number;
  month: number;
  day: number;
  dayName: CalendarDayName;
  hours: number;
  minutes: number;
  totalMinutes: number;
}

export function getIstDateParts(fromDate = new Date()): IstDateParts {
  const parts = IST_PARTS_FORMATTER.formatToParts(fromDate);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const year = Number(map.year) || 2026;
  const month = Number(map.month) || 1;
  const day = Number(map.day) || 1;
  const rawHour = Number(map.hour);
  const hours = Number.isFinite(rawHour) ? (rawHour === 24 ? 0 : rawHour) : 0;
  const minutes = Number(map.minute) || 0;
  const dayName = (map.weekday as CalendarDayName) || 'Monday';
  return {
    dateStr: `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    year,
    month,
    day,
    dayName,
    hours,
    minutes,
    totalMinutes: hours * 60 + minutes,
  };
}

export function getTodayDateString(fromDate = new Date()): string {
  return getIstDateParts(fromDate).dateStr;
}

export function getCurrentMinutesIst(fromDate = new Date()): number {
  return getIstDateParts(fromDate).totalMinutes;
}

export function isValidIsoDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function isPastDate(dateStr: string, fromDate = new Date()): boolean {
  if (!isValidIsoDate(dateStr)) return true;
  return dateStr < getTodayDateString(fromDate);
}

export function getCalendarDayName(dateStr: string): CalendarDayName {
  if (!isValidIsoDate(dateStr)) return 'Sunday';
  const [y, m, d] = dateStr.split('-').map(Number);
  const idx = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const names: CalendarDayName[] = [
    'Sunday',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
  ];
  return names[idx] ?? 'Sunday';
}

export function isWeekendDate(dateStr: string): boolean {
  if (!isValidIsoDate(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const idx = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return idx === 0 || idx === 6;
}

export function isTodayWeekend(fromDate = new Date()): boolean {
  const dn = getIstDateParts(fromDate).dayName;
  return dn === 'Saturday' || dn === 'Sunday';
}

export function isWithinWorkingHours(
  fromDate = new Date(),
  person?: { workingHours?: WorkingHoursRange } | null
): boolean {
  if (isTodayWeekend(fromDate)) return false;
  const mins = getCurrentMinutesIst(fromDate);
  const wh = getPersonWorkingHours(person);
  return mins >= wh.startMinutes && mins < wh.endMinutes;
}

export const WORKING_HOURS_ENDED_MSG =
  'Booking is not available because college working hours have ended.';
export const WORKING_HOURS_NOT_STARTED_MSG =
  'Booking is not available outside official college working hours (08:45 AM – 04:25 PM IST).';
export const WORKING_HOURS_WEEKEND_MSG =
  'Booking is not available because college working hours have ended. Official working hours are Monday–Friday, 08:45 AM – 04:25 PM IST.';
export const PAST_SLOT_TODAY_MSG =
  'Selected time slot has already passed for today. Please select an ongoing or upcoming time slot.';

export function validateRoomBookingWorkingHours(
  fromDate = new Date(),
  person?: { workingHours?: WorkingHoursRange } | null
): { allowed: boolean; message: string; reason: 'OK' | 'ENDED' | 'NOT_STARTED' | 'WEEKEND' } {
  const ist = getIstDateParts(fromDate);
  const wh = getPersonWorkingHours(person);

  if (ist.dayName === 'Saturday' || ist.dayName === 'Sunday') {
    return {
      allowed: false,
      message: WORKING_HOURS_WEEKEND_MSG,
      reason: 'WEEKEND',
    };
  }
  if (ist.totalMinutes >= wh.endMinutes) {
    return {
      allowed: false,
      message: WORKING_HOURS_ENDED_MSG,
      reason: 'ENDED',
    };
  }
  if (ist.totalMinutes < wh.startMinutes) {
    return {
      allowed: false,
      message: WORKING_HOURS_NOT_STARTED_MSG,
      reason: 'NOT_STARTED',
    };
  }
  return {
    allowed: true,
    message: '',
    reason: 'OK',
  };
}

export function validateRoomBookingDateTime(
  targetDate: string,
  startMinutes: number,
  endMinutes: number,
  fromDate = new Date()
): {
  allowed: boolean;
  message: string;
  reason: 'OK' | 'PAST_DATE' | 'HOLIDAY' | 'OUTSIDE_WORKING_HOURS' | 'ENDED_TODAY' | 'PAST_SLOT_TODAY';
} {
  const dateCheck = validateFutureOrTodayDate(targetDate, fromDate);
  if (!dateCheck.valid) {
    return {
      allowed: false,
      message: dateCheck.error ?? PAST_DATE_ERROR,
      reason: 'PAST_DATE',
    };
  }
  if (dateCheck.isHoliday || !dateCheck.workingDay) {
    return {
      allowed: false,
      message: HOLIDAY_CLASSES_MSG,
      reason: 'HOLIDAY',
    };
  }
  if (
    startMinutes < AVAILABILITY_START_MINUTES ||
    endMinutes > AVAILABILITY_END_MINUTES ||
    endMinutes <= startMinutes
  ) {
    return {
      allowed: false,
      message: WORKING_HOURS_NOT_STARTED_MSG,
      reason: 'OUTSIDE_WORKING_HOURS',
    };
  }

  const todayStr = getTodayDateString(fromDate);
  const nowMins = getCurrentMinutesIst(fromDate);

  if (targetDate === todayStr) {
    if (nowMins >= AVAILABILITY_END_MINUTES) {
      return {
        allowed: false,
        message: WORKING_HOURS_ENDED_MSG,
        reason: 'ENDED_TODAY',
      };
    }
    if (endMinutes <= nowMins) {
      return {
        allowed: false,
        message: PAST_SLOT_TODAY_MSG,
        reason: 'PAST_SLOT_TODAY',
      };
    }
  }

  return {
    allowed: true,
    message: '',
    reason: 'OK',
  };
}

export function minutesToTimeInputValue(totalMins: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.floor(totalMins)));
  const hrs = Math.floor(clamped / 60);
  const mins = clamped % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

export function validateEmergencyMeetingDateTime(
  targetDate: string,
  startMinutes: number,
  endMinutes: number,
  fromDate = new Date()
): {
  allowed: boolean;
  message: string;
  reason: 'OK' | 'PAST_DATE' | 'HOLIDAY' | 'INVALID_TIME' | 'OUTSIDE_CLASS_HOURS' | 'PAST_TIME_TODAY';
} {
  if (!isValidIsoDate(targetDate) || isPastDate(targetDate, fromDate)) {
    return {
      allowed: false,
      message: PAST_DATE_ERROR,
      reason: 'PAST_DATE',
    };
  }

  if (isWeekendDate(targetDate)) {
    return {
      allowed: false,
      message: EMERGENCY_MEETING_HOURS_ERROR,
      reason: 'HOLIDAY',
    };
  }

  if (
    !Number.isFinite(startMinutes) ||
    !Number.isFinite(endMinutes) ||
    startMinutes < 0 ||
    startMinutes >= 24 * 60 ||
    endMinutes <= startMinutes ||
    endMinutes > 24 * 60
  ) {
    return {
      allowed: false,
      message: 'Please select a valid start and end time (end time must be after start time).',
      reason: 'INVALID_TIME',
    };
  }

  if (startMinutes < CLASS_START_MINUTES || endMinutes > CLASS_END_MINUTES) {
    return {
      allowed: false,
      message: EMERGENCY_MEETING_HOURS_ERROR,
      reason: 'OUTSIDE_CLASS_HOURS',
    };
  }

  const todayStr = getTodayDateString(fromDate);
  const nowMins = getCurrentMinutesIst(fromDate);
  if (targetDate === todayStr && startMinutes < nowMins) {
    return {
      allowed: false,
      message: `Past start times on today's date are not allowed. Minimum allowed time is ${formatMinutes(nowMins)} IST.`,
      reason: 'PAST_TIME_TODAY',
    };
  }

  return {
    allowed: true,
    message: '',
    reason: 'OK',
  };
}

export function validateFutureOrTodayDate(dateStr: string, fromDate = new Date()): {
  valid: boolean;
  isHoliday: boolean;
  dayName: CalendarDayName;
  workingDay: DayOfWeek | null;
  error?: string;
} {
  if (!isValidIsoDate(dateStr) || isPastDate(dateStr, fromDate)) {
    return {
      valid: false,
      isHoliday: false,
      dayName: 'Sunday',
      workingDay: null,
      error: PAST_DATE_ERROR,
    };
  }
  const dayName = getCalendarDayName(dateStr);
  const isHoliday = dayName === 'Saturday' || dayName === 'Sunday';
  return {
    valid: true,
    isHoliday,
    dayName,
    workingDay: isHoliday ? null : dayName,
  };
}

export function getDayOfWeekFromDate(dateStr: string): DayOfWeek {
  const dayName = getCalendarDayName(dateStr);
  if (dayName === 'Saturday' || dayName === 'Sunday') return 'Monday';
  return dayName;
}

export function shiftIsoDate(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function getWeekStartMonday(refDateStr?: string): string {
  const base = refDateStr && isValidIsoDate(refDateStr) ? refDateStr : getTodayDateString();
  const [y, m, d] = base.split('-').map(Number);
  const utcDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Sun..6=Sat
  const offsetToMonday = utcDay === 0 ? -6 : 1 - utcDay;
  return shiftIsoDate(base, offsetToMonday);
}

export function formatDayWithMonth(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
  }).format(dt);
}

export function getWeekDates(weekStartMonday: string): Array<{
  day: DayOfWeek;
  date: string;
  shortDate: string;
  displayLabel: string;
}> {
  const monday = getWeekStartMonday(weekStartMonday);
  return DAYS_OF_WEEK.map((day, idx) => {
    const date = shiftIsoDate(monday, idx);
    const shortDate = formatDayWithMonth(date);
    return {
      day,
      date,
      shortDate,
      displayLabel: `${day} – ${shortDate}`,
    };
  });
}

export function getNextDateForDay(day: DayOfWeek, fromDate = new Date()): string {
  const todayStr = getTodayDateString(fromDate);
  const targetIdx = DAYS_OF_WEEK.indexOf(day) + 1; // 1..5 (Mon..Fri)
  const [y, m, d] = todayStr.split('-').map(Number);
  const currentIdx = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  let diff = targetIdx - currentIdx;
  if (diff < 0) diff += 7;
  return shiftIsoDate(todayStr, diff);
}

export function getSlotIndex(slotId: string): number {
  return TIME_SLOTS.findIndex((s) => s.id === slotId);
}

export function getSlotRange(
  startSlotId: string,
  endSlotId: string,
  opts?: { includeAvailabilityOnly?: boolean }
): ServerTimeSlot[] {
  const pool = opts?.includeAvailabilityOnly ? TIME_SLOTS : CLASS_TIME_SLOTS;
  const startIdx = pool.findIndex((s) => s.id === startSlotId);
  const endIdx = pool.findIndex((s) => s.id === endSlotId);
  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) return [];
  return pool.slice(startIdx, endIdx + 1);
}

export function roomMatchesCell(room: ServerRoom, cellRoom?: string): boolean {
  if (!cellRoom) return false;
  const target = cellRoom.trim().toLowerCase();
  return (
    target === room.roomNumber.trim().toLowerCase() ||
    target === room.id.trim().toLowerCase()
  );
}
