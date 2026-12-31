/* ============================================================
   REAL TRADES: shared data (Trade Calculator, Player Rankings)
   Loads completed dynasty trades for a league's QB format from two sources that
   never overlap: KTC's trade database (data/ktc-trades-<sf|oneQB>.json, its last few
   days, priced at today's KTC values for the league's format) and, for the
   ~40 days before that (45 in all), completed trades from Sleeper dynasty leagues
   (data/market-history/recent-<sf|oneQB>.json, each priced at KTC values
   from its own day in its own league's format). Only trades where every
   piece has a price. Players are matched across the two by name
   (Vault.normalizeName), the way the site matches KTC to Sleeper; each trade
   keeps its league's settings so pages can match leagues like theirs
   (Vault.tradeFormatTiers).
   Sides are valued on trade value with KTC values (Vault.tradeSideValues with
   market: false: pieces combined the way real trades combine them, no market
   prices, since those are what's measured here), so a market price shows how a
   player is priced beyond the normal premium for consolidating. The grade then
   uses these prices (data/grade-values.json, Vault.gradeValue).
   ============================================================ */
const MARKET_MIN_COMPS = 5;     // fewer completed trades than this and we say nothing
const MARKET_MIN_NARROW = 10;   // a closer league match needs at least this many, or the broader one is steadier
const MARKET_ESTIMATOR_VERSION = 'vault50-runtime-market-read-v1';
const Market = { data: null, loading: null };

/* Shared public-JSON response cache contract. vault-data-cache.js is the canonical
   UMD module; when it is not loaded ahead of this script, this compact compatible
   cache keeps the same semantics: one in-flight request per URL, bounded text LRU,
   short TTL, no caching for errors/non-OK, and a fresh Response per caller so
   bodies stay independent. */
const PublicJsonCache = (() => {
  const existing = globalThis.VaultDataCache;
  if (existing && typeof existing.response === 'function' && typeof existing.json === 'function') return existing;
  const entries = new Map(), inflight = new Map();
  const stats = { hits: 0, misses: 0, joins: 0, stores: 0, evictions: 0, bypasses: 0 };
  const TTL = 60000, MAX_ENTRIES = 8, MAX_BYTES = 8 * 1024 * 1024, MAX_ENTRY = 6 * 1024 * 1024;
  let bytes = 0;
  const drop = url => { const e = entries.get(url); if (e) { bytes -= e.text.length; entries.delete(url); } };
  const store = (url, rec) => {
    if (rec.text.length > MAX_ENTRY) { stats.bypasses++; return; }
    drop(url); entries.set(url, rec); bytes += rec.text.length;
    while (entries.size > MAX_ENTRIES || bytes > MAX_BYTES) { const first = entries.keys().next().value; if (first === undefined) break; drop(first); stats.evictions++; }
    stats.stores++;
  };
  const timeout = ms => {
    const AS = globalThis.AbortSignal;
    if (AS && typeof AS.timeout === 'function') { try { return AS.timeout(ms); } catch {} }
    const AC = globalThis.AbortController;
    if (AC) { try { const c = new AC(); setTimeout(() => c.abort(), ms); return c.signal; } catch {} }
    return undefined;
  };
  async function get(url, opts = {}) {
    const now = Date.now(), hit = entries.get(url);
    if (!opts.force && hit && hit.expiresAt > now) { entries.delete(url); entries.set(url, hit); stats.hits++; return hit; }
    if (hit) { drop(url); stats.evictions++; }
    if (!opts.force && inflight.has(url)) { stats.joins++; return inflight.get(url); }
    stats.misses++;
    const task = (async () => {
      const res = await globalThis.fetch(url, { cache: 'no-cache', signal: timeout(opts.timeoutMs || 20000) });
      if (!res) throw new Error('Public data unavailable: ' + url);
      const text = typeof res.text === 'function' ? await res.text() : '', headers = [];
      if (res.headers && typeof res.headers.forEach === 'function') res.headers.forEach((v, k) => headers.push([k, v]));
      else if (res.headers && typeof res.headers === 'object') for (const [k, v] of Object.entries(res.headers)) headers.push([String(k), String(v)]);
      if (!headers.some(([k]) => k.toLowerCase() === 'content-type')) headers.push(['content-type', 'application/json']);
      const status = Number.isFinite(res.status) && res.status >= 200 && res.status <= 599 ? res.status : (res.ok ? 200 : 503);
      const rec = { url, text, status, statusText: res.statusText || '', headers, expiresAt: res.ok ? Date.now() + (Number.isFinite(opts.ttlMs) ? opts.ttlMs : TTL) : 0, fetchedAt: Date.now() };
      if (res.ok) store(url, rec);
      return rec;
    })().finally(() => { if (inflight.get(url) === task) inflight.delete(url); });
    inflight.set(url, task); return task;
  }
  async function response(url, opts = {}) {
    const rec = await get(url, opts);
    if (typeof globalThis.Response === 'function') {
      const H = globalThis.Headers, h = typeof H === 'function' ? new H() : null;
      if (h) { for (const [k, v] of rec.headers) h.set(k, v); return new globalThis.Response(rec.text, { status: rec.status, statusText: rec.statusText, headers: h }); }
    }
    const plain = Object.fromEntries(rec.headers.map(([k, v]) => [k.toLowerCase(), v]));
    return { ok: rec.status >= 200 && rec.status < 300, status: rec.status, statusText: rec.statusText, url: rec.url, headers: { get: k => plain[String(k).toLowerCase()] ?? null }, text: async () => rec.text, json: async () => JSON.parse(rec.text) };
  }
  async function json(url, opts = {}) {
    const rec = await get(url, opts);
    if (!(rec.status >= 200 && rec.status < 300)) { const e = new Error('Public data unavailable (HTTP ' + rec.status + '): ' + url); e.unavailable = true; e.status = rec.status; throw e; }
    return JSON.parse(rec.text);
  }
  const invalidate = url => { drop(url); inflight.delete(url); };
  const clear = () => { entries.clear(); inflight.clear(); bytes = 0; };
  const has = url => { const e = entries.get(url); return !!(e && e.expiresAt > Date.now()); };
  const view = () => ({ ...stats, entries: entries.size, inflight: inflight.size, bytes });
  return { get, response, json, invalidate, clear, has, stats: view, source: 'market-data-fallback' };
})();
if (!globalThis.VaultDataCache || typeof globalThis.VaultDataCache.response !== 'function') {
  try { globalThis.VaultDataCache = PublicJsonCache; } catch {}
}
let publicJsonEpoch, publicResponseCalls = 0;
function syncPublicJsonEpoch() {
  const epoch = (typeof Vault !== 'undefined' && Vault && Vault._tradeEpoch) || 0;
  if (publicJsonEpoch !== epoch) { publicJsonEpoch = epoch; if (typeof PublicJsonCache.clear === 'function') PublicJsonCache.clear(); }
}

