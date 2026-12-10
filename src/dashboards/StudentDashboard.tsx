import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  BellRing,
  Building2,
  Calendar,
  CalendarDays,
  CalendarPlus,
  CheckCheck,
  CheckCircle2,
  Clock,
  GraduationCap,
  Hash,
  Home,
  Mail,
  Phone,
  Search,
  User,
  Users,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Avatar } from '../components/Avatar';
import { DashboardShell, NavItem } from '../components/DashboardShell';
import { TimetableGrid } from '../components/TimetableGrid';
import { AppointmentBookingModal } from '../components/AppointmentBookingModal';
import { CancellationReasonModal } from '../components/CancellationReasonModal';
import { DayOfWeek, FacultyUser, StudentAppointment } from '../types';
import {
  CLASS_INSTRUCTIONAL_SLOTS,
  formatDisplayDate,
  getAcademicYearFromAuid,
  getCalendarDayName,
  getCurrentMinutesIst,
  getDegreeFromAuid,
  getDepartmentFullName,
  getEffectiveTimetableCell,
  getFacultyFreeIntervalsForDate,
  getLiveStatusLabel,
  getNextDateForDay,
  getTodayDateString,
  HOLIDAY_CLASSES_MSG,
  HOLIDAY_FACULTY_MSG,
  INSTITUTION_TIMEZONE,
  isTodayWeekend,
  isWithinWorkingHours,
  LiveFacultyStatus,
  matchesStaffSearch,
  parseTimeRangeToMinutes,
  PAST_DATE_ERROR,
  TIME_SLOTS,
  validateFutureOrTodayDate,
} from '../utils/scheduleUtils';

type StudentTab = 'home' | 'profile' | 'search' | 'appointments' | 'notifications';

interface NavSnapshot {
  tab: StudentTab;
  facultyId: string | null;
}

function getStatusBadgeClasses(status: LiveFacultyStatus | 'Holiday'): string {
  if (status === 'Free') {
    return 'bg-emerald-50 text-emerald-800 border-emerald-200';
  }
  if (status === 'Lunch Break' || status === 'Tea Break' || status === 'Holiday') {
    return 'bg-amber-50 text-amber-800 border-amber-200';
  }
  if (status === 'Busy') {
    return 'bg-rose-50 text-rose-800 border-rose-200';
  }
  return 'bg-slate-100 text-slate-700 border-slate-300';
}

function getAppointmentTimestamp(appt: StudentAppointment): number {
  const [y, m, d] = appt.date.split('-').map(Number);
  const parsed = parseTimeRangeToMinutes(appt.timeRange);
  const slotDef = TIME_SLOTS.find((s) => s.id === appt.slotId);
  const startMins = appt.startMinutes ?? parsed?.startMinutes ?? slotDef?.startMinutes ?? 9 * 60;
  return (
    Date.UTC(y, (m || 1) - 1, d || 1, Math.floor(startMins / 60), startMins % 60) -
    330 * 60000
  );
}

function getReminderTimingLabel(appt: StudentAppointment, now: Date): { label: string; urgent: boolean } {
  const [y, m, d] = appt.date.split('-').map(Number);
  const parsed = parseTimeRangeToMinutes(appt.timeRange);
  const slotDef = TIME_SLOTS.find((s) => s.id === appt.slotId);
  const startMins = appt.startMinutes ?? parsed?.startMinutes ?? slotDef?.startMinutes ?? 9 * 60;
  const endMins = appt.endMinutes ?? parsed?.endMinutes ?? slotDef?.endMinutes ?? startMins + 15;
  const startMs =
    Date.UTC(y, (m || 1) - 1, d || 1, Math.floor(startMins / 60), startMins % 60) -
    330 * 60000;
  const endMs =
    Date.UTC(y, (m || 1) - 1, d || 1, Math.floor(endMins / 60), endMins % 60) -
    330 * 60000;
  const nowMs = now.getTime();
  if (nowMs >= startMs && nowMs < endMs) {
    return { label: 'Happening Now', urgent: true };
  }
  const diffMins = Math.floor((startMs - nowMs) / 60000);
  if (diffMins <= 0) {
    return { label: 'Scheduled Today', urgent: false };
  }
  if (diffMins <= 60) {
    return { label: `In ${diffMins} min`, urgent: diffMins <= 15 };
  }
  const diffHrs = Math.floor(diffMins / 60);
  const remMins = diffMins % 60;
  if (diffHrs < 24) {
    return { label: remMins > 0 ? `In ${diffHrs}h ${remMins}m` : `In ${diffHrs}h`, urgent: false };
  }
  const diffDays = Math.ceil(diffHrs / 24);
  return { label: `In ${diffDays} day${diffDays === 1 ? '' : 's'}`, urgent: false };
}

