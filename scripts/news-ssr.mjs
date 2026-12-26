// Renders the news cards into the generated HTML so a visitor sees them at first
// paint instead of a "loading" placeholder waiting for /api/news.
// Run: node scripts/news-ssr.mjs   (idempotent; keeps the same card markup as the app)
import fs from 'node:fs';
import path from 'node:path';

const WK = 'https://ayar-proxy.ezzoabdo17.workers.dev';
const root = process.cwd();
const OPEN = '<!--ay-news-ssr-->';
const CLOSE = '<!--/ay-news-ssr-->';
const NOTE_LABEL = { ar: 'تعليق عيار', en: 'Ayar note', fr: 'Note d’Ayar' };

function newsKey(s) {
  let h = 5381;
  s = String(s || '');
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(16);
}
const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const res = await fetch(WK + '/api/news', { headers: { 'user-agent': 'ayar-news-ssr' } }).catch(() => null);
const raw = res && res.ok ? await res.json().catch(() => null) : null;
const NEWS_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
function publishedTime(n) {
  let value = Date.parse(n && (n.publishedAt || ''));
  if (!Number.isFinite(value)) value = Date.parse(String(n && n.date || ''));
  if (!Number.isFinite(value)) {
    const digits = String(n && n.date || '').replace(/[٠-٩]/g, c => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c));
    const m = digits.match(/(\d{1,2})\D+(\d{1,2})\D+(\d{4})/);
    if (m) value = Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1]), 12);
  }
  return value;
}
const now = Date.now();
const seenLinks = new Set(), seenTitles = new Set();
const items = (Array.isArray(raw) ? raw : (raw && (raw.items || raw.news)) || [])
  .filter((n) => {
    if (!n || !String(n.title || '').trim() || !String(n.source || '').trim()) return false;
    if (!/[\u0600-\u06FF]/.test(n.title)) return false;
    let url;
    try { url = new URL(n.sourceUrl || ''); } catch (_) { return false; }
    if (!['https:', 'http:'].includes(url.protocol)) return false;
    const published = publishedTime(n);
    if (!Number.isFinite(published) || published > now + 60 * 60 * 1000 || now - published > NEWS_MAX_AGE_MS) return false;
    const titleKey = String(n.title).toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    if (seenLinks.has(url.href) || seenTitles.has(titleKey)) return false;
    seenLinks.add(url.href); seenTitles.add(titleKey);
    n.publishedAt = new Date(published).toISOString();
    return true;
  })
  .sort((a, b) => publishedTime(b) - publishedTime(a))
  .slice(0, 20);
if (!items.length) {
  console.log('news-ssr: no items from the API, leaving pages untouched');
  process.exit(0);
}

let map = {};
try { map = JSON.parse(fs.readFileSync(path.join(root, 'data', 'news-i18n.json'), 'utf8')).items || {}; } catch { }

function localized(lang) {
  return items.map((n) => {
    const e = map[newsKey(n.sourceUrl)];
    if (!e) return lang === 'ar' ? Object.assign({}, n, { note: '' }) : null;
    if (lang === 'ar') return Object.assign({}, n, { note: e.noteAr || '' });
    if (!e[lang]) return null;
    return Object.assign({}, n, {
      title: e[lang],
      tag: (lang === 'en' ? e.tagEn : e.tagFr) || '',
      source: (lang === 'en' ? e.sourceEn : e.sourceFr) || n.source,
      note: (lang === 'en' ? e.noteEn : e.noteFr) || '',
    });
  }).filter(Boolean);
}

function noteSimilarity(a, b) {
  const words = value => new Set(String(value || '').toLocaleLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(w => w.length > 2));
  const A = words(a), B = words(b);
  if (!A.size || !B.size) return 0;
  let common = 0;
  for (const word of A) if (B.has(word)) common++;
  return common / (A.size + B.size - common);
}

function cards(list, lang) {
  const label = NOTE_LABEL[lang] || NOTE_LABEL.ar;
  const seenNotes = [];
  const more = lang === 'en' ? 'Show more news' : lang === 'fr' ? 'Voir plus d’actualités' : 'عرض المزيد من الأخبار';
  const readSrc = lang === 'en' ? 'Read the source ↗' : lang === 'fr' ? 'Lire la source ↗' : 'قراءة المصدر ↗';
  const body = list.slice(0, 20).map((n, i) => {
    const href = n.sourceUrl;
    const title = esc(n.title || '');
    let note = String(n.note || '').trim();
    if (note && seenNotes.some(previous => noteSimilarity(note, previous) > 0.45)) note = '';
    if (note) seenNotes.push(note);
    return `
      <article class="news-card${i >= 4 ? ' news-extra' : ''}">
        <span class="news-tag ${esc(n.tagClass || '')}">${esc(n.tag || '')}</span>
        <h3>${href ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${title}</a>` : title}</h3>
        ${note ? `<p class="news-note"><span class="news-note-label">${esc(label)}</span>${esc(note)}</p>` : ''}
        <div class="news-meta">
          <span class="source">${esc(n.source || '')}</span>
          <span>${esc(n.date || '')}</span>${href ? `<a class="news-src" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${readSrc}</a>` : ''}
        </div>
      </article>`;
  }).join('');
  const btn = list.length > 4 ? `<button type="button" class="news-more" id="newsMoreBtn">${more}</button>` : '';
  return OPEN + body + btn + CLOSE;
}

function replaceGrid(html, inner) {
  const marker = '<div class="news-grid" id="newsGrid">';
  const at = html.indexOf(marker);
  if (at < 0) return null;
  const start = at + marker.length;
  // walk to the matching closing tag for this div
  let depth = 1, i = start;
  const re = /<\/?div\b/g;
  re.lastIndex = start;
  let m;
  while ((m = re.exec(html))) {
    depth += m[0] === '</div' ? -1 : 1;
    if (depth === 0) { i = m.index; break; }
  }
  if (depth !== 0) return null;
  return html.slice(0, start) + inner + html.slice(i);
}

// Headlines pulled from other outlets live on /news/ only, which is noindex. The pages we
// ask Google to index (home + country pages) no longer carry them, so this pass writes
// nothing there. Kept as a no-op so the workflow step stays valid.
const pages = [];

let changed = 0;
for (const rel of pages) {
  const file = path.join(root, rel);
  if (!fs.existsSync(file)) continue;
  const html = fs.readFileSync(file, 'utf8');
  const langM = html.match(/<html[^>]*lang="([a-z]{2})"/i);
  const lang = langM ? langM[1].toLowerCase() : 'ar';
  const list = localized(lang);
  if (!list.length) continue;
  const next = replaceGrid(html, cards(list, lang));
  if (next && next !== html) { fs.writeFileSync(file, next); changed += 1; }
}
console.log(`news-ssr: ${items.length} items fetched; ${changed} pages updated (indexable pages excluded by design)`);