// One shared cache contract for public JSON fetches. Keep the original Vault
// functions untouched except at this boundary; failures stay explicit.
if (typeof Vault !== 'undefined' && Vault && typeof Vault.publicDataResponse === 'function' && !Vault.__publicJsonCacheInstalled) {
  Object.defineProperty(Vault, '__publicJsonCacheInstalled', { value: true, configurable: true });
  Vault.publicDataResponse = function (url) { syncPublicJsonEpoch(); publicResponseCalls++; return PublicJsonCache.response(url); };
}
let ktcTradesCache = new Map();
if (typeof Vault !== 'undefined' && Vault && typeof Vault.fetchKtcTrades === 'function' && !Vault.__ktcTradesCacheInstalled) {
  Object.defineProperty(Vault, '__ktcTradesCacheInstalled', { value: true, configurable: true });
  const nativeFetchKtcTrades = Vault.fetchKtcTrades;
  Vault.fetchKtcTrades = function (qbs) {
    syncPublicJsonEpoch();
    const key = (qbs === 2 ? 2 : 1) + '|' + ((Vault._tradeEpoch || 0));
    if (ktcTradesCache.has(key)) return ktcTradesCache.get(key);
    const url = 'data/ktc-trades-' + (qbs === 2 ? 'sf' : 'oneQB') + '.json';
    const p = (async () => {
      const before = publicResponseCalls;
      const result = await nativeFetchKtcTrades.call(Vault, qbs);
      // A caller/test override that does not use the shared public response
      // path keeps its own contract; only the core silent-empty path is raised.
      if (publicResponseCalls === before) return result;
      if (!result || !Array.isArray(result.trades)) { const e = new Error('KTC trades unavailable: invalid response'); e.unavailable = true; throw e; }
      const stored = typeof PublicJsonCache.has === 'function' ? PublicJsonCache.has(url) : true;
      if (!stored || (result.trades.length === 0 && result.updated === undefined && result.count === undefined)) {
        const e = new Error('KTC trades unavailable: source missing or malformed'); e.unavailable = true; throw e;
      }
      return result;
    })();
    ktcTradesCache.set(key, p);
    p.catch(() => { if (ktcTradesCache.get(key) === p) ktcTradesCache.delete(key); });
    return p;
  };
}

function marketSheet(league){
  return (Vault.tradeFormatSig(league).qbs===2?'sf':'oneQB')+Vault.ktcTepSuffix(league?.scoring_settings?.bonus_rec_te);
}
function marketLoadKey(league){
  return [league?.league_id,marketSheet(league),Vault._tradeEpoch||0].join('/');
}
function marketLoad(league) {
  const key=marketLoadKey(league);
  if(Market.loading&&Market.key===key)return Market.loading;
  Market.key=key;Market.data=null;
  const current=()=>Market.loading===pending&&key===marketLoadKey(league);
  const qbs = Vault.tradeFormatSig(league).qbs; // same QB read as the trade matching (2QB leagues count as Superflex)
  const recentFile = `data/market-history/recent-${qbs === 2 ? 'sf' : 'oneQB'}.json`;
  // The grade's prices for this league's format too, on pages that don't load a
  // league's values (Player Rankings, Compare, Player Market), so a player's
  // price against KTC reads the same everywhere (marketPlayer).
  const grade = Vault._gradeMarket&&Vault._gradeFormat===marketSheet(league) ? Promise.resolve(null) : Vault.fetchGradeValues();
  syncPublicJsonEpoch();
  const pending = Market.loading = Promise.all([Vault.fetchKtcTrades(qbs), Vault.fetchKtcValues(), PublicJsonCache.json(recentFile).catch(() => null), grade, PublicJsonCache.json('data/market-history/peer-baseline.json').catch(() => null)]).then(([db, ktc, recent, gradeData, peers]) => {
    if(!current())return null;
    if (gradeData || Vault._gradeFormat!==marketSheet(league)) Vault.setGradeMarket(gradeData, qbs === 2, league?.scoring_settings?.bonus_rec_te);
    // Each KTC trade is priced in its own league's format: its QB setting and TE
    // premium (KTC's tep code 0-3 -> no premium, TE+, TE++), like the Sleeper
    // trades, so a tight end isn't priced at TE-premium values in a league without it.
    const base = qbs === 2 ? 'sf' : 'oneQB';
    const fieldFor = tep => base + (tep >= 2 ? '_tepp' : tep === 1 ? '_tep' : '');
    const byId = new Map();
    (ktc.players || []).forEach(p => { if (p.ktcId != null) byId.set(String(p.ktcId), { type: 'player', name: p.name, pos: p.pos, row: p }); });
    (ktc.picks || []).forEach(p => { if (p.ktcId != null) byId.set(String(p.ktcId), { type: 'pick', name: Vault.pickName({ season: p.season, round: p.round, tier: p.slot }), tier: p.slot, season: +p.season, round: +p.round, row: p }); });
    const priced = (id, field) => {
      const a = byId.get(id), value = a && (a.row[field] ?? a.row[base]);
      if (!(value > 0)) return null;
      const { row, ...rest } = a;
      return { ...rest, id, value };
    };
    // Each trade keyed by its pieces: players by name ('n:' + normalized), picks by id.
    const byPlayer = new Map();
    let first = '9999', last = '';
    const add = (date, s1, s2, fmt, src) => {
      const key = marketKeyOf;
      const trade = { date, k1: s1.map(key), k2: s2.map(key), s1, s2, fmt, src };
      if (date < first) first = date; if (date > last) last = date;
      [...trade.k1, ...trade.k2].forEach(k => { if (k) (byPlayer.get(k) || byPlayer.set(k, []).get(k)).push(trade); });
    };
    let ktcFrom = '9999';
    (db.trades || []).forEach(t => {
      if (t.qbs !== qbs || !t.t1.length || !t.t2.length) return;
      const field = fieldFor(t.tep);
      const s1 = t.t1.map(id => priced(id, field)), s2 = t.t2.map(id => priced(id, field));
      if (s1.some(x => !x) || s2.some(x => !x)) return; // a piece KTC no longer prices
      const date = String(t.date).slice(0, 10);
      if (date < ktcFrom) ktcFrom = date;
      add(date, s1, s2, { teams: t.teams, qbs: t.qbs, ppr: t.ppr, tep: t.tep }, 'ktc');
    });
    // Sleeper's trades from before KTC's feed starts, so none is counted twice.
    let sleeperCount = 0;
    (recent?.trades || []).forEach(([date, a, b, f]) => {
      if (date >= ktcFrom) return;
      const side = s => s.map(([id, value]) => {
        if (id[0] === 'p') { const [season, round] = id.slice(1).split('-'); return { type: 'pick', id, name: Vault.pickName({ season, round }), season: +season, round: +round, value }; }
        const [name, pos] = recent.names[id] || [];
        return { type: 'player', id, name: name || 'Unknown player', pos, value };
      });
      add(date, side(a), side(b), f ? { teams: f[2], qbs, ppr: Vault.ktcPprCode(f[0]), tep: Vault.ktcTepCode(f[1]) } : { qbs }, 'sleeper');
      sleeperCount++;
    });
    const days = last >= first ? Math.round((new Date(last) - new Date(first)) / 864e5) + 1 : 0;
    // Today's KTC row for each key (picks: the mid pick), for marketComps' drift check.
    const nowRow = new Map();
    (ktc.players || []).forEach(p => nowRow.set('n:' + Vault.normalizeName(p.name), p));
    (ktc.picks || []).forEach(p => { const k = `k:${p.season}-${p.round}`; if (!nowRow.has(k) || p.slot === 'mid') nowRow.set(k, p); });
    const nowValue = (key, tep) => { const r = nowRow.get(key), v = r && (r[fieldFor(tep)] ?? r[base]); return v > 0 ? v : null; };
    Market.data = { byPlayer, isSF: qbs === 2, days, sleeperCount, nowValue, peers: peers?.[qbs === 2 ? 'sf' : 'oneQB'], ktcUpdated: db.updated || null, feedWindow: last >= first ? { from: first, to: last } : null, ktcRows: (db.trades || []).length };
    return Market.data;
  }).catch(e => { if(!current())return null; console.warn('The market unavailable', e); Market.data = { failed: true, unavailable: true, error: String(e && e.message || e) }; ktcTradesCache = new Map(); return Market.data; });
  return Market.loading;
}

