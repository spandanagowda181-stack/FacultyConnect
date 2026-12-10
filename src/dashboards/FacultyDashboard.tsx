import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Bell,
  BellRing,
  BookOpen,
  Building2,
  Calendar,
  CalendarClock,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  FlaskConical,
  History,
  LayoutDashboard,
  Mail,
  MapPin,
  Phone,
  Search,
  UserCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Avatar } from '../components/Avatar';
import { DashboardShell, NavItem } from '../components/DashboardShell';
import { MeetingCancelRescheduleModal } from '../components/MeetingCancelRescheduleModal';
import { AppointmentRescheduleModal } from '../components/AppointmentRescheduleModal';
import { CancellationReasonModal } from '../components/CancellationReasonModal';
import { TimetableGrid } from '../components/TimetableGrid';
import { RoomAvailabilityPanel } from '../components/RoomAvailabilityPanel';
import { TodayTimetableSnapshot } from '../components/TodayTimetableSnapshot';
import {
  AVAILABILITY_INSTRUCTIONAL_SLOTS,
  CLASS_TIME_SLOTS,
  DAYS_OF_WEEK,
  formatDisplayDate,
  getCalendarDayName,
  getCurrentDayName,
  getCurrentSlotId,
  getDepartmentFullName,
  getDayOfWeekFromDate,
  getEffectiveTimetableCell,
  getIstDateParts,
  getSlotIndex,
  getSlotRange,
  getTodayDateString,
  hasUserRole,
  HOLIDAY_CLASSES_MSG,
  HOLIDAY_FACULTY_MSG,
  INSTITUTION_TIMEZONE,
  isPersonFreeForSlots,
  isTodayWeekend,
  matchesStaffSearch,
  PAST_DATE_ERROR,
  validateFutureOrTodayDate,
} from '../utils/scheduleUtils';
import {
  AppNotification,
  FacultyUser,
  GroupMeeting,
  NotificationCategory,
  StudentAppointment,
} from '../types';

type FacultyTab =
  | 'dashboard'
  | 'profile'
  | 'timetable'
  | 'faculty-availability'
  | 'availability'
  | 'meetings'
  | 'notifications'
  | 'history';

const INSTRUCTIONAL_SLOTS = AVAILABILITY_INSTRUCTIONAL_SLOTS;

function getTimeBasedGreeting(date: Date, fullName: string): string {
  const hour = getIstDateParts(date).hours;
  if (hour < 12) return `Good Morning, ${fullName}!`;
  if (hour < 17) return `Good Afternoon, ${fullName}!`;
  return `Good Evening, ${fullName}!`;
}

function parseStartTimeMinutes(timeRange: string): number {
  const startPart = (timeRange.split('–')[0] ?? timeRange.split('-')[0] ?? '').trim();
  const match = startPart.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return 0;
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const meridiem = match[3].toUpperCase();
  if (meridiem === 'PM' && hours !== 12) hours += 12;
  if (meridiem === 'AM' && hours === 12) hours = 0;
  return hours * 60 + minutes;
}

function getMeetingSortTimestamp(dateStr: string, timeRange: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return Date.now();
  const mins = parseStartTimeMinutes(timeRange);
  return (
    Date.UTC(y, m - 1, d, Math.floor(mins / 60), mins % 60) - 330 * 60000
  );
}

