// English and French news pages: headlines from outlets that publish in that
// language, each one linked to its original article. The Arabic page and its
// Arabic sources are not touched here.
//
// Shape, per the site's rule: headline + source name + date + the link only.
// No excerpt, no AI commentary on these two pages.
//
// Run: node scripts/news-intl.mjs   (also imported by scripts/prerender.mjs)
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const FILE = path.join(root, 'data', 'news-intl.json');
const MAX_AGE_H = 48;
const PER_LANG = 24;
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; ayar-news/1.0)' };

const FEEDS = {
  en: [
    { url: 'https://www.investing.com/rss/commodities.rss', name: 'Investing.com' },
    { url: 'https://www.investing.com/rss/news_1.rss', name: 'Investing.com' },
    { url: 'https://www.goldseek.com/rss.xml', name: 'GoldSeek' },
    { url: 'https://www.bullionstar.com/rss', name: 'BullionStar' },
    { url: 'https://www.forexlive.com/feed/news', name: 'ForexLive' },
    { url: 'https://www.mining-technology.com/feed/', name: 'Mining Technology' },
    { url: 'https://news.google.com/rss/search?q=%22gold+price%22+OR+%22spot+gold%22+OR+%22gold+prices%22+when:2d&hl=en-US&gl=US&ceid=US:en', name: 'Google News', kind: 'gnews' },
    { url: 'https://news.google.com/rss/search?q=bullion+OR+%22central+bank+gold%22+OR+%22gold+market%22+when:2d&hl=en-US&gl=US&ceid=US:en', name: 'Google News', kind: 'gnews' }
  ],
  fr: [
    { url: 'https://www.gold.fr/feed', name: 'Gold.fr' },
    { url: 'https://fr.investing.com/rss/commodities.rss', name: 'Investing.com' },
    { url: 'https://fr.investing.com/rss/news_1.rss', name: 'Investing.com' },
    { url: 'https://www.lefigaro.fr/rss/figaro_economie.xml', name: 'Le Figaro' },
    { url: 'https://www.lerevenu.com/rss.xml', name: 'Le Revenu' },
    { url: 'https://www.la-croix.com/rss/economie', name: 'La Croix' },
    { url: 'https://www.bfmtv.com/rss/economie/', name: 'BFM Business' },
    { url: 'https://www.france24.com/fr/economie/rss', name: 'France 24' },
    { url: 'https://www.rfi.fr/fr/economie/rss', name: 'RFI' },
    { url: 'https://www.challenges.fr/rss.xml', name: 'Challenges' },
    { url: 'https://news.google.com/rss/search?q=%22prix+de+l%27or%22+OR+%22cours+de+l%27or%22+OR+%22lingot+d%27or%22+when:2d&hl=fr&gl=FR&ceid=FR:fr', name: 'Google Actualités', kind: 'gnews' },
    { url: 'https://news.google.com/rss/search?q=%22m%C3%A9tal+jaune%22+OR+%22prix+de+l%27or+au+gramme%22+OR+%22or+18+carats%22+when:2d&hl=fr&gl=FR&ceid=FR:fr', name: 'Google Actualités', kind: 'gnews' },
    { url: 'https://news.google.com/rss/search?q=%22or+physique%22+OR+%22m%C3%A9taux+pr%C3%A9cieux%22+OR+%22once+d%27or%22+when:2d&hl=fr&gl=FR&ceid=FR:fr', name: 'Google Actualités', kind: 'gnews' }
  ]
};
const EN_RE = /\b(gold|silver|bullion|platinum|palladium|karat|carat|ounce|precious metal|XAU|XAG|spot price|dollar|euro|sterling|currenc|forex|central bank|fed|ecb|inflation|interest rate|yield|jewell?ery)\b/i;
const FR_RE = /(l['\u2019]or\b|d['\u2019]or\b|lingot|m[ée]tal pr[ée]cieux|m[ée]taux pr[ée]cieux|platine|carat|once troy|or physique|XAU|XAG|devise|banque centrale|taux directeur|march[ée] des changes|forex|joaillerie|orf[èe]vr)/i;
// A French page links to outlets that publish in French. Google News also
// returns machine-translated copies of foreign sites, so those are dropped.
const FR_HOST = /(\.(fr|be|ch|ca|lu|mc)\/|lefigaro|lesechos|lerevenu|challenges|bfmtv|france24|rfi\.fr|la-croix|ouest-france|gold\.fr|boursorama|zonebourse|investing\.com|businessam|financefeeds\.com)/i;
// General business items that happen to say "dollar" or "inflation" are not
// gold or currency news; the page is narrow on purpose.
const EN_NOISE = /(obituar|obituary|dies at|died|funeral|wedding|celebrity|lottery|dares|sports?|football|cricket)/i;
const FR_NOISE = /(imp[ôo]ts?|fiscal|donation|immobilier|automobile|GTA|cadeaux|cyberattaque|rachat d['\u2019]actions|valeurs [àa] suivre|Alphabet|Saint-Gobain|Air Liquide|Novo Nordisk|hu[iî]tres|concours|gagniez)/i;
// "or" is the French word for gold and also a conjunction, so it only counts
// when the sentence makes it the metal.
const FR_OR = /(l['\u2019]or\b|d['\u2019]or\b)/i;

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", '#8217': '’', '#8216': '‘', '#8211': '–', '#8212': '—', '#8230': '…', '#039': "'" };
const dec = s => String(s)
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&#(\d+);/g, (_, d) => { try { return String.fromCodePoint(Number(d)); } catch (_) { return ''; } })
  .replace(/&(amp|lt|gt|quot|apos|nbsp|#39|#8217|#8216|#8211|#8212|#8230|#039);/g, (_, e) => ENT[e] || '')
  .replace(/<[^>]*>/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

function pick(block, tag) {
  const m = block.match(new RegExp('<' + tag + '[^>]*>([\\s\\S]*?)</' + tag + '>', 'i'));
  return m ? dec(m[1]) : '';
}
function pickLink(block) {
  const g = block.match(/<link[^>]*href=["']([^"']+)["']/i);           // Atom
  if (g) return g[1].trim();
  const t = pick(block, 'link');
  if (t) return t;
  const guid = pick(block, 'guid');
  return /^https?:\/\//.test(guid) ? guid : '';
}
function pickDate(block) {
  for (const tag of ['pubDate', 'published', 'updated', 'dc:date', 'date']) {
    const v = pick(block, tag);
    if (v) { const t = Date.parse(v); if (isFinite(t)) return new Date(t).toISOString(); }
  }
  return '';
}

async function readFeed(feed) {
  const r = await fetch(feed.url, { headers: UA, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const xml = await r.text();
  const blocks = [...xml.matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/gi)].map(m => m[0]);
  const out = [];
  const gnews = feed.kind === 'gnews';
  for (const b of blocks) {
    let title = pick(b, 'title');
    const url = pickLink(b);
    const publishedAt = pickDate(b);
    if (!title || !/^https?:\/\//.test(url)) continue;
    let source = feed.name, hostUrl = '';
    if (gnews) {
      // Google News puts the publisher in <source> and repeats it after the headline.
      source = pick(b, 'source') || feed.name;
      const sm = b.match(/<source[^>]*url=["']([^"']+)["']/i);
      hostUrl = sm ? sm[1] : '';
      const cut = title.lastIndexOf(' - ');
      if (cut > 20 && norm(title.slice(cut + 3)) === norm(source)) title = title.slice(0, cut).trim();
    }
    if (title === feed.name || /^(Google News|Google Actualités)$/i.test(title)) continue;
    out.push({ title, url, publishedAt, source, hostUrl });
  }
  return out;
}

const norm = s => s.toLowerCase().replace(/[^a-z0-9\u00c0-\u024f\u0600-\u06ff]+/g, ' ').trim();

function relevant(lang, it) {
  const t = it.title || '';
  if (lang === 'fr') { if (FR_NOISE.test(t)) return false; return FR_RE.test(t) || FR_OR.test(t); }
  if (EN_NOISE.test(t)) return false;
  return EN_RE.test(t);
}

async function alive(url) {
  for (const method of ['HEAD', 'GET']) {
    try {
      const r = await fetch(url, { method, redirect: 'follow', headers: UA, signal: AbortSignal.timeout(12000) });
      if (r.status < 400) return true;
      if (r.status === 405 || r.status === 403 || r.status === 429) continue; // some outlets block HEAD
      if (method === 'GET') return false;
    } catch (_) { if (method === 'GET') return false; }
  }
  return false;
}

const MONTHS = {
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  fr: ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
};
const fmtDate = (iso, lang) => {
  const d = new Date(iso);
  if (!isFinite(d)) return '';
  return `${d.getUTCDate()} ${MONTHS[lang][d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};

const T = {
  en: {
    lang: 'en', dir: 'ltr', label: 'News',
    title: 'Gold, Bullion and Currency News | Ayar',
    desc: 'The latest gold, silver, bullion and currency headlines from English-language outlets, each one linked to its original source.',
    h1: 'Gold and currency news',
    sub: 'Headlines from English-language outlets, with the link to each original article. Gold, silver, bullion and currency news from the last 48 hours.',
    empty: 'No fresh headlines right now.',
    note: 'We show the headline, the outlet name and the link to the original article only. All rights belong to the publishers.',
    home: 'Home', markets: 'Markets', calc: 'Calculators', news: 'News', guides: 'Guides (Arabic)',
    about: 'About us', privacy: 'Privacy policy', terms: 'Terms of use', disclaimer: 'Disclaimer', contact: 'Contact us',
explain: `<h2>How we choose the headlines</h2>
<p>We take headlines from public news outlets and show those that deal directly with gold, silver or currencies. A headline qualifies when it was published within the last 48 hours, its link worked when it was published, and it is in the language of the page. We show the headline, the source name and the link only, with no text copied from the article; rights stay with the publishers. If a link stops working or the story leaves the outlet's page, the item is dropped at the next update.</p>
<h2>What the Ayar note means</h2>
<p>Under some headlines a single short line explains what the story means for the gold price in the reader's pocket: through workmanship, local supply and demand, the exchange rate, or the buy/sell spread. The note is not a recommendation to buy or sell, does not forecast a price, and does not repeat the numbers in the story; its job is to connect the headline to the reader's question of what it changes for them.</p>
<h2>Why some headlines look older</h2>
<p>The date under a headline is when the outlet published it, not when the event happened and not when you opened the page. Outlets publish through the day, so a morning story can sit under one published minutes ago, because the order follows publication time rather than importance. If a headline does not open, or has nothing to do with gold and currencies, send it from the contact page and it will be reviewed.</p>`,
    lead: `This page collects gold, silver and currency headlines that English-language outlets published in the last 48 hours, each one linked to the article it came from. No article text is copied here: you see the headline, the outlet and the link, and under some headlines a single line on what the story changes for the price in your pocket. The list is rebuilt through the day, and an item leaves when its link stops working or the story ages out.`,
    updated: 'Updated'
  },
  fr: {
    lang: 'fr', dir: 'ltr', label: 'Actualités',
    title: 'Actualités de l’or, des lingots et des devises | Ayar',
    desc: 'Les dernières actualités de l’or, de l’argent, des lingots et des devises publiées par des médias francophones, avec le lien vers chaque article d’origine.',
    h1: 'Actualités de l’or et des devises',
    sub: 'Des titres publiés par des médias francophones, avec le lien vers chaque article d’origine. Or, argent, lingots et devises des 48 dernières heures.',
    empty: 'Aucun titre récent pour le moment.',
    note: 'Nous affichons uniquement le titre, le nom du média et le lien vers l’article d’origine. Tous les droits appartiennent aux éditeurs.',
    home: 'Accueil', markets: 'Marchés', calc: 'Calculs', news: 'Actualités', guides: 'Guides (arabe)',
    about: 'À propos', privacy: 'Confidentialité', terms: 'Conditions', disclaimer: 'Avertissement', contact: 'Contact',
explain: `<h2>Comment nous choisissons les titres</h2>
<p>Nous reprenons des titres de médias publics et retenons ceux qui portent directement sur l'or, l'argent ou les devises. Un titre est retenu s'il a été publié dans les dernières 48 heures, si son lien fonctionnait au moment de la publication et s'il est dans la langue de la page. Nous affichons le titre, le nom de la source et le lien, sans texte repris de l'article ; les droits restent aux éditeurs. Si un lien cesse de fonctionner ou si l'article quitte la page du média, l'élément est retiré à la mise à jour suivante.</p>
<h2>Ce que signifie la note d'Ayar</h2>
<p>Sous certains titres, une seule ligne courte explique ce que l'information change pour le prix de l'or dans la poche du lecteur : par la façon, par l'offre et la demande locales, par le taux de change ou par l'écart achat-vente. Cette note n'est ni une recommandation d'achat ou de vente, ni une prévision de prix, et elle ne reprend pas les chiffres de l'article ; son rôle est de relier le titre à la question du lecteur.</p>
<h2>Pourquoi certains titres semblent anciens</h2>
<p>La date sous un titre est celle de sa publication par le média, pas celle de l'événement ni celle de votre visite. Les médias publient toute la journée : un article du matin peut figurer sous un autre publié quelques minutes plus tôt, car l'ordre suit l'heure de publication et non l'importance. Si un titre ne s'ouvre pas ou ne concerne pas l'or et les devises, signalez-le depuis la page contact.</p>`,
    lead: `Cette page rassemble les titres sur l’or, l’argent et les devises publiés par des médias francophones ces dernières 48 heures, chacun renvoyant à l’article d’origine. Aucun texte d’article n’est recopié ici : vous voyez le titre, le média et le lien, et sous certains titres une seule ligne sur ce que l’information change pour le prix dans votre poche. La liste est reconstruite au fil de la journée, et un élément disparaît quand son lien cesse de fonctionner ou quand l’actualité vieillit.`,
    updated: 'Mis à jour'
  }
};

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const CSS = `*{box-sizing:border-box}body{margin:0;background:#0a0b0f;color:#eef1f8;font-family:Cairo,system-ui,Arial,sans-serif;line-height:1.75}a{color:#e9b949;text-decoration:none}a:hover{text-decoration:underline}
header{position:sticky;top:0;z-index:20;padding:14px 18px;border-bottom:1px solid #23262f;display:flex;gap:14px;align-items:center;flex-wrap:wrap;background:rgba(10,11,15,.9);backdrop-filter:blur(12px)}
header b{font-size:20px;color:#e9b949}
main{max-width:820px;margin:0 auto;padding:22px 16px 48px}
h1{font-size:26px;line-height:1.4;margin:8px 0 4px}.lead{color:#abb2c1;font-size:17px;line-height:1.7;margin:0 0 14px}
.sub{color:#9aa1b2;font-size:14px;margin:0 0 18px}
ul.news{list-style:none;padding:0;margin:0}
ul.news li{padding:12px 0;border-bottom:1px solid #23262f}
ul.news li a{font-weight:600}
ul.news .m{color:#9aa1b2;font-size:13px;margin-top:2px}
ul.news .news-note{margin:6px 0 0;font-size:12.5px;line-height:1.7;color:#b6bdcb}
ul.news .news-note .nl{color:#e9b949;font-weight:800;font-size:10.5px;margin-inline-end:6px;white-space:nowrap}
.note{color:#9aa1b2;font-size:13px;margin-top:22px}
.ay-footer{margin:34px 0 0;padding-top:18px;border-top:1px solid #23262f;color:#9aa1b2;font-size:13px;text-align:center}
.ay-footer nav{display:flex;flex-wrap:wrap;gap:6px 14px;justify-content:center;margin:0 0 10px}
@media(max-width:560px){header{flex-wrap:nowrap;gap:10px;padding:12px;overflow-x:auto}header a{font-size:12px;white-space:nowrap}header{gap:9px}h1{font-size:21px}}`;

function page(lang, items, updatedAt) {
  const t = T[lang];
  const prefix = '/' + lang;
  const list = items.length
    ? '<ul class="news">' + items.map(it =>
        `<li><a href="${esc(it.url)}" target="_blank" rel="noopener nofollow external">${esc(it.title)}</a>` +
        `<div class="m"><bdi>${esc(it.source)}</bdi>${it.publishedAt ? ' · <bdi dir="ltr">' + esc(fmtDate(it.publishedAt, lang)) + '</bdi>' : ''}</div>` +
        `${(lang === 'en' ? it.noteEn : it.noteFr) ? `<p class="news-note"><span class="nl">${esc(lang === 'en' ? "Ayar's take" : "Le commentaire d’Ayar")}</span>${esc(lang === 'en' ? it.noteEn : it.noteFr)}</p>` : ''}</li>`).join('\n') + '</ul>'
    : `<p class="note">${esc(t.empty)}</p>`;
  const body = `<h1>${esc(t.h1)}</h1>
<p class="lead">${esc(t.lead)}</p>
<p class="sub">${esc(t.sub)}</p>
${list}
${t.explain || ''}
<p class="note">${esc(t.note)}${updatedAt ? ' · ' + esc(t.updated) + ': ' + esc(updatedAt) : ''}</p>
<footer class="ay-footer">
<nav aria-label="${esc(t.label)}"><a href="${prefix}/about.html">${esc(t.about)}</a><a href="${prefix}/privacy.html">${esc(t.privacy)}</a><a href="${prefix}/terms.html">${esc(t.terms)}</a><a href="${prefix}/disclaimer.html">${esc(t.disclaimer)}</a><a href="${prefix}/contact.html">${esc(t.contact)}</a></nav>
<p>© ${new Date().getFullYear()} Ayar</p>
</footer>`;
  const canonical = `https://ayargo.com${prefix}/news/`;
  return `<!DOCTYPE html>
<html lang="${t.lang}" dir="${t.dir}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="theme-color" content="#0a0b0f">
<title>${esc(t.title)}</title>
<meta name="description" content="${esc(t.desc)}">
<meta name="robots" content="noindex,follow">
<link rel="canonical" href="${canonical}">
<link rel="icon" href="/favicon.ico" sizes="any"><link rel="icon" type="image/png" sizes="32x32" href="/assets/favicon-32.png"><link rel="icon" type="image/png" sizes="48x48" href="/assets/favicon-48.png"><link rel="apple-touch-icon" sizes="180x180" href="/assets/favicon-180.png">
<meta property="og:type" content="website"><meta property="og:site_name" content="Ayar"><meta property="og:title" content="${esc(t.title)}"><meta property="og:description" content="${esc(t.desc)}"><meta property="og:url" content="${canonical}">
<link rel="preload" href="/assets/fonts/cairo-arabic.woff2" as="font" type="font/woff2" crossorigin><link rel="preload" href="/assets/fonts/cairo-latin.woff2" as="font" type="font/woff2" crossorigin><style id="ayar-cairo-face">@font-face{font-family:'Cairo';font-style:normal;font-weight:400 800;font-display:swap;src:url(/assets/fonts/cairo-arabic.woff2) format('woff2');unicode-range:U+0600-06FF,U+0750-077F,U+0870-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC,U+102E0-102FB,U+10E60-10E7E,U+10EC2-10EC7,U+10EC9-10EEE,U+10EF0-10EFF,U+1EE00-1EE03,U+1EE05-1EE1F,U+1EE21-1EE22,U+1EE24,U+1EE27,U+1EE29-1EE32,U+1EE34-1EE37,U+1EE39,U+1EE3B,U+1EE42,U+1EE47,U+1EE49,U+1EE4B,U+1EE4D-1EE4F,U+1EE51-1EE52,U+1EE54,U+1EE57,U+1EE59,U+1EE5B,U+1EE5D,U+1EE5F,U+1EE61-1EE62,U+1EE64,U+1EE67-1EE6A,U+1EE6C-1EE72,U+1EE74-1EE77,U+1EE79-1EE7C,U+1EE7E,U+1EE80-1EE89,U+1EE8B-1EE9B,U+1EEA1-1EEA3,U+1EEA5-1EEA9,U+1EEAB-1EEBB,U+1EEF0-1EEF1}@font-face{font-family:'Cairo';font-style:normal;font-weight:400 800;font-display:swap;src:url(/assets/fonts/cairo-latin-ext.woff2) format('woff2');unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF}@font-face{font-family:'Cairo';font-style:normal;font-weight:400 800;font-display:swap;src:url(/assets/fonts/cairo-latin.woff2) format('woff2');unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}</style>
<style>${CSS}</style>
</head>
<body>
<header><b>Ayar</b><a href="${prefix}/">${esc(t.home)}</a><a href="${prefix}/gold-price/">${esc(t.markets)}</a><a href="${prefix}/#calculators">${esc(t.calc)}</a><a href="${prefix}/news/">${esc(t.news)}</a><a href="/guides/">${esc(t.guides)}</a></header>
<main>
${body}
</main>
</body>
</html>
`;
}

const writeIfChanged = (file, body) => {
  let old = null;
  try { old = fs.readFileSync(file, 'utf8'); } catch (_) {}
  if (old === body) return false;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, body);
  return true;
};

export function renderNewsPages(store) {
  let wrote = 0;
  for (const lang of ['en', 'fr']) {
    const items = Array.isArray(store[lang]) ? store[lang] : [];
    if (!items.length) continue;
    const stamp = fmtDate(new Date().toISOString(), lang);
    if (writeIfChanged(path.join(root, lang, 'news', 'index.html'), page(lang, items, stamp))) wrote++;
  }
  return wrote;
}

export async function runNewsIntl() {
  let store = { generatedAt: null, en: [], fr: [] };
  try { const s = JSON.parse(fs.readFileSync(FILE, 'utf8')); if (s && typeof s === 'object') store = { ...store, ...s }; } catch (_) {}
  const cutoff = Date.now() - MAX_AGE_H * 3600e3;
  const summary = {};

  for (const lang of ['en', 'fr']) {
    const pool = [];
    for (const feed of FEEDS[lang]) {
      try {
        const items = await readFeed(feed);
        for (const it of items) {
          const t = Date.parse(it.publishedAt || '');
          if (!isFinite(t) || t < cutoff || t > Date.now() + 3600e3) continue;
          if (!relevant(lang, it)) continue;
          if (lang === 'fr' && it.hostUrl && !FR_HOST.test(it.hostUrl)) continue;
          pool.push(it);
        }
      } catch (e) {
        console.error(`news-intl: ${lang} feed failed (${feed.url}): ${e.message}`);
      }
    }
    // newest first, no repeats by title or by link
    pool.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
    const seen = new Set(), picked = [], words = [];
    for (const it of pool) {
      const k = norm(it.title);
      if (seen.has(k) || seen.has(it.url)) continue;
      const w = new Set(k.split(' ').filter(x => x.length > 3));
      if (words.some(o => { let n = 0; for (const x of w) if (o.has(x)) n++; return n / Math.max(1, Math.min(w.size, o.size)) > 0.7; })) continue;
      seen.add(k); seen.add(it.url); words.push(w);
      picked.push(it);
      if (picked.length >= PER_LANG) break;
    }
    // a link that 404s is worse than one headline fewer
    const checked = [];
    for (const it of picked) {
      if (await alive(it.url)) checked.push(it);
    }
    summary[lang] = { found: pool.length, kept: checked.length };
    if (checked.length) {
      // A headline that was on the page before keeps the note it was given, so a
      // refresh never leaves a note under a different headline and never drops one.
      const before = new Map((Array.isArray(store[lang]) ? store[lang] : []).filter(x => x && x.url).map(x => [x.url, x]));
      for (const it of checked) {
        const old = before.get(it.url);
        if (!old) continue;
        if (old.noteEn) it.noteEn = old.noteEn;
        if (old.noteFr) it.noteFr = old.noteFr;
      }
      store[lang] = checked;
    }
  }

  store.generatedAt = new Date().toISOString();
  writeIfChanged(FILE, JSON.stringify(store, null, 1) + '\n');

  const wrote = renderNewsPages(store);
  console.log(`news-intl: en ${summary.en?.found || 0} matched / ${summary.en?.kept || 0} kept, fr ${summary.fr?.found || 0} matched / ${summary.fr?.kept || 0} kept, pages written ${wrote}`);
  return summary;
}

if (process.argv[1] && process.argv[1].endsWith('news-intl.mjs')) {
  runNewsIntl().catch(e => { console.error('news-intl:', e.message); process.exit(0); });
}
