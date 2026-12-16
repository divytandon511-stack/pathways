import { visible } from './reviews.js';
import { audit } from './controls.js';
import { role } from './accounts.js';
import { profile, validProfile, catalog } from './catalog.js';
import { skills } from './profile.js';
import { tasks } from './domain.js';

export function dashboards(app, db) {
  app.get('/api/dashboard', role('SCHOOL_ADMIN', 'COUNSELOR'), async (req, res) => {
    const { schoolId, id } = req.user;
    await audit(db, req.user, 'Viewed school dashboard');
    const admin = req.user.role === 'SCHOOL_ADMIN';
    const bookings = { active: true, ...(admin ? {} : { appointment: { counselorId: id } }) };
    const where = {
      schoolId,
      ...(admin ? {} : { role: 'STUDENT', reservations: { some: bookings } }),
    };
    const [accounts, invites] = await Promise.all([
      db.account.findMany({
        where,
        orderBy: { name: 'asc' },
        select: {
          id: true,
          name: true,
          role: true,
          email: admin,
          studentReview: { select: { reviewDue: true } },
          reservations: {
            where: bookings,
            select: {
              appointment: { select: { starts: true } },
              _count: { select: { notes: true } },
            },
          },
          workspace: {
            select: {
              assessments: {
                orderBy: { createdAt: 'desc' },
                take: 2,
                select: { createdAt: true, answers: true, results: true },
              },
              saves: { select: { careerId: true } },
              _count: { select: { milestones: true, assessments: true } },
            },
          },
        },
      }),
      admin
        ? db.invitation.findMany({
            where: { schoolId },
            select: { email: true, role: true, expires: true },
            orderBy: { expires: 'desc' },
          })
        : [],
    ]);
    const people = accounts.map(({ workspace, reservations, studentReview, ...member }) => {
      if (studentReview && (!studentReview.reviewDue || studentReview.reviewDue <= new Date())) {
        workspace.assessments = [];
        workspace.saves = [];
        workspace._count = { milestones: 0, assessments: 0 };
      }
      const latest = workspace.assessments[0];
      const previous = workspace.assessments[1];
      const previousPractice = validProfile(previous?.answers)
        ? profile(previous.answers).practice
        : null;
      const practice = validProfile(latest?.answers) ? profile(latest.answers).practice : null;
      const next = reservations
        .map((r) => r.appointment.starts)
        .filter((d) => d > new Date())
        .sort((a, b) => a - b)[0];
      const saved = workspace.saves.map((s) => s.careerId);
      const action = !latest
        ? 'Start assessment'
        : !saved.length
          ? 'Shortlist a career'
          : !reservations.length
            ? 'Book a session'
            : reservations.some((r) => !r._count.notes)
              ? 'Agree on next steps'
              : !workspace._count.milestones
                ? 'Start roadmap'
                : 'Review progress';
      return {
        ...member,
        ...workspace._count,
        saved,
        action,
        practice,
        next,
        bookings: reservations.length,
        previousPractice,
        assessed: latest?.createdAt,
        match: latest?.results[0]?.id,
      };
    });
    const students = people.filter((p) => p.role === 'STUDENT');
    const preferences = catalog
      .map((c) => ({
        title: c.title,
        count: students.filter((p) => p.saved.includes(c.id)).length,
      }))
      .filter((p) => p.count)
      .sort((a, b) => b.count - a.count);
    const recent = students.filter((p) => p.practice);
    const gaps = skills.map((name, i) => ({
      name,
      count: recent.filter((p) => p.practice[i] < 2).length,
    }));
    const feedback = admin
      ? await db.accessPolicy.findMany({
          where: { account: { schoolId, role: 'STUDENT', ...visible() }, consentAt: { not: null } },
          select: { feedback: true },
        })
      : [];
    const votes = feedback.filter((x) => typeof x.feedback?.helpful === 'boolean');
    const rating =
      votes.length >= 5
        ? { helpful: votes.filter((x) => x.feedback.helpful).length, total: votes.length }
        : null;
    res.json({ people, invites, preferences, gaps, participants: recent.length, rating });
  });
  app.delete('/api/invitations', role('SCHOOL_ADMIN'), async (req, res) => {
    if (typeof req.body?.email !== 'string') return res.sendStatus(400);
    await db.$transaction([
      db.invitation.deleteMany({ where: { schoolId: req.user.schoolId, email: req.body.email } }),
      audit(db, req.user, 'Invitation revoked'),
    ]);
    res.sendStatus(204);
  });
  // Retain the original aggregate endpoint for open tabs using the previous client.
  app.get('/api/school', role('SCHOOL_ADMIN'), async (req, res) => {
    const scope = {
      workspace: { account: { schoolId: req.user.schoolId, role: 'STUDENT', ...visible() } },
    };
    const [preferences, runs, bookings] = await Promise.all([
      db.saved.groupBy({ by: ['careerId'], where: scope, _count: true }),
      db.assessment.findMany({ where: scope, select: { answers: true } }),
      db.reservation.count({ where: { active: true, student: { schoolId: req.user.schoolId } } }),
    ]);
    res.json({
      preferences,
      runs: runs.length,
      bookings,
      practice: tasks.map((t) => ({
        dimension: t.dimension,
        revisit: runs.filter((r) => r.answers[t.key] != null && r.answers[t.key] !== t.correct)
          .length,
      })),
    });
  });
}
