/* insure by saffron — Stage 1 questionnaire.
   Built from SCHEMA so every field gets the same label / hint / error / aria wiring. Rules mirror
   backend/person.py; the server stays the judge and its 422 errors land on the same fields.
   - every error names the field and says what to do, in plain words
   - ₹ fields re-format in lakh/crore grouping as you type, with the amount in words underneath
   - nothing that changes the price is pre-selected (gender, tobacco, riders): you choose
   Public: window.SaffronForm = { mount, read, fill, validateAll, showServerErrors, clear } */
(function () {
  'use strict';
  const F = window.SaffronFormat;
  const T = (k, v, en) => window.SaffronI18n.t(k, v, en);

  const CITIES = ['Ahmedabad', 'Bengaluru', 'Bhopal', 'Bhubaneswar', 'Chandigarh', 'Chennai', 'Coimbatore', 'Delhi', 'Guwahati', 'Hyderabad',
    'Indore', 'Jaipur', 'Kochi', 'Kolkata', 'Lucknow', 'Ludhiana', 'Mumbai', 'Mysuru', 'Nagpur', 'Nashik', 'Patna', 'Pune', 'Surat',
    'Thiruvananthapuram', 'Vadodara', 'Varanasi', 'Visakhapatnam', 'Vijayawada'];
  const TIER1 = ['Mumbai', 'Delhi', 'Bengaluru', 'Chennai', 'Kolkata', 'Hyderabad', 'Pune', 'Ahmedabad'];
  const LANGS = ['English', 'Hindi', 'Urdu', 'Marathi', 'Telugu', 'Malayalam', 'Tamil', 'Odia', 'Punjabi', 'Bengali', 'Kannada', 'Gujarati'];
  const EMPLOYMENT = [['salaried_private', 'Salaried, private company'], ['salaried_government', 'Salaried, government'],
    ['self_employed_professional', 'Self-employed professional'], ['business_owner', 'Business owner'],
    ['gig_or_contract', 'Gig or contract work'], ['homemaker', 'Homemaker'], ['retired', 'Retired']];
  const LOAN_TYPES = [['home', 'Home loan'], ['car', 'Car loan'], ['personal', 'Personal loan'], ['education', 'Education loan']];
  const GOAL_TYPES = [['child_education', "Children's education"], ['child_marriage', "Children's wedding"], ['house_purchase', 'Buying a home'],
    ['parents_care', 'Care for parents'], ['retirement', 'Your retirement']];
  const CONDITIONS = [['hypertension', 'High blood pressure'], ['type2_diabetes', 'Type 2 diabetes'], ['asthma', 'Asthma'], ['thyroid', 'Thyroid']];

  // ---------------------------------------------------------------------------------------------
  // schema: [group, fields]. kind: int | money | pct | text | radio | select | checks | list
  // `when(v)` shows a field only when it applies; hidden fields are neither validated nor sent.
  // ---------------------------------------------------------------------------------------------
  const notWorking = v => ['homemaker', 'retired'].includes(v.employment_type);
  const SCHEMA = [
    { id: 'about', title: 'About you', fields: [
      { name: 'full_name', kind: 'text', label: 'Your first name', optional: true, hint: 'So the summary and your advisor can greet you. Optional.', max: 60, auto: 'given-name' },
      { name: 'age', kind: 'int', label: 'Your age', min: 18, max: 80, hint: 'Age at your last birthday.', suffix: 'years' },
      { name: 'gender', kind: 'radio', label: 'Gender', options: [['female', 'Female'], ['male', 'Male']],
        hint: "Saffron's rate tables price women and men separately." },
      { name: 'city', kind: 'text', label: 'City you live in', list: CITIES, max: 60, auto: 'address-level2' },
      { name: 'residency_status', short: "Where you live", kind: 'radio', label: 'Where do you live?', options: [['resident', 'In India'], ['nri', 'Abroad (NRI)']], def: 'resident',
        hint: 'Some plans are only for residents of India.' },
      { name: 'country_of_residence', kind: 'text', label: 'Country you live in', max: 60, when: v => v.residency_status === 'nri' },
      { name: 'employment_type', kind: 'select', label: 'Type of work', options: EMPLOYMENT },
      { name: 'occupation', kind: 'text', label: 'What you do', optional: true, max: 60, hint: 'For example: teacher, driver, data analyst.' },
      { name: 'annual_income_inr', kind: 'money', label: 'Your yearly income', min: 0, max: 1e9,
        hint: v => notWorking(v) ? ['hint_none', 'Enter 0 if you have no income of your own. A pension counts.'] : ['hint', 'Before tax, from all your work.'],
        rule: v => (!notWorking(v) && v.employment_type && v.annual_income_inr === 0)
          ? T('err.income_zero', null, 'You chose a working role but ₹0 income. Enter your income, or choose homemaker.') : null },
      { name: 'expected_income_growth_pct', kind: 'pct', label: 'Expected yearly pay rise', optional: true, min: 0, max: 30, placeholder: '6',
        hint: 'Leave empty to use 6%.', when: v => !notWorking(v) },
    ]},
    { id: 'health', title: 'Health', fields: [
      { name: 'smoker_status', short: "Tobacco use", kind: 'radio', label: 'Have you used tobacco in the last 12 months?', options: [['non_smoker', 'No'], ['smoker', 'Yes']],
        hint: 'Includes cigarettes, bidis, gutkha and chewing tobacco.' },
      { name: 'height_cm', kind: 'int', label: 'Height', optional: true, min: 120, max: 220, suffix: 'cm' },
      { name: 'weight_kg', kind: 'int', label: 'Weight', optional: true, min: 30, max: 250, suffix: 'kg', hint: 'With height, gives your BMI. Optional.' },
      { name: 'health_conditions', short: "Health conditions", kind: 'checks', label: 'Any of these?', optional: true, options: CONDITIONS,
        hint: "Saffron's sample prices assume standard health; an advisor will ask about these." },
    ]},
    { id: 'family', title: 'Your family', fields: [
      { name: 'has_spouse', short: "Spouse or partner", kind: 'radio', label: 'Do you have a spouse or partner?', options: [['yes', 'Yes'], ['no', 'No']] },
      { name: 'spouse_age', kind: 'int', label: "Your spouse's age", min: 18, max: 100, suffix: 'years', when: v => v.has_spouse === 'yes' },
      { name: 'spouse_working', short: "Spouse's income", kind: 'radio', label: 'Does your spouse earn?', options: [['yes', 'Yes'], ['no', 'No']], when: v => v.has_spouse === 'yes' },
      { name: 'spouse_annual_income_inr', kind: 'money', label: "Your spouse's yearly income", min: 1, max: 1e9,
        hint: 'An estimate is fine.', when: v => v.has_spouse === 'yes' && v.spouse_working === 'yes' },
      { name: 'children_ages', kind: 'list', label: 'Children', item: 'Child', unit: 'age', min: 0, max: 40, add: 'Add a child', maxItems: 8,
        hint: "Add each child's age. Adult children count too if they still depend on you.", optional: true },
      { name: 'parent_ages', kind: 'list', label: 'Parents you support', item: 'Parent', unit: 'age', min: 35, max: 110, add: 'Add a parent', maxItems: 4, optional: true },
    ]},
    { id: 'money', title: 'Money', fields: [
      { name: 'monthly_household_expenses_inr', kind: 'money', label: 'Household costs a month', min: 1, max: 1e7,
        hint: 'Food, rent, school fees, bills. Leave out loan EMIs and insurance.' },
      { name: 'liquid_savings_inr', kind: 'money', label: 'Savings and fixed deposits', optional: true, min: 0, max: 1e10 },
      { name: 'market_investments_inr', kind: 'money', label: 'Mutual funds and shares', optional: true, min: 0, max: 1e10 },
      { name: 'retirement_savings_inr', kind: 'money', label: 'EPF, PPF or NPS', optional: true, min: 0, max: 1e10,
        hint: 'Kept for retirement, so not counted as money your family can use now.' },
      { name: 'individual_life_cover_inr', kind: 'money', label: 'Life cover you already hold', optional: true, min: 0, max: 1e10,
        hint: 'Total cover of policies in your own name, from any insurer.' },
      { name: 'employer_group_life_cover_inr', kind: 'money', label: 'Life cover from your employer', optional: true, min: 0, max: 1e10,
        hint: 'Usually ends if you change jobs.', when: v => !notWorking(v) },
    ]},
    { id: 'loans', title: 'Loans', fields: [{ name: 'loans', kind: 'loans', label: 'Loans you are paying', optional: true }] },
    { id: 'goals', title: 'Goals', fields: [{ name: 'goals', kind: 'goals', label: 'Things your family is saving for', optional: true }] },
    { id: 'prefs', title: 'What you would like', fields: [
      { name: 'monthly_premium_budget_inr', short: "Monthly budget", kind: 'money', label: 'Most you would pay a month', optional: true, min: 0, max: 1e7,
        hint: "We'll still show the cover your family needs, and the cover this budget buys." },
      { name: 'preferred_policy_term_years', short: "Years of cover", kind: 'int', label: 'How many years of cover?', optional: true, min: 5, max: 40, suffix: 'years',
        hint: "Leave empty and we'll suggest one." },
      { name: 'risk_appetite', short: "Market ups and downs", kind: 'radio', label: 'How do you feel about market ups and downs?', optional: true,
        options: [['low', 'Prefer steady'], ['medium', 'Some is fine'], ['high', 'Comfortable']] },
      { name: 'preferred_language', kind: 'select', label: 'Language for your advisor', options: LANGS.map(l => [l, l]), def: 'English' },
    ]},
  ];
  const FIELDS = SCHEMA.flatMap(g => g.fields);

  // ---------------------------------------------------------------------------------------------
  // rendering
  // ---------------------------------------------------------------------------------------------
  let form, values = {};
  const touched = new Set();
  const el = (tag, attrs = {}, html = '') => { const n = document.createElement(tag); for (const k in attrs) if (attrs[k] != null) n.setAttribute(k, attrs[k]); if (html) n.innerHTML = html; return n; };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const key = n => 'f.' + n;
  // a hint that changes with the answers returns [key suffix, English], so each wording has its own translation
  const hintPair = f => { const h = typeof f.hint === 'function' ? f.hint(values) : f.hint; return Array.isArray(h) ? h : ['hint', h]; };
  const hintOf = f => hintPair(f)[1];
  function setHint(h, f) {
    const [suffix, en] = hintPair(f);
    if (!en) { h.textContent = ''; delete h.dataset.i18n; return; }
    h.dataset.i18n = key(f.name) + '.' + suffix; h.dataset.i18nEn = en;
    h.textContent = T(h.dataset.i18n, null, en);
  }

  function fieldShell(f) {
    const id = 'f-' + f.name;
    const wrap = el('div', { class: 'field field--' + f.kind, 'data-field': f.name });
    const isGroup = ['radio', 'checks', 'list', 'loans', 'goals'].includes(f.kind);
    const label = isGroup
      ? el('p', { class: 'field__label', id: id + '-label', 'data-i18n': key(f.name) }, esc(T(key(f.name), null, f.label)))
      : el('label', { class: 'field__label', for: id, 'data-i18n': key(f.name) }, esc(T(key(f.name), null, f.label)));
    if (f.optional) label.insertAdjacentHTML('beforeend', ` <span class="field__opt" data-i18n="f.optional">${esc(T('f.optional', null, 'optional'))}</span>`);
    wrap.append(label);
    return { wrap, id, isGroup };
  }

  function describe(input, id) {
    input.setAttribute('aria-describedby', `${id}-hint ${id}-err`);
  }

  function tail(wrap, f, id) {
    const h = el('p', { class: 'field__hint', id: id + '-hint' });
    setHint(h, f);
    if (f.kind === 'money') wrap.append(el('p', { class: 'field__words', id: id + '-words', 'aria-hidden': 'true' }));
    wrap.append(h, el('p', { class: 'field__error', id: id + '-err', 'aria-live': 'polite' }));
  }

  function render(f) {
    const { wrap, id } = fieldShell(f);
    if (['int', 'pct', 'text', 'money'].includes(f.kind)) {
      const box = el('div', { class: 'input' + (f.kind === 'money' ? ' input--money' : '') + (f.suffix || f.kind === 'pct' ? ' input--suffix' : '') });
      if (f.kind === 'money') box.append(el('span', { class: 'input__affix', 'aria-hidden': 'true' }, '₹'));
      const input = el('input', {
        id, name: f.name, type: 'text', autocomplete: f.auto || 'off', spellcheck: 'false',
        inputmode: f.kind === 'text' ? null : (f.kind === 'pct' ? 'decimal' : 'numeric'),
        placeholder: f.placeholder || null, maxlength: f.kind === 'text' ? f.max : (f.kind === 'money' ? 17 : 5),
        list: f.list ? id + '-list' : null, class: f.kind === 'text' ? null : 'num',
      });
      describe(input, id);
      box.append(input);
      if (f.suffix || f.kind === 'pct') box.append(el('span', { class: 'input__affix input__affix--end', 'aria-hidden': 'true', 'data-i18n': 'unit.' + (f.suffix || 'pct') }, f.suffix || '%'));
      wrap.append(box);
      if (f.list) { const dl = el('datalist', { id: id + '-list' }); f.list.forEach(c => dl.append(el('option', { value: c }))); wrap.append(dl); }
    } else if (f.kind === 'select') {
      const sel = el('select', { id, name: f.name });
      describe(sel, id);
      if (!f.def) sel.append(el('option', { value: '', 'data-i18n': 'f.choose' }, esc(T('f.choose', null, 'Choose…'))));
      f.options.forEach(([v, l]) => sel.append(el('option', { value: v, 'data-i18n': f.name === 'preferred_language' ? null : `opt.${f.name}.${v}` }, esc(f.name === 'preferred_language' ? l : T(`opt.${f.name}.${v}`, null, l)))));
      if (f.def) sel.value = f.def;
      wrap.append(el('div', { class: 'input input--select' }));
      wrap.lastChild.append(sel);
    } else if (f.kind === 'radio' || f.kind === 'checks') {
      const set = el('div', { class: 'choice', role: f.kind === 'radio' ? 'radiogroup' : 'group', 'aria-labelledby': id + '-label', 'aria-describedby': `${id}-hint ${id}-err` });
      f.options.forEach(([v, l], i) => {
        const oid = `${id}-${v}`;
        const inp = el('input', { type: f.kind === 'radio' ? 'radio' : 'checkbox', id: oid, name: f.name, value: v });
        if (f.def === v) inp.checked = true;
        const lab = el('label', { class: 'choice__opt', for: oid });
        lab.append(inp, el('span', { 'data-i18n': `opt.${f.name}.${v}` }, esc(T(`opt.${f.name}.${v}`, null, l))));
        set.append(lab);
      });
      wrap.append(set);
    } else if (f.kind === 'list') {
      wrap.append(el('div', { class: 'chips', 'data-list': f.name }));
      const add = el('button', { type: 'button', class: 'add-btn', 'data-add': f.name, 'aria-describedby': id + '-hint' },
        `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg><span data-i18n="f.${f.name}.add">${esc(T(`f.${f.name}.add`, null, f.add))}</span>`);
      wrap.append(add);
    } else if (f.kind === 'loans' || f.kind === 'goals') {
      wrap.append(el('div', { class: 'rows', 'data-rows': f.name }));
      const label = f.kind === 'loans' ? 'Add a loan' : 'Add a goal';
      wrap.append(el('button', { type: 'button', class: 'add-btn', 'data-add': f.name },
        `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg><span data-i18n="f.${f.name}.add">${esc(T(`f.${f.name}.add`, null, label))}</span>`));
    }
    tail(wrap, f, id);
    if (f.name === 'weight_kg') wrap.append(el('p', { class: 'field__bmi num', id: 'bmiOut', 'aria-live': 'polite' }));
    return wrap;
  }

  // list items (children / parents)
  function addChip(name, val = '') {
    const f = FIELDS.find(x => x.name === name);
    const list = form.querySelector(`[data-list="${name}"]`);
    if (list.children.length >= f.maxItems) return;
    const i = list.children.length;
    const id = `f-${name}-${i}`;
    const chip = el('div', { class: 'chip-input', 'data-index': i });
    chip.innerHTML = `<label for="${id}" class="chip-input__label"><span data-i18n="f.${name}.item">${esc(T(`f.${name}.item`, null, f.item))}</span> ${i + 1}</label>
      <input id="${id}" class="num" type="text" inputmode="numeric" maxlength="3" autocomplete="off" value="${esc(val)}" aria-describedby="${id}-err" data-item="${name}">
      <span class="chip-input__unit" aria-hidden="true" data-i18n="unit.years">yrs</span>
      <button type="button" class="chip-input__remove" data-remove aria-label="${esc(T('f.remove', { what: `${f.item} ${i + 1}` }, 'Remove {what}'))}">
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8m0-8l-8 8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></button>
      <p class="field__error chip-input__err" id="${id}-err" aria-live="polite"></p>`;
    list.append(chip);
    return chip.querySelector('input');
  }

  function rowField(kind, i, name, label, type, extra = {}) {
    const id = `f-${kind}-${i}-${name}`;
    const opts = extra.options;
    const control = opts
      ? `<select id="${id}" data-row-field="${name}" aria-describedby="${id}-err">${opts.map(([v, l]) => `<option value="${v}">${esc(T(`opt.${kind}.${v}`, null, l))}</option>`).join('')}</select>`
      : `<div class="input${type === 'money' ? ' input--money' : ''}${extra.suffix ? ' input--suffix' : ''}">${type === 'money' ? '<span class="input__affix" aria-hidden="true">₹</span>' : ''}
           <input id="${id}" class="num" type="text" inputmode="${type === 'pct' ? 'decimal' : 'numeric'}" maxlength="${type === 'money' ? 17 : 6}" autocomplete="off"
             data-row-field="${name}" ${type === 'money' ? 'data-money' : ''} aria-describedby="${id}-err">
           ${extra.suffix ? `<span class="input__affix input__affix--end" aria-hidden="true">${extra.suffix}</span>` : ''}</div>`;
    return `<div class="row-field" data-row-name="${name}"><label for="${id}" data-i18n="f.${kind}.${name}">${esc(T(`f.${kind}.${name}`, null, label))}</label>${control}
      ${type === 'money' ? `<p class="field__words" aria-hidden="true"></p>` : ''}<p class="field__error" id="${id}-err" aria-live="polite"></p></div>`;
  }

  function addRow(kind, data = {}) {
    const host = form.querySelector(`[data-rows="${kind}"]`);
    if (host.children.length >= 6) return;
    const i = host.children.length;
    const row = el('fieldset', { class: 'row-card', 'data-row': kind, 'data-index': i });
    const title = kind === 'loans' ? T('f.loans.item', { n: i + 1 }, 'Loan {n}') : T('f.goals.item', { n: i + 1 }, 'Goal {n}');
    row.innerHTML = `<legend class="row-card__title">${esc(title)}</legend>
      <button type="button" class="row-card__remove link" data-remove-row>${esc(T('f.remove_short', null, 'Remove'))}</button>
      <div class="row-card__grid">${kind === 'loans'
        ? rowField('loans', i, 'loan_type', 'Kind of loan', 'select', { options: LOAN_TYPES }) +
          rowField('loans', i, 'outstanding_principal_inr', 'Still owed', 'money') +
          rowField('loans', i, 'remaining_tenure_months', 'Months left', 'int', { suffix: 'months' }) +
          rowField('loans', i, 'interest_rate_pct', 'Interest rate', 'pct', { suffix: '%' }) +
          rowField('loans', i, 'emi_inr', 'EMI a month', 'money')
        : rowField('goals', i, 'goal_type', 'Goal', 'select', { options: GOAL_TYPES }) +
          rowField('goals', i, 'target_amount_today_inr', "Cost in today's money", 'money') +
          rowField('goals', i, 'target_year', 'Year you need it', 'int')}</div>
      ${kind === 'loans' ? `<p class="row-card__emi" data-emi-hint aria-live="polite"></p>` : ''}`;
    host.append(row);
    for (const [k, v] of Object.entries(data)) {
      const inp = row.querySelector(`[data-row-field="${k}"]`);
      if (inp && v != null) inp.value = inp.hasAttribute('data-money') ? F.group(v) : v;
    }
    row.querySelectorAll('[data-money]').forEach(syncWords);
    return row;
  }

  function renumber(host, kind) {
    [...host.children].forEach((n, i) => {
      n.dataset.index = i;
      const leg = n.querySelector('legend');
      if (leg) leg.textContent = kind === 'loans' ? T('f.loans.item', { n: i + 1 }, 'Loan {n}') : T('f.goals.item', { n: i + 1 }, 'Goal {n}');
      const lab = n.querySelector('.chip-input__label');
      if (lab) lab.lastChild.textContent = ' ' + (i + 1);
    });
  }

  // ---------------------------------------------------------------------------------------------
  // reading values + validation
  // ---------------------------------------------------------------------------------------------
  function rawOf(f) {
    if (f.kind === 'radio') { const c = form.querySelector(`input[name="${f.name}"]:checked`); return c ? c.value : ''; }
    if (f.kind === 'checks') return [...form.querySelectorAll(`input[name="${f.name}"]:checked`)].map(c => c.value);
    if (f.kind === 'list') return [...form.querySelectorAll(`[data-item="${f.name}"]`)].map(i => i.value.trim());
    if (f.kind === 'loans' || f.kind === 'goals') return [...form.querySelectorAll(`[data-row="${f.name}"]`)].map(r => {
      const o = {}; r.querySelectorAll('[data-row-field]').forEach(i => (o[i.dataset.rowField] = i.value.trim())); return o; });
    const n = form.elements[f.name];
    return n ? n.value.trim() : '';
  }

  function num(kind, s) {
    if (s === '' || s == null) return null;
    if (kind === 'money') return F.parse(s);
    if (!/^-?\d+(\.\d+)?$/.test(s)) return NaN;
    return Number(s);
  }

  function collect() {
    const v = {};
    for (const f of FIELDS) {
      const r = rawOf(f);
      v[f.name] = ['int', 'pct', 'money'].includes(f.kind) ? num(f.kind, r) : r;
    }
    return v;
  }

  const visible = f => !f.when || f.when(values);
  const labelOf = f => f.short ? T(key(f.name) + '.short', null, f.short) : T(key(f.name), null, f.label);

  function checkNumber(f, val, raw) {
    const L = labelOf(f);
    if (val == null) return f.optional ? null : T('err.required', { field: L }, '{field}: please fill this in.');
    if (Number.isNaN(val) || (f.kind === 'int' && !Number.isInteger(val)))
      return T('err.whole_number', { field: L }, '{field}: please enter a whole number, like 32.');
    if (val < f.min || val > f.max) {
      if (f.kind === 'money') return val < f.min
        ? T('err.money_min', { field: L, min: F.inr(f.min) }, '{field}: please enter at least {min}.')
        : T('err.money_max', { field: L, max: F.short(f.max) }, '{field}: that is more than {max}. Please check the number.');
      return T('err.range', { field: L, min: f.min, max: f.max, unit: f.suffix ? ' ' + T('unit.' + f.suffix, null, f.suffix) : (f.kind === 'pct' ? '%' : '') },
        '{field}: please enter a number from {min} to {max}{unit}.');
    }
    return null;
  }

  function validateField(f) {
    if (!visible(f)) return null;
    const val = values[f.name];
    const L = labelOf(f);
    let msg = null;
    if (['int', 'pct', 'money'].includes(f.kind)) msg = checkNumber(f, val);
    else if (f.kind === 'text') {
      if (!val) msg = f.optional ? null : T('err.required', { field: L }, '{field}: please fill this in.');
      else if (f.name === 'city' && !/^[\p{L} .'-]{2,}$/u.test(val)) msg = T('err.city', null, 'City: please use letters only, like Pune.');
    } else if (f.kind === 'radio' || f.kind === 'select') {
      if (!val && !f.optional) msg = T('err.choose', { field: L }, '{field}: please choose one.');
    }
    if (!msg && f.rule) msg = f.rule(values);
    return msg;
  }

  function itemErrors(f) {
    const out = [];
    if (f.kind === 'list') {
      values[f.name].forEach((s, i) => {
        const n = num('int', s);
        if (n == null || Number.isNaN(n) || !Number.isInteger(n) || n < f.min || n > f.max)
          out.push([`${f.name}[${i}]`, T('err.list_age', { item: `${T(`f.${f.name}.item`, null, f.item)} ${i + 1}`, min: f.min, max: f.max }, "{item}: please enter an age from {min} to {max}.")]);
      });
    }
    if (f.kind === 'loans') {
      values.loans.forEach((l, i) => {
        const P = F.parse(l.outstanding_principal_inr), m = num('int', l.remaining_tenure_months), r = num('pct', l.interest_rate_pct), e = F.parse(l.emi_inr);
        const name = `${T('f.loans.item', { n: i + 1 }, 'Loan {n}')}`;
        if (!P) out.push([`loans[${i}].outstanding_principal_inr`, T('err.loan_owed', { loan: name }, '{loan}: how much is still owed?')]);
        if (m == null || Number.isNaN(m) || !Number.isInteger(m) || m < 1 || m > 480) out.push([`loans[${i}].remaining_tenure_months`, T('err.loan_months', { loan: name }, '{loan}: months left should be from 1 to 480.')]);
        if (r == null || Number.isNaN(r) || r < 0 || r > 36) out.push([`loans[${i}].interest_rate_pct`, T('err.loan_rate', { loan: name }, '{loan}: interest rate should be from 0 to 36%.')]);
        if (!e) out.push([`loans[${i}].emi_inr`, T('err.loan_emi', { loan: name }, '{loan}: please enter the EMI.')]);
        else if (P && e > P) out.push([`loans[${i}].emi_inr`, T('err.emi_above', { loan: name }, '{loan}: the EMI is more than the amount still owed. Please check both.')]);
        else if (P && m > 0 && e * m < P) out.push([`loans[${i}].emi_inr`, T('err.emi_small', { loan: name }, "{loan}: at this EMI the loan wouldn't be repaid in the months left. Please check the EMI or the months.")]);
      });
    }
    if (f.kind === 'goals') {
      values.goals.forEach((g, i) => {
        const name = T('f.goals.item', { n: i + 1 }, 'Goal {n}');
        if (!F.parse(g.target_amount_today_inr)) out.push([`goals[${i}].target_amount_today_inr`, T('err.goal_amount', { goal: name }, "{goal}: what would it cost in today's money?")]);
        const y = num('int', g.target_year);
        if (y == null || Number.isNaN(y) || y < 2026 || y > 2100) out.push([`goals[${i}].target_year`, T('err.goal_year', { goal: name }, '{goal}: please enter a year from 2026 to 2100.')]);
      });
    }
    return out;
  }

  // where an error for `path` is shown
  function slotFor(path) {
    let m = path.match(/^(children_ages|parent_ages)\[(\d+)\]$/);
    if (m) { const inp = form.querySelector(`[data-item="${m[1]}"]`) && form.querySelectorAll(`[data-item="${m[1]}"]`)[+m[2]]; return inp && { input: inp, err: document.getElementById(inp.id + '-err') }; }
    m = path.match(/^(loans|goals)\[(\d+)\](?:\.(\w+))?$/);
    if (m) {
      const row = form.querySelectorAll(`[data-row="${m[1]}"]`)[+m[2]];
      if (!row) return null;
      const inp = m[3] ? row.querySelector(`[data-row-field="${m[3]}"]`) : row.querySelector('[data-row-field]');
      return inp && { input: inp, err: document.getElementById(inp.id + '-err') };
    }
    const base = path === 'bmi' ? 'weight_kg' : path;
    const wrap = form.querySelector(`[data-field="${base}"]`);
    if (!wrap) return null;
    return { input: wrap.querySelector('input:not([type=radio]):not([type=checkbox]), select') || wrap.querySelector('.choice'), err: wrap.querySelector(':scope > .field__error'), wrap };
  }

  function setError(path, msg) {
    const s = slotFor(path);
    if (!s || !s.err) return;
    s.err.textContent = msg || '';
    if (s.input) {
      if (msg) s.input.setAttribute('aria-invalid', 'true'); else s.input.removeAttribute('aria-invalid');
    }
    (s.wrap || s.input.closest('.row-field, .chip-input') || s.input).classList.toggle('has-error', !!msg);
  }

  function clearErrors() {
    form.querySelectorAll('.field__error').forEach(e => (e.textContent = ''));
    form.querySelectorAll('[aria-invalid]').forEach(e => e.removeAttribute('aria-invalid'));
    form.querySelectorAll('.has-error').forEach(e => e.classList.remove('has-error'));
  }

  /** Validate one field (and its items) and paint the result. Returns list of [path, msg]. */
  function check(f, paint = true) {
    const errs = [];
    const m = validateField(f);
    if (m) errs.push([f.name, m]);
    if (visible(f)) errs.push(...itemErrors(f));
    if (paint) {
      setError(f.name, m);
      if (['list', 'loans', 'goals'].includes(f.kind)) {
        form.querySelectorAll(`[data-field="${f.name}"] .field__error`).forEach(e => { if (!e.closest(':scope > [data-field]')) e.textContent = ''; });
        form.querySelectorAll(`[data-field="${f.name}"] [aria-invalid]`).forEach(e => e.removeAttribute('aria-invalid'));
        form.querySelectorAll(`[data-field="${f.name}"] .has-error`).forEach(e => e.classList.remove('has-error'));
        errs.filter(([p]) => p !== f.name).forEach(([p, msg]) => setError(p, msg));
      }
    }
    return errs;
  }

  function validateAll() {
    values = collect();
    refreshVisibility();
    const all = [];
    FIELDS.forEach(f => { FIELDS.forEach(() => {}); all.push(...check(f)); });
    if (bmiOf() && (bmiOf() < 12 || bmiOf() > 60)) all.push(['weight_kg', T('err.bmi', null, 'Height and weight give a BMI outside 12–60. Please check both.')]), setError('weight_kg', all[all.length - 1][1]);
    FIELDS.forEach(f => touched.add(f.name));
    return all;
  }

  function bmiOf() {
    const h = values.height_cm, w = values.weight_kg;
    return h && w && !Number.isNaN(h) && !Number.isNaN(w) ? Math.round((w / (h / 100) ** 2) * 10) / 10 : null;
  }

  // ---------------------------------------------------------------------------------------------
  // payload for /api/assess
  // ---------------------------------------------------------------------------------------------
  function read() {
    values = collect();
    const v = values, p = {};
    const put = (k, x) => { if (x != null && x !== '' && !Number.isNaN(x)) p[k] = x; };
    ['full_name', 'age', 'gender', 'city', 'residency_status', 'employment_type', 'occupation', 'annual_income_inr', 'expected_income_growth_pct',
     'smoker_status', 'monthly_household_expenses_inr', 'liquid_savings_inr', 'market_investments_inr', 'retirement_savings_inr',
     'individual_life_cover_inr', 'employer_group_life_cover_inr', 'monthly_premium_budget_inr', 'preferred_policy_term_years', 'risk_appetite',
     'preferred_language'].forEach(k => { const f = FIELDS.find(x => x.name === k); if (!f || visible(f)) put(k, v[k]); });
    if (v.residency_status === 'nri') put('country_of_residence', v.country_of_residence);
    p.city_tier = TIER1.includes(v.city) ? 1 : 2;
    p.health_conditions = v.health_conditions;
    put('bmi', bmiOf());
    if (v.has_spouse === 'yes') {
      put('spouse_age', v.spouse_age);
      p.spouse_working = v.spouse_working === 'yes';
      p.spouse_annual_income_inr = p.spouse_working ? (v.spouse_annual_income_inr || 0) : 0;
      p.marital_status = 'married';
    } else p.marital_status = 'single';
    p.children_ages = v.children_ages.map(Number);
    p.parent_ages = v.parent_ages.map(Number);
    p.loans = v.loans.map(l => ({ loan_type: l.loan_type, outstanding_principal_inr: F.parse(l.outstanding_principal_inr), remaining_tenure_months: Number(l.remaining_tenure_months),
      interest_rate_pct: Number(l.interest_rate_pct), emi_inr: F.parse(l.emi_inr) }));
    p.goals = v.goals.map((g, i) => ({ goal_id: `FORM-${i + 1}`, goal_type: g.goal_type, beneficiary: g.goal_type.startsWith('child') ? 'child_1' : 'family',
      target_amount_today_inr: F.parse(g.target_amount_today_inr), target_year: Number(g.target_year), priority: 'high' }));
    if (!['homemaker', 'retired'].includes(v.employment_type) || p.annual_income_inr == null) {} // keep as entered
    return p;
  }

  /** Fill the form from an engine person (pack profile shape, flattened). */
  function fill(p) {
    clear();
    const setVal = (name, val) => {
      const f = FIELDS.find(x => x.name === name);
      if (!f || val == null) return;
      if (f.kind === 'radio') { const r = form.querySelector(`input[name="${name}"][value="${val}"]`); if (r) r.checked = true; return; }
      if (f.kind === 'checks') { form.querySelectorAll(`input[name="${name}"]`).forEach(c => (c.checked = val.includes(c.value))); return; }
      const n = form.elements[name];
      if (n) n.value = f.kind === 'money' ? F.group(val) : val;
    };
    ['full_name', 'age', 'gender', 'city', 'residency_status', 'country_of_residence', 'employment_type', 'occupation', 'annual_income_inr',
     'expected_income_growth_pct', 'smoker_status', 'health_conditions', 'monthly_household_expenses_inr', 'liquid_savings_inr', 'market_investments_inr',
     'retirement_savings_inr', 'individual_life_cover_inr', 'employer_group_life_cover_inr', 'monthly_premium_budget_inr', 'preferred_policy_term_years',
     'risk_appetite', 'preferred_language'].forEach(k => setVal(k, p[k]));
    if (p.full_name) setVal('full_name', p.full_name.split(' ')[0]);
    if (p.bmi) { setVal('height_cm', 170); setVal('weight_kg', Math.round(p.bmi * 1.7 * 1.7)); }
    setVal('has_spouse', p.spouse_age != null ? 'yes' : 'no');
    if (p.spouse_age != null) {
      setVal('spouse_age', p.spouse_age);
      setVal('spouse_working', p.spouse_working ? 'yes' : 'no');
      if (p.spouse_working) setVal('spouse_annual_income_inr', p.spouse_annual_income_inr);
    }
    (p.children_ages || []).forEach(a => addChip('children_ages', a));
    (p.parent_ages || []).forEach(a => addChip('parent_ages', a));
    (p.loans || []).forEach(l => addRow('loans', l));
    (p.goals || []).forEach(g => addRow('goals', g));
    form.querySelectorAll('input[data-money], input[name$="_inr"]').forEach(syncWords);
    values = collect();
    refreshVisibility();
    updateBmi();
  }

  function clear() {
    form.reset();
    form.querySelectorAll('[data-list], [data-rows]').forEach(h => (h.textContent = ''));
    form.querySelectorAll('.field__words').forEach(w => (w.textContent = ''));
    clearErrors();
    touched.clear();
    values = collect();
    refreshVisibility();
  }

  // ---------------------------------------------------------------------------------------------
  // behaviour
  // ---------------------------------------------------------------------------------------------
  function syncWords(input) {
    const words = input.closest('.field, .row-field') && input.closest('.field, .row-field').querySelector('.field__words');
    if (words) words.textContent = F.words(F.parse(input.value) || 0);
  }

  function formatMoney(input) {
    const r = F.asTyped(input.value, input.selectionStart ?? input.value.length);
    if (r.text !== input.value) {
      input.value = r.text;
      if (document.activeElement === input) input.setSelectionRange(r.caret, r.caret);
    }
    syncWords(input);
  }

  function refreshVisibility() {
    FIELDS.forEach(f => {
      const w = form.querySelector(`[data-field="${f.name}"]`);
      if (!w) return;
      const show = visible(f);
      w.hidden = !show;
      if (!show) setError(f.name, null);
      const h = w.querySelector(':scope > .field__hint');
      if (h && typeof f.hint === 'function') setHint(h, f);
    });
  }

  function updateBmi() {
    const out = form.querySelector('#bmiOut');
    if (!out) return;
    const b = bmiOf();
    out.textContent = b ? T('f.bmi_is', { bmi: b }, 'BMI {bmi}') : '';
  }

  function emiHint(row) {
    const g = n => row.querySelector(`[data-row-field="${n}"]`).value;
    const P = F.parse(g('outstanding_principal_inr')), m = Number(g('remaining_tenure_months')), r = Number(g('interest_rate_pct')) / 1200;
    const hint = row.querySelector('[data-emi-hint]');
    if (!hint) return;
    if (P && m > 0 && Number.isFinite(r)) {
      const emi = Math.round(r ? P * r * (1 + r) ** m / ((1 + r) ** m - 1) : P / m);
      if (hint.dataset.emi === String(emi)) return;          // same estimate: keep the button (a re-render would swallow a click)
      hint.dataset.emi = emi;
      hint.innerHTML = `${esc(T('f.emi_estimate', { emi: F.inr(emi) }, 'At this rate the EMI would be about {emi}.'))} <button type="button" class="link" data-use-emi="${emi}">${esc(T('f.use_this', null, 'Use this'))}</button>`;
    } else { hint.textContent = ''; delete hint.dataset.emi; }
  }

  function fieldOfEvent(t) {
    const w = t.closest('[data-field]');
    return w && FIELDS.find(f => f.name === w.dataset.field);
  }

  function onInput(e) {
    const t = e.target;
    if (t.matches('input[data-money], .input--money input')) formatMoney(t);
    values = collect();
    if (t.type === 'radio' || t.tagName === 'SELECT' || t.type === 'checkbox') refreshVisibility();
    const f = fieldOfEvent(t);
    if (f && (touched.has(f.name) || t.type === 'radio' || t.tagName === 'SELECT')) check(f);
    if (['height_cm', 'weight_kg'].includes(t.name)) updateBmi();
    const row = t.closest('[data-row="loans"]');
    if (row) emiHint(row);
    // re-check fields whose rule depends on this one (income ↔ type of work)
    if (t.name === 'employment_type' && touched.has('annual_income_inr')) check(FIELDS.find(x => x.name === 'annual_income_inr'));
    form.dispatchEvent(new CustomEvent('saffron:formchange', { bubbles: true }));
  }

  function onBlur(e) {
    const f = fieldOfEvent(e.target);
    if (!f || e.target.closest('.choice')) return;
    touched.add(f.name);
    values = collect();
    check(f);
  }

  function onClick(e) {
    const add = e.target.closest('[data-add]');
    if (add) {
      const n = add.dataset.add;
      const inp = n === 'loans' || n === 'goals' ? addRow(n) && form.querySelector(`[data-row="${n}"]:last-child [data-row-field]`) : addChip(n);
      if (inp) inp.focus();
      values = collect();
      return;
    }
    const rm = e.target.closest('[data-remove], [data-remove-row]');
    if (rm) {
      const item = rm.closest('.chip-input, .row-card');
      const host = item.parentElement, kind = host.dataset.list || host.dataset.rows;
      item.remove();
      renumber(host, kind);
      values = collect();
      const f = FIELDS.find(x => x.name === kind);
      if (f) check(f);
      (host.closest('[data-field]').querySelector('[data-add]')).focus();
      return;
    }
    const use = e.target.closest('[data-use-emi]');
    if (use) {
      const inp = use.closest('.row-card').querySelector('[data-row-field="emi_inr"]');
      inp.value = F.group(+use.dataset.useEmi);
      syncWords(inp);
      values = collect();
      check(FIELDS.find(x => x.name === 'loans'));
      inp.focus();
    }
  }

  /** Map server 422 errors to fields; returns the ones that couldn't be placed. */
  function showServerErrors(errors) {
    const loose = [];
    errors.forEach(e => {
      const path = e.field === 'bmi' ? 'weight_kg' : e.field;
      if (path && slotFor(path)) setError(path, e.message); else loose.push(e);
    });
    return loose;
  }

  function mount(host) {
    form = host;
    form.noValidate = true;
    const frag = document.createDocumentFragment();
    SCHEMA.forEach(g => {
      const fs = el('fieldset', { class: 'qgroup', id: 'q-' + g.id });
      fs.append(el('legend', { class: 'qgroup__title', 'data-i18n': 'g.' + g.id }, esc(T('g.' + g.id, null, g.title))));
      const grid = el('div', { class: 'qgroup__grid' });
      g.fields.forEach(f => grid.append(render(f)));
      fs.append(grid);
      frag.append(fs);
    });
    form.prepend(frag);
    form.addEventListener('input', onInput);
    form.addEventListener('change', onInput);
    form.addEventListener('focusout', onBlur);
    form.addEventListener('click', onClick);
    values = collect();
    refreshVisibility();
  }

  document.addEventListener('saffron:lang', () => {
    if (!form) return;
    window.SaffronI18n.apply(form);
    values = collect(); refreshVisibility();             // hints that depend on the answers, in the new language
    const shown = new Set([...form.querySelectorAll('[aria-invalid="true"]')].map(e => (e.closest('[data-field]') || {}).dataset && e.closest('[data-field]').dataset.field).filter(Boolean));
    SCHEMA.forEach(g => (g.fields || []).forEach(f => { if (shown.has(f.name)) check(f); }));
    form.querySelectorAll('input[data-money], input[inputmode="numeric"]').forEach(i => i.value && syncWords(i));
  });

  window.SaffronForm = { mount, read, fill, validateAll, showServerErrors, clear, clearErrors, setError, get values() { return values; }, SCHEMA };
})();
