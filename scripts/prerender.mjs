// Server-renders gold prices into the country pages and builds Egypt daily dated pages.
// Run: node scripts/prerender.mjs   (used by .github/workflows/update-prices.yml)
import fs from 'node:fs';
import path from 'node:path';

const API = 'https://ayar-proxy.ezzoabdo17.workers.dev/api/metals';
const GRAM_PER_OZ = 31.1034768;
const SITE = 'https://ayargo.com';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

const COUNTRIES = {
  egypt: { name: 'مصر', cur: 'EGP', sym: 'ج.م', dec: 2 },
  'saudi-arabia': { name: 'السعودية', cur: 'SAR', sym: 'ر.س', dec: 2 },
  uae: { name: 'الإمارات', cur: 'AED', sym: 'د.إ', dec: 2 },
  bahrain: { name: 'البحرين', cur: 'BHD', sym: 'د.ب', dec: 3 },
  iraq: { name: 'العراق', cur: 'IQD', sym: 'د.ع', dec: 0 },
  kuwait: { name: 'الكويت', cur: 'KWD', sym: 'د.ك', dec: 3 },
  qatar: { name: 'قطر', cur: 'QAR', sym: 'ر.ق', dec: 2 },
  oman: { name: 'عُمان', cur: 'OMR', sym: 'ر.ع', dec: 3 },
  jordan: { name: 'الأردن', cur: 'JOD', sym: 'د.أ', dec: 3 },
  algeria: { name: 'الجزائر', cur: 'DZD', sym: 'دج', dec: 2 },
  morocco: { name: 'المغرب', cur: 'MAD', sym: 'د.م', dec: 2 },
  sudan: { name: 'السودان', cur: 'SDG', sym: 'ج.س', dec: 2 },
};
const KARATS = [
  { k: 24, purity: '99.9%' }, { k: 22, purity: '91.6%' },
  { k: 21, purity: '87.5%', popular: true }, { k: 18, purity: '75.0%' },
];

const res = await fetch(API, { headers: { 'user-agent': 'ayargo-prerender' } });
if (!res.ok) throw new Error('metals API ' + res.status);
const data = await res.json();
const xau = data?.metals?.XAU?.price, xag = data?.metals?.XAG?.price;
if (!(xau > 1000 && xag > 1)) throw new Error('implausible metal prices, abort');
const updatedAt = data.metals.XAU.updatedAt || new Date().toISOString();

const fmt = (v, d) => new Intl.NumberFormat('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }).format(v);
// Cairo calendar date (Africa/Cairo)
const cairoDate = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const cairoTime = (d) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
const arDate = (iso) => new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric', weekday: 'long' }).format(new Date(iso + 'T12:00:00Z'));
const now = new Date(updatedAt);
const today = cairoDate(now);

function figures(cur) {
  const rate = data.currencies?.[cur];
  if (!(rate > 0)) return null;
  const g24 = xau / GRAM_PER_OZ * rate;
  return { rate, g24, oz: xau * rate, silver999: xag / GRAM_PER_OZ * rate };
}

function karatCards(f, c) {
  return KARATS.map(k => `
      <article class="card karat${k.popular ? ' is-popular' : ''}" data-k="${k.k}">
        <div class="k-top"><span class="k-label">عيار</span><span class="k-num">${k.k}</span>${k.popular ? '<span class="tag">الأكثر تداولاً</span>' : ''}</div>
        <p class="price">${fmt(f.g24 * k.k / 24, c.dec)} ${c.sym}</p><p class="unit">للجرام · نقاء ${k.purity}</p>
        <div class="bid-ask">
          <div class="bid-ask-row sell"><span>البيع للتاجر</span><strong class="v-sell">—</strong></div>
          <div class="bid-ask-row buy"><span>الشراء من التاجر</span><strong class="v-buy">—</strong></div>
        </div>
      </article>`).join('');
}

function ssrBlock(slug, c, f, withLinks) {
  const note = `<p class="ay-ssr-note" style="margin:0 0 12px;font-size:13px;color:var(--muted)">أسعار ${c.name} بتاريخ ${arDate(today)} (آخر تحديث ${cairoTime(now)} بتوقيت القاهرة): جرام الذهب عيار 21 = ${fmt(f.g24 * 21 / 24, c.dec)} ${c.sym}، وعيار 24 = ${fmt(f.g24, c.dec)} ${c.sym}، وعيار 18 = ${fmt(f.g24 * 18 / 24, c.dec)} ${c.sym}. تتحدث الأرقام تلقائيًا فور تحميل الصفحة.${withLinks ? ` <a href="/gold-price/egypt/archive/">أسعار الذهب في مصر يومًا بيوم</a>` : ''}</p>`;
  return `<!--ay-ssr:karats-->${note}<div class="grid" id="karatGrid">${karatCards(f, c)}
    </div><!--/ay-ssr:karats-->`;
}

const dirty = [];
function writeIfChanged(file, text) {
  const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  if (old !== text) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); dirty.push(path.relative(root, file)); }
}

