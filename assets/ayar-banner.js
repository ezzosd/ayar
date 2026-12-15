(() => {
  // A country page ships one banner, above the bullion section. The owner asked for a second
  // one under the price table; the same page exists for every market in three languages, so
  // the extra slot is created here instead of being hand-copied into 36 HTML files.
  if (/^\/(?:en\/|fr\/)?gold-price\/[^/]+\/?$/.test(location.pathname) && document.querySelectorAll('[data-banner]').length === 1) {
    const hero = document.querySelector('main section.hero');
    if (hero) {
      const lang = (document.documentElement.lang || 'ar').slice(0, 2);
      const extra = document.createElement('div');
      extra.className = 'ay-static-banner';
      extra.hidden = true;
      extra.setAttribute('data-banner', '');
      extra.setAttribute('aria-label', lang === 'en' ? 'Advertisement' : lang === 'fr' ? 'Publicité' : 'إعلان');
      hero.insertAdjacentElement('afterend', extra);
    }
  }

  const slots = Array.prototype.slice.call(document.querySelectorAll('[data-banner]'));
  if (!slots.length) return;
  // Owner decision, Dec 13 2026: ads are on, served from the isolated ads.ayargo.com
  // origin. Flip ADS_ENABLED to false to stop every ad request.
  const ADS_ENABLED = true;
  if (!ADS_ENABLED) { slots.forEach(slot => { slot.hidden = true; }); return; }

  // Ads are served from a separate origin (its own Vercel project) so ad code cannot
  // reach this page's cookies, storage or DOM.
  const AD_ORIGIN = 'https://ads.ayargo.com';
  const sizes = [
    { width: 728, height: 90 },
    { width: 320, height: 50 },
  ];

  function mount(slot) {
    if (slot.dataset.adMounted === '1') return;
    const size = sizes.find(item => item.width <= document.documentElement.clientWidth * .92);
    if (!size) return;
    slot.dataset.adMounted = '1';
    const frame = document.createElement('iframe');
    frame.title = slot.getAttribute('aria-label') || 'إعلان';
    frame.width = size.width;
    frame.height = size.height;
    // The frame keeps its own origin: no access to this page, no top navigation. Pop-ups are
    // allowed only so a click on the creative can open its destination in a new tab; the
    // browser still blocks a pop-up that no click asked for.
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups');
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    let done = false;
    // The ad page reports from inside its own origin once the network has drawn something.
    function onReady(event) {
      if (done || event.origin !== AD_ORIGIN || event.data !== 'ayar-banner-ready') return;
      if (event.source !== frame.contentWindow) return; // a different slot's frame, not this one
      done = true;
      slot.hidden = false;
      window.removeEventListener('message', onReady);
    }
    window.addEventListener('message', onReady);
    // Give the network 20 s for a slow creative. The slot stays hidden meanwhile, so an
    // unfilled ad leaves no empty box on the page.
    setTimeout(() => {
      window.removeEventListener('message', onReady);
      if (!done) frame.remove();
    }, 20000);
    frame.src = AD_ORIGIN + '/ad?size=' + size.width + 'x' + size.height;
    slot.append(frame);
  }

  // Each slot loads only when the reader comes near it, so the banners never hold up the
  // first screen: the script is deferred, the slots keep no space until an ad paints.
  slots.forEach(slot => {
    const anchor = slot.nextElementSibling || slot.parentElement || slot;
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          mount(slot);
          if (slot.dataset.adMounted === '1') observer.disconnect();
        }
      }, { rootMargin: '400px' });
      observer.observe(anchor);
    } else if (document.readyState === 'complete') mount(slot);
    else window.addEventListener('load', () => mount(slot), { once: true });
  });
})();
