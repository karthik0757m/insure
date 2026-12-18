/* insure by saffron — app shell.
   Holds the journey state, loads sample families, sends the questionnaire to /api/assess and
   moves through the four stages. One request at a time per action (SaffronApi lanes), a visible
   loading state on every button that waits, and every error lands next to the field it is about.
   Public: window.SaffronApp = { state, loadPersona, submit, goTo } */
(function () {
  'use strict';
  const F = window.SaffronFormat, Api = window.SaffronApi, Form = window.SaffronForm;
  const T = (k, v, en) => window.SaffronI18n.t(k, v, en);
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];

  const state = { person: null, needs: null, recommendation: null, source: null, stage: 1 };

  // ---------- stages ----------
  function setStage(n) {
    state.stage = Math.max(state.stage, n);
    $$('[data-stage-link]').forEach(a => {
      const k = +a.dataset.stageLink;
      a.classList.toggle('is-done', k < state.stage);
      a.classList.toggle('is-open', k <= state.stage);
      a.setAttribute('aria-disabled', k > state.stage ? 'true' : 'false');
    });
    $$('[data-stage]').forEach(s => { s.classList.toggle('is-locked', +s.dataset.stage > state.stage); });
  }

  function goTo(n) {
    const sec = $(`[data-stage="${n}"]`);
    if (!sec) return;
    if (window.SaffronScroll) window.SaffronScroll.scrollTo(sec); else sec.scrollIntoView({ behavior: 'smooth' });
    const h = sec.querySelector('h2');
    if (h) { h.setAttribute('tabindex', '-1'); setTimeout(() => h.focus({ preventScroll: true }), 600); }
  }

  document.addEventListener('click', e => {
    const a = e.target.closest('[data-stage-link]');
    if (!a) return;
    e.preventDefault();
    if (a.getAttribute('aria-disabled') === 'true') {
      announce(T('stage.locked', null, 'Answer the questions in step 1 first, then this step opens.'));
      return goTo(1);
    }
    goTo(+a.dataset.stageLink);
  });

  // ---------- busy states ----------
  function busy(btn, on, label) {
    if (!btn) return;
    if (on) {
      btn.dataset.label = btn.querySelector('.btn__label') ? btn.querySelector('.btn__label').textContent : '';
      btn.setAttribute('aria-busy', 'true');
      btn.classList.add('is-busy');
      if (label && btn.querySelector('.btn__label')) btn.querySelector('.btn__label').textContent = label;
    } else {
      btn.removeAttribute('aria-busy');
      btn.classList.remove('is-busy');
      if (btn.dataset.label && btn.querySelector('.btn__label')) btn.querySelector('.btn__label').textContent = btn.dataset.label;
    }
  }

  const live = $('#appLive');
  function announce(msg) { if (!live) return; live.textContent = ''; setTimeout(() => (live.textContent = msg), 30); }

  // ---------- sample families ----------
  async function renderPersonas() {
    const host = $('#personaPills');
    if (!host) return;
    let list;
    try { list = await Api.personas(); }
    catch (e) { host.innerHTML = `<p class="hint">${T('persona.offline', null, 'Sample families need the calculator engine. Start it with: python -m uvicorn backend.api:app')}</p>`; return; }
    host.innerHTML = list.map(p => `
      <button type="button" class="persona-pill" data-persona="${p.key}" aria-pressed="false">
        <span class="persona-pill__name" data-i18n="persona.${p.key}">${T('persona.' + p.key, null, p.label)}</span>
        <span class="persona-pill__meta">${p.full_name.split(' ')[0] === p.label ? '' : p.full_name.split(' ')[0] + ', '}${p.age} · ${p.city}</span>
        <span class="persona-pill__spin" aria-hidden="true"></span>
      </button>`).join('');
  }

  async function loadPersona(key, btn) {
    if (btn && btn.getAttribute('aria-busy') === 'true') return;       // a second tap while loading does nothing
    $$('.persona-pill').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
    const list = await Api.personas();
    const p = list.find(x => x.key === key);
    if (!p) return;
    busy(btn, true);
    $$('.persona-pill').forEach(b => b !== btn && b.classList.remove('is-busy'));
    try {
      const res = await Api.assess({ profile_id: p.profile_id }, 'journey');
      Form.fill(res.person);
      state.source = { kind: 'persona', key, label: p.label };
      document.dispatchEvent(new CustomEvent('saffron:persona', { detail: { key } }));
      show(res);
      announce(T('persona.loaded', { name: res.person.full_name }, "Loaded {name}'s details. Their numbers are below."));
      goTo(2);
    } catch (e) {
      if (e.name === 'AbortError') return;
      announce(e.message);
      showFormNotice(e.errors && e.errors.length ? e.errors.map(x => x.message).join(' ') : e.message);
    } finally { busy(btn, false); }
  }

  // ---------- questionnaire ----------
  const form = $('#questionnaire');
  const notice = $('#formNotice');

  function showFormNotice(msg, list = []) {
    if (!notice) return;
    if (!msg) { notice.hidden = true; notice.textContent = ''; return; }
    notice.hidden = false;
    notice.innerHTML = `<p class="notice__title">${msg}</p>${list.length ? `<ul>${list.map(([path, m]) => `<li><a href="#" data-jump="${path}">${m}</a></li>`).join('')}</ul>` : ''}`;
  }

  notice && notice.addEventListener('click', e => {
    const a = e.target.closest('[data-jump]');
    if (!a) return;
    e.preventDefault();
    const path = a.dataset.jump;
    const m = path.match(/^(\w+)\[(\d+)\](?:\.(\w+))?$/);
    let target;
    if (m) {
      const scope = form.querySelectorAll(`[data-row="${m[1]}"], [data-item="${m[1]}"]`)[+m[2]];
      target = scope && (scope.matches('input') ? scope : scope.querySelector(`[data-row-field="${m[3]}"]`) || scope.querySelector('input,select'));
    } else {
      const w = form.querySelector(`[data-field="${path}"]`);
      target = w && w.querySelector('input, select');
    }
    if (target) { target.focus(); target.scrollIntoView({ block: 'center' }); }
  });

  let inflight = false;
  async function submit(e) {
    e && e.preventDefault();
    if (inflight) return;                                     // no duplicate requests on double-click
    const errs = Form.validateAll();
    if (errs.length) {
      showFormNotice(T('form.fix', { n: errs.length }, errs.length === 1 ? 'One answer needs a look before we can work out your number:' : '{n} answers need a look before we can work out your number:'), errs);
      notice.focus();
      return;
    }
    showFormNotice('');
    const btn = $('#submitAnswers');
    busy(btn, true, T('form.working', null, 'Working out your number…'));
    inflight = true;
    try {
      const res = await Api.assess({ person: Form.read() }, 'journey');
      state.source = { kind: 'form' };
      $$('.persona-pill').forEach(b => b.setAttribute('aria-pressed', 'false'));
      show(res);
      announce(T('form.done', null, 'Your numbers are ready in step 2.'));
      goTo(2);
    } catch (err) {
      if (err.name === 'AbortError') return;
      const loose = Form.showServerErrors(err.errors || []);
      const all = (err.errors || []).map(x => [x.field, x.message]);
      showFormNotice(err.status ? T('form.server', null, 'The calculator found something to check:') : err.message, all);
      notice.focus();
      if (loose.length) console.warn('unplaced errors', loose);
    } finally { busy(btn, false); inflight = false; }
  }
  form && form.addEventListener('submit', submit);

  // ---------- results: Stage 2 (saffron-cover.js), Stage 3 (saffron-sandbox.js) and what-ifs listen ----------
  function show(res) {
    state.person = res.person; state.needs = res.needs; state.recommendation = res.recommendation; state.selection = null;
    setStage(res.recommendation.eligible.length ? 3 : 2);
    document.querySelector('[data-stage="2"]').classList.add('has-result');
    document.querySelectorAll('[data-locked-note]').forEach(n => { n.hidden = +n.dataset.lockedNote <= state.stage; });
    document.dispatchEvent(new CustomEvent('saffron:assessed', { detail: res }));
  }

  /** What-if → "make this my situation": re-assess with the changed person and refill the form. */
  async function applyPerson(person) {
    const res = await Api.assess({ person }, 'journey');
    Form.fill(res.person);
    state.source = { kind: 'whatif' };
    show(res);
    announce(T('wi.applied', null, 'Your details now include this change. Steps 2 and 3 are updated.'));
    goTo(2);
  }

  /** Stage 3 → "Choose this plan". */
  function choose(sel) {
    state.selection = sel;
    setStage(4);
    document.querySelectorAll('[data-locked-note]').forEach(n => { n.hidden = +n.dataset.lockedNote <= state.stage; });
    document.dispatchEvent(new CustomEvent('saffron:selected', { detail: sel }));
    announce(T('plan.chosen', { name: sel.product_name }, '{name} chosen. Step 4 is open: book a free call with an advisor.'));
    goTo(4);
  }

  // ---------- engine status ----------
  async function ping() {
    try { await Api.health(); document.documentElement.classList.remove('is-offline'); }
    catch { document.documentElement.classList.add('is-offline'); }
  }

  // ---------- boot ----------
  if (form) Form.mount(form);
  setStage(1);
  renderPersonas();
  document.addEventListener('saffron:lang', () => document.querySelectorAll('[data-persona] [data-i18n]').forEach(e => window.SaffronI18n.apply(e.parentNode)));
  ping();
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-persona]');
    if (b) loadPersona(b.dataset.persona, b);
  });

  window.SaffronApp = { state, loadPersona, submit, goTo, choose, applyPerson, setStage };
})();
