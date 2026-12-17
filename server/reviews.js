import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { audit } from './controls.js';
import { catalog, recommend } from './catalog.js';
import { traits, grades } from './profile.js';

import { status, permitted } from './permission.js';
export { status, permitted };
export const visible = () => ({
  OR: [
    { studentReview: null },
    {
      studentReview: {
        is: { decision: { in: ['guardian', 'adult'] }, reviewDue: { gt: new Date() } },
      },
    },
  ],
});
export function validDecision(decision, ref, days) {
  return (
    ['guardian', 'adult', 'withdrawn'].includes(decision) &&
    typeof ref === 'string' &&
    /^CASE-[A-Z0-9]{6,16}$/.test(ref) &&
    (decision === 'withdrawn' || (Number.isInteger(days) && days >= 1 && days <= 365))
  );
}
const cases = [
  ['software', 'Build software to help my community', 'mathscience', 1],
  ['care', 'Help patients recover and understand health', 'biology', 3],
  ['creative', 'Create visual designs for a community event', 'arts', 2],
  ['practical', 'Repair equipment and work with my hands', 'vocational', 0],
  ['enterprise', 'Organise a budget and understand business accounts', 'commerce', 5],
  ['exploring', '', 'unknown', -1],
];
const fingerprint = createHash('sha256');
for (const file of ['model.json', 'catalog.js', 'profile.js', 'routes.txt'])
  fingerprint.update(readFileSync(new URL(file, import.meta.url)));
export const modelVersion = fingerprint.update(JSON.stringify(cases)).digest('hex').slice(0, 16);
// Keep the original six case IDs and their historical evaluations intact.
// New case IDs must change when their input changes.
const extraCases = [
  ['pre-trades-v1', 'Learn to repair electrical equipment', 'unknown', 0, 'before'],
  ['pre-arts-v1', 'Design books and illustrations', 'unknown', 2, 'before'],
  ['cross-v1', 'Build software to help my community', 'arts', 1, 'twelve'],
  ['language-v1', 'मुझे बच्चों को पढ़ाना पसंद है', 'arts', 3, 'twelve'],
  ['access-v1', 'Help people in a clinic through vocational training', 'vocational', 3, 'passed'],
  ['unsure-v1', 'I enjoy organising but have no career in mind', 'other', 5, 'twelve'],
];
export const reviewCases = [...cases, ...extraCases].map(
  ([key, goal, subjects, strong, grade = 'passed']) => {
    const answers = { goal, subjects, grade, version: 2 };
    for (let i = 0; i < 18; i++) answers['i' + i] = i % 6 === strong ? 5 : 3;
    for (let i = 0; i < 12; i++) answers['q' + i] = i % 3;
    const results = recommend(answers);
    return {
      key,
      stage: grades.find(([id]) => id === grade)[1],
      goal: goal || 'No stated goal',
      subjects,
      interest: traits[strong] || 'Even ratings',
      paths: results
        .slice(0, 3)
        .map((r) => ({ title: catalog.find((c) => c.id === r.id).title, reason: r.reason })),
    };
  },
);
export function reviews(app, db, role) {
  app.use('/api', async (req, res, next) => {
    if (req.user.role !== 'STUDENT') return next();
    const row = await db.studentReview.findUnique({ where: { accountId: req.user.id } });
    req.permission = status(row);
    if (
      permitted(req.permission) ||
      req.method === 'GET' ||
      ['/privacy', '/factor', '/auth/logout'].includes(req.path) ||
      (req.method === 'PATCH' && req.path.startsWith('/slots/') && req.body?.booked === false)
    )
      return next();
    res.status(403).json({
      error: 'Your school must review permission before you can save new guidance activity.',
    });
  });
  app.put('/api/reviews/:id', role('SCHOOL_ADMIN'), async (req, res) => {
    const { decision, reference, days, confirmed } = req.body || {};
    if (confirmed !== true || !validDecision(decision, reference, days))
      return res
        .status(422)
        .json({ error: 'Confirm the evidence, case reference and review interval.' });
    const ok = await db.$transaction(async (tx) => {
      const [student] =
        await tx.$queryRaw`SELECT id FROM "Account" WHERE id=${req.params.id} AND "schoolId"=${req.user.schoolId} AND role='STUDENT' FOR UPDATE`;
      if (!student) return false;
      const data = {
        decision,
        reference,
        reviewedBy: req.user.id,
        reviewDue: decision === 'withdrawn' ? null : new Date(Date.now() + days * 86400000),
      };
      await tx.studentReview.upsert({
        where: { accountId: student.id },
        create: { accountId: student.id, ...data },
        update: data,
      });
      await audit(tx, req.user, 'Student permission · ' + decision, student.id);
      return true;
    });
    res.sendStatus(ok ? 204 : 404);
  });
  app.post('/api/withdraw', role('STUDENT'), async (req, res) => {
    await db.$transaction(async (tx) => {
      const data = {
        decision: 'withdrawn',
        reviewDue: null,
        reference: null,
        reviewedBy: req.user.id,
      };
      await tx.studentReview.upsert({
        where: { accountId: req.user.id },
        create: { ...data, accountId: req.user.id },
        update: data,
      });
      await audit(tx, req.user, 'Student requested pause', req.user.id);
    });
    res.sendStatus(204);
  });
  app.get('/api/evaluation', role('COUNSELOR', 'SCHOOL_ADMIN'), async (req, res) => {
    const filters =
      req.user.role === 'COUNSELOR'
        ? { counselorId: req.user.id }
        : { counselor: { schoolId: req.user.schoolId } };
    const votes = await db.guidanceReview.findMany({
      where: { modelVersion, ...filters },
      select: { caseKey: true, verdict: true },
    });
    res.json({ modelVersion, cases: reviewCases, votes });
  });
  app.put('/api/evaluation/:key', role('COUNSELOR'), async (req, res) => {
    const caseKey = req.params.key,
      { verdict, version } = req.body || {};
    if (
      !reviewCases.some((c) => c.key === caseKey) ||
      version !== modelVersion ||
      !['reasonable', 'review', 'unsuitable'].includes(verdict)
    )
      return res.sendStatus(422);
    const key = { counselorId: req.user.id, caseKey, modelVersion };
    await db.guidanceReview.upsert({
      where: { counselorId_caseKey_modelVersion: key },
      create: { ...key, verdict },
      update: { verdict },
    });
    res.sendStatus(204);
  });
}
