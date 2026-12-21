// Translates the news headlines once, at fetch time, and stores ar/en/fr in
// data/news-i18n.json. The English and French pages read that file, so a
// headline is translated a single time and never per visitor. No paid service.
// Run: node scripts/news-i18n.mjs   (also imported by scripts/prerender.mjs)
import fs from 'node:fs';
import path from 'node:path';
import { makeNote } from './news-notes.mjs';

const WK = 'https://ayar-proxy.ezzoabdo17.workers.dev';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const FILE = path.join(root, 'data', 'news-i18n.json');
const KEEP_DAYS = 14, MAX_ITEMS = 300;
const NOTES_MAX = Number(process.env.NOTES_MAX || 100); // cap AI calls per run

// The outlets' own names as each outlet writes them, so the English and French
// pages carry no Arabic script. An unknown outlet keeps its name unchanged.
const SOURCE = {
  'اليوم السابع': { en: 'Youm7', fr: 'Youm7' },
  'سكاي نيوز عربية': { en: 'Sky News Arabia', fr: 'Sky News Arabia' },
  'Investing.com': { en: 'Investing.com', fr: 'Investing.com' }
};

const TAG = {
  'الذهب': { en: 'Gold', fr: 'Or' },
  'العملات': { en: 'Currencies', fr: 'Devises' },
  'اقتصاد': { en: 'Economy', fr: 'Économie' },
  'أخبار': { en: 'News', fr: 'News' }
};

export function newsKey(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(16);
}

const AR = /[\u0600-\u06FF]/;

// Egyptian news says "الجنيه" for the Egyptian pound; without the qualifier the
// French engine renders it as "livre sterling", which is a different currency.
function preprocess(t) {
  return String(t).replace(/الجنيه(?!\s*الإسترليني)/g, 'الجنيه المصري');
}

const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; ayar-news/1.0)' };

// Free engines, tried in order. No key, no paid tier.
async function engineGtx(t, tl) {
  const u = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=ar&tl=' + tl +
    '&dt=t&q=' + encodeURIComponent(t);
  const r = await fetch(u, { headers: UA });
  if (!r.ok) throw new Error('gtx HTTP ' + r.status);
  const j = await r.json();
  return (j[0] || []).map(s => s[0]).join('').trim();
}
async function engineClients5(t, tl) {
  const u = 'https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=ar&tl=' + tl + '&q=' + encodeURIComponent(t);
  const r = await fetch(u, { headers: UA });
  if (!r.ok) throw new Error('clients5 HTTP ' + r.status);
  const j = await r.json();
  const v = Array.isArray(j) ? j[0] : j;
  return String(typeof v === 'string' ? v : (Array.isArray(v) ? v[0] : '') || '').trim();
}
async function engineMyMemory(t, tl) {
  const u = 'https://api.mymemory.translated.net/get?q=' + encodeURIComponent(t) + '&langpair=ar|' + tl;
  const r = await fetch(u, { headers: UA });
  if (!r.ok) throw new Error('mymemory HTTP ' + r.status);
  const j = await r.json();
  return String((j && j.responseData && j.responseData.translatedText) || '').trim();
}

async function translate(text, tl) {
  const src = preprocess(text);
  let last = '';
  for (const engine of [engineGtx, engineClients5, engineMyMemory]) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const out = await engine(src, tl);
        if (out && !AR.test(out)) return out;
        last = 'empty or untranslated result';
        break;
      } catch (e) {
        last = e.message;
        if (/429|5\d\d/.test(e.message)) await new Promise(r => setTimeout(r, 1500 * (attempt + 1)));
        else break;
      }
    }
  }
  throw new Error(last || 'translation failed');
}

const GEMINI_KEY = process.env.GEMINI_API_KEY || '';
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const GEMINI_SYS = `أنت محرر في «عيار»، موقع عربي لأسعار الذهب والفضة في 12 سوقًا عربيًا.
مهمتك: تعليق أصلي قصير على خبر، يضيف قيمة لقارئ يتابع أسعار الذهب والعملات.
لكل خبر اكتب ثلاث نسخ من نفس المعنى: عربية وإنجليزية وفرنسية، كل واحدة بلغتها الطبيعية.
قواعد صارمة:
- كل نسخة جملة واحدة من 10 إلى 20 كلمة.
- ممنوع أي رقم أو نسبة أو تاريخ أو توقع سعري.
- ممنوع إعادة صياغة العنوان أو تكرار كلماته.
- ممنوع النصح بالشراء أو البيع، وممنوع وصف الخبر بأنه مهم أو فرصة.
- ممنوع أي سبب غير مذكور في الخبر.
- ممنوع الكلام الفارغ: لا تكتب «يستوجب مراقبة» أو «يستدعي متابعة» أو «يوجه الأنظار» أو «مشهد» أو «يعكس». كل جملة لازم تشرح آلية ملموسة: ما الذي يحدد السعر فعليًا، أو ما الفرق الذي يدفعه المشتري، أو ما الشرط الذي يغيّر الصورة.
أمثلة على الأسلوب المطلوب (لا تنسخها):
«المصنعية والرسوم المحلية هي الفارق بين سعر الأوقية وسعر الجرام في المحلات، ولهذا يختلف السعر بين محل وآخر.»
«قرار الفائدة يحدد عائد البديل الآمن، وعادة يتحرك الطلب على الذهب في الاتجاه المعاكس.»
أخرج JSON فقط بالشكل: {"ar":"...","en":"...","fr":"..."}`;

