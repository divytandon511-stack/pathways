// One fixed public source, no user data or query terms sent.
export function vacancyCount(html) {
  const found = [
    ...html.matchAll(
      /class="stat-label">\s*Active Vacancies\s*<\/p>\s*<p[^>]{0,150}class="stat-value">\s*(\d{1,9}(?:\.\d{1,2})?)\s*(L|M|K)?\s*<\/p>/gi,
    ),
  ];
  if (found.length !== 1) return null;
  const [, num, suffix] = found[0];
  const scale = { L: 100000, M: 1000000, K: 1000 };
  const n = Number(num) * (suffix ? scale[suffix.toUpperCase()] : 1);
  return Number.isSafeInteger(n) && n > 0 && n < 100000000 ? n : null;
}
let cache = null,
  refreshAt = 0,
  pending;
export async function refreshMarket() {
  if (Date.now() < refreshAt) return cache;
  if (!pending)
    pending = (async () => {
      try {
        const r = await fetch('https://ncs.gov.in/', {
          redirect: 'error',
          signal: AbortSignal.timeout(6500),
        });
        if (!r.ok || !r.headers.get('content-type')?.includes('text/html')) throw Error();
        let size = 0;
        const chunks = [];
        for await (const chunk of r.body) {
          size += chunk.length;
          if (size > 2000000) throw Error();
          chunks.push(chunk);
        }
        const count = vacancyCount(Buffer.concat(chunks).toString('utf8'));
        if (!count) throw Error();
        cache = { count, checked: new Date().toISOString() };
        refreshAt = Date.now() + 86400000;
      } catch {
        refreshAt = Date.now() + 3600000;
        cache = null;
        console.warn('NCS snapshot unavailable. Serving dated references.');
      } finally {
        pending = null;
      }
      return cache;
    })();
  return pending;
}