// Additive KTC price of a completed trade's two sides, computed once per
// side pair: every trade appears under each of its pieces (178,000 entries for
// about 60,000 trades), and the "similar players" baseline reads them all, which
// took 15 seconds on the first Trade Coach search before (2026-10-09).
const marketSideCache = new WeakMap();
function marketSides(pSide, oSide) {
  let m = marketSideCache.get(pSide);
  if (!m) marketSideCache.set(pSide, (m = new WeakMap()));
  let v = m.get(oSide);
  if (!v) m.set(oSide, (v = Vault.marketSideValues(pSide, oSide, { market: false })));
  return v;
}
// % the side getting `pSide` paid over KTC: what they sent minus what they got,
// using additive KTC prices, as a % of the two sides' average.
function marketPaid(pSide, oSide) {
  const { valueA: vp, valueB: vo } = marketSides(pSide, oSide);
  const avg = (vp + vo) / 2 || 1;
  return (vo - vp) / avg * 100;
}
const marketShape = n => Math.min(n, 3);
// Days from the oldest to the newest of these trades' dates, both counted.
const spanDays = dates => { const s = [...dates].sort(); return s.length ? Math.round((new Date(s[s.length - 1]) - new Date(s[0])) / 864e5) + 1 : 0; };
const marketQuantile = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))))];

// Every real trade with this player, from his side: what his side got (ps) and
// sent (os), what the getter paid over KTC, its shape, and whether he was the
// main piece (the best piece on his side).
// Each asset's key in the index: players by name ('n:' + normalized), picks by
// year and round ('k:2027-1'; early/mid/late isn't known for Sleeper trades and
// KTC's feed stores every pick as mid). A key passed in is used as is.
function marketKeyOf(a) {
  if (typeof a === 'string') return /^[nk]:/.test(a) ? a : 'n:' + Vault.normalizeName(a);
  const round = a.round ?? a.ktcRound; // league round (graded trades' picks carry it too)
  return a.type === 'pick' ? (a.season && round ? `k:${a.season}-${round}` : '') : 'n:' + Vault.normalizeName(a.name);
}
// A trade from when his KTC value was more than this far from today's (either way)
// isn't used: what he went for then, as a % of KTC, says little about his price now.
// Case Keenum went from 17 to 827 on KTC after he started; managers had paid ~2,000
// for him (9,806% over a value of 17), and the median premium on today's 827 priced
// him at 9,157, first in the market and in the calculator (2026-10-21).
const MARKET_MAX_DRIFT = 1.5;
function marketComps(name) {
  const d = Market.data;
  if (!d || d.failed) return [];
  const id = marketKeyOf(name);
  return (d.byPlayer.get(id) || []).map(t => {
    const inOne = t.k1.includes(id);
    const ps = inOne ? t.s1 : t.s2, os = inOne ? t.s2 : t.s1;
    const him = ps[(inOne ? t.k1 : t.k2).indexOf(id)];
    const now = d.nowValue ? d.nowValue(id, t.fmt?.tep ?? 0) : null;
    if (now && (him.value > now * MARKET_MAX_DRIFT || now > him.value * MARKET_MAX_DRIFT)) return null;
    return { t, ps, os, him, paid: marketPaid(ps, os), shape: `${marketShape(ps.length)}-${marketShape(os.length)}`,
      dir: Math.sign(os.length - ps.length), main: ps.every(a => a.value <= him.value), raw: os.reduce((s, a) => s + a.value, 0) };
  }).filter(Boolean);
}

/* A player's market value: in completed trades where he was the main piece, what
   the team getting him actually paid, scaled to him (what his side cost /
   what it was worth, both consolidation-adjusted, minus 1), as a median with
   the middle half as the usual range. Leagues most like this one first
   (Vault.tradeFormatTiers), needing MARKET_MIN_NARROW trades to narrow.

   even: only trades with the same number of pieces each way. Getting a star
   usually means sending more pieces, and the market pays to consolidate, so
   across all trades nearly every star reads "above KTC"; even trades compare
   like with like. The card uses even trades when there are enough, else all;
   Market highs & lows uses even trades only. */
// What players at a given KTC value and position usually go for, as a % over
// or under KTC: the median premium of every main-piece trade (even ones only,
// or all) for players at that position within ±15% of that value, on a
// 100-point grid; where a position has too few trades nearby, all positions.
// Prices aren't symmetric across the board: in like-for-like trades a star's
// partner can only be worth less (almost nobody is above him) and a cheap
// player's tends to be worth more, and whole positions can trade off KTC
// (tight ends go for well under KTC's TE-premium prices), so comparing with
// peers is what singles out a player. Also each position's overall median
// (byPos), for a one-line summary. Cached per kind.
const peerCache = new Map();
function marketPeerBaseline(even) {
  const d = Market.data;
  if (!d || d.failed) return null;
  if (!peerCache.has(even)) peerCache.set(even, marketPeerFrom(d.peers?.[even ? 'even' : 'all'] || marketPeerGrids(even)));
  return peerCache.get(even);
}
// Reads every trade under every player, about 3 seconds in a browser, so pages use
// the day's copy (scripts/build-peer-baseline.js) and this is only the fallback.
function marketPeerGrids(even) {
  const d = Market.data;
  const events = [];
  d.byPlayer.forEach((trades, key) => marketComps(key).forEach(c => {
    if (!c.main || (even && c.dir !== 0)) return;
    const { valueA: vp, valueB: vo } = marketSides(c.ps, c.os);
    if (vp) events.push([c.him.value, (vo / vp - 1) * 100, c.him.pos || 'Pick']);
  }));
  const med = list => { const l = [...list].sort((a, b) => a - b); return l[Math.floor((l.length - 1) / 2)]; };
  const gridFor = list => {
    const grid = [];
    for (let v = 0; v <= 10000; v += 100) {
      const near = list.filter(([x]) => x >= v * 0.85 && x <= v * 1.15).map(([, p]) => p);
      grid.push(near.length >= 20 ? med(near) : null);
    }
    return grid;
  };
  const grids = { ALL: gridFor(events) };
  ['QB', 'RB', 'WR', 'TE', 'Pick'].forEach(p => { grids[p] = gridFor(events.filter(e => e[2] === p)); });
  const byPos = {};
  ['QB', 'RB', 'WR', 'TE', 'Pick'].forEach(p => { const l = events.filter(e => e[2] === p).map(e => e[1]); if (l.length >= 30) byPos[p] = med(l); });
  return { grids, byPos };
}
function marketPeerFrom({ grids, byPos }) {
  const knownAll = grids.ALL.map((g, i) => (g == null ? null : i)).filter(i => i != null);
  const at = (v, pos) => {
    const i = Math.round(Math.max(0, Math.min(10000, v)) / 100);
    if (grids[pos] && grids[pos][i] != null) return grids[pos][i];
    if (grids.ALL[i] != null) return grids.ALL[i];
    if (!knownAll.length) return 0;
    return grids.ALL[knownAll.reduce((b, j) => (Math.abs(j - i) < Math.abs(b - i) ? j : b), knownAll[0])];
  };
  return { at, byPos };
}

