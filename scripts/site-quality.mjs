#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
function walk(dir,out=[]){
  for(const e of fs.readdirSync(dir,{withFileTypes:true})){
    if(e.name==='.git'||e.name==='node_modules')continue;
    const full=path.join(dir,e.name);
    if(e.isDirectory())walk(full,out);
    else if(e.name.endsWith('.html')&&e.name!=='admin.html')out.push(full);
  }
  return out;
}
let ads=0,charts=0,fresh=0,live=0,news=0;
const adPattern=/<script>\(function\(\)\{var l=0;function g\(\)\{if\(l\)return;l=1;var s=document\.createElement\("script"\);s\.async=1;s\.crossOrigin="anonymous";s\.src="https:\/\/pagead2\.googlesyndication\.com\/pagead\/js\/adsbygoogle\.js\?client=ca-pub-9728671533248107";document\.head\.appendChild\(s\);\}\["pointerdown","touchstart","keydown","scroll","wheel"\]\.forEach\(function\(e\)\{window\.addEventListener\(e,g,\{once:true,passive:true\}\);\}\);window\.__ayarAdsLoad=g;\}\)\(\);<\/script>/g;
const asyncAdPattern=/<script async src="https:\/\/pagead2\.googlesyndication\.com\/pagead\/js\/adsbygoogle\.js\?client=ca-pub-9728671533248107" crossorigin="anonymous"><\/script>/g;
// AdSense loads after the page is idle (or on the first interaction), never in the head's
// critical path. No ads are serving yet, so nothing is lost by waiting.
const adReplacement='<script>(function(){var l=0;function g(){if(l)return;l=1;var s=document.createElement("script");s.async=1;s.crossOrigin="anonymous";s.src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-9728671533248107";document.head.appendChild(s);}if("requestIdleCallback" in window){requestIdleCallback(g,{timeout:3000});}else{setTimeout(g,2200);}["pointerdown","touchstart","keydown","scroll","wheel"].forEach(function(e){window.addEventListener(e,g,{once:true,passive:true});});window.__ayarAdsLoad=g;})();</script>';
const chartPattern=/<script\s+src=["']https:\/\/unpkg\.com\/lightweight-charts@4\.2\.0\/dist\/lightweight-charts\.standalone\.production\.js["']\s+defer><\/script>/g;
const oldFresh=/function isFreshSourceTime\(value\) \{\s*return Number\.isFinite\(value\) && value <= Date\.now\(\) \+ 120000 && Date\.now\(\) - value <= FRESH_THRESHOLD;\s*\}\s*function isFreshFxTimestamp\(value\) \{ return Number\.isFinite\(value\) && value <= Date\.now\(\) \+ 120000 && Date\.now\(\) - value <= 24 \* 60 \* 60 \* 1000; \}/g;
const newFresh=[
'function isFreshSourceTime(value) {',
'    const age = Date.now() - value;',
'    const maxAge = isMarketOpen() ? FRESH_THRESHOLD : 72 * 60 * 60 * 1000;',
'    return Number.isFinite(value) && value <= Date.now() + 120000 && age >= -120000 && age <= maxAge;',
'  }',
'  function isFreshFxTimestamp(value) {',
'    const age = Date.now() - value;',
'    const maxAge = isMarketOpen() ? 24 * 60 * 60 * 1000 : 72 * 60 * 60 * 1000;',
'    return Number.isFinite(value) && value <= Date.now() + 120000 && age >= -120000 && age <= maxAge;',
'  }'
].join('\n');
const oldNewsLang = /const AR = \/\[\\u0600-\\u06FF\]\/;\s*news = \(news \|\| \[\]\)\.filter\(n => n && AR\.test\(n\.title \|\| ''\)\);/;
const badTitleFilter = String.raw`const TITLE_RE = lang === 'ar' ? /[\\u0600-\\u06FF]/ : /[A-Za-zÀ-ÖØ-öø-ÿ]/;`;
const goodTitleFilter = String.raw`const TITLE_RE = lang === 'ar' ? /[\u0600-\u06FF]/ : /[A-Za-zÀ-ÖØ-öø-ÿ]/;`;
const newNewsLang = [
  "    const lang = newsLang();",
  "    " + goodTitleFilter,
  "    news = (news || []).filter(n => n && TITLE_RE.test(n.title || ''));"
].join('\n');
const oldSafe="    const safeLink = u => { try { const x = new URL(u); return (x.protocol === 'https:' || x.protocol === 'http:') ? x.href : ''; } catch (_) { return ''; } };\n    grid.innerHTML = news.map((n, i) => {";
const newSafe=[
"    const safeLink = u => { try { const x = new URL(u); return (x.protocol === 'https:' || x.protocol === 'http:') ? x.href : ''; } catch (_) { return ''; } };",
"    const noteWords = value => new Set(String(value || '').toLocaleLowerCase().replace(/[^\\p{L}\\p{N}\\s]/gu, ' ').split(/\\s+/).filter(w => w.length > 2));",
"    const noteSimilarity = (a, b) => {",
"      const A = noteWords(a), B = noteWords(b);",
"      if (!A.size || !B.size) return 0;",
"      let common = 0; for (const word of A) if (B.has(word)) common++;",
"      return common / (A.size + B.size - common);",
"    };",
"    const seenLinks = new Set(), seenTitles = new Set(), seenNotes = [];",
"    news = (news || []).filter(n => {",
"      const href = safeLink(n && n.sourceUrl), published = newsTime(n), title = String(n && n.title || '').trim();",
"      if (!href || !title || !Number.isFinite(published) || published > Date.now() + 3600000 || Date.now() - published > 7 * 864e5) return false;",
"      const key = title.toLocaleLowerCase().replace(/[^\\p{L}\\p{N}]+/gu, ' ').trim();",
"      if (seenLinks.has(href) || seenTitles.has(key)) return false;",
"      seenLinks.add(href); seenTitles.add(key);",
"      if (n.note && seenNotes.some(previous => noteSimilarity(n.note, previous) > 0.45)) n.note = '';",
"      if (n.note) seenNotes.push(n.note);",
"      return true;",
"    }).sort((a, b) => newsTime(b) - newsTime(a));",
"    if (!news.length) { renderNewsNote(NEWS_TXT[newsLang()].none, '', ''); return; }",
"    grid.innerHTML = news.map((n, i) => {"
].join('\n');
const badNoteWords = String.raw`const noteWords = value => new Set(String(value || '').toLocaleLowerCase().replace(/[^\\p{L}\\p{N}\\s]/gu, ' ').split(/\\s+/).filter(w => w.length > 2));`;
const goodNoteWords = String.raw`const noteWords = value => new Set(String(value || '').toLocaleLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(w => w.length > 2));`;
const badTitleKey = String.raw`const key = title.toLocaleLowerCase().replace(/[^\\p{L}\\p{N}]+/gu, ' ').trim();`;
const goodTitleKey = String.raw`const key = title.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();`;
const oldFetch="    console.log('[ayar] 🌐 Fetching real spot prices…');\n\n    let metalsPayload = null;";
const newFetch="    console.log('[ayar] 🌐 Fetching real spot prices…');\n    state.goldLive = false; // cached values must not trigger alerts after a failed refresh\n\n    let metalsPayload = null;";
for(const file of walk(ROOT)){
  let html=fs.readFileSync(file,'utf8'),before=html;
  html=html.replace(adPattern,()=>{ads++;return adReplacement;}).replace(asyncAdPattern,()=>{ads++;return adReplacement;});
  html=html.replace(chartPattern,()=>{charts++;return '';});
  html=html.replace(oldFresh,()=>{fresh++;return newFresh;});
  if(html.includes(oldFetch)){html=html.replace(oldFetch,newFetch);live++;}
  if(oldNewsLang.test(html)){html=html.replace(oldNewsLang,newNewsLang);news++;}
  if(html.includes(badTitleFilter)){html=html.replace(badTitleFilter,goodTitleFilter);news++;}
  if(html.includes(oldSafe)){html=html.replace(oldSafe,newSafe);news++;}
  if(html.includes(badNoteWords)){html=html.replace(badNoteWords,goodNoteWords);news++;}
  if(html.includes(badTitleKey)){html=html.replace(badTitleKey,goodTitleKey);news++;}
  if(html!==before)fs.writeFileSync(file,html);
}
console.log(JSON.stringify({ads,charts,fresh,live,news}));
