// Keeps the karat difference table on a country page in step with the karat cards.
//
// The cards are server-rendered and then refreshed in the browser from the live API,
// while the table and the sentence under it are part of the server-rendered page. Left
// alone, a page can show two different 21 karat figures at the same moment: one from the
// card, one from the table. This script reads the numbers already on the cards and
// rewrites the table and the sentence from them, so the page has one set of figures.
(() => {
  'use strict';

  const grid = document.getElementById('karatGrid');
  if (!grid) return;

  const num = (v) => new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  }).format(v);

  const parse = (text) => {
    if (!text) return NaN;
    const digits = String(text).replace(/[^\d.,-]/g, '').replace(/,/g, '');
    const n = parseFloat(digits);
    return Number.isFinite(n) ? n : NaN;
  };

  // The currency suffix as the server wrote it, e.g. " ج.م", so the rebuilt cells match.
  const findTable = () => {
    for (const table of document.querySelectorAll('table.compare-table')) {
      if (table.querySelector('tbody tr[data-k]')) return table;
    }
    return null;
  };

  const symbolOf = (table) => {
    const cell = table.querySelector('tbody tr[data-k] td.n');
    if (!cell) return '';
    const m = cell.textContent.match(/[\d.,\u0660-\u0669]+(\s*.*)$/);
    return m ? m[1] : '';
  };

  const cardPrices = () => {
    const out = new Map();
    for (const card of grid.querySelectorAll('[data-k]')) {
      const k = parseInt(card.getAttribute('data-k'), 10);
      const p = card.querySelector('.price');
      const v = parse(p && p.textContent);
      if (k && Number.isFinite(v) && v > 0) out.set(k, v);
    }
    return out;
  };

  const signed = (v) => (v > 0 ? '+' : '\u2212') + num(Math.abs(v));

  let lastSignature = '';

  const sync = () => {
    const table = findTable();
    if (!table) return;
    const prices = cardPrices();
    if (prices.size < 2 || !prices.has(24)) return;

    const signature = [...prices.entries()].map(([k, v]) => k + ':' + v.toFixed(2)).join('|');
    if (signature === lastSignature) return;
    lastSignature = signature;

    const sym = symbolOf(table);
    const g24 = prices.get(24);

    for (const row of table.querySelectorAll('tbody tr[data-k]')) {
      const k = parseInt(row.getAttribute('data-k'), 10);
      const v = prices.get(k);
      if (!v) continue;
      const cells = row.querySelectorAll('td');
      if (cells[1]) cells[1].textContent = num(v) + sym;
      const diff = v - g24;
      const pct = g24 ? (diff / g24) * 100 : 0;
      if (cells[2]) cells[2].innerHTML = Math.abs(diff) < 0.005 ? '\u2014' : '<bdi dir="ltr">' + signed(diff) + '</bdi>';
      if (cells[3]) cells[3].innerHTML = Math.abs(diff) < 0.005 ? '\u2014' : '<bdi dir="ltr">' + signed(pct) + '%</bdi>';
    }

    const p21 = prices.get(21), p18 = prices.get(18);
    const a = document.querySelector('[data-diff="24-21"]');
    const b = document.querySelector('[data-diff="21-18"]');
    if (a && p21) a.textContent = num(g24 - p21) + sym;
    if (b && p21 && p18) b.textContent = num(p21 - p18) + sym;
  };

  sync();
  try {
    new MutationObserver(sync).observe(grid, { subtree: true, childList: true, characterData: true });
  } catch (_) {}
  // The live refresh can also land between mutations on some browsers.
  setInterval(sync, 5000);
})();
