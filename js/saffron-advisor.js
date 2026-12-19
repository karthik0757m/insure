/* insure by saffron — Stage 4: talk it through with an advisor.
   Advisors are ranked language first, then the need that matches your plan, then rating. Only bookable
   slots are shown (working days, inside the shift, never in lunch, from today; the engine moves the data pack's two-week calendar forward to the next Monday).
   Booking is one request; if someone else took the slot meanwhile (409) the slots reload and you pick
   again. After booking: a downloadable case summary for you and the advisor. Nothing here is pre-ticked. */
(function () {
  'use strict';
  const F = window.SaffronFormat, Api = window.SaffronApi, UI = window.SaffronUI;
  const T = (k, v, en) => window.SaffronI18n.t(k, v, en);
  const $ = s => document.querySelector(s);
  const esc = UI.esc;

  const LANGS = ['English', 'Hindi', 'Urdu', 'Marathi', 'Telugu', 'Malayalam', 'Tamil', 'Odia', 'Punjabi', 'Bengali', 'Kannada', 'Gujarati'];
  const SPEC = { term_protection: 'Term protection', child_planning: 'Child planning', retirement_planning: 'Retirement planning',
    ulip_and_investments: 'ULIPs and investments', nri_clients: 'NRI clients', senior_citizens: 'Senior citizens', home_loan_protection: 'Home loan protection',
    high_net_worth: 'High net worth', women_and_homemakers: 'Women and homemakers', first_time_buyers: 'First-time buyers', business_owners: 'Business owners',
    gig_and_self_employed: 'Gig and self-employed', endowment_and_savings: 'Endowment and savings', whole_life_and_legacy: 'Whole life and legacy',
    claims_and_policy_servicing: 'Claims and servicing' };
  const MODES = { video: 'Video call', phone: 'Phone call', chat: 'Chat' };
  const specName = k => T('spec.' + k, null, SPEC[k] || k);
  const modeName = k => T('mode.' + k, null, MODES[k] || k);

  const S = { person: null, selection: null, list: [], advisor: null, day: null, slot: null, booking: null, showAll: false };

  function needFor() {
    const p = S.person || {}, sel = S.selection;
    const type = sel && sel.quote && sel.quote.product_type;
    if (p.residency_status === 'nri') return 'nri_clients';
    if (type === 'ULIP') return 'ulip_and_investments';
    if (sel && sel.product_id === 'PRD-7HLWPZ') return 'child_planning';
    if (sel && sel.product_id === 'PRD-24CQIR') return 'home_loan_protection';
    if (type === 'Whole Life') return 'whole_life_and_legacy';
    if (type === 'Endowment') return 'endowment_and_savings';
    if (p.employment_type === 'homemaker') return 'women_and_homemakers';
    if (p.employment_type === 'gig_or_contract' || p.employment_type === 'self_employed_professional') return 'gig_and_self_employed';
    if (p.age >= 55) return 'senior_citizens';
    return 'term_protection';
  }

  // ---------- filters + list ----------
  function renderFilters() {
    const lang = (S.person && S.person.preferred_language) || 'English';
    $('#advFilters').innerHTML = `
      <div class="field"><label class="field__label" for="advLang">${T('adv.lang', null, 'Language you’d like to talk in')}</label>
        <div class="input input--select"><select id="advLang">${LANGS.map(l => `<option ${l === lang ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>
      <div class="field"><label class="field__label" for="advNeed">${T('adv.need', null, 'What you’d like help with')}</label>
        <div class="input input--select"><select id="advNeed"><option value="">${T('adv.any', null, 'Anything')}</option>${Object.keys(SPEC).map(k => `<option value="${k}" ${k === needFor() ? 'selected' : ''}>${esc(specName(k))}</option>`).join('')}</select></div></div>
      <div class="field"><label class="field__label" for="advMode">${T('adv.mode', null, 'How you’d like to talk')}</label>
        <div class="input input--select"><select id="advMode"><option value="">${T('adv.any_mode', null, 'Any way')}</option>${Object.keys(MODES).map(k => `<option value="${k}">${esc(modeName(k))}</option>`).join('')}</select></div></div>`;
  }

  async function loadList() {
    const q = new URLSearchParams({ language: $('#advLang').value });
    if ($('#advNeed').value) q.set('specialisation', $('#advNeed').value);
    if ($('#advMode').value) q.set('mode', $('#advMode').value);
    $('#advList').setAttribute('aria-busy', 'true');
    try { S.list = await Api.request('/api/advisors?' + q, { lane: 'advisors', cacheable: false }); }
    catch (e) { if (e.name !== 'AbortError') $('#advList').innerHTML = `<p class="field__error">${esc(e.message)}</p>`; return; }
    finally { $('#advList').removeAttribute('aria-busy'); }
    renderList();
  }

  function renderList() {
    const lang = $('#advLang').value;
    const shown = S.showAll ? S.list : S.list.slice(0, 6);
    const anyLang = S.list.some(a => a.speaks_your_language);
    $('#advList').innerHTML = (anyLang ? '' : `<p class="cover__note">${T('adv.no_lang', { lang: esc(lang) }, 'No advisor speaks {lang} yet. These advisors are the closest match.')}</p>`) +
      `<ul class="adv-grid">${shown.map(a => `<li><article class="adv ${S.advisor && S.advisor.advisor_id === a.advisor_id ? 'is-picked' : ''}">
        <header class="adv__head"><span class="adv__avatar" aria-hidden="true">${esc(a.advisor_name.split(' ').map(w => w[0]).join('').slice(0, 2))}</span>
          <div><h3 class="adv__name">${esc(a.advisor_name)}</h3>
          <p class="adv__meta"><span class="num">${a.rating.toFixed(1)}</span> ★ · ${T('adv.reviews', { n: a.review_count }, '{n} reviews')} · ${T('adv.years', { n: a.years_experience }, '{n} years')}</p></div></header>
        <p class="adv__langs">${a.languages.map(l => `<span class="${l === lang ? 'is-match' : ''}">${esc(l)}</span>`).join('')}</p>
        <p class="adv__spec">${a.specialisations.map(specName).map(esc).join(' · ')}</p>
        <p class="adv__modes">${a.consultation_modes.map(modeName).map(esc).join(' · ')}</p>
        <button type="button" class="btn ${S.advisor && S.advisor.advisor_id === a.advisor_id ? 'btn--primary' : 'btn--quiet'} btn--sm" data-adv="${a.advisor_id}" ${a.open_slots ? '' : 'disabled'}>
          ${a.open_slots ? T('adv.pick', { n: a.open_slots }, 'See times ({n} free)') : T('adv.full', null, 'Fully booked')}</button>
      </article></li>`).join('')}</ul>
      ${S.list.length > 6 ? `<button type="button" class="link" data-adv-more>${S.showAll ? T('adv.less', null, 'Show fewer') : T('adv.more', { n: S.list.length }, 'Show all {n} advisors')}</button>` : ''}`;
  }

  // ---------- times ----------
  const fmtDay = d => new Date(d + 'T00:00:00').toLocaleDateString(window.SaffronI18n.locale || 'en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
  const fmtTime = ts => new Date(ts).toLocaleTimeString(window.SaffronI18n.locale || 'en-IN', { hour: 'numeric', minute: '2-digit' }).replace(/[\u202f\u00a0]/g, ' ');

  async function pickAdvisor(id) {
    S.advisor = S.list.find(a => a.advisor_id === id);
    S.slot = null; S.day = null;
    renderList();
    $('#advBook').hidden = false;
    $('#advBookTitle').textContent = T('adv.times_with', { name: S.advisor.advisor_name }, 'Times with {name}');
    await loadSlots();
    $('#advBook').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  async function loadSlots() {
    $('#advDays').innerHTML = `<p class="hint">${T('adv.loading_times', null, 'Finding free times…')}</p>`;
    $('#advTimes').innerHTML = '';
    const all = await Api.request(`/api/advisors/${S.advisor.advisor_id}/slots`, { cacheable: false, lane: 'slots' });
    S.slots = all;
    const days = [...new Set(all.map(s => s.slot_start.slice(0, 10)))];
    if (!days.length) { $('#advDays').innerHTML = `<p class="hint">${T('adv.no_times', null, 'No free times left in the next two weeks. Please pick another advisor.')}</p>`; return; }
    if (!S.day || !days.includes(S.day)) S.day = days[0];
    $('#advDays').innerHTML = `<div class="choice" role="radiogroup" aria-label="${esc(T('adv.day', null, 'Day'))}">${days.map(d => `
      <label class="choice__opt"><input type="radio" name="adv-day" value="${d}" ${d === S.day ? 'checked' : ''}><span>${esc(fmtDay(d))}</span></label>`).join('')}</div>`;
    renderTimes();
  }

  function renderTimes() {
    const slots = S.slots.filter(s => s.slot_start.startsWith(S.day));
    $('#advTimes').innerHTML = `<div class="choice choice--times" role="radiogroup" aria-label="${esc(T('adv.time', null, 'Time'))}">${slots.map(s => `
      <label class="choice__opt"><input type="radio" name="adv-slot" value="${s.slot_id}" ${S.slot === s.slot_id ? 'checked' : ''}><span>${esc(fmtTime(s.slot_start))}</span></label>`).join('')}</div>
      <p class="hint">${T('adv.ist', null, 'Times are India time (IST), 30 minutes each.')}</p>`;
    renderForm();
  }

  function renderForm() {
    const a = S.advisor, name = (S.person && S.person.full_name) || '';
    const form = $('#advForm');
    form.hidden = !S.slot;
    if (!S.slot) return;
    form.innerHTML = `
      <div class="field"><label class="field__label" for="advName">${T('adv.name', null, 'Your name')}</label>
        <div class="input"><input id="advName" autocomplete="name" maxlength="80" value="${esc(name)}" aria-describedby="advName-err"></div><p class="field__error" id="advName-err" aria-live="polite"></p></div>
      <div class="field"><p class="field__label" id="advModeLbl">${T('adv.mode_pick', null, 'How should they reach you?')}</p>
        <div class="choice" role="radiogroup" aria-labelledby="advModeLbl" aria-describedby="advModePick-err">${a.consultation_modes.map(m => `<label class="choice__opt"><input type="radio" name="adv-mode" value="${m}" ${a.consultation_modes.length === 1 ? 'checked' : ''}><span>${esc(modeName(m))}</span></label>`).join('')}</div>
        <p class="field__error" id="advModePick-err" aria-live="polite"></p></div>
      <div class="field"><label class="field__label" for="advContact">${T('adv.contact', null, 'Phone or email')}</label>
        <div class="input"><input id="advContact" autocomplete="email" maxlength="120" aria-describedby="advContact-hint advContact-err"></div>
        <p class="field__hint" id="advContact-hint">${T('adv.contact_hint', null, 'Only for this appointment. This is a demo, so nothing is sent.')}</p><p class="field__error" id="advContact-err" aria-live="polite"></p></div>
      <label class="check"><input type="checkbox" id="advShare"><span>${T('adv.share', null, 'Share my answers and plan choice with the advisor, so I don’t have to repeat them.')}</span></label>
      <button type="submit" class="btn btn--primary" id="advSubmit"><span class="btn__spin" aria-hidden="true"></span><span class="btn__label">${T('adv.book', null, 'Book this time')}</span></button>
      <p class="field__error" id="advFormErr" aria-live="assertive"></p>`;
  }

  function validate() {
    const errs = [];
    const name = $('#advName').value.trim(), contact = $('#advContact').value.trim();
    const mode = (document.querySelector('input[name="adv-mode"]:checked') || {}).value;
    const set = (id, m) => { $('#' + id + '-err').textContent = m || ''; const i = document.getElementById(id); if (i) m ? i.setAttribute('aria-invalid', 'true') : i.removeAttribute('aria-invalid'); if (m) errs.push(id); };
    set('advName', name.length < 2 ? T('adv.err_name', null, 'Your name: please enter at least 2 letters.') : '');
    set('advModePick', !mode ? T('adv.err_mode', null, 'How should they reach you: please choose one.') : '');
    const phone = /^\+?[\d\s-]{10,15}$/.test(contact), email = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(contact);
    set('advContact', !contact ? T('adv.err_contact', null, 'Phone or email: please fill this in.') : !(phone || email) ? T('adv.err_contact_bad', null, 'Phone or email: enter a 10-digit phone number or an email like name@example.com.') : '');
    return { ok: !errs.length, first: errs[0], name, contact, mode };
  }

  let booking = false;
  async function submit(e) {
    e.preventDefault();
    if (booking) return;
    const v = validate();
    if (!v.ok) { const f = document.getElementById(v.first) || document.querySelector('input[name="adv-mode"]'); f && f.focus(); return; }
    booking = true;
    const btn = $('#advSubmit'); btn.classList.add('is-busy'); btn.setAttribute('aria-busy', 'true');
    $('#advFormErr').textContent = '';
    const share = $('#advShare').checked;
    try {
      const r = await Api.request('/api/book', { method: 'POST', cacheable: false, body: {
        slot_id: S.slot, name: v.name, mode: v.mode, contact: v.contact, language: $('#advLang').value,
        case: share ? { person: S.person, selection: S.selection && { product_name: S.selection.product_name, quote: S.selection.quote } } : {} } });
      S.booking = r.booking;
      done();
    } catch (err) {
      const code = err.errors && err.errors[0] && err.errors[0].code;
      $('#advFormErr').textContent = err.errors && err.errors[0] ? UI.msg(err.errors[0]) : err.message;
      if (code === 'slot_taken') { S.slot = null; await loadSlots(); }
    } finally { booking = false; if (btn.isConnected) { btn.classList.remove('is-busy'); btn.removeAttribute('aria-busy'); } }
  }

  function done() {
    const b = S.booking;
    $('#advBook').hidden = true;
    $('#advDone').hidden = false;
    document.querySelector('.adv-buy').hidden = true;
    $('#advDone').innerHTML = `<div class="adv-done">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M7.5 12.5l3 3 6-6.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <h3 class="bd__title" tabindex="-1" id="advDoneTitle">${T('adv.booked', { name: esc(b.advisor_name) }, 'Booked with {name}')}</h3>
      <p>${esc(fmtDay(b.slot_start.slice(0, 10)))}, ${esc(fmtTime(b.slot_start))} IST · ${esc(modeName(b.mode))}</p>
      <p class="hint">${T('adv.ref', { id: esc(b.booking_id) }, 'Reference {id}. This is a demo booking with a fictional advisor.')}</p>
      <div class="adv-done__actions">
        <button type="button" class="btn btn--primary btn--sm" id="advSummary"><span class="btn__spin" aria-hidden="true"></span><span class="btn__label">${T('adv.download', null, 'Download case summary')}</span></button>
        <button type="button" class="btn btn--quiet btn--sm" data-buy-open>${T('buy.open', null, 'Or buy online (demo)')}</button>
        <button type="button" class="link" id="advAgain">${T('adv.again', null, 'Book another time')}</button>
      </div></div>`;
    $('#advDoneTitle').focus();
    UI.say(T('adv.booked_say', { name: b.advisor_name }, 'Booked with {name}.'), 0);
    document.dispatchEvent(new CustomEvent('saffron:booked', { detail: b }));
  }

  async function downloadSummary(btn) {
    btn.classList.add('is-busy');
    try {
      const res = await fetch((document.documentElement.dataset.saffronApi || '') + '/api/case-summary', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ person: S.person, booking: S.booking, selection: S.selection && { product_name: S.selection.product_name, quote: S.selection.quote } }) });
      if (!res.ok) throw new Error(T('adv.summary_fail', null, 'The summary could not be made. Please try again.'));
      const blob = await res.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `saffron-case-${(S.person.full_name || 'customer').replace(/\s+/g, '_')}.txt`;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    } catch (e) { UI.say(e.message, 0); }
    finally { btn.classList.remove('is-busy'); }
  }

  // ---------- events ----------
  document.addEventListener('change', e => {
    const t = e.target;
    if (['advLang', 'advNeed', 'advMode'].includes(t.id)) { S.showAll = false; return loadList(); }
    if (t.name === 'adv-day') { S.day = t.value; S.slot = null; return renderTimes(); }
    if (t.name === 'adv-slot') { S.slot = t.value; renderForm(); $('#advName') && $('#advName').focus(); }
  });
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-adv]');
    if (b) return pickAdvisor(b.dataset.adv);
    if (e.target.closest('[data-adv-more]')) { S.showAll = !S.showAll; return renderList(); }
    const sm = e.target.closest('#advSummary');
    if (sm) return downloadSummary(sm);
    if (e.target.closest('#advAgain')) { $('#advDone').hidden = true; document.querySelector('.adv-buy').hidden = false; S.slot = null; $('#advBook').hidden = false; loadSlots(); }
  });
  document.addEventListener('submit', e => { if (e.target.id === 'advForm') submit(e); });

  function open() {
    $('#advisor').hidden = false;
    renderFilters();
    loadList();
  }
  document.addEventListener('saffron:selected', e => { S.selection = e.detail; S.person = window.SaffronApp.state.person; S.advisor = null; $('#advBook').hidden = true; $('#advDone').hidden = true; open(); });
  document.addEventListener('saffron:assessed', e => { S.person = e.detail.person; });

  document.addEventListener('saffron:lang', () => {
    if ($('#advisor').hidden || !S.list.length) return;
    const keep = { lang: $('#advLang').value, need: $('#advNeed').value, mode: $('#advMode').value };
    renderFilters();
    $('#advLang').value = keep.lang; $('#advNeed').value = keep.need; $('#advMode').value = keep.mode;
    renderList();
    if (!$('#advBook').hidden && S.slots) { const v = { name: $('#advName') && $('#advName').value, contact: $('#advContact') && $('#advContact').value };
      $('#advBookTitle').textContent = T('adv.times_with', { name: S.advisor.advisor_name }, 'Times with {name}');
      loadSlots().then(() => { if (S.slot) { const r = document.querySelector(`input[name="adv-slot"][value="${S.slot}"]`); if (r) { r.checked = true; renderForm(); if (v.name != null) $('#advName').value = v.name; if (v.contact) $('#advContact').value = v.contact; } } }); }
    if (!$('#advDone').hidden && S.booking) done();
  });

  window.SaffronAdvisor = { state: S, open, pick: pickAdvisor };
})();
