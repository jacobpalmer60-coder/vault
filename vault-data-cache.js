/* ============================================================
   Shared public JSON response cache (read-only data).
   One bounded in-flight/promise cache for mutable public JSON files:
   - same URL + same time window shares one request;
   - successful responses are stored as text with a short TTL and LRU cap;
   - failures and non-OK responses are never cached;
   - each caller receives a fresh Response so bodies stay independent.
   No live league, private data or Sleeper write enters this cache.
   UMD: browser global VaultDataCache; Node module exports createPublicJsonCache.
   ============================================================ */
(function (root) {
  'use strict';
  function createPublicJsonCache(options = {}) {
    const fetchImpl = options.fetchImpl || (function () { return root.fetch; })();
    const now = options.now || (() => Date.now());
    const defaultTtlMs = Number.isFinite(options.ttlMs) ? options.ttlMs : 60000;
    const maxEntries = Number.isInteger(options.maxEntries) && options.maxEntries > 0 ? options.maxEntries : 8;
    const maxBytes = Number.isFinite(options.maxBytes) && options.maxBytes > 0 ? options.maxBytes : 8 * 1024 * 1024;
    const maxEntryBytes = Number.isFinite(options.maxEntryBytes) && options.maxEntryBytes > 0 ? options.maxEntryBytes : 6 * 1024 * 1024;
    const entries = new Map();
    const inflight = new Map();
    const stats = { hits: 0, misses: 0, joins: 0, stores: 0, evictions: 0, bypasses: 0 };
    let bytes = 0;
    function drop(url) {
      const old = entries.get(url);
      if (old) { bytes -= old.text.length; entries.delete(url); }
    }
    function store(url, rec) {
      if (rec.text.length > maxEntryBytes) { stats.bypasses++; return; }
      drop(url);
      entries.set(url, rec);
      bytes += rec.text.length;
      while (entries.size > maxEntries || bytes > maxBytes) {
        const first = entries.keys().next().value;
        if (first === undefined) break;
        drop(first); stats.evictions++;
      }
      stats.stores++;
    }
    function timeoutSignal(ms) {
      const AS = root.AbortSignal;
      if (AS && typeof AS.timeout === 'function') { try { return AS.timeout(ms); } catch {} }
      const AC = root.AbortController;
      if (AC) { try { const c = new AC(); setTimeout(() => c.abort(), ms); return c.signal; } catch {} }
      return undefined;
    }
    async function get(url, opts = {}) {
      if (typeof url !== 'string' || !url) throw new Error('Public data URL is required');
      if (typeof fetchImpl !== 'function') throw new Error('Fetch is unavailable');
      const force = !!opts.force;
      const ttlMs = Number.isFinite(opts.ttlMs) ? opts.ttlMs : defaultTtlMs;
      const t = now();
      const hit = entries.get(url);
      if (!force && hit && hit.expiresAt > t) {
        entries.delete(url); entries.set(url, hit);
        stats.hits++;
        return hit;
      }
      if (hit) { drop(url); stats.evictions++; }
      if (!force && inflight.has(url)) { stats.joins++; return inflight.get(url); }
      stats.misses++;
      const task = (async () => {
        const res = await fetchImpl(url, { cache: 'no-cache', signal: timeoutSignal(opts.timeoutMs || 20000) });
        if (!res) throw new Error('Public data unavailable: ' + url);
        const text = typeof res.text === 'function' ? await res.text() : '';
        const headers = [];
        if (res.headers && typeof res.headers.forEach === 'function') res.headers.forEach((v, k) => headers.push([k, v]));
        else if (res.headers && typeof res.headers === 'object') for (const [k, v] of Object.entries(res.headers)) headers.push([String(k), String(v)]);
        if (!headers.some(([k]) => k.toLowerCase() === 'content-type')) headers.push(['content-type', 'application/json']);
        const status = Number.isFinite(res.status) && res.status >= 200 && res.status <= 599 ? res.status : (res.ok ? 200 : 503);
        const rec = { url, text, status, statusText: res.statusText || '', headers, expiresAt: res.ok ? now() + ttlMs : 0, fetchedAt: now() };
        if (res.ok) store(url, rec);
        return rec;
      })().finally(() => { if (inflight.get(url) === task) inflight.delete(url); });
      inflight.set(url, task);
      return task;
    }
    async function response(url, opts = {}) {
      const rec = await get(url, opts);
      const headers = [];
      for (const [k, v] of rec.headers) headers.push([k, v]);
      if (typeof root.Response === 'function') {
        const H = root.Headers;
        const h = H ? new H() : undefined;
        if (h) for (const [k, v] of headers) h.set(k, v);
        else if (headers.length) { /* Response accepts array only via Headers; fallback below */ }
        if (h) return new root.Response(rec.text, { status: rec.status, statusText: rec.statusText, headers: h });
      }
      const obj = { ok: rec.status >= 200 && rec.status < 300, status: rec.status, statusText: rec.statusText, url: rec.url };
      const plainHeaders = Object.fromEntries(rec.headers.map(([k, v]) => [k.toLowerCase(), v]));
      obj.headers = { get: k => plainHeaders[String(k).toLowerCase()] ?? null };
      obj.text = async () => rec.text;
      obj.json = async () => JSON.parse(rec.text);
      return obj;
    }
    async function json(url, opts = {}) {
      const rec = await get(url, opts);
      if (!(rec.status >= 200 && rec.status < 300)) {
        const err = new Error('Public data unavailable (HTTP ' + rec.status + '): ' + url);
        err.unavailable = true; err.status = rec.status; throw err;
      }
      return JSON.parse(rec.text);
    }
    function invalidate(url) { drop(url); inflight.delete(url); }
    function clear() { entries.clear(); inflight.clear(); bytes = 0; }
    function statsView() { return { ...stats, entries: entries.size, inflight: inflight.size, bytes }; }
    function has(url) { const e = entries.get(url); return !!(e && e.expiresAt > now()); }
    return { get, response, json, invalidate, clear, has, stats: statsView, ttlMs: defaultTtlMs };
  }
  const api = { createPublicJsonCache };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) {
    root.VaultDataCache = root.VaultDataCache || createPublicJsonCache();
    root.VaultDataCache.createPublicJsonCache = createPublicJsonCache;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
