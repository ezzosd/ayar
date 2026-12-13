// Write /feed.xml for عيار: the twelve country price pages, newest update first.
// Prices are re-rendered every three hours, so the feed is the honest freshness signal
// a static sitemap cannot give an answer engine.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://ayargo.com';
const COUNTRIES = {
  egypt: 'مصر',
  'saudi-arabia': 'السعودية',
  uae: 'الإمارات',
  bahrain: 'البحرين',
  iraq: 'العراق',
  kuwait: 'الكويت',
  qatar: 'قطر',
  oman: 'عُمان',
  jordan: 'الأردن',
  algeria: 'الجزائر',
  morocco: 'المغرب',
  sudan: 'السودان',
};

const esc = (v) =>
  String(v == null ? '' : v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

const items = [];
for (const [slug, name] of Object.entries(COUNTRIES)) {
  const file = path.join(ROOT, 'data', slug + '-history.json');
  if (!fs.existsSync(file)) continue;
  const history = JSON.parse(fs.readFileSync(file, 'utf8'));
  const days = Object.keys(history).sort();
  const last = days[days.length - 1];
  if (!last) continue;
  const row = history[last];
  const at = row.at ? new Date(row.at) : new Date(last + 'T12:00:00Z');
  const g24 = Number(row.g24);
  const description =
    (Number.isFinite(g24) ? 'جرام الذهب عيار 24: ' + g24.toLocaleString('en-US') + ' بالعملة المحلية. ' : '') +
    'آخر تحديث ' + last + (row.updated ? ' ' + row.updated : '') + '.';
  items.push({
    title: 'سعر الذهب اليوم في ' + name,
    link: SITE + '/gold-price/' + slug + '/',
    description,
    date: at,
  });
}
items.sort((a, b) => b.date - a.date);

const now = new Date().toUTCString();
const xml = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
  '  <channel>',
  '    <title>عيار - أسعار الذهب اليوم</title>',
  '    <link>' + SITE + '/</link>',
  '    <description>أسعار الذهب والفضة والبلاتين في 12 دولة عربية، محدثة كل ثلاث ساعات.</description>',
  '    <language>ar</language>',
  '    <lastBuildDate>' + now + '</lastBuildDate>',
  '    <atom:link href="' + SITE + '/feed.xml" rel="self" type="application/rss+xml"/>',
  ...items.map((item) =>
    [
      '    <item>',
      '      <title>' + esc(item.title) + '</title>',
      '      <link>' + esc(item.link) + '</link>',
      '      <guid isPermaLink="true">' + esc(item.link) + '</guid>',
      '      <description>' + esc(item.description) + '</description>',
      '      <pubDate>' + item.date.toUTCString() + '</pubDate>',
      '    </item>',
    ].join('\n'),
  ),
  '  </channel>',
  '</rss>',
  '',
].join('\n');

fs.writeFileSync(path.join(ROOT, 'feed.xml'), xml);
console.log('feed.xml: ' + items.length + ' items');