export const FacultyDashboard: React.FC = () => {
  const {
    currentUser,
    departments,
    facultyList,
    appointments,
    meetings,
    dateOverrides,
    roomBookings,
    notifications,
    changeHistory,
    respondToAppointment,
    respondToGroupMeeting,
    markNotificationRead,
    markAllNotificationsRead,
    simulateReminders,
    refreshBookings,
  } = useApp();

  const [navStack, setNavStack] = useState<FacultyTab[]>(['dashboard']);
  const activeTab = navStack[navStack.length - 1];
  const navigateTab = (tab: FacultyTab) => {
    setNavStack((prev) => (prev[prev.length - 1] === tab ? prev : [...prev, tab]));
  };
  const handleBack = () => {
    if (inspectFaculty) {
      setInspectFaculty(null);
      return;
    }
    if (managingMeeting) {
      setManagingMeeting(null);
      return;
    }
    setNavStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
  };

  const [availabilitySubTab, setAvailabilitySubTab] = useState<'CLASSROOM' | 'LAB'>('CLASSROOM');
  const [now, setNow] = useState<Date>(() => new Date());
  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [managingMeeting, setManagingMeeting] = useState<{
    meeting: GroupMeeting;
    mode: 'CANCEL' | 'RESCHEDULE';
  } | null>(null);
  const [reschedulingAppt, setReschedulingAppt] = useState<StudentAppointment | null>(null);
  const [cancellingAppt, setCancellingAppt] = useState<StudentAppointment | null>(null);
  const [rejectingMeeting, setRejectingMeeting] = useState<GroupMeeting | null>(null);

  // Check Faculty Availability state (View-Only, mandatory reason, no meeting creation)
  const curAvailSlot = getCurrentSlotId();
  const defaultAvailSlot =
    curAvailSlot && INSTRUCTIONAL_SLOTS.some((s) => s.id === curAvailSlot) ? curAvailSlot : 'S2';
  const [availDept, setAvailDept] = useState<string>('ALL');
  const [availSearch, setAvailSearch] = useState<string>('');
  const [availDate, setAvailDate] = useState<string>(getTodayDateString());
  const [availStartSlotId, setAvailStartSlotId] = useState<string>(defaultAvailSlot);
  const [availEndSlotId, setAvailEndSlotId] = useState<string>(defaultAvailSlot);
  const [availReason, setAvailReason] = useState<string>('');
  const [availError, setAvailError] = useState<string | null>(null);
  const [checkedQuery, setCheckedQuery] = useState<{
    dept: string;
    search: string;
    date: string;
    startSlotId: string;
    endSlotId: string;
    reason: string;
  } | null>(null);
  const [inspectFaculty, setInspectFaculty] = useState<FacultyUser | null>(null);

  // Upcoming Meetings filter
  const [meetingFilter, setMeetingFilter] = useState<
    'ALL' | 'STUDENT' | 'HOD' | 'PRINCIPAL' | 'EMERGENCY'
  >('ALL');

  // Notifications & Student Request notes
  const [notifFilter, setNotifFilter] = useState<'ALL' | 'UNREAD' | 'EMERGENCY' | 'APPOINTMENT'>(
    'ALL'
  );
  const [facultyNotes, setFacultyNotes] = useState<Record<string, string>>({});

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 15000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (
      activeTab === 'availability' ||
      activeTab === 'dashboard' ||
      activeTab === 'history'
    ) {
      void refreshBookings();
    }
  }, [activeTab]);

  // Precompute unified upcoming meetings sorted nearest first
  const unifiedMeetings = useMemo(() => {
    if (!currentUser || currentUser.role !== 'FACULTY' || !hasUserRole(currentUser, 'FACULTY')) {
      return [];
    }

    type UnifiedItem = {
      id: string;
      kind: 'STUDENT' | 'HOD' | 'PRINCIPAL' | 'EMERGENCY';
      title: string;
      withLabel: string;
      day: string;
      date: string;
      timeRange: string;
      venue: string;
      purpose: string;
      reminderText: string;
      isEmergency: boolean;
      sortTs: number;
      organizerId?: string;
      rawGroup?: GroupMeeting;
      rawAppointment?: StudentAppointment;
    };

    const items: UnifiedItem[] = [];

    appointments
      .filter((a) => a.facultyId === currentUser.id && a.status === 'ACCEPTED')
      .forEach((a) => {
        items.push({
          id: a.id,
          kind: 'STUDENT',
          title: `Student Consultation · ${a.studentName}`,
          withLabel: `${a.studentName} (${a.studentAuid}) · ${a.studentDepartment}`,
          day: a.day,
          date: a.date,
          timeRange: a.timeRange,
          venue: currentUser.cabin,
          purpose: a.reason,
          reminderText: '10-min prior reminder',
          isEmergency: false,
          sortTs: getMeetingSortTimestamp(a.date, a.timeRange),
          rawAppointment: a,
        });
      });

    meetings
      .filter((m) => {
        if (m.status === 'CANCELLED') return false;
        const isOrg = m.organizerId === currentUser.id;
        const isPart = m.participantIds.includes(currentUser.id);
        if (!isOrg && !isPart) return false;
        if (!isOrg && m.participantResponses?.[currentUser.id]?.status === 'REJECTED') return false;
        return true;
      })
      .forEach((m) => {
        const isEmergency = Boolean(m.isEmergency || m.meetingType === 'EMERGENCY');
        const kind: UnifiedItem['kind'] = isEmergency
          ? 'EMERGENCY'
          : m.organizerRole === 'PRINCIPAL' || m.meetingType === 'PRINCIPAL'
            ? 'PRINCIPAL'
            : 'HOD';
        items.push({
          id: m.id,
          kind,
          title: m.title,
          withLabel: `Organized by ${m.organizerName} (${m.organizerRole})`,
          day: m.day,
          date: m.date,
          timeRange: m.timeRange,
          venue: m.venue,
          purpose: m.emergencyReason ?? m.purpose,
          reminderText: isEmergency
            ? '10-min prior · Emergency Override'
            : '10-min prior reminder',
          isEmergency,
          sortTs: getMeetingSortTimestamp(m.date, m.timeRange),
          organizerId: m.organizerId,
          rawGroup: m,
        });
      });

    return items.sort((a, b) => a.sortTs - b.sortTs);
  }, [appointments, meetings, currentUser]);

  const cancelledGroupMeetings = useMemo(
    () =>
      !currentUser || currentUser.role !== 'FACULTY' || !hasUserRole(currentUser, 'FACULTY')
        ? []
        : meetings.filter(
            (m) =>
              m.status === 'CANCELLED' &&
              (m.organizerId === currentUser.id || m.participantIds.includes(currentUser.id))
          ),
    [meetings, currentUser]
  );

  // Availability check results (only evaluated after Check Availability click)
  const availabilityResults = useMemo(() => {
    if (!checkedQuery) return null;
    const dateCheck = validateFutureOrTodayDate(checkedQuery.date);
    if (!dateCheck.valid) return null;

    const slots = getSlotRange(checkedQuery.startSlotId, checkedQuery.endSlotId, {
      includeAvailabilityOnly: true,
    });
    const slotIds = slots.map((s) => s.id);
    const day = getDayOfWeekFromDate(checkedQuery.date);
    const dayDisplay = dateCheck.dayName;
    const timeLabel =
      slots.length > 0
        ? `${slots[0].label.split(' – ')[0]} – ${slots[slots.length - 1].label.split(' – ')[1]}`
        : checkedQuery.startSlotId;

    const scopedFaculty = facultyList.filter((f) => {
      if (checkedQuery.dept !== 'ALL' && f.department !== checkedQuery.dept) return false;
      return matchesStaffSearch(f, checkedQuery.search);
    });

    if (dateCheck.isHoliday) {
      return {
        day: dayDisplay,
        isHoliday: true,
        timeLabel,
        available: [] as typeof facultyList,
        busy: [] as Array<{ faculty: (typeof facultyList)[number]; reason: string; status: 'BUSY' | 'UNAVAILABLE' }>,
        totalChecked: scopedFaculty.length,
      };
    }

    const available: typeof facultyList = [];
    const busy: Array<{ faculty: (typeof facultyList)[number]; reason: string; status: 'BUSY' | 'UNAVAILABLE' }> = [];

    scopedFaculty.forEach((fac) => {
      const check = isPersonFreeForSlots(
        fac,
        day,
        checkedQuery.date,
        slotIds,
        appointments,
        meetings,
        dateOverrides,
        now
      );
      if (check.free) {
        available.push(fac);
      } else {
        busy.push({
          faculty: fac,
          reason: check.reason ?? 'Scheduled academic commitment',
          status: check.status === 'UNAVAILABLE' ? 'UNAVAILABLE' : 'BUSY',
        });
      }
    });

    return {
      day: dayDisplay,
      isHoliday: false,
      timeLabel,
      available,
      busy,
      totalChecked: scopedFaculty.length,
    };
  }, [checkedQuery, facultyList, appointments, meetings, dateOverrides, now]);

  if (!currentUser || currentUser.role !== 'FACULTY' || !hasUserRole(currentUser, 'FACULTY')) {
    return null;
  }

  const facultyCode = currentUser.auid ?? currentUser.id;
  const assignedSections = currentUser.assignedSections ?? [];

  const myRequests = appointments.filter((a) => a.facultyId === currentUser.id);
  const pendingRequests = myRequests.filter((a) => a.status === 'PENDING');
  const acceptedAppointments = myRequests.filter((a) => a.status === 'ACCEPTED');
  const myNotifications = notifications.filter((n) => n.recipientId === currentUser.id);
  const unreadNotifCount = myNotifications.filter((n) => !n.read).length;
  const myBookings = roomBookings.filter((b) => b.facultyId === currentUser.id);
  const myHistory = changeHistory.filter((h) => h.ownerId === currentUser.id);

  const weekendHoliday = isTodayWeekend(now);
  const todayName = getCurrentDayName();
  const todayDateStr = getTodayDateString();
  const todayCalendarDay = getCalendarDayName(todayDateStr);
  const fullDepartmentName = getDepartmentFullName(currentUser.department);
  const availDateCheck = validateFutureOrTodayDate(availDate);
  const availDayDisplay = availDateCheck.valid
    ? availDateCheck.dayName
    : getCalendarDayName(availDate);

  const liveDateFormatted = now.toLocaleDateString('en-IN', {
    timeZone: INSTITUTION_TIMEZONE,
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const liveTimeFormatted = now.toLocaleTimeString('en-IN', {
    timeZone: INSTITUTION_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  // Today's class count (Mon-Fri, 08:45 AM - 04:25 PM IST; 0 on Sat/Sun holiday)
  let todayClassesCount = 0;
  if (!weekendHoliday) {
    for (const slot of CLASS_TIME_SLOTS) {
      if (slot.isBreak) continue;
      const cell = getEffectiveTimetableCell(
        currentUser,
        todayDateStr,
        slot.id,
        dateOverrides,
        meetings,
        appointments
      );
      if (cell.type === 'CLASS') {
        todayClassesCount += 1;
      }
    }
  }

  const navItems: NavItem[] = [
    { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'profile', label: 'My Profile', icon: <UserCheck className="w-4 h-4" /> },
    { id: 'timetable', label: 'My Weekly Timetable', icon: <Calendar className="w-4 h-4" /> },
    {
      id: 'faculty-availability',
      label: 'Check Faculty Availability',
      icon: <Search className="w-4 h-4" />,
    },
    {
      id: 'availability',
      label: 'Class & Lab Availability',
      icon: <Building2 className="w-4 h-4" />,
    },
    {
      id: 'meetings',
      label: 'Upcoming Meetings',
      icon: <CalendarClock className="w-4 h-4" />,
    },
    {
      id: 'notifications',
      label: 'Notifications',
      icon: <Bell className="w-4 h-4" />,
      badgeCount: unreadNotifCount,
    },
    { id: 'history', label: 'Timetable History', icon: <History className="w-4 h-4" /> },
  ];

  const pageTitleMap: Record<FacultyTab, string> = {
    dashboard: 'Dashboard',
    profile: 'My Profile',
    timetable: 'My Weekly Timetable',
    'faculty-availability': 'Check Faculty Availability',
    availability: 'Class & Lab Availability',
    meetings: 'Upcoming Meetings',
    notifications: 'Notifications',
    history: 'Timetable History',
  };

  const handleCheckAvailability = (e: React.FormEvent) => {
    e.preventDefault();
    setAvailError(null);
    const check = validateFutureOrTodayDate(availDate);
    if (!check.valid) {
      setAvailError(PAST_DATE_ERROR);
      setCheckedQuery(null);
      return;
    }
    if (getSlotIndex(availEndSlotId) < getSlotIndex(availStartSlotId)) {
      setAvailError('End time must be equal to or after Start time.');
      return;
    }
    if (!availReason.trim()) {
      setAvailError('Please enter the reason for checking faculty availability.');
      return;
    }
    setCheckedQuery({
      dept: availDept,
      search: availSearch,
      date: availDate,
      startSlotId: availStartSlotId,
      endSlotId: availEndSlotId,
      reason: availReason.trim(),
    });
  };

  const handleAppointmentDecision = (
    apptId: string,
    decision: 'ACCEPTED' | 'REJECTED',
    relatedNotifId?: string
  ) => {
    const res = respondToAppointment(apptId, decision, facultyNotes[apptId]);
    if (relatedNotifId) {
      markNotificationRead(relatedNotifId);
    }
    setBanner({ ok: res.ok, text: res.message });
  };

  const handleTriggerReminders = () => {
    const count = simulateReminders();
    setBanner({
      ok: true,
      text: `Reminder check complete: ${count} notification(s) generated for upcoming meetings.`,
    });
  };

  const filteredMeetings = unifiedMeetings.filter((m) =>
    meetingFilter === 'ALL' ? true : m.kind === meetingFilter
  );

  const filteredNotifications = myNotifications.filter((n) => {
    if (notifFilter === 'UNREAD') return !n.read;
    if (notifFilter === 'EMERGENCY') return Boolean(n.isEmergency || n.category === 'EMERGENCY');
    if (notifFilter === 'APPOINTMENT') return n.category === 'APPOINTMENT';
    return true;
  });

  const categoryLabelMap: Record<NotificationCategory, string> = {
    APPOINTMENT: 'Student Request',
    MEETING: 'Meeting',
    TIMETABLE: 'Schedule Sync',
    ROOM: 'Room / Lab',
    REMINDER: 'Reminder',
    EMERGENCY: 'Emergency HOD',
  };

  const getNotificationTone = (n: AppNotification) => {
    if (n.isEmergency || n.category === 'EMERGENCY') {
      return 'bg-red-50/90 border-red-300';
    }
    if (!n.read) {
      return 'bg-blue-50/50 border-blue-200';
    }
    return 'bg-white border-slate-200';
  };

  return (
    <DashboardShell
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={(t) => {
        setBanner(null);
        navigateTab(t as FacultyTab);
      }}
      pageTitle={pageTitleMap[activeTab]}
      logoutLabel="Logout"
      canGoBack={navStack.length > 1 || Boolean(inspectFaculty) || Boolean(managingMeeting)}
      onBack={handleBack}
    >
      {banner && (
        <div
          role="status"
          className={`mb-5 px-4 py-3 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
            banner.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span className="flex items-center gap-2">
            {banner.ok ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-700 shrink-0" />
            )}
            <span>{banner.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="font-semibold hover:underline cursor-pointer whitespace-nowrap"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 1. DASHBOARD HOME */}
      {activeTab === 'dashboard' && (
        <div className="space-y-6">
          {/* Welcome & Faculty Profile Header */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col xl:flex-row xl:items-center justify-between gap-6">
            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <Avatar name={currentUser.name} src={currentUser.avatar} size="xl" />
              <div className="space-y-1.5">
                <div className="text-xs font-mono text-slate-500 tabular-nums">
                  {liveDateFormatted} · {liveTimeFormatted}
                </div>
                <h2 className="text-xl sm:text-2xl font-display font-bold text-slate-900 text-balance">
                  {getTimeBasedGreeting(now, currentUser.name)}
                </h2>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600">
                  <span className="font-mono font-semibold text-[#0F294A]">ID: {facultyCode}</span>
                  <span aria-hidden="true">·</span>
                  <span>{currentUser.designation}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {fullDepartmentName} ({currentUser.department})
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{currentUser.cabin}</span>
                </div>
                <div className="text-xs text-slate-500">
                  Subjects Handled:{' '}
                  <span className="text-slate-800 font-medium">
                    {currentUser.subjects.join(', ')}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => navigateTab('timetable')}
                className="px-4 py-2.5 bg-[#0F294A] hover:bg-[#163A66] text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                My Weekly Timetable
              </button>
              <button
                type="button"
                onClick={() => navigateTab('notifications')}
                className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                Review Requests ({pendingRequests.length})
              </button>
            </div>
          </div>

          {/* 4-Column Quick Stats Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <button
              type="button"
              onClick={() => navigateTab('timetable')}
              className="text-left bg-white border border-slate-200 hover:border-blue-300 rounded-xl p-4 transition-colors cursor-pointer"
            >
              <div className="text-xs text-slate-500">Today’s Scheduled Classes</div>
              <div className="text-2xl font-display font-bold text-slate-900 mt-1 tabular-nums">
                {todayClassesCount}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">
                {weekendHoliday
                  ? `${todayCalendarDay} · ${HOLIDAY_CLASSES_MSG}`
                  : `${todayName} · ${formatDisplayDate(todayDateStr)}`}
              </div>
            </button>

            <button
              type="button"
              onClick={() => navigateTab('notifications')}
              className="text-left bg-white border border-slate-200 hover:border-blue-300 rounded-xl p-4 transition-colors cursor-pointer"
            >
              <div className="text-xs text-slate-500">Pending Student Requests</div>
              <div className="text-2xl font-display font-bold text-amber-700 mt-1 tabular-nums">
                {pendingRequests.length}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">
                {acceptedAppointments.length} accepted appointments
              </div>
            </button>

            <button
              type="button"
              onClick={() => navigateTab('meetings')}
              className="text-left bg-white border border-slate-200 hover:border-blue-300 rounded-xl p-4 transition-colors cursor-pointer"
            >
              <div className="text-xs text-slate-500">Upcoming Meetings</div>
              <div className="text-2xl font-display font-bold text-[#0F294A] mt-1 tabular-nums">
                {unifiedMeetings.length}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">
                Student, HOD & Principal schedule
              </div>
            </button>

            <button
              type="button"
              onClick={() => navigateTab('notifications')}
              className="text-left bg-white border border-slate-200 hover:border-blue-300 rounded-xl p-4 transition-colors cursor-pointer"
            >
              <div className="text-xs text-slate-500">Unread Notifications</div>
              <div className="text-2xl font-display font-bold text-teal-700 mt-1 tabular-nums">
                {unreadNotifCount}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">
                {myNotifications.length} total alerts
              </div>
            </button>
          </div>

          {/* Today's Timetable Preview */}
          <TodayTimetableSnapshot
            ownerId={currentUser.id}
            todayName={todayName}
            todayCalendarDay={todayCalendarDay}
            weekendHoliday={weekendHoliday}
            timetable={currentUser.timetable}
            onOpenWeeklyTimetable={() => navigateTab('timetable')}
          />

          {/* Student Requests Action Preview (with Description + Accept / Reject) */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-display font-bold text-slate-900">
                  Student Requests ({pendingRequests.length} Pending)
                </h3>
                <p className="text-xs text-slate-500">
                  Review student request descriptions and accept or reject directly.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigateTab('notifications')}
                className="text-xs font-semibold text-[#0F294A] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Open All Requests ({myRequests.length})
              </button>
            </div>
            {pendingRequests.length === 0 ? (
              <div className="p-5 text-center bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-500">
                No pending student meeting requests right now.
              </div>
            ) : (
              <div className="space-y-2.5">
                {pendingRequests.map((req) => (
                  <div
                    key={req.id}
                    className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2.5"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="text-sm font-bold text-slate-900">{req.studentName}</span>
                        <span className="font-mono text-slate-600">AUID: {req.studentAuid}</span>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-600">{req.studentDepartment}</span>
                      </div>
                      <span className="text-xs font-mono font-semibold text-[#0F294A] tabular-nums">
                        {req.day}, {req.date} · {req.timeRange}
                      </span>
                    </div>
                    <div className="text-xs text-slate-700 bg-white border border-slate-200 rounded-lg p-3">
                      <span className="font-semibold text-slate-900">Description: </span>
                      {req.reason}
                    </div>
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <input
                        type="text"
                        value={facultyNotes[req.id] ?? ''}
                        onChange={(e) =>
                          setFacultyNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                        }
                        placeholder="Add response description or reason (optional)..."
                        className="flex-1 px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleAppointmentDecision(req.id, 'ACCEPTED')}
                          className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Accept</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAppointmentDecision(req.id, 'REJECTED')}
                          className="px-4 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Notifications Preview & Upcoming Meetings Preview */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Notifications Preview */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-display font-bold text-slate-900">
                  Recent Notifications
                </h3>
                <button
                  type="button"
                  onClick={() => navigateTab('notifications')}
                  className="text-xs font-semibold text-[#0F294A] hover:underline whitespace-nowrap cursor-pointer"
                >
                  View All ({myNotifications.length})
                </button>
              </div>
              {myNotifications.length === 0 ? (
                <div className="p-6 text-center bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-500">
                  No notifications yet.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {myNotifications.slice(0, 4).map((n) => (
                    <div
                      key={n.id}
                      className={`p-3 rounded-lg border text-xs space-y-1 ${getNotificationTone(n)}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`font-semibold ${
                            n.isEmergency ? 'text-red-800' : 'text-slate-900'
                          }`}
                        >
                          {n.title}
                        </span>
                        <span className="text-[10px] font-mono text-slate-500 shrink-0">
                          {categoryLabelMap[n.category]}
                          {!n.read ? ' · Unread' : ''}
                        </span>
                      </div>
                      <p className="text-slate-600 line-clamp-2">{n.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Upcoming Meetings Preview */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-display font-bold text-slate-900">
                  Upcoming Meetings
                </h3>
                <button
                  type="button"
                  onClick={() => navigateTab('meetings')}
                  className="text-xs font-semibold text-[#0F294A] hover:underline whitespace-nowrap cursor-pointer"
                >
                  View All ({unifiedMeetings.length})
                </button>
              </div>
              {unifiedMeetings.length === 0 ? (
                <div className="p-6 text-center bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-500">
                  No upcoming student, HOD, or Principal meetings.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {unifiedMeetings.slice(0, 4).map((m) => (
                    <div
                      key={m.id}
                      className={`p-3 rounded-lg border text-xs space-y-1 ${
                        m.isEmergency
                          ? 'bg-red-50/90 border-red-300'
                          : 'bg-slate-50/70 border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 truncate">{m.title}</span>
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded shrink-0 ${
                            m.isEmergency
                              ? 'bg-red-700 text-white'
                              : m.kind === 'HOD'
                                ? 'bg-purple-100 text-purple-800'
                                : m.kind === 'PRINCIPAL'
                                  ? 'bg-amber-100 text-amber-900'
                                  : 'bg-teal-100 text-teal-800'
                          }`}
                        >
                          {m.isEmergency ? 'EMERGENCY' : m.kind}
                        </span>
                      </div>
                      <div className="font-mono text-slate-600 tabular-nums">
                        {m.day}, {m.date} · {m.timeRange} · {m.venue}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. MY PROFILE (Personal & Professional Details Only) */}
      {activeTab === 'profile' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex flex-col sm:flex-row sm:items-center gap-5">
                <Avatar name={currentUser.name} src={currentUser.avatar} size="xl" />
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-xl font-display font-bold text-slate-900">
                      {currentUser.name}
                    </h2>
                    <span className="text-xs font-mono font-semibold text-[#0F294A]">
                      · ID: {facultyCode}
                    </span>
                  </div>
                  <p className="text-sm text-slate-600">
                    {currentUser.designation} · {fullDepartmentName} ({currentUser.department})
                  </p>
                  {assignedSections.length > 0 && (
                    <p className="text-xs text-slate-500">
                      Assigned Department / Sections:{' '}
                      <span className="font-semibold text-slate-800">
                        {assignedSections.join(', ')}
                      </span>
                    </p>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-4 border-t border-slate-100 text-xs">
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-1">
                  <div className="text-slate-500 flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>Faculty Name &amp; ID</span>
                  </div>
                  <div className="font-semibold text-slate-900">
                    {currentUser.name} · <span className="font-mono text-[#0F294A]">{facultyCode}</span>
                  </div>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-1">
                  <div className="text-slate-500 flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5" />
                    <span>Department &amp; Designation</span>
                  </div>
                  <div className="font-medium text-slate-900">
                    {fullDepartmentName} ({currentUser.department}) · {currentUser.designation}
                  </div>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-1">
                  <div className="text-slate-500 flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5" />
                    <span>Email Address</span>
                  </div>
                  <div className="font-medium text-slate-900 break-all">{currentUser.email}</div>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-1">
                  <div className="text-slate-500 flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5" />
                    <span>Contact Number</span>
                  </div>
                  <div className="font-mono font-medium text-slate-900 tabular-nums">
                    {currentUser.phone || '+91 98450 00000'}
                  </div>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-1">
                  <div className="text-slate-500 flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>Subjects Handled</span>
                  </div>
                  <div className="font-medium text-slate-900">
                    {currentUser.subjects.join(', ')}
                  </div>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-1">
                  <div className="text-slate-500 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5" />
                    <span>Assigned Sections &amp; Cabin</span>
                  </div>
                  <div className="font-medium text-slate-900">
                    {assignedSections.length > 0 ? assignedSections.join(', ') : 'All Department Sections'} ·{' '}
                    {currentUser.cabin}
                  </div>
                </div>
              </div>
          </div>
        </div>
      )}

      {/* 3. MY WEEKLY TIMETABLE */}
      {activeTab === 'timetable' && (
        <div className="space-y-6">
          <div className="bg-blue-50/70 border border-blue-200 rounded-xl px-4 py-3 text-xs text-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span>
              Any class, lab session, or schedule update saved here automatically synchronizes
              across Student, HOD, and Principal availability, notifies affected students, and
              releases cancelled classrooms or labs for immediate booking.
            </span>
            <button
              type="button"
              onClick={() => navigateTab('history')}
              className="text-[#0F294A] font-semibold hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              View Audit History ({myHistory.length})
            </button>
          </div>

          <TimetableGrid
            ownerId={currentUser.id}
            ownerName={currentUser.name}
            timetable={currentUser.timetable}
            mode="OWNER_EDIT"
          />
        </div>
      )}

      {/* 4. CHECK FACULTY AVAILABILITY (View-Only — No Meeting Creation Allowed) */}
      {activeTab === 'faculty-availability' && (
        <div className="space-y-6">
          <form
            onSubmit={handleCheckAvailability}
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <div>
              <h2 className="text-lg font-display font-bold text-slate-900">
                Check Faculty Availability
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Inspect which faculty members are available or busy for academic coordination.
                Availability checking is read-only; enter a mandatory reason before running a check.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Faculty Filter / Department
                </label>
                <select
                  value={availDept}
                  onChange={(e) => setAvailDept(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">All Faculties</option>
                  {departments.map((d) => (
                    <option key={d.code} value={d.code}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Search Faculty Member
                </label>
                <input
                  type="text"
                  value={availSearch}
                  onChange={(e) => setAvailSearch(e.target.value)}
                  placeholder="Name, AUID, or Subject..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Date ({availDayDisplay})
                </label>
                <input
                  type="date"
                  min={getTodayDateString()}
                  value={availDate}
                  onChange={(e) => {
                    setAvailDate(e.target.value);
                    setAvailError(null);
                  }}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Start Time (08:45 AM – 04:25 PM IST)
                </label>
                <select
                  value={availStartSlotId}
                  onChange={(e) => {
                    const next = e.target.value;
                    setAvailStartSlotId(next);
                    if (getSlotIndex(availEndSlotId) < getSlotIndex(next)) {
                      setAvailEndSlotId(next);
                    }
                  }}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white"
                >
                  {INSTRUCTIONAL_SLOTS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label.split(' – ')[0]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  End Time (up to 04:25 PM IST)
                </label>
                <select
                  value={availEndSlotId}
                  onChange={(e) => setAvailEndSlotId(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white"
                >
                  {INSTRUCTIONAL_SLOTS.filter(
                    (s) => getSlotIndex(s.id) >= getSlotIndex(availStartSlotId)
                  ).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label.split(' – ')[1]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {!availDateCheck.valid && (
              <div
                role="alert"
                className="text-xs font-semibold text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2"
              >
                {PAST_DATE_ERROR}
              </div>
            )}

            {availDateCheck.valid && availDateCheck.isHoliday && (
              <div
                role="status"
                className="text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2"
              >
                {HOLIDAY_FACULTY_MSG} ({availDayDisplay}, {availDate}). Saturday and Sunday are
                weekly holidays.
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-end gap-3">
              <div className="flex-1">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Reason for Checking Availability <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  value={availReason}
                  onChange={(e) => {
                    setAvailReason(e.target.value);
                    setAvailError(null);
                  }}
                  placeholder="e.g. Invigilation duty replacement or lab batch coordination"
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <button
                type="submit"
                disabled={!availDateCheck.valid}
                className="px-5 py-2.5 bg-[#0F294A] hover:bg-[#163A66] disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" />
                <span>Check Availability</span>
              </button>
            </div>

            {availError && (
              <div
                role="alert"
                className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2"
              >
                {availError}
              </div>
            )}
          </form>

          {!availabilityResults ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-1">
              <div className="text-sm font-semibold text-slate-900">
                Enter filters and a reason, then click Check Availability
              </div>
              <p className="text-xs text-slate-500">
                Faculty availability is calculated Monday–Friday between 08:45 AM and 04:25 PM IST.
              </p>
            </div>
          ) : availabilityResults.isHoliday ? (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-8 text-center space-y-2">
              <div className="text-base font-display font-bold text-amber-950">
                {HOLIDAY_FACULTY_MSG}
              </div>
              <p className="text-xs text-amber-800">
                {availabilityResults.day}, {checkedQuery?.date} is a weekly holiday. Available
                Faculty: <strong>0</strong> · {HOLIDAY_CLASSES_MSG}.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="bg-white border border-slate-200 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="text-slate-600">
                  Window:{' '}
                  <strong className="font-mono text-slate-900 tabular-nums">
                    {availabilityResults.day}, {checkedQuery?.date} · {availabilityResults.timeLabel}
                  </strong>{' '}
                  · Reason: <strong className="text-slate-900">{checkedQuery?.reason}</strong>
                </div>
                <div className="font-mono tabular-nums text-slate-700">
                  Checked {availabilityResults.totalChecked} ·{' '}
                  <span className="text-emerald-700 font-semibold">
                    {availabilityResults.available.length} Available
                  </span>{' '}
                  ·{' '}
                  <span className="text-rose-700 font-semibold">
                    {availabilityResults.busy.length} Busy
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* AVAILABLE FACULTY */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-display font-bold text-emerald-800 uppercase tracking-wide">
                      Available Faculty ({availabilityResults.available.length})
                    </h3>
                    <span className="text-xs font-mono text-emerald-700">Free in Slot</span>
                  </div>
                  {availabilityResults.available.length === 0 ? (
                    <div className="p-6 text-center bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-500">
                      No faculty members are free during this selected time window.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {availabilityResults.available.map((fac) => (
                        <div key={fac.id} className="py-3 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <Avatar name={fac.name} src={fac.avatar} size="md" />
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-slate-900 truncate">
                                {fac.name}
                              </div>
                              <div className="text-xs text-slate-500 truncate">
                                <span className="font-mono text-[#0F294A]">
                                  {fac.auid ?? fac.id}
                                </span>{' '}
                                · {getDepartmentFullName(fac.department)} · {fac.cabin}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => setInspectFaculty(fac)}
                              className="px-2.5 py-1 text-[11px] font-semibold text-[#0F294A] bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md cursor-pointer"
                            >
                              View Timetable
                            </button>
                            <span className="text-[11px] font-semibold px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200">
                              AVAILABLE
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* BUSY / UNAVAILABLE FACULTY */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-display font-bold text-rose-800 uppercase tracking-wide">
                      Busy / Unavailable Faculty ({availabilityResults.busy.length})
                    </h3>
                    <span className="text-xs font-mono text-rose-700">Status &amp; Conflict Details</span>
                  </div>
                  {availabilityResults.busy.length === 0 ? (
                    <div className="p-6 text-center bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-500">
                      All checked faculty members are available during this time window.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {availabilityResults.busy.map(({ faculty: fac, reason, status }) => (
                        <div
                          key={fac.id}
                          className="py-3 flex items-start justify-between gap-3"
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <Avatar name={fac.name} src={fac.avatar} size="md" />
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-slate-900 truncate">
                                {fac.name}
                              </div>
                              <div className="text-xs text-slate-500">
                                <span className="font-mono text-[#0F294A]">
                                  {fac.auid ?? fac.id}
                                </span>{' '}
                                · {getDepartmentFullName(fac.department)} · {fac.designation}
                              </div>
                              <p
                                className={`text-xs mt-1 ${
                                  status === 'UNAVAILABLE' ? 'text-slate-600' : 'text-rose-700'
                                }`}
                              >
                                {reason}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => setInspectFaculty(fac)}
                              className="px-2.5 py-1 text-[11px] font-semibold text-[#0F294A] bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md cursor-pointer"
                            >
                              View Timetable
                            </button>
                            <span
                              className={`text-[11px] font-semibold px-2.5 py-1 rounded-md border ${
                                status === 'UNAVAILABLE'
                                  ? 'bg-slate-100 text-slate-700 border-slate-300'
                                  : 'bg-rose-50 text-rose-800 border-rose-200'
                              }`}
                            >
                              {status}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {inspectFaculty && (
            <div
              className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
              role="dialog"
              aria-modal="true"
            >
              <div className="bg-white border border-slate-200 rounded-xl max-w-6xl w-full p-6 space-y-4 shadow-xl max-h-[92vh] overflow-y-auto">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setInspectFaculty(null)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Back</span>
                    </button>
                    <div>
                      <h4 className="text-base font-display font-bold text-slate-900">
                        {inspectFaculty.name} ({inspectFaculty.auid ?? inspectFaculty.id})
                      </h4>
                      <p className="text-xs text-slate-500">
                        {inspectFaculty.designation} · {getDepartmentFullName(inspectFaculty.department)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setInspectFaculty(null)}
                    className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <TimetableGrid
                  ownerId={inspectFaculty.id}
                  ownerName={inspectFaculty.name}
                  timetable={inspectFaculty.timetable}
                  mode="VIEW_ONLY"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* 5. CLASS & LAB AVAILABILITY (Combined Option) */}
      {activeTab === 'availability' && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-display font-bold text-slate-900">
                Classroom & Laboratory Availability
              </h2>
              <p className="text-xs text-slate-500">
                Switch between campus classrooms and laboratories to inspect schedules and book free slots.
              </p>
            </div>
            <div className="inline-flex items-center gap-1.5 p-1 bg-slate-100 rounded-lg border border-slate-200 self-start sm:self-center">
              <button
                type="button"
                onClick={() => setAvailabilitySubTab('CLASSROOM')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  availabilitySubTab === 'CLASSROOM'
                    ? 'bg-[#0F294A] text-white'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                <span>Classroom Availability</span>
              </button>
              <button
                type="button"
                onClick={() => setAvailabilitySubTab('LAB')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  availabilitySubTab === 'LAB'
                    ? 'bg-[#0F294A] text-white'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                <FlaskConical className="w-3.5 h-3.5" />
                <span>Laboratory Availability</span>
              </button>
            </div>
          </div>

          <RoomAvailabilityPanel
            roomType={availabilitySubTab}
            showBookingsSection
            onFeedback={(ok, text) => setBanner({ ok, text })}
          />
        </div>
      )}

      {/* 7. UPCOMING MEETINGS */}
      {activeTab === 'meetings' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-display font-bold text-slate-900">Upcoming Meetings</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Sorted nearest first across Accepted Student Meetings, HOD Meetings, Principal
                Meetings, and Emergency HOD Overrides.
              </p>
            </div>
            <button
              type="button"
              onClick={handleTriggerReminders}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#0F294A] hover:bg-[#163A66] text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer self-start md:self-center"
            >
              <BellRing className="w-3.5 h-3.5" />
              <span>Trigger Meeting Reminders</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-white border border-slate-200 rounded-xl w-fit">
            {[
              { id: 'ALL', label: `All (${unifiedMeetings.length})` },
              {
                id: 'STUDENT',
                label: `Student (${unifiedMeetings.filter((m) => m.kind === 'STUDENT').length})`,
              },
              {
                id: 'HOD',
                label: `HOD (${unifiedMeetings.filter((m) => m.kind === 'HOD').length})`,
              },
              {
                id: 'PRINCIPAL',
                label: `Principal (${unifiedMeetings.filter((m) => m.kind === 'PRINCIPAL').length})`,
              },
              {
                id: 'EMERGENCY',
                label: `Emergency (${unifiedMeetings.filter((m) => m.kind === 'EMERGENCY').length})`,
              },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() =>
                  setMeetingFilter(
                    tab.id as 'ALL' | 'STUDENT' | 'HOD' | 'PRINCIPAL' | 'EMERGENCY'
                  )
                }
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  meetingFilter === tab.id
                    ? 'bg-[#0F294A] text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {filteredMeetings.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-1">
              <div className="text-sm font-semibold text-slate-900">No meetings in this category</div>
              <p className="text-xs text-slate-500">
                Accepted student appointments and scheduled HOD/Principal meetings appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredMeetings.map((m) => {
                const isGroupParticipant =
                  Boolean(m.rawGroup) && m.organizerId !== currentUser.id;
                const myResponse = isGroupParticipant
                  ? m.rawGroup?.participantResponses?.[currentUser.id]?.status ?? 'PENDING'
                  : null;
                const isApptRescheduled = Boolean(
                  m.rawAppointment &&
                    (m.rawAppointment.rescheduledAt ||
                      m.rawAppointment.previousDate ||
                      m.rawAppointment.previousTimeRange)
                );

                return (
                  <div
                    key={m.id}
                    className={`rounded-xl border p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                      m.isEmergency
                        ? 'bg-red-50/90 border-red-300'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {m.isEmergency && (
                          <span className="px-2 py-0.5 text-[10px] font-bold bg-red-700 text-white rounded">
                            EMERGENCY
                          </span>
                        )}
                        <h3 className="text-base font-display font-bold text-slate-900">{m.title}</h3>
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
                            m.isEmergency
                              ? 'bg-red-700 text-white border-red-800'
                              : m.kind === 'HOD'
                                ? 'bg-purple-50 text-purple-800 border-purple-200'
                                : m.kind === 'PRINCIPAL'
                                  ? 'bg-amber-50 text-amber-900 border-amber-200'
                                  : 'bg-teal-50 text-teal-800 border-teal-200'
                          }`}
                        >
                          {m.kind === 'STUDENT'
                            ? 'Student Meeting'
                            : m.kind === 'HOD'
                              ? 'HOD Meeting'
                              : m.kind === 'PRINCIPAL'
                                ? 'Principal Meeting'
                                : 'Emergency HOD Meeting'}
                        </span>
                        {isApptRescheduled && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded border bg-indigo-50 text-indigo-800 border-indigo-200">
                            Rescheduled
                          </span>
                        )}
                        {isGroupParticipant && (
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                              myResponse === 'ACCEPTED'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {myResponse === 'ACCEPTED' ? 'Invitation Accepted' : 'Invitation Pending'}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-600">{m.withLabel}</div>
                      <div className="text-xs font-mono text-[#0F294A] tabular-nums flex flex-wrap items-center gap-2">
                        <span>
                          {m.day}, {m.date}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{m.timeRange}</span>
                        <span aria-hidden="true">·</span>
                        <span>Venue: {m.venue}</span>
                      </div>
                      {isApptRescheduled && m.rawAppointment && (
                        <div className="text-[11px] text-indigo-900 bg-indigo-50/80 border border-indigo-200 rounded px-2.5 py-1 inline-block">
                          Previously: <span className="font-mono line-through">{m.rawAppointment.previousDate} · {m.rawAppointment.previousTimeRange}</span>
                          {m.rawAppointment.rescheduleReason
                            ? ` · Reason: ${m.rawAppointment.rescheduleReason}`
                            : ''}
                        </div>
                      )}
                      <p className="text-xs text-slate-700">Purpose: {m.purpose}</p>
                    </div>

                    <div className="shrink-0 flex flex-col sm:items-end gap-2">
                      <span className="text-[11px] font-mono font-medium text-slate-600 bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-md">
                        {m.reminderText}
                      </span>
                      {m.rawAppointment && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setReschedulingAppt(m.rawAppointment!)}
                            className="px-2.5 py-1 text-[11px] font-semibold text-[#0F294A] bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md inline-flex items-center gap-1 cursor-pointer"
                          >
                            <CalendarClock className="w-3 h-3" />
                            <span>Reschedule</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setCancellingAppt(m.rawAppointment!)}
                            className="px-2.5 py-1 text-[11px] font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-md inline-flex items-center gap-1 cursor-pointer"
                          >
                            <XCircle className="w-3 h-3" />
                            <span>Cancel</span>
                          </button>
                        </div>
                      )}
                      {m.rawGroup && m.organizerId === currentUser.id && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setManagingMeeting({ meeting: m.rawGroup!, mode: 'RESCHEDULE' })
                            }
                            className="px-2.5 py-1 text-[11px] font-semibold text-[#0F294A] bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md cursor-pointer"
                          >
                            Reschedule
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setManagingMeeting({ meeting: m.rawGroup!, mode: 'CANCEL' })
                            }
                            className="px-2.5 py-1 text-[11px] font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-md inline-flex items-center gap-1 cursor-pointer"
                          >
                            <XCircle className="w-3 h-3" />
                            <span>Cancel</span>
                          </button>
                        </div>
                      )}
                      {isGroupParticipant && m.rawGroup && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {myResponse !== 'ACCEPTED' && (
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await respondToGroupMeeting(m.rawGroup!.id, 'ACCEPTED');
                                setBanner({ ok: res.ok, text: res.message });
                              }}
                              className="px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Check className="w-3 h-3" />
                              <span>Accept</span>
                            </button>
                          )}
                          {m.isEmergency ? (
                            <span className="text-[10px] font-semibold text-red-800 bg-red-100 border border-red-300 px-2 py-1 rounded">
                              Mandatory Emergency · Cannot Reject
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setRejectingMeeting(m.rawGroup!)}
                              className="px-2.5 py-1 text-[11px] font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-md inline-flex items-center gap-1 cursor-pointer"
                            >
                              <XCircle className="w-3 h-3" />
                              <span>Reject</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {cancelledGroupMeetings.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-display font-bold text-slate-700">
                Cancelled Meeting History ({cancelledGroupMeetings.length})
              </h3>
              <div className="space-y-2">
                {cancelledGroupMeetings.map((cm) => (
                  <div
                    key={cm.id}
                    className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div>
                      <span className="font-semibold text-slate-800 line-through">{cm.title}</span>
                      <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                        {cm.day}, {cm.date} · {cm.timeRange} · Organizer: {cm.organizerName}
                      </div>
                      {cm.cancellationReason && (
                        <div className="text-[11px] text-rose-700 mt-0.5">
                          Reason: {cm.cancellationReason}
                        </div>
                      )}
                    </div>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200 self-start sm:self-center">
                      CANCELLED
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 8. NOTIFICATIONS & STUDENT REQUEST ACTIONS */}
      {activeTab === 'notifications' && (
        <div className="space-y-6">
          {/* Student Appointment Requests Action Queue */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-display font-bold text-slate-900">
                  Student Meeting Requests ({pendingRequests.length} Pending)
                </h2>
                <p className="text-xs text-slate-500">
                  Accepting blocks the timetable slot, adds the meeting to Upcoming Meetings, and
                  notifies the student. Rejecting releases the slot and notifies the student.
                </p>
              </div>
            </div>

            {myRequests.length === 0 ? (
              <div className="p-6 text-center bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-500">
                No student meeting requests received yet.
              </div>
            ) : (
              <div className="space-y-3">
                {myRequests.map((req) => {
                  const isReqRescheduled = Boolean(
                    req.rescheduledAt || req.previousDate || req.previousTimeRange
                  );
                  const canRescheduleReq =
                    req.status === 'PENDING' ||
                    req.status === 'ACCEPTED' ||
                    req.status === 'RESCHEDULED_EMERGENCY';
                  return (
                    <div
                      key={req.id}
                      className={`rounded-xl border p-4 space-y-3 ${
                        req.status === 'RESCHEDULED_EMERGENCY'
                          ? 'bg-red-50/80 border-red-300'
                          : 'bg-slate-50/50 border-slate-200'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-slate-900">{req.studentName}</span>
                            <span className="text-xs font-mono text-slate-600">
                              AUID: {req.studentAuid}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="text-xs text-slate-600">{req.studentDepartment}</span>
                            {isReqRescheduled && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded border bg-indigo-50 text-indigo-800 border-indigo-200">
                                Rescheduled
                              </span>
                            )}
                          </div>
                          <div className="text-xs font-mono text-[#0F294A] font-semibold mt-0.5 tabular-nums">
                            {req.day}, {req.date} · {req.timeRange}
                          </div>
                        </div>
                        <span
                          className={`text-xs font-semibold px-2.5 py-1 rounded-md border self-start whitespace-nowrap ${
                            req.status === 'ACCEPTED'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : req.status === 'REJECTED'
                                ? 'bg-rose-50 text-rose-800 border-rose-200'
                                : req.status === 'RESCHEDULED_EMERGENCY'
                                  ? 'bg-red-700 text-white border-red-800'
                                  : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {req.status === 'RESCHEDULED_EMERGENCY'
                            ? 'Rescheduled – Emergency Meeting'
                            : req.status}
                        </span>
                      </div>

                      {isReqRescheduled && (req.previousDate || req.previousTimeRange) && (
                        <div className="text-xs text-indigo-900 bg-indigo-50 border border-indigo-200 rounded-lg px-3 py-1.5">
                          Previously: <span className="font-mono line-through">{req.previousDate} · {req.previousTimeRange}</span>
                          {req.rescheduleReason ? ` · Reason: ${req.rescheduleReason}` : ''}
                        </div>
                      )}

                      <p className="text-xs text-slate-700 bg-white border border-slate-200 rounded-lg p-3">
                        <span className="font-semibold text-slate-900">Description: </span>
                        {req.reason}
                      </p>

                      {req.status === 'PENDING' ? (
                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                          <input
                            type="text"
                            value={facultyNotes[req.id] ?? ''}
                            onChange={(e) =>
                              setFacultyNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                            }
                            placeholder="Add response description or rejection reason..."
                            className="flex-1 px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                          />
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleAppointmentDecision(req.id, 'ACCEPTED')}
                              className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Accept</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setReschedulingAppt(req)}
                              className="px-3.5 py-2 text-xs font-semibold text-[#0F294A] bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                            >
                              <CalendarClock className="w-3.5 h-3.5" />
                              <span>Reschedule</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleAppointmentDecision(req.id, 'REJECTED')}
                              className="px-4 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                              <span>Reject</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="space-y-0.5 text-xs text-slate-600">
                            {req.facultyMessage && (
                              <p>
                                <span className="font-semibold">Note: </span>
                                {req.facultyMessage}
                              </p>
                            )}
                            {req.cancellationReason && (
                              <p className="text-rose-700">
                                <span className="font-semibold">Cancellation Reason: </span>
                                {req.cancellationReason}
                              </p>
                            )}
                          </div>
                          {canRescheduleReq && (
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setReschedulingAppt(req)}
                                className="px-3 py-1.5 text-xs font-semibold text-[#0F294A] bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <CalendarClock className="w-3.5 h-3.5" />
                                <span>Reschedule Meeting</span>
                              </button>
                              {req.status === 'ACCEPTED' && (
                                <button
                                  type="button"
                                  onClick={() => setCancellingAppt(req)}
                                  className="px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  <span>Cancel Meeting</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* All Notifications Center */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-display font-bold text-slate-900">
                  Notifications Center ({unreadNotifCount} Unread)
                </h3>
                <p className="text-xs text-slate-500">
                  Student requests, HOD & Principal invitations, Emergency overrides, and 10-min
                  meeting reminders.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleTriggerReminders}
                  className="px-3 py-2 text-xs font-semibold text-[#0F294A] bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <BellRing className="w-3.5 h-3.5" />
                  <span>Check Reminders</span>
                </button>
                {unreadNotifCount > 0 && (
                  <button
                    type="button"
                    onClick={markAllNotificationsRead}
                    className="px-3 py-2 text-xs font-semibold text-white bg-[#0F294A] hover:bg-[#163A66] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    <span>Mark All as Read</span>
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-lg w-fit">
              {[
                { id: 'ALL', label: `All (${myNotifications.length})` },
                { id: 'UNREAD', label: `Unread (${unreadNotifCount})` },
                {
                  id: 'EMERGENCY',
                  label: `Emergency (${myNotifications.filter((n) => n.isEmergency || n.category === 'EMERGENCY').length})`,
                },
                {
                  id: 'APPOINTMENT',
                  label: `Student (${myNotifications.filter((n) => n.category === 'APPOINTMENT').length})`,
                },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() =>
                    setNotifFilter(tab.id as 'ALL' | 'UNREAD' | 'EMERGENCY' | 'APPOINTMENT')
                  }
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                    notifFilter === tab.id
                      ? 'bg-[#0F294A] text-white'
                      : 'text-slate-600 hover:bg-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {filteredNotifications.length === 0 ? (
              <div className="p-8 text-center bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-500">
                No notifications match this filter.
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredNotifications.map((n) => {
                  const relatedAppt = n.relatedAppointmentId
                    ? myRequests.find((r) => r.id === n.relatedAppointmentId)
                    : undefined;
                  return (
                    <div
                      key={n.id}
                      className={`p-4 rounded-xl border transition-colors ${getNotificationTone(n)}`}
                    >
                      <div className="space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              {n.isEmergency && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold bg-red-700 text-white rounded">
                                  <AlertTriangle className="w-3 h-3" />
                                  <span>EMERGENCY</span>
                                </span>
                              )}
                              <span className="text-sm font-semibold text-slate-900">{n.title}</span>
                              <span className="text-[11px] font-medium text-slate-500">
                                · {categoryLabelMap[n.category]}
                              </span>
                            </div>
                            <p className="text-xs text-slate-700 leading-relaxed">{n.message}</p>
                            {relatedAppt && (
                              <div className="text-xs text-slate-700 bg-white border border-slate-200 rounded-lg px-3 py-2 mt-1">
                                <span className="font-semibold text-slate-900">Description: </span>
                                {relatedAppt.reason}
                              </div>
                            )}
                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 font-mono tabular-nums">
                              <span>{new Date(n.createdAt).toLocaleString('en-IN')}</span>
                              {n.meta && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{n.meta}</span>
                                </>
                              )}
                            </div>
                          </div>

                          {!n.read && (
                            <button
                              type="button"
                              onClick={() => markNotificationRead(n.id)}
                              className="px-3 py-1.5 text-xs font-semibold text-[#0F294A] bg-white hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer whitespace-nowrap shrink-0 self-start"
                            >
                              Mark as Read
                            </button>
                          )}
                        </div>

                        {relatedAppt && relatedAppt.status === 'PENDING' && (
                          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-slate-200/70">
                            <input
                              type="text"
                              value={facultyNotes[relatedAppt.id] ?? ''}
                              onChange={(e) =>
                                setFacultyNotes((prev) => ({
                                  ...prev,
                                  [relatedAppt.id]: e.target.value,
                                }))
                              }
                              placeholder="Add response description or rejection reason..."
                              className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                            />
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  handleAppointmentDecision(relatedAppt.id, 'ACCEPTED', n.id)
                                }
                                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Accept</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleAppointmentDecision(relatedAppt.id, 'REJECTED', n.id)
                                }
                                className="px-3.5 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                                <span>Reject</span>
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 9. TIMETABLE HISTORY */}
      {activeTab === 'history' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-display font-bold text-slate-900">
                  Timetable Change History
                </h2>
                <p className="text-xs text-slate-500">
                  Audit log of added, cancelled, swapped, or rescheduled classes, student meeting
                  approvals, and emergency HOD overrides.
                </p>
              </div>
              <span className="text-xs font-mono text-slate-600 tabular-nums">
                {myHistory.length} Record(s)
              </span>
            </div>

            {myHistory.length === 0 ? (
              <div className="p-8 text-center bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-500">
                No timetable modifications recorded yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {myHistory.map((h) => (
                  <div
                    key={h.id}
                    className={`py-3.5 px-3 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                      h.isEmergency ? 'bg-red-50/80 border border-red-200 my-1' : ''
                    }`}
                  >
                    <div className="space-y-1 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        {h.isEmergency && (
                          <span className="px-1.5 py-0.5 text-[10px] font-bold bg-red-700 text-white rounded">
                            EMERGENCY
                          </span>
                        )}
                        <span className="font-semibold text-slate-900">{h.action}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-[#0F294A] tabular-nums">
                          {h.day} ({h.slotLabel})
                        </span>
                      </div>
                      <div className="text-slate-600">
                        {h.previousState} → <span className="font-medium text-slate-900">{h.newState}</span>
                      </div>
                      {h.reason && <div className="text-slate-500">Reason: {h.reason}</div>}
                    </div>
                    <div className="text-right shrink-0 text-[11px] font-mono text-slate-500 tabular-nums">
                      <div>
                        {new Date(h.timestamp).toLocaleString('en-IN', {
                          timeZone: INSTITUTION_TIMEZONE,
                        })}
                      </div>
                      {h.affectedAppointmentsCount > 0 && (
                        <div className="text-amber-700 font-semibold">
                          {h.affectedAppointmentsCount} student(s) notified
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-base font-display font-bold text-slate-900">
              Classroom & Laboratory Booking History ({myBookings.length})
            </h3>
            {myBookings.length === 0 ? (
              <div className="p-6 text-center bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-500">
                No classroom or laboratory bookings recorded yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {myBookings.map((b) => (
                  <div
                    key={b.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-[#0F294A]">{b.roomNumber}</span>
                        <span className="font-semibold text-slate-900">{b.roomName}</span>
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
                            b.status === 'BOOKED'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          {b.status === 'BOOKED' ? 'Active Booking' : 'Cancelled'}
                        </span>
                      </div>
                      <div className="font-mono text-slate-600 tabular-nums">
                        {b.day}, {b.date} · {b.timeRange} · Section: {b.section}
                      </div>
                      <div className="text-slate-600">
                        Purpose: {b.purpose}
                        {b.description ? ` · ${b.description}` : ''}
                      </div>
                    </div>
                    <div className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                      Booked{' '}
                      {new Date(b.createdAt).toLocaleString('en-IN', {
                        timeZone: INSTITUTION_TIMEZONE,
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {managingMeeting && (
        <MeetingCancelRescheduleModal
          meeting={managingMeeting.meeting}
          initialMode={managingMeeting.mode}
          onClose={() => setManagingMeeting(null)}
          onSuccess={(msg) => {
            setManagingMeeting(null);
            setBanner({ ok: true, text: msg });
          }}
        />
      )}

      {reschedulingAppt && (
        <AppointmentRescheduleModal
          appointment={reschedulingAppt}
          faculty={currentUser}
          onClose={() => setReschedulingAppt(null)}
          onSuccess={(msg) => {
            setReschedulingAppt(null);
            setBanner({ ok: true, text: msg });
          }}
        />
      )}

      {cancellingAppt && (
        <CancellationReasonModal
          title="Cancel Student Meeting"
          subtitle={`${cancellingAppt.studentName} (${cancellingAppt.studentAuid}) · ${cancellingAppt.day}, ${cancellingAppt.date} · ${cancellingAppt.timeRange}`}
          warningText={`Cancelling this meeting will release the occupied slot on ${cancellingAppt.date} and notify ${cancellingAppt.studentName}. A reason is mandatory.`}
          confirmLabel="Confirm Cancellation"
          reasonLabel="Cancellation Reason"
          placeholder="Explain why this scheduled student meeting is being cancelled..."
          quickReasons={[
            'Emergency department commitment',
            'Invigilation / examination duty',
            'Meeting rescheduled to another week',
            'Personal emergency',
          ]}
          onClose={() => setCancellingAppt(null)}
          onConfirm={(reason) => {
            const res = respondToAppointment(cancellingAppt.id, 'CANCELLED', reason);
            if (res.ok) {
              setCancellingAppt(null);
              setBanner({ ok: true, text: res.message });
            }
            return res;
          }}
        />
      )}

      {rejectingMeeting && (
        <CancellationReasonModal
          title="Reject Meeting Invitation"
          subtitle={`${rejectingMeeting.title} · ${rejectingMeeting.day}, ${rejectingMeeting.date} · ${rejectingMeeting.timeRange}`}
          warningText={`Rejecting this invitation will free your timetable slot for ${rejectingMeeting.date} (${rejectingMeeting.timeRange}) and notify organizer ${rejectingMeeting.organizerName}. A valid reason is required.`}
          confirmLabel="Confirm Rejection"
          reasonLabel="Rejection Reason"
          placeholder="Please state why you cannot attend this meeting..."
          quickReasons={[
            'Overlapping class / laboratory session',
            'Prior academic commitment',
            'On official leave / duty',
            'Conflict with scheduled evaluation',
          ]}
          onClose={() => setRejectingMeeting(null)}
          onConfirm={async (reason) => {
            const res = await respondToGroupMeeting(rejectingMeeting.id, 'REJECTED', reason);
            if (res.ok) {
              setRejectingMeeting(null);
              setBanner({ ok: true, text: res.message });
            }
            return res;
          }}
        />
      )}
    </DashboardShell>
  );
};
