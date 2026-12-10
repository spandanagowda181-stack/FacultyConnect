import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  ArrowLeft,
  Bell,
  BellRing,
  Calendar,
  CalendarClock,
  CalendarPlus,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  Eye,
  History,
  LayoutDashboard,
  Mail,
  MapPin,
  Search,
  UserCheck,
  UserCircle,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Avatar } from '../components/Avatar';
import { DashboardShell, NavItem } from '../components/DashboardShell';
import { AppointmentRescheduleModal } from '../components/AppointmentRescheduleModal';
import { CancellationReasonModal } from '../components/CancellationReasonModal';
import { EmergencyMeetingModal } from '../components/EmergencyMeetingModal';
import { MeetingCancelRescheduleModal } from '../components/MeetingCancelRescheduleModal';
import { MeetingCreatorModal } from '../components/MeetingCreatorModal';
import { TimetableGrid } from '../components/TimetableGrid';
import { TodayTimetableSnapshot } from '../components/TodayTimetableSnapshot';
import { AppNotification, DayOfWeek, FacultyUser, GroupMeeting, NotificationCategory, StudentAppointment } from '../types';
import {
  AVAILABILITY_INSTRUCTIONAL_SLOTS,
  CLASS_TIME_SLOTS,
  DAYS_OF_WEEK,
  formatDisplayDate,
  formatLongDate,
  getCalendarDayName,
  getCountdownLabel,
  getCurrentDayName,
  getDepartmentFullName,
  getDayOfWeekFromDate,
  getMeetingSortTimestamp,
  getSlotIndex,
  getSlotRange,
  getTimeBasedGreeting,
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

type HodNavTab =
  | 'dashboard'
  | 'profile'
  | 'timetable'
  | 'availability'
  | 'meetings'
  | 'notifications'
  | 'history';

type MeetingFilterType = 'ALL' | 'PRINCIPAL' | 'FACULTY' | 'STUDENT' | 'MY';

interface UnifiedMeetingItem {
  id: string;
  kind: 'GROUP' | 'STUDENT';
  category: 'PRINCIPAL' | 'FACULTY' | 'STUDENT' | 'EMERGENCY';
  title: string;
  date: string;
  day: DayOfWeek;
  startSlotId: string;
  startMinutes?: number;
  timeRange: string;
  organizerName: string;
  organizerId: string;
  participantsLabel: string;
  participantNames: string[];
  purpose: string;
  description?: string;
  venue: string;
  statusLabel: string;
  isEmergency: boolean;
  emergencyReason?: string;
  sortTimestamp: number;
  rawGroup?: GroupMeeting;
  rawStudent?: StudentAppointment;
}

export const HodDashboard: React.FC = () => {
  const {
    currentUser,
    departments,
    students,
    facultyList,
    facultyAndHods,
    principal,
    appointments,
    meetings,
    dateOverrides,
    notifications,
    changeHistory,
    respondToAppointment,
    respondToGroupMeeting,
    markNotificationRead,
    markAllNotificationsRead,
    simulateReminders,
  } = useApp();

  const [navStack, setNavStack] = useState<HodNavTab[]>(['dashboard']);
  const activeTab = navStack[navStack.length - 1];
  const navigateTab = (tab: HodNavTab) => {
    setNavStack((prev) => (prev[prev.length - 1] === tab ? prev : [...prev, tab]));
  };
  const handleBack = () => {
    if (reschedulingAppt) {
      setReschedulingAppt(null);
      return;
    }
    if (cancellingAppt) {
      setCancellingAppt(null);
      return;
    }
    if (rejectingMeeting) {
      setRejectingMeeting(null);
      return;
    }
    if (inspectFaculty) {
      setInspectFaculty(null);
      return;
    }
    if (detailMeeting) {
      setDetailMeeting(null);
      return;
    }
    setNavStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
  };

  const [now, setNow] = useState<Date>(() => new Date());
  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [managingMeeting, setManagingMeeting] = useState<{
    meeting: GroupMeeting;
    mode: 'CANCEL' | 'RESCHEDULE';
  } | null>(null);

  // Emergency modal
  const [emergencyModalConfig, setEmergencyModalConfig] = useState<{
    participantIds?: string[];
    date?: string;
    startSlotId?: string;
    endSlotId?: string;
    departmentFilter?: string;
  } | null>(null);

  // Check Faculty Availability state (draft inputs vs applied query)
  const [draftDept, setDraftDept] = useState<string>('ALL');
  const [draftSearch, setDraftSearch] = useState<string>('');
  const [draftDate, setDraftDate] = useState<string>(getTodayDateString());
  const [draftStartSlotId, setDraftStartSlotId] = useState<string>('S2');
  const [draftEndSlotId, setDraftEndSlotId] = useState<string>('S2');

  const [appliedQuery, setAppliedQuery] = useState<{
    dept: string;
    search: string;
    date: string;
    startSlotId: string;
    endSlotId: string;
  }>({
    dept: 'ALL',
    search: '',
    date: getTodayDateString(),
    startSlotId: 'S2',
    endSlotId: 'S2',
  });
  const [availError, setAvailError] = useState<string | null>(null);
  const [selectedFacultyIds, setSelectedFacultyIds] = useState<string[]>([]);
  const [meetingModalOpen, setMeetingModalOpen] = useState(false);
  const [inspectFaculty, setInspectFaculty] = useState<FacultyUser | null>(null);

  // Upcoming meetings state
  const [meetingFilter, setMeetingFilter] = useState<MeetingFilterType>('ALL');
  const [detailMeeting, setDetailMeeting] = useState<UnifiedMeetingItem | null>(null);

  // Notifications & student request rejection / reschedule / cancellation state
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectionReasons, setRejectionReasons] = useState<Record<string, string>>({});
  const [reschedulingAppt, setReschedulingAppt] = useState<StudentAppointment | null>(null);
  const [cancellingAppt, setCancellingAppt] = useState<StudentAppointment | null>(null);
  const [rejectingMeeting, setRejectingMeeting] = useState<GroupMeeting | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(timer);
  }, []);

  // Derive safe variables before conditional guard for hooks
  const hodId = currentUser?.id ?? '';
  const hodDeptCode =
    currentUser && 'department' in currentUser ? currentUser.department : 'ISE';

  const departmentInfo = departments.find((d) => d.code === hodDeptCode);
  const fullDepartmentName = getDepartmentFullName(hodDeptCode);
  const weekendHolidayToday = isTodayWeekend(now);

  const myNotifications = useMemo(
    () =>
      notifications
        .filter((n) => n.recipientId === hodId)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [notifications, hodId]
  );

  const unreadNotifCount = myNotifications.filter((n) => !n.read).length;

  const pendingStudentRequests = useMemo(
    () => appointments.filter((a) => a.facultyId === hodId && a.status === 'PENDING'),
    [appointments, hodId]
  );

  const acceptedStudentAppointments = useMemo(
    () =>
      appointments.filter(
        (a) =>
          a.facultyId === hodId &&
          (a.status === 'ACCEPTED' || a.status === 'RESCHEDULED_EMERGENCY')
      ),
    [appointments, hodId]
  );

  const unifiedMeetings = useMemo<UnifiedMeetingItem[]>(() => {
    const resolvePersonName = (id: string) => {
      if (id === principal.id) return `${principal.name} (Principal)`;
      const found = facultyAndHods.find((f) => f.id === id);
      return found ? found.name : id;
    };

    const groupItems: UnifiedMeetingItem[] = meetings
      .filter((m) => {
        if (m.status === 'CANCELLED') return false;
        const isParticipant = m.organizerId === hodId || m.participantIds.includes(hodId);
        if (!isParticipant) return false;
        if (
          m.organizerId !== hodId &&
          m.participantResponses?.[hodId]?.status === 'REJECTED'
        ) {
          return false;
        }
        return true;
      })
      .map((m) => {
        const isEmg = Boolean(m.isEmergency || m.meetingType === 'EMERGENCY');
        const isPrinc =
          !isEmg && (m.meetingType === 'PRINCIPAL' || m.organizerRole === 'PRINCIPAL');
        const pNames = m.participantIds.map(resolvePersonName);
        return {
          id: m.id,
          kind: 'GROUP',
          category: isEmg ? 'EMERGENCY' : isPrinc ? 'PRINCIPAL' : 'FACULTY',
          title: m.title,
          date: m.date,
          day: m.day,
          startSlotId: m.startSlotId,
          startMinutes: m.startMinutes,
          timeRange: m.timeRange,
          organizerName: m.organizerName,
          organizerId: m.organizerId,
          participantsLabel: `${m.participantIds.length} participant(s)`,
          participantNames: pNames,
          purpose: m.purpose,
          description: m.description,
          venue: m.venue,
          statusLabel: isEmg ? 'EMERGENCY' : 'Confirmed',
          isEmergency: isEmg,
          emergencyReason: m.emergencyReason,
          sortTimestamp: getMeetingSortTimestamp(m.date, m.startSlotId, m.startMinutes, m.timeRange),
          rawGroup: m,
        };
      });

    const studentItems: UnifiedMeetingItem[] = acceptedStudentAppointments.map((a) => ({
      id: a.id,
      kind: 'STUDENT',
      category: 'STUDENT',
      title: `Student Meeting: ${a.studentName}`,
      date: a.date,
      day: a.day,
      startSlotId: a.slotId,
      startMinutes: a.startMinutes,
      timeRange: a.timeRange,
      organizerName: `${a.studentName} (${a.studentAuid})`,
      organizerId: a.studentId,
      participantsLabel: `${a.studentName} · ${a.studentDepartment}`,
      participantNames: [`${a.studentName} (AUID: ${a.studentAuid})`],
      purpose: a.reason,
      description: a.facultyMessage,
      venue: currentUser && 'cabin' in currentUser ? currentUser.cabin : 'HOD Cabin',
      statusLabel: 'Accepted',
      isEmergency: false,
      sortTimestamp: getMeetingSortTimestamp(a.date, a.slotId, a.startMinutes, a.timeRange),
      rawStudent: a,
    }));

    return [...groupItems, ...studentItems].sort((a, b) => a.sortTimestamp - b.sortTimestamp);
  }, [meetings, acceptedStudentAppointments, hodId, principal, facultyAndHods, currentUser]);

  const cancelledGroupMeetings = useMemo(
    () =>
      meetings.filter(
        (m) =>
          m.status === 'CANCELLED' &&
          (m.organizerId === hodId || m.participantIds.includes(hodId))
      ),
    [meetings, hodId]
  );

  if (!currentUser || currentUser.role !== 'HOD' || !hasUserRole(currentUser, 'HOD')) return null;

  const greeting = getTimeBasedGreeting(now);
  const todayName = getCurrentDayName();
  const todayDateStr = getTodayDateString();
  const todayCalendarDay = getCalendarDayName(todayDateStr);
  const longDateText = formatLongDate(now);
  const liveTimeText = now.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: INSTITUTION_TIMEZONE,
  });

  const navItems: NavItem[] = [
    { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'profile', label: 'My Profile', icon: <UserCircle className="w-4 h-4" /> },
    { id: 'timetable', label: 'My Weekly Timetable', icon: <Calendar className="w-4 h-4" /> },
    {
      id: 'availability',
      label: 'Check Faculty Availability',
      icon: <Search className="w-4 h-4" />,
    },
    { id: 'meetings', label: 'Upcoming Meetings', icon: <CalendarClock className="w-4 h-4" /> },
    {
      id: 'notifications',
      label: 'Notifications',
      icon: <Bell className="w-4 h-4" />,
      badgeCount: unreadNotifCount,
    },
    { id: 'history', label: 'Timetable History', icon: <History className="w-4 h-4" /> },
  ];

  // Weekly stats for profile (Mon-Fri 08:45 AM - 04:25 PM IST)
  const timetableStats = (() => {
    let classes = 0;
    let free = 0;
    let meetingsCount = 0;
    let other = 0;
    for (const day of DAYS_OF_WEEK) {
      for (const slot of CLASS_TIME_SLOTS) {
        if (slot.isBreak) continue;
        const cell = currentUser.timetable[day]?.[slot.id];
        if (!cell || cell.type === 'FREE' || cell.type === 'CANCELLED') free += 1;
        else if (cell.type === 'CLASS') classes += 1;
        else if (
          cell.type === 'FACULTY_MEETING' ||
          cell.type === 'PRINCIPAL_MEETING' ||
          cell.type === 'STUDENT_MEETING' ||
          cell.type === 'EMERGENCY_MEETING' ||
          cell.type === 'MEETING'
        ) {
          meetingsCount += 1;
        } else if (cell.type === 'OTHER_WORK') other += 1;
      }
    }
    return { classes, free, meetingsCount, other };
  })();

  // Check Faculty Availability computed values
  const draftDateCheck = validateFutureOrTodayDate(draftDate);
  const draftDayDisplay = draftDateCheck.valid
    ? draftDateCheck.dayName
    : getCalendarDayName(draftDate);

  const appliedDateCheck = validateFutureOrTodayDate(appliedQuery.date);
  const appliedDayDisplay = appliedDateCheck.valid
    ? appliedDateCheck.dayName
    : getCalendarDayName(appliedQuery.date);
  const appliedDay = getDayOfWeekFromDate(appliedQuery.date);
  const appliedSlots = getSlotRange(appliedQuery.startSlotId, appliedQuery.endSlotId, {
    includeAvailabilityOnly: true,
  });
  const appliedSlotIds = appliedSlots.map((s) => s.id);
  const appliedTimeLabel =
    appliedSlots.length > 0
      ? `${appliedSlots[0].label.split(' – ')[0]} – ${appliedSlots[appliedSlots.length - 1].label.split(' – ')[1]}`
      : '';

  const hodAuid =
    currentUser && 'auid' in currentUser ? currentUser.auid ?? null : null;

  const eligibleOtherFaculty = useMemo(
    () =>
      facultyList.filter(
        (f) => f.id !== hodId && !(hodAuid && f.auid && f.auid === hodAuid)
      ),
    [facultyList, hodId, hodAuid]
  );

  const filteredFaculty = eligibleOtherFaculty.filter((f) => {
    if (appliedQuery.dept !== 'ALL' && f.department !== appliedQuery.dept) return false;
    return matchesStaffSearch(f, appliedQuery.search);
  });

  const isAppliedHoliday = appliedDateCheck.valid && appliedDateCheck.isHoliday;
  const isAppliedPast = !appliedDateCheck.valid;

  const facultyAvailabilityChecks =
    isAppliedHoliday || isAppliedPast
      ? []
      : filteredFaculty.map((fac) => ({
          fac,
          check: isPersonFreeForSlots(
            fac,
            appliedDay,
            appliedQuery.date,
            appliedSlotIds,
            appointments,
            meetings,
            dateOverrides,
            now
          ),
        }));

  const freeFacultyCards = facultyAvailabilityChecks.filter((item) => item.check.free);
  const busyFacultyCards = facultyAvailabilityChecks.filter((item) => !item.check.free);

  const handleCheckAvailability = (e: React.FormEvent) => {
    e.preventDefault();
    const dateCheck = validateFutureOrTodayDate(draftDate);
    if (!dateCheck.valid) {
      setAvailError(PAST_DATE_ERROR);
      return;
    }
    const range = getSlotRange(draftStartSlotId, draftEndSlotId, {
      includeAvailabilityOnly: true,
    });
    if (range.length === 0) {
      setAvailError('End time must be equal to or later than Start time.');
      return;
    }
    setAvailError(null);
    setAppliedQuery({
      dept: draftDept,
      search: draftSearch,
      date: draftDate,
      startSlotId: draftStartSlotId,
      endSlotId: draftEndSlotId,
    });
    setSelectedFacultyIds([]);
  };

  const busySelectedCount = selectedFacultyIds.filter((id) =>
    busyFacultyCards.some((item) => item.fac.id === id)
  ).length;
  const hasBusySelected = busySelectedCount > 0;

  const toggleFacultySelection = (id: string) => {
    if (id === hodId) return;
    setSelectedFacultyIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const filteredMeetings = unifiedMeetings.filter((m) => {
    if (meetingFilter === 'ALL') return true;
    if (meetingFilter === 'PRINCIPAL') return m.category === 'PRINCIPAL';
    if (meetingFilter === 'FACULTY') return m.category === 'FACULTY' || m.category === 'EMERGENCY';
    if (meetingFilter === 'STUDENT') return m.category === 'STUDENT';
    if (meetingFilter === 'MY') return m.organizerId === currentUser.id || m.kind === 'STUDENT';
    return true;
  });

  const relevantHistory = changeHistory.filter(
    (h) => h.ownerId === currentUser.id || h.department === currentUser.department || h.isEmergency
  );

  const handleAcceptStudentRequest = (reqId: string) => {
    const res = respondToAppointment(reqId, 'ACCEPTED');
    setBanner({ ok: res.ok, text: res.message });
  };

  const handleConfirmRejectStudentRequest = (reqId: string) => {
    const res = respondToAppointment(reqId, 'REJECTED', rejectionReasons[reqId]);
    setRejectingId(null);
    setBanner({ ok: res.ok, text: res.message });
  };

  const handleTriggerReminders = () => {
    const count = simulateReminders();
    setBanner({
      ok: true,
      text:
        count > 0
          ? `Triggered ${count} "Upcoming Meeting Reminder!" notification(s) 10 minutes prior.`
          : 'Reminder notifications are already up to date.',
    });
  };

  const getCategoryIcon = (category: NotificationCategory) => {
    switch (category) {
      case 'EMERGENCY':
        return <AlertOctagon className="w-4 h-4 text-red-700" />;
      case 'MEETING':
        return <Users className="w-4 h-4 text-purple-700" />;
      case 'APPOINTMENT':
        return <UserCheck className="w-4 h-4 text-teal-700" />;
      case 'REMINDER':
        return <BellRing className="w-4 h-4 text-amber-700" />;
      default:
        return <Calendar className="w-4 h-4 text-[#0F294A]" />;
    }
  };

  const pageTitleMap: Record<HodNavTab, string> = {
    dashboard: 'HOD Dashboard',
    profile: 'My Profile',
    timetable: 'My Weekly Timetable',
    availability: 'Check Faculty Availability',
    meetings: 'Upcoming Meetings',
    notifications: 'Notifications & Requests',
    history: 'Timetable Change History',
  };

  return (
    <DashboardShell
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={(t) => navigateTab(t as HodNavTab)}
      pageTitle={pageTitleMap[activeTab]}
      canGoBack={
        navStack.length > 1 ||
        Boolean(inspectFaculty) ||
        Boolean(detailMeeting) ||
        Boolean(reschedulingAppt) ||
        Boolean(cancellingAppt) ||
        Boolean(rejectingMeeting)
      }
      onBack={handleBack}
      logoutLabel="Logout"
    >
      {banner && (
        <div
          role="status"
          className={`mb-5 px-4 py-3 border rounded-xl text-xs font-medium flex items-center justify-between gap-3 ${
            banner.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{banner.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="font-semibold hover:underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 1. DASHBOARD HOME */}
      {activeTab === 'dashboard' && (
        <div className="space-y-6">
          {/* Profile and Welcome Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col xl:flex-row xl:items-center justify-between gap-6">
            <div className="flex flex-col sm:flex-row sm:items-center gap-5">
              <Avatar name={currentUser.name} src={currentUser.avatar} size="xl" />
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <h2 className="text-xl sm:text-2xl font-display font-bold text-[#0F294A]">
                    {greeting}, {currentUser.name}!
                  </h2>
                </div>
                <div className="text-xs font-medium text-slate-600 tabular-nums">
                  {longDateText} · {liveTimeText}
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs text-slate-700">
                  <span className="font-mono font-bold text-[#0F294A] bg-blue-50 border border-blue-200 px-2.5 py-0.5 rounded tabular-nums">
                    AUID: {currentUser.auid ?? currentUser.id}
                  </span>
                  <span className="font-semibold text-slate-900">
                    Department of {fullDepartmentName} ({currentUser.department})
                  </span>
                  <span className="text-slate-400" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-slate-600">{currentUser.cabin}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setEmergencyModalConfig({})}
                className="px-4 py-2.5 bg-red-700 hover:bg-red-800 text-white text-xs font-bold rounded-lg inline-flex items-center gap-2 whitespace-nowrap cursor-pointer shadow-sm"
              >
                <AlertOctagon className="w-4 h-4" />
                <span>Schedule Emergency Meeting</span>
              </button>
              <button
                type="button"
                onClick={() => navigateTab('availability')}
                className="px-4 py-2.5 bg-[#0F294A] hover:bg-[#163A66] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Search className="w-4 h-4" />
                <span>Check Faculty Availability</span>
              </button>
            </div>
          </div>

          {/* Today's Timetable Snapshot (identical to Faculty Dashboard) */}
          <TodayTimetableSnapshot
            ownerId={currentUser.id}
            todayName={todayName}
            todayCalendarDay={todayCalendarDay}
            weekendHoliday={weekendHolidayToday}
            timetable={currentUser.timetable}
            onOpenWeeklyTimetable={() => navigateTab('timetable')}
          />

          {/* Quick Preview: Nearest Upcoming Meetings + Pending Student Requests */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-display font-bold text-slate-900">
                  Nearest Upcoming Meetings ({unifiedMeetings.length})
                </h3>
                <button
                  type="button"
                  onClick={() => navigateTab('meetings')}
                  className="text-xs font-semibold text-[#0F294A] hover:underline cursor-pointer"
                >
                  View All →
                </button>
              </div>
              {unifiedMeetings.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center bg-slate-50 rounded-lg border border-slate-200">
                  No upcoming meetings scheduled.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {unifiedMeetings.slice(0, 4).map((m) => (
                    <div
                      key={m.id}
                      className={`py-3 space-y-1 ${
                        m.isEmergency ? 'bg-red-50/70 px-3 rounded-lg border border-red-200 my-1' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {m.isEmergency && (
                            <span className="px-1.5 py-0.5 text-[10px] font-bold bg-red-700 text-white rounded shrink-0">
                              EMERGENCY
                            </span>
                          )}
                          <span className="text-sm font-semibold text-slate-900 truncate">
                            {m.title}
                          </span>
                        </div>
                        <span className="text-[11px] font-mono font-semibold text-teal-700 shrink-0 tabular-nums">
                          {getCountdownLabel(m.date, m.startSlotId, m.startMinutes, m.timeRange)}
                        </span>
                      </div>
                      <div className="text-xs font-mono text-slate-600 tabular-nums">
                        {m.day}, {m.date} · {m.timeRange} · {m.venue}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-display font-bold text-slate-900">
                  Pending Student Meeting Requests ({pendingStudentRequests.length})
                </h3>
                <button
                  type="button"
                  onClick={() => navigateTab('notifications')}
                  className="text-xs font-semibold text-[#0F294A] hover:underline cursor-pointer"
                >
                  Manage in Notifications →
                </button>
              </div>
              {pendingStudentRequests.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center bg-slate-50 rounded-lg border border-slate-200">
                  No pending student meeting requests right now.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {pendingStudentRequests.slice(0, 3).map((req) => (
                    <div key={req.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 truncate">
                          {req.studentName}{' '}
                          <span className="text-xs font-mono text-slate-500">
                            ({req.studentAuid})
                          </span>
                        </div>
                        <div className="text-xs font-mono text-[#0F294A] tabular-nums">
                          {req.day}, {req.date} · {req.timeRange}
                        </div>
                        <p className="text-xs text-slate-600 truncate mt-0.5">{req.reason}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigateTab('notifications')}
                        className="px-3 py-1.5 text-xs font-semibold bg-[#0F294A] hover:bg-[#163A66] text-white rounded-lg shrink-0 cursor-pointer"
                      >
                        Review
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. MY PROFILE */}
      {activeTab === 'profile' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5 pb-6 border-b border-slate-100">
              <div className="flex items-center gap-5">
                <Avatar name={currentUser.name} src={currentUser.avatar} size="xl" />
                <div className="space-y-1">
                  <h2 className="text-2xl font-display font-bold text-slate-900">
                    {currentUser.name}
                  </h2>
                  <p className="text-sm font-medium text-[#0F294A]">{currentUser.designation}</p>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 pt-1">
                    <span className="font-mono font-bold text-[#0F294A] bg-blue-50 border border-blue-200 px-2.5 py-0.5 rounded tabular-nums">
                      Official AUID: {currentUser.auid ?? currentUser.id}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-slate-400" />
                      {currentUser.cabin}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Mail className="w-3.5 h-3.5 text-slate-400" />
                      {currentUser.email}
                    </span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => navigateTab('timetable')}
                className="px-4 py-2.5 bg-[#0F294A] hover:bg-[#163A66] text-white text-xs font-semibold rounded-lg cursor-pointer self-start sm:self-center"
              >
                Open My Weekly Timetable
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-3">
                <h3 className="text-sm font-display font-bold text-slate-900">
                  Institutional Details
                </h3>
                <dl className="divide-y divide-slate-100 text-xs border border-slate-200 rounded-xl bg-slate-50/50">
                  <div className="px-4 py-3 flex justify-between gap-3">
                    <dt className="text-slate-500">Full Name</dt>
                    <dd className="font-semibold text-slate-900">{currentUser.name}</dd>
                  </div>
                  <div className="px-4 py-3 flex justify-between gap-3">
                    <dt className="text-slate-500">Official AUID</dt>
                    <dd className="font-mono font-bold text-[#0F294A] tabular-nums">
                      {currentUser.auid ?? currentUser.id}
                    </dd>
                  </div>
                  <div className="px-4 py-3 flex justify-between gap-3">
                    <dt className="text-slate-500">Department</dt>
                    <dd className="font-semibold text-slate-900 text-right">
                      {fullDepartmentName} ({currentUser.department})
                    </dd>
                  </div>
                  <div className="px-4 py-3 flex justify-between gap-3">
                    <dt className="text-slate-500">Building / Block</dt>
                    <dd className="font-medium text-slate-800">
                      {departmentInfo?.building ?? 'Academic Block'}
                    </dd>
                  </div>
                  <div className="px-4 py-3 flex justify-between gap-3">
                    <dt className="text-slate-500">Subjects Handled</dt>
                    <dd className="font-medium text-slate-800 text-right">
                      {currentUser.subjects.join(', ')}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="space-y-3">
                <h3 className="text-sm font-display font-bold text-slate-900">
                  Weekly Schedule Allocation
                </h3>
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-4 rounded-xl border border-blue-200 bg-blue-50/60">
                    <div className="text-xs text-blue-900 font-medium">Teaching Classes</div>
                    <div className="text-2xl font-display font-bold text-blue-950 mt-1 tabular-nums">
                      {timetableStats.classes}
                    </div>
                  </div>
                  <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/60">
                    <div className="text-xs text-emerald-900 font-medium">Free Periods</div>
                    <div className="text-2xl font-display font-bold text-emerald-950 mt-1 tabular-nums">
                      {timetableStats.free}
                    </div>
                  </div>
                  <div className="p-4 rounded-xl border border-purple-200 bg-purple-50/60">
                    <div className="text-xs text-purple-900 font-medium">Scheduled Meetings</div>
                    <div className="text-2xl font-display font-bold text-purple-950 mt-1 tabular-nums">
                      {timetableStats.meetingsCount}
                    </div>
                  </div>
                  <div className="p-4 rounded-xl border border-slate-200 bg-slate-50">
                    <div className="text-xs text-slate-700 font-medium">Other Official Work</div>
                    <div className="text-2xl font-display font-bold text-slate-900 mt-1 tabular-nums">
                      {timetableStats.other}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. MY WEEKLY TIMETABLE */}
      {activeTab === 'timetable' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-4">
            <div>
              <h2 className="text-base font-display font-bold text-slate-900">
                HOD Personal Weekly Schedule ({currentUser.auid ?? currentUser.id})
              </h2>
              <p className="text-xs text-slate-500">
                View-only by default. Enable Editing to add, cancel, swap, or reschedule classes
                and meetings, or schedule an Emergency Meeting with override access.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEmergencyModalConfig({})}
              className="px-4 py-2 bg-red-700 hover:bg-red-800 text-white text-xs font-bold rounded-lg inline-flex items-center gap-2 whitespace-nowrap cursor-pointer shrink-0"
            >
              <AlertOctagon className="w-4 h-4" />
              <span>Schedule Emergency Meeting</span>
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

      {/* 4. CHECK FACULTY AVAILABILITY */}
      {activeTab === 'availability' && (
        <div className="space-y-6">
          {/* Step 1: Select Date and Time */}
          <form
            onSubmit={handleCheckAvailability}
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-display font-bold text-slate-900">
                  Check Faculty Availability & Organize Meeting
                </h2>
                <p className="text-xs text-slate-500">
                  Choose department, date, start time, and end time to find Free vs Busy faculty.
                  Regular meetings require free faculty; Emergency Meetings can override busy
                  schedules.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    setEmergencyModalConfig({
                      participantIds: selectedFacultyIds.filter((id) => id !== hodId),
                      date: appliedQuery.date,
                      startSlotId: appliedQuery.startSlotId,
                      endSlotId: appliedQuery.endSlotId,
                      departmentFilter: appliedQuery.dept,
                    })
                  }
                  className="px-4 py-2.5 bg-red-700 hover:bg-red-800 text-white text-xs font-bold rounded-lg inline-flex items-center gap-2 whitespace-nowrap cursor-pointer shadow-sm"
                >
                  <AlertOctagon className="w-4 h-4" />
                  <span>
                    Schedule Emergency Meeting
                    {selectedFacultyIds.length > 0 ? ` (${selectedFacultyIds.length})` : ''}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={selectedFacultyIds.length === 0 || hasBusySelected}
                  title={
                    hasBusySelected
                      ? 'Regular meetings require free faculty. Deselect busy faculty or use Schedule Emergency Meeting to override.'
                      : undefined
                  }
                  onClick={() => setMeetingModalOpen(true)}
                  className="px-4 py-2.5 bg-[#0F294A] hover:bg-[#163A66] disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-semibold rounded-lg inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  <CalendarPlus className="w-4 h-4" />
                  <span>Create Meeting ({selectedFacultyIds.length} Selected)</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Faculty Filter / Dept
                </label>
                <select
                  value={draftDept}
                  onChange={(e) => setDraftDept(e.target.value)}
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
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Search Faculty
                </label>
                <input
                  type="text"
                  value={draftSearch}
                  onChange={(e) => setDraftSearch(e.target.value)}
                  placeholder="Name, AUID, or Subject"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Select Date
                </label>
                <input
                  type="date"
                  min={getTodayDateString()}
                  value={draftDate}
                  onChange={(e) => {
                    setDraftDate(e.target.value);
                    setAvailError(null);
                  }}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Day (Auto)
                </label>
                <input
                  type="text"
                  readOnly
                  value={draftDayDisplay}
                  className="w-full px-3 py-2 text-sm font-semibold bg-slate-50 text-slate-800 border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Start Time (08:45 AM – 04:25 PM IST)
                </label>
                <select
                  value={draftStartSlotId}
                  onChange={(e) => {
                    const nextStart = e.target.value;
                    setDraftStartSlotId(nextStart);
                    if (getSlotIndex(draftEndSlotId) < getSlotIndex(nextStart)) {
                      setDraftEndSlotId(nextStart);
                    }
                  }}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white tabular-nums"
                >
                  {AVAILABILITY_INSTRUCTIONAL_SLOTS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label.split(' – ')[0]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  End Time (to 04:25 PM IST)
                </label>
                <select
                  value={draftEndSlotId}
                  onChange={(e) => setDraftEndSlotId(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white tabular-nums"
                >
                  {AVAILABILITY_INSTRUCTIONAL_SLOTS.filter(
                    (s) => getSlotIndex(s.id) >= getSlotIndex(draftStartSlotId)
                  ).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label.split(' – ')[1]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {!draftDateCheck.valid && (
              <div
                role="alert"
                className="text-xs font-semibold text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2"
              >
                {PAST_DATE_ERROR}
              </div>
            )}

            {draftDateCheck.valid && draftDateCheck.isHoliday && (
              <div
                role="status"
                className="text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2"
              >
                {HOLIDAY_FACULTY_MSG} ({draftDayDisplay}, {draftDate}). Saturday and Sunday are weekly holidays.
              </div>
            )}

            {availError && (
              <div className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                {availError}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="text-xs text-slate-600 font-mono tabular-nums">
                Showing availability for:{' '}
                <span className="font-semibold text-slate-900">
                  {getDepartmentFullName(appliedQuery.dept)}
                </span>{' '}
                · {appliedDayDisplay}, {appliedQuery.date} · {appliedTimeLabel}
              </div>
              <button
                type="submit"
                disabled={!draftDateCheck.valid}
                className="px-4 py-2 bg-teal-600 hover:bg-teal-700 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" />
                <span>Check Availability</span>
              </button>
            </div>
          </form>

          {isAppliedHoliday ? (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-8 text-center space-y-2">
              <div className="text-base font-display font-bold text-amber-950">
                {HOLIDAY_FACULTY_MSG}
              </div>
              <p className="text-xs text-amber-800">
                {appliedDayDisplay}, {appliedQuery.date} is a weekly holiday. Available Faculty:{' '}
                <strong>0</strong> · {HOLIDAY_CLASSES_MSG}.
              </p>
            </div>
          ) : (
            <>
              {/* Step 2: Free Faculty Section */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-display font-bold text-emerald-900">
                      Available Faculty — FREE ({freeFacultyCards.length})
                    </h3>
                    <p className="text-xs text-slate-500">
                      Select free faculty members using the checkboxes, then click Create Meeting.
                    </p>
                  </div>
                  {freeFacultyCards.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setMeetingModalOpen(true)}
                      disabled={selectedFacultyIds.length === 0 || hasBusySelected}
                      title={
                        hasBusySelected
                          ? 'Regular meetings require free faculty. Deselect busy faculty or use Schedule Emergency Meeting.'
                          : undefined
                      }
                      className="px-3.5 py-2 bg-[#0F294A] hover:bg-[#163A66] disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      Create Meeting ({selectedFacultyIds.length})
                    </button>
                  )}
                </div>

                {freeFacultyCards.length === 0 ? (
                  <div className="p-6 text-center bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-500">
                    No faculty members are completely free during {appliedDayDisplay} ({appliedTimeLabel}).
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {freeFacultyCards.map(({ fac }) => {
                      const selected = selectedFacultyIds.includes(fac.id);
                      const deptName = getDepartmentFullName(fac.department);
                      return (
                        <div
                          key={fac.id}
                          onClick={() => toggleFacultySelection(fac.id)}
                          className={`border rounded-xl p-4 flex flex-col justify-between gap-3 cursor-pointer transition-all ${
                            selected
                              ? 'bg-blue-50/50 border-[#0F294A] ring-2 ring-[#0F294A]/15'
                              : 'bg-white border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <Avatar name={fac.name} src={fac.avatar} size="md" />
                              <div className="min-w-0">
                                <div className="text-sm font-bold text-slate-900 truncate">
                                  {fac.name}
                                </div>
                                <div className="text-[11px] font-mono text-[#0F294A] font-semibold">
                                  AUID: {fac.auid ?? fac.id}
                                </div>
                                <div className="text-xs text-slate-600 truncate">
                                  {fac.designation}
                                </div>
                                <div className="text-[11px] text-slate-500 truncate">{deptName}</div>
                              </div>
                            </div>
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded border bg-emerald-50 text-emerald-800 border-emerald-200 shrink-0">
                              FREE
                            </span>
                          </div>

                          <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setInspectFaculty(fac);
                              }}
                              className="text-xs font-semibold text-[#0F294A] hover:underline cursor-pointer"
                            >
                              View Timetable
                            </button>
                            <label
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
                            >
                              <span>Select</span>
                              <input
                                type="checkbox"
                                checked={selected}
                                onChange={() => toggleFacultySelection(fac.id)}
                                className="w-4 h-4 accent-[#0F294A] rounded cursor-pointer"
                              />
                            </label>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Step 2: Busy / Unavailable Faculty Section */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div>
                  <h3 className="text-base font-display font-bold text-slate-900">
                    Busy / Unavailable Faculty ({busyFacultyCards.length})
                  </h3>
                  <p className="text-xs text-slate-500">
                    Faculty members engaged in classes, meetings, appointments, or outside working
                    hours during {appliedTimeLabel}. Select busy faculty to schedule an Emergency
                    Meeting with schedule override.
                  </p>
                </div>

                {busyFacultyCards.length === 0 ? (
                  <div className="p-6 text-center bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-500">
                    All matching faculty members are free during this time window.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {busyFacultyCards.map(({ fac, check }) => {
                      const selected = selectedFacultyIds.includes(fac.id);
                      const deptName = getDepartmentFullName(fac.department);
                      const isUnavailable = check.status === 'UNAVAILABLE';
                      return (
                        <div
                          key={fac.id}
                          onClick={() => toggleFacultySelection(fac.id)}
                          className={`border rounded-xl p-4 flex flex-col justify-between gap-3 cursor-pointer transition-all ${
                            selected
                              ? 'bg-red-50/60 border-red-600 ring-2 ring-red-600/15'
                              : 'bg-slate-50/50 border-slate-200 hover:border-red-300'
                          }`}
                        >
                          <div className="space-y-2.5">
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex items-center gap-3 min-w-0">
                                <Avatar name={fac.name} src={fac.avatar} size="md" />
                                <div className="min-w-0">
                                  <div className="text-sm font-bold text-slate-900 truncate">
                                    {fac.name}
                                  </div>
                                  <div className="text-[11px] font-mono text-slate-600">
                                    AUID: {fac.auid ?? fac.id}
                                  </div>
                                  <div className="text-xs text-slate-600 truncate">
                                    {fac.designation}
                                  </div>
                                  <div className="text-[11px] text-slate-500 truncate">{deptName}</div>
                                </div>
                              </div>
                              <span
                                className={`text-[11px] font-bold px-2 py-0.5 rounded border shrink-0 ${
                                  isUnavailable
                                    ? 'bg-slate-100 text-slate-700 border-slate-300'
                                    : 'bg-rose-50 text-rose-800 border-rose-200'
                                }`}
                              >
                                {isUnavailable ? 'UNAVAILABLE' : 'BUSY'}
                              </span>
                            </div>
                            {check.reason && (
                              <p
                                className={`text-[11px] rounded-lg px-2.5 py-1.5 border ${
                                  isUnavailable
                                    ? 'text-slate-700 bg-slate-100/80 border-slate-200'
                                    : 'text-rose-800 bg-rose-50/70 border-rose-100'
                                }`}
                              >
                                {check.reason}
                              </p>
                            )}
                          </div>

                          <div className="pt-2.5 border-t border-slate-200/80 flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setInspectFaculty(fac);
                              }}
                              className="text-xs font-semibold text-[#0F294A] hover:underline cursor-pointer"
                            >
                              View Timetable
                            </button>
                            <label
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-900 cursor-pointer"
                            >
                              <span>Emergency Select</span>
                              <input
                                type="checkbox"
                                checked={selected}
                                onChange={() => toggleFacultySelection(fac.id)}
                                className="w-4 h-4 accent-red-700 rounded cursor-pointer"
                              />
                            </label>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}

          {inspectFaculty && (
            <div
              className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
              role="dialog"
              aria-modal="true"
            >
              <div className="bg-white border border-slate-200 rounded-xl max-w-6xl w-full p-6 space-y-4 shadow-xl max-h-[92vh] overflow-y-auto">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h4 className="text-base font-display font-bold text-slate-900">
                      {inspectFaculty.name} ({inspectFaculty.auid ?? inspectFaculty.id})
                    </h4>
                    <p className="text-xs text-slate-500">
                      {inspectFaculty.designation} · {getDepartmentFullName(inspectFaculty.department)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setInspectFaculty(null)}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back</span>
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

      {/* 5. UPCOMING MEETINGS */}
      {activeTab === 'meetings' && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-display font-bold text-slate-900">
                  Upcoming Meetings ({filteredMeetings.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Chronological schedule of Principal, Faculty, Emergency, and Accepted Student
                  meetings.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEmergencyModalConfig({})}
                className="px-3.5 py-2 bg-red-700 hover:bg-red-800 text-white text-xs font-bold rounded-lg inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-center"
              >
                <AlertOctagon className="w-4 h-4" />
                <span>Schedule Emergency Meeting</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-lg w-fit">
              {[
                { id: 'ALL', label: 'All Meetings' },
                { id: 'PRINCIPAL', label: 'Principal Meetings' },
                { id: 'FACULTY', label: 'Faculty Meetings' },
                { id: 'STUDENT', label: 'Student Meetings' },
                { id: 'MY', label: 'My Meetings' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMeetingFilter(tab.id as MeetingFilterType)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    meetingFilter === tab.id
                      ? 'bg-[#0F294A] text-white'
                      : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {filteredMeetings.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-500">
              No meetings match the selected filter.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredMeetings.map((m) => {
                const isGroupParticipant =
                  m.kind === 'GROUP' && Boolean(m.rawGroup) && m.organizerId !== currentUser.id;
                const myGroupResponse = isGroupParticipant
                  ? m.rawGroup?.participantResponses?.[currentUser.id]?.status ?? 'PENDING'
                  : null;
                const isApptRescheduled = Boolean(
                  m.rawStudent &&
                    (m.rawStudent.rescheduledAt ||
                      m.rawStudent.previousDate ||
                      m.rawStudent.previousTimeRange)
                );
                const groupResponses = m.rawGroup?.participantIds.map(
                  (pid) => m.rawGroup?.participantResponses?.[pid]?.status ?? 'PENDING'
                );
                const acceptedCount = groupResponses?.filter((s) => s === 'ACCEPTED').length ?? 0;
                const pendingCount = groupResponses?.filter((s) => s === 'PENDING').length ?? 0;
                const rejectedCount = groupResponses?.filter((s) => s === 'REJECTED').length ?? 0;

                return (
                  <div
                    key={m.id}
                    className={`rounded-xl p-5 border flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                      m.isEmergency
                        ? 'bg-red-50/80 border-2 border-red-600'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {m.isEmergency && (
                          <span className="px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider bg-red-700 text-white rounded">
                            EMERGENCY
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 text-[11px] font-semibold rounded border ${
                            m.category === 'PRINCIPAL'
                              ? 'bg-purple-900 text-white border-purple-950'
                              : m.category === 'STUDENT'
                                ? 'bg-teal-50 text-teal-800 border-teal-200'
                                : m.category === 'EMERGENCY'
                                  ? 'bg-red-100 text-red-900 border-red-300'
                                  : 'bg-purple-50 text-purple-800 border-purple-200'
                          }`}
                        >
                          {m.category === 'PRINCIPAL'
                            ? 'Principal Meeting'
                            : m.category === 'STUDENT'
                              ? 'Student Meeting'
                              : m.category === 'EMERGENCY'
                                ? 'Emergency Meeting'
                                : 'Faculty Meeting'}
                        </span>
                        {isApptRescheduled && (
                          <span className="px-2 py-0.5 text-[11px] font-bold rounded border bg-indigo-50 text-indigo-800 border-indigo-200">
                            Rescheduled
                          </span>
                        )}
                        {isGroupParticipant && (
                          <span
                            className={`px-2 py-0.5 text-[10px] font-bold rounded border ${
                              myGroupResponse === 'ACCEPTED'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {myGroupResponse === 'ACCEPTED'
                              ? 'Invitation Accepted'
                              : 'Invitation Pending'}
                          </span>
                        )}
                        <h3 className="text-base font-display font-bold text-slate-900">
                          {m.title}
                        </h3>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono text-slate-700 tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                          {m.day}, {formatDisplayDate(m.date)} · {m.timeRange}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Venue: {m.venue}</span>
                      </div>

                      {isApptRescheduled && m.rawStudent && (
                        <div className="text-[11px] text-indigo-900 bg-indigo-50/80 border border-indigo-200 rounded px-2.5 py-1 inline-block">
                          Previously:{' '}
                          <span className="font-mono line-through">
                            {m.rawStudent.previousDate} · {m.rawStudent.previousTimeRange}
                          </span>
                          {m.rawStudent.rescheduleReason
                            ? ` · Reason: ${m.rawStudent.rescheduleReason}`
                            : ''}
                        </div>
                      )}

                      <div className="text-xs text-slate-600">
                        <span className="font-semibold text-slate-800">Organizer:</span>{' '}
                        {m.organizerName} ·{' '}
                        <span className="font-semibold text-slate-800">Participants:</span>{' '}
                        {m.participantsLabel}
                        {m.kind === 'GROUP' && m.organizerId === currentUser.id && (
                          <span className="ml-2 font-mono text-[11px] text-slate-500">
                            (Accepted: {acceptedCount} · Pending: {pendingCount} · Rejected:{' '}
                            {rejectedCount})
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-slate-700">
                        <span className="font-semibold">Purpose / Reason:</span> {m.purpose}
                      </p>
                    </div>

                    <div className="flex flex-row lg:flex-col items-center lg:items-end justify-between gap-2 shrink-0">
                      <div className="text-right">
                        <div className="text-xs font-mono font-bold text-[#0F294A] tabular-nums">
                          {getCountdownLabel(m.date, m.startSlotId, m.startMinutes, m.timeRange)}
                        </div>
                        <div className="text-[11px] font-semibold text-slate-500">
                          Status: {m.statusLabel}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setDetailMeeting(m)}
                          className={`px-3.5 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer ${
                            m.isEmergency
                              ? 'bg-red-700 hover:bg-red-800 text-white'
                              : 'bg-slate-100 hover:bg-slate-200 text-[#0F294A]'
                          }`}
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View Details</span>
                        </button>
                        {m.kind === 'GROUP' && m.rawGroup && m.organizerId === currentUser.id && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                setManagingMeeting({ meeting: m.rawGroup!, mode: 'RESCHEDULE' })
                              }
                              className="px-3 py-2 text-xs font-semibold text-[#0F294A] bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <CalendarClock className="w-3.5 h-3.5" />
                              <span>Reschedule</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setManagingMeeting({ meeting: m.rawGroup!, mode: 'CANCEL' })
                              }
                              className="px-3 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Cancel Meeting</span>
                            </button>
                          </>
                        )}
                        {isGroupParticipant && m.rawGroup && (
                          <>
                            {myGroupResponse !== 'ACCEPTED' && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const res = await respondToGroupMeeting(m.rawGroup!.id, 'ACCEPTED');
                                  setBanner({ ok: res.ok, text: res.message });
                                }}
                                className="px-3 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Accept</span>
                              </button>
                            )}
                            {m.isEmergency ? (
                              <span className="text-[11px] font-semibold text-red-800 bg-red-100 border border-red-300 px-2.5 py-1.5 rounded-lg">
                                Mandatory Emergency · Cannot Reject
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setRejectingMeeting(m.rawGroup!)}
                                className="px-3 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>Reject</span>
                              </button>
                            )}
                          </>
                        )}
                        {m.kind === 'STUDENT' && m.rawStudent && (
                          <>
                            <button
                              type="button"
                              onClick={() => setReschedulingAppt(m.rawStudent!)}
                              className="px-3 py-2 text-xs font-semibold text-[#0F294A] bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <CalendarClock className="w-3.5 h-3.5" />
                              <span>Reschedule</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setCancellingAppt(m.rawStudent!)}
                              className="px-3 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Cancel</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {cancelledGroupMeetings.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h3 className="text-base font-display font-bold text-slate-900">
                Cancelled Meeting History ({cancelledGroupMeetings.length})
              </h3>
              <div className="divide-y divide-slate-100 text-xs">
                {cancelledGroupMeetings.map((cm) => (
                  <div
                    key={cm.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-900">{cm.title}</span>
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-300">
                          Cancelled
                        </span>
                      </div>
                      <div className="font-mono text-slate-500 tabular-nums">
                        {cm.day}, {formatDisplayDate(cm.date)} · {cm.timeRange} · {cm.venue}
                      </div>
                      {cm.cancellationReason && (
                        <p className="text-slate-600">Reason: {cm.cancellationReason}</p>
                      )}
                    </div>
                    {cm.cancelledAt && (
                      <span className="text-[11px] font-mono text-slate-400 shrink-0 tabular-nums">
                        Cancelled{' '}
                        {new Date(cm.cancelledAt).toLocaleString('en-IN', {
                          timeZone: INSTITUTION_TIMEZONE,
                        })}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 6. NOTIFICATIONS & STUDENT REQUESTS */}
      {activeTab === 'notifications' && (
        <div className="space-y-6">
          {/* Action Header */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-display font-bold text-slate-900">
                Notifications & Student Meeting Requests
              </h2>
              <p className="text-xs text-slate-500 tabular-nums">
                {unreadNotifCount} unread notification(s) · {pendingStudentRequests.length}{' '}
                pending student request(s)
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleTriggerReminders}
                className="px-3.5 py-2 text-xs font-semibold text-[#0F294A] bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <BellRing className="w-3.5 h-3.5" />
                <span>Simulate 10-Min Reminders</span>
              </button>
              <button
                type="button"
                disabled={unreadNotifCount === 0}
                onClick={markAllNotificationsRead}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-[#0F294A] hover:bg-[#163A66] disabled:opacity-45 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Mark All as Read</span>
              </button>
            </div>
          </div>

          {/* Interactive Student Meeting Request Cards */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div>
              <h3 className="text-base font-display font-bold text-slate-900">
                Student Meeting Requests ({pendingStudentRequests.length} Pending)
              </h3>
              <p className="text-xs text-slate-500">
                Accepting adds the student meeting directly to your HOD timetable and notifies the
                student. Rejecting releases the slot.
              </p>
            </div>

            {pendingStudentRequests.length === 0 ? (
              <div className="p-6 text-center bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-500">
                All student meeting requests have been reviewed.
              </div>
            ) : (
              <div className="space-y-3">
                {pendingStudentRequests.map((req) => {
                  const stu = students.find((s) => s.id === req.studentId);
                  const isRejecting = rejectingId === req.id;
                  return (
                    <div
                      key={req.id}
                      className="border border-slate-200 rounded-xl p-4 bg-slate-50/40 space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-3.5">
                          <Avatar name={req.studentName} src={stu?.avatar ?? `/api/avatar/${req.studentId}.svg`} size="md" />
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-bold text-slate-900">
                                {req.studentName}
                              </span>
                              <span className="text-xs font-mono font-semibold text-[#0F294A] tabular-nums">
                                AUID: {req.studentAuid}
                              </span>
                              <span className="text-xs text-slate-600">
                                · {req.studentDepartment}
                              </span>
                            </div>
                            <div className="text-xs font-mono text-slate-700 mt-0.5 tabular-nums">
                              Requested: {req.day}, {req.date} · {req.timeRange}
                            </div>
                          </div>
                        </div>
                        <span className="text-xs font-semibold px-2.5 py-1 rounded border bg-amber-50 text-amber-800 border-amber-200 self-start sm:self-center">
                          PENDING
                        </span>
                      </div>

                      <div className="text-xs text-slate-700 bg-white border border-slate-200 rounded-lg p-3">
                        <span className="font-semibold text-slate-900">Reason: </span>
                        {req.reason}
                      </div>

                      {!isRejecting ? (
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setReschedulingAppt(req)}
                            className="px-3.5 py-2 text-xs font-bold text-[#0F294A] bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <CalendarClock className="w-3.5 h-3.5" />
                            <span>Reschedule</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAcceptStudentRequest(req.id)}
                            className="px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>ACCEPT REQUEST</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setRejectingId(req.id)}
                            className="px-4 py-2 text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>REJECT REQUEST</span>
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-2 pt-1">
                          <label className="block text-xs font-medium text-slate-700">
                            Optional Rejection Reason / Message for Student
                          </label>
                          <textarea
                            rows={2}
                            value={rejectionReasons[req.id] ?? ''}
                            onChange={(e) =>
                              setRejectionReasons((prev) => ({
                                ...prev,
                                [req.id]: e.target.value,
                              }))
                            }
                            placeholder="Optional message explaining why the slot cannot be accommodated..."
                            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                          />
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setRejectingId(null)}
                              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => handleConfirmRejectStudentRequest(req.id)}
                              className="px-4 py-1.5 text-xs font-bold text-white bg-rose-700 hover:bg-rose-800 rounded-lg cursor-pointer"
                            >
                              Confirm Reject & Notify Student
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {acceptedStudentAppointments.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div>
                <h3 className="text-base font-display font-bold text-slate-900">
                  Accepted Student Meetings ({acceptedStudentAppointments.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Reschedule into another free window or cancel with a mandatory reason.
                </p>
              </div>
              <div className="space-y-2.5">
                {acceptedStudentAppointments.map((appt) => {
                  const isRescheduled = Boolean(
                    appt.rescheduledAt || appt.previousDate || appt.previousTimeRange
                  );
                  return (
                    <div
                      key={appt.id}
                      className="border border-slate-200 rounded-xl p-4 bg-slate-50/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-slate-900">
                            {appt.studentName}
                          </span>
                          <span className="text-xs font-mono text-[#0F294A] tabular-nums">
                            AUID: {appt.studentAuid}
                          </span>
                          {isRescheduled && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded border bg-indigo-50 text-indigo-800 border-indigo-200">
                              Rescheduled
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-mono text-slate-700 tabular-nums">
                          {appt.day}, {formatDisplayDate(appt.date)} · {appt.timeRange}
                        </div>
                        {isRescheduled && (
                          <div className="text-[11px] text-indigo-900">
                            Previously: <span className="font-mono line-through">{appt.previousDate} · {appt.previousTimeRange}</span>
                            {appt.rescheduleReason ? ` · Reason: ${appt.rescheduleReason}` : ''}
                          </div>
                        )}
                        <p className="text-xs text-slate-600">{appt.reason}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setReschedulingAppt(appt)}
                          className="px-3 py-1.5 text-xs font-semibold text-[#0F294A] bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                        >
                          <CalendarClock className="w-3.5 h-3.5" />
                          <span>Reschedule</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setCancellingAppt(appt)}
                          className="px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Cancel</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Full Notification Feed */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-base font-display font-bold text-slate-900">
              All Notifications ({myNotifications.length})
            </h3>
            {myNotifications.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 bg-slate-50 rounded-lg border border-slate-200">
                No notifications yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {myNotifications.map((n: AppNotification) => (
                  <div
                    key={n.id}
                    className={`py-3.5 px-3 rounded-lg transition-colors flex flex-col sm:flex-row sm:items-start justify-between gap-3 ${
                      n.isEmergency || n.category === 'EMERGENCY'
                        ? 'bg-red-50/70 border border-red-200 my-1.5'
                        : !n.read
                          ? 'bg-blue-50/50'
                          : 'bg-white'
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="p-2 rounded-lg bg-white border border-slate-200 shrink-0 mt-0.5">
                        {getCategoryIcon(n.category)}
                      </div>
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          {(n.isEmergency || n.category === 'EMERGENCY') && (
                            <span className="px-1.5 py-0.5 text-[10px] font-bold bg-red-700 text-white rounded">
                              EMERGENCY
                            </span>
                          )}
                          <span className="text-sm font-bold text-slate-900">{n.title}</span>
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
                    </div>

                    {!n.read && (
                      <button
                        type="button"
                        onClick={() => markNotificationRead(n.id)}
                        className="px-3 py-1.5 text-xs font-semibold text-[#0F294A] bg-white hover:bg-slate-100 border border-slate-200 rounded-lg shrink-0 self-start cursor-pointer"
                      >
                        Mark as Read
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 7. TIMETABLE HISTORY */}
      {activeTab === 'history' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-display font-bold text-slate-900">
                Timetable Change History ({relevantHistory.length})
              </h2>
              <p className="text-xs text-slate-500">
                Audit trail of HOD timetable edits, meeting creations, student appointment blocks,
                and emergency overrides.
              </p>
            </div>
          </div>

          {relevantHistory.length === 0 ? (
            <div className="p-8 text-center bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-500">
              No timetable changes recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {relevantHistory.map((h) => (
                <div
                  key={h.id}
                  className={`py-3.5 px-3 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                    h.isEmergency ? 'bg-red-50/70 border border-red-200 my-1.5' : ''
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {h.isEmergency && (
                        <span className="px-1.5 py-0.5 text-[10px] font-bold bg-red-700 text-white rounded">
                          EMERGENCY
                        </span>
                      )}
                      <span className="font-bold text-slate-900">{h.action}</span>
                      <span className="text-slate-400">·</span>
                      <span className="font-medium text-slate-700">{h.ownerName}</span>
                      <span className="font-mono text-slate-600 tabular-nums">
                        {h.day} ({h.slotLabel})
                      </span>
                    </div>
                    <div className="text-slate-600">
                      {h.previousState} → <span className="font-semibold text-slate-900">{h.newState}</span>
                    </div>
                    {h.reason && (
                      <div className="text-slate-600">
                        <span className="font-semibold">Reason:</span> {h.reason}
                      </div>
                    )}
                    {h.affectedAppointmentsCount > 0 && (
                      <div className="text-rose-700 font-medium tabular-nums">
                        Affected student appointments: {h.affectedAppointmentsCount}
                      </div>
                    )}
                  </div>
                  <span className="text-[11px] font-mono text-slate-400 shrink-0 tabular-nums">
                    {new Date(h.timestamp).toLocaleString('en-IN', {
                      timeZone: INSTITUTION_TIMEZONE,
                    })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* VIEW MEETING DETAILS MODAL */}
      {detailMeeting && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  {detailMeeting.isEmergency && (
                    <span className="px-2 py-0.5 text-[10px] font-bold bg-red-700 text-white rounded">
                      EMERGENCY
                    </span>
                  )}
                  <h3 className="text-lg font-display font-bold text-slate-900">
                    {detailMeeting.title}
                  </h3>
                </div>
                <p className="text-xs font-mono text-slate-500 mt-1 tabular-nums">
                  {detailMeeting.day}, {formatDisplayDate(detailMeeting.date)} ·{' '}
                  {detailMeeting.timeRange}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailMeeting(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <dl className="divide-y divide-slate-100 text-xs border border-slate-200 rounded-xl bg-slate-50/50">
              <div className="px-4 py-2.5 flex justify-between gap-3">
                <dt className="text-slate-500">Organizer</dt>
                <dd className="font-semibold text-slate-900">{detailMeeting.organizerName}</dd>
              </div>
              <div className="px-4 py-2.5 flex justify-between gap-3">
                <dt className="text-slate-500">Venue</dt>
                <dd className="font-medium text-slate-900">{detailMeeting.venue}</dd>
              </div>
              <div className="px-4 py-2.5 flex justify-between gap-3">
                <dt className="text-slate-500">Status</dt>
                <dd className="font-semibold text-slate-900">{detailMeeting.statusLabel}</dd>
              </div>
              <div className="px-4 py-2.5 flex justify-between gap-3">
                <dt className="text-slate-500">Countdown</dt>
                <dd className="font-mono font-semibold text-[#0F294A] tabular-nums">
                  {getCountdownLabel(
                    detailMeeting.date,
                    detailMeeting.startSlotId,
                    detailMeeting.startMinutes,
                    detailMeeting.timeRange
                  )}
                </dd>
              </div>
            </dl>

            <div className="space-y-2 text-xs">
              <div>
                <div className="font-semibold text-slate-800">Purpose / Agenda</div>
                <p className="text-slate-600 mt-0.5">{detailMeeting.purpose}</p>
              </div>
              {detailMeeting.emergencyReason && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-900">
                  <div className="font-bold">Mandatory Emergency Reason</div>
                  <p className="mt-0.5">{detailMeeting.emergencyReason}</p>
                </div>
              )}
              {detailMeeting.description && (
                <div>
                  <div className="font-semibold text-slate-800">Notes</div>
                  <p className="text-slate-600 mt-0.5">{detailMeeting.description}</p>
                </div>
              )}
              <div>
                <div className="font-semibold text-slate-800">
                  Participants ({detailMeeting.participantNames.length})
                </div>
                <ul className="mt-1 space-y-1 text-slate-600 list-disc pl-4">
                  {detailMeeting.kind === 'GROUP' && detailMeeting.rawGroup
                    ? detailMeeting.rawGroup.participantIds.map((pid, idx) => {
                        const status =
                          detailMeeting.rawGroup?.participantResponses?.[pid]?.status ?? 'PENDING';
                        return (
                          <li key={pid} className="flex items-center justify-between gap-2">
                            <span>{detailMeeting.participantNames[idx] ?? pid}</span>
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                                status === 'ACCEPTED'
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : status === 'REJECTED'
                                    ? 'bg-rose-50 text-rose-800 border-rose-200'
                                    : 'bg-amber-50 text-amber-800 border-amber-200'
                              }`}
                            >
                              {status}
                            </span>
                          </li>
                        );
                      })
                    : detailMeeting.participantNames.map((name, idx) => <li key={idx}>{name}</li>)}
                </ul>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
              {detailMeeting.kind === 'STUDENT' && detailMeeting.rawStudent && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const appt = detailMeeting.rawStudent!;
                      setDetailMeeting(null);
                      setReschedulingAppt(appt);
                    }}
                    className="px-3.5 py-2 text-xs font-semibold text-[#0F294A] bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg cursor-pointer"
                  >
                    Reschedule
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const appt = detailMeeting.rawStudent!;
                      setDetailMeeting(null);
                      setCancellingAppt(appt);
                    }}
                    className="px-3.5 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg cursor-pointer"
                  >
                    Cancel Meeting
                  </button>
                </>
              )}
              {detailMeeting.kind === 'GROUP' &&
                detailMeeting.rawGroup &&
                detailMeeting.organizerId !== currentUser.id && (
                  <>
                    {(detailMeeting.rawGroup.participantResponses?.[currentUser.id]?.status ??
                      'PENDING') !== 'ACCEPTED' && (
                      <button
                        type="button"
                        onClick={async () => {
                          const grp = detailMeeting.rawGroup!;
                          const res = await respondToGroupMeeting(grp.id, 'ACCEPTED');
                          setDetailMeeting(null);
                          setBanner({ ok: res.ok, text: res.message });
                        }}
                        className="px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer"
                      >
                        Accept Invitation
                      </button>
                    )}
                    {detailMeeting.isEmergency ? (
                      <span className="text-[11px] font-semibold text-red-800 bg-red-100 border border-red-300 px-2.5 py-1.5 rounded-lg">
                        Mandatory Emergency · Cannot Reject
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          const grp = detailMeeting.rawGroup!;
                          setDetailMeeting(null);
                          setRejectingMeeting(grp);
                        }}
                        className="px-3.5 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg cursor-pointer"
                      >
                        Reject Invitation
                      </button>
                    )}
                  </>
                )}
              {detailMeeting.kind === 'GROUP' &&
                detailMeeting.rawGroup &&
                detailMeeting.organizerId === currentUser.id && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const grp = detailMeeting.rawGroup!;
                        setDetailMeeting(null);
                        setManagingMeeting({ meeting: grp, mode: 'RESCHEDULE' });
                      }}
                      className="px-3.5 py-2 text-xs font-semibold text-[#0F294A] bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg cursor-pointer"
                    >
                      Reschedule
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const grp = detailMeeting.rawGroup!;
                        setDetailMeeting(null);
                        setManagingMeeting({ meeting: grp, mode: 'CANCEL' });
                      }}
                      className="px-3.5 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg cursor-pointer"
                    >
                      Cancel Meeting
                    </button>
                  </>
                )}
              <button
                type="button"
                onClick={() => setDetailMeeting(null)}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] hover:bg-[#163A66] rounded-lg cursor-pointer"
              >
                Back / Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CREATE MEETING MODAL FROM CHECK FACULTY AVAILABILITY */}
      {meetingModalOpen && (
        <MeetingCreatorModal
          initialParticipantIds={selectedFacultyIds.filter((id) => id !== hodId)}
          initialDate={appliedQuery.date}
          initialSlotId={appliedQuery.startSlotId}
          initialEndSlotId={appliedQuery.endSlotId}
          eligibleParticipants={eligibleOtherFaculty}
          onClose={() => setMeetingModalOpen(false)}
          onSuccess={(msg) => {
            setMeetingModalOpen(false);
            setSelectedFacultyIds([]);
            setBanner({ ok: true, text: msg });
          }}
        />
      )}

      {/* SCHEDULE EMERGENCY MEETING MODAL */}
      {emergencyModalConfig && (
        <EmergencyMeetingModal
          initialParticipantIds={(emergencyModalConfig.participantIds ?? []).filter(
            (id) => id !== hodId
          )}
          initialDate={emergencyModalConfig.date}
          initialSlotId={emergencyModalConfig.startSlotId}
          initialEndSlotId={emergencyModalConfig.endSlotId}
          initialDepartmentFilter={emergencyModalConfig.departmentFilter}
          onClose={() => setEmergencyModalConfig(null)}
          onSuccess={(msg) => {
            setEmergencyModalConfig(null);
            setSelectedFacultyIds([]);
            setBanner({ ok: true, text: msg });
          }}
        />
      )}

      {/* CANCEL / RESCHEDULE MEETING MODAL */}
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

      {/* RESCHEDULE STUDENT APPOINTMENT MODAL */}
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

      {/* MANDATORY REASON: CANCEL STUDENT APPOINTMENT */}
      {cancellingAppt && (
        <CancellationReasonModal
          title="Cancel Student Meeting"
          subtitle={`${cancellingAppt.studentName} (${cancellingAppt.studentAuid}) · ${cancellingAppt.day}, ${cancellingAppt.date} · ${cancellingAppt.timeRange}`}
          warningText="Cancelling this student appointment frees your scheduled timetable window and sends your mandatory reason directly to the student."
          confirmLabel="Confirm Cancellation"
          reasonLabel="Cancellation Reason"
          placeholder="Explain why this student meeting is being cancelled..."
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

      {/* MANDATORY REASON: REJECT REGULAR GROUP MEETING INVITATION */}
      {rejectingMeeting && (
        <CancellationReasonModal
          title="Reject Meeting Invitation"
          subtitle={`${rejectingMeeting.title} · ${rejectingMeeting.day}, ${rejectingMeeting.date} · ${rejectingMeeting.timeRange}`}
          warningText="Rejecting releases this slot on your personal schedule for the selected date and notifies the meeting organizer with your mandatory reason."
          confirmLabel="Confirm Rejection"
          reasonLabel="Rejection Reason"
          placeholder="Explain why you cannot attend this meeting..."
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
