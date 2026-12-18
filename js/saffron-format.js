/* insure by saffron — Indian number formatting, shared by the page and the Node tests.
   Engine numbers are never translated or re-computed here; this only groups and words them. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SaffronFormat = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** 1234567 → "12,34,567" (Indian grouping: last three, then pairs). */
  function group(n) {
    const neg = n < 0;
    const s = String(Math.trunc(Math.abs(n)));
    if (s.length <= 3) return (neg ? '-' : '') + s;
    const head = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    return (neg ? '-' : '') + head + ',' + s.slice(-3);
  }

  function inr(n) { return '₹' + group(n); }

  /** Short form for headlines: ₹1.05 Cr, ₹18 L, ₹4,500. */
  function short(n) {
    const a = Math.abs(n);
    const trim = x => String(Number(x.toFixed(2)));
    if (a >= 1e7) return '₹' + trim(n / 1e7) + ' Cr';
    if (a >= 1e5) return '₹' + trim(n / 1e5) + ' L';
    return inr(n);
  }

  /** Words under a money field: "₹18 lakh", "₹1.05 crore", "₹45 thousand". */
  function words(n) {
    if (!n) return '';
    const trim = x => String(Number(x.toFixed(2)));
    const u = w => (typeof window !== 'undefined' && window.SaffronI18n ? window.SaffronI18n.t('num.' + w, null, w) : w);   // number words follow the site language
    if (n >= 1e7) return '₹' + trim(n / 1e7) + ' ' + u('crore');
    if (n >= 1e5) return '₹' + trim(n / 1e5) + ' ' + u('lakh');
    if (n >= 1e3) return '₹' + trim(n / 1e3) + ' ' + u('thousand');
    return '₹' + n;
  }

  function digits(str) { return String(str == null ? '' : str).replace(/[^\d]/g, ''); }

  function parse(str) {
    const d = digits(str).replace(/^0+(?=\d)/, '');
    return d === '' ? null : Number(d);
  }

  /**
   * Re-format a money field as the person types, keeping the caret after the same digit.
   * Returns { text, caret }.
   */
  function asTyped(text, caret) {
    const before = digits(text.slice(0, caret)).replace(/^0+(?=\d)/, '');
    const n = parse(text);
    if (n == null) return { text: '', caret: 0 };
    const out = group(n);
    // walk the formatted string until the same number of digits sits before the caret
    let seen = 0, pos = 0;
    const want = Math.min(before.length, String(n).length);
    while (pos < out.length && seen < want) { if (/\d/.test(out[pos])) seen++; pos++; }
    return { text: out, caret: pos };
  }

  return { group, inr, short, words, digits, parse, asTyped };
});
