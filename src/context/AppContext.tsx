import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  AnyUser,
  AppNotification,
  CampusRoom,
  DateTimetableOverrides,
  DayOfWeek,
  Department,
  FacultyUser,
  GroupMeeting,
  PrincipalUser,
  RoomBooking,
  RoomBookingRequest,
  RoomStatus,
  SlotActivityType,
  StudentAppointment,
  StudentUser,
  TimetableCell,
  TimetableChangeRecord,
  UserRole,
  WorkingHoursRange,
} from '../types';
import {
  INITIAL_APPOINTMENTS,
  INITIAL_CHANGE_HISTORY,
  INITIAL_DEPARTMENTS,
  INITIAL_FACULTY_AND_HODS,
  INITIAL_MEETINGS,
  INITIAL_NOTIFICATIONS,
  INITIAL_PRINCIPAL,
  INITIAL_ROOM_BOOKINGS,
  INITIAL_ROOM_REQUESTS,
  INITIAL_ROOMS,
  INITIAL_STUDENTS,
} from '../data/institutionalData';
import {
  checkRoomRangeAvailability,
  cloneTimetable,
  formatMinutes,
  getAcademicYearFromAuid,
  getDayOfWeekFromDate,
  getDegreeFromAuid,
  getEffectiveTimetableCell,
  getNextDateForDay,
  getSlotRange,
  getSlotsTouchingInterval,
  getTodayDateString,
  getUserRolesList,
  hasAnyUserRole,
  hasUserRole,
  HOLIDAY_CLASSES_MSG,
  HOLIDAY_FACULTY_MSG,
  isPersonFreeForSlots,
  MAX_MEETING_DURATION_ERROR,
  MAX_STUDENT_MEETING_MINUTES,
  parseTimeRangeToMinutes,
  parseTimeToMinutes,
  PAST_DATE_ERROR,
  TIME_SLOTS,
  validateEmergencyMeetingDateTime,
  validateFlexibleAppointment,
  validateFutureOrTodayDate,
  validateRoomBookingDateTime,
} from '../utils/scheduleUtils';

const STORAGE_KEY = 'faculty_connect_state_v3';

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

interface PersistedState {
  departments: Department[];
  students: StudentUser[];
  facultyAndHods: FacultyUser[];
  principal: PrincipalUser;
  dateOverrides: DateTimetableOverrides;
  appointments: StudentAppointment[];
  reservedAppointmentSlots: ReservedAppointmentSlot[];
  meetings: GroupMeeting[];
  rooms: CampusRoom[];
  roomBookings: RoomBooking[];
  roomRequests: RoomBookingRequest[];
  notifications: AppNotification[];
  changeHistory: TimetableChangeRecord[];
  currentUserId: string | null;
  currentUserRole: UserRole | null;
}

const VALID_ROLES: ReadonlySet<string> = new Set([
  'STUDENT',
  'FACULTY',
  'HOD',
  'PRINCIPAL',
]);

const VALID_FACULTY_HOD_IDS = new Set(INITIAL_FACULTY_AND_HODS.map((f) => f.id));
const VALID_DEPT_CODES = new Set(INITIAL_DEPARTMENTS.map((d) => d.code));
const ISE_STUDENT_AUID_REGEX = /^AIT24BEIS(?:00[1-9]|0[1-9]\d|1\d{2}|2[0-4]\d|250)$/;
const LEGACY_STAFF_ID_MAP: Record<string, string> = {
  HOD_ISE: 'FAC_ISE_03',
  HOD_CSE: 'FAC_CSE_03',
};

function remapLegacyStaffId(id: string): string {
  return LEGACY_STAFF_ID_MAP[id] ?? id;
}

function normalizeState(parsed: PersistedState): PersistedState {
  const rawStudents = Array.isArray(parsed.students) ? parsed.students : INITIAL_STUDENTS;
  const seenStudIds = new Set<string>();
  const migratedStudents: StudentUser[] = [];
  for (const s of [...rawStudents, ...INITIAL_STUDENTS]) {
    const cleanAuid = (s.auid ?? '').trim().toUpperCase();
    if (!ISE_STUDENT_AUID_REGEX.test(cleanAuid)) continue;
    if (seenStudIds.has(s.id)) continue;
    seenStudIds.add(s.id);
    const ref = INITIAL_STUDENTS.find((rs) => rs.id === s.id || rs.auid === cleanAuid);
    migratedStudents.push({
      ...s,
      roles: ['STUDENT'],
      auid: cleanAuid,
      department: 'ISE',
      section: ref?.section ?? s.section,
      avatar: ref?.avatar ?? s.avatar ?? `/api/avatar/${s.id}.svg`,
      password: '',
    });
  }

  const migratedAppointments = Array.isArray(parsed.appointments)
    ? parsed.appointments
        .map((a) => ({
          ...a,
          facultyId: remapLegacyStaffId(a.facultyId),
        }))
        .filter((a) => VALID_FACULTY_HOD_IDS.has(a.facultyId))
    : INITIAL_APPOINTMENTS;

  const existingRooms = Array.isArray(parsed.rooms) ? parsed.rooms : INITIAL_ROOMS;
  const existingIds = new Set(existingRooms.map((r) => r.id));
  const mergedRooms: CampusRoom[] = [
    ...existingRooms.map((r) => {
      const ref = INITIAL_ROOMS.find((ir) => ir.id === r.id);
      return {
        ...r,
        department: ref?.department ?? r.department,
        block: ref?.block ?? r.block ?? `${r.department} Block`,
        allocatedSection: ref?.allocatedSection ?? r.allocatedSection ?? `${r.department}-A`,
        instructorId: ref?.instructorId ?? remapLegacyStaffId(r.instructorId),
        currentStatus:
          r.id === 'MECH-L105' && !r.allocatedSection ? 'FREE' : r.currentStatus,
      };
    }),
    ...INITIAL_ROOMS.filter((ir) => !existingIds.has(ir.id)),
  ];

  const validRole =
    parsed.currentUserRole && VALID_ROLES.has(parsed.currentUserRole)
      ? parsed.currentUserRole
      : null;

  const existingDepts = Array.isArray(parsed.departments) ? parsed.departments : INITIAL_DEPARTMENTS;
  const filteredDepts = existingDepts.filter((d) => VALID_DEPT_CODES.has(d.code));
  const deptCodes = new Set(filteredDepts.map((d) => d.code));
  const mergedDepartments: Department[] = [
    ...filteredDepts.map((d) => {
      const ref = INITIAL_DEPARTMENTS.find((id) => id.code === d.code);
      return ref ? { ...d, name: ref.name, hodId: ref.hodId, building: ref.building } : d;
    }),
    ...INITIAL_DEPARTMENTS.filter((d) => !deptCodes.has(d.code)),
  ];

  const existingFac = Array.isArray(parsed.facultyAndHods) ? parsed.facultyAndHods : INITIAL_FACULTY_AND_HODS;
  const mergedFacMap = new Map<string, FacultyUser>();
  const seenEmails = new Set<string>();
  for (const rawFac of existingFac) {
    const canonicalId = remapLegacyStaffId(rawFac.id);
    if (!VALID_FACULTY_HOD_IDS.has(canonicalId)) continue;
    const ref = INITIAL_FACULTY_AND_HODS.find((rf) => rf.id === canonicalId);
    const emailKey = (ref?.email ?? rawFac.email ?? '').trim().toLowerCase();
    const existing = mergedFacMap.get(canonicalId);
    if (existing) {
      const combinedRoles = Array.from(
        new Set<UserRole>([
          ...getUserRolesList(existing),
          ...getUserRolesList(rawFac),
          ...getUserRolesList(ref),
        ])
      );
      const mergedTt = cloneTimetable(existing.timetable);
      for (const [day, slots] of Object.entries(rawFac.timetable ?? {})) {
        const dKey = day as DayOfWeek;
        for (const [sId, cell] of Object.entries(slots ?? {})) {
          const cur = mergedTt[dKey]?.[sId];
          if ((!cur || cur.type === 'FREE') && cell && cell.type !== 'FREE') {
            mergedTt[dKey][sId] = cell;
          }
        }
      }
      mergedFacMap.set(canonicalId, {
        ...existing,
        roles: combinedRoles,
        designation: ref?.designation ?? existing.designation,
        subjects: Array.from(new Set([...(existing.subjects ?? []), ...(rawFac.subjects ?? []), ...(ref?.subjects ?? [])])),
        assignedSections: Array.from(
          new Set([...(existing.assignedSections ?? []), ...(rawFac.assignedSections ?? []), ...(ref?.assignedSections ?? [])])
        ),
        timetable: mergedTt,
      });
      continue;
    }
    if (emailKey && seenEmails.has(emailKey)) continue;
    if (emailKey) seenEmails.add(emailKey);
    const roles = Array.from(
      new Set<UserRole>([...getUserRolesList(ref), ...getUserRolesList(rawFac)])
    );
    mergedFacMap.set(canonicalId, {
      ...rawFac,
      id: canonicalId,
      role: ref?.role ?? rawFac.role,
      roles: roles.length > 0 ? roles : [rawFac.role],
      name: ref?.name ?? rawFac.name,
      auid: ref?.auid ?? rawFac.auid,
      department: ref?.department ?? rawFac.department,
      phone: rawFac.phone ?? ref?.phone ?? '+91 98450 00000',
      email: ref?.email ?? rawFac.email,
      designation: ref?.designation ?? (rawFac.designation || rawFac.role),
      password: '',
      avatar: ref?.avatar ?? rawFac.avatar,
      subjects: Array.from(new Set([...(rawFac.subjects ?? []), ...(ref?.subjects ?? [])])),
      assignedSections: rawFac.assignedSections ?? ref?.assignedSections,
      timetable: cloneTimetable(rawFac.timetable),
    });
  }
  for (const rf of INITIAL_FACULTY_AND_HODS) {
    if (!mergedFacMap.has(rf.id)) {
      mergedFacMap.set(rf.id, rf);
    }
  }
  const mergedFacultyAndHods = Array.from(mergedFacMap.values());

  const apptIds = new Set(migratedAppointments.map((a) => a.id));
  const mergedAppointments: StudentAppointment[] = [
    ...migratedAppointments,
    ...INITIAL_APPOINTMENTS.filter((a) => !apptIds.has(a.id)),
  ];

  const existingMeetings = (Array.isArray(parsed.meetings) ? parsed.meetings : INITIAL_MEETINGS).map(
    (m) => {
      const remappedResponses: GroupMeeting['participantResponses'] = m.participantResponses
        ? {}
        : undefined;
      if (m.participantResponses && remappedResponses) {
        for (const [k, v] of Object.entries(m.participantResponses)) {
          remappedResponses[remapLegacyStaffId(k)] = v;
        }
      }
      return {
        ...m,
        organizerId: remapLegacyStaffId(m.organizerId),
        cancelledBy: m.cancelledBy ? remapLegacyStaffId(m.cancelledBy) : undefined,
        participantIds: Array.from(new Set((m.participantIds ?? []).map(remapLegacyStaffId))),
        participantResponses: remappedResponses,
      };
    }
  );
  const mtgIds = new Set(existingMeetings.map((m) => m.id));
  const mergedMeetings: GroupMeeting[] = [
    ...existingMeetings,
    ...INITIAL_MEETINGS.filter((m) => !mtgIds.has(m.id)),
  ];

  const existingNotifs = (
    Array.isArray(parsed.notifications) ? parsed.notifications : INITIAL_NOTIFICATIONS
  ).map((n) => ({
    ...n,
    recipientId: remapLegacyStaffId(n.recipientId),
  }));
  const notifIds = new Set(existingNotifs.map((n) => n.id));
  const mergedNotifs: AppNotification[] = [
    ...existingNotifs,
    ...INITIAL_NOTIFICATIONS.filter((n) => !notifIds.has(n.id)),
  ];

  const existingHistory = (
    Array.isArray(parsed.changeHistory) ? parsed.changeHistory : INITIAL_CHANGE_HISTORY
  ).map((h) => ({
    ...h,
    ownerId: remapLegacyStaffId(h.ownerId),
  }));
  const histIds = new Set(existingHistory.map((h) => h.id));
  const mergedHistory: TimetableChangeRecord[] = [
    ...existingHistory,
    ...INITIAL_CHANGE_HISTORY.filter((h) => !histIds.has(h.id)),
  ];

  const migratedDateOverrides: DateTimetableOverrides = {};
  if (parsed.dateOverrides && typeof parsed.dateOverrides === 'object') {
    for (const [ownerKey, dateMap] of Object.entries(parsed.dateOverrides)) {
      const mappedOwner = remapLegacyStaffId(ownerKey);
      migratedDateOverrides[mappedOwner] = {
        ...(migratedDateOverrides[mappedOwner] ?? {}),
        ...dateMap,
      };
    }
  }

  const migratedReserved = Array.isArray(parsed.reservedAppointmentSlots)
    ? parsed.reservedAppointmentSlots.map((r) => ({
        ...r,
        facultyId: remapLegacyStaffId(r.facultyId),
      }))
    : [];

  const mergedPrincipal: PrincipalUser = {
    ...INITIAL_PRINCIPAL,
    ...parsed.principal,
    roles: ['PRINCIPAL'],
    name: INITIAL_PRINCIPAL.name,
    email: INITIAL_PRINCIPAL.email,
    phone: parsed.principal?.phone ?? INITIAL_PRINCIPAL.phone,
    password: '',
    timetable: cloneTimetable(parsed.principal?.timetable ?? INITIAL_PRINCIPAL.timetable),
  };

  return {
    departments: mergedDepartments,
    students: migratedStudents,
    facultyAndHods: mergedFacultyAndHods,
    principal: mergedPrincipal,
    dateOverrides: migratedDateOverrides,
    appointments: mergedAppointments,
    reservedAppointmentSlots: migratedReserved,
    meetings: mergedMeetings,
    rooms: mergedRooms,
    roomBookings: Array.isArray(parsed.roomBookings)
      ? parsed.roomBookings.map((b) => ({ ...b, facultyId: remapLegacyStaffId(b.facultyId) }))
      : INITIAL_ROOM_BOOKINGS,
    roomRequests: Array.isArray(parsed.roomRequests)
      ? parsed.roomRequests.map((r) => ({ ...r, requesterId: remapLegacyStaffId(r.requesterId) }))
      : INITIAL_ROOM_REQUESTS,
    notifications: mergedNotifs,
    changeHistory: mergedHistory,
    currentUserId:
      validRole && parsed.currentUserId ? remapLegacyStaffId(parsed.currentUserId) : null,
    currentUserRole: validRole,
  };
}

function getInitialState(): PersistedState {
  try {
    localStorage.removeItem('faculty_connect_state_v2');
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PersistedState;
      if (parsed && Array.isArray(parsed.facultyAndHods) && parsed.principal) {
        return normalizeState(parsed);
      }
    }
  } catch {
    // Fallback to clean initial dataset
  }
  return {
    departments: INITIAL_DEPARTMENTS,
    students: INITIAL_STUDENTS,
    facultyAndHods: INITIAL_FACULTY_AND_HODS,
    principal: INITIAL_PRINCIPAL,
    dateOverrides: {},
    appointments: INITIAL_APPOINTMENTS,
    reservedAppointmentSlots: [],
    meetings: INITIAL_MEETINGS,
    rooms: INITIAL_ROOMS,
    roomBookings: INITIAL_ROOM_BOOKINGS,
    roomRequests: INITIAL_ROOM_REQUESTS,
    notifications: INITIAL_NOTIFICATIONS,
    changeHistory: INITIAL_CHANGE_HISTORY,
    currentUserId: null,
    currentUserRole: null,
  };
}

export interface BookAppointmentInput {
  facultyId: string;
  day?: DayOfWeek;
  date: string;
  slotId?: string;
  subSlotId?: string;
  timeRange?: string;
  startMinutes?: number;
  endMinutes?: number;
  durationMinutes?: number;
  reason: string;
}

export interface BookRoomInput {
  roomId: string;
  date: string;
  startSlotId: string;
  endSlotId: string;
  section: string;
  purpose: string;
  description?: string;
}

export interface CreateMeetingInput {
  title: string;
  purpose: string;
  description?: string;
  participantIds: string[];
  date: string;
  startSlotId: string;
  endSlotId: string;
  venue: string;
}

export interface ScheduleEmergencyMeetingInput {
  title: string;
  department: string;
  participantIds: string[];
  date: string;
  startSlotId?: string;
  endSlotId?: string;
  startTime?: string;
  endTime?: string;
  startMinutes?: number;
  endMinutes?: number;
  emergencyReason: string;
  description?: string;
  venue?: string;
  confirmOverride?: boolean;
}

