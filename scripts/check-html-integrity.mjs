#!/usr/bin/env node
// Refuses to ship a page whose markup is broken: every <script> must be closed, there must be
// exactly one </body>, and the file must end with </html>. A stray </body> or an extra
// </script> means a replacement string was expanded by String.replace ($' or $&) and the rest
// of the document got pasted into the page.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name.endsWith('.html')) out.push(full);
  }
  return out;
}

const problems = [];
for (const file of walk(ROOT)) {
  const rel = path.relative(ROOT, file).split(path.sep).join('/');
  const html = fs.readFileSync(file, 'utf8');
  const open = (html.match(/<script\b/gi) || []).length;
  const close = (html.match(/<\/script>/gi) || []).length;
  const bodies = (html.match(/<\/body>/gi) || []).length;
  if (open !== close) problems.push(`${rel}: ${open} <script> vs ${close} </script>`);
  if (bodies !== 1) problems.push(`${rel}: ${bodies} </body>`);
  if (!html.trimEnd().endsWith('</html>')) problems.push(`${rel}: does not end with </html>`);
}

if (problems.length) {
  console.error(`broken markup in ${problems.length} place(s):`);
  for (const p of problems.slice(0, 40)) console.error('  ' + p);
  process.exit(1);
}
console.log('html integrity: every page balanced');
