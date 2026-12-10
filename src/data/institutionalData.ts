import campusCourtyardImg from '../assets/images/campus_courtyard_banner_1796443202492.jpg';
import avatarFacultyFemaleImg from '../assets/images/avatar_faculty_female_1796443202404.jpg';
import avatarFacultyMaleImg from '../assets/images/avatar_faculty_male_1796443202573.jpg';
import avatarHodCseImg from '../assets/images/avatar_hod_cse_1796443202454.jpg';
import avatarPrincipalImg from '../assets/images/avatar_principal_1796443200642.jpg';
import {
  AppNotification,
  CampusRoom,
  DayOfWeek,
  Department,
  FacultyUser,
  GroupMeeting,
  PrincipalUser,
  RoomBooking,
  RoomBookingRequest,
  RoomStatus,
  SlotActivityType,
  StudentAppointment,
  StudentUser,
  TimetableChangeRecord,
  WeeklyTimetable,
} from '../types';
import {
  DAYS_OF_WEEK,
  getAcademicYearFromAuid,
  getDegreeFromAuid,
  getDepartmentFromAuid,
  TIME_SLOTS,
} from '../utils/scheduleUtils';

export const CAMPUS_BANNER_IMAGE = campusCourtyardImg;

type DayPlan = Partial<Record<string, { type: SlotActivityType; title: string; subtitle?: string; room?: string }>>;

function buildWeeklyTimetable(plans: Partial<Record<DayOfWeek, DayPlan>>): WeeklyTimetable {
  const tt = {} as WeeklyTimetable;
  for (const day of DAYS_OF_WEEK) {
    tt[day] = {};
    const dayPlan = plans[day] ?? {};
    for (const slot of TIME_SLOTS) {
      if (slot.isBreak) {
        const isLunch = slot.startMinutes >= 12 * 60;
        tt[day][slot.id] = {
          slotId: slot.id,
          type: isLunch ? 'LUNCH_BREAK' : 'TEA_BREAK',
          title: isLunch ? 'Lunch Break' : 'Tea Break',
          subtitle: isLunch ? 'Midday Break' : 'Morning Recess',
        };
      } else if (dayPlan[slot.id] && !(slot.availabilityOnly && dayPlan[slot.id]!.type === 'CLASS')) {
        const p = dayPlan[slot.id]!;
        tt[day][slot.id] = {
          slotId: slot.id,
          type: p.type,
          title: p.title,
          subtitle: p.subtitle,
          room: p.room,
        };
      } else {
        tt[day][slot.id] = {
          slotId: slot.id,
          type: 'FREE',
          title: 'Free Period',
          subtitle: 'Available',
        };
      }
    }
  }
  return tt;
}

function buildRoomSchedule(
  busySlots: Partial<Record<DayOfWeek, Record<string, RoomStatus>>>
): Record<DayOfWeek, Record<string, RoomStatus>> {
  const schedule = {} as Record<DayOfWeek, Record<string, RoomStatus>>;
  for (const day of DAYS_OF_WEEK) {
    schedule[day] = {};
    for (const slot of TIME_SLOTS.filter((s) => !s.availabilityOnly)) {
      schedule[day][slot.id] = busySlots[day]?.[slot.id] ?? 'FREE';
    }
  }
  return schedule;
}

export const INITIAL_DEPARTMENTS: Department[] = [
  { id: 'DEPT_ISE', code: 'ISE', name: 'Information Science and Engineering', hodId: 'FAC_ISE_03', building: 'ISE Block' },
  { id: 'DEPT_CSE', code: 'CSE', name: 'Computer Science and Engineering', hodId: 'FAC_CSE_03', building: 'CSE Block' },
  { id: 'DEPT_ECE', code: 'ECE', name: 'Electronics and Communication Engineering', hodId: 'HOD_ECE', building: 'ECE Block' },
  { id: 'DEPT_MC', code: 'MC', name: 'Mechanical Engineering', hodId: 'HOD_MC', building: 'MC Block' },
];

const FIRST_NAMES = [
  'Aarav', 'Ananya', 'Rohan', 'Diya', 'Karthik', 'Sneha', 'Vikram', 'Meera',
  'Aditya', 'Priya', 'Siddharth', 'Kavya', 'Nikhil', 'Pooja', 'Arjun', 'Divya',
  'Varun', 'Shruti', 'Pranav', 'Neha', 'Abhishek', 'Ishita', 'Tejas', 'Swathi',
];
const LAST_NAMES = [
  'Sharma', 'Iyer', 'Kulkarni', 'Nair', 'Reddy', 'Patil', 'Joshi', 'Deshmukh',
  'Verma', 'Hegde', 'Bhat', 'Rao', 'Menon', 'Gowda', 'Shetty', 'Kamath',
];

function makeStudentName(num: number): string {
  const f = FIRST_NAMES[(num - 1) % FIRST_NAMES.length];
  const l = LAST_NAMES[Math.floor((num - 1) / FIRST_NAMES.length) % LAST_NAMES.length];
  return `${f} ${l}`;
}

