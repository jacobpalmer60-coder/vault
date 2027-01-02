#!/usr/bin/env node
'use strict';
/* Vault 4.6 consolidation verification: trade-context.js API/storage/URL behavior,
   Calculator/Coach/Strategy Lab wiring hooks, and the 23-page audit completeness.
   No network, no pricing/grading changes. Writes docs/audit/vault46/consolidation.json.
   Run: node scripts/check-vault46-consolidation.cjs */
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto'), cp = require('child_process'), { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const tests = [];
function ok(name, cond, detail) { tests.push({ name, ok: !!cond, detail: detail === undefined ? null : String(detail) }); }
const eq = (name, actual, expected) => ok(name, JSON.stringify(actual) === JSON.stringify(expected), `actual=${JSON.stringify(actual)} expected=${JSON.stringify(expected)}`);

function loadContext() {
  const ctx = { console };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(read('trade-context.js'), ctx, { filename: 'trade-context.js' });
  return { TC: ctx.VaultTradeContext, ctx };
}
function memStore(opts = {}) {
  const m = {};
  return {
    getItem(k) { if (opts.throwGet) throw new Error('blocked'); return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; },
    setItem(k, v) { if (opts.throwSet) throw new Error('quota'); m[k] = String(v); },
    removeItem(k) { if (opts.throwRemove) throw new Error('blocked'); delete m[k]; },
    _dump: () => m
  };
}

/* ---------- 1. API and canonical keys ---------- */
const { TC, ctx } = loadContext();
ok('trade-context.js exposes VaultTradeContext in a classic-script browser context', !!TC && typeof TC === 'object');
ok('no Node module leakage in browser context', typeof ctx.module === 'undefined');
eq('API version', TC.version, 1);
for (const fn of ['read', 'write', 'patch', 'clear', 'subscribe', 'toQuery', 'fromQuery', 'canonicalKey', 'legacyKey', 'normalizeAssets', 'describe', 'storageKey']) ok(`API exposes ${fn}`, typeof TC[fn] === 'function');
eq('canonical player legacy key', TC.canonicalKey('p_123'), 'player:123');
eq('canonical pick legacy key', TC.canonicalKey('k_2027-1-2'), 'pick:2027-1-2');
eq('canonical key id stable', TC.canonicalKey('player:3163'), 'player:3163');
eq('canonical key rejects junk', TC.canonicalKey('not-an-asset'), '');
eq('canonical key rejects commas', TC.canonicalKey('player:1,player:2'), '');
eq('legacy player key', TC.legacyKey('player:123'), 'p_123');
eq('legacy pick key', TC.legacyKey('pick:2027-1-2'), 'k_2027-1-2');
eq('legacy key accepts canonical and returns legacy', TC.legacyKey(TC.canonicalKey('p_55')), 'p_55');
eq('normalizeAssets canonicalizes, dedupes and drops junk', TC.normalizeAssets(['p_1', 'player:1', 'k_2027-1-2', 'junk', null, 'player:2']), ['player:1', 'pick:2027-1-2', 'player:2']);
eq('normalizeAssets handles non-array', TC.normalizeAssets('player:1'), []);
ok('normalizeAssets caps at 80', TC.normalizeAssets(Array.from({ length: 120 }, (_, i) => `player:${i}`)).length === 80);
const assetObjects = TC.normalizeAssets([{ key: 'p_7' }, { assetKey: 'pick:2028-2-4' }, { id: 'player:9' }]);
eq('normalizeAssets accepts object entries', assetObjects, ['player:7', 'pick:2028-2-4', 'player:9']);

