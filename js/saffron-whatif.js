/* insure by saffron — what if life changes?
   Pick a preset or describe a change in your own words; the engine re-runs the whole assessment and the
   result shows Before and After side by side (cover to add, monthly price, family need, plan).
   "Make this my situation" carries the changed details back into Stage 2 and the sandbox. */
(function () {
  'use strict';
  const F = window.SaffronFormat, Api = window.SaffronApi, UI = window.SaffronUI;
  const T = (k, v, en) => window.SaffronI18n.t(k, v, en);
  const $ = s => document.querySelector(s);
  const esc = UI.esc, term = UI.term;

  const PRESETS = [['job_loss', 'I lose my job'], ['second_child', 'Another baby'], ['salary_jump', 'Salary rises 30%'],
    ['loan_prepaid', 'Home loan paid off'], ['spouse_starts_working', 'Spouse starts working'], ['retire_at_55', 'Retire at 55']];
  let person = null, last = null;

  function renderPresets() {
    $('#wiPresets').innerHTML = PRESETS.map(([k, l]) => `<button type="button" class="wi-pill" data-wi="${k}">
      <span data-i18n="wi.${k}">${esc(T('wi.' + k, null, l))}</span><span class="persona-pill__spin" aria-hidden="true"></span></button>`).join('');
  }

  async function run(body, btn) {
    if (!person) return;
    if (btn && btn.getAttribute('aria-busy') === 'true') return;
    document.querySelectorAll('.wi-pill, #wiRun').forEach(b => { b.classList.remove('is-busy'); b.removeAttribute('aria-busy'); });
    if (btn) { btn.classList.add('is-busy'); btn.setAttribute('aria-busy', 'true'); }
    $('#wiError').textContent = '';
    $('#wiResult').classList.add('is-loading');
    try {
      const r = await Api.whatif({ person, ...body });
      last = r;
      show(r);
    } catch (e) {
      if (e.name === 'AbortError') return;
      $('#wiError').textContent = (e.errors && e.errors[0]) ? UI.msg(e.errors[0]) : e.message;
    } finally {
      if (btn) { btn.classList.remove('is-busy'); btn.removeAttribute('aria-busy'); }
      $('#wiResult').classList.remove('is-loading');
    }
  }

  function card(kind, d) {
    const covered = d.status === 'covered';
    return `<article class="wi-card wi-card--${kind}">
      <p class="wi-card__kicker">${kind === 'before' ? T('wi.before', null, 'Before') : T('wi.after', null, 'After')}</p>
      <dl>
        <div class="wi-card__main"><dt>${term('gap')}</dt><dd class="num">${covered ? T('wi.none', null, 'None needed') : F.short(d.recommended_cover)}</dd></div>
        <div><dt>${term('premium')}</dt><dd class="num">${d.monthly_premium ? F.inr(d.monthly_premium) + ' ' + T('per.monthly', null, 'a month') : '—'}</dd></div>
        <div><dt>${T('wi.need', null, 'Family would need')}</dt><dd class="num">${F.short(d.total_need)}</dd></div>
        <div><dt>${T('wi.plan', null, 'Plan')}</dt><dd>${esc(d.product_name || '—')}</dd></div>
      </dl></article>`;
  }

  function delta(v, fmt) {
    if (!v) return `<span class="delta delta--same">${T('wi.same', null, 'No change')}</span>`;
    return `<span class="delta ${v > 0 ? 'delta--up' : 'delta--down'}">${v > 0 ? '+' : '−'}${fmt(Math.abs(v))}</span>`;
  }

  function show(r) {
    const d = r.delta;
    $('#wiResult').hidden = false;
    $('#wiResult').innerHTML = `
      <p class="wi-change">${r.change.map(c => esc(T('wi.change.' + c, null, c))).join(' · ')}</p>
      <div class="wi-pair">${card('before', r.before)}
        <div class="wi-arrow" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12h14m-5-5 5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
        ${card('after', r.after)}</div>
      <p class="wi-deltas"><span>${term('gap')} ${delta(d.recommended_cover, F.short)}</span><span>${term('premium')} ${delta(d.monthly_premium, F.inr)}</span></p>
      <div class="wi-actions"><button type="button" class="btn btn--quiet btn--sm" id="wiApply"><span class="btn__spin" aria-hidden="true"></span><span class="btn__label">${T('wi.apply', null, 'Make this my situation')}</span></button>
        <p class="price-note">${T('disclaimer.price', null, 'Illustrative price from fictional Saffron products, not an offer.')}</p></div>`;
    UI.applyTerms($('#wiResult'));
    UI.say(T('wi.say', { before: F.short(r.before.recommended_cover), after: F.short(r.after.recommended_cover), pb: F.inr(r.before.monthly_premium || 0), pa: F.inr(r.after.monthly_premium || 0) },
      'Before: {before} of cover at {pb} a month. After: {after} at {pa} a month.'), 200);
  }

  document.addEventListener('click', async e => {
    const p = e.target.closest('[data-wi]');
    if (p) return run({ preset: p.dataset.wi }, p);
    if (e.target.closest('#wiApply') && last) {
      const b = $('#wiApply');
      b.classList.add('is-busy');
      try { await window.SaffronApp.applyPerson(last.after_person); }
      finally { b.classList.remove('is-busy'); }
    }
  });
  document.addEventListener('submit', e => {
    if (e.target.id !== 'wiForm') return;
    e.preventDefault();
    const text = $('#wiText').value.trim();
    if (!text) { $('#wiError').textContent = T('wi.empty', null, 'Describe a change, like “my salary goes up to 30 lakh”, or pick one above.'); $('#wiText').focus(); return; }
    run({ text }, $('#wiRun'));
  });

  document.addEventListener('saffron:assessed', e => {
    person = e.detail.person;
    $('#whatif').hidden = false;
    $('#wiResult').hidden = true;
    renderPresets();
  });
  document.addEventListener('saffron:speak', () => { if (last) show(last); });
  document.addEventListener('saffron:lang', () => { if (!person) return; renderPresets(); if (last) show(last); });
})();
