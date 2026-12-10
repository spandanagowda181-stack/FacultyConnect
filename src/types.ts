export type UserRole = 'STUDENT' | 'FACULTY' | 'HOD' | 'PRINCIPAL';

export type DayOfWeek = 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday';
export type CalendarDayName = DayOfWeek | 'Saturday' | 'Sunday';

export type SlotActivityType =
  | 'CLASS'
  | 'FREE'
  | 'LUNCH_BREAK'
  | 'TEA_BREAK'
  | 'MEETING'
  | 'FACULTY_MEETING'
  | 'HOD_MEETING'
  | 'PRINCIPAL_MEETING'
  | 'STUDENT_MEETING'
  | 'EMERGENCY_MEETING'
  | 'OTHER_WORK'
  | 'CANCELLED';

export interface TimeSlotDef {
  id: string;
  label: string;
  shortLabel: string;
  startMinutes: number; // minutes from midnight
  endMinutes: number;
  subSlots: SubSlotDef[];
  isBreak?: boolean;
  availabilityOnly?: boolean;
}

export interface SubSlotDef {
  id: string;
  label: string;
  startTime: string;
  endTime: string;
}

export interface WorkingHoursRange {
  startMinutes: number;
  endMinutes: number;
}

export interface TimetableCell {
  slotId: string;
  type: SlotActivityType;
  title: string;
  subtitle?: string;
  description?: string;
  room?: string;
  meetingId?: string;
  appointmentId?: string;
  appointmentDate?: string;
  isEmergency?: boolean;
}

export type WeeklyTimetable = Record<DayOfWeek, Record<string, TimetableCell>>;
export type DateTimetableOverrides = Record<string, Record<string, Record<string, TimetableCell>>>;

export interface Department {
  id: string;
  code: string;
  name: string;
  hodId?: string;
  building: string;
}

export interface StudentUser {
  id: string;
  auid: string;
  password: string;
  role: 'STUDENT';
  roles?: UserRole[];
  name: string;
  department: string;
  section?: string;
  semester: string;
  academicYear?: string;
  degree?: string;
  email: string;
  phone: string;
  avatar?: string;
}

export interface FacultyUser {
  id: string;
  auid?: string; // Official institutional AUID / Faculty ID
  password: string;
  role: 'FACULTY' | 'HOD';
  roles?: UserRole[];
  name: string;
  designation: string;
  department: string;
  subjects: string[];
  assignedSections?: string[];
  cabin: string;
  email: string;
  phone: string;
  avatar?: string;
  workingHours?: WorkingHoursRange;
  timetable: WeeklyTimetable;
}

export interface PrincipalUser {
  id: string;
  password: string;
  role: 'PRINCIPAL';
  roles?: UserRole[];
  name: string;
  designation: string;
  collegeName: string;
  email: string;
  phone?: string;
  avatar?: string;
  workingHours?: WorkingHoursRange;
  timetable: WeeklyTimetable;
}

export type AnyUser = StudentUser | FacultyUser | PrincipalUser;

export type AppointmentStatus =
  | 'PENDING'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'RESCHEDULED_EMERGENCY'
  | 'CANCELLED';

export interface StudentAppointment {
  id: string;
  studentId: string;
  studentName: string;
  studentAuid: string;
  studentDepartment: string;
  facultyId: string;
  facultyName: string;
  facultyDepartment: string;
  day: DayOfWeek;
  date: string; // YYYY-MM-DD
  slotId: string;
  subSlotId: string;
  slotIds?: string[];
  startMinutes?: number;
  endMinutes?: number;
  durationMinutes?: number;
  timeRange: string; // e.g. "09:00 AM - 09:15 AM"
  reason: string;
  status: AppointmentStatus;
  facultyMessage?: string;
  createdAt: string;
  reminderSent?: boolean;
  affectedByEmergencyMeetingId?: string;
  affectedByEmergencyTitle?: string;
  affectedByEmergencyReason?: string;
  rescheduledAt?: string;
  rescheduleReason?: string;
  previousDate?: string;
  previousTimeRange?: string;
  cancelledAt?: string;
  cancellationReason?: string;
}

