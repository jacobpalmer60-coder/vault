/* Vault 4.6 trading journey context.
   Shared, client-only context for Calculator, Coach and Strategy Lab on trade.html:
   selected team (myTeamId), objective, partner roster id, canonical give/get asset keys,
   scenario label and optional recommendation mode. Stored per league in localStorage with a sessionStorage mirror
   and fallback. No network, no Sleeper writes, no pricing/grading changes.
   API: VaultTradeContext = { version, read, write, patch, clear, subscribe, toQuery, fromQuery,
   canonicalKey, legacyKey, normalizeAssets, describe, storageKey }.
   Classic script (browser) and CommonJS (Node tests) compatible. */
(function (root) {
  'use strict';
  const VERSION = 1;
  const LOCAL_PREFIX = 'vault_trade_context_v1_';
  const SESSION_PREFIX = 'vault_trade_context_session_v1_';
  const MAX_ASSETS = 80;
  const MAX_ID = 64;
  const MAX_LABEL = 80;
  const ASSET_KEY_RE = /^(player|pick):[^\s,]{1,96}$/;

  function cleanText(v, max) { return String(v == null ? '' : v).trim().slice(0, max || MAX_ID); }
  function cleanObjective(v) { const s = cleanText(v, 40).toLowerCase(); return /^[a-z][a-z0-9_]*$/.test(s) ? s : ''; }
  const RECOMMENDATION_MODES = ['balanced', 'strategic', 'max-benefit'];
  function cleanRecommendationMode(v) { const s = cleanText(v, 20).toLowerCase(); return RECOMMENDATION_MODES.indexOf(s) >= 0 ? s : ''; }

  /* Canonical asset keys are player:<id> and pick:<season>-<round>-<original>.
     Legacy calculator keys p_<id> and k_<season>-<round>-<original> are converted.
     Unknown or malformed keys are dropped; they are never silently invented. */
  function canonicalKey(raw) {
    let k = String(raw == null ? '' : raw).trim();
    if (!k) return '';
    if (k.indexOf('p_') === 0) k = 'player:' + k.slice(2);
    else if (k.indexOf('k_') === 0) k = 'pick:' + k.slice(2);
    k = k.replace(/\s+/g, '');
    return ASSET_KEY_RE.test(k) ? k : '';
  }
  function legacyKey(raw) {
    const k = canonicalKey(raw);
    if (!k) return '';
    return k.indexOf('player:') === 0 ? 'p_' + k.slice(7) : 'k_' + k.slice(5);
  }
  function normalizeAssets(list) {
    const out = [], seen = new Set();
    for (const item of (Array.isArray(list) ? list : [])) {
      const k = canonicalKey(item && typeof item === 'object' ? (item.key || item.assetKey || item.id) : item);
      if (!k || seen.has(k)) continue;
      seen.add(k); out.push(k);
      if (out.length >= MAX_ASSETS) break;
    }
    return out;
  }
  function safeStorage(options, kind) {
    const optKey = kind === 'local' ? 'localStorage' : 'sessionStorage';
    if (options && Object.prototype.hasOwnProperty.call(options, optKey)) return options[optKey] || null;
    try { return root[optKey] || null; } catch (e) { return null; }
  }
  function storageKey(leagueId, kind) { return (kind === 'session' ? SESSION_PREFIX : LOCAL_PREFIX) + String(leagueId || 'global'); }
  function sGet(storage, key) { if (!storage) return null; try { return storage.getItem(key); } catch (e) { return null; } }
  function sSet(storage, key, value) { if (!storage) return false; try { storage.setItem(key, value); return true; } catch (e) { return false; } }
  function sRemove(storage, key) { if (!storage) return false; try { storage.removeItem(key); return true; } catch (e) { return false; } }
  function nowOf(options) { return options && typeof options.now === 'function' ? Number(options.now()) || Date.now() : Date.now(); }

  function base(leagueId) {
    return { version: VERSION, leagueId: cleanText(leagueId, 64), myTeamId: '', partnerId: '', objective: '', recommendationMode: '', give: [], get: [], scenarioLabel: '', updatedAt: 0 };
  }
  function normalize(raw, leagueId) {
    const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const out = base(leagueId !== undefined ? leagueId : src.leagueId);
    out.myTeamId = cleanText(src.myTeamId != null ? src.myTeamId : src.teamId, MAX_ID);
    out.partnerId = cleanText(src.partnerId, MAX_ID);
    if (out.partnerId && out.partnerId === out.myTeamId) out.partnerId = '';
    out.objective = cleanObjective(src.objective);
    out.recommendationMode = cleanRecommendationMode(src.recommendationMode);
    out.give = normalizeAssets(src.give);
    out.get = normalizeAssets(src.get);
    out.scenarioLabel = cleanText(src.scenarioLabel != null ? src.scenarioLabel : src.scenarioName, MAX_LABEL);
    out.updatedAt = Number.isFinite(Number(src.updatedAt)) ? Math.max(0, Number(src.updatedAt)) : 0;
    return out;
  }
  function validStored(obj) { return !!(obj && typeof obj === 'object' && !Array.isArray(obj) && (obj.version === VERSION || obj.version === undefined)); }
  function parseStored(raw) {
    if (!raw || typeof raw !== 'string') return null;
    try { const obj = JSON.parse(raw); return validStored(obj) ? obj : null; } catch (e) { return null; }
  }
  function writeRaw(storage, key, value) { return sSet(storage, key, value); }

  const listeners = new Set();
  function emit(ctx, meta) {
    for (const fn of [...listeners]) { try { fn(Object.assign({}, ctx), meta); } catch (e) { /* listeners must not break the caller */ } }
  }
  function persist(leagueId, ctx, options) {
    const payload = JSON.stringify(ctx);
    const local = safeStorage(options, 'local'), session = safeStorage(options, 'session');
    const localOk = writeRaw(local, storageKey(leagueId, 'local'), payload);
    const sessionOk = writeRaw(session, storageKey(leagueId, 'session'), payload);
    return { local: localOk, session: sessionOk, persisted: localOk || sessionOk };
  }

  function read(leagueId, options) {
    const id = cleanText(leagueId, 64);
    const local = safeStorage(options, 'local'), session = safeStorage(options, 'session');
    const fromLocal = parseStored(sGet(local, storageKey(id, 'local')));
    const fromSession = fromLocal ? null : parseStored(sGet(session, storageKey(id, 'session')));
    const src = fromLocal || fromSession;
    if (!src) return base(id);
    const out = normalize(Object.assign({}, src, { leagueId: id || src.leagueId || '' }), id || src.leagueId || '');
    // Session parsed from a local miss keeps its updatedAt from the parsed value.
    return out;
  }

  function write(ctx, options) {
    const id = cleanText((ctx && ctx.leagueId) || (options && options.leagueId) || '', 64);
    const out = normalize(Object.assign({}, ctx, { leagueId: id }), id);
    out.updatedAt = nowOf(options);
    const status = persist(id, out, options);
    emit(out, { source: 'write', leagueId: id, persisted: status.persisted });
    return out;
  }

  function patch(partial, options) {
    const hasLeague = options && options.leagueId !== undefined;
    const id = cleanText(hasLeague ? options.leagueId : (partial && partial.leagueId) || (partial && partial.leagueId !== undefined ? partial.leagueId : ''), 64);
    const cur = read(id, options);
    const p = partial && typeof partial === 'object' ? partial : {};
    const merged = Object.assign({}, cur, p, { leagueId: id });
    if (p.give !== undefined) merged.give = normalizeAssets(p.give);
    if (p.get !== undefined) merged.get = normalizeAssets(p.get);
    if (p.myTeamId === undefined && p.teamId !== undefined) merged.myTeamId = p.teamId;
    if (p.scenarioLabel === undefined && p.scenarioName !== undefined) merged.scenarioLabel = p.scenarioName;
    const out = normalize(merged, id);
    out.updatedAt = nowOf(options);
    const status = persist(id, out, options);
    emit(out, { source: 'patch', leagueId: id, persisted: status.persisted });
    return out;
  }

  function clear(options) {
    const id = cleanText((options && options.leagueId) || '', 64);
    const local = safeStorage(options, 'local'), session = safeStorage(options, 'session');
    sRemove(local, storageKey(id, 'local')); sRemove(session, storageKey(id, 'session'));
    const empty = base(id);
    emit(empty, { source: 'clear', leagueId: id, persisted: true });
    return empty;
  }

  function subscribe(listener) {
    if (typeof listener !== 'function') return function () {};
    listeners.add(listener);
    return function unsubscribe() { listeners.delete(listener); };
  }

  /* Compact URL query support. Keys are namespaced (vctx_*) so existing trade share
     parameters (a, b, give_a, give_b, by, coach, coach_for, with, player) keep working. */
  function toQuery(ctx) {
    const c = normalize(ctx || {});
    const q = {};
    if (c.myTeamId) q.vctx_team = c.myTeamId;
    if (c.partnerId) q.vctx_partner = c.partnerId;
    if (c.objective) q.vctx_objective = c.objective;
    if (c.recommendationMode) q.vctx_mode = c.recommendationMode;
    if (c.give.length) q.vctx_give = c.give.join(',');
    if (c.get.length) q.vctx_get = c.get.join(',');
    if (c.scenarioLabel) q.vctx_scenario = c.scenarioLabel;
    return q;
  }
  function queryGetter(input) {
    if (input && typeof input.get === 'function') return k => input.get(k);
    if (typeof input === 'string') {
      const s = input.charAt(0) === '?' ? input.slice(1) : input;
      const map = {};
      for (const part of s.split('&')) {
        if (!part) continue;
        const i = part.indexOf('=');
        const rawK = i < 0 ? part : part.slice(0, i), rawV = i < 0 ? '' : part.slice(i + 1);
        try { map[decodeURIComponent(rawK.replace(/\+/g, ' '))] = decodeURIComponent(rawV.replace(/\+/g, ' ')); } catch (e) { map[rawK] = rawV; }
      }
      return k => Object.prototype.hasOwnProperty.call(map, k) ? map[k] : null;
    }
    if (input && typeof input === 'object') {
      if (input.searchParams && typeof input.searchParams.get === 'function') return k => input.searchParams.get(k);
      return k => Object.prototype.hasOwnProperty.call(input, k) ? input[k] : null;
    }
    return () => null;
  }
  function fromQuery(input, leagueId) {
    const get = queryGetter(input);
    const raw = {
      leagueId: String(leagueId || get('league_id') || ''),
      myTeamId: get('vctx_team') || '',
      partnerId: get('vctx_partner') || '',
      objective: get('vctx_objective') || '',
      recommendationMode: get('vctx_mode') || '',
      give: String(get('vctx_give') || '').split(',').filter(Boolean),
      get: String(get('vctx_get') || '').split(',').filter(Boolean),
      scenarioLabel: get('vctx_scenario') || ''
    };
    return normalize(raw, raw.leagueId);
  }
  function describe(ctx) {
    const c = normalize(ctx || {});
    const obj = c.objective || 'engine-default';
    return {
      myTeamId: c.myTeamId, partnerId: c.partnerId, partnerCount: c.partnerId ? 1 : 0,
      objective: obj, recommendationMode: c.recommendationMode, giveCount: c.give.length, getCount: c.get.length, assetCount: c.give.length + c.get.length,
      scenarioLabel: c.scenarioLabel || '', updatedAt: c.updatedAt,
      summary: `Team ${c.myTeamId || 'not selected'} · objective ${obj} · partner ${c.partnerId || 'none'} · ${c.give.length} sent / ${c.get.length} received${c.scenarioLabel ? ' · scenario ' + c.scenarioLabel : ''}${c.recommendationMode ? ' · mode ' + c.recommendationMode : ''}`
    };
  }

  const api = Object.freeze({
    version: VERSION, read, write, patch, clear, subscribe, toQuery, fromQuery,
    canonicalKey, legacyKey, normalizeAssets, describe, storageKey, _base: base
  });
  if (typeof module === 'object' && module.exports) module.exports = api;
  else if (root) root.VaultTradeContext = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