/* ---------- 2. Default read, write, keying and round trip ---------- */
const local = memStore(), session = memStore();
const opts = { localStorage: local, sessionStorage: session, now: () => 111 };
const empty = TC.read('L1', opts);
eq('empty read league id', empty.leagueId, 'L1');
eq('empty read shape', { version: empty.version, myTeamId: empty.myTeamId, partnerId: empty.partnerId, objective: empty.objective, give: empty.give, get: empty.get, scenarioLabel: empty.scenarioLabel, updatedAt: empty.updatedAt }, { version: 1, myTeamId: '', partnerId: '', objective: '', give: [], get: [], scenarioLabel: '', updatedAt: 0 });
eq('storageKey local', TC.storageKey('L1', 'local'), 'vault_trade_context_v1_L1');
eq('storageKey session', TC.storageKey('L1', 'session'), 'vault_trade_context_session_v1_L1');
const rawCtx = { leagueId: 'L1', myTeamId: 101, partnerId: 202, objective: 'Contend', give: ['p_1', 'player:1', 'k_2027-1-2', 'bad'], get: ['player:2', 'pick:2028-1-3'], scenarioLabel: '  My plan  ' };
const written = TC.write(rawCtx, opts);
eq('write normalizes fields', { myTeamId: written.myTeamId, partnerId: written.partnerId, objective: written.objective, give: written.give, get: written.get, scenarioLabel: written.scenarioLabel, updatedAt: written.updatedAt }, { myTeamId: '101', partnerId: '202', objective: 'contend', give: ['player:1', 'pick:2027-1-2'], get: ['player:2', 'pick:2028-1-3'], scenarioLabel: 'My plan', updatedAt: 111 });
ok('localStorage holds versioned JSON under league key', (() => { const t = local.getItem('vault_trade_context_v1_L1'); const p = JSON.parse(t); return p.version === 1 && p.myTeamId === '101' && p.partnerId === '202' && p.objective === 'contend'; })());
ok('sessionStorage mirrors context', local.getItem('vault_trade_context_v1_L1') === session.getItem('vault_trade_context_session_v1_L1'));
eq('read round trip', TC.read('L1', opts), written);
eq('league isolation', TC.read('L2', opts).partnerId, '');
eq('no cross-league storage write', local.getItem('vault_trade_context_v1_L2'), null);
ok('write updates timestamp via injected clock', TC.write({ leagueId: 'L1', myTeamId: '101' }, { ...opts, now: () => 999 }).updatedAt === 999);
ok('write with missing league uses global key', (() => { const l = memStore(); const w = TC.write({ myTeamId: '1', partnerId: '2' }, { localStorage: l, sessionStorage: null }); return w.leagueId === '' && l.getItem('vault_trade_context_v1_global') !== null; })());
eq('partner equal to my team is cleared', TC.write({ leagueId: 'L1', myTeamId: '5', partnerId: '5' }, opts).partnerId, '');
eq('invalid objective is cleared', TC.write({ leagueId: 'L1', objective: '<script>!' }, opts).objective, '');
ok('scenario label is capped at 80 chars', TC.write({ leagueId: 'L1', scenarioLabel: 'x'.repeat(200) }, opts).scenarioLabel.length === 80);

/* ---------- 3. Patch merge and replace semantics ---------- */
{
  const pl = memStore(), ps = memStore(), po = { localStorage: pl, sessionStorage: ps, now: () => 100 };
  TC.write({ leagueId: 'LP', myTeamId: 101, partnerId: 202, objective: 'contend', give: ['p_1', 'k_2027-1-2'], get: ['player:2', 'pick:2028-1-3'], scenarioLabel: 'My plan' }, po);
}
const pl = local, ps = session;
TC.write({ leagueId: 'L1', myTeamId: '101', partnerId: '202', objective: 'contend', give: ['p_1', 'k_2027-1-2'], get: ['player:2', 'pick:2028-1-3'], scenarioLabel: 'My plan' }, { ...opts, now: () => 221 });
const afterPatch = TC.patch({ partnerId: 303, give: ['p_9'], objective: 'rebuild' }, { leagueId: 'L1', localStorage: local, sessionStorage: session, now: () => 222 });
eq('patch merges untouched fields and replaces arrays', { myTeamId: afterPatch.myTeamId, partnerId: afterPatch.partnerId, objective: afterPatch.objective, give: afterPatch.give, get: afterPatch.get, scenarioLabel: afterPatch.scenarioLabel, updatedAt: afterPatch.updatedAt }, { myTeamId: '101', partnerId: '303', objective: 'rebuild', give: ['player:9'], get: ['player:2', 'pick:2028-1-3'], scenarioLabel: 'My plan', updatedAt: 222 });
const clearedPartner = TC.patch({ partnerId: '' }, { leagueId: 'L1', localStorage: local, sessionStorage: session, now: () => 223 });
eq('patch can clear partner and assets explicitly', { partnerId: clearedPartner.partnerId, get: clearedPartner.get }, { partnerId: '', get: ['player:2', 'pick:2028-1-3'] });
const aliasPatch = TC.patch({ teamId: 404, scenarioName: 'Alias plan' }, { leagueId: 'L1', localStorage: local, sessionStorage: session, now: () => 224 });
eq('patch accepts teamId and scenarioName aliases', { myTeamId: aliasPatch.myTeamId, scenarioLabel: aliasPatch.scenarioLabel }, { myTeamId: '404', scenarioLabel: 'Alias plan' });
const patchedOther = TC.patch({ partnerId: '77' }, { leagueId: 'L2', localStorage: local, sessionStorage: session, now: () => 225 });
eq('patch on a new league starts from empty context', { leagueId: patchedOther.leagueId, myTeamId: patchedOther.myTeamId, partnerId: patchedOther.partnerId, give: patchedOther.give }, { leagueId: 'L2', myTeamId: '', partnerId: '77', give: [] });

