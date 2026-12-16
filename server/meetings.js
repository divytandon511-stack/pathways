import { permitted, status } from './reviews.js';
import { audit } from './controls.js';
import { role } from './accounts.js';
export async function schedule(db, user) {
  if (user.role === 'SCHOOL_ADMIN') return [];
  const staff = user.role === 'COUNSELOR';
  const slots = await db.appointment.findMany({
    where: staff
      ? { counselorId: user.id }
      : {
          counselor: { schoolId: user.schoolId },
          OR: [
            {
              starts: { gt: new Date() },
              counselor: { NOT: { policy: { is: { disabled: true } } } },
              reservations: { none: { active: true } },
            },
            { reservations: { some: { studentId: user.id, active: true } } },
          ],
        },
    include: {
      counselor: { select: { name: true } },
      reservations: {
        where: { active: true, ...(staff ? {} : { studentId: user.id }) },
        include: {
          student: {
            select: { name: true, studentReview: { select: { decision: true, reviewDue: true } } },
          },
          notes: { orderBy: { createdAt: 'asc' } },
        },
      },
    },
    orderBy: { starts: 'asc' },
  });
  return slots.map((s) => ({
    id: s.id,
    reservationId: s.reservations[0]?.id,
    starts: s.starts,
    advisor: s.counselor.name,
    student: s.reservations[0]?.student.name,
    booked: !!s.reservations.length,
    logs:
      staff && !permitted(status(s.reservations[0]?.student.studentReview))
        ? []
        : s.reservations[0]?.notes.map((n) => ({ id: n.id, text: n.text })) || [],
  }));
}
export function meetings(app, db) {
  app.post('/api/slots', role('COUNSELOR'), async (req, res) => {
    const starts = new Date(typeof req.body?.starts === 'string' ? req.body.starts : NaN);
    if (!Number.isFinite(+starts) || starts <= new Date() || +starts % 1800000 !== 0)
      return res.status(422).json({ error: 'Select a future half-hour starting at :00 or :30.' });
    const weeks = req.body.weeks ?? 1;
    if (!Number.isInteger(weeks) || weeks < 1 || weeks > 8) return res.sendStatus(422);
    await db.appointment.createMany({
      data: Array.from({ length: weeks }, (_, i) => ({
        starts: new Date(+starts + i * 604800000),
        counselorId: req.user.id,
      })),
    });
    res.sendStatus(201);
  });
  app.patch('/api/slots/:id', role('STUDENT'), async (req, res) => {
    const booked = req.body?.booked;
    if (typeof booked !== 'boolean') return res.sendStatus(422);
    const from = req.body?.from;
    if (from !== undefined && (!booked || typeof from !== 'string' || from === req.params.id))
      return res.sendStatus(422);
    const ok = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Account" WHERE id=${req.user.id} FOR UPDATE`;
      const appointment = await tx.appointment.findFirst({
        where: {
          id: req.params.id,
          counselor: { schoolId: req.user.schoolId },
          starts: { gt: new Date() },
        },
      });
      if (!appointment) return false;
      if (!booked)
        return !!(
          await tx.reservation.updateMany({
            where: { appointmentId: appointment.id, studentId: req.user.id, active: true },
            data: { active: false },
          })
        ).count;
      if (
        await tx.accessPolicy.findFirst({
          where: { accountId: appointment.counselorId, disabled: true },
        })
      )
        return false;
      const overlap = await tx.reservation.count({
        where: {
          studentId: req.user.id,
          active: true,
          ...(from ? { appointmentId: { not: from } } : {}),
          appointment: { starts: appointment.starts },
        },
      });
      if (overlap) return false;
      if (from) {
        const changed = await tx.reservation.updateMany({
          where: {
            appointmentId: from,
            studentId: req.user.id,
            active: true,
            appointment: { starts: { gt: new Date() } },
            notes: { none: {} },
          },
          data: { active: false },
        });
        if (!changed.count) return false;
      }
      await tx.reservation.create({
        data: { appointmentId: appointment.id, studentId: req.user.id },
      });
      return true;
    });
    if (!ok)
      return res
        .status(409)
        .json({ error: 'This appointment is unavailable or conflicts with your schedule.' });
    res.sendStatus(204);
  });
  app.post('/api/slots/:id/notes', role('COUNSELOR'), async (req, res) => {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!text || text.length > 600) return res.sendStatus(422);
    const reservationId = req.body?.reservationId;
    if (typeof reservationId !== 'string' || reservationId.length !== 36)
      return res.status(409).json({ error: 'Refresh your agenda before saving a note.' });
    const saved = await db.$transaction(async (tx) => {
      const rows = await tx.$queryRaw`SELECT r.id,r."studentId" FROM "Reservation" r
        JOIN "Appointment" a ON a.id=r."appointmentId"
        WHERE r.id=${reservationId} AND a.id=${req.params.id}
          AND a."counselorId"=${req.user.id} AND r.active FOR UPDATE OF r`;
      if (!rows.length) return false;
      if (
        !permitted(
          status(await tx.studentReview.findUnique({ where: { accountId: rows[0].studentId } })),
        )
      )
        return false;
      await audit(tx, req.user, 'Shared session note', reservationId);
      await tx.meetingNote.create({ data: { reservationId, text } });
      return true;
    });
    if (!saved)
      return res
        .status(409)
        .json({ error: 'Booking changed. Refresh your agenda before writing a new note.' });
    res.sendStatus(201);
  });
}