const ANGLES = [
  'المصنعية: الفرق بين سعر المعدن وما تدفعه فعلاً في المحل',
  'العرض والطلب المحلي: لماذا يتحرك سوق بلد دون غيره',
  'فارق البيع والشراء: ما تخسره عند إعادة البيع',
  'توقيت التسعير: لماذا يختلف رقم الصباح عن المساء',
  'العملة: أثر سعر الصرف على السعر المحلي',
  'الرسوم والضرائب: البنود التي تُضاف فوق المعدن',
  'الموسم: الطلب في مواسم الأعراس والأعياد',
  'الادخار مقابل الزينة: ما يعود عند البيع وما لا يعود'
];

const BANNED = {
  ar: /بالغ الأهمية|من المهم|فرصة|ينصح|يُنصح|ننصح|الأفضل|ملاذ استراتيجي|البورصة العالمية|مراقبة|متابعة|يستوجب|يستدعي|يوجه الأنظار|مشهد|يعكس|أنظار/,
  en: /important|opportunit|should|recommend|advice|safe haven|monitor|watch closely|warrants|warrant|attention/i,
  fr: /important|occasion|devriez|recommand|conseil|surveill|attentio|exige de suivre/i
};

// Reject an AI line that is empty, truncated, numeric, advisory or a restatement.
function validNote(t, lang) {
  const s = String(t || '').trim();
  if (!s) return false;
  const words = s.split(/\s+/).length;
  if (words < 8 || words > 25) return false;
  if (/[0-9\u0660-\u0669\u06F0-\u06F9]/.test(s)) return false;
  if (!/[.؟!]$/.test(s)) return false;
  if (BANNED[lang] && BANNED[lang].test(s)) return false;
  return true;
}

const words = t => new Set(String(t).toLowerCase().replace(/[^\p{L}\s]/gu, ' ').split(/\s+/).filter(Boolean));
function tooSimilar(t, list) {
  const a = words(t);
  if (!a.size) return false;
  for (const b of list) {
    const B = words(b);
    let inter = 0;
    for (const w of a) if (B.has(w)) inter++;
    if (inter / (a.size + B.size - inter) > 0.25) return true;
  }
  return false;
}

async function aiNote(item, avoid, angle) {
  if (!GEMINI_KEY) return null;
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: GEMINI_SYS }] },
    contents: [{ parts: [{ text: 'الخبر: ' + item.title +
      (angle ? '\n\nاكتب من هذه الزاوية تحديدًا: ' + angle : '') +
      (avoid && avoid.length ? '\n\nلا تكرر هذه الأفكار ولا صياغتها، ابحث عن زاوية مختلفة تمامًا:\n- ' + avoid.slice(-8).join('\n- ') : '') }] }],
    generationConfig: { temperature: 0.8, maxOutputTokens: 700, responseMimeType: 'application/json' }
  });
  let r = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + GEMINI_MODEL + ':generateContent', {
      method: 'POST',
      headers: { 'x-goog-api-key': GEMINI_KEY, 'Content-Type': 'application/json' },
      body
    });
    if (r.ok) break;
    if (r.status === 429 || r.status >= 500) await new Promise(res => setTimeout(res, 10000 * (attempt + 1)));
    else break;
  }
  if (!r.ok) throw new Error('gemini HTTP ' + r.status);
  const j = await r.json();
  const txt = ((j.candidates || [])[0] || {}).content?.parts?.map(p => p.text || '').join('') || '';
  let out = null;
  try { out = JSON.parse(txt.replace(/^```json\s*|```$/g, '').trim()); } catch (_) { return null; }
  if (!out || !validNote(out.ar, 'ar') || !validNote(out.en, 'en') || !validNote(out.fr, 'fr')) return null;
  if (avoid && tooSimilar(out.ar, avoid)) return null;
  return { noteAr: out.ar.trim(), noteEn: out.en.trim(), noteFr: out.fr.trim() };
}

