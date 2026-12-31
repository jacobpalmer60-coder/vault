#!/usr/bin/env node
'use strict';
/* Worker request-validation checks for the two public Workers.
   Runs entirely offline with synthetic fetch/cache mocks. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const ROOT = path.join(__dirname, '..');
const PROD = 'https://jacobpalmer60-coder.github.io';
const LOCAL = 'http://localhost:5191';
let checks = 0;
const pass = name => { checks++; console.log('PASS ' + name); };

async function loadRosterWorker(nonce) {
  const src = fs.readFileSync(path.join(ROOT, 'worker/roster-audit-verdict.js'), 'utf8');
  const url = 'data:text/javascript;base64,' + Buffer.from(src + '\n// ' + nonce).toString('base64');
  return (await import(url)).default;
}
function request(method, body, { origin = PROD, headers = {}, omitOrigin = false } = {}) {
  const h = new Headers(headers);
  if (!omitOrigin) h.set('Origin', origin);
  return new Request('https://vault-roster-audit.example/', { method, headers: h, body: method === 'GET' || method === 'OPTIONS' ? undefined : body, duplex: 'half' });
}
const validTrade = {
  side_a: [{ type: 'player', id: '4046' }],
  side_b: [{ type: 'pick', season: 2027, round: 1, slot: 'mid' }],
  is_superflex: true,
  is_te_premium: false
};

(async () => {
  /* ---------------- roster-audit verdict worker ---------------- */
  const previousFetch = globalThis.fetch;
  let calls = [];
  let upstreamReply = async () => new Response(JSON.stringify({ verdict: { grade: 'Fair' }, meta: { is_te_premium: false } }), { status: 200, headers: { 'content-type': 'application/json' } });
  globalThis.fetch = async (url, init) => { calls.push({ url, init }); return upstreamReply(url, init); };
  try {
    const worker = await loadRosterWorker('suite-1');
    const env = { RA_KEY: 'test-key' };

    let res = await worker.fetch(request('POST', JSON.stringify(validTrade)), env);
    assert.equal(res.status, 200);
    let data = await res.json();
    assert.equal(data.verdict.grade, 'Fair');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://rosteraudit.com/wp-json/ra/v1/trade/calculate');
    assert.equal(calls[0].init.headers['X-RA-Key'], 'test-key');
    const sent = JSON.parse(calls[0].init.body);
    assert.deepEqual(sent, { side_a: [{ type: 'player', id: '4046' }], side_b: [{ type: 'pick', season: 2027, round: 1, slot: 'mid' }], settings: { is_superflex: true, is_te_premium: false } });
    assert.equal(res.headers.get('Cache-Control'), 'no-store');
    pass('roster worker accepts valid trade, forwards only sanitized fields and key');

    res = await worker.fetch(request('POST', JSON.stringify(validTrade)), env);
    assert.equal(res.status, 200);
    assert.equal(calls.length, 1, 'identical request is served from memo');
    pass('roster worker memoizes identical successful trades');

    res = await worker.fetch(request('POST', JSON.stringify({ ...validTrade, is_superflex: false })), env);
    assert.equal(calls.length, 2, 'changed settings are a different memo key');
    pass('roster worker does not collide different trade settings');

    for (const opts of [{ origin: 'https://evil.example' }, { origin: LOCAL }, { omitOrigin: true }, { origin: 'null' }]) {
      res = await worker.fetch(request('POST', JSON.stringify(validTrade), opts), env);
      assert.equal(res.status, 403, 'rejects origin ' + JSON.stringify(opts));
      assert.equal(res.headers.get('Access-Control-Allow-Origin'), null);
    }
    pass('roster worker rejects unknown, missing and localhost origins by default');

    res = await worker.fetch(request('POST', JSON.stringify(validTrade), { origin: LOCAL }), { ...env, ALLOW_LOCAL_ORIGIN: '1' });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('Access-Control-Allow-Origin'), LOCAL);
    pass('roster worker allows localhost origin only with explicit env flag');

    res = await worker.fetch(request('OPTIONS', undefined), env);
    assert.equal(res.status, 204);
    assert.equal(res.headers.get('Access-Control-Allow-Origin'), PROD);
    res = await worker.fetch(request('GET', undefined), env);
    assert.equal(res.status, 405);
    assert.equal(res.headers.get('Allow'), 'POST, OPTIONS');
    pass('roster worker handles OPTIONS preflight and rejects non-POST');

    const beforeBad = calls.length;
    res = await worker.fetch(request('POST', '{bad json'), env);
    assert.equal(res.status, 400);
    for (const bad of [
      'null',
      '[]',
      JSON.stringify({ ...validTrade, extra: 1 }),
      JSON.stringify({ ...validTrade, is_superflex: 'yes' }),
      JSON.stringify({ ...validTrade, side_a: [] }),
      JSON.stringify({ ...validTrade, side_a: [{ type: 'player', id: '123' }, { type: 'player', id: '123' }] }),
      JSON.stringify({ ...validTrade, side_a: [{ type: 'player', id: '123' }], side_b: [{ type: 'player', id: '123' }] }),
      JSON.stringify({ ...validTrade, side_a: Array.from({ length: 16 }, (_, i) => ({ type: 'player', id: String(1000 + i) })) }),
      JSON.stringify({ ...validTrade, side_a: [{ type: 'player', id: '1'.repeat(21) }] }),
      JSON.stringify({ ...validTrade, side_a: [{ type: 'player', id: '123', name: 'extra' }] }),
      JSON.stringify({ ...validTrade, side_b: [{ type: 'pick', season: 1999, round: 1, slot: 'mid' }] }),
      JSON.stringify({ ...validTrade, side_b: [{ type: 'pick', season: 2027, round: 6, slot: 'mid' }] }),
      JSON.stringify({ ...validTrade, side_b: [{ type: 'pick', season: 2027, round: 1, slot: 'unknown' }] }),
      JSON.stringify({ ...validTrade, side_b: [{ type: 'pick', season: 2027.5, round: 1, slot: 'mid' }] })
    ]) {
      res = await worker.fetch(request('POST', bad), env);
      assert.equal(res.status, 400, 'bad payload rejected: ' + bad.slice(0, 80));
    }
    assert.equal(calls.length, beforeBad, 'invalid payloads never reach upstream');
    pass('roster worker rejects malformed, duplicate, oversized-piece and invalid asset fields');

    res = await worker.fetch(request('POST', JSON.stringify({ ...validTrade, padding: 'x'.repeat(20000) })), env);
    assert.equal(res.status, 413);
    const streamBody = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('x'.repeat(20000)));
        controller.close();
      }
    });
    const streamRequest = { method: 'POST', headers: new Headers({ Origin: PROD }), body: streamBody };
    res = await worker.fetch(streamRequest, env);
    assert.equal(res.status, 413, 'streamed body without content-length is capped');
    assert.equal(calls.length, beforeBad);
    pass('roster worker enforces 16 KB body cap for declared and streamed bodies');

    res = await worker.fetch(request('POST', JSON.stringify({ ...validTrade, side_a: [{ type: 'player', id: '4047' }] })), {});
    assert.equal(res.status, 200);
    data = await res.json();
    assert.equal(data.unavailable, true);
    assert.equal(calls.length, beforeBad, 'missing RA_KEY never calls upstream');
    pass('roster worker reports unavailable without calling upstream when key is missing');

    upstreamReply = async () => new Response('limited', { status: 429 });
    const trade2 = { ...validTrade, side_a: [{ type: 'player', id: '9001' }] };
    res = await worker.fetch(request('POST', JSON.stringify(trade2)), env);
    data = await res.json();
    assert.equal(data.unavailable, true);
    assert.equal(data.limited, true);
    assert.equal(data.status, 429);
    const count429 = calls.length;
    res = await worker.fetch(request('POST', JSON.stringify(trade2)), env);
    assert.equal(calls.length, count429 + 1, 'upstream failures are not memoized');
    pass('roster worker maps upstream limit and does not cache failures');

    upstreamReply = async () => { throw new Error('network down'); };
    res = await worker.fetch(request('POST', JSON.stringify({ ...validTrade, side_a: [{ type: 'player', id: '9002' }] })), env);
    data = await res.json();
    assert.equal(data.unavailable, true);
    assert.equal(data.status, 502);
    pass('roster worker handles upstream network failure without throwing');

    upstreamReply = async () => new Response('not json', { status: 200, headers: { 'content-type': 'text/plain' } });
    res = await worker.fetch(request('POST', JSON.stringify({ ...validTrade, side_a: [{ type: 'player', id: '9003' }] })), env);
    data = await res.json();
    assert.equal(data.unavailable, true);
    pass('roster worker rejects non-JSON upstream success body');

    /* ---------------- public-data cache worker ---------------- */
    const publicWorker = (await import(pathToFileURL(path.join(ROOT, 'worker/public-data/index.mjs')).href + '?v=' + Date.now())).default;
    const store = new Map();
    globalThis.caches = {
      default: {
        async match(req) { const r = store.get(typeof req === 'string' ? req : req.url); return r ? r.clone() : undefined; },
        async put(req, res) { store.set(typeof req === 'string' ? req : req.url, res.clone()); }
      }
    };
    let upstreamCalls = 0;
    let upstreamMode = 'ok';
    globalThis.fetch = async url => {
      upstreamCalls++;
      if (upstreamMode === 'throw') throw new Error('origin down');
      if (upstreamMode === '304') return new Response(null, { status: 304 });
      if (upstreamMode === 'html') return new Response('<html></html>', { status: 200, headers: { 'content-type': 'text/html' } });
      return new Response(JSON.stringify({ ok: true, url }), { status: 200, headers: { 'content-type': 'application/json; charset=utf-8', ETag: '"v1"' } });
    };
    const waits = [];
    const ctx = { waitUntil: p => waits.push(p) };
    const flush = async () => { await Promise.allSettled(waits.splice(0)); await new Promise(r => setTimeout(r, 0)); };
    const pub = (url, init = {}) => publicWorker.fetch(new Request(url, init), {}, ctx);

    let pres = await pub('https://vault-public-data.example/v1/status');
    assert.equal(pres.status, 200);
    assert.equal((await pres.json()).service, 'vault-public-data');
    pres = await pub('https://vault-public-data.example/v1/data/crawl', { headers: { Origin: 'https://evil.example' } });
    assert.equal(pres.status, 403);
    pres = await pub('https://vault-public-data.example/v1/data/crawl', { headers: { Origin: PROD } });
    assert.equal(pres.status, 200);
    assert.equal(pres.headers.get('X-Vault-Cache'), 'origin');
    assert.equal(upstreamCalls, 1);
    await flush();
    pass('public-data serves fixed public path and rejects foreign origin');

    pres = await pub('https://vault-public-data.example/v1/data/crawl');
    assert.equal(pres.headers.get('X-Vault-Cache'), 'hit');
    assert.equal(upstreamCalls, 1, 'fresh cache hit avoids upstream');
    await flush();
    pass('public-data fresh cache hit avoids duplicate origin request');

    pres = await pub('https://vault-public-data.example/v1/data/crawl', { method: 'POST' });
    assert.equal(pres.status, 405);
    pres = await pub('https://vault-public-data.example/v1/data/crawl?x=1');
    assert.equal(pres.status, 400);
    pres = await pub('https://vault-public-data.example/v1/data/not-a-key');
    assert.equal(pres.status, 404);
    pres = await pub('https://vault-public-data.example/v1/data/crawl.json');
    assert.equal(pres.status, 404);
    pres = await pub('https://vault-public-data.example/v1/data/crawl/extra');
    assert.equal(pres.status, 404);
    pres = await pub('https://vault-public-data.example/v1/data/../status');
    assert.equal(pres.status, 200, 'URL normalization resolves only the public status route');
    pres = await pub('https://vault-public-data.example/other');
    assert.equal(pres.status, 404);
    pres = await pub('https://vault-public-data.example/v1/data/crawl', { method: 'OPTIONS', headers: { Origin: PROD } });
    assert.equal(pres.status, 204);
    pass('public-data rejects unsupported methods, queries and unknown or non-fixed keys');

    // Stale fallback and per-colo outage backoff.
    const staleKey = 'https://vault-public-data.example/v1/data/market';
    store.set(staleKey, new Response(JSON.stringify({ stale: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'X-Vault-Fetched-At': String(Date.now() - 2 * 600000), ETag: '"old"' }
    }));
    upstreamMode = 'throw';
    const callsBefore = upstreamCalls;
    pres = await pub(staleKey);
    assert.equal(pres.status, 200);
    assert.equal(pres.headers.get('X-Vault-Cache'), 'stale');
    assert.equal((await pres.json()).stale, true);
    assert.equal(upstreamCalls, callsBefore + 1);
    await flush();
    pres = await pub(staleKey);
    assert.equal(pres.status, 200);
    assert.equal(pres.headers.get('X-Vault-Cache'), 'stale');
    assert.equal(upstreamCalls, callsBefore + 1, 'backoff suppresses repeated origin failure fetch');
    pass('public-data stale fallback works and outage backoff prevents stampede');

    // 304 revalidation renews timestamp and keeps cache.
    const renewKey = 'https://vault-public-data.example/v1/data/players';
    store.set(renewKey, new Response(JSON.stringify({ players: {} }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'X-Vault-Fetched-At': String(Date.now() - 2 * 600000), ETag: '"old"' }
    }));
    upstreamMode = '304';
    pres = await pub(renewKey);
    assert.equal(pres.status, 200);
    assert.equal(pres.headers.get('X-Vault-Cache'), 'hit');
    await flush();
    assert.ok(Number(store.get(renewKey).headers.get('X-Vault-Fetched-At')) > Date.now() - 5000, '304 renewal refreshes timestamp');
    pass('public-data 304 conditional revalidation refreshes cache timestamp');

    upstreamMode = 'html';
    pres = await pub('https://vault-public-data.example/v1/data/team-outcomes');
    assert.equal(pres.status, 503, 'non-JSON origin response is rejected');
    upstreamMode = 'ok';
    pass('public-data rejects non-JSON upstream content');
  } finally {
    globalThis.fetch = previousFetch;
    delete globalThis.caches;
  }
  console.log(`Worker validation: ${checks} groups passed.`);
})().catch(err => { console.error(err); process.exit(1); });
