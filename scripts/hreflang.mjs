// hreflang: one consistent set of alternates per page, derived from the files that exist.
// Pages are grouped by their path with the language prefix removed, so a group only lists
// the languages that are actually published; Arabic-only pages declare themselves + x-default.
import fs from 'fs';
import path from 'path';

const root = path.resolve(process.argv[2] || '.');
const SKIP = new Set(['node_modules', '.git', '_preview', 'assets', 'data', 'scripts', '.github']);
const LANGS = ['ar', 'en', 'fr'];
const PREFIX = { ar: '', en: '/en', fr: '/fr' };
const BASE = 'https://ayargo.com';

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!SKIP.has(e.name)) walk(path.join(dir, e.name), out); }
    else if (e.name.endsWith('.html')) out.push(path.join(dir, e.name));
  }
  return out;
}

const files = walk(root);
const pages = files.map((f) => {
  const rel = '/' + path.relative(root, f).split(path.sep).join('/');
  const html = fs.readFileSync(f, 'utf8');
  const lang = (html.match(/<html[^>]*\blang="([a-zA-Z-]+)"/) || [, 'ar'])[1].toLowerCase().slice(0, 2);
  const isIndex = rel.endsWith('/index.html');
  const url = isIndex ? rel.replace(/index\.html$/, '') : rel;
  // the language-neutral key: strip the /en or /fr prefix from the URL path
  let key = url;
  for (const L of ['en', 'fr']) if (key === `/${L}/` || key.startsWith(`/${L}/`)) key = key.slice(L.length + 1) || '/';
  return { file: f, rel, url, lang, key };
});

const groups = new Map();
for (const p of pages) {
  if (!groups.has(p.key)) groups.set(p.key, new Map());
  groups.get(p.key).set(p.lang, p);
}

let changed = 0, skipped = 0;
for (const p of pages) {
  const g = groups.get(p.key);
  const lines = [];
  const langsPresent = LANGS.filter((L) => g.has(L));
  for (const L of langsPresent) lines.push(`<link rel="alternate" hreflang="${L}" href="${BASE}${g.get(L).url}">`);
  const def = g.get('ar') || g.get(langsPresent[0]);
  if (def) lines.push(`<link rel="alternate" hreflang="x-default" href="${BASE}${def.url}">`);
  if (!lines.length) { skipped++; continue; }
  const block = `<!--ay-hreflang:start-->${lines.join('')}<!--ay-hreflang:end-->`;
  let html = fs.readFileSync(p.file, 'utf8');
  // drop the previous block and any loose hreflang links, then insert the fresh block before </head>
  html = html.replace(/<!--ay-hreflang:start-->[\s\S]*?<!--ay-hreflang:end-->/g, '');
  html = html.replace(/<link[^>]+rel="alternate"[^>]+hreflang="[^"]*"[^>]*>/g, '');
  if (!html.includes('</head>')) { skipped++; continue; }
  html = html.replace('</head>', block + '</head>');
  fs.writeFileSync(p.file, html);
  changed++;
}
console.log(`hreflang: ${changed} pages written, ${skipped} skipped, ${groups.size} page groups`);