export type GroupMeetingStatus = 'SCHEDULED' | 'CANCELLED';
export type ParticipantResponseStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED';

export interface ParticipantResponse {
  status: ParticipantResponseStatus;
  reason?: string;
  respondedAt?: string;
}

export interface GroupMeeting {
  id: string;
  title: string;
  purpose: string;
  description?: string;
  organizerId: string;
  organizerName: string;
  organizerRole: 'FACULTY' | 'HOD' | 'PRINCIPAL';
  participantIds: string[];
  participantResponses?: Record<string, ParticipantResponse>;
  day: DayOfWeek;
  date: string; // YYYY-MM-DD
  startSlotId: string;
  endSlotId: string;
  slotIds: string[];
  startMinutes?: number;
  endMinutes?: number;
  timeRange: string;
  venue: string;
  createdAt: string;
  reminderMinutes: 5 | 10;
  reminderSent?: boolean;
  isEmergency?: boolean;
  emergencyReason?: string;
  meetingType?: 'PRINCIPAL' | 'FACULTY' | 'STUDENT' | 'EMERGENCY';
  status?: GroupMeetingStatus;
  cancelledAt?: string;
  cancelledBy?: string;
  cancellationReason?: string;
  rescheduledAt?: string;
}

export type RoomStatus = 'FREE' | 'OCCUPIED' | 'MAINTENANCE' | 'RESERVED';
export type RoomType = 'LAB' | 'CLASSROOM';

export interface CampusRoom {
  id: string;
  roomNumber: string;
  name: string;
  department: string;
  block?: string;
  allocatedSection: string;
  type: RoomType;
  capacity: number;
  equipment: string[];
  currentStatus: RoomStatus;
  instructorId: string;
  schedule: Record<DayOfWeek, Record<string, RoomStatus>>;
}

export type RoomBookingStatus = 'BOOKED' | 'CANCELLED';

export interface RoomBooking {
  id: string;
  roomId: string;
  roomNumber: string;
  roomName: string;
  roomType: RoomType;
  department: string;
  section: string;
  facultyId: string;
  facultyName: string;
  facultyRole: 'FACULTY' | 'HOD' | 'PRINCIPAL';
  day: DayOfWeek;
  date: string; // YYYY-MM-DD
  startSlotId: string;
  endSlotId: string;
  slotIds: string[];
  startMinutes: number;
  endMinutes: number;
  startTime?: string;
  endTime?: string;
  timeRange: string;
  purpose: string;
  description?: string;
  status: RoomBookingStatus;
  createdAt: string;
  cancelledAt?: string;
}

export type RoomRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface RoomBookingRequest {
  id: string;
  roomId: string;
  roomNumber: string;
  roomName: string;
  department: string;
  requesterId: string;
  requesterName: string;
  requesterRole: UserRole;
  day: DayOfWeek;
  date: string;
  slotId: string;
  timeRange: string;
  reason: string;
  status: RoomRequestStatus;
  reviewerNote?: string;
  createdAt: string;
}

export type NotificationCategory =
  | 'APPOINTMENT'
  | 'MEETING'
  | 'TIMETABLE'
  | 'ROOM'
  | 'REMINDER'
  | 'EMERGENCY';

export interface AppNotification {
  id: string;
  recipientId: string;
  title: string;
  message: string;
  category: NotificationCategory;
  read: boolean;
  createdAt: string;
  meta?: string;
  relatedAppointmentId?: string;
  relatedMeetingId?: string;
  isEmergency?: boolean;
}

export interface TimetableChangeRecord {
  id: string;
  ownerId: string;
  ownerName: string;
  ownerRole: 'FACULTY' | 'HOD' | 'PRINCIPAL';
  department: string;
  day: DayOfWeek;
  slotId: string;
  slotLabel: string;
  action: string;
  previousState: string;
  newState: string;
  affectedAppointmentsCount: number;
  timestamp: string;
  reason?: string;
  isEmergency?: boolean;
}
