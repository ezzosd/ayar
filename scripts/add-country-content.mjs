#!/usr/bin/env node
// Adds the country section (hallmark, tax, local unit, where to buy and sell, price differences
// between cities) to each market page, in the page's own language. Idempotent.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/country-content.json'), 'utf8'));

let added = 0, kept = 0, missing = 0;
for (const [lang, prefix] of [['ar', ''], ['en', '/en'], ['fr', '/fr']]) {
  for (const [slug, byLang] of Object.entries(data)) {
    const copy = byLang[lang];
    if (!copy) continue;
    const file = path.join(ROOT, prefix.replace(/^\//, ''), 'gold-price', slug, 'index.html');
    if (!fs.existsSync(file)) { missing++; continue; }
    let html = fs.readFileSync(file, 'utf8');
    if (html.includes('id="ay-country-local"')) { kept++; continue; }
    const dir = lang === 'ar' ? 'rtl' : 'ltr';
    const section = `<section id="ay-country-local" class="seo-country-guide" aria-label="${copy.aria}" dir="${dir}" style="margin:18px 0;padding:20px;border:1px solid var(--line);border-radius:16px;background:var(--surface)">\n`
      + `<h2>${copy.h2}</h2>\n`
      + copy.paragraphs.map((p) => `<p>${p}</p>`).join('\n')
      + `\n</section>\n\n`;
    const at = html.indexOf('<section class="seo-faq"');
    if (at === -1) { missing++; continue; }
    html = html.slice(0, at) + section + html.slice(at);
    fs.writeFileSync(file, html);
    added++;
  }
}
console.log(`country sections: ${added} added, ${kept} already there, ${missing} pages not found`);
