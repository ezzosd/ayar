(() => {
  const slot = document.querySelector('[data-banner]');
  if (!slot) return;
  // Owner decision, Dec 13 2026: Adsterra is switched off. No request goes to the ad
  // network and the banner stays hidden, so the page keeps its shape with no empty box.
  const ADS_ENABLED = false;
  if (!ADS_ENABLED) { slot.hidden = true; return; }
  const sizes = [
    {width:728, height:90, key:'5f6de28c499e5d8f2b1632d626c11f84'},
    {width:320, height:50, key:'874a4f158a068d04a84c96df821ea7ab'},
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
    // Third-party code cannot navigate the top page or open windows: the frame keeps
    // allow-same-origin only so we can read whether a creative actually drew inside it.
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    let done = false;
    function onFill() {
      if (done) return;
      done = true;
      slot.hidden = false;
      clearInterval(poll);
    }
    // The slot stays hidden (no white rectangle) until a real creative has painted:
    // an image that finished loading, or a link the ad rendered.
    function painted() {
      try {
        const inner = frame.contentDocument;
        if (!inner) return false;
        const imgs = [...inner.images].some(img => img.naturalWidth > 2 && img.naturalHeight > 2);
        if (imgs) return true;
        const own = [...document.images].some(img => img.naturalWidth > 2 && img.naturalHeight > 2);
        if (own) return true;
        const adFrame = inner.querySelector('iframe');
        const adDoc = adFrame && adFrame.contentDocument;
        if (adDoc) return [...adDoc.images].some(img => img.naturalWidth > 2 && img.naturalHeight > 2);
      } catch (e) {}
      return false;
    }
    const poll = setInterval(() => { if (painted()) onFill(); }, 400);
    // Give the network 15 s; the frame stays mounted so a slow creative still shows.
    setTimeout(() => { if (!done) clearInterval(poll); }, 15000);
    frame.srcdoc = `<!doctype html><meta charset="utf-8"><style>body{margin:0;overflow:hidden}</style><script>window.atOptions=${JSON.stringify({key:size.key,format:'iframe',height:size.height,width:size.width,params:{}})}<\/script><body><script src="https://bauval.org/22/${size.key}"><\/script>`;
    slot.append(frame);
  }
  // Do not load ads far below the viewport until the reader reaches this part of the page.
  const anchor = slot.nextElementSibling || slot;
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { mount(); if (started) observer.disconnect(); }
    }, {rootMargin:'400px'});
    observer.observe(anchor);
  } else if (document.readyState === 'complete') mount();
  else window.addEventListener('load', mount, {once:true});
})();
