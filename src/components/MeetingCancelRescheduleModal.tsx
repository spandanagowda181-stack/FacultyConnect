import React, { useEffect, useState } from 'react';
import { AlertTriangle, ArrowLeft, CalendarClock, X, XCircle } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { GroupMeeting } from '../types';
import {
  AVAILABILITY_INSTRUCTIONAL_SLOTS,
  CLASS_END_MINUTES,
  CLASS_START_MINUTES,
  formatDisplayDate,
  formatMinutes,
  getCalendarDayName,
  getCurrentMinutesIst,
  getSlotIndex,
  getTodayDateString,
  HOLIDAY_FACULTY_MSG,
  isValidIsoDate,
  isWeekendDate,
  minutesToTimeInputValue,
  parseTimeRangeToMinutes,
  parseTimeToMinutes,
  PAST_DATE_ERROR,
  shiftIsoDate,
  TIME_SLOTS,
  validateEmergencyMeetingDateTime,
  validateFutureOrTodayDate,
} from '../utils/scheduleUtils';

interface MeetingCancelRescheduleModalProps {
  meeting: GroupMeeting;
  initialMode: 'CANCEL' | 'RESCHEDULE';
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export const MeetingCancelRescheduleModal: React.FC<MeetingCancelRescheduleModalProps> = ({
  meeting,
  initialMode,
  onClose,
  onSuccess,
}) => {
  const { cancelGroupMeeting, rescheduleGroupMeeting } = useApp();
  const isEmergency = Boolean(meeting.isEmergency || meeting.meetingType === 'EMERGENCY');

  const [now, setNow] = useState<Date>(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 10_000);
    return () => window.clearInterval(timer);
  }, []);

  const todayStr = getTodayDateString(now);
  const nowMins = getCurrentMinutesIst(now);

  const initialParsed = (() => {
    const fromRange = parseTimeRangeToMinutes(meeting.timeRange);
    const sDef = TIME_SLOTS.find((s) => s.id === meeting.startSlotId);
    const eDef = TIME_SLOTS.find((s) => s.id === meeting.endSlotId);
    let initDate = meeting.date >= todayStr ? meeting.date : todayStr;
    if (isEmergency) {
      if (isWeekendDate(initDate) || (initDate === todayStr && nowMins >= CLASS_END_MINUTES - 5)) {
        let cur =
          initDate === todayStr && nowMins >= CLASS_END_MINUTES - 5
            ? shiftIsoDate(initDate, 1)
            : initDate;
        for (let i = 0; i < 7; i += 1) {
          if (!isWeekendDate(cur)) break;
          cur = shiftIsoDate(cur, 1);
        }
        initDate = cur;
      }
    }
    let sMin = meeting.startMinutes ?? fromRange?.startMinutes ?? sDef?.startMinutes ?? CLASS_START_MINUTES;
    let eMin =
      meeting.endMinutes ??
      fromRange?.endMinutes ??
      eDef?.endMinutes ??
      Math.min(CLASS_END_MINUTES, sMin + 30);

    if (initDate === todayStr && sMin < nowMins) {
      const dur = Math.max(15, eMin - sMin);
      sMin = Math.max(CLASS_START_MINUTES, nowMins);
      eMin = Math.min(CLASS_END_MINUTES, sMin + dur);
    }
    if (isEmergency) {
      sMin = Math.max(CLASS_START_MINUTES, Math.min(CLASS_END_MINUTES - 5, sMin));
      eMin = Math.min(CLASS_END_MINUTES, Math.max(sMin + 15, eMin));
    }
    return {
      date: initDate,
      startTime: minutesToTimeInputValue(sMin),
      endTime: minutesToTimeInputValue(eMin),
    };
  })();

  const [mode, setMode] = useState<'CANCEL' | 'RESCHEDULE'>(initialMode);
  const [cancelReason, setCancelReason] = useState('');
  const [date, setDate] = useState(initialParsed.date);
  const [startSlotId, setStartSlotId] = useState(
    TIME_SLOTS.some((s) => s.id === meeting.startSlotId) ? meeting.startSlotId : 'S2'
  );
  const [endSlotId, setEndSlotId] = useState(
    meeting.slotIds.length > 0 && TIME_SLOTS.some((s) => s.id === meeting.slotIds[meeting.slotIds.length - 1])
      ? meeting.slotIds[meeting.slotIds.length - 1]
      : TIME_SLOTS.some((s) => s.id === meeting.startSlotId)
        ? meeting.startSlotId
        : 'S2'
  );
  const [startTime, setStartTime] = useState(initialParsed.startTime);
  const [endTime, setEndTime] = useState(initialParsed.endTime);
  const [venue, setVenue] = useState(meeting.venue);
  const [rescheduleReason, setRescheduleReason] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isTodaySelected = date === todayStr;
  const minStartTime = isEmergency
    ? isTodaySelected
      ? minutesToTimeInputValue(Math.max(CLASS_START_MINUTES, nowMins))
      : minutesToTimeInputValue(CLASS_START_MINUTES)
    : isTodaySelected
      ? minutesToTimeInputValue(nowMins)
      : undefined;
  const parsedStart = parseTimeToMinutes(startTime);
  const parsedEnd = parseTimeToMinutes(endTime);

  const dateCheck = validateFutureOrTodayDate(date, now);
  const displayDay = isValidIsoDate(date) ? getCalendarDayName(date) : 'Invalid Date';

  const emergencyTimeValidation =
    isEmergency && parsedStart !== null && parsedEnd !== null
      ? validateEmergencyMeetingDateTime(date, parsedStart, parsedEnd, now)
      : isEmergency
        ? {
            allowed: false,
            message: 'Please select a valid start and end time.',
            reason: 'INVALID_TIME' as const,
          }
        : null;

  const canSubmitReschedule = isEmergency
    ? Boolean(emergencyTimeValidation?.allowed)
    : dateCheck.valid && !dateCheck.isHoliday && getSlotIndex(endSlotId) >= getSlotIndex(startSlotId);

  const handleConfirmCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanReason = cancelReason.trim();
    if (!cleanReason) {
      setErrorMsg('Please enter a mandatory cancellation reason.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    const res = await cancelGroupMeeting(meeting.id, cleanReason);
    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.message);
      return;
    }
    onSuccess(res.message);
  };

  const handleConfirmReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    const liveNow = new Date();

    if (isEmergency) {
      const sMin = parseTimeToMinutes(startTime);
      const eMin = parseTimeToMinutes(endTime);
      if (sMin === null || eMin === null) {
        setErrorMsg('Please select a valid start and end time.');
        return;
      }
      const check = validateEmergencyMeetingDateTime(date, sMin, eMin, liveNow);
      if (!check.allowed) {
        setNow(liveNow);
        setErrorMsg(check.message);
        return;
      }
      setSubmitting(true);
      setErrorMsg(null);
      const res = await rescheduleGroupMeeting(meeting.id, {
        date,
        startMinutes: sMin,
        endMinutes: eMin,
        venue: venue.trim() || meeting.venue,
        reason: rescheduleReason.trim() || undefined,
      });
      setSubmitting(false);
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      onSuccess(res.message);
      return;
    }

    if (!dateCheck.valid) {
      setErrorMsg(PAST_DATE_ERROR);
      return;
    }
    if (dateCheck.isHoliday) {
      setErrorMsg(`${HOLIDAY_FACULTY_MSG}. Select a Monday–Friday date.`);
      return;
    }
    if (getSlotIndex(endSlotId) < getSlotIndex(startSlotId)) {
      setErrorMsg('End time must be equal to or after Start time.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    const res = await rescheduleGroupMeeting(meeting.id, {
      date,
      startSlotId,
      endSlotId,
      venue: venue.trim() || meeting.venue,
      reason: rescheduleReason.trim() || undefined,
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
      <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4 shadow-xl max-h-[92vh] overflow-y-auto">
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
              <h3 className="text-lg font-display font-bold text-slate-900">
                {mode === 'CANCEL'
                  ? `Cancel ${isEmergency ? 'Emergency ' : ''}Meeting`
                  : `Reschedule ${isEmergency ? 'Emergency ' : ''}Meeting`}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {meeting.title} · {meeting.day}, {formatDisplayDate(meeting.date)} ({meeting.timeRange})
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

        {/* Mode Switch */}
        <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => {
              setMode('CANCEL');
              setErrorMsg(null);
            }}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
              mode === 'CANCEL' ? 'bg-rose-700 text-white' : 'text-slate-700 hover:bg-white'
            }`}
          >
            Cancel Meeting
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('RESCHEDULE');
              setErrorMsg(null);
            }}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
              mode === 'RESCHEDULE' ? 'bg-[#0F294A] text-white' : 'text-slate-700 hover:bg-white'
            }`}
          >
            Reschedule Meeting
          </button>
        </div>

        {mode === 'CANCEL' ? (
          <form onSubmit={handleConfirmCancel} className="space-y-4">
            <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-900 space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
                <span>Confirm Meeting Cancellation</span>
              </div>
              <p>
                Cancelling &ldquo;{meeting.title}&rdquo; will release the blocked timetable slots
                for all {meeting.participantIds.length} participant(s), cancel pending reminders,
                preserve a cancellation record in history, and send a notification to every
                participant.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Cancellation Reason <span className="text-rose-600">* (Mandatory)</span>
              </label>
              <textarea
                rows={3}
                value={cancelReason}
                onChange={(e) => {
                  setCancelReason(e.target.value);
                  setErrorMsg(null);
                }}
                placeholder="e.g. Postponed to next week due to academic audit..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            {errorMsg && (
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
                disabled={submitting}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-700 hover:bg-rose-800 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <XCircle className="w-3.5 h-3.5" />
                <span>{submitting ? 'Cancelling...' : 'Confirm Cancel Meeting'}</span>
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleConfirmReschedule} noValidate className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  New Date ({displayDay})
                </label>
                <input
                  type="date"
                  min={todayStr}
                  value={date}
                  onChange={(e) => {
                    setDate(e.target.value);
                    setErrorMsg(null);
                  }}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>

              {isEmergency ? (
                <>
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
                      max={minutesToTimeInputValue(CLASS_END_MINUTES - 1)}
                      value={startTime}
                      onChange={(e) => {
                        const nextStart = e.target.value;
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
                        setErrorMsg(null);
                      }}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      End Time (Max: 04:25 PM IST)
                    </label>
                    <input
                      type="time"
                      min={startTime}
                      max={minutesToTimeInputValue(CLASS_END_MINUTES)}
                      value={endTime}
                      onChange={(e) => {
                        setEndTime(e.target.value);
                        setErrorMsg(null);
                      }}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Start Time
                    </label>
                    <select
                      value={startSlotId}
                      onChange={(e) => {
                        const nextStart = e.target.value;
                        setStartSlotId(nextStart);
                        if (getSlotIndex(endSlotId) < getSlotIndex(nextStart)) {
                          setEndSlotId(nextStart);
                        }
                        setErrorMsg(null);
                      }}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white"
                    >
                      {AVAILABILITY_INSTRUCTIONAL_SLOTS.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label.split(' – ')[0]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      End Time
                    </label>
                    <select
                      value={endSlotId}
                      onChange={(e) => {
                        setEndSlotId(e.target.value);
                        setErrorMsg(null);
                      }}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white"
                    >
                      {AVAILABILITY_INSTRUCTIONAL_SLOTS.filter(
                        (s) => getSlotIndex(s.id) >= getSlotIndex(startSlotId)
                      ).map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label.split(' – ')[1]}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}
            </div>

            {isEmergency && emergencyTimeValidation && !emergencyTimeValidation.allowed && (
              <div
                role="alert"
                className="text-xs font-semibold text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2"
              >
                {emergencyTimeValidation.message}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Venue</label>
              <input
                type="text"
                value={venue}
                onChange={(e) => setVenue(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Reschedule Note / Reason (Optional)
              </label>
              <input
                type="text"
                value={rescheduleReason}
                onChange={(e) => setRescheduleReason(e.target.value)}
                placeholder="e.g. Adjusted to avoid lab clash..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            {errorMsg && (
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
                disabled={submitting || !canSubmitReschedule}
                className="px-4 py-2 text-xs font-bold text-white bg-[#0F294A] hover:bg-[#163A66] disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <CalendarClock className="w-3.5 h-3.5" />
                <span>{submitting ? 'Rescheduling...' : 'Confirm Reschedule'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
