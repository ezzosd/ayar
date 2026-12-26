// «تعليق عيار» for the English and French news pages: one short line under each
// headline, written in the page's own language, from a specific angle, and never
// reading like another line on the same page (word-set Jaccard at or under 0.25).
//
// Run: node scripts/news-intl-notes.mjs   (needs GEMINI_API_KEY; the renote
// workflow passes it from the repo secret and commits the result to a branch)
import fs from 'node:fs';
import path from 'node:path';
import { renderNewsPages } from './news-intl.mjs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const FILE = path.join(root, 'data', 'news-intl.json');
const KEY = process.env.GEMINI_API_KEY || '';
const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const LIMIT = 0.25;
const MAX = Number(process.env.NOTES_MAX || 60);

const ANGLES = {
  en: [
    'workmanship: the gap between the metal price and what the shop actually charges',
    'local supply and demand: why one market moves while another stands still',
    'the buy/sell spread: what you lose the moment you sell back',
    'pricing time: why the morning number differs from the evening one',
    'currency: how the exchange rate lands in the local price',
    'fees and taxes: the lines added on top of the metal',
    'season: wedding and holiday demand',
    'saving versus jewellery: what comes back when you sell'
  ],
  fr: [
    'la main-d’œuvre : l’écart entre le prix du métal et ce que la boutique facture vraiment',
    'l’offre et la demande locales : pourquoi un marché bouge et un autre non',
    'l’écart achat-vente : ce que vous perdez au moment de revendre',
    'le moment du prix : pourquoi le chiffre du matin diffère de celui du soir',
    'la devise : comment le taux de change arrive dans le prix local',
    'les frais et taxes : les lignes ajoutées au-dessus du métal',
    'la saison : la demande des mariages et des fêtes',
    'épargne ou bijou : ce qui revient à la revente'
  ]
};

const SYS = {
  en: `You write Ayar's one-line comment under a gold or currency news headline on an English gold-price site.
One sentence, 8 to 25 words, saying what the news means for the price of gold in the reader's pocket, from the angle you are given.
Rules: no numbers or percentages; no advice and no words like important, opportunity, should, recommend, safe haven, monitor, watch closely; end with a full stop or a question mark; write it yourself, never copy the instructions or the lines shown to you.`,
  fr: `Vous écrivez le commentaire d’une ligne d’Ayar sous un titre d’actualité sur l’or ou les devises, sur un site francophone de prix de l’or.
Une seule phrase, de 8 à 25 mots, qui dit ce que l’actualité change pour le prix de l’or dans la poche du lecteur, depuis l’angle indiqué.
Règles : aucun chiffre ni pourcentage ; aucun conseil et aucun mot comme important, opportunité, il faut, recommandé, valeur refuge, surveiller ; terminez par un point ou un point d’interrogation ; écrivez votre propre phrase, ne recopiez ni les consignes ni les lignes qu’on vous montre.`
};

const JUDGE_SYS = {
  en: `You check one line of commentary against its headline. The line must speak about the thing the headline itself is about.
Answer true only when the line names or directly addresses the headline's own subject: the forecast, the weekly move, the specific city or country, the exchange reserves, the central bank, the data release, the currency, or the market the headline names.
Answer false when the line is generic boilerplate that could sit unchanged under a different headline on the same page (making charges, exchange rates, morning versus evening quotes, taxes, wedding demand, resale spreads), when it answers a question the headline does not raise, or when it contradicts what the headline says (a headline reporting a fall answered with a line about rising demand).
A forecast headline needs a line about forecasts; a weekly-move headline needs a line about the week; a city headline needs that city.`,
  fr: `Vous vérifiez une ligne de commentaire par rapport à son titre. La ligne doit parler de ce dont le titre parle.
Répondez true seulement si la ligne nomme ou traite directement le sujet propre du titre : la prévision, la variation de la semaine, la ville ou le pays cité, les réserves de change, la banque centrale, la statistique, la devise, ou le marché nommé.
Répondez false si la ligne est une formule passe-partout qui pourrait figurer telle quelle sous un autre titre de la même page (main-d’œuvre, taux de change, cours du matin contre celui du soir, taxes, demande des mariages, écart de revente), si elle répond à une question que le titre ne pose pas, ou si elle contredit le titre (une baisse commentée par une demande qui monte).
Un titre de prévision demande une ligne sur la prévision ; un titre sur la semaine demande une ligne sur la semaine ; un titre sur une ville demande cette ville.`
};

const BANNED = {
  en: /important|opportunit|should|recommend|advice|safe haven|monitor|watch closely|attention|warrant/i,
  fr: /important|opportunit|conseil|recommand|valeur refuge|surveiller|attention|il faut/i
};

