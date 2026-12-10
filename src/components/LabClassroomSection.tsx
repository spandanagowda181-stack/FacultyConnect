import React, { useState } from 'react';
import { Building, Check, Monitor, Trash2, Users, Wrench, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CampusRoom, DayOfWeek, RoomStatus, RoomType } from '../types';
import {
  checkRoomRangeAvailability,
  CLASS_INSTRUCTIONAL_SLOTS,
  DAYS_OF_WEEK,
  getCalendarDayName,
  getCurrentDayName,
  getCurrentSlotId,
  getDayOfWeekFromDate,
  getNextDateForDay,
  getRoomSlotOccupancy,
  getTodayDateString,
  hasAnyUserRole,
  hasUserRole,
  HOLIDAY_CLASSES_MSG,
  PAST_DATE_ERROR,
  TIME_SLOTS,
  validateFutureOrTodayDate,
} from '../utils/scheduleUtils';

const STATUS_STYLE: Record<RoomStatus | 'HOLIDAY', { label: string; badge: string }> = {
  FREE: { label: 'Available', badge: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  OCCUPIED: { label: 'Occupied', badge: 'bg-blue-50 text-blue-800 border-blue-200' },
  MAINTENANCE: { label: 'Under Maintenance', badge: 'bg-rose-50 text-rose-800 border-rose-200' },
  RESERVED: { label: 'Booked', badge: 'bg-amber-50 text-amber-800 border-amber-200' },
  HOLIDAY: { label: 'Holiday', badge: 'bg-amber-50 text-amber-900 border-amber-200' },
};

const INSTRUCTIONAL_SLOTS = CLASS_INSTRUCTIONAL_SLOTS;

export const LabClassroomSection: React.FC = () => {
  const {
    currentUser,
    departments,
    rooms,
    roomBookings,
    roomRequests,
    facultyAndHods,
    principal,
    dateOverrides,
    bookRoomResource,
    cancelRoomBooking,
    reviewRoomRequest,
    updateRoomStatus,
  } = useApp();

  const curSlot = getCurrentSlotId();
  const initialSlotId =
    curSlot && INSTRUCTIONAL_SLOTS.some((s) => s.id === curSlot) ? curSlot : 'S2';

  const [deptFilter, setDeptFilter] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<'ALL' | RoomType>('ALL');
  const [selectedDate, setSelectedDate] = useState<string>(getTodayDateString());
  const [selectedSlotId, setSelectedSlotId] = useState<string>(initialSlotId);

  const [bookingRoom, setBookingRoom] = useState<CampusRoom | null>(null);
  const [scheduleRoom, setScheduleRoom] = useState<CampusRoom | null>(null);
  const [section, setSection] = useState('');
  const [reason, setReason] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});

  if (!currentUser) return null;

  const canManageRooms = hasAnyUserRole(currentUser, ['HOD', 'PRINCIPAL']);
  const canBookRoom = hasAnyUserRole(currentUser, ['FACULTY', 'HOD', 'PRINCIPAL']);

  const dateCheck = validateFutureOrTodayDate(selectedDate);
  const selectedDayDisplay = dateCheck.valid
    ? dateCheck.dayName
    : getCalendarDayName(selectedDate);
  const activeDay: DayOfWeek = selectedDate
    ? getDayOfWeekFromDate(selectedDate)
    : getCurrentDayName();

  const filteredRooms = rooms.filter((r) => {
    if (deptFilter !== 'ALL' && r.department !== deptFilter) return false;
    if (typeFilter !== 'ALL' && r.type !== typeFilter) return false;
    return true;
  });

  const visibleRequests = roomRequests.filter((req) => {
    if (hasUserRole(currentUser, 'PRINCIPAL')) return true;
    if (hasUserRole(currentUser, 'HOD') && 'department' in currentUser) {
      return req.department === currentUser.department;
    }
    return req.requesterId === currentUser.id;
  });

  const activeBookings = roomBookings.filter((b) => {
    if (b.status !== 'BOOKED') return false;
    if (hasUserRole(currentUser, 'HOD') && 'department' in currentUser) {
      return b.department === currentUser.department;
    }
    return true;
  });

  const handleBookSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookingRoom) return;
    const res = await bookRoomResource({
      roomId: bookingRoom.id,
      date: selectedDate,
      startSlotId: selectedSlotId,
      endSlotId: selectedSlotId,
      section: section || bookingRoom.allocatedSection,
      purpose: reason,
    });
    setFeedback({ ok: res.ok, text: res.message });
    if (res.ok) {
      setBookingRoom(null);
      setReason('');
      setSection('');
    }
  };

  return (
    <div className="space-y-6">
      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-display font-bold text-slate-900">
              Lab & Classroom Availability
            </h2>
            <p className="text-xs text-slate-500">
              Live room schedules derived from department timetables and faculty bookings.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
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

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Room Type</label>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'ALL' | RoomType)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="ALL">Labs & Classrooms</option>
              <option value="LAB">Laboratories Only</option>
              <option value="CLASSROOM">Classrooms Only</option>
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
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Time Slot</label>
            <select
              value={selectedSlotId}
              onChange={(e) => setSelectedSlotId(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white"
            >
              {INSTRUCTIONAL_SLOTS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.shortLabel}
                </option>
              ))}
            </select>
          </div>
        </div>

        {!dateCheck.valid && (
          <div
            role="alert"
            className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs font-semibold text-rose-800"
          >
            {PAST_DATE_ERROR}
          </div>
        )}
        {dateCheck.valid && dateCheck.isHoliday && (
          <div
            role="status"
            className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs font-semibold text-amber-900"
          >
            {HOLIDAY_CLASSES_MSG} ({selectedDayDisplay}, {selectedDate}). Regular schedules run Monday–Friday (08:45 AM – 04:25 PM IST).
          </div>
        )}
      </div>

      {feedback && (
        <div
          className={`text-xs font-medium px-4 py-3 rounded-xl border flex items-center justify-between ${
            feedback.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Room Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filteredRooms.map((room) => {
          const rangeCheck = checkRoomRangeAvailability(
            room,
            selectedDate,
            selectedSlotId,
            selectedSlotId,
            facultyAndHods,
            roomBookings,
            principal,
            dateOverrides
          );
          const mappedStatus: RoomStatus | 'HOLIDAY' =
            rangeCheck.status === 'AVAILABLE'
              ? 'FREE'
              : rangeCheck.status === 'BOOKED'
                ? 'RESERVED'
                : rangeCheck.status;
          const statusMeta = STATUS_STYLE[mappedStatus];

          return (
            <div
              key={room.id}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs text-slate-500 font-medium">
                      {room.department} · {room.type === 'LAB' ? 'Laboratory' : 'Classroom'} ·{' '}
                      <span className="font-mono">{room.roomNumber}</span>
                    </div>
                    <h3 className="text-base font-display font-bold text-slate-900 mt-0.5">
                      {room.name}
                    </h3>
                    <div className="text-xs text-slate-600 mt-0.5">
                      Section: <span className="font-semibold">{room.allocatedSection}</span>
                    </div>
                  </div>
                  <span
                    className={`text-[11px] font-semibold px-2.5 py-1 rounded-md border shrink-0 ${statusMeta.badge}`}
                  >
                    {statusMeta.label}
                  </span>
                </div>

                {!rangeCheck.available && rangeCheck.reason && (
                  <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">
                    {rangeCheck.reason}
                  </p>
                )}

                <div className="flex items-center gap-4 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                    <Users className="w-3.5 h-3.5 text-slate-400" />
                    <span>Capacity: {room.capacity}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Building className="w-3.5 h-3.5 text-slate-400" />
                    <span>{room.department} Wing</span>
                  </span>
                </div>

                <div className="space-y-1">
                  <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
                    <Monitor className="w-3 h-3" />
                    <span>Equipment</span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {room.equipment.join(' · ')}
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 space-y-2.5">
                {canManageRooms && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-slate-600 flex items-center gap-1">
                      <Wrench className="w-3 h-3" />
                      <span>Override Status:</span>
                    </span>
                    <select
                      value={room.schedule[activeDay]?.[selectedSlotId] ?? 'FREE'}
                      onChange={(e) =>
                        updateRoomStatus(
                          room.id,
                          e.target.value as RoomStatus,
                          activeDay,
                          selectedSlotId
                        )
                      }
                      className="text-xs border border-slate-300 rounded-md px-2 py-1 bg-white font-medium"
                    >
                      <option value="FREE">Follow Timetable</option>
                      <option value="MAINTENANCE">Under Maintenance</option>
                      <option value="RESERVED">Manual Reserve</option>
                    </select>
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setScheduleRoom(room)}
                    className="flex-1 py-2 px-3 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                  >
                    Weekly Schedule
                  </button>
                  {canBookRoom && (
                    <button
                      type="button"
                      disabled={!rangeCheck.available}
                      onClick={() => {
                        setSection(room.allocatedSection);
                        setBookingRoom(room);
                      }}
                      className="flex-1 py-2 px-3 text-xs font-semibold text-white bg-[#0F294A] hover:bg-[#163A66] disabled:opacity-45 disabled:cursor-not-allowed rounded-lg transition-colors cursor-pointer"
                    >
                      {rangeCheck.available ? 'Book Slot' : 'Unavailable'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Active Faculty Bookings */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div>
          <h3 className="text-base font-display font-bold text-slate-900">
            Active Faculty Room & Lab Bookings
          </h3>
          <p className="text-xs text-slate-500">
            Exclusive reservations made by faculty members across classrooms and laboratories.
          </p>
        </div>
        {activeBookings.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 rounded-lg border border-slate-200">
            No active room or lab bookings.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {activeBookings.map((b) => (
              <div
                key={b.id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-[#0F294A]">{b.roomNumber}</span>
                    <span className="font-semibold text-slate-900">{b.roomName}</span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-600">{b.section}</span>
                  </div>
                  <div className="font-mono text-slate-600 tabular-nums">
                    {b.day}, {b.date} · {b.timeRange}
                  </div>
                  <div className="text-slate-600">
                    Booked by <span className="font-medium text-slate-900">{b.facultyName}</span> —{' '}
                    {b.purpose}
                  </div>
                </div>
                {(b.facultyId === currentUser.id || canManageRooms) && (
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await cancelRoomBooking(b.id);
                      setFeedback({ ok: res.ok, text: res.message });
                    }}
                    className="px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg inline-flex items-center gap-1.5 self-start sm:self-center cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Cancel Booking</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Legacy Room Booking Requests Queue (if any) */}
      {visibleRequests.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h3 className="text-base font-display font-bold text-slate-900">
              Room Booking Requests Queue
            </h3>
            <p className="text-xs text-slate-500">
              Approve or reject pending laboratory and classroom requests.
            </p>
          </div>
          <div className="divide-y divide-slate-100">
            {visibleRequests.map((req) => (
              <div
                key={req.id}
                className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-semibold text-[#0F294A]">
                      {req.roomNumber}
                    </span>
                    <span className="font-semibold text-slate-900">{req.roomName}</span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-600">{req.department}</span>
                    <span className="text-slate-400">·</span>
                    <span
                      className={`font-semibold ${
                        req.status === 'APPROVED'
                          ? 'text-emerald-700'
                          : req.status === 'REJECTED'
                            ? 'text-rose-700'
                            : 'text-amber-700'
                      }`}
                    >
                      {req.status}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600">
                    Requested by{' '}
                    <span className="font-medium text-slate-900">{req.requesterName}</span> (
                    {req.requesterRole}) ·{' '}
                    <span className="font-mono tabular-nums">
                      {req.day}, {req.date} · {req.timeRange}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700">Reason: {req.reason}</p>
                  {req.reviewerNote && (
                    <p className="text-xs text-teal-800 bg-teal-50 px-2.5 py-1 rounded inline-block">
                      Reviewer Note: {req.reviewerNote}
                    </p>
                  )}
                </div>

                {canManageRooms && req.status === 'PENDING' && (
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                    <input
                      type="text"
                      value={reviewNotes[req.id] ?? ''}
                      onChange={(e) =>
                        setReviewNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                      }
                      placeholder="Optional note..."
                      className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const res = reviewRoomRequest(
                            req.id,
                            'APPROVED',
                            reviewNotes[req.id]
                          );
                          setFeedback({ ok: res.ok, text: res.message });
                        }}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Approve</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const res = reviewRoomRequest(
                            req.id,
                            'REJECTED',
                            reviewNotes[req.id]
                          );
                          setFeedback({ ok: res.ok, text: res.message });
                        }}
                        className="px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Reject</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Book Room Modal */}
      {bookingRoom && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h4 className="text-base font-display font-bold text-slate-900">
                Book {bookingRoom.roomNumber} · {bookingRoom.name}
              </h4>
              <button
                type="button"
                onClick={() => setBookingRoom(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleBookSubmit} className="space-y-3">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs space-y-1 font-mono tabular-nums">
                <div>
                  Date: {selectedDate} ({activeDay})
                </div>
                <div>Time: {TIME_SLOTS.find((s) => s.id === selectedSlotId)?.label}</div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Target Section
                </label>
                <input
                  type="text"
                  value={section}
                  onChange={(e) => setSection(e.target.value)}
                  placeholder={bookingRoom.allocatedSection}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Purpose / Activity
                </label>
                <textarea
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Enter the academic activity, lab session, or project purpose..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setBookingRoom(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] hover:bg-[#163A66] rounded-lg cursor-pointer"
                >
                  Confirm Booking
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Room Weekly Schedule Modal */}
      {scheduleRoom && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-5xl w-full p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-base font-display font-bold text-slate-900">
                  Weekly Schedule · {scheduleRoom.roomNumber} ({scheduleRoom.name})
                </h4>
                <p className="text-xs text-slate-500">
                  {canManageRooms
                    ? `Click any cell to toggle maintenance override, or view live timetable occupancy (Mon–Fri 08:45 AM – 04:25 PM IST · Sat & Sun: ${HOLIDAY_CLASSES_MSG}).`
                    : `View live availability across Monday to Friday (Sat & Sun: ${HOLIDAY_CLASSES_MSG}).`}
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
                  {DAYS_OF_WEEK.map((d) => {
                    const dayDate = d === activeDay ? selectedDate : getNextDateForDay(d);
                    return (
                      <tr key={d}>
                        <td className="p-2.5 font-semibold text-slate-900 border-r border-slate-200">
                          {d}
                        </td>
                        {INSTRUCTIONAL_SLOTS.map((s) => {
                          const liveRoom =
                            rooms.find((r) => r.id === scheduleRoom.id) ?? scheduleRoom;
                          const occ = getRoomSlotOccupancy(
                            liveRoom,
                            d,
                            dayDate,
                            s.id,
                            facultyAndHods,
                            roomBookings,
                            principal,
                            dateOverrides
                          );
                          const mapped: RoomStatus | 'HOLIDAY' =
                            occ.status === 'AVAILABLE'
                              ? 'FREE'
                              : occ.status === 'BOOKED'
                                ? 'RESERVED'
                                : occ.status;
                          const meta = STATUS_STYLE[mapped];
                          const manualStatus = liveRoom.schedule[d]?.[s.id] ?? 'FREE';
                          const nextOrder: Record<RoomStatus, RoomStatus> = {
                            FREE: 'MAINTENANCE',
                            MAINTENANCE: 'FREE',
                            OCCUPIED: 'FREE',
                            RESERVED: 'FREE',
                          };
                          return (
                            <td
                              key={s.id}
                              className="p-1.5 border-r border-slate-200 last:border-r-0 text-center"
                            >
                              <button
                                type="button"
                                disabled={!canManageRooms}
                                onClick={() =>
                                  updateRoomStatus(
                                    liveRoom.id,
                                    nextOrder[manualStatus],
                                    d,
                                    s.id
                                  )
                                }
                                title={occ.title ?? meta.label}
                                className={`w-full py-1.5 px-1 rounded border text-[10px] font-semibold ${meta.badge} ${
                                  canManageRooms ? 'cursor-pointer hover:opacity-80' : 'cursor-default'
                                }`}
                              >
                                <div className="truncate">
                                  {occ.status === 'OCCUPIED'
                                    ? occ.title ?? 'Occupied'
                                    : meta.label}
                                </div>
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
