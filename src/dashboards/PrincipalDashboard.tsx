import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowLeft,
  Bell,
  CalendarClock,
  CalendarPlus,
  Check,
  CheckCheck,
  CheckCircle2,
  Home,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Avatar } from '../components/Avatar';
import { CancellationReasonModal } from '../components/CancellationReasonModal';
import { DashboardShell, NavItem } from '../components/DashboardShell';
import { EmergencyMeetingModal } from '../components/EmergencyMeetingModal';
import { MeetingCancelRescheduleModal } from '../components/MeetingCancelRescheduleModal';
import { TimetableGrid } from '../components/TimetableGrid';
import { MeetingCreatorModal } from '../components/MeetingCreatorModal';
import { FacultyUser, GroupMeeting, NotificationCategory } from '../types';
import {
  AVAILABILITY_INSTRUCTIONAL_SLOTS,
  formatDisplayDate,
  formatStaffRolesBadge,
  getCalendarDayName,
  getCurrentDayName,
  getDepartmentFullName,
  getDayOfWeekFromDate,
  getLiveStatusLabel,
  getTodayDateString,
  HOLIDAY_CLASSES_MSG,
  HOLIDAY_FACULTY_MSG,
  INSTITUTION_TIMEZONE,
  isPersonFreeForSlots,
  isTodayWeekend,
  isWithinWorkingHours,
  matchesStaffSearch,
  PAST_DATE_ERROR,
  validateFutureOrTodayDate,
} from '../utils/scheduleUtils';

type PrincipalTab = 'home' | 'faculty' | 'hod' | 'combined' | 'meetings' | 'notifications';

