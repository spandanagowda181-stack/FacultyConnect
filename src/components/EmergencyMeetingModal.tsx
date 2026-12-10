import React, { useEffect, useMemo, useState } from 'react';
import { AlertOctagon, AlertTriangle, Check, Clock, ShieldAlert, Users, X } from 'lucide-react';
import { useApp, EmergencyActionResult } from '../context/AppContext';
import { Avatar } from './Avatar';
import {
  CLASS_END_MINUTES,
  CLASS_START_MINUTES,
  formatMinutes,
  formatStaffRolesBadge,
  getCalendarDayName,
  getCurrentMinutesIst,
  getTodayDateString,
  hasAnyUserRole,
  hasUserRole,
  isPersonFreeForInterval,
  isValidIsoDate,
  isWeekendDate,
  minutesToTimeInputValue,
  parseTimeToMinutes,
  PAST_DATE_ERROR,
  shiftIsoDate,
  TIME_SLOTS,
  validateEmergencyMeetingDateTime,
} from '../utils/scheduleUtils';

interface EmergencyMeetingModalProps {
  initialParticipantIds?: string[];
  initialDate?: string;
  initialSlotId?: string;
  initialEndSlotId?: string;
  initialRoleFilter?: 'ALL' | 'HOD' | 'FACULTY';
  initialDepartmentFilter?: string;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export const EmergencyMeetingModal: React.FC<EmergencyMeetingModalProps> = ({
  initialParticipantIds,
  initialDate,
  initialSlotId,
  initialEndSlotId,
  initialRoleFilter,
  initialDepartmentFilter,
  onClose,
  onSuccess,
}) => {
  const {
    currentUser,
    departments,
    facultyList,
    facultyAndHods,
    appointments,
    meetings,
    dateOverrides,
    scheduleEmergencyMeeting,
  } = useApp();

  const isPrincipal = currentUser?.role === 'PRINCIPAL';

  const [now, setNow] = useState<Date>(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 10_000);
    return () => window.clearInterval(timer);
  }, []);

  const todayStr = getTodayDateString(now);
  const nowMins = getCurrentMinutesIst(now);

  const initialDatesResolved = useMemo(() => {
    let chosenDate =
      initialDate && isValidIsoDate(initialDate) && initialDate >= todayStr
        ? initialDate
        : todayStr;

    const advanceToWeekday = (iso: string): string => {
      let cur = iso;
      for (let i = 0; i < 7; i += 1) {
        if (!isWeekendDate(cur)) return cur;
        cur = shiftIsoDate(cur, 1);
      }
      return cur;
    };

    if (isWeekendDate(chosenDate) || (chosenDate === todayStr && nowMins >= CLASS_END_MINUTES - 5)) {
      const base =
        chosenDate === todayStr && nowMins >= CLASS_END_MINUTES - 5
          ? shiftIsoDate(chosenDate, 1)
          : chosenDate;
      chosenDate = advanceToWeekday(base);
    }

    const startSlot = TIME_SLOTS.find((s) => s.id === initialSlotId);
    const endSlot = TIME_SLOTS.find((s) => s.id === (initialEndSlotId ?? initialSlotId));
    let startMin =
      startSlot?.startMinutes ??
      (chosenDate === todayStr ? Math.max(CLASS_START_MINUTES, nowMins) : CLASS_START_MINUTES);
    let endMin = endSlot?.endMinutes ?? Math.min(CLASS_END_MINUTES, startMin + 30);

    if (chosenDate === todayStr && startMin < nowMins) {
      startMin = Math.max(CLASS_START_MINUTES, nowMins);
      endMin = Math.min(CLASS_END_MINUTES, startMin + 30);
    }
    startMin = Math.max(CLASS_START_MINUTES, Math.min(CLASS_END_MINUTES - 5, startMin));
    endMin = Math.min(CLASS_END_MINUTES, Math.max(startMin + 15, endMin));
    return {
      date: chosenDate,
      startTime: minutesToTimeInputValue(startMin),
      endTime: minutesToTimeInputValue(endMin),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [title, setTitle] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'HOD' | 'FACULTY'>(
    initialRoleFilter ?? 'ALL'
  );
  const [departmentFilter, setDepartmentFilter] = useState<string>(
    initialDepartmentFilter ??
      (currentUser && 'department' in currentUser ? currentUser.department : 'ALL')
  );
  const currentAuid =
    currentUser && 'auid' in currentUser ? currentUser.auid ?? null : null;
  const selfIdsSet = useMemo(() => {
    const ids = new Set<string>();
    if (currentUser?.id) ids.add(currentUser.id);
    if (currentAuid) {
      for (const person of facultyAndHods) {
        if (person.auid && person.auid === currentAuid) {
          ids.add(person.id);
        }
      }
    }
    return ids;
  }, [currentUser?.id, currentAuid, facultyAndHods]);

  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    Array.from(new Set(initialParticipantIds ?? [])).filter(
      (id) => id !== currentUser?.id && !selfIdsSet.has(id)
    )
  );
  const [date, setDate] = useState<string>(initialDatesResolved.date);
  const [startTime, setStartTime] = useState<string>(initialDatesResolved.startTime);
  const [endTime, setEndTime] = useState<string>(initialDatesResolved.endTime);
  const [emergencyReason, setEmergencyReason] = useState('');
  const [description, setDescription] = useState('');
  const [venue, setVenue] = useState(
    isPrincipal ? 'Principal Board Room' : 'HOD Conference Suite'
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [pendingWarning, setPendingWarning] = useState<EmergencyActionResult | null>(null);

  const isTodaySelected = date === todayStr;
  const minStartTime = isTodaySelected
    ? minutesToTimeInputValue(Math.max(CLASS_START_MINUTES, nowMins))
    : minutesToTimeInputValue(CLASS_START_MINUTES);
  const maxStartTime = minutesToTimeInputValue(CLASS_END_MINUTES - 1);
  const maxEndTime = minutesToTimeInputValue(CLASS_END_MINUTES);
  const parsedStartMins = parseTimeToMinutes(startTime);
  const parsedEndMins = parseTimeToMinutes(endTime);
  const validRange =
    parsedStartMins !== null && parsedEndMins !== null && parsedEndMins > parsedStartMins;

  const dateTimeValidation = useMemo(() => {
    if (parsedStartMins === null || parsedEndMins === null) {
      return {
        allowed: false,
        message: 'Please select a valid start and end time.',
        reason: 'INVALID_TIME' as const,
      };
    }
    return validateEmergencyMeetingDateTime(date, parsedStartMins, parsedEndMins, now);
  }, [date, parsedStartMins, parsedEndMins, now]);

  const isPastDateSelected = !isValidIsoDate(date) || date < todayStr;
  const displayDayName = isValidIsoDate(date) ? getCalendarDayName(date) : 'Invalid Date';

  const startsWithinTenMins =
    isTodaySelected &&
    parsedStartMins !== null &&
    parsedStartMins >= nowMins &&
    parsedStartMins - nowMins < 10;

  const candidateParticipants = useMemo(() => {
    const basePool = isPrincipal ? facultyAndHods : facultyList;
    return basePool.filter((person) => {
      if (selfIdsSet.has(person.id)) return false;
      const matchesDept =
        departmentFilter === 'ALL' || person.department === departmentFilter;
      const matchesRole =
        !isPrincipal || roleFilter === 'ALL' || hasUserRole(person, roleFilter);
      return matchesDept && matchesRole;
    });
  }, [isPrincipal, selfIdsSet, facultyAndHods, facultyList, departmentFilter, roleFilter]);

  const cleanSelectedIds = useMemo(
    () => selectedIds.filter((id) => !selfIdsSet.has(id)),
    [selectedIds, selfIdsSet]
  );

  if (!currentUser || !hasAnyUserRole(currentUser, ['HOD', 'PRINCIPAL'])) {
    return null;
  }

  const toggleParticipant = (id: string) => {
    if (selfIdsSet.has(id)) return;
    setSelectedIds((prev) => {
      const sanitized = prev.filter((x) => !selfIdsSet.has(x));
      return sanitized.includes(id) ? sanitized.filter((x) => x !== id) : [...sanitized, id];
    });
    setPendingWarning(null);
    setErrorMsg(null);
  };

  const selectAllVisible = () => {
    const visibleIds = candidateParticipants
      .map((f) => f.id)
      .filter((id) => !selfIdsSet.has(id));
    const allSelected =
      visibleIds.length > 0 && visibleIds.every((id) => cleanSelectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) =>
        prev.filter((id) => !selfIdsSet.has(id) && !visibleIds.includes(id))
      );
    } else {
      setSelectedIds((prev) =>
        Array.from(new Set([...prev.filter((id) => !selfIdsSet.has(id)), ...visibleIds]))
      );
    }
    setPendingWarning(null);
    setErrorMsg(null);
  };

  const handleDateChange = (nextDate: string) => {
    setDate(nextDate);
    setPendingWarning(null);
    setErrorMsg(null);
  };

  const handleStartTimeChange = (nextStart: string) => {
    setStartTime(nextStart);
    const sMin = parseTimeToMinutes(nextStart);
    const eMin = parseTimeToMinutes(endTime);
    if (sMin !== null && (eMin === null || eMin <= sMin)) {
      const nextEnd =
        sMin < CLASS_END_MINUTES
          ? Math.min(CLASS_END_MINUTES, sMin + 30)
          : Math.min(23 * 60 + 59, sMin + 30);
      setEndTime(minutesToTimeInputValue(nextEnd));
    }
    setPendingWarning(null);
    setErrorMsg(null);
  };

  const handleSubmit = async (confirmOverride: boolean) => {
    setErrorMsg(null);
    const liveNow = new Date();
    const sMin = parseTimeToMinutes(startTime);
    const eMin = parseTimeToMinutes(endTime);
    if (sMin === null || eMin === null) {
      setErrorMsg('Please select a valid start and end time.');
      return;
    }
    const liveCheck = validateEmergencyMeetingDateTime(date, sMin, eMin, liveNow);
    if (!liveCheck.allowed) {
      setNow(liveNow);
      setErrorMsg(liveCheck.message);
      return;
    }

    setSubmitting(true);
    const res = await scheduleEmergencyMeeting({
      title,
      department: departmentFilter,
      participantIds: cleanSelectedIds,
      date,
      startMinutes: sMin,
      endMinutes: eMin,
      emergencyReason: emergencyReason.trim() || description.trim(),
      description: description.trim() || emergencyReason.trim(),
      venue,
      confirmOverride,
    });
    setSubmitting(false);

    if (res.ok) {
      onSuccess(res.message);
      return;
    }

    if (res.needsConfirmation) {
      setPendingWarning(res);
      return;
    }

    setErrorMsg(res.message);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="emergency-meeting-title"
    >
      <div className="bg-white border-2 border-red-700 rounded-xl max-w-2xl w-full p-6 space-y-5 shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-red-100">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-red-700 text-white flex items-center justify-center shrink-0">
              <AlertOctagon className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3
                  id="emergency-meeting-title"
                  className="text-lg font-display font-bold text-slate-900"
                >
                  Schedule Emergency Meeting
                </h3>
                <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-red-700 text-white rounded">
                  {isPrincipal ? 'Principal Priority Access' : 'HOD Priority Access'}
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                {isPrincipal
                  ? 'Overrides conflicting HOD or faculty classes, meetings, and student appointments—even when participants are busy—and dispatches immediate emergency alerts.'
                  : 'Overrides conflicting faculty classes or student appointments if confirmed, and dispatches immediate emergency alerts.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSubmit(false);
          }}
          noValidate
          className="space-y-4"
        >
          <div className={`grid grid-cols-1 ${isPrincipal ? 'sm:grid-cols-3' : 'sm:grid-cols-2'} gap-3.5`}>
            <div className={isPrincipal ? 'sm:col-span-1' : ''}>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Meeting Title <span className="text-red-700">*</span>
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setPendingWarning(null);
                  setErrorMsg(null);
                }}
                placeholder="e.g. Urgent Accreditation Audit Briefing"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-700"
              />
            </div>

            {isPrincipal && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Participant Role
                </label>
                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value as 'ALL' | 'HOD' | 'FACULTY')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">All (HODs & Faculty)</option>
                  <option value="HOD">HODs Only</option>
                  <option value="FACULTY">Faculty Only</option>
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Select Department
              </label>
              <select
                value={departmentFilter}
                onChange={(e) => setDepartmentFilter(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="ALL">All Departments</option>
                {departments.map((d) => (
                  <option key={d.code} value={d.code}>
                    {d.code} · {d.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Meeting Date ({displayDayName} · Mon–Fri)
              </label>
              <input
                type="date"
                min={todayStr}
                value={date}
                onChange={(e) => handleDateChange(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Start Time{' '}
                {isTodaySelected
                  ? `(Min: ${formatMinutes(Math.max(CLASS_START_MINUTES, nowMins))})`
                  : '(08:45 AM – 04:25 PM)'}
              </label>
              <input
                type="time"
                min={minStartTime}
                max={maxStartTime}
                value={startTime}
                onChange={(e) => handleStartTimeChange(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                End Time (Max: 04:25 PM IST)
              </label>
              <input
                type="time"
                min={startTime}
                max={maxEndTime}
                value={endTime}
                onChange={(e) => {
                  setEndTime(e.target.value);
                  setPendingWarning(null);
                  setErrorMsg(null);
                }}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white tabular-nums"
              />
            </div>
          </div>

          {!dateTimeValidation.allowed && (
            <div
              role="alert"
              className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs font-semibold text-rose-800"
            >
              {isPastDateSelected ? PAST_DATE_ERROR : dateTimeValidation.message}
            </div>
          )}

          {dateTimeValidation.allowed && startsWithinTenMins && (
            <div
              role="status"
              className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs font-medium text-red-900 flex items-center gap-2"
            >
              <Clock className="w-4 h-4 text-red-700 shrink-0" />
              <span>
                This meeting starts within 10 minutes — emergency invitation and reminder alerts will
                be dispatched immediately upon scheduling.
              </span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Meeting Description / Emergency Reason <span className="text-red-700">* (Mandatory)</span>
            </label>
            <textarea
              rows={2}
              value={emergencyReason}
              onChange={(e) => {
                setEmergencyReason(e.target.value);
                setPendingWarning(null);
                setErrorMsg(null);
              }}
              placeholder="Explain why an urgent meeting is required and key agenda items..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-700"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Location / Venue <span className="text-red-700">*</span>
              </label>
              <input
                type="text"
                value={venue}
                onChange={(e) => {
                  setVenue(e.target.value);
                  setErrorMsg(null);
                }}
                placeholder={isPrincipal ? 'e.g. Principal Board Room' : 'e.g. HOD Conference Suite'}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Additional Notes (Optional)
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Additional instructions or documents to bring..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {/* Multi-select HODs & Faculty Members (Free & Busy allowed) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" />
                <span>
                  {isPrincipal
                    ? `Select HODs & Faculty Members (${cleanSelectedIds.length} selected — busy included)`
                    : `Select Faculty Members (${cleanSelectedIds.length} selected)`}
                </span>
              </label>
              <button
                type="button"
                onClick={selectAllVisible}
                className="text-xs font-semibold text-[#0F294A] hover:underline cursor-pointer"
              >
                Toggle All Visible ({candidateParticipants.length})
              </button>
            </div>
            <div className="max-h-48 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2 p-2.5 bg-slate-50 border border-slate-200 rounded-xl">
              {candidateParticipants.map((person) => {
                const checked = cleanSelectedIds.includes(person.id);
                const freeRes =
                  validRange && !isPastDateSelected
                    ? isPersonFreeForInterval(
                        person,
                        date,
                        parsedStartMins!,
                        parsedEndMins!,
                        appointments,
                        meetings,
                        dateOverrides
                      )
                    : { free: false as const, status: 'BUSY' as const };
                const badgeText = freeRes.free
                  ? 'FREE'
                  : freeRes.status === 'HOLIDAY'
                    ? 'HOLIDAY'
                    : 'BUSY';
                return (
                  <button
                    key={person.id}
                    type="button"
                    onClick={() => toggleParticipant(person.id)}
                    className={`p-2.5 rounded-lg border text-left text-xs transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                      checked
                        ? 'bg-red-50 border-red-600 text-slate-900'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                          checked
                            ? 'bg-red-700 border-red-700 text-white'
                            : 'bg-white border-slate-300'
                        }`}
                      >
                        {checked && <Check className="w-3 h-3" />}
                      </span>
                      <Avatar name={person.name} src={person.avatar} size="sm" />
                      <div className="min-w-0">
                        <div className="font-semibold truncate">{person.name}</div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {formatStaffRolesBadge(person)} · {person.department} · {person.auid ?? person.id}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                        freeRes.free
                          ? 'bg-emerald-50 text-emerald-700'
                          : freeRes.status === 'HOLIDAY'
                            ? 'bg-slate-100 text-slate-700'
                            : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {badgeText}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Conflict Warning & Explicit Override Confirmation */}
          {pendingWarning && (
            <div
              role="alert"
              className="p-4 bg-red-50 border-2 border-red-400 rounded-xl space-y-3"
            >
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="text-xs font-bold text-red-900">
                    {pendingWarning.message}
                  </div>
                  {pendingWarning.hasEmergencyOverlap && (
                    <div className="text-xs font-semibold text-red-800 bg-red-100 border border-red-300 rounded px-2.5 py-1">
                      Double-Emergency Notice: Another EMERGENCY meeting already exists during
                      this time window. Proceeding will override it.
                    </div>
                  )}
                </div>
              </div>

              {pendingWarning.conflicts && pendingWarning.conflicts.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-red-900">
                    Conflicting Timetable Activities ({pendingWarning.conflicts.length})
                  </div>
                  <ul className="text-xs text-red-900 space-y-1 pl-4 list-disc">
                    {pendingWarning.conflicts.map((c, idx) => (
                      <li key={idx}>
                        <span className="font-semibold">{c.personName}</span> at{' '}
                        <span className="font-mono">{c.slotLabel}</span>: {c.activityTitle}
                        {c.isEmergencyOverlap ? ' (Existing EMERGENCY Meeting)' : ''}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {pendingWarning.affectedAppointments &&
                pendingWarning.affectedAppointments.length > 0 && (
                  <div className="space-y-1 pt-1 border-t border-red-200">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-red-900">
                      Affected Student Appointments (
                      {pendingWarning.affectedAppointments.length})
                    </div>
                    <ul className="text-xs text-red-900 space-y-1 pl-4 list-disc">
                      {pendingWarning.affectedAppointments.map((a) => (
                        <li key={a.id}>
                          <span className="font-semibold">{a.studentName}</span> (AUID:{' '}
                          <span className="font-mono">{a.studentAuid}</span>) with{' '}
                          {a.facultyName} at <span className="font-mono">{a.timeRange}</span> —
                          will be marked{' '}
                          <span className="font-semibold">Rescheduled – Emergency Meeting</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-red-200">
                <button
                  type="button"
                  onClick={() => setPendingWarning(null)}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  {isPrincipal ? 'Modify Time / Participants' : 'Modify Time / Faculty'}
                </button>
                <button
                  type="button"
                  disabled={submitting || !dateTimeValidation.allowed}
                  onClick={() => void handleSubmit(true)}
                  className="px-4 py-2 text-xs font-bold text-white bg-red-700 hover:bg-red-800 disabled:opacity-45 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>{submitting ? 'Scheduling...' : 'Proceed & Override Schedule'}</span>
                </button>
              </div>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2"
            >
              {errorMsg}
            </div>
          )}

          {!pendingWarning && (
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !dateTimeValidation.allowed}
                className="px-4 py-2 text-xs font-bold text-white bg-red-700 hover:bg-red-800 disabled:opacity-45 disabled:cursor-not-allowed rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <AlertOctagon className="w-3.5 h-3.5" />
                <span>{submitting ? 'Scheduling...' : 'Schedule Emergency Meeting'}</span>
              </button>
            </div>
          )}
        </form>
      </div>
    </div>
  );
};
