import React from 'react';
import { useApp } from '../context/AppContext';
import { DayOfWeek, FacultyUser, SlotActivityType, WeeklyTimetable } from '../types';
import {
  ACTIVITY_META,
  CLASS_TIME_SLOTS,
  getCurrentSlotId,
  getEffectiveTimetableCell,
  getTodayDateString,
  HOLIDAY_CLASSES_MSG,
} from '../utils/scheduleUtils';

interface TodayTimetableSnapshotProps {
  todayName: DayOfWeek;
  todayCalendarDay: string;
  weekendHoliday: boolean;
  timetable: WeeklyTimetable;
  ownerId?: string;
  onOpenWeeklyTimetable: () => void;
}

const SNAPSHOT_LABEL_MAP: Record<SlotActivityType, string> = {
  FREE: 'Free Period',
  CLASS: 'Class / Lab Session',
  STUDENT_MEETING: 'Student Meeting',
  FACULTY_MEETING: 'Faculty Meeting',
  HOD_MEETING: 'HOD Meeting',
  PRINCIPAL_MEETING: 'Principal Meeting',
  EMERGENCY_MEETING: 'Emergency Meeting',
  MEETING: 'Meeting',
  LUNCH_BREAK: 'Lunch Break',
  TEA_BREAK: 'Tea Break',
  OTHER_WORK: 'Other Work',
  CANCELLED: 'Cancelled',
};

export const TodayTimetableSnapshot: React.FC<TodayTimetableSnapshotProps> = ({
  todayName,
  todayCalendarDay,
  weekendHoliday,
  timetable,
  ownerId,
  onOpenWeeklyTimetable,
}) => {
  const { currentUser, facultyAndHods, principal, dateOverrides, meetings, appointments } =
    useApp();
  const currentSlotId = weekendHoliday ? null : getCurrentSlotId();
  const todayDateStr = getTodayDateString();
  const effectiveOwnerId = ownerId ?? currentUser?.id;
  const ownerObj =
    (effectiveOwnerId === principal.id
      ? principal
      : facultyAndHods.find((f) => f.id === effectiveOwnerId)) ??
    ({
      id: effectiveOwnerId ?? 'owner',
      name: currentUser?.name ?? 'Faculty',
      timetable,
    } as FacultyUser);

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-display font-bold text-slate-900">
            Today’s Timetable Snapshot ({todayCalendarDay} · {todayDateStr})
          </h3>
          <p className="text-xs text-slate-500">
            {weekendHoliday
              ? HOLIDAY_CLASSES_MSG
              : 'Mon–Fri class schedule (08:45 AM – 04:25 PM IST) synced across portals.'}
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenWeeklyTimetable}
          className="text-xs font-semibold text-[#0F294A] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
        >
          Open Full Weekly Timetable
        </button>
      </div>
      {weekendHoliday ? (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-6 text-center space-y-1">
          <div className="text-sm font-display font-bold text-amber-950">
            {HOLIDAY_CLASSES_MSG}
          </div>
          <p className="text-xs text-amber-800">
            Saturday and Sunday are institutional weekly holidays. Regular classes run Monday
            through Friday from 08:45 AM to 04:25 PM.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {CLASS_TIME_SLOTS.map((slot) => {
            const cell = ownerObj
              ? getEffectiveTimetableCell(
                  ownerObj,
                  todayDateStr,
                  slot.id,
                  dateOverrides,
                  meetings,
                  appointments
                )
              : timetable[todayName]?.[slot.id];
            const cellType: SlotActivityType = cell?.type ?? 'FREE';
            const meta = ACTIVITY_META[cellType] ?? ACTIVITY_META.FREE;
            const activityLabel = SNAPSHOT_LABEL_MAP[cellType] ?? meta.label;
            const isCurrent = currentSlotId === slot.id;
            return (
              <div
                key={slot.id}
                onClick={onOpenWeeklyTimetable}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenWeeklyTimetable();
                  }
                }}
                className={`p-3 rounded-lg border transition-all cursor-pointer ${meta.bgClass} ${meta.borderClass} ${meta.textClass} ${
                  isCurrent ? 'ring-2 ring-[#0F294A]/40' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-mono opacity-80 tabular-nums truncate">
                    {slot.shortLabel}
                  </span>
                  <span className={`w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`} />
                </div>
                <div className="text-xs font-semibold mt-1 truncate">
                  {cell?.title ?? 'Free Period'}
                </div>
                <div className="text-[10px] opacity-85 mt-0.5 truncate flex items-center justify-between gap-1">
                  <span className="truncate">
                    {cell?.room ? `${activityLabel} · ${cell.room}` : activityLabel}
                  </span>
                  {isCurrent && (
                    <span className="font-mono font-bold uppercase text-[9px] shrink-0">
                      Now
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
