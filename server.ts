import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  authenticateUser,
  cancelBookingById,
  cancelGroupMeetingDb,
  checkFacultyAvailabilityServer,
  computeFacultyFreeIntervalsServer,
  createBookingAtomic,
  createGroupMeetingDb,
  createStudentAppointmentDb,
  getBootstrapDirectory,
  getStudentAvatarSvg,
  getUserById,
  hasAnyRole,
  hasRole,
  insertNotificationDb,
  listBookings,
  listGroupMeetingsDb,
  listNotificationsDb,
  listStudentAppointmentsDb,
  markNotificationReadDb,
  processDueMeetingReminders,
  rescheduleGroupMeetingDb,
  rescheduleStudentAppointmentDb,
  respondGroupMeetingDb,
  respondStudentAppointmentDb,
  searchFacultyDirectoryServer,
  syncScheduleState,
  updateUserProfileDb,
  type AuthUserSummary,
} from './server/db.ts';
import type { RoomType, UserRole } from './server/schedule.ts';

const PORT = Number(process.env.PORT) || 3000;
const SESSION_COOKIE = 'fc_session';
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

interface SessionPayload {
  uid: string;
  role: UserRole;
  exp: number;
}

interface AuthenticatedRequest extends Request {
  authUser?: AuthUserSummary;
}

function signSessionToken(user: AuthUserSummary): string {
  const payload: SessionPayload = {
    uid: user.id,
    role: user.role,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string | undefined): AuthUserSummary | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!payload.uid || !payload.exp || payload.exp < Date.now()) return null;
    return getUserById(payload.uid, payload.role);
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) result[key] = decodeURIComponent(val);
  }
  return result;
}