export const INITIAL_STUDENTS: StudentUser[] = Array.from({ length: 250 }, (_, idx) => {
  const i = idx + 1;
  const numStr = String(i).padStart(3, '0');
  const auid = `AIT24BEIS${numStr}`;
  const id = `STU_${auid}`;
  const derived = getDepartmentFromAuid(auid);
  const section =
    i <= 63 ? 'Section A' : i <= 125 ? 'Section B' : i <= 188 ? 'Section C' : 'Section D';
  const semester =
    i <= 63
      ? '5th Semester (Sec A)'
      : i <= 125
        ? '5th Semester (Sec B)'
        : i <= 188
          ? '3rd Semester (Sec C)'
          : '3rd Semester (Sec D)';
  return {
    id,
    auid,
    password: '',
    role: 'STUDENT',
    roles: ['STUDENT'],
    name: makeStudentName(i),
    department: derived?.deptCode ?? 'ISE',
    section,
    semester,
    academicYear: getAcademicYearFromAuid(auid),
    degree: getDegreeFromAuid(auid),
    email: `${auid.toLowerCase()}@acharya.ac.in`,
    phone: `+91 98450 ${String(10000 + i).slice(-5)}`,
    avatar: `/api/avatar/${id}.svg`,
  };
});

export const INITIAL_FACULTY_AND_HODS: FacultyUser[] = [
  {
    id: 'FAC_ISE_01',
    auid: 'FAC-ISE-01',
    password: '',
    role: 'FACULTY',
    roles: ['FACULTY'],
    name: 'Prof. Durga Rao',
    designation: 'Associate Professor',
    department: 'ISE',
    subjects: ['Database Management Systems', 'Data Mining'],
    assignedSections: ['ISE-5A', 'ISE-5B'],
    cabin: 'ISE Faculty Cabin 201, ISE Block',
    email: 'durgarow.beis@acharya.ac.in',
    phone: '+91 98451 20101',
    avatar: avatarFacultyMaleImg,
    timetable: buildWeeklyTimetable({
      Monday: {
        S1: { type: 'CLASS', title: 'Database Management Systems', subtitle: 'ISE-5A', room: 'ISE-103' },
        S4: { type: 'CLASS', title: 'Data Mining', subtitle: 'ISE-5B', room: 'ISE-104' },
        S7: { type: 'CLASS', title: 'DBMS Lab', subtitle: 'ISE-5A', room: 'ISE-LAB-01' },
      },
      Tuesday: {
        S2: { type: 'CLASS', title: 'Database Management Systems', subtitle: 'ISE-5B', room: 'ISE-104' },
        S5: { type: 'CLASS', title: 'Data Mining', subtitle: 'ISE-5A', room: 'ISE-103' },
      },
      Wednesday: {
        S1: { type: 'CLASS', title: 'Database Management Systems', subtitle: 'ISE-5A', room: 'ISE-103' },
        S4: { type: 'CLASS', title: 'Data Mining Lab', subtitle: 'ISE-5B', room: 'ISE-LAB-01' },
      },
      Thursday: { S2: { type: 'CLASS', title: 'Data Mining', subtitle: 'ISE-5B', room: 'ISE-104' } },
      Friday: { S2: { type: 'CLASS', title: 'Database Management Systems', subtitle: 'ISE-5A', room: 'ISE-103' } },
    }),
  },
  {
    id: 'FAC_ISE_02',
    auid: 'FAC-ISE-02',
    password: '',
    role: 'FACULTY',
    roles: ['FACULTY'],
    name: 'Dr. Pankaj Kumar',
    designation: 'Professor',
    department: 'ISE',
    subjects: ['Web Technologies', 'Cloud Computing'],
    assignedSections: ['ISE-3C', 'ISE-5A', 'ISE-7A'],
    cabin: 'ISE Faculty Cabin 202, ISE Block',
    email: 'pankaj.beis@acharya.ac.in',
    phone: '+91 98451 20102',
    avatar: avatarFacultyMaleImg,
    timetable: buildWeeklyTimetable({
      Monday: {
        S2: { type: 'CLASS', title: 'Web Technologies', subtitle: 'ISE-5A', room: 'ISE-103' },
        S5: { type: 'CLASS', title: 'Cloud Computing', subtitle: 'ISE-7A', room: 'ISE-105' },
      },
      Tuesday: {
        S1: { type: 'CLASS', title: 'Cloud Computing', subtitle: 'ISE-7A', room: 'ISE-105' },
        S4: { type: 'CLASS', title: 'Web Technologies', subtitle: 'ISE-3C', room: 'ISE-101' },
      },
      Wednesday: { S2: { type: 'CLASS', title: 'Cloud Computing Lab', subtitle: 'ISE-7A', room: 'ISE-LAB-03' } },
      Thursday: {
        S1: { type: 'CLASS', title: 'Web Technologies', subtitle: 'ISE-5A', room: 'ISE-103' },
        S7: { type: 'CLASS', title: 'Cloud Computing', subtitle: 'ISE-7A', room: 'ISE-105' },
      },
      Friday: { S4: { type: 'CLASS', title: 'Web Tech Lab', subtitle: 'ISE-5A', room: 'ISE-LAB-01' } },
    }),
  },
  {
    id: 'FAC_ISE_03',
    auid: 'FAC-ISE-03',
    password: '',
    role: 'HOD',
    roles: ['FACULTY', 'HOD'],
    name: 'Prof. Mithuna',
    designation: 'Professor | Head of Department (ISE)',
    department: 'ISE',
    subjects: ['Software Engineering', 'Database Management Systems', 'Web Technology', 'Software Architecture', 'Information Security'],
    assignedSections: ['ISE-3C', 'ISE-3D', 'ISE-5A', 'ISE-7A', 'ISE-7B'],
    cabin: 'ISE HOD Office, ISE Block',
    email: 'mithuna.beis@acharya.ac.in',
    phone: '+91 98451 20103',
    avatar: avatarFacultyFemaleImg,
    timetable: buildWeeklyTimetable({
      Monday: {
        S1: { type: 'CLASS', title: 'Software Engineering', subtitle: 'ISE-3C', room: 'ISE-101' },
        S2: { type: 'CLASS', title: 'Software Architecture', subtitle: 'ISE-7A', room: 'ISE-105' },
        S4: { type: 'CLASS', title: 'Database Management Systems', subtitle: 'ISE-3D', room: 'ISE-102' },
        S7: { type: 'CLASS', title: 'DBMS & Web Technology Lab', subtitle: 'ISE-5A (2-Hr Lab)', room: 'ISE-LAB-01' },
        S8: { type: 'CLASS', title: 'DBMS & Web Technology Lab', subtitle: 'ISE-5A (2-Hr Lab)', room: 'ISE-LAB-01' },
        S9: { type: 'OTHER_WORK', title: 'NBA Course File Preparation', subtitle: 'ISE Dept' },
      },
      Tuesday: {
        S1: { type: 'CLASS', title: 'Web Technology', subtitle: 'ISE-5A', room: 'ISE-103' },
        S2: { type: 'CLASS', title: 'Software Architecture', subtitle: 'ISE-7A', room: 'ISE-105' },
        S4: { type: 'HOD_MEETING', title: 'ISE Department Review', subtitle: 'Organized by HOD', room: 'ISE Conference Room' },
        S5: { type: 'CLASS', title: 'Software Engineering', subtitle: 'ISE-3C', room: 'ISE-101' },
        S8: { type: 'OTHER_WORK', title: 'Mini-Project Evaluation', subtitle: 'ISE-5A' },
      },
      Wednesday: {
        S1: { type: 'CLASS', title: 'Database Management Systems', subtitle: 'ISE-3D', room: 'ISE-102' },
        S2: { type: 'CLASS', title: 'Information Security', subtitle: 'ISE-7B', room: 'ISE-105' },
        S4: { type: 'CLASS', title: 'Web Technology', subtitle: 'ISE-5A', room: 'ISE-103' },
        S5: { type: 'OTHER_WORK', title: 'Question Paper Moderation', subtitle: 'Exam Cell' },
        S7: { type: 'CLASS', title: 'Software Engineering Lab', subtitle: 'ISE-3C (2-Hr Lab)', room: 'ISE-LAB-02' },
        S8: { type: 'CLASS', title: 'Software Engineering Lab', subtitle: 'ISE-3C (2-Hr Lab)', room: 'ISE-LAB-02' },
      },
      Thursday: {
        S2: { type: 'CLASS', title: 'Software Engineering', subtitle: 'ISE-3C', room: 'ISE-101' },
        S4: { type: 'CLASS', title: 'Database Management Systems', subtitle: 'ISE-3D', room: 'ISE-102' },
        S5: { type: 'CLASS', title: 'Web Technology', subtitle: 'ISE-5A', room: 'ISE-103' },
        S8: { type: 'PRINCIPAL_MEETING', title: 'Academic Quality & NAAC Sync', subtitle: 'Organized by Principal', room: 'Principal Board Room' },
      },
      Friday: {
        S1: { type: 'CLASS', title: 'Web Technology', subtitle: 'ISE-5A', room: 'ISE-103' },
        S4: { type: 'OTHER_WORK', title: 'Student Mentoring & Proctoring', subtitle: 'ISE-3C Batch' },
        S5: { type: 'CLASS', title: 'Software Engineering', subtitle: 'ISE-3C', room: 'ISE-101' },
        S7: { type: 'CLASS', title: 'Database Management Systems', subtitle: 'ISE-3D', room: 'ISE-102' },
      },
    }),
  },
  {
    id: 'FAC_ISE_04',
    auid: 'FAC-ISE-04',
    password: '',
    role: 'FACULTY',
    roles: ['FACULTY'],
    name: 'Prof. Arun Kumar',
    designation: 'Assistant Professor',
    department: 'ISE',
    subjects: ['Computer Networks', 'Information Security'],
    assignedSections: ['ISE-5B', 'ISE-7A'],
    cabin: 'ISE Faculty Cabin 206, ISE Block',
    email: 'arun.beis@acharya.ac.in',
    phone: '+91 98451 20104',
    avatar: avatarFacultyMaleImg,
    timetable: buildWeeklyTimetable({
      Monday: {
        S2: { type: 'CLASS', title: 'Computer Networks', subtitle: 'ISE-5B', room: 'ISE-104' },
        S8: { type: 'CLASS', title: 'Information Security', subtitle: 'ISE-7A', room: 'ISE-105' },
      },
      Tuesday: {
        S2: { type: 'CLASS', title: 'Computer Networks', subtitle: 'ISE-5B', room: 'ISE-104' },
        S5: { type: 'CLASS', title: 'Security Lab', subtitle: 'ISE-7A', room: 'ISE-LAB-03' },
      },
      Wednesday: { S1: { type: 'CLASS', title: 'Information Security', subtitle: 'ISE-7A', room: 'ISE-105' } },
      Thursday: { S4: { type: 'CLASS', title: 'Computer Networks', subtitle: 'ISE-5B', room: 'ISE-104' } },
      Friday: { S2: { type: 'CLASS', title: 'Information Security', subtitle: 'ISE-7A', room: 'ISE-105' } },
    }),
  },
  {
    id: 'FAC_ISE_05',
    auid: 'FAC-ISE-05',
    password: '',
    role: 'FACULTY',
    roles: ['FACULTY'],
    name: 'Dr. Yogesh Sharma',
    designation: 'Associate Professor',
    department: 'ISE',
    subjects: ['Big Data Analytics', 'Operating Systems'],
    assignedSections: ['ISE-3D', 'ISE-5B', 'ISE-7B'],
    cabin: 'ISE Faculty Cabin 208, ISE Block',
    email: 'yogesh.beis@acharya.ac.in',
    phone: '+91 98451 20105',
    avatar: avatarFacultyMaleImg,
    timetable: buildWeeklyTimetable({
      Monday: {
        S1: { type: 'CLASS', title: 'Operating Systems', subtitle: 'ISE-3D', room: 'ISE-102' },
        S5: { type: 'CLASS', title: 'Big Data Analytics', subtitle: 'ISE-7B', room: 'ISE-105' },
      },
      Tuesday: {
        S1: { type: 'CLASS', title: 'Big Data Analytics', subtitle: 'ISE-7B', room: 'ISE-105' },
        S7: { type: 'CLASS', title: 'Operating Systems', subtitle: 'ISE-5B', room: 'ISE-104' },
      },
      Wednesday: { S2: { type: 'CLASS', title: 'Operating Systems', subtitle: 'ISE-3D', room: 'ISE-102' } },
      Thursday: {
        S1: { type: 'CLASS', title: 'Big Data Analytics', subtitle: 'ISE-7B', room: 'ISE-105' },
        S7: { type: 'CLASS', title: 'Big Data Lab', subtitle: 'ISE-7B', room: 'ISE-LAB-03' },
      },
      Friday: { S2: { type: 'CLASS', title: 'Operating Systems', subtitle: 'ISE-5B', room: 'ISE-104' } },
    }),
  },
  {
    id: 'FAC_CSE_01',
    auid: 'FAC-CSE-01',
    password: '',
    role: 'FACULTY',
    roles: ['FACULTY'],
    name: 'Prof. Aman Gupta',
    designation: 'Associate Professor',
    department: 'CSE',
    subjects: ['Data Structures & Algorithms', 'Machine Learning'],
    assignedSections: ['CSE-5A', 'CSE-5B', 'CSE-7A'],
    cabin: 'CSE Block, Cabin C-204',
    email: 'amangupta.becs@acharya.ac.in',
    phone: '+91 98452 20201',
    avatar: avatarFacultyMaleImg,
    timetable: buildWeeklyTimetable({
      Monday: {
        S1: { type: 'CLASS', title: 'Data Structures & Algorithms', subtitle: 'CSE-5A', room: 'CSE-C201' },
        S4: { type: 'CLASS', title: 'Machine Learning', subtitle: 'CSE-7A', room: 'CSE-C301' },
        S5: { type: 'CLASS', title: 'DSA Lab Batch B1', subtitle: 'CSE-5A', room: 'CSE-L101' },
        S9: { type: 'CLASS', title: 'Machine Learning', subtitle: 'CSE-7B', room: 'CSE-C301' },
      },
      Tuesday: {
        S1: { type: 'CLASS', title: 'Machine Learning', subtitle: 'CSE-7A', room: 'CSE-C301' },
        S2: { type: 'CLASS', title: 'Data Structures & Algorithms', subtitle: 'CSE-5B', room: 'CSE-C201' },
        S7: { type: 'CLASS', title: 'ML Lab', subtitle: 'CSE-7A', room: 'CSE-L101' },
        S8: { type: 'CLASS', title: 'ML Lab', subtitle: 'CSE-7A', room: 'CSE-L101' },
      },
      Wednesday: {
        S2: { type: 'CLASS', title: 'Data Structures & Algorithms', subtitle: 'CSE-5A', room: 'CSE-C201' },
        S5: { type: 'CLASS', title: 'Machine Learning', subtitle: 'CSE-7B', room: 'CSE-C301' },
        S9: { type: 'CLASS', title: 'DSA Tutorial', subtitle: 'CSE-5B', room: 'CSE-C201' },
      },
      Thursday: {
        S1: { type: 'CLASS', title: 'Machine Learning', subtitle: 'CSE-7A', room: 'CSE-C301' },
        S4: { type: 'CLASS', title: 'Data Structures & Algorithms', subtitle: 'CSE-5A', room: 'CSE-C201' },
        S5: { type: 'CLASS', title: 'DSA Lab Batch B2', subtitle: 'CSE-5B', room: 'CSE-L101' },
        S9: { type: 'CLASS', title: 'Machine Learning', subtitle: 'CSE-7B', room: 'CSE-C301' },
      },
      Friday: {
        S1: { type: 'CLASS', title: 'Data Structures & Algorithms', subtitle: 'CSE-5B', room: 'CSE-C201' },
        S2: { type: 'CLASS', title: 'Machine Learning', subtitle: 'CSE-7A', room: 'CSE-C301' },
        S7: { type: 'CLASS', title: 'AI & ML Seminar', subtitle: 'CSE-7A', room: 'CSE-C301' },
      },
    }),
  },
  {
    id: 'FAC_CSE_02',
    auid: 'FAC-CSE-02',
    password: '',
    role: 'FACULTY',
    roles: ['FACULTY'],
    name: 'Dr. Srinivas Murthy',
    designation: 'Professor',
    department: 'CSE',
    subjects: ['Operating Systems', 'Compiler Design'],
    assignedSections: ['CSE-5A', 'CSE-7A', 'CSE-7B'],
    cabin: 'CSE Block, Cabin C-207',
    email: 'srinivasmurthy.becs@acharya.ac.in',
    phone: '+91 98452 20202',
    avatar: avatarFacultyMaleImg,
    timetable: buildWeeklyTimetable({
      Monday: {
        S2: { type: 'CLASS', title: 'Operating Systems', subtitle: 'CSE-5A', room: 'CSE-C201' },
        S5: { type: 'CLASS', title: 'Compiler Design', subtitle: 'CSE-7A', room: 'CSE-C301' },
      },
      Tuesday: {
        S1: { type: 'CLASS', title: 'Compiler Design', subtitle: 'CSE-7A', room: 'CSE-C301' },
        S4: { type: 'CLASS', title: 'Operating Systems', subtitle: 'CSE-5A', room: 'CSE-C201' },
      },
      Wednesday: {
        S1: { type: 'CLASS', title: 'Operating Systems', subtitle: 'CSE-5A', room: 'CSE-C201' },
        S4: { type: 'CLASS', title: 'Compiler Design', subtitle: 'CSE-7B', room: 'CSE-C301' },
      },
      Thursday: { S2: { type: 'CLASS', title: 'Compiler Design', subtitle: 'CSE-7A', room: 'CSE-C301' } },
      Friday: { S1: { type: 'CLASS', title: 'Operating Systems', subtitle: 'CSE-5A', room: 'CSE-C201' } },
    }),
  },
  {
    id: 'FAC_CSE_03',
    auid: 'FAC-CSE-03',
    password: '',
    role: 'HOD',
    roles: ['FACULTY', 'HOD'],
    name: 'Dr. Kalavenugopal',
    designation: 'Professor | Head of Department (CSE)',
    department: 'CSE',
    subjects: ['Artificial Intelligence', 'Software Architecture'],
    assignedSections: ['CSE-7A', 'CSE-7B'],
    cabin: 'CSE Block, HOD Chamber C-101',
    email: 'kalavenugopal.becs@acharya.ac.in',
    phone: '+91 98452 20203',
    avatar: avatarHodCseImg,
    timetable: buildWeeklyTimetable({
      Monday: { S2: { type: 'CLASS', title: 'Artificial Intelligence', subtitle: 'CSE-7A', room: 'CSE-C301' } },
      Tuesday: {
        S2: { type: 'CLASS', title: 'Software Architecture', subtitle: 'CSE-7B', room: 'CSE-C301' },
        S4: { type: 'CLASS', title: 'Software Architecture', subtitle: 'CSE-7B', room: 'CSE-C301' },
      },
      Wednesday: { S1: { type: 'CLASS', title: 'Artificial Intelligence', subtitle: 'CSE-7A', room: 'CSE-C301' } },
      Thursday: { S4: { type: 'CLASS', title: 'Software Architecture', subtitle: 'CSE-7B', room: 'CSE-C301' } },
      Friday: { S2: { type: 'CLASS', title: 'Artificial Intelligence', subtitle: 'CSE-7A', room: 'CSE-C301' } },
    }),
  },
  {
    id: 'FAC_CSE_04',
    auid: 'FAC-CSE-04',
    password: '',
    role: 'FACULTY',
    roles: ['FACULTY'],
    name: 'Prof. Sachin Patil',
    designation: 'Assistant Professor',
    department: 'CSE',
    subjects: ['Computer Networks', 'Distributed Systems'],
    assignedSections: ['CSE-5A', 'CSE-5B'],
    cabin: 'CSE Block, Cabin C-212',
    email: 'sachin.becs@acharya.ac.in',
    phone: '+91 98452 20204',
    avatar: avatarFacultyMaleImg,
    timetable: buildWeeklyTimetable({
      Monday: {
        S1: { type: 'CLASS', title: 'Computer Networks', subtitle: 'CSE-5B', room: 'CSE-L102' },
        S7: { type: 'CLASS', title: 'CN Lab', subtitle: 'CSE-5A', room: 'CSE-L102' },
      },
      Tuesday: {
        S2: { type: 'CLASS', title: 'Distributed Systems', subtitle: 'CSE-5B', room: 'CSE-C201' },
        S8: { type: 'CLASS', title: 'CN Lab', subtitle: 'CSE-5B', room: 'CSE-L102' },
      },
      Wednesday: { S4: { type: 'CLASS', title: 'Computer Networks', subtitle: 'CSE-5A', room: 'CSE-L102' } },
      Thursday: { S5: { type: 'CLASS', title: 'Computer Networks', subtitle: 'CSE-5B', room: 'CSE-L102' } },
      Friday: { S4: { type: 'CLASS', title: 'Distributed Systems', subtitle: 'CSE-5A', room: 'CSE-C201' } },
    }),
  },
  {
    id: 'FAC_CSE_05',
    auid: 'FAC-CSE-05',
    password: '',
    role: 'FACULTY',
    roles: ['FACULTY'],
    name: 'Prof. Akshatha Rao',
    designation: 'Assistant Professor',
    department: 'CSE',
    subjects: ['Database Management Systems', 'Cloud Computing'],
    assignedSections: ['CSE-3A', 'CSE-5B', 'CSE-7A'],
    cabin: 'CSE Block, Cabin C-215',
    email: 'akshatha.becs@acharya.ac.in',
    phone: '+91 98452 20205',
    avatar: avatarFacultyFemaleImg,
    timetable: buildWeeklyTimetable({
      Monday: {
        S2: { type: 'CLASS', title: 'Database Management Systems', subtitle: 'CSE-5B', room: 'CSE-C201' },
        S7: { type: 'CLASS', title: 'DBMS Lab', subtitle: 'CSE-5B', room: 'CSE-L102' },
      },
      Tuesday: { S4: { type: 'CLASS', title: 'Cloud Computing', subtitle: 'CSE-7A', room: 'CSE-C301' } },
      Wednesday: { S7: { type: 'CLASS', title: 'DBMS Lab', subtitle: 'CSE-5A', room: 'CSE-L102' } },
      Thursday: { S2: { type: 'CLASS', title: 'Database Management Systems', subtitle: 'CSE-3A', room: 'CSE-101' } },
      Friday: { S1: { type: 'CLASS', title: 'Cloud Computing', subtitle: 'CSE-7A', room: 'CSE-C301' } },
    }),
  },
  {
    id: 'HOD_ECE',
    auid: 'HOD-ECE',
    password: '',
    role: 'HOD',
    roles: ['HOD'],
    name: 'Dr. Ramesh',
    designation: 'Professor | Head of Department (ECE)',
    department: 'ECE',
    subjects: ['Communication Systems', 'RF & Microwave Engg'],
    assignedSections: ['ECE-5A', 'ECE-7A'],
    cabin: 'ECE Block, HOD Chamber E-101',
    email: 'ramesh.beec@acharya.ac.in',
    phone: '+91 98453 23003',
    avatar: avatarHodCseImg,
    timetable: buildWeeklyTimetable({
      Monday: { S4: { type: 'CLASS', title: 'Communication Systems', subtitle: 'ECE-5A', room: 'ECE-C304' } },
      Tuesday: { S1: { type: 'CLASS', title: 'Communication Systems', subtitle: 'ECE-5A', room: 'ECE-C304' } },
      Wednesday: { S5: { type: 'CLASS', title: 'RF & Microwave Engg', subtitle: 'ECE-7A', room: 'ECE-C304' } },
      Friday: { S1: { type: 'CLASS', title: 'Communication Systems', subtitle: 'ECE-5A', room: 'ECE-C304' } },
    }),
  },
  {
    id: 'HOD_MC',
    auid: 'HOD-MC',
    password: '',
    role: 'HOD',
    roles: ['HOD'],
    name: 'Dr. Tarun',
    designation: 'Professor | Head of Department (MC)',
    department: 'MC',
    subjects: ['Fluid Mechanics', 'Heat Transfer'],
    assignedSections: ['MC-5A', 'MC-7A'],
    cabin: 'MC Block, HOD Chamber M-101',
    email: 'tarun.bemc@acharya.ac.in',
    phone: '+91 98454 23004',
    avatar: avatarHodCseImg,
    timetable: buildWeeklyTimetable({
      Monday: { S2: { type: 'CLASS', title: 'Fluid Mechanics', subtitle: 'MC-5A', room: 'MECH-L105' } },
      Wednesday: { S1: { type: 'CLASS', title: 'Fluid Mechanics', subtitle: 'MC-5A', room: 'MECH-L105' } },
      Thursday: { S5: { type: 'CLASS', title: 'Heat Transfer', subtitle: 'MC-7A', room: 'MECH-L105' } },
    }),
  },
];

