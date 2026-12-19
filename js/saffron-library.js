/* insure by saffron — the library: all 14 plans, the glossary (learn) and a claims checklist.
   Plans and glossary come from the engine (the data pack), so nothing here is invented. "Try this plan"
   opens it in the sandbox when your details allow it; otherwise it says why. */
(function () {
  'use strict';
  const F = window.SaffronFormat, Api = window.SaffronApi, UI = window.SaffronUI;
  const T = (k, v, en) => window.SaffronI18n.t(k, v, en);
  const $ = s => document.querySelector(s);
  const esc = UI.esc;
  let plans = [], glossary = [];

  // ---------- catalogue ----------
  const typeKey = t => 'type.' + t.replace(/\s/g, '_').toLowerCase();
  const ppoText = s => String(s || '').split(';').map(p => UI.termText(p)).join(', ');
  // Data-pack prose: escaped first, then the pack's light markdown (*word*, **word**) becomes real emphasis.
  const rich = s => esc(s).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/\*([^*\s][^*]*?)\*/g, '<em>$1</em>').replace(/`([^`]+)`/g, '$1');
  // Each data-pack field has its own key, so a non-English page sends it through machine translation.
  const field = (p, f, en) => T('plan.' + f + '.' + p.product_id, null, en);
  const bullets = (p, f, en) => {
    const items = String(en || '').split(';').map(x => x.trim()).filter(Boolean).map(x => x.charAt(0).toUpperCase() + x.slice(1));
    return items.length > 1
      ? `<ul class="lib-plan__list">${items.map((x, i) => `<li>${rich(T('plan.' + f + '.' + p.product_id + '.' + i, null, x))}</li>`).join('')}</ul>`
      : `<p>${rich(field(p, f, en || '—'))}</p>`;
  };
  const par = v => v ? (v.startsWith('non') ? T('lib.nonpar', null, 'Non-participating') : T('lib.par', null, 'Participating')) : '';
  const planText = p => [p.product_name, T(typeKey(p.product_type), null, p.product_type), p.product_type, p.plain_language_summary,
    T('plan.summary.' + p.product_id, null, p.plain_language_summary), p.key_features, field(p, 'features', p.key_features)].join(' ').toLowerCase();

  // The type filter is redrawn on every language switch; the chosen type stays chosen.
  function renderTypes() {
    const now = (document.querySelector('input[name="plan-type"]:checked') || {}).value || '';
    const types = [...new Set(plans.map(p => p.product_type))];
    const opt = (v, label) => `<label class="choice__opt"><input type="radio" name="plan-type" value="${esc(v)}"${v === now ? ' checked' : ''}><span>${esc(label)}</span></label>`;
    $('#planTypes').innerHTML = opt('', T('lib.all', null, 'All')) + types.map(t => opt(t, T(typeKey(t), null, t))).join('');
  }

  function renderPlans() {
    const q = ($('#planSearch').value || '').trim().toLowerCase();
    const type = (document.querySelector('input[name="plan-type"]:checked') || {}).value || '';
    const list = plans.filter(p => (!type || p.product_type === type) &&
      (!q || planText(p).includes(q)));
    $('#planCount').textContent = T('lib.count', { n: list.length, total: plans.length }, '{n} of {total} plans');
    $('#planCards').innerHTML = list.map(p => `<li><article class="lib-plan">
      <p class="lib-plan__type">${esc(T(typeKey(p.product_type), null, p.product_type))}${p.participation ? ' · ' + esc(par(p.participation)) : ''}</p>
      <h3 class="lib-plan__name">${esc(p.product_name)}</h3>
      <p class="lib-plan__sum">${rich(T('plan.summary.' + p.product_id, null, p.plain_language_summary))}</p>
      <dl class="lib-plan__facts">
        <div><dt>${T('lib.ages', null, 'Ages to join')}</dt><dd class="num">${p.min_entry_age}–${p.max_entry_age}</dd></div>
        <div><dt>${UI.term('sum_assured')}</dt><dd class="num">${p.min_sum_assured_inr ? F.short(p.min_sum_assured_inr) + '–' + F.short(p.max_sum_assured_inr) : T('lib.from_premium', null, 'Set by premium')}</dd></div>
        <div><dt>${UI.term('ppo')}</dt><dd>${esc(ppoText(p.premium_payment_options))}</dd></div>
        <div><dt>${T('lib.nri', null, 'For NRIs')}</dt><dd>${p.nri_eligible ? T('yes', null, 'Yes') : T('no', null, 'No')}</dd></div>
      </dl>
      <details class="lib-plan__more"><summary>${T('lib.details', null, 'Benefits and exclusions')}</summary>
        <h4>${UI.term('death_benefit')}</h4>${bullets(p, 'death', p.death_benefit)}
        <h4>${UI.term('maturity')}</h4>${bullets(p, 'maturity', p.maturity_benefit)}
        ${p.survival_benefits ? `<h4>${T('lib.survival', null, 'Paid along the way')}</h4>${bullets(p, 'survival', p.survival_benefits)}` : ''}
        ${p.key_features ? `<h4>${T('lib.features', null, 'Key features')}</h4>${bullets(p, 'features', p.key_features)}` : ''}
        <h4>${UI.term('exclusions')}</h4>${bullets(p, 'excl', p.key_exclusions)}
        ${p.lock_in_years ? `<h4>${UI.term('lock_in')}</h4><p class="num">${T('sb.years', { n: p.lock_in_years }, '{n} years')}</p>` : ''}
      </details>
      <button type="button" class="btn btn--quiet btn--sm" data-try-plan="${p.product_id}">${T('lib.try', null, 'Try this plan')}</button>
      <p class="lib-plan__why" data-why-for="${p.product_id}" aria-live="polite"></p>
    </article></li>`).join('') || `<li class="hint">${T('lib.none', null, 'No plan matches. Try another word.')}</li>`;
    UI.applyTerms($('#planCards'));
  }

  function tryPlan(pid) {
    const st = window.SaffronApp.state;
    const why = document.querySelector(`[data-why-for="${pid}"]`);
    if (!st.recommendation) { why.textContent = T('lib.need_details', null, 'Answer the questions in step 1 first, then try this plan with your numbers.'); return; }
    if (!st.recommendation.eligible.includes(pid)) {
      const out = st.recommendation.ineligible.find(x => x.product_id === pid);
      why.textContent = out ? UI.msg(out.errors[0]) : T('lib.not_eligible', null, 'This plan isn’t open to you on your current details.');
      return;
    }
    const radio = document.querySelector(`#planList input[value="${pid}"]`);
    if (radio) { radio.checked = true; window.SaffronSandbox.selectPlan(pid); }
    window.SaffronApp.goTo(3);
  }

  // ---------- glossary ----------
  function renderGlossary() {
    const q = ($('#glossSearch').value || '').trim().toLowerCase();
    const list = glossary.filter(g => !q || [g.term, g.definition, gTerm(g), gDef(g)].join(' ').toLowerCase().includes(q));
    const bySec = {};
    list.forEach(g => (bySec[g.section] = bySec[g.section] || []).push(g));
    $('#glossCount').textContent = T('lib.gcount', { n: list.length }, '{n} terms');
    $('#glossList').innerHTML = Object.entries(bySec).map(([sec, gs]) => `<section class="gloss-sec"><h3 class="bd__title">${esc(T('gsec.' + sec, null, sec))}</h3>
      <dl>${gs.map(g => `<div class="gloss" id="g-${slug(g.term)}"><dt>${esc(gTerm(g))}${g.irdai ? ` <span class="tag tag--irdai" title="${esc(T('lib.irdai_title', null, 'A real Indian regulatory rule'))}">IRDAI</span>` : ''}</dt>
        <dd>${rich(gDef(g))}</dd></div>`).join('')}</dl></section>`).join('')
      || `<p class="hint">${T('lib.gnone', null, 'No term matches. Try another word.')}</p>`;
  }
  const gTerm = g => T('gterm.' + slug(g.term), null, g.term);
  const gDef = g => T('gdef.' + slug(g.term), null, g.definition.replace(/\*\*\[IRDAI\]\*\*\s*/g, ''));
  const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  // ---------- claims checklist (ticks kept on this device) ----------
  const KEY = 'saffron-claims';
  function loadTicks() { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } }
  document.addEventListener('change', e => {
    if (e.target.matches('#claimList input[type=checkbox]')) {
      const t = loadTicks(); t[e.target.value] = e.target.checked;
      try { localStorage.setItem(KEY, JSON.stringify(t)); } catch (err) { /* private mode */ }
      const n = document.querySelectorAll('#claimList input:checked').length, all = document.querySelectorAll('#claimList input').length;
      $('#claimProgress').textContent = T('claims.progress', { n, all }, '{n} of {all} ready');
    }
    if (e.target.name === 'plan-type') renderPlans();
  });
  function initClaims() {
    const t = loadTicks();
    document.querySelectorAll('#claimList input[type=checkbox]').forEach(c => (c.checked = !!t[c.value]));
    const n = document.querySelectorAll('#claimList input:checked').length, all = document.querySelectorAll('#claimList input').length;
    $('#claimProgress').textContent = T('claims.progress', { n, all }, '{n} of {all} ready');
  }

  // ---------- boot ----------
  document.addEventListener('input', e => {
    if (e.target.id === 'planSearch') renderPlans();
    if (e.target.id === 'glossSearch') renderGlossary();
  });
  document.addEventListener('click', e => { const b = e.target.closest('[data-try-plan]'); if (b) tryPlan(b.dataset.tryPlan); });
  document.addEventListener('saffron:speak', () => plans.length && renderPlans());
  document.addEventListener('saffron:lang', () => { plans.length && (renderTypes(), renderPlans()); glossary.length && renderGlossary(); initClaims(); });

  async function boot() {
    initClaims();
    try {
      [plans, glossary] = await Promise.all([Api.products(), Api.glossary()]);
      renderTypes(); renderPlans(); renderGlossary();
    } catch (e) {
      $('#planCards').innerHTML = `<li class="hint">${T('lib.offline', null, 'The plan list needs the calculator engine running.')}</li>`;
    }
  }
  boot();
  window.SaffronLibrary = { glossary: () => glossary, plans: () => plans, slug };
})();
