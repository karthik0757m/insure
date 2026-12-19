/* insure by saffron — voice tools for every page section.
   1. Highlight to hear: select any text and a small speaker pill appears above it; tap to hear it read in the
      site language (server voice from /api/tts, the device voice if that fails). Tap again, press Escape or start
      a new selection to stop.
   2. Speak into a field: every text, number, email, phone and search box gets a mic on its trailing edge. Spoken
      amounts ("12 lakh", "one point five crore", "thirty five") become digits; spoken emails ("ravi at gmail dot
      com") become addresses. The usual input/change events fire, so validation and formatting run as if typed.
   Public: window.SaffronVoiceTools = { speak, stop, normalizeNumber, normalizeEmail } */
(function () {
  'use strict';
  const T = (k, v, en) => (window.SaffronI18n ? window.SaffronI18n.t(k, v, en) : en);
  const lang = () => (window.SaffronI18n && window.SaffronI18n.lang) || 'en';
  const BCP = { en: 'en-IN', hi: 'hi-IN', ur: 'ur-IN', mr: 'mr-IN', te: 'te-IN', ml: 'ml-IN', ta: 'ta-IN', or: 'or-IN', pa: 'pa-IN', bn: 'bn-IN', kn: 'kn-IN', gu: 'gu-IN' };
  const bcp = () => BCP[lang()] || lang();
  const api = () => document.documentElement.dataset.saffronApi || '';
  const synth = window.speechSynthesis || null;
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  const SPEAKER = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 7.5h3l4-3.25v11.5l-4-3.25h-3z" fill="currentColor"/><path d="M13.25 7.25a3.6 3.6 0 0 1 0 5.5M15.5 5a6.6 6.6 0 0 1 0 10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
  const STOP = '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="5.5" y="5.5" width="9" height="9" rx="1.5" fill="currentColor"/></svg>';
  const MIC = '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="7.25" y="2.75" width="5.5" height="9.5" rx="2.75" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M4.75 9.5a5.25 5.25 0 0 0 10.5 0M10 14.75v2.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';

  // a polite live region for short status lines ("Listening", "Couldn't catch a number")
  const live = document.createElement('p');
  live.className = 'sr-only'; live.setAttribute('aria-live', 'polite');
  document.body.append(live);
  const say = msg => { live.textContent = ''; setTimeout(() => (live.textContent = msg), 30); };

  // ================= 1. highlight to hear =================
  const pill = document.createElement('button');
  pill.type = 'button';
  pill.className = 'vt-pill';
  pill.hidden = true;
  document.body.append(pill);
  const player = new Audio();
  let seq = 0, ctrl = null, url = null, speaking = false, picked = '';

  function setPill(on) {
    speaking = on;
    pill.innerHTML = on ? STOP : SPEAKER;
    pill.classList.toggle('is-speaking', on);
    pill.setAttribute('aria-label', on ? T('vt.stop', null, 'Stop reading') : T('vt.read', null, 'Read the selected text aloud'));
  }
  setPill(false);

  const inEditable = node => {
    const el = node && (node.nodeType === 1 ? node : node.parentElement);
    return !!(el && el.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"], .vt-pill'));
  };

  function selection() {
    const sel = window.getSelection && window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const text = sel.toString().replace(/\s+/g, ' ').trim();
    if (text.length < 2 || inEditable(sel.anchorNode) || inEditable(sel.focusNode)) return null;
    const range = sel.getRangeAt(0), ae = document.activeElement;
    // text selected inside a focused field shows up as a range around the field: leave editing alone
    if (ae && ae.matches && ae.matches('input, textarea') && range.intersectsNode(ae)) return null;
    const rect = range.getBoundingClientRect();
    if (!rect || (!rect.width && !rect.height)) return null;
    return { text, rect };
  }

  const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  function place(rect) {
    pill.hidden = false;
    const w = pill.offsetWidth || 40, h = pill.offsetHeight || 40, gap = 8, edge = 8;
    let x = rect.left + rect.width / 2 - w / 2;
    x = Math.max(edge, Math.min(x, document.documentElement.clientWidth - w - edge));
    // phones show their own copy menu above a selection, so the pill goes below there
    let y = coarse ? rect.bottom + gap : rect.top - h - gap;
    if (y < 72 + edge) y = rect.bottom + gap;                          // under the fixed header: flip below
    if (y + h > window.innerHeight - edge) y = Math.max(72 + edge, rect.top - h - gap);
    pill.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  function hidePill() { if (!speaking) pill.hidden = true; }

  let selTimer = 0;
  function onSelect(delay) {
    clearTimeout(selTimer);
    selTimer = setTimeout(() => {
      const s = selection();
      if (!s) { hidePill(); return; }
      if (speaking && s.text !== picked) stop();                       // a new selection stops the old reading
      picked = s.text;
      place(s.rect);
    }, delay);
  }
  document.addEventListener('mouseup', e => { if (!pill.contains(e.target)) onSelect(10); });
  document.addEventListener('touchend', e => { if (!pill.contains(e.target)) onSelect(350); }, { passive: true });
  document.addEventListener('keyup', e => {
    if (e.key === 'Escape') { stop(); pill.hidden = true; return; }
    if (e.shiftKey || e.key === 'Shift' || (e.key === 'a' && (e.ctrlKey || e.metaKey))) onSelect(10);
  });
  document.addEventListener('selectionchange', () => { if (!speaking && !selection()) onSelect(200); });
  window.addEventListener('scroll', () => { if (!speaking) pill.hidden = true; }, { passive: true });
  window.addEventListener('resize', () => { if (!speaking) pill.hidden = true; });
  pill.addEventListener('mousedown', e => e.preventDefault());          // keep the selection when the pill is pressed
  pill.addEventListener('click', () => { if (speaking) { stop(); hidePill(); } else speak(picked); });

  const sentences = text => (text.match(/[^.!?।۔]+[.!?।۔]?/g) || [text]).map(x => x.trim()).filter(Boolean);
  function clip(text) {                                                // /api/tts reads up to 1,500 characters
    if (text.length <= 1500) return text;
    const cut = text.slice(0, 1500), end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('। '), cut.lastIndexOf('۔ '));
    return end > 400 ? cut.slice(0, end + 1) : cut;
  }

  async function speak(text) {
    stop();
    text = clip(String(text || '').trim());
    if (!text) return;
    if (window.SaffronAssistant && window.SaffronAssistant.stopSpeaking) window.SaffronAssistant.stopSpeaking();
    const my = ++seq;
    setPill(true);
    // a silent clip inside the tap, so the real audio may start after the network wait (iPhone)
    player.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';
    player.play().catch(() => {});
    ctrl = new AbortController();
    try {
      const res = await fetch(api() + '/api/tts', { method: 'POST', signal: ctrl.signal, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, lang: bcp() }) });
      if (my !== seq) return;
      if (res.ok) {
        const blob = await res.blob();
        if (my !== seq) return;
        url = URL.createObjectURL(blob);
        player.onended = () => { if (my === seq) done(); };
        player.onerror = () => { if (my === seq) speakDevice(text, my); };
        player.src = url;
        await player.play();
        return;
      }
    } catch (e) {
      if (e.name === 'AbortError' || my !== seq) return;
    }
    if (my === seq) speakDevice(text, my);
  }

  function speakDevice(text, my) {
    const code = bcp(), base = code.split('-')[0];
    const vs = synth ? synth.getVoices() : [];
    const v = vs.find(x => x.lang === code) || vs.find(x => x.lang.replace('_', '-').split('-')[0] === base);
    if (!synth || !v) { done(); say(T('vt.no_voice', null, 'There is no voice for this language on this device.')); return; }
    synth.cancel();
    const parts = sentences(text);
    parts.forEach((s, i) => {
      const u = new SpeechSynthesisUtterance(s);
      u.voice = v; u.lang = v.lang;
      if (i === parts.length - 1) u.onend = u.onerror = () => { if (my === seq) done(); };
      synth.speak(u);
    });
  }

  function done() { setPill(false); if (!selection()) pill.hidden = true; }

  function stop() {
    seq++;
    if (ctrl) { ctrl.abort(); ctrl = null; }
    player.onended = player.onerror = null;
    try { player.pause(); } catch (e) { /* not started */ }
    if (url) { URL.revokeObjectURL(url); url = null; }
    if (synth) synth.cancel();
    if (speaking) setPill(false);
  }

  // ================= 2. speak into a field =================
  const DIGITS = /[\u0966-\u096F\u09E6-\u09EF\u0A66-\u0A6F\u0AE6-\u0AEF\u0B66-\u0B6F\u0BE6-\u0BEF\u0C66-\u0C6F\u0CE6-\u0CEF\u0D66-\u0D6F\u0660-\u0669\u06F0-\u06F9]/g;
  const ZEROS = [0x0966, 0x09E6, 0x0A66, 0x0AE6, 0x0B66, 0x0BE6, 0x0C66, 0x0CE6, 0x0D66, 0x0660, 0x06F0];
  const latinDigits = s => s.replace(DIGITS, ch => { const c = ch.charCodeAt(0); const z = ZEROS.find(z => c >= z && c <= z + 9); return String(c - z); });
  const SMALL = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11,
    twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
    thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, half: 0.5 };
  // units in English and in the 11 Indian languages' own words (lakh, crore, thousand, hundred)
  const UNITS = [
    [1e7, /^(crores?|cr|करोड़|करोड|కోట్లు|కోటి|ಕೋಟಿ|கோடி|കോടി|কোটি|ਕਰੋੜ|કરોડ|کروڑ|କୋଟି)$/],
    [1e6, /^(millions?|mn)$/],
    [1e5, /^(lakhs?|lacs?|lac|l|लाख|లక్షలు|లక్ష|ಲಕ್ಷ|லட்சம்|ലക്ഷം|লাখ|লক্ষ|ਲੱਖ|લાખ|لاکھ|ଲକ୍ଷ)$/],
    [1e3, /^(thousands?|k|हज़ार|हजार|వేలు|వెయ్యి|ಸಾವಿರ|ஆயிரம்|ആയിരം|হাজার|ਹਜ਼ਾਰ|હજાર|ہزار|ହଜାର)$/],
    [100, /^(hundreds?|सौ|వంద|ನೂರು|நூறு|നൂറ്|শো|ਸੌ|સો|سو|ଶହ)$/],
  ];

  /** Spoken amount → number, or null. "12 lakh" 1200000, "1.5 crore" 15000000, "thirty five" 35, "2 lakh 50 thousand" 250000. */
  function normalizeNumber(spoken) {
    let s = latinDigits(String(spoken || '').toLowerCase())
      .replace(/\b(rs\.?|rupees?|inr|percent|per cent|years?|yrs?|only)\b|₹|%|रुपये|रुपए|साल|वर्ष/g, ' ')
      .replace(/(\d),(?=\d)/g, '$1')
      .replace(/(\d)\s*(lakhs?|lacs?|crores?|cr|k|l)\b/g, '$1 $2')
      .replace(/-/g, ' ');
    const words = s.split(/\s+/).filter(Boolean);
    let total = 0, cur = 0, seen = false, decimals = null;
    for (const w of words) {
      if (w === 'and') continue;
      if (w === 'point' || w === 'dot') { decimals = ''; continue; }
      if (/^\d+(\.\d+)?$/.test(w)) {
        if (decimals !== null) { decimals += w; continue; }
        cur += parseFloat(w); seen = true; continue;
      }
      if (w in SMALL) {
        if (decimals !== null) { decimals += String(SMALL[w]); continue; }
        cur += SMALL[w]; seen = true; continue;
      }
      if (w === 'a' || w === 'an') { if (!cur) cur = 1; continue; }
      const unit = UNITS.find(([, rx]) => rx.test(w));
      if (unit) {
        if (decimals !== null) { cur += parseFloat('0.' + (decimals || '0')); decimals = null; }
        if (!cur) cur = 1;
        if (unit[0] === 100) { cur *= 100; } else { total += cur * unit[0]; cur = 0; }
        seen = true;
        continue;
      }
    }
    if (decimals !== null && decimals) cur += parseFloat('0.' + decimals);
    if (!seen) return null;
    const n = total + cur;
    return Number.isFinite(n) ? n : null;
  }

  /** Spoken email → address: "ravi dot kumar at gmail dot com" → "ravi.kumar@gmail.com". */
  function normalizeEmail(spoken) {
    return latinDigits(String(spoken || '').toLowerCase())
      .replace(/\s+(at the rate( of)?|at)\s+/g, '@').replace(/\s+(dot|period)\s+/g, '.')
      .replace(/\s+(underscore)\s+/g, '_').replace(/\s+(dash|hyphen)\s+/g, '-')
      .replace(/\s+/g, '').replace(/[^a-z0-9@._+-]/g, '');
  }

  const FIELD_TYPES = ['', 'text', 'number', 'email', 'tel', 'search'];
  const SKIP = '#asInput';                                             // the assistant has its own mic
  const numeric = el => el.type === 'number' || /numeric|decimal/.test(el.inputMode || el.getAttribute('inputmode') || '') ||
    !!el.closest('.input--money') || el.classList.contains('num');

  let rec = null, active = null;

  function enhance(el) {
    if (el.dataset.vtMic || el.matches(SKIP) || el.disabled || el.readOnly || el.type === 'hidden') return;
    if (!FIELD_TYPES.includes((el.getAttribute('type') || '').toLowerCase()) && el.tagName !== 'TEXTAREA') return;
    const box = el.parentElement;
    if (!box || !box.classList.contains('input')) return;            // every form field sits in an .input box
    el.dataset.vtMic = '1';
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'vt-mic';
    b.innerHTML = MIC;
    b.dataset.vtFor = el.id || '';
    b.setAttribute('aria-label', T('vt.mic', null, 'Speak into this field'));
    if (el.id) b.setAttribute('aria-controls', el.id);
    b.addEventListener('mousedown', e => e.preventDefault());        // keep the field's focus ring steady
    b.addEventListener('click', () => toggle(el, b));
    box.append(b);
    box.classList.add('input--mic');
  }

  function scan(root) {
    if (!Rec) return;
    (root.querySelectorAll ? root : document).querySelectorAll('.input > input, .input > textarea').forEach(enhance);
  }

  function toggle(el, b) {
    if (active && active.el === el) { rec.stop(); return; }           // second tap: finish with what was heard
    if (active) { try { rec.abort(); } catch (e) { /* already stopped */ } }
    stop();
    if (window.SaffronAssistant && window.SaffronAssistant.stopSpeaking) window.SaffronAssistant.stopSpeaking();
    rec = new Rec();
    rec.lang = el.type === 'email' ? 'en-IN' : bcp();                 // addresses are spelled in Latin letters
    rec.interimResults = false;
    rec.maxAlternatives = 3;
    active = { el, b, heard: [] };
    const me = active;
    rec.onresult = e => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) me.heard.push([...e.results[i]].map(a => a.transcript));
      }
    };
    rec.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') say(T('vt.mic_blocked', null, 'The microphone is blocked. Allow it in the browser to speak into fields.')); };
    rec.onend = () => { if (active === me) { active = null; listening(b, false); fill(el, me.heard); } };
    listening(b, true);
    try { rec.start(); say(T('vt.listening', null, 'Listening')); }
    catch (e) { active = null; listening(b, false); }
  }

  function listening(b, on) {
    b.classList.toggle('is-listening', on);
    b.setAttribute('aria-pressed', String(on));
    b.setAttribute('aria-label', on ? T('vt.mic_stop', null, 'Stop listening') : T('vt.mic', null, 'Speak into this field'));
  }

  function fill(el, heard) {
    if (!heard.length) return;
    let value = null;
    if (numeric(el)) {
      // try each alternative the recogniser offered until one reads as a number
      for (const alts of heard) for (const a of alts) { const n = normalizeNumber(a); if (n != null) { value = (value || 0) + n; break; } }
      if (value == null) { say(T('vt.no_number', null, "Couldn't catch a number. Please try again.")); return; }
      const decimals = /decimal/.test(el.inputMode || el.getAttribute('inputmode') || '');
      value = decimals ? String(Math.round(value * 100) / 100) : String(Math.round(value));
    } else {
      const text = heard.map(alts => alts[0]).join(' ').trim();
      value = el.type === 'email' ? normalizeEmail(text) : text;
      if (el.type !== 'email' && el.type !== 'search' && el.value.trim()) value = el.value.trim() + ' ' + value;
    }
    const max = +el.getAttribute('maxlength');
    if (max > 0 && value.length > max) value = value.slice(0, max);
    el.focus();
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  if (Rec) {
    scan(document);
    new MutationObserver(list => {
      for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1) {
        if (n.matches && n.matches('.input > input, .input > textarea')) enhance(n); else scan(n);
      }
    }).observe(document.body, { childList: true, subtree: true });
  }
  document.addEventListener('saffron:lang', () => {
    setPill(speaking);
    document.querySelectorAll('.vt-mic').forEach(b => b.setAttribute('aria-label', b.classList.contains('is-listening') ? T('vt.mic_stop', null, 'Stop listening') : T('vt.mic', null, 'Speak into this field')));
  });

  window.SaffronVoiceTools = { speak, stop, normalizeNumber, normalizeEmail };
})();
