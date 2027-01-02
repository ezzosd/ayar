// Server-renders gold prices into the country pages and builds Egypt daily dated pages.
// Run: node scripts/prerender.mjs   (used by .github/workflows/update-prices.yml)
import fs from 'node:fs';
import { siteSchemaBlock, FEED_LINK } from './site-schema.mjs';
import { writeSitemap } from './sitemap.mjs';
import { ARCHIVE_INTROS } from './archive-intros.mjs';
import path from 'node:path';

const API = 'https://ayar-proxy.ezzoabdo17.workers.dev/api/metals';
const GRAM_PER_OZ = 31.1034768;
const SITE = 'https://ayargo.com';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

const COUNTRIES = {
  egypt: { name: 'مصر', cur: 'EGP', sym: 'ج.م', dec: 2, tax: 0.14, manuf: 0.07, bidSpread: 0.03, retail: 0.022 },
  'saudi-arabia': { name: 'السعودية', cur: 'SAR', sym: 'ر.س', dec: 2, tax: 0, manuf: 0.02, bidSpread: 0.02 },
  uae: { name: 'الإمارات', cur: 'AED', sym: 'د.إ', dec: 2, tax: 0.05, manuf: 0.02, bidSpread: 0.02 },
  bahrain: { name: 'البحرين', cur: 'BHD', sym: 'د.ب', dec: 3, tax: 0, manuf: 0.02, bidSpread: 0.02 },
  iraq: { name: 'العراق', cur: 'IQD', sym: 'د.ع', dec: 0, tax: 0, manuf: 0.03, bidSpread: 0.03 },
  kuwait: { name: 'الكويت', cur: 'KWD', sym: 'د.ك', dec: 3, tax: 0, manuf: 0.02, bidSpread: 0.02 },
  qatar: { name: 'قطر', cur: 'QAR', sym: 'ر.ق', dec: 2, tax: 0, manuf: 0.02, bidSpread: 0.02 },
  oman: { name: 'عُمان', cur: 'OMR', sym: 'ر.ع', dec: 3, tax: 0, manuf: 0.02, bidSpread: 0.02 },
  jordan: { name: 'الأردن', cur: 'JOD', sym: 'د.أ', dec: 3, tax: 0.16, manuf: 0.03, bidSpread: 0.03 },
  algeria: { name: 'الجزائر', cur: 'DZD', sym: 'دج', dec: 2, tax: 0, manuf: 0.03, bidSpread: 0.03 },
  morocco: { name: 'المغرب', cur: 'MAD', sym: 'د.م', dec: 2, tax: 0, manuf: 0.03, bidSpread: 0.03 },
  sudan: { name: 'السودان', cur: 'SDG', sym: 'ج.س', dec: 2, tax: 0, manuf: 0.03, bidSpread: 0.03 },
};
const KARATS = [
  { k: 21, purity: '87.5%', popular: true }, { k: 24, purity: '99.9%' },
  { k: 22, purity: '91.6%' }, { k: 18, purity: '75.0%' },
  { k: 14, purity: '58.3%' }, { k: 12, purity: '50.0%' },
];

const res = await fetch(API, { headers: { 'user-agent': 'ayargo-prerender' } });
if (!res.ok) throw new Error('metals API ' + res.status);
const data = await res.json();
const xau = data?.metals?.XAU?.price, xag = data?.metals?.XAG?.price, xpt = data?.metals?.XPT?.price;
if (!(xau > 1000 && xag > 1 && xpt > 0)) throw new Error('missing or implausible XAU/XAG/XPT prices; aborting without publishing');
const updatedAt = data?.metals?.XAU?.updatedAt;
const sourceAt = updatedAt ? Date.parse(updatedAt) : NaN;
if (!Number.isFinite(sourceAt)) throw new Error('gold source did not supply a valid timestamp');
if (sourceAt > Date.now() + 120000) throw new Error('gold source timestamp is in the future; aborting');
const MAX_SOURCE_AGE_MS = 72 * 60 * 60 * 1000; // allows normal weekend closure, but blocks multi-day stale quotes
if (Date.now() - sourceAt > MAX_SOURCE_AGE_MS) throw new Error('gold source timestamp is older than 72 hours; refusing to publish stale prices');
const missingCurrencies = Object.entries(COUNTRIES)
  .filter(([, country]) => !(Number.isFinite(Number(data?.currencies?.[country.cur])) && Number(data.currencies[country.cur]) > 0))
  .map(([slug, country]) => slug + ' (' + country.cur + ')');
if (missingCurrencies.length) throw new Error('missing valid FX rates for: ' + missingCurrencies.join(', ') + '; aborting all country updates');
// Sudan, Algeria and Iraq trade the dollar well above the official rate, and the metals feed
// carries the official figure. Their pages are priced from committed snapshots instead, each
// carrying its own source and timestamp; a snapshot older than 48 hours is flagged on the page.
const FX_SLUGS = ['sudan', 'algeria', 'iraq'];
const FX_SNAPSHOTS = {};
for (const slug of FX_SLUGS) {
  try { FX_SNAPSHOTS[slug] = JSON.parse(fs.readFileSync(path.join(root, `data/${slug}-fx.json`), 'utf8')); }
  catch { FX_SNAPSHOTS[slug] = null; }
}
const fxSnapshotFresh = (snap) => {
  const t = Date.parse(snap?.parallel?.asOf || '');
  return Number.isFinite(Number(snap?.parallel?.use) || snap?.parallel?.sell) && (Number(snap.parallel.use) || snap.parallel.sell) > 0 && Number.isFinite(t) && (Date.now() - t) < 48 * 36e5;
};
for (const [slug, snap] of Object.entries(FX_SNAPSHOTS)) {
  if (snap && fxSnapshotFresh(snap)) data.currencies[COUNTRIES[slug].cur] = Number(snap.parallel.use) || snap.parallel.sell;
}
const checkedAt = new Date();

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

