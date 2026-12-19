/* insure by saffron — the assistant: ask by text or voice, in the site's language.
   - every question goes to /api/assistant with the live journey (person, chosen plan, step)
   - replies come back as model text, or as translation keys + engine numbers (offline mode)
   - action buttons drive the page: open a plan, set a slider, add a rider, run a what-if, book an advisor
   - voice: SpeechRecognition in (in the site language), server voices out (/api/tts, all languages but
     Odia) with the browser's speechSynthesis as the fallback, live captions for both, one Stop for all;
     where the browser has neither, the panel is text only and says so */
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const I = () => window.SaffronI18n;
  const T = (k, v, en) => (I() ? I().t(k, v, en) : en);
  const F = window.SaffronFormat;
  const UI = () => window.SaffronUI;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const BCP = { en: 'en-IN', hi: 'hi-IN', ur: 'ur-IN', mr: 'mr-IN', te: 'te-IN', ml: 'ml-IN', ta: 'ta-IN', or: 'or-IN', pa: 'pa-IN', bn: 'bn-IN', kn: 'kn-IN', gu: 'gu-IN' };
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  const synth = window.speechSynthesis;
  const history = [];
  let busy = false, rec = null, listening = false, speakOn = false, ctrl = null;
  // speech out: one <audio> reused (so a first tap unlocks it on iPhone); a sequence number cancels late replies
  const player = new Audio();
  let ttsCtrl = null, speechSeq = 0, audioUrl = null, unlocked = false;
  let lastSent = { q: '', at: 0 };
  const api = () => document.documentElement.dataset.saffronApi || '';

  const lang = () => (I() ? I().lang : 'en');
  const bcp = () => BCP[lang()] || lang();
  function langName() {
    const l = I() && I().LANGS.find(x => x[0] === lang());
    if (l) return l[2];
    try { return localStorage.getItem('saffron-lang-name') || 'English'; } catch (e) { return 'English'; }
  }

  // ---------- journey state sent with each question ----------
  function journey() {
    const app = window.SaffronApp && window.SaffronApp.state;
    const sb = window.SaffronSandbox && window.SaffronSandbox.state;
    const st = { stage: app ? app.stage : 1 };
    if (app && app.person) st.person = app.person;
    if (sb && sb.product && sb.sel) {
      st.selection = { product_id: sb.product, sum_assured: sb.sel.sum_assured, term: sb.sel.term,
        riders: Object.entries(sb.sel.riders || {}).filter(([, v]) => v.on).map(([id]) => id) };
    }
    return st;
  }

  // ---------- rendering ----------
  const MONEY_EXACT = /^(price|price_before|price_after)$/;
  function fmtVars(vars) {
    const o = {};
    for (const [k, v] of Object.entries(vars || {})) {
      if (typeof v !== 'number') o[k] = v;
      else if (MONEY_EXACT.test(k)) o[k] = F.inr(v);          // monthly prices: exact, ₹ always
      else if (v >= 1000 && k !== 'years' && k !== 'term') o[k] = F.short(v);
      else o[k] = v;
    }
    return o;
  }

  function when(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return iso;
    try { return new Intl.DateTimeFormat(bcp(), { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', numberingSystem: 'latn' }).format(d); }
    catch (e) { return d.toLocaleString(); }
  }
  function partText(p) {
    if (p.msg) return UI() ? UI().msg(p.msg) : p.msg.message;
    const v = fmtVars(p.vars);
    if (p.preset) v.change = T('wi.' + p.preset, null, v.change);
    if (p.label_key) v.label = T(p.label_key, null, v.label);     // engine labels in the visitor's language
    if (v.slot) v.slot = when(v.slot);
    if (v.langs && I()) v.langs = v.langs.split(', ').map(n => { const l = I().LANGS.find(x => x[2] === n); return l ? l[1] : n; }).join(', ');
    return T(p.key, v, p.en);
  }

  function bubble(role, html, extra = '') {
    const li = document.createElement('li');
    li.className = 'as-msg as-msg--' + role + (extra ? ' ' + extra : '');
    li.innerHTML = html;
    $('#asLog').appendChild(li);
    li.scrollIntoView({ block: 'nearest' });
    return li;
  }

  function renderReply(r) {
    let html = '', plain = [];
    if (r.mode === 'model') {
      html = `<p>${esc(r.reply).replace(/\n+/g, '</p><p>')}</p>`;
      plain.push(r.reply);
    } else {
      let english = false;
      for (const p of r.parts || []) {
        const body = partText(p);
        if (lang() !== 'en' && p.key && body === p.en) english = true;
        const head = p.head ? T(p.head_key || '', null, p.head) : '';
        html += `<p>${head ? `<b>${esc(head)}</b>${p.irdai ? ` <span class="tag tag--irdai">${esc(T('as.irdai', null, 'IRDAI rule'))}</span>` : ''}<br>` : ''}${esc(body)}</p>`;
        plain.push((head ? head + '. ' : '') + body);
      }
      // data-pack prose (definitions, plan summaries) is English until translated; say so, as the Learn section does
      if (english) html += `<p class="as-note">${esc(T('lang.mt_off', null, 'Some text is still in English: machine translation needs a model key on the server.'))}</p>`;
    }
    const acts = (r.actions || []).map((a, i) => `<button type="button" class="as-act" data-as-act="${i}">${esc(a.label_key ? T(a.label_key, null, a.label) : a.label)}</button>`).join('');
    // every provider that failed, in order (e.g. Gemini 429, then Groq 413), for whoever is debugging
    if (r.tried && r.tried.length) console.warn(r.mode === 'model' ? '[saffron] answered by ' + r.model + ' after:' : '[saffron] assistant answered offline after:', r.tried);
    else if (r.fallback_reason) console.warn('[saffron] assistant answered offline:', r.fallback_reason);
    const note = r.mode === 'model'
      ? T('as.note_model', { model: r.model || 'AI' }, 'Written by {model} from your numbers. Saffron Life is fictional; prices are illustrative.')
      : T('as.note_offline', null, 'Answered offline from the glossary and your numbers. Saffron Life is fictional; prices are illustrative.');
    const li = bubble('bot', html + (acts ? `<div class="as-acts">${acts}</div>` : '') + `<p class="as-note">${esc(note)}</p>`);
    li._actions = r.actions || [];
    return plain.join(' ');
  }

  // ---------- asking ----------
  async function ask(q, shown) {
    q = (q || '').trim();
    const err = $('#asError');
    err.textContent = '';
    if (!q) { err.textContent = T('as.empty', null, 'Question: please type or say something to ask.'); $('#asInput').focus(); return; }
    if (busy) return;
    // the same words twice within a few seconds (a double tap, or the mic and Enter together) are sent once
    const now = Date.now();
    if (q === lastSent.q && now - lastSent.at < 4000) return;
    lastSent = { q, at: now };
    busy = true;
    stopSpeaking();
    unlockAudio();
    bubble('me', `<p>${esc(shown || q)}</p>`);
    const wait = bubble('bot', `<p class="as-wait"><span class="as-dots" aria-hidden="true"><i></i><i></i><i></i></span>${esc(T('as.thinking', null, 'Working out your answer…'))}</p>`, 'is-loading');
    wait.setAttribute('aria-busy', 'true');
    $('#asSend').disabled = true;
    $('#asForm').setAttribute('aria-busy', 'true');
    ctrl = new AbortController();
    try {
      const res = await fetch(api() + '/api/assistant', {
        method: 'POST', signal: ctrl.signal, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: q, state: journey(), language_name: langName(), lang: lang(), history: history.slice(-8) }),
      });
      const data = await res.json();
      wait.remove();
      if (!res.ok) { err.textContent = UI() ? UI().msg((data.errors || [])[0]) : ((data.errors || [])[0] || {}).message; return; }
      const said = renderReply(data);
      // the part keys let the offline answers avoid repeating the previous reply word for word
      history.push({ role: 'user', text: shown || q }, { role: 'assistant', text: said, keys: (data.parts || []).map(p => p.key || '') });
      if (speakOn) speak(said);
    } catch (e) {
      wait.remove();
      if (e.name !== 'AbortError') err.textContent = T('as.offline', null, 'The assistant can’t reach the engine. Check that the site’s server is running, then try again.');
    } finally {
      busy = false; ctrl = null;
      $('#asSend').disabled = false;
      $('#asForm').removeAttribute('aria-busy');
    }
  }

  // ---------- actions ----------
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  async function ensurePlan(pid) {
    const sb = window.SaffronSandbox;
    if (!sb) return false;
    if (pid && sb.state.product !== pid) {
      const radio = document.querySelector(`#planList input[name="plan"][value="${pid}"]`);
      if (radio && radio.disabled) return false;
      if (radio) radio.checked = true;
      await sb.selectPlan(pid);
    }
    for (let i = 0; i < 30 && !(sb.state.opts && sb.state.sel); i++) await sleep(100);
    return !!(sb.state.opts && sb.state.sel);
  }
  const hasPerson = () => !!(window.SaffronApp && window.SaffronApp.state.person);
  const scrollTo = el => { if (!el) return; if (window.SaffronScroll) window.SaffronScroll.scrollTo(el); else el.scrollIntoView({ behavior: 'smooth' }); };

  async function run(a) {
    const App = window.SaffronApp;
    const note = $('#asError');
    note.textContent = '';
    const needPerson = () => { note.textContent = T('as.need_details', null, 'Fill in Step 1 first.'); App.goTo(1); };
    switch (a.kind) {
      case 'open_section': {
        const m = /^stage-(\d)$/.exec(a.section || '');
        if (m) { if (+m[1] > 1 && !hasPerson()) return needPerson(); return App.goTo(+m[1]); }
        return scrollTo(document.getElementById(a.section));
      }
      case 'open_plan':
        if (!hasPerson()) return scrollTo(document.getElementById('plans'));
        App.goTo(3);
        if (!(await ensurePlan(a.product_id))) note.textContent = T('as.plan_closed', null, 'That plan isn’t open to you, so the sandbox keeps your current plan.');
        return;
      case 'set_cover': case 'set_term':
        if (!hasPerson()) return needPerson();
        App.goTo(3);
        if (await ensurePlan(a.product_id)) window.SaffronSandbox.set(a.kind === 'set_cover' ? 'sum_assured' : 'term', +a.value);
        return;
      case 'add_rider': {
        if (!hasPerson()) return needPerson();
        App.goTo(3);
        if (!(await ensurePlan(a.product_id))) return;
        const st = window.SaffronSandbox.state.sel.riders[a.rider_id];
        const btn = document.querySelector(`[data-rider-toggle="${a.rider_id}"]`);
        if (!btn || btn.getAttribute('aria-disabled') === 'true') { note.textContent = T('as.rider_closed', null, 'That rider can’t be added to this plan.'); return; }
        if (!(st && st.on)) btn.click();
        return;
      }
      case 'run_whatif': {
        if (!hasPerson()) return needPerson();
        scrollTo($('#wiPresets'));
        await sleep(300);
        if (a.preset) { const b = document.querySelector(`[data-wi="${a.preset}"]`); if (b) b.click(); return; }
        if (a.text) { $('#wiText').value = a.text; $('#wiForm').requestSubmit(); }
        return;
      }
      case 'ask':
        if (a.question) return ask(a.question, T(a.label_key, null, a.label || a.question));
        return;
      case 'book_advisor':
        window.SaffronAdvisor.open();
        App.goTo(4);
        if (a.advisor_id) { for (let i = 0; i < 30 && !(window.SaffronAdvisor.state.list || []).length; i++) await sleep(100); window.SaffronAdvisor.pick(a.advisor_id); }
        return;
    }
  }

  // ---------- voice ----------
  function caption(text, who) {
    const c = $('#asCaption');
    c.hidden = !text;
    c.dataset.who = who || '';
    c.textContent = text ? (who === 'me' ? T('as.cap_you', null, 'You') : T('as.cap_bot', null, 'Saffron')) + ': ' + text : '';
  }

  function voiceFor(code) {
    const vs = synth ? synth.getVoices() : [];
    const base = code.split('-')[0];
    return vs.find(v => v.lang === code) || vs.find(v => v.lang.replace('_', '-').split('-')[0] === base) || null;
  }

  // a silent clip played inside the user's tap, so later audio may start after the network wait (iPhone)
  function unlockAudio() {
    if (unlocked || !speakOn) return;
    unlocked = true;
    player.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';
    player.play().catch(() => {});
  }

  function sentences(text) { return (text.match(/[^.!?।۔]+[.!?।۔]?/g) || [text]).map(x => x.trim()).filter(Boolean); }

  // read the reply aloud: the server voice first (every site language but Odia), the device voice if that fails
  async function speak(text) {
    stopSpeaking();
    if (!text) return;
    const my = ++speechSeq;
    setStop(true);
    caption(sentences(text)[0], 'bot');
    ttsCtrl = new AbortController();
    try {
      const res = await fetch(api() + '/api/tts', {
        method: 'POST', signal: ttsCtrl.signal, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, lang: bcp() }),
      });
      if (my !== speechSeq) return;
      if (res.ok) {
        const blob = await res.blob();
        if (my !== speechSeq) return;
        audioUrl = URL.createObjectURL(blob);
        const parts = sentences(text), total = parts.reduce((n, x) => n + x.length, 0) || 1;
        player.ontimeupdate = () => {          // caption follows the voice, sentence by sentence
          if (my !== speechSeq || !player.duration) return;
          let at = player.currentTime / player.duration * total, i = 0;
          while (i < parts.length - 1 && at > parts[i].length) { at -= parts[i].length; i++; }
          caption(parts[i], 'bot');
        };
        player.onended = () => { if (my === speechSeq) finishSpeaking(); };
        player.onerror = () => { if (my === speechSeq) speakBrowser(text, my); };
        player.src = audioUrl;
        await player.play();
        return;
      }
    } catch (e) {
      if (e.name === 'AbortError' || my !== speechSeq) return;
    }
    if (my === speechSeq) speakBrowser(text, my);
  }

  function speakBrowser(text, my) {
    const v = synth && voiceFor(bcp());
    if (!v) { finishSpeaking(); $('#asError').textContent = T('as.no_voice', null, 'This device has no voice for this language, so the answer is shown as text only.'); return; }
    synth.cancel();
    const chunks = sentences(text);
    chunks.forEach((s, i) => {
      const u = new SpeechSynthesisUtterance(s);
      u.voice = v; u.lang = v.lang; u.rate = 1;
      u.onstart = () => { if (my === speechSeq) { caption(s, 'bot'); setStop(true); } };
      if (i === chunks.length - 1) u.onend = u.onerror = () => { if (my === speechSeq) finishSpeaking(); };
      synth.speak(u);
    });
  }

  function finishSpeaking() { caption(''); setStop(listening || busy); }

  // Stop, a new question, closing the panel or switching voice off: everything that is talking goes quiet now
  function stopSpeaking() {
    speechSeq++;
    if (ttsCtrl) { ttsCtrl.abort(); ttsCtrl = null; }
    player.ontimeupdate = player.onended = player.onerror = null;
    try { player.pause(); } catch (e) { /* not started */ }
    if (audioUrl) { URL.revokeObjectURL(audioUrl); audioUrl = null; }
    if (synth) synth.cancel();
    caption('');
  }

  function setStop(on) { $('#asStop').hidden = !on; }

  function listen() {
    if (!Rec) return;
    if (listening) { rec.stop(); return; }   // second tap: finish and send what was heard
    stopSpeaking();
    unlockAudio();
    rec = new Rec();
    rec.lang = bcp();
    rec.interimResults = true;
    rec.continuous = false;
    let final = '', sent = false, stopped = false;
    rec._stop = () => { stopped = true; };
    rec.onstart = () => { listening = true; $('#asMic').setAttribute('aria-pressed', 'true'); setStop(true); caption('…', 'me'); };
    rec.onresult = e => {
      // rebuild from all results each time (never append): Android Chrome repeats earlier text in later results
      let interim = '';
      const finals = [];
      for (let i = 0; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) finals.push(t); else interim += t;
      }
      final = finals.reduce((acc, t) => (acc && t.trim().startsWith(acc.trim()) ? t : acc + t), '');
      caption((final + interim).trim() || '…', 'me');
      $('#asInput').value = (final + interim).trim();
    };
    rec.onerror = e => {
      const k = e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'as.mic_denied' : e.error === 'no-speech' ? 'as.no_speech' : e.error === 'language-not-supported' ? 'as.mic_lang' : null;
      if (k) $('#asError').textContent = T(k, null, { 'as.mic_denied': 'The microphone is blocked. Allow it in your browser, or type your question.', 'as.no_speech': 'I didn’t hear anything. Try again, or type your question.', 'as.mic_lang': 'This browser can’t listen in this language yet. Please type your question.' }[k]);
    };
    rec.onend = () => {
      listening = false;
      $('#asMic').setAttribute('aria-pressed', 'false');
      caption(''); setStop(false);
      const said = final.trim();
      if (stopped || sent || !said) return;   // Stop pressed, or already sent: never send twice
      sent = true;
      $('#asInput').value = '';
      ask(said);
    };
    try { rec.start(); } catch (e) { /* already started */ }
  }

  function stopListening() { if (listening && rec) { if (rec._stop) rec._stop(); rec.abort(); } }

  // ---------- panel ----------
  function open() {
    const p = $('#assistant');
    p.hidden = false;
    $('#asLauncher').setAttribute('aria-expanded', 'true');
    if (!$('#asLog').children.length) greet();
    setTimeout(() => $('#asInput').focus(), 30);
  }
  function close() {
    $('#assistant').hidden = true;
    $('#asLauncher').setAttribute('aria-expanded', 'false');
    stopListening();
    stopSpeaking();
    $('#asLauncher').focus();
  }
  function greet() {
    bubble('bot', `<p>${esc(T('as.hello', null, 'Ask me about your cover, a plan, a rider or an insurance word. I use the same engine as the page, so the numbers match.'))}</p>`, 'as-msg--hello');
  }
  function suggestions() {
    const qs = [['as.q_cover', 'How much cover do I need?'], ['as.q_job', 'What if I lose my job?'], ['as.q_freelook', 'What is the free-look period?'], ['as.q_advisor', 'Find an advisor who speaks my language']];
    // chips show the visitor's language but send the English question, so the offline matcher recognises them;
    // the model answers in the site language either way
    $('#asSuggest').innerHTML = qs.map(([k, en]) => `<button type="button" class="as-chip" data-as-q="${esc(en)}">${esc(T(k, null, en))}</button>`).join('');
  }

  function voiceSetup() {
    const mic = $('#asMic'), spk = $('#asSpeak');
    if (!Rec) { mic.hidden = true; $('#asVoiceNote').hidden = false; }
    // the speaker works without browser voices now: the server reads replies aloud
    try { speakOn = localStorage.getItem('saffron-as-speak') === '1'; } catch (e) {}
    spk.setAttribute('aria-pressed', speakOn ? 'true' : 'false');
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (!$('#assistant')) return;
    suggestions();
    voiceSetup();
    $('#asLauncher').addEventListener('click', () => ($('#assistant').hidden ? open() : close()));
    $('#asClose').addEventListener('click', close);
    $('#asForm').addEventListener('submit', e => { e.preventDefault(); const q = $('#asInput').value; $('#asInput').value = ''; ask(q); });
    $('#asMic').addEventListener('click', listen);
    $('#asStop').addEventListener('click', () => { stopListening(); stopSpeaking(); if (ctrl) ctrl.abort(); setStop(false); });
    $('#asSpeak').addEventListener('click', () => {
      speakOn = !speakOn;
      $('#asSpeak').setAttribute('aria-pressed', speakOn ? 'true' : 'false');
      try { localStorage.setItem('saffron-as-speak', speakOn ? '1' : '0'); } catch (e) {}
      if (!speakOn) stopSpeaking(); else { unlocked = false; unlockAudio(); }
    });
    $('#assistant').addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
    document.addEventListener('click', e => {
      const q = e.target.closest('[data-as-q]');
      if (q) return ask(q.dataset.asQ, q.textContent);
      const b = e.target.closest('[data-as-act]');
      if (b) { const li = b.closest('.as-msg'); const a = li && li._actions[+b.dataset.asAct]; if (a) run(a); }
    });
    document.addEventListener('saffron:lang', () => { suggestions(); if (I()) I().apply($('#assistant')); if (I()) I().apply($('#asLauncher')); });
    if (synth && synth.onvoiceschanged !== undefined) synth.onvoiceschanged = () => {};
  });

  window.SaffronAssistant = { open, close, ask, run, speak, stopSpeaking, get speaking() { return !player.paused || !!(synth && synth.speaking); } };
})();
