/* ==========================================================================
   insure by saffron — the planner below the story
     · fills the plain-English sentence's inline selects (age, income)
     · [ Plain human ⇄ Bank speak ]: swaps every [data-speak-bank] label
     · snap-on policy card: tap a rider chip (or drag it onto the card) and it
       snaps onto the card as a layer. The binder owns the rider state;
       this file only animates and mirrors it.
   ========================================================================== */
(function () {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hasGsap = !!window.gsap;
  const B = window.SaffronBind;
  if (!B) return;

  // ---------- inline selects (must exist before the binder's first compute) ----------
  const ageSel = $('#calcAge');
  if (ageSel) for (let a = 18; a <= 60; a++) ageSel.add(new Option(String(a), String(a)));
  const incSel = $('#calcIncome');
  if (incSel) B.INCOME_STEPS.forEach((v, i) => incSel.add(new Option(B.FORMAT['inr-short'](v), String(i))));

  // ---------- Plain human ⇄ Bank speak ----------
  const speakEls = $$('[data-speak-bank]');
  speakEls.forEach(el => { el.dataset.speakHuman = el.textContent.trim(); });
  function setSpeak(mode) {
    document.documentElement.dataset.speak = mode;
    $$('#speakToggle [data-speak]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.speak === mode)));
    speakEls.forEach(el => {
      const next = mode === 'bank' ? el.dataset.speakBank : el.dataset.speakHuman;
      if (el.textContent.trim() === next) return;
      el.textContent = next;
      if (!reduce && el.tagName !== 'OPTION') { el.classList.remove('is-swapping'); void el.offsetWidth; el.classList.add('is-swapping'); }
    });
    if (typeof paintKidsNoun === 'function') paintKidsNoun();
    try { localStorage.setItem('saffron-speak', mode); } catch (e) { /* private mode */ }
  }
  $$('#speakToggle [data-speak]').forEach(b => b.addEventListener('click', () => setSpeak(b.dataset.speak)));
  let saved = null;
  try { saved = localStorage.getItem('saffron-speak'); } catch (e) { /* private mode */ }
  if (saved === 'bank') setSpeak('bank');

  // household chips in the sentence mirror the story pills (aria-pressed is set by the binder);
  // the kids noun follows the count and the wording mode
  function paintKidsNoun() {
    const n = B.state.household.kids, bank = document.documentElement.dataset.speak === 'bank';
    const word = bank ? (n === 1 ? 'child' : 'children') : (n === 1 ? 'kid' : 'kids');
    $$('[data-kids-noun]').forEach(el => { el.textContent = word; });
  }
  document.addEventListener('saffron:update', paintKidsNoun);

  // ---------- snap-on layers ----------
  const card = $('#policyDrop');
  const layerOf = id => card && card.querySelector(`[data-layer="${id}"]`);

  function showLayers(animateId) {
    const riders = B.state.riders;
    const prices = (B.view && B.view.riderPrices) || {};
    $$('[data-layer]', card).forEach(li => {
      const id = li.dataset.layer, on = riders.has(id) && prices[id] && prices[id].available;
      const was = !li.hidden;
      li.hidden = !on;
      if (on && !was && id === animateId) snapIn(li, $(`.snap-chip[data-saffron-rider="${id}"]`));
      if (!on && was && id === animateId && hasGsap && !reduce) { li.hidden = false; gsap.to(li, { opacity: 0, x: 24, height: 0, paddingTop: 0, paddingBottom: 0, marginTop: -8, duration: 0.32, ease: 'power2.in', onComplete: () => { li.hidden = true; gsap.set(li, { clearProps: 'all' }); } }); }
    });
  }

  // the chip "flies" onto the card: a FLIP from the chip's box into the layer's box
  function snapIn(li, chip) {
    if (!hasGsap || reduce || !chip) return;
    const from = chip.getBoundingClientRect(), to = li.getBoundingClientRect();
    if (!to.width) return;
    gsap.fromTo(li,
      { x: from.left - to.left, y: from.top - to.top, scaleX: from.width / to.width, scaleY: Math.min(2, from.height / to.height), opacity: 0.4, transformOrigin: '0 0' },
      { x: 0, y: 0, scaleX: 1, scaleY: 1, opacity: 1, duration: 0.6, ease: 'back.out(1.4)', clearProps: 'transform,opacity',
        onComplete: () => gsap.fromTo(card, { y: 0 }, { y: 3, duration: 0.08, yoyo: true, repeat: 1, ease: 'power1.inOut', clearProps: 'transform' }) });
  }

  let lastToggled = null;
  document.addEventListener('saffron:rider', e => { lastToggled = e.detail.id; });
  document.addEventListener('saffron:update', () => { showLayers(lastToggled); lastToggled = null; });

  // ---------- drag a chip onto the card (mouse and pen; touch taps) ----------
  $$('.snap-chip').forEach(chip => {
    let drag = null;
    chip.addEventListener('pointerdown', ev => {
      if (ev.pointerType === 'touch' || chip.disabled || ev.button !== 0) return;
      drag = { x: ev.clientX, y: ev.clientY, moved: false, id: ev.pointerId };
    });
    chip.addEventListener('pointermove', ev => {
      if (!drag) return;
      const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 6) return;
      if (!drag.moved) { drag.moved = true; try { chip.setPointerCapture(drag.id); } catch (e) { /* pointer already gone */ } chip.classList.add('is-dragging'); window.SaffronScroll && window.SaffronScroll.stop(); }
      chip.style.setProperty('--tx', dx + 'px'); chip.style.setProperty('--ty', dy + 'px');
      const r = card.getBoundingClientRect();
      card.classList.toggle('is-target', ev.clientX > r.left && ev.clientX < r.right && ev.clientY > r.top && ev.clientY < r.bottom);
    });
    const end = ev => {
      if (!drag) return;
      const wasDrag = drag.moved;
      drag = null;
      if (!wasDrag) return;                                  // a plain click: the binder handles it
      chip.classList.remove('is-dragging');
      const over = card.classList.contains('is-target');
      card.classList.remove('is-target');
      window.SaffronScroll && window.SaffronScroll.start();
      const back = () => { chip.style.removeProperty('--tx'); chip.style.removeProperty('--ty'); };
      if (hasGsap && !reduce) gsap.to(chip, { '--tx': '0px', '--ty': '0px', duration: 0.4, ease: 'back.out(1.6)', onComplete: back }); else back();
      // the click that follows a drag is swallowed; dropping on the card switches the rider on
      chip.dataset.swallow = '1';
      setTimeout(() => delete chip.dataset.swallow, 0);
      const id = chip.dataset.saffronRider;
      if (over && !B.state.riders.has(id)) {
        B.state.riders.add(id);
        document.dispatchEvent(new CustomEvent('saffron:rider', { detail: { id, on: true, el: chip } }));
        B.refresh();
      }
    };
    chip.addEventListener('pointerup', end);
    chip.addEventListener('pointercancel', end);
    // swallow the click a drag produces, before the binder sees it
    chip.addEventListener('click', e => { if (chip.dataset.swallow) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  });

  window.SaffronPolicy = { setSpeak };
})();
