import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Clock,
  Sparkles,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { FacultyUser, PrincipalUser, StudentAppointment } from '../types';
import {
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
  parseTimeRangeToMinutes,
  parseTimeToMinutes,
  PAST_DATE_ERROR,
  validateFlexibleAppointment,
  validateFutureOrTodayDate,
} from '../utils/scheduleUtils';

interface AppointmentRescheduleModalProps {
  appointment: StudentAppointment;
  faculty: FacultyUser | PrincipalUser;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

const DURATION_PRESETS = [10, 15, 20, 30];

export const AppointmentRescheduleModal: React.FC<AppointmentRescheduleModalProps> = ({
  appointment,
  faculty,
  onClose,
  onSuccess,
}) => {
  const { appointments, meetings, dateOverrides, rescheduleAppointment } = useApp();

  const wh = getPersonWorkingHours(faculty);
  const parsedRange = parseTimeRangeToMinutes(appointment.timeRange);
  const initDuration =
    appointment.durationMinutes ??
    (parsedRange ? Math.max(10, parsedRange.endMinutes - parsedRange.startMinutes) : 20);
  const initStartMins =
    appointment.startMinutes ?? parsedRange?.startMinutes ?? wh.startMinutes;

  const [selectedDate, setSelectedDate] = useState<string>(() =>
    appointment.date >= getTodayDateString()
      ? appointment.date
      : getNextDateForDay(appointment.day)
  );
  const [startTimeInput, setStartTimeInput] = useState<string>(() =>
    minutesToTimeInputValue(initStartMins)
  );
  const [durationMinutes, setDurationMinutes] = useState<number>(initDuration);
  const [reason, setReason] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const todayDate = getTodayDateString();
  const dateCheck = validateFutureOrTodayDate(selectedDate);

  const freeIntervals = useMemo(
    () =>
      getFacultyFreeIntervalsForDate(
        faculty,
        selectedDate,
        appointments,
        meetings,
        new Date(),
        dateOverrides,
        appointment.id
      ),
    [faculty, selectedDate, appointments, meetings, dateOverrides, appointment.id]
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
        reason: `${HOLIDAY_CLASSES_MSG}. Meetings cannot be scheduled on Saturdays or Sundays.`,
      };
    }
    if (parsedStartMinutes === null) {
      return { valid: false, reason: 'Please select a valid start time.' };
    }
    if (parsedStartMinutes < wh.startMinutes || parsedStartMinutes >= wh.endMinutes) {
      return {
        valid: false,
        reason: `Start time must be within official working hours (${formatMinutes(wh.startMinutes)} – ${formatMinutes(wh.endMinutes)} IST).`,
      };
    }
    return validateFlexibleAppointment({
      person: faculty,
      dateStr: selectedDate,
      startMinutes: parsedStartMinutes,
      durationMinutes,
      appointments,
      meetings,
      dateOverrides,
      excludeAppointmentId: appointment.id,
      allowExactFit: true,
      maxDurationMinutes: Math.max(MAX_STUDENT_MEETING_MINUTES, initDuration),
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
    appointments,
    meetings,
    dateOverrides,
    appointment.id,
  ]);

  const applyInterval = (startMin: number, availableDuration: number) => {
    setStartTimeInput(minutesToTimeInputValue(startMin));
    const maxAllowed = Math.max(5, availableDuration);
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
      setErrorMsg(validation.reason ?? 'Selected slot is unavailable.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    const res = await rescheduleAppointment(appointment.id, {
      date: selectedDate,
      startMinutes: effectiveStartMinutes,
      endMinutes: effectiveEndMinutes,
      durationMinutes,
      timeRange: `${formatMinutes(effectiveStartMinutes)} – ${formatMinutes(effectiveEndMinutes)}`,
      reason: reason.trim() || undefined,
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
      className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-xl w-full p-6 space-y-4 shadow-xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-display font-bold text-slate-900">
              Reschedule Student Meeting
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Updates the existing appointment in place, releases the previous slot, and notifies{' '}
              <strong>{appointment.studentName}</strong> ({appointment.studentAuid}).
            </p>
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

        <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-3.5 text-xs space-y-1">
          <div className="font-semibold text-slate-900">
            Student: {appointment.studentName} ({appointment.studentAuid}) ·{' '}
            {appointment.studentDepartment}
          </div>
          <div className="text-slate-600 font-mono tabular-nums flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-[#0F294A]" />
              Current: {appointment.day}, {formatDisplayDate(appointment.date)} ·{' '}
              {appointment.timeRange}
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-[#0F294A]" />
              Hours: {formatMinutes(wh.startMinutes)} – {formatMinutes(wh.endMinutes)} IST
            </span>
          </div>
          <div className="text-slate-700">
            Purpose: {appointment.reason} · Location:{' '}
            <span className="font-semibold text-slate-900">
              {'cabin' in faculty ? faculty.cabin : 'Faculty Office'}
            </span>
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-slate-700">New Date (Mon–Fri)</label>
              <span className="text-[11px] font-mono text-slate-500">
                {isValidIsoDate(selectedDate) ? getCalendarDayName(selectedDate) : ''}
              </span>
            </div>
            <input
              type="date"
              min={todayDate}
              value={selectedDate}
              onChange={(e) => {
                setSelectedDate(e.target.value);
                setErrorMsg(null);
              }}
              className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg tabular-nums"
            />
          </div>

          {dateCheck.valid && !dateCheck.isHoliday && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">
                  Available Windows on {getCalendarDayName(selectedDate)}
                </span>
                <span className="text-[11px] text-slate-500">Click a window to prefill</span>
              </div>
              {freeIntervals.length === 0 ? (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                  No remaining free windows available on this date.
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                New Start Time
              </label>
              <input
                type="time"
                min={minutesToTimeInputValue(wh.startMinutes)}
                max={minutesToTimeInputValue(wh.endMinutes - 6)}
                value={startTimeInput}
                onChange={(e) => {
                  setStartTimeInput(e.target.value);
                  setErrorMsg(null);
                }}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Duration (Minutes)
              </label>
              <input
                type="number"
                min={5}
                max={Math.max(MAX_STUDENT_MEETING_MINUTES, initDuration)}
                value={durationMinutes}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setDurationMinutes(Number.isFinite(val) ? Math.max(1, val) : 15);
                  setErrorMsg(null);
                }}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg tabular-nums"
              />
            </div>
          </div>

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
                className={`px-2.5 py-1 rounded-md text-xs font-mono font-semibold border cursor-pointer ${
                  durationMinutes === mins
                    ? 'bg-[#0F294A] text-white border-[#0F294A]'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {mins}m
              </button>
            ))}
          </div>

          {validation.valid ? (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">
                  New Slot Available: {formatMinutes(effectiveStartMinutes)} –{' '}
                  {formatMinutes(effectiveEndMinutes)} ({durationMinutes} mins)
                </div>
                <div className="text-[11px] text-emerald-800 mt-0.5">
                  Within uninterrupted window {validation.containingInterval?.label}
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

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Reason for Rescheduling (Optional)
            </label>
            <textarea
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Department evaluation scheduled during original slot..."
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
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

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              Back
            </button>
            <button
              type="submit"
              disabled={submitting || !validation.valid}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] hover:bg-[#163A66] disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <CalendarClock className="w-3.5 h-3.5" />
              <span>{submitting ? 'Rescheduling...' : 'Confirm Reschedule'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