// The completed trades a market value is read from: the ones he headlined, in
// the closest league match with enough of them ({ like, pool }), else { like: null, pool: [] , n }.
function marketPool(league, name, { even = false, min = MARKET_MIN_COMPS } = {}) {
  const main = marketComps(name).filter(c => c.main && (!even || c.dir === 0));
  const tiers = Vault.tradeFormatTiers(Vault.tradeFormatSig(league));
  for (const [i, tier] of tiers.entries()) {
    const pool = main.filter(c => tier.match(c.t.fmt));
    if (pool.length >= (i === tiers.length - 1 ? min : Math.max(min, MARKET_MIN_NARROW))) return { like: tier.label, pool, level: i, thresholdUsed: i === tiers.length - 1 ? min : Math.max(min, MARKET_MIN_NARROW) };
  }
  return { like: null, pool: [], n: main.length, level: null, thresholdUsed: null };
}
// Each comp's premium: what the getter sent / what his side was worth, both consolidation-adjusted, minus 1, in %.
function marketPremium(c) {
  const { valueA: vp, valueB: vo } = marketSides(c.ps, c.os);
  return vp ? (vo / vp - 1) * 100 : 0;
}

function marketValue(league, name, { even = false, min = MARKET_MIN_COMPS } = {}) {
  const { like, pool, n, level, thresholdUsed } = marketPool(league, name, { even, min });
  const estimator = { name: 'upper-middle median (nearest-rank q=0.5)', version: MARKET_ESTIMATOR_VERSION, thresholds: { minimum: min, narrow: MARKET_MIN_NARROW }, cap: MARKET_ADJ_CAP === Infinity ? 'none' : MARKET_ADJ_CAP };
  if (!like) return { n, like: null, even, sampleSize: n, estimator, unavailableReason: n ? 'main-piece comparable pool below the minimum threshold' : 'no completed trades with this asset as the main piece' };
  const prem = pool.map(marketPremium).sort((x, y) => x - y);
  // vsPeers: each trade's premium minus what players at his position and value usually got, as a median.
  const peer = marketPeerBaseline(even);
  const vsPeers = peer ? marketQuantile(pool.map(c => marketPremium(c) - peer.at(c.him.value, c.him.pos)).sort((x, y) => x - y), 0.5) : null;
  const premium = marketQuantile(prem, 0.5), low = marketQuantile(prem, 0.25), high = marketQuantile(prem, 0.75), p10 = marketQuantile(prem, 0.1), p90 = marketQuantile(prem, 0.9);
  const dates = pool.map(c => c.t.date).filter(Boolean).sort();
  const ktcCount = pool.filter(c => c.t && c.t.src === 'ktc').length, sleeperCount = pool.length - ktcCount;
  const dateStart = dates[0] || null, dateEnd = dates[dates.length - 1] || null;
  return { n: pool.length, like, even, days: spanDays(pool.map(c => c.t.date)),
    premium, low, high, p10, p90, vsPeers,
    // Additive provenance only. The estimator's values above are unchanged.
    sampleSize: pool.length,
    estimator,
    formatFallback: level > 0,
    formatTierIndex: level,
    formatTier: like,
    thresholdUsed,
    dateStart, dateEnd,
    asOf: Market.data && Market.data.ktcUpdated ? Market.data.ktcUpdated : null,
    feedWindow: Market.data && Market.data.feedWindow ? Market.data.feedWindow : null,
    sourceMix: { ktc: ktcCount, sleeper: sleeperCount, mixed: ktcCount > 0 && sleeperCount > 0 },
    populationDescription: `${pool.length} completed trades where this asset was the main piece (${like}); ${ktcCount} KTC feed / ${sleeperCount} Sleeper, ${dateStart || 'date unknown'}..${dateEnd || 'date unknown'}`,
    uncertainty: { method: 'empirical quantile spread of comparable-trade premiums (not a confidence interval)', n: pool.length, low, high, p10, p90, iqr: high - low, min: prem[0], max: prem[prem.length - 1] } };
}

/* ---------- A player's market value (everywhere on the site) ----------
   What managers paid for him against KTC: the median, over every completed
   trade he headlined (any shape), of what the team getting him sent over
   what his side was worth, both on trade value with KTC values (marketPaid,
   the grade's math). Market value = KTC value x (1 + that %). Pages show the
   grade's own price (data/grade-values.json, marketPlayer) wherever loaded.

   Every shape, not just like-for-like (2026-10-01): across all trades each
   KTC value level comes out about even with KTC (2k +2%, 5k 0%, 7k +2%, 9k+
   0%), so the median carries no built-in bias. Like-for-like trades alone
   read every star low (a star's partner can only be worth less: 9k+ -17%)
   and consolidation trades alone read cheap players high (2k +69%); getting
   a star for more pieces costs only ~6% beyond KTC's own consolidation bonus.

   Picks count by year and round ('k:2027-1', every tier together). Anything
   with fewer than MARKET_MIN_COMPS such trades gets no read (0). No cap
   (2026-10-10, user: "just give the number even if outrageous"): the real
   median, shown and used as is. It was clamped to ±25%; uncapped grades
   called 77.1% of 275,273 held-out trades Fair against 77.2% capped
   (VaultValues market-blend-test.js CAP=). Cached per name, since Trade Coach judges thousands of trades. Used
   by the player card, the Player Market page, "At market prices" and Trade
   Coach. The grade uses the same read, built daily per format
   (scripts/build-grade-values.js -> Vault.gradeValue). */