function extractSessionUser(req: Request): AuthUserSummary | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearerUser = verifySessionToken(authHeader.slice(7).trim());
    if (bearerUser) return bearerUser;
  }
  const cookies = parseCookies(req.headers.cookie);
  return verifySessionToken(cookies[SESSION_COOKIE]);
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const attrs = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
  ];
  if (isHttps) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const attrs = [`${SESSION_COOKIE}=`, 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (isHttps) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function requireCsrfCheck(req: Request, res: Response, next: NextFunction): void {
  const hasCustomHeader = req.headers['x-requested-with'] === 'XMLHttpRequest';
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;

  let originMatchesHost = false;
  if (origin && host) {
    try {
      originMatchesHost = new URL(origin).host === host;
    } catch {
      originMatchesHost = false;
    }
  }

  if (!hasCustomHeader && !originMatchesHost) {
    res.status(403).json({ ok: false, message: 'Invalid request origin.' });
    return;
  }
  next();
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const user = extractSessionUser(req);
  if (!user) {
    res.status(401).json({ ok: false, message: 'Authentication required.' });
    return;
  }
  req.authUser = user;
  next();
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Auth routes
  app.post('/api/auth/login', requireCsrfCheck, (req: Request, res: Response) => {
    const { role, identifier, password } = req.body ?? {};
    if (typeof role !== 'string' || typeof identifier !== 'string' || typeof password !== 'string') {
      res.status(400).json({ ok: false, message: 'Role, ID, and password are required.' });
      return;
    }
    const result = authenticateUser(role as UserRole, identifier, password);
    if (!result.ok) {
      res.status(401).json({ ok: false, message: result.message });
      return;
    }
    const token = signSessionToken(result.user);
    setSessionCookie(req, res, token);
    res.json({ ok: true, user: result.user, token, message: `Welcome back, ${result.user.name}` });
  });

  app.post('/api/auth/logout', requireCsrfCheck, (req: Request, res: Response) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', (req: Request, res: Response) => {
    const user = extractSessionUser(req);
    if (!user) {
      res.json({ authenticated: false });
      return;
    }
    const token = signSessionToken(user);
    res.json({ authenticated: true, user, token });
  });

  app.post('/api/auth/switch-role', requireCsrfCheck, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    const requestedRole = req.body?.role;
    if (
      requestedRole !== 'STUDENT' &&
      requestedRole !== 'FACULTY' &&
      requestedRole !== 'HOD' &&
      requestedRole !== 'PRINCIPAL'
    ) {
      res.status(400).json({ ok: false, message: 'Invalid role selected.' });
      return;
    }
    if (!hasRole(actor, requestedRole)) {
      res.status(403).json({ ok: false, message: 'Your account is not assigned the requested role.' });
      return;
    }
    const switched = getUserById(actor.id, requestedRole);
    if (!switched) {
      res.status(404).json({ ok: false, message: 'User account not found.' });
      return;
    }
    const token = signSessionToken(switched);
    setSessionCookie(req, res, token);
    res.json({ ok: true, user: switched, token });
  });

  app.get('/api/avatar/:file', (req: Request, res: Response) => {
    const rawFile = req.params.file ?? '';
    const studentId = rawFile.endsWith('.svg') ? rawFile.slice(0, -4) : rawFile;
    const svg = getStudentAvatarSvg(studentId);
    if (!svg) {
      res.status(404).send('Avatar not found.');
      return;
    }
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(svg);
  });

  // Bookings routes
  app.get('/api/bookings', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const facultyId = typeof req.query.facultyId === 'string' ? req.query.facultyId : undefined;
    const rawType = typeof req.query.roomType === 'string' ? req.query.roomType : undefined;
    const roomType: RoomType | undefined =
      rawType === 'CLASSROOM' || rawType === 'LAB' ? rawType : undefined;

    const bookings = listBookings({ facultyId, roomType });
    res.json({ ok: true, bookings });
  });

  app.post('/api/bookings', requireCsrfCheck, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    const { roomId, date, startSlotId, endSlotId, section, purpose, description } = req.body ?? {};
    if (
      typeof roomId !== 'string' ||
      typeof date !== 'string' ||
      typeof startSlotId !== 'string' ||
      typeof endSlotId !== 'string' ||
      typeof purpose !== 'string'
    ) {
      res.status(400).json({ ok: false, message: 'Missing required booking fields.' });
      return;
    }

    const result = createBookingAtomic({
      actor,
      roomId,
      date,
      startSlotId,
      endSlotId,
      section: typeof section === 'string' ? section : undefined,
      purpose,
      description: typeof description === 'string' ? description : undefined,
    });

    if (!result.ok) {
      res.status(result.status).json({
        ok: false,
        message: result.message,
        detail: result.detail,
      });
      return;
    }

    res.status(result.status).json({
      ok: true,
      booking: result.booking,
      message: result.message,
    });
  });

  app.patch('/api/bookings/:id/cancel', requireCsrfCheck, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    const bookingId = req.params.id;
    const result = cancelBookingById(bookingId, actor);
    if (!result.ok) {
      res.status(result.status).json({ ok: false, message: result.message });
      return;
    }
    res.json({
      ok: true,
      booking: result.booking,
      message: result.message,
    });
  });

  app.get('/api/bootstrap', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    const data = getBootstrapDirectory(actor);
    res.json({ ok: true, ...data });
  });

  app.get('/api/faculty/search', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const department = typeof req.query.department === 'string' ? req.query.department : 'ALL';
    const includeHods = req.query.includeHods !== 'false';
    const results = searchFacultyDirectoryServer({
      query: q,
      department,
      includeHods,
    });
    res.json({ ok: true, results, count: results.length });
  });

  app.post('/api/availability/check', requireCsrfCheck, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const { date, department, slotId, search, includeHods } = req.body ?? {};
    if (typeof date !== 'string') {
      res.status(400).json({ ok: false, message: 'Please enter a valid date. Past dates are not allowed.' });
      return;
    }
    const result = checkFacultyAvailabilityServer({
      date,
      department: typeof department === 'string' ? department : 'ALL',
      slotId: typeof slotId === 'string' ? slotId : 'S1',
      search: typeof search === 'string' ? search : undefined,
      includeHods: typeof includeHods === 'boolean' ? includeHods : true,
    });
    res.status(result.status).json(result);
  });

  app.patch('/api/profile', requireCsrfCheck, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    const { targetUserId, email, phone, cabin, designation, subjects, assignedSections, workingHours } = req.body ?? {};
    const parsedWorkingHours =
      workingHours &&
      typeof workingHours === 'object' &&
      typeof workingHours.startMinutes === 'number' &&
      typeof workingHours.endMinutes === 'number'
        ? {
            startMinutes: Math.round(workingHours.startMinutes),
            endMinutes: Math.round(workingHours.endMinutes),
          }
        : undefined;
    const result = updateUserProfileDb(actor, {
      targetUserId: typeof targetUserId === 'string' ? targetUserId : undefined,
      email: typeof email === 'string' ? email : undefined,
      phone: typeof phone === 'string' ? phone : undefined,
      cabin: typeof cabin === 'string' ? cabin : undefined,
      designation: typeof designation === 'string' ? designation : undefined,
      subjects: Array.isArray(subjects) ? subjects.filter((s): s is string => typeof s === 'string') : undefined,
      assignedSections: Array.isArray(assignedSections)
        ? assignedSections.filter((s): s is string => typeof s === 'string')
        : undefined,
      workingHours: parsedWorkingHours,
    });
    if (!result.ok) {
      res.status(result.status).json({ ok: false, message: result.message });
      return;
    }
    res.json({ ok: true, user: result.user });
  });

  app.put('/api/schedule-state', requireCsrfCheck, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    const result = syncScheduleState(req.body ?? {}, actor);
    if (!result.ok) {
      res.status(400).json({ ok: false, message: result.message });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/faculty/:id/free-intervals', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const facultyId = req.params.id;
    const date = typeof req.query.date === 'string' ? req.query.date : '';
    const excludeAppointmentId =
      typeof req.query.excludeAppointmentId === 'string' ? req.query.excludeAppointmentId : undefined;
    if (!date) {
      res.status(400).json({ ok: false, message: 'Date query parameter is required.' });
      return;
    }
    const intervals = computeFacultyFreeIntervalsServer(facultyId, date, new Date(), excludeAppointmentId);
    res.json({ ok: true, intervals });
  });

  app.get('/api/appointments', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    const data = listStudentAppointmentsDb(actor);
    res.json({ ok: true, ...data });
  });

  app.post('/api/appointments', requireCsrfCheck, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    const {
      facultyId,
      date,
      slotId,
      subSlotId,
      timeRange,
      startMinutes,
      endMinutes,
      durationMinutes,
      reason,
    } = req.body ?? {};
    if (typeof facultyId !== 'string' || typeof date !== 'string' || typeof reason !== 'string') {
      res.status(400).json({ ok: false, message: 'Missing required appointment booking fields.' });
      return;
    }
    const hasFlexible = typeof startMinutes === 'number' && (typeof endMinutes === 'number' || typeof durationMinutes === 'number');
    const hasLegacy = typeof timeRange === 'string' && timeRange.trim().length > 0;
    if (!hasFlexible && !hasLegacy) {
      res.status(400).json({ ok: false, message: 'Please specify a valid start time and meeting duration.' });
      return;
    }

    const result = createStudentAppointmentDb(actor, {
      facultyId,
      date,
      slotId: typeof slotId === 'string' ? slotId : undefined,
      subSlotId: typeof subSlotId === 'string' ? subSlotId : undefined,
      timeRange: typeof timeRange === 'string' ? timeRange : undefined,
      startMinutes: typeof startMinutes === 'number' ? startMinutes : undefined,
      endMinutes: typeof endMinutes === 'number' ? endMinutes : undefined,
      durationMinutes: typeof durationMinutes === 'number' ? durationMinutes : undefined,
      reason,
    });
    if (!result.ok) {
      res.status(result.status).json({
        ok: false,
        message: result.message,
        suggestedSlot: result.suggestedSlot,
      });
      return;
    }
    res.status(result.status).json({
      ok: true,
      appointment: result.appointment,
      message: result.message,
    });
  });

  app.patch('/api/appointments/:id', requireCsrfCheck, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    const { decision, facultyMessage } = req.body ?? {};
    if (decision !== 'ACCEPTED' && decision !== 'REJECTED' && decision !== 'CANCELLED') {
      res.status(400).json({ ok: false, message: 'Invalid appointment decision.' });
      return;
    }
    const result = respondStudentAppointmentDb(
      actor,
      req.params.id,
      decision,
      typeof facultyMessage === 'string' ? facultyMessage : undefined
    );
    if (!result.ok) {
      res.status(result.status).json({ ok: false, message: result.message });
      return;
    }
    res.json({ ok: true, appointment: result.appointment });
  });

  app.patch(
    '/api/appointments/:id/reschedule',
    requireCsrfCheck,
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const actor = req.authUser!;
      const { date, startMinutes, endMinutes, durationMinutes, slotId, timeRange, reason } = req.body ?? {};
      if (typeof date !== 'string' || !date.trim()) {
        res.status(400).json({ ok: false, message: 'New meeting date is required to reschedule.' });
        return;
      }
      const result = rescheduleStudentAppointmentDb(actor, req.params.id, {
        date: date.trim(),
        startMinutes: typeof startMinutes === 'number' ? startMinutes : undefined,
        endMinutes: typeof endMinutes === 'number' ? endMinutes : undefined,
        durationMinutes: typeof durationMinutes === 'number' ? durationMinutes : undefined,
        slotId: typeof slotId === 'string' ? slotId : undefined,
        timeRange: typeof timeRange === 'string' ? timeRange : undefined,
        reason: typeof reason === 'string' ? reason : undefined,
      });
      if (!result.ok) {
        res.status(result.status).json({ ok: false, message: result.message });
        return;
      }
      res.status(result.status).json({
        ok: true,
        appointment: result.appointment,
        message: result.message,
      });
    }
  );

  // Group & Emergency Meetings routes
  app.get('/api/meetings', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    const meetings = listGroupMeetingsDb(actor);
    res.json({ ok: true, meetings });
  });

  app.post('/api/meetings', requireCsrfCheck, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    const {
      title,
      purpose,
      description,
      participantIds,
      date,
      startSlotId,
      endSlotId,
      startTime,
      endTime,
      startMinutes,
      endMinutes,
      venue,
      isEmergency,
      emergencyReason,
      meetingType,
    } = req.body ?? {};

    const hasSlotPair = typeof startSlotId === 'string' && typeof endSlotId === 'string';
    const hasTimePair = typeof startTime === 'string' && typeof endTime === 'string';
    const hasMinutePair = typeof startMinutes === 'number' && typeof endMinutes === 'number';

    if (
      typeof title !== 'string' ||
      typeof date !== 'string' ||
      (!hasSlotPair && !hasTimePair && !hasMinutePair) ||
      !Array.isArray(participantIds)
    ) {
      res.status(400).json({ ok: false, message: 'Missing required meeting fields.' });
      return;
    }

    const result = createGroupMeetingDb(actor, {
      title,
      purpose: typeof purpose === 'string' ? purpose : title,
      description: typeof description === 'string' ? description : undefined,
      participantIds: participantIds.filter((id): id is string => typeof id === 'string'),
      date,
      startSlotId: typeof startSlotId === 'string' ? startSlotId : undefined,
      endSlotId: typeof endSlotId === 'string' ? endSlotId : undefined,
      startTime: typeof startTime === 'string' ? startTime : undefined,
      endTime: typeof endTime === 'string' ? endTime : undefined,
      startMinutes: typeof startMinutes === 'number' ? startMinutes : undefined,
      endMinutes: typeof endMinutes === 'number' ? endMinutes : undefined,
      venue: typeof venue === 'string' ? venue : 'Seminar Hall',
      reminderMinutes: 10,
      isEmergency: Boolean(isEmergency),
      emergencyReason: typeof emergencyReason === 'string' ? emergencyReason : undefined,
      meetingType:
        meetingType === 'PRINCIPAL' || meetingType === 'FACULTY' || meetingType === 'STUDENT' || meetingType === 'EMERGENCY'
          ? meetingType
          : undefined,
    });

    if (!result.ok) {
      res.status(result.status).json({ ok: false, message: result.message });
      return;
    }

    res.status(result.status).json({
      ok: true,
      meeting: result.meeting,
      affectedAppointmentIds: result.affectedAppointmentIds,
      immediateRemindersTriggered: result.immediateRemindersTriggered,
      message: result.message,
    });
  });

  app.patch('/api/meetings/:id/cancel', requireCsrfCheck, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
    const result = cancelGroupMeetingDb(actor, req.params.id, reason);
    if (!result.ok) {
      res.status(result.status).json({ ok: false, message: result.message });
      return;
    }
    res.json({ ok: true, meeting: result.meeting, message: result.message });
  });

  app.patch('/api/meetings/:id/respond', requireCsrfCheck, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    const { decision, reason } = req.body ?? {};
    if (decision !== 'ACCEPTED' && decision !== 'REJECTED') {
      res.status(400).json({ ok: false, message: 'Decision must be ACCEPTED or REJECTED.' });
      return;
    }
    const result = respondGroupMeetingDb(
      actor,
      req.params.id,
      decision,
      typeof reason === 'string' ? reason : undefined
    );
    if (!result.ok) {
      res.status(result.status).json({ ok: false, message: result.message });
      return;
    }
    res.status(result.status).json({ ok: true, meeting: result.meeting, message: result.message });
  });

  app.patch('/api/meetings/:id/reschedule', requireCsrfCheck, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    const { date, startSlotId, endSlotId, startTime, endTime, startMinutes, endMinutes, venue, reason } = req.body ?? {};
    const hasSlotPair = typeof startSlotId === 'string' && typeof endSlotId === 'string';
    const hasTimePair = typeof startTime === 'string' && typeof endTime === 'string';
    const hasMinutePair = typeof startMinutes === 'number' && typeof endMinutes === 'number';
    if (typeof date !== 'string' || (!hasSlotPair && !hasTimePair && !hasMinutePair)) {
      res.status(400).json({ ok: false, message: 'Date, start time, and end time are required to reschedule.' });
      return;
    }
    const result = rescheduleGroupMeetingDb(actor, req.params.id, {
      date,
      startSlotId: typeof startSlotId === 'string' ? startSlotId : undefined,
      endSlotId: typeof endSlotId === 'string' ? endSlotId : undefined,
      startTime: typeof startTime === 'string' ? startTime : undefined,
      endTime: typeof endTime === 'string' ? endTime : undefined,
      startMinutes: typeof startMinutes === 'number' ? startMinutes : undefined,
      endMinutes: typeof endMinutes === 'number' ? endMinutes : undefined,
      venue: typeof venue === 'string' ? venue : undefined,
      reason: typeof reason === 'string' ? reason : undefined,
    });
    if (!result.ok) {
      res.status(result.status).json({ ok: false, message: result.message });
      return;
    }
    res.json({ ok: true, meeting: result.meeting, message: result.message });
  });

  // Notifications routes
  app.get('/api/notifications', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    res.json({ ok: true, notifications: listNotificationsDb(actor) });
  });

  app.post('/api/notifications', requireCsrfCheck, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    if (!hasAnyRole(actor, ['FACULTY', 'HOD', 'PRINCIPAL'])) {
      res.status(403).json({ ok: false, message: 'Unauthorized to broadcast notifications.' });
      return;
    }
    const { recipientId, title, message, category, meta, relatedMeetingId, isEmergency, dedupKey } = req.body ?? {};
    if (typeof recipientId !== 'string' || typeof title !== 'string' || typeof message !== 'string') {
      res.status(400).json({ ok: false, message: 'Recipient, title, and message are required.' });
      return;
    }
    const notif = insertNotificationDb({
      recipientId,
      title,
      message,
      category:
        category === 'APPOINTMENT' ||
        category === 'MEETING' ||
        category === 'TIMETABLE' ||
        category === 'ROOM' ||
        category === 'REMINDER' ||
        category === 'EMERGENCY'
          ? category
          : 'TIMETABLE',
      meta: typeof meta === 'string' ? meta : undefined,
      relatedMeetingId: typeof relatedMeetingId === 'string' ? relatedMeetingId : undefined,
      isEmergency: Boolean(isEmergency),
      dedupKey: typeof dedupKey === 'string' ? dedupKey : undefined,
    });
    res.json({ ok: true, notification: notif });
  });

  app.post('/api/reminders/check', requireCsrfCheck, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    const result = processDueMeetingReminders();
    res.json({
      ok: true,
      triggeredCount: result.triggeredCount,
      notifications: listNotificationsDb(actor, { skipScheduler: true }),
    });
  });

  app.patch('/api/notifications/read', requireCsrfCheck, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    markNotificationReadDb(actor, 'ALL');
    res.json({ ok: true });
  });

  app.patch('/api/notifications/:id/read', requireCsrfCheck, requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    markNotificationReadDb(actor, req.params.id);
    res.json({ ok: true });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  // Run 10-minute meeting reminder scheduler immediately and every 15 seconds
  try {
    processDueMeetingReminders();
  } catch (err) {
    console.error('Initial reminder check failed:', err);
  }
  const reminderTimer = setInterval(() => {
    try {
      processDueMeetingReminders();
    } catch (err) {
      console.error('Background reminder scheduler error:', err);
    }
  }, 15_000);
  reminderTimer.unref?.();

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Faculty Connect server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
