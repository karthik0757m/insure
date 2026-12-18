/* ==========================================================================
   insure by saffron — scroll choreography + tactile UI
     · Lenis inertia scrolling, driven by GSAP's ticker (one clock for both)
     · hero entrance when the preloader hands off ('saffron:landing')
     · sample-family pills and snap-on chips: spring physics on press, release and toggle
     · #watch-story modal (<dialog>): explainer by default, tabs for the other films, placeholder if a file is missing
   Everything degrades to a plain, fully visible page under reduced motion.
   ========================================================================== */
(function () {
  'use strict';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hasGsap = !!(window.gsap && window.ScrollTrigger);
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];

  let lenis = null;

  // ---------- smooth scrolling ----------
  function startLenis() {
    if (reduce || !window.Lenis || lenis) return;
    lenis = new Lenis({ lerp: 0.1, smoothWheel: true, wheelMultiplier: 1, syncTouch: false });
    if (hasGsap) {
      lenis.on('scroll', ScrollTrigger.update);
      gsap.ticker.add(t => lenis.raf(t * 1000));
      gsap.ticker.lagSmoothing(0);
    } else {
      const raf = t => { lenis.raf(t); requestAnimationFrame(raf); };
      requestAnimationFrame(raf);
    }
  }

  function scrollTo(target, opts = {}) {
    const el = typeof target === 'string' ? $(target) : target;
    if (!el) return;
    const offset = -(parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 72) + 1;
    if (lenis) lenis.scrollTo(el, { offset, duration: 1.1, ...opts });
    else window.scrollTo({ top: el.getBoundingClientRect().top + scrollY + offset, behavior: reduce || opts.immediate ? 'auto' : 'smooth' });
  }

  document.addEventListener('click', e => {
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    if (a.matches('[data-video-open]')) { e.preventDefault(); return; }   // opens the modal (below), no scroll
    const id = a.getAttribute('href');
    if (id.length < 2 || !$(id)) return;
    e.preventDefault();
    id === '#top' ? (lenis ? lenis.scrollTo(0) : scrollTo('#top')) : scrollTo(id);
    history.replaceState(null, '', id);
  });

  // ---------- header state ----------
  const header = $('#siteHeader');
  const onScroll = () => header && header.classList.toggle('is-scrolled', scrollY > 8);
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // ---------- scroll scenes (after the landing is visible) ----------
  function scenes() {
    if (!hasGsap || reduce) return;
    gsap.registerPlugin(ScrollTrigger);
    // gentle rise for the planner and closing headings
    gsap.utils.toArray('.jstage__head, .qgroup').forEach(el => {
      gsap.from(el, { y: 28, opacity: 0, duration: 0.9, ease: 'expo.out',
        scrollTrigger: { trigger: el, start: 'top 88%', once: true } });
    });
  }

  // ---------- hero entrance after the preloader ----------
  function entrance(instant) {
    startLenis();
    if (hasGsap && !reduce && !instant) {
      gsap.from('.hero__copy > *', { y: 24, opacity: 0, duration: 0.9, ease: 'expo.out', stagger: 0.07, clearProps: 'transform,opacity' });
      gsap.from('.hero__stage', { opacity: 0, duration: 1.1, ease: 'expo.out', delay: 0.2, clearProps: 'opacity' });
    }
    scenes();
    if (hasGsap) requestAnimationFrame(() => ScrollTrigger.refresh());
    // landed on a #hash? go there now that the page can scroll
    if (location.hash === '#watch-story') openModal();
    else if (location.hash && location.hash.length > 1 && $(location.hash)) scrollTo(location.hash, { immediate: true });
  }
  document.addEventListener('saffron:landing', e => entrance(e.detail && e.detail.instant));

  // ---------- spring physics for the pills ----------
  // A tiny damped spring per pill: press squashes it, release overshoots back, a toggle pops it.
  const springs = new Map();
  let ticking = false;
  const K = 420, C = 16;     // stiffness, damping (underdamped → one soft overshoot)

  function spring(el) {
    let s = springs.get(el);
    if (!s) {
      s = { el, sx: 1, vx: 0, tx: 1, sy: 1, vy: 0, ty: 1, ox: 0, vox: 0, tox: 0, oy: 0, voy: 0, toy: 0, rot: 0, vr: 0, tr: 0 };
      springs.set(el, s);
    }
    return s;
  }
  function kick() { if (!ticking) { ticking = true; requestAnimationFrame(step); } }
  let last = 0;
  function step(now) {
    const dt = Math.min(0.032, (now - (last || now)) / 1000) || 0.016;
    last = now;
    let moving = false;
    for (const s of springs.values()) {
      if (s.el.classList.contains('is-dragging')) continue;   // a chip being dragged follows the pointer
      for (const [p, v, t] of [['sx', 'vx', 'tx'], ['sy', 'vy', 'ty'], ['ox', 'vox', 'tox'], ['oy', 'voy', 'toy'], ['rot', 'vr', 'tr']]) {
        const a = -K * (s[p] - s[t]) - C * s[v];
        s[v] += a * dt;
        s[p] += s[v] * dt;
        if (Math.abs(s[v]) > 0.001 || Math.abs(s[p] - s[t]) > 0.001) moving = true;
      }
      const st = s.el.style;
      st.setProperty('--sx', s.sx.toFixed(4)); st.setProperty('--sy', s.sy.toFixed(4));
      st.setProperty('--tx', s.ox.toFixed(2) + 'px'); st.setProperty('--ty', s.oy.toFixed(2) + 'px');
      st.setProperty('--rot', s.rot.toFixed(3) + 'deg');
    }
    if (moving) requestAnimationFrame(step); else { ticking = false; last = 0; }
  }

  if (!reduce) {
    const PILL = '.persona-pill:not(.persona-pill--ghost), .snap-chip';
    document.addEventListener('pointerdown', e => {
      const el = e.target.closest(PILL);
      if (!el || el.disabled) return;
      const s = spring(el); s.tx = 1.04; s.ty = 0.9; kick();       // squash
    });
    const release = e => {
      const el = e.target.closest && e.target.closest(PILL);
      for (const s of springs.values()) { s.tx = 1; s.ty = 1; if (!el || s.el !== el) { s.tox = 0; s.toy = 0; s.tr = 0; } }
      kick();
    };
    document.addEventListener('pointerup', release);
    document.addEventListener('pointercancel', release);

    // hover: the snap-on chips lean a little toward the pointer (mouse only)
    document.addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse') return;
      const el = e.target.closest('.snap-chip');
      for (const s of springs.values()) if (s.el !== el) { s.tox = 0; s.toy = 0; s.tr = 0; }
      if (el && !el.disabled) {
        const r = el.getBoundingClientRect();
        const nx = (e.clientX - r.left) / r.width - 0.5, ny = (e.clientY - r.top) / r.height - 0.5;
        const s = spring(el); s.tox = nx * 6; s.toy = ny * 4; s.tr = nx * 1.2;
      }
      kick();
    }, { passive: true });

    // a toggle pops every control bound to the same thing (story pills and planner chips stay in sync)
    const pop = (sel, on) => {
      $$(sel).forEach(el => { const s = spring(el); s.vx += on ? 3.2 : -1.6; s.vy += on ? 3.2 : -1.6; });
      kick();
    };
    document.addEventListener('saffron:rider', e => pop(`[data-saffron-rider="${e.detail.id}"]`, e.detail.on));
    document.addEventListener('saffron:household', e => pop(`[data-saffron-household="${e.detail.key}"]`, true));
    document.addEventListener('saffron:goal', e => pop(`[data-saffron-goal="${e.detail.key}"]`, e.detail.on));
  }

  // ---------- explainer modal ----------
  // #watch-story: one <video>, a tab per film. A tab whose file is missing stays hidden,
  // so dropping e.g. assets/videos/reaction-ad-15s.mp4 in place is enough to switch it on.
  const modal = $('#watch-story');
  const video = $('#storyVideo');
  const placeholder = $('#videoPlaceholder');
  const panel = $('#storyPanel');
  const tabs = modal ? [...modal.querySelectorAll('[role="tab"]')] : [];
  const videoChecks = new Map();

  function hasVideo(src) {
    if (!videoChecks.has(src)) {
      videoChecks.set(src, fetch(src, { method: 'HEAD' })
        .then(r => r.ok && (r.headers.get('content-type') || '').startsWith('video'))
        .catch(() => false));
    }
    return videoChecks.get(src);
  }

  async function revealTabs() {
    await Promise.all(tabs.map(async t => {
      if (t.id !== 'tabExplainer') t.hidden = !(await hasVideo(t.dataset.videoSrc));
    }));
  }

  async function selectTab(tab, { focus = false } = {}) {
    tabs.forEach(t => {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
    });
    panel.setAttribute('aria-labelledby', tab.id);
    if (focus) tab.focus();
    const src = tab.dataset.videoSrc;
    if (await hasVideo(src)) {
      placeholder.hidden = true;
      video.hidden = false;
      if (video.getAttribute('src') !== src) video.src = src;
      video.currentTime = 0;
      video.play().catch(() => {});
    } else {
      video.pause();
      placeholder.hidden = false;
      video.hidden = true;
    }
  }

  async function openModal() {
    if (!modal) return;
    lenis && lenis.stop();
    modal.showModal();
    revealTabs();
    selectTab(tabs[0]);   // the 20s explainer plays by default
  }

  tabs.forEach(t => t.addEventListener('click', () => selectTab(t)));
  modal && modal.querySelector('[role="tablist"]').addEventListener('keydown', e => {
    const visible = tabs.filter(t => !t.hidden);
    const i = visible.indexOf(document.activeElement);
    if (i < 0) return;
    let next = null;
    if (e.key === 'ArrowRight') next = visible[(i + 1) % visible.length];
    if (e.key === 'ArrowLeft') next = visible[(i - 1 + visible.length) % visible.length];
    if (e.key === 'Home') next = visible[0];
    if (e.key === 'End') next = visible[visible.length - 1];
    if (next) { e.preventDefault(); selectTab(next, { focus: true }); }
  });
  function closeModal() { modal.open && modal.close(); }

  document.addEventListener('click', e => {
    if (e.target.closest('[data-video-open]')) openModal();
    if (e.target.closest('[data-video-close]')) closeModal();
  });
  if (modal) {
    modal.addEventListener('click', e => { if (e.target === modal) closeModal(); });   // click on the backdrop
    modal.addEventListener('close', () => { video.pause(); lenis && lenis.start(); });
  }

  document.addEventListener('saffron:persona', e => { const el = document.querySelector(`[data-persona="${e.detail.key}"]`); if (el && !reduce) { const s = spring(el); s.vx += 3; s.vy += 3; kick(); } });

  window.SaffronScroll = {
    get lenis() { return lenis; },
    scrollTo, openModal, closeModal,
    stop: () => lenis && lenis.stop(),
    start: () => lenis && lenis.start(),
  };
})();
