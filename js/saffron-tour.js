/* ==========================================================================
   insure by saffron — first-visit spotlight tour (Driver.js)
   Five gentle steps over the stages, sample families and the questionnaire. Runs once on a first visit after
   the preloader docks, and any time from "Guide me" / "Take the tour".
   Add ?notour to the URL to skip the automatic run (demos, checks).
   ========================================================================== */
(function () {
  'use strict';
  const KEY = 'saffron-tour-seen-v2';
  const make = window.driver && window.driver.js && window.driver.js.driver;
  if (!make) return;

  const steps = [
    { element: '.stage-nav', popover: { side: 'bottom', align: 'center',
      title: 'Four short steps',
      description: 'Your details, the cover your family would need, the plan that fits, then a free call with an advisor. Each step opens once the one before it is done.' } },
    { element: '#personas', popover: { side: 'top', align: 'start',
      title: 'Try it with a sample family',
      description: 'Not ready to share your own details? Open one of these families to see how everything works. You can change any of their answers afterwards.' } },
    { element: '#q-about', popover: { side: 'top', align: 'start',
      title: 'Questions in plain words',
      description: 'If an answer looks off, we say which one and what to change, right next to it. Amounts are written in lakh and crore as you type.' } },
    { element: '#submitAnswers', popover: { side: 'top', align: 'start',
      title: 'Your number, worked out',
      description: 'When you are ready, this works out the cover your family would need and what it costs each month. Nothing is bought or saved.' } },
    { element: '[data-tour-start]', popover: { side: 'bottom', align: 'end',
      title: 'Help is always here',
      description: 'Guide me brings this tour back whenever you want it.' } },
  ];

  let active = null;

  function start() {
    if (active) return;
    const scroll = window.SaffronScroll;
    const run = () => {
      scroll && scroll.stop();
      active = make({
        steps,
        showProgress: true,
        progressText: '{{current}} of {{total}}',
        nextBtnText: 'Next',
        prevBtnText: 'Back',
        doneBtnText: 'Got it',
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
          scroll && scroll.start();
        },
      });
      active.drive();
    };
    run();
  }

  document.addEventListener('click', e => { if (e.target.closest('[data-tour-start]')) start(); });

  document.addEventListener('saffron:landing', () => {
    let seen = false;
    try { seen = localStorage.getItem(KEY) === '1'; } catch (e) { /* private mode */ }
    if (seen || new URLSearchParams(location.search).has('notour')) return;
    setTimeout(() => { if (!document.querySelector('dialog[open]')) start(); }, 1300);
  });

  window.SaffronTour = { start, reset: () => { try { localStorage.removeItem(KEY); } catch (e) {} } };
})();
