import { checkDatabase, signals, connectSignals, serviceDegraded } from './operations.js';
import { refreshMarket } from './market.js';
import { monitor } from './overnight.js';
import 'dotenv/config';
import { protect } from './security.js';
import { backupAlert } from './backup-alert.js';
import express from 'express';
import { PrismaClient } from '@prisma/client';
import { accounts, role } from './accounts.js';
import { meetings, schedule } from './meetings.js';
import { careers, rank, valid, tasks } from './domain.js';
import { catalog, occupations, profile, validProfile, recommend, exercises } from './catalog.js';
import { interests } from './profile.js';
import { dashboards } from './dashboard.js';
const db = new PrismaClient();
connectSignals(db);
await db.$transaction(
  catalog.map((c) => db.career.upsert({ where: { id: c.id }, create: c, update: c })),
);
const app = express();
protect(app);
app.use((req, res, next) => {
  const started = Date.now();
  const id = crypto.randomUUID();
  res.set('X-Request-ID', id);
  res.on('finish', () => {
    if (res.statusCode >= 500 && req.path !== '/service-check') signals.record('errors');
    else if (
      req.path.startsWith('/api/') &&
      !req.path.startsWith('/api/auth/') &&
      req.path !== '/api/market' &&
      Date.now() - started > 5000
    )
      signals.record('slow');
    if (res.statusCode >= 500 || Date.now() - started > 3000)
      console.warn(
        JSON.stringify({
          event: 'service',
          id,
          status: res.statusCode,
          route: req.route?.path || 'other',
          ms: Date.now() - started,
        }),
      );
  });
  next();
});
if (process.env.RENDER === 'true') app.set('trust proxy', 1);
app.get('/healthz', async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  await checkDatabase(db);
  res.sendStatus(200);
});
app.get('/service-check', async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  await checkDatabase(db);
  res.sendStatus((await serviceDegraded(db)) ? 503 : 200);
});
app.use(express.json({ limit: '24kb' }));
backupAlert(app, db);
monitor(app, db);
accounts(app, db);
meetings(app, db);
dashboards(app, db);
app.get('/api/market', async (req, res) => res.json(await refreshMarket()));
app.get('/api/state', async (req, res) => {
  const where = { workspaceId: req.workspace };
  const [assessment, saves, slots, count, milestones] = await Promise.all([
    db.assessment.findFirst({ where, orderBy: { createdAt: 'desc' } }),
    db.saved.findMany({ where }),
    schedule(db, req.user),
    db.assessment.count({ where }),
    db.milestone.findMany({ where, select: { step: true, careerId: true } }),
  ]);
  const preferences = await db.accessPolicy.findUnique({
    where: { accountId: req.user.id },
    select: { feedback: true, consentAt: true },
  });
  const summary = validProfile(assessment?.answers) ? profile(assessment.answers) : null;
  res.json({
    user: req.user,
    permission: req.permission,
    catalog,
    occupations,
    summary,
    milestones,
    assessment,
    explanations: summary
      ? recommend(assessment.answers).map(({ id, points, skill }) => ({ id, points, skill }))
      : [],
    feedback: preferences?.feedback,
    canReview: !!preferences?.consentAt,
    saves: saves.map((s) => s.careerId),
    slots,
    count,
    tasks: tasks.map(({ correct, ...q }) => q),
    exercises: exercises.map(({ correct, ...q }) => q),
  });
});
app.post('/api/assessment', role('STUDENT'), async (req, res) => {
  const modern = req.body?.version === 2;
  if (!(modern ? validProfile(req.body) : valid(req.body)))
    return res.status(422).json({ error: 'Complete each stage before submitting.' });
  const keys = modern
    ? ['version', 'goal', ...interests.map((_, i) => 'i' + i), ...exercises.map((t) => t.key)]
    : ['building', 'design', 'analysis', 'scale', 'sequence', 'pattern'];
  const answers = Object.fromEntries([...keys, 'subjects', 'grade'].map((k) => [k, req.body[k]]));
  const results = modern ? recommend(answers) : rank(answers, careers);
  await db.assessment.create({
    data: {
      workspaceId: req.workspace,
      answers,
      results,
      version: modern ? 'exploration-v2' : 'exploration-v1',
    },
  });
  res.sendStatus(201);
});
app.put('/api/progress/:id', role('STUDENT'), async (req, res) => {
  const { step, done } = req.body ?? {};
  const career = catalog.find((c) => c.id === req.params.id);
  if (
    !career ||
    !Number.isInteger(step) ||
    step < 0 ||
    step >= career.steps.length ||
    typeof done !== 'boolean'
  )
    return res.sendStatus(422);
  const key = { workspaceId: req.workspace, careerId: career.id, step };
  if (done)
    await db.milestone.upsert({
      where: { workspaceId_careerId_step: key },
      create: key,
      update: {},
    });
  else await db.milestone.deleteMany({ where: key });
  res.sendStatus(204);
});
app.put('/api/saves/:id', role('STUDENT'), async (req, res) => {
  if (!catalog.some((c) => c.id === req.params.id) || typeof req.body?.saved !== 'boolean')
    return res.sendStatus(400);
  const key = { workspaceId: req.workspace, careerId: req.params.id };
  if (req.body.saved)
    await db.saved.upsert({ where: { workspaceId_careerId: key }, create: key, update: {} });
  else await db.saved.deleteMany({ where: key });
  res.sendStatus(204);
});
app.post('/api/reflection', role('STUDENT'), async (req, res) => {
  const a = await db.assessment.findFirst({
    where: { workspaceId: req.workspace },
    orderBy: { createdAt: 'desc' },
  });
  if (!a) return res.sendStatus(409);
  const top = a.results[0],
    career = catalog.find((c) => c.id === top.id);
  const fallback = {
    question:
      'Which part of ' + career.title.toLowerCase() + ' work could I try before choosing a course?',
    mode: 'Guided prompt',
  };
  if (!process.env.GEMINI_API_KEY) return res.json(fallback);
  try {
    const response = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/' +
        encodeURIComponent(process.env.GEMINI_MODEL || 'gemini-2.5-flash') +
        ':generateContent',
      {
        method: 'POST',
        signal: AbortSignal.timeout(8000),
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': process.env.GEMINI_API_KEY,
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text:
                    'Write one short question a school student could ask a counselor to explore ' +
                    career.title +
                    '. Avoid eligibility claims. Evidence: ' +
                    career.steps[3],
                },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: 'OBJECT',
              properties: { question: { type: 'STRING' } },
              required: ['question'],
            },
          },
        }),
      },
    );
    if (!response.ok) throw Error();
    const payload = await response.json();
    const { question } = JSON.parse(payload.candidates[0].content.parts[0].text);
    if (typeof question !== 'string' || question.length > 300 || !question.trim()) throw Error();
    res.json({ question, mode: 'AI reflection' });
  } catch {
    res.json(fallback);
  }
});
app.use('/api', (_req, res) => res.sendStatus(404));
app.use(express.static('dist'));
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if ([400, 413, 415].includes(err.status))
    return res.status(err.status).json({ error: 'Invalid request or unsupported body size.' });
  if (err.code === 'P2002')
    return res.status(409).json({ error: 'This account, time slot or booking already exists.' });
  console.error(err.name);
  res.status(500).json({ error: 'Unable to complete this request.' });
});
app.listen(
  Number(process.env.PORT || 3100),
  process.env.HOST || (process.env.RENDER === 'true' ? '0.0.0.0' : '127.0.0.1'),
  () => console.log('Pathways ready on port ' + (process.env.PORT || 3100)),
);