const MARKET_ADJ_CAP = Infinity; // no cap: every clamp and "25%+" below is a no-op
const estimatorForRead = read => read && read.estimator ? read.estimator : { name: 'upper-middle median (nearest-rank q=0.5)', version: MARKET_ESTIMATOR_VERSION, thresholds: { minimum: MARKET_MIN_COMPS, narrow: MARKET_MIN_NARROW }, cap: 'none' };
const marketAdjCache = new Map();
// { adj, read } for a player (read = the marketValue read it came from), or { adj: 0, read: null }.
function marketPlayer(league, name, pos) {
  const none = { adj: 0, read: null };
  if (!name || !Market.data || Market.data.failed) return none;
  const key = marketKeyOf(name);
  if (marketAdjCache.has(key)) return marketAdjCache.get(key);
  const read = marketValue(league, name);
  // The headline price is the one the grade uses (data/grade-values.json for the
  // league's format, Vault._gradeMarket) wherever it's loaded, so a player's "8%
  // under KTC" reads the same on every page; the read keeps its range and trades.
  // "Vs similar players" moves with it (his price against what players like him
  // go for), so it never contradicts the price beside it.
  // A piece the table leaves out with enough trades is one within 0.5% of even, so it reads even
  // (2026-11-05: Love showed 4% under here while the grade had him at KTC, like 37 others).
  const g = Vault._gradeMarket ? Vault._gradeMarket.get(key) ?? (read.like ? 0 : null) : null;
  const clamp = x => Math.max(-MARKET_ADJ_CAP, Math.min(MARKET_ADJ_CAP, x));
  const publishedRule = 'Publisher data/grade-values.json: same-TEP main pool when count>=10 else all main comps; lower-middle median; current KTC >= 1.2*pool lower-median KTC suppresses the read to KTC; |premium|<0.5 suppressed; rounded to 0.1pp.';
  const runtimeVsPublished = {
    runtimeEstimator: estimatorForRead(read), runtimePremium: read.like ? read.premium : null,
    publishedAvailable: !!Vault._gradeMarket, publishedPremium: g,
    differencePp: read.like && g != null ? g - read.premium : null,
    publishedRule,
    explanation: 'Runtime and published files use different pool selection, median convention, risen/suppression filters and rounding; the published grade is the applied headline where loaded, while the runtime read is diagnostic.'
  };
  const atGrade = g == null ? read : { ...read, runtimePremium: read.premium, publishedPremium: g, publishedGradeAvailable: !!Vault._gradeMarket, publishedVsRuntimePp: read.like ? g - read.premium : null, publishedRule, runtimeVsPublished, premium: g, vsPeers: read.vsPeers != null ? read.vsPeers + g - read.premium : null };
  if (atGrade === read) { atGrade.runtimePremium = read.premium; atGrade.publishedPremium = g; atGrade.publishedGradeAvailable = !!Vault._gradeMarket; atGrade.publishedVsRuntimePp = null; atGrade.publishedRule = publishedRule; atGrade.runtimeVsPublished = runtimeVsPublished; }
  const out = read.like ? { adj: clamp(g ?? read.premium), read: atGrade } : g != null ? { adj: clamp(g), read: null } : none;
  marketAdjCache.set(key, out);
  return out;
}
function marketAdj(league, a) {
  if (!a) return 0;
  if (a.type === 'pick') { const k = marketKeyOf(a); return k ? marketPlayer(league, k, 'Pick').adj : 0; }
  return marketPlayer(league, a.name, a.pos).adj;
}
// A market read said as a price against KTC, for display: "13% over", "8% under",
// "even", or "25%+ over" when the read is past MARKET_ADJ_CAP. The trade math
// keeps the cap (one noisy read can't swing a trade); pages show that the real
// read is further out, and sort by it (mp.read.premium).
function marketAdjText(mp) {
  if (!mp || !mp.read) return '';
  const raw = mp.read.premium, capped = Math.abs(raw) > MARKET_ADJ_CAP;
  if (!capped && Math.abs(raw) < 0.5) return 'even';
  return `${capped ? MARKET_ADJ_CAP : Math.abs(Math.round(raw))}%${capped ? '+' : ''} ${raw > 0 ? 'over' : 'under'}`;
}
/* Over or under against similar players: how his market price compares with
   players at his position and KTC value (marketValue's vsPeers: the median of
   each of his trades' premium minus what players like him usually got). This
   is the over/under shown next to a market price, and what Sell high, Buy low,
   Your market and the Market column rank by. Below about 2,000 KTC nearly
   every player goes for more than KTC (KTC's low end is squeezed: the
   cheapest piece you can send back is usually worth more), so "over KTC"
   said little about the player himself. The price stays the real one (KTC x
   (1 + premium)), and the trade math ("At market prices", Trade Coach's
   edges, Managers) keeps using it. */
const MARKET_PEER_TIP = 'Against players at the same position and KTC value (within about 15%), in completed trades they headlined. The price is what he actually goes for.';
function marketPeerPct(mp) { const v = mp && mp.read ? mp.read.vsPeers : null; return Number.isFinite(v) ? v : null; }
// "12% over", "8% under", "even", or "25%+ over" past MARKET_ADJ_CAP; '' without a read.
function marketPeerText(mp) {
  const v = marketPeerPct(mp);
  if (v == null) return '';
  const capped = Math.abs(v) > MARKET_ADJ_CAP;
  if (!capped && Math.abs(v) < 0.5) return 'even';
  return `${capped ? MARKET_ADJ_CAP : Math.abs(Math.round(v))}%${capped ? '+' : ''} ${v > 0 ? 'over' : 'under'}`;
}
// The same as a phrase: "12% over similar players", "in line with similar players".
function marketPeerPhrase(mp) { const t = marketPeerText(mp); return !t ? '' : t === 'even' ? 'in line with similar players' : `${t} similar players`; }
// For a trade piece, capped like marketAdj; 0 without a read.
function marketPeerAdj(league, a) {
  if (!a) return 0;
  const mp = a.type === 'pick' ? (marketKeyOf(a) ? marketPlayer(league, marketKeyOf(a), 'Pick') : null) : marketPlayer(league, a.name, a.pos);
  const v = marketPeerPct(mp);
  return v == null ? 0 : Math.max(-MARKET_ADJ_CAP, Math.min(MARKET_ADJ_CAP, v));
}

// A trade at market prices vs KTC, from the side that gives `give` and gets `get`:
// ktc / market = % in that side's favor (consolidation-adjusted, as the grade
// measures), delta = market - ktc, and the pieces that moved it most.
// How much of a player's recent market premium to count when pricing a trade
// ahead (At market prices, Trade Coach's market edge): on ~500,000 crawled
// trades replayed day by day (2026-10-08), about 60% of a read carried over to
// the next two weeks' trades, and 60% of the read predicted them best. What he
// has gone for (the market reads pages show) stays the full read.
const MARKET_CARRYOVER = 0.6;
function marketEdge(league, give, get) {
  // The primary additive KTC price remains the baseline; each side is
  // then scaled by its own pieces' market prices. Applying the retired curve on
  // market prices could hide an extra player's independent value and swing the
  // old bonus from one side to the other, which no longer belongs in live pricing.
  const { valueA, valueB } = Vault.marketSideValues(give, get, { market: false });
  const sum = list => list.reduce((t, a) => t + a.value, 0);
  const mkt = list => list.reduce((t, a) => t + a.value * (1 + MARKET_CARRYOVER * marketAdj(league, a) / 100), 0);
  const vG = valueA * (sum(give) ? mkt(give) / sum(give) : 1), vR = valueB * (sum(get) ? mkt(get) / sum(get) : 1);
  const pct = (g, r) => (r - g) / (((g + r) / 2) || 1) * 100;
  const ktc = pct(valueA, valueB), market = pct(vG, vR);
  const movers = [...give.map(a => ({ a, gets: false })), ...get.map(a => ({ a, gets: true }))]
    .map(x => ({ ...x, adj: marketAdj(league, x.a), weight: Math.abs(marketAdj(league, x.a) * x.a.value) }))
    .filter(x => Math.abs(x.adj) >= 3).sort((x, y) => y.weight - x.weight);
  return { ktc, market, delta: market - ktc, movers };
}
/* The completed trades a piece's price is read from: every trade he headlined
   (the main piece on his side), in leagues most like this one first
   (Vault.tradeFormatTiers). Not just trades shaped like this one: on trade value
   every shape comes out about even at every KTC level, but a single shape is a
   biased slice for stars (they almost never move 1-for-1, and the few that do
   are mostly discounts: Puka Nacua's 14 recent Superflex 1-for-1s ran 30% under
   to 6% over KTC, which made Chris Olave for Puka read "acceptable" at 16% off).
   { pool, level: 2 (main piece), like, shape, dir } or null. Shared by the
   Market box (market.js) and the acceptable read, so both quote one range. */
function marketPiecePool(league, a, pSide, oSide) {
  const key = a.type === 'pick' ? marketKeyOf(a) : a.name;
  if (!key || !Market.data || Market.data.failed) return null;
  const comps = marketComps(key);
  if (comps.length < MARKET_MIN_COMPS) return null;
  const shape = `${marketShape(pSide.length)}-${marketShape(oSide.length)}`, dir = Math.sign(oSide.length - pSide.length);
  const tiers = Vault.tradeFormatTiers(Vault.tradeFormatSig(league));
  for (const [i, tier] of tiers.entries()) {
    const hit = comps.filter(c => c.main && tier.match(c.t.fmt));
    if (hit.length >= (i === tiers.length - 1 ? MARKET_MIN_COMPS : MARKET_MIN_NARROW)) return { pool: hit, level: 2, like: tier.label, shape, dir };
  }
  return null;
}

