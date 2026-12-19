/* insure by saffron — demo account + demo purchase.
   Everything stays in this browser (localStorage); no password, no payment, nothing leaves the device.
   The purchase flow mirrors a real one (proposal review → nominee → declarations → pay) so the journey
   can be demonstrated end to end, and every screen says it is a demo. Declarations start unticked. */
(function () {
  'use strict';
  const F = window.SaffronFormat, UI = window.SaffronUI;
  const T = (k, v, en) => window.SaffronI18n.t(k, v, en);
  const $ = s => document.querySelector(s);
  const esc = UI.esc;
  const KEY = 'saffron-demo-account';

  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch (e) { return null; } };
  const save = a => { try { localStorage.setItem(KEY, JSON.stringify(a)); } catch (e) { /* private mode */ } };
  let acct = load();

  function headerState() {
    const b = $('#accountBtn');
    if (!b) return;
    b.querySelector('span').textContent = acct ? acct.name.split(' ')[0] : T('acct.signin', null, 'Sign in');
  }

  // ---------- account dialog ----------
  function renderAccount() {
    const d = $('#accountBody');
    if (!acct) {
      d.innerHTML = `<h2 class="dialog__title" id="accountTitle">${T('acct.title', null, 'Your demo account')}</h2>
        <p class="hint">${T('acct.why', null, 'Keeps your bookings and demo policies on this device. No password, and nothing is sent anywhere.')}</p>
        <form id="acctForm" class="dialog__form" novalidate>
          <div class="field"><label class="field__label" for="acctName">${T('acct.name', null, 'Your name')}</label><div class="input"><input id="acctName" autocomplete="name" maxlength="80" aria-describedby="acctName-err"></div><p class="field__error" id="acctName-err" aria-live="polite"></p></div>
          <div class="field"><label class="field__label" for="acctEmail">${T('acct.email', null, 'Email')}</label><div class="input"><input id="acctEmail" type="email" autocomplete="email" maxlength="120" aria-describedby="acctEmail-err"></div><p class="field__error" id="acctEmail-err" aria-live="polite"></p></div>
          <button class="btn btn--primary" type="submit">${T('acct.create', null, 'Continue')}</button>
        </form>`;
      return;
    }
    d.innerHTML = `<h2 class="dialog__title" id="accountTitle">${T('acct.hello', { name: esc(acct.name.split(' ')[0]) }, 'Hello, {name}')}</h2>
      <p class="hint">${esc(acct.email)} · ${T('acct.demo', null, 'demo account on this device')}</p>
      <h3 class="bd__title">${T('acct.policies', null, 'Demo policies')}</h3>
      ${(acct.policies || []).length ? `<ul class="acct-list">${acct.policies.map(p => `<li><strong>${esc(p.product_name)}</strong> · <span class="num">${F.short(p.sum_assured)}</span> · <span class="num">${F.inr(p.price)}</span> ${esc(p.per)}<br><span class="hint">${esc(p.number)} · ${T('acct.nominee', { n: esc(p.nominee) }, 'nominee {n}')} · ${T('acct.freelook', { d: esc(p.freelook) }, 'free-look until {d}')}</span></li>`).join('')}</ul>` : `<p class="hint">${T('acct.none', null, 'None yet.')}</p>`}
      <h3 class="bd__title">${T('acct.bookings', null, 'Advisor bookings')}</h3>
      ${(acct.bookings || []).length ? `<ul class="acct-list">${acct.bookings.map(b => `<li><strong>${esc(b.advisor_name)}</strong> · ${esc(b.slot_start.replace('T', ' ').slice(0, 16))} IST · ${esc(b.mode)}<br><span class="hint">${esc(b.booking_id)}</span></li>`).join('')}</ul>` : `<p class="hint">${T('acct.none', null, 'None yet.')}</p>`}
      <button type="button" class="link" id="acctOut">${T('acct.signout', null, 'Sign out and clear this device')}</button>`;
  }

  function openDialog(id) { const d = $('#' + id); if (!d.open) d.showModal(); window.SaffronScroll && SaffronScroll.stop(); }
  function closeDialog(d) { d.close(); }
  document.querySelectorAll('dialog.dialog').forEach(d => d.addEventListener('close', () => window.SaffronScroll && SaffronScroll.start()));

  // ---------- purchase (demo) ----------
  function renderBuy() {
    const st = window.SaffronApp.state, sel = st.selection, body = $('#buyBody');
    if (!sel) { body.innerHTML = `<p>${T('buy.need_plan', null, 'Choose a plan in step 3 first.')}</p>`; return; }
    const q = sel.quote, p = st.person;
    body.innerHTML = `<h2 class="dialog__title" id="buyTitle">${T('buy.title', null, 'Buy online')} <span class="tag">${T('demo', null, 'Demo')}</span></h2>
      <p class="hint">${T('buy.demo', null, 'A walk-through of buying online. No money moves and no policy is issued: Saffron Life is fictional.')}</p>
      <section class="buy-review">
        <h3 class="bd__title">${T('buy.review', null, '1. Check your plan')}</h3>
        <dl class="buy-dl">
          <div><dt>${T('buy.plan', null, 'Plan')}</dt><dd>${esc(sel.product_name)}</dd></div>
          <div><dt>${UI.term('sum_assured')}</dt><dd class="num">${F.inr(q.sum_assured)}</dd></div>
          <div><dt>${UI.term('term')}</dt><dd class="num">${T('sb.years', { n: q.term }, '{n} years')}</dd></div>
          <div><dt>${UI.term('premium')}</dt><dd><span class="num">${F.inr(q.total_instalment)}</span> ${esc(T('per.' + q.mode, null, q.mode))}</dd></div>
          ${(q.riders || []).filter(r => r.instalment).map(r => `<div><dt>+ ${esc(r.name.replace('Saffron Life ', ''))}</dt><dd class="num">${F.inr(r.sum_assured)}</dd></div>`).join('')}
          <div><dt>${T('buy.life', null, 'Life assured')}</dt><dd>${esc(p.full_name || '')}, ${p.age} · ${esc(T('opt.smoker_status.' + p.smoker_status, null, p.smoker_status === 'smoker' ? 'uses tobacco' : 'no tobacco'))}</dd></div>
        </dl>
        <p class="price-note">${T('disclaimer.price', null, 'Illustrative price from fictional Saffron products, not an offer.')}</p>
      </section>
      <form id="buyForm" class="dialog__form" novalidate>
        <h3 class="bd__title">${T('buy.nominee_h', null, '2. Who should receive the money?')}</h3>
        <p class="hint">${T('buy.nominee_why', null, 'Your nominee. You must name at least one, and you can change it any time (IRDAI).')}</p>
        <div class="buy-grid">
          <div class="field"><label class="field__label" for="nomName">${T('buy.nom_name', null, 'Nominee’s full name')}</label><div class="input"><input id="nomName" maxlength="80" aria-describedby="nomName-err"></div><p class="field__error" id="nomName-err" aria-live="polite"></p></div>
          <div class="field"><label class="field__label" for="nomRel">${T('buy.nom_rel', null, 'Relationship to you')}</label><div class="input input--select"><select id="nomRel" aria-describedby="nomRel-err">
            <option value="">${T('f.choose', null, 'Choose…')}</option>${['spouse', 'child', 'parent', 'sibling', 'other'].map(r => `<option value="${r}">${esc(T('rel.' + r, null, r[0].toUpperCase() + r.slice(1)))}</option>`).join('')}</select></div><p class="field__error" id="nomRel-err" aria-live="polite"></p></div>
        </div>
        <h3 class="bd__title">${T('buy.declare_h', null, '3. Your declarations')}</h3>
        <label class="check"><input type="checkbox" id="decHealth" aria-describedby="decHealth-err"><span>${T('buy.dec_health', null, 'My answers about health, tobacco and income are true. I understand a claim can be questioned in the first 3 years if something was not disclosed.')}</span></label>
        <p class="field__error" id="decHealth-err" aria-live="polite"></p>
        <label class="check"><input type="checkbox" id="decRead" aria-describedby="decRead-err"><span>${T('buy.dec_read', null, 'I have read what this plan does not cover.')}</span></label>
        <p class="field__error" id="decRead-err" aria-live="polite"></p>
        <p class="hint">${T('buy.freelook', null, 'Free-look: after you receive the policy you have 30 days to cancel it if it isn’t right for you (IRDAI).')}</p>
        <button type="submit" class="btn btn--primary" id="buyPay"><span class="btn__spin" aria-hidden="true"></span><span class="btn__label">${T('buy.pay', { amt: F.inr(q.total_instalment) }, 'Pay {amt} (demo)')}</span></button>
      </form>`;
  }

  function buy(e) {
    e.preventDefault();
    const errs = [];
    const set = (id, m) => { $('#' + id + '-err').textContent = m || ''; const i = $('#' + id); m ? i.setAttribute('aria-invalid', 'true') : i.removeAttribute('aria-invalid'); if (m) errs.push(id); };
    set('nomName', $('#nomName').value.trim().length < 2 ? T('buy.err_nom', null, 'Nominee’s full name: please enter it.') : '');
    set('nomRel', !$('#nomRel').value ? T('buy.err_rel', null, 'Relationship: please choose one.') : '');
    set('decHealth', !$('#decHealth').checked ? T('buy.err_dec', null, 'Please confirm this to continue.') : '');
    set('decRead', !$('#decRead').checked ? T('buy.err_dec', null, 'Please confirm this to continue.') : '');
    if (errs.length) { $('#' + errs[0]).focus(); return; }
    const st = window.SaffronApp.state, q = st.selection.quote;
    const btn = $('#buyPay'); btn.classList.add('is-busy'); btn.setAttribute('aria-busy', 'true');
    setTimeout(() => {
      const fl = new Date(); fl.setHours(0, 0, 0, 0); fl.setDate(fl.getDate() + 30);
      const pol = { number: 'DEMO-' + Math.random().toString(36).slice(2, 8).toUpperCase(), product_name: st.selection.product_name, sum_assured: q.sum_assured,
        price: q.total_instalment, per: T('per.' + q.mode, null, q.mode), nominee: $('#nomName').value.trim(), freelook: fl.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) };
      acct = acct || { name: st.person.full_name || 'Guest', email: '', policies: [], bookings: [] };
      (acct.policies = acct.policies || []).push(pol);
      save(acct); headerState();
      $('#buyBody').innerHTML = `<div class="adv-done"><h2 class="dialog__title" tabindex="-1" id="buyDone">${T('buy.done', null, 'Done: your demo policy')}</h2>
        <p><strong>${esc(pol.product_name)}</strong> · <span class="num">${F.inr(pol.sum_assured)}</span></p>
        <p class="hint">${T('buy.done_ref', { n: esc(pol.number), d: esc(pol.freelook) }, 'Reference {n}. Free-look until {d}. This is a demo; no policy exists and nothing was charged.')}</p>
        <button type="button" class="btn btn--quiet btn--sm" data-close-dialog>${T('close', null, 'Close')}</button></div>`;
      $('#buyDone').focus();
    }, 700);
  }

  // ---------- events ----------
  document.addEventListener('click', e => {
    if (e.target.closest('#accountBtn')) { renderAccount(); return openDialog('accountDialog'); }
    if (e.target.closest('[data-buy-open]')) { renderBuy(); return openDialog('buyDialog'); }
    const c = e.target.closest('[data-close-dialog]');
    if (c) return closeDialog(c.closest('dialog'));
    if (e.target.matches('dialog.dialog')) return closeDialog(e.target);   // backdrop
    if (e.target.closest('#acctOut')) { try { localStorage.removeItem(KEY); } catch (err) {} acct = null; headerState(); renderAccount(); }
  });
  document.addEventListener('submit', e => {
    if (e.target.id === 'buyForm') return buy(e);
    if (e.target.id !== 'acctForm') return;
    e.preventDefault();
    const name = $('#acctName').value.trim(), email = $('#acctEmail').value.trim();
    $('#acctName-err').textContent = name.length < 2 ? T('adv.err_name', null, 'Your name: please enter at least 2 letters.') : '';
    $('#acctEmail-err').textContent = !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ? T('acct.err_email', null, 'Email: enter one like name@example.com.') : '';
    if (name.length < 2) return $('#acctName').focus();
    if ($('#acctEmail-err').textContent) return $('#acctEmail').focus();
    acct = { name, email, policies: (acct && acct.policies) || [], bookings: (acct && acct.bookings) || [] };
    save(acct); headerState(); renderAccount();
  });
  document.addEventListener('saffron:booked', e => {
    acct = acct || { name: e.detail.name, email: e.detail.contact.includes('@') ? e.detail.contact : '', policies: [], bookings: [] };
    (acct.bookings = acct.bookings || []).push(e.detail);
    save(acct); headerState();
  });
  document.addEventListener('saffron:lang', headerState);
  headerState();
})();