/* ---------- 4. Subscribe behavior ---------- */
{
  const l = memStore(); const seen = [];
  const un1 = TC.subscribe((c, meta) => seen.push([meta.source, meta.leagueId, c.partnerId]));
  const un2 = TC.subscribe(() => { throw new Error('listener failure'); });
  TC.write({ leagueId: 'LS', partnerId: '2' }, { localStorage: l, sessionStorage: null, now: () => 1 });
  TC.patch({ give: ['p_1'] }, { leagueId: 'LS', localStorage: l, sessionStorage: null, now: () => 2 });
  TC.clear({ leagueId: 'LS', localStorage: l, sessionStorage: null });
  eq('subscribe receives write/patch/clear including with a throwing sibling listener', seen, [['write', 'LS', '2'], ['patch', 'LS', '2'], ['clear', 'LS', '']]);
  un2(); un1();
  TC.write({ leagueId: 'LS', partnerId: '3' }, { localStorage: l, sessionStorage: null, now: () => 3 });
  eq('unsubscribe stops delivery', seen.length, 3);
  eq('subscribe rejects non-functions safely', typeof TC.subscribe(null), 'function');
}

/* ---------- 5. Corrupt storage and fallback ---------- */
{
  const l = memStore(), s = memStore();
  l.setItem('vault_trade_context_v1_LF', '{not json');
  const good = { version: 1, leagueId: 'LF', myTeamId: '1', partnerId: '2', objective: 'retain', give: ['player:9'], get: [], scenarioLabel: 'fallback', updatedAt: 50 };
  s.setItem('vault_trade_context_session_v1_LF', JSON.stringify(good));
  const r = TC.read('LF', { localStorage: l, sessionStorage: s });
  eq('corrupt localStorage falls back to sessionStorage mirror', { partnerId: r.partnerId, objective: r.objective, give: r.give, updatedAt: r.updatedAt }, { partnerId: '2', objective: 'retain', give: ['player:9'], updatedAt: 50 });
  l.setItem('vault_trade_context_v1_LF', JSON.stringify({ ...good, version: 99 }));
  eq('wrong stored version is ignored and session fallback is used', TC.read('LF', { localStorage: l, sessionStorage: s }).partnerId, '2');
  s.setItem('vault_trade_context_session_v1_LF', 'also broken');
  const d = TC.read('LF', { localStorage: l, sessionStorage: s });
  eq('both storages corrupt returns empty default', { partnerId: d.partnerId, give: d.give, get: d.get, updatedAt: d.updatedAt }, { partnerId: '', give: [], get: [], updatedAt: 0 });
  l.setItem('vault_trade_context_v1_LF', JSON.stringify({ version: 1, partnerId: 55, what: 'ignored' }));
  s.setItem('vault_trade_context_session_v1_LF', 'irrelevant');
  eq('unknown stored fields are dropped and valid stored default shape is read', { partnerId: TC.read('LF', { localStorage: l, sessionStorage: s }).partnerId, hasWhat: 'what' in TC.read('LF', { localStorage: l, sessionStorage: s }) }, { partnerId: '55', hasWhat: false });
  const r2 = TC.patch({ give: ['player:5'] }, { leagueId: 'LF', localStorage: memStore(), sessionStorage: memStore(), now: () => 6 });
  eq('patch params override options league id', r2.leagueId, 'LF');
}
{
  const brokenLocal = memStore({ throwSet: true }), session = memStore();
  let threw = false, out = null;
  try { out = TC.write({ leagueId: 'LB', partnerId: '4' }, { localStorage: brokenLocal, sessionStorage: session, now: () => 7 }); } catch (e) { threw = true; }
  ok('localStorage quota/write failure does not throw', !threw && out && out.partnerId === '4');
  const readBack = TC.read('LB', { localStorage: brokenLocal, sessionStorage: session });
  eq('sessionStorage serves as fallback after local write failure', readBack.partnerId, '4');
  const blockedLocal = memStore({ throwGet: true, throwSet: true, throwRemove: true });
  ok('blocked localStorage get/set/remove does not throw', (() => { try { TC.read('LB', { localStorage: blockedLocal, sessionStorage: session }); TC.write({ leagueId: 'LB', partnerId: '8' }, { localStorage: blockedLocal, sessionStorage: session, now: () => 8 }); TC.clear({ leagueId: 'LB', localStorage: blockedLocal, sessionStorage: session }); return true; } catch (e) { return false; } })());
  const none = { localStorage: null, sessionStorage: null };
  let noneThrew = false, nres = null;
  try { nres = TC.write({ leagueId: 'LN', partnerId: '6' }, { ...none, now: () => 9 }); TC.read('LN', none); TC.clear({ leagueId: 'LN', ...none }); } catch (e) { noneThrew = true; }
  ok('unavailable storage never throws and still returns normalized context', !noneThrew && nres && nres.partnerId === '6');
}
{
  // Global (default) storage getters may throw in privacy modes; simulate via a fresh vm context with throwing globals.
  const web = { console };
  web.globalThis = web;
  vm.createContext(web);
  Object.defineProperty(web, 'localStorage', { get() { throw new Error('denied'); } });
  Object.defineProperty(web, 'sessionStorage', { get() { throw new Error('denied'); } });
  vm.runInContext(read('trade-context.js'), web, { filename: 'trade-context.js' });
  const TC2 = web.VaultTradeContext;
  let threw = false, res = null;
  try { res = TC2.write({ leagueId: 'LX', partnerId: '11' }); TC2.read('LX'); TC2.clear({ leagueId: 'LX' }); } catch (e) { threw = true; }
  ok('throwing default storage property getters are handled safely', !threw && res && res.partnerId === '11');
}

