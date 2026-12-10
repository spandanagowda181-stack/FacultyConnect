import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { DayOfWeek, FacultyUser } from '../types';
import {
  AVAILABILITY_END_MINUTES,
  AVAILABILITY_START_MINUTES,
  formatDisplayDate,
  formatMinutes,
  getCalendarDayName,
  getFacultyFreeIntervalsForDate,
  getNextDateForDay,
  getPersonWorkingHours,
  getTodayDateString,
  HOLIDAY_CLASSES_MSG,
  isValidIsoDate,
  MAX_STUDENT_MEETING_MINUTES,
  minutesToTimeInputValue,
  parseTimeToMinutes,
  PAST_DATE_ERROR,
  TIME_SLOTS,
  validateFlexibleAppointment,
  validateFutureOrTodayDate,
} from '../utils/scheduleUtils';

interface AppointmentBookingModalProps {
  faculty: FacultyUser;
  day: DayOfWeek;
  slotId?: string;
  initialDate?: string;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

const DURATION_PRESETS = [10, 15, 20, 30];

export const AppointmentBookingModal: React.FC<AppointmentBookingModalProps> = ({
  faculty,
  day,
  slotId,
  initialDate,
  onClose,
  onSuccess,
}) => {
  const {
    currentUser,
    appointments,
    meetings,
    dateOverrides,
    reservedAppointmentSlots,
    bookAppointment,
  } = useApp();
  const initialSlotDef = slotId ? TIME_SLOTS.find((s) => s.id === slotId) : undefined;
  const wh = getPersonWorkingHours(faculty);

  const [selectedDate, setSelectedDate] = useState<string>(() =>
    initialDate && isValidIsoDate(initialDate) ? initialDate : getNextDateForDay(day)
  );
  const [startTimeInput, setStartTimeInput] = useState<string>(() =>
    minutesToTimeInputValue(initialSlotDef?.startMinutes ?? 9 * 60 + 40)
  );
  const [durationMinutes, setDurationMinutes] = useState<number>(20);
  const [reason, setReason] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Merge active appointments + locally reserved slots so free intervals exclude all reserved time
  const combinedAppointments = useMemo(() => {
    const reservedAsAppts = reservedAppointmentSlots
      .filter((r) => r.facultyId === faculty.id && r.date === selectedDate)
      .map((r, idx) => ({
        id: `reserved_${idx}`,
        studentId: 'reserved',
        studentName: 'Reserved',
        studentAuid: 'RESERVED',
        studentDepartment: faculty.department,
        facultyId: r.facultyId,
        facultyName: faculty.name,
        facultyDepartment: faculty.department,
        day,
        date: r.date,
        slotId: r.slotId,
        slotIds: r.slotIds,
        subSlotId: r.subSlotId,
        timeRange: r.timeRange ?? '',
        startMinutes: r.startMinutes,
        endMinutes: r.endMinutes,
        reason: 'Reserved',
        status: 'PENDING' as const,
        createdAt: '',
      }));
    return [...appointments, ...reservedAsAppts];
  }, [appointments, reservedAppointmentSlots, faculty.id, faculty.name, faculty.department, selectedDate, day]);

  if (!currentUser || currentUser.role !== 'STUDENT') return null;

  const todayDate = getTodayDateString();
  const dateCheck = validateFutureOrTodayDate(selectedDate);
  const activeDay: DayOfWeek = dateCheck.workingDay ?? day;

  const freeIntervals = useMemo(
    () =>
      getFacultyFreeIntervalsForDate(
        faculty,
        selectedDate,
        combinedAppointments,
        meetings,
        new Date(),
        dateOverrides
      ),
    [faculty, selectedDate, combinedAppointments, meetings, dateOverrides]
  );

  const parsedStartMinutes = parseTimeToMinutes(startTimeInput);
  const effectiveStartMinutes =
    parsedStartMinutes !== null ? parsedStartMinutes : wh.startMinutes;
  const effectiveEndMinutes = effectiveStartMinutes + Math.max(1, durationMinutes);

  const validation = useMemo(() => {
    if (!dateCheck.valid) {
      return { valid: false, reason: dateCheck.error ?? PAST_DATE_ERROR };
    }
    if (dateCheck.isHoliday || !dateCheck.workingDay) {
      return {
        valid: false,
        reason: `${HOLIDAY_CLASSES_MSG}. Regular faculty meetings cannot be booked on Saturdays or Sundays.`,
      };
    }
    if (parsedStartMinutes === null) {
      return { valid: false, reason: 'Please select a valid start time.' };
    }
    if (parsedStartMinutes < wh.startMinutes || parsedStartMinutes >= wh.endMinutes) {
      return {
        valid: false,
        reason: `Please select a start time within official working hours (${formatMinutes(wh.startMinutes)} – ${formatMinutes(wh.endMinutes)} IST).`,
      };
    }
    return validateFlexibleAppointment({
      person: faculty,
      dateStr: selectedDate,
      startMinutes: parsedStartMinutes,
      durationMinutes,
      appointments: combinedAppointments,
      meetings,
      dateOverrides,
    });
  }, [
    dateCheck.valid,
    dateCheck.isHoliday,
    dateCheck.workingDay,
    dateCheck.error,
    parsedStartMinutes,
    wh.startMinutes,
    wh.endMinutes,
    faculty,
    selectedDate,
    durationMinutes,
    combinedAppointments,
    meetings,
    dateOverrides,
  ]);

  const applyInterval = (startMin: number, availableDuration: number) => {
    setStartTimeInput(minutesToTimeInputValue(startMin));
    const maxAllowed = Math.max(5, availableDuration - 6);
    if (durationMinutes > maxAllowed) {
      setDurationMinutes(Math.min(30, maxAllowed));
    }
    setErrorMsg(null);
  };

  const applySuggestedSlot = () => {
    if (!validation.suggestedSlot) return;
    setSelectedDate(validation.suggestedSlot.date);
    setStartTimeInput(minutesToTimeInputValue(validation.suggestedSlot.startMinutes));
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validation.valid) {
      setErrorMsg(
        validation.reason ?? 'Insufficient available time. Please select another time slot.'
      );
      return;
    }
    if (!reason.trim()) {
      setErrorMsg('Please enter the reason for meeting the faculty member.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    const res = await bookAppointment({
      facultyId: faculty.id,
      day: activeDay,
      date: selectedDate,
      startMinutes: effectiveStartMinutes,
      endMinutes: effectiveEndMinutes,
      durationMinutes,
      timeRange: `${formatMinutes(effectiveStartMinutes)} – ${formatMinutes(effectiveEndMinutes)}`,
      reason: reason.trim(),
    });
    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.message);
      return;
    }
    onSuccess(res.message);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="book-appt-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-xl w-full p-6 space-y-5 shadow-xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg cursor-pointer"
              aria-label="Back"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h3 id="book-appt-title" className="text-lg font-display font-bold text-slate-900">
                Book Flexible Appointment
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Pick any date, start time, and duration (up to {MAX_STUDENT_MEETING_MINUTES} mins) within uninterrupted free hours (leaving &gt; 5 min buffer).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Faculty Summary */}
        <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-4 space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-900 text-sm">{faculty.name}</span>
            <span className="text-slate-600">
              {faculty.department} · {faculty.cabin}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-700">
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-[#0F294A]" />
              <span>
                {isValidIsoDate(selectedDate)
                  ? `${getCalendarDayName(selectedDate)} · ${formatDisplayDate(selectedDate)}`
                  : 'Select a valid date'}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
              <Clock className="w-3.5 h-3.5 text-[#0F294A]" />
              <span>
                Working Hours: {formatMinutes(wh.startMinutes)} – {formatMinutes(wh.endMinutes)} IST
              </span>
            </span>
          </div>
        </div>

        {/* Appointment Form */}
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {/* Date */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="meeting-date" className="block text-xs font-semibold text-slate-700">
                1. Preferred Date (Mon–Fri)
              </label>
              <span className="text-[11px] font-mono text-slate-500">
                {isValidIsoDate(selectedDate) ? getCalendarDayName(selectedDate) : ''}
              </span>
            </div>
            <input
              id="meeting-date"
              type="date"
              min={todayDate}
              value={selectedDate}
              onChange={(e) => {
                setSelectedDate(e.target.value);
                setErrorMsg(null);
              }}
              className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F294A]/20 focus:border-[#0F294A] tabular-nums"
            />
          </div>

          {/* Available Free Windows Strip */}
          {dateCheck.valid && !dateCheck.isHoliday && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">
                  Uninterrupted Free Windows on {getCalendarDayName(selectedDate)}
                </span>
                <span className="text-[11px] text-slate-500">Click a window to prefill</span>
              </div>
              {freeIntervals.length === 0 ? (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                  No remaining free windows available on this date. Try another weekday.
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {freeIntervals.map((iv) => (
                    <button
                      key={`${iv.startMinutes}_${iv.endMinutes}`}
                      type="button"
                      onClick={() => applyInterval(iv.startMinutes, iv.durationMinutes)}
                      className="px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50/80 hover:bg-emerald-100 text-[11px] font-mono font-semibold text-emerald-900 tabular-nums cursor-pointer"
                    >
                      {iv.label} ({iv.durationMinutes}m)
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Preferred Start Time & Duration */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="meeting-start-time"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                2. Preferred Start Time
              </label>
              <input
                id="meeting-start-time"
                type="time"
                min={minutesToTimeInputValue(wh.startMinutes)}
                max={minutesToTimeInputValue(wh.endMinutes - 6)}
                value={startTimeInput}
                onChange={(e) => {
                  setStartTimeInput(e.target.value);
                  setErrorMsg(null);
                }}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F294A]/20 tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="meeting-duration"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                3. Meeting Duration (Minutes · Max {MAX_STUDENT_MEETING_MINUTES})
              </label>
              <input
                id="meeting-duration"
                type="number"
                min={5}
                max={MAX_STUDENT_MEETING_MINUTES}
                value={durationMinutes}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setDurationMinutes(Number.isFinite(val) ? Math.max(1, val) : 15);
                  setErrorMsg(null);
                }}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F294A]/20 tabular-nums"
              />
            </div>
          </div>

          {/* Quick Duration Chips */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-slate-500 mr-1">Quick Duration:</span>
            {DURATION_PRESETS.map((mins) => (
              <button
                key={mins}
                type="button"
                onClick={() => {
                  setDurationMinutes(mins);
                  setErrorMsg(null);
                }}
                className={`px-2.5 py-1 rounded-md text-xs font-mono font-semibold border cursor-pointer transition-colors ${
                  durationMinutes === mins
                    ? 'bg-[#0F294A] text-white border-[#0F294A]'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {mins}m
              </button>
            ))}
          </div>

          {/* Live Slot Validation Feedback */}
          {validation.valid ? (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">
                  Slot Available: {formatMinutes(effectiveStartMinutes)} –{' '}
                  {formatMinutes(effectiveEndMinutes)} ({durationMinutes} mins)
                </div>
                <div className="text-[11px] text-emerald-800 mt-0.5">
                  Uninterrupted free window: {validation.containingInterval?.label} (
                  {validation.remainingMinutes} min buffer remaining after meeting).
                </div>
              </div>
            </div>
          ) : (
            <div
              role="alert"
              className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-950 space-y-2"
            >
              <div className="flex items-start gap-2 font-semibold">
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span>{validation.reason}</span>
              </div>
              {validation.suggestedSlot && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-amber-200/80">
                  <span className="text-[11px] text-amber-900">
                    Suggested open slot: <strong>{validation.suggestedSlot.day}</strong>,{' '}
                    <span className="font-mono">{validation.suggestedSlot.date}</span> ·{' '}
                    <span className="font-mono">{validation.suggestedSlot.label}</span>
                  </span>
                  <button
                    type="button"
                    onClick={applySuggestedSlot}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#0F294A] hover:bg-[#163A66] text-white text-[11px] font-semibold rounded-md cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Use Suggested Slot</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Student Summary */}
          <div className="grid grid-cols-2 gap-3 text-xs pt-2 border-t border-slate-100">
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
              <div className="text-slate-500">Student Name</div>
              <div className="font-semibold text-slate-900 mt-0.5 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-slate-500" />
                <span>{currentUser.name}</span>
              </div>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
              <div className="text-slate-500">Student AUID</div>
              <div className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                {currentUser.auid}
              </div>
            </div>
          </div>

          <div>
            <label
              htmlFor="meeting-reason"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              4. Reason / Agenda for Meeting <span className="text-rose-600">*</span>
            </label>
            <textarea
              id="meeting-reason"
              rows={3}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setErrorMsg(null);
              }}
              placeholder="Enter academic doubts, project review details, or reason for meeting..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F294A]/20"
            />
          </div>

          {errorMsg && errorMsg !== validation.reason && (
            <div
              role="alert"
              className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2"
            >
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              Back / Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !validation.valid}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] hover:bg-[#163A66] disabled:opacity-50 disabled:cursor-not-allowed rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{submitting ? 'Submitting...' : 'Submit Request'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