export const INITIAL_PRINCIPAL: PrincipalUser = {
  id: 'PRINC001',
  password: '',
  role: 'PRINCIPAL',
  roles: ['PRINCIPAL'],
  name: 'Dr. C. K. Marigowda',
  designation: 'Principal',
  collegeName: 'Acharya Institute of Technology',
  email: 'marigowda.be@acharya.ac.in',
  phone: '+91 80 2839 6001',
  avatar: avatarPrincipalImg,
  timetable: buildWeeklyTimetable({}),
};

export const INITIAL_ROOMS: CampusRoom[] = [
  { id: 'ISE-101', roomNumber: 'ISE-101', name: 'ISE Lecture Hall 101', department: 'ISE', block: 'ISE Block', allocatedSection: 'ISE-3A', type: 'CLASSROOM', capacity: 70, equipment: ['Projector', 'Audio'], currentStatus: 'FREE', instructorId: 'FAC_ISE_03', schedule: buildRoomSchedule({}) },
  { id: 'ISE-102', roomNumber: 'ISE-102', name: 'ISE Lecture Hall 102', department: 'ISE', block: 'ISE Block', allocatedSection: 'ISE-3B', type: 'CLASSROOM', capacity: 70, equipment: ['Projector'], currentStatus: 'FREE', instructorId: 'FAC_ISE_05', schedule: buildRoomSchedule({}) },
  { id: 'ISE-103', roomNumber: 'ISE-103', name: 'ISE Smart Classroom 103', department: 'ISE', block: 'ISE Block', allocatedSection: 'ISE-5A', type: 'CLASSROOM', capacity: 75, equipment: ['Smart Board', 'Projector'], currentStatus: 'FREE', instructorId: 'FAC_ISE_01', schedule: buildRoomSchedule({}) },
  { id: 'ISE-104', roomNumber: 'ISE-104', name: 'ISE Lecture Hall 104', department: 'ISE', block: 'ISE Block', allocatedSection: 'ISE-5B', type: 'CLASSROOM', capacity: 65, equipment: ['Projector'], currentStatus: 'FREE', instructorId: 'FAC_ISE_04', schedule: buildRoomSchedule({}) },
  { id: 'ISE-105', roomNumber: 'ISE-105', name: 'ISE Seminar & Project Room 105', department: 'ISE', block: 'ISE Block', allocatedSection: 'ISE-7A', type: 'CLASSROOM', capacity: 60, equipment: ['Smart Board', 'Conferencing'], currentStatus: 'FREE', instructorId: 'FAC_ISE_02', schedule: buildRoomSchedule({}) },
  { id: 'CSE-101', roomNumber: 'CSE-101', name: 'CSE Lecture Hall 101', department: 'CSE', block: 'CSE Block', allocatedSection: 'CSE-3A', type: 'CLASSROOM', capacity: 75, equipment: ['Projector'], currentStatus: 'FREE', instructorId: 'FAC_CSE_05', schedule: buildRoomSchedule({}) },
  { id: 'CSE-102', roomNumber: 'CSE-102', name: 'CSE Lecture Hall 102', department: 'CSE', block: 'CSE Block', allocatedSection: 'CSE-3B', type: 'CLASSROOM', capacity: 75, equipment: ['Projector'], currentStatus: 'FREE', instructorId: 'FAC_CSE_01', schedule: buildRoomSchedule({}) },
  { id: 'CSE-C201', roomNumber: 'CSE-C201', name: 'Lecture Hall 201', department: 'CSE', block: 'CSE Block', allocatedSection: 'CSE-5A / CSE-5B', type: 'CLASSROOM', capacity: 80, equipment: ['Smart Board', 'Projector'], currentStatus: 'FREE', instructorId: 'FAC_CSE_02', schedule: buildRoomSchedule({}) },
  { id: 'CSE-C301', roomNumber: 'CSE-C301', name: 'Smart Classroom 301', department: 'CSE', block: 'CSE Block', allocatedSection: 'CSE-7A / CSE-7B', type: 'CLASSROOM', capacity: 70, equipment: ['Smart Board', 'Projector'], currentStatus: 'FREE', instructorId: 'FAC_CSE_03', schedule: buildRoomSchedule({}) },
  { id: 'ECE-101', roomNumber: 'ECE-101', name: 'ECE Lecture Hall 101', department: 'ECE', block: 'ECE Block', allocatedSection: 'ECE-3A', type: 'CLASSROOM', capacity: 65, equipment: ['Projector'], currentStatus: 'FREE', instructorId: 'HOD_ECE', schedule: buildRoomSchedule({}) },
  { id: 'ECE-C304', roomNumber: 'ECE-C304', name: 'ECE Smart Classroom 304', department: 'ECE', block: 'ECE Block', allocatedSection: 'ECE-5A / ECE-3A', type: 'CLASSROOM', capacity: 65, equipment: ['Smart Board', 'Projector'], currentStatus: 'FREE', instructorId: 'HOD_ECE', schedule: buildRoomSchedule({}) },
  { id: 'MECH-C102', roomNumber: 'MECH-C102', name: 'Mechanical Lecture Hall 102', department: 'MC', block: 'MC Block', allocatedSection: 'MC-3A / MC-5A', type: 'CLASSROOM', capacity: 65, equipment: ['Projector'], currentStatus: 'FREE', instructorId: 'HOD_MC', schedule: buildRoomSchedule({}) },
  { id: 'ISE-LAB-01', roomNumber: 'ISE-LAB-01', name: 'DBMS & Web Technology Lab', department: 'ISE', block: 'ISE Block', allocatedSection: 'ISE-5A', type: 'LAB', capacity: 60, equipment: ['60 Workstations', 'Oracle/MySQL'], currentStatus: 'FREE', instructorId: 'FAC_ISE_01', schedule: buildRoomSchedule({}) },
  { id: 'ISE-LAB-02', roomNumber: 'ISE-LAB-02', name: 'Software Engineering & Testing Lab', department: 'ISE', block: 'ISE Block', allocatedSection: 'ISE-3A / ISE-3B', type: 'LAB', capacity: 60, equipment: ['60 Workstations', 'CI Tools'], currentStatus: 'FREE', instructorId: 'FAC_ISE_03', schedule: buildRoomSchedule({}) },
  { id: 'ISE-LAB-03', roomNumber: 'ISE-LAB-03', name: 'Information Security & Cloud Lab', department: 'ISE', block: 'ISE Block', allocatedSection: 'ISE-7A', type: 'LAB', capacity: 48, equipment: ['48 Workstations', 'Cloud Sandbox'], currentStatus: 'FREE', instructorId: 'FAC_ISE_04', schedule: buildRoomSchedule({ Tuesday: { S8: 'MAINTENANCE' } }) },
  { id: 'CSE-LAB-01', roomNumber: 'CSE-LAB-01', name: 'Programming & Algorithms Lab', department: 'CSE', block: 'CSE Block', allocatedSection: 'CSE-3A / CSE-3B', type: 'LAB', capacity: 60, equipment: ['60 Workstations'], currentStatus: 'FREE', instructorId: 'FAC_CSE_01', schedule: buildRoomSchedule({}) },
  { id: 'CSE-L101', roomNumber: 'CSE-L101', name: 'AI & Data Science Lab (Lab 1)', department: 'CSE', block: 'CSE Block', allocatedSection: 'CSE-5A / CSE-7A', type: 'LAB', capacity: 60, equipment: ['GPU Workstations'], currentStatus: 'FREE', instructorId: 'FAC_CSE_01', schedule: buildRoomSchedule({}) },
  { id: 'CSE-L102', roomNumber: 'CSE-L102', name: 'Networks & Cloud Computing Lab (Lab 2)', department: 'CSE', block: 'CSE Block', allocatedSection: 'CSE-5B / CSE-7B', type: 'LAB', capacity: 45, equipment: ['Cisco Switches', 'Servers'], currentStatus: 'FREE', instructorId: 'FAC_CSE_04', schedule: buildRoomSchedule({}) },
  { id: 'ECE-L301', roomNumber: 'ECE-L301', name: 'VLSI & Embedded Systems Lab', department: 'ECE', block: 'ECE Block', allocatedSection: 'ECE-5A / ECE-7A', type: 'LAB', capacity: 40, equipment: ['FPGA Kits', 'Oscilloscopes'], currentStatus: 'FREE', instructorId: 'HOD_ECE', schedule: buildRoomSchedule({ Tuesday: { S2: 'MAINTENANCE' } }) },
  { id: 'MECH-L105', roomNumber: 'MECH-L105', name: 'CAD/CAM & Robotics Workshop', department: 'MC', block: 'MC Block', allocatedSection: 'MC-3A / MC-5A', type: 'LAB', capacity: 50, equipment: ['CAD Stations', 'CNC Trainers'], currentStatus: 'FREE', instructorId: 'HOD_MC', schedule: buildRoomSchedule({ Friday: { S1: 'MAINTENANCE', S2: 'MAINTENANCE' } }) },
];

export const INITIAL_APPOINTMENTS: StudentAppointment[] = [];
export const INITIAL_MEETINGS: GroupMeeting[] = [];
export const INITIAL_ROOM_BOOKINGS: RoomBooking[] = [];
export const INITIAL_ROOM_REQUESTS: RoomBookingRequest[] = [];
export const INITIAL_NOTIFICATIONS: AppNotification[] = [];
export const INITIAL_CHANGE_HISTORY: TimetableChangeRecord[] = [];