/* ---------- Acceptable: what managers pay, low to high ----------
   Fair is about value; acceptable is about what the market tolerates. Every
   player has a range managers have paid for him in trades like this one
   (marketPiecePool, the same trades the Market box quotes: the middle half,
   25th-75th percentile, and the outer range, 10th-90th, of what the team
   getting him paid over KTC, measured like the grade). A trade is acceptable when some price inside
   the usual range of every piece makes it even; a stretch when only the outer
   range does; rarely accepted when not even that. Pieces without enough trades
   of their own get the typical player's range (MARKET_RANGE_FALLBACK).
   Tested 2026-10-06 on 9,000 Superflex Sleeper trades the ranges never saw
   (ranges from the 21,000 before 9/20): 81% fit the usual ranges, 97% the
   outer ones (1QB: 80% / 97%). Never changes the grade. */
const MARKET_RANGE_FALLBACK = { usual: [-10, 10], outer: [-20, 20] };
const MARKET_RANGE_CAP = 50; // one cheap throw-in's odd trades can't stretch a range past this
// A piece's range in this trade: shown (what the team getting him paid over KTC,
// as % of the two sides' average, the Market box's measure) and, for the math,
// as a multiplier on his value (paid p -> his price is (1 + p/2) / (1 - p/2) x KTC).
function marketPriceRange(league, a, pSide, oSide) {
  // A piece's range doesn't depend on the trade (every trade he headlined), so
  // it's remembered per market load; Trade Coach checks thousands of trades.
  const memo = Market.data && !Market.data.failed ? (Market.data.rangeMemo ||= new Map()) : null;
  const mk = (a.type === 'pick' ? marketKeyOf(a) : 'n:' + a.name) + '|' + (league?.league_id || '');
  if (memo && memo.has(mk)) return memo.get(mk);
  const out = marketPriceRangeCalc(league, a, pSide, oSide);
  if (memo) memo.set(mk, out);
  return out;
}
function marketPriceRangeCalc(league, a, pSide, oSide) {
  const hit = marketPiecePool(league, a, pSide, oSide);
  if (!hit || hit.pool.length < MARKET_MIN_NARROW) return { own: false, ...MARKET_RANGE_FALLBACK, show: MARKET_RANGE_FALLBACK };
  const s = hit.pool.map(c => c.paid).sort((x, y) => x - y), q = p => Math.max(-MARKET_RANGE_CAP, Math.min(MARKET_RANGE_CAP, marketQuantile(s, p)));
  const prem = p => ((1 + p / 200) / (1 - p / 200) - 1) * 100;
  const show = { usual: [q(0.25), q(0.75)], outer: [q(0.1), q(0.9)] };
  return { own: true, usual: show.usual.map(prem), outer: show.outer.map(prem), show, n: s.length };
}
// The acceptable read for the team sending `send` and getting `get`:
// { level, edges: { usual: [lo, hi], outer: [lo, hi] } in signed % off (+ = the
// sender sends more, like the fairness bar), payer ('send' | 'get' | null), key }.
// Falls back to Vault.acceptability (how lopsided accepted trades of the kind get)
// while the market hasn't loaded.
function marketAcceptable(league, send, get) {
  if (!send.length || !get.length) return null;
  const { valueA: S, valueB: G } = Vault.marketSideValues(send, get, { market: false });
  const f = r => 200 * (r - 1) / (r + 1), s = f(S / G);
  if (!Market.data || Market.data.failed) {
    const a = Vault.acceptability(send, get, Math.abs(s));
    return a && { ...a, payer: a.level === 'acceptable' ? null : s > 0 ? 'send' : 'get', basis: 'kind' };
  }
  const sum = l => l.reduce((t, a) => t + a.value, 0);
  const ranges = new Map([...send.map(a => [a, marketPriceRange(league, a, send, get)]), ...get.map(a => [a, marketPriceRange(league, a, get, send)])]);
  const mult = (list, which, k) => list.reduce((t, a) => t + a.value * (1 + ranges.get(a)[which][k] / 100), 0) / (sum(list) || 1);
  const edge = which => [f(mult(get, which, 0) / mult(send, which, 1)), f(mult(get, which, 1) / mult(send, which, 0))];
  const usual = edge('usual'), outer = edge('outer');
  const inside = e => s >= e[0] && s <= e[1];
  const level = inside(usual) ? 'acceptable' : inside(outer) ? 'stretch' : 'rare';
  // The piece that sets the price: the best piece the paying side gets.
  const payer = level === 'acceptable' ? null : s > usual[1] ? 'send' : 'get';
  const pool = (payer === 'get' ? send : get).filter(a => ranges.get(a).own);
  const key = pool.length ? pool.reduce((m, a) => (a.value > m.value ? a : m), pool[0]) : null;
  return { level, edges: { usual, outer }, payer, key: key && { name: key.name, ...ranges.get(key) }, basis: 'market' };
}
// One line: "A stretch · Skat Happens pays more than managers usually do for these
// players (Brock Bowers usually goes for 6% under to 12% over KTC, at most 22% over)."
function marketAcceptText(r, sendTeam, getTeam, short = false) {
  if (!r) return null;
  const label = { acceptable: 'Acceptable', stretch: 'A stretch', rare: 'Rarely accepted' }[r.level];
  if (r.basis !== 'market') return { label, text: Vault.acceptabilityText(r).split(': ').slice(1).join(': ') };
  const pct = v => (Math.abs(v) < 1 ? 'even' : `${Math.round(Math.abs(v))}% ${v > 0 ? 'over' : 'under'}`);
  const usual = k => `${Vault.escapeHtml(k.name)} usually goes for ${pct(k.show.usual[0])} to ${pct(k.show.usual[1])} KTC value`;
  const payer = Vault.escapeHtml(r.payer === 'send' ? sendTeam : getTeam);
  if (short) return { label, text: r.level === 'acceptable' ? 'inside what managers usually pay' : r.level === 'stretch' ? `${payer} pays more than managers usually do` : `${payer} pays more than managers have paid` };
  if (r.level === 'acceptable') return { label, text: `inside what managers usually pay for these players${r.key ? ` (${usual(r.key)})` : ''}.` };
  // The key piece is the best one the paying team gets, so its ceiling is what matters.
  const k = r.key, detail = k ? ` (${usual(k)}, rarely more than ${pct(k.show.outer[1])})` : '';
  return r.level === 'stretch'
    ? { label, text: `${payer} pays more than managers usually do for these players, though some have paid this much${detail}.` }
    : { label, text: `${payer} pays more than managers have paid for these players, even at the top of their range${detail}.` };
}
function marketAcceptHtml(r, sendTeam, getTeam, cls = 'mt-1.5', short = false) {
  const t = marketAcceptText(r, sendTeam, getTeam, short);
  if (!t) return '';
  const tone = r.level === 'acceptable' ? 'text-emerald-300' : r.level === 'stretch' ? 'text-amber-300' : 'text-orange-300';
  const tip = r.basis === 'market'
    ? 'Not the grade: whether this trade fits what managers have paid for these players in completed trades like this one over the last 45 days (the middle half of their prices for Acceptable, the 10th to 90th percentile for A stretch). A trade can be unfair and still get accepted.'
    : 'Not the grade: how often accepted trades like this one are at least this lopsided on trade value. A trade can be unfair and still get accepted.';
  return `<div class="text-[12px] text-zinc-400 ${cls}" title="${tip}"><span class="${tone} font-medium">${t.label}</span> <span class="text-zinc-500">·</span> ${t.text}</div>`;
}

