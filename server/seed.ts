import {
  DAYS_OF_WEEK,
  getAcademicYearFromAuid,
  getDegreeFromAuid,
  getDepartmentFromAuid,
  getNextDateForDay,
  TIME_SLOTS,
  type DayOfWeek,
  type RoomStatus,
  type ServerRoom,
  type ServerRoomBooking,
  type ServerWeeklyTimetable,
  type UserRole,
} from './schedule.ts';

export const INSTITUTION_PASSWORD = process.env.INSTITUTION_DEFAULT_PASSWORD || 'acharya@1234';

export interface SeedUser {
  id: string;
  auid: string | null;
  role: UserRole;
  roles: UserRole[];
  name: string;
  department: string | null;
  password: string;
  email: string;
  phone: string;
  section?: string;
  profilePhoto?: string;
  designation?: string;
  subjects?: string[];
  assignedSections?: string[];
  cabin?: string;
  semester?: string;
  academicYear?: string;
  degree?: string;
  collegeName?: string;
}

type DayPlan = Partial<Record<string, { type: string; title: string; subtitle?: string; room?: string }>>;

export function buildWeeklyTimetable(plans: Partial<Record<DayOfWeek, DayPlan>>): ServerWeeklyTimetable {
  const tt = {} as ServerWeeklyTimetable;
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

const FIRST_NAMES = [
  'Aarav', 'Ananya', 'Rohan', 'Diya', 'Karthik', 'Sneha', 'Vikram', 'Meera',
  'Aditya', 'Priya', 'Siddharth', 'Kavya', 'Nikhil', 'Pooja', 'Arjun', 'Divya',
  'Varun', 'Shruti', 'Pranav', 'Neha', 'Abhishek', 'Ishita', 'Tejas', 'Swathi',
];
const LAST_NAMES = [
  'Sharma', 'Iyer', 'Kulkarni', 'Nair', 'Reddy', 'Patil', 'Joshi', 'Deshmukh',
  'Verma', 'Hegde', 'Bhat', 'Rao', 'Menon', 'Gowda', 'Shetty', 'Kamath',
];

export function makeStudentName(num: number): string {
  const f = FIRST_NAMES[(num - 1) % FIRST_NAMES.length];
  const l = LAST_NAMES[Math.floor((num - 1) / FIRST_NAMES.length) % LAST_NAMES.length];
  return `${f} ${l}`;
}

export function buildIseBatchStudents(): SeedUser[] {
  const students: SeedUser[] = [];
  for (let i = 1; i <= 250; i++) {
    const numStr = String(i).padStart(3, '0');
    const auid = `AIT24BEIS${numStr}`;
    const id = `STU_${auid}`;
    const derived = getDepartmentFromAuid(auid);
    const name = makeStudentName(i);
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
    students.push({
      id,
      auid,
      role: 'STUDENT',
      roles: ['STUDENT'],
      name,
      department: derived?.deptCode ?? 'ISE',
      password: INSTITUTION_PASSWORD,
      email: `${auid.toLowerCase()}@acharya.ac.in`,
      phone: `+91 98450 ${String(10000 + i).slice(-5)}`,
      section,
      semester,
      academicYear: getAcademicYearFromAuid(auid),
      degree: getDegreeFromAuid(auid),
      profilePhoto: `/api/avatar/${id}.svg`,
    });
  }
  return students;
}

export const SEED_STUDENTS: SeedUser[] = buildIseBatchStudents();

export const SEED_STAFF: SeedUser[] = [
  // 5 ISE Faculty (Prof. Mithuna holds both FACULTY and HOD roles)
  {
    id: 'FAC_ISE_01',
    auid: 'FAC-ISE-01',
    role: 'FACULTY',
    roles: ['FACULTY'],
    name: 'Prof. Durga Rao',
    department: 'ISE',
    password: INSTITUTION_PASSWORD,
    email: 'durgarow.beis@acharya.ac.in',
    phone: '+91 98451 20101',
    designation: 'Associate Professor',
    subjects: ['Database Management Systems', 'Data Mining'],
    assignedSections: ['ISE-5A', 'ISE-5B'],
    cabin: 'ISE Faculty Cabin 201, ISE Block',
  },
  {
    id: 'FAC_ISE_02',
    auid: 'FAC-ISE-02',
    role: 'FACULTY',
    roles: ['FACULTY'],
    name: 'Dr. Pankaj Kumar',
    department: 'ISE',
    password: INSTITUTION_PASSWORD,
    email: 'pankaj.beis@acharya.ac.in',
    phone: '+91 98451 20102',
    designation: 'Professor',
    subjects: ['Web Technologies', 'Cloud Computing'],
    assignedSections: ['ISE-3C', 'ISE-5A', 'ISE-7A'],
    cabin: 'ISE Faculty Cabin 202, ISE Block',
  },
  {
    id: 'FAC_ISE_03',
    auid: 'FAC-ISE-03',
    role: 'FACULTY',
    roles: ['FACULTY', 'HOD'],
    name: 'Prof. Mithuna',
    department: 'ISE',
    password: INSTITUTION_PASSWORD,
    email: 'mithuna.beis@acharya.ac.in',
    phone: '+91 98451 20103',
    designation: 'Professor | Head of Department (ISE)',
    subjects: [
      'Software Engineering',
      'Database Management Systems',
      'Web Technology',
      'Software Architecture',
      'Information Security',
    ],
    assignedSections: ['ISE-3C', 'ISE-3D', 'ISE-5A', 'ISE-7A', 'ISE-7B'],
    cabin: 'ISE HOD Office, ISE Block',
  },
  {
    id: 'FAC_ISE_04',
    auid: 'FAC-ISE-04',
    role: 'FACULTY',
    roles: ['FACULTY'],
    name: 'Prof. Arun Kumar',
    department: 'ISE',
    password: INSTITUTION_PASSWORD,
    email: 'arun.beis@acharya.ac.in',
    phone: '+91 98451 20104',
    designation: 'Assistant Professor',
    subjects: ['Computer Networks', 'Information Security'],
    assignedSections: ['ISE-5B', 'ISE-7A'],
    cabin: 'ISE Faculty Cabin 206, ISE Block',
  },
  {
    id: 'FAC_ISE_05',
    auid: 'FAC-ISE-05',
    role: 'FACULTY',
    roles: ['FACULTY'],
    name: 'Dr. Yogesh Sharma',
    department: 'ISE',
    password: INSTITUTION_PASSWORD,
    email: 'yogesh.beis@acharya.ac.in',
    phone: '+91 98451 20105',
    designation: 'Associate Professor',
    subjects: ['Big Data Analytics', 'Operating Systems'],
    assignedSections: ['ISE-3D', 'ISE-5B', 'ISE-7B'],
    cabin: 'ISE Faculty Cabin 208, ISE Block',
  },
  // 5 CSE Faculty (Dr. Kalavenugopal holds both FACULTY and HOD roles)
  {
    id: 'FAC_CSE_01',
    auid: 'FAC-CSE-01',
    role: 'FACULTY',
    roles: ['FACULTY'],
    name: 'Prof. Aman Gupta',
    department: 'CSE',
    password: INSTITUTION_PASSWORD,
    email: 'amangupta.becs@acharya.ac.in',
    phone: '+91 98452 20201',
    designation: 'Associate Professor',
    subjects: ['Data Structures & Algorithms', 'Machine Learning'],
    assignedSections: ['CSE-5A', 'CSE-5B', 'CSE-7A'],
    cabin: 'CSE Block, Cabin C-204',
  },
  {
    id: 'FAC_CSE_02',
    auid: 'FAC-CSE-02',
    role: 'FACULTY',
    roles: ['FACULTY'],
    name: 'Dr. Srinivas Murthy',
    department: 'CSE',
    password: INSTITUTION_PASSWORD,
    email: 'srinivasmurthy.becs@acharya.ac.in',
    phone: '+91 98452 20202',
    designation: 'Professor',
    subjects: ['Operating Systems', 'Compiler Design'],
    assignedSections: ['CSE-5A', 'CSE-7A', 'CSE-7B'],
    cabin: 'CSE Block, Cabin C-207',
  },
  {
    id: 'FAC_CSE_03',
    auid: 'FAC-CSE-03',
    role: 'FACULTY',
    roles: ['FACULTY', 'HOD'],
    name: 'Dr. Kalavenugopal',
    department: 'CSE',
    password: INSTITUTION_PASSWORD,
    email: 'kalavenugopal.becs@acharya.ac.in',
    phone: '+91 98452 20203',
    designation: 'Professor | Head of Department (CSE)',
    subjects: ['Artificial Intelligence', 'Software Architecture'],
    assignedSections: ['CSE-7A', 'CSE-7B'],
    cabin: 'CSE Block, HOD Chamber C-101',
  },
  {
    id: 'FAC_CSE_04',
    auid: 'FAC-CSE-04',
    role: 'FACULTY',
    roles: ['FACULTY'],
    name: 'Prof. Sachin Patil',
    department: 'CSE',
    password: INSTITUTION_PASSWORD,
    email: 'sachin.becs@acharya.ac.in',
    phone: '+91 98452 20204',
    designation: 'Assistant Professor',
    subjects: ['Computer Networks', 'Distributed Systems'],
    assignedSections: ['CSE-5A', 'CSE-5B'],
    cabin: 'CSE Block, Cabin C-212',
  },
  {
    id: 'FAC_CSE_05',
    auid: 'FAC-CSE-05',
    role: 'FACULTY',
    roles: ['FACULTY'],
    name: 'Prof. Akshatha Rao',
    department: 'CSE',
    password: INSTITUTION_PASSWORD,
    email: 'akshatha.becs@acharya.ac.in',
    phone: '+91 98452 20205',
    designation: 'Assistant Professor',
    subjects: ['Database Management Systems', 'Cloud Computing'],
    assignedSections: ['CSE-3A', 'CSE-5B', 'CSE-7A'],
    cabin: 'CSE Block, Cabin C-215',
  },
  // Department HODs for ECE and MC
  {
    id: 'HOD_ECE',
    auid: 'HOD-ECE',
    role: 'HOD',
    roles: ['HOD'],
    name: 'Dr. Ramesh',
    department: 'ECE',
    password: INSTITUTION_PASSWORD,
    email: 'ramesh.beec@acharya.ac.in',
    phone: '+91 98453 23003',
    designation: 'Professor | Head of Department (ECE)',
    subjects: ['Communication Systems', 'RF & Microwave Engg'],
    assignedSections: ['ECE-5A', 'ECE-7A'],
    cabin: 'ECE Block, HOD Chamber E-101',
  },
  {
    id: 'HOD_MC',
    auid: 'HOD-MC',
    role: 'HOD',
    roles: ['HOD'],
    name: 'Dr. Tarun',
    department: 'MC',
    password: INSTITUTION_PASSWORD,
    email: 'tarun.bemc@acharya.ac.in',
    phone: '+91 98454 23004',
    designation: 'Professor | Head of Department (MC)',
    subjects: ['Fluid Mechanics', 'Heat Transfer'],
    assignedSections: ['MC-5A', 'MC-7A'],
    cabin: 'MC Block, HOD Chamber M-101',
  },
];

export const SEED_FACULTY: SeedUser[] = SEED_STAFF.filter((u) => u.roles.includes('FACULTY'));
export const SEED_HODS: SeedUser[] = SEED_STAFF.filter((u) => u.roles.includes('HOD'));

export const SEED_PRINCIPAL: SeedUser = {
  id: 'PRINC001',
  auid: null,
  role: 'PRINCIPAL',
  roles: ['PRINCIPAL'],
  name: 'Dr. C. K. Marigowda',
  department: null,
  password: INSTITUTION_PASSWORD,
  email: 'marigowda.be@acharya.ac.in',
  phone: '+91 80 2839 6001',
  designation: 'Principal',
  collegeName: 'Acharya Institute of Technology',
};

export const SEED_FACULTY_AND_HODS: SeedUser[] = SEED_STAFF;

export const SEED_ROOMS: ServerRoom[] = [
  { id: 'ISE-101', roomNumber: 'ISE-101', name: 'ISE Lecture Hall 101', department: 'ISE', block: 'ISE Block', allocatedSection: 'ISE-3A', type: 'CLASSROOM', capacity: 70, currentStatus: 'FREE', schedule: buildRoomSchedule({}) },
  { id: 'ISE-102', roomNumber: 'ISE-102', name: 'ISE Lecture Hall 102', department: 'ISE', block: 'ISE Block', allocatedSection: 'ISE-3B', type: 'CLASSROOM', capacity: 70, currentStatus: 'FREE', schedule: buildRoomSchedule({}) },
  { id: 'ISE-103', roomNumber: 'ISE-103', name: 'ISE Smart Classroom 103', department: 'ISE', block: 'ISE Block', allocatedSection: 'ISE-5A', type: 'CLASSROOM', capacity: 75, currentStatus: 'FREE', schedule: buildRoomSchedule({}) },
  { id: 'ISE-104', roomNumber: 'ISE-104', name: 'ISE Lecture Hall 104', department: 'ISE', block: 'ISE Block', allocatedSection: 'ISE-5B', type: 'CLASSROOM', capacity: 65, currentStatus: 'FREE', schedule: buildRoomSchedule({}) },
  { id: 'ISE-105', roomNumber: 'ISE-105', name: 'ISE Seminar & Project Room 105', department: 'ISE', block: 'ISE Block', allocatedSection: 'ISE-7A', type: 'CLASSROOM', capacity: 60, currentStatus: 'FREE', schedule: buildRoomSchedule({}) },
  { id: 'CSE-101', roomNumber: 'CSE-101', name: 'CSE Lecture Hall 101', department: 'CSE', block: 'CSE Block', allocatedSection: 'CSE-3A', type: 'CLASSROOM', capacity: 75, currentStatus: 'FREE', schedule: buildRoomSchedule({}) },
  { id: 'CSE-102', roomNumber: 'CSE-102', name: 'CSE Lecture Hall 102', department: 'CSE', block: 'CSE Block', allocatedSection: 'CSE-3B', type: 'CLASSROOM', capacity: 75, currentStatus: 'FREE', schedule: buildRoomSchedule({}) },
  { id: 'CSE-C201', roomNumber: 'CSE-C201', name: 'Lecture Hall 201', department: 'CSE', block: 'CSE Block', allocatedSection: 'CSE-5A / CSE-5B', type: 'CLASSROOM', capacity: 80, currentStatus: 'FREE', schedule: buildRoomSchedule({}) },
  { id: 'CSE-C301', roomNumber: 'CSE-C301', name: 'Smart Classroom 301', department: 'CSE', block: 'CSE Block', allocatedSection: 'CSE-7A / CSE-7B', type: 'CLASSROOM', capacity: 70, currentStatus: 'FREE', schedule: buildRoomSchedule({}) },
  { id: 'ECE-101', roomNumber: 'ECE-101', name: 'ECE Lecture Hall 101', department: 'ECE', block: 'ECE Block', allocatedSection: 'ECE-3A', type: 'CLASSROOM', capacity: 65, currentStatus: 'FREE', schedule: buildRoomSchedule({}) },
  { id: 'ECE-C304', roomNumber: 'ECE-C304', name: 'ECE Smart Classroom 304', department: 'ECE', block: 'ECE Block', allocatedSection: 'ECE-5A / ECE-3A', type: 'CLASSROOM', capacity: 65, currentStatus: 'FREE', schedule: buildRoomSchedule({}) },
  { id: 'MECH-C102', roomNumber: 'MECH-C102', name: 'Mechanical Lecture Hall 102', department: 'MC', block: 'MC Block', allocatedSection: 'MC-3A / MC-5A', type: 'CLASSROOM', capacity: 65, currentStatus: 'FREE', schedule: buildRoomSchedule({}) },
  { id: 'ISE-LAB-01', roomNumber: 'ISE-LAB-01', name: 'DBMS & Web Technology Lab', department: 'ISE', block: 'ISE Block', allocatedSection: 'ISE-5A', type: 'LAB', capacity: 60, currentStatus: 'FREE', schedule: buildRoomSchedule({}) },
  { id: 'ISE-LAB-02', roomNumber: 'ISE-LAB-02', name: 'Software Engineering & Testing Lab', department: 'ISE', block: 'ISE Block', allocatedSection: 'ISE-3A / ISE-3B', type: 'LAB', capacity: 60, currentStatus: 'FREE', schedule: buildRoomSchedule({}) },
  { id: 'ISE-LAB-03', roomNumber: 'ISE-LAB-03', name: 'Information Security & Cloud Lab', department: 'ISE', block: 'ISE Block', allocatedSection: 'ISE-7A', type: 'LAB', capacity: 48, currentStatus: 'FREE', schedule: buildRoomSchedule({ Tuesday: { S8: 'MAINTENANCE' } }) },
  { id: 'CSE-LAB-01', roomNumber: 'CSE-LAB-01', name: 'Programming & Algorithms Lab', department: 'CSE', block: 'CSE Block', allocatedSection: 'CSE-3A / CSE-3B', type: 'LAB', capacity: 60, currentStatus: 'FREE', schedule: buildRoomSchedule({}) },
  { id: 'CSE-L101', roomNumber: 'CSE-L101', name: 'AI & Data Science Lab (Lab 1)', department: 'CSE', block: 'CSE Block', allocatedSection: 'CSE-5A / CSE-7A', type: 'LAB', capacity: 60, currentStatus: 'FREE', schedule: buildRoomSchedule({}) },
  { id: 'CSE-L102', roomNumber: 'CSE-L102', name: 'Networks & Cloud Computing Lab (Lab 2)', department: 'CSE', block: 'CSE Block', allocatedSection: 'CSE-5B / CSE-7B', type: 'LAB', capacity: 45, currentStatus: 'FREE', schedule: buildRoomSchedule({}) },
  { id: 'ECE-L301', roomNumber: 'ECE-L301', name: 'VLSI & Embedded Systems Lab', department: 'ECE', block: 'ECE Block', allocatedSection: 'ECE-5A / ECE-7A', type: 'LAB', capacity: 40, currentStatus: 'FREE', schedule: buildRoomSchedule({ Tuesday: { S2: 'MAINTENANCE' } }) },
  { id: 'MECH-L105', roomNumber: 'MECH-L105', name: 'CAD/CAM & Robotics Workshop', department: 'MC', block: 'MC Block', allocatedSection: 'MC-3A / MC-5A', type: 'LAB', capacity: 50, currentStatus: 'FREE', schedule: buildRoomSchedule({ Friday: { S1: 'MAINTENANCE', S2: 'MAINTENANCE' } }) },
];

export const SEED_TIMETABLES: Array<{ ownerId: string; ownerName: string; role: UserRole; timetable: ServerWeeklyTimetable }> = [
  {
    ownerId: 'FAC_ISE_01',
    ownerName: 'Prof. Durga Rao',
    role: 'FACULTY',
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
      Thursday: {
        S2: { type: 'CLASS', title: 'Data Mining', subtitle: 'ISE-5B', room: 'ISE-104' },
      },
      Friday: {
        S2: { type: 'CLASS', title: 'Database Management Systems', subtitle: 'ISE-5A', room: 'ISE-103' },
      },
    }),
  },
  {
    ownerId: 'FAC_ISE_02',
    ownerName: 'Dr. Pankaj Kumar',
    role: 'FACULTY',
    timetable: buildWeeklyTimetable({
      Monday: {
        S2: { type: 'CLASS', title: 'Web Technologies', subtitle: 'ISE-5A', room: 'ISE-103' },
        S5: { type: 'CLASS', title: 'Cloud Computing', subtitle: 'ISE-7A', room: 'ISE-105' },
      },
      Tuesday: {
        S1: { type: 'CLASS', title: 'Cloud Computing', subtitle: 'ISE-7A', room: 'ISE-105' },
        S4: { type: 'CLASS', title: 'Web Technologies', subtitle: 'ISE-3C', room: 'ISE-101' },
      },
      Wednesday: {
        S2: { type: 'CLASS', title: 'Cloud Computing Lab', subtitle: 'ISE-7A', room: 'ISE-LAB-03' },
      },
      Thursday: {
        S1: { type: 'CLASS', title: 'Web Technologies', subtitle: 'ISE-5A', room: 'ISE-103' },
        S7: { type: 'CLASS', title: 'Cloud Computing', subtitle: 'ISE-7A', room: 'ISE-105' },
      },
      Friday: {
        S4: { type: 'CLASS', title: 'Web Tech Lab', subtitle: 'ISE-5A', room: 'ISE-LAB-01' },
      },
    }),
  },
  {
    ownerId: 'FAC_ISE_03',
    ownerName: 'Prof. Mithuna',
    role: 'FACULTY',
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
    ownerId: 'FAC_ISE_04',
    ownerName: 'Prof. Arun Kumar',
    role: 'FACULTY',
    timetable: buildWeeklyTimetable({
      Monday: {
        S2: { type: 'CLASS', title: 'Computer Networks', subtitle: 'ISE-5B', room: 'ISE-104' },
        S8: { type: 'CLASS', title: 'Information Security', subtitle: 'ISE-7A', room: 'ISE-105' },
      },
      Tuesday: {
        S2: { type: 'CLASS', title: 'Computer Networks', subtitle: 'ISE-5B', room: 'ISE-104' },
        S5: { type: 'CLASS', title: 'Security Lab', subtitle: 'ISE-7A', room: 'ISE-LAB-03' },
      },
      Wednesday: {
        S1: { type: 'CLASS', title: 'Information Security', subtitle: 'ISE-7A', room: 'ISE-105' },
      },
      Thursday: {
        S4: { type: 'CLASS', title: 'Computer Networks', subtitle: 'ISE-5B', room: 'ISE-104' },
      },
      Friday: {
        S2: { type: 'CLASS', title: 'Information Security', subtitle: 'ISE-7A', room: 'ISE-105' },
      },
    }),
  },
  {
    ownerId: 'FAC_ISE_05',
    ownerName: 'Dr. Yogesh Sharma',
    role: 'FACULTY',
    timetable: buildWeeklyTimetable({
      Monday: {
        S1: { type: 'CLASS', title: 'Operating Systems', subtitle: 'ISE-3D', room: 'ISE-102' },
        S5: { type: 'CLASS', title: 'Big Data Analytics', subtitle: 'ISE-7B', room: 'ISE-105' },
      },
      Tuesday: {
        S1: { type: 'CLASS', title: 'Big Data Analytics', subtitle: 'ISE-7B', room: 'ISE-105' },
        S7: { type: 'CLASS', title: 'Operating Systems', subtitle: 'ISE-5B', room: 'ISE-104' },
      },
      Wednesday: {
        S2: { type: 'CLASS', title: 'Operating Systems', subtitle: 'ISE-3D', room: 'ISE-102' },
      },
      Thursday: {
        S1: { type: 'CLASS', title: 'Big Data Analytics', subtitle: 'ISE-7B', room: 'ISE-105' },
        S7: { type: 'CLASS', title: 'Big Data Lab', subtitle: 'ISE-7B', room: 'ISE-LAB-03' },
      },
      Friday: {
        S2: { type: 'CLASS', title: 'Operating Systems', subtitle: 'ISE-5B', room: 'ISE-104' },
      },
    }),
  },
  {
    ownerId: 'FAC_CSE_01',
    ownerName: 'Prof. Aman Gupta',
    role: 'FACULTY',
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
    ownerId: 'FAC_CSE_02',
    ownerName: 'Dr. Srinivas Murthy',
    role: 'FACULTY',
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
      Thursday: {
        S2: { type: 'CLASS', title: 'Compiler Design', subtitle: 'CSE-7A', room: 'CSE-C301' },
      },
      Friday: {
        S1: { type: 'CLASS', title: 'Operating Systems', subtitle: 'CSE-5A', room: 'CSE-C201' },
      },
    }),
  },
  {
    ownerId: 'FAC_CSE_03',
    ownerName: 'Dr. Kalavenugopal',
    role: 'FACULTY',
    timetable: buildWeeklyTimetable({
      Monday: {
        S2: { type: 'CLASS', title: 'Artificial Intelligence', subtitle: 'CSE-7A', room: 'CSE-C301' },
      },
      Tuesday: {
        S2: { type: 'CLASS', title: 'Software Architecture', subtitle: 'CSE-7B', room: 'CSE-C301' },
        S4: { type: 'CLASS', title: 'Software Architecture', subtitle: 'CSE-7B', room: 'CSE-C301' },
      },
      Wednesday: {
        S1: { type: 'CLASS', title: 'Artificial Intelligence', subtitle: 'CSE-7A', room: 'CSE-C301' },
      },
      Thursday: {
        S4: { type: 'CLASS', title: 'Software Architecture', subtitle: 'CSE-7B', room: 'CSE-C301' },
      },
      Friday: {
        S2: { type: 'CLASS', title: 'Artificial Intelligence', subtitle: 'CSE-7A', room: 'CSE-C301' },
      },
    }),
  },
  {
    ownerId: 'FAC_CSE_04',
    ownerName: 'Prof. Sachin Patil',
    role: 'FACULTY',
    timetable: buildWeeklyTimetable({
      Monday: {
        S1: { type: 'CLASS', title: 'Computer Networks', subtitle: 'CSE-5B', room: 'CSE-L102' },
        S7: { type: 'CLASS', title: 'CN Lab', subtitle: 'CSE-5A', room: 'CSE-L102' },
      },
      Tuesday: {
        S2: { type: 'CLASS', title: 'Distributed Systems', subtitle: 'CSE-5B', room: 'CSE-C201' },
        S8: { type: 'CLASS', title: 'CN Lab', subtitle: 'CSE-5B', room: 'CSE-L102' },
      },
      Wednesday: {
        S4: { type: 'CLASS', title: 'Computer Networks', subtitle: 'CSE-5A', room: 'CSE-L102' },
      },
      Thursday: {
        S5: { type: 'CLASS', title: 'Computer Networks', subtitle: 'CSE-5B', room: 'CSE-L102' },
      },
      Friday: {
        S4: { type: 'CLASS', title: 'Distributed Systems', subtitle: 'CSE-5A', room: 'CSE-C201' },
      },
    }),
  },
  {
    ownerId: 'FAC_CSE_05',
    ownerName: 'Prof. Akshatha Rao',
    role: 'FACULTY',
    timetable: buildWeeklyTimetable({
      Monday: {
        S2: { type: 'CLASS', title: 'Database Management Systems', subtitle: 'CSE-5B', room: 'CSE-C201' },
        S7: { type: 'CLASS', title: 'DBMS Lab', subtitle: 'CSE-5B', room: 'CSE-L102' },
      },
      Tuesday: {
        S4: { type: 'CLASS', title: 'Cloud Computing', subtitle: 'CSE-7A', room: 'CSE-C301' },
      },
      Wednesday: {
        S7: { type: 'CLASS', title: 'DBMS Lab', subtitle: 'CSE-5A', room: 'CSE-L102' },
      },
      Thursday: {
        S2: { type: 'CLASS', title: 'Database Management Systems', subtitle: 'CSE-3A', room: 'CSE-101' },
      },
      Friday: {
        S1: { type: 'CLASS', title: 'Cloud Computing', subtitle: 'CSE-7A', room: 'CSE-C301' },
      },
    }),
  },
  {
    ownerId: 'HOD_ECE',
    ownerName: 'Dr. Ramesh',
    role: 'HOD',
    timetable: buildWeeklyTimetable({
      Monday: { S4: { type: 'CLASS', title: 'Communication Systems', subtitle: 'ECE-5A', room: 'ECE-C304' } },
      Tuesday: { S1: { type: 'CLASS', title: 'Communication Systems', subtitle: 'ECE-5A', room: 'ECE-C304' } },
      Wednesday: { S5: { type: 'CLASS', title: 'RF & Microwave Engg', subtitle: 'ECE-7A', room: 'ECE-C304' } },
      Friday: { S1: { type: 'CLASS', title: 'Communication Systems', subtitle: 'ECE-5A', room: 'ECE-C304' } },
    }),
  },
  {
    ownerId: 'HOD_MC',
    ownerName: 'Dr. Tarun',
    role: 'HOD',
    timetable: buildWeeklyTimetable({
      Monday: { S2: { type: 'CLASS', title: 'Fluid Mechanics', subtitle: 'MC-5A', room: 'MECH-L105' } },
      Wednesday: { S1: { type: 'CLASS', title: 'Fluid Mechanics', subtitle: 'MC-5A', room: 'MECH-L105' } },
      Thursday: { S5: { type: 'CLASS', title: 'Heat Transfer', subtitle: 'MC-7A', room: 'MECH-L105' } },
    }),
  },
  {
    ownerId: 'PRINC001',
    ownerName: 'Dr. C. K. Marigowda',
    role: 'PRINCIPAL',
    timetable: buildWeeklyTimetable({}),
  },
];

export const SEED_BOOKINGS: ServerRoomBooking[] = [
  {
    id: 'BK-101',
    roomId: 'CSE-L101',
    roomNumber: 'CSE-L101',
    roomName: 'AI & Data Science Lab (Lab 1)',
    roomType: 'LAB',
    department: 'CSE',
    section: 'CSE-7A',
    facultyId: 'FAC_CSE_01',
    facultyName: 'Prof. Aman Gupta',
    facultyRole: 'FACULTY',
    day: 'Thursday',
    date: getNextDateForDay('Thursday'),
    startSlotId: 'S8',
    endSlotId: 'S8',
    slotIds: ['S8'],
    startMinutes: 14 * 60 + 35,
    endMinutes: 15 * 60 + 30,
    startTime: '02:35 PM',
    endTime: '03:30 PM',
    timeRange: '02:35 PM – 03:30 PM',
    purpose: 'Extra AI & ML Lab Session',
    status: 'BOOKED',
    createdAt: new Date(Date.now() - 86400000).toISOString(),
  },
];
