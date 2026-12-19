/* insure by saffron — translation layer.
   Every string the page shows goes through t(key, vars, english). Engine numbers arrive in vars,
   already formatted by SaffronFormat (₹ in lakh/crore), and are never translated.

   Languages
   - The 12 advisor languages ship as i18n/<code>.json: drafted text for the page, the fixed
     insurance glossary (i18n/terms.json) and engine message templates. Each file states its status.
   - Strings a file doesn't have, and any other language, are machine-translated on demand by the
     engine (/api/translate, cached on the server and in this browser) and the page says so.
     Without a model key the page says that too and keeps those strings in English.
   - Urdu (and other right-to-left languages) switch the whole page to dir="rtl".
   - The choice is remembered (localStorage 'saffron-lang'); ?lang=hi forces one for a visit. */
(function () {
  'use strict';
  const LANGS = [
    ['en', 'English', 'English'], ['hi', 'हिन्दी', 'Hindi'], ['ur', 'اردو', 'Urdu'], ['mr', 'मराठी', 'Marathi'],
    ['te', 'తెలుగు', 'Telugu'], ['ml', 'മലയാളം', 'Malayalam'], ['ta', 'தமிழ்', 'Tamil'], ['or', 'ଓଡ଼ିଆ', 'Odia'],
    ['pa', 'ਪੰਜਾਬੀ', 'Punjabi'], ['bn', 'বাংলা', 'Bengali'], ['kn', 'ಕನ್ನಡ', 'Kannada'], ['gu', 'ગુજરાતી', 'Gujarati'],
  ];
  const RTL = new Set(['ur', 'ar', 'arabic', 'fa', 'persian', 'he', 'hebrew', 'sd', 'sindhi', 'ks', 'kashmiri', 'ps', 'pashto']);
  const KEY = 'saffron-lang';
  const dicts = { en: {} };
  const machine = {};          // lang → Set of keys that came from machine translation
  const meta = {};             // lang → _meta from the file
  const seen = {};             // key → English, filled as the page runs (tools/i18n_build.py uses it)
  let lang = 'en';
  // After a failed attempt machine translation pauses, then tries again by itself: 30 s, doubling up to
  // 5 minutes. It never switches itself off for good.
  let mtRetryAt = 0, mtWait = 30000, mtRetryTimer = 0;
  const mtUsable = () => Date.now() >= mtRetryAt;
  function mtFailed() {
    mtRetryAt = Date.now() + mtWait;
    mtWait = Math.min(mtWait * 2, 300000);
    mtCheck = null;                                       // ask the server again next time (a key may have been added)
    clearTimeout(mtRetryTimer);
    mtRetryTimer = setTimeout(() => { if (lang !== 'en') later(); }, mtRetryAt - Date.now() + 50);
  }
  function mtWorked() { mtRetryAt = 0; mtWait = 30000; }
  let laterTimer = 0;
  let filling = false, pending = false;
  function later() {          // strings shown for the first time after a switch: translate them in one go
    if (filling) { pending = true; return; }   // a batch run is going: pick up new strings when it ends, don't cancel it
    clearTimeout(laterTimer);
    laterTimer = setTimeout(async () => {
      const code = lang, gap = await fillGaps(code, names[code] || nameOf(code));
      if (lang === code && gap.machine) refresh();
      if (lang === code && gap.reason) status(gap);
    }, 700);
  }

  function fill(str, vars) {
    return vars ? String(str).replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m)) : String(str);
  }

  function t(key, vars, english) {
    if (english != null && seen[key] == null) seen[key] = String(english);
    let s = (dicts[lang] || {})[key];
    // a translated template may only use placeholders the caller fills; otherwise keep the English
    if (s != null && (String(s).match(/\{(\w+)\}/g) || []).some(m => !vars || vars[m.slice(1, -1)] == null)) s = null;
    if (s == null) {
      s = english != null ? english : (dicts.en[key] != null ? dicts.en[key] : key);
      if (lang !== 'en' && english != null && mtUsable()) later();
    }
    return fill(s, vars);
  }

  /** Static markup: <el data-i18n="key">English</el>; attributes via data-i18n-attr="aria-label:key;placeholder:key2". */
  function apply(root = document) {
    root.querySelectorAll('[data-i18n]').forEach(el => {
      if (el.dataset.i18nEn == null) el.dataset.i18nEn = el.textContent.trim().replace(/\s+/g, ' ');
      el.textContent = t(el.dataset.i18n, null, el.dataset.i18nEn);
    });
    root.querySelectorAll('[data-i18n-attr]').forEach(el => {
      el.dataset.i18nAttr.split(';').forEach(pair => {
        const [attr, key] = pair.split(':');
        const store = 'i18nEn' + attr.replace(/(^|-)(\w)/g, (m, a, c) => c.toUpperCase());
        if (el.dataset[store] == null) el.dataset[store] = el.getAttribute(attr) || '';
        el.setAttribute(attr, t(key, null, el.dataset[store]));
      });
    });
  }

  function register(code, dict, fromMachine) {
    dicts[code] = Object.assign(dicts[code] || {}, dict);
    if (fromMachine) { machine[code] = machine[code] || new Set(); Object.keys(dict).forEach(k => machine[code].add(k)); }
  }

  const apiBase = () => document.documentElement.dataset.saffronApi || '';
  const cacheKey = code => 'saffron-mt-' + code;

  async function loadFile(code) {
    if (code === 'en' || meta[code]) return;
    try {
      const r = await fetch(`i18n/${encodeURIComponent(code)}.json?v=10`);
      if (!r.ok) throw new Error(String(r.status));
      const d = await r.json();
      meta[code] = d._meta || { status: 'draft' };
      delete d._meta;
      register(code, d);
    } catch (e) { meta[code] = { status: 'machine' }; }
    try { const c = JSON.parse(localStorage.getItem(cacheKey(code)) || 'null'); if (c) register(code, c, true); } catch (e) { /* ignore */ }
  }

  /** Strings this language still lacks go to the engine once for machine translation (cached there and here). */
  let inflight = null;
  let mtCheck = null;   // one /api/health call tells us whether the server can machine-translate
  const mtAvailable = () => (mtCheck = mtCheck || fetch(apiBase() + '/api/health').then(r => r.json()).then(j => !!j.machine_translation).catch(() => false));

  // Long data-pack text (14 plans, 54 glossary entries) is sent in small batches, so each request stays well
  // inside the server's limits and the model's output budget, and the page fills in batch by batch.
  const BATCH_STRINGS = 40, BATCH_CHARS = 6000;
  function batches(want) {
    const out = []; let cur = {}, n = 0, chars = 0;
    for (const [k, v] of Object.entries(want)) {
      if (n && (n >= BATCH_STRINGS || chars + v.length > BATCH_CHARS)) { out.push(cur); cur = {}; n = 0; chars = 0; }
      cur[k] = v; n++; chars += v.length;
    }
    if (n) out.push(cur);
    return out;
  }
  function keep(code, strings) {
    if (!strings || !Object.keys(strings).length) return;
    register(code, strings, true);
    try {
      const prev = JSON.parse(localStorage.getItem(cacheKey(code)) || '{}');
      localStorage.setItem(cacheKey(code), JSON.stringify(Object.assign(prev, strings)));
    } catch (e) { /* storage full or private mode */ }
  }

  async function fillGaps(code, name) {
    const d = dicts[code] || {};
    const want = {};
    for (const [k, v] of Object.entries(seen)) if (d[k] == null && /[A-Za-z]/.test(v)) want[k] = v;
    if (!Object.keys(want).length) return { done: true };
    if (!mtUsable()) return { done: false, reason: 'mt_waiting' };
    if (!(await mtAvailable())) { mtFailed(); return { done: false, reason: 'mt_unavailable' }; }
    if (inflight) inflight.abort();
    const ctrl = inflight = new AbortController();
    let machine = 0;
    filling = true; pending = false;
    try {
      for (const part of batches(want)) {
        const r = await fetch(apiBase() + '/api/translate', { method: 'POST', signal: ctrl.signal, headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ lang: code, language_name: name, strings: part }) });
        const j = await r.json();
        keep(code, j.strings);                       // a failed batch can still carry cached strings
        machine += Object.keys(j.strings || {}).length;
        if (!r.ok) {
          if (j.fallback_reason) console.warn('[saffron] machine translation failed:', j.fallback_reason);
          mtFailed();         // pause, then retry by itself
          return { done: false, machine, reason: (j.errors && j.errors[0] && j.errors[0].code) || 'mt_failed' };
        }
        if (lang === code && j.strings && Object.keys(j.strings).length) refresh();   // show each batch as it lands
      }
      mtWorked();
      return { done: true, machine };
    } catch (e) {
      if (e.name !== 'AbortError') mtFailed();
      return { done: false, machine, reason: e.name === 'AbortError' ? 'aborted' : 'mt_offline' };
    } finally {
      if (inflight === ctrl) {
        filling = false;
        if (pending && lang === code && mtUsable()) { pending = false; later(); }
      }
    }
  }

  const nameOf = code => { const l = LANGS.find(x => x[0] === code); return l ? l[2] : code; };
  const names = {};

  async function setLang(code, opts = {}) {
    code = String(code || 'en').toLowerCase().trim();
    if (opts.name) names[code] = opts.name;
    mtWorked();
    await loadFile(code);
    lang = code;
    const html = document.documentElement;
    html.lang = LANGS.some(l => l[0] === code) ? code : 'und';
    html.dir = RTL.has(code) ? 'rtl' : 'ltr';
    if (!opts.quiet) { try { localStorage.setItem(KEY, code); if (opts.name) localStorage.setItem(KEY + '-name', opts.name); } catch (e) { /* private mode */ } }
    refresh();
    status(null);
    if (code === 'en') return;
    const gap = await fillGaps(code, names[code] || nameOf(code));
    if (lang !== code || gap.reason === 'aborted') return;
    if (gap.machine) refresh();
    status(gap);
  }

  function refresh() {
    apply();
    syncPicker();
    document.dispatchEvent(new CustomEvent('saffron:lang', { detail: { lang } }));
  }

  // ---------- the picker + status line ----------
  function syncPicker() {
    const sel = document.getElementById('langPick');
    if (!sel) return;
    if (![...sel.options].some(o => o.value === lang)) {
      const o = document.createElement('option'); o.value = lang; o.textContent = names[lang] || lang;
      sel.insertBefore(o, sel.querySelector('[value="other"]'));
    }
    sel.value = lang;
  }

  function status(gap) {
    const el = document.getElementById('langNote');
    if (!el) return;
    const m = meta[lang] || {};
    const parts = [];
    if (lang !== 'en') {
      if (m.status === 'draft') parts.push(t('lang.draft', null, 'Draft translation, awaiting review by a native speaker. Insurance words follow a fixed glossary.'));
      if (m.status === 'reviewed') parts.push(t('lang.reviewed', null, 'Reviewed translation. Insurance words follow a fixed glossary.'));
      if (m.status === 'machine') parts.push(t('lang.machine_all', null, 'Machine-translated. Amounts and plan names stay exactly as the engine gives them.'));
      else if (machine[lang] && machine[lang].size) parts.push(t('lang.machine_some', null, 'Some longer texts are machine-translated.'));
      if (gap && !gap.done) parts.push(gap.reason === 'mt_unavailable'
        ? t('lang.mt_off', null, 'Some text is still in English: machine translation needs a model key on the server.')
        : t('lang.mt_fail', null, 'Some text is still in English: translation could not be reached.'));
    }
    el.textContent = parts.join(' ');
    el.hidden = !parts.length;
  }

  function mountPicker() {
    const sel = document.getElementById('langPick');
    const box = document.getElementById('langOther');
    if (!sel || !box) return;
    sel.innerHTML = LANGS.map(([c, native, en]) => `<option value="${c}" lang="${c}">${native}${c === 'en' ? '' : ' · ' + en}</option>`).join('') +
      `<option value="other" data-i18n="lang.other">Other language…</option>`;
    sel.addEventListener('change', () => {
      if (sel.value !== 'other') { box.hidden = true; return setLang(sel.value); }
      box.hidden = false;
      sel.value = lang;
      box.querySelector('input').focus();
    });
    box.addEventListener('submit', e => {
      e.preventDefault();
      const input = box.querySelector('input'), err = box.querySelector('.field__error');
      const v = input.value.trim();
      if (!/^[\p{L}][\p{L} ()-]{1,40}$/u.test(v)) {
        err.textContent = t('lang.other_err', null, 'Language: type its name, like French or Assamese.');
        input.setAttribute('aria-invalid', 'true'); input.focus(); return;
      }
      err.textContent = ''; input.removeAttribute('aria-invalid');
      box.hidden = true;
      const known = LANGS.find(l => l[2].toLowerCase() === v.toLowerCase() || l[1] === v);
      setLang(known ? known[0] : v.toLowerCase().replace(/\s+/g, '-'), known ? {} : { name: v });
    });
    box.querySelector('[data-lang-cancel]').addEventListener('click', () => { box.hidden = true; sel.focus(); });
    syncPicker();
  }

  function boot() {
    mountPicker();
    let saved = null, savedName = null;
    try { saved = localStorage.getItem(KEY); savedName = localStorage.getItem(KEY + '-name'); } catch (e) { /* private mode */ }
    const q = new URLSearchParams(location.search).get('lang');
    const start = q || saved;
    if (start && start !== 'en') setLang(start, { quiet: !!q, name: !q && savedName ? savedName : undefined });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else setTimeout(boot, 0);

  window.SaffronI18n = {
    t, apply, register, setLang, seen, LANGS,
    isMachine: k => !!(machine[lang] && machine[lang].has(k)),
    get lang() { return lang; },
    get rtl() { return RTL.has(lang); },
    // dates and times in the page language, always with Western digits so amounts and times read the same everywhere
    get locale() { return (LANGS.some(l => l[0] === lang) ? lang : 'en') + '-IN-u-nu-latn'; },
  };
  window.t = t;
})();
