/* ==========================================================================
   insure by saffron — first-visit spotlight tour (Driver.js)
   Five gentle steps over the hero controls. Runs once on a first visit after
   the preloader docks, and any time from "Guide me" / "Take the tour".
   Add ?notour to the URL to skip the automatic run (demos, checks).
   ========================================================================== */
(function () {
  'use strict';
  const KEY = 'saffron-tour-seen-v1';
  const make = window.driver && window.driver.js && window.driver.js.driver;
  if (!make) return;

  const steps = [
    { element: '#act-1 .beat__pills', popover: { side: 'bottom', align: 'start',
      title: 'Your story, as you scroll',
      description: 'The scene behind this page follows four moments of a life. Tap a pill like this one, and the picture answers while the plan below updates to match.' } },
    { element: '#storyCalc', popover: { side: 'bottom', align: 'start',
      title: 'Say it in your own words',
      description: 'Your story, written as one sentence. Change your age, what you earn or who you look after, and the numbers follow. Nothing you enter here is saved.' } },
    { element: '#tourChart', popover: { side: 'top', align: 'center',
      title: 'Drag through your life',
      description: 'The orange area is the cover your family would have at each age, and the dark line is what they would still need. Slide to any age to see it up close.' } },
    { element: '#policyCard', popover: { side: 'left', align: 'start',
      title: 'Snap on what you want',
      description: 'This card is your plan. Tap a rider below it, or drag one onto the card, to add that protection. You see the monthly cost first.' } },
    { element: '#speakToggle', popover: { side: 'bottom', align: 'end',
      title: 'Plain words, or the bank\'s words',
      description: 'Everything here starts in plain language. Flip to Bank speak to see the terms a policy document uses, so nothing surprises you later. Guide me in the header brings this tour back.' } },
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
    // start from the story canvas so the first step doesn't jump
    const story = document.getElementById('story');
    if (story && story.getBoundingClientRect().top < -40 && scroll) { scroll.scrollTo('#story', { immediate: true }); setTimeout(run, 60); }
    else run();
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
