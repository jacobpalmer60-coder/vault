#!/usr/bin/env node
'use strict';
/* Vault 5.0 independent check: marginal contribution allocation must satisfy
   the Shapley symmetry, null-player and efficiency properties. The current
   deterministic balanced-order approximation above the exact limit is tested
   against closed-form and independently enumerated references.

   No network, no pricing/grading changes. Prints a JSON summary and exits
   nonzero when a required property fails (the known n>=9 symmetry defect will
   fail until the allocator is corrected). */
const path = require('node:path');
const { loadVault } = require('./lib-market.js');
const V = loadVault();

const round = (n, d = 6) => typeof n === 'number' && Number.isFinite(n) ? Math.round(n * 10 ** d) / 10 ** d : n;
const KEYS = ['head', 'median', 'points'];
const results = { schema: 'vault50-allocation-symmetry-v1', generatedAt: new Date().toISOString(), checks: [], failures: [] };
let passed = 0, failed = 0;
function check(name, fn) {
  try {
    const detail = fn();
    passed++;
    results.checks.push({ name, ok: true, detail: detail === undefined ? null : detail });
    console.log('PASS ' + name);
  } catch (e) {
    failed++;
    const error = e && e.message ? e.message : String(e);
    results.checks.push({ name, ok: false, error });
    results.failures.push({ name, error });
    console.log('FAIL ' + name + ': ' + error);
  }
}
const eq = (a, b, msg) => { if (a !== b) throw new Error((msg || 'not equal') + `: got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); };
const close = (a, b, eps = 1e-9, msg) => { if (typeof a !== 'number' || !Number.isFinite(a) || Math.abs(a - b) > eps) throw new Error((msg || 'not close') + `: got ${a}, expected ${b}`); };

const game = fn => mask => {
  const value = fn(mask);
  return { head: value, median: value, points: value };
};
/* 12-point unanimity game: the first `necessary.length` trades must all be
   removed (all three were active) before the outcome changes from 12 to 0.
   Shapley symmetry requires each necessary contributor to receive the same
   share and every dummy (never affecting the outcome) to receive zero. */
function unanimity(n, necessary = [0, 1, 2]) {
  const set = new Set(necessary);
  return game(mask => { for (const i of set) if (!(mask & (1 << i))) return 0; return 12; });
}
/* Independent Shapley reference: average f(S)-f(S u {p}) over all removal
   orders (permutations) of players. No engine internals are called. */
function independentShapley(n, evaluate) {
  const players = Array.from({ length: n }, (_, i) => i);
  const full = (1 << n) - 1;
  const cache = new Map();
  const get = mask => { if (!cache.has(mask)) cache.set(mask, evaluate(mask)); return cache.get(mask); };
  const alloc = Array.from({ length: n }, () => ({ head: 0, median: 0, points: 0 }));
  let orders = 0;
  const permute = (prefix, rest) => {
    if (!rest.length) {
      orders++;
      let mask = 0;
      for (const p of prefix) {
        const next = mask | (1 << p), a = get(mask), b = get(next);
        for (const k of KEYS) alloc[p][k] += a[k] - b[k];
        mask = next;
      }
      return;
    }
    for (let i = 0; i < rest.length; i++) permute([...prefix, rest[i]], [...rest.slice(0, i), ...rest.slice(i + 1)]);
  };
  permute([], players);
  for (const row of alloc) for (const k of KEYS) row[k] /= orders;
  const actual = get(0), without = get(full);
  return { orders, alloc, delta: Object.fromEntries(KEYS.map(k => [k, actual[k] - without[k]])) };
}

check('exact allocation matches independent permutation Shapley on random games (n=4..6)', () => {
  let seed = 1234567;
  const rnd = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
  const tables = {};
  for (let n = 4; n <= 6; n++) {
    const table = Array.from({ length: 1 << n }, () => Math.round(rnd() * 1000) / 10);
    tables[n] = table;
    const evaluate = mask => ({ head: table[mask], median: table[mask] / 2, points: table[mask] * 3 });
    const got = V.allocateTradeMarginals(n, evaluate, { exactLimit: 8 });
    const ref = independentShapley(n, evaluate);
    eq(got.method, 'exact', `n=${n} method`);
    for (let i = 0; i < n; i++) for (const k of KEYS) close(got.alloc[i][k], ref.alloc[i][k], 1e-9, `n=${n} player ${i} ${k}`);
    for (const k of KEYS) close(got.alloc.reduce((s, r) => s + r[k], 0), ref.delta[k], 1e-9, `n=${n} efficiency ${k}`);
  }
  return { games: Object.keys(tables).length, players: [4, 5, 6] };
});

check('unanimity symmetry and null-player property through n=8 (exact regime)', () => {
  const out = {};
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const necessary = n < 3 ? Array.from({ length: n }, (_, i) => i) : [0, 1, 2];
    const got = V.allocateTradeMarginals(n, unanimity(n, necessary));
    eq(got.method, 'exact', `n=${n} method`);
    const expected = 12 / necessary.length;
    for (let i = 0; i < n; i++) {
      const share = got.alloc[i].head;
      close(Math.abs(share), necessary.includes(i) ? expected : 0, 1e-9, `n=${n} player ${i} share`);
    }
    close(got.alloc.reduce((s, r) => s + r.head, 0), got.delta.head, 1e-9, `n=${n} sum`);
    out[n] = { method: got.method, shares: got.alloc.map(r => round(r.head, 4)) };
  }
  return out;
});

check('unanimity symmetry and null-player property n=9..12 (default configuration)', () => {
  const out = {};
  for (const n of [9, 10, 11, 12]) {
    const got = V.allocateTradeMarginals(n, unanimity(n, [0, 1, 2]));
    const shares = got.alloc.map(r => r.head);
    const necessaryShares = shares.slice(0, 3);
    const max = Math.max(...necessaryShares), min = Math.min(...necessaryShares);
    close(shares.reduce((s, x) => s + x, 0), got.delta.head, 1e-9, `n=${n} total must reconcile`);
    for (let i = 3; i < n; i++) close(shares[i], 0, 1e-9, `n=${n} dummy ${i} share must be zero`);
    out[n] = { method: got.method, shares: shares.map(x => round(x, 4)) };
    if (Math.abs(max - min) > 1e-9) {
      throw new Error(`allocator asymmetry: n=${n} method=${got.method}, three equivalent necessary contributors receive ` + shares.slice(0, 3).map(x => round(x, 4)).join(', ') +
        ` (expected all ${round(12 / 3, 4)}); fixed fixture: 12-point unanimity game with ${n - 3} dummy trades`);
    }
  }
  return out;
});

check('exactLimit can recover symmetry at n=9..12 with measured scenario cost', () => {
  const out = {};
  for (const n of [9, 10, 11, 12]) {
    const evaluate = unanimity(n, [0, 1, 2]);
    const run = (exactLimit) => {
      let calls = 0;
      const t0 = process.hrtime.bigint();
      const r = V.allocateTradeMarginals(n, mask => { calls++; return evaluate(mask); }, exactLimit == null ? undefined : { exactLimit });
      const ms = Number(process.hrtime.bigint() - t0) / 1e6;
      return { r, calls, ms };
    };
    const approx = run(undefined);
    const exact = run(14);
    eq(exact.r.method, 'exact', `n=${n} exactLimit 14 method`);
    for (let i = 0; i < n; i++) close(Math.abs(exact.r.alloc[i].head), i < 3 ? 4 : 0, 1e-9, `n=${n} exact player ${i}`);
    out[n] = {
      default: { method: approx.r.method, scenarioCalls: approx.calls, ms: round(approx.ms, 3), symmetric: Math.abs(approx.r.alloc[0].head - approx.r.alloc[1].head) <= 1e-9 },
      exact: { method: exact.r.method, scenarioCalls: exact.calls, ms: round(exact.ms, 3), symmetric: true }
    };
  }
  return out;
});

check('joint interaction game: exact matches 1/3 shares; approximation documents higher-order error', () => {
  const interaction = game(mask => (mask & 7) ? 0 : 12);
  const out = {};
  for (const n of [7, 8, 9, 12]) {
    const exact = V.allocateTradeMarginals(n, interaction, { exactLimit: 14 });
    eq(exact.method, 'exact', `n=${n} exact method`);
    exact.alloc.forEach((row, i) => close(Math.abs(row.head), i < 3 ? 4 : 0, 1e-9, `n=${n} exact player ${i}`));
    const approx = V.allocateTradeMarginals(n, interaction);
    for (const k of KEYS) close(approx.alloc.reduce((s, r) => s + r[k], 0), approx.delta[k], 1e-9, `n=${n} approx total ${k}`);
    out[n] = { defaultMethod: approx.method, defaultShares: approx.alloc.map(r => round(r.head, 4)), exactShares: exact.alloc.map(r => round(r.head, 4)) };
  }
  return out;
});

check('missing or non-finite scenario outcome returns null instead of a partial allocation', () => {
  const base = unanimity(5, [0, 1, 2]);
  for (const mode of [{ exactLimit: 8 }, undefined]) {
    const missing = V.allocateTradeMarginals(5, mask => mask === 9 ? null : base(mask), mode);
    eq(missing, null, 'null scenario must return null');
    const nonfinite = V.allocateTradeMarginals(5, mask => mask === 9 ? { head: NaN, median: 0, points: 0 } : base(mask), mode);
    eq(nonfinite, null, 'NaN scenario must return null');
  }
  return { checked: ['null scenario', 'NaN dimension'], modes: ['exact', 'default'] };
});

check('null-player property with an unrelated dummy player (n=5, 9, 12)', () => {
  const base = unanimity(12, [0, 1]); // game only depends on players 0 and 1
  const out = {};
  for (const n of [5, 9, 12]) {
    const r = V.allocateTradeMarginals(n, base, n <= 8 ? { exactLimit: 8 } : undefined);
    for (let i = 2; i < n; i++) close(r.alloc[i].head, 0, 1e-9, `n=${n} dummy ${i}`);
    close(r.alloc[0].head + r.alloc[1].head, r.delta.head, 1e-9, `n=${n} efficiency of necessary contributors`);
    // Players 0 and 1 are symmetric; the approximation should give them equal shares too.
    if (Math.abs(r.alloc[0].head - r.alloc[1].head) > 1e-9) throw new Error(`n=${n} symmetric players 0 and 1 differ: ${r.alloc[0].head} vs ${r.alloc[1].head}`);
    out[n] = { method: r.method, shares01: [round(r.alloc[0].head, 4), round(r.alloc[1].head, 4)] };
  }
  return out;
});

results.summary = { passed, failed, failedChecks: results.failures.map(f => f.name) };
results.recommendation = 'Symmetric allocation requires either exact Shapley for the affected sizes or a label-exchangeable/permutation-symmetric approximation. Raising the default exact limit changes browser scenario cost; the measured calls above quantify the tradeoff.';
console.log(JSON.stringify(results.summary));
if (failed) {
  console.error(`${failed} allocation symmetry check(s) failed.`);
  process.exit(1);
}