async function main() {
  let items = [];
  try {
    const r = await fetch(WK + '/api/news', { headers: { 'User-Agent': 'ayar-news/1.0' } });
    if (!r.ok) throw new Error('news HTTP ' + r.status);
    const j = await r.json();
    items = (Array.isArray(j) ? j : j.items || []).filter(x => x && x.title && /^https?:\/\//.test(x.sourceUrl || ''));
  } catch (e) {
    console.error('news-i18n: could not read the news feed:', e.message);
    return { translated: 0, total: 0, kept: 0 };
  }

  let store = { generatedAt: null, items: {} };
  try { store = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (_) {}
  if (!store || typeof store.items !== 'object' || !store.items) store = { generatedAt: null, items: {} };

  const usage = {};
  const cutoff = Date.now() - KEEP_DAYS * 864e5;
  const next = {};
  for (const [k, v] of Object.entries(store.items)) {
    const t = Date.parse(v.publishedAt || '');
    if (isFinite(t) && t < cutoff) continue;
    next[k] = v;
  }

  let translated = 0, failed = 0;
  for (const it of items) {
    const key = newsKey(it.sourceUrl);
    const have = next[key];
    const src = SOURCE[it.source] || null;
    if (have && have.en && have.fr) {
      have.sourceEn = have.sourceEn || (src ? src.en : it.source || '');
      have.sourceFr = have.sourceFr || (src ? src.fr : it.source || '');
      if (!have.noteAr || !have.noteEn || !have.noteFr) Object.assign(have, makeNote(it, usage));
      continue;
    }
    try {
      const en = await translate(it.title, 'en');
      const fr = await translate(it.title, 'fr');
      const tag = TAG[it.tag] || null;
      let note = { noteAr: '', noteEn: '', noteFr: '' }, noteSource = 'library';
      try {
        const ai = await aiNote(it);
        if (ai) { note = ai; noteSource = 'ai'; }
      } catch (e) {
        console.error('news-i18n: AI note unavailable (' + e.message + '), using the library line');
      }
      if (!note.noteAr) note = makeNote(it, usage);
      next[key] = {
        ar: it.title, en, fr, ...note, noteSource,
        tagAr: it.tag || '', tagEn: tag ? tag.en : '', tagFr: tag ? tag.fr : '',
        source: it.source || '', sourceEn: src ? src.en : (it.source || ''), sourceFr: src ? src.fr : (it.source || ''),
        sourceUrl: it.sourceUrl, publishedAt: it.publishedAt || ''
      };
      translated++;
    } catch (e) {
      failed++;
      console.error('news-i18n: skipped one headline (' + e.message + ')');
    }
    await new Promise(r => setTimeout(r, 250));
  }

  // Notes: an AI line per headline when the model answers, with the library as
  // the fallback for anything the model refuses, truncates or writes too vaguely.
  const usedNotes = Object.values(next).map(v => v.noteAr).filter(Boolean);
  let aiTried = 0;
  for (const v of Object.values(next)) {
    // A note written by hand is final: the generator must not overwrite it.
    if ((v.noteSource === 'ai' || v.noteSource === 'edited') && v.noteAr && v.noteEn && v.noteFr) continue;
    if (aiTried >= NOTES_MAX) break;
    aiTried++;
    let done = false;
    if (GEMINI_KEY) {
      try {
        const ai = await aiNote({ title: v.ar }, usedNotes, ANGLES[aiTried % ANGLES.length]);
        if (ai) { Object.assign(v, ai); v.noteSource = 'ai'; usedNotes.push(ai.noteAr); done = true; }
      } catch (e) {
        console.error('news-i18n: AI note unavailable (' + e.message + '), using the library line');
      }
    }
    if (!done) {
      if (!(v.noteAr && v.noteEn && v.noteFr)) Object.assign(v, makeNote({ title: v.ar, tag: v.tagAr, sourceUrl: v.sourceUrl }, usage));
      v.noteSource = v.noteSource || 'library';
    }
    if (GEMINI_KEY) await new Promise(res => setTimeout(res, 1000));
  }

  for (const v of Object.values(next)) if (v.noteAr && !v.noteSource) v.noteSource = 'library';

  const keys = Object.keys(next);
  if (keys.length > MAX_ITEMS) {
    keys.sort((a, b) => Date.parse(next[b].publishedAt || 0) - Date.parse(next[a].publishedAt || 0));
    for (const k of keys.slice(MAX_ITEMS)) delete next[k];
  }

  store.generatedAt = new Date().toISOString();
  store.notesV = 5;
  store.items = next;
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const body = JSON.stringify(store, null, 1);
  let old = null;
  try { old = fs.readFileSync(FILE, 'utf8'); } catch (_) {}
  if (old !== body) fs.writeFileSync(FILE, body + '\n');
  const kept = Object.keys(next).length;
  const ready = Object.values(next).filter(v => v.en && v.fr).length;
  const aiCount = Object.values(next).filter(v => v.noteSource === 'ai').length;
  console.log(`news-i18n: ${items.length} headlines in feed, ${translated} newly translated, ${failed} failed, ${ready} bilingual of ${kept} stored, notes ai=${aiCount} library=${kept - aiCount}`);
  return { translated, failed, total: items.length, kept, ready };
}

if (process.argv[1] && process.argv[1].endsWith('news-i18n.mjs')) {
  main().catch(e => { console.error('news-i18n:', e.message); process.exit(0); });
}
export { main as runNewsI18n };
