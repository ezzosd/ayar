/* Legacy ad loader retired. Hide old ad placeholders without loading any ad network. */
(() => {
  document.querySelectorAll('[data-banner]').forEach((slot) => { slot.hidden = true; });
})();
