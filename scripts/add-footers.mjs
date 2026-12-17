#!/usr/bin/env node
// Puts the site information links (about, privacy, terms, disclaimer, contact) on every page.
// Two shapes, so each page keeps the look it already has:
//   - a page with a footer gets the link row inside that footer (same markup as the home page)
//   - a generated page with no footer gets the small footer used on the price pages
// Idempotent: a page that already links privacy and terms is left alone.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = new Set(['admin.html']);

const TEXT = {
  ar: {
    label: 'روابط معلومات الموقع',
    links: [['/about.html', 'من نحن'], ['/privacy.html', 'سياسة الخصوصية'], ['/terms.html', 'شروط الاستخدام'], ['/disclaimer.html', 'إخلاء المسؤولية'], ['/contact.html', 'اتصل بنا']],
    copy: 'عيار — جميع الحقوق محفوظة',
  },
  en: {
    label: 'Site information',
    links: [['/about.html', 'About us'], ['/privacy.html', 'Privacy policy'], ['/terms.html', 'Terms of use'], ['/disclaimer.html', 'Disclaimer'], ['/contact.html', 'Contact us']],
    copy: 'Ayar — All rights reserved',
  },
  fr: {
    label: 'Informations du site',
    links: [['/about.html', 'À propos'], ['/privacy.html', 'Politique de confidentialité'], ['/terms.html', "Conditions d'utilisation"], ['/disclaimer.html', 'Avis de non-responsabilité'], ['/contact.html', 'Contact']],
    copy: 'Ayar — Tous droits réservés',
  },
};

const CSS = '.ay-footer{margin:32px 0 0;padding-top:18px;border-top:1px solid #23262f;color:#9aa1b2;font-size:13px;text-align:center}.ay-footer nav{display:flex;flex-wrap:wrap;gap:6px 14px;justify-content:center;margin:0 0 10px}.ay-footer a{color:#e9b949}.ay-footer p{margin:0;font-size:12px}';

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name.endsWith('.html')) out.push(full);
  }
  return out;
}

function langOf(rel) {
  if (rel.startsWith('en/')) return { lang: 'en', prefix: '/en' };
  if (rel.startsWith('fr/')) return { lang: 'fr', prefix: '/fr' };
  return { lang: 'ar', prefix: '' };
}

const files = walk(ROOT);
const year = new Date().getFullYear();
let withFooter = 0, added = 0, skipped = 0;

for (const file of files) {
  const rel = path.relative(ROOT, file).split(path.sep).join('/');
  if (SKIP.has(rel)) { skipped++; continue; }
  let html = fs.readFileSync(file, 'utf8');
  if (html.includes('/privacy.html') && html.includes('/terms.html')) { skipped++; continue; }

  const { lang, prefix } = langOf(rel);
  const t = TEXT[lang];
  const links = t.links.map(([href, label]) => `<a href="${prefix}${href}">${label}</a>`);

  if (/<footer[\s>]/.test(html)) {
    // A footer exists: put the link row right under it, the way the home page does.
    const nav = `<nav class="footer-pages" aria-label="${t.label}">${links.join(' · ')}</nav>`;
    html = html.replace(/<footer([^>]*)>\n?/, (full, attrs) => `<footer${attrs}>\n    ${nav}\n`);
    withFooter++;
  } else {
    const footer = `<footer class="ay-footer">\n<nav aria-label="${t.label}">${links.join('')}</nav>\n<p>© ${year} ${t.copy}</p>\n</footer>\n`;
    if (!html.includes('</main>')) { skipped++; continue; }
    html = html.replace('</main>', footer + '</main>');
    if (html.includes('</style>') && !html.includes('.ay-footer{')) {
      html = html.replace('</style>', CSS + '</style>');
    }
    added++;
  }
  fs.writeFileSync(file, html);
}

// The link row needs a colour on the pages that do not style bare links themselves.
const LINK_CSS = '.footer-pages{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px}.footer-pages a{color:var(--gold-soft,#e9b949);text-decoration:none}.footer-pages a:hover{text-decoration:underline}';
let styled = 0;
for (const file of files) {
  const rel = path.relative(ROOT, file).split(path.sep).join('/');
  if (SKIP.has(rel)) continue;
  let html = fs.readFileSync(file, 'utf8');
  if (!html.includes('class="footer-pages"') || html.includes('.footer-pages a{')) continue;
  const at = html.lastIndexOf('</style>');
  if (at === -1) continue;
  html = html.slice(0, at) + LINK_CSS + html.slice(at);
  fs.writeFileSync(file, html);
  styled++;
}

if (!process.env.AY_SKIP_INTEGRITY) {
  const { execFileSync } = await import('child_process');
  execFileSync(process.execPath, [path.join(ROOT, 'scripts/check-html-integrity.mjs')], { stdio: 'inherit' });
}

console.log(`footers: ${added} added, ${withFooter} link rows inserted, ${styled} pages given link styling, ${skipped} left alone, ${files.length} pages scanned`);
