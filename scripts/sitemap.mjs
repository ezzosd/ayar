// Builds sitemap.xml from the pages that deserve indexing.
//
// Deliberately excluded: the dated price snapshots gold-price/<country>/YYYY-MM-DD/.
// They are auto-generated number tables; they stay crawlable through /news/ and the
// per-country archive pages, but the sitemap does not feed them to Google.
//
// lastmod: pages rebuilt from live prices on every run get the current Cairo date;
// everything else gets the date of its last real commit.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const SITE = 'https://ayargo.com';

const DAILY = /^gold-price\/[a-z-]+\/\d{4}-\d{2}-\d{2}\/index\.html$/;
// Archive pages carry a country-specific introduction and the recorded series, so they are
// submitted like any other page (owner decision, 27 Dec 2026, replacing the 21 Dec noindex rule).
const ARCHIVE = /^gold-price\/[a-z-]+\/archive\/index\.html$/;
const PRICE_DRIVEN = /^(?:index\.html|en\/index\.html|fr\/index\.html|gold-price\/(?:index\.html|[a-z-]+\/(?:index\.html|archive\/index\.html))|en\/gold-price\/(?:index\.html|[a-z-]+\/index\.html)|fr\/gold-price\/(?:index\.html|[a-z-]+\/index\.html))$/;
// 404.html is served by the host for unknown paths and carries noindex; never submit it.
// News pages carry headlines pulled from other outlets and are noindex: keep them out of
// the sitemap as well, so the two signals never disagree.
const EXCLUDE = new Set(['admin.html', '404.html', 'news/index.html', 'en/news/index.html', 'fr/news/index.html']);

function walk(dir, base, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.') || e.name === 'node_modules') continue;
    const abs = path.join(dir, e.name);
    const rel = base ? base + '/' + e.name : e.name;
    if (e.isDirectory()) walk(abs, rel, out);
    else if (e.name.endsWith('.html') && !EXCLUDE.has(rel)) out.push(rel);
  }
  return out;
}

function urlFor(rel) {
  if (rel === 'index.html') return SITE + '/';
  if (rel.endsWith('/index.html')) return SITE + '/' + rel.slice(0, -'index.html'.length);
  return SITE + '/' + rel;
}

// ar path -> the same page in en and fr, when it exists
function alternates(rel, files) {
  const map = [];
  const add = (lang, target) => {
    if (files.has(target)) map.push([lang, urlFor(target)]);
  };
  if (rel === 'index.html') { add('ar', rel); add('en', 'en/index.html'); add('fr', 'fr/index.html'); }
  else if (rel === 'en/index.html') { add('ar', 'index.html'); add('en', rel); add('fr', 'fr/index.html'); }
  else if (rel === 'fr/index.html') { add('ar', 'index.html'); add('en', 'en/index.html'); add('fr', rel); }
  else {
    const m = rel.match(/^(?:(en|fr)\/)?(.+)$/);
    const lang = m[1] || 'ar';
    const rest = m[2];
    for (const [l, prefix] of [['ar', ''], ['en', 'en/'], ['fr', 'fr/']]) add(l, prefix + rest);
    if (!map.length) return [];
    if (lang) { /* keep order ar,en,fr */ }
  }
  if (map.length < 2) return [];
  return map;
}

function gitDate(root, rel) {
  try {
    const out = execFileSync('git', ['log', '-1', '--format=%cs', '--', rel], { cwd: root, encoding: 'utf8' }).trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(out) ? out : '';
  } catch { return ''; }
}

// A shallow clone (fetch-depth 1) reports HEAD's date for every file, so its git dates say
// nothing. When the history is shallow, keep the date the sitemap already published for a URL.
function hasFullHistory(root) {
  try {
    return execFileSync('git', ['rev-parse', '--is-shallow-repository'], { cwd: root, encoding: 'utf8' }).trim() !== 'true';
  } catch { return false; }
}

export function buildSitemap(root, today, previous = new Map()) {
  const all = walk(root, '', []).sort();
  const fullHistory = hasFullHistory(root);
  const files = new Set(all);
  const pages = all.filter((rel) => !DAILY.test(rel));

  const order = (rel) => {
    if (rel === 'index.html') return '00';
    if (/^(?:en|fr)\/index\.html$/.test(rel)) return '01' + rel;
    if (/^gold-price\/index\.html$/.test(rel)) return '02';
    if (/^(?:en|fr)\/gold-price\/index\.html$/.test(rel)) return '03' + rel;
    if (/^gold-price\/[a-z-]+\/index\.html$/.test(rel)) return '04' + rel;
    if (/^(?:en|fr)\/gold-price\/[a-z-]+\/index\.html$/.test(rel)) return '05' + rel;
    if (/^gold-price\/[a-z-]+\/archive\/index\.html$/.test(rel)) return '06' + rel;
    if (/^news\//.test(rel)) return '07' + rel;
    if (/^guides\//.test(rel)) return '08' + rel;
    return '09' + rel;
  };

  const rows = pages.sort((a, b) => order(a).localeCompare(order(b))).map((rel) => {
    // A shallow CI checkout (fetch-depth 1) reports HEAD for every file, so fall back
    // to the date already published for that URL instead of stamping everything today.
    const lastmod = PRICE_DRIVEN.test(rel) ? today : ((fullHistory && gitDate(root, rel)) || previous.get(urlFor(rel)) || today);
    const alts = alternates(rel, files);
    const lines = [`  <url>`, `    <loc>${urlFor(rel)}</loc>`, `    <lastmod>${lastmod}</lastmod>`];
    for (const [lang, href] of alts) lines.push(`    <xhtml:link rel="alternate" hreflang="${lang}" href="${href}"/>`);
    if (alts.length) lines.push(`    <xhtml:link rel="alternate" hreflang="x-default" href="${alts.find(([l]) => l === 'ar')[1]}"/>`);
    lines.push(`  </url>`);
    return lines.join('\n');
  });

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${rows.join('\n')}\n</urlset>\n`;
}

export function writeSitemap(root, today) {
  const file = path.join(root, 'sitemap.xml');
  const previous = new Map();
  if (fs.existsSync(file)) {
    const old = fs.readFileSync(file, 'utf8');
    for (const m of old.matchAll(/<loc>([^<]+)<\/loc>\s*<lastmod>([^<]+)<\/lastmod>/g)) previous.set(m[1], m[2]);
  }
  const xml = buildSitemap(root, today, previous);
  const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (old !== xml) fs.writeFileSync(file, xml);
  return { file, changed: old !== xml, count: (xml.match(/<loc>/g) || []).length };
}
