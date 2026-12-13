(() => {
  const lang = document.documentElement.lang.split('-')[0];
  const translations = {
    ar: ['وقت السعر من المصدر: ', 'وقت جلب السعر: ', 'بتوقيت القاهرة', 'محفوظ'],
    en: ['Source price time: ', 'Price fetched: ', 'Cairo time', 'cached'],
    fr: ['Heure du cours à la source : ', 'Cours récupéré à : ', 'heure du Caire', 'en cache'],
  };
  const [source, checked, zone, cached] = translations[lang] || translations.ar;
  const fmt = new Intl.DateTimeFormat(({ar:'ar-EG-u-nu-latn',en:'en-GB',fr:'fr-FR'})[lang] || 'en-GB', {dateStyle:'medium', timeStyle:'medium',timeZone:'Africa/Cairo'});
  function time(value) {
    const d = new Date(value), el = document.createElement('time');
    el.dateTime = d.toISOString(); el.textContent = fmt.format(d); return el;
  }
  window.ayarPriceStatus = (state) => {
    const note = document.querySelector('.ay-ssr-note');
    if (!note || !Number.isFinite(state.goldUpdatedAt) || state.goldUpdatedAt <= 0) return;
    const link = note.querySelector('a');
    note.replaceChildren(source, time(state.goldUpdatedAt));
    if (Number.isFinite(state.goldCheckedAt) && state.goldCheckedAt > 0) {
      const span = document.createElement('span'); span.className = 'ay-price-check';
      span.append(' · ' + checked, time(state.goldCheckedAt)); note.append(span);
    }
    note.append(' (' + zone + (['cache','stale','snapshot'].includes(state.source) ? ', ' + cached : '') + ').');
    if (link) note.append(' ', link);
  };
})();
