// No account identifiers, request bodies, URLs or recipient addresses.
const thresholds = { mail: 1, errors: 3, slow: 5 };
export function createSignals() {
  const samples = new Map();
  return {
    record(kind, now = Date.now()) {
      if (!Object.hasOwn(thresholds, kind)) return;
      const recent = (samples.get(kind) || []).filter((t) => now - t < 600000);
      recent.push(now);
      samples.set(kind, recent.slice(-thresholds[kind]));
      if (recent.length === thresholds[kind])
        console.warn(JSON.stringify({ event: 'service_threshold', kind }));
    },
    degraded(now = Date.now()) {
      return [...samples].some(
        ([kind, times]) => times.length >= thresholds[kind] && now - times.at(-1) < 3600000,
      );
    },
  };
}
export const signals = createSignals();
export async function checkDatabase(db) {
  // Resolve critical tables and columns without reading any account data.
  await db.$queryRaw`SELECT a.id, b.id, c.id, d.id, e.id FROM "Account" a, "Assessment" b,
    "Reservation" c, "MeetingNote" d, "School" e WHERE false`;
}
