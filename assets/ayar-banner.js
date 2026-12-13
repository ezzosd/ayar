(() => {
  const slot = document.querySelector('[data-banner]');
  if (!slot) return;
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
    // Third-party code cannot modify the Ayar page, open windows or navigate the top page.
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    function onFill(event) {
      if (event.source !== frame.contentWindow || event.data !== 'ayar-banner-ready') return;
      slot.hidden = false;
      window.removeEventListener('message', onFill);
      clearTimeout(expiry);
    }
    window.addEventListener('message', onFill);
    // Slow creatives: the frame stays mounted and the network gets 15 s to fill the slot,
    // instead of tearing the banner down after 5 s.
    const expiry = setTimeout(() => { window.removeEventListener('message', onFill); }, 15000);
    frame.srcdoc = `<!doctype html><meta charset="utf-8"><style>body{margin:0;overflow:hidden}</style><script>window.atOptions=${JSON.stringify({key:size.key,format:'iframe',height:size.height,width:size.width,params:{}})}<\/script><body><script>const report=()=>{if(document.querySelector('iframe,img,a'))parent.postMessage('ayar-banner-ready','*')};new MutationObserver(report).observe(document.body,{childList:true,subtree:true});<\/script><script src="https://bauval.org/22/${size.key}"><\/script>`;
    slot.append(frame);
  }
  // Do not load ads far below the viewport until the reader reaches this part of the page.
  if ('IntersectionObserver' in window) {
    const marker = document.createElement('span');
    marker.setAttribute('aria-hidden','true');
    marker.style.cssText = 'display:block;height:1px';
    slot.before(marker);
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { mount(); if (started) { observer.disconnect(); marker.remove(); } }
    }, {rootMargin:'180px'});
    observer.observe(marker);
  } else if (document.readyState === 'complete') mount();
  else window.addEventListener('load', mount, {once:true});
})();
