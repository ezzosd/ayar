// Rewrites the site-wide byline: one short line, the real review date, and a link to the
// editorial policy. The old byline repeated the same three sentences on 90+ pages and
// carried a hard-coded date that had gone stale (21 December while pages rebuilt daily).
//
// The date comes from the page itself: the live "last updated" line that prerender writes
// into price pages, otherwise the date of the file's last commit.
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

const root = path.resolve(process.argv[2] || '.');
const SKIP = new Set(['node_modules', '.git', '_preview', 'assets', 'data', 'scripts', '.github']);

const MONTHS = {
  ar: ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  fr: ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'],
};

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!SKIP.has(e.name)) walk(path.join(dir, e.name), out); }
    else if (e.name.endsWith('.html')) out.push(path.join(dir, e.name));
  }
  return out;
}

function gitDate(rel) {
  try {
    const out = execFileSync('git', ['log', '-1', '--format=%cs', '--', rel], { cwd: root, encoding: 'utf8' }).trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(out) ? out : '';
  } catch { return ''; }
}

function pageDate(html, rel) {
  const live = html.match(/(\d{4})\/(\d{1,2})\/(\d{1,2})/);
  if (live) return `${live[1]}-${String(live[2]).padStart(2, '0')}-${String(live[3]).padStart(2, '0')}`;
  return gitDate(rel);
}

function fmt(iso, L) {
  const [y, m, d] = iso.split('-').map(Number);
  const name = MONTHS[L][m - 1];
  return L === 'en' ? `${d} ${name} ${y}` : L === 'fr' ? `${d} ${name} ${y}` : `${d} ${name} ${y}`;
}

const COPY = {
  ar: (date) => `يكتبه فريق تحرير عيار من بيانات السوق المعلنة، ولا يقدّم توصيات شراء أو بيع. آخر مراجعة تحريرية: ${date}. <a href="/editorial.html" style="color:inherit;text-decoration:underline">سياسة التحرير والتصحيح</a> · <a href="/about.html" style="color:inherit;text-decoration:underline">من يكتب عيار</a>`,
  en: (date) => `Written by the Ayar editorial team from published market data; it gives no buying or selling advice. Last editorial review: ${date}. <a href="/en/editorial.html" style="color:inherit;text-decoration:underline">Editorial policy</a> · <a href="/en/about.html" style="color:inherit;text-decoration:underline">Who writes Ayar</a>`,
  fr: (date) => `Rédigé par l’équipe éditoriale d’Ayar à partir des données publiées du marché ; aucune recommandation d’achat ou de vente. Dernière révision éditoriale : ${date}. <a href="/fr/about.html" style="color:inherit;text-decoration:underline">Qui écrit Ayar</a>`,
};

let changed = 0, kept = 0, skipped = 0;
for (const file of walk(root)) {
  const rel = path.relative(root, file).split(path.sep).join('/');
  let html = fs.readFileSync(file, 'utf8');
  const m = html.match(/<p class="byline"[^>]*>([\s\S]*?)<\/p>/);
  if (!m) { skipped++; continue; }
  const lang = (html.match(/<html[^>]*\blang="([a-zA-Z-]+)"/) || [, 'ar'])[1].toLowerCase().slice(0, 2);
  const L = COPY[lang] ? lang : 'ar';
  const iso = pageDate(html, rel);
  if (!iso) { skipped++; continue; }
  const fresh = `<p class="byline"${m[0].slice(m[0].indexOf('style=') > -1 ? m[0].indexOf(' style') : 3).split('>')[0]}${COPY[L](fmt(iso, L))}</p>`;
  const rebuilt = `<p class="byline" style="font-size:12.5px;line-height:1.8;color:#9aa1b2;margin:22px 0 0;border-top:1px solid #242a3d;padding-top:12px">${COPY[L](fmt(iso, L))}</p>`;
  if (html.includes(rebuilt)) { kept++; continue; }
  html = html.replace(m[0], () => rebuilt);
  fs.writeFileSync(file, html);
  changed++;
}
console.log(`byline: ${changed} rewritten, ${kept} already current, ${skipped} pages without a byline`);
