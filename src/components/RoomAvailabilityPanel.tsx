import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Building,
  Calendar,
  CheckCircle2,
  Clock,
  FlaskConical,
  Monitor,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CampusRoom, DayOfWeek, RoomType } from '../types';
import {
  checkRoomRangeAvailability,
  CLASS_INSTRUCTIONAL_SLOTS,
  formatDisplayDate,
  getCalendarDayName,
  getCurrentSlotId,
  getDayOfWeekFromDate,
  getRoomDaySchedule,
  getRoomSlotOccupancy,
  getSlotIndex,
  getTodayDateString,
  getWeekDates,
  getWeekStartMonday,
  hasAnyUserRole,
  HOLIDAY_CLASSES_MSG,
  PAST_DATE_ERROR,
  TIME_SLOTS,
  validateFutureOrTodayDate,
  validateRoomBookingDateTime,
} from '../utils/scheduleUtils';

interface RoomAvailabilityPanelProps {
  roomType: RoomType;
  showBookingsSection?: boolean;
  onFeedback?: (ok: boolean, message: string) => void;
}

const INSTRUCTIONAL_SLOTS = CLASS_INSTRUCTIONAL_SLOTS;

export const RoomAvailabilityPanel: React.FC<RoomAvailabilityPanelProps> = ({
  roomType,
  showBookingsSection = true,
  onFeedback,
}) => {
  const {
    currentUser,
    departments,
    rooms,
    roomBookings,
    facultyAndHods,
    principal,
    dateOverrides,
    bookRoomResource,
    cancelRoomBooking,
  } = useApp();

  const curSlot = getCurrentSlotId();
  const initialSlotId =
    curSlot && INSTRUCTIONAL_SLOTS.some((s) => s.id === curSlot) ? curSlot : 'S2';

  const [blockFilter, setBlockFilter] = useState<string>('ALL');
  const [selectedDate, setSelectedDate] = useState<string>(getTodayDateString());
  const [startSlotId, setStartSlotId] = useState<string>(initialSlotId);
  const [endSlotId, setEndSlotId] = useState<string>(initialSlotId);
  const [bookingListScope, setBookingListScope] = useState<'MINE' | 'ALL'>('MINE');

  // Booking Modal state
  const [modalRoom, setModalRoom] = useState<CampusRoom | null>(null);
  const [modalDate, setModalDate] = useState<string>(getTodayDateString());
  const [modalStartSlotId, setModalStartSlotId] = useState<string>(initialSlotId);
  const [modalEndSlotId, setModalEndSlotId] = useState<string>(initialSlotId);
  const [modalSection, setModalSection] = useState<string>('');
  const [modalPurpose, setModalPurpose] = useState<string>('');
  const [modalDescription, setModalDescription] = useState<string>('');
  const [modalError, setModalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Weekly schedule modal
  const [scheduleRoom, setScheduleRoom] = useState<CampusRoom | null>(null);

  // Local banner
  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);

  // Live clock to enforce official college working hours automatically for today
  const [now, setNow] = useState<Date>(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 15000);
    return () => window.clearInterval(timer);
  }, []);

  const todayStr = getTodayDateString(now);

  const isLab = roomType === 'LAB';
  const resourceNoun = isLab ? 'Laboratory' : 'Classroom';
  const resourcePlural = isLab ? 'Laboratories' : 'Classrooms';
  const selectedDateCheck = validateFutureOrTodayDate(selectedDate, now);
  const selectedDayDisplay = selectedDateCheck.valid
    ? selectedDateCheck.dayName
    : getCalendarDayName(selectedDate);
  const activeDay: DayOfWeek = selectedDate ? getDayOfWeekFromDate(selectedDate) : 'Monday';
  const modalDateCheck = validateFutureOrTodayDate(modalDate, now);

  const selectedStartSlotDef = INSTRUCTIONAL_SLOTS.find((s) => s.id === startSlotId);
  const selectedEndSlotDef = INSTRUCTIONAL_SLOTS.find((s) => s.id === endSlotId);
  const selectedBookingCheck = validateRoomBookingDateTime(
    selectedDate,
    selectedStartSlotDef?.startMinutes ?? 0,
    selectedEndSlotDef?.endMinutes ?? 0,
    now
  );

  const modalStartSlotDef = INSTRUCTIONAL_SLOTS.find((s) => s.id === modalStartSlotId);
  const modalEndSlotDef = INSTRUCTIONAL_SLOTS.find((s) => s.id === modalEndSlotId);
  const modalBookingCheck = validateRoomBookingDateTime(
    modalDate,
    modalStartSlotDef?.startMinutes ?? 0,
    modalEndSlotDef?.endMinutes ?? 0,
    now
  );

  const blockOptions = useMemo(() => {
    const blocks = new Set<string>();
    rooms
      .filter((r) => r.type === roomType)
      .forEach((r) => {
        blocks.add(r.block ?? `${r.department} Block`);
      });
    return Array.from(blocks).sort();
  }, [rooms, roomType]);

  const typedRooms = useMemo(() => {
    return rooms.filter((r) => {
      if (r.type !== roomType) return false;
      const roomBlock = r.block ?? `${r.department} Block`;
      if (blockFilter !== 'ALL' && roomBlock !== blockFilter) return false;
      return true;
    });
  }, [rooms, roomType, blockFilter]);

  const roomStates = useMemo(
    () =>
      typedRooms.map((room) => {
        const rangeCheck = checkRoomRangeAvailability(
          room,
          selectedDate,
          startSlotId,
          endSlotId,
          facultyAndHods,
          roomBookings,
          principal,
          dateOverrides
        );
        const daySchedule = getRoomDaySchedule(
          room,
          activeDay,
          selectedDate,
          facultyAndHods,
          roomBookings,
          principal,
          dateOverrides
        );
        return { room, rangeCheck, daySchedule };
      }),
    [
      typedRooms,
      selectedDate,
      startSlotId,
      endSlotId,
      activeDay,
      facultyAndHods,
      roomBookings,
      principal,
      dateOverrides,
    ]
  );

  if (!currentUser) return null;

  const facultyIdentifier =
    'auid' in currentUser && currentUser.auid ? currentUser.auid : currentUser.id;

  const filteredRoomStates = roomStates;

  const availableCount = roomStates.filter((r) => r.rangeCheck.available).length;
  const occupiedCount = roomStates.filter((r) => r.rangeCheck.status === 'OCCUPIED').length;
  const bookedOrMaintCount = roomStates.filter(
    (r) => r.rangeCheck.status === 'BOOKED' || r.rangeCheck.status === 'MAINTENANCE'
  ).length;

  const relevantBookings = roomBookings.filter((b) => {
    if (b.roomType !== roomType) return false;
    if (bookingListScope === 'MINE') return b.facultyId === currentUser.id;
    return b.status === 'BOOKED';
  });

  const handleStartSlotChange = (nextStart: string) => {
    setStartSlotId(nextStart);
    if (getSlotIndex(endSlotId) < getSlotIndex(nextStart)) {
      setEndSlotId(nextStart);
    }
  };

  const openBookingModal = (
    room: CampusRoom,
    dateOverride?: string,
    slotStartOverride?: string,
    slotEndOverride?: string
  ) => {
    const targetDate = dateOverride ?? selectedDate;
    const sId = slotStartOverride ?? startSlotId;
    const eId = slotEndOverride ?? (getSlotIndex(endSlotId) >= getSlotIndex(sId) ? endSlotId : sId);
    const sDef = INSTRUCTIONAL_SLOTS.find((s) => s.id === sId);
    const eDef = INSTRUCTIONAL_SLOTS.find((s) => s.id === eId);
    const freshCheck = validateRoomBookingDateTime(
      targetDate,
      sDef?.startMinutes ?? 0,
      eDef?.endMinutes ?? 0,
      new Date()
    );
    if (!freshCheck.allowed) {
      setBanner({ ok: false, text: freshCheck.message });
      onFeedback?.(false, freshCheck.message);
      return;
    }
    setModalRoom(room);
    setModalDate(targetDate);
    setModalStartSlotId(sId);
    setModalEndSlotId(eId);
    setModalSection(room.allocatedSection);
    setModalPurpose('');
    setModalDescription('');
    setModalError(null);
  };

  const modalLiveCheck = modalRoom
    ? checkRoomRangeAvailability(
        modalRoom,
        modalDate,
        modalStartSlotId,
        modalEndSlotId,
        facultyAndHods,
        roomBookings,
        principal,
        dateOverrides
      )
    : null;

  const handleConfirmBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalRoom || submitting) return;
    const freshNow = new Date();
    setNow(freshNow);
    const startDef = INSTRUCTIONAL_SLOTS.find((s) => s.id === modalStartSlotId);
    const endDef = INSTRUCTIONAL_SLOTS.find((s) => s.id === modalEndSlotId);
    const freshCheck = validateRoomBookingDateTime(
      modalDate,
      startDef?.startMinutes ?? 0,
      endDef?.endMinutes ?? 0,
      freshNow
    );
    if (!freshCheck.allowed) {
      setModalError(freshCheck.message);
      return;
    }
    setSubmitting(true);
    setModalError(null);
    try {
      const res = await bookRoomResource({
        roomId: modalRoom.id,
        date: modalDate,
        startSlotId: modalStartSlotId,
        endSlotId: modalEndSlotId,
        section: modalSection,
        purpose: modalPurpose,
        description: modalDescription,
      });
      if (!res.ok) {
        setModalError(res.message);
        return;
      }
      setBanner({ ok: true, text: res.message });
      onFeedback?.(true, res.message);
      setModalRoom(null);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelBooking = async (bookingId: string) => {
    const res = await cancelRoomBooking(bookingId);
    setBanner({ ok: res.ok, text: res.message });
    onFeedback?.(res.ok, res.message);
  };

  const startSlotDef = TIME_SLOTS.find((s) => s.id === startSlotId);
  const endSlotDef = TIME_SLOTS.find((s) => s.id === endSlotId);
  const selectedStartTime = startSlotDef ? startSlotDef.label.split(' – ')[0] : '';
  const selectedEndTime = endSlotDef ? endSlotDef.label.split(' – ')[1] : '';
  const selectedWindowLabel =
    selectedStartTime && selectedEndTime ? `${selectedStartTime} – ${selectedEndTime}` : '';

  return (
    <div className="space-y-6">
      {/* Filter & Availability Checker Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-display font-bold text-slate-900">
              {resourceNoun} Availability
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isLab
                ? 'Displays scheduled practical sessions and live laboratory reservations by date, time slot, and department.'
                : 'Displays scheduled classes and live classroom reservations by date, time slot, and department.'}
            </p>
          </div>
          {selectedWindowLabel && (
            <div className="text-xs font-mono font-semibold text-[#0F294A] bg-blue-50 border border-blue-200 px-3 py-1.5 rounded-lg self-start md:self-center tabular-nums">
              {selectedDayDisplay}, {selectedDate} · {selectedWindowLabel}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Select Block</label>
            <select
              value={blockFilter}
              onChange={(e) => setBlockFilter(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="ALL">All Blocks ({blockOptions.length})</option>
              {blockOptions.map((blk) => (
                <option key={blk} value={blk}>
                  {blk}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Date ({selectedDayDisplay})
            </label>
            <input
              type="date"
              min={getTodayDateString()}
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg tabular-nums"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Start Time</label>
            <select
              value={startSlotId}
              onChange={(e) => handleStartSlotChange(e.target.value)}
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
            <label className="block text-xs font-medium text-slate-700 mb-1">End Time</label>
            <select
              value={endSlotId}
              onChange={(e) => setEndSlotId(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white"
            >
              {INSTRUCTIONAL_SLOTS.filter(
                (s) => getSlotIndex(s.id) >= getSlotIndex(startSlotId)
              ).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label.split(' – ')[1]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Working Hours, Date Validation & Weekend Holiday Alerts */}
        {selectedDateCheck.valid && !selectedDateCheck.isHoliday && !selectedBookingCheck.allowed && (
          <div
            role="alert"
            className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs font-semibold text-rose-800 flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 text-rose-700 shrink-0" />
            <span>{selectedBookingCheck.message}</span>
          </div>
        )}
        {!selectedDateCheck.valid && (
          <div
            role="alert"
            className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs font-semibold text-rose-800 flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 text-rose-700 shrink-0" />
            <span>{PAST_DATE_ERROR}</span>
          </div>
        )}
        {selectedDateCheck.valid && selectedDateCheck.isHoliday && (
          <div
            role="status"
            className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg text-xs font-semibold text-amber-900 flex flex-wrap items-center justify-between gap-2"
          >
            <span>
              {HOLIDAY_CLASSES_MSG} ({selectedDayDisplay}, {selectedDate})
            </span>
            <span className="font-normal text-amber-800">
              Saturday and Sunday are weekly holidays. Select Monday–Friday (08:45 AM – 04:25 PM IST) to view schedules or book.
            </span>
          </div>
        )}

        {/* Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
          <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
            <div className="text-[11px] text-slate-500">Total {resourcePlural}</div>
            <div className="text-lg font-display font-bold text-slate-900 tabular-nums">
              {roomStates.length}
            </div>
          </div>
          <div className="bg-emerald-50/70 border border-emerald-200 rounded-lg px-3.5 py-2.5">
            <div className="text-[11px] text-emerald-800">Available</div>
            <div className="text-lg font-display font-bold text-emerald-700 tabular-nums">
              {availableCount}
            </div>
          </div>
          <div className="bg-blue-50/70 border border-blue-200 rounded-lg px-3.5 py-2.5">
            <div className="text-[11px] text-blue-800">
              {isLab ? 'Occupied (Practical Session)' : 'Occupied (Scheduled Class)'}
            </div>
            <div className="text-lg font-display font-bold text-blue-800 tabular-nums">
              {occupiedCount}
            </div>
          </div>
          <div className="bg-amber-50/70 border border-amber-200 rounded-lg px-3.5 py-2.5">
            <div className="text-[11px] text-amber-800">Booked / Maintenance</div>
            <div className="text-lg font-display font-bold text-amber-800 tabular-nums">
              {bookedOrMaintCount}
            </div>
          </div>
        </div>
      </div>

      {banner && (
        <div
          className={`text-xs font-medium px-4 py-3 rounded-xl border flex items-center justify-between gap-3 ${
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
          <button type="button" onClick={() => setBanner(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Room / Lab Cards */}
      {filteredRoomStates.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-1">
          <div className="text-sm font-semibold text-slate-900">
            No {resourcePlural.toLowerCase()} match your filters
          </div>
          <p className="text-xs text-slate-500">
            Try selecting a different block, date, or time slot.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          {filteredRoomStates.map(({ room, rangeCheck, daySchedule }) => {
            const bookedByMe =
              rangeCheck.status === 'BOOKED' &&
              rangeCheck.occupancy?.facultyId === currentUser.id &&
              rangeCheck.occupancy?.bookingId;

            const badgeStyle =
              rangeCheck.status === 'AVAILABLE'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : rangeCheck.status === 'HOLIDAY'
                  ? 'bg-amber-50 text-amber-900 border-amber-200'
                  : rangeCheck.status === 'OCCUPIED'
                    ? 'bg-blue-50 text-blue-800 border-blue-200'
                    : rangeCheck.status === 'BOOKED'
                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                      : 'bg-rose-50 text-rose-800 border-rose-200';

            const badgeLabel =
              rangeCheck.status === 'AVAILABLE'
                ? rangeCheck.wasClassCancelled
                  ? isLab
                    ? 'LAB CANCELLED · AVAILABLE'
                    : 'CLASS CANCELLED · AVAILABLE'
                  : 'AVAILABLE'
                : rangeCheck.status === 'HOLIDAY'
                  ? 'HOLIDAY'
                  : rangeCheck.status === 'OCCUPIED'
                    ? isLab
                      ? 'LAB ONGOING'
                      : 'CLASS ONGOING'
                    : rangeCheck.status === 'BOOKED'
                      ? 'BOOKED'
                      : 'MAINTENANCE';

            const roomBlock = room.block ?? `${room.department} Block`;

            const scheduledPracticals = isLab
              ? daySchedule.filter((entry) => entry.occupancy.status === 'OCCUPIED')
              : [];

            return (
              <div
                key={room.id}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3.5">
                  {/* Top Info */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                        <span className="font-mono font-bold text-[#0F294A]">
                          {room.roomNumber}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{roomBlock}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          Section: <strong className="text-slate-800">{room.allocatedSection}</strong>
                        </span>
                      </div>
                      <h3 className="text-base font-display font-bold text-slate-900 mt-1">
                        {room.name}
                      </h3>
                    </div>
                    <span
                      className={`text-[11px] font-semibold px-2.5 py-1 rounded-md border shrink-0 whitespace-nowrap ${badgeStyle}`}
                    >
                      {badgeLabel}
                    </span>
                  </div>

                  {/* Metadata Grid: Number, Block, Section, Date, Start/End Time, Status */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs">
                    <div>
                      <div className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">
                        {isLab ? 'Laboratory ID' : 'Classroom ID'}
                      </div>
                      <div className="font-mono font-semibold text-slate-900 mt-0.5">
                        {room.roomNumber}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">
                        Block / Dept
                      </div>
                      <div className="font-semibold text-slate-900 mt-0.5">
                        {roomBlock} ({room.department})
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">
                        Allocated Section
                      </div>
                      <div className="font-semibold text-slate-900 mt-0.5">
                        {room.allocatedSection}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">
                        Date
                      </div>
                      <div className="font-mono text-slate-800 mt-0.5 tabular-nums">
                        {selectedDate} ({selectedDayDisplay.slice(0, 3)})
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">
                        Start – End Time
                      </div>
                      <div className="font-mono text-slate-800 mt-0.5 tabular-nums">
                        {selectedStartTime} – {selectedEndTime}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">
                        Status
                      </div>
                      <div className="font-semibold text-slate-900 mt-0.5">
                        {badgeLabel}
                        {rangeCheck.status === 'BOOKED' && rangeCheck.occupancy?.facultyName && (
                          <span className="block text-[10px] font-normal text-slate-600">
                            {bookedByMe
                              ? 'Booked by You'
                              : `Booked by ${rangeCheck.occupancy.facultyName}`}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Capacity & Equipment */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                      <Users className="w-3.5 h-3.5 text-slate-400" />
                      <span>Capacity: {room.capacity}</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Building className="w-3.5 h-3.5 text-slate-400" />
                      <span>{roomBlock}</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Monitor className="w-3.5 h-3.5 text-slate-400" />
                      <span className="truncate max-w-xs">{room.equipment.join(' · ')}</span>
                    </span>
                  </div>

                  {/* Scheduled Practical Sessions summary for Labs */}
                  {isLab && (
                    <div className="bg-blue-50/50 border border-blue-100 rounded-lg p-3 space-y-1.5">
                      <div className="text-[11px] font-semibold text-blue-950 flex items-center gap-1.5">
                        <FlaskConical className="w-3.5 h-3.5 text-blue-700" />
                        <span>Scheduled Practical Sessions ({selectedDayDisplay})</span>
                      </div>
                      {selectedDateCheck.isHoliday || !selectedDateCheck.valid ? (
                        <p className="text-[11px] text-amber-800 font-medium">
                          {selectedDateCheck.valid ? HOLIDAY_CLASSES_MSG : PAST_DATE_ERROR}
                        </p>
                      ) : scheduledPracticals.length === 0 ? (
                        <p className="text-[11px] text-slate-500">
                          No regular practical sessions scheduled on {selectedDayDisplay}.
                        </p>
                      ) : (
                        <div className="space-y-1">
                          {scheduledPracticals.map(({ slot, occupancy }) => (
                            <div
                              key={slot.id}
                              className="text-[11px] text-slate-700 flex flex-wrap items-center justify-between gap-2 bg-white/80 border border-blue-100 rounded px-2.5 py-1"
                            >
                              <span className="font-semibold text-slate-900">
                                {occupancy.title} ({occupancy.section ?? room.allocatedSection})
                              </span>
                              <span className="font-mono text-blue-800 tabular-nums">
                                {slot.shortLabel} · {occupancy.facultyName}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Selected Window Status Detail */}
                  {!rangeCheck.available && rangeCheck.reason && (
                    <div className="text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-700">
                      <span className="font-semibold text-slate-900">Selected Time Slot: </span>
                      {rangeCheck.reason}
                    </div>
                  )}

                  {/* Day Schedule Strip */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
                      <span>
                        {selectedDayDisplay} Schedule ({formatDisplayDate(selectedDate)})
                      </span>
                      <span className="text-slate-400 font-normal">
                        {selectedDateCheck.isHoliday
                          ? 'Weekly Holiday'
                          : !selectedDateCheck.valid
                            ? 'Invalid Date'
                            : selectedBookingCheck.reason === 'ENDED_TODAY'
                              ? 'After Working Hours'
                              : 'Click an available period to book'}
                      </span>
                    </div>
                    {!selectedDateCheck.valid ? (
                      <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800 font-medium">
                        {PAST_DATE_ERROR}
                      </div>
                    ) : selectedDateCheck.isHoliday ? (
                      <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 font-medium text-center">
                        {HOLIDAY_CLASSES_MSG}
                      </div>
                    ) : (
                      <div className="grid grid-cols-3 gap-1.5">
                        {daySchedule.map(({ slot, occupancy }) => {
                          const isFree = occupancy.status === 'AVAILABLE';
                          const isBooked = occupancy.status === 'BOOKED';
                          const isOccupied = occupancy.status === 'OCCUPIED';
                          const slotCheck = validateRoomBookingDateTime(
                            selectedDate,
                            slot.startMinutes,
                            slot.endMinutes,
                            now
                          );
                          const canBookSlot = isFree && slotCheck.allowed;
                          const slotStyle = isFree
                            ? canBookSlot
                              ? 'bg-emerald-50/80 border-emerald-200 text-emerald-900 hover:border-emerald-400 cursor-pointer'
                              : 'bg-emerald-50/60 border-emerald-200/70 text-emerald-900/70 cursor-not-allowed'
                            : isOccupied
                              ? 'bg-blue-50/80 border-blue-200 text-blue-900 cursor-default'
                              : isBooked
                                ? 'bg-amber-50/80 border-amber-200 text-amber-900 cursor-default'
                                : 'bg-rose-50 border-rose-200 text-rose-800 cursor-default';
                          return (
                            <button
                              key={slot.id}
                              type="button"
                              disabled={!canBookSlot}
                              onClick={() => {
                                if (canBookSlot) openBookingModal(room, selectedDate, slot.id, slot.id);
                              }}
                              title={
                                canBookSlot
                                  ? `Book ${room.roomNumber} for ${slot.label}`
                                  : isFree
                                    ? slotCheck.message
                                    : `${occupancy.title ?? occupancy.status}${occupancy.facultyName ? ` · ${occupancy.facultyName}` : ''}`
                              }
                              className={`text-left p-2 rounded-lg border transition-colors ${slotStyle}`}
                            >
                              <div className="text-[10px] font-mono opacity-80 tabular-nums truncate">
                                {slot.shortLabel}
                              </div>
                              <div className="text-[11px] font-semibold truncate mt-0.5">
                                {isFree
                                  ? occupancy.wasClassCancelled
                                    ? isLab
                                      ? 'Lab Cancelled (Free)'
                                      : 'Class Cancelled (Free)'
                                    : 'Available'
                                  : isOccupied
                                    ? occupancy.title || (isLab ? 'Lab Ongoing' : 'Class Ongoing')
                                    : isBooked
                                      ? `Booked · ${occupancy.facultyName?.split(' ').slice(-1)[0] ?? 'Faculty'}`
                                      : 'Maintenance'}
                              </div>
                              {!isFree && occupancy.section && (
                                <div className="text-[10px] opacity-75 truncate">
                                  {occupancy.section}
                                </div>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* Card Actions */}
                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setScheduleRoom(room)}
                    className="flex-1 py-2 px-3 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                  >
                    Weekly Schedule
                  </button>

                  {bookedByMe && rangeCheck.occupancy?.bookingId ? (
                    <button
                      type="button"
                      onClick={() => void handleCancelBooking(rangeCheck.occupancy!.bookingId!)}
                      className="flex-1 py-2 px-3 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Cancel My Booking</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!rangeCheck.available || !selectedBookingCheck.allowed}
                      title={!selectedBookingCheck.allowed ? selectedBookingCheck.message : undefined}
                      onClick={() => openBookingModal(room)}
                      className="flex-1 py-2 px-3 text-xs font-semibold text-white bg-[#0F294A] hover:bg-[#163A66] disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed rounded-lg transition-colors cursor-pointer"
                    >
                      {rangeCheck.available
                        ? `Book ${resourceNoun}`
                        : rangeCheck.status === 'BOOKED'
                          ? 'Unavailable (Booked)'
                          : rangeCheck.status === 'OCCUPIED'
                            ? 'Unavailable (Occupied)'
                            : 'Unavailable'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Optional Resource-Type Bookings List (shown when showBookingsSection is true) */}
      {showBookingsSection && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-display font-bold text-slate-900">
                {resourceNoun} Bookings
              </h3>
              <p className="text-xs text-slate-500">
                View active reservations and cancel your bookings to release the{' '}
                {resourceNoun.toLowerCase()} immediately.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
              <button
                type="button"
                onClick={() => setBookingListScope('MINE')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                  bookingListScope === 'MINE'
                    ? 'bg-[#0F294A] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                My Bookings
              </button>
              <button
                type="button"
                onClick={() => setBookingListScope('ALL')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                  bookingListScope === 'ALL'
                    ? 'bg-[#0F294A] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All Active Bookings
              </button>
            </div>
          </div>

          {relevantBookings.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg">
              {bookingListScope === 'MINE'
                ? `You have no ${resourceNoun.toLowerCase()} bookings yet.`
                : `No active ${resourceNoun.toLowerCase()} bookings across departments.`}
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {relevantBookings.map((b) => {
                const canCancel =
                  b.status === 'BOOKED' &&
                  (b.facultyId === currentUser.id ||
                    hasAnyUserRole(currentUser, ['HOD', 'PRINCIPAL']));
                return (
                  <div
                    key={b.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-[#0F294A]">{b.roomNumber}</span>
                        <span className="font-semibold text-slate-900">{b.roomName}</span>
                        <span className="text-slate-300">·</span>
                        <span className="text-slate-600">Section: {b.section}</span>
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
                            b.status === 'BOOKED'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          {b.status === 'BOOKED' ? 'Booked' : 'Cancelled'}
                        </span>
                      </div>
                      <div className="text-xs font-mono text-slate-600 tabular-nums flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          <span>
                            {b.day}, {b.date}
                          </span>
                        </span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                          <span>{b.timeRange}</span>
                        </span>
                      </div>
                      <p className="text-xs text-slate-700">
                        Purpose: {b.purpose} · Reserved by{' '}
                        <span className="font-medium text-slate-900">{b.facultyName}</span>
                      </p>
                    </div>

                    {canCancel && (
                      <button
                        type="button"
                        onClick={() => void handleCancelBooking(b.id)}
                        className="px-3.5 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg inline-flex items-center gap-1.5 self-start sm:self-center shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Cancel Booking</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Book Classroom / Laboratory Modal */}
      {modalRoom && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4 shadow-xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4 className="text-base font-display font-bold text-slate-900">
                  Book {resourceNoun} · {modalRoom.roomNumber}
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  {modalRoom.name} · {modalRoom.department} · Capacity {modalRoom.capacity}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalRoom(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleConfirmBooking(e)} className="space-y-3.5">
              {/* Auto-filled Faculty & Resource Summary */}
              <div className="grid grid-cols-2 gap-2.5 bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs">
                <div>
                  <span className="block text-[10px] uppercase text-slate-400 font-semibold">
                    Faculty Name
                  </span>
                  <span className="font-semibold text-slate-900">{currentUser.name}</span>
                </div>
                <div>
                  <span className="block text-[10px] uppercase text-slate-400 font-semibold">
                    Faculty ID
                  </span>
                  <span className="font-mono font-semibold text-[#0F294A]">
                    {facultyIdentifier}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] uppercase text-slate-400 font-semibold">
                    Block Name
                  </span>
                  <span className="font-semibold text-slate-900">
                    {modalRoom.block ?? `${modalRoom.department} Block`}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] uppercase text-slate-400 font-semibold">
                    {isLab ? 'Laboratory ID' : 'Classroom ID'}
                  </span>
                  <span className="font-mono font-semibold text-slate-900">
                    {modalRoom.roomNumber}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Date ({modalDateCheck.valid ? modalDateCheck.dayName : getCalendarDayName(modalDate)})
                  </label>
                  <input
                    type="date"
                    min={getTodayDateString()}
                    value={modalDate}
                    onChange={(e) => {
                      setModalDate(e.target.value);
                      setModalError(null);
                    }}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Start Time
                  </label>
                  <select
                    value={modalStartSlotId}
                    onChange={(e) => {
                      const nextStart = e.target.value;
                      setModalStartSlotId(nextStart);
                      if (getSlotIndex(modalEndSlotId) < getSlotIndex(nextStart)) {
                        setModalEndSlotId(nextStart);
                      }
                      setModalError(null);
                    }}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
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
                    End Time
                  </label>
                  <select
                    value={modalEndSlotId}
                    onChange={(e) => {
                      setModalEndSlotId(e.target.value);
                      setModalError(null);
                    }}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                  >
                    {INSTRUCTIONAL_SLOTS.filter(
                      (s) => getSlotIndex(s.id) >= getSlotIndex(modalStartSlotId)
                    ).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label.split(' – ')[1]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {modalLiveCheck && (
                <div
                  className={`text-xs px-3 py-2 rounded-lg border flex items-start gap-2 ${
                    modalLiveCheck.available
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-rose-50 border-rose-200 text-rose-900'
                  }`}
                >
                  {modalLiveCheck.available ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                  )}
                  <span>
                    {modalLiveCheck.available
                      ? `Available on ${getDayOfWeekFromDate(modalDate)}, ${modalDate} (${modalLiveCheck.timeRange}). Confirming will lock this time slot.`
                      : modalLiveCheck.status === 'BOOKED'
                        ? isLab
                          ? `Sorry, this laboratory has already been booked for the selected time. (${modalLiveCheck.reason ?? ''})`
                          : `Sorry, this classroom has already been booked for the selected time. (${modalLiveCheck.reason ?? ''})`
                        : `This ${resourceNoun.toLowerCase()} is unavailable for the selected time slot. ${modalLiveCheck.reason ?? ''}`}
                  </span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Target Section / Batch
                </label>
                <input
                  type="text"
                  value={modalSection}
                  onChange={(e) => setModalSection(e.target.value)}
                  placeholder={`e.g. ${modalRoom.allocatedSection}`}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Purpose <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  value={modalPurpose}
                  onChange={(e) => {
                    setModalPurpose(e.target.value);
                    setModalError(null);
                  }}
                  placeholder={
                    isLab
                      ? 'e.g. Extra Practical Session / Mini Project Evaluation'
                      : 'e.g. Remedial Class / Guest Lecture / Project Review'
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Description (Optional)
                </label>
                <textarea
                  rows={2}
                  value={modalDescription}
                  onChange={(e) => setModalDescription(e.target.value)}
                  placeholder="Optional setup requirements or student batch instructions..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>

              {modalDateCheck.valid && !modalDateCheck.isHoliday && !modalBookingCheck.allowed && (
                <div
                  role="alert"
                  className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 text-rose-700 shrink-0" />
                  <span>{modalBookingCheck.message}</span>
                </div>
              )}

              {modalError && (
                <div
                  role="alert"
                  className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2"
                >
                  {modalError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalRoom(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    submitting ||
                    !modalBookingCheck.allowed ||
                    !modalDateCheck.valid ||
                    modalDateCheck.isHoliday ||
                    (modalLiveCheck ? !modalLiveCheck.available : false)
                  }
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] hover:bg-[#163A66] disabled:opacity-45 disabled:cursor-not-allowed rounded-lg cursor-pointer"
                >
                  {submitting ? 'Saving...' : `Book ${resourceNoun}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Weekly Schedule Modal */}
      {scheduleRoom && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-5xl w-full p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h4 className="text-base font-display font-bold text-slate-900">
                  Weekly Schedule · {scheduleRoom.roomNumber} ({scheduleRoom.name})
                </h4>
                <p className="text-xs text-slate-500">
                  Allocated Section: {scheduleRoom.allocatedSection} · Monday–Friday (08:45 AM –
                  04:25 PM IST). Saturday &amp; Sunday: {HOLIDAY_CLASSES_MSG}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setScheduleRoom(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full border-collapse min-w-[850px] text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200">
                    <th className="p-2.5 text-left font-semibold text-slate-700 border-r border-slate-200">
                      Day
                    </th>
                    {INSTRUCTIONAL_SLOTS.map((s) => (
                      <th
                        key={s.id}
                        className="p-2 text-center font-mono text-[11px] text-slate-600 border-r border-slate-200 last:border-r-0"
                      >
                        {s.shortLabel}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {getWeekDates(getWeekStartMonday(selectedDate || todayStr)).map((col) => {
                    const d = col.day;
                    const dayDate = col.date;
                    const isPastDay = dayDate < todayStr;
                    return (
                      <tr key={d}>
                        <td className="p-2.5 font-semibold text-slate-900 border-r border-slate-200">
                          <div className="flex items-center gap-1.5">
                            <span>{d}</span>
                            {dayDate === todayStr && (
                              <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-[#0F294A] text-white">
                                Today
                              </span>
                            )}
                            {isPastDay && (
                              <span className="text-[9px] font-semibold uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">
                                Past
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400 font-normal">
                            {dayDate}
                          </div>
                        </td>
                        {INSTRUCTIONAL_SLOTS.map((s) => {
                          const occ = getRoomSlotOccupancy(
                            scheduleRoom,
                            d,
                            dayDate,
                            s.id,
                            facultyAndHods,
                            roomBookings,
                            principal,
                            dateOverrides
                          );
                          const isFree = occ.status === 'AVAILABLE';
                          const cellCheck = validateRoomBookingDateTime(
                            dayDate,
                            s.startMinutes,
                            s.endMinutes,
                            now
                          );
                          const canBookCell = isFree && !isPastDay && cellCheck.allowed;
                          const cellClass =
                            occ.status === 'AVAILABLE'
                              ? canBookCell
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:border-emerald-400 cursor-pointer'
                                : 'bg-emerald-50/60 text-emerald-800/70 border-emerald-200/70 cursor-not-allowed'
                              : occ.status === 'OCCUPIED'
                                ? 'bg-blue-50 text-blue-800 border-blue-200 cursor-default'
                                : occ.status === 'BOOKED'
                                  ? 'bg-amber-50 text-amber-800 border-amber-200 cursor-default'
                                  : 'bg-rose-50 text-rose-800 border-rose-200 cursor-default';
                          return (
                            <td
                              key={s.id}
                              className="p-1.5 border-r border-slate-200 last:border-r-0 text-center align-top"
                            >
                              <button
                                type="button"
                                disabled={!canBookCell}
                                onClick={() => {
                                  if (canBookCell) {
                                    setScheduleRoom(null);
                                    openBookingModal(scheduleRoom, dayDate, s.id, s.id);
                                  }
                                }}
                                title={
                                  canBookCell
                                    ? `Click to book ${scheduleRoom.roomNumber} on ${d} (${s.shortLabel})`
                                    : isFree && isPastDay
                                      ? `${d} (${dayDate}) is in the past`
                                      : isFree
                                        ? cellCheck.message
                                        : `${occ.title ?? occ.status}${occ.facultyName ? ` · ${occ.facultyName}` : ''}`
                                }
                                className={`w-full py-1.5 px-1.5 rounded border text-[10px] font-semibold ${cellClass}`}
                              >
                                <div className="truncate">
                                  {isFree
                                    ? occ.wasClassCancelled
                                      ? isLab
                                        ? 'Lab Cancelled'
                                        : 'Class Cancelled'
                                      : 'Available'
                                    : occ.status === 'OCCUPIED'
                                      ? occ.title ?? 'Ongoing'
                                      : occ.status === 'BOOKED'
                                        ? 'Booked'
                                        : 'Maint.'}
                                </div>
                                {!isFree && occ.section && (
                                  <div className="text-[9px] font-normal opacity-80 truncate">
                                    {occ.section}
                                  </div>
                                )}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
