/* insure by saffron — shared UI helpers.
   - roll(el, value, fmt): a number that rolls to its new value. The rolling digits are aria-hidden; a
     visually hidden copy holds the final value, and say() announces it once the number settles, so a
     screen reader never hears the in-between digits.
   - term(key): Plain Human ⇄ Bank Speak wording for insurance terms (data-term spans, switched live).
   - msg(note): an engine note {code, params, message} in the page language (falls back to the
     engine's English).
   - say(text): polite announcement through one shared live region. */
(function () {
  'use strict';
  const F = window.SaffronFormat;
  const T = (k, v, en) => window.SaffronI18n.t(k, v, en);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- announcements ----------
  let sayTimer;
  function say(text, delay = 450) {
    const live = document.getElementById('appLive');
    if (!live) return;
    clearTimeout(sayTimer);
    sayTimer = setTimeout(() => { live.textContent = ''; requestAnimationFrame(() => (live.textContent = text)); }, delay);
  }

  // ---------- rolling numbers ----------
  const rolls = new WeakMap();
  function roll(el, value, fmt = F.inr) {
    if (!el) return;
    let vis = el.querySelector('.roll__vis'), sr = el.querySelector('.roll__sr');
    if (!vis) {
      el.innerHTML = '<span class="roll__vis" aria-hidden="true"></span><span class="roll__sr sr-only"></span>';
      vis = el.firstChild; sr = el.lastChild;
    }
    sr.textContent = fmt(value);
    const from = rolls.has(el) ? rolls.get(el).v : value;
    const prev = rolls.get(el);
    if (prev && prev.tw) prev.tw.kill();
    const st = { v: from };
    if (reduce || !window.gsap || from === value) { vis.textContent = fmt(value); rolls.set(el, { v: value }); return; }
    const tw = gsap.to(st, { v: value, duration: 0.55, ease: 'power3.out',
      onUpdate: () => { vis.textContent = fmt(Math.round(st.v)); },
      onComplete: () => { vis.textContent = fmt(value); } });
    rolls.set(el, { v: value, tw });
  }

  // ---------- Plain Human ⇄ Bank Speak ----------
  const TERMS = {
    sum_assured: ['Cover', 'Sum assured'],
    term: ['Years of cover', 'Policy term'],
    ppt: ['Years you pay', 'Premium paying term'],
    ppo: ['How you pay', 'Premium payment option'],
    mode: ['How often you pay', 'Premium payment mode'],
    premium: ['What you pay', 'Premium'],
    monthly_cost: ['a month', 'monthly premium'],
    rider: ['Add-on', 'Rider'],
    riders: ['Add-ons', 'Riders'],
    gap: ['Cover to add', 'Protection gap'],
    net_need: ['Family need, after savings', 'Net needs'],
    hlv: ['What your earnings are worth', 'Human life value (HLV)'],
    existing: ['Cover you already have', 'Existing sum assured'],
    exclusions: ["What it doesn't cover", 'Exclusions'],
    refund: ['Your base premiums back', 'Return of premium (ROP)'],
    maturity: ['Paid at the end', 'Maturity benefit'],
    death_benefit: ['Paid to your family', 'Death benefit'],
    band: ['Bigger-cover discount', 'Sum assured band factor'],
    lock_in: ['Locked for', 'Lock-in period'],
    fund: ['Where your money is invested', 'Fund option'],
    regular: ['Every year of cover', 'Regular pay'],
    single: ['One payment', 'Single premium'],
    limited: ['For {n} years', 'Limited pay ({n} years)'],
    monthly: ['Monthly', 'Monthly'], quarterly: ['Every 3 months', 'Quarterly'],
    half_yearly: ['Every 6 months', 'Half-yearly'], annual: ['Once a year', 'Annual'],
  };
  const KEY = 'saffron-speak';
  let bank = false;
  try { bank = localStorage.getItem(KEY) === 'bank'; } catch (e) { /* private mode */ }

  function termText(key, vars) {
    const k = key.startsWith('limited_') ? 'limited' : key;
    const pair = TERMS[k];
    if (!pair) return key;
    const n = key.startsWith('limited_') ? { n: key.split('_')[1] } : vars;
    return T(`term.${bank ? 'bank' : 'plain'}.${k}`, n, pair[bank ? 1 : 0]);
  }
  const term = (key, vars) => `<span data-term="${key}"${vars ? ` data-term-vars='${JSON.stringify(vars)}'` : ''}>${termText(key, vars)}</span>`;

  function applyTerms(root = document) {
    root.querySelectorAll('[data-term]').forEach(el => { el.textContent = termText(el.dataset.term, el.dataset.termVars ? JSON.parse(el.dataset.termVars) : null); });
    document.querySelectorAll('[data-speak]').forEach(b => b.setAttribute('aria-checked', String(bank)));
    document.documentElement.classList.toggle('is-bank', bank);
  }
  function setBank(on) {
    bank = !!on;
    try { localStorage.setItem(KEY, bank ? 'bank' : 'plain'); } catch (e) { /* private mode */ }
    applyTerms();
    say(bank ? T('speak.on', null, 'Showing the words a policy document uses.') : T('speak.off', null, 'Showing plain words.'), 0);
    document.dispatchEvent(new CustomEvent('saffron:speak', { detail: { bank } }));
  }
  document.addEventListener('click', e => { const b = e.target.closest('[data-speak]'); if (b) setBank(!bank); });
  document.addEventListener('saffron:lang', () => applyTerms());

  // ---------- engine notes, by code ----------
  function fmtParams(p = {}) {
    const o = {};
    for (const [k, v] of Object.entries(p)) o[k] = typeof v === 'number' && v >= 1000 ? F.inr(v) : v;
    return o;
  }
  const msg = n => n ? T('msg.' + n.code, fmtParams(n.params), n.message) : '';

  // ---------- small DOM helper ----------
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  window.SaffronUI = { say, roll, term, termText, applyTerms, setBank, get bank() { return bank; }, msg, esc };
  document.addEventListener('DOMContentLoaded', () => applyTerms());
  if (document.readyState !== 'loading') applyTerms();
})();
