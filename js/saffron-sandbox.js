/* insure by saffron — Stage 3: shape your plan.
   Controls are built from /api/plan-options, so they only offer values the plan allows. Every change is
   priced by /api/quote (one request at a time, the older one aborted). If the engine has to cap
   something (a rider over its limit, a ULIP premium under the minimum) the price still shows, with a
   banner saying what changed and why. The price rolls visually; screen readers hear the settled value once. */
(function () {
  'use strict';
  const F = window.SaffronFormat, Api = window.SaffronApi, UI = window.SaffronUI;
  const T = (k, v, en) => window.SaffronI18n.t(k, v, en);
  const $ = s => document.querySelector(s);
  const esc = UI.esc, term = UI.term;

  const S = { person: null, rec: null, products: null, product: null, opts: null, sel: null, quote: null, lastGood: null, compare: [] };
  const optCache = new Map();

  // ---------- data ----------
  async function products() {
    if (!S.products) S.products = await Api.products();
    return S.products;
  }
  async function options(pid) {
    const k = pid + '|' + S.person.age + '|' + JSON.stringify(S.person).length;
    if (!optCache.has(k)) optCache.set(k, Api.request('/api/plan-options', { method: 'POST', body: { person: S.person, product_id: pid }, cacheable: true }));
    return optCache.get(k);
  }

  // ---------- plan list ----------
  async function renderPlans() {
    const all = await products();
    const rec = S.rec, eligible = new Set(rec.eligible), recommended = rec.basket[0] && rec.basket[0].product_id;
    const byType = {};
    all.filter(p => eligible.has(p.product_id)).forEach(p => (byType[p.product_type] = byType[p.product_type] || []).push(p));
    const typeName = t => T('type.' + t.replace(/\s/g, '_').toLowerCase(), null, t);
    $('#planList').innerHTML = Object.entries(byType).map(([type, list]) => `
      <fieldset class="plan-group"><legend>${esc(typeName(type))}</legend><div class="plan-group__grid">
        ${list.map(p => `<label class="plan-card">
          <input type="radio" name="plan" value="${p.product_id}" ${p.product_id === S.product ? 'checked' : ''}>
          <span class="plan-card__body">
            <span class="plan-card__name">${esc(p.product_name)}${p.product_id === recommended ? ` <span class="tag">${T('plan.suggested', null, 'Suggested')}</span>` : ''}</span>
          </span></label>`).join('')}
      </div></fieldset>`).join('') +
      (rec.ineligible.length ? `<details class="plan-out"><summary>${T('plan.out', { n: rec.ineligible.length }, 'Plans you can’t take, and why ({n})')}</summary>
        <ul>${rec.ineligible.map(x => `<li><strong>${esc(x.product_name)}</strong>: ${esc(UI.msg(x.errors[0]))}</li>`).join('')}</ul></details>` : '');
  }

  // ---------- controls ----------
  function seg(name, items, current, label) {
    return `<div class="sb-field"><p class="sb-label" id="lbl-${name}">${label}</p>
      <div class="choice" role="radiogroup" aria-labelledby="lbl-${name}">${items.map(([v, l]) => `
        <label class="choice__opt"><input type="radio" name="sb-${name}" value="${v}" ${String(v) === String(current) ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div></div>`;
  }

  function range(name, min, max, step, value, label, fmt) {
    const pct = max > min ? ((value - min) / (max - min)) * 100 : 0;
    return `<div class="sb-field sb-range">
      <div class="sb-range__head"><label class="sb-label" for="sb-${name}">${label}</label><output class="sb-range__out num" id="out-${name}" for="sb-${name}">${fmt(value)}</output></div>
      <input type="range" id="sb-${name}" name="${name}" min="${min}" max="${max}" step="${step}" value="${value}" style="--fill:${pct}%" aria-valuetext="${esc(fmt(value))}">
      <div class="sb-range__ends num" aria-hidden="true"><span>${fmt(min)}</span><span>${fmt(max)}</span></div></div>`;
  }

  function coverMax() {
    const o = S.opts;
    const room = S.rec.caps ? S.rec.caps.new_cover_room : o.sum_assured.max;
    return Math.max(o.sum_assured.min, Math.min(o.sum_assured.max, room || o.sum_assured.max));
  }

  function defaults() {
    const o = S.opts, rec = S.rec.basket[0];
    const fromRec = rec && rec.product_id === S.product;
    const ppo = fromRec && o.ppos.find(p => p.ppo === rec.ppo) ? rec.ppo : o.ppos[0].ppo;
    const terms = o.ppos.find(p => p.ppo === ppo).terms;
    const want = fromRec ? rec.term : (S.person.preferred_policy_term_years || 25);
    const t = terms.reduce((a, b) => Math.abs(b - want) < Math.abs(a - want) ? b : a, terms[0]);
    const sel = { ppo, term: t, mode: o.modes.includes('monthly') ? 'monthly' : o.modes[0], riders: {} };
    if (o.linked) {
      sel.annual_premium = Math.max(o.premium.min, 60_000);
      sel.sa_multiple = o.sa_multiples[0];
      sel.fund_id = o.funds[0] && o.funds[0].fund_id;
    } else {
      const target = fromRec ? rec.sum_assured : S.rec.recommended_cover || o.sum_assured.min;
      sel.sum_assured = Math.min(coverMax(), Math.max(o.sum_assured.min, Math.round(target / o.sum_assured.step) * o.sum_assured.step));
    }
    return sel;
  }

  function renderControls() {
    const o = S.opts, s = S.sel;
    const ppo = o.ppos.find(p => p.ppo === s.ppo) || o.ppos[0];
    const terms = ppo.terms;
    const ppoLabel = p => UI.termText(p);
    let html = '';
    if (o.linked) {
      html += range('annual_premium', o.premium.min, Math.min(o.premium.max || 1e6, 1_000_000), 1000, s.annual_premium, T('sb.premium_year', null, 'What you put in each year'), F.inr);
      html += `<p class="sb-hint">${T('sb.premium_min', { min: F.inr(o.premium.min) }, 'At least {min} a year. Type a smaller amount and we’ll raise it to the minimum, and tell you.')}</p>
        <div class="sb-field"><label class="sb-label" for="sb-premium-exact">${T('sb.premium_exact', null, 'Or type an exact yearly amount')}</label>
        <div class="input input--money"><span class="input__affix" aria-hidden="true">₹</span><input id="sb-premium-exact" class="num" inputmode="numeric" value="${F.group(s.annual_premium)}"></div></div>`;
      html += seg('sa_multiple', o.sa_multiples.map(m => [m, T('sb.times', { m }, '{m}× what you put in')]), s.sa_multiple, term('sum_assured'));
      html += `<div class="sb-field"><p class="sb-label" id="lbl-fund">${term('fund')}</p><div class="fund-list" role="radiogroup" aria-labelledby="lbl-fund">${o.funds.map(f => `
        <label class="fund"><input type="radio" name="sb-fund_id" value="${f.fund_id}" ${f.fund_id === s.fund_id ? 'checked' : ''}>
          <span><strong>${esc(f.fund_name)}</strong> <span class="hint">${T('risk.' + f.risk_level, null, f.risk_level + ' risk')} · ${T('sb.fmc', { fmc: f.fmc_pct_pa }, '{fmc}% a year fund charge')}</span></span></label>`).join('')}</div></div>`;
    } else {
      html += range('sum_assured', o.sum_assured.min, coverMax(), o.sum_assured.step, s.sum_assured, term('sum_assured'), F.short);
    }
    if (terms.length > 1) html += range('term', terms[0], terms[terms.length - 1], 1, s.term, term('term'), v => T('sb.years', { n: v }, '{n} years'));
    else html += `<p class="sb-field"><span class="sb-label">${term('term')}</span> <span class="num">${T('sb.years', { n: terms[0] }, '{n} years')}</span></p>`;
    if (o.ppos.length > 1) html += seg('ppo', o.ppos.map(p => [p.ppo, ppoLabel(p.ppo)]), s.ppo, term('ppo'));
    if (s.ppo !== 'single' && o.modes.length > 1) html += seg('mode', o.modes.map(m => [m, UI.termText(m)]), s.mode, term('mode'));

    if (o.riders.length) {
      html += `<div class="sb-field"><p class="sb-label">${term('riders')}</p><div class="riders">${o.riders.map(r => {
        const st = s.riders[r.rider_id] || {};
        const off = !r.available || (s.ppo === 'single' && !r.included_free);
        const why = !r.available ? UI.msg({ code: 'rider_age', params: {}, message: r.why_not }) : s.ppo === 'single' && !r.included_free ? T('sb.no_riders_single', null, 'Add-ons can’t be added to a one-payment plan.') : '';
        return `<div class="rider ${st.on ? 'is-on' : ''}" data-rider="${r.rider_id}">
          <button type="button" class="rider__toggle" aria-pressed="${r.included_free ? 'true' : !!st.on}" ${off || r.included_free ? 'aria-disabled="true"' : ''} data-rider-toggle="${r.rider_id}">
            <span class="rider__check" aria-hidden="true"></span>
            <span class="rider__name">${esc(T('rider.name.' + r.rider_id, null, r.name.replace('Saffron Life ', '')))}</span>
            <span class="rider__price num" data-rider-price="${r.rider_id}">${r.included_free ? T('sb.included', null, 'Included') : ''}</span>
          </button>
          <p class="rider__benefit">${esc(T('rider.benefit.' + r.rider_id, null, r.benefit))}</p>
          ${why ? `<p class="rider__why">${esc(why)}</p>` : ''}
          ${st.on && r.rate_basis === 'per_1000_rider_sa' && r.max_sa ? range('rider-' + r.rider_id, r.min_sa || 100000, Math.min(r.max_sa, o.linked ? r.max_sa : s.sum_assured), 10000, st.sa, term('sum_assured'), F.short) : ''}
        </div>`; }).join('')}</div></div>`;
    }
    $('#sbControls').innerHTML = html;
    UI.applyTerms($('#sbControls'));
  }

  // ---------- quoting ----------
  let qt;
  function requestQuote(now) {
    clearTimeout(qt);
    $('#sbPrice').classList.add('is-loading');
    $('#sbPrice').setAttribute('aria-busy', 'true');
    qt = setTimeout(runQuote, now ? 0 : 160);
  }

  async function runQuote() {
    const s = S.sel, p = S.person;
    const body = { product_id: S.product, age: p.age, gender: p.gender, smoker_status: p.smoker_status, term: s.term, ppo: s.ppo, mode: s.ppo === 'single' ? 'annual' : s.mode,
      riders: Object.entries(s.riders).filter(([, v]) => v.on).map(([id, v]) => ({ rider_id: id, sum_assured: v.sa })), person: p };
    if (S.opts.linked) Object.assign(body, { annual_premium: s.annual_premium, sa_multiple: s.sa_multiple, fund_id: s.fund_id });
    else body.sum_assured = s.sum_assured;
    try {
      const q = await Api.quote(body);
      S.quote = q;
      if (q.ok) S.lastGood = q;
      showQuote(q);
    } catch (e) {
      if (e.name === 'AbortError') return;
      banners([{ kind: 'error', text: e.message }]);
    } finally {
      $('#sbPrice').classList.remove('is-loading');
      $('#sbPrice').removeAttribute('aria-busy');
    }
  }

  const perMode = m => ({ monthly: T('per.monthly', null, 'a month'), quarterly: T('per.quarterly', null, 'every 3 months'),
    half_yearly: T('per.half_yearly', null, 'every 6 months'), annual: T('per.annual', null, 'a year') }[m] || '');

  function showQuote(q) {
    const good = q.ok ? q : S.lastGood;
    const list = [];
    (q.adjustments || []).forEach(a => list.push({ kind: 'capped', text: UI.msg(a) }));
    (q.errors || []).forEach(a => list.push({ kind: 'error', text: UI.msg(a) }));
    const el = q.eligibility;
    if (el && el.errors) el.errors.forEach(a => list.push({ kind: 'error', text: UI.msg(a) }));
    if (!q.ok && good) list.push({ kind: 'error', text: T('sb.last_good', null, 'The price below is for your last settings that work.') });
    banners(list);
    if (!good) { $('#sbTotal').textContent = '—'; return; }

    // sync controls with what the engine actually applied (snapped cover, capped riders, raised premium)
    if (!S.opts.linked && good.sum_assured !== S.sel.sum_assured) { S.sel.sum_assured = good.sum_assured; syncRange('sum_assured', good.sum_assured, F.short); }
    if (S.opts.linked && good.annual_premium && good.annual_premium !== S.sel.annual_premium) {
      S.sel.annual_premium = good.annual_premium; syncRange('annual_premium', good.annual_premium, F.inr);
      const ex = $('#sb-premium-exact'); if (ex && document.activeElement !== ex) ex.value = F.group(good.annual_premium);
    }
    (good.riders || []).forEach(r => {
      const st = S.sel.riders[r.rider_id];
      if (st && st.sa !== r.sum_assured && r.sum_assured) { st.sa = r.sum_assured; syncRange('rider-' + r.rider_id, r.sum_assured, F.short); }
      const pe = document.querySelector(`[data-rider-price="${r.rider_id}"]`);
      if (pe) pe.textContent = r.instalment ? '+' + F.inr(r.instalment) : T('sb.included', null, 'Included');
    });
    document.querySelectorAll('[data-rider-price]').forEach(pe => {
      const id = pe.dataset.riderPrice;
      if (!(good.riders || []).some(r => r.rider_id === id) && !S.opts.riders.find(r => r.rider_id === id).included_free) pe.textContent = '';
    });

    UI.roll($('#sbTotal'), good.total_instalment, F.inr);
    $('#sbPer').textContent = perMode(good.mode);
    const rows = [[UI.termText('premium') + ' · ' + T('sb.base', null, 'base plan'), F.inr(good.base.instalment)],
      ...(good.riders || []).filter(r => r.instalment).map(r => ['+ ' + T('rider.name.' + r.rider_id, null, r.name.replace('Saffron Life ', '')), F.inr(r.instalment)])];
    $('#sbLines').innerHTML = rows.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd class="num">${b}</dd></div>`).join('') +
      `<div class="sb-lines__sum"><dt>${T('sb.yearly', null, 'In a year')}</dt><dd class="num">${F.inr(good.yearly_cost)}</dd></div>
       <div><dt>${T('sb.total', { n: good.ppt }, 'Paid over {n} years')}</dt><dd class="num">${F.inr(good.total_paid)}</dd></div>`;
    $('#sbFacts').innerHTML = `<span>${term('sum_assured')} <b class="num">${F.short(good.sum_assured)}</b></span>
      <span>${term('term')} <b class="num">${T('sb.years', { n: good.term }, '{n} years')}</b></span>
      <span>${term('ppt')} <b class="num">${T('sb.years', { n: good.ppt }, '{n} years')}</b></span>`;
    // Kesaro Return
    const rop = good.return_of_premium;
    $('#sbRefund').hidden = !rop;
    if (rop) $('#sbRefundText').innerHTML = T('sb.refund', { age: rop.at_age, amt: F.inr(rop.amount) },
      'If you’re here at {age}, every base premium comes back to you: <strong class="num">{amt}</strong>. Add-on premiums aren’t refunded.');
    // ULIP projection
    const pr = good.projection;
    $('#sbProjection').hidden = !pr;
    if (pr) $('#sbProjection').innerHTML = `<p class="sb-label">${T('sb.proj', { n: good.term }, 'What it could be worth after {n} years')}</p>
      <div class="proj"><div><span>${T('sb.proj4', null, 'If funds grow 4% a year')}</span><b class="num">${F.short(pr.at_4pct.maturity_value)}</b></div>
      <div><span>${T('sb.proj8', null, 'If funds grow 8% a year')}</span><b class="num">${F.short(pr.at_8pct.maturity_value)}</b></div></div>
      <p class="hint">${T('sb.proj_note', { paid: F.short(pr.at_4pct.premiums_paid), lock: good.lock_in_years || 5 }, 'You put in {paid}. These are illustrations the regulator requires, not promises: market value can go down. Money is locked in for {lock} years.')}</p>`;
    renderExclusions();
    UI.applyTerms($('#sbPrice'));
    UI.say(T('sb.say', { amt: F.inr(good.total_instalment), per: perMode(good.mode), cover: F.short(good.sum_assured) }, '{amt} {per} for {cover} of cover.'), 700);
    document.dispatchEvent(new CustomEvent('saffron:quote', { detail: good }));
  }

  function syncRange(name, v, fmt) {
    const r = document.getElementById('sb-' + name);
    if (!r) return;
    r.value = v;
    r.style.setProperty('--fill', ((v - r.min) / (r.max - r.min) * 100) + '%');
    r.setAttribute('aria-valuetext', fmt(v));
    const out = document.getElementById('out-' + name);
    if (out) out.textContent = fmt(v);
  }

  function banners(list) {
    $('#sbBanners').innerHTML = list.map(b => `<div class="banner banner--${b.kind}">
      <svg viewBox="0 0 16 16" aria-hidden="true">${b.kind === 'error' ? '<circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 4.8v3.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><circle cx="8" cy="11" r=".9" fill="currentColor"/>' : '<path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>'}</svg>
      <p>${b.kind === 'capped' ? `<strong>${T('sb.adjusted', null, 'We adjusted this:')}</strong> ` : ''}${esc(b.text)}</p></div>`).join('');
  }

  function renderExclusions() {
    const o = S.opts;
    const split = s => String(s || '').split(/(?<=\.)\s+(?=[A-Z])/).filter(Boolean);
    const on = o.riders.filter(r => (S.sel.riders[r.rider_id] || {}).on && r.key_exclusions);
    $('#sbExclusions').innerHTML = `<summary>${term('exclusions')}</summary>
      <h4>${esc(o.product_name)}</h4><ul>${split(T('excl.product.' + o.product_id, null, o.key_exclusions)).map(x => `<li>${esc(x)}</li>`).join('')}</ul>
      ${on.map(r => `<h4>${esc(r.name.replace('Saffron Life ', ''))}</h4><ul>${split(r.key_exclusions).map(x => `<li>${esc(x)}</li>`).join('')}</ul>`).join('')}
      <p class="hint">${T('sb.excl_note', null, 'Short summary from the plan’s brochure. The policy document is what counts.')}</p>`;
    UI.applyTerms($('#sbExclusions'));
  }

  // ---------- compare ----------
  function addCompare() {
    const q = S.lastGood;
    if (!q) return;
    const key = q.product_id + q.sum_assured + q.term + q.ppo;
    if (S.compare.some(c => c.key === key)) return UI.say(T('cmp.already', null, 'That plan is already in the comparison.'), 0);
    if (S.compare.length >= 3) S.compare.shift();
    S.compare.push({ key, q, opts: S.opts });
    renderCompare();
    UI.say(T('cmp.added', { n: S.compare.length }, 'Added. {n} in the comparison.'), 0);
  }
  function renderCompare() {
    const box = $('#sbCompare');
    box.hidden = !S.compare.length;
    if (!S.compare.length) return;
    const cols = S.compare;
    const row = (label, f) => `<tr><th scope="row">${label}</th>${cols.map(c => `<td>${f(c)}</td>`).join('')}</tr>`;
    box.innerHTML = `<div class="cmp__head"><h3 class="bd__title">${T('cmp.title', null, 'Side by side')}</h3>
      <button type="button" class="link" data-cmp-clear>${T('cmp.clear', null, 'Clear')}</button></div>
      <div class="cmp__scroll" tabindex="0" role="region" aria-label="${esc(T('cmp.title', null, 'Side by side'))}"><table class="cmp">
      <thead><tr><td></td>${cols.map((c, i) => `<th scope="col">${esc(c.q.product_name)} <button type="button" class="cmp__x" data-cmp-remove="${i}" aria-label="${esc(T('cmp.remove', { name: c.q.product_name }, 'Remove {name}'))}">×</button></th>`).join('')}</tr></thead>
      <tbody>
        ${row(UI.termText('premium'), c => `<b class="num">${F.inr(c.q.total_instalment)}</b> ${esc(perMode(c.q.mode))}`)}
        ${row(UI.termText('sum_assured'), c => `<span class="num">${F.short(c.q.sum_assured)}</span>`)}
        ${row(UI.termText('term'), c => `<span class="num">${T('sb.years', { n: c.q.term }, '{n} years')}</span>`)}
        ${row(UI.termText('ppo'), c => esc(UI.termText(c.q.ppo)))}
        ${row(T('sb.total_short', null, 'Total paid'), c => `<span class="num">${F.inr(c.q.total_paid)}</span>`)}
        ${row(UI.termText('refund'), c => c.q.return_of_premium ? `<span class="num">${F.inr(c.q.return_of_premium.amount)}</span>` : '—')}
        ${row(UI.termText('maturity'), c => esc(c.opts.maturity_benefit || '—'))}
        ${row(UI.termText('death_benefit'), c => esc(c.opts.death_benefit || '—'))}
      </tbody></table></div>
      <p class="price-note">${T('disclaimer.price', null, 'Illustrative price from fictional Saffron products, not an offer.')}</p>`;
  }

  // ---------- events ----------
  async function selectPlan(pid) {
    S.product = pid;
    $('#sbControls').innerHTML = `<p class="hint sb-loading">${T('sb.loading', null, 'Loading this plan’s options…')}</p>`;
    try {
      S.opts = await options(pid);
    } catch (e) { banners([{ kind: 'error', text: e.message }]); return; }
    if (S.product !== pid) return;
    S.sel = defaults();
    $('#sbPlanName').textContent = S.opts.product_name;
    $('#sbPlanSummary').textContent = T('plan.summary.' + pid, null, S.opts.summary || '');
    renderControls();
    requestQuote(true);
  }

  document.addEventListener('change', e => {
    const t = e.target;
    if (t.name === 'plan' && t.closest('#planList')) return selectPlan(t.value);
    if (!t.closest('#sbControls')) return;
    if (t.name === 'sb-ppo') { S.sel.ppo = t.value; const ts = S.opts.ppos.find(p => p.ppo === t.value).terms; if (!ts.includes(S.sel.term)) S.sel.term = ts.reduce((a, b) => Math.abs(b - S.sel.term) < Math.abs(a - S.sel.term) ? b : a); renderControls(); }
    else if (t.name === 'sb-mode') S.sel.mode = t.value;
    else if (t.name === 'sb-sa_multiple') S.sel.sa_multiple = +t.value;
    else if (t.name === 'sb-fund_id') S.sel.fund_id = t.value;
    else if (t.id === 'sb-premium-exact') { const v = F.parse(t.value); if (v) { S.sel.annual_premium = v; } }
    else return;
    requestQuote();
  });

  document.addEventListener('input', e => {
    const t = e.target;
    if (!t.closest || !t.closest('#sbControls')) return;
    if (t.id === 'sb-premium-exact') { const r = F.asTyped(t.value, t.selectionStart); t.value = r.text; t.setSelectionRange(r.caret, r.caret); return; }
    if (t.type !== 'range') return;
    const v = +t.value, name = t.name;
    const fmt = name === 'term' ? v2 => T('sb.years', { n: v2 }, '{n} years') : name === 'annual_premium' ? F.inr : F.short;
    syncRange(name, v, fmt);
    if (name === 'sum_assured') S.sel.sum_assured = v;
    else if (name === 'term') S.sel.term = v;
    else if (name === 'annual_premium') { S.sel.annual_premium = v; const ex = $('#sb-premium-exact'); if (ex) ex.value = F.group(v); }
    else if (name.startsWith('rider-')) S.sel.riders[name.slice(6)].sa = v;
    requestQuote();
  });

  document.addEventListener('click', e => {
    const tg = e.target.closest('[data-rider-toggle]');
    if (tg) {
      if (tg.getAttribute('aria-disabled') === 'true') return;
      const id = tg.dataset.riderToggle, r = S.opts.riders.find(x => x.rider_id === id);
      const st = S.sel.riders[id] = S.sel.riders[id] || { on: false, sa: null };
      st.on = !st.on;
      if (st.on && st.sa == null && r.max_sa) st.sa = Math.min(r.max_sa, S.opts.linked ? r.max_sa : S.sel.sum_assured, Math.max(r.min_sa || 0, S.opts.linked ? 500000 : S.sel.sum_assured));
      document.dispatchEvent(new CustomEvent('saffron:rider', { detail: { id, on: st.on } }));
      renderControls();
      document.querySelector(`[data-rider-toggle="${id}"]`).focus();
      return requestQuote(true);
    }
    if (e.target.closest('#sbCompareAdd')) return addCompare();
    if (e.target.closest('[data-cmp-clear]')) { S.compare = []; return renderCompare(); }
    const rm = e.target.closest('[data-cmp-remove]');
    if (rm) { S.compare.splice(+rm.dataset.cmpRemove, 1); return renderCompare(); }
    if (e.target.closest('#sbChoose')) {
      if (!S.lastGood) return;
      window.SaffronApp.choose({ product_id: S.product, product_name: S.opts.product_name, quote: S.lastGood, selection: S.sel });
    }
  });

  document.addEventListener('saffron:lang', async () => {
    if (!S.rec) return;
    await renderPlans();
    if (S.opts) { renderControls(); if (S.lastGood) showQuote(S.quote || S.lastGood); renderExclusions(); renderCompare(); }
  });
  document.addEventListener('saffron:speak', () => { if (S.opts) { renderControls(); if (S.lastGood) showQuote(S.quote || S.lastGood); renderCompare(); } });

  // ---------- open ----------
  document.addEventListener('saffron:assessed', async e => {
    const r = e.detail;
    S.person = r.person; S.rec = r.recommendation; S.compare = []; S.lastGood = null;
    renderCompare();
    const box = $('#sandbox');
    if (!r.recommendation.eligible.length) { box.hidden = true; return; }
    box.hidden = false;
    S.product = (r.recommendation.basket[0] && r.recommendation.basket[0].product_id) || r.recommendation.eligible[0];
    await renderPlans();
    selectPlan(S.product);
  });

  window.SaffronSandbox = { state: S, selectPlan, set: (k, v) => { S.sel[k] = v; renderControls(); requestQuote(true); } };
})();
