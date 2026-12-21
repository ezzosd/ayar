// Structured data the pages already earn from their visible content:
//   - FAQPage on the price pages that carry a real questions section
//   - Article on the guides that are original articles but had no Article node
// Idempotent: each block sits between markers and is rewritten in place, never duplicated.
// Run after scripts/prerender.mjs (the workflow does) so nothing it writes is lost.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SITE, ORG_ID, WEBSITE_ID } from './site-schema.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const START = '<!--ay-page-schema:start-->';
const END = '<!--ay-page-schema:end-->';

const text = (s) => s
  .replace(/<[^>]*>/g, ' ')
  .replace(/&nbsp;/g, ' ')
  .replace(/&amp;/g, '&')
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"')
  .replace(/&#39;/g, "'")
  .replace(/\s+/g, ' ')
  .trim();

const json = (data) => '<script type="application/ld+json">' + JSON.stringify(data).replace(/</g, '\\u003c') + '</script>';

function hasFullHistory() {
  try {
    return execFileSync('git', ['rev-parse', '--is-shallow-repository'], { cwd: ROOT, encoding: 'utf8' }).trim() !== 'true';
  } catch { return false; }
}
const FULL = hasFullHistory();
const gitDate = (rel, extra = []) => {
  if (!FULL) return '';
  try {
    const out = execFileSync('git', ['log', '-1', ...extra, '--format=%cs', '--', rel], { cwd: ROOT, encoding: 'utf8' }).trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(out) ? out : '';
  } catch { return ''; }
};

function readBlock(html) {
  const a = html.indexOf(START);
  if (a === -1) return null;
  const b = html.indexOf(END, a);
  if (b === -1) return null;
  return html.slice(a + START.length, b);
}

function writeBlock(html, inner) {
  const block = START + inner + END;
  const a = html.indexOf(START);
  if (a !== -1) {
    const b = html.indexOf(END, a);
    if (b !== -1) return html.slice(0, a) + block + html.slice(b + END.length);
  }
  const at = html.indexOf('</head>');
  return at === -1 ? html : html.slice(0, at) + block + html.slice(at);
}

function langOf(html) {
  const m = html.match(/<html[^>]*\blang="([a-z-]+)"/i);
  return m ? m[1] : 'ar';
}
function canonicalOf(html) {
  const m = html.match(/<link rel="canonical" href="([^"]+)"/);
  return m ? m[1] : '';
}

function faqNodes(html) {
  const section = html.match(/<section class="seo-faq"[\s\S]*?<\/section>/);
  if (!section) return null;
  const items = [];
  const re = /<details>\s*<summary>([\s\S]*?)<\/summary>\s*<p>([\s\S]*?)<\/p>\s*<\/details>/g;
  let m;
  while ((m = re.exec(section[0]))) {
    const q = text(m[1]);
    const a = text(m[2]);
    if (q && a) items.push({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } });
  }
  return items.length ? items : null;
}

const files = [];
function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['.git', 'node_modules', 'scripts', 'data', 'assets'].includes(e.name)) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full);
    else if (e.name.endsWith('.html')) files.push(full);
  }
}
walk(ROOT);

let faq = 0, article = 0;
const problems = [];
for (const file of files) {
  const rel = path.relative(ROOT, file).split(path.sep).join('/');
  if (rel === 'admin.html' || rel === '404.html') continue;
  let html = fs.readFileSync(file, 'utf8');
  const before = html;
  const lang = langOf(html);
  const canonical = canonicalOf(html);
  const isGuide = /^guides\/[^/]+\/index\.html$/.test(rel);
  const blocks = [];

  // 1) FAQPage: only where the page really shows questions and answers.
  const qs = faqNodes(html);
  if (qs) {
    blocks.push(json({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      '@id': canonical + '#faq',
      url: canonical,
      inLanguage: lang,
      isPartOf: { '@id': WEBSITE_ID },
      publisher: { '@id': ORG_ID },
      mainEntity: qs,
    }));
    faq++;
  }

  // 2) Article: the guides, unless the page already declares one itself.
  const declared = /"@type"\s*:\s*"(?:Article|NewsArticle|BlogPosting)"/.test(readBlock(html) || '') ||
    [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
      .some((m) => /"@type"\s*:\s*"(?:Article|NewsArticle|BlogPosting)"/.test(m[1]));
  if (isGuide && !declared) {
    const published = gitDate(rel, ['--diff-filter=A']);
    const modified = gitDate(rel) || published;
    if (published) {
      const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
      const title = html.match(/<title>([\s\S]*?)<\/title>/);
      const desc = html.match(/<meta name="description" content="([^"]*)"/);
      const headline = text((h1 && h1[1]) || (title && title[1].split('|')[0]) || '');
      blocks.push(json({
        '@context': 'https://schema.org',
        '@type': 'Article',
        '@id': canonical + '#article',
        headline,
        description: desc ? text(desc[1]) : undefined,
        inLanguage: lang,
        url: canonical,
        mainEntityOfPage: { '@type': 'WebPage', '@id': canonical },
        isPartOf: { '@id': WEBSITE_ID },
        author: { '@id': ORG_ID },
        publisher: { '@id': ORG_ID },
        datePublished: published,
        dateModified: modified || published,
      }));
      article++;
    }
  }

  if (!blocks.length) continue;
  html = writeBlock(html, blocks.join(''));
  if (html !== before) fs.writeFileSync(file, html);
}

console.log(`page schema: FAQPage on ${faq} pages, Article on ${article} guides${FULL ? '' : ' (shallow clone: guide dates skipped)'}`);
