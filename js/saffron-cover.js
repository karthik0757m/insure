/* insure by saffron — Stage 2: the cover your family would need.
   Renders the headline figures, the Net Needs breakdown (what they'd need − what's there = cover to add),
   what isn't counted and why, the human life value, and a D3 timeline from today to 85 with an age
   scrubber. The timeline's cover line follows the plan chosen in Stage 3 ('saffron:quote'). */
(function () {
  'use strict';
  const F = window.SaffronFormat, UI = window.SaffronUI;
  const T = (k, v, en) => window.SaffronI18n.t(k, v, en);
  const $ = s => document.querySelector(s);
  const esc = UI.esc, term = UI.term;

  let res = null, curve = null, planCover = null;

  // ---------- headline + breakdown ----------
  function render(r) {
    res = r;
    const n = r.needs, rec = r.recommendation, p = r.person;
    const first = (p.full_name || '').split(' ')[0];
    const item = rec.basket && rec.basket[0], q = item && item.quote;
    const lead = {
      recommend: first ? T('cover.recommend_named', { name: esc(first) }, '{name}, if you weren’t here, this is the cover your family would still need:')
                       : T('cover.recommend', null, 'If you weren’t here, this is the cover your family would still need:'),
      covered: first ? T('cover.covered_named', { name: esc(first) }, '{name}, the cover you already have meets what your family would need.')
                     : T('cover.covered', null, 'The cover you already have meets what your family would need.'),
      not_eligible: T('cover.not_eligible', null, 'None of Saffron’s plans can be offered on these details. The reasons are below.'),
    }[rec.status];

    $('#coverSummary').innerHTML = `
      <p class="cover__lead">${lead}</p>
      <dl class="cover__figures">
        <div class="cover__fig cover__fig--main"><dt>${term('gap')}</dt><dd class="num" id="figGap"></dd></div>
        <div class="cover__fig"><dt>${term('net_need')}</dt><dd class="num">${F.short(n.net_need)}</dd></div>
        <div class="cover__fig"><dt>${term('existing')}</dt><dd class="num">${F.short(n.existing_total)}</dd></div>
        <div class="cover__fig"><dt>${term('hlv')}</dt><dd class="num">${F.short(n.hlv.value)}</dd></div>
      </dl>
      ${q ? `<div class="cover__plan">
        <p class="cover__plan-kicker">${T('cover.suggested', null, 'Our suggestion')}</p>
        <p class="cover__plan-name">${esc(item.product_name)}</p>
        <p class="cover__plan-line"><span class="num">${F.short(q.sum_assured)}</span> ${T('cover.for_years', { n: q.term }, 'for {n} years')} ·
          <strong class="num">${F.inr(q.total_instalment)}</strong> ${term('monthly_cost')}</p>
        ${item.why ? `<p class="hint">${esc([].concat(item.why)[0])}</p>` : ''}
        <p class="price-note">${T('disclaimer.price', null, 'Illustrative price from fictional Saffron products, not an offer.')}</p>
      </div>` : ''}
      ${rec.budget_fit ? `<p class="cover__note">${T('cover.budget_fit', { budget: F.inr(p.monthly_premium_budget_inr), cover: F.short(rec.budget_fit.sum_assured), price: F.inr(rec.budget_fit.total_instalment || rec.budget_fit.monthly_premium || 0) },
          'Your budget of {budget} a month buys {cover} of cover ({price} a month). That is less than your family would need, so we show both.')}</p>` : ''}
      ${(rec.notes || []).map(x => `<p class="cover__note">${esc(UI.msg(x))}</p>`).join('')}
      ${rec.status === 'not_eligible' ? `<ul class="cover__reasons">${(rec.ineligible || []).map(x => `<li><strong>${esc(x.product_name)}</strong>: ${esc(UI.msg(x.errors[0]))}</li>`).join('')}</ul>` : ''}`;
    UI.roll($('#figGap'), n.recommended_cover, F.short);

    renderBreakdown(n);
    curve = rec.curve;
    planCover = null;
    $('#coverDetail').hidden = false;
    drawTimeline();
    setScrub(curve.points[0].age + Math.min(10, curve.points.length - 1));
    UI.applyTerms($('#stage-2'));
  }

  function renderBreakdown(n) {
    const max = Math.max(n.total_need, n.assets_total + n.existing_total, 1);
    const bar = (v, cls = '') => `<span class="bd__bar ${cls}" style="--w:${Math.max(0.6, (v / max) * 100).toFixed(2)}%" aria-hidden="true"></span>`;
    const lineDetail = l => {
      if (l.key === 'living_costs') return l.amount ? T('bd.living_detail', { yearly: F.inr(l.detail.yearly_today), years: l.detail.years },
        '{yearly} a year in today’s money, for {years} years, rising with prices.') : T('bd.no_dependants', null, 'No one relies on your income today, so there are no living costs to replace.');
      if (l.key.startsWith('loan')) return T('bd.loan_detail', null, 'Paid off in full, so your family keeps the home and the car.');
      if (l.key.startsWith('goal')) return T('bd.goal_detail', null, 'What it would cost by the year it’s needed, in today’s money.');
      if (l.key === 'emergency_fund') return T('bd.emergency_detail', { m: n.assumptions.emergency_fund_months }, '{m} months of household costs, for the first shock.');
      if (l.key === 'final_expenses') return T('bd.final_detail', null, 'Funeral and the paperwork that follows.');
      return '';
    };
    $('#breakdown').innerHTML = `
      <div class="bd">
        <h3 class="bd__title">${T('bd.need', null, 'What your family would need')}</h3>
        <ul class="bd__list">${n.lines.filter(l => l.amount > 0 || l.key === 'living_costs').map(l => `
          <li class="bd__row"><span class="bd__label">${esc(T('line.' + l.key.replace(/_\d+$/, ''), null, l.label))}</span><span class="bd__amt num">${F.short(l.amount)}</span>
            ${bar(l.amount)}<span class="bd__detail">${lineDetail(l)}</span></li>`).join('')}</ul>
        <p class="bd__total"><span>${T('bd.total_need', null, 'Total need')}</span><span class="num">${F.short(n.total_need)}</span></p>
      </div>
      <div class="bd">
        <h3 class="bd__title">${T('bd.have', null, 'What’s already there')}</h3>
        <ul class="bd__list">${[...n.assets, ...n.existing_cover].map(l => `
          <li class="bd__row"><span class="bd__label">${esc(T('line.' + l.key, null, l.label))}</span><span class="bd__amt num">${F.short(l.amount)}</span>
            ${bar(l.amount, 'bd__bar--have')}${l.note ? `<span class="bd__detail">${esc(T('line.' + l.key + '.note', null, l.note))}</span>` : ''}</li>`).join('')}</ul>
        <p class="bd__total"><span>${T('bd.total_have', null, 'Total already there')}</span><span class="num">${F.short(n.assets_total + n.existing_total)}</span></p>
      </div>
      <p class="bd__result">${T('bd.result', { need: F.short(n.total_need), have: F.short(n.assets_total + n.existing_total), gap: F.short(n.gap), rec: F.short(n.recommended_cover) },
        '{need} needed − {have} already there = {gap} short. Rounded up, that’s {rec} of cover to add.')}</p>
      ${n.excluded.length ? `<details class="bd__excluded"><summary>${T('bd.excluded', { n: n.excluded.length }, 'Not counted, and why ({n})')}</summary>
        <ul>${n.excluded.map(x => `<li><strong>${esc(T('line.' + x.key, null, x.label))}</strong> <span class="num">${F.short(x.amount_today)}</span>: ${esc(T('excl.' + x.key, null, x.why))}</li>`).join('')}</ul></details>` : ''}
      <div class="hlv">
        <h3 class="bd__title">${term('hlv')}</h3>
        <p>${n.hlv.method === 'income'
          ? T('hlv.income', { years: n.hlv.years, yearly: F.inr(n.hlv.yearly), g: n.hlv.growth_pct, value: F.short(n.hlv.value) },
            'Your earnings for the next {years} years, after what you spend on yourself ({yearly} a year, rising {g}% a year), are worth {value} today. It is a ceiling, not a target: the cover above is what your family would actually need.')
          : n.hlv.method === 'homemaker_services'
            ? T('hlv.homemaker', { years: n.hlv.years, yearly: F.inr(n.hlv.yearly), value: F.short(n.hlv.value) },
              'The unpaid work of running a home (childcare, cooking, care) would cost about {yearly} a year to replace. Over {years} years that is worth {value} today.')
            : T('hlv.none', null, 'There is no income to replace, so the human life value is zero.')}</p>
        <p class="hint">${T('hlv.cap', { multiple: n.caps.multiple, cap: F.short(n.caps.overall_cap), room: F.short(n.caps.new_cover_room) },
          'Saffron covers up to {multiple}× income at your age ({cap} in all). Room left for new cover: {room}.')}</p>
      </div>`;
  }

  // ---------- timeline (D3) ----------
  const chartHost = () => $('#timelineChart');
  let scrubAge = null;

  function series() {
    const pts = curve.points.map(p => ({ ...p }));
    if (planCover) pts.forEach(p => { p.cover = planCover.at(p.age); });
    return pts;
  }

  function milestones() {
    const ms = curve.milestones.filter(m => !planCover || !['term_end', 'refund'].includes(m.kind));
    if (planCover) {
      ms.push({ kind: 'term_end', age: planCover.endAge, label: 'Cover ends' });
      if (planCover.refund) ms.push({ kind: 'refund', age: planCover.refund.at_age, label: 'Premiums back', amount: planCover.refund.amount });
    }
    return ms.sort((a, b) => a.age - b.age);
  }

  function drawTimeline() {
    const host = chartHost();
    if (!host || !curve || !window.d3) return;
    const W = host.clientWidth || 600, H = host.clientHeight || 300;
    const m = { t: 16, r: 16, b: 32, l: 56 };
    const pts = series();
    const x = d3.scaleLinear().domain([pts[0].age, 85]).range([m.l, W - m.r]);
    const ymax = d3.max(pts, d => Math.max(d.need, d.cover)) || 1;
    const y = d3.scaleLinear().domain([0, ymax * 1.08]).nice(4).range([H - m.b, m.t]);
    const svg = d3.select(host).selectAll('svg').data([0]).join('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('width', W).attr('height', H);
    svg.selectAll('*').remove();
    svg.append('g').attr('class', 'tl-grid').selectAll('line').data(y.ticks(4)).join('line')
      .attr('x1', m.l).attr('x2', W - m.r).attr('y1', d => y(d)).attr('y2', d => y(d));
    svg.append('g').attr('class', 'tl-axis').attr('transform', `translate(0,${H - m.b})`)
      .call(d3.axisBottom(x).ticks(Math.min(8, Math.floor(W / 70))).tickSize(0).tickPadding(10).tickFormat(d => d));
    svg.append('g').attr('class', 'tl-axis').attr('transform', `translate(${m.l},0)`)
      .call(d3.axisLeft(y).ticks(4).tickSize(0).tickPadding(8).tickFormat(d => d ? F.short(d) : '₹0'));
    svg.selectAll('.tl-axis .domain').remove();
    svg.append('path').attr('class', 'tl-cover-area').attr('d', d3.area().curve(d3.curveStepAfter).x(d => x(d.age)).y0(y(0)).y1(d => y(d.cover))(pts));
    svg.append('path').attr('class', 'tl-cover').attr('d', d3.line().curve(d3.curveStepAfter).x(d => x(d.age)).y(d => y(d.cover))(pts));
    svg.append('path').attr('class', 'tl-need').attr('d', d3.line().curve(d3.curveMonotoneX).x(d => x(d.age)).y(d => y(d.need))(pts));
    const ms = milestones();
    svg.append('g').selectAll('g').data(ms).join('g').attr('class', d => 'tl-ms tl-ms--' + d.kind)
      .attr('transform', d => `translate(${x(d.age)},${H - m.b})`)
      .call(g => { g.append('line').attr('y1', 0).attr('y2', -(H - m.b - m.t)); g.append('circle').attr('r', 4); });
    const rule = svg.append('g').attr('class', 'tl-rule');
    rule.append('line').attr('y1', m.t).attr('y2', H - m.b);
    rule.append('circle').attr('class', 'tl-dot-need').attr('r', 5);
    rule.append('circle').attr('class', 'tl-dot-cover').attr('r', 5);
    host._x = x; host._y = y; host._pts = pts; host._ms = ms;
    if (scrubAge != null) setScrub(scrubAge, true);

    // drag on the chart moves the scrubber
    svg.on('pointerdown pointermove', ev => {
      if (ev.type === 'pointermove' && !ev.buttons) return;
      const [px] = d3.pointer(ev);
      setScrub(Math.round(x.invert(px)));
    });
  }

  function setScrub(age, quiet) {
    const host = chartHost();
    if (!host || !host._pts) return;
    const pts = host._pts;
    age = Math.max(pts[0].age, Math.min(pts[pts.length - 1].age, age));
    scrubAge = age;
    const d = pts.find(p => p.age === age) || pts[pts.length - 1];
    const x = host._x, y = host._y;
    const rule = d3.select(host).select('.tl-rule');
    rule.attr('transform', `translate(${x(age)},0)`);
    rule.select('.tl-dot-need').attr('cy', y(d.need));
    rule.select('.tl-dot-cover').attr('cy', y(d.cover));
    const input = $('#ageScrub');
    input.min = pts[0].age; input.max = pts[pts.length - 1].age; input.value = age;
    input.style.setProperty('--fill', ((age - pts[0].age) / (pts[pts.length - 1].age - pts[0].age) * 100) + '%');
    const short = d.need - d.cover;
    const here = host._ms.filter(m => m.age === age);
    const status = d.need <= 0
      ? T('tl.no_need', null, 'Nothing left for your family to need from cover.')
      : short > 0 ? T('tl.short', { amt: F.short(short) }, 'Short by {amt}.') : T('tl.covered', null, 'Fully covered.');
    const text = T('tl.readout', { age, need: F.short(Math.max(d.need, 0)), cover: F.short(d.cover) }, 'At {age}: your family would need {need}. Your cover: {cover}.') + ' ' + status;
    input.setAttribute('aria-valuetext', text);
    $('#ageReadout').innerHTML = `<strong class="num">${T('tl.age', { age }, 'Age {age}')}</strong>
      <span>${T('tl.need', null, 'Need')} <b class="num">${F.short(Math.max(d.need, 0))}</b></span>
      <span>${term('sum_assured')} <b class="num">${F.short(d.cover)}</b></span>
      <span class="${short > 0 && d.need > 0 ? 'is-short' : 'is-ok'}">${status}</span>
      ${here.map(mm => `<span class="tl-tag tl-tag--${mm.kind}">${esc(T('ms.' + mm.kind, { amt: mm.amount ? F.short(mm.amount) : '' }, mm.label + (mm.amount ? ' ' + F.short(mm.amount) : '')))}</span>`).join('')}`;
    if (!quiet) UI.say(text, 600);
  }

  // milestone legend under the chart (also the keyboard way to jump)
  function legend() {
    const host = chartHost();
    $('#timelineMilestones').innerHTML = (host._ms || []).map(mm => `<li><button type="button" class="ms-chip ms-chip--${mm.kind}" data-age="${mm.age}">
      <span class="num">${mm.age}</span> ${esc(T('ms.' + mm.kind, { amt: mm.amount ? F.short(mm.amount) : '' }, mm.label + (mm.amount ? ' ' + F.short(mm.amount) : '')))}</button></li>`).join('');
  }

  document.addEventListener('input', e => { if (e.target.id === 'ageScrub') setScrub(+e.target.value); });
  document.addEventListener('click', e => { const b = e.target.closest('.ms-chip'); if (b) setScrub(+b.dataset.age); });

  // ---------- plan chosen in Stage 3 → cover line follows it ----------
  document.addEventListener('saffron:quote', e => {
    const q = e.detail;
    if (!curve || !q || !q.ok) return;
    const age0 = curve.points[0].age, end = age0 + q.term;
    const sched = q.cover_schedule;
    planCover = {
      endAge: end, refund: q.return_of_premium || null,
      at: age => age >= end ? 0 : sched ? ((sched.find(s => s.year === age - age0 + 1) || {}).cover ?? q.sum_assured) : q.sum_assured,
    };
    drawTimeline(); legend();
  });

  let rt;
  new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(() => { if (curve) { drawTimeline(); } }, 120); }).observe(document.body);

  document.addEventListener('saffron:assessed', e => { render(e.detail); legend(); });
  document.addEventListener('saffron:speak', () => { if (res) setScrub(scrubAge, true); });
  document.addEventListener('saffron:lang', () => { if (res) { render(res); legend(); } });

  window.SaffronCover = { render, setScrub };
})();
