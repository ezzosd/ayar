// Cookie-consent banner + Google consent-mode defaults.
// Adds one head block (consent defaults, before the AdSense tag) and one body block
// (the banner itself) to every page. Idempotent: markers guard both blocks.
import fs from 'fs';
import path from 'path';

const root = path.resolve(process.argv[2] || '.');
const SKIP = new Set(['node_modules', '.git', '_preview', 'assets', 'data', 'scripts']);

const T = {
  ar: {
    dir: 'rtl',
    text: 'نستخدم ملفات تعريف الارتباط لعرض الإعلانات وتحسين الموقع. تفاصيل أكثر في',
    link: 'سياسة الخصوصية',
    href: '/privacy.html',
    yes: 'موافق',
    no: 'رفض غير الضروري',
  },
  en: {
    dir: 'ltr',
    text: 'We use cookies to show ads and improve the site. Read more in our',
    link: 'Privacy Policy',
    href: '/en/privacy.html',
    yes: 'Accept',
    no: 'Decline optional',
  },
  fr: {
    dir: 'ltr',
    text: 'Nous utilisons des cookies pour afficher des annonces et améliorer le site. En savoir plus dans notre',
    link: 'Politique de confidentialité',
    href: '/fr/privacy.html',
    yes: 'Accepter',
    no: 'Refuser le non-essentiel',
  },
};

const head = `<!--ay-consent:start--><script>(function(){window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=window.gtag||gtag;gtag('consent','default',{ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',analytics_storage:'denied'});try{var v=localStorage.getItem('ayar_consent');if(v==='granted')gtag('consent','update',{ad_storage:'granted',ad_user_data:'granted',ad_personalization:'granted',analytics_storage:'granted'});}catch(e){}})();</script><!--ay-consent:end-->`;

function body(L) {
  const t = T[L] || T.ar;
  return `<!--ay-consent-bar:start--><div id="ayConsent" class="ay-consent" dir="${t.dir}" hidden role="region" aria-label="${t.link}">
  <p class="ay-consent-txt">${t.text} <a href="${t.href}">${t.link}</a>.</p>
  <div class="ay-consent-actions">
    <button type="button" class="ay-consent-yes" data-consent="granted">${t.yes}</button>
    <button type="button" class="ay-consent-no" data-consent="denied">${t.no}</button>
  </div>
</div>
<style>#ayConsent.ay-consent{position:fixed;inset-inline:0;bottom:0;z-index:9999;display:flex;flex-wrap:wrap;gap:10px 14px;align-items:center;justify-content:space-between;padding:12px 16px;background:var(--surface-2,#161a29);border-top:1px solid var(--line,#242a3d);box-shadow:0 -6px 24px rgba(0,0,0,.35);font-family:Cairo,system-ui,sans-serif}#ayConsent[hidden]{display:none}#ayConsent .ay-consent-txt{margin:0;font-size:13px;line-height:1.6;color:var(--muted,#8a93a9);max-width:62ch}#ayConsent .ay-consent-txt a{color:var(--gold,#e9b949);text-decoration:underline}#ayConsent .ay-consent-actions{display:flex;gap:8px;flex:0 0 auto}#ayConsent button{font:inherit;font-size:13px;font-weight:700;padding:8px 16px;border-radius:10px;cursor:pointer;border:1px solid var(--line,#242a3d)}#ayConsent .ay-consent-yes{background:var(--gold,#e9b949);color:#12141c;border-color:transparent}#ayConsent .ay-consent-no{background:transparent;color:var(--text,#eef1f8)}#ayConsent button:focus-visible{outline:2px solid var(--gold-soft,#f7d98a);outline-offset:2px}@media(max-width:520px){#ayConsent.ay-consent{padding:10px 12px;gap:8px}#ayConsent .ay-consent-txt{font-size:12px}#ayConsent .ay-consent-actions{width:100%}#ayConsent button{flex:1 1 0;padding:9px 10px}}</style>
<script>(function(){var b=document.getElementById('ayConsent');if(!b)return;var v=null;try{v=localStorage.getItem('ayar_consent');}catch(e){}if(v==='granted'||v==='denied')return;b.hidden=false;b.addEventListener('click',function(ev){var el=ev.target.closest('[data-consent]');if(!el)return;var c=el.getAttribute('data-consent');try{localStorage.setItem('ayar_consent',c);}catch(e){}if(c==='granted'&&window.gtag)window.gtag('consent','update',{ad_storage:'granted',ad_user_data:'granted',ad_personalization:'granted',analytics_storage:'granted'});b.hidden=true;});})();</script><!--ay-consent-bar:end-->`;
}

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!SKIP.has(e.name)) walk(path.join(dir, e.name), out); }
    else if (e.name.endsWith('.html')) out.push(path.join(dir, e.name));
  }
  return out;
}

let changed = 0, skipped = 0;
for (const file of walk(root)) {
  let html = fs.readFileSync(file, 'utf8');
  const lang = (html.match(/<html[^>]*\blang="([a-z]{2})"/i) || [, 'ar'])[1].toLowerCase();
  let next = html;
  if (!next.includes('ay-consent:start')) {
    const ad = next.indexOf('<script async src="https://pagead2.googlesyndication.com');
    if (ad > -1) next = next.slice(0, ad) + head + next.slice(ad);
    else if (next.includes('</head>')) next = next.replace('</head>', head + '</head>');
  }
  if (!next.includes('ay-consent-bar:start')) {
    const m = next.match(/<\/body>\s*<\/html>\s*$/i);
    if (m) next = next.replace(/<\/body>/i, body(lang) + '</body>');
  }
  if (next !== html) { fs.writeFileSync(file, next); changed++; } else skipped++;
}
console.log(`cookie consent: ${changed} files updated, ${skipped} already done`);
