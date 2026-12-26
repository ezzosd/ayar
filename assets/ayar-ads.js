/* Ad slots for ayargo.
 * Three fixed placements (top / mid / bottom). Each one stays hidden and takes no space
 * until a real ad-slot ID is set in AYAR_AD_SLOTS below. That way nothing renders an empty
 * box while the site has no approved AdSense units, and switching ads on later is a one-line
 * change per placement instead of an edit across 139 pages.
 * Slot IDs are created in AdSense > Ads > By ad unit, then pasted here.
 */
window.AYAR_AD_SLOTS = {
  top: '',    // after the price cards
  mid: '',    // inside guides, after the third section
  bottom: ''  // before the footer
};

(function () {
  var slots = window.AYAR_AD_SLOTS || {};
  var boxes = document.querySelectorAll('.ay-ad[data-slot]');
  if (!boxes.length) return;
  var pending = 0;
  Array.prototype.forEach.call(boxes, function (box) {
    var key = box.getAttribute('data-slot');
    var id = slots[key];
    var ins = box.querySelector('ins.adsbygoogle');
    if (!id || !ins) return;                 // not configured: stay hidden, no space taken
    ins.setAttribute('data-ad-slot', id);
    box.hidden = false;
    box.removeAttribute('aria-hidden');
    pending++;
    try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { box.hidden = true; }
  });
  if (pending) window.__ayarAdsShown = pending;
})();
