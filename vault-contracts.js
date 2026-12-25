/* Vault shared data-contract helpers (browser + Node).
   Strict conversions: null, undefined, empty strings, booleans, objects,
   arrays and non-finite numbers are never silently turned into valid numbers,
   dates, timestamps or pick identities. Numeric strings are accepted only when
   non-empty and finite because older normalized feeds carry ids/years as text. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.VaultContracts = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const isFiniteNumber = v => typeof v === 'number' && Number.isFinite(v);
  function numberOrNull(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    if (typeof v === 'string') {
      const s = v.trim();
      if (!s) return null;
      const n = Number(s);
      return Number.isFinite(n) ? n : null;
    }
    return null;
  }
  function positiveNumber(v) {
    const n = numberOrNull(v);
    return n != null && n > 0 ? n : null;
  }
  function nonNegativeNumber(v) {
    const n = numberOrNull(v);
    return n != null && n >= 0 ? n : null;
  }
  function integerOrNull(v) {
    const n = numberOrNull(v);
    return n != null && Number.isInteger(n) ? n : null;
  }
  function positiveInteger(v) {
    const n = integerOrNull(v);
    return n != null && n > 0 ? n : null;
  }
  function validIsoDate(v) {
    if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
    const d = new Date(v + 'T00:00:00Z');
    return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === v;
  }
  function seasonOrNull(v) {
    const n = integerOrNull(v);
    return n != null && n >= 1900 && n <= 2200 ? n : null;
  }
  function timestampOrNull(v) {
    const n = numberOrNull(v);
    return n != null && n > 0 ? n : null;
  }
  function parsePickKey(key) {
    if (typeof key !== 'string') return null;
    const m = /^pick:(\d{4})-(\d+)-(.+)$/.exec(key.trim());
    if (!m) return null;
    const season = seasonOrNull(m[1]), round = positiveInteger(m[2]);
    const originalHandle = m[3].trim();
    if (season == null || round == null || !originalHandle) return null;
    return { season, round, originalHandle };
  }
  return Object.freeze({
    isFiniteNumber, numberOrNull, positiveNumber, nonNegativeNumber,
    integerOrNull, positiveInteger, validIsoDate, seasonOrNull,
    timestampOrNull, parsePickKey
  });
});
