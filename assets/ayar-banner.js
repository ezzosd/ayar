(() => {
  // Owner decision, Dec 17 2026: Adsterra is off on ayargo.com ("وقف ادستيرا في عيار").
  // The network rotated creatives that took over the whole tab with no click (a MELBET
  // gambling page), and an ad that redirects a visitor fails an AdSense review. While this
  // is false nothing loads at all: no unit script, no iframe, and no empty box is reserved,
  // so the pages keep their normal length instead of showing blank ad space.
  const ADS_ENABLED = false;
  if (!ADS_ENABLED) {
    Array.prototype.forEach.call(document.querySelectorAll('[data-banner]'), slot => { slot.hidden = true; });
    return;
  }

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

  // Owner decision, Dec 16 2026: the units render inline in the page. The previous setup put
  // them inside an iframe served from ads.ayargo.com, and the network never drew a creative
  // inside that frame, so no ad appeared at all. Adsterra's script builds the frame it needs
  // itself, so nothing here has to host one.
  // Owner decision, Dec 16 2026: the 320x50 mobile unit is off. In testing it redirected a
  // whole tab to a betting page with no click, so only the 728x90 desktop unit runs for now.
  const UNITS = [
    { width: 728, height: 90, key: '5f6de28c499e5d8f2b1632d626c11f84' },
  ];
  const INVOKE = 'https://bauval.org/22/';
  // How long a unit may take to draw something before the slot is cleared again.
  const FILL_WAIT = 15000;

  const queue = [];
  let running = false;

  // A slot that appears after the reader has started reading pushes the page down and shows
  // up as layout shift. The unit's box is reserved before the network is asked for a creative,
  // so the ad fills space that already exists; an unfilled unit collapses the box again.
  const DESKTOP_MIN = 768;
  function reserve(slot, size) {
    slot.hidden = false;
    slot.style.visibility = 'hidden';
    slot.style.height = size.height + 'px';
    slot.style.minHeight = size.height + 'px';
    slot.style.maxWidth = size.width + 'px';
    slot.style.margin = '16px auto';
  }
  function reveal(slot) { slot.style.visibility = 'visible'; }
  function collapse(slot) {
    slot.hidden = true;
    slot.style.visibility = '';
    slot.style.height = '';
    slot.style.minHeight = '';
    slot.style.maxWidth = '';
    slot.style.margin = '';
  }

  // A creative counts as painted only when an image with real pixels exists in the slot or in
  // the frame the network created there. A frame that stays blank does not count, so an
  // unfilled ad leaves no empty box on the page.
  function painted(slot) {
    const drawn = doc => !!doc && Array.prototype.some.call(doc.images || [], img => img.naturalWidth > 2 && img.naturalHeight > 2);
    if (Array.prototype.some.call(slot.querySelectorAll('img'), img => img.naturalWidth > 2 && img.naturalHeight > 2)) return true;
    return Array.prototype.some.call(slot.querySelectorAll('iframe'), frame => {
      let inner = null;
      try { inner = frame.contentDocument; } catch (e) { return false; }
      if (!inner) return false;
      if (drawn(inner)) return true;
      return Array.prototype.some.call(inner.querySelectorAll('iframe'), nested => {
        let deep = null;
        try { deep = nested.contentDocument; } catch (e) { return false; }
        return drawn(deep);
      });
    });
  }

  function drawNext() {
    const slot = queue.shift();
    if (!slot) { running = false; return; }
    const size = UNITS.find(item => item.width <= document.documentElement.clientWidth * .92);
    if (!size) { collapse(slot); drawNext(); return; }
    slot.textContent = '';
    reserve(slot, size);
    // Adsterra reads this global when its script runs, so the units load one at a time.
    window.atOptions = { key: size.key, format: 'iframe', height: size.height, width: size.width, params: {} };
    const script = document.createElement('script');
    script.src = INVOKE + size.key;
    script.async = true;
    let settled = false;
    function settle() {
      if (settled) return;
      settled = true;
      clearInterval(poll);
      clearTimeout(timer);
      let filled = false;
      try { filled = painted(slot); } catch (e) { filled = false; }
      if (filled) reveal(slot);
      else { slot.textContent = ''; collapse(slot); }
      drawNext();
    }
    const poll = setInterval(() => {
      let filled = false;
      try { filled = painted(slot); } catch (e) { filled = false; }
      if (filled) settle();
    }, 400);
    const timer = setTimeout(settle, FILL_WAIT);
    script.onerror = settle;
    slot.appendChild(script);
  }

  function enqueue(slot) {
    if (slot.dataset.adQueued === '1') return;
    slot.dataset.adQueued = '1';
    queue.push(slot);
    if (!running) { running = true; drawNext(); }
  }

  // Each slot asks for its unit only when the reader comes near it, so the banners never hold
  // up the first screen: the script is deferred and a slot keeps no space until an ad paints.
  // Reserve the desktop unit's box up front; mobile has no unit, so it keeps no space at all.
  const desktopUnit = UNITS.find(item => item.width <= document.documentElement.clientWidth * .92);
  if (desktopUnit) slots.forEach(slot => reserve(slot, desktopUnit));

  slots.forEach(slot => {
    const anchor = slot.nextElementSibling || slot.parentElement || slot;
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          observer.disconnect();
          enqueue(slot);
        }
      }, { rootMargin: '400px' });
      observer.observe(anchor);
    } else if (document.readyState === 'complete') enqueue(slot);
    else window.addEventListener('load', () => enqueue(slot), { once: true });
  });
})();
