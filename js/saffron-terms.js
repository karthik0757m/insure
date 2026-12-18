/* insure by saffron — a glossary tooltip on every insurance word.
   Every [data-term] word (Plain Human ⇄ Bank Speak) gets its definition from the data pack's glossary:
   on hover, on keyboard focus, or on tap. The tooltip shows both names, so either mode teaches the other,
   and is linked to the word with aria-describedby. Escape or moving away closes it. */
(function () {
  'use strict';
  const T = (k, v, en) => (window.SaffronI18n ? window.SaffronI18n.t(k, v, en) : en);
  const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const clean = d => d.replace(/\*\*\[IRDAI\]\*\*\s*/g, '').replace(/\*\*/g, '').replace(/`/g, '').replace(/\*/g, '');

  // term key → glossary entry (the slug of its heading in docs/glossary.md)
  const MAP = {
    sum_assured: 'sum-assured-sa-or-cover', existing: 'sum-assured-sa-or-cover', term: 'policy-term',
    ppt: 'premium-paying-term-ppt', ppo: 'premium-paying-term-ppt', regular: 'premium-paying-term-ppt',
    single: 'premium-paying-term-ppt', limited: 'premium-paying-term-ppt',
    mode: 'premium-mode', monthly_cost: 'premium-mode', monthly: 'premium-mode', quarterly: 'premium-mode',
    half_yearly: 'premium-mode', annual: 'premium-mode', premium: 'premium',
    rider: 'rider', riders: 'rider', gap: 'coverage-gap', net_need: 'needs-approach-net-needs-approach-needs-analysis',
    hlv: 'human-life-value-hlv', exclusions: 'exclusions', refund: 'return-of-premium-rop-term',
    maturity: 'maturity-benefit', death_benefit: 'death-benefit', lock_in: 'lock-in-period', fund: 'fund-nav',
  };
  const INTERACTIVE = 'a, button, label, summary, select, input, textarea, [role="button"], [role="tab"], [role="radio"], [role="switch"]';
  let byslug = null, loading = null, tip = null, owner = null, word = null, hideTimer = 0, shownAt = 0;

  async function glossary() {
    if (byslug) return byslug;
    if (!loading) loading = window.SaffronApi.glossary().then(g => { byslug = new Map(g.map(x => [slug(x.term), x])); return byslug; }).catch(() => { loading = null; return null; });
    return loading;
  }
  const keyOf = el => { const k = el.dataset.term; return k && k.startsWith('limited_') ? 'limited' : k; };

  function decorate(root) {
    (root.querySelectorAll ? root : document).querySelectorAll('[data-term]').forEach(el => {
      if (el.dataset.tipReady || !MAP[keyOf(el)]) return;
      el.dataset.tipReady = '1';
      el.classList.add('has-tip');
      // its own tab stop, unless it already sits inside a control (that control carries the description instead)
      const host = el.parentElement && el.parentElement.closest(INTERACTIVE);
      if (!host) el.tabIndex = 0;
    });
  }

  function ensureTip() {
    if (tip) return tip;
    tip = document.createElement('div');
    tip.id = 'termTip';
    tip.className = 'term-tip';
    tip.setAttribute('role', 'tooltip');
    tip.hidden = true;
    tip.addEventListener('pointerenter', () => clearTimeout(hideTimer));
    tip.addEventListener('pointerleave', () => hideSoon());
    document.body.appendChild(tip);
    return tip;
  }

  async function show(el) {
    clearTimeout(hideTimer);
    if (tip && !tip.hidden && word === el) return;          // already open for this word
    const k = keyOf(el), s = MAP[k];
    if (!s) return;
    const map = await glossary();
    const g = map && map.get(s);
    if (!g) return;
    const UI = window.SaffronUI;
    const bankName = T('gterm.' + s, null, g.term);
    const t = ensureTip();
    t.innerHTML = `<b>${UI.esc(bankName)}</b>${g.irdai ? ` <span class="tag tag--irdai">IRDAI</span>` : ''}<span>${UI.esc(T('gdef.' + s, null, clean(g.definition)))}</span>`;
    t.hidden = false;
    word = el; shownAt = Date.now();
    owner && owner.removeAttribute('aria-describedby');
    const host = (el.parentElement && el.parentElement.closest(INTERACTIVE)) || el;
    const ctl = host.tagName === 'LABEL' && host.htmlFor ? document.getElementById(host.htmlFor) : host;
    owner = ctl || el;
    const ids = (owner.getAttribute('aria-describedby') || '').split(/\s+/).filter(x => x && x !== 'termTip');
    owner.setAttribute('aria-describedby', ids.concat('termTip').join(' '));
    place(el);
  }

  function place(el) {
    const r = el.getBoundingClientRect(), t = tip, m = 12;
    t.style.left = '0px'; t.style.top = '0px';
    const w = t.offsetWidth, h = t.offsetHeight;
    let x = r.left + r.width / 2 - w / 2;
    x = Math.max(m, Math.min(x, innerWidth - w - m));
    // a word labelling a control opens above it, so the control being used stays visible
    const above = owner && owner !== el;
    let y = above ? r.top - h - 8 : r.bottom + 8;
    if (above && y < 72 + m) y = r.bottom + 8;                 // no room under the header: fall back below
    if (!above && y + h > innerHeight - m) y = r.top - h - 8;
    t.style.left = Math.round(x) + 'px';
    t.style.top = Math.round(Math.max(m, y)) + 'px';
  }

  function hide() {
    if (!tip || tip.hidden) return;
    tip.hidden = true;
    word = null;
    if (owner) {
      const v = (owner.getAttribute('aria-describedby') || '').replace(/\s*\btermTip\b/g, '').trim();
      v ? owner.setAttribute('aria-describedby', v) : owner.removeAttribute('aria-describedby');
      owner = null;
    }
  }
  const hideSoon = () => { clearTimeout(hideTimer); hideTimer = setTimeout(hide, 150); };

  // the word itself, or a control whose label holds the word
  function termFor(target) {
    if (!target || !target.closest) return null;
    const own = target.closest('[data-term].has-tip');
    if (own) return own;
    if (target.matches && target.matches('input, select, textarea, button, [role="switch"], [role="radio"]')) {
      const lab = target.id && document.querySelector(`label[for="${CSS.escape(target.id)}"] [data-term].has-tip`);
      return lab || target.querySelector('[data-term].has-tip');
    }
    return null;
  }

  document.addEventListener('pointerover', e => { const el = e.target.closest && e.target.closest('[data-term].has-tip'); if (el) show(el); });
  document.addEventListener('pointerout', e => { const el = e.target.closest && e.target.closest('[data-term].has-tip'); if (el && !el.contains(e.relatedTarget)) hideSoon(); });
  document.addEventListener('focusin', e => { const el = termFor(e.target); if (el) show(el); else hide(); });
  document.addEventListener('focusout', () => hideSoon());
  document.addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });
  // scrolling (also the scroll a focus causes) carries the tooltip with its word; it closes once the word leaves the screen
  document.addEventListener('scroll', () => {
    if (!word || !tip || tip.hidden) return;
    const r = word.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight || !r.width) hide(); else place(word);
  }, { passive: true, capture: true });
  // touch: a tap on a standalone word toggles its tooltip
  document.addEventListener('click', e => {
    const el = e.target.closest && e.target.closest('[data-term].has-tip');
    if (!el || el.tabIndex !== 0) return;
    // the focus or pointer that came with this tap may have just opened it: only a later tap closes it
    if (tip && !tip.hidden && word === el && Date.now() - shownAt > 400) hide(); else show(el);
  });

  new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => { if (n.nodeType === 1) decorate(n.matches && n.matches('[data-term]') ? n.parentElement || n : n); })))
    .observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('DOMContentLoaded', () => decorate(document));
  document.addEventListener('saffron:lang', hide);

  window.SaffronTerms = { MAP, show, hide };
})();