/* ---------- 6. Clear ---------- */
{
  const l = memStore(), s = memStore();
  const o = { localStorage: l, sessionStorage: s, now: () => 10 };
  TC.write({ leagueId: 'LC', myTeamId: '1', partnerId: '2', give: ['p_3'], get: ['p_4'], objective: 'contend', scenarioLabel: 'Plan' }, o);
  TC.write({ leagueId: 'KEEP', partnerId: '9' }, o);
  const res = TC.clear({ leagueId: 'LC', localStorage: l, sessionStorage: s });
  eq('clear returns empty context', { leagueId: res.leagueId, partnerId: res.partnerId, give: res.give, get: res.get, objective: res.objective, scenarioLabel: res.scenarioLabel }, { leagueId: 'LC', partnerId: '', give: [], get: [], objective: '', scenarioLabel: '' });
  ok('clear removes local and session keys for league', l.getItem('vault_trade_context_v1_LC') === null && s.getItem('vault_trade_context_session_v1_LC') === null);
  eq('clear leaves other leagues untouched', TC.read('KEEP', o).partnerId, '9');
  eq('read after clear is default', TC.read('LC', o).give, []);
}

/* ---------- 7. URL query round trip ---------- */
{
  const q = TC.toQuery({ myTeamId: '11', partnerId: '22', objective: 'acquire_undervalued', give: ['player:1', 'pick:2027-1-2'], get: ['player:7'], scenarioLabel: 'My plan & review' });
  eq('toQuery namespaced keys', Object.keys(q).sort(), ['vctx_get', 'vctx_give', 'vctx_objective', 'vctx_partner', 'vctx_scenario', 'vctx_team']);
  const qs = Object.entries(q).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
  const back = TC.fromQuery('league_id=L1&a=1&b=2&give_a=p_9&give_b=p_8&by=A&coach=discover&' + qs, 'L1');
  eq('fromQuery round trips context while ignoring existing trade params', { myTeamId: back.myTeamId, partnerId: back.partnerId, objective: back.objective, give: back.give, get: back.get, scenarioLabel: back.scenarioLabel, leagueId: back.leagueId }, { myTeamId: '11', partnerId: '22', objective: 'acquire_undervalued', give: ['player:1', 'pick:2027-1-2'], get: ['player:7'], scenarioLabel: 'My plan & review', leagueId: 'L1' });
  const withParams = { get: k => ({ vctx_team: '5', vctx_partner: '6', vctx_give: 'player:3,player:4', vctx_get: 'pick:2028-1-2', vctx_objective: 'retool' }[k] ?? null) };
  const b2 = TC.fromQuery(withParams, 'L2');
  eq('fromQuery accepts URLSearchParams-like input', { leagueId: b2.leagueId, myTeamId: b2.myTeamId, partnerId: b2.partnerId, give: b2.give, get: b2.get, objective: b2.objective, scenarioLabel: b2.scenarioLabel }, { leagueId: 'L2', myTeamId: '5', partnerId: '6', give: ['player:3', 'player:4'], get: ['pick:2028-1-2'], objective: 'retool', scenarioLabel: '' });
  eq('fromQuery drops malformed asset keys', TC.fromQuery('vctx_give=player:1,junk,player:1,k_2029-2-3').give, ['player:1', 'pick:2029-2-3']);
  eq('fromQuery with missing vctx params returns empty context', { myTeamId: TC.fromQuery('a=1&b=2').myTeamId, give: TC.fromQuery('a=1&b=2').give }, { myTeamId: '', give: [] });
  eq('toQuery of empty context has no vctx keys', TC.toQuery({}), {});
  eq('fromQuery parses leading ? and plain query string', TC.fromQuery('?vctx_team=9&vctx_partner=8&vctx_objective=contend').partnerId, '8');
  const plus = TC.fromQuery('vctx_scenario=Plan+A%26B');
  eq('fromQuery decodes plus and percent encodings', plus.scenarioLabel, 'Plan A&B');
}
eq('describe returns counts and readable summary', (() => { const d = TC.describe({ myTeamId: '1', partnerId: '2', objective: 'contend', give: ['p_1'], get: ['p_2', 'p_3'], scenarioLabel: 'S' }); return { giveCount: d.giveCount, getCount: d.getCount, assetCount: d.assetCount, hasSummary: d.summary.includes('1 sent / 2 received') && d.summary.includes('contend') && d.summary.includes('scenario S') }; })(), { giveCount: 1, getCount: 2, assetCount: 3, hasSummary: true });

