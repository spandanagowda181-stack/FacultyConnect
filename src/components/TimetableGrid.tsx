import React, { useState } from 'react';
import {
  ArrowLeftRight,
  CalendarClock,
  Check,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Lock,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  DayOfWeek,
  SlotActivityType,
  StudentAppointment,
  TimetableCell,
  WeeklyTimetable,
} from '../types';
import { AppointmentRescheduleModal } from './AppointmentRescheduleModal';
import {
  ACTIVITY_META,
  CLASS_INSTRUCTIONAL_SLOTS,
  CLASS_TIME_SLOTS,
  DAYS_OF_WEEK,
  formatDayWithMonth,
  formatStaffRolesBadge,
  getCalendarDayName,
  getDayOfWeekFromDate,
  getEffectiveTimetableCell,
  getNextDateForDay,
  getTodayDateString,
  getWeekDates,
  getWeekStartMonday,
  hasUserRole,
  HOLIDAY_CLASSES_MSG,
  parseTimeRangeToMinutes,
  PAST_DATE_ERROR,
  shiftIsoDate,
  TIME_SLOTS,
  validateFutureOrTodayDate,
} from '../utils/scheduleUtils';

interface TimetableGridProps {
  ownerId: string;
  ownerName: string;
  timetable: WeeklyTimetable;
  mode: 'VIEW_ONLY' | 'STUDENT_BOOKING' | 'OWNER_EDIT';
  onlyDay?: DayOfWeek;
  hidePastDays?: boolean;
  isTodayHoliday?: boolean;
  onViewFullTimetable?: () => void;
  onSelectFreeSlotForBooking?: (day: DayOfWeek, slotId: string, date?: string) => void;
}

type EditActionType = 'UPDATE' | 'SWAP' | 'RESCHEDULE' | 'CANCEL_CLASS';

const LEGEND_TYPES: SlotActivityType[] = [
  'CLASS',
  'FREE',
  'STUDENT_MEETING',
  'HOD_MEETING',
  'FACULTY_MEETING',
  'PRINCIPAL_MEETING',
  'EMERGENCY_MEETING',
  'LUNCH_BREAK',
  'TEA_BREAK',
  'OTHER_WORK',
  'CANCELLED',
];