export const StudentDashboard: React.FC = () => {
  const {
    currentUser,
    departments,
    facultyAndHods,
    appointments,
    meetings,
    dateOverrides,
    notifications,
    respondToAppointment,
    markNotificationRead,
    markAllNotificationsRead,
  } = useApp();

  const [navStack, setNavStack] = useState<NavSnapshot[]>([{ tab: 'home', facultyId: null }]);
  const currentNav = navStack[navStack.length - 1];
  const activeTab = currentNav.tab;

  const [now, setNow] = useState<Date>(() => new Date());

  // Faculty search state
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [availabilityDate, setAvailabilityDate] = useState<string>(() => getTodayDateString());

  // Booking modal state
  const [bookingTarget, setBookingTarget] = useState<{
    faculty: FacultyUser;
    day: DayOfWeek;
    slotId?: string;
    initialDate?: string;
  } | null>(null);
  const [bookingBanner, setBookingBanner] = useState<string | null>(null);
  const [cancellingAppointment, setCancellingAppointment] = useState<StudentAppointment | null>(null);
  const [apptFilter, setApptFilter] = useState<
    'ALL' | 'PENDING' | 'ACCEPTED' | 'CANCELLED' | 'REJECTED' | 'RESCHEDULED_EMERGENCY'
  >('ALL');

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 15000);
    return () => window.clearInterval(timer);
  }, []);

  const navigateTo = (tab: StudentTab, facultyId: string | null = null) => {
    setNavStack((prev) => {
      const top = prev[prev.length - 1];
      if (top.tab === tab && top.facultyId === facultyId) return prev;
      return [...prev, { tab, facultyId }];
    });
  };

  const handleGoBack = () => {
    setNavStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
  };

  const studentId = currentUser?.id ?? '';

  const myAppointments = useMemo(
    () => appointments.filter((a) => a.studentId === studentId),
    [appointments, studentId]
  );

  const todayDateStr = getTodayDateString(now);

  // Strictly scoped to logged-in student, excluding CANCELLED, REJECTED, RESCHEDULED_EMERGENCY, and past meetings
  const upcomingReminders = useMemo(() => {
    const nowMins = getCurrentMinutesIst(now);
    return myAppointments
      .filter((a) => {
        if (a.status !== 'ACCEPTED' && a.status !== 'PENDING') return false;
        if (a.date < todayDateStr) return false;
        if (a.date === todayDateStr) {
          const parsed = parseTimeRangeToMinutes(a.timeRange);
          const slotDef = TIME_SLOTS.find((s) => s.id === a.slotId);
          const endMins = a.endMinutes ?? parsed?.endMinutes ?? slotDef?.endMinutes ?? 24 * 60;
          if (endMins <= nowMins) return false;
        }
        return true;
      })
      .sort((a, b) => getAppointmentTimestamp(a) - getAppointmentTimestamp(b));
  }, [myAppointments, todayDateStr, now]);

  const upcomingAccepted = useMemo(
    () => upcomingReminders.filter((a) => a.status === 'ACCEPTED'),
    [upcomingReminders]
  );

  const myNotifications = useMemo(
    () =>
      notifications
        .filter((n) => n.recipientId === studentId)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [notifications, studentId]
  );

  if (!currentUser || currentUser.role !== 'STUDENT') return null;

  const pendingCount = upcomingReminders.filter((a) => a.status === 'PENDING').length;
  const unreadNotifCount = myNotifications.filter((n) => !n.read).length;

  const navItems: NavItem[] = [
    { id: 'home', label: 'Home', icon: <Home className="w-4 h-4" /> },
    { id: 'profile', label: 'My Profile', icon: <User className="w-4 h-4" /> },
    { id: 'search', label: 'Search Faculty', icon: <Search className="w-4 h-4" /> },
    {
      id: 'appointments',
      label: 'My Appointments',
      icon: <Calendar className="w-4 h-4" />,
      badgeCount: pendingCount,
    },
    {
      id: 'notifications',
      label: 'Notifications',
      icon: <Bell className="w-4 h-4" />,
      badgeCount: unreadNotifCount,
    },
  ];

  const matchingFaculty = facultyAndHods.filter((f) => {
    if (deptFilter !== 'ALL' && f.department !== deptFilter) return false;
    return matchesStaffSearch(f, searchQuery);
  });

  const weekendHoliday = isTodayWeekend(now);
  const withinWorkingHoursNow = isWithinWorkingHours(now);
  const todayCalendarDay = getCalendarDayName(todayDateStr);
  const studentDeptFullName = getDepartmentFullName(currentUser.department);

  const searchDateCheck = validateFutureOrTodayDate(availabilityDate);
  const isSearchDateHoliday = searchDateCheck.valid && searchDateCheck.isHoliday;
  const isSearchToday = availabilityDate === todayDateStr;

  const getFacultyAvailabilityForSearchDate = (
    fac: FacultyUser
  ): { badge: LiveFacultyStatus | 'Holiday'; freeSlotsCount: number } => {
    if (!searchDateCheck.valid) {
      return { badge: 'Unavailable', freeSlotsCount: 0 };
    }
    if (searchDateCheck.isHoliday || !searchDateCheck.workingDay) {
      return { badge: 'Holiday', freeSlotsCount: 0 };
    }
    const freeIntervals = getFacultyFreeIntervalsForDate(
      fac,
      availabilityDate,
      appointments,
      meetings,
      now,
      dateOverrides
    );
    const usableIntervals = freeIntervals.filter((iv) => iv.durationMinutes > 5);
    const freeSlotsCount = CLASS_INSTRUCTIONAL_SLOTS.filter((slot) => {
      const cell = getEffectiveTimetableCell(
        fac,
        availabilityDate,
        slot.id,
        dateOverrides,
        meetings,
        appointments
      );
      return cell.type === 'FREE' || cell.type === 'CANCELLED';
    }).length;

    if (isSearchToday) {
      if (!isWithinWorkingHours(now, fac)) {
        return {
          badge: 'Unavailable',
          freeSlotsCount: 0,
        };
      }
      return {
        badge: getLiveStatusLabel(fac, appointments, undefined, undefined, now, meetings, dateOverrides),
        freeSlotsCount: usableIntervals.length,
      };
    }

    return {
      badge: usableIntervals.length > 0 ? 'Free' : 'Busy',
      freeSlotsCount,
    };
  };

  const availableTodayCount =
    weekendHoliday || !withinWorkingHoursNow
      ? 0
      : facultyAndHods.filter(
          (f) => getLiveStatusLabel(f, appointments, undefined, undefined, now, meetings, dateOverrides) === 'Free'
        ).length;

  const availableMatchingCount =
    !searchDateCheck.valid || isSearchDateHoliday
      ? 0
      : matchingFaculty.filter((f) => getFacultyAvailabilityForSearchDate(f).badge === 'Free').length;

  const crossDeptQuickFaculty = (() => {
    const picked: FacultyUser[] = [];
    const seenDepts = new Set<string>();
    for (const f of facultyAndHods) {
      if (!seenDepts.has(f.department)) {
        picked.push(f);
        seenDepts.add(f.department);
      }
      if (picked.length === 4) break;
    }
    if (picked.length < 4) {
      for (const f of facultyAndHods) {
        if (!picked.some((p) => p.id === f.id)) {
          picked.push(f);
          if (picked.length === 4) break;
        }
      }
    }
    return picked;
  })();

  const liveSelectedFaculty = currentNav.facultyId
    ? facultyAndHods.find((f) => f.id === currentNav.facultyId) ?? null
    : null;

  const academicYear = currentUser.academicYear ?? getAcademicYearFromAuid(currentUser.auid);
  const degree = currentUser.degree ?? getDegreeFromAuid(currentUser.auid);

  const pageTitleMap: Record<StudentTab, string> = {
    home: 'Student Dashboard',
    profile: 'My Profile',
    search: liveSelectedFaculty ? `${liveSelectedFaculty.name} · Timetable` : 'Search Faculty',
    appointments: 'My Appointment Requests',
    notifications: 'Notifications',
  };

  const handleCancelStudentRequest = (appt: StudentAppointment) => {
    setCancellingAppointment(appt);
  };

  return (
    <DashboardShell
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={(tab) => navigateTo(tab as StudentTab, null)}
      pageTitle={pageTitleMap[activeTab]}
      canGoBack={navStack.length > 1}
      onBack={handleGoBack}
    >
      {bookingBanner && (
        <div className="mb-5 px-4 py-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-medium text-emerald-900 flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{bookingBanner}</span>
          </span>
          <button
            type="button"
            onClick={() => setBookingBanner(null)}
            className="text-emerald-700 font-semibold hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* HOME TAB */}
      {activeTab === 'home' && (
        <div className="space-y-6">
          {/* Student Profile Banner */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex items-center gap-4">
              <Avatar name={currentUser.name} src={currentUser.avatar} size="xl" />
              <div className="space-y-1">
                <h2 className="text-xl font-display font-bold text-slate-900">
                  {currentUser.name}
                </h2>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600">
                  <span className="font-mono font-semibold text-[#0F294A] tabular-nums">
                    AUID: {currentUser.auid}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {studentDeptFullName} ({currentUser.department})
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{currentUser.semester}</span>
                </div>
                <p className="text-xs text-slate-500">
                  {todayCalendarDay} · {formatDisplayDate(todayDateStr)}
                  {weekendHoliday
                    ? ` · ${HOLIDAY_CLASSES_MSG}`
                    : !withinWorkingHoursNow
                      ? ' · Outside Working Hours (08:45 AM – 04:25 PM IST)'
                      : ' · Official Working Hours Active (08:45 AM – 04:25 PM IST)'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => navigateTo('profile')}
                className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer"
              >
                <User className="w-4 h-4" />
                <span>My Profile</span>
              </button>
              <button
                type="button"
                onClick={() => navigateTo('search')}
                className="px-4 py-2.5 bg-[#0F294A] hover:bg-[#163A66] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer"
              >
                <Search className="w-4 h-4" />
                <span>Search Faculty & Book Slot</span>
              </button>
            </div>
          </div>

          {weekendHoliday && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">
                {HOLIDAY_CLASSES_MSG} · {HOLIDAY_FACULTY_MSG}
              </span>
              <span className="text-amber-800">
                Saturday and Sunday are weekly holidays. Weekday slots (Mon–Fri, 08:45 AM – 04:25 PM IST) remain open for advance booking.
              </span>
            </div>
          )}

          {!weekendHoliday && !withinWorkingHoursNow && (
            <div className="bg-slate-100 border border-slate-200 rounded-xl px-4 py-3 text-xs text-slate-800 flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">
                Outside Official Working Hours (08:45 AM – 04:25 PM IST)
              </span>
              <span className="text-slate-600">
                All faculty live statuses currently display Unavailable. You can still browse faculty timetables and schedule upcoming weekday appointments.
              </span>
            </div>
          )}

          {/* Summary Metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="text-xs text-slate-500 font-medium">Confirmed Meetings</div>
              <div className="text-2xl font-display font-bold text-[#0F294A] mt-1 tabular-nums">
                {upcomingAccepted.length}
              </div>
              <div className="text-xs text-slate-500 mt-1">10-minute prior reminder active</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="text-xs text-slate-500 font-medium">Pending Requests</div>
              <div className="text-2xl font-display font-bold text-amber-700 mt-1 tabular-nums">
                {pendingCount}
              </div>
              <div className="text-xs text-slate-500 mt-1">Awaiting faculty review</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="text-xs text-slate-500 font-medium">Available Faculty & HODs Now</div>
              <div className="text-2xl font-display font-bold text-emerald-700 mt-1 tabular-nums">
                {`${availableTodayCount} / ${facultyAndHods.length}`}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                {weekendHoliday
                  ? HOLIDAY_FACULTY_MSG
                  : !withinWorkingHoursNow
                    ? 'Outside working hours (08:45 AM – 04:25 PM IST)'
                    : 'Live availability across departments'}
              </div>
            </div>
          </div>

          {/* Upcoming Meeting Reminders + Quick Faculty Finder */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-display font-bold text-slate-900">
                    Meeting Reminders ({upcomingReminders.length})
                  </h3>
                  <p className="text-xs text-slate-500">
                    All upcoming confirmed and pending meetings for your AUID
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigateTo('appointments')}
                  className="text-xs font-semibold text-[#0F294A] hover:underline shrink-0 cursor-pointer"
                >
                  All Requests →
                </button>
              </div>
              {upcomingReminders.length === 0 ? (
                <div className="p-6 text-center bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-500">
                  No upcoming faculty meetings scheduled. Search for a faculty member to book an appointment.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {upcomingReminders.map((appt) => {
                    const timing = getReminderTimingLabel(appt, now);
                    const isAccepted = appt.status === 'ACCEPTED';
                    const isRescheduled = Boolean(
                      appt.rescheduledAt || appt.previousDate || appt.previousTimeRange
                    );
                    const facultyCabin =
                      facultyAndHods.find((f) => f.id === appt.facultyId)?.cabin ?? 'Faculty Office';
                    return (
                      <div
                        key={appt.id}
                        className={`py-3.5 space-y-2 ${
                          timing.urgent && isAccepted
                            ? 'bg-teal-50/70 border border-teal-200 rounded-lg px-3 my-1.5'
                            : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-sm font-semibold text-slate-900">
                              {appt.facultyName}
                            </span>
                            <span className="text-xs text-slate-500 ml-2">
                              {appt.facultyDepartment}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            {isRescheduled && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded border bg-indigo-50 text-indigo-800 border-indigo-200">
                                Rescheduled
                              </span>
                            )}
                            <span className="text-[10px] font-mono font-semibold text-[#0F294A] bg-blue-50 border border-blue-200 px-2 py-0.5 rounded tabular-nums inline-flex items-center gap-1">
                              <BellRing className="w-3 h-3" />
                              {timing.label}
                            </span>
                            <span
                              className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
                                isAccepted
                                  ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                                  : 'text-amber-800 bg-amber-50 border-amber-200'
                              }`}
                            >
                              {isAccepted ? 'Accepted' : 'Pending Review'}
                            </span>
                          </div>
                        </div>
                        <div className="text-xs text-slate-700 font-mono tabular-nums flex items-center gap-2">
                          <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>
                            {appt.day}, {formatDisplayDate(appt.date)} · {appt.timeRange}
                            {appt.durationMinutes ? ` (${appt.durationMinutes} min)` : ''} · Location: {facultyCabin}
                          </span>
                        </div>
                        {isRescheduled && (appt.previousDate || appt.previousTimeRange) && (
                          <div className="text-[11px] text-indigo-900 bg-indigo-50/80 border border-indigo-200 rounded-md px-2.5 py-1.5">
                            <span className="font-semibold">Rescheduled from: </span>
                            <span className="font-mono line-through">
                              {appt.previousDate ?? ''} · {appt.previousTimeRange ?? ''}
                            </span>
                            {appt.rescheduleReason && (
                              <span className="block mt-0.5">Reason: {appt.rescheduleReason}</span>
                            )}
                          </div>
                        )}
                        <p className="text-xs text-slate-700">
                          <span className="font-semibold text-slate-900">Purpose: </span>
                          {appt.reason}
                        </p>
                        {appt.facultyMessage && (
                          <p className="text-xs text-[#0F294A] bg-blue-50 border border-blue-100 rounded-md px-2.5 py-1.5">
                            Faculty Note: {appt.facultyMessage}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Quick Faculty Finder */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-display font-bold text-slate-900">
                  Faculty Quick Access (All Departments)
                </h3>
                <button
                  type="button"
                  onClick={() => navigateTo('search')}
                  className="text-xs font-semibold text-[#0F294A] hover:underline cursor-pointer"
                >
                  View All
                </button>
              </div>
              <div className="divide-y divide-slate-100">
                {crossDeptQuickFaculty.map((fac) => {
                  const status = getLiveStatusLabel(
                    fac,
                    appointments,
                    undefined,
                    undefined,
                    now,
                    meetings,
                    dateOverrides
                  );
                  return (
                    <div
                      key={fac.id}
                      className="py-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar name={fac.name} src={fac.avatar} size="md" />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 truncate">
                            {fac.name}
                          </div>
                          <div className="text-xs text-slate-500 truncate">
                            {fac.department} · {fac.subjects[0]}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${getStatusBadgeClasses(
                            status
                          )}`}
                        >
                          {status}
                        </span>
                        <button
                          type="button"
                          onClick={() => navigateTo('search', fac.id)}
                          className="text-xs font-semibold text-[#0F294A] hover:underline cursor-pointer"
                        >
                          Timetable
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MY PROFILE TAB */}
      {activeTab === 'profile' && (
        <div className="space-y-6 max-w-4xl">
          <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="flex items-center gap-4">
              <Avatar name={currentUser.name} src={currentUser.avatar} size="xl" />
              <div className="space-y-1">
                <div className="inline-flex items-center gap-2">
                  <h2 className="text-xl font-display font-bold text-slate-900">
                    {currentUser.name}
                  </h2>
                  <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-md bg-blue-50 text-[#0F294A] border border-blue-200">
                    Student
                  </span>
                </div>
                <p className="text-xs font-mono font-semibold text-[#0F294A] tabular-nums">
                  AUID: {currentUser.auid}
                </p>
                <p className="text-xs text-slate-600">
                  {studentDeptFullName} ({currentUser.department}) · {academicYear}
                </p>
              </div>
            </div>
            <div className="text-xs text-slate-500 sm:text-right">
              <div>Acharya Institute of Technology</div>
              <div className="font-medium text-slate-700 mt-0.5">{currentUser.semester}</div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div>
              <h3 className="text-base font-display font-bold text-slate-900">
                Institutional Student Profile
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Official academic identity and contact record linked to your signed-in Student AUID.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 text-[#0F294A]">
                  <User className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-slate-500">Student Name</div>
                  <div className="text-sm font-semibold text-slate-900 mt-0.5">
                    {currentUser.name}
                  </div>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 text-[#0F294A]">
                  <Hash className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-slate-500">Student AUID</div>
                  <div className="text-sm font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                    {currentUser.auid}
                  </div>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 text-[#0F294A]">
                  <Building2 className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-slate-500">Department</div>
                  <div className="text-sm font-semibold text-slate-900 mt-0.5">
                    {studentDeptFullName} ({currentUser.department})
                  </div>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 text-[#0F294A]">
                  <CalendarDays className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-slate-500">Academic Year</div>
                  <div className="text-sm font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                    {academicYear}
                  </div>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 text-[#0F294A]">
                  <GraduationCap className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-slate-500">Degree</div>
                  <div className="text-sm font-semibold text-slate-900 mt-0.5">
                    {degree}
                  </div>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 text-[#0F294A]">
                  <Mail className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-slate-500">Email Address</div>
                  <div className="text-sm font-mono font-medium text-slate-900 mt-0.5 break-all">
                    {currentUser.email}
                  </div>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 text-[#0F294A]">
                  <Users className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-slate-500">Section</div>
                  <div className="text-sm font-semibold text-slate-900 mt-0.5">
                    {currentUser.section ?? currentUser.semester}
                  </div>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 text-[#0F294A]">
                  <Phone className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-slate-500">Contact Number</div>
                  <div className="text-sm font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                    {currentUser.phone}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SEARCH FACULTY TAB */}
      {activeTab === 'search' && !liveSelectedFaculty && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Select Department
                </label>
                <select
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">All Departments (All Faculties)</option>
                  {departments.map((d) => (
                    <option key={d.code} value={d.code}>
                      {d.name} ({d.code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="search-availability-date"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Check Availability Date
                </label>
                <input
                  id="search-availability-date"
                  type="date"
                  min={todayDateStr}
                  value={availabilityDate}
                  onChange={(e) => setAvailabilityDate(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm font-mono border border-slate-300 rounded-lg bg-white tabular-nums"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Search Faculty, ID, or Subject
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search by Faculty Name, Email, AUID, Department, or Subject"
                    className="w-full pl-10 pr-4 py-2.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
              <span className="text-slate-600">
                Showing faculty across{' '}
                <strong className="text-slate-900">
                  {deptFilter === 'ALL' ? 'All Departments' : getDepartmentFullName(deptFilter)}
                </strong>
                {searchDateCheck.valid ? ` · ${searchDateCheck.dayName}, ${formatDisplayDate(availabilityDate)}` : ''}
              </span>
              <span className="font-mono font-semibold text-[#0F294A] tabular-nums">
                Available Faculty: {availableMatchingCount} / {matchingFaculty.length}
              </span>
            </div>

            {!searchDateCheck.valid && (
              <div
                role="alert"
                className="bg-rose-50 border border-rose-200 rounded-lg px-3.5 py-2.5 text-xs font-medium text-rose-700"
              >
                {searchDateCheck.error ?? PAST_DATE_ERROR}
              </div>
            )}

            {isSearchDateHoliday && (
              <div className="bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5 text-xs text-amber-900">
                <strong>{HOLIDAY_CLASSES_MSG}</strong> · {HOLIDAY_FACULTY_MSG} ({searchDateCheck.dayName}).
                Faculty availability is 0 on Saturdays and Sundays. Regular classes and consultation bookings apply Monday–Friday only.
              </div>
            )}
          </div>

          {matchingFaculty.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-900">No matching faculty found</p>
              <p className="text-xs text-slate-500">
                Try clearing your subject search or selecting All Departments.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {matchingFaculty.map((fac) => {
                const { badge: liveStatus, freeSlotsCount } = getFacultyAvailabilityForSearchDate(fac);
                return (
                  <button
                    key={fac.id}
                    type="button"
                    onClick={() => navigateTo('search', fac.id)}
                    className="bg-white border border-slate-200 hover:border-[#0F294A] rounded-xl p-5 text-left transition-all flex flex-col justify-between gap-4 cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3.5 min-w-0">
                        <Avatar name={fac.name} src={fac.avatar} size="lg" />
                        <div className="min-w-0">
                          <h3 className="text-base font-display font-bold text-slate-900 truncate">
                            {fac.name}
                          </h3>
                          <p className="text-xs text-slate-700 font-medium truncate">
                            {fac.designation}
                          </p>
                          <p className="text-xs text-slate-500 truncate">
                            {getDepartmentFullName(fac.department)} ({fac.department})
                          </p>
                          <p className="text-[11px] font-mono text-[#0F294A] truncate mt-0.5">
                            {fac.email}
                          </p>
                          <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                            {fac.auid ?? fac.id} · {fac.cabin}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`text-[11px] font-semibold px-2.5 py-1 rounded-md border shrink-0 ${getStatusBadgeClasses(
                          liveStatus
                        )}`}
                      >
                        {liveStatus}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <div className="text-[11px] font-semibold text-slate-500">
                        Subjects Handled
                      </div>
                      <p className="text-xs text-slate-800 font-medium">
                        {fac.subjects.join(' · ')}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-semibold text-[#0F294A]">
                      <span>
                        {isSearchDateHoliday
                          ? 'Holiday – 0 Slots Available'
                          : !searchDateCheck.valid
                            ? 'Select Today or Future Weekday'
                            : isSearchToday
                              ? 'View Weekly Timetable & Book'
                              : `${freeSlotsCount} Free Slot(s) on ${searchDateCheck.workingDay} →`}
                      </span>
                      {(isSearchToday || isSearchDateHoliday || !searchDateCheck.valid) && <span>→</span>}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SELECTED FACULTY TIMETABLE */}
      {activeTab === 'search' && liveSelectedFaculty && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={handleGoBack}
                className="p-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg cursor-pointer inline-flex items-center gap-1 text-xs font-semibold"
                aria-label="Back to faculty search"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back</span>
              </button>
              <Avatar
                name={liveSelectedFaculty.name}
                src={liveSelectedFaculty.avatar}
                size="lg"
              />
              <div>
                <h2 className="text-lg font-display font-bold text-slate-900">
                  {liveSelectedFaculty.name}
                </h2>
                <p className="text-xs text-slate-700 font-medium">
                  {liveSelectedFaculty.designation} ·{' '}
                  {getDepartmentFullName(liveSelectedFaculty.department)} ({liveSelectedFaculty.department})
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  <span className="font-mono text-[#0F294A]">{liveSelectedFaculty.email}</span> ·{' '}
                  {liveSelectedFaculty.auid ?? liveSelectedFaculty.id} ·{' '}
                  {liveSelectedFaculty.cabin}
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Subjects: {liveSelectedFaculty.subjects.join(', ')}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-center">
              {(() => {
                const liveNowStatus = getLiveStatusLabel(
                  liveSelectedFaculty,
                  appointments,
                  undefined,
                  undefined,
                  now,
                  meetings,
                  dateOverrides
                );
                return (
                  <div
                    className={`text-xs font-semibold px-3 py-1.5 rounded-lg border ${getStatusBadgeClasses(
                      liveNowStatus
                    )}`}
                  >
                    {weekendHoliday ? HOLIDAY_FACULTY_MSG : `Status Now: ${liveNowStatus}`}
                  </div>
                );
              })()}
              <button
                type="button"
                onClick={() =>
                  setBookingTarget({
                    faculty: liveSelectedFaculty,
                    day:
                      searchDateCheck.valid && searchDateCheck.workingDay
                        ? searchDateCheck.workingDay
                        : 'Monday',
                    initialDate:
                      searchDateCheck.valid && !searchDateCheck.isHoliday
                        ? availabilityDate
                        : getNextDateForDay('Monday'),
                  })
                }
                className="px-4 py-2 bg-[#0F294A] hover:bg-[#163A66] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <CalendarPlus className="w-3.5 h-3.5" />
                <span>Book Flexible Slot</span>
              </button>
            </div>
          </div>

          {weekendHoliday && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">
                {HOLIDAY_CLASSES_MSG} ({todayCalendarDay})
              </span>
              <span className="text-amber-800">
                Faculty availability is 0 on Saturdays and Sundays. Select any Monday–Friday Free
                slot below to request an upcoming weekday meeting.
              </span>
            </div>
          )}

          <TimetableGrid
            ownerId={liveSelectedFaculty.id}
            ownerName={liveSelectedFaculty.name}
            timetable={liveSelectedFaculty.timetable}
            mode="STUDENT_BOOKING"
            onSelectFreeSlotForBooking={(day, slotId, date) =>
              setBookingTarget({
                faculty: liveSelectedFaculty,
                day,
                slotId,
                initialDate: date ?? getNextDateForDay(day),
              })
            }
          />
        </div>
      )}

      {/* MY APPOINTMENTS TAB */}
      {activeTab === 'appointments' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-display font-bold text-slate-900">
                My Appointment Requests
              </h2>
              <p className="text-xs text-slate-500">
                Track pending approvals, confirmed slots, cancellations, and faculty responses.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
              {(
                [
                  { id: 'ALL', label: 'All' },
                  { id: 'PENDING', label: 'Pending' },
                  { id: 'ACCEPTED', label: 'Accepted' },
                  { id: 'CANCELLED', label: 'Cancelled' },
                  { id: 'REJECTED', label: 'Rejected' },
                  { id: 'RESCHEDULED_EMERGENCY', label: 'Emergency Rescheduled' },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setApptFilter(st.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                    apptFilter === st.id
                      ? 'bg-[#0F294A] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          {myAppointments.filter((a) => apptFilter === 'ALL' || a.status === apptFilter)
            .length === 0 ? (
            <div className="p-8 text-center bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-500">
              No appointments match this filter.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {myAppointments
                .filter((a) => apptFilter === 'ALL' || a.status === apptFilter)
                .map((appt) => {
                  const isEmergencyRescheduled = appt.status === 'RESCHEDULED_EMERGENCY';
                  const isCancelled = appt.status === 'CANCELLED';
                  const isRescheduled = Boolean(
                    appt.rescheduledAt || appt.previousDate || appt.previousTimeRange
                  );
                  const canCancel = appt.status === 'PENDING' || appt.status === 'ACCEPTED';
                  const facultyCabin =
                    facultyAndHods.find((f) => f.id === appt.facultyId)?.cabin ?? 'Faculty Office';
                  return (
                    <div
                      key={appt.id}
                      className={`py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        isEmergencyRescheduled
                          ? 'bg-red-50/70 border border-red-200 rounded-xl px-4 my-2'
                          : ''
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                          <span className="font-bold text-slate-900">{appt.facultyName}</span>
                          <span className="text-slate-400">·</span>
                          <span className="text-xs text-slate-600">{appt.facultyDepartment}</span>
                          {isRescheduled && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded border bg-indigo-50 text-indigo-800 border-indigo-200">
                              Rescheduled
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-mono text-slate-600 tabular-nums">
                          {appt.day}, {appt.date} · {appt.timeRange}
                          {appt.durationMinutes ? ` (${appt.durationMinutes} min)` : ''} · Location: {facultyCabin}
                        </div>
                        {isRescheduled && (appt.previousDate || appt.previousTimeRange) && (
                          <div className="text-xs text-indigo-900 bg-indigo-50/80 border border-indigo-200 rounded px-2.5 py-1 inline-block">
                            Previously: <span className="font-mono line-through">{appt.previousDate ?? ''} · {appt.previousTimeRange ?? ''}</span>
                            {appt.rescheduleReason ? ` · Reason: ${appt.rescheduleReason}` : ''}
                          </div>
                        )}
                        <p className="text-xs text-slate-700">Reason: {appt.reason}</p>
                        {appt.cancellationReason && (
                          <p className="text-xs text-slate-600">
                            Cancellation Note: {appt.cancellationReason}
                          </p>
                        )}
                        {appt.facultyMessage && (
                          <p
                            className={`text-xs px-2.5 py-1.5 rounded inline-block border ${
                              isEmergencyRescheduled
                                ? 'bg-white text-red-900 border-red-200 font-medium'
                                : 'text-[#0F294A] bg-blue-50 border-blue-100'
                            }`}
                          >
                            {isEmergencyRescheduled
                              ? appt.facultyMessage
                              : `Message from Faculty: ${appt.facultyMessage}`}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-col items-start sm:items-end gap-2 shrink-0">
                        <span
                          className={`text-xs font-semibold px-3 py-1 rounded-md border ${
                            appt.status === 'ACCEPTED'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : appt.status === 'REJECTED'
                                ? 'bg-rose-50 text-rose-800 border-rose-200'
                                : isCancelled
                                  ? 'bg-slate-100 text-slate-600 border-slate-300'
                                  : isEmergencyRescheduled
                                    ? 'bg-red-700 text-white border-red-800 font-bold'
                                    : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {isEmergencyRescheduled
                            ? 'Rescheduled – Emergency Meeting'
                            : appt.status}
                        </span>
                        {canCancel && (
                          <button
                            type="button"
                            onClick={() => handleCancelStudentRequest(appt)}
                            className="px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Cancel Request</span>
                          </button>
                        )}
                        {isEmergencyRescheduled && (
                          <button
                            type="button"
                            onClick={() => navigateTo('search', appt.facultyId)}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0F294A] hover:bg-[#163A66] rounded-lg cursor-pointer"
                          >
                            Request New Appointment
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      )}

      {/* NOTIFICATIONS TAB */}
      {activeTab === 'notifications' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-display font-bold text-slate-900">
                Notifications ({unreadNotifCount} Unread)
              </h2>
              <p className="text-xs text-slate-500">
                Appointment approvals, rejections, schedule changes, and meeting reminders.
              </p>
            </div>
            {unreadNotifCount > 0 && (
              <button
                type="button"
                onClick={markAllNotificationsRead}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-[#0F294A] hover:bg-[#163A66] rounded-lg inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-center"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Mark All Read</span>
              </button>
            )}
          </div>

          {myNotifications.length === 0 ? (
            <div className="p-8 text-center bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-500">
              No notifications yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {myNotifications.map((n) => (
                <div
                  key={n.id}
                  className={`py-3.5 px-3 rounded-lg flex flex-col sm:flex-row sm:items-start justify-between gap-3 ${
                    n.isEmergency
                      ? 'bg-red-50/70 border border-red-200 my-1'
                      : !n.read
                        ? 'bg-blue-50/50'
                        : ''
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900">{n.title}</span>
                      {!n.read && (
                        <span className="text-[10px] font-bold text-teal-800 bg-teal-50 border border-teal-200 px-1.5 py-0.5 rounded">
                          Unread
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-700 leading-relaxed">{n.message}</p>
                    <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                      {new Date(n.createdAt).toLocaleString('en-IN', {
                        timeZone: INSTITUTION_TIMEZONE,
                      })}
                      {n.meta ? ` · ${n.meta}` : ''}
                    </div>
                  </div>
                  {!n.read && (
                    <button
                      type="button"
                      onClick={() => markNotificationRead(n.id)}
                      className="px-3 py-1.5 text-xs font-semibold text-[#0F294A] bg-white hover:bg-slate-100 border border-slate-200 rounded-lg shrink-0 self-start cursor-pointer"
                    >
                      Mark Read
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* BOOKING MODAL */}
      {bookingTarget && (
        <AppointmentBookingModal
          faculty={bookingTarget.faculty}
          day={bookingTarget.day}
          slotId={bookingTarget.slotId}
          initialDate={bookingTarget.initialDate}
          onClose={() => setBookingTarget(null)}
          onSuccess={(msg) => {
            setBookingTarget(null);
            setBookingBanner(msg);
          }}
        />
      )}

      {/* MANDATORY CANCELLATION REASON MODAL */}
      {cancellingAppointment && (
        <CancellationReasonModal
          title="Cancel Appointment Request"
          subtitle={`${cancellingAppointment.facultyName} · ${cancellingAppointment.day}, ${cancellingAppointment.date} (${cancellingAppointment.timeRange})`}
          warningText={`Cancelling this appointment will immediately release the reserved time window and notify ${cancellingAppointment.facultyName}. A valid reason is required.`}
          confirmLabel="Confirm Cancellation"
          reasonLabel="Cancellation Reason"
          placeholder="Please explain why you need to cancel this appointment..."
          quickReasons={[
            'Schedule conflict with class/lab',
            'Unable to attend at scheduled time',
            'Query resolved earlier',
            'Personal emergency',
          ]}
          onClose={() => setCancellingAppointment(null)}
          onConfirm={(reason) => {
            const res = respondToAppointment(cancellingAppointment.id, 'CANCELLED', reason);
            if (res.ok) {
              setCancellingAppointment(null);
              setBookingBanner(res.message);
            }
            return res;
          }}
        />
      )}
    </DashboardShell>
  );
};