// "Rashee Rice trades about 13% above his KTC value", for the piece that moved a trade most.
function marketMoverText(m) {
  return `${Vault.escapeHtml(m.a.name)} trades about ${Math.abs(Math.round(m.adj))}% ${m.adj > 0 ? 'above' : 'below'} ${m.a.type === 'pick' ? 'its' : 'his'} KTC value`;
}

/* ---------- How often a player changes hands ----------
   Completed trades he was part of (either side, any role) over the last
   LIQ_DAYS days of the market data, next to the median of the LIQ_PEERS
   players at his position closest to his KTC value. `universe` is every player the page
   prices ({ name, pos, value }), so players nobody traded count as 0. KTC's
   feed (its last few days) is denser than the Sleeper crawl before it, but
   every player gets the same mix, so the comparison holds. Moves often: 1.5x
   his peers' count or more; harder to move: two-thirds of it or less. Not
   for picks: they're tracked by year and round, every tier together. It's
   how often, not how easily: stars change hands less than players near their
   value because their owners rarely sell, not because nobody's buying. */
const LIQ_DAYS = 30, LIQ_PEERS = 10;
let liqCounts = null;
function marketTradeCounts() {
  if (liqCounts) return liqCounts;
  const d = Market.data;
  if (!d || d.failed) return null;
  let last = '';
  d.byPlayer.forEach(ts => ts.forEach(t => { if (t.date > last) last = t.date; }));
  const from = new Date(new Date(last) - (LIQ_DAYS - 1) * 864e5).toISOString().slice(0, 10);
  liqCounts = { from, to: last, counts: new Map() };
  d.byPlayer.forEach((ts, k) => liqCounts.counts.set(k, ts.filter(t => t.date >= from).length));
  return liqCounts;
}
// { n, typical, label: 'often' | 'average' | 'rarely' | null, days } for one player, or null before the market loads.
function marketLiquidity(name, pos, value, universe) {
  const c = marketTradeCounts();
  if (!c || !(value > 0) || pos === 'Pick') return null;
  const key = marketKeyOf(name), n = c.counts.get(key) || 0;
  const peers = universe.filter(p => p.pos === pos && p.value > 0 && marketKeyOf(p.name) !== key)
    .sort((x, y) => Math.abs(Math.log(x.value / value)) - Math.abs(Math.log(y.value / value))).slice(0, LIQ_PEERS)
    .map(p => c.counts.get(marketKeyOf(p.name)) || 0).sort((x, y) => x - y);
  if (peers.length < LIQ_PEERS) return { n, typical: null, label: null, days: LIQ_DAYS };
  const typical = peers[Math.floor((peers.length - 1) / 2)];
  const label = typical === 0 ? (n >= 3 ? 'often' : null) : n >= typical * 1.5 ? 'often' : n <= typical / 1.5 ? 'rarely' : 'average';
  return { n, typical, label, days: LIQ_DAYS };
}
// One plain line for a player card or lookup ('' when there's nothing to say).
function marketLiquidityText(l, pos) {
  if (!l) return '';
  const plural = `the ${LIQ_PEERS} ${pos}s closest to his value`;
  const head = { often: 'Changes hands often', average: 'Changes hands about as often as most', rarely: 'Changes hands less often' }[l.label];
  const count = `in ${l.n} completed trade${l.n === 1 ? '' : 's'} from the last ${l.days} days`;
  if (!head) return `He was ${count}.`;
  return `<span class="text-zinc-200">${head}:</span> he was ${count}; ${plural} were typically in ${l.typical}.`;
}

// How far apart completed trades were on trade value, smallest first: the gap between the two
// sides as a percent of their average, KTC prices only, so anyone can check it.
function marketGaps() {
  const d = Market.data;
  if (!d || d.failed) return null;
  if (d.gaps) return d.gaps;
  // Every 8th trade: the share reads the same to the percent, and pricing all 47,000 froze a phone for two seconds.
  const seen = new Set(), out = [];
  d.byPlayer.forEach(list => list.forEach(t => {
    if (seen.has(t)) return;
    seen.add(t);
    if (seen.size % 8) return;
    const { valueA, valueB } = Vault.marketSideValues(t.s1, t.s2, { market: false });
    if (valueA > 0 && valueB > 0) out.push(200 * Math.abs(valueA - valueB) / (valueA + valueB));
  }));
  d.gaps = Float64Array.from(out).sort();
  d.gapTrades = seen.size;
  return d.gaps;
}
// This trade against them: { share of completed trades at least this far apart, n }.
function marketGapShare(send, get) {
  const gaps = marketGaps();
  if (!gaps || gaps.length < 500) return null;
  const { valueA, valueB } = Vault.marketSideValues(send, get, { market: false }), gap = 200 * Math.abs(valueA - valueB) / ((valueA + valueB) || 1);
  let lo = 0, hi = gaps.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (gaps[mid] < gap) lo = mid + 1; else hi = mid; }
  return { share: (gaps.length - lo) / gaps.length, n: Market.data.gapTrades };
}

// That share in a sentence ('' without enough trades), for the Trade Calculator and Grade a Trade.
function marketGapLine(send, get) {
  const g = marketGapShare(send, get);
  if (!g) return '';
  const n = `about ${(Math.round(g.n / 1000) * 1000).toLocaleString()}`, pc = v => (v < 0.01 ? 'under 1%' : `${Math.round(v * 100)}%`);
  return g.share <= 0.25 ? `${g.share < 0.1 ? 'Only ' : ''}${pc(g.share)} of ${n} recent completed trades were this far apart on trade value`
    : g.share >= 0.5 ? `Closer to even than ${pc(g.share)} of ${n} recent completed trades` : `About ${pc(g.share)} of ${n} recent completed trades were at least this far apart`;
}

// The same read as a tile on Player Market.
function marketLiquidityFact(l, pos) {
  if (!l) return null;
  const head = { often: 'Changes hands often', average: 'Changes hands about as often as most', rarely: 'Changes hands less often' }[l.label] || 'Trades';
  const count = `In ${l.n} completed trade${l.n === 1 ? '' : 's'} from the last ${l.days} days`;
  return { label: 'How often', head, sub: l.label ? `${count}. The ${LIQ_PEERS} ${pos}s closest to his value were typically in ${l.typical}.` : `${count}.` };
}

/* ---------- Market trend line (player card, Player Market, Compare) ----------
   The market price the grade used on each date: the half-month snapshot then in
   force (data/grade-values-history/, Vault.gradeMarketAt, as past trade grades
   use) and today's prices (data/grade-values.json) from the day they were
   built, so the line ends on the market price shown beside it on every page
   (2026-10-10; it was a 30-day median of a different set of trades, and ended a
   few % away). Without the grade's prices loaded: for each date, the median
   paid over KTC in the TREND_DAYS days ending that day (data/market-history/
   daily-<sf|oneQB>.json, [daysSinceFrom, pct, trades]), weighted by trades,
   with at least TREND_MIN of them. Returns Map(date -> pct); multiply a day's
   KTC value by (1 + pct / 100) for the line. */