export const PrincipalDashboard: React.FC = () => {
  const {
    currentUser,
    departments,
    facultyList,
    hodList,
    facultyAndHods,
    appointments,
    meetings,
    dateOverrides,
    notifications,
    respondToGroupMeeting,
    markNotificationRead,
    markAllNotificationsRead,
  } = useApp();

  const [navStack, setNavStack] = useState<PrincipalTab[]>(['home']);
  const activeTab = navStack[navStack.length - 1];
  const navigateTab = (tab: PrincipalTab) => {
    setInspectMember(null);
    setNavStack((prev) => (prev[prev.length - 1] === tab ? prev : [...prev, tab]));
  };
  const handleBack = () => {
    if (rejectingMeeting) {
      setRejectingMeeting(null);
      return;
    }
    if (inspectMember) {
      setInspectMember(null);
      return;
    }
    if (managingMeeting) {
      setManagingMeeting(null);
      return;
    }
    if (meetingModalConfig) {
      setMeetingModalConfig(null);
      return;
    }
    if (emergencyModalConfig) {
      setEmergencyModalConfig(null);
      return;
    }
    setNavStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
  };

  const [now, setNow] = useState<Date>(() => new Date());

  // Faculty management state
  const [facDeptFilter, setFacDeptFilter] = useState<string>('ALL');
  const [facSearch, setFacSearch] = useState<string>('');
  const [facDate, setFacDate] = useState<string>(getTodayDateString());
  const [facSlotId, setFacSlotId] = useState<string>('S2');
  const [selectedFacIds, setSelectedFacIds] = useState<string[]>([]);

  // HOD management state
  const [hodDate, setHodDate] = useState<string>(getTodayDateString());
  const [hodSlotId, setHodSlotId] = useState<string>('S2');
  const [selectedHodIds, setSelectedHodIds] = useState<string[]>([]);

  // Combined meeting state
  const [combinedDate, setCombinedDate] = useState<string>(getTodayDateString());
  const [combinedSlotId, setCombinedSlotId] = useState<string>('S2');
  const [combinedDeptFilter, setCombinedDeptFilter] = useState<string>('ALL');
  const [combinedSearch, setCombinedSearch] = useState<string>('');
  const [selectedCombinedIds, setSelectedCombinedIds] = useState<string[]>([]);

  // Timetable inspection
  const [inspectMember, setInspectMember] = useState<FacultyUser | null>(null);

  // Regular meeting modal state
  const [meetingModalConfig, setMeetingModalConfig] = useState<{
    participantIds: string[];
    date: string;
    slotId: string;
    eligible: FacultyUser[];
  } | null>(null);

  // Emergency meeting modal state
  const [emergencyModalConfig, setEmergencyModalConfig] = useState<{
    participantIds?: string[];
    date?: string;
    slotId?: string;
    roleFilter?: 'ALL' | 'HOD' | 'FACULTY';
    departmentFilter?: string;
  } | null>(null);

  const [managingMeeting, setManagingMeeting] = useState<{
    meeting: GroupMeeting;
    mode: 'CANCEL' | 'RESCHEDULE';
  } | null>(null);

  const [meetingFilter, setMeetingFilter] = useState<'ALL' | 'EMERGENCY' | 'PRINCIPAL' | 'HOD'>('ALL');
  const [notifFilter, setNotifFilter] = useState<'ALL' | 'UNREAD' | 'EMERGENCY'>('ALL');
  const [banner, setBanner] = useState<string | null>(null);
  const [rejectingMeeting, setRejectingMeeting] = useState<GroupMeeting | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 15000);
    return () => window.clearInterval(timer);
  }, []);

  const principalId = currentUser?.id ?? '';
  const myNotifications = useMemo(
    () =>
      notifications
        .filter((n) => {
          if (n.recipientId !== principalId) return false;
          if (n.relatedMeetingId) {
            const mtg = meetings.find((m) => m.id === n.relatedMeetingId);
            if (
              mtg &&
              mtg.organizerId !== principalId &&
              !mtg.participantIds.includes(principalId)
            ) {
              return false;
            }
          }
          return true;
        })
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [notifications, meetings, principalId]
  );
  const unreadNotifCount = myNotifications.filter((n) => !n.read).length;

  const activeMeetings = useMemo(
    () =>
      meetings.filter((m) => {
        if (m.status === 'CANCELLED') return false;
        const isInvolved =
          m.organizerId === principalId || m.participantIds.includes(principalId);
        if (!isInvolved) return false;
        if (
          m.organizerId !== principalId &&
          m.participantResponses?.[principalId]?.status === 'REJECTED'
        ) {
          return false;
        }
        return true;
      }),
    [meetings, principalId]
  );
  const cancelledMeetings = useMemo(
    () =>
      meetings.filter(
        (m) =>
          m.status === 'CANCELLED' &&
          (m.organizerId === principalId || m.participantIds.includes(principalId))
      ),
    [meetings, principalId]
  );

  if (!currentUser || currentUser.role !== 'PRINCIPAL') return null;

  const navItems: NavItem[] = [
    { id: 'home', label: 'Home', icon: <Home className="w-4 h-4" /> },
    { id: 'faculty', label: 'Faculty Dashboard', icon: <UserCheck className="w-4 h-4" /> },
    { id: 'hod', label: 'HOD Dashboard', icon: <Users className="w-4 h-4" /> },
    { id: 'combined', label: 'Combined Meetings', icon: <CalendarPlus className="w-4 h-4" /> },
    { id: 'meetings', label: 'Scheduled Meetings', icon: <CalendarClock className="w-4 h-4" /> },
    {
      id: 'notifications',
      label: 'Notifications',
      icon: <Bell className="w-4 h-4" />,
      badgeCount: unreadNotifCount,
    },
  ];

  const todayName = getCurrentDayName();
  const todayDate = getTodayDateString();
  const todayCalendarDay = getCalendarDayName(todayDate);
  const weekendHolidayToday = isTodayWeekend(now);
  const workingHoursNow = !weekendHolidayToday && isWithinWorkingHours(now);
  const todaysMeetings = weekendHolidayToday
    ? []
    : activeMeetings.filter((m) => m.day === todayName || m.date === todayDate);

  const liveInspectMember = inspectMember
    ? facultyAndHods.find((f) => f.id === inspectMember.id) ?? inspectMember
    : null;

  const toggleId = (
    id: string,
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    setter((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const pageTitleMap: Record<PrincipalTab, string> = {
    home: 'Principal Executive Dashboard',
    faculty: liveInspectMember ? `${liveInspectMember.name} · Timetable` : 'Faculty Management',
    hod: liveInspectMember ? `${liveInspectMember.name} · Timetable` : 'HOD Management',
    combined: 'Combined Institutional Meetings',
    meetings: 'Scheduled Meetings & History',
    notifications: 'Notifications Center',
  };

  const facDateCheck = validateFutureOrTodayDate(facDate);
  const hodDateCheck = validateFutureOrTodayDate(hodDate);
  const combinedDateCheck = validateFutureOrTodayDate(combinedDate);

  const facDayDisplay = facDateCheck.valid ? facDateCheck.dayName : getCalendarDayName(facDate);
  const hodDayDisplay = hodDateCheck.valid ? hodDateCheck.dayName : getCalendarDayName(hodDate);
  const combinedDayDisplay = combinedDateCheck.valid
    ? combinedDateCheck.dayName
    : getCalendarDayName(combinedDate);

  const facDay = getDayOfWeekFromDate(facDate);
  const hodDay = getDayOfWeekFromDate(hodDate);
  const combinedDay = getDayOfWeekFromDate(combinedDate);

  const filteredFacultyByDept = facultyList.filter((f) => {
    if (facDeptFilter !== 'ALL' && f.department !== facDeptFilter) return false;
    return matchesStaffSearch(f, facSearch);
  });

  const combinedCandidates = facultyAndHods.filter((f) => {
    if (combinedDeptFilter !== 'ALL' && f.department !== combinedDeptFilter) return false;
    return matchesStaffSearch(f, combinedSearch);
  });

  const hasBusyFacSelected = selectedFacIds.some((id) => {
    const person = facultyList.find((f) => f.id === id);
    return person
      ? !isPersonFreeForSlots(person, facDay, facDate, [facSlotId], appointments, meetings, dateOverrides, now).free
      : false;
  });

  const hasBusyHodSelected = selectedHodIds.some((id) => {
    const person = hodList.find((h) => h.id === id);
    return person
      ? !isPersonFreeForSlots(person, hodDay, hodDate, [hodSlotId], appointments, meetings, dateOverrides, now).free
      : false;
  });

  const hasBusyCombinedSelected = selectedCombinedIds.some((id) => {
    const person = facultyAndHods.find((p) => p.id === id);
    return person
      ? !isPersonFreeForSlots(person, combinedDay, combinedDate, [combinedSlotId], appointments, meetings, dateOverrides, now).free
      : false;
  });

  return (
    <DashboardShell
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={(t) => {
        navigateTab(t as PrincipalTab);
      }}
      pageTitle={pageTitleMap[activeTab]}
      canGoBack={
        navStack.length > 1 ||
        Boolean(inspectMember) ||
        Boolean(managingMeeting) ||
        Boolean(meetingModalConfig) ||
        Boolean(emergencyModalConfig) ||
        Boolean(rejectingMeeting)
      }
      onBack={handleBack}
    >
      {banner && (
        <div className="mb-5 px-4 py-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-medium text-emerald-900 flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{banner}</span>
          </span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="font-semibold hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* HOME TAB */}
      {activeTab === 'home' && (
        <div className="space-y-6">
          {/* Principal Profile Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="flex items-center gap-4">
              <Avatar name={currentUser.name} src={currentUser.avatar} size="xl" />
              <div className="space-y-1">
                <h2 className="text-xl font-display font-bold text-slate-900">
                  {currentUser.name}
                </h2>
                <p className="text-xs font-medium text-[#0F294A]">
                  {currentUser.designation} · {currentUser.collegeName}
                </p>
                <p className="text-xs text-slate-500">
                  {todayCalendarDay} · {formatDisplayDate(todayDate)} · ID: {currentUser.id}
                  {weekendHolidayToday ? ` · ${HOLIDAY_CLASSES_MSG}` : ''}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() =>
                  setEmergencyModalConfig({
                    date: todayDate,
                    roleFilter: 'ALL',
                    departmentFilter: 'ALL',
                  })
                }
                className="px-4 py-2.5 bg-red-700 hover:bg-red-800 text-white text-xs font-bold rounded-lg inline-flex items-center gap-2 cursor-pointer shadow-sm"
              >
                <AlertOctagon className="w-4 h-4" />
                <span>Schedule Emergency Meeting</span>
              </button>
              <button
                type="button"
                onClick={() => navigateTab('faculty')}
                className="px-4 py-2.5 bg-[#0F294A] hover:bg-[#163A66] text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                Faculty Dashboard
              </button>
              <button
                type="button"
                onClick={() => navigateTab('hod')}
                className="px-4 py-2.5 bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                HOD Dashboard
              </button>
              <button
                type="button"
                onClick={() => navigateTab('combined')}
                className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-lg cursor-pointer"
              >
                Combined Meeting
              </button>
            </div>
          </div>

          {weekendHolidayToday && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">
                {HOLIDAY_CLASSES_MSG} · {HOLIDAY_FACULTY_MSG}
              </span>
              <span className="text-amber-800">
                Saturday and Sunday are institutional weekly holidays. Regular timetables run Monday–Friday.
              </span>
            </div>
          )}

          {/* Institution Summary KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="text-xs text-slate-500 font-medium">Total Departments</div>
              <div className="text-2xl font-display font-bold text-[#0F294A] mt-1 tabular-nums">
                {departments.length}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                {departments.map((d) => d.code).join(' · ')}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="text-xs text-slate-500 font-medium">Total Faculty Members</div>
              <div className="text-2xl font-display font-bold text-slate-900 mt-1 tabular-nums">
                {facultyList.length}
              </div>
              <div className="text-xs text-emerald-700 mt-1">
                {weekendHolidayToday
                  ? HOLIDAY_FACULTY_MSG
                  : !workingHoursNow
                    ? '0 Free right now · Outside Working Hours (08:45 AM – 04:25 PM IST)'
                    : `${
                        facultyList.filter(
                          (f) =>
                            getLiveStatusLabel(
                              f,
                              appointments,
                              undefined,
                              undefined,
                              now,
                              activeMeetings,
                              dateOverrides
                            ) === 'Free'
                        ).length
                      } Free right now`}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="text-xs text-slate-500 font-medium">Total HODs</div>
              <div className="text-2xl font-display font-bold text-slate-900 mt-1 tabular-nums">
                {hodList.length}
              </div>
              <div className="text-xs text-slate-500 mt-1">Department leadership</div>
            </div>
            <button
              type="button"
              onClick={() => navigateTab('meetings')}
              className="text-left bg-white border border-slate-200 hover:border-blue-300 rounded-xl p-5 cursor-pointer transition-colors"
            >
              <div className="text-xs text-slate-500 font-medium">Today’s Meetings</div>
              <div className="text-2xl font-display font-bold text-purple-700 mt-1 tabular-nums">
                {todaysMeetings.length}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                {weekendHolidayToday ? HOLIDAY_CLASSES_MSG : 'Click to view & manage meetings'}
              </div>
            </button>
          </div>

          {/* College Schedule Overview & Meetings */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h3 className="text-base font-display font-bold text-slate-900">
                Overall College Department Status
              </h3>
              <div className="divide-y divide-slate-100">
                {departments.map((dept) => {
                  const deptFac = facultyList.filter((f) => f.department === dept.code);
                  const deptHod = hodList.find((h) => h.department === dept.code);
                  const freeNow =
                    weekendHolidayToday || !workingHoursNow
                      ? 0
                      : deptFac.filter(
                          (f) =>
                            getLiveStatusLabel(
                              f,
                              appointments,
                              undefined,
                              undefined,
                              now,
                              activeMeetings,
                              dateOverrides
                            ) === 'Free'
                        ).length;
                  return (
                    <div
                      key={dept.code}
                      className="py-3.5 flex items-center justify-between gap-3"
                    >
                      <div>
                        <div className="text-sm font-bold text-slate-900">
                          {dept.code} · {dept.name}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          HOD: {deptHod?.name ?? 'Unassigned'} · {dept.building}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div
                          className={`text-xs font-semibold tabular-nums ${
                            weekendHolidayToday || !workingHoursNow
                              ? 'text-slate-600'
                              : 'text-emerald-700'
                          }`}
                        >
                          {weekendHolidayToday
                            ? '0 / ' + deptFac.length + ' (Holiday)'
                            : !workingHoursNow
                              ? `0 / ${deptFac.length} (Outside Hours)`
                              : `${freeNow} / ${deptFac.length} Free`}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setFacDeptFilter(dept.code);
                            navigateTab('faculty');
                          }}
                          className="text-[11px] font-semibold text-[#0F294A] hover:underline cursor-pointer"
                        >
                          Inspect Dept
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-display font-bold text-slate-900">
                  Institutional Meeting Schedule ({activeMeetings.length})
                </h3>
                <button
                  type="button"
                  onClick={() => navigateTab('meetings')}
                  className="text-xs font-semibold text-[#0F294A] hover:underline cursor-pointer"
                >
                  Manage All
                </button>
              </div>
              {activeMeetings.length === 0 ? (
                <p className="text-xs text-slate-500">No active institutional meetings scheduled.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {activeMeetings.map((m) => (
                    <div
                      key={m.id}
                      className={`py-3 space-y-1.5 ${
                        m.isEmergency ? 'bg-red-50/80 px-3 rounded-lg border border-red-200 my-1' : ''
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
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded border shrink-0 ${
                            m.isEmergency
                              ? 'bg-red-700 text-white border-red-800'
                              : 'text-purple-800 bg-purple-50 border-purple-200'
                          }`}
                        >
                          {m.isEmergency ? 'EMERGENCY' : m.organizerRole}
                        </span>
                      </div>
                      <div className="text-xs font-mono text-slate-600 tabular-nums">
                        {m.day}, {m.date} · {m.timeRange} · {m.venue}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs text-slate-500">
                          Host: {m.organizerName} · {m.participantIds.length} invited
                          {m.emergencyReason ? ` · Reason: ${m.emergencyReason}` : ''}
                        </p>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setManagingMeeting({ meeting: m, mode: 'RESCHEDULE' })}
                            className="px-2 py-1 text-[11px] font-semibold text-[#0F294A] bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded cursor-pointer"
                          >
                            Reschedule
                          </button>
                          <button
                            type="button"
                            onClick={() => setManagingMeeting({ meeting: m, mode: 'CANCEL' })}
                            className="px-2 py-1 text-[11px] font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded inline-flex items-center gap-1 cursor-pointer"
                          >
                            <XCircle className="w-3 h-3" />
                            <span>Cancel</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* FACULTY MANAGEMENT TAB */}
      {activeTab === 'faculty' && !liveInspectMember && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-display font-bold text-slate-900">
                  Faculty Management & Availability
                </h2>
                <p className="text-xs text-slate-500">
                  Select a department, date, and time to inspect availability, schedule regular
                  meetings with free faculty, or arrange emergency meetings even with busy faculty.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setEmergencyModalConfig({
                      participantIds: selectedFacIds,
                      date: facDate,
                      slotId: facSlotId,
                      roleFilter: 'FACULTY',
                      departmentFilter: facDeptFilter,
                    })
                  }
                  className="px-4 py-2.5 bg-red-700 hover:bg-red-800 text-white text-xs font-bold rounded-lg inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  <AlertOctagon className="w-4 h-4" />
                  <span>
                    Emergency Meeting
                    {selectedFacIds.length > 0 ? ` (${selectedFacIds.length})` : ''}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={selectedFacIds.length === 0 || hasBusyFacSelected}
                  title={
                    hasBusyFacSelected
                      ? 'Regular meetings require free faculty. Use Emergency Meeting to override busy schedules.'
                      : undefined
                  }
                  onClick={() =>
                    setMeetingModalConfig({
                      participantIds: selectedFacIds,
                      date: facDate,
                      slotId: facSlotId,
                      eligible: facultyList,
                    })
                  }
                  className="px-4 py-2.5 bg-[#0F294A] hover:bg-[#163A66] disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-semibold rounded-lg inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  <CalendarPlus className="w-4 h-4" />
                  <span>Create Meeting ({selectedFacIds.length})</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Faculty Filter / Dept
                </label>
                <select
                  value={facDeptFilter}
                  onChange={(e) => setFacDeptFilter(e.target.value)}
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
                  value={facSearch}
                  onChange={(e) => setFacSearch(e.target.value)}
                  placeholder="Name, AUID, or Subject"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Date ({facDayDisplay})
                </label>
                <input
                  type="date"
                  min={getTodayDateString()}
                  value={facDate}
                  onChange={(e) => setFacDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Time Slot (08:45 AM – 04:25 PM IST)
                </label>
                <select
                  value={facSlotId}
                  onChange={(e) => setFacSlotId(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white"
                >
                  {AVAILABILITY_INSTRUCTIONAL_SLOTS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.shortLabel}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {!facDateCheck.valid && (
              <div
                role="alert"
                className="text-xs font-semibold text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2"
              >
                {PAST_DATE_ERROR}
              </div>
            )}
          </div>

          {!facDateCheck.valid ? null : facDateCheck.isHoliday ? (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-8 text-center space-y-2">
              <div className="text-base font-display font-bold text-amber-950">
                {HOLIDAY_FACULTY_MSG}
              </div>
              <p className="text-xs text-amber-800">
                {facDayDisplay}, {facDate} is a weekly holiday. Available Faculty: <strong>0</strong> ·{' '}
                {HOLIDAY_CLASSES_MSG}.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredFacultyByDept.map((fac) => {
                const check = isPersonFreeForSlots(
                  fac,
                  facDay,
                  facDate,
                  [facSlotId],
                  appointments,
                  meetings,
                  dateOverrides,
                  now
                );
                const selected = selectedFacIds.includes(fac.id);
                const isUnavailable = !check.free && check.status === 'UNAVAILABLE';
                return (
                  <div
                    key={fac.id}
                    className={`bg-white border rounded-xl p-5 flex flex-col justify-between gap-4 ${
                      selected ? 'border-[#0F294A] ring-2 ring-[#0F294A]/15' : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar name={fac.name} src={fac.avatar} size="md" />
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-900 truncate">{fac.name}</div>
                          <div className="text-xs text-slate-600 truncate">
                            {fac.auid ?? fac.id} · {getDepartmentFullName(fac.department)}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded border shrink-0 ${
                          check.free
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : isUnavailable
                              ? 'bg-slate-100 text-slate-700 border-slate-300'
                              : 'bg-rose-50 text-rose-800 border-rose-200'
                        }`}
                      >
                        {check.free ? 'Free' : isUnavailable ? 'Unavailable' : 'Busy'}
                      </span>
                    </div>

                    {!check.free && check.reason && (
                      <p className="text-[11px] text-slate-500">{check.reason}</p>
                    )}

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setInspectMember(fac)}
                        className="flex-1 py-2 px-3 bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 rounded-lg cursor-pointer"
                      >
                        View Timetable
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleId(fac.id, setSelectedFacIds)}
                        className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                          selected
                            ? check.free
                              ? 'bg-[#0F294A] text-white'
                              : 'bg-red-700 text-white'
                            : check.free
                              ? 'bg-blue-50 hover:bg-blue-100 text-[#0F294A]'
                              : isUnavailable
                                ? 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300'
                                : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200'
                        }`}
                      >
                        {selected
                          ? 'Selected'
                          : check.free
                            ? 'Select'
                            : isUnavailable
                              ? 'Select (Unavailable)'
                              : 'Select (Busy)'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* HOD MANAGEMENT TAB */}
      {activeTab === 'hod' && !liveInspectMember && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-display font-bold text-slate-900">
                  HOD Management & Availability
                </h2>
                <p className="text-xs text-slate-500">
                  Review Heads of Department across all branches and schedule regular or emergency
                  leadership meetings—even when HODs are busy.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setEmergencyModalConfig({
                      participantIds: selectedHodIds,
                      date: hodDate,
                      slotId: hodSlotId,
                      roleFilter: 'HOD',
                      departmentFilter: 'ALL',
                    })
                  }
                  className="px-4 py-2.5 bg-red-700 hover:bg-red-800 text-white text-xs font-bold rounded-lg inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  <AlertOctagon className="w-4 h-4" />
                  <span>
                    Emergency Meeting
                    {selectedHodIds.length > 0 ? ` (${selectedHodIds.length})` : ''}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={selectedHodIds.length === 0 || hasBusyHodSelected}
                  title={
                    hasBusyHodSelected
                      ? 'Regular meetings require free HODs. Use Emergency Meeting to override busy schedules.'
                      : undefined
                  }
                  onClick={() =>
                    setMeetingModalConfig({
                      participantIds: selectedHodIds,
                      date: hodDate,
                      slotId: hodSlotId,
                      eligible: hodList,
                    })
                  }
                  className="px-4 py-2.5 bg-[#0F294A] hover:bg-[#163A66] disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-semibold rounded-lg inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  <CalendarPlus className="w-4 h-4" />
                  <span>Create HOD Meeting ({selectedHodIds.length})</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Date ({hodDayDisplay})
                </label>
                <input
                  type="date"
                  min={getTodayDateString()}
                  value={hodDate}
                  onChange={(e) => setHodDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Time Slot (08:45 AM – 04:25 PM IST)
                </label>
                <select
                  value={hodSlotId}
                  onChange={(e) => setHodSlotId(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white"
                >
                  {AVAILABILITY_INSTRUCTIONAL_SLOTS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.shortLabel}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {!hodDateCheck.valid && (
              <div
                role="alert"
                className="text-xs font-semibold text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2"
              >
                {PAST_DATE_ERROR}
              </div>
            )}
          </div>

          {!hodDateCheck.valid ? null : hodDateCheck.isHoliday ? (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-8 text-center space-y-2">
              <div className="text-base font-display font-bold text-amber-950">
                {HOLIDAY_FACULTY_MSG}
              </div>
              <p className="text-xs text-amber-800">
                {hodDayDisplay}, {hodDate} is a weekly holiday. Available HODs / Faculty:{' '}
                <strong>0</strong> · {HOLIDAY_CLASSES_MSG}.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {hodList.map((hod) => {
                const check = isPersonFreeForSlots(
                  hod,
                  hodDay,
                  hodDate,
                  [hodSlotId],
                  appointments,
                  meetings,
                  dateOverrides,
                  now
                );
                const selected = selectedHodIds.includes(hod.id);
                const isUnavailable = !check.free && check.status === 'UNAVAILABLE';
                return (
                  <div
                    key={hod.id}
                    className={`bg-white border rounded-xl p-5 flex flex-col justify-between gap-4 ${
                      selected ? 'border-[#0F294A] ring-2 ring-[#0F294A]/15' : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar name={hod.name} src={hod.avatar} size="md" />
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-900 truncate">{hod.name}</div>
                          <div className="text-xs text-slate-600 truncate">{hod.designation}</div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {hod.auid ?? hod.id} · {getDepartmentFullName(hod.department)}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded border shrink-0 ${
                          check.free
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : isUnavailable
                              ? 'bg-slate-100 text-slate-700 border-slate-300'
                              : 'bg-rose-50 text-rose-800 border-rose-200'
                        }`}
                      >
                        {check.free ? 'Free' : isUnavailable ? 'Unavailable' : 'Busy'}
                      </span>
                    </div>

                    {!check.free && check.reason && (
                      <p className="text-[11px] text-slate-500">{check.reason}</p>
                    )}

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setInspectMember(hod)}
                        className="flex-1 py-2 px-3 bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 rounded-lg cursor-pointer"
                      >
                        View Timetable
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleId(hod.id, setSelectedHodIds)}
                        className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                          selected
                            ? check.free
                              ? 'bg-[#0F294A] text-white'
                              : 'bg-red-700 text-white'
                            : check.free
                              ? 'bg-blue-50 hover:bg-blue-100 text-[#0F294A]'
                              : isUnavailable
                                ? 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300'
                                : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200'
                        }`}
                      >
                        {selected
                          ? 'Selected'
                          : check.free
                            ? 'Select HOD'
                            : isUnavailable
                              ? 'Select (Unavailable)'
                              : 'Select (Busy)'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* INSPECT FACULTY / HOD TIMETABLE */}
      {(activeTab === 'faculty' || activeTab === 'hod') && liveInspectMember && (
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setInspectMember(null)}
              className="p-2 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h2 className="text-base font-display font-bold text-slate-900">
                {liveInspectMember.name} · {liveInspectMember.designation}
              </h2>
              <p className="text-xs text-slate-500">
                ID: {liveInspectMember.auid ?? liveInspectMember.id} ·{' '}
                {getDepartmentFullName(liveInspectMember.department)} · {liveInspectMember.cabin}
              </p>
            </div>
          </div>
          <TimetableGrid
            ownerId={liveInspectMember.id}
            ownerName={liveInspectMember.name}
            timetable={liveInspectMember.timetable}
            mode="VIEW_ONLY"
          />
        </div>
      )}

      {/* COMBINED MEETINGS TAB */}
      {activeTab === 'combined' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-display font-bold text-slate-900">
                  Organize Combined Multi-Department Meetings
                </h2>
                <p className="text-xs text-slate-500">
                  Select faculty and HODs across departments. Regular meetings require free slots,
                  while Emergency Meetings can override busy schedules.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setEmergencyModalConfig({
                      participantIds: selectedCombinedIds,
                      date: combinedDate,
                      slotId: combinedSlotId,
                      roleFilter: 'ALL',
                      departmentFilter: combinedDeptFilter,
                    })
                  }
                  className="px-4 py-2.5 bg-red-700 hover:bg-red-800 text-white text-xs font-bold rounded-lg inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  <AlertOctagon className="w-4 h-4" />
                  <span>
                    Emergency Meeting
                    {selectedCombinedIds.length > 0 ? ` (${selectedCombinedIds.length})` : ''}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={selectedCombinedIds.length === 0 || hasBusyCombinedSelected}
                  title={
                    hasBusyCombinedSelected
                      ? 'Regular meetings require free participants. Use Emergency Meeting to override busy schedules.'
                      : undefined
                  }
                  onClick={() =>
                    setMeetingModalConfig({
                      participantIds: selectedCombinedIds,
                      date: combinedDate,
                      slotId: combinedSlotId,
                      eligible: facultyAndHods,
                    })
                  }
                  className="px-4 py-2.5 bg-[#0F294A] hover:bg-[#163A66] disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-semibold rounded-lg inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  <CalendarPlus className="w-4 h-4" />
                  <span>Create Combined Meeting ({selectedCombinedIds.length})</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Filter Department
                </label>
                <select
                  value={combinedDeptFilter}
                  onChange={(e) => setCombinedDeptFilter(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">All Faculties (All Departments)</option>
                  {departments.map((d) => (
                    <option key={d.code} value={d.code}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Search Member
                </label>
                <input
                  type="text"
                  value={combinedSearch}
                  onChange={(e) => setCombinedSearch(e.target.value)}
                  placeholder="Name, AUID, or Dept"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Date ({combinedDayDisplay})
                </label>
                <input
                  type="date"
                  min={getTodayDateString()}
                  value={combinedDate}
                  onChange={(e) => setCombinedDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Time Slot (08:45 AM – 04:25 PM IST)
                </label>
                <select
                  value={combinedSlotId}
                  onChange={(e) => setCombinedSlotId(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white"
                >
                  {AVAILABILITY_INSTRUCTIONAL_SLOTS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.shortLabel}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {!combinedDateCheck.valid && (
              <div
                role="alert"
                className="text-xs font-semibold text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2"
              >
                {PAST_DATE_ERROR}
              </div>
            )}
          </div>

          {!combinedDateCheck.valid ? null : combinedDateCheck.isHoliday ? (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-8 text-center space-y-2">
              <div className="text-base font-display font-bold text-amber-950">
                {HOLIDAY_FACULTY_MSG}
              </div>
              <p className="text-xs text-amber-800">
                {combinedDayDisplay}, {combinedDate} is a weekly holiday. Available Faculty &amp;
                HODs: <strong>0</strong> · {HOLIDAY_CLASSES_MSG}.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {combinedCandidates.map((person) => {
                const check = isPersonFreeForSlots(
                  person,
                  combinedDay,
                  combinedDate,
                  [combinedSlotId],
                  appointments,
                  meetings,
                  dateOverrides,
                  now
                );
                const selected = selectedCombinedIds.includes(person.id);
                const isUnavailable = !check.free && check.status === 'UNAVAILABLE';
                return (
                  <div
                    key={person.id}
                    className={`bg-white border rounded-xl p-4 flex flex-col justify-between gap-3 ${
                      selected ? 'border-[#0F294A] ring-2 ring-[#0F294A]/15' : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar name={person.name} src={person.avatar} size="md" />
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-900 truncate">
                            {person.name}
                          </div>
                          <div className="text-xs text-slate-600 truncate">
                            {formatStaffRolesBadge(person)} · {person.auid ?? person.id} ·{' '}
                            {getDepartmentFullName(person.department)}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded border shrink-0 ${
                          check.free
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : isUnavailable
                              ? 'bg-slate-100 text-slate-700 border-slate-300'
                              : 'bg-rose-50 text-rose-800 border-rose-200'
                        }`}
                      >
                        {check.free ? 'Free' : isUnavailable ? 'Unavailable' : 'Busy'}
                      </span>
                    </div>

                    {!check.free && check.reason && (
                      <p className="text-[11px] text-slate-500">{check.reason}</p>
                    )}

                    <button
                      type="button"
                      onClick={() => toggleId(person.id, setSelectedCombinedIds)}
                      className={`w-full py-2 px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                        selected
                          ? check.free
                            ? 'bg-[#0F294A] text-white'
                            : 'bg-red-700 text-white'
                          : check.free
                            ? 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                            : isUnavailable
                              ? 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300'
                              : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200'
                      }`}
                    >
                      {selected
                        ? 'Selected for Meeting'
                        : check.free
                          ? 'Include Participant'
                          : isUnavailable
                            ? 'Include (Unavailable)'
                            : 'Include (Busy)'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SCHEDULED MEETINGS & HISTORY TAB */}
      {activeTab === 'meetings' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-display font-bold text-slate-900">
                Scheduled Institutional Meetings ({activeMeetings.length})
              </h2>
              <p className="text-xs text-slate-500">
                Reschedule or cancel meetings across departments. Every change updates participant
                timetables and sends persistent notifications immediately.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigateTab('combined')}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] hover:bg-[#163A66] rounded-lg inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-center"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              <span>Schedule Combined Meeting</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-white border border-slate-200 rounded-xl w-fit">
            {[
              { id: 'ALL', label: `All (${activeMeetings.length})` },
              {
                id: 'PRINCIPAL',
                label: `Principal (${
                  activeMeetings.filter((m) => !m.isEmergency && m.organizerRole === 'PRINCIPAL').length
                })`,
              },
              {
                id: 'HOD',
                label: `HOD (${
                  activeMeetings.filter((m) => !m.isEmergency && m.organizerRole === 'HOD').length
                })`,
              },
              {
                id: 'EMERGENCY',
                label: `Emergency (${activeMeetings.filter((m) => Boolean(m.isEmergency)).length})`,
              },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() =>
                  setMeetingFilter(f.id as 'ALL' | 'EMERGENCY' | 'PRINCIPAL' | 'HOD')
                }
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                  meetingFilter === f.id
                    ? 'bg-[#0F294A] text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {(() => {
            const visibleMeetings = activeMeetings.filter((m) => {
              if (meetingFilter === 'EMERGENCY') return Boolean(m.isEmergency || m.meetingType === 'EMERGENCY');
              if (meetingFilter === 'PRINCIPAL') return !m.isEmergency && m.organizerRole === 'PRINCIPAL';
              if (meetingFilter === 'HOD') return !m.isEmergency && m.organizerRole === 'HOD';
              return true;
            });
            return visibleMeetings.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
                No scheduled meetings match this filter.
              </div>
            ) : (
              <div className="space-y-3">
                {visibleMeetings.map((m) => {
                  const isInvitedParticipant =
                    m.organizerId !== currentUser.id && m.participantIds.includes(currentUser.id);
                  const myResp = isInvitedParticipant
                    ? m.participantResponses?.[currentUser.id]?.status ?? 'PENDING'
                    : null;
                  const responses = m.participantIds.map(
                    (pid) => m.participantResponses?.[pid]?.status ?? 'PENDING'
                  );
                  const acceptedCount = responses.filter((s) => s === 'ACCEPTED').length;
                  const pendingCount = responses.filter((s) => s === 'PENDING').length;
                  const rejectedCount = responses.filter((s) => s === 'REJECTED').length;

                  return (
                    <div
                      key={m.id}
                      className={`rounded-xl border p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                        m.isEmergency ? 'bg-red-50/90 border-red-300' : 'bg-white border-slate-200'
                      }`}
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          {m.isEmergency && (
                            <span className="px-2 py-0.5 text-[10px] font-bold bg-red-700 text-white rounded">
                              EMERGENCY
                            </span>
                          )}
                          <h3 className="text-base font-display font-bold text-slate-900">
                            {m.title}
                          </h3>
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded border bg-purple-50 text-purple-800 border-purple-200">
                            {m.organizerRole}
                          </span>
                          {isInvitedParticipant && (
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                                myResp === 'ACCEPTED'
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : 'bg-amber-50 text-amber-800 border-amber-200'
                              }`}
                            >
                              {myResp === 'ACCEPTED' ? 'Invitation Accepted' : 'Invitation Pending'}
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-mono text-[#0F294A] tabular-nums">
                          {m.day}, {formatDisplayDate(m.date)} · {m.timeRange} · Venue: {m.venue}
                        </div>
                        <p className="text-xs text-slate-600">
                          Organizer: {m.organizerName} · {m.participantIds.length} participant(s) (
                          Accepted: {acceptedCount} · Pending: {pendingCount} · Rejected:{' '}
                          {rejectedCount}) · Purpose: {m.purpose}
                        </p>
                        {m.emergencyReason && (
                          <p className="text-xs text-red-800 font-medium">
                            Emergency Reason: {m.emergencyReason}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {isInvitedParticipant && (
                          <>
                            {myResp !== 'ACCEPTED' && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const res = await respondToGroupMeeting(m.id, 'ACCEPTED');
                                  setBanner(res.message);
                                }}
                                className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg inline-flex items-center gap-1 cursor-pointer"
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
                                onClick={() => setRejectingMeeting(m)}
                                className="px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>Reject</span>
                              </button>
                            )}
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => setManagingMeeting({ meeting: m, mode: 'RESCHEDULE' })}
                          className="px-3 py-1.5 text-xs font-semibold text-[#0F294A] bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg cursor-pointer"
                        >
                          Reschedule
                        </button>
                        <button
                          type="button"
                          onClick={() => setManagingMeeting({ meeting: m, mode: 'CANCEL' })}
                          className="px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Cancel Meeting</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}

          {cancelledMeetings.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-display font-bold text-slate-700">
                Cancelled Meetings History ({cancelledMeetings.length})
              </h3>
              <div className="space-y-2">
                {cancelledMeetings.map((cm) => (
                  <div
                    key={cm.id}
                    className="p-3 rounded-lg border border-slate-200 bg-slate-50/80 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div>
                      <span className="font-semibold text-slate-800 line-through">{cm.title}</span>
                      <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                        {cm.day}, {formatDisplayDate(cm.date)} · {cm.timeRange} · Organizer:{' '}
                        {cm.organizerName}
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

      {/* NOTIFICATIONS CENTER TAB */}
      {activeTab === 'notifications' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-display font-bold text-slate-900">
                  Notifications Center ({unreadNotifCount} Unread)
                </h2>
                <p className="text-xs text-slate-500">
                  Real-time updates for scheduled, rescheduled, and cancelled meetings.
                </p>
              </div>
              {unreadNotifCount > 0 && (
                <button
                  type="button"
                  onClick={markAllNotificationsRead}
                  className="px-3 py-2 text-xs font-semibold text-white bg-[#0F294A] hover:bg-[#163A66] rounded-lg inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-center"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>Mark All as Read</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-lg w-fit">
              {[
                { id: 'ALL', label: `All (${myNotifications.length})` },
                { id: 'UNREAD', label: `Unread (${unreadNotifCount})` },
                {
                  id: 'EMERGENCY',
                  label: `Emergency (${
                    myNotifications.filter((n) => n.isEmergency || n.category === 'EMERGENCY').length
                  })`,
                },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setNotifFilter(t.id as 'ALL' | 'UNREAD' | 'EMERGENCY')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                    notifFilter === t.id
                      ? 'bg-[#0F294A] text-white'
                      : 'text-slate-600 hover:bg-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {(() => {
              const catMap: Record<NotificationCategory, string> = {
                APPOINTMENT: 'Appointment',
                MEETING: 'Meeting',
                TIMETABLE: 'Schedule Sync',
                ROOM: 'Room / Lab',
                REMINDER: 'Reminder',
                EMERGENCY: 'Emergency',
              };
              const list = myNotifications.filter((n) => {
                if (notifFilter === 'UNREAD') return !n.read;
                if (notifFilter === 'EMERGENCY') return Boolean(n.isEmergency || n.category === 'EMERGENCY');
                return true;
              });
              return list.length === 0 ? (
                <div className="p-8 text-center bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-500">
                  No notifications match this filter.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {list.map((n) => (
                    <div
                      key={n.id}
                      className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-start justify-between gap-3 ${
                        n.isEmergency || n.category === 'EMERGENCY'
                          ? 'bg-red-50/90 border-red-300'
                          : !n.read
                            ? 'bg-blue-50/50 border-blue-200'
                            : 'bg-white border-slate-200'
                      }`}
                    >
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
                            · {catMap[n.category]}
                          </span>
                        </div>
                        <p className="text-xs text-slate-700 leading-relaxed">{n.message}</p>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 font-mono tabular-nums">
                          <span>
                            {new Date(n.createdAt).toLocaleString('en-IN', {
                              timeZone: INSTITUTION_TIMEZONE,
                            })}
                          </span>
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
                  ))}
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {meetingModalConfig && (
        <MeetingCreatorModal
          initialParticipantIds={meetingModalConfig.participantIds}
          initialDate={meetingModalConfig.date}
          initialSlotId={meetingModalConfig.slotId}
          eligibleParticipants={meetingModalConfig.eligible}
          onClose={() => setMeetingModalConfig(null)}
          onSuccess={(msg) => {
            setMeetingModalConfig(null);
            setSelectedFacIds([]);
            setSelectedHodIds([]);
            setSelectedCombinedIds([]);
            setBanner(msg);
          }}
        />
      )}

      {emergencyModalConfig && (
        <EmergencyMeetingModal
          initialParticipantIds={emergencyModalConfig.participantIds}
          initialDate={emergencyModalConfig.date}
          initialSlotId={emergencyModalConfig.slotId}
          initialRoleFilter={emergencyModalConfig.roleFilter}
          initialDepartmentFilter={emergencyModalConfig.departmentFilter}
          onClose={() => setEmergencyModalConfig(null)}
          onSuccess={(msg) => {
            setEmergencyModalConfig(null);
            setSelectedFacIds([]);
            setSelectedHodIds([]);
            setSelectedCombinedIds([]);
            setBanner(msg);
          }}
        />
      )}

      {managingMeeting && (
        <MeetingCancelRescheduleModal
          meeting={managingMeeting.meeting}
          initialMode={managingMeeting.mode}
          onClose={() => setManagingMeeting(null)}
          onSuccess={(msg) => {
            setManagingMeeting(null);
            setBanner(msg);
          }}
        />
      )}

      {rejectingMeeting && (
        <CancellationReasonModal
          title="Reject Meeting Invitation"
          subtitle={`${rejectingMeeting.title} · ${rejectingMeeting.day}, ${rejectingMeeting.date} · ${rejectingMeeting.timeRange}`}
          warningText="Rejecting notifies the meeting organizer with your mandatory reason and releases this window from your active obligations."
          confirmLabel="Confirm Rejection"
          reasonLabel="Rejection Reason"
          placeholder="Explain why you cannot attend this meeting..."
          onClose={() => setRejectingMeeting(null)}
          onConfirm={async (reason) => {
            const res = await respondToGroupMeeting(rejectingMeeting.id, 'REJECTED', reason);
            if (res.ok) {
              setRejectingMeeting(null);
              setBanner(res.message);
            }
            return res;
          }}
        />
      )}
    </DashboardShell>
  );
};
