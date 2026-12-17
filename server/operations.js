// No account identifiers, request bodies, URLs or recipient addresses.
const thresholds = { mail: 1, errors: 3, slow: 5 };
export function createSignals(onThreshold = () => {}) {
  const samples = new Map();
  return {
    record(kind, now = Date.now()) {
      if (!Object.hasOwn(thresholds, kind)) return;
      const recent = (samples.get(kind) || []).filter((t) => now - t < 600000);
      recent.push(now);
      samples.set(kind, recent.slice(-thresholds[kind]));
      if (recent.length === thresholds[kind]) {
        onThreshold(kind, now);
        console.warn(JSON.stringify({ event: 'service_threshold', kind }));
      }
    },
    degraded(now = Date.now()) {
      return [...samples].some(
        ([kind, times]) => times.length >= thresholds[kind] && now - times.at(-1) < 3600000,
      );
    },
  };
}
const key = 'ops-degraded-v1';
let store;
let lastWrite = 0;
export function connectSignals(db) {
  store = db.requestWindow;
}
// Keep a single anonymous expiry across free-instance sleep. Never write on healthy checks.
export const signals = createSignals((kind, now) => {
  if (!store || now - lastWrite < 60000) return;
  lastWrite = now;
  const expires = new Date(now + 3600000);
  store
    .upsert({ where: { key }, create: { key, hits: 1, expires }, update: { expires } })
    .catch(() => {
      lastWrite = 0;
      console.warn('Service warning could not be persisted');
    });
});
export async function serviceDegraded(db) {
  if (signals.degraded()) return true;
  const warning = await db.requestWindow.findUnique({ where: { key }, select: { expires: true } });
  return !!warning && warning.expires > new Date();
}
export async function checkDatabase(db) {
  // Resolve critical tables and columns without reading any account data.
  await db.$queryRaw`SELECT a.id, b.id, c.id, d.id, e.id FROM "Account" a, "Assessment" b,
    "Reservation" c, "MeetingNote" d, "School" e WHERE false`;
}