/* ---------- 8. Static wiring checks ---------- */
const tradeHtml = read('trade.html'), coachJs = read('coach.js'), uiJs = read('strategy-ui.js');
const tagIndex = (html, re) => { const m = re.exec(html); return m ? m.index : -1; };
const iCtx = tagIndex(tradeHtml, /<script src="trade-context\.js(?:\?v=[0-9a-f]+)?"><\/script>/);
const iCore = tagIndex(tradeHtml, /<script src="strategy-core\.js(?:\?v=[0-9a-f]+)?"><\/script>/);
const iOpt = tagIndex(tradeHtml, /<script src="strategy-optimizer\.js(?:\?v=[0-9a-f]+)?"><\/script>/);
const iEng = tagIndex(tradeHtml, /<script src="strategy-engine\.js(?:\?v=[0-9a-f]+)?"><\/script>/);
const iCoach = tagIndex(tradeHtml, /<script src="coach\.js\?[^"]+"><\/script>/);
const iEvUi = tagIndex(tradeHtml, /<script src="strategy-evidence-ui\.js(?:\?v=[0-9a-f]+)?"><\/script>/);
const iUi = tagIndex(tradeHtml, /<script src="strategy-ui\.js(?:\?v=[0-9a-f]+)?"><\/script>/);
ok('trade.html loads trade-context.js', iCtx > 0);
ok('trade-context.js loads before strategy modules, Coach and Strategy Lab UI', iCtx < iCore && iCtx < iCoach && iCtx < iUi && iCore > 0 && iOpt > iCore && iEng > iOpt && iCoach > 0 && iEvUi > 0 && iUi > iEvUi);
for (const [attr, re] of [
  ['data-trade-context', /data-trade-context="1"/], ['data-context-team', /data-context-team/], ['data-context-objective', /data-context-objective/],
  ['data-context-partner', /data-context-partner/], ['data-context-assets', /data-context-assets/], ['data-context-clear', /data-context-clear/],
  ['data-context-jump calculator', /data-context-jump="calculator"/], ['data-context-jump coach', /data-context-jump="coach"/], ['data-context-jump lab', /data-context-jump="lab"/]
]) ok(`trade.html context bar exposes ${attr}`, re.test(tradeHtml));
for (const fn of ['tradeContextModule', 'tradeContextAdoptUrl', 'tradeContextSyncUrl', 'tradeContextSyncFromCalculator', 'tradeContextRestoreToCalculator', 'tradeContextRender', 'vaultTradeContextClear', 'vaultTradeContextJump'])
  ok(`trade.html defines ${fn}`, new RegExp('function ' + fn + '\\b|window\\.' + fn + '\\s*=').test(tradeHtml));
