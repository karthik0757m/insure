/* ==========================================================================
   insure by saffron — first-visit spotlight tour (Driver.js)
   Four gentle steps over the stages and the questionnaire. Runs once on a first visit after
   the preloader docks, and any time from "Guide me" / "Take the tour".
   Add ?notour to the URL to skip the automatic run (demos, checks).
   ========================================================================== */
(function () {
  'use strict';
  const KEY = 'saffron-tour-seen-v2';
  const make = window.driver && window.driver.js && window.driver.js.driver;
  if (!make) return;

  const T = (k, v, en) => (window.SaffronI18n ? window.SaffronI18n.t(k, v, en) : en);
  // built when the tour opens, never at load, so every word is in the language chosen at that moment
  const steps = () => [
    { element: '.stage-nav', popover: { side: 'bottom', align: 'center',
      title: T('tour.s1.title', null, 'Four short steps'),
      description: T('tour.s1.body', null, 'Your details, the cover your family would need, the plan that fits, then a free call with an advisor. Each step opens once the one before it is done.') } },
    { element: '#q-about', popover: { side: 'top', align: 'start',
      title: T('tour.s2.title', null, 'Questions in plain words'),
      description: T('tour.s2.body', null, 'If an answer looks off, we say which one and what to change, right next to it. Amounts are written in lakh and crore as you type.') } },
    { element: '#submitAnswers', popover: { side: 'top', align: 'start',
      title: T('tour.s3.title', null, 'Your number, worked out'),
      description: T('tour.s3.body', null, 'When you are ready, this works out the cover your family would need and what it costs each month. Nothing is bought or saved.') } },
    { element: '[data-tour-start]', popover: { side: 'bottom', align: 'end',
      title: T('tour.s4.title', null, 'Help is always here'),
      description: T('tour.s4.body', null, 'Guide me brings this tour back whenever you want it.') } },
  ];

  let active = null;

  function start(at = 0) {
    if (active) return;
    const scroll = window.SaffronScroll;
    const run = () => {
      scroll && scroll.stop();
      active = make({
        steps: steps(),
        showProgress: true,
        // Driver fills {{current}} / {{total}}; the words around them come from the active language
        progressText: T('tour.progress', { current: '{{current}}', total: '{{total}}' }, '{current} of {total}'),
        nextBtnText: T('tour.next', null, 'Next'),
        prevBtnText: T('tour.back', null, 'Back'),
        doneBtnText: T('tour.done', null, 'Got it'),
        popoverClass: 'saffron-tour',
        overlayColor: '#111315',
        overlayOpacity: 0.58,
        stagePadding: 10,
        stageRadius: 18,
        smoothScroll: true,
        allowClose: true,
        onDestroyed: () => {
          try { localStorage.setItem(KEY, '1'); } catch (e) { /* private mode */ }
          active = null;
          if (!reopening) scroll && scroll.start();
        },
      });
      active.drive(at);
    };
    run();
  }

  document.addEventListener('click', e => { if (e.target.closest('[data-tour-start]')) start(); });
  // language changed with the tour open: redraw it in the new language at the same step
  let lastLang = null;
  document.addEventListener('saffron:lang', e => {
    const now = e.detail && e.detail.lang;
    if (!active || now === lastLang) { lastLang = now; return; }
    lastLang = now;
    const at = active.getActiveIndex() || 0;
    reopening = true;
    active.destroy();
    reopening = false;
    start(at);
  });
  let reopening = false;

  document.addEventListener('saffron:landing', () => {
    let seen = false;
    try { seen = localStorage.getItem(KEY) === '1'; } catch (e) { /* private mode */ }
    if (seen || new URLSearchParams(location.search).has('notour')) return;
    setTimeout(() => { if (!document.querySelector('dialog[open]')) start(); }, 1300);
  });

  window.SaffronTour = { start, reset: () => { try { localStorage.removeItem(KEY); } catch (e) {} } };
})();