// 1) Country pages
for (const [slug, c] of Object.entries(COUNTRIES)) {
  const file = path.join(root, 'gold-price', slug, 'index.html');
  if (!fs.existsSync(file)) continue;
  const f = figures(c.cur);
  if (!f) { console.log('skip (no rate)', slug); continue; }
  let html = fs.readFileSync(file, 'utf8');
  const block = ssrBlock(slug, c, f, slug === 'egypt');
  const re = /<!--ay-ssr:karats-->[\s\S]*?<!--\/ay-ssr:karats-->|<div class="grid" id="karatGrid"><\/div>/;
  if (!re.test(html)) { console.log('no karat grid marker in', slug); continue; }
  html = html.replace(re, () => block);
  html = html.replace(/(id="ozLocal">)[^<]*/, (_, a) => a + fmt(f.oz, c.dec));
  html = html.replace(/(id="ozCur">)[^<]*/, (_, a) => a + c.sym);
  html = html.replace(/(id="ozUsd">)[^<]*/, (_, a) => a + fmt(xau, 2));
  writeIfChanged(file, html);
}

// 2) Egypt daily history + dated pages
const eg = COUNTRIES.egypt, ef = figures('EGP');
const histFile = path.join(root, 'data', 'egypt-history.json');
const hist = fs.existsSync(histFile) ? JSON.parse(fs.readFileSync(histFile, 'utf8')) : {};
if (ef) {
  const prev = hist[today];
  hist[today] = {
    open: prev?.open ?? +ef.g24.toFixed(2), // 24k gram EGP at first run of the day
    g24: +ef.g24.toFixed(2), xau: +xau.toFixed(2), xag: +xag.toFixed(3), usdEgp: +ef.rate.toFixed(4),
    updated: cairoTime(now),
  };
}
writeIfChanged(histFile, JSON.stringify(hist, null, 1) + '\n');

const css = `*{box-sizing:border-box}body{margin:0;background:#0a0b0f;color:#eef0f5;font-family:Cairo,system-ui,Arial,sans-serif;line-height:1.9}a{color:#e9b949;text-decoration:none}a:hover{text-decoration:underline}header{padding:14px 18px;border-bottom:1px solid #23262f;display:flex;gap:14px;align-items:center;flex-wrap:wrap}header b{font-size:20px;color:#e9b949}main{max-width:820px;margin:0 auto;padding:20px 16px 48px}h1{font-size:26px;line-height:1.5;margin:8px 0 4px}.sub{color:#9aa1b2;font-size:14px;margin:0 0 18px}table{width:100%;border-collapse:collapse;margin:14px 0;background:#13151c;border-radius:12px;overflow:hidden}th,td{padding:12px 14px;text-align:right;border-bottom:1px solid #23262f}th{background:#1a1d27;font-weight:700;color:#e9b949}td.n{font-variant-numeric:tabular-nums;font-weight:700}.cta{display:inline-block;margin:10px 0;padding:12px 20px;background:#e9b949;color:#3a2a06;border-radius:10px;font-weight:700}.nav{display:flex;justify-content:space-between;gap:10px;margin:18px 0;font-size:14px}.note{color:#9aa1b2;font-size:13px}ul.days{columns:2;list-style:none;padding:0}ul.days li{padding:4px 0}@media(max-width:560px){ul.days{columns:1}h1{font-size:22px}}`;

