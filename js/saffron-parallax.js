/* insure by saffron — depth props.
   Each [data-prop] drifts with scroll (GSAP ScrollTrigger scrub, speed from data-depth) and leans
   toward the pointer (gsap.quickTo, clamped to ±4°). Props are decorative: aria-hidden, no pointer
   events, and they sit in a section's margin, never over text or controls.
   Pointer position is also broadcast as 'saffron:tilt' {x, y in −0.5…0.5} for the 3D shield. */
(function () {
  'use strict';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const props = [...document.querySelectorAll('[data-prop]')];
  if (!props.length || !window.gsap) return;

  function scrollDrift() {
    if (reduce || !window.ScrollTrigger) return;
    gsap.registerPlugin(ScrollTrigger);
    props.forEach(p => {
      const depth = parseFloat(p.dataset.depth || '0.3');      // 0 = still, 1 = travels the most
      const host = p.closest('section') || p.parentElement;
      gsap.fromTo(p.querySelector('.prop__img') || p, { yPercent: depth * 22 }, {
        yPercent: -depth * 22, ease: 'none',
        scrollTrigger: { trigger: host, start: 'top bottom', end: 'bottom top', scrub: 0.6 },
      });
    });
  }

  function pointerTilt() {
    if (reduce) return;
    const movers = props.map(p => {
      const tilt = p.querySelector('.prop__tilt') || p;
      const d = parseFloat(p.dataset.depth || '0.3');
      return {
        d,
        rx: gsap.quickTo(tilt, 'rotationX', { duration: 0.8, ease: 'power3.out' }),
        ry: gsap.quickTo(tilt, 'rotationY', { duration: 0.8, ease: 'power3.out' }),
        x: gsap.quickTo(tilt, 'x', { duration: 1, ease: 'power3.out' }),
      };
    });
    const clamp = v => Math.max(-4, Math.min(4, v));
    const lean = (nx, ny) => {
      movers.forEach(m => { m.ry(clamp(nx * 8)); m.rx(clamp(-ny * 8)); m.x(nx * 14 * m.d); });
      dispatchEvent(new CustomEvent('saffron:tilt', { detail: { x: nx, y: ny } }));
    };
    if (fine) {
      addEventListener('pointermove', e => lean(e.clientX / innerWidth - 0.5, e.clientY / innerHeight - 0.5), { passive: true });
      document.documentElement.addEventListener('pointerleave', () => lean(0, 0));
    } else if ('DeviceOrientationEvent' in window) {
      // phones: a gentle lean from how the phone is held (no permission prompt; iOS simply sends nothing)
      addEventListener('deviceorientation', e => {
        if (e.gamma == null) return;
        lean(Math.max(-0.5, Math.min(0.5, e.gamma / 60)), Math.max(-0.5, Math.min(0.5, (e.beta - 45) / 90)));
      }, { passive: true });
    }
  }

  const start = () => { scrollDrift(); pointerTilt(); };
  // sections that appear later (results, what-ifs) change the page height: re-measure the scroll triggers
  ['saffron:assessed', 'saffron:selected'].forEach(ev => document.addEventListener(ev, () => setTimeout(() => window.ScrollTrigger && ScrollTrigger.refresh(), 120)));
  if (document.body.classList.contains('is-preloading')) document.addEventListener('saffron:landing', start, { once: true });
  else start();
})();
