// Re-generates only the «تعليق عيار» notes that read too much like another note
// on the same page. Nothing else in data/news-i18n.json is touched.
//
// The bar is the user's: no two notes above 0.25 similarity (word-set Jaccard),
// and each one written from a different angle (workmanship, supply and demand,
// the buy/sell spread, pricing time, currency, fees, season, saving vs jewellery).
//
// Run: node scripts/renote.mjs        (needs GEMINI_API_KEY; the renote workflow
// passes it from the repo secret and commits the result to a branch)
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const FILE = path.join(root, 'data', 'news-i18n.json');
const KEY = process.env.GEMINI_API_KEY || '';
const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const LIMIT = 0.25;
const MAX_ITEMS = Number(process.env.RENOTE_MAX || 40);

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

const SYS = `أنت محرر في «عيار»، موقع عربي لأسعار الذهب. تكتب «تعليق عيار»: سطر واحد قصير (من 8 إلى 25 كلمة) يشرح للقارئ العادي ما الذي يعنيه الخبر بالنسبة لسعر الذهب في جيبه، من زاوية محددة.
قواعد صارمة:
- لا تكرر أرقامًا أو نسبًا من الخبر ولا من غيره.
- لا نصائح ولا توصيات ولا كلمات مثل: بالغ الأهمية، من المهم، فرصة، ينصح، الأفضل، ملاذ استراتيجي، البورصة العالمية، مراقبة، متابعة، يستوجب، يستدعي، يوجه الأنظار، مشهد، يعكس، أنظار.
- جملة واحدة تنتهي بنقطة أو علامة استفهام أو تعجب، بلا أرقام.
- كل تعليق يختلف عن غيره في الزاوية والصياغة.
- اكتب صياغتك أنت. لا تنسخ أي جملة من التعليمات أو من التعليقات المعروضة عليك، ولا تعيد تركيبها بكلمات مرادفة.
أخرج JSON فقط بالشكل: {"ar":"...","en":"...","fr":"..."}`;

const BANNED = {
  ar: /بالغ الأهمية|من المهم|فرصة|ينصح|يُنصح|ننصح|الأفضل|ملاذ استراتيجي|البورصة العالمية|مراقبة|متابعة|يستوجب|يستدعي|يوجه الأنظار|مشهد|يعكس|أنظار/,
  en: /important|opportunit|should|recommend|advice|safe haven|monitor|watch closely|warrants|attention/i,
  fr: /important|opportunit|conseil|recommand|valeur refuge|surveiller|attention/i
};

const words = t => new Set(String(t).toLowerCase().replace(/[^\p{L}\s]/gu, ' ').split(/\s+/).filter(Boolean));
function jaccard(a, b) {
  const A = words(a), B = words(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / (A.size + B.size - inter);
}
const worstWith = (t, list) => {
  let worst = 0;
  for (const o of list) if (o !== t) worst = Math.max(worst, jaccard(t, o));
  return worst;
};

function valid(t, lang) {
  const s = String(t || '').trim();
  if (!s) return false;
  const n = s.split(/\s+/).length;
  if (n < 8 || n > 25) return false;
  if (/[0-9\u0660-\u0669\u06F0-\u06F9]/.test(s)) return false;
  if (!/[.؟!]$/.test(s)) return false;
  if (BANNED[lang] && BANNED[lang].test(s)) return false;
  return true;
}

async function ask(title, angle, avoid) {
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: SYS }] },
    contents: [{ parts: [{ text: 'الخبر: ' + title +
      '\n\nالتعليق لازم يتكلم عن موضوع الخبر نفسه: السعر أو السوق أو العملة أو العرض والطلب أو التوقيت أو المصنعية أو البيانات الاقتصادية اللي في الخبر.' +
      (angle ? '\n\nاكتب من هذه الزاوية تحديدًا: ' + angle : '') +
      (avoid.length ? '\n\nلا تكرر هذه الأفكار ولا صياغتها، ابحث عن زاوية مختلفة تمامًا:\n- ' + avoid.slice(-10).join('\n- ') : '') }] }],
    generationConfig: { temperature: 0.95, maxOutputTokens: 700, responseMimeType: 'application/json' }
  });
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: 'POST', headers: { 'x-goog-api-key': KEY, 'Content-Type': 'application/json' }, body
    });
    if (r.ok) {
      const j = await r.json();
      const txt = ((j.candidates || [])[0] || {}).content?.parts?.map(p => p.text || '').join('') || '';
      try {
        const out = JSON.parse(txt.replace(/^```json\s*|```$/g, '').trim());
        if (out && valid(out.ar, 'ar') && valid(out.en, 'en') && valid(out.fr, 'fr')) return out;
      } catch (_) {}
      return null;
    }
    if (r.status === 429 || r.status >= 500) { await new Promise(x => setTimeout(x, 8000 * (attempt + 1))); continue; }
    throw new Error('gemini HTTP ' + r.status);
  }
  return null;
}