function shell({ title, desc, canonical, body, ld }) {
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="theme-color" content="#0a0b0f">
<title>${title}</title>
<meta name="description" content="${desc}">
<meta name="robots" content="index,follow">
<link rel="canonical" href="${canonical}">
<meta property="og:type" content="website"><meta property="og:site_name" content="عيار"><meta property="og:title" content="${title}"><meta property="og:description" content="${desc}"><meta property="og:url" content="${canonical}">
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Ccircle cx='16' cy='16' r='16' fill='%23e9b949'/%3E%3Ctext x='16' y='22' text-anchor='middle' font-size='16' font-weight='700' fill='%233a2a06'%3E%D8%B9%3C/text%3E%3C/svg%3E">
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400..800&display=swap" rel="stylesheet">
<script type="application/ld+json">${JSON.stringify(ld)}</script>
<style>${css}</style>
</head>
<body>
<header><b>عيار</b><a href="/">الرئيسية</a><a href="/gold-price/egypt/">سعر الذهب اليوم في مصر</a><a href="/gold-price/egypt/archive/">الأرشيف اليومي</a></header>
<main>
${body}
</main>
</body>
</html>
`;
}

const days = Object.keys(hist).sort();
function pricesTable(h) {
  const r = (k) => fmt(h.g24 * k / 24, 2);
  return `<table><thead><tr><th>العيار</th><th>سعر الجرام (ج.م)</th></tr></thead><tbody>
<tr><td>عيار 24</td><td class="n">${r(24)}</td></tr>
<tr><td>عيار 22</td><td class="n">${r(22)}</td></tr>
<tr><td>عيار 21 (الأكثر تداولاً)</td><td class="n">${r(21)}</td></tr>
<tr><td>عيار 18</td><td class="n">${r(18)}</td></tr>
<tr><td>جنيه الذهب (8 جم عيار 21)</td><td class="n">${fmt(h.g24 * 21 / 24 * 8, 2)}</td></tr>
<tr><td>أونصة الذهب بالدولار</td><td class="n">$${fmt(h.xau, 2)}</td></tr>
<tr><td>سعر الدولار (جنيه)</td><td class="n">${fmt(h.usdEgp, 2)}</td></tr>
</tbody></table>`;
}
if (ef) {
  days.forEach((d, i) => {
    const h = hist[d], prev = days[i - 1], next = days[i + 1];
    const chg = prev ? h.g24 / hist[prev].g24 - 1 : null;
    const chgTxt = chg == null ? '' : `<p>مقارنة بيوم ${arDate(prev)}: ${chg >= 0 ? 'ارتفع' : 'انخفض'} سعر الذهب بنسبة ${fmt(Math.abs(chg) * 100, 2)}٪.</p>`;
    const body = `<h1>سعر الذهب في مصر اليوم ${arDate(d)}</h1>
<p class="sub">آخر تحديث ${h.updated} بتوقيت القاهرة · الأسعار استرشادية محسوبة من سعر الأونصة العالمي وسعر الدولار، ولا تشمل المصنعية والدمغة.</p>
<p>سجّل جرام الذهب عيار 21 في مصر ${fmt(h.g24 * 21 / 24, 2)} جنيهًا بتاريخ ${arDate(d)}، وعيار 24 ${fmt(h.g24, 2)} جنيهًا، وعيار 18 ${fmt(h.g24 * 18 / 24, 2)} جنيهًا.</p>
${pricesTable(h)}
${chgTxt}
<a class="cta" href="/gold-price/egypt/">الأسعار الحية والحاسبات في صفحة سعر الذهب اليوم</a>
<div class="nav"><span>${prev ? `<a href="/gold-price/egypt/${prev}/">→ ${prev}</a>` : ''}</span><span><a href="/gold-price/egypt/archive/">كل الأيام</a></span><span>${next ? `<a href="/gold-price/egypt/${next}/">${next} ←</a>` : ''}</span></div>
<p class="note">يعرض هذا الأرشيف آخر سعر تم تسجيله في اليوم. السعر الفعلي عند الصاغة يختلف بحسب المصنعية والدمغة والتاجر.</p>`;
    const ld = { '@context': 'https://schema.org', '@type': 'WebPage', name: `سعر الذهب في مصر ${d}`, url: `${SITE}/gold-price/egypt/${d}/`, inLanguage: 'ar', dateModified: d, isPartOf: { '@type': 'WebSite', name: 'عيار', url: SITE } };
    writeIfChanged(path.join(root, 'gold-price', 'egypt', d, 'index.html'), shell({
      title: `سعر الذهب في مصر اليوم ${arDate(d)} | عيار`,
      desc: `أسعار الذهب في مصر بتاريخ ${arDate(d)}: عيار 21 ${fmt(h.g24 * 21 / 24, 2)} جنيه، عيار 24 ${fmt(h.g24, 2)} جنيه، عيار 18 ${fmt(h.g24 * 18 / 24, 2)} جنيه للجرام.`,
      canonical: `${SITE}/gold-price/egypt/${d}/`, body, ld,
    }));
  });
  const list = days.slice().reverse().map(d => `<li><a href="/gold-price/egypt/${d}/">${arDate(d)}</a> · عيار 21: ${fmt(hist[d].g24 * 21 / 24, 2)} ج.م</li>`).join('\n');
  const body = `<h1>سعر الذهب في مصر يومًا بيوم</h1>
<p class="sub">أرشيف يومي لسعر جرام الذهب بالجنيه المصري، يبدأ من ${arDate(days[0])}.</p>
${pricesTable(hist[days[days.length - 1]])}
<ul class="days">${list}</ul>
<a class="cta" href="/gold-price/egypt/">سعر الذهب اليوم (مباشر)</a>`;
  writeIfChanged(path.join(root, 'gold-price', 'egypt', 'archive', 'index.html'), shell({
    title: 'سعر الذهب في مصر يومًا بيوم: أرشيف الأسعار | عيار',
    desc: 'أرشيف يومي لأسعار الذهب في مصر بالجنيه: عيار 24 و21 و18 لكل يوم، مع رابط لصفحة السعر الحي.',
    canonical: `${SITE}/gold-price/egypt/archive/`, body,
    ld: { '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'سعر الذهب في مصر يومًا بيوم', url: `${SITE}/gold-price/egypt/archive/`, inLanguage: 'ar' },
  }));

  // 3) sitemap: keep generated daily URLs in a marked block
  const smFile = path.join(root, 'sitemap.xml');
  let sm = fs.readFileSync(smFile, 'utf8');
  const urls = [`${SITE}/gold-price/egypt/archive/`, ...days.map(d => `${SITE}/gold-price/egypt/${d}/`)];
  const gen = '<!--ay-daily-->\n' + urls.map(u => `  <url><loc>${u}</loc><lastmod>${u.endsWith('/archive/') ? today : u.split('/').slice(-2)[0]}</lastmod></url>`).join('\n') + '\n  <!--/ay-daily-->';
  sm = /<!--ay-daily-->[\s\S]*?<!--\/ay-daily-->/.test(sm) ? sm.replace(/<!--ay-daily-->[\s\S]*?<!--\/ay-daily-->/, () => gen) : sm.replace('</urlset>', gen + '\n</urlset>');
  writeIfChanged(smFile, sm);
}
console.log('changed files:', dirty.length, dirty.slice(0, 20).join(', '));
