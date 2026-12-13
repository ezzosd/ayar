(() => {
  const slot = document.querySelector('[data-banner]');
  if (!slot) return;
  // Owner decision, Dec 13 2026: ads are on, served from the isolated ads.ayargo.com
  // origin. Flip ADS_ENABLED to false to stop every ad request.
  const ADS_ENABLED = true;
  if (!ADS_ENABLED) { slot.hidden = true; return; }

  // Ads are served from a separate origin (its own Vercel project) so ad code cannot
  // reach this page's cookies, storage or DOM.
  const AD_ORIGIN = 'https://ads.ayargo.com';
  const sizes = [
    { width: 728, height: 90 },
    { width: 320, height: 50 },
  ];
  let started = false;
  function mount() {
    if (started) return;
    const size = sizes.find(item => item.width <= document.documentElement.clientWidth * .92);
    if (!size) return;
    started = true;
    const frame = document.createElement('iframe');
    frame.title = slot.getAttribute('aria-label');
    frame.width = size.width;
    frame.height = size.height;
    // The frame keeps its own origin: no access to this page, no pop-ups, no top navigation.
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    let done = false;
    // The ad page reports from inside its own origin once the network has drawn something.
    function onReady(event) {
      if (done || event.origin !== AD_ORIGIN || event.data !== 'ayar-banner-ready') return;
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
  // Do not load ads far below the viewport until the reader reaches this part of the page.
  const anchor = slot.nextElementSibling || slot;
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { mount(); if (started) observer.disconnect(); }
    }, { rootMargin: '400px' });
    observer.observe(anchor);
  } else if (document.readyState === 'complete') mount();
  else window.addEventListener('load', mount, { once: true });
})();