export interface EmergencyConflictItem {
  personId: string;
  personName: string;
  slotLabel: string;
  activityTitle: string;
  activityType: SlotActivityType;
  isEmergencyOverlap?: boolean;
}

export interface EmergencyActionResult extends ActionResult {
  needsConfirmation?: boolean;
  hasEmergencyOverlap?: boolean;
  conflicts?: EmergencyConflictItem[];
  affectedAppointments?: StudentAppointment[];
}

export interface ActionResult {
  ok: boolean;
  message: string;
  suggestedSlot?: {
    date: string;
    day: DayOfWeek;
    startMinutes: number;
    endMinutes: number;
    label: string;
  };
}

export interface SlotUpdateExtraOptions {
  targetDay?: DayOfWeek;
  targetSlotId?: string;
  endSlotId?: string;
  date?: string;
  applyToRecurringTemplate?: boolean;
  participantIds?: string[];
  venue?: string;
}

export interface RescheduleAppointmentInput {
  date: string;
  startMinutes?: number;
  endMinutes?: number;
  durationMinutes?: number;
  slotId?: string;
  timeRange?: string;
  reason?: string;
}

interface AppContextValue {
  departments: Department[];
  students: StudentUser[];
  facultyList: FacultyUser[]; // users with FACULTY role
  hodList: FacultyUser[];     // users with HOD role
  facultyAndHods: FacultyUser[];
  principal: PrincipalUser;
  dateOverrides: DateTimetableOverrides;
  appointments: StudentAppointment[];
  reservedAppointmentSlots: ReservedAppointmentSlot[];
  meetings: GroupMeeting[];
  rooms: CampusRoom[];
  roomBookings: RoomBooking[];
  roomRequests: RoomBookingRequest[];
  notifications: AppNotification[];
  changeHistory: TimetableChangeRecord[];
  currentUser: AnyUser | null;
  login: (role: UserRole, identifier: string, password: string) => Promise<ActionResult>;
  switchActiveRole: (nextRole: UserRole) => Promise<ActionResult>;
  logout: () => Promise<void>;
  bookAppointment: (input: BookAppointmentInput) => Promise<ActionResult>;
  respondToAppointment: (
    appointmentId: string,
    decision: 'ACCEPTED' | 'REJECTED' | 'CANCELLED',
    facultyMessage?: string
  ) => ActionResult;
  rescheduleAppointment: (
    appointmentId: string,
    input: RescheduleAppointmentInput
  ) => Promise<ActionResult & { appointment?: StudentAppointment }>;
  updateTimetableSlot: (
    ownerId: string,
    day: DayOfWeek,
    slotId: string,
    updatedCell: Omit<TimetableCell, 'slotId'>,
    actionLabel: string,
    extra?: SlotUpdateExtraOptions
  ) => ActionResult;
  swapTimetableSlots: (
    ownerId: string,
    dayA: DayOfWeek,
    slotIdA: string,
    dayB: DayOfWeek,
    slotIdB: string
  ) => ActionResult;
  rescheduleClassSlot: (
    ownerId: string,
    fromDay: DayOfWeek,
    fromSlotId: string,
    toDay: DayOfWeek,
    toSlotId: string
  ) => ActionResult;
  createGroupMeeting: (input: CreateMeetingInput) => ActionResult;
  scheduleEmergencyMeeting: (input: ScheduleEmergencyMeetingInput) => Promise<EmergencyActionResult>;
  cancelGroupMeeting: (meetingId: string, reason?: string) => Promise<ActionResult>;
  respondToGroupMeeting: (
    meetingId: string,
    decision: 'ACCEPTED' | 'REJECTED',
    reason?: string
  ) => Promise<ActionResult & { meeting?: GroupMeeting }>;
  rescheduleGroupMeeting: (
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
    }
  ) => Promise<ActionResult>;
  bookRoomResource: (input: BookRoomInput) => Promise<ActionResult>;
  cancelRoomBooking: (bookingId: string) => Promise<ActionResult>;
  refreshBookings: () => Promise<void>;
  refreshBootstrap: () => Promise<void>;
  submitRoomRequest: (input: {
    roomId: string;
    day: DayOfWeek;
    date: string;
    slotId: string;
    reason: string;
  }) => ActionResult;
  reviewRoomRequest: (
    requestId: string,
    decision: 'APPROVED' | 'REJECTED',
    note?: string
  ) => ActionResult;
  updateRoomStatus: (
    roomId: string,
    newStatus: RoomStatus,
    day?: DayOfWeek,
    slotId?: string
  ) => void;
  addDepartment: (code: string, name: string, building: string) => ActionResult;
  markNotificationRead: (notifId: string) => void;
  markAllNotificationsRead: () => void;
  simulateReminders: () => number;
  resetDemoData: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<PersistedState>(getInitialState);
  const stateRef = useRef<PersistedState>(state);
  stateRef.current = state;
  const authTokenRef = useRef<string | null>(null);

  const apiHeaders = (extra?: Record<string, string>): Record<string, string> => {
    const headers: Record<string, string> = {
      'X-Requested-With': 'XMLHttpRequest',
      ...extra,
    };
    if (authTokenRef.current) {
      headers.Authorization = `Bearer ${authTokenRef.current}`;
    }
    return headers;
  };

  const refreshBookings = async (): Promise<void> => {
    try {
      const res = await fetch('/api/bookings', {
        credentials: 'include',
        headers: apiHeaders(),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { ok?: boolean; bookings?: RoomBooking[] };
      if (data.ok && Array.isArray(data.bookings)) {
        setState((prev) => ({
          ...prev,
          roomBookings: data.bookings!,
        }));
      }
    } catch {
      // ignore transient network errors
    }
  };

  const syncScheduleToServer = (payload: {
    timetables?: Array<{
      ownerId: string;
      ownerName: string;
      role: UserRole;
      timetable: FacultyUser['timetable'];
    }>;
    dateOverrides?: Array<{
      ownerId: string;
      date: string;
      slotId: string;
      cell: TimetableCell;
    }>;
    rooms?: Array<{
      id: string;
      currentStatus: RoomStatus;
      schedule: CampusRoom['schedule'];
    }>;
  }) => {
    void fetch('/api/schedule-state', {
      method: 'PUT',
      credentials: 'include',
      headers: apiHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    }).catch(() => {
      // ignore background sync errors
    });
  };

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage quota errors
    }
  }, [state]);

  interface ServerAuthUserPayload {
    id: string;
    auid: string | null;
    role: UserRole;
    roles?: UserRole[];
    name: string;
    department: string | null;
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
    timetable?: FacultyUser['timetable'];
  }

  const hydrateFromServer = async (authUser?: ServerAuthUserPayload): Promise<void> => {
    try {
      const res = await fetch('/api/bootstrap', {
        credentials: 'include',
        headers: apiHeaders(),
      });
      if (!res.ok) {
        await refreshBookings();
        return;
      }
      const data = (await res.json()) as {
        ok?: boolean;
        currentUser?: ServerAuthUserPayload;
        facultyAndHods?: ServerAuthUserPayload[];
        principal?: ServerAuthUserPayload | null;
        dateOverrides?: DateTimetableOverrides;
        rooms?: CampusRoom[];
        bookings?: RoomBooking[];
        appointments?: StudentAppointment[];
        reservedAppointmentSlots?: ReservedAppointmentSlot[];
        meetings?: GroupMeeting[];
        notifications?: AppNotification[];
        changeHistory?: TimetableChangeRecord[];
      };
      if (!data.ok) return;

      const resolvedUser = authUser ?? data.currentUser;
      if (!resolvedUser) return;

      setState((prev) => {
        const resolvedRoles = getUserRolesList(resolvedUser);
        let nextStudents = prev.students;
        if (resolvedRoles.includes('STUDENT')) {
          const studentAuid = resolvedUser.auid ?? resolvedUser.id;
          const mergedStudent: StudentUser = {
            id: resolvedUser.id,
            auid: studentAuid,
            password: '',
            role: 'STUDENT',
            roles: resolvedRoles.length > 0 ? resolvedRoles : ['STUDENT'],
            name: resolvedUser.name,
            department: resolvedUser.department ?? 'ISE',
            section: resolvedUser.section,
            semester: resolvedUser.semester ?? '5th Semester (Sec A)',
            academicYear: resolvedUser.academicYear ?? getAcademicYearFromAuid(studentAuid),
            degree: resolvedUser.degree ?? getDegreeFromAuid(studentAuid),
            email: resolvedUser.email ?? `${studentAuid.toLowerCase()}@acharya.ac.in`,
            phone: resolvedUser.phone ?? '+91 98450 00000',
            avatar: resolvedUser.avatar ?? `/api/avatar/${resolvedUser.id}.svg`,
          };
          nextStudents = [mergedStudent];
        } else if (prev.students.length <= 1) {
          nextStudents = INITIAL_STUDENTS;
        }

        // Merge server centralized staff profiles + multi-role arrays + timetables
        let nextFacultyAndHods = prev.facultyAndHods;
        if (Array.isArray(data.facultyAndHods) && data.facultyAndHods.length > 0) {
          const byId = new Map(prev.facultyAndHods.map((f) => [f.id, f]));
          const dedupStaff = new Map<string, FacultyUser>();
          for (const sf of data.facultyAndHods) {
            const localRef =
              byId.get(sf.id) ??
              INITIAL_FACULTY_AND_HODS.find((rf) => rf.id === sf.id);
            const sfRoles = getUserRolesList(sf);
            const mergedRoles =
              sfRoles.length > 0 ? sfRoles : getUserRolesList(localRef);
            const primaryRole: 'FACULTY' | 'HOD' =
              sf.role === 'HOD' || mergedRoles.includes('HOD') ? 'HOD' : 'FACULTY';
            dedupStaff.set(sf.id, {
              id: sf.id,
              auid: sf.auid ?? localRef?.auid ?? sf.id,
              password: '',
              role: primaryRole,
              roles: mergedRoles.length > 0 ? mergedRoles : [primaryRole],
              name: sf.name,
              designation: sf.designation ?? localRef?.designation ?? sf.role,
              department: sf.department ?? localRef?.department ?? 'ISE',
              subjects: sf.subjects ?? localRef?.subjects ?? [],
              assignedSections: sf.assignedSections ?? localRef?.assignedSections,
              cabin: sf.cabin ?? localRef?.cabin ?? 'Faculty Block',
              email: sf.email ?? localRef?.email ?? '',
              phone: sf.phone ?? localRef?.phone ?? '+91 98450 00000',
              workingHours: sf.workingHours ?? localRef?.workingHours,
              avatar:
                INITIAL_FACULTY_AND_HODS.find((rf) => rf.id === sf.id)?.avatar ??
                localRef?.avatar,
              timetable: sf.timetable
                ? cloneTimetable(sf.timetable)
                : localRef?.timetable ?? cloneTimetable(INITIAL_PRINCIPAL.timetable),
            });
          }
          nextFacultyAndHods = Array.from(dedupStaff.values());
        }

        // Merge server principal
        let nextPrincipal = prev.principal;
        if (data.principal) {
          nextPrincipal = {
            ...prev.principal,
            id: data.principal.id,
            roles: ['PRINCIPAL'],
            name: data.principal.name,
            email: data.principal.email ?? prev.principal.email,
            phone: data.principal.phone ?? prev.principal.phone,
            designation: data.principal.designation ?? prev.principal.designation,
            collegeName: data.principal.collegeName ?? prev.principal.collegeName,
            workingHours: data.principal.workingHours ?? prev.principal.workingHours,
            timetable: data.principal.timetable
              ? cloneTimetable(data.principal.timetable)
              : prev.principal.timetable,
          };
        }

        // Merge rooms & bookings
        let nextRooms = prev.rooms;
        if (Array.isArray(data.rooms) && data.rooms.length > 0) {
          const localRoomsMap = new Map(prev.rooms.map((r) => [r.id, r]));
          nextRooms = data.rooms.map((sr) => {
            const localR = localRoomsMap.get(sr.id);
            return {
              ...sr,
              equipment: localR?.equipment ?? [],
              instructorId: localR?.instructorId ?? '',
            };
          });
        }

        // Server SQLite appointments are authoritative for every role
        const nextAppointments = Array.isArray(data.appointments)
          ? data.appointments
          : prev.appointments;

        let nextMeetings = prev.meetings;
        if (Array.isArray(data.meetings)) {
          const serverMtgMap = new Map(data.meetings.map((m) => [m.id, m]));
          nextMeetings = [
            ...data.meetings,
            ...prev.meetings.filter((m) => !serverMtgMap.has(m.id)),
          ];
        }

        let nextNotifications = prev.notifications;
        if (Array.isArray(data.notifications)) {
          const serverNotifs = data.notifications;
          const serverNotifKeys = new Set(
            serverNotifs.map((n) => `${n.recipientId}|${n.title}|${n.relatedMeetingId ?? n.relatedAppointmentId ?? ''}`)
          );
          const serverNotifIds = new Set(serverNotifs.map((n) => n.id));
          nextNotifications = [
            ...serverNotifs,
            ...prev.notifications.filter(
              (n) =>
                n.category !== 'REMINDER' &&
                !serverNotifIds.has(n.id) &&
                !serverNotifKeys.has(
                  `${n.recipientId}|${n.title}|${n.relatedMeetingId ?? n.relatedAppointmentId ?? ''}`
                )
            ),
          ];
        }

        let nextHistory = prev.changeHistory;
        if (Array.isArray(data.changeHistory)) {
          const serverHistIds = new Set(data.changeHistory.map((h) => h.id));
          nextHistory = [
            ...data.changeHistory,
            ...prev.changeHistory.filter((h) => !serverHistIds.has(h.id)),
          ];
        }

        const effectiveRole =
          !authUser &&
          prev.currentUserId === resolvedUser.id &&
          prev.currentUserRole &&
          hasUserRole(resolvedUser, prev.currentUserRole)
            ? prev.currentUserRole
            : resolvedUser.role;

        return {
          ...prev,
          students: nextStudents,
          facultyAndHods: nextFacultyAndHods,
          principal: nextPrincipal,
          dateOverrides: data.dateOverrides ?? prev.dateOverrides,
          rooms: nextRooms,
          roomBookings: Array.isArray(data.bookings) ? data.bookings : prev.roomBookings,
          appointments: nextAppointments,
          reservedAppointmentSlots: Array.isArray(data.reservedAppointmentSlots)
            ? data.reservedAppointmentSlots
            : prev.reservedAppointmentSlots,
          meetings: nextMeetings,
          notifications: nextNotifications,
          changeHistory: nextHistory,
          currentUserId: resolvedUser.id,
          currentUserRole: effectiveRole,
        };
      });
    } catch {
      await refreshBookings();
    }
  };

  const refreshBootstrap = async (): Promise<void> => {
    if (!stateRef.current.currentUserId) return;
    await hydrateFromServer();
  };

  // Restore server session and fetch authoritative directory & bookings from SQLite on startup
  useEffect(() => {
    let cancelled = false;
    const bootstrapSession = async () => {
      try {
        const res = await fetch('/api/auth/me', {
          credentials: 'include',
          headers: apiHeaders(),
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          authenticated?: boolean;
          user?: ServerAuthUserPayload;
          token?: string;
        };
        if (cancelled) return;
        if (data.authenticated && data.user) {
          authTokenRef.current = data.token ?? null;
          setState((prev) => ({
            ...prev,
            currentUserId: data.user!.id,
            currentUserRole: data.user!.role,
          }));
          await hydrateFromServer(data.user);
        } else {
          authTokenRef.current = null;
          setState((prev) =>
            prev.currentUserId
              ? { ...prev, currentUserId: null, currentUserRole: null }
              : prev
          );
        }
      } catch {
        // ignore startup check error
      }
    };
    void bootstrapSession();
    return () => {
      cancelled = true;
    };
  }, []);

  // Keep shared bookings, appointments & timetables synchronized live with SQLite across tabs and sessions
  useEffect(() => {
    const syncFromServerIfSignedIn = () => {
      if (stateRef.current.currentUserId) {
        void hydrateFromServer();
      }
    };
    const handleStorageSync = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        if (stateRef.current.currentUserId) {
          void hydrateFromServer();
        }
      }
    };
    const handleFocus = () => {
      syncFromServerIfSignedIn();
    };
    const handleVisibility = () => {
      if (!document.hidden) {
        syncFromServerIfSignedIn();
      }
    };
    const intervalId = window.setInterval(() => {
      if (!document.hidden && stateRef.current.currentUserId) {
        void hydrateFromServer();
      }
    }, 5000);

    window.addEventListener('storage', handleStorageSync);
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('storage', handleStorageSync);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  const currentUser: AnyUser | null = (() => {
    if (!state.currentUserId || !state.currentUserRole) return null;
    if (state.currentUserRole === 'STUDENT') {
      const stu = state.students.find((s) => s.id === state.currentUserId);
      return stu ? { ...stu, roles: stu.roles ?? ['STUDENT'] } : null;
    }
    if (state.currentUserRole === 'FACULTY' || state.currentUserRole === 'HOD') {
      const staff = state.facultyAndHods.find((f) => f.id === state.currentUserId);
      if (!staff) return null;
      const assignedRoles = getUserRolesList(staff);
      const activeRole: 'FACULTY' | 'HOD' =
        state.currentUserRole === 'HOD' && assignedRoles.includes('HOD')
          ? 'HOD'
          : assignedRoles.includes('FACULTY')
            ? 'FACULTY'
            : 'HOD';
      return {
        ...staff,
        role: activeRole,
        roles: assignedRoles.length > 0 ? assignedRoles : [activeRole],
      };
    }
    if (state.currentUserRole === 'PRINCIPAL') {
      return state.principal.id === state.currentUserId
        ? { ...state.principal, roles: ['PRINCIPAL'] }
        : null;
    }
    return null;
  })();

  const login = async (
    role: UserRole,
    identifier: string,
    password: string
  ): Promise<ActionResult> => {
    const cleanId =
      role === 'STUDENT' ? identifier.trim().toUpperCase() : identifier.trim().toLowerCase();

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ role, identifier: cleanId, password }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        message?: string;
        token?: string;
        user?: ServerAuthUserPayload;
      };

      if (!res.ok || !data.ok || !data.user) {
        return { ok: false, message: data.message ?? 'Invalid credentials.' };
      }

      authTokenRef.current = data.token ?? null;
      await hydrateFromServer(data.user);
      return { ok: true, message: data.message ?? `Welcome back, ${data.user.name}` };
    } catch {
      return { ok: false, message: 'Unable to reach authentication server. Please retry.' };
    }
  };

  const switchActiveRole = async (nextRole: UserRole): Promise<ActionResult> => {
    if (!currentUser) {
      return { ok: false, message: 'Sign in required.' };
    }
    if (!hasUserRole(currentUser, nextRole)) {
      return { ok: false, message: 'Your account is not assigned the selected role.' };
    }
    try {
      const res = await fetch('/api/auth/switch-role', {
        method: 'POST',
        credentials: 'include',
        headers: apiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ role: nextRole }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        message?: string;
        token?: string;
        user?: ServerAuthUserPayload;
      };
      if (!res.ok || !data.ok || !data.user) {
        return { ok: false, message: data.message ?? 'Unable to switch role view.' };
      }
      authTokenRef.current = data.token ?? null;
      setState((prev) => ({
        ...prev,
        currentUserRole: data.user!.role,
      }));
      await hydrateFromServer(data.user);
      return {
        ok: true,
        message: `Switched to ${nextRole === 'HOD' ? 'HOD Dashboard' : 'Faculty Dashboard'} view.`,
      };
    } catch {
      return { ok: false, message: 'Unable to reach server while switching role view.' };
    }
  };

  const logout = async () => {
    authTokenRef.current = null;
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers: apiHeaders(),
      });
    } catch {
      // ignore logout network error
    }
    setState((prev) => ({ ...prev, currentUserId: null, currentUserRole: null }));
  };

  const bookAppointment = async (input: BookAppointmentInput): Promise<ActionResult> => {
    if (!currentUser || currentUser.role !== 'STUDENT') {
      return { ok: false, message: 'Only students can submit faculty appointment requests.' };
    }
    const dateCheck = validateFutureOrTodayDate(input.date);
    if (!dateCheck.valid) {
      return { ok: false, message: dateCheck.error ?? PAST_DATE_ERROR };
    }
    if (dateCheck.isHoliday || !dateCheck.workingDay) {
      return {
        ok: false,
        message: `${HOLIDAY_CLASSES_MSG}. Regular faculty meetings cannot be booked on Saturdays or Sundays.`,
      };
    }

    const faculty = state.facultyAndHods.find((f) => f.id === input.facultyId);
    if (!faculty) {
      return { ok: false, message: 'Selected faculty member not found.' };
    }

    if (!input.reason.trim()) {
      return { ok: false, message: 'Please enter the reason for meeting the faculty.' };
    }

    if (
      typeof input.durationMinutes === 'number' &&
      Math.round(input.durationMinutes) > MAX_STUDENT_MEETING_MINUTES
    ) {
      return { ok: false, message: MAX_MEETING_DURATION_ERROR };
    }

    let reqStart = input.startMinutes;
    let reqEnd = input.endMinutes;
    if ((reqStart === undefined || reqEnd === undefined) && input.durationMinutes !== undefined && reqStart !== undefined) {
      reqEnd = reqStart + input.durationMinutes;
    }
    if ((reqStart === undefined || reqEnd === undefined) && input.timeRange) {
      const parsed = parseTimeRangeToMinutes(input.timeRange);
      if (parsed) {
        reqStart = parsed.startMinutes;
        reqEnd = parsed.endMinutes;
      }
    }
    if (reqStart === undefined || reqEnd === undefined || reqEnd <= reqStart) {
      return { ok: false, message: 'Please select a valid meeting start time and duration.' };
    }

    const durationMinutes = reqEnd - reqStart;
    if (durationMinutes > MAX_STUDENT_MEETING_MINUTES) {
      return { ok: false, message: MAX_MEETING_DURATION_ERROR };
    }
    // Combine appointments + reservedAppointmentSlots from other students to ensure accurate client check
    const combinedAppts: StudentAppointment[] = [
      ...state.appointments,
      ...state.reservedAppointmentSlots
        .filter((r) => r.facultyId === faculty.id && r.date === input.date)
        .filter((r) => !state.appointments.some((a) => a.facultyId === r.facultyId && a.date === r.date && a.subSlotId === r.subSlotId))
        .map((r, idx) => ({
          id: `RSV-${idx}`,
          studentId: 'RESERVED',
          studentName: 'Reserved',
          studentAuid: 'RESERVED',
          studentDepartment: faculty.department,
          facultyId: r.facultyId,
          facultyName: faculty.name,
          facultyDepartment: faculty.department,
          day: dateCheck.workingDay!,
          date: r.date,
          slotId: r.slotId,
          subSlotId: r.subSlotId,
          slotIds: r.slotIds,
          startMinutes: r.startMinutes,
          endMinutes: r.endMinutes,
          timeRange: r.timeRange ?? '',
          reason: 'Reserved',
          status: 'PENDING' as const,
          createdAt: '',
        })),
    ];

    const check = validateFlexibleAppointment({
      person: faculty,
      dateStr: input.date,
      startMinutes: reqStart,
      durationMinutes,
      appointments: combinedAppts,
      meetings: state.meetings,
      dateOverrides: state.dateOverrides,
    });

    if (!check.valid) {
      return {
        ok: false,
        message: check.reason ?? 'Insufficient available time. Please select another time slot.',
        suggestedSlot: check.suggestedSlot,
      };
    }

    const touchingSlots = getSlotsTouchingInterval(reqStart, reqEnd);
    const primarySlotId = input.slotId && touchingSlots.some((s) => s.id === input.slotId)
      ? input.slotId
      : touchingSlots[0]?.id ?? 'S1';
    const subSlotId = input.subSlotId ?? `FLEX_${reqStart}_${reqEnd}`;
    const resolvedTimeRange = `${formatMinutes(reqStart)} – ${formatMinutes(reqEnd)}`;

    try {
      const res = await fetch('/api/appointments', {
        method: 'POST',
        credentials: 'include',
        headers: apiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          facultyId: input.facultyId,
          date: input.date,
          slotId: primarySlotId,
          subSlotId,
          timeRange: resolvedTimeRange,
          startMinutes: reqStart,
          endMinutes: reqEnd,
          durationMinutes,
          reason: input.reason.trim(),
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        appointment?: StudentAppointment;
        message?: string;
        suggestedSlot?: ActionResult['suggestedSlot'];
      };

      if (!res.ok || !data.ok || !data.appointment) {
        return {
          ok: false,
          message: data.message ?? 'Unable to submit appointment request.',
          suggestedSlot: data.suggestedSlot,
        };
      }

      const savedAppt = data.appointment;
      const newNotif: AppNotification = {
        id: `NOTIF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        recipientId: faculty.id,
        title: `New Appointment Request: ${currentUser.name}`,
        message: `${currentUser.name} (${currentUser.auid}) requested a ${durationMinutes}-min meeting on ${savedAppt.day}, ${input.date} (${resolvedTimeRange}) — "${input.reason.trim()}".`,
        category: 'APPOINTMENT',
        read: false,
        createdAt: new Date().toISOString(),
        meta: `${savedAppt.day}, ${input.date} · ${resolvedTimeRange}`,
        relatedAppointmentId: savedAppt.id,
      };

      setState((prev) => ({
        ...prev,
        appointments: [savedAppt, ...prev.appointments.filter((a) => a.id !== savedAppt.id)],
        reservedAppointmentSlots: [
          ...prev.reservedAppointmentSlots,
          {
            facultyId: faculty.id,
            date: input.date,
            slotId: primarySlotId,
            subSlotId,
            slotIds: savedAppt.slotIds,
            startMinutes: reqStart,
            endMinutes: reqEnd,
            timeRange: resolvedTimeRange,
          },
        ],
        notifications: [newNotif, ...prev.notifications],
      }));

      return {
        ok: true,
        message:
          data.message ??
          `Appointment request sent to ${faculty.name} for ${resolvedTimeRange}. Status: PENDING.`,
      };
    } catch {
      return {
        ok: false,
        message: 'Unable to submit appointment request. Please retry.',
      };
    }
  };

  const respondToAppointment = (
    appointmentId: string,
    decision: 'ACCEPTED' | 'REJECTED' | 'CANCELLED',
    facultyMessage?: string
  ): ActionResult => {
    const appt = state.appointments.find((a) => a.id === appointmentId);
    if (!appt) return { ok: false, message: 'Appointment not found.' };

    const msgTrimmed = facultyMessage?.trim() ?? '';
    if (decision === 'CANCELLED' && !msgTrimmed) {
      return {
        ok: false,
        message: 'Cancellation reason is mandatory. Please provide a reason.',
      };
    }

    const updatedAppointments = state.appointments.map((a) =>
      a.id === appointmentId
        ? {
            ...a,
            status: decision,
            facultyMessage: msgTrimmed || a.facultyMessage,
            cancelledAt: decision === 'CANCELLED' ? new Date().toISOString() : a.cancelledAt,
            cancellationReason:
              decision === 'CANCELLED' ? msgTrimmed || a.cancellationReason : a.cancellationReason,
          }
        : a
    );

    const targetFaculty = state.facultyAndHods.find((f) => f.id === appt.facultyId);
    const slotIdsToTouch = appt.slotIds && appt.slotIds.length > 0 ? appt.slotIds : [appt.slotId];
    const nextDateOverrides: DateTimetableOverrides = { ...state.dateOverrides };

    // Remove any existing override entries for this appointmentId
    const removeApptFromOverrides = (facId: string, aId: string) => {
      const facMap = nextDateOverrides[facId];
      if (!facMap) return;
      const updatedFacMap: Record<string, Record<string, TimetableCell>> = {};
      for (const [dKey, slotsMap] of Object.entries(facMap)) {
        const cleanedSlots: Record<string, TimetableCell> = {};
        for (const [sKey, cell] of Object.entries(slotsMap)) {
          if (cell.appointmentId !== aId) {
            cleanedSlots[sKey] = cell;
          }
        }
        if (Object.keys(cleanedSlots).length > 0) {
          updatedFacMap[dKey] = cleanedSlots;
        }
      }
      nextDateOverrides[facId] = updatedFacMap;
    };

    removeApptFromOverrides(appt.facultyId, appt.id);

    let extraChangeRec: TimetableChangeRecord | null = null;
    if (decision === 'ACCEPTED') {
      const facDates = { ...(nextDateOverrides[appt.facultyId] ?? {}) };
      const dateSlots = { ...(facDates[appt.date] ?? {}) };
      for (const sId of slotIdsToTouch) {
        dateSlots[sId] = {
          slotId: sId,
          type: 'STUDENT_MEETING',
          title: `Student: ${appt.studentName}`,
          subtitle: `${appt.timeRange} · ${appt.date}`,
          description: appt.reason,
          room: targetFaculty?.cabin,
          appointmentId: appt.id,
          appointmentDate: appt.date,
        };
      }
      facDates[appt.date] = dateSlots;
      nextDateOverrides[appt.facultyId] = facDates;

      if (targetFaculty) {
        const slotLabel = TIME_SLOTS.find((s) => s.id === appt.slotId)?.label ?? appt.slotId;
        extraChangeRec = {
          id: `CHG-${Date.now().toString().slice(-5)}`,
          ownerId: targetFaculty.id,
          ownerName: targetFaculty.name,
          ownerRole: targetFaculty.role,
          department: targetFaculty.department,
          day: appt.day,
          slotId: appt.slotId,
          slotLabel,
          action: 'Student Meeting Accepted',
          previousState: 'Free',
          newState: `Student Meeting: ${appt.studentName} (${appt.timeRange})`,
          affectedAppointmentsCount: 1,
          timestamp: new Date().toISOString(),
        };
      }
    }

    const notifRecipient =
      decision === 'CANCELLED' && currentUser?.id === appt.studentId ? appt.facultyId : appt.studentId;
    const notifForRecipient: AppNotification = {
      id: `NOTIF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      recipientId: notifRecipient,
      title:
        decision === 'ACCEPTED'
          ? 'Appointment Approved'
          : decision === 'CANCELLED'
            ? 'Appointment Cancelled'
            : 'Appointment Declined',
      message:
        decision === 'ACCEPTED'
          ? `${appt.facultyName} confirmed your meeting on ${appt.day}, ${appt.date} (${appt.timeRange}).${msgTrimmed ? ` Note: "${msgTrimmed}"` : ''}`
          : decision === 'CANCELLED'
            ? `The meeting scheduled for ${appt.day}, ${appt.date} (${appt.timeRange}) was cancelled by ${currentUser?.name ?? 'User'}. Reason: "${msgTrimmed}"`
            : `${appt.facultyName} could not approve your request for ${appt.day}, ${appt.date} (${appt.timeRange}).${msgTrimmed ? ` Reason: "${msgTrimmed}"` : ' The slot has been released.'}`,
      category: 'APPOINTMENT',
      read: false,
      createdAt: new Date().toISOString(),
      meta: `${appt.date} · ${appt.timeRange}`,
      relatedAppointmentId: appt.id,
    };

    setState((prev) => ({
      ...prev,
      dateOverrides: nextDateOverrides,
      appointments: updatedAppointments,
      reservedAppointmentSlots:
        decision === 'REJECTED' || decision === 'CANCELLED'
          ? prev.reservedAppointmentSlots.filter(
              (r) => !(r.facultyId === appt.facultyId && r.date === appt.date && r.subSlotId === appt.subSlotId)
            )
          : prev.reservedAppointmentSlots,
      notifications: [
        notifForRecipient,
        ...prev.notifications.filter(
          (n) =>
            !(
              (decision === 'REJECTED' || decision === 'CANCELLED') &&
              n.category === 'REMINDER' &&
              n.relatedAppointmentId === appointmentId
            )
        ),
      ],
      changeHistory: extraChangeRec ? [extraChangeRec, ...prev.changeHistory] : prev.changeHistory,
    }));

    void fetch(`/api/appointments/${encodeURIComponent(appointmentId)}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: apiHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        decision,
        facultyMessage: msgTrimmed || undefined,
      }),
    })
      .then(() => {
        void refreshBootstrap();
      })
      .catch(() => {
        void refreshBootstrap();
      });

    return {
      ok: true,
      message:
        decision === 'ACCEPTED'
          ? `Accepted meeting with ${appt.studentName}. Slot ${appt.timeRange} is now scheduled.`
          : decision === 'CANCELLED'
            ? `Appointment cancelled and time slot released.`
            : `Declined meeting with ${appt.studentName}. Slot has been released.`,
    };
  };

  const rescheduleAppointment = async (
    appointmentId: string,
    input: RescheduleAppointmentInput
  ): Promise<ActionResult & { appointment?: StudentAppointment }> => {
    if (!currentUser || !hasAnyUserRole(currentUser, ['FACULTY', 'HOD', 'PRINCIPAL'])) {
      return { ok: false, message: 'Only Faculty, HOD, or Principal can reschedule student appointments.' };
    }
    const existing = state.appointments.find((a) => a.id === appointmentId);
    if (!existing) {
      return { ok: false, message: 'Appointment not found.' };
    }

    const dateCheck = validateFutureOrTodayDate(input.date);
    if (!dateCheck.valid) {
      return { ok: false, message: dateCheck.error ?? PAST_DATE_ERROR };
    }
    if (dateCheck.isHoliday || !dateCheck.workingDay) {
      return { ok: false, message: `${HOLIDAY_CLASSES_MSG}. Regular meetings cannot be scheduled on weekends.` };
    }

    try {
      const res = await fetch(`/api/appointments/${encodeURIComponent(appointmentId)}/reschedule`, {
        method: 'PATCH',
        credentials: 'include',
        headers: apiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          date: input.date,
          startMinutes: input.startMinutes,
          endMinutes: input.endMinutes,
          durationMinutes: input.durationMinutes,
          slotId: input.slotId,
          timeRange: input.timeRange,
          reason: input.reason?.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        appointment?: StudentAppointment;
        message?: string;
      };
      if (!res.ok || !data.ok || !data.appointment) {
        return {
          ok: false,
          message: data.message ?? 'Unable to reschedule student appointment.',
        };
      }

      const updated = data.appointment;
      const targetFaculty = state.facultyAndHods.find((f) => f.id === updated.facultyId);
      const cabinLocation = targetFaculty?.cabin ?? 'Faculty Office';
      const oldSlots = new Set(
        existing.slotIds && existing.slotIds.length > 0 ? existing.slotIds : [existing.slotId]
      );
      const nextDateOverrides: DateTimetableOverrides = { ...state.dateOverrides };
      const facMap = { ...(nextDateOverrides[updated.facultyId] ?? {}) };
      for (const [dKey, slotsMap] of Object.entries(facMap)) {
        const cleanedSlots: Record<string, TimetableCell> = {};
        for (const [sKey, cell] of Object.entries(slotsMap)) {
          const isOldLinkedCell = cell.appointmentId === updated.id;
          const isOrphanedOldStudentCell =
            dKey === existing.date &&
            oldSlots.has(sKey) &&
            cell.type === 'STUDENT_MEETING' &&
            !cell.appointmentId;
          if (!isOldLinkedCell && !isOrphanedOldStudentCell) {
            cleanedSlots[sKey] = cell;
          }
        }
        if (Object.keys(cleanedSlots).length > 0) {
          facMap[dKey] = cleanedSlots;
        } else {
          delete facMap[dKey];
        }
      }
      const newSlots = updated.slotIds && updated.slotIds.length > 0 ? updated.slotIds : [updated.slotId];
      const dateSlots = { ...(facMap[updated.date] ?? {}) };
      for (const sId of newSlots) {
        dateSlots[sId] = {
          slotId: sId,
          type: 'STUDENT_MEETING',
          title: `Student: ${updated.studentName}`,
          subtitle: `${updated.timeRange} · ${updated.date}`,
          description: updated.reason,
          room: cabinLocation,
          appointmentId: updated.id,
          appointmentDate: updated.date,
        };
      }
      facMap[updated.date] = dateSlots;
      nextDateOverrides[updated.facultyId] = facMap;

      // Also strip any matching legacy STUDENT_MEETING cell in recurring faculty template
      const nextFacultyAndHods = state.facultyAndHods.map((f) => {
        if (f.id !== updated.facultyId) return f;
        const daySlots = f.timetable[existing.day];
        if (!daySlots) return f;
        let touched = false;
        const updatedDaySlots = { ...daySlots };
        for (const oldSId of oldSlots) {
          const c = updatedDaySlots[oldSId];
          if (c && c.type === 'STUDENT_MEETING' && (!c.appointmentId || c.appointmentId === updated.id)) {
            updatedDaySlots[oldSId] = {
              slotId: oldSId,
              type: 'FREE',
              title: 'Free Period',
              subtitle: 'Available',
            };
            touched = true;
          }
        }
        return touched
          ? { ...f, timetable: { ...f.timetable, [existing.day]: updatedDaySlots } }
          : f;
      });

      const reasonNote = updated.rescheduleReason ? ` Reason: ${updated.rescheduleReason}` : '';
      const studentNotif: AppNotification = {
        id: `NOTIF-RSCH-A-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        recipientId: updated.studentId,
        title: `Appointment Rescheduled by ${updated.facultyName}`,
        message: `${updated.facultyName} rescheduled your meeting (previously ${existing.date} · ${existing.timeRange}) to ${updated.day}, ${updated.date} (${updated.timeRange}) at ${cabinLocation}.${reasonNote}`,
        category: 'APPOINTMENT',
        read: false,
        createdAt: new Date().toISOString(),
        meta: `${updated.day}, ${updated.date} · ${updated.timeRange} · ${cabinLocation}`,
        relatedAppointmentId: updated.id,
      };

      const oldStart = existing.startMinutes ?? parseTimeRangeToMinutes(existing.timeRange)?.startMinutes;
      const oldEnd = existing.endMinutes ?? parseTimeRangeToMinutes(existing.timeRange)?.endMinutes;

      setState((prev) => ({
        ...prev,
        facultyAndHods: nextFacultyAndHods,
        dateOverrides: nextDateOverrides,
        appointments: prev.appointments.map((a) => (a.id === updated.id ? updated : a)),
        reservedAppointmentSlots: [
          ...prev.reservedAppointmentSlots.filter((r) => {
            if (r.facultyId !== existing.facultyId || r.date !== existing.date) return true;
            if (r.subSlotId === existing.subSlotId) return false;
            if (
              oldStart !== undefined &&
              oldEnd !== undefined &&
              r.startMinutes !== undefined &&
              r.endMinutes !== undefined &&
              r.startMinutes === oldStart &&
              r.endMinutes === oldEnd
            ) {
              return false;
            }
            if (r.timeRange && r.timeRange === existing.timeRange && oldSlots.has(r.slotId)) {
              return false;
            }
            return true;
          }),
          {
            facultyId: updated.facultyId,
            date: updated.date,
            slotId: updated.slotId,
            subSlotId: updated.subSlotId,
            slotIds: updated.slotIds,
            startMinutes: updated.startMinutes,
            endMinutes: updated.endMinutes,
            timeRange: updated.timeRange,
          },
        ],
        notifications: [
          studentNotif,
          ...prev.notifications.filter(
            (n) => !(n.category === 'REMINDER' && n.relatedAppointmentId === updated.id)
          ),
        ],
      }));

      await refreshBootstrap();

      return {
        ok: true,
        appointment: updated,
        message: data.message ?? `Meeting rescheduled to ${updated.day}, ${updated.date} (${updated.timeRange}) at ${cabinLocation}.`,
      };
    } catch {
      return { ok: false, message: 'Unable to reschedule meeting right now. Please try again.' };
    }
  };

  const updateTimetableSlot = (
    ownerId: string,
    day: DayOfWeek,
    slotId: string,
    updatedCell: Omit<TimetableCell, 'slotId'>,
    actionLabel: string,
    extra?: SlotUpdateExtraOptions
  ): ActionResult => {
    const isPrincipal = state.principal.id === ownerId;
    const owner = isPrincipal
      ? state.principal
      : state.facultyAndHods.find((f) => f.id === ownerId);

    if (!owner) return { ok: false, message: 'Timetable owner not found.' };

    if (extra?.date) {
      const dtCheck = validateFutureOrTodayDate(extra.date);
      if (!dtCheck.valid) {
        return { ok: false, message: dtCheck.error ?? PAST_DATE_ERROR };
      }
      if (dtCheck.isHoliday) {
        return { ok: false, message: HOLIDAY_CLASSES_MSG };
      }
    }

    const effectiveDay = extra?.date ? getDayOfWeekFromDate(extra.date) : extra?.targetDay ?? day;
    const effectiveEndSlotId = extra?.endSlotId ?? slotId;
    const isRegularClass = updatedCell.type === 'CLASS';
    const rawRange = getSlotRange(slotId, effectiveEndSlotId, {
      includeAvailabilityOnly: !isRegularClass,
    });
    const slotsToUpdate = rawRange.filter((s) => !s.isBreak);
    if (slotsToUpdate.length === 0) {
      return {
        ok: false,
        message: 'End time must be equal to or after Start time on a non-break slot (08:45 AM – 04:25 PM).',
      };
    }
    const slotIds = slotsToUpdate.map((s) => s.id);

    const participantIds = extra?.participantIds ?? [];
    const targetDate = extra?.date ?? getNextDateForDay(effectiveDay);
    const isDateSpecific = Boolean(extra?.date) && !extra?.applyToRecurringTemplate;

    const getCellAt = (targetOwner: FacultyUser | PrincipalUser, sId: string) =>
      isDateSpecific
        ? getEffectiveTimetableCell(
            targetOwner,
            targetDate,
            sId,
            state.dateOverrides,
            state.meetings,
            state.appointments
          )
        : targetOwner.timetable[effectiveDay]?.[sId];

    // Prevent scheduling into a different day/slot if already occupied (conflict check)
    if (extra?.targetDay && (extra.targetDay !== day || (extra.targetSlotId && extra.targetSlotId !== slotId))) {
      const destId = extra.targetSlotId ?? slotId;
      const destCell = getCellAt(owner, destId);
      if (destCell && destCell.type !== 'FREE' && destCell.type !== 'CANCELLED') {
        return {
          ok: false,
          message: `Conflict detected: ${effectiveDay} (${TIME_SLOTS.find((s) => s.id === destId)?.shortLabel}) already has "${destCell.title}".`,
        };
      }
    }

    // Prevent multi-slot expansion over non-free slots (except the originating slot itself)
    for (const s of slotsToUpdate) {
      if (s.id === slotId && effectiveDay === day && (!extra?.date || isDateSpecific)) continue;
      const c = getCellAt(owner, s.id);
      if (c && c.type !== 'FREE' && c.type !== 'CANCELLED') {
        return {
          ok: false,
          message: `Conflict detected at ${effectiveDay} (${s.shortLabel}): "${c.title}" is already scheduled.`,
        };
      }
    }

    if (participantIds.length > 0) {
      for (const pid of participantIds) {
        const p = pid === state.principal.id ? state.principal : state.facultyAndHods.find((f) => f.id === pid);
        if (!p) return { ok: false, message: 'Selected participant could not be found.' };
        const check = isPersonFreeForSlots(
          p,
          effectiveDay,
          targetDate,
          slotIds,
          state.appointments,
          state.meetings,
          state.dateOverrides
        );
        if (!check.free) {
          return {
            ok: false,
            message: `Scheduling conflict: ${check.reason}.`,
          };
        }
      }
    }

    const prevCell = getCellAt(owner, slotId);
    const nextDateOverrides: DateTimetableOverrides = { ...state.dateOverrides };
    const overridePayloads: Array<{ ownerId: string; date: string; slotId: string; cell: TimetableCell }> = [];

    const isMeetingType =
      updatedCell.type === 'MEETING' ||
      updatedCell.type === 'FACULTY_MEETING' ||
      updatedCell.type === 'HOD_MEETING' ||
      updatedCell.type === 'PRINCIPAL_MEETING' ||
      updatedCell.type === 'STUDENT_MEETING';

    const newMeetingId =
      participantIds.length > 0 && isMeetingType
        ? `MTG-${Date.now().toString().slice(-5)}`
        : updatedCell.meetingId;

    let nextTt = owner.timetable;
    if (isDateSpecific) {
      const ownerDates = { ...(nextDateOverrides[owner.id] ?? {}) };
      const dateSlots = { ...(ownerDates[targetDate] ?? {}) };
      slotIds.forEach((sId) => {
        const cell: TimetableCell = { slotId: sId, ...updatedCell, meetingId: newMeetingId };
        dateSlots[sId] = cell;
        overridePayloads.push({ ownerId: owner.id, date: targetDate, slotId: sId, cell });
      });
      ownerDates[targetDate] = dateSlots;
      nextDateOverrides[owner.id] = ownerDates;
    } else {
      nextTt = cloneTimetable(owner.timetable);
      slotIds.forEach((sId) => {
        nextTt[effectiveDay][sId] = {
          slotId: sId,
          ...updatedCell,
          meetingId: newMeetingId,
        };
      });
    }

    const slotLabel =
      slotsToUpdate.length > 1
        ? `${slotsToUpdate[0].label.split(' – ')[0]} – ${slotsToUpdate[slotsToUpdate.length - 1].label.split(' – ')[1]}`
        : TIME_SLOTS.find((s) => s.id === slotId)?.label ?? slotId;

    const affectedAppts = state.appointments.filter(
      (a) =>
        a.facultyId === ownerId &&
        (isDateSpecific ? a.date === targetDate : a.day === effectiveDay) &&
        slotIds.includes(a.slotId) &&
        a.status !== 'REJECTED' &&
        a.status !== 'CANCELLED' &&
        a.status !== 'RESCHEDULED_EMERGENCY'
    );

    const extraNotifs: AppNotification[] = [];

    if (updatedCell.type !== 'FREE' && updatedCell.type !== 'CANCELLED' && affectedAppts.length > 0) {
      affectedAppts.forEach((appt) => {
        extraNotifs.push({
          id: `NOTIF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          recipientId: appt.studentId,
          title: 'Schedule Updated — Appointment Review Required',
          message: `${owner.name} updated ${effectiveDay}, ${targetDate} (${slotLabel}) to "${updatedCell.title}". Your ${appt.timeRange} appointment may require rescheduling.`,
          category: 'TIMETABLE',
          read: false,
          createdAt: new Date().toISOString(),
          meta: `${effectiveDay}, ${targetDate} · ${slotLabel}`,
        });
      });
    } else if (updatedCell.type === 'CANCELLED') {
      affectedAppts.forEach((appt) => {
        extraNotifs.push({
          id: `NOTIF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          recipientId: appt.studentId,
          title: 'Class Cancelled — Slot Opened',
          message: `${owner.name} cancelled "${prevCell?.title}" on ${effectiveDay}, ${targetDate} (${slotLabel}).`,
          category: 'TIMETABLE',
          read: false,
          createdAt: new Date().toISOString(),
          meta: `${effectiveDay}, ${targetDate}`,
        });
      });
    }

    let nextPrincipal =
      !isDateSpecific && isPrincipal ? { ...state.principal, timetable: nextTt } : state.principal;
    let nextFacultyAndHods =
      !isDateSpecific && !isPrincipal
        ? state.facultyAndHods.map((f) => (f.id === ownerId ? { ...f, timetable: nextTt } : f))
        : state.facultyAndHods;

    const sanitizedParticipantIds =
      currentUser?.role === 'HOD' && updatedCell.type !== 'PRINCIPAL_MEETING'
        ? Array.from(new Set(participantIds)).filter(
            (pid) => pid !== owner.id && pid !== state.principal.id
          )
        : Array.from(new Set(participantIds)).filter((pid) => pid !== owner.id);

    let createdMeeting: GroupMeeting | null = null;
    if (sanitizedParticipantIds.length > 0 && isMeetingType && newMeetingId) {
      const organizerRole: 'FACULTY' | 'HOD' | 'PRINCIPAL' =
        currentUser?.id === owner.id
          ? currentUser.role === 'PRINCIPAL'
            ? 'PRINCIPAL'
            : currentUser.role === 'HOD'
              ? 'HOD'
              : 'FACULTY'
          : owner.role;
      createdMeeting = {
        id: newMeetingId,
        title: updatedCell.title,
        purpose: updatedCell.description || updatedCell.subtitle || updatedCell.title,
        description: updatedCell.description,
        organizerId: owner.id,
        organizerName: owner.name,
        organizerRole,
        participantIds: sanitizedParticipantIds,
        day: effectiveDay,
        date: targetDate,
        startSlotId: slotId,
        endSlotId: effectiveEndSlotId,
        slotIds,
        timeRange: slotLabel,
        venue: extra?.venue || updatedCell.room || ('cabin' in owner ? owner.cabin : 'Conference Hall'),
        createdAt: new Date().toISOString(),
        reminderMinutes: 10,
        meetingType:
          updatedCell.type === 'PRINCIPAL_MEETING'
            ? 'PRINCIPAL'
            : updatedCell.type === 'STUDENT_MEETING'
              ? 'STUDENT'
              : 'FACULTY',
      };

      for (const pid of sanitizedParticipantIds) {
        const pDates = { ...(nextDateOverrides[pid] ?? {}) };
        const pSlots = { ...(pDates[targetDate] ?? {}) };
        slotIds.forEach((sId) => {
          const cell: TimetableCell = { slotId: sId, ...updatedCell, meetingId: newMeetingId };
          pSlots[sId] = cell;
          overridePayloads.push({ ownerId: pid, date: targetDate, slotId: sId, cell });
        });
        pDates[targetDate] = pSlots;
        nextDateOverrides[pid] = pDates;
      }

      sanitizedParticipantIds.forEach((pid) => {
        extraNotifs.push({
          id: `NOTIF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          recipientId: pid,
          title: `Meeting Scheduled: ${updatedCell.title}`,
          message: `${owner.name} scheduled "${updatedCell.title}" on ${effectiveDay} (${targetDate}) from ${slotLabel}.`,
          category: 'MEETING',
          read: false,
          createdAt: new Date().toISOString(),
          meta: '10-min reminder active',
          relatedMeetingId: newMeetingId,
        });
      });
    }

    const changeRec: TimetableChangeRecord = {
      id: `CHG-${Date.now().toString().slice(-5)}`,
      ownerId: owner.id,
      ownerName: owner.name,
      ownerRole: owner.role,
      department: 'department' in owner ? owner.department : 'Administration',
      day: effectiveDay,
      slotId,
      slotLabel,
      action: isDateSpecific ? `${actionLabel} (${targetDate})` : actionLabel,
      previousState: prevCell ? `${prevCell.title} (${prevCell.type})` : 'Free',
      newState: `${updatedCell.title} (${updatedCell.type})`,
      affectedAppointmentsCount: affectedAppts.length,
      timestamp: new Date().toISOString(),
      reason: updatedCell.description,
    };

    setState((prev) => ({
      ...prev,
      principal: nextPrincipal,
      facultyAndHods: nextFacultyAndHods,
      dateOverrides: nextDateOverrides,
      meetings: createdMeeting ? [createdMeeting, ...prev.meetings] : prev.meetings,
      notifications: [...extraNotifs, ...prev.notifications],
      changeHistory: [changeRec, ...prev.changeHistory],
    }));

    const syncedTimetables = isDateSpecific
      ? []
      : [
          {
            ownerId: owner.id,
            ownerName: owner.name,
            role: owner.role,
            timetable: nextTt,
          },
        ];

    syncScheduleToServer({
      timetables: syncedTimetables.length > 0 ? syncedTimetables : undefined,
      dateOverrides: overridePayloads.length > 0 ? overridePayloads : undefined,
    });

    if (createdMeeting) {
      void fetch('/api/meetings', {
        method: 'POST',
        credentials: 'include',
        headers: apiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          title: createdMeeting.title,
          purpose: createdMeeting.purpose,
          description: createdMeeting.description,
          participantIds: createdMeeting.participantIds,
          date: createdMeeting.date,
          startSlotId: createdMeeting.startSlotId,
          endSlotId: createdMeeting.endSlotId,
          venue: createdMeeting.venue,
          reminderMinutes: 10,
          isEmergency: false,
          meetingType: createdMeeting.meetingType,
        }),
      })
        .then((res) => res.json())
        .then((data: { ok?: boolean; meeting?: GroupMeeting }) => {
          if (data?.ok && data.meeting) {
            const srvMtg = data.meeting;
            setState((prev) => ({
              ...prev,
              meetings: prev.meetings.map((m) => (m.id === createdMeeting!.id ? srvMtg : m)),
            }));
            void refreshBootstrap();
          }
        })
        .catch(() => {});
    } else {
      for (const n of extraNotifs) {
        void fetch('/api/notifications', {
          method: 'POST',
          credentials: 'include',
          headers: apiHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            recipientId: n.recipientId,
            title: n.title,
            message: n.message,
            category: n.category,
            meta: n.meta,
            relatedMeetingId: n.relatedMeetingId,
            dedupKey: `tt-upd-${n.recipientId}-${n.relatedMeetingId ?? changeRec.id}`,
          }),
        }).catch(() => {});
      }
    }

    return {
      ok: true,
      message: `Timetable updated for ${effectiveDay}${isDateSpecific ? ` (${targetDate})` : ' (Weekly Template)'} · ${slotLabel}.${
        participantIds.length > 0 ? ` ${participantIds.length} participant(s) synchronized.` : ''
      }${affectedAppts.length > 0 ? ` ${affectedAppts.length} student(s) notified.` : ''}`,
    };
  };

  const swapTimetableSlots = (
    ownerId: string,
    dayA: DayOfWeek,
    slotIdA: string,
    dayB: DayOfWeek,
    slotIdB: string
  ): ActionResult => {
    const isPrincipal = state.principal.id === ownerId;
    const owner = isPrincipal
      ? state.principal
      : state.facultyAndHods.find((f) => f.id === ownerId);
    if (!owner) return { ok: false, message: 'Owner not found.' };

    const cellA = owner.timetable[dayA]?.[slotIdA];
    const cellB = owner.timetable[dayB]?.[slotIdB];
    if (!cellA || !cellB) return { ok: false, message: 'Invalid timetable slots selected.' };

    const slotDefA = TIME_SLOTS.find((s) => s.id === slotIdA);
    const slotDefB = TIME_SLOTS.find((s) => s.id === slotIdB);

    if (
      slotDefA?.isBreak ||
      slotDefB?.isBreak ||
      cellA.type === 'LUNCH_BREAK' ||
      cellA.type === 'TEA_BREAK' ||
      cellB.type === 'LUNCH_BREAK' ||
      cellB.type === 'TEA_BREAK'
    ) {
      return { ok: false, message: 'Cannot swap scheduled Lunch or Tea break slots.' };
    }

    const nextTt = cloneTimetable(owner.timetable);
    nextTt[dayA][slotIdA] = { ...cellB, slotId: slotIdA };
    nextTt[dayB][slotIdB] = { ...cellA, slotId: slotIdB };

    const labelA = slotDefA?.shortLabel ?? slotIdA;
    const labelB = slotDefB?.shortLabel ?? slotIdB;

    const affected = state.appointments.filter(
      (a) =>
        a.facultyId === ownerId &&
        a.status !== 'REJECTED' &&
        a.status !== 'CANCELLED' &&
        ((a.day === dayA && a.slotId === slotIdA) || (a.day === dayB && a.slotId === slotIdB))
    );

    const notifs: AppNotification[] = affected.map((appt) => ({
      id: `NOTIF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      recipientId: appt.studentId,
      title: 'Timetable Slot Swapped',
      message: `${owner.name} swapped ${dayA} (${labelA}) with ${dayB} (${labelB}). Please check updated availability.`,
      category: 'TIMETABLE',
      read: false,
      createdAt: new Date().toISOString(),
    }));

    const changeRec: TimetableChangeRecord = {
      id: `CHG-${Date.now().toString().slice(-5)}`,
      ownerId: owner.id,
      ownerName: owner.name,
      ownerRole: owner.role,
      department: 'department' in owner ? owner.department : 'Administration',
      day: dayA,
      slotId: slotIdA,
      slotLabel: `${dayA} ${labelA} ↔ ${dayB} ${labelB}`,
      action: 'Slots Swapped',
      previousState: `${cellA.title} ↔ ${cellB.title}`,
      newState: `${cellB.title} ↔ ${cellA.title}`,
      affectedAppointmentsCount: affected.length,
      timestamp: new Date().toISOString(),
    };

    setState((prev) => ({
      ...prev,
      principal: isPrincipal ? { ...prev.principal, timetable: nextTt } : prev.principal,
      facultyAndHods: isPrincipal
        ? prev.facultyAndHods
        : prev.facultyAndHods.map((f) => (f.id === ownerId ? { ...f, timetable: nextTt } : f)),
      notifications: [...notifs, ...prev.notifications],
      changeHistory: [changeRec, ...prev.changeHistory],
    }));

    syncScheduleToServer({
      timetables: [
        {
          ownerId: owner.id,
          ownerName: owner.name,
          role: owner.role,
          timetable: nextTt,
        },
      ],
    });

    return { ok: true, message: `Swapped ${dayA} (${labelA}) with ${dayB} (${labelB}).` };
  };

  const rescheduleClassSlot = (
    ownerId: string,
    fromDay: DayOfWeek,
    fromSlotId: string,
    toDay: DayOfWeek,
    toSlotId: string
  ): ActionResult => {
    const isPrincipal = state.principal.id === ownerId;
    const owner = isPrincipal
      ? state.principal
      : state.facultyAndHods.find((f) => f.id === ownerId);
    if (!owner) return { ok: false, message: 'Owner not found.' };

    const fromCell = owner.timetable[fromDay]?.[fromSlotId];
    const toCell = owner.timetable[toDay]?.[toSlotId];
    const toSlotDef = TIME_SLOTS.find((s) => s.id === toSlotId);

    if (!fromCell || !toCell || toSlotDef?.isBreak) {
      return { ok: false, message: 'Invalid instructional slots selected.' };
    }
    if (toCell.type !== 'FREE' && toCell.type !== 'CANCELLED') {
      return { ok: false, message: 'Destination slot must be a Free period.' };
    }

    const nextTt = cloneTimetable(owner.timetable);
    nextTt[toDay][toSlotId] = { ...fromCell, slotId: toSlotId };
    nextTt[fromDay][fromSlotId] = {
      slotId: fromSlotId,
      type: 'FREE',
      title: 'Free Period',
      subtitle: 'Rescheduled Class Moved',
    };

    const labelFrom = TIME_SLOTS.find((s) => s.id === fromSlotId)?.shortLabel ?? fromSlotId;
    const labelTo = toSlotDef?.shortLabel ?? toSlotId;

    const affected = state.appointments.filter(
      (a) =>
        a.facultyId === ownerId &&
        a.day === toDay &&
        a.slotId === toSlotId &&
        a.status !== 'REJECTED' &&
        a.status !== 'CANCELLED'
    );

    const notifs: AppNotification[] = affected.map((appt) => ({
      id: `NOTIF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      recipientId: appt.studentId,
      title: 'Class Rescheduled',
      message: `${owner.name} rescheduled "${fromCell.title}" to ${toDay} (${labelTo}).`,
      category: 'TIMETABLE',
      read: false,
      createdAt: new Date().toISOString(),
    }));

    const changeRec: TimetableChangeRecord = {
      id: `CHG-${Date.now().toString().slice(-5)}`,
      ownerId: owner.id,
      ownerName: owner.name,
      ownerRole: owner.role,
      department: 'department' in owner ? owner.department : 'Administration',
      day: toDay,
      slotId: toSlotId,
      slotLabel: `${fromDay} ${labelFrom} → ${toDay} ${labelTo}`,
      action: 'Class Rescheduled',
      previousState: `${fromCell.title} @ ${fromDay} ${labelFrom}`,
      newState: `${fromCell.title} @ ${toDay} ${labelTo}`,
      affectedAppointmentsCount: affected.length,
      timestamp: new Date().toISOString(),
    };

    setState((prev) => ({
      ...prev,
      principal: isPrincipal ? { ...prev.principal, timetable: nextTt } : prev.principal,
      facultyAndHods: isPrincipal
        ? prev.facultyAndHods
        : prev.facultyAndHods.map((f) => (f.id === ownerId ? { ...f, timetable: nextTt } : f)),
      notifications: [...notifs, ...prev.notifications],
      changeHistory: [changeRec, ...prev.changeHistory],
    }));

    syncScheduleToServer({
      timetables: [
        {
          ownerId: owner.id,
          ownerName: owner.name,
          role: owner.role,
          timetable: nextTt,
        },
      ],
    });

    return { ok: true, message: `Rescheduled "${fromCell.title}" to ${toDay} (${labelTo}).` };
  };

  const createGroupMeeting = (input: CreateMeetingInput): ActionResult => {
    if (
      !currentUser ||
      !hasAnyUserRole(currentUser, ['FACULTY', 'HOD', 'PRINCIPAL'])
    ) {
      return { ok: false, message: 'Only Faculty, HOD, or Principal can organize meetings.' };
    }

    if (!input.title.trim() || !input.purpose.trim()) {
      return { ok: false, message: 'Meeting title and purpose are required.' };
    }

    const dateCheck = validateFutureOrTodayDate(input.date);
    if (!dateCheck.valid) {
      return { ok: false, message: dateCheck.error ?? PAST_DATE_ERROR };
    }
    if (dateCheck.isHoliday || !dateCheck.workingDay) {
      return { ok: false, message: HOLIDAY_FACULTY_MSG };
    }

    if (input.participantIds.length === 0) {
      return { ok: false, message: 'Select at least one participant.' };
    }

    const slots = getSlotRange(input.startSlotId, input.endSlotId, {
      includeAvailabilityOnly: true,
    }).filter((s) => !s.isBreak);
    if (slots.length === 0) {
      return { ok: false, message: 'End time must be on a valid period equal to or later than start time.' };
    }

    const day = dateCheck.workingDay;
    const slotIds = slots.map((s) => s.id);
    const cleanedParticipantIds = Array.from(new Set(input.participantIds)).filter(
      (pid) =>
        pid !== currentUser.id && !(currentUser.role === 'HOD' && pid === state.principal.id)
    );
    if (cleanedParticipantIds.length === 0) {
      return { ok: false, message: 'Select at least one faculty participant.' };
    }
    const allMemberIds = Array.from(new Set([currentUser.id, ...cleanedParticipantIds]));

    for (const memberId of allMemberIds) {
      const person =
        memberId === state.principal.id
          ? state.principal
          : state.facultyAndHods.find((f) => f.id === memberId);

      if (!person) {
        return { ok: false, message: 'One of the selected participants could not be found.' };
      }
      const check = isPersonFreeForSlots(
        person,
        day,
        input.date,
        slotIds,
        state.appointments,
        state.meetings,
        state.dateOverrides
      );
      if (!check.free) {
        return {
          ok: false,
          message: `Scheduling conflict: ${check.reason}. Meeting cannot be created.`,
        };
      }
    }

    const timeRange = `${slots[0].label.split(' – ')[0]} – ${slots[slots.length - 1].label.split(' – ')[1]}`;
    const reminderMinutes: 5 | 10 = currentUser.role === 'HOD' ? 10 : 10;
    const meetingId = `MTG-${Date.now().toString().slice(-5)}`;
    const includesPrincipal =
      currentUser.role === 'PRINCIPAL' || allMemberIds.includes(state.principal.id);
    const cellActivityType: SlotActivityType = includesPrincipal
      ? 'PRINCIPAL_MEETING'
      : 'FACULTY_MEETING';

    const participantResponses: GroupMeeting['participantResponses'] = {};
    for (const pid of cleanedParticipantIds) {
      participantResponses[pid] = { status: 'PENDING' };
    }

    const actorRole: 'FACULTY' | 'HOD' | 'PRINCIPAL' =
      currentUser.role === 'PRINCIPAL'
        ? 'PRINCIPAL'
        : currentUser.role === 'HOD'
          ? 'HOD'
          : 'FACULTY';

    const newMeeting: GroupMeeting = {
      id: meetingId,
      title: input.title.trim(),
      purpose: input.purpose.trim(),
      description: input.description?.trim(),
      organizerId: currentUser.id,
      organizerName: currentUser.name,
      organizerRole: actorRole,
      participantIds: cleanedParticipantIds,
      participantResponses,
      day,
      date: input.date,
      startSlotId: input.startSlotId,
      endSlotId: input.endSlotId,
      slotIds,
      timeRange,
      venue: input.venue.trim() || 'Conference Hall',
      createdAt: new Date().toISOString(),
      reminderMinutes,
      meetingType: includesPrincipal ? 'PRINCIPAL' : 'FACULTY',
      status: 'SCHEDULED',
    };

    const blockCell: Omit<TimetableCell, 'slotId'> = {
      type: cellActivityType,
      title: input.title.trim(),
      subtitle: `Host: ${currentUser.name}`,
      description: input.description?.trim() || input.purpose.trim(),
      room: input.venue.trim() || 'Conference Hall',
      meetingId,
    };

    const nextDateOverrides: DateTimetableOverrides = { ...state.dateOverrides };
    for (const memberId of allMemberIds) {
      const mDates = { ...(nextDateOverrides[memberId] ?? {}) };
      const dateSlots = { ...(mDates[input.date] ?? {}) };
      slotIds.forEach((sId) => {
        dateSlots[sId] = { slotId: sId, ...blockCell };
      });
      mDates[input.date] = dateSlots;
      nextDateOverrides[memberId] = mDates;
    }

    const participantNames = cleanedParticipantIds
      .map((id) =>
        id === state.principal.id
          ? state.principal.name
          : state.facultyAndHods.find((f) => f.id === id)?.name
      )
      .filter(Boolean)
      .join(', ');

    const notifs: AppNotification[] = cleanedParticipantIds.map((pid) => {
      const roleReminderNote =
        currentUser.role === 'PRINCIPAL'
          ? `Principal Meeting · Organized by ${currentUser.name}`
          : currentUser.role === 'HOD'
            ? `HOD Meeting · Participants: ${participantNames}`
            : `Faculty Meeting · Reminder 10 mins prior`;
      return {
        id: `NOTIF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        recipientId: pid,
        title:
          currentUser.role === 'PRINCIPAL'
            ? `Principal Meeting: ${input.title.trim()}`
            : `Meeting Invitation: ${input.title.trim()}`,
        message: `${currentUser.name} scheduled "${input.title.trim()}" on ${day} (${input.date}) from ${timeRange} at ${newMeeting.venue}. Purpose: ${input.purpose.trim()}`,
        category: 'MEETING',
        read: false,
        createdAt: new Date().toISOString(),
        meta: roleReminderNote,
        relatedMeetingId: meetingId,
      };
    });

    const changeRec: TimetableChangeRecord = {
      id: `CHG-${Date.now().toString().slice(-5)}`,
      ownerId: currentUser.id,
      ownerName: currentUser.name,
      ownerRole: actorRole,
      department: 'department' in currentUser ? currentUser.department : 'Administration',
      day,
      slotId: input.startSlotId,
      slotLabel: timeRange,
      action: includesPrincipal ? 'Principal Meeting Scheduled' : 'Faculty Meeting Scheduled',
      previousState: 'Free Slots',
      newState: `Meeting: ${input.title.trim()} (${allMemberIds.length} participants)`,
      affectedAppointmentsCount: 0,
      timestamp: new Date().toISOString(),
    };

    setState((prev) => ({
      ...prev,
      dateOverrides: nextDateOverrides,
      meetings: [newMeeting, ...prev.meetings],
      notifications: [...notifs, ...prev.notifications],
      changeHistory: [changeRec, ...prev.changeHistory],
    }));

    void fetch('/api/meetings', {
      method: 'POST',
      credentials: 'include',
      headers: apiHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        title: input.title.trim(),
        purpose: input.purpose.trim(),
        description: input.description?.trim(),
        participantIds: cleanedParticipantIds,
        date: input.date,
        startSlotId: input.startSlotId,
        endSlotId: input.endSlotId,
        venue: newMeeting.venue,
        reminderMinutes,
        isEmergency: false,
        meetingType: newMeeting.meetingType,
      }),
    })
      .then((res) => res.json())
      .then((data: { ok?: boolean; meeting?: GroupMeeting }) => {
        if (data?.ok && data.meeting) {
          const srvMtg = data.meeting;
          setState((prev) => {
            const ov = { ...prev.dateOverrides };
            for (const memberId of allMemberIds) {
              if (ov[memberId]?.[input.date]) {
                const slotsCopy = { ...ov[memberId][input.date] };
                for (const sId of slotIds) {
                  if (slotsCopy[sId]?.meetingId === meetingId) {
                    slotsCopy[sId] = { ...slotsCopy[sId], meetingId: srvMtg.id };
                  }
                }
                ov[memberId] = { ...ov[memberId], [input.date]: slotsCopy };
              }
            }
            return {
              ...prev,
              dateOverrides: ov,
              meetings: prev.meetings.map((m) => (m.id === meetingId ? srvMtg : m)),
            };
          });
          void refreshBootstrap();
        }
      })
      .catch(() => {});

    return {
      ok: true,
      message:
        currentUser.role === 'HOD'
          ? 'Meeting successfully scheduled! All selected faculty members have been notified.'
          : `Meeting "${input.title.trim()}" created for ${allMemberIds.length} participants and blocked for ${input.date}.`,
    };
  };

  const scheduleEmergencyMeeting = async (
    input: ScheduleEmergencyMeetingInput
  ): Promise<EmergencyActionResult> => {
    if (!currentUser || !hasAnyUserRole(currentUser, ['HOD', 'PRINCIPAL'])) {
      return {
        ok: false,
        message:
          'Only the Principal or Head of Department (HOD) has special emergency meeting scheduling access.',
      };
    }

    const isPrincipalOrganizer = currentUser.role === 'PRINCIPAL';
    const organizerTitle = isPrincipalOrganizer ? 'Principal' : 'HOD';
    const cleanReason = (input.emergencyReason || input.description || '').trim();

    if (!input.title.trim()) {
      return { ok: false, message: 'Meeting title is required.' };
    }
    if (!cleanReason) {
      return { ok: false, message: 'Meeting description / emergency reason is mandatory before proceeding.' };
    }
    if (input.participantIds.length === 0) {
      return { ok: false, message: 'Select at least one participant.' };
    }

    let startMinutes: number | null = null;
    let endMinutes: number | null = null;
    if (typeof input.startMinutes === 'number' && typeof input.endMinutes === 'number') {
      startMinutes = Math.round(input.startMinutes);
      endMinutes = Math.round(input.endMinutes);
    } else if (typeof input.startTime === 'string' && typeof input.endTime === 'string') {
      startMinutes = parseTimeToMinutes(input.startTime);
      endMinutes = parseTimeToMinutes(input.endTime);
    } else if (input.startSlotId && input.endSlotId) {
      const slotList = getSlotRange(input.startSlotId, input.endSlotId, {
        includeAvailabilityOnly: true,
      }).filter((s) => !s.isBreak);
      if (slotList.length > 0) {
        startMinutes = slotList[0].startMinutes;
        endMinutes = slotList[slotList.length - 1].endMinutes;
      }
    }

    if (startMinutes === null || endMinutes === null) {
      return {
        ok: false,
        message: 'Please choose a valid start and end time (end time must be after start time).',
      };
    }

    const timeCheck = validateEmergencyMeetingDateTime(input.date, startMinutes, endMinutes, new Date());
    if (!timeCheck.allowed) {
      return { ok: false, message: timeCheck.message };
    }

    const touchingSlots = getSlotsTouchingInterval(startMinutes, endMinutes);
    const day = getDayOfWeekFromDate(input.date);
    const slotIds = touchingSlots.map((s) => s.id);
    const startSlotId = touchingSlots[0]?.id ?? input.startSlotId ?? 'CUSTOM';
    const endSlotId = touchingSlots[touchingSlots.length - 1]?.id ?? input.endSlotId ?? 'CUSTOM';
    const cleanedParticipantIds = Array.from(new Set(input.participantIds)).filter(
      (pid) =>
        pid !== currentUser.id && !(currentUser.role === 'HOD' && pid === state.principal.id)
    );
    const allMemberIds = Array.from(new Set([currentUser.id, ...cleanedParticipantIds]));
    const timeRange = `${formatMinutes(startMinutes)} – ${formatMinutes(endMinutes)}`;

    const defaultVenue = isPrincipalOrganizer
      ? 'Principal Board Room / Emergency Conference'
      : `${'cabin' in currentUser ? currentUser.cabin : 'HOD Cabin'} / Emergency Conference`;
    const venueText = input.venue?.trim() || defaultVenue;

    const conflicts: EmergencyConflictItem[] = [];
    let hasEmergencyOverlap = false;

    for (const memberId of allMemberIds) {
      const person =
        memberId === state.principal.id
          ? state.principal
          : state.facultyAndHods.find((f) => f.id === memberId);
      if (!person) continue;

      const overlappingGroup = state.meetings.find((m) => {
        if (m.status === 'CANCELLED' || m.date !== input.date) return false;
        const isInvolved = m.organizerId === memberId || m.participantIds.includes(memberId);
        if (!isInvolved) return false;
        if (m.organizerId !== memberId && m.participantResponses?.[memberId]?.status === 'REJECTED') {
          return false;
        }
        const parsed = parseTimeRangeToMinutes(m.timeRange);
        const sDef = TIME_SLOTS.find((s) => s.id === m.startSlotId);
        const eDef = TIME_SLOTS.find((s) => s.id === m.endSlotId);
        const mStart = m.startMinutes ?? parsed?.startMinutes ?? sDef?.startMinutes;
        const mEnd = m.endMinutes ?? parsed?.endMinutes ?? eDef?.endMinutes;
        if (mStart === undefined || mEnd === undefined) return false;
        return mStart < endMinutes && startMinutes < mEnd;
      });
      if (overlappingGroup) {
        if (overlappingGroup.isEmergency) hasEmergencyOverlap = true;
        conflicts.push({
          personId: person.id,
          personName: person.name,
          slotLabel: overlappingGroup.timeRange,
          activityTitle: overlappingGroup.title,
          activityType: overlappingGroup.isEmergency ? 'EMERGENCY_MEETING' : 'HOD_MEETING',
          isEmergencyOverlap: Boolean(overlappingGroup.isEmergency),
        });
      }

      for (const sId of slotIds) {
        const cell = getEffectiveTimetableCell(
          person,
          input.date,
          sId,
          state.dateOverrides,
          state.meetings,
          state.appointments
        );
        const sLabel = TIME_SLOTS.find((s) => s.id === sId)?.shortLabel ?? sId;
        if (cell && cell.type !== 'FREE' && cell.type !== 'CANCELLED') {
          if (cell.type === 'EMERGENCY_MEETING') {
            hasEmergencyOverlap = true;
          }
          conflicts.push({
            personId: person.id,
            personName: person.name,
            slotLabel: sLabel,
            activityTitle: cell.title,
            activityType: cell.type,
            isEmergencyOverlap: cell.type === 'EMERGENCY_MEETING',
          });
        }
      }
    }

    const overlappingAppointments = state.appointments.filter((a) => {
      if (!allMemberIds.includes(a.facultyId) || a.date !== input.date) return false;
      if (a.status !== 'PENDING' && a.status !== 'ACCEPTED') return false;
      const parsed = parseTimeRangeToMinutes(a.timeRange);
      const sDef = TIME_SLOTS.find((s) => s.id === a.slotId);
      const aStart = a.startMinutes ?? parsed?.startMinutes ?? sDef?.startMinutes;
      const aEnd = a.endMinutes ?? parsed?.endMinutes ?? sDef?.endMinutes;
      if (aStart !== undefined && aEnd !== undefined) {
        return aStart < endMinutes && startMinutes < aEnd;
      }
      return a.slotIds ? a.slotIds.some((id) => slotIds.includes(id)) : slotIds.includes(a.slotId);
    });

    if ((conflicts.length > 0 || overlappingAppointments.length > 0) && !input.confirmOverride) {
      return {
        ok: false,
        needsConfirmation: true,
        hasEmergencyOverlap,
        conflicts,
        affectedAppointments: overlappingAppointments,
        message:
          'Warning: One or more selected participants already have scheduled activities during this time. Do you want to proceed with this emergency meeting?',
      };
    }

    try {
      const res = await fetch('/api/meetings', {
        method: 'POST',
        credentials: 'include',
        headers: apiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          title: input.title.trim(),
          purpose: cleanReason,
          description: input.description?.trim() || cleanReason,
          participantIds: cleanedParticipantIds,
          date: input.date,
          startSlotId,
          endSlotId,
          startMinutes,
          endMinutes,
          venue: venueText,
          reminderMinutes: 10,
          isEmergency: true,
          emergencyReason: cleanReason,
          meetingType: 'EMERGENCY',
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        meeting?: GroupMeeting;
        affectedAppointmentIds?: string[];
        immediateRemindersTriggered?: number;
        message?: string;
      };

      if (!res.ok || !data.ok || !data.meeting) {
        return {
          ok: false,
          message: data.message ?? 'Unable to schedule emergency meeting.',
        };
      }

      const srvMtg = data.meeting;
      const nowIso = srvMtg.createdAt || new Date().toISOString();
      const emergencyCell: Omit<TimetableCell, 'slotId'> = {
        type: 'EMERGENCY_MEETING',
        title: srvMtg.title,
        subtitle: 'EMERGENCY',
        description: `Reason: ${cleanReason}${input.description?.trim() ? ` · ${input.description.trim()}` : ''}`,
        room: srvMtg.venue,
        meetingId: srvMtg.id,
        isEmergency: true,
      };

      const nextDateOverrides: DateTimetableOverrides = { ...state.dateOverrides };
      for (const memberId of allMemberIds) {
        const mDates = { ...(nextDateOverrides[memberId] ?? {}) };
        const dateSlots = { ...(mDates[srvMtg.date] ?? {}) };
        srvMtg.slotIds.forEach((sId) => {
          dateSlots[sId] = { slotId: sId, ...emergencyCell };
        });
        mDates[srvMtg.date] = dateSlots;
        nextDateOverrides[memberId] = mDates;
      }

      const affectedIds = new Set(data.affectedAppointmentIds ?? overlappingAppointments.map((a) => a.id));
      const nextAppointments = state.appointments.map((a) =>
        affectedIds.has(a.id)
          ? {
              ...a,
              status: 'RESCHEDULED_EMERGENCY' as const,
              affectedByEmergencyMeetingId: srvMtg.id,
              affectedByEmergencyTitle: srvMtg.title,
              affectedByEmergencyReason: cleanReason,
              rescheduledAt: nowIso,
              facultyMessage: `Rescheduled due to ${organizerTitle} Emergency Meeting: "${srvMtg.title}" (${cleanReason}). Please book another available slot.`,
            }
          : a
      );

      const changeRec: TimetableChangeRecord = {
        id: `CHG-${Date.now().toString().slice(-5)}`,
        ownerId: currentUser.id,
        ownerName: currentUser.name,
        ownerRole: isPrincipalOrganizer ? 'PRINCIPAL' : 'HOD',
        department: 'department' in currentUser ? currentUser.department : 'Administration',
        day,
        slotId: srvMtg.slotIds.length > 0 ? srvMtg.slotIds.join(', ') : 'CUSTOM',
        slotLabel: srvMtg.timeRange,
        action: 'EMERGENCY Meeting Scheduled (Override)',
        previousState:
          conflicts.length > 0
            ? conflicts.map((c) => `${c.personName}: ${c.activityTitle}`).join('; ')
            : 'Free Slots',
        newState: `EMERGENCY: ${srvMtg.title} (${allMemberIds.length} participants)`,
        affectedAppointmentsCount: affectedIds.size,
        timestamp: nowIso,
        reason: cleanReason,
        isEmergency: true,
      };

      setState((prev) => ({
        ...prev,
        dateOverrides: nextDateOverrides,
        appointments: nextAppointments,
        meetings: [srvMtg, ...prev.meetings],
        changeHistory: [changeRec, ...prev.changeHistory],
      }));

      await refreshBootstrap();

      return {
        ok: true,
        affectedAppointments: overlappingAppointments,
        message: `Emergency meeting "${srvMtg.title}" scheduled (${srvMtg.timeRange})! ${srvMtg.participantIds.length} participant(s) notified${
          data.immediateRemindersTriggered && data.immediateRemindersTriggered > 0
            ? ' and immediate reminder alert dispatched'
            : ''
        }${
          affectedIds.size > 0
            ? `, with ${affectedIds.size} affected student appointment(s) marked for rescheduling`
            : ''
        }.`,
      };
    } catch {
      return { ok: false, message: 'Unable to schedule emergency meeting right now. Please try again.' };
    }
  };

  const cancelGroupMeeting = async (meetingId: string, reason?: string): Promise<ActionResult> => {
    if (!currentUser || !hasAnyUserRole(currentUser, ['FACULTY', 'HOD', 'PRINCIPAL'])) {
      return { ok: false, message: 'Unauthorized to cancel meetings.' };
    }
    const target = state.meetings.find((m) => m.id === meetingId);
    if (!target) {
      return { ok: false, message: 'Meeting not found.' };
    }
    if (target.status === 'CANCELLED') {
      return { ok: false, message: 'This meeting has already been cancelled.' };
    }
    if (target.organizerId !== currentUser.id && !hasUserRole(currentUser, 'PRINCIPAL')) {
      return { ok: false, message: 'Only the meeting organizer or Principal can cancel this meeting.' };
    }

    const cleanReason = reason?.trim() || '';
    if (!cleanReason) {
      return {
        ok: false,
        message: 'Cancellation reason is mandatory. Please provide a reason.',
      };
    }

    const cancelledAt = new Date().toISOString();

    try {
      const res = await fetch(`/api/meetings/${encodeURIComponent(meetingId)}/cancel`, {
        method: 'PATCH',
        credentials: 'include',
        headers: apiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ reason: cleanReason }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        meeting?: GroupMeeting;
        message?: string;
      };
      if (!res.ok || !data.ok) {
        return { ok: false, message: data.message ?? 'Unable to cancel meeting.' };
      }

      const nextDateOverrides: DateTimetableOverrides = { ...state.dateOverrides };
      for (const ownerKey of Object.keys(nextDateOverrides)) {
        const ownerDates = { ...nextDateOverrides[ownerKey] };
        let ownerChanged = false;
        for (const dKey of Object.keys(ownerDates)) {
          const slotsObj = { ...ownerDates[dKey] };
          let dChanged = false;
          for (const sId of Object.keys(slotsObj)) {
            if (slotsObj[sId]?.meetingId === meetingId) {
              delete slotsObj[sId];
              dChanged = true;
            }
          }
          if (dChanged) {
            ownerChanged = true;
            if (Object.keys(slotsObj).length > 0) {
              ownerDates[dKey] = slotsObj;
            } else {
              delete ownerDates[dKey];
            }
          }
        }
        if (ownerChanged) nextDateOverrides[ownerKey] = ownerDates;
      }

      const nextPrincipal = (() => {
        const tt = cloneTimetable(state.principal.timetable);
        for (const d of Object.keys(tt) as DayOfWeek[]) {
          for (const sId of Object.keys(tt[d] ?? {})) {
            if (tt[d][sId]?.meetingId === meetingId) {
              tt[d][sId] = { slotId: sId, type: 'FREE', title: 'Free Period', subtitle: 'Available' };
            }
          }
        }
        return { ...state.principal, timetable: tt };
      })();

      const nextFacultyAndHods = state.facultyAndHods.map((f) => {
        let changed = false;
        const tt = cloneTimetable(f.timetable);
        for (const d of Object.keys(tt) as DayOfWeek[]) {
          for (const sId of Object.keys(tt[d] ?? {})) {
            if (tt[d][sId]?.meetingId === meetingId) {
              tt[d][sId] = { slotId: sId, type: 'FREE', title: 'Free Period', subtitle: 'Available' };
              changed = true;
            }
          }
        }
        return changed ? { ...f, timetable: tt } : f;
      });

      const recipients = new Set<string>(target.participantIds);
      if (target.organizerId !== currentUser.id) recipients.add(target.organizerId);

      const cancelNotifs: AppNotification[] = Array.from(recipients).map((rid) => ({
        id: `NOTIF-CAN-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        recipientId: rid,
        title: `Meeting Cancelled: ${target.title}`,
        message: `"${target.title}" scheduled for ${target.day}, ${target.date} (${target.timeRange}) organized by ${target.organizerName} has been cancelled by ${currentUser.name}. Reason: ${cleanReason}`,
        category: 'MEETING',
        read: false,
        createdAt: cancelledAt,
        meta: `${target.day}, ${target.date} · ${target.timeRange}`,
        relatedMeetingId: meetingId,
      }));

      const changeRec: TimetableChangeRecord = {
        id: `CHG-${Date.now().toString().slice(-5)}`,
        ownerId: currentUser.id,
        ownerName: currentUser.name,
        ownerRole:
          currentUser.role === 'PRINCIPAL'
            ? 'PRINCIPAL'
            : currentUser.role === 'HOD'
              ? 'HOD'
              : 'FACULTY',
        department: 'department' in currentUser ? currentUser.department : 'Administration',
        day: target.day,
        slotId: target.slotIds.join(', '),
        slotLabel: target.timeRange,
        action: 'Meeting Cancelled',
        previousState: target.title,
        newState: 'Cancelled · Slots Restored to Free',
        affectedAppointmentsCount: 0,
        timestamp: cancelledAt,
        reason: cleanReason,
      };

      setState((prev) => ({
        ...prev,
        principal: nextPrincipal,
        facultyAndHods: nextFacultyAndHods,
        dateOverrides: nextDateOverrides,
        meetings: prev.meetings.map((m) =>
          m.id === meetingId
            ? data.meeting ?? {
                ...m,
                status: 'CANCELLED',
                cancelledAt,
                cancelledBy: currentUser.id,
                cancellationReason: cleanReason,
              }
            : m
        ),
        notifications: [
          ...cancelNotifs,
          ...prev.notifications.filter(
            (n) => !(n.category === 'REMINDER' && n.relatedMeetingId === meetingId)
          ),
        ],
        changeHistory: [changeRec, ...prev.changeHistory],
      }));

      void refreshBootstrap();

      return {
        ok: true,
        message: data.message ?? `Meeting "${target.title}" cancelled and blocked timetable slots restored.`,
      };
    } catch {
      return { ok: false, message: 'Unable to cancel meeting right now. Please try again.' };
    }
  };

  const respondToGroupMeeting = async (
    meetingId: string,
    decision: 'ACCEPTED' | 'REJECTED',
    reason?: string
  ): Promise<ActionResult & { meeting?: GroupMeeting }> => {
    if (!currentUser || !hasAnyUserRole(currentUser, ['FACULTY', 'HOD', 'PRINCIPAL'])) {
      return { ok: false, message: 'Unauthorized to respond to meetings.' };
    }
    const target = state.meetings.find((m) => m.id === meetingId);
    if (!target || target.status === 'CANCELLED') {
      return { ok: false, message: 'Active meeting not found.' };
    }
    if (!target.participantIds.includes(currentUser.id)) {
      return { ok: false, message: 'Only invited participants can respond to this meeting.' };
    }
    const isEmergency = Boolean(target.isEmergency || target.meetingType === 'EMERGENCY');
    if (isEmergency && decision === 'REJECTED') {
      return {
        ok: false,
        message: 'Emergency meetings are mandatory and cannot be rejected.',
      };
    }
    const cleanReason = reason?.trim() || undefined;
    if (decision === 'REJECTED' && !cleanReason) {
      return {
        ok: false,
        message: 'Please provide a reason for rejecting the meeting.',
      };
    }

    try {
      const res = await fetch(`/api/meetings/${encodeURIComponent(meetingId)}/respond`, {
        method: 'PATCH',
        credentials: 'include',
        headers: apiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ decision, reason: cleanReason }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        meeting?: GroupMeeting;
        message?: string;
      };
      if (!res.ok || !data.ok || !data.meeting) {
        return { ok: false, message: data.message ?? 'Unable to record meeting response.' };
      }

      const updatedMtg = data.meeting;
      const nextDateOverrides: DateTimetableOverrides = { ...state.dateOverrides };
      if (decision === 'REJECTED') {
        const actorDates = { ...(nextDateOverrides[currentUser.id] ?? {}) };
        if (actorDates[updatedMtg.date]) {
          const slotsObj = { ...actorDates[updatedMtg.date] };
          for (const sId of Object.keys(slotsObj)) {
            if (slotsObj[sId]?.meetingId === meetingId) {
              delete slotsObj[sId];
            }
          }
          if (Object.keys(slotsObj).length > 0) {
            actorDates[updatedMtg.date] = slotsObj;
          } else {
            delete actorDates[updatedMtg.date];
          }
          nextDateOverrides[currentUser.id] = actorDates;
        }
      }

      const organizerNotif: AppNotification = {
        id: `NOTIF-MTGR-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        recipientId: updatedMtg.organizerId,
        title:
          decision === 'ACCEPTED'
            ? `Meeting Accepted: ${updatedMtg.title}`
            : `Meeting Rejected: ${updatedMtg.title}`,
        message:
          decision === 'ACCEPTED'
            ? `${currentUser.name} accepted "${updatedMtg.title}" scheduled on ${updatedMtg.day}, ${updatedMtg.date} (${updatedMtg.timeRange}).`
            : `${currentUser.name} rejected "${updatedMtg.title}" scheduled on ${updatedMtg.day}, ${updatedMtg.date} (${updatedMtg.timeRange}). Reason: ${cleanReason}`,
        category: 'MEETING',
        read: false,
        createdAt: new Date().toISOString(),
        meta: `${updatedMtg.day}, ${updatedMtg.date} · ${updatedMtg.timeRange}`,
        relatedMeetingId: meetingId,
      };

      setState((prev) => ({
        ...prev,
        dateOverrides: nextDateOverrides,
        meetings: prev.meetings.map((m) => (m.id === meetingId ? updatedMtg : m)),
        notifications: [
          organizerNotif,
          ...prev.notifications.filter(
            (n) =>
              !(
                decision === 'REJECTED' &&
                n.category === 'REMINDER' &&
                n.relatedMeetingId === meetingId &&
                n.recipientId === currentUser.id
              )
          ),
        ],
      }));

      void refreshBootstrap();

      return {
        ok: true,
        meeting: updatedMtg,
        message:
          data.message ??
          (decision === 'ACCEPTED'
            ? `You accepted "${updatedMtg.title}".`
            : `You declined "${updatedMtg.title}" and the organizer has been notified.`),
      };
    } catch {
      return { ok: false, message: 'Unable to submit response right now. Please try again.' };
    }
  };

  const rescheduleGroupMeeting = async (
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
    }
  ): Promise<ActionResult> => {
    if (!currentUser || !hasAnyUserRole(currentUser, ['FACULTY', 'HOD', 'PRINCIPAL'])) {
      return { ok: false, message: 'Unauthorized to reschedule meetings.' };
    }
    const target = state.meetings.find((m) => m.id === meetingId);
    if (!target || target.status === 'CANCELLED') {
      return { ok: false, message: 'Active meeting not found.' };
    }
    if (target.organizerId !== currentUser.id && !hasUserRole(currentUser, 'PRINCIPAL')) {
      return { ok: false, message: 'Only the organizer or Principal can reschedule this meeting.' };
    }

    if (target.isEmergency) {
      let sMin = input.startMinutes ?? null;
      let eMin = input.endMinutes ?? null;
      if ((sMin === null || eMin === null) && input.startTime && input.endTime) {
        sMin = parseTimeToMinutes(input.startTime);
        eMin = parseTimeToMinutes(input.endTime);
      } else if ((sMin === null || eMin === null) && input.startSlotId && input.endSlotId) {
        const range = getSlotRange(input.startSlotId, input.endSlotId, {
          includeAvailabilityOnly: true,
        }).filter((s) => !s.isBreak);
        if (range.length > 0) {
          sMin = range[0].startMinutes;
          eMin = range[range.length - 1].endMinutes;
        }
      }
      if (sMin === null || eMin === null) {
        return {
          ok: false,
          message: 'Please choose a valid start and end time (end time must be after start time).',
        };
      }
      const emgCheck = validateEmergencyMeetingDateTime(input.date, sMin, eMin, new Date());
      if (!emgCheck.allowed) {
        return { ok: false, message: emgCheck.message };
      }
    } else {
      const dateCheck = validateFutureOrTodayDate(input.date);
      if (!dateCheck.valid) {
        return { ok: false, message: dateCheck.error ?? PAST_DATE_ERROR };
      }
      if (dateCheck.isHoliday || !dateCheck.workingDay) {
        return { ok: false, message: HOLIDAY_CLASSES_MSG };
      }
    }

    try {
      const res = await fetch(`/api/meetings/${encodeURIComponent(meetingId)}/reschedule`, {
        method: 'PATCH',
        credentials: 'include',
        headers: apiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(input),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        meeting?: GroupMeeting;
        message?: string;
      };
      if (!res.ok || !data.ok || !data.meeting) {
        return { ok: false, message: data.message ?? 'Unable to reschedule meeting.' };
      }

      const updatedMtg = data.meeting;
      const allInvolved = [updatedMtg.organizerId, ...updatedMtg.participantIds];
      const cellType: SlotActivityType = updatedMtg.isEmergency
        ? 'EMERGENCY_MEETING'
        : updatedMtg.organizerRole === 'PRINCIPAL'
          ? 'PRINCIPAL_MEETING'
          : updatedMtg.organizerRole === 'HOD'
            ? 'HOD_MEETING'
            : 'FACULTY_MEETING';

      const nextDateOverrides: DateTimetableOverrides = { ...state.dateOverrides };
      for (const ownerKey of Object.keys(nextDateOverrides)) {
        const ownerDates = { ...nextDateOverrides[ownerKey] };
        let ownerChanged = false;
        for (const dKey of Object.keys(ownerDates)) {
          const slotsObj = { ...ownerDates[dKey] };
          let dChanged = false;
          for (const sId of Object.keys(slotsObj)) {
            if (slotsObj[sId]?.meetingId === meetingId) {
              delete slotsObj[sId];
              dChanged = true;
            }
          }
          if (dChanged) {
            ownerChanged = true;
            if (Object.keys(slotsObj).length > 0) ownerDates[dKey] = slotsObj;
            else delete ownerDates[dKey];
          }
        }
        if (ownerChanged) nextDateOverrides[ownerKey] = ownerDates;
      }

      for (const ownerId of allInvolved) {
        if (
          ownerId !== updatedMtg.organizerId &&
          updatedMtg.participantResponses?.[ownerId]?.status === 'REJECTED'
        ) {
          continue;
        }
        const mDates = { ...(nextDateOverrides[ownerId] ?? {}) };
        const dateSlots = { ...(mDates[updatedMtg.date] ?? {}) };
        for (const sId of updatedMtg.slotIds) {
          dateSlots[sId] = {
            slotId: sId,
            type: cellType,
            title: updatedMtg.isEmergency ? `EMERGENCY: ${updatedMtg.title}` : updatedMtg.title,
            subtitle: `Called by ${updatedMtg.organizerName} · ${updatedMtg.venue}`,
            room: updatedMtg.venue,
            meetingId,
            isEmergency: updatedMtg.isEmergency,
          };
        }
        mDates[updatedMtg.date] = dateSlots;
        nextDateOverrides[ownerId] = mDates;
      }

      const recipients = new Set<string>(updatedMtg.participantIds);
      if (updatedMtg.organizerId !== currentUser.id) recipients.add(updatedMtg.organizerId);
      const reasonText = input.reason?.trim() ? ` Reason: ${input.reason.trim()}` : '';
      const nowIso = new Date().toISOString();
      const reschedNotifs: AppNotification[] = Array.from(recipients).map((rid) => ({
        id: `NOTIF-RSCH-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        recipientId: rid,
        title: `Meeting Rescheduled: ${updatedMtg.title}`,
        message: `"${updatedMtg.title}" organized by ${updatedMtg.organizerName} has been rescheduled to ${updatedMtg.day}, ${updatedMtg.date} (${updatedMtg.timeRange}) at ${updatedMtg.venue}.${reasonText}`,
        category: 'MEETING',
        read: false,
        createdAt: nowIso,
        meta: `${updatedMtg.day}, ${updatedMtg.date} · ${updatedMtg.timeRange}`,
        relatedMeetingId: meetingId,
      }));

      setState((prev) => ({
        ...prev,
        dateOverrides: nextDateOverrides,
        meetings: prev.meetings.map((m) => (m.id === meetingId ? updatedMtg : m)),
        notifications: [
          ...reschedNotifs,
          ...prev.notifications.filter(
            (n) => !(n.category === 'REMINDER' && n.relatedMeetingId === meetingId)
          ),
        ],
      }));

      void refreshBootstrap();

      return { ok: true, message: data.message ?? `Meeting "${updatedMtg.title}" rescheduled.` };
    } catch {
      return { ok: false, message: 'Unable to reschedule meeting. Please retry.' };
    }
  };

  const bookRoomResource = async (input: BookRoomInput): Promise<ActionResult> => {
    if (
      !currentUser ||
      !hasAnyUserRole(currentUser, ['FACULTY', 'HOD', 'PRINCIPAL'])
    ) {
      return {
        ok: false,
        message: 'Only authenticated Faculty, HOD, or Principal accounts can book rooms or labs.',
      };
    }

    const nowDate = new Date();
    const dateCheck = validateFutureOrTodayDate(input.date, nowDate);
    if (!dateCheck.valid) {
      return { ok: false, message: dateCheck.error ?? PAST_DATE_ERROR };
    }
    if (dateCheck.isHoliday) {
      return { ok: false, message: HOLIDAY_CLASSES_MSG };
    }

    const rawSlots = getSlotRange(input.startSlotId, input.endSlotId, { includeAvailabilityOnly: false });
    const instructionalSlots = rawSlots.filter((s) => !s.isBreak);
    if (rawSlots.length === 0 || instructionalSlots.length === 0) {
      return {
        ok: false,
        message: 'Classrooms and laboratories can only be scheduled between 08:45 AM and 04:25 PM, with end time >= start time.',
      };
    }
    const startMinutes = instructionalSlots[0].startMinutes;
    const endMinutes = instructionalSlots[instructionalSlots.length - 1].endMinutes;
    const dateTimeCheck = validateRoomBookingDateTime(input.date, startMinutes, endMinutes, nowDate);
    if (!dateTimeCheck.allowed) {
      return { ok: false, message: dateTimeCheck.message };
    }

    if (!input.purpose.trim()) {
      return { ok: false, message: 'Please enter the academic purpose or session title.' };
    }

    try {
      const res = await fetch('/api/bookings', {
        method: 'POST',
        credentials: 'include',
        headers: apiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          roomId: input.roomId,
          date: input.date,
          startSlotId: input.startSlotId,
          endSlotId: input.endSlotId,
          section: input.section,
          purpose: input.purpose.trim(),
          description: input.description?.trim() || undefined,
        }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        booking?: RoomBooking;
        message?: string;
      };

      if (!res.ok || !data.ok || !data.booking) {
        return {
          ok: false,
          message:
            data.message ?? 'Sorry, this classroom has already been booked for the selected time.',
        };
      }

      const savedBooking = data.booking;
      setState((prev) => ({
        ...prev,
        roomBookings: [savedBooking, ...prev.roomBookings.filter((b) => b.id !== savedBooking.id)],
      }));

      await refreshBookings();

      return {
        ok: true,
        message:
          data.message ??
          `${savedBooking.roomType === 'LAB' ? 'Laboratory' : 'Classroom'} ${savedBooking.roomNumber} booked for ${savedBooking.day}, ${savedBooking.date} (${savedBooking.timeRange}).`,
      };
    } catch {
      return {
        ok: false,
        message: 'Unable to save booking to the database. Please try again.',
      };
    }
  };

  const cancelRoomBooking = async (bookingId: string): Promise<ActionResult> => {
    if (
      !currentUser ||
      !hasAnyUserRole(currentUser, ['FACULTY', 'HOD', 'PRINCIPAL'])
    ) {
      return { ok: false, message: 'Unauthorized to cancel room bookings.' };
    }

    try {
      const res = await fetch(`/api/bookings/${encodeURIComponent(bookingId)}/cancel`, {
        method: 'PATCH',
        credentials: 'include',
        headers: apiHeaders(),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        booking?: RoomBooking;
        message?: string;
      };

      if (!res.ok || !data.ok || !data.booking) {
        return {
          ok: false,
          message: data.message ?? 'Unable to cancel booking.',
        };
      }

      const updated = data.booking;
      setState((prev) => ({
        ...prev,
        roomBookings: prev.roomBookings.map((b) => (b.id === updated.id ? updated : b)),
      }));

      await refreshBookings();

      return {
        ok: true,
        message:
          data.message ??
          `Booking cancelled for ${updated.roomNumber} (${updated.date} · ${updated.timeRange}).`,
      };
    } catch {
      return {
        ok: false,
        message: 'Unable to update booking status in the database. Please try again.',
      };
    }
  };

  const submitRoomRequest = (input: {
    roomId: string;
    day: DayOfWeek;
    date: string;
    slotId: string;
    reason: string;
  }): ActionResult => {
    if (!currentUser) return { ok: false, message: 'Sign in required.' };
    const room = state.rooms.find((r) => r.id === input.roomId);
    if (!room) return { ok: false, message: 'Room not found.' };

    const check = checkRoomRangeAvailability(
      room,
      input.date,
      input.slotId,
      input.slotId,
      state.facultyAndHods,
      state.roomBookings,
      state.principal,
      state.dateOverrides
    );
    if (!check.available) {
      return {
        ok: false,
        message: check.reason ?? `Room ${room.roomNumber} is currently unavailable for this slot.`,
      };
    }

    if (!input.reason.trim()) {
      return { ok: false, message: 'Please enter a reason for the room booking request.' };
    }

    const slotDef = TIME_SLOTS.find((s) => s.id === input.slotId);
    const req: RoomBookingRequest = {
      id: `REQ-${Date.now().toString().slice(-5)}`,
      roomId: room.id,
      roomNumber: room.roomNumber,
      roomName: room.name,
      department: room.department,
      requesterId: currentUser.id,
      requesterName: currentUser.name,
      requesterRole: currentUser.role,
      day: input.day,
      date: input.date,
      slotId: input.slotId,
      timeRange: slotDef?.label ?? input.slotId,
      reason: input.reason.trim(),
      status: 'PENDING',
      createdAt: new Date().toISOString(),
    };

    const deptHod = state.facultyAndHods.find(
      (f) => hasUserRole(f, 'HOD') && f.department === room.department
    );
    const recipientIds = Array.from(
      new Set([...(deptHod ? [deptHod.id] : []), state.principal.id])
    );

    const notifs: AppNotification[] = recipientIds.map((rid) => ({
      id: `NOTIF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      recipientId: rid,
      title: `Room Request: ${room.roomNumber}`,
      message: `${currentUser.name} requested ${room.name} on ${input.day} (${slotDef?.shortLabel}) for: "${input.reason.trim()}"`,
      category: 'ROOM',
      read: false,
      createdAt: new Date().toISOString(),
      meta: `${room.department} · Pending Approval`,
    }));

    setState((prev) => ({
      ...prev,
      roomRequests: [req, ...prev.roomRequests],
      notifications: [...notifs, ...prev.notifications],
    }));

    return {
      ok: true,
      message: `Room booking request submitted for ${room.roomNumber} (${slotDef?.shortLabel}).`,
    };
  };

  const reviewRoomRequest = (
    requestId: string,
    decision: 'APPROVED' | 'REJECTED',
    note?: string
  ): ActionResult => {
    const req = state.roomRequests.find((r) => r.id === requestId);
    if (!req) return { ok: false, message: 'Room request not found.' };

    const updatedRequests = state.roomRequests.map((r) =>
      r.id === requestId
        ? { ...r, status: decision, reviewerNote: note?.trim() || r.reviewerNote }
        : r
    );

    const updatedRooms = state.rooms.map((room) => {
      if (room.id !== req.roomId) return room;
      if (decision === 'APPROVED') {
        const nextSchedule = {
          ...room.schedule,
          [req.day]: {
            ...room.schedule[req.day],
            [req.slotId]: 'RESERVED' as RoomStatus,
          },
        };
        return { ...room, schedule: nextSchedule };
      }
      return room;
    });

    const notif: AppNotification = {
      id: `NOTIF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      recipientId: req.requesterId,
      title: `Room Request ${decision === 'APPROVED' ? 'Approved' : 'Rejected'}`,
      message: `${req.roomNumber} (${req.roomName}) on ${req.day} (${req.timeRange}) has been ${decision.toLowerCase()}.${note?.trim() ? ` Note: "${note.trim()}"` : ''}`,
      category: 'ROOM',
      read: false,
      createdAt: new Date().toISOString(),
    };

    setState((prev) => ({
      ...prev,
      roomRequests: updatedRequests,
      rooms: updatedRooms,
      notifications: [notif, ...prev.notifications],
    }));

    syncScheduleToServer({
      rooms: updatedRooms.map((r) => ({
        id: r.id,
        currentStatus: r.currentStatus,
        schedule: r.schedule,
      })),
    });

    return {
      ok: true,
      message: `Room request for ${req.roomNumber} ${decision.toLowerCase()}.`,
    };
  };

  const updateRoomStatus = (
    roomId: string,
    newStatus: RoomStatus,
    day?: DayOfWeek,
    slotId?: string
  ) => {
    const nextRooms = state.rooms.map((r) => {
      if (r.id !== roomId) return r;
      if (day && slotId) {
        return {
          ...r,
          schedule: {
            ...r.schedule,
            [day]: { ...r.schedule[day], [slotId]: newStatus },
          },
        };
      }
      return { ...r, currentStatus: newStatus };
    });

    setState((prev) => ({
      ...prev,
      rooms: nextRooms,
    }));

    syncScheduleToServer({
      rooms: nextRooms.map((r) => ({
        id: r.id,
        currentStatus: r.currentStatus,
        schedule: r.schedule,
      })),
    });
  };

  const addDepartment = (code: string, name: string, building: string): ActionResult => {
    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode || !name.trim() || !building.trim()) {
      return { ok: false, message: 'Department code, name, and building are required.' };
    }
    if (state.departments.some((d) => d.code === cleanCode)) {
      return { ok: false, message: `Department ${cleanCode} already exists.` };
    }
    const newDept: Department = {
      id: cleanCode,
      code: cleanCode,
      name: name.trim(),
      building: building.trim(),
    };
    setState((prev) => ({
      ...prev,
      departments: [...prev.departments, newDept],
    }));
    return { ok: true, message: `Department ${cleanCode} (${name.trim()}) added.` };
  };

  const markNotificationRead = (notifId: string) => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.id === notifId ? { ...n, read: true } : n
      ),
    }));
    void fetch(`/api/notifications/${encodeURIComponent(notifId)}/read`, {
      method: 'PATCH',
      credentials: 'include',
      headers: apiHeaders(),
    }).catch(() => {});
  };

  const markAllNotificationsRead = () => {
    if (!currentUser) return;
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.recipientId === currentUser.id ? { ...n, read: true } : n
      ),
    }));
    void fetch('/api/notifications/read', {
      method: 'PATCH',
      credentials: 'include',
      headers: apiHeaders(),
    }).catch(() => {});
  };

  const simulateReminders = (): number => {
    if (!currentUser) return 0;
    const generated: AppNotification[] = [];
    const today = getTodayDateString();
    const existingReminderKeys = new Set(
      state.notifications
        .filter((n) => n.recipientId === currentUser.id && n.category === 'REMINDER')
        .map((n) => `${n.relatedAppointmentId ?? ''}|${n.relatedMeetingId ?? ''}|${n.title}`)
    );

    // Sync real 10-minute backend reminders right away
    void fetch('/api/reminders/check', {
      method: 'POST',
      credentials: 'include',
      headers: apiHeaders(),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { ok?: boolean; notifications?: AppNotification[] } | null) => {
        if (data?.ok && Array.isArray(data.notifications)) {
          void refreshBootstrap();
        }
      })
      .catch(() => {});

    if (currentUser.role === 'STUDENT') {
      const upcoming = state.appointments.filter(
        (a) =>
          a.studentId === currentUser.id &&
          (a.status === 'ACCEPTED' || a.status === 'PENDING')
      );
      upcoming.forEach((a) => {
        const facultyCabin =
          state.facultyAndHods.find((f) => f.id === a.facultyId)?.cabin ?? 'Faculty Office';
        const title = 'Meeting Reminder (10 Mins Prior)';
        const dedupSig = `${a.id}||${title}`;
        if (existingReminderKeys.has(dedupSig)) return;
        existingReminderKeys.add(dedupSig);
        generated.push({
          id: `REM-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          recipientId: currentUser.id,
          title,
          message: `Upcoming meeting with ${a.facultyName} starts in 10 minutes on ${a.day}, ${a.date} (${a.timeRange}) at ${facultyCabin}. Student: ${a.studentName}.`,
          category: 'REMINDER',
          read: false,
          createdAt: new Date().toISOString(),
          meta: `${a.day}, ${a.date} · ${a.timeRange} · ${facultyCabin}`,
          relatedAppointmentId: a.id,
        });
      });
    } else if (hasAnyUserRole(currentUser, ['FACULTY', 'HOD'])) {
      const staffUser = currentUser as FacultyUser;
      const stuAppts = state.appointments.filter(
        (a) =>
          a.facultyId === currentUser.id &&
          (a.status === 'ACCEPTED' || a.status === 'PENDING')
      );
      stuAppts.forEach((a) => {
        const title = 'Student Meeting Reminder (10 Mins Prior)';
        const dedupSig = `${a.id}||${title}`;
        if (existingReminderKeys.has(dedupSig)) return;
        existingReminderKeys.add(dedupSig);
        generated.push({
          id: `REM-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          recipientId: currentUser.id,
          title,
          message: `Student meeting with ${a.studentName} (${a.studentAuid}) starts in 10 minutes on ${a.day}, ${a.date} (${a.timeRange}) at ${staffUser.cabin}. Purpose: ${a.reason}`,
          category: 'REMINDER',
          read: false,
          createdAt: new Date().toISOString(),
          meta: `${a.day}, ${a.date} · ${a.timeRange} · ${staffUser.cabin}`,
          relatedAppointmentId: a.id,
        });
      });
      const relevantMtgs = state.meetings.filter(
        (m) =>
          m.status !== 'CANCELLED' &&
          (m.organizerId === currentUser.id ||
            (m.participantIds.includes(currentUser.id) &&
              m.participantResponses?.[currentUser.id]?.status !== 'REJECTED'))
      );
      relevantMtgs.forEach((m) => {
        const isPrincipalMtg = m.organizerRole === 'PRINCIPAL' || m.meetingType === 'PRINCIPAL';
        const isHod = m.organizerRole === 'HOD';
        const title = m.isEmergency
          ? 'EMERGENCY: Meeting Reminder (10 Mins Prior)'
          : isPrincipalMtg
            ? 'Principal Meeting Reminder (10 Mins Prior)'
            : isHod
              ? 'HOD Meeting Reminder (10 Mins Prior)'
              : 'Meeting Reminder (10 Mins Prior)';
        const dedupSig = `|${m.id}|${title}`;
        if (existingReminderKeys.has(dedupSig)) return;
        existingReminderKeys.add(dedupSig);
        generated.push({
          id: `REM-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          recipientId: currentUser.id,
          title,
          message: `"${m.title}" organized by ${m.organizerName} (${m.organizerRole}) begins in 10 minutes on ${m.day}, ${m.date} (${m.timeRange}) at ${m.venue}.`,
          category: 'REMINDER',
          read: false,
          createdAt: new Date().toISOString(),
          meta: `${m.day}, ${m.date} · ${m.timeRange} · ${m.venue}`,
          relatedMeetingId: m.id,
          isEmergency: m.isEmergency,
        });
      });
    } else if (currentUser.role === 'PRINCIPAL') {
      const relevantMtgs = state.meetings.filter(
        (m) =>
          m.status !== 'CANCELLED' &&
          (m.organizerId === currentUser.id ||
            (m.participantIds.includes(currentUser.id) &&
              m.participantResponses?.[currentUser.id]?.status !== 'REJECTED'))
      );
      relevantMtgs.forEach((m) => {
        const title = m.isEmergency
          ? 'EMERGENCY: Principal Meeting Reminder (10 Mins Prior)'
          : 'Principal Meeting Reminder (10 Mins Prior)';
        const dedupSig = `|${m.id}|${title}`;
        if (existingReminderKeys.has(dedupSig)) return;
        existingReminderKeys.add(dedupSig);
        generated.push({
          id: `REM-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          recipientId: currentUser.id,
          title,
          message: `"${m.title}" at ${m.venue} starts in 10 minutes on ${m.day}, ${m.date} (${m.timeRange}).`,
          category: 'REMINDER',
          read: false,
          createdAt: new Date().toISOString(),
          meta: `${m.day}, ${m.date} · ${m.timeRange} · ${m.venue}`,
          relatedMeetingId: m.id,
          isEmergency: m.isEmergency,
        });
      });
    }

    if (generated.length === 0) {
      const checkTitle = 'Schedule Reminder Check';
      const hasCheck = existingReminderKeys.has(`||${checkTitle}`);
      if (!hasCheck) {
        generated.push({
          id: `REM-${Date.now()}`,
          recipientId: currentUser.id,
          title: checkTitle,
          message: 'All upcoming meeting reminders are active and will alert 10 minutes before start time.',
          category: 'REMINDER',
          read: false,
          createdAt: new Date().toISOString(),
          meta: `10-min reminder system active · ${today}`,
        });
      }
    }

    if (generated.length > 0) {
      setState((prev) => ({
        ...prev,
        notifications: [...generated, ...prev.notifications],
      }));
    }

    return generated.length;
  };

  const resetDemoData = () => {
    authTokenRef.current = null;
    void fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: apiHeaders(),
    }).catch(() => {});
    localStorage.removeItem(STORAGE_KEY);
    setState((prev) => ({
      departments: INITIAL_DEPARTMENTS,
      students: INITIAL_STUDENTS,
      facultyAndHods: INITIAL_FACULTY_AND_HODS,
      principal: INITIAL_PRINCIPAL,
      dateOverrides: {},
      appointments: INITIAL_APPOINTMENTS,
      reservedAppointmentSlots: [],
      meetings: INITIAL_MEETINGS,
      rooms: INITIAL_ROOMS,
      roomBookings: prev.roomBookings,
      roomRequests: INITIAL_ROOM_REQUESTS,
      notifications: INITIAL_NOTIFICATIONS,
      changeHistory: INITIAL_CHANGE_HISTORY,
      currentUserId: null,
      currentUserRole: null,
    }));
  };

  const facultyList = state.facultyAndHods.filter((f) => hasUserRole(f, 'FACULTY'));
  const hodList = state.facultyAndHods.filter((f) => hasUserRole(f, 'HOD'));

  return (
    <AppContext.Provider
      value={{
        departments: state.departments,
        students: state.students,
        facultyList,
        hodList,
        facultyAndHods: state.facultyAndHods,
        principal: state.principal,
        dateOverrides: state.dateOverrides,
        appointments: state.appointments,
        reservedAppointmentSlots: state.reservedAppointmentSlots,
        meetings: state.meetings,
        rooms: state.rooms,
        roomBookings: state.roomBookings,
        roomRequests: state.roomRequests,
        notifications: state.notifications,
        changeHistory: state.changeHistory,
        currentUser,
        login,
        switchActiveRole,
        logout,
        bookAppointment,
        respondToAppointment,
        rescheduleAppointment,
        updateTimetableSlot,
        swapTimetableSlots,
        rescheduleClassSlot,
        createGroupMeeting,
        scheduleEmergencyMeeting,
        cancelGroupMeeting,
        respondToGroupMeeting,
        rescheduleGroupMeeting,
        bookRoomResource,
        cancelRoomBooking,
        refreshBookings,
        refreshBootstrap,
        submitRoomRequest,
        reviewRoomRequest,
        updateRoomStatus,
        addDepartment,
        markNotificationRead,
        markAllNotificationsRead,
        simulateReminders,
        resetDemoData,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