const JUDGE_SYS = `أنت محرر في «عيار». عندك عنوان خبر وتعليق مكتوب تحته. المطلوب: هل التعليق بيتكلم عن موضوع الخبر نفسه؟
موضوع الخبر ممكن يكون: سعر الذهب، سوق معين، عملة أو سعر صرف، عرض وطلب، توقيت تسعير، مصنعية أو رسوم، بيانات اقتصادية زي التضخم أو الفائدة.
لو التعليق عن حاجة ملهاش علاقة بموضوع الخبر (مثلاً الخبر عن الدينار الكويتي والتعليق عن إعادة بيع الحلي، أو الخبر عن التضخم والتعليق عن القطع كثيرة التفاصيل)، ارجع relevant=false.
لو التعليق بيشرح أثر الخبر على سعر الذهب أو على القارئ في سياق الخبر نفسه، ارجع relevant=true.
أخرج JSON فقط: {"relevant":true|false}`;

async function judge(title, note) {
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: JUDGE_SYS }] },
    contents: [{ parts: [{ text: 'الخبر: ' + title + '\nالتعليق: ' + note }] }],
    generationConfig: { temperature: 0.2, maxOutputTokens: 200, responseMimeType: 'application/json',
      responseSchema: { type: 'object', properties: { relevant: { type: 'boolean' } }, required: ['relevant'] } }
  });
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: 'POST', headers: { 'x-goog-api-key': KEY, 'Content-Type': 'application/json' }, body
    });
    if (r.ok) {
      const j = await r.json();
      const txt = ((j.candidates || [])[0] || {}).content?.parts?.map(p => p.text || '').join('') || '';
      try { const out = JSON.parse(txt.replace(/^```json\s*|```$/g, '').trim()); if (typeof out.relevant === 'boolean') return out.relevant; } catch (_) {}
      return null;
    }
    if (r.status === 429 || r.status >= 500) { await new Promise(x => setTimeout(x, 8000 * (attempt + 1))); continue; }
    throw new Error('gemini HTTP ' + r.status);
  }
  return null;
}

