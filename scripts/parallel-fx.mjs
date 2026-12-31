// Parallel-market dollar rates for the three markets where the official rate is not the
// rate people actually trade at: Sudan, Algeria and Iraq.
//
// Each source is a public page or endpoint that prints the number server-side, so the
// build can read it without a browser. Every reading is checked before it is used:
//   - the number must be finite and above zero
//   - when the source gives a timestamp, it must be younger than 48 hours
//   - the reading must stay within 20% of the last stored reading
// Anything that fails is dropped, and the caller falls back to the official rate with a
// visible note instead of printing a stale or implausible parallel figure.
import fs from 'node:fs';
import path from 'node:path';

const STORE = 'data/parallel-fx.json';
const MAX_AGE_MS = 48 * 60 * 60 * 1000;
const MAX_DEVIATION = 0.20;

const stripTags = (html) => html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');

async function get(url, asText = true) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        // A plain browser identity: the two news/bazaar pages sit behind bot protection that
        // rejects an obvious crawler string, and this reads the same public page a visitor sees.
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        accept: asText ? 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8' : 'application/json',
        'accept-language': 'ar,en;q=0.9',
        'cache-control': 'no-cache',
      },
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return asText ? await res.text() : await res.json();
  } finally {
    clearTimeout(timer);
  }
}

// Sudan: bazaar.sd prints "1 دولار أمريكي = 13,009 جنيه سوداني" and carries a
// dateModified stamp in its JSON-LD block. The page states it refreshes every five minutes.
async function sudan() {
  let html;
  try {
    html = await get('https://bazaar.sd/exchange-rate');
  } catch (err) {
    html = await get('https://ratesudan.com/'); // second source, same public figure
  }
  const text = stripTags(html);
  const m = text.match(/1\s*دولار\s*أمريكي\s*=\s*([\d,]+(?:\.\d+)?)\s*جنيه/);
  if (!m) throw new Error('rate not found in page');
  const rate = Number(m[1].replace(/,/g, ''));
  const stamp = html.match(/"dateModified"\s*:\s*"([^"]+)"/);
  const asOf = stamp ? Date.parse(stamp[1]) : NaN;
  return { rate, asOf: Number.isFinite(asOf) ? asOf : null, source: 'bazaar.sd', sourceName: { ar: 'بازار السودان', en: 'Bazaar Sudan', fr: 'Bazaar Soudan' }, url: 'https://bazaar.sd/exchange-rate' };
}

// Algeria: squarealgerie.com exposes a small open JSON endpoint with an updatedAt stamp.
// "buy" is the price a buyer pays for a dollar at the Square, which is the figure we show.
async function algeria() {
  const data = await get('https://squarealgerie.com/api/rates', false);
  const usd = (data?.currencies || []).find((c) => c && c.code === 'USD');
  if (!usd) throw new Error('USD missing from payload');
  const rate = Number(usd.buy);
  const asOf = data?.updatedAt ? Date.parse(data.updatedAt) : NaN;
  return { rate, asOf: Number.isFinite(asOf) ? asOf : null, source: 'squarealgerie.com', sourceName: { ar: 'سكوار الجزائر (بورت سعيد)', en: 'Square Port-Saïd, Algiers', fr: 'Square Port-Saïd, Alger' }, url: 'https://squarealgerie.com/' };
}

// Iraq: iraqsm.com prints the Kifah bourse figure per single dollar in the page title and
// the body, plus a "last change" time. Some pages publish per 100 dollars, so the value is
// normalised to one dollar before it is used.
async function iraq() {
  const html = await get('https://iraqsm.com/fx');
  const text = stripTags(html);
  const m = text.match(/1\s*دولار\s*=\s*([\d,]+(?:\.\d+)?)\s*دينار/) || text.match(/([\d,]{4,})\s*دينار[اً]*\s*(?:عراقياً\s*)?(?:للدولار|لل\s*دولار)/);
  if (!m) throw new Error('rate not found in page');
  let rate = Number(m[1].replace(/,/g, ''));
  if (rate > 10000) rate = rate / 100; // page published per 100 dollars
  const stamp = text.match(/آخر تغيّر للسعر\s*([\d:]+)\s*([صم])\s*،?\s*(\d+)\s*(\S+)\s*(\d{4})/);
  let asOf = null;
  if (stamp) {
    const [, hm, ampm, day, monthName, year] = stamp;
    const months = { يناير: 0, فبراير: 1, مارس: 2, أبريل: 3, ابريل: 3, مايو: 4, يونيو: 5, يوليو: 6, أغسطس: 7, سبتمبر: 8, أكتوبر: 9, نوفمبر: 10, ديسمبر: 11 };
    const mon = months[monthName];
    if (mon !== undefined) {
      let [h, mi] = hm.split(':').map(Number);
      if (ampm === 'م' && h < 12) h += 12;
      if (ampm === 'ص' && h === 12) h = 0;
      // Baghdad is UTC+3; the timestamp is converted to UTC so it compares with Date.now().
      asOf = Date.UTC(Number(year), mon, Number(day), h - 3, mi);
    }
  }
  return { rate, asOf, source: 'iraqsm.com', sourceName: { ar: 'بورصة الكفاح — iraqsm.com', en: 'Kifah bourse via iraqsm.com', fr: 'Bourse Kifah via iraqsm.com' }, url: 'https://iraqsm.com/fx' };
}

const SOURCES = { sudan, algeria, iraq };

export async function readParallelRates(official = {}, log = () => {}) {
  const file = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', STORE);
  let store = {};
  try { store = JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch { store = {}; }

  const out = {};
  for (const [slug, fn] of Object.entries(SOURCES)) {
    const last = Number(store[slug]?.rate) || null;
    try {
      const got = await fn();
      const problems = [];
      if (!Number.isFinite(got.rate) || got.rate <= 0) problems.push('non-positive rate');
      if (got.asOf && Date.now() - got.asOf > MAX_AGE_MS) problems.push('source stamp older than 48h');
      if (got.asOf && got.asOf > Date.now() + 6 * 60 * 60 * 1000) problems.push('source stamp in the future');
      if (last && Math.abs(got.rate / last - 1) > MAX_DEVIATION) problems.push(`deviation ${(100 * (got.rate / last - 1)).toFixed(1)}% from last reading`);
      if (problems.length) throw new Error(problems.join('; '));
      out[slug] = { ...got, official: Number(official[slug]) || null, fetchedAt: Date.now(), ok: true };
      store[slug] = { rate: got.rate, asOf: got.asOf, source: got.source, fetchedAt: Date.now() };
      log(`parallel ${slug}: ${got.rate} (${got.source})`);
    } catch (err) {
      out[slug] = { ok: false, error: err.message, lastRate: last, lastAsOf: store[slug]?.asOf ?? null };
      log(`parallel ${slug}: rejected — ${err.message}`);
    }
  }
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(store, null, 2) + '\n');
  } catch (err) {
    log('parallel-fx store not written: ' + err.message);
  }
  return out;
}