export const TimetableGrid: React.FC<TimetableGridProps> = ({
  ownerId,
  ownerName,
  timetable,
  mode,
  onlyDay,
  hidePastDays = false,
  isTodayHoliday = false,
  onViewFullTimetable,
  onSelectFreeSlotForBooking,
}) => {
  const {
    currentUser,
    appointments,
    meetings,
    dateOverrides,
    facultyAndHods,
    principal,
    rooms,
    updateTimetableSlot,
    swapTimetableSlots,
    rescheduleClassSlot,
    rescheduleAppointment,
  } = useApp();

  const todayStr = getTodayDateString();
  const currentWeekMonday = getWeekStartMonday(todayStr);
  const defaultWeekMonday =
    hidePastDays && shiftIsoDate(currentWeekMonday, 4) < todayStr
      ? shiftIsoDate(currentWeekMonday, 7)
      : currentWeekMonday;

  const [editingEnabled, setEditingEnabled] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [weekStartMonday, setWeekStartMonday] = useState<string>(() => defaultWeekMonday);
  const [rescheduleTargetAppt, setRescheduleTargetAppt] = useState<StudentAppointment | null>(null);
  const [savingSlotEdit, setSavingSlotEdit] = useState(false);

  // Editor modal state
  const [selectedSlot, setSelectedSlot] = useState<{
    day: DayOfWeek;
    slotId: string;
    date: string;
    cell: TimetableCell;
  } | null>(null);
  const [editMode, setEditMode] = useState<EditActionType>('UPDATE');
  const [activityType, setActivityType] = useState<SlotActivityType>('FREE');
  const [titleInput, setTitleInput] = useState('');
  const [subtitleInput, setSubtitleInput] = useState('');
  const [descriptionInput, setDescriptionInput] = useState('');
  const [roomInput, setRoomInput] = useState('');
  const [editDay, setEditDay] = useState<DayOfWeek>('Monday');
  const [editDate, setEditDate] = useState<string>(getNextDateForDay('Monday'));
  const [applyToRecurringTemplate, setApplyToRecurringTemplate] = useState<boolean>(false);
  const [startSlotId, setStartSlotId] = useState<string>('S1');
  const [endSlotId, setEndSlotId] = useState<string>('S1');
  const [selectedParticipantIds, setSelectedParticipantIds] = useState<string[]>([]);

  const [targetDay, setTargetDay] = useState<DayOfWeek>('Monday');
  const [targetSlotId, setTargetSlotId] = useState<string>('S1');
  const [confirmStep, setConfirmStep] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const isHodOwner = hasUserRole(currentUser, 'HOD') && currentUser?.id === ownerId;
  const isPrincipalOwner = hasUserRole(currentUser, 'PRINCIPAL') && currentUser?.id === ownerId;
  const ownerObj =
    ownerId === principal.id ? principal : facultyAndHods.find((f) => f.id === ownerId);

  const effectiveWeekStartMonday =
    weekStartMonday < defaultWeekMonday ? defaultWeekMonday : weekStartMonday;

  const rawWeekCols = onlyDay
    ? getWeekDates(currentWeekMonday).filter((c) => c.day === onlyDay)
    : getWeekDates(effectiveWeekStartMonday);
  const weekCols = hidePastDays
    ? rawWeekCols.filter((c) => c.date >= todayStr)
    : rawWeekCols;
  const isCurrentWeek = effectiveWeekStartMonday === defaultWeekMonday;
  const canGoPrevWeek = effectiveWeekStartMonday > defaultWeekMonday;

  const openEditor = (day: DayOfWeek, slotId: string, cell: TimetableCell, slotDate: string) => {
    setSelectedSlot({ day, slotId, date: slotDate, cell });
    const hasAcceptedAppt =
      cell.type === 'STUDENT_MEETING' &&
      Boolean(
        cell.appointmentId ||
          appointments.some(
            (a) =>
              a.facultyId === ownerId &&
              a.date === slotDate &&
              a.status === 'ACCEPTED' &&
              (a.slotIds?.includes(slotId) || a.slotId === slotId)
          )
      );
    setEditMode(hasAcceptedAppt ? 'RESCHEDULE' : 'UPDATE');
    const safeType =
      (isHodOwner && cell.type === 'HOD_MEETING') ||
      (isPrincipalOwner && cell.type === 'PRINCIPAL_MEETING')
        ? 'FREE'
        : cell.type;
    setActivityType(safeType);
    setTitleInput(cell.title);
    setSubtitleInput(cell.subtitle ?? '');
    setDescriptionInput(cell.description ?? '');
    setRoomInput(cell.room ?? '');
    setEditDay(day);
    setEditDate(slotDate);
    setApplyToRecurringTemplate(false);
    setStartSlotId(slotId);
    setEndSlotId(slotId);
    setSelectedParticipantIds([]);
    setTargetDay(day);
    setTargetSlotId(slotId === 'S1' ? 'S2' : 'S1');
    setConfirmStep(false);
    setModalError(null);
  };

  const handleCellClick = (day: DayOfWeek, slotId: string, cell: TimetableCell, slotDate: string) => {
    setFeedback(null);

    if (mode === 'STUDENT_BOOKING') {
      if (slotDate < todayStr) {
        setFeedback({
          ok: false,
          text: `${day} – ${formatDayWithMonth(slotDate)} is in the past. Please select Today or an upcoming weekday Free slot to request an appointment.`,
        });
        return;
      }
      if (cell.type === 'FREE' || cell.type === 'CANCELLED') {
        onSelectFreeSlotForBooking?.(day, slotId, slotDate);
      } else {
        setFeedback({
          ok: false,
          text: `${day} – ${formatDayWithMonth(slotDate)} (${TIME_SLOTS.find((s) => s.id === slotId)?.shortLabel}) is marked as ${ACTIVITY_META[cell.type].label}. Only Free slots can be booked.`,
        });
      }
      return;
    }

    if (mode === 'OWNER_EDIT') {
      if (!editingEnabled) {
        setFeedback({
          ok: false,
          text: 'Enable Editing first using the toggle above the timetable to modify slots.',
        });
        return;
      }
      if (cell.type === 'LUNCH_BREAK' || cell.type === 'TEA_BREAK') {
        setFeedback({
          ok: false,
          text: `${ACTIVITY_META[cell.type].label} periods are fixed institutional breaks.`,
        });
        return;
      }
      openEditor(day, slotId, cell, slotDate);
    }
  };

  const toggleParticipant = (id: string) => {
    setSelectedParticipantIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
    setConfirmStep(false);
    setModalError(null);
  };

  const linkedAppointment = selectedSlot
    ? appointments.find((a) => {
        if (selectedSlot.cell.appointmentId && a.id === selectedSlot.cell.appointmentId) {
          return a.status === 'ACCEPTED';
        }
        if (a.facultyId !== ownerId || a.date !== selectedSlot.date || a.status !== 'ACCEPTED') {
          return false;
        }
        const slotObj = TIME_SLOTS.find((s) => s.id === selectedSlot.slotId);
        const parsed = parseTimeRangeToMinutes(a.timeRange);
        const sMin = a.startMinutes ?? parsed?.startMinutes;
        const eMin = a.endMinutes ?? parsed?.endMinutes;
        if (slotObj && sMin !== undefined && eMin !== undefined) {
          return sMin < slotObj.endMinutes && slotObj.startMinutes < eMin;
        }
        return Boolean(a.slotIds?.includes(selectedSlot.slotId) || a.slotId === selectedSlot.slotId);
      })
    : undefined;

  const matchingTargetWeekCol = weekCols.find((c) => c.day === targetDay);
  const targetRescheduleDate = selectedSlot
    ? targetDay === selectedSlot.day
      ? selectedSlot.date
      : matchingTargetWeekCol && matchingTargetWeekCol.date >= todayStr
        ? matchingTargetWeekCol.date
        : getNextDateForDay(targetDay)
    : getNextDateForDay(targetDay);

  const handleConfirmSave = async () => {
    if (!selectedSlot) return;
    setModalError(null);

    if (linkedAppointment) {
      if (editMode !== 'RESCHEDULE') {
        setModalError(
          `This slot holds an accepted student meeting with ${linkedAppointment.studentName}. Use the "Reschedule" tab (or Flexible Reschedule) to move it, or cancel the appointment from Upcoming Meetings.`
        );
        setConfirmStep(false);
        return;
      }

      const destSlot = TIME_SLOTS.find((s) => s.id === targetSlotId);
      if (!destSlot || destSlot.isBreak) {
        setModalError('Please select a valid instructional destination time slot.');
        setConfirmStep(false);
        return;
      }

      setSavingSlotEdit(true);
      const res = await rescheduleAppointment(linkedAppointment.id, {
        date: targetRescheduleDate,
        slotId: destSlot.id,
        startMinutes: destSlot.startMinutes,
        endMinutes: destSlot.endMinutes,
        durationMinutes: destSlot.endMinutes - destSlot.startMinutes,
        timeRange: destSlot.label,
        reason: descriptionInput.trim() || undefined,
      });
      setSavingSlotEdit(false);

      if (!res.ok) {
        setModalError(res.message);
        setConfirmStep(false);
        return;
      }

      setFeedback({ ok: true, text: res.message });
      setSelectedSlot(null);
      setConfirmStep(false);
      return;
    }

    let res = { ok: false, message: '' };

    if (editMode === 'CANCEL_CLASS') {
      res = updateTimetableSlot(
        ownerId,
        selectedSlot.day,
        selectedSlot.slotId,
        {
          type: 'CANCELLED',
          title: `Cancelled: ${selectedSlot.cell.title}`,
          subtitle: 'Class Cancelled',
          description: descriptionInput.trim() || 'Cancelled via timetable editor',
          room: selectedSlot.cell.room,
        },
        'Class Cancelled',
        {
          date: selectedSlot.date,
          applyToRecurringTemplate,
        }
      );
    } else if (editMode === 'SWAP') {
      res = swapTimetableSlots(
        ownerId,
        selectedSlot.day,
        selectedSlot.slotId,
        targetDay,
        targetSlotId
      );
    } else if (editMode === 'RESCHEDULE') {
      res = rescheduleClassSlot(
        ownerId,
        selectedSlot.day,
        selectedSlot.slotId,
        targetDay,
        targetSlotId
      );
    } else {
      const cleanTitle =
        titleInput.trim() ||
        (activityType === 'FREE' ? 'Free Period' : ACTIVITY_META[activityType].label);
      const isMeeting =
        activityType === 'FACULTY_MEETING' ||
        activityType === 'HOD_MEETING' ||
        activityType === 'PRINCIPAL_MEETING' ||
        activityType === 'STUDENT_MEETING' ||
        activityType === 'MEETING';

      res = updateTimetableSlot(
        ownerId,
        selectedSlot.day,
        startSlotId,
        {
          type: activityType,
          title: cleanTitle,
          subtitle: subtitleInput.trim() || undefined,
          description: descriptionInput.trim() || undefined,
          room: roomInput.trim() || undefined,
        },
        `Updated to ${ACTIVITY_META[activityType].label}`,
        {
          targetDay: editDay,
          targetSlotId: startSlotId,
          endSlotId,
          date: editDate,
          applyToRecurringTemplate,
          participantIds: isMeeting ? selectedParticipantIds : [],
          venue: roomInput.trim() || undefined,
        }
      );
    }

    if (!res.ok) {
      setModalError(res.message);
      setConfirmStep(false);
      return;
    }

    setFeedback({ ok: res.ok, text: res.message });
    setSelectedSlot(null);
    setConfirmStep(false);
  };

  const isMeetingSelection =
    activityType === 'FACULTY_MEETING' ||
    activityType === 'HOD_MEETING' ||
    activityType === 'PRINCIPAL_MEETING' ||
    activityType === 'STUDENT_MEETING' ||
    activityType === 'MEETING';

  const potentialParticipants = (
    isHodOwner && activityType !== 'PRINCIPAL_MEETING'
      ? facultyAndHods
      : [principal, ...facultyAndHods]
  ).filter((p) => p.id !== ownerId);

  const editDateCheck = validateFutureOrTodayDate(editDate);
  const availableEditorSlots = CLASS_INSTRUCTIONAL_SLOTS;

  return (
    <div className="space-y-4">
      {/* Header Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-display font-bold text-slate-900">
            {isTodayHoliday
              ? `Today’s Timetable (${getCalendarDayName(getTodayDateString())}) · ${ownerName}`
              : onlyDay
                ? `Today’s Timetable (${onlyDay}) · ${ownerName}`
                : `Weekly Timetable · ${ownerName}`}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {isTodayHoliday
              ? `${HOLIDAY_CLASSES_MSG} · Regular classes run Monday to Friday (08:45 AM – 04:25 PM IST).`
              : mode === 'STUDENT_BOOKING'
                ? 'Click any green Free slot to request an appointment with flexible duration. (Mon–Fri · 08:45 AM – 04:25 PM IST)'
                : mode === 'OWNER_EDIT'
                  ? editingEnabled
                    ? 'Editing enabled — click any non-break slot (08:45 AM – 04:25 PM IST) to update date-specific or recurring schedule.'
                    : onlyDay
                      ? `Showing ${onlyDay}’s academic schedule (08:45 AM – 04:25 PM IST). Click Enable Editing to update slots.`
                      : 'Monday to Friday (08:45 AM – 04:25 PM IST) · Sat & Sun: Holiday. Navigate week by week below.'
                  : onlyDay
                    ? `Academic periods for ${onlyDay} (08:45 AM – 04:25 PM IST).`
                    : 'Chronological week-by-week schedule (Mon–Fri · 08:45 AM – 04:25 PM IST) · Sat & Sun: Holiday.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onViewFullTimetable && (
            <button
              type="button"
              onClick={onViewFullTimetable}
              className="inline-flex items-center px-3 py-2 rounded-lg text-xs font-semibold text-[#0F294A] bg-blue-50 hover:bg-blue-100 border border-blue-200 whitespace-nowrap cursor-pointer"
            >
              View Full Weekly Timetable →
            </button>
          )}
          {!onlyDay && (
            <div className="inline-flex items-center gap-1 bg-slate-100 border border-slate-200 rounded-lg p-1">
              {canGoPrevWeek && (
                <button
                  type="button"
                  onClick={() => {
                    setWeekStartMonday((prev) => {
                      const next = shiftIsoDate(prev, -7);
                      return next < defaultWeekMonday ? defaultWeekMonday : next;
                    });
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold text-slate-700 hover:bg-white cursor-pointer"
                  title="Previous Week"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Previous Week</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setWeekStartMonday(defaultWeekMonday)}
                className={`px-2.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                  isCurrentWeek
                    ? 'bg-[#0F294A] text-white'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                Today
              </button>
              <button
                type="button"
                onClick={() =>
                  setWeekStartMonday((prev) =>
                    shiftIsoDate(prev < defaultWeekMonday ? defaultWeekMonday : prev, 7)
                  )
                }
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold text-slate-700 hover:bg-white cursor-pointer"
                title="Next Week"
              >
                <span>Next Week</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          {mode === 'OWNER_EDIT' && (
            <button
              type="button"
              onClick={() => {
                setEditingEnabled((prev) => !prev);
                setFeedback(null);
              }}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                editingEnabled
                  ? 'bg-teal-600 text-white border-teal-600 hover:bg-teal-700'
                  : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {editingEnabled ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Editing Enabled</span>
                </>
              ) : (
                <>
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Enable Editing</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {!onlyDay && weekCols.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs">
          <span className="font-semibold text-slate-800">
            {weekCols.length === 1
              ? `Schedule: ${weekCols[0].displayLabel}`
              : `Week: ${weekCols[0].displayLabel} to ${weekCols[weekCols.length - 1].displayLabel}`}
          </span>
          <span className="font-mono text-[11px] text-slate-500 tabular-nums">
            {weekCols.length === 1
              ? weekCols[0].date
              : `${weekCols[0].date} — ${weekCols[weekCols.length - 1].date}`}
          </span>
        </div>
      )}

      {/* Color Legend */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {LEGEND_TYPES.map((type) => {
          const meta = ACTIVITY_META[type];
          return (
            <span
              key={type}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border font-medium ${meta.legendSwatch}`}
            >
              <span className={`w-2 h-2 rounded-full ${meta.dotClass}`} />
              <span>{meta.label}</span>
            </span>
          );
        })}
      </div>

      {feedback && (
        <div
          role="status"
          className={`text-xs font-medium px-3.5 py-2.5 rounded-lg border flex items-center justify-between gap-3 ${
            feedback.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-0.5 hover:opacity-70 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Timetable Grid or Today's Weekly Holiday Banner */}
      {isTodayHoliday ? (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-8 text-center space-y-1.5">
          <div className="text-base font-display font-bold text-amber-950">
            {HOLIDAY_CLASSES_MSG}
          </div>
          <p className="text-xs text-amber-800">
            Saturday and Sunday are institutional weekly holidays. Regular classes and practical
            sessions run Monday through Friday from 08:45 AM to 04:25 PM IST.
          </p>
        </div>
      ) : (
        <>
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse min-w-[1140px]">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200">
                    <th className="sticky left-0 z-10 bg-slate-50 text-left px-3 py-3 text-xs font-display font-semibold text-slate-700 border-r border-slate-200 w-36">
                      Day &amp; Date
                    </th>
                    {CLASS_TIME_SLOTS.map((slot) => (
                      <th
                        key={slot.id}
                        className="px-2 py-2.5 text-center text-[11px] font-mono font-semibold text-slate-700 border-r border-slate-200 last:border-r-0 min-w-[118px] tabular-nums"
                      >
                        <div>{slot.label.split(' – ')[0]}</div>
                        <div className="text-[10px] font-normal text-slate-500">
                          to {slot.label.split(' – ')[1]}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {weekCols.map((col) => {
                    const day = col.day;
                    const dateForDay = col.date;
                    const isTodayRow = dateForDay === todayStr;
                    const isPastRow = dateForDay < todayStr;
                    return (
                      <tr key={dateForDay} className={`group ${isTodayRow ? 'bg-blue-50/25' : ''}`}>
                        <td
                          className={`sticky left-0 z-10 px-3 py-3 border-r border-slate-200 align-middle ${
                            isTodayRow
                              ? 'bg-blue-50/70 group-hover:bg-blue-50'
                              : 'bg-white group-hover:bg-slate-50/70'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-display font-bold text-slate-900">
                              {col.displayLabel}
                            </span>
                            {isTodayRow && (
                              <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#0F294A] text-white">
                                Today
                              </span>
                            )}
                            {isPastRow && (
                              <span className="text-[9px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">
                                Past
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400 tabular-nums mt-0.5">
                            {dateForDay}
                          </div>
                        </td>

                        {CLASS_TIME_SLOTS.map((slot) => {
                          const cell = ownerObj
                            ? getEffectiveTimetableCell(
                                ownerObj,
                                dateForDay,
                                slot.id,
                                dateOverrides,
                                meetings,
                                appointments
                              )
                            : (timetable[day]?.[slot.id] ?? {
                                slotId: slot.id,
                                type: 'FREE' as SlotActivityType,
                                title: 'Free Period',
                              });
                      const meta = ACTIVITY_META[cell.type] ?? ACTIVITY_META.FREE;

                      // Count booked student appointments overlapping this slot
                      const slotAppts = appointments.filter((a) => {
                        if (a.facultyId !== ownerId || a.date !== dateForDay) return false;
                        if (
                          a.status === 'REJECTED' ||
                          a.status === 'RESCHEDULED_EMERGENCY' ||
                          a.status === 'CANCELLED'
                        ) {
                          return false;
                        }
                        const parsed = parseTimeRangeToMinutes(a.timeRange);
                        const sMin = a.startMinutes ?? parsed?.startMinutes;
                        const eMin = a.endMinutes ?? parsed?.endMinutes;
                        if (sMin !== undefined && eMin !== undefined) {
                          return sMin < slot.endMinutes && slot.startMinutes < eMin;
                        }
                        return Boolean(a.slotIds?.includes(slot.id) || a.slotId === slot.id);
                      });
                      const acceptedCount = slotAppts.filter((a) => a.status === 'ACCEPTED').length;
                      const pendingCount = slotAppts.filter((a) => a.status === 'PENDING').length;
                      const isOtherBookedSlot =
                        acceptedCount === 0 &&
                        cell.type === 'STUDENT_MEETING' &&
                        Boolean(cell.appointmentId);

                      const isClickable =
                        (mode === 'STUDENT_BOOKING' &&
                          !isPastRow &&
                          (cell.type === 'FREE' || cell.type === 'CANCELLED')) ||
                        (mode === 'OWNER_EDIT' &&
                          editingEnabled &&
                          cell.type !== 'LUNCH_BREAK' &&
                          cell.type !== 'TEA_BREAK');

                      return (
                        <td
                          key={slot.id}
                          className="p-1.5 border-r border-slate-200 last:border-r-0 align-top"
                        >
                          <button
                            type="button"
                            onClick={() => handleCellClick(day, slot.id, cell, dateForDay)}
                            disabled={mode === 'VIEW_ONLY'}
                            className={`w-full min-h-[76px] p-2 rounded-lg border text-left transition-all flex flex-col justify-between ${meta.bgClass} ${meta.borderClass} ${meta.textClass} ${
                              isClickable
                                ? 'cursor-pointer ring-offset-1 hover:ring-2 hover:ring-[#0F294A]/30'
                                : mode === 'VIEW_ONLY'
                                  ? 'cursor-default'
                                  : isPastRow
                                    ? 'cursor-not-allowed opacity-75'
                                    : 'cursor-not-allowed opacity-90'
                            }`}
                          >
                            <div>
                              <div className="flex items-center justify-between gap-1">
                                <span
                                  className={`text-[10px] font-bold uppercase tracking-wider ${
                                    cell.type === 'EMERGENCY_MEETING'
                                      ? 'text-white bg-red-900/70 px-1.5 py-0.5 rounded'
                                      : 'opacity-85'
                                  }`}
                                >
                                  {meta.label}
                                </span>
                                {mode === 'OWNER_EDIT' &&
                                  !editingEnabled &&
                                  cell.type !== 'LUNCH_BREAK' &&
                                  cell.type !== 'TEA_BREAK' && (
                                    <Lock className="w-2.5 h-2.5 opacity-40" />
                                  )}
                              </div>
                              <div className="text-[11px] font-semibold leading-snug mt-0.5 line-clamp-2">
                                {cell.title}
                              </div>
                            </div>

                            <div className="mt-1 space-y-0.5">
                              {cell.room && (
                                <div className="text-[10px] font-mono opacity-80 truncate">
                                  {cell.room}
                                </div>
                              )}
                              {!cell.room && cell.subtitle && (
                                <div className="text-[10px] opacity-80 truncate">
                                  {cell.subtitle}
                                </div>
                              )}
                              {(acceptedCount > 0 || pendingCount > 0 || isOtherBookedSlot) && (
                                <div className="text-[10px] font-mono font-semibold text-[#0F294A] bg-white/90 rounded px-1 py-0.5 tabular-nums">
                                  {acceptedCount > 0
                                    ? `${acceptedCount} Booked`
                                    : isOtherBookedSlot
                                      ? 'Booked'
                                      : ''}
                                  {(acceptedCount > 0 || isOtherBookedSlot) && pendingCount > 0
                                    ? ' · '
                                    : ''}
                                  {pendingCount > 0 ? `${pendingCount} Pending` : ''}
                                </div>
                              )}
                            </div>
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
              {mode === 'STUDENT_BOOKING' && !onlyDay && (
                <>
                  {(['Saturday', 'Sunday'] as const).map((wkDay) => (
                    <tr key={wkDay} className="bg-amber-50/50">
                      <td className="sticky left-0 z-10 bg-amber-50 px-3 py-3 border-r border-slate-200 align-middle">
                        <div className="text-xs font-display font-bold text-amber-950">{wkDay}</div>
                        <div className="text-[10px] font-mono text-amber-700">Holiday</div>
                      </td>
                      <td
                        colSpan={CLASS_TIME_SLOTS.length}
                        className="px-4 py-3 text-center text-xs font-semibold text-amber-900 bg-amber-50/60"
                      >
                        {HOLIDAY_CLASSES_MSG} · Faculty Availability: 0 · Weekend bookings are not allowed
                      </td>
                    </tr>
                  ))}
                </>
              )}
            </tbody>
          </table>
        </div>
      </div>
      {!onlyDay && (
        <div className="bg-amber-50/80 border border-amber-200 rounded-lg px-3.5 py-2 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold">Saturday & Sunday: {HOLIDAY_CLASSES_MSG}</span>
          <span className="text-[11px] text-amber-800">
            Official college working hours &amp; schedule run 08:45 AM – 04:25 PM IST (Mon–Fri)
          </span>
        </div>
      )}
    </>
  )}

      {/* Owner Slot Edit Modal */}
      {selectedSlot && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-xl w-full p-6 space-y-4 shadow-xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4 className="text-lg font-display font-bold text-slate-900">
                  Modify Timetable Slot
                </h4>
                <p className="text-xs text-slate-500 mt-0.5 font-mono">
                  Selected: {selectedSlot.day} – {formatDayWithMonth(selectedSlot.date)} (
                  {selectedSlot.date}) ·{' '}
                  {TIME_SLOTS.find((s) => s.id === selectedSlot.slotId)?.label}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSlot(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {linkedAppointment && (
              <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-lg text-xs text-indigo-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div>
                  <div className="font-semibold">
                    Student Appointment: {linkedAppointment.studentName} ({linkedAppointment.studentAuid})
                  </div>
                  <div className="text-[11px] text-indigo-800 mt-0.5 font-mono">
                    {linkedAppointment.date} · {linkedAppointment.timeRange}
                  </div>
                </div>
                {ownerObj && (
                  <button
                    type="button"
                    onClick={() => {
                      const appt = linkedAppointment;
                      setSelectedSlot(null);
                      setRescheduleTargetAppt(appt);
                    }}
                    className="px-3 py-1.5 text-[11px] font-semibold bg-[#0F294A] hover:bg-[#163A66] text-white rounded-md inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <CalendarClock className="w-3.5 h-3.5" />
                    <span>Flexible Reschedule</span>
                  </button>
                )}
              </div>
            )}

            {/* Action Tabs */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-slate-100 rounded-lg">
              {[
                { id: 'UPDATE', label: 'Edit / Add Activity' },
                { id: 'SWAP', label: 'Swap Classes' },
                { id: 'RESCHEDULE', label: 'Reschedule' },
                { id: 'CANCEL_CLASS', label: 'Cancel Class' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setEditMode(tab.id as EditActionType);
                    setConfirmStep(false);
                    setModalError(null);
                  }}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    editMode === tab.id
                      ? 'bg-[#0F294A] text-white'
                      : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {editMode === 'UPDATE' && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Activity Type
                    </label>
                    <select
                      value={activityType}
                      onChange={(e) => {
                        const val = e.target.value as SlotActivityType;
                        setActivityType(val);
                        if (isHodOwner && val !== 'PRINCIPAL_MEETING') {
                          setSelectedParticipantIds((prev) =>
                            prev.filter((id) => id !== principal.id)
                          );
                        }
                        setConfirmStep(false);
                        setModalError(null);
                        if (val === 'FREE') setTitleInput('Free Period');
                        else if (val === 'OTHER_WORK' && titleInput === 'Free Period') {
                          setTitleInput('Department Operations / Busy');
                        } else if (val === 'HOD_MEETING' && titleInput === 'Free Period') {
                          setTitleInput('HOD Department Review');
                        } else if (val === 'FACULTY_MEETING' && titleInput === 'Free Period') {
                          setTitleInput('Department Faculty Sync');
                        } else if (val === 'PRINCIPAL_MEETING' && titleInput === 'Free Period') {
                          setTitleInput('Principal Review Meeting');
                        } else if (val === 'STUDENT_MEETING' && titleInput === 'Free Period') {
                          setTitleInput('Student Mentoring Session');
                        } else if (val === 'MEETING' && titleInput === 'Free Period') {
                          setTitleInput('Academic Meeting');
                        }
                      }}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="FREE">Free Period</option>
                      <option value="CLASS">Class / Lab Session</option>
                      <option value="STUDENT_MEETING">Student Meeting</option>
                      {!isHodOwner && <option value="HOD_MEETING">HOD Meeting</option>}
                      <option value="FACULTY_MEETING">Faculty Meeting</option>
                      {!isPrincipalOwner && <option value="PRINCIPAL_MEETING">Principal Meeting</option>}
                      {!isHodOwner && <option value="MEETING">Meeting</option>}
                      <option value="OTHER_WORK">Other Work (Mark Busy)</option>
                      <option value="CANCELLED">Cancelled Class / Lab</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Subject Name / Activity Title
                    </label>
                    <input
                      type="text"
                      value={titleInput}
                      onChange={(e) => setTitleInput(e.target.value)}
                      placeholder="e.g. Software Engineering or DBMS Lab"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Day</label>
                    <select
                      value={editDay}
                      onChange={(e) => {
                        const d = e.target.value as DayOfWeek;
                        setEditDay(d);
                        setEditDate(getNextDateForDay(d));
                        setConfirmStep(false);
                      }}
                      className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      {DAYS_OF_WEEK.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Date ({getCalendarDayName(editDate)})
                    </label>
                    <input
                      type="date"
                      min={getTodayDateString()}
                      value={editDate}
                      onChange={(e) => {
                        setEditDate(e.target.value);
                        setEditDay(getDayOfWeekFromDate(e.target.value));
                        setConfirmStep(false);
                        setModalError(null);
                      }}
                      className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-lg tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Start Time
                    </label>
                    <select
                      value={startSlotId}
                      onChange={(e) => {
                        setStartSlotId(e.target.value);
                        setConfirmStep(false);
                      }}
                      className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white tabular-nums"
                    >
                      {availableEditorSlots.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label.split(' – ')[0]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      End Time
                    </label>
                    <select
                      value={endSlotId}
                      onChange={(e) => {
                        setEndSlotId(e.target.value);
                        setConfirmStep(false);
                      }}
                      className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white tabular-nums"
                    >
                      {availableEditorSlots.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label.split(' – ')[1]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                {!editDateCheck.valid && (
                  <div
                    role="alert"
                    className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-xs font-medium text-rose-800"
                  >
                    {PAST_DATE_ERROR}
                  </div>
                )}
                {editDateCheck.valid && editDateCheck.isHoliday && (
                  <div
                    role="status"
                    className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-xs font-medium text-amber-900"
                  >
                    {HOLIDAY_CLASSES_MSG}. Saturday and Sunday are weekly holidays.
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Section / Subtitle
                    </label>
                    <input
                      type="text"
                      value={subtitleInput}
                      onChange={(e) => setSubtitleInput(e.target.value)}
                      placeholder="e.g. ISE-5A or Dept Review"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Classroom or Lab Number
                    </label>
                    <input
                      type="text"
                      list="campus-rooms-datalist"
                      value={roomInput}
                      onChange={(e) => setRoomInput(e.target.value)}
                      placeholder="e.g. ISE-101 or ISE-LAB-01"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                    <datalist id="campus-rooms-datalist">
                      {rooms.map((r) => (
                        <option key={r.id} value={r.roomNumber}>
                          {r.name} ({r.department})
                        </option>
                      ))}
                    </datalist>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Description (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={descriptionInput}
                    onChange={(e) => setDescriptionInput(e.target.value)}
                    placeholder="Optional agenda, notes, or instructions..."
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>

                {isMeetingSelection && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-700 flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5" />
                      <span>
                        Sync Participants (Optional — {selectedParticipantIds.length} selected)
                      </span>
                    </label>
                    <div className="max-h-28 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 p-2 bg-slate-50 border border-slate-200 rounded-lg">
                      {potentialParticipants.map((p) => {
                        const checked = selectedParticipantIds.includes(p.id);
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => toggleParticipant(p.id)}
                            className={`px-2.5 py-1.5 rounded border text-left text-[11px] flex items-center justify-between gap-1 cursor-pointer ${
                              checked
                                ? 'bg-blue-50 border-[#0F294A] text-slate-900 font-semibold'
                                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <span className="truncate">{p.name}</span>
                            <span className="text-[10px] text-slate-500 shrink-0">{formatStaffRolesBadge(p)}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {(editMode === 'SWAP' || editMode === 'RESCHEDULE') && (
              <div className="space-y-3">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 flex items-center gap-2">
                  {editMode === 'SWAP' ? (
                    <ArrowLeftRight className="w-4 h-4 text-[#0F294A] shrink-0" />
                  ) : (
                    <CalendarClock className="w-4 h-4 text-[#0F294A] shrink-0" />
                  )}
                  <span>
                    {editMode === 'SWAP'
                      ? `Swap "${selectedSlot.cell.title}" with another slot in your weekly timetable.`
                      : linkedAppointment
                        ? `Move "${linkedAppointment.studentName}" meeting to an available Free slot on ${targetRescheduleDate} (releases ${selectedSlot.date} · ${TIME_SLOTS.find((s) => s.id === selectedSlot.slotId)?.shortLabel}).`
                        : `Move "${selectedSlot.cell.title}" into an available Free period.`}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Target Day{editMode === 'RESCHEDULE' && linkedAppointment ? ` (${targetRescheduleDate})` : ''}
                    </label>
                    <select
                      value={targetDay}
                      onChange={(e) => setTargetDay(e.target.value as DayOfWeek)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      {DAYS_OF_WEEK.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Target Time Slot
                    </label>
                    <select
                      value={targetSlotId}
                      onChange={(e) => setTargetSlotId(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      {CLASS_INSTRUCTIONAL_SLOTS.map((s) => {
                        const eff =
                          editMode === 'RESCHEDULE' && ownerObj
                            ? getEffectiveTimetableCell(
                                ownerObj,
                                targetRescheduleDate,
                                s.id,
                                dateOverrides,
                                meetings,
                                appointments
                              )
                            : timetable[targetDay]?.[s.id];
                        return (
                          <option key={s.id} value={s.id}>
                            {s.shortLabel} ({eff?.type ?? 'FREE'})
                          </option>
                        );
                      })}
                    </select>
                  </div>
                </div>
              </div>
            )}

            {editMode === 'CANCEL_CLASS' && (
              <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800 space-y-1.5">
                <div className="font-semibold">Cancel Scheduled Class or Laboratory Session</div>
                <p>
                  This will mark &ldquo;{selectedSlot.cell.title}&rdquo; as Cancelled on{' '}
                  <span className="font-mono font-semibold">{selectedSlot.date}</span>, make the
                  slot available on Student/HOD/Principal dashboards, release{' '}
                  {selectedSlot.cell.room ? (
                    <span className="font-mono font-semibold">{selectedSlot.cell.room}</span>
                  ) : (
                    'any assigned classroom/lab'
                  )}{' '}
                  for booking, and notify affected students.
                </p>
              </div>
            )}

            {(editMode === 'UPDATE' || editMode === 'CANCEL_CLASS') && (
              <label className="flex items-start gap-2.5 p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={applyToRecurringTemplate}
                  onChange={(e) => setApplyToRecurringTemplate(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-[#0F294A]"
                />
                <span>
                  Apply change to recurring weekly template across future weeks (leave unchecked to
                  update only{' '}
                  <strong className="font-mono">
                    {editMode === 'CANCEL_CLASS' ? selectedSlot.date : editDate}
                  </strong>
                  ).
                </span>
              </label>
            )}

            {modalError && (
              <div
                role="alert"
                className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs font-medium text-rose-800"
              >
                {modalError}
              </div>
            )}

            {confirmStep && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 font-medium">
                Confirm timetable update? This will immediately update your availability,
                synchronize any selected meeting participants, notify affected students, and log
                this change in timetable history.
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setSelectedSlot(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                Back
              </button>
              {!confirmStep ? (
                <button
                  type="button"
                  disabled={
                    editMode === 'UPDATE' && (!editDateCheck.valid || editDateCheck.isHoliday)
                  }
                  onClick={() => {
                    setModalError(null);
                    setConfirmStep(true);
                  }}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] hover:bg-[#163A66] disabled:opacity-45 disabled:cursor-not-allowed rounded-lg cursor-pointer"
                >
                  Save Changes
                </button>
              ) : (
                <button
                  type="button"
                  disabled={
                    savingSlotEdit ||
                    (editMode === 'UPDATE' && (!editDateCheck.valid || editDateCheck.isHoliday))
                  }
                  onClick={() => void handleConfirmSave()}
                  className="px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-45 disabled:cursor-not-allowed rounded-lg cursor-pointer"
                >
                  {savingSlotEdit ? 'Saving...' : 'Confirm & Save Changes'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {rescheduleTargetAppt && ownerObj && (
        <AppointmentRescheduleModal
          appointment={rescheduleTargetAppt}
          faculty={ownerObj}
          onClose={() => setRescheduleTargetAppt(null)}
          onSuccess={(msg) => {
            setRescheduleTargetAppt(null);
            setFeedback({ ok: true, text: msg });
          }}
        />
      )}
    </div>
  );
};