async function main() {
  if (!KEY) { console.error('renote: no GEMINI_API_KEY'); process.exit(1); }
  const store = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  const items = store.items || {};
  const ONLY0 = (process.env.RENOTE_ONLY || '').split('|').map(x => x.trim()).filter(Boolean);
  // Normally only notes that already exist are revisited; when headlines are
  // named, a headline with no note at all is included so it can be filled in.
  const entries = Object.entries(items).filter(([, v]) => v && (v.noteAr || (ONLY0.length && ONLY0.some(t => (v.ar || '').includes(t)))));
  for (const [, v] of entries) if (!v.noteAr) v.noteAr = '';
  console.log('renote: ' + entries.length + ' notes on the page');

  // notes that drifted off their own headline come first, then the ones that
  // share too much wording with another note
  const offTopic = new Set();
  const ONLY = (process.env.RENOTE_ONLY || '').split('|').map(x => x.trim()).filter(Boolean);
  if (ONLY.length) {
    for (const [k, v] of entries) if (ONLY.some(t => (v.ar || '').includes(t))) { offTopic.add(k); console.log('renote: asked for | ' + (v.ar || '').slice(0, 55)); }
    console.log('renote: ' + offTopic.size + ' notes picked by name');
  } else if (process.env.RELEVANCE !== '0') {
    for (const [k, v] of entries) {
      const ok = await judge(v.ar || '', v.noteAr).catch(() => null);
      if (ok === false) { offTopic.add(k); console.log('renote: off-topic | ' + (v.ar || '').slice(0, 50) + ' | ' + v.noteAr.slice(0, 55)); }
      await new Promise(x => setTimeout(x, 400));
    }
    console.log('renote: ' + offTopic.size + ' notes off their own headline');
  }

  const bad = new Map();
  for (const [k, v] of entries) {
    for (const [k2, v2] of entries) {
      if (k === k2) continue;
      const s = jaccard(v.noteAr, v2.noteAr);
      if (s > LIMIT) bad.set(k, Math.max(bad.get(k) || 0, s));
    }
  }
  for (const k of offTopic) if (!bad.has(k)) bad.set(k, 1);
  const order = [...bad.entries()].sort((a, b) => b[1] - a[1]);
  console.log('renote: ' + order.length + ' notes over ' + LIMIT + ', worst ' + (order[0] ? order[0][1].toFixed(2) : '-'));

  let fixed = 0, kept = 0, angle = 0;
  const touched = new Set(order.map(([k]) => k));
  for (const [k, worst] of order.slice(0, MAX_ITEMS)) {
    const v = items[k];
    // avoid list: every note that is not being rewritten, plus what we already wrote
    const avoid = entries.filter(([k2]) => !touched.has(k2)).map(([, v2]) => v2.noteAr);
    let done = null;
    // If the nearest note already talks about workmanship, do not go there again.
    const near = entries.filter(([k2]) => k2 !== k).map(([, v2]) => [jaccard(v.noteAr, v2.noteAr), v2.noteAr]).sort((x, y) => y[0] - x[0])[0];
    const taken = near && /مصنعي|الفرق بين سعر المعدن/.test(near[1]) ? /مصنعي|الصنعة/ : null;
    const CUR = /(دولار|يورو|ريال|دينار|جنيه|درهم|ليرة|سعر الصرف|العملة)/;
    for (let attempt = 0; attempt < 6 && !done; attempt++) {
      let a;
      if (ONLY.length) { const pool = CUR.test(v.ar || '') ? [ANGLES[4], ANGLES[3], ANGLES[1]] : ANGLES; a = pool[(angle++) % pool.length]; }
      else a = ANGLES[(angle++) % ANGLES.length];
      if (taken && taken.test(a)) { a = ANGLES[(angle++) % ANGLES.length]; if (taken.test(a)) a = ANGLES[(angle++) % ANGLES.length]; }
      if (taken && taken.test(a)) continue;
      const out = await ask(v.ar || '', a, avoid.concat(done ? [done.noteAr] : []));
      if (!out) continue;
      if (worstWith(out.ar, avoid) > LIMIT) continue;
      if (ONLY.length && v.noteAr) { const ok = await judge(v.ar || '', out.ar).catch(() => null); if (ok === false) { console.log('renote: rejected a line that drifted again'); continue; } }
      done = out;
    }
    if (done) {
      v.noteAr = done.ar.trim(); v.noteEn = done.en.trim(); v.noteFr = done.fr.trim();
      v.noteSource = 'ai'; v.noteAngle = true;
      fixed++;
      console.log('renote: fixed ' + worst.toFixed(2) + ' -> ' + worstWith(v.noteAr, avoid).toFixed(2) + ' | ' + v.noteAr.slice(0, 60));
    } else {
      kept++;
      console.log('renote: kept the old note for ' + k + ' (' + worst.toFixed(2) + ')');
    }
    await new Promise(x => setTimeout(x, 900));
  }

  // final measure over the whole page
  let maxPair = 0, over = 0;
  for (let i = 0; i < entries.length; i++) for (let j = i + 1; j < entries.length; j++) {
    const s = jaccard(entries[i][1].noteAr, entries[j][1].noteAr);
    maxPair = Math.max(maxPair, s);
    if (s > LIMIT) over++;
  }
  console.log('renote: rewritten ' + fixed + ', left ' + kept + ' | pairs over ' + LIMIT + ': ' + over + ', max ' + maxPair.toFixed(3));

  fs.writeFileSync(FILE, JSON.stringify(store, null, 1) + '\n');
}

main().catch(e => { console.error('renote:', e.message); process.exit(1); });
