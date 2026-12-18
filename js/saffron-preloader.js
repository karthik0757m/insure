/* insure by saffron — Stage 1 preloader: 3D gold coin → kinetic logo → docks into the header.
   Moved unchanged from index.html; the exit now hands off to the landing page ('saffron:landing'). */
(() => {
  const SLICES = 16;
  const FACETS = 60;
  const SPIN_SPEED = 96;        // deg / s
  const BASE_TILT = 10;         // deg, viewing slightly from above

  const coin   = document.getElementById('coin');
  const body   = document.getElementById('coinBody');
  const edge   = document.getElementById('coinEdge');
  const shadow = document.getElementById('coinShadow');
  const faces  = [
    { el: document.getElementById('faceFront'), nz:  1 },
    { el: document.getElementById('faceBack'),  nz: -1 },
  ];
  faces.forEach(f => {
    f.shade = f.el.querySelector('.coin__shade');
    f.sheen = f.el.querySelector('.coin__sheen');
  });

  // ---- build the 16 z-depth slices (solid metal body) ----
  for (let i = 0; i < SLICES; i++) {
    const s = document.createElement('div');
    s.className = 'coin__slice';
    const f = (i + 0.5) / SLICES - 0.5;            // -0.47 … +0.47 of thickness
    s.style.setProperty('--z', `calc(var(--t) * ${f.toFixed(4)})`);
    body.appendChild(s);
  }

  // ---- build the 60-facet reeded edge band ----
  const facets = [];
  for (let i = 0; i < FACETS; i++) {
    const el = document.createElement('div');
    el.className = 'coin__facet';
    el.style.setProperty('--i', i);
    edge.appendChild(el);
    const th = (i / FACETS) * Math.PI * 2;
    facets.push({ el, nx: Math.sin(th), ny: -Math.cos(th) });   // outward normal, coin space
  }

  // ---- lighting ----
  const norm = v => { const l = Math.hypot(...v); return v.map(c => c / l); };
  const L = norm([-0.45, -0.62, 0.66]);            // key light: upper-left, in front
  const H = norm([L[0], L[1], L[2] + 1]);          // Blinn half-vector (viewer on +z)
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

  // rotate a coin-space vector by rotateX(tilt) · rotateY(spin)  (CSS order)
  function toWorld(x, y, z, cp, sp, ct, st) {
    const x1 = x * cp + z * sp;
    const z1 = -x * sp + z * cp;
    return [x1, y * ct - z1 * st, y * st + z1 * ct];
  }

  // ---- state ----
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let spin = -28, tilt = BASE_TILT;
  let vel = reduce ? 0 : SPIN_SPEED;
  let mode = reduce ? 'front' : 'spin';
  let tween = null;
  let running = true;
  const INSPECT = new URLSearchParams(location.search).has('inspect');
  if (INSPECT) document.body.classList.add('is-inspect');
  let target = { spin: 0, tilt: 4 };
  let drag = null;

  const VIEWS = {
    front: { spin: 0,   tilt: 4 },
    back:  { spin: 180, tilt: 4 },
    edge:  { spin: 90,  tilt: 0 },
  };

  function setView(v) {
    document.querySelectorAll('.review__btn').forEach(b =>
      b.setAttribute('aria-pressed', String(b.dataset.view === v)));
    if (v === 'spin') { mode = 'spin'; return; }
    mode = 'hold';
    // aim for the nearest equivalent angle so it never unwinds a full turn
    const t = VIEWS[v];
    const k = Math.round((spin - t.spin) / 360);
    target = { spin: t.spin + k * 360, tilt: t.tilt };
  }
  document.querySelectorAll('.review__btn').forEach(b =>
    b.addEventListener('click', () => setView(b.dataset.view)));
  if (reduce) setView('front');

  // drag to inspect
  coin.addEventListener('pointerdown', e => {
    if (!INSPECT) return;
    coin.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, t: performance.now(), v: 0 };
  });
  coin.addEventListener('pointermove', e => {
    if (!drag) return;
    const now = performance.now();
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    spin += dx * 0.55;
    tilt = clamp(tilt - dy * 0.35, -40, 40);
    drag.v = (dx * 0.55) / Math.max(1, now - drag.t) * 1000;
    drag.x = e.clientX; drag.y = e.clientY; drag.t = now;
  });
  const endDrag = () => {
    if (!drag) return;
    vel = clamp(drag.v, -900, 900);
    drag = null;
    if (mode === 'hold') setView('spin');
  };
  coin.addEventListener('pointerup', endDrag);
  coin.addEventListener('pointercancel', endDrag);

  // ---- frame loop ----
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;

    if (!drag) {
      if (mode === 'tween') {
        // cubic Hermite: leaves at the current spin velocity, arrives at rest
        const k = clamp((now - tween.start) / tween.dur, 0, 1);
        const k2 = k * k, k3 = k2 * k, T = tween.dur / 1000;
        spin = (2 * k3 - 3 * k2 + 1) * tween.s0 + (k3 - 2 * k2 + k) * T * tween.v0 + (-2 * k3 + 3 * k2) * tween.s1;
        const e = 1 - Math.pow(1 - k, 3);
        tilt = tween.tilt0 + (tween.tilt1 - tween.tilt0) * e;
        if (k >= 1) { mode = 'still'; tween.done(); }
      } else if (mode === 'still') {
        /* parked */
      } else if (mode === 'spin') {
        vel += (SPIN_SPEED - vel) * (1 - Math.exp(-dt * 1.6));   // ease back to cruise speed
        spin += vel * dt;
        tilt += (BASE_TILT - tilt) * (1 - Math.exp(-dt * 2.5));
      } else {
        const a = 1 - Math.exp(-dt * 6);                          // critically-damped settle
        spin += (target.spin - spin) * a;
        tilt += (target.tilt - tilt) * a;
        vel = 0;
      }
    }

    coin.style.setProperty('--spin', spin.toFixed(3) + 'deg');
    coin.style.setProperty('--tilt', tilt.toFixed(3) + 'deg');

    const p = spin * Math.PI / 180, t = tilt * Math.PI / 180;
    const cp = Math.cos(p), sp = Math.sin(p), ct = Math.cos(t), st = Math.sin(t);

    // edge facets
    for (const f of facets) {
      const n = toWorld(f.nx, f.ny, 0, cp, sp, ct, st);
      if (n[2] < -0.05) continue;                                // facing away: culled anyway
      const diff = Math.max(0, n[0] * L[0] + n[1] * L[1] + n[2] * L[2]);
      const spec = Math.pow(Math.max(0, n[0] * H[0] + n[1] * H[1] + n[2] * H[2]), 24);
      f.el.style.setProperty('--k', clamp(0.36 + diff * 0.8, 0, 1).toFixed(3));
      f.el.style.setProperty('--s', spec.toFixed(3));
    }

    // faces
    for (const f of faces) {
      const n = toWorld(0, 0, f.nz, cp, sp, ct, st);
      const diff = n[0] * L[0] + n[1] * L[1] + n[2] * L[2];
      const spec = Math.pow(Math.max(0, n[0] * H[0] + n[1] * H[1] + n[2] * H[2]), 6);
      f.shade.style.setProperty('--shade', clamp((0.72 - diff) / 0.9, 0, 1) * 0.62);
      f.sheen.style.setProperty('--sheen', (-sp * f.nz * 70).toFixed(2) + '%');
      f.sheen.style.setProperty('--sheen-o', (0.25 + spec * 0.85).toFixed(3));
    }

    // ground shadow: footprint of the coin seen from above
    const ratio = 0.17;
    shadow.style.setProperty('--shadow-w', (Math.abs(cp) + ratio * Math.abs(sp)).toFixed(3));

    if (running) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  if (INSPECT) return;

  /* ======================================================================
     Kinetic intro: coin spins while loading → whips round twice while
     flying into place → lands as the dot of the i → letters rise →
     "by saffron" un-tracks in → lockup docks into the header.
     ====================================================================== */

  const wrap     = document.getElementById('coinWrap');
  const lockup   = document.getElementById('lockup');
  const wordmark = document.getElementById('wordmark');
  const stemEl   = document.getElementById('stem');
  const baseline = document.getElementById('baseline');
  const dot      = document.getElementById('dot');
  const tagline  = document.getElementById('tagline');
  const preloader = document.getElementById('preloader');
  const chars    = [...wordmark.querySelectorAll('.ch__in')];
  const tgs      = [...tagline.querySelectorAll('.tg')];

  const wait = ms => new Promise(r => setTimeout(r, ms));
  const EASE = {
    rise:  'cubic-bezier(.2, 1.15, .35, 1)',   // slight overshoot
    expo:  'cubic-bezier(.16, 1, .3, 1)',
    swoop: 'cubic-bezier(.55, 0, .15, 1)',
    dock:  'cubic-bezier(.75, 0, .2, 1)',
  };

  function tweenCoin(s1, tilt1, dur) {
    return new Promise(done => {
      tween = { start: performance.now(), dur, s0: spin, s1, v0: vel, tilt0: tilt, tilt1, done };
      mode = 'tween';
    });
  }

  // Place the dot exactly: stem-wide square, half a stem above x-height, centred on the stem's ink.
  function layoutDot() {
    const fs = parseFloat(getComputedStyle(wordmark).fontSize);
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.font = `700 ${fs}px Poppins, sans-serif`;
    const m = ctx.measureText('\u0131');
    const inkL = -m.actualBoundingBoxLeft, inkR = m.actualBoundingBoxRight;
    const stem = inkR - inkL;
    const xh = m.actualBoundingBoxAscent;

    // measure the stem at rest (it is parked below its mask before the intro)
    const prev = stemEl.style.transform;
    stemEl.style.transform = 'none';
    const lr = lockup.getBoundingClientRect();
    const sx = stemEl.getBoundingClientRect().left;
    const by = baseline.getBoundingClientRect().bottom;   // true glyph baseline
    stemEl.style.transform = prev;
    const cx = sx + (inkL + inkR) / 2 - lr.left;
    const top = by - xh - stem * 0.5 - stem - lr.top;

    Object.assign(dot.style, {
      width: stem + 'px', height: stem + 'px',
      left: (cx - stem / 2) + 'px', top: top + 'px',
      fontSize: stem + 'px',
    });
    return { stem, x: lr.left + cx, y: lr.top + top + stem / 2, fs };
  }

  // if the web font lands after the dot was placed (slow network), re-place it
  let docked = false;
  document.fonts.addEventListener('loadingdone', () => { if (!docked) layoutDot(); });

  const fontsReady = Promise.race([
    Promise.all([
      document.fonts.load('700 100px Poppins', 'insure\u0131'),
      document.fonts.load('300 20px Poppins', 'by saffron'),
    ]),
    wait(2500),
  ]);
  const pageReady = document.readyState === 'complete'
    ? Promise.resolve()
    : new Promise(r => addEventListener('load', r, { once: true }));

  async function intro() {
    await Promise.all([fontsReady, pageReady, wait(reduce ? 0 : 1600)]);
    const D = layoutDot();

    if (reduce) {               // no flight: quiet crossfade to the finished logo
      wrap.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 400, fill: 'forwards' });
      chars.forEach(c => (c.style.transform = 'none'));
      tgs.forEach(t => (t.style.opacity = 1));
      lockup.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500 });
      dot.style.opacity = 1;
      running = false;
      await wait(1200);
      return dock();
    }

    // where the coin has to go
    const wr = wrap.getBoundingClientRect();
    const dx = D.x - (wr.left + wr.width / 2);
    const dy = D.y - (wr.top + wr.height / 2);
    const s  = D.stem / wr.width;

    const T = 1400;                                       // coin lands at T
    const s1 = Math.ceil((spin + 700) / 360) * 360;       // ≥ 2 more turns, ending face-front
    tweenCoin(s1, 0, T);

    document.getElementById('coinShadow')
      .animate([{ opacity: 1 }, { opacity: 0 }], { duration: 380, fill: 'forwards' });

    const flight = wrap.animate([
      { transform: 'translate3d(0,0,0) scale(1)' },
      { transform: `translate3d(${-dx * 0.05}px, ${wr.height * 0.05}px, 0) scale(1.05)`, offset: 0.22, easing: EASE.swoop },
      { transform: `translate3d(${dx}px, ${dy}px, 0) scale(${s})` },
    ], { duration: 1150, delay: T - 1150, easing: 'ease-in-out', fill: 'forwards' });

    // letters rise behind the coin as it sweeps across; the i stem goes first
    chars.forEach((c, i) => c.animate(
      [{ transform: 'translateY(115%)' }, { transform: 'translateY(0)' }],
      { duration: 780, delay: 520 + i * 65, easing: EASE.rise, fill: 'forwards' }
    ));

    // touchdown is tied to the flight itself, not a timer, so a janky first
    // frame can never let the dot appear before the letters are up
    await flight.finished;

    // touchdown: coin becomes the dot
    wrap.style.visibility = 'hidden';
    running = false;
    dot.style.opacity = 1;
    dot.animate([
      { transform: 'translateY(0) scale(1.24, .72)' },
      { transform: 'translateY(-14%) scale(.9, 1.12)', offset: 0.42 },
      { transform: 'translateY(0) scale(1.03, .97)', offset: 0.75 },
      { transform: 'translateY(0) scale(1, 1)' },
    ], { duration: 520, easing: 'ease-out' });
    stemEl.animate(
      [{ transform: 'translateY(0)' }, { transform: 'translateY(3%)' }, { transform: 'translateY(0)' }],
      { duration: 340, easing: 'ease-out', composite: 'add' }
    );

    // "by saffron": tracking closes in while letters sharpen
    await wait(140);
    tagline.animate(
      [{ letterSpacing: '1.1em', paddingLeft: '1.1em' }, { letterSpacing: '0.32em', paddingLeft: '0.32em' }],
      { duration: 1200, easing: EASE.expo, fill: 'forwards' }
    );
    tgs.forEach((t, i) => t.animate(
      [{ opacity: 0, filter: 'blur(6px)' }, { opacity: 1, filter: 'blur(0)' }],
      { duration: 700, delay: i * 45, easing: 'ease-out', fill: 'forwards' }
    ));

    await wait(1900);
    dock();
  }

  // exit: the wordmark (with its gold dot) docks into the header slot, then the landing page takes over
  function dockTransform() {
    const prev = lockup.style.transform;
    lockup.style.transform = 'none';
    const lr = lockup.getBoundingClientRect();
    const wm = wordmark.getBoundingClientRect();
    const slot = document.getElementById('logoSlot').getBoundingClientRect();
    lockup.style.transform = prev;
    const sc = slot.height / wm.height;
    return {
      origin: `${wm.left - lr.left}px ${wm.top - lr.top}px`,
      transform: `translate(${slot.left - wm.left}px, ${slot.top - wm.top}px) scale(${sc})`,
    };
  }

  function placeDocked() {
    const d = dockTransform();
    lockup.style.transformOrigin = d.origin;
    lockup.style.transform = d.transform;
  }

  async function dock(instant = false) {
    docked = true;
    const d = dockTransform();
    lockup.style.transformOrigin = d.origin;
    tagline.animate([{ opacity: 1 }, { opacity: 0 }], { duration: instant ? 1 : 280, fill: 'forwards' });
    const move = lockup.animate([{ transform: 'none' }, { transform: d.transform }],
      { duration: instant || reduce ? 1 : 1000, easing: EASE.dock, fill: 'forwards' });
    preloader.classList.add('is-done');

    await wait(instant || reduce ? 0 : 550);
    document.body.classList.remove('is-preloading');
    document.dispatchEvent(new CustomEvent('saffron:landing', { detail: { instant } }));

    await move.finished;
    move.commitStyles?.();
    move.cancel();
    placeDocked();
    // keep the docked logo on its header slot through resizes and breakpoint changes
    let raf = 0;
    const realign = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(placeDocked); };
    addEventListener('resize', realign);
    // a scrollbar appearing or disappearing (modal, tour) shifts the centred header without a resize event
    if (window.ResizeObserver) new ResizeObserver(realign).observe(document.documentElement);
    window.SaffronPreloader.done = true;
  }

  window.SaffronPreloader = { done: false };
  document.querySelectorAll('[data-replay]').forEach(b => b.addEventListener('click', () => {
    location.href = location.pathname;
  }));

  // ?nointro: skip straight to the docked logo (quick checks, demos on repeat)
  if (new URLSearchParams(location.search).has('nointro')) {
    running = false;
    wrap.style.visibility = 'hidden';
    document.getElementById('coinShadow').style.opacity = 0;
    chars.forEach(c => (c.style.transform = 'none'));
    tgs.forEach(t => (t.style.opacity = 1));
    fontsReady.then(() => { layoutDot(); dot.style.opacity = 1; dock(true); });
  } else {
    intro();
  }
})();
