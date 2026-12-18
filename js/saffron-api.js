/* insure by saffron — the one place the page talks to the engine (backend/api.py).
   Same origin by default; override with <html data-saffron-api="http://host:8000">.
   - identical in-flight requests are shared, never sent twice
   - a newer request on the same "lane" aborts the older one (persona clicks, slider drags)
   - errors come back as ApiError { status, errors:[{field, code, message, params}] } */
(function () {
  'use strict';
  const base = (document.documentElement.dataset.saffronApi || '').replace(/\/$/, '');
  const inflight = new Map();
  const lanes = new Map();
  const cache = new Map();

  class ApiError extends Error {
    constructor(status, errors) {
      super((errors && errors[0] && errors[0].message) || 'Request failed');
      this.status = status;
      this.errors = errors || [];
    }
  }

  async function request(path, { method = 'GET', body, lane, cacheable = method === 'GET' } = {}) {
    const key = method + ' ' + path + ' ' + (body ? JSON.stringify(body) : '');
    if (cacheable && cache.has(key)) return cache.get(key);
    if (inflight.has(key)) return inflight.get(key);
    if (lane && lanes.has(lane)) lanes.get(lane).abort();
    const ctrl = new AbortController();
    if (lane) lanes.set(lane, ctrl);
    const p = (async () => {
      let res;
      try {
        res = await fetch(base + path, {
          method, signal: ctrl.signal,
          headers: body ? { 'Content-Type': 'application/json' } : undefined,
          body: body ? JSON.stringify(body) : undefined,
        });
      } catch (e) {
        if (e.name === 'AbortError') throw e;
        document.dispatchEvent(new CustomEvent('saffron:offline'));
        throw new ApiError(0, [{ field: null, code: 'offline', message: 'The calculator engine is not reachable.' }]);
      }
      const ct = res.headers.get('content-type') || '';
      const data = ct.includes('json') ? await res.json() : await res.text();
      if (!res.ok) throw new ApiError(res.status, (data && data.errors) || []);
      if (cacheable) cache.set(key, data);
      return data;
    })();
    inflight.set(key, p);
    try { return await p; } finally {
      inflight.delete(key);
      if (lane && lanes.get(lane) === ctrl) lanes.delete(lane);
    }
  }

  const post = (path, body, opts = {}) => request(path, { method: 'POST', body, cacheable: false, ...opts });

  window.SaffronApi = {
    ApiError, request,
    health: () => request('/api/health', { cacheable: false }),
    personas: () => request('/api/personas'),
    profile: id => request('/api/profiles/' + encodeURIComponent(id), { lane: 'persona' }),
    assess: (body, lane = 'assess') => post('/api/assess', body, { lane }),
    quote: (body, lane = 'quote') => post('/api/quote', body, { lane }),
    whatif: body => post('/api/whatif', body, { lane: 'whatif' }),
    products: () => request('/api/products'),
    glossary: () => request('/api/glossary'),
  };
})();