const words = t => new Set(String(t).toLowerCase().replace(/[^\p{L}\s]/gu, ' ').split(/\s+/).filter(Boolean));
function jaccard(a, b) {
  const A = words(a), B = words(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / (A.size + B.size - inter);
}
const worstWith = (t, list) => { let w = 0; for (const o of list) if (o !== t) w = Math.max(w, jaccard(t, o)); return w; };

function valid(t, lang) {
  const s = String(t || '').trim();
  if (!s) return false;
  const n = s.split(/\s+/).length;
  if (n < 8 || n > 25) return false;
  if (/[0-9]/.test(s)) return false;
  if (!/[.!?]$/.test(s)) return false;
  if (BANNED[lang].test(s)) return false;
  return true;
}

async function judge(lang, title, note) {
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: JUDGE_SYS[lang] }] },
    contents: [{ parts: [{ text: (lang === 'en' ? 'Headline: ' : 'Titre : ') + title + '\n' + (lang === 'en' ? 'Line: ' : 'Ligne : ') + note }] }],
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

async function ask(lang, title, angle, avoid) {
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: SYS[lang] }] },
    contents: [{ parts: [{ text: (lang === 'en' ? 'Headline: ' : 'Titre : ') + title +
      (lang === 'en' ? '\n\nThe line must be about the headline\'s own subject: the price, that market, the currency, supply and demand, pricing time, making charges, or the economic data in the headline.' : '\n\nLa ligne doit porter sur le sujet même du titre : le prix, ce marché, la devise, l’offre et la demande, le moment du prix, la main-d’œuvre, ou les données économiques du titre.') +
      (lang === 'en' ? '\n\nWrite from exactly this angle: ' : '\n\nÉcrivez exactement depuis cet angle : ') + angle +
      (avoid.length ? (lang === 'en' ? '\n\nDo not repeat these ideas or their wording, take a clearly different angle:\n- ' : '\n\nNe reprenez pas ces idées ni leur formulation, prenez un angle nettement différent :\n- ') + avoid.slice(-10).join('\n- ') : '') }] }],
    generationConfig: { temperature: 0.95, maxOutputTokens: 400, responseMimeType: 'application/json', responseSchema: { type: 'object', properties: { note: { type: 'string' } }, required: ['note'] } }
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
        if (out && valid(out.note, lang)) return out.note.trim();
      } catch (_) {}
      return null;
    }
    if (r.status === 429 || r.status >= 500) { await new Promise(x => setTimeout(x, 8000 * (attempt + 1))); continue; }
    throw new Error('gemini HTTP ' + r.status);
  }
  return null;
}

async function main() {
  if (!KEY) { console.error('news-intl-notes: no GEMINI_API_KEY'); process.exit(1); }
  const store = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  let made = 0, failed = 0, tried = 0;

  for (const lang of ['en', 'fr']) {
    const items = Array.isArray(store[lang]) ? store[lang] : [];
    const field = lang === 'en' ? 'noteEn' : 'noteFr';
    const have = items.map(i => i[field]).filter(Boolean);
    for (const it of items) {
      if (it[field] && worstWith(it[field], have) <= LIMIT) {
        const ok = await judge(lang, it.title || '', it[field]).catch(() => null);
        if (ok !== false) continue;
        console.log(`news-intl-notes: ${lang} off-topic | ${(it.title || '').slice(0, 45)} | ${it[field].slice(0, 45)}`);
      }
      if (tried >= MAX) break;
      tried++;
      let done = null;
      for (let attempt = 0; attempt < 5 && !done; attempt++) {
        const angle = ANGLES[lang][(tried + attempt) % ANGLES[lang].length];
        const out = await ask(lang, it.title || '', angle, have);
        if (!out) continue;
        if (worstWith(out, have) > LIMIT) continue;
        done = out;
      }
      if (done) {
        it[field] = done;
        have.push(done);
        made++;
        console.log(`news-intl-notes: ${lang} ${worstWith(done, have).toFixed(2)} | ${done.slice(0, 70)}`);
      } else {
        failed++;
        console.log(`news-intl-notes: ${lang} could not write a fresh line for ${(it.title || '').slice(0, 50)}`);
      }
      await new Promise(x => setTimeout(x, 900));
    }
    // final measure for this language
    let over = 0, max = 0;
    for (let i = 0; i < have.length; i++) for (let j = i + 1; j < have.length; j++) {
      const s = jaccard(have[i], have[j]);
      max = Math.max(max, s);
      if (s > LIMIT) over++;
    }
    console.log(`news-intl-notes: ${lang} ${have.length} lines, pairs over ${LIMIT}: ${over}, max ${max.toFixed(3)}`);
  }

  fs.writeFileSync(FILE, JSON.stringify(store, null, 1) + '\n');
  const pages = renderNewsPages(store);
  console.log(`news-intl-notes: wrote ${made}, failed ${failed}, pages ${pages}`);
}

main().catch(e => { console.error('news-intl-notes:', e.message); process.exit(1); });