const NAMES = {
  en: { egypt: 'Egypt', 'saudi-arabia': 'Saudi Arabia', uae: 'United Arab Emirates', bahrain: 'Bahrain', iraq: 'Iraq', kuwait: 'Kuwait', qatar: 'Qatar', oman: 'Oman', jordan: 'Jordan', algeria: 'Algeria', morocco: 'Morocco', sudan: 'Sudan' },
  fr: { egypt: 'Égypte', 'saudi-arabia': 'Arabie saoudite', uae: 'Émirats arabes unis', bahrain: 'Bahreïn', iraq: 'Irak', kuwait: 'Koweït', qatar: 'Qatar', oman: 'Oman', jordan: 'Jordanie', algeria: 'Algérie', morocco: 'Maroc', sudan: 'Soudan' },
};
const FR_IN = { egypt: 'en Égypte', 'saudi-arabia': 'en Arabie saoudite', uae: 'aux Émirats arabes unis', bahrain: 'à Bahreïn', iraq: 'en Irak', kuwait: 'au Koweït', qatar: 'au Qatar', oman: 'à Oman', jordan: 'en Jordanie', algeria: 'en Algérie', morocco: 'au Maroc', sudan: 'au Soudan' };
const LOCALE = { ar: 'ar-EG-u-nu-latn', en: 'en-US', fr: 'fr-FR' };
const numInput = (v, d) => Number(v).toFixed(d); // number inputs need a dot and no group separators
const fmtL = (L, v, d) => new Intl.NumberFormat(L === 'ar' ? 'en-US' : LOCALE[L], { minimumFractionDigits: d, maximumFractionDigits: d }).format(v);
const dateL = (L, iso) => new Intl.DateTimeFormat(LOCALE[L], { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric', weekday: 'long' }).format(new Date(iso + 'T12:00:00Z'));
const LOC = {
  ar: { prefix: '', label: 'عيار', pop: 'الأكثر تداولاً', unit: p => `للجرام · خام بدون مصنعية · نقاء\u00A0${p}`, sell: 'البيع للتاجر', buy: 'الشراء من التاجر', buyMarket: 'سعر الصاغة بدون مصنعية', unitShop: p => `للجرام · تقدير سعر الصاغة شامل المصنعية والضريبة · نقاء\u00A0${p}`, rawGram: 'سعر الخام بدون مصنعية',
    fx: '<b>تنبيه حول سعر الصرف:</b> الأسعار هنا محسوبة بسعر الصرف المرجعي لمصدر بيانات عيار، وليست بسعر السوق الموازية. قد يكون سعر السوق الموازية أعلى، فيختلف سعر الذهب الفعلي عن هذه الأرقام.',
    note: (n, d, t, g21, g24, g18, extra) => `أسعار ${n} بتاريخ ${d} (وقت السعر من المصدر ${t} بتوقيت القاهرة): جرام الذهب عيار 21 = ${g21}، وعيار 24 = ${g24}، وعيار 18 = ${g18}.${extra.auto ? ' تتحدث الأرقام تلقائيًا فور تحميل الصفحة.' : ''}${extra.link ? ` <a href="${extra.link}">${extra.linkText(n)}</a>` : ''}`,
    arch: n => `أسعار الذهب في ${n} يومًا بيوم`, home: 'أسعار الذهب في مصر' },
  en: { prefix: '/en', label: 'Karat', pop: 'Most popular', unit: p => `per gram · raw, no making charge · ${p}\u00A0purity`, sell: 'Sell to dealer', buy: 'Buy from dealer', buyMarket: 'Shop price, excl. making', unitShop: p => `per gram · est. shop price incl. making & tax · ${p}\u00A0purity`, rawGram: 'Raw metal price',
    fx: '<b>Note on the exchange rate:</b> Prices here are calculated at the reference exchange rate used by Ayar’s data source, not the parallel-market rate. The parallel-market rate may be higher, so the actual gold price can differ from these figures.',
    note: (n, d, t, g21, g24, g18, extra) => `${n} prices on ${d} (source price time ${t} Cairo time): 21K gold per gram = ${g21}, 24K = ${g24}, 18K = ${g18}.${extra.auto ? ' Figures update automatically once the page loads.' : ''}${extra.link ? ` <a href="${extra.link}">${extra.linkText(n)}</a>` : ''}`,
    arch: n => `${n} gold prices day by day`, home: 'Gold prices in Egypt' },
  fr: { prefix: '/fr', label: 'Carat', pop: 'Le plus courant', unit: p => `par gramme · brut, sans façon · pureté\u00A0${p}`, sell: 'Vente au négociant', buy: 'Achat chez le négociant', buyMarket: 'Prix boutique, hors façon', unitShop: p => `par gramme · prix boutique estimé, façon et TVA · pureté\u00A0${p}`, rawGram: 'Prix du métal brut',
    fx: '<b>Remarque sur le taux de change :</b> les prix sont calculés au taux de change de référence de la source de données d’Ayar, et non au taux du marché parallèle. Ce dernier peut être plus élevé ; le prix réel de l’or peut donc différer de ces chiffres.',
    note: (n, d, t, g21, g24, g18, extra) => `Prix de l’or – ${n}, le ${d} (heure du cours à la source ${t}, heure du Caire) : gramme d’or 21 carats = ${g21}, 24 carats = ${g24}, 18 carats = ${g18}.${extra.auto ? ' Les chiffres se mettent à jour automatiquement au chargement de la page.' : ''}${extra.link ? ` <a href="${extra.link}">${extra.linkText(n)}</a>` : ''}`,
    arch: n => `Prix de l’or – ${n}, jour après jour`, home: 'Prix de l’or en Égypte' },
};
const nameL = (L, slug, c) => L === 'ar' ? c.name : NAMES[L][slug];
const symL = (L, c) => L === 'ar' ? c.sym : c.cur;
// The one workmanship basis used by the page and by the calculator fallbacks below.
const manufEstimate = (gramPrice, c) => gramPrice * (c.manuf ?? 0);

// The country comparison table is part of the page's content, so it is written into the HTML
// here instead of waiting for the browser script: a crawler and a reader without JavaScript
// both see the same rows. The browser script replaces them with the same figures on load.
const FLAGS = { egypt: 'EG', 'saudi-arabia': 'SA', uae: 'AE', bahrain: 'BH', iraq: 'IQ', kuwait: 'KW', qatar: 'QA', oman: 'OM', jordan: 'JO', algeria: 'DZ', morocco: 'MA', sudan: 'SD' };
const COMPARE_TXT = {
  ar: (usd) => `نستخدم سعرًا مرجعيًا واحدًا لجرام الذهب الخام بالدولار (<b>${usd} $</b> لعيار 21)، ثم نحوّله إلى العملة المحلية لكل دولة. الفروق في العمود الثاني مصدرها سعر الصرف فقط. ولكل دولة هنا نفس سعر الصرف المستخدم في صفحتها: سعر السوق الموازي حيث تُحسب الصفحة به، والسعر المرجعي حيث لا. والجدول مرجعي وليس ترتيب أسعار محلات.`,
  en: (usd) => `We use one reference price for a gram of raw gold in US dollars (<b>${usd} $</b> for 21K), then convert it into each country’s local currency. Differences in the second column come from the exchange rate alone. Each country here uses the same rate as its own page: the parallel-market rate where that page is calculated on it, the reference rate where it is not; the table is a reference, not a ranking of shop prices.`,
  fr: (usd) => `Nous utilisons un prix de référence unique du gramme d’or brut en dollars (<b>${usd} $</b> pour 21 carats), puis nous le convertissons dans la monnaie locale de chaque pays. Les écarts de la deuxième colonne proviennent du taux de change seul. Chaque pays utilise ici le même taux que sa propre page : le taux du marché parallèle quand elle est calculée sur lui, le taux de référence sinon ; le tableau et uniquement du taux de change ; le tableau est une référence, pas un classement des prix en boutique.`,
};
function applyCompare(html, L) {
  if (!html.includes('id="compareBody"')) return html;
  const usdGram21 = xau / GRAM_PER_OZ * 21 / 24;
  // Each row uses the same exchange rate that country's own page uses: the parallel-market
  // snapshot where the page is calculated on it, the reference rate otherwise. Mixing the two
  // bases made Iraq and Algeria read lower here than on their own pages.
  const rows = Object.entries(COUNTRIES).map(([slug, c]) => {
    const g = figures(c.cur);
    if (!g) return '';
    const snap = FX_SNAPSHOTS[slug];
    const par = snap && fxSnapshotFresh(snap) ? (Number(snap.parallel.use) || Number(snap.parallel.sell)) : 0;
    const g24 = par > 0 ? xau / GRAM_PER_OZ * par : g.g24;
    return `<tr><td class="country"><span class="flag">${FLAGS[slug]}</span>${nameL(L, slug, c)}</td><td>${fmtL(L, g24 * 21 / 24, c.dec)} ${symL(L, c)}</td></tr>`;
  }).join('');
  const summary = `<p style="margin:2px 0 0;font-size:12px;line-height:1.9;color:var(--muted)">${COMPARE_TXT[L](fmtL(L, usdGram21, 2))}</p>`;
  html = html.replace(/(<tbody id="compareBody">)[\s\S]*?(<\/tbody>)/, (_, a, b) => a + '<!--ay-compare:start-->' + rows + '<!--ay-compare:end-->' + b);
  html = html.replace(/(<div class="compare-summary" id="compareSummary">)[\s\S]*?(<\/div>)/, (_, a, b) => a + '<!--ay-compare:start-->' + summary + '<!--ay-compare:end-->' + b);
  return html;
}

function karatCards(f, c, L = 'ar', slug = '') {
  const T = LOC[L];
  const shopFirst = slug === 'egypt'; // Egypt's headline is the shop estimate; the raw figure sits below it
  return KARATS.map(k => {
    const gram = f.g24 * k.k / 24;
    const sell = gram * (1 - (c.bidSpread ?? 0.02));
    const buy = gram * (1 + (c.retail ?? (c.manuf ?? 0) * (1 + (c.tax ?? 0))));
    return `
      <article class="card karat${k.popular ? ' is-popular' : ''}" data-k="${k.k}">
        <div class="k-top"><span class="k-label">${T.label}</span><span class="k-num">${k.k}</span>${k.popular ? `<span class="tag">${T.pop}</span>` : ''}</div>
        <p class="price">${fmtL(L, shopFirst ? buy : gram, c.dec)}</p><p class="unit">${shopFirst ? T.unitShop(k.purity) : T.unit(k.purity)}</p>
        <div class="bid-ask">
          <div class="bid-ask-row sell"><span>${T.sell}</span><strong class="v-sell">≈ ${fmtL(L, sell, c.dec)} ${symL(L, c)}</strong></div>
          <div class="bid-ask-row buy"><span>${shopFirst ? T.rawGram : (c.retail ? T.buyMarket : T.buy)}</span><strong class="v-buy">≈ ${fmtL(L, shopFirst ? gram : buy, c.dec)} ${symL(L, c)}</strong></div>
        </div>
      </article>`;
  }).join('');
}

const EST_NOTE = {
  ar: 'أرقام البيع والشراء تقديرية محسوبة من سعر المعدن، وليست عروض أسعار معلنة من محلات صاغة.',
  en: 'Buy and sell figures are estimates calculated from the metal price, not quoted prices from dealers.',
  fr: 'Les prix d’achat et de vente sont des estimations calculées à partir du prix du métal, et non des prix affichés par des négociants.',
};
const FX_NOTE_SLUGS = new Set();
// A methodology line under the numbers: the ounce price, the exact exchange rate used, the
// update time, and one plain sentence on why this figure sits slightly below shop prices.
// It is rebuilt on every render so the rate and time always match the numbers above it.
const FX_SRC_LABEL = { ar: { par: 'سعر السوق الموازي', other: 'سعر مرجعي من مزود البيانات' }, en: { par: 'parallel-market rate', other: 'data-provider reference rate' }, fr: { par: 'taux du marché parallèle', other: 'taux de référence du fournisseur de données' } };
const fxSrcLabel = (L, slug) => (FX_SNAPSHOTS[slug]?.parallel?.sourceName?.[L])
  ? `${FX_SRC_LABEL[L].par} — ${FX_SNAPSHOTS[slug].parallel.sourceName[L]}`
  : (FX_SRC_LABEL[L] || FX_SRC_LABEL.ar).other;
const METHOD_TXT = {
  ar: (usd, rate, sym, when, src) => `سعر الأونصة العالمي: <b>${usd} دولار</b> · سعر الدولار المستخدم: <b>${rate} ${sym} لكل دولار</b> (${src}) · آخر تحديث: ${when}. قد يختلف السعر المحلي عن رقم عيار بسبب اختلاف سعر الصرف الذي يستخدمه التاجر عن السعر المرجعي، إضافة إلى المصنعية والضرائب والرسوم.`,
  en: (usd, rate, sym, when, src) => `Spot ounce: <b>${usd}</b> · exchange rate used: <b>1 USD = ${rate} ${sym}</b> (${src}) · last update: ${when}. Local shop prices may differ because a dealer may use a different exchange rate, and may add workmanship, taxes or other fees.`,
  fr: (usd, rate, sym, when, src) => `Once spot : <b>${usd} $</b> · taux de change utilisé : <b>1 USD = ${rate} ${sym}</b> (${src}) · dernière mise à jour : ${when}. Les prix locaux peuvent différer, car un commerçant peut utiliser un autre taux de change et ajouter des frais de façon, des taxes ou d’autres frais.`,
};
function methodLine(L, slug, c, f) {
  const T = METHOD_TXT[L] || METHOD_TXT.ar;
  const when = new Intl.DateTimeFormat({ ar: 'ar-EG-u-nu-latn', en: 'en-GB', fr: 'fr-FR' }[L] || 'ar-EG-u-nu-latn',
    { timeZone: 'Africa/Cairo', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(now);
  return `<p class="ay-method-line">${T(fmtL(L, xau, 2), fmtL(L, f.rate, c.cur === 'IQD' || c.cur === 'SDG' ? 0 : 2), symL(L, c), when, fxSrcLabel(L, slug))}</p>`;
}

const fxNote = L => `<p class="note" style="margin:0 0 10px;padding-inline-start:10px;border-inline-start:3px solid #e9b949;font-size:13px;line-height:1.9">${LOC[L].fx}</p>`;

// The note text is written in the exact shape assets/ayar-price-status.js rewrites it
// into, so the browser's refresh never changes its length and never shifts the cards.
let L_ = 'ar';
const NOTE_LABEL = {
  ar: ['وقت السعر من المصدر: ', 'وقت جلب السعر: ', 'بتوقيت القاهرة'],
  en: ['Source price time: ', 'Price fetched: ', 'Cairo time'],
  fr: ['Heure du cours à la source : ', 'Cours récupéré à : ', 'heure du Caire'],
};
const noteStamp = ts => new Intl.DateTimeFormat(
  { ar: 'ar-EG-u-nu-latn', en: 'en-GB', fr: 'fr-FR' }[L_] || 'en-GB',
  { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Africa/Cairo' }).format(new Date(ts));

function noteHtml(L, slug, c, f, extra) {
  L_ = L;
  const [srcLabel, chkLabel, zone] = NOTE_LABEL[L];
  const link = extra && extra.link ? `<a href="${extra.link}">${typeof extra.linkText === 'function' ? extra.linkText(nameL(L, slug, c)) : extra.linkText}</a>` : '';
  const inner = `${srcLabel}<time datetime="${now.toISOString()}">${noteStamp(now.getTime())}</time>`
    + ` <span class="ay-price-check">· ${chkLabel}<time datetime="${checkedAt.toISOString()}">${noteStamp(checkedAt.getTime())}</time></span>`
    + ` (${zone}).${link ? ' ' + link : ''}`;
  return `<p class="ay-ssr-note" data-currency="${c.cur}" data-gold-usd="${xau}" data-fx="${f.rate}" data-source-at="${now.getTime()}" data-checked-at="${checkedAt.getTime()}" style="margin:0 0 12px;font-size:13px;color:var(--muted)">${inner}</p>`;
}


// Sudan carries two dollar prices at once: the parallel rate the market uses, and the official
// rate the central bank publishes. Both are printed with their own source and date, and a stale
// snapshot says so instead of passing an old figure off as today's.
const SUDAN_FX_TXT = {
  ar: (par, parWhen, parSrc, off, offWhen, offSrc, stale, sym) => `<p class="ay-fx-line">سعر السوق الموازي المستخدم في الحساب: <b>${par} ${sym} للدولار</b> — ${parSrc}${parWhen ? `، ${parWhen}` : ''}. والسعر الرسمي في ${offSrc}: <b>${off} ${sym}</b>${offWhen ? ` (${offWhen})` : ''}. الفرق بين السعرين هو سبب اختلاف رقم الصفحة عن سعر الصاغة، وليس فرقًا في الذهب.${stale ? ' <b>تنبيه: سعر السوق الموازي في هذه الصفحة لم يُحدَّث منذ أكثر من 48 ساعة، فاعتبره استرشاديًا.</b>' : ''}</p>`,
  en: (par, parWhen, parSrc, off, offWhen, offSrc, stale, sym) => `<p class="ay-fx-line">Parallel-market rate used here: <b>${par} ${sym} per dollar</b> — ${parSrc}${parWhen ? `, ${parWhen}` : ''}. The official rate published by ${offSrc} is <b>${off} ${sym}</b>${offWhen ? ` (${offWhen})` : ''}. That gap, not the gold, is why a shop quote differs from this page.${stale ? ' <b>Note: the parallel rate on this page has not been refreshed for more than 48 hours; treat it as indicative.</b>' : ''}</p>`,
  fr: (par, parWhen, parSrc, off, offWhen, offSrc, stale, sym) => `<p class="ay-fx-line">Taux du marché parallèle utilisé ici : <b>${par} ${sym} pour un dollar</b> — ${parSrc}${parWhen ? `, ${parWhen}` : ''}. Le taux officiel publié par ${offSrc} est de <b>${off} ${sym}</b>${offWhen ? ` (${offWhen})` : ''}. C'est cet écart, et non l'or, qui explique la différence avec le prix d'un bijoutier.${stale ? ' <b>Attention : le taux parallèle de cette page n’a pas été actualisé depuis plus de 48 heures ; à prendre comme indicatif.</b>' : ''}</p>`,
};
const FX_STALE_TXT = {
  ar: (src, when) => `<p class="ay-fx-line"><b>تعذّر تحديث سعر السوق الموازي</b>${src ? ` (آخر قراءة من ${src}${when ? ` بتاريخ ${when}` : ''})` : ''}، فالأرقام أعلاه محسوبة بسعر الصرف الرسمي، وهو أقل من السعر الذي يُتداول به الدولار فعليًا.</p>`,
  en: (src, when) => `<p class="ay-fx-line"><b>The parallel-market rate could not be refreshed</b>${src ? ` (last reading from ${src}${when ? ` on ${when}` : ''})` : ''}, so the figures above use the official rate, which is below what the dollar actually trades at.</p>`,
  fr: (src, when) => `<p class="ay-fx-line"><b>Le taux du marché parallèle n’a pas pu être actualisé</b>${src ? ` (dernière lecture : ${src}${when ? ` le ${when}` : ''})` : ''} ; les chiffres ci-dessus utilisent le taux officiel, inférieur au taux réellement pratiqué.</p>`,
};
function fxLine(L, slug) {
  const SNAP = FX_SNAPSHOTS[slug];
  if (!SNAP?.parallel || !SNAP?.official) return '';
  const T = SUDAN_FX_TXT[L] || SUDAN_FX_TXT.ar;
  const stamp = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (!Number.isFinite(d.getTime())) return '';
    const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(iso);
    return new Intl.DateTimeFormat({ ar: 'ar-EG-u-nu-latn', en: 'en-GB', fr: 'fr-FR' }[L] || 'ar-EG-u-nu-latn',
      dateOnly
        ? { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' }
        : { timeZone: 'Africa/Cairo', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(d);
  };
  if (!fxSnapshotFresh(SNAP)) {
    return (FX_STALE_TXT[L] || FX_STALE_TXT.ar)(
      SNAP.parallel.sourceName?.[L] || SNAP.parallel.sourceName?.ar || '', stamp(SNAP.parallel.asOf));
  }
  return T(
    fmtL(L, Number(SNAP.parallel.use) || SNAP.parallel.sell, COUNTRIES[slug].dec), stamp(SNAP.parallel.asOf), SNAP.parallel.sourceName?.[L] || SNAP.parallel.sourceName?.ar || '',
    fmtL(L, SNAP.official.sell, COUNTRIES[slug].dec), stamp(SNAP.official.asOf), SNAP.official.sourceName?.[L] || SNAP.official.sourceName?.ar || '',
    !fxSnapshotFresh(SNAP), symL(L, COUNTRIES[slug]),
  );
}

function ssrBlock(slug, c, f, withLinks, L = 'ar') {
  const T = LOC[L];
  const extra = { auto: true, link: withLinks && L === 'ar' ? `/gold-price/${slug}/archive/` : '', linkText: T.arch };
  return `<!--ay-ssr:karats-->${FX_NOTE_SLUGS.has(slug) ? fxNote(L) : ''}${FX_SNAPSHOTS[slug] ? fxLine(L, slug) : ''}${noteHtml(L, slug, c, f, extra)}<div class="grid" id="karatGrid">${karatCards(f, c, L, slug)}
    </div><p class="karat-est-note">${EST_NOTE[L]}</p>${methodLine(L, slug, c, f)}<!--/ay-ssr:karats-->`;
}

// The country and home pages carry a hand-written WebPage node with no date. A price page
// without a date cannot be cited as "today's price", so the render stamps the moment the
// numbers were written. Only dateModified: datePublished would claim the page was published today.
function stampDates(html, iso) {
  return html.replace(/<script([^>]*?)type="application\/ld\+json"([^>]*?)>([\s\S]*?)<\/script>/g, (full, before, after, body) => {
    let data;
    try { data = JSON.parse(body); } catch { return full; }
    const nodes = Array.isArray(data) ? data : data && Array.isArray(data['@graph']) ? data['@graph'] : [data];
    let touched = false;
    for (const node of nodes) {
      if (node && ['WebPage', 'CollectionPage', 'ItemPage'].includes(node['@type'])) {
        node.dateModified = iso;
        touched = true;
      }
    }
    if (!touched) return full;
    return '<script' + before + 'type="application/ld+json"' + after + '>' + JSON.stringify(data).replace(/</g, '\\u003c') + '</script>';
  });
}

// The home pages carry no WebPage node of their own, so the price update moment has nowhere
// to live. This adds one (marked, so it is rewritten rather than duplicated on every run).
function upsertHomePageNode(html, lang, prefix, iso) {
  const start = '<!--ay-page-node:start-->';
  const end = '<!--ay-page-node:end-->';
  const url = SITE + (prefix === '/' ? '/' : prefix + '/');
  const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/);
  const node = {
    '@context': 'https://schema.org', '@type': 'WebPage', '@id': url, url,
    name: titleMatch ? titleMatch[1].trim() : 'عيار', inLanguage: lang,
    dateModified: iso, isPartOf: { '@id': SITE + '/#website' },
  };
  const block = start + '<script type="application/ld+json">' + JSON.stringify(node).replace(/</g, '\\u003c') + '</script>' + end;
  const a = html.indexOf(start);
  if (a !== -1) {
    const b = html.indexOf(end, a);
    if (b !== -1) html = html.slice(0, a) + html.slice(b + end.length);
  }
  const at = html.indexOf('</head>');
  return at === -1 ? html : html.slice(0, at) + block + html.slice(at);
}

const dirty = [];
function writeIfChanged(file, text) {
  const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  if (old !== text) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); dirty.push(path.relative(root, file)); }
}

// 1) Country pages (Arabic, English, French)
for (const L of ['ar', 'en', 'fr']) for (const [slug, c] of Object.entries(COUNTRIES)) {
  const file = path.join(root, LOC[L].prefix.slice(1), 'gold-price', slug, 'index.html');
  if (!fs.existsSync(file)) continue;
  const f = figures(c.cur);
  if (!f) { console.log('skip (no rate)', slug); continue; }
  let html = fs.readFileSync(file, 'utf8');
  const block = ssrBlock(slug, c, f, true, L);
  const re = /<!--ay-ssr:karats-->[\s\S]*?<!--\/ay-ssr:karats-->|<div class="grid" id="karatGrid"><\/div>/;
  if (!re.test(html)) { console.log('no karat grid marker in', L, slug); continue; }
  html = html.replace(re, () => block);
  html = html.replace(/(id="ozLocal">)[^<]*/, (_, a) => a + fmtL(L, f.oz, c.dec));
  html = html.replace(/(id="ozCur">)[^<]*/, (_, a) => a + symL(L, c));
  html = html.replace(/(id="ozUsd">)[^<]*/, (_, a) => a + fmtL(L, xau, 2));
  html = html.replace(/(id="manufValue"[^>]*value=")[^"]*"/, (_, a) => a + numInput(manufEstimate(f.g24 * 21 / 24, c), 2) + '"');
  html = applyCompare(html, L);
  html = stampDates(html, now.toISOString());
  writeIfChanged(file, html);
}

// Static calculator fallbacks use the same defaults and country margins as the browser app.
function renderHomeCalculatorFallbacks(html, L, c, f) {
  const money = value => `${fmtL(L, value, c.dec)} ${symL(L, c)}`;
  const gram21 = f.g24 * 21 / 24;

  // Main calculator defaults: 10 g, 21K, 7% workmanship.
  const base = gram21 * 10;
  const workmanship = base * 0.07;
  const tax = workmanship * (c.tax || 0);
  const buyTotal = base + workmanship + tax;
  const sellTotal = base * (1 - (c.bidSpread || 0.02));
  const spread = buyTotal - sellTotal;
  const spreadPct = buyTotal > 0 ? spread / buyTotal * 100 : 0;
  html = replaceIdText(html, 'calcBase', money(base));
  html = replaceIdText(html, 'calcManufVal', '+' + money(workmanship));
  html = replaceIdText(html, 'calcTaxVal', '+' + money(tax));
  html = replaceIdText(html, 'calcBuyTotal', money(buyTotal));
  html = replaceIdText(html, 'calcSellTotal', money(sellTotal));
  html = replaceIdText(html, 'calcSpread', '−' + fmtL(L, spread, c.dec) + ' (' + fmtL(L, spreadPct, 1) + '%)');

  // Advanced calculator defaults: 10 g, 21K, the country's estimated workmanship percentage
  // of the raw karat price — the same basis the karat cards use for "buy from dealer".
  const advancedWorkmanship = manufEstimate(gram21, c) * 10;
  const advancedTax = advancedWorkmanship * (c.tax || 0);
  const advancedBuy = base + advancedWorkmanship + advancedTax;
  const advancedSell = sellTotal;
  const advancedLoss = advancedBuy - advancedSell;
  const advancedLossPct = advancedBuy > 0 ? advancedLoss / advancedBuy * 100 : 0;
  html = html.replace(/(id="manufValue"[^>]*value=")[^"]*"/, (_, a) => a + numInput(manufEstimate(gram21, c), 2) + '"');
  html = replaceIdText(html, 'manufBase', money(base));
  html = replaceIdText(html, 'manufManuf', '+' + money(advancedWorkmanship));
  html = replaceIdText(html, 'manufTax', '+' + money(advancedTax));
  html = replaceIdText(html, 'manufBuy', money(advancedBuy));
  html = replaceIdText(html, 'manufSell', money(advancedSell));
  html = replaceIdText(html, 'manufLoss', '−' + fmtL(L, advancedLoss, c.dec) + ' (' + fmtL(L, advancedLossPct, 1) + '%)');

  // The default zakat inputs are 85 g of 21K, below the 85 g pure-gold nisab.
  const pureWeight = 85 * 21 / 24;
  const belowNisab = { ar: 'لم يبلغ النصاب', en: 'Below nisab', fr: 'Sous le nisab' }[L];
  const zakatNote = {
    ar: `النصاب: 85 جرام خالص. وزنك ${fmtL(L, pureWeight, 2)} جرام.`,
    en: `Nisab: 85 g of pure gold. Your weight: ${fmtL(L, pureWeight, 2)} g.`,
    fr: `Nisab : 85 g d’or pur. Votre poids : ${fmtL(L, pureWeight, 2)} g.`,
  }[L];
  html = replaceIdText(html, 'zakatResult', belowNisab);
  html = replaceIdText(html, 'zakatNote', zakatNote);
  return html;
}

// 1a) Homepage (Arabic, English, French): the default market (Egypt) in the HTML, so crawlers and the first paint see numbers
for (const L of ['ar', 'en', 'fr']) {
  const homeFile = path.join(root, LOC[L].prefix.slice(1), 'index.html');
  const c = COUNTRIES.egypt, f = figures(c.cur);
  if (!f || !fs.existsSync(homeFile)) continue;
  let html = fs.readFileSync(homeFile, 'utf8');
  const re = /<!--ay-ssr:home-->[\s\S]*?<!--\/ay-ssr:home-->/;
  if (!re.test(html)) continue;
  const extra = { auto: false, link: `${LOC[L].prefix}/gold-price/egypt/`, linkText: () => LOC[L].home };
  const block = `<!--ay-ssr:home-->\n    ${noteHtml(L, 'egypt', c, f, extra)}\n    <div class="grid" id="karatGrid">${karatCards(f, c, L, 'egypt')}\n    </div><p class="karat-est-note">${EST_NOTE[L]}</p>\n    <!--/ay-ssr:home-->`;
  html = html.replace(re, () => block);
  html = html.replace(/(id="ozLocal">)[^<]*/, (_, a) => a + fmtL(L, f.oz, c.dec));
  html = html.replace(/(id="ozCur">)[^<]*/, (_, a) => a + symL(L, c));
  html = html.replace(/(id="ozUsd">)[^<]*/, (_, a) => a + fmtL(L, xau, 2));
  html = stampDates(html, now.toISOString());
  html = upsertHomePageNode(html, L, LOC[L].prefix, now.toISOString());
  html = renderHomeCalculatorFallbacks(html, L, c, f);
  html = applyCompare(html, L);
  writeIfChanged(homeFile, html);
}

// 1a-extra) Render the other homepage market figures into the HTML as well.
// This gives crawlers and no-JavaScript readers useful fallback figures;
// the browser app still refreshes them from the live Worker after startup.
function replaceIdText(html, id, value) {
  const re = new RegExp('(id="' + id + '"[^>]*>)[^<]*');
  return html.replace(re, (_, prefix) => prefix + value);
}

{
  const homeFile = path.join(root, 'index.html');
  const c = COUNTRIES.egypt;
  const rate = data.currencies?.[c.cur];
  if (fs.existsSync(homeFile) && rate > 0) {
    let html = fs.readFileSync(homeFile, 'utf8');
    const silverGram999 = xag / GRAM_PER_OZ * rate;
    const silverOzLocal = xag * rate;
    const silverPurities = [
      { key: '999', purity: 0.999, label: '999', desc: 'فضة نقية', badge: 'الأنقى' },
      { key: '925', purity: 0.925, label: '925', desc: 'فضة إسترليني', badge: 'الأشهر' },
      { key: '800', purity: 0.800, label: '800', desc: 'فضة قياسية', badge: '' },
    ];
    const silverCards = silverPurities.map(s => {
      const gram = silverGram999 * s.purity;
      const badge = s.badge ? '<span class="s-badge">' + s.badge + '</span>' : '';
      const className = 'card silver-card' + (s.key === '999' ? ' is-999' : '');
      return '<article class="' + className + '" data-sp="' + s.key + '">' + badge +
        '<div class="s-purity">' + s.label + '</div><div class="s-purity-label">' + s.desc + '</div>' +
        '<p class="s-price">' + fmt(gram, c.dec) + ' ج.م</p><p class="s-unit">للجرام</p>' +
        '<p class="s-kilo">الكيلو: ' + fmt(gram * 1000, c.dec) + ' ج.م</p></article>';
    }).join('');

    const gridStart = '<!--ay-ssr:silver-grid:start-->';
    const gridEnd = '<!--ay-ssr:silver-grid:end-->';
    const gridStartAt = html.indexOf(gridStart);
    const gridEndAt = html.indexOf(gridEnd, gridStartAt);
    if (gridStartAt !== -1 && gridEndAt !== -1) {
      html = html.slice(0, gridStartAt + gridStart.length) + silverCards + html.slice(gridEndAt);
    } else {
      const emptyGrid = '<div class="grid silver-grid" id="silverGrid"></div>';
      const filledGrid = '<div class="grid silver-grid" id="silverGrid">' + gridStart + silverCards + gridEnd + '</div>';
      html = html.replace(emptyGrid, filledGrid);
    }

    html = replaceIdText(html, 'silverGram', fmt(silverGram999 * 0.999, c.dec));
    html = replaceIdText(html, 'silverUnit', 'ج.م للجرام · نقاء 99.9%');
    html = replaceIdText(html, 'silverOz', fmt(silverOzLocal, c.dec) + ' ج.م');
    html = replaceIdText(html, 'silverKilo', fmt(silverGram999 * 0.999 * 1000, c.dec) + ' ج.م');

    // The homepage's server-rendered default market is Egypt; live JS switches to the visitor's market.
    html = replaceIdText(html, 'fxBig', fmt(rate, 2) + ' ج.م');
    html = replaceIdText(html, 'fx100', fmt(rate * 100, 2) + ' ج.م');
    html = replaceIdText(html, 'fxLocal', fmt(1 / rate, 4) + ' دولار');

    const calcBase = silverGram999 * 0.925 * 100;
    const calcManuf = calcBase * 0.15;
    html = replaceIdText(html, 'silverCalcBase', fmt(calcBase, c.dec) + ' ج.م');
    html = replaceIdText(html, 'silverCalcManufVal', '+' + fmt(calcManuf, c.dec) + ' ج.م');
    html = replaceIdText(html, 'silverCalcTotal', fmt(calcBase + calcManuf, c.dec) + ' ج.م');
    html = replaceIdText(html, 'silverCalcNote', 'سعر جرام 925: ' + fmt(silverGram999 * 0.925, c.dec) + ' ج.م');

    const xpt = Number(data?.metals?.XPT?.price);
    if (Number.isFinite(xpt) && xpt > 0) {
      const platinumGram950 = xpt / GRAM_PER_OZ * rate * 0.95;
      html = replaceIdText(html, 'platinumGram', fmt(platinumGram950, c.dec));
      html = replaceIdText(html, 'platinumUnit', 'ج.م للجرام · نقاء 950');
      html = replaceIdText(html, 'platinumOz', fmt(xpt * rate, c.dec) + ' ج.م');
      html = replaceIdText(html, 'platinumKilo', fmt(platinumGram950 * 1000, c.dec) + ' ج.م');
      html = replaceIdText(html, 'platinumUsd', fmt(xpt, 2) + ' USD');
    }
    writeIfChanged(homeFile, html);
  }
}

// 1b) Recorded gold series (Worker D1) and outside headlines. All best-effort: a failure never blocks the price update.
const WK = 'https://ayar-proxy.ezzoabdo17.workers.dev';
async function getJson(u) { try { const r = await fetch(u, { headers: { 'user-agent': 'ayargo-prerender' } }); return r.ok ? await r.json() : null; } catch { return null; } }
const [j7, j30, newsJson] = await Promise.all([getJson(WK + '/api/history?symbol=XAU&range=7d'), getJson(WK + '/api/history?symbol=XAU&range=30d'), getJson(WK + '/api/news')]);
const ptsOf = (j) => (Array.isArray(j?.points) ? j.points.filter(p => p && p.c > 1000 && p.t).sort((a, b) => a.t < b.t ? -1 : 1) : []);
const p7 = ptsOf(j7), p30 = ptsOf(j30);
const groupDay = (pts) => { const m = {}; for (const p of pts) (m[cairoDate(new Date(p.t))] ||= []).push(p); return m; };
const g7 = groupDay(p7), g30 = groupDay(p30);
const dayMinus = (d, n) => new Date(new Date(d + 'T12:00:00Z').getTime() - n * 864e5).toISOString().slice(0, 10);
const closeOf = (d) => { const a = g7[d] || g30[d]; return a && a.length ? a[a.length - 1].c : null; };
const series7Start = p7.length ? cairoDate(new Date(p7[0].t)) : null;

// 2) Per-market daily history + dated pages (all markets in COUNTRIES)
const OFFICIAL = new Set(['iraq', 'algeria', 'sudan', 'morocco']); // rate shown is the data source's reference rate, not a street rate
const histPath = (slug) => path.join(root, 'data', slug === 'egypt' ? 'egypt-history.json' : `${slug}-history.json`);
const rateOf = (h) => h.rate ?? h.usdEgp;
const built = {}; // slug -> { c, hist, days }
for (const [slug, c] of Object.entries(COUNTRIES)) {
  const f = figures(c.cur);
  if (!f) { console.log('no rate, skip daily', slug); continue; }
  const histFile = histPath(slug);
  const hist = fs.existsSync(histFile) ? JSON.parse(fs.readFileSync(histFile, 'utf8')) : {};
  const prev = hist[today];
  hist[today] = {
    open: prev?.open ?? +f.g24.toFixed(c.dec + 2), // 24k gram at first run of the day
    g24: +f.g24.toFixed(c.dec + 2), xau: +xau.toFixed(2), xag: +xag.toFixed(3), rate: +f.rate.toFixed(4),
    updated: cairoTime(now),
    first: prev ? prev.first : now.toISOString(), at: now.toISOString(),
    xauHi: prev?.xauHi, xauLo: prev?.xauLo, xauClose: prev?.xauClose, xauWk: prev?.xauWk, final: prev?.final,
  };
  for (const d of Object.keys(hist)) {
    const h = hist[d], pts = g7[d];
    if (pts && pts.length && (d === today || !h.final)) {
      const cs = pts.map(p => p.c);
      h.xauHi = +Math.max(...cs).toFixed(2); h.xauLo = +Math.min(...cs).toFixed(2); h.xauClose = +cs[cs.length - 1].toFixed(2);
      if (d < today && series7Start && series7Start < d) h.final = true; // series covers the whole day
    }
    if (h.xauWk == null) { const rd = dayMinus(d, 7), rc = closeOf(rd); if (rc) h.xauWk = { d: rd, c: +rc.toFixed(2) }; }
    for (const k of Object.keys(h)) if (h[k] === undefined) delete h[k];
  }
  writeIfChanged(histFile, JSON.stringify(hist, null, 1) + '\n');
  built[slug] = { c, hist, days: Object.keys(hist).sort() };
}

const css = `*{box-sizing:border-box}body{margin:0;background:#0a0b0f;color:#eef0f5;font-family:Cairo,system-ui,Arial,sans-serif;line-height:1.9}a{color:#e9b949;text-decoration:none}a:hover{text-decoration:underline}header{padding:14px 18px;border-bottom:1px solid #23262f;display:flex;gap:14px;align-items:center;flex-wrap:wrap}header b{font-size:20px;color:#e9b949}main{max-width:820px;margin:0 auto;padding:20px 16px 48px}h1{font-size:26px;line-height:1.5;margin:8px 0 4px}.sub{color:#9aa1b2;font-size:14px;margin:0 0 18px}table{width:100%;border-collapse:collapse;margin:14px 0;background:#13151c;border-radius:12px;overflow:hidden}th,td{padding:12px 14px;text-align:right;border-bottom:1px solid #23262f}th{background:#1a1d27;font-weight:700;color:#e9b949}td.n{font-variant-numeric:tabular-nums;font-weight:700}.cta{display:inline-block;margin:10px 0;padding:12px 20px;background:#e9b949;color:#3a2a06;border-radius:10px;font-weight:700}.nav{display:flex;justify-content:space-between;gap:10px;margin:18px 0;font-size:14px}.note{color:#9aa1b2;font-size:13px}ul.days{columns:2;list-style:none;padding:0}ul.days li{padding:4px 0}ul.news{list-style:none;padding:0}ul.news li{padding:10px 0;border-bottom:1px solid #23262f}ul.news .m{color:#9aa1b2;font-size:13px}ul.news .news-note{margin:6px 0 0;font-size:12.5px;line-height:1.75;color:#b6bdcb}ul.news .news-note .nl{color:#e9b949;font-weight:800;font-size:10.5px;margin-inline-end:6px;white-space:nowrap}h2{font-size:20px;margin:26px 0 6px}.ay-static-banner{display:block;width:max-content;max-width:100%;margin:16px auto;color:#9aa1b2;font-size:12px;text-align:center}.ay-static-banner[hidden]{display:none}.ay-static-banner iframe{display:block;border:0;max-width:100%}.ay-footer{margin:32px 0 0;padding-top:18px;border-top:1px solid #23262f;color:#9aa1b2;font-size:13px;text-align:center}.ay-footer nav{display:flex;flex-wrap:wrap;gap:6px 14px;justify-content:center;margin:0 0 10px}.ay-footer a{color:#e9b949}.ay-footer p{margin:0;font-size:12px}.cmp th,.cmp td{padding:9px 6px;font-size:12.5px;white-space:nowrap}@media(max-width:560px){header{flex-wrap:nowrap;gap:12px;padding:12px}header a{font-size:13px;white-space:nowrap}header b{font-size:18px}ul.days{columns:1}h1{font-size:22px}}`;

// article:published_time / article:modified_time from the page's own structured data, so the
// dates a crawler reads in JSON-LD are also visible in the head.
function articleMeta(ld) {
  const nodes = Array.isArray(ld) ? ld : [ld];
  const out = [];
  for (const node of nodes) {
    if (!node || !['Article', 'NewsArticle', 'BlogPosting'].includes(node['@type'])) continue;
    if (node.datePublished && !out.some((m) => m.includes('published_time'))) out.push('<meta property="article:published_time" content="' + node.datePublished + '">');
    if (node.dateModified && !out.some((m) => m.includes('modified_time'))) out.push('<meta property="article:modified_time" content="' + node.dateModified + '">');
  }
  return out.join('');
}

// Same rule as stampDates below, for the objects shell() is handed directly.
function stampOne(ld, iso) {
  const nodes = Array.isArray(ld) ? ld : [ld];
  for (const node of nodes) {
    if (node && ['WebPage', 'CollectionPage', 'ItemPage'].includes(node['@type']) && !node.dateModified) node.dateModified = iso;
  }
  return ld;
}

function shell({ title, desc, canonical, body, ld, robots = 'index,follow', isoNow = new Date().toISOString() }) {
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="theme-color" content="#0a0b0f">
<title>${title}</title>
<meta name="description" content="${desc}">
<meta name="robots" content="${robots}">
<link rel="canonical" href="${canonical}">
${FEED_LINK}
${articleMeta(ld)}
<meta property="og:type" content="website"><meta property="og:site_name" content="عيار"><meta property="og:title" content="${title}"><meta property="og:description" content="${desc}"><meta property="og:url" content="${canonical}">
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Ccircle cx='16' cy='16' r='16' fill='%23e9b949'/%3E%3Ctext x='16' y='22' text-anchor='middle' font-size='16' font-weight='700' fill='%233a2a06'%3E%D8%B9%3C/text%3E%3C/svg%3E">
<link rel="preload" href="/assets/fonts/cairo-arabic.woff2" as="font" type="font/woff2" crossorigin><link rel="preload" href="/assets/fonts/cairo-latin.woff2" as="font" type="font/woff2" crossorigin><style id="ayar-cairo-face">@font-face{font-family:'Cairo';font-style:normal;font-weight:400 800;font-display:swap;src:url(/assets/fonts/cairo-arabic.woff2) format('woff2');unicode-range:U+0600-06FF,U+0750-077F,U+0870-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC,U+102E0-102FB,U+10E60-10E7E,U+10EC2-10EC7,U+10EC9-10EEE,U+10EF0-10EFF,U+1EE00-1EE03,U+1EE05-1EE1F,U+1EE21-1EE22,U+1EE24,U+1EE27,U+1EE29-1EE32,U+1EE34-1EE37,U+1EE39,U+1EE3B,U+1EE42,U+1EE47,U+1EE49,U+1EE4B,U+1EE4D-1EE4F,U+1EE51-1EE52,U+1EE54,U+1EE57,U+1EE59,U+1EE5B,U+1EE5D,U+1EE5F,U+1EE61-1EE62,U+1EE64,U+1EE67-1EE6A,U+1EE6C-1EE72,U+1EE74-1EE77,U+1EE79-1EE7C,U+1EE7E,U+1EE80-1EE89,U+1EE8B-1EE9B,U+1EEA1-1EEA3,U+1EEA5-1EEA9,U+1EEAB-1EEBB,U+1EEF0-1EEF1}@font-face{font-family:'Cairo';font-style:normal;font-weight:400 800;font-display:swap;src:url(/assets/fonts/cairo-latin-ext.woff2) format('woff2');unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF}@font-face{font-family:'Cairo';font-style:normal;font-weight:400 800;font-display:swap;src:url(/assets/fonts/cairo-latin.woff2) format('woff2');unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}</style>
<script type="application/ld+json">${JSON.stringify(stampOne(ld, isoNow))}</script>
${siteSchemaBlock()}
<style>${css}</style>
</head>
<body>
<header><b>عيار</b><a href="/">الرئيسية</a><a href="/gold-price/">الأسواق</a><a href="/gold-price/egypt/">مصر</a><a href="/news/">الأخبار</a></header>
<main>
${body}
<div class="ay-static-banner" hidden data-banner aria-label="إعلان"></div>
<footer class="ay-footer">
<nav aria-label="روابط معلومات الموقع"><a href="/about.html">من نحن</a><a href="/privacy.html">سياسة الخصوصية</a><a href="/terms.html">شروط الاستخدام</a><a href="/disclaimer.html">إخلاء المسؤولية</a><a href="/contact.html">اتصل بنا</a></nav>
<p>© ${new Date().getFullYear()} عيار — جميع الحقوق محفوظة</p>
</footer>
</main>
<script src="/assets/ayar-banner.js" defer></script>
<script src="/assets/ayar-karat-sync.js" defer></script>
</body>
</html>
`;
}

const chgWords = (a, b, dec = 2, unit = '') => {
  const diff = a - b;
  if (Math.abs(diff) < Math.pow(10, -dec) / 2) return 'دون تغيير';
  return `${diff > 0 ? 'ارتفع' : 'انخفض'} ${fmt(Math.abs(diff), dec)}${unit ? ' ' + unit : ''} <bdi dir="ltr">(${fmt(Math.abs(diff / b * 100), 2)}%)</bdi>`;
};
const KROWS = [['عيار 24', 24], ['عيار 22', 22], ['عيار 21 (الأكثر تداولاً)', 21], ['عيار 18', 18]];
function pricesTable(c, slug, h, p) {
  const d2 = c.dec;
  const rows = KROWS.map(([label, k]) => {
    const v = h.g24 * k / 24;
    return `<tr><td>${label}</td><td class="n">${fmt(v, d2)}</td>${p ? `<td>${chgWords(v, p.g24 * k / 24, d2)}</td>` : ''}</tr>`;
  });
  if (slug === 'egypt') {
    const gv = h.g24 * 21 / 24 * 8;
    rows.push(`<tr><td>جنيه الذهب (8 جم عيار 21)</td><td class="n">${fmt(gv, 2)}</td>${p ? `<td>${chgWords(gv, p.g24 * 21 / 24 * 8, 2)}</td>` : ''}</tr>`);
  }
  return `<table><thead><tr><th>العيار</th><th>سعر الجرام (${c.sym})</th>${p ? '<th>التغير عن آخر سعر مسجل أمس</th>' : ''}</tr></thead><tbody>
${rows.join('\n')}
</tbody></table>`;
}
const OFFICIAL_NOTE = 'الأسعار هنا محسوبة بسعر الصرف المرجعي لمصدر بيانات عيار، وليست بسعر السوق الموازية. قد يكون سعر الصرف في السوق الموازية أعلى، فيختلف سعر الذهب المحلي عن هذه الأرقام.';
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---------------------------------------------------------------------------
// Data-driven sections. Every sentence below is built from the recorded numbers
// (ounce, day high/low, exchange rate, karat price) for that market and that day,
// so each dated page and each country page carries its own figures and direction.
// ---------------------------------------------------------------------------
const pctOf = (a, b) => (b ? (a - b) / b * 100 : 0);
const sgn = (v, dec = 2, unit = '') => {
  if (Math.abs(v) < Math.pow(10, -dec) / 2) return unit === '%' ? 'دون تغيير' : `<bdi dir="ltr">0${unit}</bdi>`;
  return `<bdi dir="ltr">${v > 0 ? '+' : '\u2212'}${fmt(Math.abs(v), dec)}${unit}</bdi>`;
};
const rateDigits = (c) => (c.dec > 2 ? 4 : 2);
const k21of = (h) => h.g24 * 21 / 24;

function dailyExtras(c, slug, hist, days, i) {
  const d = days[i], h = hist[d], p = i > 0 ? hist[days[i - 1]] : null;
  const sy = c.sym, dec = c.dec, rd = rateDigits(c), rate = rateOf(h);
  const money = (v) => `${fmt(v, dec)} ${sy}`;
  const out = [];

  // 1) What moved the local price: the ounce, the exchange rate, or both.
  if (p && rateOf(p)) {
    const rp = rateOf(p);
    const g = pctOf(h.xau, p.xau), f = pctOf(rate, rp), l = pctOf(k21of(h), k21of(p));
    let why;
    if (Math.abs(g) < 0.05 && Math.abs(f) < 0.05) why = 'لم يتحرك سعر الأونصة ولا سعر الصرف بشكل يُذكر، فبقي سعر الجرام المحلي شبه ثابت.';
    else if (Math.abs(f) < 0.05) why = 'سعر الصرف لم يتحرك تقريبًا، فكل حركة السعر المحلي جاءت من الذهب العالمي.';
    else if (Math.abs(g) < 0.05) why = 'سعر الأونصة لم يتحرك تقريبًا، فكل حركة السعر المحلي جاءت من سعر الصرف.';
    else if ((g > 0) === (f > 0)) why = 'تحرك الاثنان في الاتجاه نفسه، فاجتمع أثرهما في السعر المحلي.';
    else why = 'تحرك سعر الصرف عكس الذهب، فامتص جزءًا من الحركة قبل أن تصل إلى السعر المحلي.';
    out.push(`<h2>من أين جاءت حركة السعر</h2>
<p>انتقل سعر الأونصة من ${fmt(p.xau, 2)} دولار في آخر سعر مسجل يوم ${arDate(days[i - 1])} إلى ${fmt(h.xau, 2)} دولار (${sgn(g, 2, '%')})، وانتقل سعر الدولار من ${fmt(rp, rd)} إلى ${fmt(rate, rd)} ${sy} (${sgn(f, 2, '%')}). وصل الأثر إلى جرام عيار 21: من ${money(k21of(p))} إلى ${money(k21of(h))} (${sgn(l, 2, '%')}). ${why}</p>
<table><thead><tr><th>المتغير</th><th>آخر سعر أمس</th><th>آخر سعر اليوم</th><th>التغير</th></tr></thead><tbody>
<tr><td>الأونصة بالدولار</td><td class="n">$${fmt(p.xau, 2)}</td><td class="n">$${fmt(h.xau, 2)}</td><td>${sgn(g, 2, '%')}</td></tr>
<tr><td>سعر الدولار (${c.cur})</td><td class="n">${fmt(rp, rd)}</td><td class="n">${fmt(rate, rd)}</td><td>${sgn(f, 2, '%')}</td></tr>
<tr><td>جرام عيار 21</td><td class="n">${money(k21of(p))}</td><td class="n">${money(k21of(h))}</td><td>${sgn(l, 2, '%')}</td></tr>
</tbody></table>
<p class="note">ارتفاع سعر الصرف يعني ضعف العملة المحلية مقابل الدولار. النسب بين آخر سعر مسجل في كل يوم، لا بين متوسطات اليوم.</p>`);
  }

  // 2) The last ten recorded days, newest first, ending at this page's day.
  const from = Math.max(0, i - 9);
  const rows = [];
  for (let j = i; j >= from; j--) {
    const dd = days[j], hh = hist[dd], pp = j > 0 ? hist[days[j - 1]] : null;
    const dl = pp ? sgn(pctOf(k21of(hh), k21of(pp)), 2, '%') : '—';
    const dx = pp ? sgn(pctOf(hh.xau, pp.xau), 2, '%') : '—';
    rows.push(`<tr><td style="white-space:nowrap">${dd}</td><td class="n">${money(k21of(hh))}</td><td>${dl}</td><td class="n">$${fmt(hh.xau, 2)}</td><td>${dx}</td></tr>`);
  }
  out.push(`<h2>آخر ${rows.length} ${rows.length === 1 ? 'يوم مسجل' : 'أيام مسجلة'}</h2>
<div style="overflow-x:auto"><table class="cmp"><thead><tr><th>اليوم</th><th>عيار 21 (${sy})</th><th>تغيّر عيار 21</th><th>الأونصة ($)</th><th>تغيّر الأونصة</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`);

  // 3) Where today's price sits inside the recorded range for this market.
  const win = days.slice(0, i + 1);
  const vals = win.map((x) => ({ d: x, v: k21of(hist[x]) }));
  const hi = vals.reduce((a, b) => (b.v > a.v ? b : a));
  const lo = vals.reduce((a, b) => (b.v < a.v ? b : a));
  const avg = vals.reduce((s, x) => s + x.v, 0) / vals.length;
  const today = k21of(h);
  const above = vals.filter((x) => x.v < today).length;
  const below = vals.filter((x) => x.v > today).length;
  if (win.length >= 3) out.push(`<h2>موقع سعر اليوم بين ${win.length} يومًا مسجلة</h2>
<p>من ${arDate(win[0])} إلى ${arDate(d)}، كان أعلى سعر مسجل لجرام عيار 21 ${money(hi.v)} يوم ${arDate(hi.d)}، وأدنى سعر ${money(lo.v)} يوم ${arDate(lo.d)}، والمتوسط ${money(avg)}. سعر اليوم ${money(today)} أعلى من أسعار ${above} من الأيام المسجلة وأقل من ${below} منها، وهو أقل من أعلى سعر بـ${fmt(Math.abs(pctOf(today, hi.v)), 2)}% وأعلى من أدنى سعر بـ${fmt(Math.abs(pctOf(today, lo.v)), 2)}%.</p>`);

  // 3b) The biggest single-day move inside the window, and how many days rose or fell.
  const moves = [];
  for (let j = 1; j < win.length; j++) moves.push({ d: win[j], v: k21of(hist[win[j]]) - k21of(hist[win[j - 1]]) });
  if (moves.length > 1 && win.length >= 3) {
    const big = moves.reduce((a, b) => (Math.abs(b.v) > Math.abs(a.v) ? b : a));
    const k = win.indexOf(big.d);
    const up = moves.filter((m) => m.v > 0).length, down = moves.filter((m) => m.v < 0).length, flat = moves.length - up - down;
    out.push(`<h2>أكبر حركة يومية في الفترة</h2>
<p>أكبر تغيّر في يوم واحد بين ${arDate(win[0])} و${arDate(d)} كان يوم ${arDate(big.d)}: ${big.v > 0 ? 'ارتفاع' : 'انخفاض'} ${money(Math.abs(big.v))} للجرام عيار 21 (${fmt(Math.abs(pctOf(k21of(hist[big.d]), k21of(hist[win[k - 1]]))), 2)}%). من ${moves.length} حركة يومية مسجلة، ${up} يومًا صاعدًا و${down} هابطًا${flat ? ` و${flat} دون تغيير` : ''}.</p>`);
  }

  // 3c) Karat spread for the very first days of a series, where the rolling tables are still short.
  if (win.length < 5) {
    const krows = [24, 22, 21, 18, 14, 12].map((k) => {
      const v = h.g24 * k / 24, d0 = v - h.g24;
      return `<tr><td>عيار ${k}</td><td class="n">${money(v)}</td><td class="n">${Math.abs(d0) < 0.5 * Math.pow(10, -dec) ? '—' : sgn(d0, dec)}</td><td>${Math.abs(d0) < 0.5 * Math.pow(10, -dec) ? '—' : sgn(pctOf(v, h.g24), 2, '%')}</td></tr>`;
    }).join('');
    out.push(`<h2>الفرق بين العيارات في هذا اليوم</h2>
<div style="overflow-x:auto"><table class="cmp"><thead><tr><th>العيار</th><th>سعر الجرام (${sy})</th><th>الفرق عن عيار 24</th><th>نسبة الفرق</th></tr></thead><tbody>${krows}</tbody></table></div>
<p>الفرق بين العيارات فرق نقاء فقط، وليس فرقًا في قيمة الذهب نفسه: الجرام عيار 24 أنقى ما يُتعامل به، وكل عيار أقل يأخذ نسبة نقائه من الـ24. أي مبلغ إضافي في فاتورة الصاغة فوق هذه الأرقام هو مصنعية ودمغة وضرائب.</p>`);
  }

  // 3d) Show the arithmetic behind the day's number, step by step.
  if (win.length < 5) {
    const usdGram = h.xau / GRAM_PER_OZ;
    out.push(`<h2>كيف حُسب هذا الرقم</h2>
<p>الخطوات التي بُني عليها سعر اليوم، بنفس أرقامه: سعر أونصة الذهب $${fmt(h.xau, 2)} مقسومًا على 31.1034768 جرامًا في الأونصة = $${fmt(usdGram, 2)} لجرام عيار 24 بالدولار. ضربناه في سعر الدولار ${fmt(rate, rd)} ${sy} = ${money(h.g24)} لجرام عيار 24. ثم ${money(k21of(h))} لعيار 21 بعد ضربه في 21/24، لأن عيار 21 يحمل 87.5% من الذهب الخالص. لا يدخل في أي خطوة من هذه الخطوات مصنعية أو دمغة أو ضريبة، ولهذا قد يزيد ما تدفعه عند الصاغة على هذه الأرقام.</p>`);
  }

  // 4) Change over longer spans, for both the local gram and the ounce.
  const spans = [['٣ أيام', 3], ['٧ أيام', 7], ['منذ البداية', null]];
  const hrows = [];
  for (const [label, n] of spans) {
    const ref = n == null ? days[0] : days[i - n];
    if (!ref || ref === d) continue;
    const rh = hist[ref];
    hrows.push(`<tr><td style="white-space:nowrap">${label}<span class="note" style="display:block;font-size:11px">${ref}</span></td><td class="n">${money(k21of(rh))}</td><td>${sgn(pctOf(today, k21of(rh)), 2, '%')}</td></tr>`);
  }
  if (hrows.length) out.push(`<h2>التغير على مدى أطول</h2>
<div style="overflow-x:auto"><table class="cmp"><thead><tr><th>المقارنة مع</th><th>عيار 21 يومها (${sy})</th><th>تغيّر عيار 21</th></tr></thead><tbody>${hrows.join('')}</tbody></table></div>`);

  // 5) The same day in the other markets the site tracks, for a like-for-like comparison.
  const others = Object.entries(built)
    .filter(([s2, b]) => s2 !== slug && b.hist[d])
    .map(([s2, b]) => ({ slug: s2, c: b.c, h: b.hist[d] }))
    .map((x) => ({ ...x, v: k21of(x.h), usd: x.h.g24 / rateOf(x.h) }))
    .sort((a, b) => b.usd - a.usd);
  if (others.length) {
    const rows = others.map((x) => `<tr><td><a href="/gold-price/${x.slug}/${d}/">${x.c.name}</a></td><td class="n">${fmt(x.v, x.c.dec)} ${x.c.sym}</td><td class="n">${fmt(rateOf(x.h), rateDigits(x.c))}</td><td class="n">$${fmt(x.usd, 2)}</td></tr>`).join('');
    out.push(`<h2>نفس اليوم في الأسواق العربية الأخرى</h2>
<div style="overflow-x:auto"><table class="cmp"><thead><tr><th>السوق</th><th>عيار 21 محليًا</th><th>عملته للدولار</th><th>عيار 21 بالدولار</th></tr></thead><tbody>${rows}</tbody></table></div>
<p class="note">السعر بالدولار لكل سوق محسوب من نفس سعر الأونصة مقسومًا على 31.1034768، ولذلك يتقارب بين الأسواق؛ الفرق في السعر المحلي مصدره سعر الصرف في كل بلد. الرابط في كل صف يفتح سجل ذلك اليوم في السوق المذكور.</p>`);
  }

  return out.join('\n');
}

// Language-aware version of the recorded-history block. Arabic output is unchanged from the
// previous Arabic-only function; English and French carry the same figures and the same
// structure, written as prose rather than translated word for word.
const INS = {
  ar: {
    aria: (n) => `سعر الذهب في ${n} يومًا بيوم`,
    title: (n, k) => `سعر الذهب في ${n} خلال ${k} يومًا مسجلة`,
    from: (a, b) => `من ${a} إلى ${b}`,
    thDay: 'اليوم', th21: (sy) => `عيار 21 (${sy})`, thChg: 'تغيّر يومي', thOz: 'الأونصة ($)',
    vs: 'الذهب مقابل العملة',
    karat: (sy) => `الفرق بين العيارات بال${sy}`,
    thKarat: 'العيار', thGram: 'سعر الجرام', thDiff: 'الفرق عن عيار 24', thPct: 'نسبة الفرق',
    usd: 'الجرام بالدولار',
    unchanged: 'دون تغيير',
    above: 'أعلى', below: 'أقل',
    links: (slug, n) => `<a href="/gold-price/${slug}/archive/">أرشيف ${n} يومًا بيوم</a> · <a href="/gold-price/${slug}/">السعر الحي في ${n}</a> · <a href="/news/">أخبار الذهب والعملات</a>`,
  },
  en: {
    aria: (n) => `Gold price in ${n}, day by day`,
    title: (n, k) => `Gold price in ${n} over ${k} recorded days`,
    from: (a, b) => `from ${a} to ${b}`,
    thDay: 'Day', th21: (sy) => `21K (${sy})`, thChg: 'Daily change', thOz: 'Ounce ($)',
    vs: 'Gold against the currency',
    karat: (sy) => `Karat difference in ${sy}`,
    thKarat: 'Karat', thGram: 'Gram price', thDiff: 'Difference from 24K', thPct: 'Difference',
    usd: 'The gram in dollars',
    unchanged: 'unchanged',
    above: 'above', below: 'below',
    links: (slug, n, L) => `<a href="/${L}/gold-price/">Gold prices in every market we track</a> · <a href="/${L}/gold-price/${slug}/#calculators">Calculators for ${n}</a>`,
  },
  fr: {
    aria: (n) => `Prix de l’or en ${n}, jour après jour`,
    title: (n, k) => `Prix de l’or en ${n} sur ${k} jours enregistrés`,
    from: (a, b) => `du ${a} au ${b}`,
    thDay: 'Jour', th21: (sy) => `21 carats (${sy})`, thChg: 'Variation quotidienne', thOz: 'Once ($)',
    vs: 'L’or face à la monnaie',
    karat: (sy) => `Écart entre carats en ${sy}`,
    thKarat: 'Carat', thGram: 'Prix du gramme', thDiff: 'Écart avec 24 carats', thPct: 'Écart',
    usd: 'Le gramme en dollars',
    unchanged: 'inchangé',
    above: 'au-dessus', below: 'en dessous',
    links: (slug, n, L) => `<a href="/${L}/gold-price/">Les prix de l’or dans tous nos marchés</a> · <a href="/${L}/gold-price/${slug}/#calculators">Calculateurs pour ${n}</a>`,
  },
};

function countryInsights(c, slug, hist, days, L = 'ar') {
  const T = INS[L];
  const sy = symL(L, c), dec = c.dec, rd = rateDigits(c);
  const money = (v) => `${fmtL(L, v, dec)} ${sy}`;
  const sgn = (v, d = 2, unit = '') => {
    if (Math.abs(v) < Math.pow(10, -d) / 2) return unit === '%' ? T.unchanged : `<bdi dir="ltr">0${unit}</bdi>`;
    return `<bdi dir="ltr">${v > 0 ? '+' : '\u2212'}${fmtL(L, Math.abs(v), d)}${unit}</bdi>`;
  };
  const name = nameL(L, slug, c);
  const last = days[days.length - 1], first = days[0];
  const h = hist[last], f0 = hist[first];
  const rate = rateOf(h), rate0 = rateOf(f0);
  const vals = days.map((d) => k21of(hist[d]));
  const hi = days.map((d) => ({ d, v: k21of(hist[d]) })).reduce((a, b) => (b.v > a.v ? b : a));
  const lo = days.map((d) => ({ d, v: k21of(hist[d]) })).reduce((a, b) => (b.v < a.v ? b : a));
  const avg = vals.reduce((s, v) => s + v, 0) / vals.length;
  const chgL = pctOf(k21of(h), k21of(f0)), chgX = pctOf(h.xau, f0.xau), chgR = pctOf(rate, rate0);
  const rates = days.map((d) => rateOf(hist[d])).filter((r) => r > 0);
  const rMin = Math.min(...rates), rMax = Math.max(...rates), rRange = pctOf(rMax, rMin);
  const usdGram = h.g24 / rate;

  const rows = days.slice().reverse().map((d) => {
    const hh = hist[d];
    const prevDay = days[days.indexOf(d) - 1];
    const dl = prevDay ? sgn(pctOf(k21of(hh), k21of(hist[prevDay])), 2, '%') : '—';
    return `<tr><td style="white-space:nowrap">${d}</td><td class="n">${money(k21of(hh))}</td><td>${dl}</td><td class="n">$${fmtL(L, hh.xau, 2)}</td></tr>`;
  }).join('');

  const karatRows = [24, 22, 21, 18].map((k) => {
    const v = h.g24 * k / 24;
    const d = v - h.g24;
    return `<tr data-k="${k}"><td>${k}</td><td class="n">${money(v)}</td><td class="n">${Math.abs(d) < 0.5 * Math.pow(10, -dec) ? '—' : sgn(d, dec)}</td><td>${Math.abs(d) < 0.5 * Math.pow(10, -dec) ? '—' : sgn(pctOf(v, h.g24), 2, '%')}</td></tr>`;
  }).join('');

  const currencyLine = {
    ar: rRange < 0.05
      ? `سعر الصرف ثابت عند ${fmtL(L, rate, rd)} ${c.cur} للدولار طوال الفترة المسجلة، فالسعر المحلي يتحرك مع الأونصة العالمية بنفس النسبة: تغيّر الاثنان ${sgn(chgL, 2, '%')} تقريبًا. لا يظهر فرق بين السعر بالدولار والسعر بالعملة المحلية إلا إذا تغيّر سعر الصرف.`
      : rRange < 1
      ? `سعر الصرف المسجل تراوح بين ${fmtL(L, rMin, rd)} و${fmtL(L, rMax, rd)} ${c.cur} للدولار، أي بنطاق ${fmtL(L, rRange, 2)}% فقط: العملة شبه ثابتة مقابل الدولار في هذه الفترة، ولذلك يتبع سعر الجرام المحلي الأونصة العالمية تقريبًا. تحركت الأونصة ${sgn(chgX, 2, '%')} وتحرك السعر المحلي ${sgn(chgL, 2, '%')}، والفارق بينهما ${fmtL(L, Math.abs(chgL - chgX), 2)} نقطة مئوية.`
      : `سعر الصرف المسجل تراوح بين ${fmtL(L, rMin, rd)} و${fmtL(L, rMax, rd)} ${c.cur} للدولار، أي بنطاق ${fmtL(L, rRange, 2)}%: العملة المحلية تحركت خلال الفترة، فجزء من حركة سعر الذهب المحلي مصدره سعر الصرف لا الأونصة. تحركت الأونصة ${sgn(chgX, 2, '%')}، والسعر المحلي ${sgn(chgL, 2, '%')}، وسعر الصرف ${sgn(chgR, 2, '%')}.`,
    en: rRange < 0.05
      ? `The recorded exchange rate held at ${fmtL(L, rate, rd)} ${c.cur} to the dollar throughout the period, so the local price moves with the world ounce at the same rate: both changed by about ${sgn(chgL, 2, '%')}. A gap between the dollar price and the local price only appears when the exchange rate moves.`
      : rRange < 1
      ? `The recorded exchange rate ranged between ${fmtL(L, rMin, rd)} and ${fmtL(L, rMax, rd)} ${c.cur} to the dollar, a spread of only ${fmtL(L, rRange, 2)}%: the currency was almost fixed against the dollar in this period, so the local gram price follows the world ounce closely. The ounce moved ${sgn(chgX, 2, '%')} and the local price ${sgn(chgL, 2, '%')}, a gap of ${fmtL(L, Math.abs(chgL - chgX), 2)} percentage points.`
      : `The recorded exchange rate ranged between ${fmtL(L, rMin, rd)} and ${fmtL(L, rMax, rd)} ${c.cur} to the dollar, a spread of ${fmtL(L, rRange, 2)}%: the local currency moved during this period, so part of the local gold move comes from the exchange rate rather than the ounce. The ounce moved ${sgn(chgX, 2, '%')}, the local price ${sgn(chgL, 2, '%')}, and the exchange rate ${sgn(chgR, 2, '%')}.`,
    fr: rRange < 0.05
      ? `Le taux de change enregistré est resté à ${fmtL(L, rate, rd)} ${c.cur} pour un dollar pendant toute la période : le prix local suit donc l’once mondiale au même rythme, les deux ayant varié d’environ ${sgn(chgL, 2, '%')}. Un écart entre le prix en dollars et le prix local n’apparaît que lorsque le taux de change bouge.`
      : rRange < 1
      ? `Le taux de change enregistré a varié entre ${fmtL(L, rMin, rd)} et ${fmtL(L, rMax, rd)} ${c.cur} pour un dollar, soit une amplitude de ${fmtL(L, rRange, 2)} % seulement : la monnaie est restée presque fixe face au dollar durant cette période, et le prix local du gramme suit donc de près l’once mondiale. L’once a varié de ${sgn(chgX, 2, '%')} et le prix local de ${sgn(chgL, 2, '%')}, un écart de ${fmtL(L, Math.abs(chgL - chgX), 2)} points.`
      : `Le taux de change enregistré a varié entre ${fmtL(L, rMin, rd)} et ${fmtL(L, rMax, rd)} ${c.cur} pour un dollar, soit une amplitude de ${fmtL(L, rRange, 2)} % : la monnaie locale a bougé pendant la période, et une partie de la variation du prix local vient donc du change et non de l’once. L’once a varié de ${sgn(chgX, 2, '%')}, le prix local de ${sgn(chgL, 2, '%')} et le taux de change de ${sgn(chgR, 2, '%')}.`,
  }[L];

  const period = {
    ar: `من ${dateL(L, first)} إلى ${dateL(L, last)}، انتقل جرام عيار 21 في ${name} من ${money(k21of(f0))} إلى ${money(k21of(h))} (${sgn(chgL, 2, '%')})، وانتقلت الأونصة من $${fmtL(L, f0.xau, 2)} إلى $${fmtL(L, h.xau, 2)} (${sgn(chgX, 2, '%')}). أعلى سعر مسجل لعيار 21 في الفترة ${money(hi.v)} يوم ${dateL(L, hi.d)}، وأدنى سعر ${money(lo.v)} يوم ${dateL(L, lo.d)}، والمتوسط ${money(avg)}. سعر آخر يوم مسجل ${money(k21of(h))} ${pctOf(k21of(h), avg) >= 0 ? T.above : T.below} من المتوسط بـ ${fmtL(L, Math.abs(pctOf(k21of(h), avg)), 2)}%.`,
    en: `From ${dateL(L, first)} to ${dateL(L, last)}, the 21K gram in ${name} moved from ${money(k21of(f0))} to ${money(k21of(h))} (${sgn(chgL, 2, '%')}), and the ounce moved from $${fmtL(L, f0.xau, 2)} to $${fmtL(L, h.xau, 2)} (${sgn(chgX, 2, '%')}). The highest recorded 21K price in the period was ${money(hi.v)} on ${dateL(L, hi.d)}, the lowest ${money(lo.v)} on ${dateL(L, lo.d)}, and the average ${money(avg)}. The last recorded day sits ${pctOf(k21of(h), avg) >= 0 ? T.above : T.below} that average by ${fmtL(L, Math.abs(pctOf(k21of(h), avg)), 2)}%.`,
    fr: `Du ${dateL(L, first)} au ${dateL(L, last)}, le gramme 21 carats en ${name} est passé de ${money(k21of(f0))} à ${money(k21of(h))} (${sgn(chgL, 2, '%')}), et l’once de $${fmtL(L, f0.xau, 2)} à $${fmtL(L, h.xau, 2)} (${sgn(chgX, 2, '%')}). Le prix 21 carats le plus haut de la période est ${money(hi.v)} le ${dateL(L, hi.d)}, le plus bas ${money(lo.v)} le ${dateL(L, lo.d)}, et la moyenne ${money(avg)}. Le dernier jour enregistré se situe ${pctOf(k21of(h), avg) >= 0 ? T.above : T.below} de cette moyenne de ${fmtL(L, Math.abs(pctOf(k21of(h), avg)), 2)} %.`,
  }[L];

  const karatPara = {
    ar: `الفرق بين العيارات فرق نقاء فقط: عيار 21 أرخص من عيار 24 بـ <bdi class="ay-kdiff" data-diff="24-21">${money(h.g24 - h.g24 * 21 / 24)}</bdi> للجرام، وعيار 18 أرخص من عيار 21 بـ <bdi class="ay-kdiff" data-diff="21-18">${money(h.g24 * 21 / 24 - h.g24 * 18 / 24)}</bdi>. أي فرق إضافي في فاتورة الصاغة هو مصنعية ودمغة وضرائب، وليست قيمة ذهب.`,
    en: `The difference between karats is a purity difference only: a 21K gram is <bdi class="ay-kdiff" data-diff="24-21">${money(h.g24 - h.g24 * 21 / 24)}</bdi> cheaper than 24K, and an 18K gram is <bdi class="ay-kdiff" data-diff="21-18">${money(h.g24 * 21 / 24 - h.g24 * 18 / 24)}</bdi> cheaper than 21K. Any further difference on a jeweller’s invoice is workmanship, hallmarking and tax, not gold value.`,
    fr: `L’écart entre les carats n’est qu’une différence de pureté : le gramme 21 carats coûte <bdi class="ay-kdiff" data-diff="24-21">${money(h.g24 - h.g24 * 21 / 24)}</bdi> de moins que le 24 carats, et le 18 carats <bdi class="ay-kdiff" data-diff="21-18">${money(h.g24 * 21 / 24 - h.g24 * 18 / 24)}</bdi> de moins que le 21 carats. Tout écart supplémentaire sur une facture de bijoutier correspond à la façon, au poinçon et aux taxes, pas à la valeur de l’or.`,
  }[L];

  const usdPara = {
    ar: `جرام عيار 24 يساوي ${fmtL(L, usdGram, 2)} دولار، وهو سعر الأونصة ($${fmtL(L, h.xau, 2)}) مقسومًا على 31.1034768 جرامًا. لأن كل الأسعار هنا مبنية على السعر العالمي نفسه، لا يظهر فرق بين سوق عربي وآخر إلا من سعر الصرف؛ فرق السعر الحقيقي عند الصاغة هو المصنعية والضريبة، وهي خارج هذه الأرقام.`,
    en: `A 24K gram is worth ${fmtL(L, usdGram, 2)} dollars: the ounce price ($${fmtL(L, h.xau, 2)}) divided by 31.1034768 grams. Because every price here is built from the same world price, no gap appears between one Arab market and another except through the exchange rate; the difference you actually pay at a jeweller is workmanship and tax, which sit outside these figures.`,
    fr: `Un gramme 24 carats vaut ${fmtL(L, usdGram, 2)} dollars : le prix de l’once ($${fmtL(L, h.xau, 2)}) divisé par 31,1034768 grammes. Tous les prix ici partant du même cours mondial, aucun écart n’apparaît entre un marché arabe et un autre sauf par le taux de change ; ce que vous payez réellement chez un bijoutier, ce sont la façon et les taxes, qui restent hors de ces chiffres.`,
  }[L];

  return `<!--ay-insights:start-->
<section class="section" id="ay-country-history" aria-label="${T.aria(name)}">
  <div class="section-head"><h2>${T.title(name, days.length)}</h2><span class="hint">${T.from(dateL(L, first), dateL(L, last))}</span></div>
  <p>${period}</p>
  <div class="compare-table-wrap"><table class="compare-table"><thead><tr><th>${T.thDay}</th><th>${T.th21(sy)}</th><th>${T.thChg}</th><th>${T.thOz}</th></tr></thead><tbody>${rows}</tbody></table></div>
  <h2>${T.vs}</h2>
  <p>${currencyLine}</p>
  <h2>${T.karat(sy)}</h2>
  <div class="compare-table-wrap"><table class="compare-table"><thead><tr><th>${T.thKarat}</th><th>${T.thGram}</th><th>${T.thDiff}</th><th>${T.thPct}</th></tr></thead><tbody>${karatRows}</tbody></table></div>
  <p>${karatPara}</p>
  <h2>${T.usd}</h2>
  <p>${usdPara}</p>
  <p>${T.links(slug, name, L === 'ar' ? '' : L)}</p>
</section>
<!--ay-insights:end-->`;
}


// A 200-300 word original section per price page: what moved the price today, the month in
// one paragraph, and the gap between the raw metal and the shop estimate. Every sentence
// carries a figure computed from the recorded series, so the text changes with the data
// instead of repeating one template.
const PEGGED = new Set(['saudi-arabia', 'uae', 'qatar', 'bahrain', 'oman', 'kuwait', 'jordan']);
function priceStory(c, slug, hist, days, L = 'ar') {
  if (!days || days.length < 3) return '';
  const sy = symL(L, c), dec = c.dec, rd = rateDigits(c);
  const name = nameL(L, slug, c);
  const m = (v, d = dec) => `${fmtL(L, v, d)} ${sy}`;
  const pc = (v) => `<bdi dir="ltr">${v > 0 ? '+' : v < 0 ? '\u2212' : ''}${fmtL(L, Math.abs(v), 2)}%</bdi>`;
  const k21 = (h) => h.g24 * 21 / 24;
  const last = days[days.length - 1], prev = days[days.length - 2];
  const h = hist[last], p = hist[prev];
  const d21 = pctOf(k21(h), k21(p)), dxau = pctOf(h.xau, p.xau), dfx = pctOf(rateOf(h), rateOf(p));
  const peg = PEGGED.has(slug);
  const win = days.slice(-30);
  const w0 = hist[win[0]], w1 = hist[win[win.length - 1]];
  const wChg = pctOf(k21(w1), k21(w0));
  const vals = win.map((d) => ({ d, v: k21(hist[d]) }));
  const hi = vals.reduce((a, b) => (b.v > a.v ? b : a)), lo = vals.reduce((a, b) => (b.v < a.v ? b : a));
  const driver = (Math.abs(dxau) >= Math.abs(dfx)) ? 'oz' : 'fx';
  const flat = Math.abs(dxau) < 0.1 && Math.abs(dfx) < 0.1;
  const CUR = { ar: { EGP: 'الجنيه المصري', SAR: 'الريال السعودي', AED: 'الدرهم الإماراتي', KWD: 'الدينار الكويتي', QAR: 'الريال القطري', BHD: 'الدينار البحريني', OMR: 'الريال العُماني', JOD: 'الدينار الأردني', IQD: 'الدينار العراقي', MAD: 'الدرهم المغربي', DZD: 'الدينار الجزائري', SDG: 'الجنيه السوداني' }, en: {}, fr: {} }[L]?.[c.cur] || c.cur;
  const retail = c.retail || 0;
  const shop = k21(h) * (1 + (retail || ((c.manuf || 0) * (1 + (c.tax || 0)))));
  const spread = shop - k21(h);
  const dateToday = dateL(L, last), datePrev = dateL(L, prev);

  const T = {
    ar: {
      h1: `ما حرّك سعر الذهب في ${name} اليوم`,
      p1: flat
        ? `سعر جرام عيار 21 في ${name} اليوم ${m(k21(h))}، ولم يتحرك تقريبًا عن ${datePrev} (${m(k21(p))}): سعر الأونصة تحرّك ${pc(dxau)} وسعر صرف ${CUR} تحرّك ${pc(dfx)}، وكلاهما داخل نطاق التذبذب اليومي العادي. في الأيام الهادية لا يعكس الرقم حدثًا بعينه، بل استقرار المعدن والعملة معًا.`
        : (!flat && Math.abs(dxau) >= 0.1 && Math.abs(dfx) >= 0.1 && Math.sign(dxau) === Math.sign(dfx))
          ? `سعر جرام عيار 21 في ${name} اليوم ${m(k21(h))} مقابل ${m(k21(p))} يوم ${datePrev}، أي ${pc(d21)}. هنا تحرّك الاثنان في الاتجاه نفسه: الأونصة ${pc(dxau)} وسعر صرف ${CUR} ${pc(dfx)}، فتراكم الأثران في الجرام بدل أن يلغي أحدهما الآخر. ${peg ? `والعملة مربوطة بالدولار، فهذا التحرك يبقى داخل نطاق الربط ولا يعني انحرافًا في سعر الصرف الرسمي.` : `ولذلك يتحرك الجرام بقدر ما يجمعه الاثنان، وهو ما لا يظهر لمن ينظر إلى سعر الأونصة وحده.`}`
          : (!flat && Math.abs(dxau) >= 0.1 && Math.abs(dfx) >= 0.1)
            ? `سعر جرام عيار 21 في ${name} اليوم ${m(k21(h))} مقابل ${m(k21(p))} يوم ${datePrev}، أي ${pc(d21)}. تحرّك الاثنان في اتجاهين متعاكسين: الأونصة ${pc(dxau)} وسعر صرف ${CUR} ${pc(dfx)}، فذهب جزء من الحركة إلى إلغاء جزء آخر، ووصل إلى الجرام صافي الفرق بينهما لا مجموعهما. ${peg ? `والعملة مربوطة بالدولار، فالحركة هنا تبقى محدودة داخل نطاق الربط.` : `وهذا الفرق العملي بين قراءة الأونصة وقراءة السعر المحلي: الأول قد يقول صعودًا والثاني يقول هبوطًا في اليوم نفسه.`}`
        : driver === 'oz'
          ? `سعر جرام عيار 21 في ${name} اليوم ${m(k21(h))} مقابل ${m(k21(p))} يوم ${datePrev}، أي ${pc(d21)}. المحرك الأكبر كان سعر الأونصة العالمي: تحرّك ${pc(dxau)}، بينما سعر صرف ${CUR} تحرّك ${pc(dfx)} فقط. ${peg ? `والعملة مربوطة بالدولار، فسعر الصرف يكاد لا يتغيّر، ويصل تغيّر الأونصة إلى الجرام المحلي شبه كاملًا.` : `ولأن العملة تتحرك أيضًا، فما يصل إلى الجرام هو حصيلة الاثنين لا الأونصة وحدها.`}`
          : `سعر جرام عيار 21 في ${name} اليوم ${m(k21(h))} مقابل ${m(k21(p))} يوم ${datePrev}، أي ${pc(d21)}. المحرك الأكبر كان سعر الصرف: ${CUR} تحرّك ${pc(dfx)} بينما الأونصة ${Math.abs(dxau) < 0.01 ? 'لم تتحرك' : `تحرّكت ${pc(dxau)}`}. ${peg ? `وهذا تحرّك داخل نطاق الربط المعتاد، لا انحرافًا عن سعر الصرف الرسمي.` : `أي أن سعر الذهب محليًا تحرّك بسبب العملة أكثر من تحرّك المعدن نفسه، وهذا ما يفسّر انحراف السعر المحلي عن السعر العالمي في بعض الأيام.`}`,
      h2: `الشهر في رقمين`,
      p2: `خلال آخر ${win.length} يومًا في السجل، انتقل جرام عيار 21 من ${m(k21(w0))} يوم ${dateL(L, win[0])} إلى ${m(k21(w1))} (${pc(wChg)}). أعلى قراءة في الفترة ${m(hi.v)} يوم ${dateL(L, hi.d)}، وأدنى قراءة ${m(lo.v)} يوم ${dateL(L, lo.d)}، والفارق بينهما ${m(hi.v - lo.v)} للجرام. ومتوسط الفترة ${m(vals.reduce((a, b) => a + b.v, 0) / vals.length)}، والرقم اليوم ${k21(h) >= vals.reduce((a, b) => a + b.v, 0) / vals.length ? 'أعلى' : 'أدنى'} منه بنسبة ${fmtL(L, Math.abs(pctOf(k21(h), vals.reduce((a, b) => a + b.v, 0) / vals.length)), 1)}%. وهذا يعني أن الرقم اليوم ${Math.abs(wChg) > 3 ? 'تحرّك تحركًا ملموسًا' : 'بقي قريبًا'} عن بداية الفترة، فمن يقرأ حركة يوم واحد كاتجاه يحتاج هذه المقارنة أولًا.`,
      h3: `الخام وتقدير الصاغة`,
      p3: retail
        ? `الرقم الكبير في بطاقة العيار هو تقدير سعر الصاغة، لا قيمة المعدن الخام: ${m(shop)} مقابل ${m(k21(h))} للخام، والفارق ${m(spread)} للجرام يمثل المصنعية وضريبة القيمة المضافة وهامش التاجر مجتمعة. أما «سعر الخام» في السطر الثاني فهو قيمة المعدن وحده، وهو الرقم الذي يقارن به عيار بعيار آخر ويُبنى عليه سعر إعادة البيع. الخلط بين الرقمين هو أكثر ما يجعل قارئًا يظن أن محلًا «يغلّي» عليه، والفارق في الحقيقة بنود معلومة على الفاتورة.`
        : `الرقم في بطاقة العيار هو قيمة المعدن الخام، وليس سعرًا نهائيًا في محل: ${m(k21(h))} للجرام. ما يضيفه الصاغة فوقه يختلف بحسب البلد والقطعة: مصنعية الصياغة${c.manuf ? ` (تقديريًا ${fmtL(L, c.manuf * 100, 1)}% هنا)` : ''}${c.tax ? ` وضريبة ${fmtL(L, c.tax * 100, 1)}% على المصنعية` : ''} وهامش التاجر. ولذلك يظهر الفرق بين رقم الصفحة وسعر المحل، وليس لأنه فرق في الذهب.${c.manuf ? ` ولو أضفنا المصنعية والضريبة إلى الرقم الحالي لوصل الجرام إلى نحو ${m(k21(h) * (1 + (c.manuf || 0) * (1 + (c.tax || 0))))} قبل هامش التاجر، وهو رقم تقديري يتغيّر بتغيّر القطعة لا سعرًا معلنًا من محل.` : ` والفرق يتغيّر من قطعة لأخرى ومن محل لآخر، ولهذا لا يصح مقارنة سعر الصفحة بسعر معروض في واجهة محل دون معرفة ما يشمله الأخير.`}${peg ? ` والعملة مربوطة بالدولار، فالفارق الوحيد الذي يتحرك يوميًا في هذا الرقم هو سعر الأونصة.` : ''}`,
    },
    en: {
      h1: `What moved the gold price in ${name} today`,
      p1: flat
        ? `A 21K gram in ${name} is ${m(k21(h))} today, essentially unchanged from ${datePrev} (${m(k21(p))}): the ounce ${Math.abs(dxau) < 0.01 ? 'did not move' : `moved ${pc(dxau)}`} and the ${c.cur} rate ${Math.abs(dfx) < 0.01 ? 'did not move' : `moved ${pc(dfx)}`}, both inside the normal daily range. On a quiet day the figure reflects a steady metal and a steady currency rather than one event.`
        : (!flat && Math.abs(dxau) >= 0.1 && Math.abs(dfx) >= 0.1 && Math.sign(dxau) === Math.sign(dfx))
          ? `A 21K gram in ${name} is ${m(k21(h))} today against ${m(k21(p))} on ${datePrev}, ${pc(d21)}. Both moved the same way: the ounce ${pc(dxau)} and the ${c.cur} ${pc(dfx)}, so the two moves added up in the local gram instead of cancelling out. ${peg ? `With the currency pegged to the dollar, that movement stays inside the peg band and does not signal a change in the official rate.` : `That is why the gram can move by what the two add up to, which the ounce price alone does not show.`}`
          : (!flat && Math.abs(dxau) >= 0.1 && Math.abs(dfx) >= 0.1)
            ? `A 21K gram in ${name} is ${m(k21(h))} today against ${m(k21(p))} on ${datePrev}, ${pc(d21)}. The two moved in opposite directions: the ounce ${pc(dxau)} and the ${c.cur} ${pc(dfx)}, so part of the move cancelled the other out and the gram carries the net difference, not the sum. ${peg ? `With the currency pegged to the dollar, the movement stays inside the usual band.` : `That is the practical gap between reading the ounce and reading the local price: one can point up and the other down on the same day.`}`
        : driver === 'oz'
          ? `A 21K gram in ${name} is ${m(k21(h))} today against ${m(k21(p))} on ${datePrev}, ${pc(d21)}. The larger driver was the world ounce price, up or down ${pc(dxau)}, while the ${c.cur} rate moved ${pc(dfx)}. ${peg ? `The currency is pegged to the dollar, so the rate barely moves and the ounce change reaches the local gram almost in full.` : `Because the currency moves too, the gram carries the result of both, not the ounce alone.`}`
          : `A 21K gram in ${name} is ${m(k21(h))} today against ${m(k21(p))} on ${datePrev}, ${pc(d21)}. The larger driver was the exchange rate: the ${c.cur} moved ${pc(dfx)} while the ounce moved ${pc(dxau)}. ${peg ? `That is movement inside the usual peg band, not a departure from the official rate.` : `The local price therefore moved because of the currency more than the metal, which is why a local price can drift away from the world price on a given day.`}`,
      h2: `The month in two numbers`,
      p2: `Across the last ${win.length} recorded days the 21K gram went from ${m(k21(w0))} on ${dateL(L, win[0])} to ${m(k21(w1))} (${pc(wChg)}). The high was ${m(hi.v)} on ${dateL(L, hi.d)} and the low ${m(lo.v)} on ${dateL(L, lo.d)}, a range of ${m(hi.v - lo.v)} per gram. The average over the period is ${m(vals.reduce((a, b) => a + b.v, 0) / vals.length)}, which puts today ${k21(h) >= vals.reduce((a, b) => a + b.v, 0) / vals.length ? 'above' : 'below'} it by ${fmtL(L, Math.abs(pctOf(k21(h), vals.reduce((a, b) => a + b.v, 0) / vals.length)), 1)}%. Today's figure sits ${Math.abs(wChg) > 3 ? 'well away from' : 'close to'} the start of the month, which is worth knowing before reading one day's move as a trend.`,
      h3: `Raw metal and the shop estimate`,
      p3: retail
        ? `The headline on the karat card is the shop estimate, not the raw metal: ${m(shop)} against ${m(k21(h))} raw, and the ${m(spread)} per gram between them is workmanship, VAT and the dealer's margin together. The "raw metal price" line under it is the metal alone, the figure you compare across karats and the base a buyback is built on. Mixing the two is the usual reason a buyer thinks a shop is overcharging, when the gap is a set of named lines on the invoice.`
        : `The figure on the karat card is the raw metal value, not a final price in a shop: ${m(k21(h))} per gram. What a jeweller adds on top depends on the country and the piece: workmanship${c.manuf ? ` (roughly ${fmtL(L, c.manuf * 100, 1)}% here)` : ''}${c.tax ? ` and ${fmtL(L, c.tax * 100, 1)}% tax on the workmanship` : ''}, plus the dealer's margin. That is the gap between the page and the shop counter, and it is not a difference in the gold.${c.manuf ? ` Adding workmanship and tax to today's figure puts the gram near ${m(k21(h) * (1 + (c.manuf || 0) * (1 + (c.tax || 0))))} before the dealer's margin: an estimate that moves with the piece, not a shop's quoted price.` : ` The gap varies by piece and by shop, so comparing this page with a window price only works when you know what the window price includes.`}${peg ? ` With the currency pegged to the dollar, the ounce is the only part of this figure that moves day to day.` : ''}`,
    },
    fr: {
      h1: `Ce qui a fait bouger le prix de l’or en ${name} aujourd’hui`,
      p1: flat
        ? `Le gramme 21 carats vaut ${m(k21(h))} en ${name} aujourd’hui, pratiquement inchangé depuis le ${datePrev} (${m(k21(p))}) : l’once ${Math.abs(dxau) < 0.01 ? 'n’a pas bougé' : `a bougé de ${pc(dxau)}`} et le taux ${c.cur} ${Math.abs(dfx) < 0.01 ? 'non plus' : `de ${pc(dfx)}`}, tous deux dans la plage quotidienne habituelle. Un jour calme reflète un métal et une monnaie stables plutôt qu’un événement précis.`
        : (!flat && Math.abs(dxau) >= 0.1 && Math.abs(dfx) >= 0.1 && Math.sign(dxau) === Math.sign(dfx))
          ? `Le gramme 21 carats vaut ${m(k21(h))} en ${name} aujourd’hui contre ${m(k21(p))} le ${datePrev}, soit ${pc(d21)}. Les deux ont bougé dans le même sens : l’once ${pc(dxau)} et le ${c.cur} ${pc(dfx)}, si bien que les deux mouvements se sont additionnés dans le gramme local au lieu de s’annuler. ${peg ? `La monnaie étant arrimée au dollar, ce mouvement reste dans la bande d’arrimage et ne traduit pas un changement du taux officiel.` : `C’est pourquoi le gramme peut bouger de la somme des deux, ce que le cours de l’once ne montre pas.`}`
          : (!flat && Math.abs(dxau) >= 0.1 && Math.abs(dfx) >= 0.1)
            ? `Le gramme 21 carats vaut ${m(k21(h))} en ${name} aujourd’hui contre ${m(k21(p))} le ${datePrev}, soit ${pc(d21)}. Les deux ont bougé en sens opposé : l’once ${pc(dxau)} et le ${c.cur} ${pc(dfx)}, une partie du mouvement a donc annulé l’autre et le gramme porte la différence nette, pas la somme. ${peg ? `La monnaie étant arrimée au dollar, le mouvement reste dans la bande habituelle.` : `C’est l’écart pratique entre la lecture de l’once et celle du prix local : l’une peut monter et l’autre baisser le même jour.`}`
        : driver === 'oz'
          ? `Le gramme 21 carats vaut ${m(k21(h))} en ${name} aujourd’hui contre ${m(k21(p))} le ${datePrev}, soit ${pc(d21)}. Le moteur principal était le cours de l’once, ${pc(dxau)}, tandis que le taux ${c.cur} n’a bougé que de ${pc(dfx)}. ${peg ? `La monnaie est arrimée au dollar : le taux ne bouge presque pas et la variation de l’once passe presque entièrement dans le gramme local.` : `Comme la monnaie bouge aussi, le gramme porte le résultat des deux, et non de l’once seule.`}`
          : `Le gramme 21 carats vaut ${m(k21(h))} en ${name} aujourd’hui contre ${m(k21(p))} le ${datePrev}, soit ${pc(d21)}. Le moteur principal était le taux de change : le ${c.cur} a bougé de ${pc(dfx)} alors que l’once bougeait de ${pc(dxau)}. ${peg ? `Il s’agit d’un mouvement dans la bande d’arrimage habituelle, pas d’un écart au taux officiel.` : `Le prix local a donc bougé à cause de la monnaie plus que du métal, ce qui explique qu’un prix local puisse s’écarter du prix mondial certains jours.`}`,
      h2: `Le mois en deux chiffres`,
      p2: `Sur les ${win.length} derniers jours du relevé, le gramme 21 carats est passé de ${m(k21(w0))} le ${dateL(L, win[0])} à ${m(k21(w1))} (${pc(wChg)}). Le plus haut a été ${m(hi.v)} le ${dateL(L, hi.d)} et le plus bas ${m(lo.v)} le ${dateL(L, lo.d)}, soit un écart de ${m(hi.v - lo.v)} par gramme. La moyenne de la période est de ${m(vals.reduce((a, b) => a + b.v, 0) / vals.length)}, ce qui place le chiffre du jour ${k21(h) >= vals.reduce((a, b) => a + b.v, 0) / vals.length ? 'au-dessus' : 'en dessous'} de ${fmtL(L, Math.abs(pctOf(k21(h), vals.reduce((a, b) => a + b.v, 0) / vals.length)), 1)} %. Le chiffre du jour est ${Math.abs(wChg) > 3 ? 'loin de' : 'proche de'} celui du début du mois : à savoir avant de lire une séance comme une tendance.`,
      h3: `Métal brut et estimation boutique`,
      p3: retail
        ? `Le grand chiffre de la carte est l’estimation boutique, pas la valeur du métal brut : ${m(shop)} contre ${m(k21(h))} brut, et les ${m(spread)} par gramme entre les deux représentent la façon, la TVA et la marge du négociant réunies. La ligne « prix du métal brut » en dessous est le métal seul, la base de comparaison entre carats et celle du rachat. Confondre les deux est la raison habituelle pour laquelle un acheteur croit que la boutique exagère, alors que l’écart est un ensemble de lignes nommées sur la facture.`
        : `Le chiffre de la carte est la valeur du métal brut, pas un prix final en boutique : ${m(k21(h))} le gramme. Ce que le bijoutier ajoute dépend du pays et de la pièce : la façon${c.manuf ? ` (environ ${fmtL(L, c.manuf * 100, 1)} % ici)` : ''}${c.tax ? ` et ${fmtL(L, c.tax * 100, 1)} % de taxe sur la façon` : ''}, plus la marge du négociant. C’est l’écart entre la page et le comptoir, et ce n’est pas une différence d’or.${c.manuf ? ` En ajoutant la façon et la taxe au chiffre du jour, le gramme approche ${m(k21(h) * (1 + (c.manuf || 0) * (1 + (c.tax || 0))))} avant la marge du négociant : une estimation qui varie avec la pièce, pas un prix affiché.` : ` L’écart varie selon la pièce et la boutique : comparer cette page à un prix de vitrine n’a de sens qu’en sachant ce que ce prix inclut.`}${peg ? ` La monnaie étant arrimée au dollar, l’once est la seule part de ce chiffre qui bouge au jour le jour.` : ''}`,
    },
  }[L];

  // Three reading orders, fixed per country, so the twelve pages do not share one layout.
  const blocks = [{ h: T.h1, p: T.p1 }, { h: T.h2, p: T.p2 }, { h: T.h3, p: T.p3 }];
  const ORDERS = {
    'egypt': [0, 1, 2], 'saudi-arabia': [1, 0, 2], 'uae': [0, 2, 1], 'kuwait': [1, 2, 0],
    'qatar': [2, 0, 1], 'bahrain': [1, 0, 2], 'oman': [0, 2, 1], 'jordan': [2, 1, 0],
    'iraq': [0, 1, 2], 'morocco': [1, 2, 0], 'algeria': [2, 0, 1], 'sudan': [0, 1, 2],
  };
  const order = ORDERS[slug] || [0, 1, 2];
  const body = order.map((i) => `<h2>${blocks[i].h}</h2>\n<p>${blocks[i].p}</p>`).join('\n');
  return `<!--ay-story:start--><section class="seo-country-intro" id="ay-price-story" aria-label="${T.h1}">
${body}
</section><!--ay-story:end-->`;
}

for (const [slug, { c, hist, days }] of Object.entries(built)) {
  const k21 = (h) => h.g24 * 21 / 24;
  const off = OFFICIAL.has(slug);
  const base = `${SITE}/gold-price/${slug}`;
  // Owner decision, Dec 17 2026: the per-day snapshots (gold-price/<market>/YYYY-MM-DD/)
  // are merged into one archive page per market. Nothing is written per day any more;
  // the old dated URLs 301 to /gold-price/<market>/archive/ through vercel.json.
  // 2a) Country page: the same recorded numbers as a readable section, kept between markers
  // The same recorded figures go on the Arabic, English and French page of each market.
  for (const L of ['ar', 'en', 'fr']) {
    const hubFile = path.join(root, LOC[L].prefix.slice(1), 'gold-price', slug, 'index.html');
    if (!fs.existsSync(hubFile)) continue;
    let hub = fs.readFileSync(hubFile, 'utf8');
    const block = countryInsights(c, slug, hist, days, L);
    const marked = /<!--ay-insights:start-->[\s\S]*?<!--ay-insights:end-->/;
    const story = priceStory(c, slug, hist, days, L);
    // Self-healing placement: drop every previous insights/story block, then write one of
    // each right before the country introduction. Nothing can nest or duplicate.
    hub = hub.replace(/<!--ay-story:start-->[\s\S]*?<!--ay-story:end-->/g, '');
    hub = hub.replace(/<!--ay-insights:start-->[\s\S]*?<!--ay-insights:end-->/g, '');
    {
      const anchor = '<section class="seo-country-intro"';
      const at = hub.indexOf(anchor);
      if (at === -1) console.log('no insights anchor in', L, slug);
      else hub = hub.slice(0, at) + block + story + '\n' + hub.slice(at);
    }
    // the home page carries the Egypt story too, so home and the Egypt page agree
    if (slug === 'egypt' && story) {
      const homeFile = path.join(root, LOC[L].prefix.slice(1), 'index.html');
      if (fs.existsSync(homeFile)) {
        let home = fs.readFileSync(homeFile, 'utf8').replace(/<!--ay-story:start-->[\s\S]*?<!--ay-story:end-->/g, '');
        if (home.includes('<!--/ay-ssr:home-->')) writeIfChanged(homeFile, home.replace('<!--/ay-ssr:home-->', '<!--/ay-ssr:home-->' + story));
      }
    }
    writeIfChanged(hubFile, hub);
  }
  const CURNAME = { EGP: 'الجنيه المصري', SAR: 'الريال السعودي', AED: 'الدرهم الإماراتي', KWD: 'الدينار الكويتي', QAR: 'الريال القطري', BHD: 'الدينار البحريني', OMR: 'الريال العُماني', JOD: 'الدينار الأردني', IQD: 'الدينار العراقي', MAD: 'الدرهم المغربي', DZD: 'الدينار الجزائري', SDG: 'الجنيه السوداني' };
  const av = days.map((d) => k21(hist[d]));
  const aHi = days.map((d) => ({ d, v: k21(hist[d]) })).reduce((a, b) => (b.v > a.v ? b : a));
  const aLo = days.map((d) => ({ d, v: k21(hist[d]) })).reduce((a, b) => (b.v < a.v ? b : a));
  const aAvg = av.reduce((x, y) => x + y, 0) / av.length;
  const moves = [];
  for (let j = 1; j < days.length; j++) moves.push({ d: days[j], v: k21(hist[days[j]]) - k21(hist[days[j - 1]]) });
  const bigMove = moves.length ? moves.reduce((a, b) => (Math.abs(b.v) > Math.abs(a.v) ? b : a)) : null;
  const upDays = moves.filter((m) => m.v > 0).length, downDays = moves.filter((m) => m.v < 0).length;
  const aFirst = hist[days[0]], aLast = hist[days[days.length - 1]];
  const aChg = pctOf(k21(aLast), k21(aFirst)), aXchg = pctOf(aLast.xau, aFirst.xau);
  const aRate = rateOf(aLast), aRate0 = rateOf(aFirst);
  const summary = `<h2>خلاصة الفترة</h2>
<p>يغطي الأرشيف ${days.length} يومًا مسجلة، من ${arDate(days[0])} إلى ${arDate(days[days.length - 1])}. انتقل جرام عيار 21 من ${fmt(k21(aFirst), c.dec)} إلى ${fmt(k21(aLast), c.dec)} ${c.sym} (${sgn(aChg, 2, '%')})، بينما انتقلت الأونصة من $${fmt(aFirst.xau, 2)} إلى $${fmt(aLast.xau, 2)} (${sgn(aXchg, 2, '%')})، وسعر الدولار من ${fmt(aRate0, rateDigits(c))} إلى ${fmt(aRate, rateDigits(c))} ${c.sym} (${sgn(pctOf(aRate, aRate0), 2, '%')}). أعلى سعر مسجل ${fmt(aHi.v, c.dec)} ${c.sym} يوم ${arDate(aHi.d)}، وأدنى سعر ${fmt(aLo.v, c.dec)} ${c.sym} يوم ${arDate(aLo.d)}، والمتوسط ${fmt(aAvg, c.dec)} ${c.sym}. من ${moves.length} حركة يومية، ${upDays} يومًا صاعدًا و${downDays} هابطًا${bigMove ? `، وأكبرها يوم ${arDate(bigMove.d)} بمقدار ${fmt(Math.abs(bigMove.v), c.dec)} ${c.sym} (${fmt(Math.abs(pctOf(k21(hist[bigMove.d]), k21(hist[days[days.indexOf(bigMove.d) - 1]]))), 2)}%)` : ''}.</p>
<p>${(() => {
    // What moved the local price on each day: the ounce, or the dollar rate.
    let oz = 0, fx = 0, both = 0;
    for (let j = 1; j < days.length; j++) {
      const a = hist[days[j - 1]], b = hist[days[j]];
      const ozMove = Math.abs(pctOf(b.xau, a.xau)) || 0;
      const fxMove = Math.abs(pctOf(rateOf(b), rateOf(a))) || 0;
      if (ozMove > fxMove * 2) oz++; else if (fxMove > ozMove * 2) fx++; else both++;
    }
    const total = Math.max(1, oz + fx + both);
    const pct = (n) => Math.round((n / total) * 100);
    return `وفي هذه الفترة كان سعر الأونصة هو المحرك الأكبر لتغيّر سعر الجرام في ${oz} من ${total} حركة يومية (${pct(oz)}%)، وسعر صرف ${CURNAME[c.cur] || c.cur} مقابل الدولار في ${fx} حركة (${pct(fx)}%)، وتحرك الاثنان معًا بالوزن نفسه في ${both === 0 ? 'صفر حركة' : both === 1 ? 'حركة واحدة' : both === 2 ? 'حركتين' : both <= 10 ? `${both} حركات` : `${both} حركة`} (${pct(both)}%). ${fx === 0 ? `سعر الصرف لم يتحرك بما يكفي ليبقى أثره ظاهرًا خلال الفترة، فالمنحنى هنا منحنى الأونصة تقريبًا.` : `ولهذا لا يكفي أن تتابع سعر الأونصة وحدها لتعرف سعر الجرام في ${c.name}؛ حركة العملة المحلية تظهر في الرقم حتى لو وقف المعدن.`}`;
  })()}</p>`;
  // Streaks and the shape of the month: computed from the recorded series, so every
  // country's archive says something different about its own thirty days.
  const streakPara = (() => {
    const moves2 = [];
    for (let j = 1; j < days.length; j++) moves2.push({ d: days[j], v: k21(hist[days[j]]) - k21(hist[days[j - 1]]) });
    if (!moves2.length) return '';
    let up = 0, down = 0, upBest = 0, downBest = 0, upAt = null, downAt = null;
    for (const m of moves2) {
      if (m.v > 0) { up++; down = 0; if (up > upBest) { upBest = up; upAt = m.d; } }
      else if (m.v < 0) { down++; up = 0; if (down > downBest) { downBest = down; downAt = m.d; } }
      else { up = 0; down = 0; }
    }
    const ups = moves2.filter((m) => m.v > 0).length, downs = moves2.filter((m) => m.v < 0).length, flat = moves2.length - ups - downs;
    const pctUp = Math.round((ups / moves2.length) * 100);
    const spread = ((aHi.v - aLo.v) / aAvg) * 100;
    const band = moves2.filter((m) => Math.abs(m.v) <= aAvg * 0.01).length;
    return `<p>ومن شكل الحركة داخل الفترة: ${pctUp}% من الحركات اليومية كانت صعودًا${flat ? `، و${flat} منها بلا تغيير` : ''}. أطول سلسلة صاعدة ${upBest === 0 ? 'لم تتجاوز يومًا واحدًا' : `${upBest === 1 ? 'يوم واحد' : upBest === 2 ? 'يومين' : `${upBest} أيام متتالية`}`}${upAt ? ` وانتهت يوم ${arDate(upAt)}` : ''}، وأطول سلسلة هابطة ${downBest === 0 ? 'لم تتجاوز يومًا واحدًا' : `${downBest === 1 ? 'يوم واحد' : downBest === 2 ? 'يومين' : `${downBest} أيام متتالية`}`}${downAt ? ` وانتهت يوم ${arDate(downAt)}` : ''}. و${band} من الحركات كانت أصغر من 1% من المتوسط، أي تذبذبًا هادئًا لا اتجاهًا، والفرق بين أعلى وأدنى يوم في الفترة يعادل ${fmt(spread, 1)}% من متوسط السعر.</p>`;
  })();
  // A second reading of the same series: the size of an ordinary day, the two extremes,
  // and where today sits inside the month's range. Different numbers on every page.
  const shapePara = (() => {
    const mv = [];
    for (let j = 1; j < days.length; j++) mv.push({ d: days[j], v: k21(hist[days[j]]) - k21(hist[days[j - 1]]), p: pctOf(k21(hist[days[j]]), k21(hist[days[j - 1]])) });
    if (mv.length < 3) return '';
    const avgAbs = mv.reduce((a, b) => a + Math.abs(b.v), 0) / mv.length;
    const avgPct = mv.reduce((a, b) => a + Math.abs(b.p), 0) / mv.length;
    const best = mv.reduce((a, b) => (b.v > a.v ? b : a)), worst = mv.reduce((a, b) => (b.v < a.v ? b : a));
    const above = av.filter((x) => x > aAvg).length;
    const posInRange = aHi.v > aLo.v ? ((k21(aLast) - aLo.v) / (aHi.v - aLo.v)) * 100 : 50;
    const regime = PEGGED.has(slug)
      ? `والعملة مربوطة بالدولار، فمعظم هذه الحركة جاءت من الأونصة وحدها، وهو ما يجعل قراءة الأرشيف في ${c.name} أقرب إلى قراءة سعر المعدن العالمي.`
      : OFFICIAL.has(slug)
        ? `وسعر الصرف هنا ليس رقمًا واحدًا: الصفحة تحسب على السعر المعلن في مصدرها، وقد يختلف سعر السوق الموازي، فقارن دائمًا أساس الحساب قبل أن تقرأ الفرق بين يومين.`
        : `والعملة تتحرك أمام الدولار، فجزء من هذه الحركة ليس ذهبًا في الأصل، بل تغيّر في سعر الصرف، وهو ما يفسر أيامًا يتحرك فيها الجرام المحلي عكس الأونصة.`;
    return `<p>وفي يوم عادي داخل هذه الفترة كان الجرام يتحرك نحو ${fmt(avgAbs, c.dec)} ${c.sym} (${fmt(avgPct, 2)}%)، وهو حجم الحركة الذي يستحق ألا يُقرأ كخبر. أكبر قفزة صعودية كانت ${fmt(best.v, c.dec)} ${c.sym} يوم ${arDate(best.d)}، وأكبر هبوط ${fmt(Math.abs(worst.v), c.dec)} ${c.sym} يوم ${arDate(worst.d)}. وقضى السعر ${above} يومًا فوق متوسط الفترة و${days.length - above} يومًا تحته أو عنده، وهو الآن عند ${fmt(posInRange, 0)}% من المدى بين أدنى وأعلى قراءة مسجلة. ${regime}</p>`;
  })();
  // What the archive is for, with this market's own charges in the sentence.
  const usePara = (() => {
    const charges = [
      c.tax ? `ضريبة ${fmt(c.tax * 100, 0)}% على المصنعية` : null,
      c.manuf ? `مصنعية تقديرية ${fmt(c.manuf * 100, 1)}% من قيمة المعدن` : null,
      c.retail ? `هامش تجزئة ${fmt(c.retail * 100, 1)}%` : null,
    ].filter(Boolean);
    const chargeLine = charges.length
      ? `وفي ${c.name} يضاف إلى سعر المعدن ${charges.join(' و')}، وهي بنود لا يظهر أثرها في هذا الأرشيف لأن الأرقام هنا للمعدن وحده.`
      : `والأرقام في ${c.name} هنا للمعدن وحده، وما يضيفه البائع من مصنعية ورسوم يبقى خارجها.`;
    return `<p>الفائدة العملية من هذا السجل أنك تستطيع مقارنة يوم بيوم بدل الاعتماد على رقم واحد متغير: سعر ${arDate(days[0])} مقابل سعر ${arDate(days[days.length - 1])}، وأي يوم في المنتصف بينهما. ${chargeLine} ومن يريد سعر الصاغة اليوم يجد تقديره في صفحة السعر الحية، ومن يريد سعر المعدن الخام يجده في هذا السجل وفي صفحة ${c.name} نفسها. ويغطي السجل ${days.length} يومًا من أصل ${Math.round((Date.parse(days[days.length - 1]) - Date.parse(days[0])) / 86400000) + 1} يومًا تقويميًا بين أول وآخر تاريخ، فاليوم غير المسجل ليس يومًا بلا سعر بالضرورة، بل قد يكون يومًا لم يُضف بعد.</p>`;
  })();
  // Cross-links between the twelve archives, written into the generator so a rebuild keeps them.
  const crossPara = (() => {
    const SIB = { egypt: ['saudi-arabia', 'uae'], 'saudi-arabia': ['uae', 'egypt'], uae: ['saudi-arabia', 'qatar'],
      kuwait: ['qatar', 'bahrain'], qatar: ['bahrain', 'kuwait'], bahrain: ['qatar', 'kuwait'],
      oman: ['uae', 'bahrain'], jordan: ['egypt', 'saudi-arabia'], iraq: ['kuwait', 'jordan'],
      morocco: ['algeria', 'egypt'], algeria: ['morocco', 'egypt'], sudan: ['egypt', 'algeria'] };
    const sibs = SIB[slug];
    if (!sibs) return '';
    const links = sibs.map((x) => `<a href="/gold-price/${x}/archive/">أرشيف ${COUNTRIES[x].name}</a>`).join(' و');
    return `<p id="ay-crosslinks">ولمن يقارن بين الأسواق، سجل ${c.name} يُقرأ مع ${links}، ومع <a href="/gold-price/${slug}/">${c.name} اليوم</a> حيث السعر الحي والتحديث الأخير.</p>`;
  })();
  const list = days.slice().reverse().map(d => `<li><span>${arDate(d)}</span> · عيار 21: ${fmt(k21(hist[d]), c.dec)} ${c.sym} · عيار 24: ${fmt(hist[d].g24, c.dec)} ${c.sym}</li>`).join('\n');
  const abody = `<h1>سعر الذهب في ${c.name} يومًا بيوم</h1>
<p class="sub">أرشيف يومي لسعر جرام الذهب بعملة ${c.name} (${c.cur})، يبدأ من ${arDate(days[0])}.</p>
${off ? `<p class="note" style="border-right:3px solid #e9b949;padding-right:10px"><b>تنبيه حول سعر الصرف:</b> ${OFFICIAL_NOTE}</p>` : ''}
${pricesTable(c, slug, hist[days[days.length - 1]], null)}
${ARCHIVE_INTROS[slug] ? `<p>${ARCHIVE_INTROS[slug]}</p>` : ''}
${summary}
${streakPara}
${shapePara}
${usePara}
${crossPara}
<ul class="days">${list}</ul>
<a class="cta" href="/gold-price/${slug}/">سعر الذهب اليوم في ${c.name} (مباشر)</a> <a href="/news/">أخبار الذهب والعملات</a>`;
  writeIfChanged(path.join(root, 'gold-price', slug, 'archive', 'index.html'), shell({
    title: `سعر الذهب في ${c.name} يومًا بيوم: أرشيف الأسعار | عيار`,
    desc: `أرشيف يومي لأسعار الذهب في ${c.name} بعملة ${c.cur}: عيار 24 و21 و18 لكل يوم، مع رابط لصفحة السعر الحي.`,
    canonical: base + '/archive/', body: abody, robots: 'index,follow',
    ld: { '@context': 'https://schema.org', '@type': 'CollectionPage', name: `سعر الذهب في ${c.name} يومًا بيوم`, url: base + '/archive/', inLanguage: 'ar' },
  }));
}

// 3) /news/ index: daily pages + outside headlines (headline and source link only)
if (built.egypt) {
  const eh = built.egypt.hist, edays = built.egypt.days;
  const newsFile = path.join(root, 'news', 'index.html');
  const items = (Array.isArray(newsJson) ? newsJson : newsJson?.items || newsJson?.news || []).filter(x => x && x.title && /^https?:\/\//.test(x.sourceUrl || ''));
  // The Ayar commentary written with each headline, keyed the same way the site keys it.
  let notesMap = {};
  try { notesMap = JSON.parse(fs.readFileSync(path.join(root, 'data', 'news-i18n.json'), 'utf8')).items || {}; } catch (_) {}
  const noteKey = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(16); };
  // Two outlets often carry the same story with the same price. Keep the first
  // and drop the rest, so the list never shows one event twice.
  const SUBJ = ['ذهب','فضة','دولار','يورو','دينار','ريال','درهم','جنيه','أوقية'];
  const newsSig = s => ({
    nums: new Set((String(s).match(/\d{4,5}/g) || []).filter(n => !(n >= '2020' && n <= '2030'))),
    subj: SUBJ.filter(k => String(s).includes(k)).join(','),
  });
  const seenSig = [];
  const uniqItems = items.filter(it => {
    const a = newsSig(it.title);
    const dup = seenSig.some(b => a.subj && a.subj === b.subj && [...a.nums].some(n => b.nums.has(n)));
    if (!dup) seenSig.push(a);
    return !dup;
  });
  const mark = /<!--ay-headlines-->[\s\S]*?<!--\/ay-headlines-->/;
  let headlines;
  if (items.length) {
    headlines = '<!--ay-headlines-->\n<ul class="news">' + uniqItems.slice(0, 20).map(x => {
      const note = (notesMap[noteKey(x.sourceUrl)] || {}).noteAr || '';
      return `<li><a href="${esc(x.sourceUrl)}" target="_blank" rel="noopener nofollow external">${esc(x.title)}</a><div class="m">${esc(x.source || '')}${x.publishedAt ? ' · ' + arDate(cairoDate(new Date(x.publishedAt))) : ''}</div>${note ? `<p class="news-note"><span class="nl">تعليق عيار</span>${esc(note)}</p>` : ''}</li>`;
    }).join('\n') + '</ul>\n<!--/ay-headlines-->';
  } else {
    const old = fs.existsSync(newsFile) ? fs.readFileSync(newsFile, 'utf8').match(mark) : null;
    headlines = old ? old[0] : '<!--ay-headlines--><p class="note">لا توجد عناوين حالية.</p><!--/ay-headlines-->';
  }
  const recent = edays.slice().reverse().slice(0, 30).map(d => `<li><span>سعر الذهب في مصر يوم ${arDate(d)}</span><div class="m">عيار 21: ${fmt(eh[d].g24 * 21 / 24, 2)} ج.م · عيار 24: ${fmt(eh[d].g24, 2)} ج.م</div></li>`).join('\n');
  const markets = Object.entries(built).filter(([s]) => s !== 'egypt').map(([s, b]) => { const d = b.days[b.days.length - 1], h = b.hist[d]; return `<li><a href="/gold-price/${s}/archive/">سعر الذهب في ${b.c.name} يوم ${arDate(d)}</a><div class="m">عيار 21: ${fmt(h.g24 * 21 / 24, b.c.dec)} ${b.c.sym}${OFFICIAL.has(s) ? ' · بسعر الصرف المرجعي' : ''}</div></li>`; }).join('\n');
  const nbody = `<h1>أخبار وأسعار الذهب والعملات</h1>
<p class="sub">صفحة يومية لسعر الذهب في كل سوق من بيانات عيار نفسها، وعناوين من مصادر خارجية مع رابط كل خبر.</p>
<h2>أسعار الذهب في مصر يومًا بيوم</h2>
<ul class="news">${recent}</ul>
<p><a href="/gold-price/egypt/archive/">كل الأيام في الأرشيف</a></p>
<h2>أسعار الذهب في الأسواق العربية الأخرى</h2>
<ul class="news">${markets}</ul>
<h2>عناوين من مصادر خارجية</h2>
${headlines}
<h2>كيف نختار العناوين</h2>
<p>نأخذ العناوين من مصادر صحفية عامة، ونعرض منها ما يتصل بالذهب أو الفضة أو العملات مباشرة. الشرط أن يكون الخبر منشورًا خلال آخر 48 ساعة، وأن يكون رابطه يعمل وقت النشر، وأن يكون عنوانه بالعربية في الصفحة العربية. نعرض العنوان واسم المصدر ورابط الخبر فقط، بلا نص منقول من المقال، والحقوق لأصحاب المصادر. وإذا سقط رابط أو خرج الخبر من صفحة المصدر، يُرفع من القائمة في التحديث التالي.</p>
<h2>ماذا يعني «تعليق عيار»</h2>
<p>تحت بعض العناوين سطر واحد قصير نشرح فيه ما يعنيه الخبر لسعر الذهب في جيب القارئ: من زاوية المصنعية، أو العرض والطلب المحلي، أو سعر الصرف، أو فارق البيع والشراء. التعليق ليس توصية بشراء أو بيع، ولا يتوقع سعرًا، ولا يعيد أرقام الخبر نفسه؛ وظيفته أن يربط العنوان بسؤال القارئ: ماذا يعني هذا لي؟</p>
<h2>لماذا يبدو بعض العناوين قديمًا</h2>
<p>التاريخ المكتوب تحت العنوان هو تاريخ نشر الخبر عند المصدر، لا تاريخ الحدث ولا وقت قراءتك للصفحة. المصادر تنشر على مدار اليوم، وقد يظهر عنوان نُشر صباحًا تحت عنوان نُشر بعده بدقائق، لأن الترتيب بحسب وقت النشر لا بحسب الأهمية. وإذا وجدت عنوانًا لا يفتح أو لا يخص الذهب والعملات، أرسله من صفحة اتصل بنا وسيُراجع.</p>
<p class="note">نعرض العنوان واسم المصدر ورابط الخبر الأصلي فقط. الحقوق لأصحاب المصادر.</p>`;
  writeIfChanged(newsFile, shell({
    title: 'أخبار وأسعار الذهب والعملات اليوم | عيار',
    desc: 'سعر الذهب يومًا بيوم في مصر وبقية الأسواق العربية من بيانات عيار، مع أحدث عناوين الذهب والعملات من مصادر خارجية وروابطها.',
    canonical: `${SITE}/news/`, robots: 'noindex,follow', body: nbody,
    ld: { '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'أخبار وأسعار الذهب والعملات', url: `${SITE}/news/`, inLanguage: 'ar', isPartOf: { '@type': 'WebSite', name: 'عيار', url: SITE } },
  }));
}


// ---- site-wide, idempotent page injections -------------------------------------------
// Ad slots, the retail-premium field in the client price table, and the extra local
// section on the four main country pages are applied by the build to every page, so the
// pages stay generated output instead of 150 hand edits the next render must preserve.
const AD_CLIENT = 'ca-pub-9728671533248107';
const adBlock = (key) => `<!--ay-ad:${key}:start--><aside class="ay-ad" data-slot="${key}" aria-hidden="true" hidden><ins class="adsbygoogle" style="display:block" data-ad-client="${AD_CLIENT}" data-ad-format="auto" data-full-width-responsive="true"></ins></aside><!--ay-ad:${key}:end-->`;
const AD_LOADER = '<script src="/assets/ayar-ads.js" defer></script>';
const stripAds = (h) => h.replace(/<!--ay-ad:(top|mid|bottom):start-->[\s\S]*?<!--ay-ad:\1:end-->/g, '');

function injectAds(html, rel) {
  let h = stripAds(html);
  if (rel === '404.html' || rel === 'admin.html' || /<meta[^>]+name=["']robots["'][^>]+noindex/i.test(h)) {
    return h.replace(AD_LOADER, '');
  }
  if (/(^|\/)guides\/[^/]+\/index\.html$/.test(rel)) {
    let n = 0, at = 0, m;
    const re = /<\/h2>/gi;
    while ((m = re.exec(h))) { if (++n === 3) { at = m.index + m[0].length; break; } }
    if (at) h = h.slice(0, at) + adBlock('mid') + h.slice(at);
  }
  const karats = '<!--/ay-ssr:karats-->';
  const k = h.indexOf(karats);
  if (k !== -1) { const e = k + karats.length; h = h.slice(0, e) + adBlock('top') + h.slice(e); }
  else if (h.includes('id="karatGrid"')) {
    // the home page renders its own grid without the server-rendered marker
    const sec = h.indexOf('</section>', h.indexOf('id="karatGrid"'));
    if (sec !== -1) { const e = sec + '</section>'.length; h = h.slice(0, e) + adBlock('top') + h.slice(e); }
  }
  else if (rel.startsWith('calculator/')) {
    const h1 = h.indexOf('</h1>');
    if (h1 !== -1) { const e = h1 + 5; h = h.slice(0, e) + adBlock('top') + h.slice(e); }
  }
  const f = h.indexOf('<footer');
  if (f !== -1) h = h.slice(0, f) + adBlock('bottom') + h.slice(f);
  if (!h.includes('/assets/ayar-ads.js')) h = h.replace('</body>', AD_LOADER + '</body>');
  return h;
}

// Egypt's retail estimate follows the observed market gap (~2.2%) instead of a 14% VAT
// assumption, so the "buy from dealer" figure lands where shops actually quote.
function injectRetail(html) {
  const h = html.replace(/(code:'EG',[^\n]*?bidSpread:0\.03)(, taxOn:'manuf' \})/, '$1, retail:0.022$2');
  return h.replace('gram*(1+(c.manuf||0)*(1+(c.tax||0)))', 'gram*(1+(c.retail ?? (c.manuf||0)*(1+(c.tax||0))))');
}


// Pulled headlines belong on /news/ only. Every page we ask Google to index drops the
// news section entirely, so no borrowed title appears next to our own price content.
const HOME_DRIVERS = {
  ar: `<section class="section" id="marketDrivers" aria-label="ما يحرك سعر الذهب">
  <div class="section-head"><h2>ما الذي يحرّك سعر الذهب اليوم؟</h2><span class="hint">ثلاثة بنود تحدد رقم الجرام</span></div>
  <p style="max-width:70ch;line-height:2;color:#c9d1e3;margin:0 0 10px">سعر الجرام عندك يتحدد بثلاثة أشياء: سعر الأونصة العالمي بالدولار، وسعر صرف عملتك مقابل الدولار، والمصنعية التي يضيفها الصائغ. الأول يتحرك على مدار اليوم، والثاني قد يكون مثبتًا في بلدك أو يتحرك ببطء، والثالث يختلف من محل لآخر ولا تعرفه إلا من الفاتورة.</p>
  <p style="max-width:70ch;line-height:2;color:#c9d1e3;margin:0 0 10px">لذلك قد ترى هنا رقمًا لا يطابق ما سمعه جارك من الصائغ. الفرق في أغلب الحالات من المصنعية أو من سعر الصرف المستخدم، وليس من حساب المعدن. التفاصيل في <a href="/guides/methodology/">منهجية حساب السعر</a>، وأسعار الصاغة التقديرية موضحة أسفل كل بطاقة عيار.</p>
  <p style="max-width:70ch;line-height:2;color:#c9d1e3;margin:0">أخبار السوق نجمعها في <a href="/news/">صفحة الأخبار</a> مع اسم المصدر ورابط كل خبر، ولا نعيد نشر العناوين داخل صفحات الأسعار.</p>
</section>`,
  en: `<section class="section" id="marketDrivers" aria-label="What moves the gold price">
  <div class="section-head"><h2>What moves the gold price today</h2><span class="hint">Three inputs decide the gram price</span></div>
  <p style="max-width:70ch;line-height:2;color:#c9d1e3;margin:0 0 10px">Your gram price comes from three things: the spot ounce price in dollars, your currency's exchange rate against the dollar, and the making charge the dealer adds. The first moves all day, the second may be pegged in your country or move slowly, and the third differs shop by shop and only shows on the invoice.</p>
  <p style="max-width:70ch;line-height:2;color:#c9d1e3;margin:0 0 10px">That is why the figure here can differ from what your neighbour was quoted. The gap is usually the making charge or the exchange rate in use, not the metal calculation. <a href="/en/guides/methodology/">How we calculate the price</a> breaks each part down, and the estimated shop prices sit under every karat card.</p>
  <p style="max-width:70ch;line-height:2;color:#c9d1e3;margin:0">Market headlines are collected on the <a href="/en/news/">news page</a> with the source name and a link to each story. We do not republish them inside the price pages.</p>
</section>`,
  fr: `<section class="section" id="marketDrivers" aria-label="Ce qui fait bouger le prix de l'or">
  <div class="section-head"><h2>Ce qui fait bouger le prix de l'or aujourd'hui</h2><span class="hint">Trois éléments fixent le prix du gramme</span></div>
  <p style="max-width:70ch;line-height:2;color:#c9d1e3;margin:0 0 10px">Le prix de votre gramme dépend de trois éléments : le cours de l'once en dollars, le taux de change de votre monnaie face au dollar, et les frais de façon ajoutés par le bijoutier. Le premier évolue toute la journée, le deuxième peut être fixe dans votre pays ou bouger lentement, et le troisième varie d'une boutique à l'autre et n'apparaît que sur la facture.</p>
  <p style="max-width:70ch;line-height:2;color:#c9d1e3;margin:0 0 10px">C'est pourquoi le chiffre affiché ici peut différer de celui annoncé à votre voisin. L'écart vient le plus souvent des frais de façon ou du taux de change utilisé, pas du calcul du métal. La page <a href="/fr/guides/methodology/">notre méthode de calcul</a> détaille chaque élément, et les prix estimés en boutique figurent sous chaque carte de carat.</p>
  <p style="max-width:70ch;line-height:2;color:#c9d1e3;margin:0">Les titres du marché sont rassemblés sur la <a href="/fr/news/">page actualités</a> avec le nom de la source et un lien vers chaque article. Nous ne les republions pas dans les pages de prix.</p>
</section>`,
};


function stripNewsSection(html) {
  const at = html.indexOf('id="newsTitle"');
  if (at === -1) return html;
  const open = html.lastIndexOf('<section', at);
  if (open === -1) return html;
  const re = /<\/?section\b/g;
  re.lastIndex = open;
  let depth = 0, m, end = -1;
  while ((m = re.exec(html))) {
    if (m[0] === '<section') depth++;
    else if (--depth === 0) { const gt = html.indexOf('>', m.index); end = gt === -1 ? html.length : gt + 1; break; }
  }
  if (end === -1) return html;
  return html.slice(0, open) + html.slice(end);
}

const COUNTRY_EXTRA = {
  'egypt': `<h2>سبيكة أم جنيه ذهب أم مشغول: أيها أرخص للدخول؟</h2>
<p>لو هدفك الادخار، فالمقارنة المفيدة ليست سعر الجرام وحده، بل كم تدفع فوق سعر المعدن. السبيكة الصغيرة تُباع بعلاوة على سعر الخام، والجنيه الذهب (٨ جرامات عيار ٢١) علاوته غالبًا أقل من المشغول لنفس الوزن، والمشغول يجمع مصنعية ودمغة وضريبة على المصنعية. لذلك يخرج المشغول أغلى عند الشراء وأقل عند إعادة البيع، لأن التاجر عند الشراء يسعّر المعدن لا الذوق.</p>
<p>احسب «تكلفة الدخول» بنفسك: اقسم ما دفعته على قيمة المعدن الخام في يوم الشراء، ثم اطرح ١. إن كانت النتيجة قريبة من ٢–٤٪ فأنت تشتري معدنًا بعلاوة صغيرة، وإن كانت ١٥–٢٠٪ فأنت تدفع مقابل الصنعة. وكلما ارتفعت تكلفة الدخول احتجت ارتفاعًا أكبر في السعر حتى تصل إلى نقطة التعادل عند البيع.</p>
<p>السيولة تختلف كذلك: الجنيه والسبيكة المختومة يُعاد بيعها بسرعة وبفارق صغير لأن وزنها ونقاءها معروفان، أما المشغول فيحتاج مشتريًا يقدّر الصنعة، وقد يخصم التاجر جزءًا من المصنعية عند إعادة الشراء. في المقابل المشغول يُلبس، والانتفاع به قيمة حقيقية إن كنت ستستخدمه فعلًا لا تخزنه فقط.</p>
<p>وزن الدخول مهم أيضًا: ابدأ بالوزن الذي تستطيع بيعه لاحقًا في يوم واحد. سبيكة ٥ جرامات أسهل في التسييل من قطعة ٥٠ جرامًا، لكن علاوتها لكل جرام أعلى عادة، فالمقايضة بين سهولة البيع وتكلفة الجرام قرار شخصي لا قاعدة واحدة له.</p>`,
  'saudi-arabia': `<h2>لماذا يُقرأ سعر الذهب في السعودية بعيار 22 قبل غيره؟</h2>
<p>عيار 22 هو المسطرة الشعبية للمشغولات في السوق السعودي، ويُذكر عيار 21 أقل منه. الفرق بينهما في نفس الوزن ليس شكليًا: عيار 22 نقاوته ٩١٫٦٪ مقابل ٨٧٫٥٪ لعيار 21، أي أن الجرام نفسه يحمل ذهبًا أكثر بنحو ٤٫٧٪. لذلك مقارنة سعر جرام 21 بسعر جرام 22 دون تعديل النقاء مقارنة مضللة؛ قارن «السعر ÷ النقاء» أو اسأل البائع عن سعر القطعة نفسها بالعيارين.</p>
<p>المصنعية في السوق المحلي تُحتسب عادة لكل جرام أو لكل قطعة، وتتفاوت بين الأسواق والمصانع المحلية والمستورد، وقد تُضاف ضريبة على المشغولات دون السبائك الاستثمارية. اطلب في الفاتورة فصل سعر المعدن عن المصنعية وعن أي ضريبة، ثم قارن عرضين بنفس الوزن والعيار وبعد احتساب كل الرسوم.</p>
<p>عند البيع يختلف الأمر: التاجر يسعّر المعدن ثم يخصم هامشه، وقد يخصم جزءًا من المصنعية أو يرفضها كلها. لذلك القطعة التي دفعت فيها مصنعية عالية ليست أصلًا أفضل للادخار، حتى لو كانت أجمل. للادخار اختر السبائك المختومة أو القطع الخفيفة المصنعية، وللاستخدام اختر ما ستلبسه فعلًا.</p>
<p>خطوة عملية قبل أي شراء: اكتب على ورقة الوزن والعيار وسعر الجرام والمصنعية والإجمالي، ثم أعد الحساب بهدوء. أغلب المفاجآت في فاتورة الذهب تأتي من بند لم يُذكر في العرض الشفهي.</p>`,
  'uae': `<h2>الدرهم المثبّت: ماذا يعني لسعر الذهب في الإمارات؟</h2>
<p>الدرهم مربوط بالدولار عند ٣٫٦٧٢٥ تقريبًا، ولذلك لا يتحرك سعر الجرام بالدرهم إلا مع سعر الأونصة العالمي. هذا يجعل رقم الإمارات مرآة نظيفة لسعر المعدن، ويجعل الفرق بين إمارة وأخرى مسألة مصنعية وتجزئة لا مسألة سعر صرف. لو قارنت سعر دبي بسعر سوق آخر، فالفرق الحقيقي الذي تبحث عنه هو العلاوة فوق المعدن، لا رقم العملة.</p>
<p>في دبي يتركز سوق السبائك والمشغولات المستوردة، وتتنوع العلامات والشهادات. اطلب شهادة السبيكة أو رقمها التسلسلي إن وُجد، وتأكد أن الوزن والنقاء مطبوعان على القطعة نفسها لا على الغلاف فقط. الشهادة المفيدة هي التي يمكن مطابقة رقمها مع القطعة، وليست مجرد ورقة أنيقة.</p>
<p>الضريبة على المشغولات تختلف عن معاملة السبائك الاستثمارية، فاسأل البائع صراحة: هل السعر يشمل الضريبة؟ وما مستند ذلك في الفاتورة؟ ولا تفترض أن كل ما يُعرض في السوق يعامل بالطريقة نفسها.</p>
<p>عند إعادة البيع في الإمارات، سهولة التسييل عالية للسبائك ذات العلامات المعروفة، وأقل للمشغولات لأن قيمتها الفنية لا تُسعّر عند الشراء. احتفظ بالفاتورة والشهادة والعبوة كما هي: غياب أي منها يخفض العرض الذي تحصل عليه.</p>`,
  'kuwait': `<h2>الدينار بثلاث خانات عشرية: كيف تحسب تكلفتك في الكويت؟</h2>
<p>الدينار الكويتي من أعلى العملات قيمة، وسعر الجرام يُعرض بثلاث خانات عشرية (بالفلس). الفرق بين ٠٫٠١٠ و٠٫٠٥٠ دينار للجرام يبدو هامشيًا، لكنه على ١٠٠ جرام يصبح ٤ دنانير، وعلى قطعة ثقيلة يصبح رقمًا يستحق المقارنة. لذلك احسب الإجمالي لا سعر الجرام وحده، وقارن نفس الوزن بنفس العيار.</p>
<p>عيار 22 حاضر بقوة في السوق الكويتي للمشغولات، وعيار 24 للسبائك. لا تقارن جرامًا من 22 بجرام من 24 مباشرة؛ عدّل بالنقاء أولًا، ثم أضف المصنعية. المصنعية في السوق المحلي تُحتسب لكل جرام أو لكل قطعة، وتختلف بحسب التصميم والوزن، وقد تنخفض نسبيًا على القطع الثقيلة.</p>
<p>عند البيع، التاجر يسعّر المعدن ثم يخصم هامشه، وقد لا يعيد من المصنعية شيئًا. ولذلك فإن قطعة بتصميم معقد تُباع بسعر أقل بكثير من سعر شرائها، حتى لو كان الذهب لم يتحرك. إن كان هدفك حفظ القيمة، فالمعدن الخالص أو السبيكة المختومة أقرب لذلك من المشغول.</p>
<p>خطوة أخيرة قبل الدفع: اطلب الفاتورة بالوزن والعيار وسعر الجرام والمصنعية، وتحقق من الوزن على ميزان أمامك. الدينار بثلاث خانات يجعل الأرقام تبدو صغيرة، والورقة المكتوبة هي التي تكشف الإجمالي الحقيقي.</p>`,
};

function injectCountryExtra(html, rel) {
  const m = rel.match(/^gold-price\/([a-z-]+)\/index\.html$/);
  if (!m || !COUNTRY_EXTRA[m[1]]) return html;
  const marker = '<!--ay-market-local:end-->';
  if (!html.includes(marker)) return html;
  const block = '<!--ay-market-extra:start-->' + COUNTRY_EXTRA[m[1]] + '<!--ay-market-extra:end-->';
  return html.replace(/<!--ay-market-extra:start-->[\s\S]*?<!--ay-market-extra:end-->/, '')
             .replace(marker, block + marker);
}

{
  let n = 0;
  (function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === '.git' || e.name === 'node_modules') continue;
      const abs = path.join(dir, e.name);
      if (e.isDirectory()) { walk(abs); continue; }
      if (!e.name.endsWith('.html')) continue;
      const rel = path.relative(root, abs).replace(/\\/g, '/');
      if (rel === 'admin.html') continue;
      const before = fs.readFileSync(abs, 'utf8');
      let after = injectCountryExtra(injectRetail(injectAds(before, rel)), rel);
      if (/^(en\/|fr\/)?(index\.html|gold-price\/[a-z-]+\/index\.html)$/.test(rel)) {
        const lang = rel === 'index.html' ? 'ar' : rel === 'en/index.html' ? 'en' : rel === 'fr/index.html' ? 'fr' : '';
        let h2 = stripNewsSection(after);
        if (lang && !h2.includes('id="marketDrivers"')) {
          const block = HOME_DRIVERS[lang];
          const anchorRe = lang === 'ar' ? /<section class="section" aria-label="أسعار الذهب اليوم">/ : /<section class="section"[^>]*>/;
          const hit = h2.match(anchorRe);
          if (hit) h2 = h2.replace(anchorRe, block + hit[0]);
          else {
            const f = h2.indexOf('<footer');
            if (f !== -1) h2 = h2.slice(0, f) + block + h2.slice(f);
          }
        }
        after = h2;
      }
      if (after !== before) { fs.writeFileSync(abs, after); n++; }
    }
  })(root);
  console.log('page injections: files updated =', n);
}

// 4) sitemap: rebuilt from the pages that should be indexed.
// The dated price snapshots (gold-price/<country>/YYYY-MM-DD/) are left out on purpose:
// they stay crawlable through /news/ and each country's archive page, but the sitemap
// does not hand Google another 150 auto-generated number tables.
{
  const sm = writeSitemap(root, today);
  if (sm.changed && !dirty.includes('sitemap.xml')) dirty.push('sitemap.xml');
  console.log('sitemap urls:', sm.count);
}
console.log('changed files:', dirty.length, dirty.slice(0, 20).join(', '));

// News headline translations (ar/en/fr), cached so each headline is translated once.
try {
  const { runNewsI18n } = await import("./news-i18n.mjs");
  await runNewsI18n();
} catch (e) {
  console.error("news-i18n skipped:", e.message);
}

// English and French news pages: headlines from outlets publishing in that
// language. The Arabic page above is untouched.
try {
  const { runNewsIntl } = await import("./news-intl.mjs");
  await runNewsIntl();
} catch (e) {
  console.error("news-intl skipped:", e.message);
}

// The karat difference table on country pages is server-rendered while the karat
// cards refresh from the live API in the browser; this script keeps them in step.
// Country pages are patched in place (not built from shell()), so the tag is ensured here.
{
  const roots = ['.', 'en', 'fr'];
  const tags = [];
  for (const L of roots) {
    const dir = L === '.' ? path.join(root, 'gold-price') : path.join(root, L, 'gold-price');
    if (!fs.existsSync(dir)) continue;
    for (const slug of fs.readdirSync(dir)) {
      const f = path.join(dir, slug, 'index.html');
      if (!fs.existsSync(f)) continue;
      tags.push(f);
    }
  }
  let fixed = 0;
  for (const f of tags) {
    let h = fs.readFileSync(f, 'utf8');
    if (h.includes('/assets/ayar-karat-sync.js')) continue;
    if (!h.includes('</body>')) continue;
    h = h.replace('</body>', '<script src="/assets/ayar-karat-sync.js" defer></script>\n</body>');
    fs.writeFileSync(f, h);
    fixed++;
  }
  console.log('karat-sync tag ensured on', fixed, 'country pages');
}
