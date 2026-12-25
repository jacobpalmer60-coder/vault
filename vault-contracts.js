/* Vault shared data-contract helpers (browser + Node).
   Strict conversions: null, undefined, empty strings, booleans, objects,
   arrays and non-finite numbers are never silently turned into valid numbers,
   dates, timestamps or asset identities. Decimal numeric strings are accepted
   only when non-empty and finite because older normalized feeds carry ids/years
   as text; hex/octal/binary strings and unit suffixes are rejected. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.VaultContracts = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const DECIMAL_RE = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/;
  const IDENTIFIER_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;
  const isFiniteNumber = v => typeof v === 'number' && Number.isFinite(v);
  const normalizeZero = n => Object.is(n, -0) ? 0 : n;
  function numberOrNull(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? normalizeZero(v) : null;
    if (typeof v === 'string') {
      const s = v.trim();
      if (!s || !DECIMAL_RE.test(s)) return null;
      const n = Number(s);
      return Number.isFinite(n) ? normalizeZero(n) : null;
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
    const year = Number(v.slice(0, 4));
    if (!Number.isInteger(year) || year < 1900 || year > 2200) return false;
    const d = new Date(v + 'T00:00:00Z');
    return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === v;
  }
  function seasonOrNull(v) {
    const n = integerOrNull(v);
    return n != null && n >= 1900 && n <= 2200 ? n : null;
  }
  function timestampOrNull(v) {
    const n = numberOrNull(v);
    return n != null && Number.isSafeInteger(n) && n > 0 ? n : null;
  }
  function validIdentifier(v) {
    return typeof v === 'string' && IDENTIFIER_RE.test(v);
  }
  function parsePlayerKey(key) {
    if (typeof key !== 'string' || key !== key.trim() || !key.startsWith('player:')) return null;
    const id = key.slice(7);
    return validIdentifier(id) ? { playerId: id } : null;
  }
  function parsePickKey(key) {
    if (typeof key !== 'string' || key !== key.trim()) return null;
    const m = /^pick:(\d{4})-([1-9]\d*)-(.+)$/.exec(key);
    if (!m) return null;
    const season = seasonOrNull(m[1]), round = positiveInteger(m[2]), originalHandle = m[3];
    if (season == null || round == null || !validIdentifier(originalHandle)) return null;
    return { season, round, originalHandle };
  }
  function parseAssetKey(key) {
    const player = parsePlayerKey(key);
    if (player) return { type: 'player', ...player };
    const pick = parsePickKey(key);
    return pick ? { type: 'pick', ...pick } : null;
  }
  return Object.freeze({
    isFiniteNumber, numberOrNull, positiveNumber, nonNegativeNumber,
    integerOrNull, positiveInteger, validIsoDate, seasonOrNull,
    timestampOrNull, validIdentifier, parsePlayerKey, parsePickKey, parseAssetKey
  });
});
