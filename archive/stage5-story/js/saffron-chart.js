/* ==========================================================================
   insure by saffron — Life Protection Timeline chart (D3)
   Draws what SaffronEngine returns; does no insurance maths of its own.
     · area  = cover in force (snapshots[].cover), stepped
     · hatch = extra cover from riders while they run (view.riderLayers)
     · line  = what the family would need (snapshots[].need, mock extension)
     · dash  = loan still owed (snapshots[].liabilities)
     · pins  = milestones (home loan paid off, child's education, zero-cost exit …)
   Every series is resampled onto N points so any two states morph smoothly,
   even when the start age (and so the x-domain) changes.
   ========================================================================== */
(function () {
  'use strict';
  const host = document.getElementById('protectionChart');
  if (!host || !window.d3) return;

  const N = 180;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const PIN_KINDS = { loan: 'var(--ink)', goal: 'var(--gold-mid)', exit: 'var(--saffron)', child: 'var(--ink-soft)', retire: 'var(--ink-mute)' };
  const SHORT = { exit: 'Zero-cost exit' };

  const svg = d3.select(host).append('svg').attr('aria-hidden', 'true');
  const defs = svg.append('defs');
  defs.append('pattern').attr('id', 'saffronHatch').attr('width', 6).attr('height', 6)
    .attr('patternUnits', 'userSpaceOnUse').attr('patternTransform', 'rotate(45)')
    .append('rect').attr('width', 1.6).attr('height', 6).attr('fill', '#FF6B2C');
  const clip = defs.append('clipPath').attr('id', 'chartClip').append('rect');

  const gGrid = svg.append('g').attr('class', 'grid');
  const gPlot = svg.append('g').attr('clip-path', 'url(#chartClip)');
  const areaExtra = gPlot.append('path').attr('class', 'area-extra');
  const areaCover = gPlot.append('path').attr('class', 'area-cover');
  const lineCover = gPlot.append('path').attr('class', 'line-cover');
  const lineLoan = gPlot.append('path').attr('class', 'line-loan');
  const lineNeed = gPlot.append('path').attr('class', 'line-need');
  const gPins = svg.append('g').attr('class', 'pins');
  const gAxis = svg.append('g').attr('class', 'axis');
  const cursor = svg.append('g').attr('class', 'cursor');
  const cursorLine = cursor.append('line');
  const dotCover = cursor.append('circle').attr('class', 'dot-cover').attr('r', 6);
  const dotNeed = cursor.append('circle').attr('class', 'dot-need').attr('r', 5);

  let W = 0, H = 0, M = { t: 56, r: 12, b: 28, l: 52 };
  let shown = null;          // what is drawn now (resampled)
  let target = null;         // where it is heading
  let view = null, scrubAge = null, timer = null;

  // ---- resample a view onto N evenly spaced ages ----
  function sample(v) {
    const t = v.timeline, snaps = t.snapshots;
    const byAge = new Map(snaps.map(s => [s.age, s]));
    const out = { start: t.start, end: t.end, cover: [], extra: [], need: [], loan: [], hasNeed: snaps.every(s => s.need != null) };
    for (let i = 0; i < N; i++) {
      const age = t.start + (t.end - t.start) * i / (N - 1);
      const lo = Math.min(t.end, Math.floor(age + 1e-9));
      const s = byAge.get(lo) || snaps[snaps.length - 1];
      const n = byAge.get(Math.min(t.end, lo + 1)) || s;
      const f = age - lo;                                  // cover steps (policies start/stop on birthdays);
      const lerp = (a, b) => a + (b - a) * f;              // need and loan glide between years
      const extra = (v.riderLayers || []).filter(r => s.age >= r.from && s.age <= r.to).reduce((a, r) => a + (r.amount || 0), 0);
      out.cover.push(s.cover); out.extra.push(extra);
      out.loan.push(lerp(s.liabilities, n.liabilities));
      // a drop of ₹10 L+ in one year is an event (goal paid, income stops): keep it a clean step
      out.need.push(out.hasNeed ? (n.need < s.need - 1e6 ? s.need : lerp(s.need, n.need)) : 0);
    }
    out.max = Math.max(1, d3.max(out.cover.map((c, i) => c + out.extra[i])), d3.max(out.need), d3.max(out.loan));
    out.pins = t.milestones.filter(m => PIN_KINDS[m.kind]);
    return out;
  }

  function mix(a, b, k) {
    const lerp = (x, y) => x + (y - x) * k;
    const arr = (p, q) => p.map((x, i) => lerp(x, q[i]));
    return { start: lerp(a.start, b.start), end: lerp(a.end, b.end), max: lerp(a.max, b.max),
      cover: arr(a.cover, b.cover), extra: arr(a.extra, b.extra), need: arr(a.need, b.need), loan: arr(a.loan, b.loan),
      hasNeed: b.hasNeed, pins: b.pins };
  }

  // ---- drawing ----
  const fmtY = v => v >= 1e7 ? `₹${+(v / 1e7).toFixed(1)} Cr` : v >= 1e5 ? `₹${Math.round(v / 1e5)} L` : v ? `₹${Math.round(v / 1e3)}k` : '₹0';

  function scales(s) {
    const x = d3.scaleLinear().domain([s.start, s.end]).range([M.l, W - M.r]);
    const y = d3.scaleLinear().domain([0, s.max * 1.08]).range([H - M.b, M.t]).nice(4);
    return { x, y };
  }

  function draw(s) {
    if (!W) return;
    const { x, y } = scales(s);
    const ages = d3.range(N).map(i => s.start + (s.end - s.start) * i / (N - 1));
    clip.attr('x', M.l).attr('y', 0).attr('width', W - M.l - M.r).attr('height', H - M.b);

    const step = d3.curveStepAfter;
    areaCover.attr('d', d3.area().curve(step).x((_, i) => x(ages[i])).y0(y(0)).y1((_, i) => y(s.cover[i]))(ages));
    lineCover.attr('d', d3.line().curve(step).x((_, i) => x(ages[i])).y((_, i) => y(s.cover[i]))(ages));
    areaExtra.attr('d', d3.area().curve(step).x((_, i) => x(ages[i]))
      .y0((_, i) => y(s.cover[i])).y1((_, i) => y(s.cover[i] + s.extra[i]))(ages));
    lineLoan.attr('d', d3.line().curve(d3.curveMonotoneX).x((_, i) => x(ages[i])).y((_, i) => y(s.loan[i]))(ages));
    lineNeed.attr('d', s.hasNeed ? d3.line().curve(d3.curveMonotoneX).x((_, i) => x(ages[i])).y((_, i) => y(s.need[i]))(ages) : null);

    // grid + axes
    const yt = y.ticks(4);
    gGrid.selectAll('line').data(yt).join('line')
      .attr('x1', M.l).attr('x2', W - M.r).attr('y1', d => y(d)).attr('y2', d => y(d));
    gAxis.selectAll('text.y').data(yt).join('text').attr('class', 'y')
      .attr('x', M.l - 10).attr('y', d => y(d)).attr('dy', '0.32em').attr('text-anchor', 'end').text(fmtY);
    // today's age, then round ages every 5 (10 on phones), skipping any that would crowd the first label
    const every = W < 480 ? 10 : 5;
    const xticks = [Math.round(s.start),
      ...d3.range(Math.ceil(s.start / every) * every, s.end + 0.01, every).filter(a => x(a) - x(s.start) > 52)];
    gAxis.selectAll('text.x').data(xticks).join('text').attr('class', 'x')
      .attr('x', d => x(d)).attr('y', H - 6)
      .attr('text-anchor', (d, i) => (i === 0 ? 'start' : i === xticks.length - 1 && x(d) > W - M.r - 12 ? 'end' : 'middle'))
      .attr('dx', (d, i) => (i === 0 ? -4 : 0))
      .text((d, i) => (i === 0 ? `age ${d}` : d));

    drawPins(s, x);
    drawCursor(s, x, y);
  }

  function drawPins(s, x) {
    const narrow = W < 520;
    // label rows so labels never collide: greedy, left to right
    const rows = [];
    const pins = s.pins.filter(p => p.age >= s.start && p.age <= s.end).map(p => {
      const label = SHORT[p.kind] || p.title;
      const w = label.length * 6.4 + 14;
      const px = x(p.age);
      let row = rows.findIndex(r => px - w / 2 > r + 6);
      if (row < 0) { row = rows.length; rows.push(-Infinity); }
      rows[row] = px + w / 2;
      return { ...p, label, px, row, anchor: px + w / 2 > W ? 'end' : px - w / 2 < 0 ? 'start' : 'middle' };
    });
    const maxRows = narrow ? 0 : 2;
    gPins.selectAll('g.pin').data(pins, d => d.kind + d.age).join(enter => {
      const g = enter.append('g').attr('class', 'pin');
      g.append('line'); g.append('circle').attr('r', 5); g.append('text');
      return g;
    }).attr('data-kind', d => d.kind)
      .classed('is-active', d => scrubAge != null && Math.round(scrubAge) === d.age)
      .each(function (d) {
        const g = d3.select(this);
        const top = 16 + d.row * 18;
        g.select('line').attr('x1', d.px).attr('x2', d.px).attr('y1', top + 6).attr('y2', H - M.b);
        g.select('circle').attr('cx', d.px).attr('cy', H - M.b).attr('fill', PIN_KINDS[d.kind]);
        g.select('text').attr('x', d.px).attr('y', top).attr('text-anchor', d.anchor)
          .attr('opacity', d.row < maxRows ? 1 : 0).text(d.label);
        g.select('line').attr('opacity', d.row < maxRows ? 1 : 0.5);
      });
  }

  function valueAt(s, arr, age) {
    const i = Math.max(0, Math.min(N - 1, Math.round((age - s.start) / ((s.end - s.start) || 1) * (N - 1))));
    return arr[i];
  }

  function drawCursor(s, x, y) {
    if (scrubAge == null) { cursor.attr('opacity', 0); return; }
    const a = Math.max(s.start, Math.min(s.end, scrubAge));
    const cx = x(a);
    cursor.attr('opacity', 1);
    cursorLine.attr('x1', cx).attr('x2', cx).attr('y1', M.t - 8).attr('y2', H - M.b);
    dotCover.attr('cx', cx).attr('cy', y(valueAt(s, s.cover, a)));
    dotNeed.attr('cx', cx).attr('cy', y(valueAt(s, s.need, a))).attr('opacity', s.hasNeed ? 1 : 0);
  }

  // ---- morph ----
  function morphTo(next) {
    target = next;
    if (!shown || reduce.matches) { shown = next; draw(shown); return; }
    const from = shown, t0 = performance.now(), dur = 650;
    if (timer) timer.stop();
    timer = d3.timer(() => {
      const k = Math.min(1, (performance.now() - t0) / dur);
      shown = mix(from, next, d3.easeCubicOut(k));
      draw(shown);
      if (k >= 1) { timer.stop(); timer = null; shown = next; }
    });
  }

  function resize() {
    const r = host.getBoundingClientRect();
    W = r.width; H = r.height;
    M = W < 520 ? { t: 24, r: 8, b: 26, l: 44 } : { t: 56, r: 12, b: 28, l: 52 };
    svg.attr('viewBox', `0 0 ${W} ${H}`);
    const wrap = host.parentElement;
    wrap.style.setProperty('--plot-l', M.l + 'px');
    wrap.style.setProperty('--plot-r', M.r + 'px');
    if (shown) draw(shown);
  }
  new ResizeObserver(resize).observe(host);
  resize();

  // ---- wiring to the binder ----
  document.addEventListener('saffron:update', e => {
    view = e.detail;
    host.closest('section')?.classList.toggle('has-riders', (view.riderLayers || []).length > 0);
    morphTo(sample(view));
    const q = view.quote, t = view.timeline;
    host.setAttribute('aria-label', q
      ? `Chart from age ${t.start} to ${t.end}: ${q.product_name} adds cover for ${q.policy_term} years; milestones at ${t.milestones.filter(m => m.kind !== 'today').map(m => `${m.age} (${m.title})`).join(', ')}.`
      : `Chart from age ${t.start} to ${t.end}. No new cover is needed.`);
  });
  document.addEventListener('saffron:scrub', e => {
    scrubAge = e.detail.age;
    if (shown && !timer) draw(shown);
  });

  // drag on the chart itself to scrub
  let dragging = false;
  function scrubFromPointer(ev) {
    if (!target || !window.SaffronBind) return;
    const r = host.getBoundingClientRect();
    const { x } = scales(target);
    window.SaffronBind.scrubTo(x.invert(ev.clientX - r.left));
  }
  host.addEventListener('pointerdown', ev => {
    if (ev.pointerType === 'touch') return;      // on touch the page scrolls; use the slider
    dragging = true; host.setPointerCapture(ev.pointerId); scrubFromPointer(ev);
  });
  host.addEventListener('pointermove', ev => { if (dragging) scrubFromPointer(ev); });
  host.addEventListener('pointerup', () => { dragging = false; });
  host.addEventListener('pointercancel', () => { dragging = false; });

  window.SaffronChart = { redraw: () => shown && draw(shown) };
})();
