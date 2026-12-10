import {
  CalendarDayName,
  CampusRoom,
  DateTimetableOverrides,
  DayOfWeek,
  FacultyUser,
  GroupMeeting,
  PrincipalUser,
  RoomBooking,
  SlotActivityType,
  StudentAppointment,
  TimeSlotDef,
  TimetableCell,
  UserRole,
  WeeklyTimetable,
  WorkingHoursRange,
} from '../types';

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
export const TEA_BREAK_START_MINUTES = 10 * 60 + 35; // 10:35 AM
export const TEA_BREAK_END_MINUTES = 10 * 60 + 50; // 10:50 AM
export const LUNCH_BREAK_START_MINUTES = 12 * 60 + 40; // 12:40 PM
export const LUNCH_BREAK_END_MINUTES = 13 * 60 + 40; // 01:40 PM

export function getPersonWorkingHours(
  person?: { workingHours?: WorkingHoursRange } | null
): WorkingHoursRange {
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

export function minutesToTimeInputValue(totalMins: number): string {
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

function buildTimeSlot(
  id: string,
  startMinutes: number,
  endMinutes: number,
  options?: { isBreak?: boolean; availabilityOnly?: boolean }
): TimeSlotDef {
  const subSlots: TimeSlotDef['subSlots'] = [];
  if (!options?.isBreak) {
    let cursor = startMinutes;
    let idx = 1;
    while (cursor < endMinutes) {
      const remaining = endMinutes - cursor;
      const step = remaining <= 20 ? remaining : 15;
      const next = Math.min(cursor + step, endMinutes);
      const startTime = formatMinutes(cursor);
      const endTime = formatMinutes(next);
      subSlots.push({
        id: `${id}_sub_${idx++}`,
        label: `${startTime} – ${endTime}`,
        startTime,
        endTime,
      });
      cursor = next;
    }
  }

  return {
    id,
    label: `${formatMinutes(startMinutes)} – ${formatMinutes(endMinutes)}`,
    shortLabel: `${formatMinutes(startMinutes).replace(' AM', '').replace(' PM', '')}–${formatMinutes(endMinutes)}`,
    startMinutes,
    endMinutes,
    subSlots,
    isBreak: options?.isBreak,
    availabilityOnly: options?.availabilityOnly,
  };
}

// Regular academic & availability timetable slots: 08:45 AM – 04:25 PM (55-minute periods + Tea/Lunch breaks)
export const TIME_SLOTS: TimeSlotDef[] = [
  buildTimeSlot('S1', 8 * 60 + 45, 9 * 60 + 40),        // 08:45 AM – 09:40 AM (55m)
  buildTimeSlot('S2', 9 * 60 + 40, 10 * 60 + 35),       // 09:40 AM – 10:35 AM (55m)
  buildTimeSlot('S3', 10 * 60 + 35, 10 * 60 + 50, { isBreak: true }), // 10:35 AM – 10:50 AM (Tea Break)
  buildTimeSlot('S4', 10 * 60 + 50, 11 * 60 + 45),      // 10:50 AM – 11:45 AM (55m)
  buildTimeSlot('S5', 11 * 60 + 45, 12 * 60 + 40),      // 11:45 AM – 12:40 PM (55m)
  buildTimeSlot('S6', 12 * 60 + 40, 13 * 60 + 40, { isBreak: true }), // 12:40 PM – 01:40 PM (Lunch Break)
  buildTimeSlot('S7', 13 * 60 + 40, 14 * 60 + 35),      // 01:40 PM – 02:35 PM (55m)
  buildTimeSlot('S8', 14 * 60 + 35, 15 * 60 + 30),      // 02:35 PM – 03:30 PM (55m)
  buildTimeSlot('S9', 15 * 60 + 30, 16 * 60 + 25),      // 03:30 PM – 04:25 PM (55m)
];

export const CLASS_TIME_SLOTS: TimeSlotDef[] = TIME_SLOTS.filter((s) => !s.availabilityOnly);
export const AVAILABILITY_INSTRUCTIONAL_SLOTS: TimeSlotDef[] = TIME_SLOTS.filter((s) => !s.isBreak);
export const CLASS_INSTRUCTIONAL_SLOTS: TimeSlotDef[] = CLASS_TIME_SLOTS.filter((s) => !s.isBreak);

export const ACTIVITY_META: Record<
  SlotActivityType,
  {
    label: string;
    bgClass: string;
    textClass: string;
    borderClass: string;
    dotClass: string;
    legendSwatch: string;
  }
> = {
  CLASS: {
    label: 'Class',
    bgClass: 'bg-blue-50 hover:bg-blue-100/80',
    textClass: 'text-blue-900',
    borderClass: 'border-blue-200',
    dotClass: 'bg-blue-600',
    legendSwatch: 'bg-blue-100 border-blue-300 text-blue-900',
  },
  FREE: {
    label: 'Free',
    bgClass: 'bg-emerald-50 hover:bg-emerald-100/80',
    textClass: 'text-emerald-900',
    borderClass: 'border-emerald-200',
    dotClass: 'bg-emerald-600',
    legendSwatch: 'bg-emerald-100 border-emerald-300 text-emerald-900',
  },
  FACULTY_MEETING: {
    label: 'Faculty Meeting',
    bgClass: 'bg-purple-50 hover:bg-purple-100/80',
    textClass: 'text-purple-900',
    borderClass: 'border-purple-200',
    dotClass: 'bg-purple-600',
    legendSwatch: 'bg-purple-100 border-purple-300 text-purple-900',
  },
  HOD_MEETING: {
    label: 'HOD Meeting',
    bgClass: 'bg-purple-100 hover:bg-purple-200/80',
    textClass: 'text-purple-950',
    borderClass: 'border-purple-300',
    dotClass: 'bg-purple-700',
    legendSwatch: 'bg-purple-100 border-purple-300 text-purple-950',
  },
  PRINCIPAL_MEETING: {
    label: 'Principal Meeting',
    bgClass: 'bg-purple-900 hover:bg-purple-950',
    textClass: 'text-white',
    borderClass: 'border-purple-950',
    dotClass: 'bg-purple-300',
    legendSwatch: 'bg-purple-900 border-purple-950 text-white',
  },
  STUDENT_MEETING: {
    label: 'Student Meeting',
    bgClass: 'bg-teal-50 hover:bg-teal-100/80',
    textClass: 'text-teal-900',
    borderClass: 'border-teal-300',
    dotClass: 'bg-teal-600',
    legendSwatch: 'bg-teal-100 border-teal-300 text-teal-900',
  },
  EMERGENCY_MEETING: {
    label: 'EMERGENCY',
    bgClass: 'bg-red-700 hover:bg-red-800',
    textClass: 'text-white',
    borderClass: 'border-red-900',
    dotClass: 'bg-red-200',
    legendSwatch: 'bg-red-700 border-red-900 text-white',
  },
  MEETING: {
    label: 'Meeting',
    bgClass: 'bg-purple-50 hover:bg-purple-100/80',
    textClass: 'text-purple-900',
    borderClass: 'border-purple-200',
    dotClass: 'bg-purple-600',
    legendSwatch: 'bg-purple-100 border-purple-300 text-purple-900',
  },
  LUNCH_BREAK: {
    label: 'Lunch Break',
    bgClass: 'bg-orange-50',
    textClass: 'text-orange-900',
    borderClass: 'border-orange-200',
    dotClass: 'bg-orange-500',
    legendSwatch: 'bg-orange-100 border-orange-300 text-orange-900',
  },
  TEA_BREAK: {
    label: 'Tea Break',
    bgClass: 'bg-yellow-50',
    textClass: 'text-yellow-900',
    borderClass: 'border-yellow-300',
    dotClass: 'bg-yellow-500',
    legendSwatch: 'bg-yellow-100 border-yellow-300 text-yellow-900',
  },
  OTHER_WORK: {
    label: 'Other Work',
    bgClass: 'bg-slate-100 hover:bg-slate-200/70',
    textClass: 'text-slate-700',
    borderClass: 'border-slate-300',
    dotClass: 'bg-slate-500',
    legendSwatch: 'bg-slate-200 border-slate-300 text-slate-800',
  },
  CANCELLED: {
    label: 'Cancelled',
    bgClass: 'bg-rose-50 hover:bg-rose-100/80',
    textClass: 'text-rose-800',
    borderClass: 'border-rose-200',
    dotClass: 'bg-rose-500',
    legendSwatch: 'bg-rose-100 border-rose-300 text-rose-800',
  },
};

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

export function getIstDateParts(nowDate = new Date()): IstDateParts {
  const parts = IST_PARTS_FORMATTER.formatToParts(nowDate);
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

export function getTodayDateString(nowDate = new Date()): string {
  return getIstDateParts(nowDate).dateStr;
}

export function getCurrentMinutesIst(nowDate = new Date()): number {
  return getIstDateParts(nowDate).totalMinutes;
}

export function isValidIsoDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function isPastDate(dateStr: string, nowDate = new Date()): boolean {
  if (!isValidIsoDate(dateStr)) return true;
  return dateStr < getTodayDateString(nowDate);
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

export function validateFutureOrTodayDate(dateStr: string, nowDate = new Date()): {
  valid: boolean;
  isHoliday: boolean;
  dayName: CalendarDayName;
  workingDay: DayOfWeek | null;
  error?: string;
} {
  if (!isValidIsoDate(dateStr) || isPastDate(dateStr, nowDate)) {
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
  const utcDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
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

export function getCurrentCalendarDayName(fromDate = new Date()): CalendarDayName {
  return getIstDateParts(fromDate).dayName;
}

export function getCurrentDayName(fromDate = new Date()): DayOfWeek {
  const dn = getIstDateParts(fromDate).dayName;
  if (dn === 'Saturday' || dn === 'Sunday') return 'Monday';
  return dn;
}

export function isWithinWorkingHours(
  nowDate = new Date(),
  person?: { workingHours?: WorkingHoursRange } | null
): boolean {
  if (isTodayWeekend(nowDate)) return false;
  const mins = getCurrentMinutesIst(nowDate);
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
  nowDate = new Date(),
  person?: { workingHours?: WorkingHoursRange } | null
): { allowed: boolean; message: string; reason: 'OK' | 'ENDED' | 'NOT_STARTED' | 'WEEKEND' } {
  const ist = getIstDateParts(nowDate);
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
  nowDate = new Date()
): {
  allowed: boolean;
  message: string;
  reason: 'OK' | 'PAST_DATE' | 'HOLIDAY' | 'OUTSIDE_WORKING_HOURS' | 'ENDED_TODAY' | 'PAST_SLOT_TODAY';
} {
  const dateCheck = validateFutureOrTodayDate(targetDate, nowDate);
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

  const todayStr = getTodayDateString(nowDate);
  const nowMins = getCurrentMinutesIst(nowDate);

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

export function getCurrentSlotId(nowDate = new Date()): string | null {
  if (isTodayWeekend(nowDate)) return null;
  const mins = getCurrentMinutesIst(nowDate);
  if (mins < AVAILABILITY_START_MINUTES || mins >= AVAILABILITY_END_MINUTES) {
    return null;
  }
  const match = TIME_SLOTS.find((s) => mins >= s.startMinutes && mins < s.endMinutes);
  return match ? match.id : null;
}

export function getSlotsTouchingInterval(startMinutes: number, endMinutes: number): TimeSlotDef[] {
  return TIME_SLOTS.filter(
    (s) => !s.isBreak && s.startMinutes < endMinutes && startMinutes < s.endMinutes
  );
}

export function getSlotIndex(slotId: string): number {
  return TIME_SLOTS.findIndex((s) => s.id === slotId);
}

export function getSlotRange(
  startSlotId: string,
  endSlotId: string,
  opts?: { includeAvailabilityOnly?: boolean }
): TimeSlotDef[] {
  const pool = opts?.includeAvailabilityOnly ? TIME_SLOTS : CLASS_TIME_SLOTS;
  const startIdx = pool.findIndex((s) => s.id === startSlotId);
  const endIdx = pool.findIndex((s) => s.id === endSlotId);
  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) return [];
  return pool.slice(startIdx, endIdx + 1);
}

/**
 * Resolves the effective cell for a person on a specific calendar date (`YYYY-MM-DD`) and slot ID.
 * Priority:
 *   1. Standard break slot (Tea Break / Lunch Break)
 *   2. Active scheduled group meeting on `dateStr` (excluding participants who explicitly REJECTED)
 *   3. Accepted student appointment on `dateStr`
 *   4. Date-specific override stored in `dateOverrides[person.id][dateStr][slotId]`
 *   5. Recurring base template cell `person.timetable[workingDay][slotId]` (ignoring stale appointment/meeting cells for other dates)
 */
export function getEffectiveTimetableCell(
  person: FacultyUser | PrincipalUser,
  dateStr: string,
  slotId: string,
  dateOverrides?: DateTimetableOverrides,
  meetings: GroupMeeting[] = [],
  appointments: StudentAppointment[] = []
): TimetableCell {
  const slotDef = TIME_SLOTS.find((s) => s.id === slotId);
  if (slotDef?.isBreak) {
    const isLunch = slotDef.startMinutes >= 12 * 60;
    return {
      slotId,
      type: isLunch ? 'LUNCH_BREAK' : 'TEA_BREAK',
      title: isLunch ? 'Lunch Break' : 'Tea Break',
      subtitle: isLunch ? 'Midday Break' : 'Morning Recess',
    };
  }

  // Active group meetings specifically on `dateStr`
  const activeMeeting = meetings.find((m) => {
    if (m.status === 'CANCELLED' || m.date !== dateStr) return false;
    const isOrganizer = m.organizerId === person.id;
    const isParticipant = m.participantIds.includes(person.id);
    if (!isOrganizer && !isParticipant) return false;
    if (!isOrganizer && m.participantResponses?.[person.id]?.status === 'REJECTED') {
      return false;
    }
    return m.slotIds.includes(slotId);
  });

  if (activeMeeting) {
    const type =
      activeMeeting.isEmergency || activeMeeting.meetingType === 'EMERGENCY'
        ? 'EMERGENCY_MEETING'
        : activeMeeting.organizerRole === 'PRINCIPAL'
          ? 'PRINCIPAL_MEETING'
          : activeMeeting.organizerRole === 'HOD'
            ? 'HOD_MEETING'
            : 'FACULTY_MEETING';
    return {
      slotId,
      type,
      title: activeMeeting.title,
      subtitle: activeMeeting.purpose,
      room: activeMeeting.venue,
      meetingId: activeMeeting.id,
      isEmergency: Boolean(activeMeeting.isEmergency),
    };
  }

  // Accepted student appointments specifically on `dateStr`
  const acceptedAppt = appointments.find((a) => {
    if (a.facultyId !== person.id || a.date !== dateStr) return false;
    if (a.status !== 'ACCEPTED') return false;
    const parsed = parseTimeRangeToMinutes(a.timeRange);
    const sMin = a.startMinutes ?? parsed?.startMinutes;
    const eMin = a.endMinutes ?? parsed?.endMinutes;
    if (slotDef && sMin !== undefined && eMin !== undefined) {
      return sMin < slotDef.endMinutes && slotDef.startMinutes < eMin;
    }
    return a.slotIds?.includes(slotId) || a.slotId === slotId;
  });

  if (acceptedAppt) {
    return {
      slotId,
      type: 'STUDENT_MEETING',
      title: `Student: ${acceptedAppt.studentName}`,
      subtitle: `${acceptedAppt.reason} (${acceptedAppt.timeRange})`,
      room: 'cabin' in person ? person.cabin : 'Office',
      appointmentId: acceptedAppt.id,
      appointmentDate: acceptedAppt.date,
    };
  }

  // Date-specific override takes precedence over recurring weekly template
  const dateCell = dateOverrides?.[person.id]?.[dateStr]?.[slotId];
  if (dateCell) {
    // If override references a cancelled meeting or mismatched appointment date, fall back cleanly to FREE
    if (dateCell.meetingId) {
      const refM = meetings.find((m) => m.id === dateCell.meetingId);
      if (refM && (refM.status === 'CANCELLED' || refM.date !== dateStr)) {
        return { slotId, type: 'FREE', title: 'Free Period', subtitle: 'Available' };
      }
    }
    if (dateCell.type === 'STUDENT_MEETING' || dateCell.appointmentId || dateCell.appointmentDate) {
      if (dateCell.appointmentDate && dateCell.appointmentDate !== dateStr) {
        return { slotId, type: 'FREE', title: 'Free Period', subtitle: 'Available' };
      }
      if (dateCell.appointmentId) {
        const linkedAppt = appointments.find((a) => a.id === dateCell.appointmentId);
        if (linkedAppt) {
          const parsed = parseTimeRangeToMinutes(linkedAppt.timeRange);
          const sMin = linkedAppt.startMinutes ?? parsed?.startMinutes;
          const eMin = linkedAppt.endMinutes ?? parsed?.endMinutes;
          const overlapsSlot =
            slotDef && sMin !== undefined && eMin !== undefined
              ? sMin < slotDef.endMinutes && slotDef.startMinutes < eMin
              : Boolean(linkedAppt.slotIds?.includes(slotId) || linkedAppt.slotId === slotId);
          if (linkedAppt.status !== 'ACCEPTED' || linkedAppt.date !== dateStr || !overlapsSlot) {
            return { slotId, type: 'FREE', title: 'Free Period', subtitle: 'Available' };
          }
        }
      }
    }
    return dateCell;
  }

  // Recurring weekly template
  const dayName = getCalendarDayName(dateStr);
  if (dayName === 'Saturday' || dayName === 'Sunday') {
    return { slotId, type: 'FREE', title: 'Holiday', subtitle: 'Weekend' };
  }
  const baseCell = person.timetable[dayName]?.[slotId];
  if (!baseCell) {
    return { slotId, type: 'FREE', title: 'Free Period', subtitle: 'Available' };
  }

  // Never let historical or one-off appointments/meetings embedded in base template leak to other weeks
  if (baseCell.type === 'STUDENT_MEETING' && (baseCell.appointmentId || baseCell.appointmentDate)) {
    if (baseCell.appointmentDate !== dateStr) {
      return { slotId, type: 'FREE', title: 'Free Period', subtitle: 'Available' };
    }
    if (baseCell.appointmentId) {
      const linkedAppt = appointments.find((a) => a.id === baseCell.appointmentId);
      if (linkedAppt) {
        const parsed = parseTimeRangeToMinutes(linkedAppt.timeRange);
        const sMin = linkedAppt.startMinutes ?? parsed?.startMinutes;
        const eMin = linkedAppt.endMinutes ?? parsed?.endMinutes;
        const overlapsSlot =
          slotDef && sMin !== undefined && eMin !== undefined
            ? sMin < slotDef.endMinutes && slotDef.startMinutes < eMin
            : Boolean(linkedAppt.slotIds?.includes(slotId) || linkedAppt.slotId === slotId);
        if (linkedAppt.status !== 'ACCEPTED' || linkedAppt.date !== dateStr || !overlapsSlot) {
          return { slotId, type: 'FREE', title: 'Free Period', subtitle: 'Available' };
        }
      }
    }
  }
  if (baseCell.meetingId) {
    const refM = meetings.find((m) => m.id === baseCell.meetingId);
    if (!refM || refM.status === 'CANCELLED' || refM.date !== dateStr) {
      return { slotId, type: 'FREE', title: 'Free Period', subtitle: 'Available' };
    }
  }

  return baseCell;
}

export type LiveFacultyStatus = 'Free' | 'Busy' | 'Lunch Break' | 'Tea Break' | 'Unavailable';

export function getLiveStatusLabel(
  person: FacultyUser | PrincipalUser,
  appointments: StudentAppointment[],
  day?: DayOfWeek,
  slotId?: string,
  nowDate = new Date(),
  meetings: GroupMeeting[] = [],
  dateOverrides?: DateTimetableOverrides,
  explicitDate?: string
): LiveFacultyStatus {
  const wh = getPersonWorkingHours(person);
  const nowMins = getCurrentMinutesIst(nowDate);
  const todayStr = getTodayDateString(nowDate);

  // Live current status (no explicit day/slotId specified): strictly enforce IST working days & faculty working hours
  if (!day && !slotId && !explicitDate) {
    if (isTodayWeekend(nowDate) || !isWithinWorkingHours(nowDate, person)) {
      return 'Unavailable';
    }
  }

  const targetDate = explicitDate ?? (day ? getNextDateForDay(day, nowDate) : todayStr);
  if (isWeekendDate(targetDate)) {
    return 'Unavailable';
  }

  const activeDay = day ?? getDayOfWeekFromDate(targetDate);
  const activeSlotId = slotId ?? getCurrentSlotId(nowDate);
  if (!activeSlotId) {
    return 'Unavailable';
  }

  const activeSlotDef = TIME_SLOTS.find((s) => s.id === activeSlotId);
  if (!activeSlotDef) {
    return 'Unavailable';
  }

  // Enforce faculty-specific working hours for slot-level checks too
  if (!activeSlotDef.isBreak && (activeSlotDef.startMinutes < wh.startMinutes || activeSlotDef.endMinutes > wh.endMinutes)) {
    return 'Unavailable';
  }

  // On today's date in IST, once working hours have ended or a selected slot has ended, status is Unavailable
  if (targetDate === todayStr) {
    if (nowMins < wh.startMinutes || nowMins >= wh.endMinutes) {
      return 'Unavailable';
    }
    if (slotId && nowMins >= activeSlotDef.endMinutes) {
      return 'Unavailable';
    }
  }

  const cell = getEffectiveTimetableCell(
    person,
    targetDate,
    activeSlotId,
    dateOverrides,
    meetings,
    appointments
  );

  if (cell.type === 'LUNCH_BREAK') {
    return 'Lunch Break';
  }
  if (cell.type === 'TEA_BREAK') {
    return 'Tea Break';
  }

  // Check active scheduled meetings on targetDate overlapping current time or target slot
  const activeMeeting = meetings.find((m) => {
    if (m.status === 'CANCELLED' || m.date !== targetDate) return false;
    const isOrganizer = m.organizerId === person.id;
    const isParticipant = m.participantIds.includes(person.id);
    if (!isOrganizer && !isParticipant) return false;
    if (!isOrganizer && m.participantResponses?.[person.id]?.status === 'REJECTED') {
      return false;
    }
    if (!slotId && m.startMinutes !== undefined && m.endMinutes !== undefined) {
      return nowMins >= m.startMinutes && nowMins < m.endMinutes;
    }
    return m.slotIds.includes(activeSlotId);
  });
  if (activeMeeting) {
    return 'Busy';
  }

  // Check active student appointments (including PENDING holds) overlapping current time or target slot
  const overlappingAppt = appointments.find((a) => {
    if (a.facultyId !== person.id || a.date !== targetDate) return false;
    if (a.status === 'REJECTED' || a.status === 'RESCHEDULED_EMERGENCY' || a.status === 'CANCELLED') {
      return false;
    }
    const parsed = parseTimeRangeToMinutes(a.timeRange);
    const sMin = a.startMinutes ?? parsed?.startMinutes ?? activeSlotDef.startMinutes;
    const eMin = a.endMinutes ?? parsed?.endMinutes ?? activeSlotDef.endMinutes;
    if (!slotId) {
      return nowMins >= sMin && nowMins < eMin;
    }
    return sMin < activeSlotDef.endMinutes && activeSlotDef.startMinutes < eMin;
  });

  if (overlappingAppt) {
    return 'Busy';
  }

  if (cell.type === 'FREE' || cell.type === 'CANCELLED') {
    return 'Free';
  }

  if (cell.type === 'STUDENT_MEETING' && (cell.appointmentId || cell.appointmentDate)) {
    return cell.appointmentDate === targetDate ? 'Busy' : 'Free';
  }

  return 'Busy';
}

export interface ClientFreeInterval {
  startMinutes: number;
  endMinutes: number;
  durationMinutes: number;
  label: string;
  startLabel: string;
  endLabel: string;
}

function subtractClientIntervals(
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

export function getFacultyFreeIntervalsForDate(
  person: FacultyUser | PrincipalUser,
  dateStr: string,
  appointments: StudentAppointment[],
  meetings: GroupMeeting[] = [],
  nowDate = new Date(),
  dateOverrides?: DateTimetableOverrides,
  excludeAppointmentId?: string
): ClientFreeInterval[] {
  const dateCheck = validateFutureOrTodayDate(dateStr, nowDate);
  if (!dateCheck.valid || dateCheck.isHoliday || !dateCheck.workingDay) {
    return [];
  }

  const wh = getPersonWorkingHours(person);
  const blocked: Array<{ start: number; end: number }> = TIME_SLOTS.filter((s) => s.isBreak).map(
    (s) => ({ start: s.startMinutes, end: s.endMinutes })
  );

  // Block elapsed minutes today (in Asia/Kolkata)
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
  for (const slot of TIME_SLOTS) {
    if (slot.isBreak) continue;
    const cell = getEffectiveTimetableCell(
      person,
      dateStr,
      slot.id,
      dateOverrides,
      meetings,
      appointments.filter((a) => !excludeAppointmentId || a.id !== excludeAppointmentId)
    );
    if (cell.type === 'FREE' || cell.type === 'CANCELLED') continue;
    if (cell.type === 'STUDENT_MEETING' && cell.appointmentId && cell.appointmentId === excludeAppointmentId) {
      continue;
    }
    if (cell.type === 'STUDENT_MEETING' && (cell.appointmentId || cell.appointmentDate) && cell.appointmentDate !== dateStr) {
      continue;
    }
    blocked.push({ start: slot.startMinutes, end: slot.endMinutes });
  }

  // Active group meetings on dateStr (excluding meetings rejected by this person)
  for (const m of meetings) {
    if (m.status === 'CANCELLED' || m.date !== dateStr) continue;
    const isOrganizer = m.organizerId === person.id;
    const isParticipant = m.participantIds.includes(person.id);
    if (!isOrganizer && !isParticipant) continue;
    if (!isOrganizer && m.participantResponses?.[person.id]?.status === 'REJECTED') {
      continue;
    }
    let sMin = m.startMinutes;
    let eMin = m.endMinutes;
    if (sMin === undefined || eMin === undefined) {
      const parsed = parseTimeRangeToMinutes(m.timeRange);
      if (parsed) {
        sMin = parsed.startMinutes;
        eMin = parsed.endMinutes;
      } else {
        const slots = TIME_SLOTS.filter((s) => m.slotIds.includes(s.id));
        if (slots.length > 0) {
          sMin = Math.min(...slots.map((s) => s.startMinutes));
          eMin = Math.max(...slots.map((s) => s.endMinutes));
        }
      }
    }
    if (sMin !== undefined && eMin !== undefined && eMin > sMin) {
      blocked.push({ start: sMin, end: eMin });
    }
  }

  // Active student appointments on dateStr (excluding appointment being rescheduled)
  for (const a of appointments) {
    if (excludeAppointmentId && a.id === excludeAppointmentId) continue;
    if (a.facultyId !== person.id || a.date !== dateStr) continue;
    if (a.status === 'REJECTED' || a.status === 'RESCHEDULED_EMERGENCY' || a.status === 'CANCELLED') {
      continue;
    }
    const parsed = parseTimeRangeToMinutes(a.timeRange);
    const slotDef = TIME_SLOTS.find((s) => s.id === a.slotId);
    const sMin = a.startMinutes ?? parsed?.startMinutes ?? slotDef?.startMinutes;
    const eMin = a.endMinutes ?? parsed?.endMinutes ?? slotDef?.endMinutes;
    if (sMin !== undefined && eMin !== undefined && eMin > sMin) {
      blocked.push({ start: sMin, end: eMin });
    }
  }

  const free = subtractClientIntervals(
    [{ start: wh.startMinutes, end: wh.endMinutes }],
    blocked
  );

  return free.map((iv) => ({
    startMinutes: iv.start,
    endMinutes: iv.end,
    durationMinutes: iv.end - iv.start,
    startLabel: formatMinutes(iv.start),
    endLabel: formatMinutes(iv.end),
    label: `${formatMinutes(iv.start)} – ${formatMinutes(iv.end)}`,
  }));
}

export function findSuggestedFreeSlot(
  person: FacultyUser | PrincipalUser,
  preferredDate: string,
  durationMinutes: number,
  appointments: StudentAppointment[],
  meetings: GroupMeeting[] = [],
  nowDate = new Date(),
  dateOverrides?: DateTimetableOverrides,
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
    const free = getFacultyFreeIntervalsForDate(
      person,
      dateStr,
      appointments,
      meetings,
      nowDate,
      dateOverrides,
      excludeAppointmentId
    );
    const match = free.find((iv) => iv.durationMinutes > durationMinutes + 5);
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

export function validateFlexibleAppointment(params: {
  person: FacultyUser | PrincipalUser;
  dateStr: string;
  startMinutes: number;
  durationMinutes: number;
  appointments: StudentAppointment[];
  meetings?: GroupMeeting[];
  nowDate?: Date;
  dateOverrides?: DateTimetableOverrides;
  excludeAppointmentId?: string;
  allowExactFit?: boolean;
  maxDurationMinutes?: number;
}): {
  valid: boolean;
  reason?: string;
  remainingMinutes?: number;
  containingInterval?: ClientFreeInterval;
  suggestedSlot?: { date: string; day: DayOfWeek; startMinutes: number; endMinutes: number; label: string };
} {
  const {
    person,
    dateStr,
    startMinutes,
    durationMinutes,
    appointments,
    meetings = [],
    nowDate = new Date(),
    dateOverrides,
    excludeAppointmentId,
    allowExactFit = false,
    maxDurationMinutes = MAX_STUDENT_MEETING_MINUTES,
  } = params;

  const dateCheck = validateFutureOrTodayDate(dateStr, nowDate);
  if (!dateCheck.valid) {
    return { valid: false, reason: dateCheck.error ?? PAST_DATE_ERROR };
  }
  if (dateCheck.isHoliday || !dateCheck.workingDay) {
    return {
      valid: false,
      reason: `${HOLIDAY_CLASSES_MSG}. Regular faculty meetings cannot be booked on Saturdays or Sundays.`,
    };
  }
  if (!Number.isFinite(durationMinutes) || durationMinutes < 1) {
    return { valid: false, reason: 'Please enter a valid meeting duration.' };
  }
  if (durationMinutes > maxDurationMinutes) {
    return { valid: false, reason: MAX_MEETING_DURATION_ERROR };
  }

  const wh = getPersonWorkingHours(person);
  const endMinutes = startMinutes + durationMinutes;
  if (startMinutes < wh.startMinutes || endMinutes > wh.endMinutes) {
    return {
      valid: false,
      reason: `Outside ${person.name}'s official working hours (${formatMinutes(wh.startMinutes)} – ${formatMinutes(wh.endMinutes)}).`,
    };
  }

  const free = getFacultyFreeIntervalsForDate(
    person,
    dateStr,
    appointments,
    meetings,
    nowDate,
    dateOverrides,
    excludeAppointmentId
  );
  const containing = free.find((iv) => iv.startMinutes <= startMinutes && endMinutes <= iv.endMinutes);

  if (
    !containing ||
    (allowExactFit
      ? containing.durationMinutes < durationMinutes
      : containing.durationMinutes <= durationMinutes + 5 || containing.durationMinutes <= 5)
  ) {
    const suggestedSlot = findSuggestedFreeSlot(
      person,
      dateStr,
      durationMinutes,
      appointments,
      meetings,
      nowDate,
      dateOverrides,
      excludeAppointmentId
    );
    return {
      valid: false,
      reason: 'Selected slot is unavailable or conflicts with timetable/breaks/meetings. Please select another time slot.',
      remainingMinutes: containing ? containing.durationMinutes - durationMinutes : 0,
      containingInterval: containing,
      suggestedSlot,
    };
  }

  return {
    valid: true,
    remainingMinutes: containing.durationMinutes - durationMinutes,
    containingInterval: containing,
  };
}

export function isPersonFreeForSlots(
  person: FacultyUser | PrincipalUser,
  _day: DayOfWeek,
  date: string,
  slotIds: string[],
  appointments: StudentAppointment[],
  meetings: GroupMeeting[] = [],
  dateOverrides?: DateTimetableOverrides,
  nowDate = new Date(),
  excludeAppointmentId?: string
): { free: boolean; status?: 'UNAVAILABLE' | 'HOLIDAY' | 'BUSY'; reason?: string } {
  if (isWeekendDate(date)) {
    return { free: false, status: 'HOLIDAY', reason: HOLIDAY_FACULTY_MSG };
  }
  const wh = getPersonWorkingHours(person);
  const todayStr = getTodayDateString(nowDate);
  const nowMins = getCurrentMinutesIst(nowDate);

  if (date === todayStr && (nowMins < wh.startMinutes || nowMins >= wh.endMinutes)) {
    return {
      free: false,
      status: 'UNAVAILABLE',
      reason: `${person.name} is Unavailable outside official working hours (${formatMinutes(wh.startMinutes)} – ${formatMinutes(wh.endMinutes)} IST).`,
    };
  }

  for (const sId of slotIds) {
    const slotDef = TIME_SLOTS.find((s) => s.id === sId);
    if (slotDef) {
      if (slotDef.isBreak) {
        return {
          free: false,
          status: 'BUSY',
          reason: `${person.name} has ${slotDef.startMinutes >= 12 * 60 ? 'Lunch Break' : 'Tea Break'} at ${slotDef.shortLabel}`,
        };
      }
      if (slotDef.startMinutes < wh.startMinutes || slotDef.endMinutes > wh.endMinutes) {
        return {
          free: false,
          status: 'UNAVAILABLE',
          reason: `${slotDef.shortLabel} is outside ${person.name}'s working hours (${formatMinutes(wh.startMinutes)} – ${formatMinutes(wh.endMinutes)}).`,
        };
      }
      if (date === todayStr && nowMins >= slotDef.endMinutes) {
        return {
          free: false,
          status: 'UNAVAILABLE',
          reason: `Time slot ${slotDef.shortLabel} has already ended for today.`,
        };
      }
    }

    const cell = getEffectiveTimetableCell(
      person,
      date,
      sId,
      dateOverrides,
      meetings,
      appointments.filter((a) => !excludeAppointmentId || a.id !== excludeAppointmentId)
    );

    if (cell.type !== 'FREE' && cell.type !== 'CANCELLED') {
      const slotLabel = slotDef?.shortLabel ?? sId;
      return {
        free: false,
        status: 'BUSY',
        reason: `${person.name} has "${cell.title}" (${ACTIVITY_META[cell.type].label}) at ${slotLabel}`,
      };
    }

    const conflictingAppt = appointments.find((a) => {
      if (excludeAppointmentId && a.id === excludeAppointmentId) return false;
      if (
        a.facultyId !== person.id ||
        a.date !== date ||
        a.status === 'REJECTED' ||
        a.status === 'RESCHEDULED_EMERGENCY' ||
        a.status === 'CANCELLED'
      ) {
        return false;
      }
      if (slotDef && a.startMinutes !== undefined && a.endMinutes !== undefined) {
        return a.startMinutes < slotDef.endMinutes && slotDef.startMinutes < a.endMinutes;
      }
      return a.slotIds?.includes(sId) || a.slotId === sId;
    });
    if (conflictingAppt) {
      const slotLabel = slotDef?.shortLabel ?? sId;
      return {
        free: false,
        status: 'BUSY',
        reason: `${person.name} has a student appointment (${conflictingAppt.timeRange}) during ${slotLabel}`,
      };
    }
  }
  return { free: true };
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

export function isPersonFreeForInterval(
  person: FacultyUser | PrincipalUser,
  date: string,
  startMinutes: number,
  endMinutes: number,
  appointments: StudentAppointment[],
  meetings: GroupMeeting[] = [],
  dateOverrides?: DateTimetableOverrides
): { free: boolean; status?: 'HOLIDAY' | 'BUSY'; reason?: string } {
  if (isWeekendDate(date)) {
    return { free: false, status: 'HOLIDAY', reason: HOLIDAY_FACULTY_MSG };
  }

  const overlappingMtg = meetings.find((m) => {
    if (m.status === 'CANCELLED' || m.date !== date) return false;
    const isOrg = m.organizerId === person.id;
    const isPart = m.participantIds.includes(person.id);
    if (!isOrg && !isPart) return false;
    if (!isOrg && m.participantResponses?.[person.id]?.status === 'REJECTED') return false;
    const parsed = parseTimeRangeToMinutes(m.timeRange);
    const sDef = TIME_SLOTS.find((s) => s.id === m.startSlotId);
    const eDef = TIME_SLOTS.find((s) => s.id === m.endSlotId);
    const mStart = m.startMinutes ?? parsed?.startMinutes ?? sDef?.startMinutes;
    const mEnd = m.endMinutes ?? parsed?.endMinutes ?? eDef?.endMinutes;
    if (mStart === undefined || mEnd === undefined) return false;
    return mStart < endMinutes && startMinutes < mEnd;
  });

  if (overlappingMtg) {
    return {
      free: false,
      status: 'BUSY',
      reason: `${person.name} has "${overlappingMtg.title}" (${overlappingMtg.timeRange})`,
    };
  }

  const overlappingAppt = appointments.find((a) => {
    if (
      a.facultyId !== person.id ||
      a.date !== date ||
      a.status === 'REJECTED' ||
      a.status === 'RESCHEDULED_EMERGENCY' ||
      a.status === 'CANCELLED'
    ) {
      return false;
    }
    const parsed = parseTimeRangeToMinutes(a.timeRange);
    const sDef = TIME_SLOTS.find((s) => s.id === a.slotId);
    const aStart = a.startMinutes ?? parsed?.startMinutes ?? sDef?.startMinutes;
    const aEnd = a.endMinutes ?? parsed?.endMinutes ?? sDef?.endMinutes;
    if (aStart === undefined || aEnd === undefined) return false;
    return aStart < endMinutes && startMinutes < aEnd;
  });

  if (overlappingAppt) {
    return {
      free: false,
      status: 'BUSY',
      reason: `${person.name} has a student appointment (${overlappingAppt.timeRange})`,
    };
  }

  const touchingSlots = getSlotsTouchingInterval(startMinutes, endMinutes);
  for (const slotDef of touchingSlots) {
    const cell = getEffectiveTimetableCell(
      person,
      date,
      slotDef.id,
      dateOverrides,
      meetings,
      appointments
    );
    if (cell.type !== 'FREE' && cell.type !== 'CANCELLED') {
      return {
        free: false,
        status: 'BUSY',
        reason: `${person.name} has "${cell.title}" (${ACTIVITY_META[cell.type].label}) at ${slotDef.shortLabel}`,
      };
    }
  }

  return { free: true };
}

export function cloneTimetable(tt: WeeklyTimetable): WeeklyTimetable {
  const copy = {} as WeeklyTimetable;
  for (const day of DAYS_OF_WEEK) {
    copy[day] = {};
    for (const slot of TIME_SLOTS) {
      const cell = tt[day]?.[slot.id];
      if (slot.isBreak) {
        const isLunch = slot.startMinutes >= 12 * 60;
        copy[day][slot.id] = {
          slotId: slot.id,
          type: isLunch ? 'LUNCH_BREAK' : 'TEA_BREAK',
          title: isLunch ? 'Lunch Break' : 'Tea Break',
          subtitle: isLunch ? 'Midday Break' : 'Morning Recess',
        };
      } else if (cell && !(slot.availabilityOnly && cell.type === 'CLASS')) {
        copy[day][slot.id] = { ...cell };
      } else {
        copy[day][slot.id] = {
          slotId: slot.id,
          type: 'FREE',
          title: 'Free Period',
          subtitle: 'Available',
        };
      }
    }
  }
  return copy;
}

export function formatDisplayDate(dateStr: string): string {
  if (!isValidIsoDate(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  return dt.toLocaleDateString('en-IN', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatLongDate(date = new Date()): string {
  return date.toLocaleDateString('en-IN', {
    timeZone: INSTITUTION_TIMEZONE,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function getTimeBasedGreeting(date = new Date()): string {
  const hr = getIstDateParts(date).hours;
  if (hr >= 5 && hr < 12) return 'Good Morning';
  if (hr >= 12 && hr < 17) return 'Good Afternoon';
  if (hr >= 17 && hr < 21) return 'Good Evening';
  return 'Good Night';
}

export function getCountdownLabel(
  dateStr: string,
  startSlotId: string,
  startMinutesOverride?: number,
  timeRange?: string
): string {
  if (!isValidIsoDate(dateStr)) return 'Scheduled';
  const [y, m, d] = dateStr.split('-').map(Number);
  const slot = TIME_SLOTS.find((s) => s.id === startSlotId);
  const parsedRange = timeRange ? parseTimeRangeToMinutes(timeRange) : null;
  const startMins =
    startMinutesOverride ?? parsedRange?.startMinutes ?? slot?.startMinutes ?? 8 * 60 + 45;
  // Convert IST wall time to UTC epoch ms: IST is UTC+05:30 (330 minutes)
  const targetUtcMs =
    Date.UTC(y, (m || 1) - 1, d || 1, Math.floor(startMins / 60), startMins % 60) -
    330 * 60000;
  const diffMs = targetUtcMs - Date.now();
  if (diffMs <= 0) return 'In progress / Elapsed';
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 60) return `In ${diffMins} min${diffMins === 1 ? '' : 's'}`;
  const diffHrs = Math.floor(diffMins / 60);
  const remMins = diffMins % 60;
  if (diffHrs < 24) {
    return remMins > 0 ? `In ${diffHrs}h ${remMins}m` : `In ${diffHrs}h`;
  }
  const diffDays = Math.floor(diffHrs / 24);
  return `In ${diffDays} day${diffDays === 1 ? '' : 's'}`;
}

export function getMeetingSortTimestamp(
  dateStr: string,
  startSlotId: string,
  startMinutesOverride?: number,
  timeRange?: string
): number {
  if (!isValidIsoDate(dateStr)) return 0;
  const [y, m, d] = dateStr.split('-').map(Number);
  const slot = TIME_SLOTS.find((s) => s.id === startSlotId);
  const parsedRange = timeRange ? parseTimeRangeToMinutes(timeRange) : null;
  const startMins =
    startMinutesOverride ?? parsedRange?.startMinutes ?? slot?.startMinutes ?? 8 * 60 + 45;
  return (
    Date.UTC(y, (m || 1) - 1, d || 1, Math.floor(startMins / 60), startMins % 60) -
    330 * 60000
  );
}

export interface RoomSlotOccupancy {
  status: 'AVAILABLE' | 'OCCUPIED' | 'BOOKED' | 'MAINTENANCE' | 'HOLIDAY';
  source: 'NONE' | 'TIMETABLE' | 'BOOKING' | 'MAINTENANCE' | 'HOLIDAY';
  title?: string;
  section?: string;
  facultyName?: string;
  facultyId?: string;
  bookingId?: string;
  timeRange?: string;
  wasClassCancelled?: boolean;
  cancelledTitle?: string;
}

function roomMatchesCell(room: CampusRoom, cellRoom?: string): boolean {
  if (!cellRoom) return false;
  const target = cellRoom.trim().toLowerCase();
  return (
    target === room.roomNumber.trim().toLowerCase() ||
    target === room.id.trim().toLowerCase()
  );
}

export function getRoomSlotOccupancy(
  room: CampusRoom,
  day: DayOfWeek,
  date: string,
  slotId: string,
  facultyAndHods: FacultyUser[],
  roomBookings: RoomBooking[],
  principal?: PrincipalUser,
  dateOverrides?: DateTimetableOverrides
): RoomSlotOccupancy {
  const slotDef = TIME_SLOTS.find((s) => s.id === slotId);

  if (isWeekendDate(date)) {
    return {
      status: 'HOLIDAY',
      source: 'HOLIDAY',
      title: HOLIDAY_CLASSES_MSG,
      timeRange: slotDef?.label,
    };
  }

  if (
    room.currentStatus === 'MAINTENANCE' ||
    room.schedule[day]?.[slotId] === 'MAINTENANCE'
  ) {
    return {
      status: 'MAINTENANCE',
      source: 'MAINTENANCE',
      title: 'Under Maintenance',
      timeRange: slotDef?.label,
    };
  }

  const people: Array<FacultyUser | PrincipalUser> = principal
    ? [...facultyAndHods, principal]
    : facultyAndHods;

  let cancelledMatchTitle: string | undefined;

  for (const person of people) {
    const cell = dateOverrides?.[person.id]?.[date]?.[slotId] ?? person.timetable[day]?.[slotId];
    if (
      cell &&
      cell.type === 'CANCELLED' &&
      roomMatchesCell(room, cell.room)
    ) {
      cancelledMatchTitle = cell.title;
    }
    if (
      cell &&
      cell.type !== 'FREE' &&
      cell.type !== 'CANCELLED' &&
      cell.type !== 'TEA_BREAK' &&
      cell.type !== 'LUNCH_BREAK' &&
      roomMatchesCell(room, cell.room)
    ) {
      return {
        status: 'OCCUPIED',
        source: 'TIMETABLE',
        title: cell.title,
        section: cell.subtitle || room.allocatedSection,
        facultyName: person.name,
        facultyId: person.id,
        timeRange: slotDef?.label,
      };
    }
  }

  const activeBooking = roomBookings.find(
    (b) =>
      b.status === 'BOOKED' &&
      b.roomId === room.id &&
      b.date === date &&
      (b.slotIds.includes(slotId) ||
        (slotDef ? b.startMinutes < slotDef.endMinutes && slotDef.startMinutes < b.endMinutes : false))
  );

  if (activeBooking) {
    return {
      status: 'BOOKED',
      source: 'BOOKING',
      title: activeBooking.purpose,
      section: activeBooking.section,
      facultyName: activeBooking.facultyName,
      facultyId: activeBooking.facultyId,
      bookingId: activeBooking.id,
      timeRange: activeBooking.timeRange,
    };
  }

  const manualOverride = room.schedule[day]?.[slotId];
  if (manualOverride === 'RESERVED' || manualOverride === 'OCCUPIED') {
    return {
      status: manualOverride === 'RESERVED' ? 'BOOKED' : 'OCCUPIED',
      source: 'BOOKING',
      title: manualOverride === 'RESERVED' ? 'Reserved' : 'Occupied',
      section: room.allocatedSection,
      timeRange: slotDef?.label,
    };
  }

  return {
    status: 'AVAILABLE',
    source: 'NONE',
    timeRange: slotDef?.label,
    wasClassCancelled: Boolean(cancelledMatchTitle),
    cancelledTitle: cancelledMatchTitle,
  };
}

export interface RoomRangeAvailabilityResult {
  available: boolean;
  status: 'AVAILABLE' | 'OCCUPIED' | 'BOOKED' | 'MAINTENANCE' | 'HOLIDAY';
  occupancy?: RoomSlotOccupancy;
  reason?: string;
  wasClassCancelled?: boolean;
  cancelledTitle?: string;
  slotIds: string[];
  startMinutes: number;
  endMinutes: number;
  timeRange: string;
}

export function checkRoomRangeAvailability(
  room: CampusRoom,
  date: string,
  startSlotId: string,
  endSlotId: string,
  facultyAndHods: FacultyUser[],
  roomBookings: RoomBooking[],
  principal?: PrincipalUser,
  dateOverrides?: DateTimetableOverrides
): RoomRangeAvailabilityResult {
  const dateCheck = validateFutureOrTodayDate(date);
  if (!dateCheck.valid) {
    return {
      available: false,
      status: 'OCCUPIED',
      reason: dateCheck.error ?? PAST_DATE_ERROR,
      slotIds: [],
      startMinutes: 0,
      endMinutes: 0,
      timeRange: '',
    };
  }

  if (dateCheck.isHoliday || !dateCheck.workingDay) {
    return {
      available: false,
      status: 'HOLIDAY',
      reason: HOLIDAY_CLASSES_MSG,
      slotIds: [],
      startMinutes: 0,
      endMinutes: 0,
      timeRange: '',
    };
  }

  const rawSlots = getSlotRange(startSlotId, endSlotId, { includeAvailabilityOnly: false });
  const instructionalSlots = rawSlots.filter((s) => !s.isBreak);

  if (rawSlots.length === 0 || instructionalSlots.length === 0) {
    return {
      available: false,
      status: 'OCCUPIED',
      reason: 'Rooms can only be scheduled between 08:45 AM and 04:25 PM, with end time >= start time.',
      slotIds: [],
      startMinutes: 0,
      endMinutes: 0,
      timeRange: '',
    };
  }

  const day = dateCheck.workingDay;
  const startMinutes = instructionalSlots[0].startMinutes;
  const endMinutes = instructionalSlots[instructionalSlots.length - 1].endMinutes;
  const timeRange = `${instructionalSlots[0].label.split(' – ')[0]} – ${instructionalSlots[instructionalSlots.length - 1].label.split(' – ')[1]}`;
  const slotIds = instructionalSlots.map((s) => s.id);

  let wasClassCancelled = false;
  let cancelledTitle: string | undefined;

  for (const slot of instructionalSlots) {
    const occ = getRoomSlotOccupancy(
      room,
      day,
      date,
      slot.id,
      facultyAndHods,
      roomBookings,
      principal,
      dateOverrides
    );
    if (occ.wasClassCancelled) {
      wasClassCancelled = true;
      cancelledTitle = cancelledTitle ?? occ.cancelledTitle;
    }
    if (occ.status !== 'AVAILABLE') {
      const reason =
        occ.status === 'MAINTENANCE'
          ? `${room.roomNumber} is under maintenance during ${slot.shortLabel}.`
          : occ.status === 'OCCUPIED'
            ? `${room.roomNumber} is occupied at ${slot.shortLabel} by ${occ.title} (${occ.section ?? room.allocatedSection} · ${occ.facultyName}).`
            : occ.status === 'HOLIDAY'
              ? HOLIDAY_CLASSES_MSG
              : `${room.roomNumber} is already booked by ${occ.facultyName} (${occ.timeRange}).`;
      return {
        available: false,
        status: occ.status,
        occupancy: occ,
        reason,
        slotIds,
        startMinutes,
        endMinutes,
        timeRange,
      };
    }
  }

  const overlappingBooking = roomBookings.find(
    (b) =>
      b.status === 'BOOKED' &&
      b.roomId === room.id &&
      b.date === date &&
      b.startMinutes < endMinutes &&
      startMinutes < b.endMinutes
  );

  if (overlappingBooking) {
    const occ: RoomSlotOccupancy = {
      status: 'BOOKED',
      source: 'BOOKING',
      title: overlappingBooking.purpose,
      section: overlappingBooking.section,
      facultyName: overlappingBooking.facultyName,
      facultyId: overlappingBooking.facultyId,
      bookingId: overlappingBooking.id,
      timeRange: overlappingBooking.timeRange,
    };
    return {
      available: false,
      status: 'BOOKED',
      occupancy: occ,
      reason: `${room.roomNumber} is already booked by ${overlappingBooking.facultyName} (${overlappingBooking.timeRange}).`,
      slotIds,
      startMinutes,
      endMinutes,
      timeRange,
    };
  }

  return {
    available: true,
    status: 'AVAILABLE',
    wasClassCancelled,
    cancelledTitle,
    slotIds,
    startMinutes,
    endMinutes,
    timeRange,
  };
}

export function getRoomDaySchedule(
  room: CampusRoom,
  day: DayOfWeek,
  date: string,
  facultyAndHods: FacultyUser[],
  roomBookings: RoomBooking[],
  principal?: PrincipalUser,
  dateOverrides?: DateTimetableOverrides
): Array<{ slot: TimeSlotDef; occupancy: RoomSlotOccupancy }> {
  return CLASS_INSTRUCTIONAL_SLOTS.map((slot) => ({
    slot,
    occupancy: getRoomSlotOccupancy(
      room,
      day,
      date,
      slot.id,
      facultyAndHods,
      roomBookings,
      principal,
      dateOverrides
    ),
  }));
}

export function getUserRolesList(
  user?: { role?: UserRole; roles?: UserRole[] } | null
): UserRole[] {
  if (!user) return [];
  if (Array.isArray(user.roles) && user.roles.length > 0) {
    return Array.from(new Set(user.roles));
  }
  return user.role ? [user.role] : [];
}

export function hasUserRole(
  user: { role?: UserRole; roles?: UserRole[] } | null | undefined,
  role: UserRole
): boolean {
  return getUserRolesList(user).includes(role);
}

export function hasAnyUserRole(
  user: { role?: UserRole; roles?: UserRole[] } | null | undefined,
  roles: UserRole[]
): boolean {
  const assigned = getUserRolesList(user);
  return roles.some((r) => assigned.includes(r));
}

export function formatStaffRolesBadge(
  user?: { role?: UserRole; roles?: UserRole[]; department?: string | null } | null
): string {
  const roles = getUserRolesList(user);
  if (roles.includes('FACULTY') && roles.includes('HOD')) {
    return user?.department ? `Professor & HOD (${user.department})` : 'Faculty & HOD';
  }
  if (roles.includes('HOD')) {
    return user?.department ? `HOD (${user.department})` : 'HOD';
  }
  if (roles.includes('FACULTY')) {
    return 'Faculty';
  }
  if (roles.includes('PRINCIPAL')) {
    return 'Principal';
  }
  return roles[0] ?? 'User';
}

export function matchesStaffSearch(
  staff: {
    id?: string;
    auid?: string;
    name: string;
    email?: string;
    department?: string;
    designation?: string;
    subjects?: string[];
  },
  rawQuery: string
): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  const compactQ = q.replace(/\s+/g, '');
  const deptFull = getDepartmentFullName(staff.department).toLowerCase();
  const fields = [
    staff.name,
    staff.email ?? '',
    staff.auid ?? '',
    staff.id ?? '',
    staff.department ?? '',
    deptFull,
    staff.designation ?? '',
    ...(staff.subjects ?? []),
  ];
  return fields.some((field) => {
    const lower = field.toLowerCase();
    if (lower.includes(q)) return true;
    return compactQ.length > 0 && lower.replace(/\s+/g, '').includes(compactQ);
  });
}

