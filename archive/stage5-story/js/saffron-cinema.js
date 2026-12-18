/* insure by saffron — CSS 3D cinematic story (Stage 5)
   · A sticky perspective camera (.world) looks into a preserve-3d rig; GSAP ScrollTrigger scrubs
     the camera forward (scrub 0.6) through a 400vh story. Every object's depth is computed here
     from the camera position, so things fade in out of the fog and fade out before they reach the lens.
   · Act I   0.00–0.25  dawn: alabaster → amber sky, bokeh motes, the extruded home portal (we fly through its door)
   · Act II  0.25–0.50  the milestone corridor: frosted-glass monoliths rise and light up as we pass
   · Act III 0.50–0.75  the shield: twilight, a saffron canopy fans open overhead, rain becomes ripples
   · Act IV  0.75–1.00  Kesaro Return: daylight, a brushed-gold ₹/♥ emblem rises, then the page eases into the calculator
   · The pointer (or a finger) tilts the rig ±4° via gsap.quickTo.
   · window.SaffronCinema.triggerPulse(type) — 'family' | 'milestone' | 'shield' | 'kesaro'
   · The foreground pills at the bottom of this file pulse the world and pre-fill SaffronEngine (via SaffronBind). */
(() => {
  const section = document.getElementById('story');
  const stage = document.getElementById('cinemaStage');
  if (!section || !stage) return;
  const world = stage.querySelector('.world');
  const rig = document.getElementById('worldRig');
  const floor = document.getElementById('worldFloor');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hasGsap = !!(window.gsap && window.ScrollTrigger);

  // ======================================================================
  // maths + colour script
  // ======================================================================
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const band = (x, a, b, f = 0.04) => smooth(a - f, a + f, x) * (1 - smooth(b - f, b + f, x));
  const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const css = c => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;

  // [p, sky top, sky middle, horizon, floor far, floor near]
  const KEYS = [
    [0.00, '#F7F5F0', '#FBF0D6', '#FDE68A', '#EFE2C6', '#E2CDA2'],
    [0.22, '#F7F5F0', '#FAEDCF', '#FDE68A', '#ECDDBE', '#DFC89A'],
    [0.42, '#F1ECE2', '#F4E8D0', '#F8D88C', '#E4D4B4', '#D6C196'],
    [0.54, '#2B231C', '#3A2718', '#7C3B12', '#33261C', '#211812'],
    [0.72, '#181512', '#22170F', '#5E2B0E', '#2A2019', '#1B1410'],
    [0.84, '#EDE6D8', '#F7E9C6', '#FCD67A', '#E8DABA', '#DAC498'],
    [1.00, '#F7F5F0', '#F8F1E2', '#FDEBB0', '#F1E7D2', '#ECE0C6'],
  ].map(k => [k[0], ...k.slice(1).map(hex)]);
  function palette(p) {
    let i = 0;
    while (i < KEYS.length - 2 && p > KEYS[i + 1][0]) i++;
    const a = KEYS[i], b = KEYS[i + 1], t = smooth(0, 1, (p - a[0]) / (b[0] - a[0]));
    return a.slice(1).map((c, j) => c.map((v, n) => lerp(v, b[j + 1][n], t)));
  }

  // camera travel (world px) at each act boundary
  const CAM = [[0, 0], [0.25, 1250], [0.5, 3150], [0.75, 4150], [1, 4600]];
  function camera(p) {
    let i = 0;
    while (i < CAM.length - 2 && p > CAM[i + 1][0]) i++;
    const a = CAM[i], b = CAM[i + 1];
    return lerp(a[1], b[1], clamp((p - a[0]) / (b[0] - a[0])));
  }

  // ======================================================================
  // geometry (rebuilt on resize: k scales the world to the screen)
  // ======================================================================
  let W = 0, H = 0, k = 1, mobile = false, P = 1200, FY = 200;
  const portal = document.getElementById('objPortal');
  const monos = ['objHome', 'objUni', 'objFamily'].map(id => document.getElementById(id));
  const canopy = document.getElementById('objCanopy');
  const emblem = document.getElementById('objEmblem');
  const spin = document.getElementById('emblemSpin');
  const motesHost = document.getElementById('worldMotes');
  const ring = document.getElementById('fxRing');
  const flash = document.getElementById('fxFlash');
  const zOf = el => +el.dataset.z;

  // portal: a house outline whose arched door reaches the ground, so the path runs straight through it
  function portalShape() {
    const pts = ['0% 30%', '50% 0%', '100% 30%', '100% 100%', '68% 100%', '68% 60%'];
    for (let i = 0; i <= 12; i++) {                       // the arch, right → left
      const a = (i / 12) * Math.PI;
      pts.push(`${(50 + Math.cos(a) * 18).toFixed(2)}% ${(60 - Math.sin(a) * 18 * 0.92).toFixed(2)}%`);
    }
    pts.push('32% 60%', '32% 100%', '0% 100%');
    return `polygon(${pts.join(',')})`;
  }

  function build() {
    // portal: 9 stacked slabs give the arch real depth when the pointer tilts the world
    portal.querySelectorAll('.portal__slab').forEach(n => n.remove());
    const light = portal.querySelector('.portal__light');
    for (let i = 8; i >= 0; i--) {
      const s = document.createElement('div');
      s.className = 'portal__slab' + (i === 0 ? ' is-front' : '');
      s.style.transform = `translateZ(${(-i * 7 * k).toFixed(1)}px)`;
      portal.insertBefore(s, light);
    }
    light.style.transform = `translateZ(${(-70 * k).toFixed(1)}px)`;

    // monolith faces
    monos.forEach(m => {
      m.querySelector('.mono__side').style.transform = 'translateX(var(--mw)) rotateY(90deg)';
      m.querySelector('.mono__top').style.transform = 'rotateX(90deg)';
    });

    // canopy: 13 strips fanned around a vault; ripples sit on their surface
    canopy.querySelectorAll('.canopy__strip').forEach(n => n.remove());
    const N = 13;
    for (let i = 0; i < N; i++) {
      const s = document.createElement('div');
      s.className = 'canopy__strip';
      s.dataset.th = (-100 + (200 * i) / (N - 1)).toFixed(2);
      for (let r = 0; r < 3; r++) {
        const rp = document.createElement('i');
        rp.className = 'ripple';
        rp.style.left = `${20 + Math.random() * 60}%`;
        rp.style.top = `${10 + Math.random() * 80}%`;
        rp.style.setProperty('--d', `${(Math.random() * 1.6).toFixed(2)}s`);
        s.appendChild(rp);
      }
      canopy.appendChild(s);
    }

    // emblem: 12 bronze slices make the minted edge
    spin.querySelectorAll('.emblem__slice').forEach(n => n.remove());
    for (let i = 0; i < 12; i++) {
      const s = document.createElement('div');
      s.className = 'emblem__slice';
      s.style.transform = `translateZ(${((i / 11 - 0.5) * 34 * k).toFixed(1)}px)`;
      spin.insertBefore(s, spin.firstChild);
    }
    spin.querySelector('.emblem__front').style.transform = `translateZ(${(17.5 * k).toFixed(1)}px)`;
    spin.querySelector('.emblem__back').style.transform = `rotateY(180deg) translateZ(${(17.5 * k).toFixed(1)}px)`;

    // motes at staggered depths
    motesHost.textContent = '';
    for (let i = 0; i < (mobile ? 18 : 30); i++) {
      const m = document.createElement('div');
      m.className = 'mote';
      m.dataset.x = ((Math.random() - 0.5) * 2 * (mobile ? 520 : 1100)).toFixed(0);
      m.dataset.y = (-60 - Math.random() * 520).toFixed(0);
      m.dataset.z = (-Math.random() * 6000).toFixed(0);
      m.style.setProperty('--s', `${(10 + Math.random() * 26) * k}px`);
      m.style.setProperty('--d', `${(-Math.random() * 6).toFixed(2)}s`);
      m.appendChild(document.createElement('i'));
      motesHost.appendChild(m);
    }
  }

  // the winding golden ribbon, drawn once as an SVG tile that repeats down the floor
  function ribbon(fw) {
    const w = Math.round(fw), h = 1600, c = w / 2, a = 140 * k;
    const d = `M ${c} ${h} C ${c + a} ${h * 0.75}, ${c + a} ${h * 0.75}, ${c} ${h * 0.5} S ${c - a} ${h * 0.25}, ${c} 0`;
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}'>` +
      `<path d='${d}' fill='none' stroke='#FDE047' stroke-opacity='.35' stroke-width='${130 * k}' stroke-linecap='round'/>` +
      `<path d='${d}' fill='none' stroke='#F59E0B' stroke-width='${70 * k}' stroke-linecap='round'/>` +
      `<path d='${d}' fill='none' stroke='#FEF3A0' stroke-width='${10 * k}' stroke-dasharray='${40 * k} ${70 * k}' stroke-linecap='round'/></svg>`;
    return `url("data:image/svg+xml,${svg.replace(/#/g, '%23').replace(/</g, '%3C').replace(/>/g, '%3E')}")`;
  }

  function layout() {
    const r = stage.getBoundingClientRect();
    W = Math.max(1, r.width); H = Math.max(1, r.height);
    mobile = W < 720;
    P = mobile ? 900 : 1200;
    k = clamp(Math.min(W / 1440, H / 900) * (mobile ? 1.35 : 1), 0.5, 1.25);
    FY = 210 * k;
    // the camera is pitched down 12°, so the horizon sits P·tan12° above the vanishing point
    const hz = H * (mobile ? 0.14 : 0.42);   // phones: the scene plays in the top third, above the beat card
    const vpY = hz + P * Math.tan(12 * Math.PI / 180);
    world.style.setProperty('--hz', `${(hz / H * 100).toFixed(2)}%`);
    world.style.setProperty('--vp-y', `${vpY.toFixed(1)}px`);
    rig.style.top = `${vpY.toFixed(1)}px`;

    world.style.setProperty('--pw', `${560 * k}px`); world.style.setProperty('--ph', `${540 * k}px`);
    world.style.setProperty('--portal-shape', portalShape());
    world.style.setProperty('--mw', `${210 * k}px`); world.style.setProperty('--mh', `${300 * k}px`); world.style.setProperty('--md', `${28 * k}px`);
    world.style.setProperty('--ed', `${(mobile ? 260 : 380) * k}px`);

    // floor: flat in the world (rotateX 90°); through the camera's 12° pitch it reads as rotateX(78deg)
    const fw = 2400 * k, fl = 3000 * k;
    Object.assign(floor.style, { width: `${fw}px`, height: `${fl}px`, left: `${-fw / 2}px`, top: `${FY - fl}px`,
      transform: `translateZ(${mobile ? P * 0.8 : 500 * k}px) rotateX(90deg)` });   // near edge just short of the lens
    floor.style.setProperty('--ribbon', ribbon(fw));

    // canopy strips around a vault whose axis runs down the corridor
    const R = 560 * k, N = 13, sw = 2 * R * Math.sin((200 / (N - 1)) * Math.PI / 360) + 2;
    world.style.setProperty('--sw', `${sw.toFixed(1)}px`); world.style.setProperty('--sl', `${1400 * k}px`);
    canopy.dataset.r = R.toFixed(1);

    // the pulse ring is drawn in the floor plane itself, ~1200 world px ahead of the floor's near edge
    Object.assign(ring.style, { left: `${fw / 2}px`, top: `${(fl - 1200 * k).toFixed(1)}px` });

    build();
    render();
  }

  // ======================================================================
  // render one frame of the fly-through for progress p
  // ======================================================================
  let progress = 0;
  const proxy = { p: 0 };

  // fog in the distance; fade out before the lens
  const depthFade = rel => smooth(-5200 * k, -3400 * k, rel) * (1 - smooth(120 * k, 520 * k, rel));
  function place(el, x, y, rel, extra = '', fade = 1) {
    const f = depthFade(rel) * fade;
    el.classList.toggle('is-culled', f <= 0.002 || rel > 700 * k);
    el.style.setProperty('--fade', f.toFixed(3));
    el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, ${rel.toFixed(1)}px)${extra}`;
  }

  function render() {
    if (!W) return;
    const p = progress;
    const t = camera(p) * k;
    const pal = palette(p);
    const night = band(p, 0.52, 0.76, 0.05);
    const s = world.style;
    s.setProperty('--sky-top', css(pal[0])); s.setProperty('--sky-mid', css(pal[1])); s.setProperty('--sky-hor', css(pal[2]));
    s.setProperty('--floor-far', css(pal[3])); s.setProperty('--floor-near', css(pal[4]));
    s.setProperty('--night', night.toFixed(3));
    s.setProperty('--rain', band(p, 0.53, 0.76, 0.03).toFixed(3));
    s.setProperty('--glow', night > 0.5
      ? `rgba(255, 107, 44, ${(0.45 * night).toFixed(3)})`
      : `rgba(253, 224, 71, ${(0.55 - 0.25 * smooth(0.3, 0.5, p) + 0.2 * smooth(0.8, 0.95, p)).toFixed(3)})`);
    s.setProperty('--sun-a', (1 - smooth(0.36, 0.52, p)).toFixed(3));
    s.setProperty('--sun-y', `${(-smooth(0.05, 0.45, p) * H * 0.12).toFixed(1)}px`);
    s.setProperty('--scrim', night > 0.5 ? `rgba(24, 21, 18, ${(0.55 * night).toFixed(3)})` : 'rgba(247, 245, 240, 0.55)');
    s.setProperty('--out', smooth(0.9, 1, p).toFixed(3));
    // the floor texture streams toward us as the camera moves
    floor.style.setProperty('--scroll-y', `${t.toFixed(1)}px`);

    // Act I: the portal stands on the path in morning light; we pass through its door
    place(portal, -280 * k, FY - 540 * k, zOf(portal) * k + t);

    // Act II: monoliths rise out of the floor as they approach, and light up as we pass them
    monos.forEach(m => {
      const rel = zOf(m) * k + t;
      const side = +m.dataset.x;
      const rise = smooth(-1700 * k, -800 * k, rel);
      const x = side < 0 ? -(mobile ? 150 : 250) * k - 210 * k : (mobile ? 150 : 330) * k;
      const y = FY - 300 * k + (1 - rise) * 320 * k;
      place(m, x, y, rel, ` rotateY(${side < 0 ? 14 : -14}deg)`, smooth(0.05, 0.5, rise));   // unseen until it starts to rise
      m.classList.toggle('is-lit', rel > -1150 * k && rel < 250 * k);
    });

    // Act III: the canopy fans open overhead
    const open = smooth(0.5, 0.64, p);
    place(canopy, 0, FY * 0.15, zOf(canopy) * k + t, '', smooth(0.45, 0.53, p) * (1 - smooth(0.78, 0.86, p)));
    const R = +canopy.dataset.r;
    canopy.querySelectorAll('.canopy__strip').forEach(st => {
      const th = (+st.dataset.th) * open;
      st.style.transform = `rotateZ(${th.toFixed(2)}deg) translateY(${(-R).toFixed(1)}px) rotateX(90deg) translate(-50%, -50%)`;
    });

    // Act IV: the emblem rises above the horizon and turns to face us
    const rise = smooth(0.74, 0.95, p);
    const ed = (mobile ? 260 : 380) * k;
    const ey = lerp(FY + ed, -ed * (mobile ? 0.95 : 0.7), 1 - Math.pow(1 - rise, 3));
    place(emblem, 0, ey, zOf(emblem) * k + t, '', smooth(0.72, 0.8, p));
    const turn = lerp(-200, 0, rise);
    spin.style.transform = `rotateY(${turn.toFixed(1)}deg)`;
    spin.style.setProperty('--sheen', `${(turn * 0.6).toFixed(1)}deg`);

    // motes recycle through a 6000px-deep tunnel
    const depth = 6000 * k;
    motesHost.querySelectorAll('.mote').forEach(m => {
      const rel = ((((+m.dataset.z * k + t) % depth) + depth) % depth) - depth + 600 * k;
      m.style.opacity = (depthFade(rel) * (0.55 + 0.45 * (1 - night))).toFixed(3);
      m.style.transform = `translate3d(${(+m.dataset.x * k).toFixed(1)}px, ${(+m.dataset.y * k).toFixed(1)}px, ${rel.toFixed(1)}px)`;
    });
  }

  // ======================================================================
  // scroll → progress, act and night state
  // ======================================================================
  function setAct(p) {
    const act = Math.min(4, Math.floor(p * 4) + 1);
    if (section.dataset.act !== String(act)) section.dataset.act = String(act);
    section.classList.toggle('is-night', band(p, 0.52, 0.76, 0.05) > 0.5);
  }
  function update() { progress = proxy.p; setAct(progress); render(); }
  if (hasGsap) {
    gsap.to(proxy, {
      p: 1, ease: 'none',
      scrollTrigger: { trigger: section, start: 'top top', end: 'bottom bottom', scrub: reduce ? true : 0.6 },
      onUpdate: update,
    });
  } else {
    const onScroll = () => {
      const r = section.getBoundingClientRect();
      proxy.p = clamp(-r.top / Math.max(1, r.height - innerHeight));
      update();
    };
    addEventListener('scroll', onScroll, { passive: true }); onScroll();
  }

  // ======================================================================
  // pointer-reactive camera: the rig tilts ±4° around its 12° pitch
  // ======================================================================
  if (hasGsap && !reduce) {
    gsap.set(rig, { rotationX: -12, rotationY: 0, transformOrigin: '0px 0px 0px' });
    const rx = gsap.quickTo(rig, 'rotationX', { duration: 0.9, ease: 'power3.out' });
    const ry = gsap.quickTo(rig, 'rotationY', { duration: 0.9, ease: 'power3.out' });
    const aim = (x, y) => {
      const nx = clamp(x / innerWidth * 2 - 1, -1, 1), ny = clamp(y / innerHeight * 2 - 1, -1, 1);
      ry(nx * 4); rx(-12 - ny * 4);
    };
    addEventListener('pointermove', e => { if (e.pointerType === 'mouse' || e.pointerType === 'pen') aim(e.clientX, e.clientY); }, { passive: true });
    addEventListener('touchmove', e => { const t = e.touches[0]; if (t) aim(t.clientX, t.clientY); }, { passive: true });
  }

  let raf = 0;
  new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(layout); }).observe(stage);
  layout();

  // ======================================================================
  // pulses
  // ======================================================================
  const RING = { family: '#F59E0B', milestone: '#FDE047', shield: '#FF6B2C', kesaro: '#FDE047' };
  const FLASH = { family: 'rgba(253, 224, 71, 0.55)', milestone: 'rgba(253, 224, 71, 0.45)', shield: 'rgba(255, 107, 44, 0.5)', kesaro: 'rgba(255, 244, 196, 0.8)' };
  function restart(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
  function triggerPulse(type = 'family') {
    const dur = reduce ? 300 : 1400;
    ring.style.setProperty('--ring', RING[type] || RING.family);
    world.style.setProperty('--flash', FLASH[type] || FLASH.family);
    ring.firstElementChild.animate(
      reduce ? [{ opacity: 0.8 }, { opacity: 0 }]
             : [{ opacity: 1, transform: 'scale(0.15)' }, { opacity: 0.9, offset: 0.4 }, { opacity: 0, transform: `scale(${(5.5 * k).toFixed(2)})` }],
      { duration: dur * 1.3, easing: 'cubic-bezier(.22,1,.36,1)' });
    flash.animate([{ opacity: 0 }, { opacity: 1, offset: 0.18 }, { opacity: 0 }], { duration: dur, easing: 'ease-out' });
    if (type === 'shield') restart(canopy, 'is-flash');
    if (type === 'kesaro') restart(emblem, 'is-glint');
  }
  window.SaffronCinema = { triggerPulse, get progress() { return progress; }, get act() { return +section.dataset.act || 1; } };

  // ======================================================================
  // foreground pills: pulse the world and pre-fill the calculator below
  // ======================================================================
  const B = () => window.SaffronBind;
  const CI = 'RDR-GRH8AS';
  const fmt = n => (B() ? B().FORMAT['inr-short'](n) : String(n));

  function paintPills() {
    const b = B(); if (!b) return;
    const st = b.state, h = st.household;
    document.querySelectorAll('[data-cinema-action="family"]').forEach(el => el.setAttribute('aria-pressed', String(!!(h.partner && h.parents))));
    document.querySelectorAll('[data-cinema-action="rainy"]').forEach(el => el.setAttribute('aria-pressed', String(st.riders.has(CI))));
    document.querySelectorAll('[data-cinema-action="kesaro"]').forEach(el => el.setAttribute('aria-pressed', String(st.plan === 'return')));
    const v = b.view;
    if (v) {
      const payout = (v.plan ? v.plan.sum_assured : 0) + (v.needs ? v.needs.existing_cover : 0);
      document.querySelectorAll('[data-cinema-out="payout"]').forEach(el => (el.textContent = fmt(payout)));
    }
  }
  document.addEventListener('saffron:update', paintPills);

  document.addEventListener('click', e => {
    const el = e.target.closest('[data-cinema-action], [data-cinema-pulse]');
    if (!el || !section.contains(el)) return;
    const b = B();
    const action = el.dataset.cinemaAction;
    if (action && b) {
      if (action === 'family') {
        const on = !(b.state.household.partner && b.state.household.parents);
        b.setHousehold(on ? { partner: true, parents: true } : { partner: false, parents: false });
        document.dispatchEvent(new CustomEvent('saffron:household', { detail: { key: 'partner', household: b.state.household, el } }));
      } else if (action === 'rainy') {
        // a rainy-day pause = an illness that stops your income: the Critical Illness rider covers exactly that
        const on = !b.state.riders.has(CI);
        on ? b.state.riders.add(CI) : b.state.riders.delete(CI);
        document.dispatchEvent(new CustomEvent('saffron:rider', { detail: { id: CI, on, el } }));
        b.refresh();
      } else if (action === 'kesaro') {
        b.set({ plan: 'return' });
        document.addEventListener('saffron:update', () => {
          const exit = b.view && b.view.timeline.milestones.find(m => m.kind === 'exit');
          if (exit) b.scrubTo(exit.age);
        }, { once: true });
      }
    }
    triggerPulse(el.dataset.cinemaPulse || action || 'family');
  });
})();
