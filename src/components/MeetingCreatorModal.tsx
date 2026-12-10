import React, { useState } from 'react';
import { AlertTriangle, CalendarPlus, Users, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { FacultyUser } from '../types';
import {
  AVAILABILITY_INSTRUCTIONAL_SLOTS,
  formatStaffRolesBadge,
  getCalendarDayName,
  getDayOfWeekFromDate,
  getSlotIndex,
  getSlotRange,
  getTodayDateString,
  HOLIDAY_FACULTY_MSG,
  isPersonFreeForSlots,
  PAST_DATE_ERROR,
  validateFutureOrTodayDate,
} from '../utils/scheduleUtils';

interface MeetingCreatorModalProps {
  initialParticipantIds: string[];
  initialDate?: string;
  initialSlotId?: string;
  initialEndSlotId?: string;
  eligibleParticipants: FacultyUser[];
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export const MeetingCreatorModal: React.FC<MeetingCreatorModalProps> = ({
  initialParticipantIds,
  initialDate,
  initialSlotId,
  initialEndSlotId,
  eligibleParticipants,
  onClose,
  onSuccess,
}) => {
  const {
    currentUser,
    appointments,
    meetings,
    dateOverrides,
    principal,
    facultyAndHods,
    createGroupMeeting,
  } = useApp();

  const isSelfUser = (person: FacultyUser): boolean => {
    if (!currentUser) return false;
    if (person.id === currentUser.id) return true;
    const currentAuid = 'auid' in currentUser ? currentUser.auid : undefined;
    return Boolean(currentAuid && person.auid && person.auid === currentAuid);
  };

  const selectableParticipants = eligibleParticipants.filter((p) => !isSelfUser(p));
  const allowedParticipantIdSet = new Set(selectableParticipants.map((p) => p.id));

  const [title, setTitle] = useState('');
  const [purpose, setPurpose] = useState('');
  const [description, setDescription] = useState('');
  const [venue, setVenue] = useState('Main Conference Hall');
  const [date, setDate] = useState(initialDate ?? getTodayDateString());
  const [startSlotId, setStartSlotId] = useState(initialSlotId ?? 'S2');
  const [endSlotId, setEndSlotId] = useState(initialEndSlotId ?? initialSlotId ?? 'S2');
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    Array.from(new Set(initialParticipantIds)).filter(
      (id) => id !== currentUser?.id && allowedParticipantIdSet.has(id)
    )
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!currentUser) return null;

  const cleanSelectedIds = selectedIds.filter(
    (id) => id !== currentUser.id && allowedParticipantIdSet.has(id)
  );

  const dateCheck = validateFutureOrTodayDate(date);
  const displayDayName = dateCheck.valid ? dateCheck.dayName : getCalendarDayName(date);
  const day = getDayOfWeekFromDate(date);
  const slots = getSlotRange(startSlotId, endSlotId, { includeAvailabilityOnly: true }).filter(
    (s) => !s.isBreak
  );
  const slotIds = slots.map((s) => s.id);

  // Compute live conflict preview across organizer + selected participants
  const liveConflicts: string[] = [];
  if (!dateCheck.valid) {
    liveConflicts.push(PAST_DATE_ERROR);
  } else if (dateCheck.isHoliday) {
    liveConflicts.push(`${HOLIDAY_FACULTY_MSG} (Saturday and Sunday are weekly holidays).`);
  } else if (slots.length === 0) {
    liveConflicts.push('End time must be equal to or after Start time.');
  } else {
    const allIds = Array.from(new Set([currentUser.id, ...cleanSelectedIds]));
    allIds.forEach((id) => {
      const person =
        id === principal.id ? principal : facultyAndHods.find((f) => f.id === id);
      if (person) {
        const res = isPersonFreeForSlots(
          person,
          day,
          date,
          slotIds,
          appointments,
          meetings,
          dateOverrides
        );
        if (!res.free && res.reason) liveConflicts.push(res.reason);
      }
    });
  }

  const toggleParticipant = (id: string) => {
    if (id === currentUser.id || !allowedParticipantIdSet.has(id)) return;
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
    setErrorMsg(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = createGroupMeeting({
      title,
      purpose,
      description,
      participantIds: cleanSelectedIds,
      date,
      startSlotId,
      endSlotId,
      venue,
    });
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
      aria-labelledby="create-meeting-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full p-6 space-y-5 shadow-xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 id="create-meeting-title" className="text-lg font-display font-bold text-slate-900">
              Create Group Meeting
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Validates every participant’s timetable, blocks slots, and schedules automatic
              reminders.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Meeting Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Semester Lab Audit & Planning"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Meeting Purpose / Agenda
              </label>
              <input
                type="text"
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                placeholder="e.g. Coordinate internal assessment schedule"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Date ({displayDayName})
              </label>
              <input
                type="date"
                min={getTodayDateString()}
                value={date}
                onChange={(e) => {
                  setDate(e.target.value);
                  setErrorMsg(null);
                }}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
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
                onChange={(e) => setEndSlotId(e.target.value)}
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
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Venue</label>
              <input
                type="text"
                value={venue}
                onChange={(e) => setVenue(e.target.value)}
                placeholder="e.g. Conference Room A"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Optional Description
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Additional agenda notes..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {/* Participant Picker */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" />
                <span>Participants ({cleanSelectedIds.length} selected)</span>
              </label>
              <span className="text-[11px] text-slate-500">
                Click to include or remove participants
              </span>
            </div>
            <div className="max-h-40 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2 p-2.5 bg-slate-50 border border-slate-200 rounded-xl">
              {selectableParticipants.map((p) => {
                  const checked = cleanSelectedIds.includes(p.id);
                  const freeCheck =
                    slots.length > 0
                      ? isPersonFreeForSlots(
                          p,
                          day,
                          date,
                          slotIds,
                          appointments,
                          meetings,
                          dateOverrides
                        )
                      : { free: false as const, status: 'UNAVAILABLE' as const };
                  const statusLabel = freeCheck.free
                    ? 'Free'
                    : freeCheck.status === 'UNAVAILABLE'
                      ? 'Unavailable'
                      : freeCheck.status === 'HOLIDAY'
                        ? 'Holiday'
                        : 'Busy';
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => toggleParticipant(p.id)}
                      className={`p-2 rounded-lg border text-left text-xs transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                        checked
                          ? 'bg-blue-50 border-[#0F294A] text-slate-900'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-semibold truncate">{p.name}</div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {formatStaffRolesBadge(p)} · {p.department}
                        </div>
                      </div>
                      <span
                        className={`text-[10px] font-semibold shrink-0 ${
                          freeCheck.free
                            ? 'text-emerald-700'
                            : freeCheck.status === 'UNAVAILABLE'
                              ? 'text-slate-600'
                              : 'text-rose-700'
                        }`}
                      >
                        {statusLabel}
                      </span>
                    </button>
                  );
                })}
            </div>
          </div>

          {/* Live Conflict Banner */}
          {liveConflicts.length > 0 && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Scheduling Conflict Detected</span>
              </div>
              <ul className="text-xs text-amber-800 space-y-0.5 pl-5 list-disc">
                {liveConflicts.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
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
              disabled={liveConflicts.length > 0 || cleanSelectedIds.length === 0}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] hover:bg-[#163A66] disabled:opacity-50 disabled:cursor-not-allowed rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              <span>Create Meeting & Notify</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