ok('trade.html preserves vctx_* params in share URL sync', /k\.indexOf\('vctx_'\) === 0 && v\) p\.set\(k, v\)/.test(tradeHtml.replace(/\n/g, ' ')));
ok('trade.html syncs calculator state into context', /tradeContextSyncFromCalculator\(true\)/.test(tradeHtml) && /tradeContextSyncFromCalculator\(false\)/.test(tradeHtml));
ok('trade.html applies context restore and adoption in init', /tradeContextAdoptUrl\(\);/.test(tradeHtml) && /tradeContextRestoreToCalculator\(\);/.test(tradeHtml));
ok('trade.html subscribes to context updates', /VaultTradeContext\.subscribe\(/.test(tradeHtml));
const stampHash = f => { const bytes = Buffer.from(read(f).replace(/\r\n/g, '\n'), 'utf8'); return crypto.createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex').slice(0, 8); };
const stampProblems = [];
for (const f of ['trade-context.js', 'strategy-core.js', 'strategy-optimizer.js', 'strategy-engine.js', 'strategy-evidence-ui.js', 'strategy-ui.js']) {
  const m = new RegExp('<script src="' + f.replace(/\./g, '\\.') + '(?:\\?v=([0-9a-f]+))?">').exec(tradeHtml);
  if (!m) stampProblems.push(f + ':missing');
  else if (!m[1]) stampProblems.push(f + ':unstamped');
  else if (m[1] !== stampHash(f)) stampProblems.push(f + ':stale(' + m[1] + '!=' + stampHash(f) + ')');
}
ok('trade.html context and strategy script stamps match current file hashes', stampProblems.length === 0, stampProblems.join(', '));
ok('trade.html inline scripts parse', (() => { const re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g; let m; try { while ((m = re.exec(tradeHtml))) new Function(m[1]); return true; } catch (e) { return false; } })());

ok('strategy-ui.js restores context into scenario', /function restoreJourneyContext\(\)/.test(uiJs) && /restoreJourneyContext\(\);/.test(uiJs));
ok('strategy-ui.js persists objective and partner', /setObjective\(v\)[\s\S]{0,160}journeyPatch\(\{ objective: UI\.objective \}\)/.test(uiJs) && /setPartner\(v\)[\s\S]{0,160}journeyPatch\(\{ partnerId: UI\.partnerId \}\)/.test(uiJs));
ok('strategy-ui.js persists scenario partner and toggleAsset', /setScenarioPartner\(v\)[\s\S]{0,200}journeyPatch\(\{ partnerId: UI\.sel\.partnerId/.test(uiJs) && /toggleAsset\(side, key, on\)[\s\S]{0,220}journeyPatch\(/.test(uiJs));
ok('strategy-ui.js persists loaded candidate, applied trade and scenario label', /loadCandidate[\s\S]{0,900}journeyPatch\(\{ partnerId/.test(uiJs) && /applyTrade\(t\)[\s\S]{0,800}journeyPatch\(\{ partnerId/.test(uiJs) && /journeyPatch\(\{ scenarioLabel/.test(uiJs));
ok('strategy-ui.js syncs partner from calculator', /function syncFromCalculatorPartner\(\)/.test(uiJs) && /syncFromCalculatorPartner\(\);/.test(uiJs));
ok('strategy-ui.js exports clearJourneyContext and preserves export merge style', /clearJourneyContext/.test(uiJs) && /root\.VaultStrategyUI = Object\.assign\(root\.VaultStrategyUI \|\| \{\}, tradeUi\);/.test(uiJs));
ok('strategy-ui.js scenario name input restores stored label', /id="scenarioName"[\s\S]{0,200}value="\$\{esc\(UI\.scenarioLabel \|\| ''\)\}"/.test(uiJs));

ok('coach Discover stays pure; the journey jump resumes context through coachResumeJourney', (() => { const d = (coachJs.match(/function coachDiscoverStart\(\) \{[\s\S]*?\n\}/) || [''])[0]; const r = (coachJs.match(/function coachResumeJourney\(\) \{[\s\S]*?\n\}/) || [''])[0]; return d.length > 0 && !/coachJourneyStore|coachResumeJourney/.test(d) && /coachJourneyStore\(\)/.test(r) && /coachBuildFrom\(t, give, get\)/.test(r) && /coachResumeJourney\(\)/.test(tradeHtml); })());
ok('coach.js resumes stored trade or partner', /coachBuildFrom\(t, give, get\)/.test(coachJs) && /coachPickTeam\(t\.rosterId\)/.test(coachJs));
ok('coach.js persists work trade and builder load', /function coachPersistWork\(w\)/.test(coachJs) && /function coachLoadTrade\(o\)[\s\S]{0,500}coachJourneyWrite\(\{ partnerId/.test(coachJs));
ok('coach.js persists work mutations (package, tweak, edit)', (coachJs.match(/coachPersistWork\(w\);/g) || []).length >= 3 && /function coachWorkUsePackage[\s\S]{0,260}coachPersistWork\(w\);/.test(coachJs) && /function coachWorkApply[\s\S]{0,260}coachPersistWork\(w\);/.test(coachJs) && /function coachWorkEdit[\s\S]{0,500}coachPersistWork\(w\);/.test(coachJs) && /function coachBuildFrom[\s\S]{0,600}coachPersistWork\(Coach\.work\);/.test(coachJs));

/* ---------- 9. Page audit completeness and actual module loading ---------- */
const pagesOnDisk = cp.execSync('git ls-files --cached --others --exclude-standard "*.html"', { cwd: ROOT, encoding: 'utf8' }).trim().split('\n').filter(Boolean).sort();
// Keep the historical audit pinned and enumerate later routes separately.
const laterPages = ['players.html', 'trade_home.html', 'transition.html'];
const legacyPages = pagesOnDisk.filter(p => !laterPages.includes(p));
ok('git lists 23 legacy HTML pages plus the three later routes', legacyPages.length === 23 && laterPages.every(p => pagesOnDisk.includes(p)), pagesOnDisk.length);
let audit = null;
try { audit = JSON.parse(read('docs/audit/vault46/page-audit.json')); } catch (e) {}
ok('page-audit.json parses', !!audit);
if (audit) {
  eq('page audit pageCount matches pages', audit.pageCount, legacyPages.length);
  const audited = audit.pages.map(p => p.page).sort();
  eq('page audit covers every 4.6 HTML page exactly once', audited, legacyPages);
  const allowed = new Set(['consolidated-in-4.6', 'retained', 'deferred']);
  ok('each page has primary purpose and valid decision', audit.pages.every(p => typeof p.primaryPurpose === 'string' && p.primaryPurpose.length >= 20 && allowed.has(p.decision) && Array.isArray(p.overlappingWith) && Array.isArray(p.strategyModules)));
  ok('no duplicate page entries', new Set(audit.pages.map(p => p.page)).size === audit.pages.length);
  const strategySet = new Set(['strategy-core.js', 'strategy-optimizer.js', 'strategy-engine.js', 'strategy-evidence-ui.js', 'strategy-ui.js']);
  const actualByPage = {};
  const tradeCtxPages = [];
  for (const p of pagesOnDisk) {
    const html = read(p);
    const scripts = [...html.matchAll(/<script[^>]*src="([^"?]+\.js)(?:\?[^"]*)?"/g)].map(m => m[1]);
    actualByPage[p] = scripts.filter(s => strategySet.has(s)).sort();
    if (scripts.includes('trade-context.js')) tradeCtxPages.push(p);
  }
  eq('trade-context.js loads only on Calculator and the trade chooser', tradeCtxPages, ['trade.html', 'trade_home.html']);
  for (const row of audit.pages) eq(`audited strategy modules match actual script tags for ${row.page}`, row.strategyModules.slice().sort(), actualByPage[row.page]);
  const evidenceOnly = legacyPages.filter(p => actualByPage[p].join(',') === 'strategy-core.js,strategy-evidence-ui.js');
  eq('7 evidence-only pages match audit', evidenceOnly.slice().sort(), (audit.strategyLoading.evidenceOnlyPages || []).slice().sort());
  const optPages = legacyPages.filter(p => actualByPage[p].includes('strategy-optimizer.js'));
  eq('only trade.html loads the optimizer among 4.6 pages', optPages, ['trade.html']);
  const transitionScripts = [...read('transition.html').matchAll(/<script[^>]*src="([^"?]+\.js)(?:\?[^"]*)?"/g)].map(m => m[1]);
  ok('Vault 5.0 transition page loads the shared transition engine, not trade context', transitionScripts.includes('strategy-optimizer.js') && transitionScripts.includes('strategy-engine.js') && transitionScripts.includes('commissioner-transition.js') && !transitionScripts.includes('trade-context.js'));
  ok('all 7 evidence pages avoid optimizer/UI/facade', evidenceOnly.length === 7 && evidenceOnly.every(p => !actualByPage[p].some(s => ['strategy-optimizer.js', 'strategy-engine.js', 'strategy-ui.js'].includes(s)) && !/strategy-ui\.js|strategy-engine\.js|strategy-optimizer\.js/.test(read(p))));
  ok('page-audit.md mentions all 23 pages', legacyPages.every(p => read('docs/audit/vault46/page-audit.md').includes(p)));
  ok('page audit summary counts are consistent', audit.summary && audit.summary.totalPages === 23 && audit.summary.evidenceOnlyStrategyPages === 7 && audit.summary.optimizerPages === 1);
  ok('page audit records 4.6 consolidation changes and deferred items', Array.isArray(audit.summary.changes) && audit.summary.changes.length >= 4 && Array.isArray(audit.summary.deferred) && audit.summary.deferred.length >= 1);
}

/* ---------- 10. File syntax checks ---------- */
for (const f of ['trade-context.js', 'coach.js', 'strategy-ui.js']) {
  let good = true;
  try { execFileSync(process.execPath, ['--check', path.join(ROOT, f)], { stdio: 'ignore' }); } catch (e) { good = false; }
  ok(`${f} passes node --check`, good);
}

const passed = tests.filter(t => t.ok).length, failed = tests.filter(t => !t.ok);
const out = { schema: 'vault46-consolidation-check-v1', generated: new Date().toISOString(), passed, failed: failed.length, tests };
fs.mkdirSync(path.join(ROOT, 'docs/audit/vault46'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'docs/audit/vault46/consolidation.json'), JSON.stringify(out, null, 2) + '\n');
for (const f of failed) console.error('FAIL', f.name, f.detail || '');
console.log(`${failed.length ? 'FAIL' : 'PASS'} Vault 4.6 consolidation: ${passed} passed, ${failed.length} failed; wrote docs/audit/vault46/consolidation.json`);
process.exit(failed.length ? 1 : 0);