const TREND_DAYS = 30, TREND_MIN = 5;
function marketTrend(daily, key, dates) {
  if (Vault._gradeMarket || Vault._gradeHistory) {
    const gk = /^[nk]:/.test(key) ? key : 'n:' + key, out = new Map();
    const nowFrom = (Vault._gradeMarketUpdated || '').slice(0, 10);
    dates.forEach(date => {
      const t = Vault._gradeMarket && nowFrom && date >= nowFrom ? Vault._gradeMarket : Vault.gradeMarketAt(Date.parse(date + 'T12:00:00Z'));
      const v = t && t.get(gk);
      if (Number.isFinite(v)) out.set(date, v);
    });
    return out;
  }
  const pts = daily?.players?.[key];
  const out = new Map();
  if (!pts || !pts.length || !daily.from) return out;
  const start = new Date(daily.from + 'T00:00:00Z').getTime();
  const sorted = [...pts].sort((a, b) => a[0] - b[0]);
  let lo = 0, hi = 0;
  dates.forEach(date => {
    const day = Math.round((new Date(date + 'T00:00:00Z').getTime() - start) / 864e5);
    while (hi < sorted.length && sorted[hi][0] <= day) hi++;
    while (lo < hi && sorted[lo][0] <= day - TREND_DAYS) lo++;
    const win = sorted.slice(lo, hi), total = win.reduce((t, p) => t + p[2], 0);
    if (total < TREND_MIN) return;
    const byPct = [...win].sort((a, b) => a[1] - b[1]);
    let seen = 0;
    for (const p of byPct) { seen += p[2]; if (seen >= total / 2) { out.set(date, p[1]); break; } }
  });
  return out;
}

/* ---------- Who pays up, by position (Managers, Trade Coach's Sell high) ----------
   For every completed trade in a league (Vault.fetchAndGradeAllTrades), how
   much each manager paid over market for what they got: their side's %
   behind at market prices (marketEdge on today's values, consolidation
   held; + = paid more than it's worth), filed under the position of the best
   piece they got ('Pick' for picks). Map(rosterId -> { pos: { n, avg } }).
   Today's market read applied to every trade, not the market on its day. */
// Each trade on its own day: its grade (signedPctDiff, trade value on KTC values
// then, + = team A paid more), the same number Trade Grades shows as "paid X%
// over / under" then. (Was today's market prices on every trade before
// 2026-10-10: a player who has since risen read as a bargain.)
function marketOverpay(league, allGraded) {
  const out = new Map();
  const top = list => list.reduce((m, a) => (a.value > m.value ? a : m));
  const posOf = a => (a.type === 'pick' ? 'Pick' : a.pos);
  (allGraded || []).forEach(g => {
    if (!g.toA?.length || !g.toB?.length || g.anyMissingValue || !Number.isFinite(g.signedPctDiff)) return;
    const aPaid = g.signedPctDiff;
    [[g.teamA.rosterId, g.toA, aPaid], [g.teamB.rosterId, g.toB, -aPaid]].forEach(([id, got, paid]) => {
      const pos = posOf(top(got)), row = out.get(id) || out.set(id, {}).get(id), cell = (row[pos] ||= { n: 0, sum: 0 });
      cell.n++; cell.sum += paid; cell.avg = cell.sum / cell.n;
    });
  });
  return out;
}

/* ---------- Market points for charts ----------
   data/market-history/daily-<sf|oneQB>.json holds the last ~400 days day by
   day; monthly-<sf|oneQB>.json holds everything older by month (so the daily
   file stays small as the history grows). Merged here into the daily file's
   shape, { from, players: { key: [[daysSinceFrom, pct, trades]] } }, each
   month placed on its 15th. Loaded once per page. */
const marketDailyCache = new Map();
// How a piece's market price (the grade's: % over or under KTC) moved: today's
// against the one in force about `days` ago (data/grade-values-history/, the
// prices past trades are graded with). { now, then, change, since } or null.
// Rising & cooling and Your market (2026-10-10; they had used raw trade
// medians, so their "now" didn't match the market price shown everywhere).
function marketMove(key, days = 30) {
  const now = Vault._gradeMarket && Vault._gradeMarket.get(key), h = Vault._gradeHistory;
  if (!Number.isFinite(now) || !h) return null;
  const target = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
  let i = -1;
  for (let k = 0; k < h.dates.length && h.dates[k] <= target; k++) i = k;
  const then = i < 0 ? null : h.tables[i].get(key);
  return Number.isFinite(then) ? { now, then, change: now - then, since: h.dates[i] } : null;
}
const marketSinceText = d => new Date(d + 'T12:00:00Z').toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
// The grade's prices for a league's format, today's and past (marketTrend).
let marketGradeLoading = null;
function marketGradeLoad(league) {
  const key=marketLoadKey(league),sheet=marketSheet(league);
  if(marketGradeLoading?.key===key)return marketGradeLoading.pending;
  const run=marketGradeLoading={key};
  const isSF=Vault.tradeFormatSig(league).qbs===2,tep=league?.scoring_settings?.bonus_rec_te;
  return run.pending=Promise.all([
    Vault._gradeMarket&&Vault._gradeFormat===sheet?null:Vault.fetchGradeValues().then(g=>{
      if(marketGradeLoading===run&&key===marketLoadKey(league))Vault.setGradeMarket(g,isSF,tep);
    }),
    Vault._gradeHistory&&Vault._historyFormat===sheet?null:Vault.loadGradeHistory(isSF,tep)
  ]).then(()=>{
    // A resolved null/source mismatch is just as retryable as a rejection.
    if(marketGradeLoading===run&&(!Vault._gradeMarket||Vault._gradeFormat!==sheet||!Vault._gradeHistory||Vault._historyFormat!==sheet))marketGradeLoading=null;
  }).catch(()=>{if(marketGradeLoading===run)marketGradeLoading=null});
}
function fetchMarketDaily(qbs, { history = true, league = null } = {}) {
  if (league) return Promise.all([fetchMarketDaily(qbs, { history }), marketGradeLoad(league)]).then(([d]) => d);
  const qb = qbs === 2 ? 'sf' : 'oneQB', cacheKey = qb + (history ? '+' : '');
  if (!marketDailyCache.has(cacheKey)) marketDailyCache.set(cacheKey, (async () => {
    const load = f => fetch(`data/market-history/${f}-${qb}.json`).then(r => (r.ok ? r.json() : null)).catch(() => null);
    const [daily, monthly] = await Promise.all([load('daily'), history ? load('monthly') : null]);
    // A failed or missing daily feed must not be memoized for the session:
    // evict it so a later page action or returning online can recover.
    if (!daily?.from) { marketDailyCache.delete(cacheKey); return null; }
    // Daily data is usable on its own, but a failed requested history feed
    // must not look like a permanently complete cache hit.
    if (history && !monthly?.players) marketDailyCache.delete(cacheKey);
    const monthKeys = Object.values(monthly?.players || {}).flat().map(m => m[0]).sort();
    if (!monthKeys.length) return daily;
    const from = `${monthKeys[0]}-15` < daily.from ? `${monthKeys[0]}-15` : daily.from;
    const off = d => Math.round((new Date(d + 'T00:00:00Z') - new Date(from + 'T00:00:00Z')) / 864e5);
    const shift = off(daily.from), players = {};
    Object.entries(monthly.players).forEach(([k, pts]) => { players[k] = pts.map(([m, pct, n]) => [off(`${m}-15`), pct, n]); });
    Object.entries(daily.players || {}).forEach(([k, pts]) => { players[k] = [...(players[k] || []), ...pts.map(([d, pct, n]) => [d + shift, pct, n])]; });
    return { from, players };
  })());
  return marketDailyCache.get(cacheKey);
}
