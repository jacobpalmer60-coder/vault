/* Vault 4.5 strategy UI: Trade Lab optimizer, partner discovery and a purely hypothetical
   scenario workspace. Nothing here writes to Sleeper or changes official grades/pricing. */
(function (root) {
  'use strict';
  const UI = { scenario: null, saved: [], objective: '', partnerId: '', lastOpt: null, lastPartners: null, myId: null, teamsRef: null, sel: { partnerId: '', give: new Set(), get: new Set() }, message: '', lastCalc: null, constraints: {}, searchPreset: 'balanced', job: null, optimizing: false, advancedOpen: false };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v, d = 1) => typeof v === 'number' && Number.isFinite(v) ? v.toFixed(d) : '—';
  const signed = (v, d = 1) => typeof v === 'number' && Number.isFinite(v) ? (v > 0 ? '+' : '') + v.toFixed(d) : '—';
  const int = v => typeof v === 'number' && Number.isFinite(v) ? Math.round(v).toLocaleString('en-US') : '—';
  const S = () => root.VaultStrategy || null;
  const V = () => { try { return (typeof Vault !== 'undefined' && Vault) || root.Vault || null; } catch { return root.Vault || null; } };
  const g = name => { try { return (typeof window[name] !== 'undefined') ? window[name] : eval(name); } catch { return undefined; } };
  const getTeams = () => { try { return (typeof teams !== 'undefined' && Array.isArray(teams)) ? teams : []; } catch { return []; } };
  const getLeague = () => { try { return (typeof league !== 'undefined') ? league : null; } catch { return null; } };
  const getSlots = () => { try { return (typeof slots !== 'undefined' && Array.isArray(slots)) ? slots : []; } catch { return []; } };
  const myTeam = () => { try { return (typeof teamOf === 'function') ? teamOf('A') : null; } catch { return null; } };
  const teamBy = id => getTeams().find(t => String(t.rosterId) === String(id)) || null;
  const legacyKey = a => a && (a.type === 'pick' || a.pos === 'PICK') ? `k_${a.season}-${a.round}-${a.original}` : `p_${a && (a.id != null ? a.id : a.playerId)}`;
  const normKey = (p, type) => type === 'pick' ? `pick:${p.season}-${p.round}-${p.original}` : `player:${p.id != null ? p.id : p.playerId}`;
  const normAssetList = team => {
    if (!team) return [];
    const out = [];
    for (const p of (team.plist || [])) if (p && p.id != null) out.push({ key: `player:${p.id}`, type: 'player', name: p.name || String(p.id), pos: p.pos || '—', ppg: p.ppg, value: p.value, age: p.age });
    for (const p of (team.picks || [])) if (p && p.season != null && p.round != null) out.push({ key: `pick:${p.season}-${p.round}-${p.original}`, type: 'pick', name: (V() && V().pickName) ? V().pickName(p) : `${p.season} R${p.round}`, pos: 'PICK', value: p.value });
    return out;
  };
  const opts = () => ({ weekly: false, season: getLeague() ? getLeague().season : undefined });
  const savedKey = () => 'vault_strategy_scenarios_v1_' + (V() && V().getLeagueId ? V().getLeagueId() : '') + '_' + UI.myId;

  function ensureHost() {
    let host = document.getElementById('strategyLab');
    if (host) return host;
    const builder = document.getElementById('builder');
    if (!builder || !builder.parentNode) return null;
    host = document.createElement('section');
    host.id = 'strategyLab';
    host.className = 'card rounded-2xl mt-4 hidden';
    host.style.gridColumn = '1 / -1';
    host.setAttribute('aria-label', 'Dynasty strategy lab');
    host.innerHTML = `<div class="px-4 sm:px-5 py-4 border-b border-white/5 flex flex-wrap items-start justify-between gap-3"><div><div class="text-[11px] uppercase tracking-wider text-amber-300/80">Strategy lab · hypothetical</div><h2 class="text-[17px] font-semibold text-zinc-100 mt-0.5">Discover, compare and simulate better moves</h2><p class="text-[12px] text-zinc-400 mt-1">Uses actual rosters and legal lineup math. Suggestions are measured alternatives, never assumed accepted. Nothing here changes your Sleeper roster.</p></div><button type="button" onclick="VaultStrategyUI.refresh()" class="text-[12px] px-3 py-2 rounded-lg border border-white/15 text-zinc-200 hover:bg-white/5">Refresh</button></div><div id="strategyLabBody" class="p-4 sm:p-5" aria-live="polite"></div>`;
    builder.parentNode.insertBefore(host, builder.nextSibling);
    return host;
  }

  function ensureScenario() {
    const Sx = S(); const ts = getTeams(); const me = myTeam(); const lg = getLeague();
    if (!Sx || !ts.length || !me || !lg) return null;
    if (!UI.scenario || UI.teamsRef !== ts || UI.myId !== String(me.rosterId) || UI.leagueId !== String(lg.league_id || lg.season)) {
      const changedMyTeam = UI.myId !== String(me.rosterId);
      UI.myId = String(me.rosterId); UI.teamsRef = ts; UI.leagueId = String(lg.league_id || lg.season);
      UI.scenario = Sx.createScenario({ teams: ts, slots: getSlots(), league: lg, myRosterId: me.rosterId, options: opts() });
      UI.sel = { partnerId: '', give: new Set(), get: new Set() }; UI.lastOpt = null; UI.lastPartners = null; UI.lastCalc = null; UI.message = '';
      if (changedMyTeam) { UI.saved = []; }
      try { const raw = JSON.parse(localStorage.getItem(savedKey()) || '[]'); UI.saved = Array.isArray(raw) ? raw.slice(0, 12) : []; } catch { UI.saved = []; }
    }
    return UI.scenario;
  }
  function persistSaved() { try { localStorage.setItem(savedKey(), JSON.stringify(UI.saved.slice(0, 12))); } catch {} }
  function partnerChoices() {
    const ts = getTeams(); const ex = UI.myId;
    return ts.filter(t => String(t.rosterId) !== String(ex) && !t.vacant && ((t.plist || []).length || (t.picks || []).length)).map(t => ({ id: t.rosterId, name: t.teamName || ('Team ' + t.rosterId) }));
  }
  function defaultPartner() {
    try { const b = (typeof teamOf === 'function') ? teamOf('B') : null; if (b && String(b.rosterId) !== String(UI.myId)) return String(b.rosterId); } catch {}
    const c = partnerChoices(); return c.length ? String(c[0].id) : '';
  }

  function metricsLine(m, label) {
    if (!m) return '';
    const caveats = [];
    if (m.evidenceComplete === false) caveats.push('Incomplete evidence: unknown values, ages or projections are not treated as zero.');
    if (m.lineupCoverageKnown === false) caveats.push('Lineup coverage unknown.');
    if (m.capital && m.capital.valueComplete === false) caveats.push('Pick value is a known subtotal, not a complete total.');
    return `<div class="rounded-lg border border-white/10 bg-black/20 p-3"><div class="text-[11px] uppercase tracking-wider text-zinc-500">${esc(label)}</div><div class="grid grid-cols-2 gap-x-3 gap-y-1 mt-2 text-[12px]"><div>Lineup <span class="mono text-zinc-100">${num(m.lineupPpg)}</span> PPG</div><div>Record <span class="mono text-zinc-100">${m.record && m.record.wins != null ? `${m.record.wins}-${m.record.losses}${m.record.ties ? '-' + m.record.ties : ''}` : '—'}</span></div><div>Depth reserve <span class="mono text-zinc-100">${num(m.depth && m.depth.reserve)}</span> · loss ${num(m.depth && m.depth.loss)}</div><div>Replacement-adj. <span class="mono text-zinc-100">${num(m.replacementAdjusted)}</span></div><div>Future prod. <span class="mono text-zinc-100">${num(m.future && m.future.production)}</span></div><div>Age <span class="mono text-zinc-100">${num(m.age && m.age.weighted)}</span></div><div>Known pick value subtotal <span class="mono text-zinc-100">${int(m.capital && m.capital.knownValue)}</span>${m.capital && m.capital.unpricedPicks ? ` · ${m.capital.unpricedPicks} unpriced` : ''}</div><div>Top-3 share <span class="mono text-zinc-100">${m.market && m.market.top3Share != null ? Math.round(m.market.top3Share * 100) + '%' : '—'}</span></div><div>Needs <span class="text-zinc-100">${(m.needs || []).join(', ') || 'none flagged'}</span></div><div>Surplus <span class="text-zinc-100">${(m.surpluses || []).join(', ') || 'none flagged'}</span></div></div>${caveats.length ? `<p class="text-[11px] text-amber-300/90 mt-2">${esc(caveats.join(' '))}</p>` : ''}</div>`;
  }

  function assetKeyOf (p) { return p && p._key ? p._key : (p && p.key ? p.key : `player:${p.id != null ? p.id : p.playerId}`); }
  function constraintsPanel(sc) {
    const my = (sc.teams || []).find(t => String(t.rosterId) === String(UI.myId));
    const pa = (sc.teams || []).find(t => String(t.rosterId) === String(UI.partnerId));
    const c = UI.constraints || {};
    const protP = new Set(c.protectPlayerKeys || []), targP = new Set(c.targetPlayerKeys || []);
    const targPos = new Set(c.targetPositions || []);
    const list = (team, which) => ((team && team.plist) || []).map(p => {
      const k = assetKeyOf(p);
      const checked = which === 'protect' ? protP.has(k) : targP.has(k);
      const attr = which === 'protect' ? 'data-constraint-protect-player' : 'data-constraint-target-player';
      return `<label class="inline-flex items-center gap-1.5 mr-3 mb-1"><input type="checkbox" ${attr} value="${esc(k)}" ${checked ? 'checked' : ''}><span class="text-zinc-200">${esc(p.name || k)}</span><span class="text-zinc-500">${esc(p.pos || '')}${p.valueKnown === false ? ' · unpriced' : ''}</span></label>`;
    }).join('') || '<span class="text-zinc-500">No players</span>';
    const preset = UI.searchPreset || 'balanced';
    const presetOpts = Object.entries(S().SEARCH_PRESETS || {}).map(([id, x]) => `<option value="${esc(id)}" ${preset === id ? 'selected' : ''}>${esc(x.label)} (${x.maxEvaluations} evaluations / ${x.deadlineMs} ms)</option>`).join('');
    return `<details id="strategyAdvanced" class="mb-3 rounded-xl border border-white/10 bg-black/20 p-3 text-[12px]" ${UI.advancedOpen ? 'open' : ''} ontoggle="VaultStrategyUI.setAdvancedOpen(this.open)"><summary class="cursor-pointer text-zinc-200">Advanced constraints and search effort <span class="text-[11px] text-zinc-500">· optional; simple defaults stay unchanged</span></summary>
      <div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 mt-3">
        <label class="text-zinc-400">Search effort <select id="strategyPreset" class="ml-1 bg-black/40 border border-white/10 text-zinc-100 text-[12px] px-2 py-1.5 rounded-lg">${presetOpts}</select></label>
        <label class="text-zinc-400">Max market-value sacrifice <input id="cMaxSac" type="number" min="0" step="50" placeholder="no limit" value="${c.maxMarketValueSacrifice != null ? esc(c.maxMarketValueSacrifice) : ''}" class="ml-1 w-24 bg-black/40 border border-white/10 text-zinc-100 text-[12px] px-2 py-1 rounded-lg"></label>
        <label class="text-zinc-400">Min lineup improvement (PPG) <input id="cMinLineup" type="number" min="0" step="0.1" placeholder="0" value="${c.minLineupImprovement != null ? esc(c.minLineupImprovement) : ''}" class="ml-1 w-20 bg-black/40 border border-white/10 text-zinc-100 text-[12px] px-2 py-1 rounded-lg"></label>
        <label class="text-zinc-400">Max assets in a package <input id="cMaxAssets" type="number" min="2" max="6" step="1" placeholder="no limit" value="${c.maxTotalAssets != null ? esc(c.maxTotalAssets) : ''}" class="ml-1 w-20 bg-black/40 border border-white/10 text-zinc-100 text-[12px] px-2 py-1 rounded-lg"></label>
        <label class="text-zinc-400">Protect pick years <input id="cProtectYears" type="text" placeholder="2027, 2028" value="${esc((c.protectPickYears || []).join(', '))}" class="ml-1 w-28 bg-black/40 border border-white/10 text-zinc-100 text-[12px] px-2 py-1 rounded-lg"></label>
        <label class="text-zinc-400">Protect pick rounds <input id="cProtectRounds" type="text" placeholder="1, 2" value="${esc((c.protectPickRounds || []).join(', '))}" class="ml-1 w-20 bg-black/40 border border-white/10 text-zinc-100 text-[12px] px-2 py-1 rounded-lg"></label>
        <label class="text-zinc-400 inline-flex items-center gap-1.5"><input id="cPreserveDepth" type="checkbox" ${c.preserveDepth ? 'checked' : ''}> Preserve positional depth</label>
        <div class="text-zinc-400">Target positions: ${['QB','RB','WR','TE'].map(pos => `<label class="inline-flex items-center gap-1 mr-2"><input type="checkbox" data-constraint-target-position value="${pos}" ${targPos.has(pos) ? 'checked' : ''}>${pos}</label>`).join('')}</div>
      </div>
      <div class="grid md:grid-cols-2 gap-3 mt-3"><div><div class="text-[11px] uppercase tracking-wider text-zinc-500 mb-1">Protect my players (never send)</div><div class="max-h-28 overflow-y-auto">${list(my, 'protect')}</div></div><div><div class="text-[11px] uppercase tracking-wider text-zinc-500 mb-1">Target partner players (must acquire one)</div><div class="max-h-28 overflow-y-auto">${list(pa, 'target')}</div></div></div>
      <p class="text-[11px] text-zinc-500 mt-2">Fast and thorough searches are both bounded; thorough searches more candidates and is never presented as globally optimal unless the small package space is fully enumerated. No acceptance probability is produced.</p>
    </details>`;
  }
  function parseList(v) { return String(v || '').split(/[\s,]+/).map(x => x.trim()).filter(Boolean); }
  function collectConstraints() {
    const q = id => document.getElementById(id);
    const checked = sel => [...document.querySelectorAll(sel)].filter(x => x.checked).map(x => x.value);
    const num = id => { const el = q(id); if (!el || el.value === '') return null; const n = Number(el.value); return Number.isFinite(n) && n >= 0 ? n : null; };
    const c = {
      protectPlayerKeys: checked('[data-constraint-protect-player]'),
      targetPlayerKeys: checked('[data-constraint-target-player]'),
      targetPositions: checked('[data-constraint-target-position]'),
      protectPickYears: parseList(q('cProtectYears') && q('cProtectYears').value).map(Number).filter(Number.isFinite),
      protectPickRounds: parseList(q('cProtectRounds') && q('cProtectRounds').value).map(Number).filter(Number.isFinite),
      maxMarketValueSacrifice: num('cMaxSac'), minLineupImprovement: num('cMinLineup'),
      maxTotalAssets: (() => { const n = num('cMaxAssets'); return n != null && n >= 2 ? Math.round(n) : null; })(),
      preserveDepth: !!(q('cPreserveDepth') && q('cPreserveDepth').checked), requireKnownValuations: true
    };
    UI.constraints = c;
    const preset = q('strategyPreset'); if (preset) UI.searchPreset = preset.value || 'balanced';
    return c;
  }
  function setAdvancedOpen(open) { UI.advancedOpen = !!open; }

  function renderTradeLab() {
    const Sx = S(); const host = ensureHost(); if (!host) return; const ts = getTeams(); const me = myTeam(); const sc = ensureScenario();
    if (!Sx || !ts.length || !me || !sc) { host.classList.add('hidden'); return; }
    host.classList.remove('hidden');
    const myAssess = Sx.assessTeam(me, ts, { ...opts(), slots: getSlots(), league: getLeague(), objective: UI.objective || undefined });
    const partners = partnerChoices(); if (!UI.partnerId || !partners.some(p => String(p.id) === String(UI.partnerId))) UI.partnerId = defaultPartner();
    const a = myAssess.assessment; const sel = UI.objective || '';
    const b = document.getElementById('strategyLabBody'); if (!b) return;
    const partnerSelect = partners.map(p => `<option value="${esc(p.id)}" ${String(p.id) === String(UI.partnerId) ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
    const objSelect = `<option value="">Engine assessment${a.recommendedObjective ? ` (${esc(Sx.OBJECTIVES[a.recommendedObjective].label)})` : ''}</option>` + Object.entries(Sx.OBJECTIVES).map(([id, o]) => `<option value="${id}" ${sel === id ? 'selected' : ''}>${esc(o.label)}</option>`).join('');
    b.innerHTML =
      `<div class="grid md:grid-cols-2 gap-3 mb-4">${metricsLine(myAssess.metrics || null, 'My franchise metrics')}<div class="rounded-lg border border-white/10 bg-black/20 p-3 text-[12px]"><div class="text-[11px] uppercase tracking-wider text-zinc-500">Engine assessment</div><p class="mt-1"><strong class="text-zinc-100">${esc(Sx.OBJECTIVES[a.recommendedObjective].label)}</strong> <span class="text-zinc-400">· league lineup rank ${myAssess.leagueContext ? myAssess.leagueContext.rank + ' of ' + myAssess.leagueContext.teamCount : '—'}</span></p><p class="text-zinc-400 mt-1">${esc((a.rationale || []).join(' '))}</p><p class="text-[11px] text-zinc-500 mt-1">Separate from the objective you select below. Relative to this league's actual teams; not based on win-loss record alone.</p></div></div>
      <div class="flex flex-wrap items-end gap-2 mb-3"><label class="text-[12px] text-zinc-400">Objective <select id="strategyObjective" onchange="VaultStrategyUI.setObjective(this.value)" class="ml-1 bg-black/40 border border-white/10 text-zinc-100 text-[12px] px-2 py-1.5 rounded-lg">${objSelect}</select></label><label class="text-[12px] text-zinc-400">Partner <select id="strategyPartner" onchange="VaultStrategyUI.setPartner(this.value)" class="ml-1 bg-black/40 border border-white/10 text-zinc-100 text-[12px] px-2 py-1.5 rounded-lg max-w-[220px]">${partnerSelect || '<option value="">No eligible partner</option>'}</select></label><button type="button" onclick="VaultStrategyUI.optimize()" class="text-[12px] px-3 py-2 rounded-lg btn-gold-solid text-[12px]">Optimize with partner</button><button type="button" onclick="VaultStrategyUI.scanPartners()" class="text-[12px] px-3 py-2 rounded-lg border border-white/15 text-zinc-200 hover:bg-white/5">Scan all partners</button>${UI.optimizing ? '<button type="button" onclick="VaultStrategyUI.cancelOptimizer()" class="text-[12px] px-3 py-2 rounded-lg border border-rose-400/40 text-rose-200 hover:bg-white/5">Cancel search</button>' : ''}<span class="text-[11px] text-zinc-500">Bounded search · provisional policy weights, not probabilities</span></div>
      ${constraintsPanel(sc)}
      <div id="strategyJobStatus" class="text-[11px] text-amber-200/90 mb-2" role="status">${UI.optimizing ? 'Searching…' : ''}</div>
      <div id="strategyOptResult">${renderOptResult()}</div>
      <div id="strategyPartnerResult">${renderPartnerResult()}</div>
      <div id="strategyScenario">${renderScenario()}</div>
      <details class="mt-4 text-[11px] text-zinc-500"><summary class="cursor-pointer text-zinc-400">Method and limitations</summary><p class="mt-1">Policy weights are transparent preferences, not calibrated predictions. Opposing-manager willingness is unknown; a measured partner fit is not acceptance. Missing values remain unknown. Scenario projections use the shared deterministic Vault contention-window model and the existing lineup math; no new probability is published. This workspace never executes or submits a league transaction.</p></details>`;
    bindScenarioForm();
  }

  function candidateButtons(kind, idx, label) {
    return `<div class="flex flex-wrap gap-1.5 mt-1"><button type="button" onclick="VaultStrategyUI.loadCandidate('${kind}',${idx})" class="text-[11px] px-2.5 py-1.5 rounded border border-white/15 text-zinc-200 hover:bg-white/5">${esc(label || 'Load in calculator')}</button><button type="button" onclick="VaultStrategyUI.addCandidate('${kind}',${idx})" class="text-[11px] px-2.5 py-1.5 rounded border border-white/15 text-emerald-300 hover:bg-white/5">Add to scenario</button></div>`;
  }
  function assetNames(list) { return (list || []).map(x => esc(x.name || x.key)).join(', ') || 'nothing'; }
  function partnerDisclosureLine(p) {
    if (!p || !(p.benefitComponents || p.costComponents || p.measuredBenefit != null || p.knownSubtotal || p.evidenceComplete === false)) return '';
    const fmt = list => (list || []).slice(0, 4).map(x => esc(x.component.replace(/([A-Z])/g, ' $1').toLowerCase()) + ' ' + signed(x.value, 2)).join(', ') || 'none measured';
    const incomplete = p.evidenceComplete === false || p.knownSubtotal === true;
    return `<div class="text-[11px] text-zinc-500 mt-0.5">Partner benefit components: ${fmt(p.benefitComponents)} · cost components: ${fmt(p.costComponents)}${incomplete ? ' · <span class="text-amber-300">partner-impact-incomplete: known measured subtotal only; full partner fit is unknown, not zero</span>' : ''}${p.damagesPartner ? ' · <span class="text-amber-300">measured partner cost</span>' : ''}</div>`;
  }
  function decisionLine(c) {
    const d = c.decision || null;
    const p = c.partner || {};
    const label = c.twoSidedLabel || (d && d.twoSidedLabel) || p.twoSidedLabel || '';
    const note = (d && d.twoSidedNote) || '';
    if (!label && !note) return '';
    const mp = d && d.marketPrice;
    const price = mp && mp.complete
      ? `Market price (separate from utility): send ${int(mp.giveValue)} · receive ${int(mp.getValue)} · net ${signed(mp.netValue, 0)}`
      : (mp ? 'Market price: incomplete on unknown values; unknown is not free' : '');
    return `<div class="text-[11px] text-zinc-300 mt-1"><span class="inline-block rounded border border-amber-300/25 bg-amber-300/5 px-1.5 py-0.5 text-amber-200/90">${esc(label || 'Two-sided decision')}</span>${note ? ' ' + esc(note) : ''}</div>${price ? `<div class="text-[11px] text-zinc-500 mt-0.5">${esc(price)}</div>` : ''}`;
  }
  function candidateRow(c, kind, idx) {
    const o = c.outcome || {}; const p = c.partner || {};
    const partnerLabel = p.utility != null ? signed(p.utility, 2) : (p.evidenceComplete === false || p.knownSubtotal ? '— (incomplete)' : '—');
    return `<div class="rounded-lg border border-white/10 bg-black/20 p-2.5 text-[12px]"><div class="flex flex-wrap justify-between gap-2"><div><span class="text-zinc-500">Send</span> ${assetNames(c.give)} <span class="text-zinc-500">· Receive</span> ${assetNames(c.get)}</div><div class="mono text-zinc-100">${signed(c.utility ?? c.objectiveUtility, 2)}</div></div><div class="text-[11px] text-zinc-400 mt-1">Lineup ${signed(o.lineupDelta, 2)} PPG · depth ${signed(o.depthDelta, 2)} · future ${signed(o.futureDelta, 2)} · picks ${signed(o.capitalDelta, 0)} · age ${signed(o.youthDelta, 2)} · partner measured net ${partnerLabel}${p.classification ? ' (' + esc(p.classification.replace(/-/g, ' ')) + ')' : ''}${c.tags && c.tags.length ? ' · ' + esc(c.tags.slice(0, 3).join(', ')) : ''}</div>${decisionLine(c)}${partnerDisclosureLine(p)}${candidateButtons(kind, idx)}</div>`;
  }
  function renderOptResult() {
    const o = UI.lastOpt; if (!o) return '';
    const allAlts = o.alternatives || [];
    const alts = allAlts.slice(0, 5);
    const moreAlts = allAlts.slice(5);
    const rec = o.recommendation || {};
    const sens = o.sensitivity || null;
    const sensHtml = sens ? (sens.recommendationStable
      ? `<p class="text-[11px] text-zinc-500 mt-1" data-sensitivity="stable">Provisional policy sensitivity: the top choice stays first when any one policy weight moves ±25%. This is a policy stress test, not a probability.</p>`
      : `<p class="text-[11px] text-amber-200/90 mt-1" data-sensitivity="unstable"><strong>Provisional policy sensitivity:</strong> moving ${esc((sens.changedWeights || []).join(', ') || 'a policy weight')} by 25% changes the top choice. Compare alternatives rather than treating this as definitive.</p>`) : '';
    const recDecision = rec.twoSidedLabel ? `<div class="text-[11px] text-zinc-300 mt-1"><span class="inline-block rounded border border-amber-300/25 bg-amber-300/5 px-1.5 py-0.5 text-amber-200/90">${esc(rec.twoSidedLabel)}</span></div>` : '';
    const recPartner = rec.partnerDisclosure ? partnerDisclosureLine({ ...rec.partnerDisclosure, damagesPartner: rec.twoSidedCategory === 'benefits-you-partner-unfavorable' }) : '';
    return `<section class="mb-4 rounded-xl border border-white/10 p-3" aria-label="Optimizer result"><div class="flex flex-wrap items-center justify-between gap-2"><h3 class="text-[14px] font-semibold">Trade optimizer · ${esc(o.objective.label)}</h3><span class="text-[11px] text-zinc-500">${o.search.evaluations} evaluated · ${o.search.runtimeMs} ms · ${esc(o.search.searchPresetLabel || o.search.searchPreset || '')}${o.search.cancelled ? ' · cancelled' : (o.search.truncated ? ' · truncated (' + esc(o.search.truncationReason || 'limit') + ')' : '')} · ${o.search.searchComplete ? 'complete search' : 'incomplete search; no global optimality claimed'} · ${o.search.validCandidates} legal packages</span></div><p class="text-[12px] text-zinc-300 mt-1"><strong>${rec.action === 'trade' ? 'Recommended next step' : 'Do nothing'}:</strong> ${esc(rec.rationale || '')} <span class="text-[11px] text-zinc-500">Acceptance not assumed.</span></p>${recDecision}${recPartner}${sensHtml}${o.proposed && o.proposed.valid ? `<div class="mt-2"><div class="text-[11px] uppercase tracking-wider text-zinc-500">Your proposed package</div>${candidateRow(o.proposed, 'proposed', 0)}</div>` : (o.proposed && o.proposed.valid === false ? `<p class="text-[12px] text-rose-300 mt-2">Current selection is not a legal trade${(o.proposed.errors || []).length ? ': ' + esc(o.proposed.errors.map(e => e.message).join(' ')) : ''}</p>` : '')}<div class="mt-2 flex flex-wrap gap-2 text-[12px]"><span class="text-zinc-400">Do nothing: <span class="mono text-zinc-200">Pareto ${o.pareto.doNothingParetoEfficient ? 'efficient' : 'dominated'}</span></span><span class="text-zinc-500">· ${o.pareto.frontierCount} Pareto-efficient · ${o.pareto.dominatedCount} dominated (${esc((o.pareto.dimensions || []).join(', '))})</span></div>${alts.length ? `<div class="grid gap-2 mt-2">${alts.map((c, i) => candidateRow(c, 'alt', i)).join('')}</div>` : '<p class="text-[12px] text-zinc-500 mt-2">No legal trade alternative found inside the bounds. Doing nothing remains valid.</p>'}${moreAlts.length ? `<details class="mt-2 text-[11px] text-zinc-400"><summary class="cursor-pointer">Show ${moreAlts.length} more measured alternatives</summary><div class="grid gap-2 mt-2">${moreAlts.map((c, i) => candidateRow(c, 'alt', i + 5)).join('')}</div></details>` : ''}<details class="mt-2 text-[11px] text-zinc-400"><summary class="cursor-pointer">Limits and policy basis</summary><p class="mt-1">${esc((o.limitations || []).join(' '))}</p></details><p class="text-[11px] text-zinc-500 mt-1">Search bounds: ${o.search.limits.maxEvaluations} evaluations or ${o.search.limits.deadlineMs} ms, up to ${o.search.limits.maxPerSide} assets per side. Candidate types: proposed, lower-cost, remove-compensation, substitute, comparable-cheaper, consolidation, multi-need, retain picks, veteran to capital, protect depth, sell depreciating, acquire undervalued.</p></section>`;
  }
  function renderPartnerResult() {
    const p = UI.lastPartners; if (!p) return '';
    const rows = (p.partners || []).map((x, i) => `<details class="rounded-lg border border-white/10 bg-black/20 p-2.5 text-[12px]" ${i === 0 ? 'open' : ''}><summary class="cursor-pointer flex flex-wrap justify-between gap-2"><span class="text-zinc-100">${esc(x.teamName)}</span><span class="text-zinc-400">${esc(x.compatibility.band.replace(/-/g, ' '))} · score ${num(x.compatibility.score, 1)}${x.packages.some(k => k.mutual) ? ' · <span class="text-emerald-300">mutual package</span>' : ''}</span></summary><p class="text-[11px] text-zinc-400 mt-1">${esc((x.compatibility.reasons || []).join(' '))} Willingness unknown.</p><div class="text-[11px] text-zinc-500 mt-1">Needs: ${(x.mutualNeeds.iReceive || []).join(', ') || '—'} · They need from you: ${(x.mutualNeeds.theyReceive || []).join(', ') || '—'}</div>${(x.packages || []).map((k, j) => `<div class="mt-2">${candidateRow({ give: k.give, get: k.get, utility: k.objectiveUtility, outcome: k.outcome, decision: k.decision, twoSidedLabel: k.twoSidedLabel, partner: { utility: k.partnerUtility, classification: k.partnerImpact, measuredBenefit: k.measuredPartnerBenefit, evidenceComplete: k.partnerEvidenceComplete, knownSubtotal: k.partnerKnownSubtotal, benefitComponents: k.partnerBenefitComponents, costComponents: k.partnerCostComponents, twoSidedLabel: k.twoSidedLabel }, tags: [k.mutual ? 'mutual measured package' : k.tag] }, 'partner:' + i + ':' + j, 0)}</div>`).join('') || '<p class="text-[11px] text-zinc-500 mt-1">No measured package found inside the bounded partner search; a partner with incomplete evidence is not evidence of no fit.</p>'}</details>`).join('');
    return `<section class="mb-4 rounded-xl border border-white/10 p-3" aria-label="League-wide partner intelligence"><div class="flex flex-wrap items-center justify-between gap-2"><h3 class="text-[14px] font-semibold">League-wide partner scan</h3><span class="text-[11px] text-zinc-500">${p.summary.eligibleFranchisesEvaluated} eligible · ${p.summary.excluded} excluded · ${p.summary.withMutualPackages} with a mutual package · ${p.search.evaluations} evaluations · ${p.search.runtimeMs} ms${p.search.truncated ? ' · truncated' : ''}</span></div><p class="text-[11px] text-zinc-400 mt-1">Every eligible franchise is assessed. Compatibility is measured from roster shape only; willingness to trade is unknown for every manager.</p><div class="grid gap-2 mt-2">${rows || '<p class="text-[12px] text-zinc-500">No eligible franchises.</p>'}</div><p class="text-[11px] text-zinc-500 mt-2">${esc(p.search.truncated ? 'Package evaluation hit its budget; untested partners/packages are not evidence of no fit.' : 'Package searches completed inside the stated budget.')}</p></section>`;
  }
  function scenarioSteps() { return (UI.scenario ? UI.scenario.steps : []).map(s => ({ teamAId: s.teamAId, teamBId: s.teamBId, give: Array.isArray(s.giveAKeys) ? s.giveAKeys : [], get: Array.isArray(s.giveBKeys) ? s.giveBKeys : [] })); }
  function renderScenario() {
    const Sx = S(); const sc = UI.scenario;
    if (!Sx || !sc) return '';
    const scTeams = sc.teams;
    const ev = Sx.evaluateScenario(sc);
    const myId = UI.myId; const myNorm = scTeams.find(t => String(t.rosterId) === String(myId));
    if (!UI.sel.partnerId || !scTeams.some(t => String(t.rosterId) === String(UI.sel.partnerId) && String(t.rosterId) !== String(myId))) UI.sel.partnerId = defaultPartner();
    const partnerTeam = scTeams.find(t => String(t.rosterId) === String(UI.sel.partnerId));
    const mineAssets = normAssetList(myNorm), theirAssets = normAssetList(partnerTeam);
    const checks = (list, side) => list.map(a => `<label class="inline-flex items-center gap-1.5 mr-3 mb-1 py-1.5"><input type="checkbox" data-sc-asset="${side}" value="${esc(a.key)}" ${UI.sel[side].has(a.key) ? 'checked' : ''} onchange="VaultStrategyUI.toggleAsset('${side}',this.value,this.checked)"><span class="text-zinc-200">${esc(a.name)}</span><span class="text-zinc-500">${a.pos !== 'PICK' ? esc(a.pos) + ' · ' + num(a.ppg, 1) + ' PPG · ' : ''}${int(a.value)}</span></label>`).join('') || '<span class="text-zinc-500">No assets</span>';
    const partnerOpts = scTeams.filter(t => String(t.rosterId) !== String(myId)).map(t => `<option value="${esc(t.rosterId)}" ${String(t.rosterId) === String(UI.sel.partnerId) ? 'selected' : ''}>${esc(t.teamName || ('Team ' + t.rosterId))}</option>`).join('');
    const savedOpts = UI.saved.map((s, i) => `<option value="${i}">${esc(s.label || ('Scenario ' + (i + 1)))} (${(s.steps || []).length} trades)</option>`).join('');
    let evHtml = '';
    if (ev && ev.status !== 'unavailable') {
      const m = ev.current.metrics, d = ev.delta;
      const ch = ev.lineupChanges || { changedSlots: [], rows: [] };
      evHtml = `<div class="grid md:grid-cols-2 gap-3 mt-3">${metricsLine(ev.baseline.metrics, 'Keep current roster (baseline)')}${metricsLine(m, 'Scenario · ' + ev.steps + ' hypothetical trade' + (ev.steps === 1 ? '' : 's'))}</div>
        <div class="grid sm:grid-cols-4 gap-2 mt-3 text-[12px]"><div class="rounded-lg border border-white/10 p-2"><div class="text-zinc-500 text-[11px]">Lineup delta</div><div class="mono text-[15px]">${signed(d.lineupPpg, 2)} PPG</div></div><div class="rounded-lg border border-white/10 p-2"><div class="text-zinc-500 text-[11px]">Future production delta</div><div class="mono text-[15px]">${signed(d.futureProduction, 2)}</div></div><div class="rounded-lg border border-white/10 p-2"><div class="text-zinc-500 text-[11px]">Known draft capital delta</div><div class="mono text-[15px]">${signed(d.capitalKnownValue, 0)}</div></div><div class="rounded-lg border border-white/10 p-2"><div class="text-zinc-500 text-[11px]">Market value delta</div><div class="mono text-[15px]">${signed(d.marketValue, 0)}</div></div></div>
        <div class="grid md:grid-cols-2 gap-3 mt-3 text-[12px]"><div><div class="text-[11px] uppercase tracking-wider text-zinc-500">Legal starting lineup changes</div>${ch.changedSlots.length ? `<ul class="mt-1 space-y-1">${ch.changedSlots.map(r => `<li><span class="text-zinc-500">${esc(r.slotKey || r.slot)}:</span> ${esc(r.before ? (r.before.name || r.before.id) : 'empty')} <span class="text-zinc-500">→</span> <span class="text-zinc-100">${esc(r.after ? (r.after.name || r.after.id) : 'empty')}</span></li>`).join('')}</ul>` : '<p class="text-zinc-500 mt-1">No starting-slot change.</p>'}${ev.lineupChanges.legalAfter === false ? '<p class="text-amber-300 mt-1">Scenario lineup has an unfilled slot; the shared lineup model shows it explicitly.</p>' : (ev.lineupChanges.legalAfter === null ? '<p class="text-amber-300 mt-1">Scenario lineup coverage is unknown; no legality is assumed.</p>' : '')}</div><div><div class="text-[11px] uppercase tracking-wider text-zinc-500">Needs and unresolved rights</div><p class="mt-1">Needs before: <span class="text-zinc-200">${(ev.needs.before || []).join(', ') || 'none'}</span> → after: <span class="text-zinc-200">${(ev.needs.after || []).join(', ') || 'none'}</span></p><p class="text-zinc-400 mt-1">${(ev.unresolvedFutureDraftRights || []).length} unresolved future pick right(s) listed — never treated as zero.</p><p class="text-zinc-400 mt-1">Other teams changed: ${(ev.allTeams || []).filter(t => t.changed).map(t => esc(t.teamName) + ' (' + signed(t.lineupDelta, 2) + ' PPG)').join(', ') || 'none'}.</p></div></div>
        <details class="mt-2 text-[11px] text-zinc-400"><summary class="cursor-pointer">Scenario limitations and trade log</summary><p class="mt-1">${esc((ev.limitations || []).join(' '))}</p>${(ev.trades || []).map((t, i) => `<p class="mt-1">Step ${i + 1}: send ${assetNames(t.giveA)} · receive ${assetNames(t.giveB)}</p>`).join('')}</details>`;
    }
    return `<section class="rounded-xl border border-white/10 p-3" aria-label="Franchise scenario simulator"><div class="flex flex-wrap items-center justify-between gap-2"><h3 class="text-[14px] font-semibold">Scenario workspace <span class="text-[11px] font-normal text-zinc-500">· hypothetical copy only</span></h3><div class="flex flex-wrap gap-1.5"><button type="button" onclick="VaultStrategyUI.applyCalculatorOffer()" class="text-[11px] px-2.5 py-1.5 rounded border border-white/15 text-zinc-200 hover:bg-white/5">Apply current calculator offer</button><button type="button" onclick="VaultStrategyUI.undo()" class="text-[11px] px-2.5 py-1.5 rounded border border-white/15 text-zinc-200 hover:bg-white/5" ${sc.steps.length ? '' : 'disabled'}>Undo</button><button type="button" onclick="VaultStrategyUI.reset()" class="text-[11px] px-2.5 py-1.5 rounded border border-white/15 text-zinc-300 hover:bg-white/5" ${sc.steps.length ? '' : 'disabled'}>Reset</button></div></div>
      <p class="text-[11px] text-zinc-400 mt-1">Model multiple sequential trades and compare with keeping the current roster. Duplicate assets, illegal ownership and invalid pick movement are rejected by the shared validator. The real Sleeper roster is never modified.</p>
      ${UI.message ? `<p class="text-[12px] ${/rejected|invalid|cannot|not /i.test(UI.message) ? 'text-rose-300' : 'text-emerald-300'} mt-2" role="status">${esc(UI.message)}</p>` : ''}
      <details class="mt-2 rounded-lg border border-white/10 bg-black/20 p-2.5" ${sc.steps.length ? '' : 'open'}><summary class="cursor-pointer text-[12px] text-zinc-200">Build a hypothetical trade</summary>
        <div class="mt-2 text-[12px]"><label class="text-zinc-400">Partner <select id="scPartner" onchange="VaultStrategyUI.setScenarioPartner(this.value)" class="ml-1 bg-black/40 border border-white/10 text-zinc-100 text-[12px] px-2 py-1 rounded-lg">${partnerOpts}</select></label></div>
        <div class="grid md:grid-cols-2 gap-3 mt-2 text-[12px]"><div><div class="text-[11px] uppercase tracking-wider text-zinc-500 mb-1">You send</div><div class="max-h-40 overflow-y-auto">${checks(mineAssets, 'give')}</div></div><div><div class="text-[11px] uppercase tracking-wider text-zinc-500 mb-1">You receive</div><div class="max-h-40 overflow-y-auto">${checks(theirAssets, 'get')}</div></div></div>
        <button type="button" onclick="VaultStrategyUI.applyForm()" class="mt-2 text-[12px] px-3 py-1.5 rounded-lg btn-gold-solid text-[12px]">Apply hypothetical trade</button>
      </details>
      ${evHtml}
      <div class="mt-3 pt-3 border-t border-white/10"><div class="text-[11px] uppercase tracking-wider text-zinc-500">Save / switch scenarios</div><div class="flex flex-wrap items-center gap-2 mt-1"><input id="scenarioName" type="text" maxlength="40" placeholder="Scenario name" aria-label="Scenario name" class="bg-black/40 border border-white/10 text-zinc-100 text-[12px] px-2 py-1.5 rounded-lg w-40"><button type="button" onclick="VaultStrategyUI.saveScenario()" class="text-[11px] px-2.5 py-1.5 rounded border border-white/15 text-zinc-200 hover:bg-white/5">Save current</button>${UI.saved.length ? `<select id="savedScenarioSelect" aria-label="Saved scenarios" class="bg-black/40 border border-white/10 text-zinc-100 text-[12px] px-2 py-1.5 rounded-lg">${savedOpts}</select><button type="button" onclick="VaultStrategyUI.loadSavedScenario()" class="text-[11px] px-2.5 py-1.5 rounded border border-white/15 text-zinc-200 hover:bg-white/5">Load</button><button type="button" onclick="VaultStrategyUI.deleteSavedScenario()" class="text-[11px] px-2.5 py-1.5 rounded border border-white/15 text-rose-300 hover:bg-white/5">Delete</button>` : ''}</div>${UI.saved.length ? `<p class="text-[12px] text-zinc-300 mt-2">${savedComparison()}</p>` : ''}<p class="text-[11px] text-zinc-500 mt-1">Saved scenarios stay in this browser only and store trade steps, not Sleuth/Sleeper changes.</p></div></section>`;
  }
  function bindScenarioForm() { /* checkboxes use inline handlers; no extra listeners */ }
  function savedComparison() {
    const Sx = S(); if (!Sx || !UI.scenario) return '';
    const rows = [];
    try {
      const base = Sx.replayScenario({ teams: getTeams(), slots: getSlots(), league: getLeague(), myRosterId: UI.myId, options: opts(), steps: [] }); const baseEv = Sx.evaluateScenario(base);
      if (baseEv) rows.push({ label: 'Keep roster', lineup: baseEv.current.metrics.lineupPpg, delta: 0, capital: baseEv.current.metrics.capital.knownValue });
      for (const s of UI.saved) { const v = Sx.validateSavedScenario(s, { teams: getTeams(), slots: getSlots(), league: getLeague(), options: opts() }); if (!v.valid) continue; const sc = Sx.replayScenario({ teams: getTeams(), slots: getSlots(), league: getLeague(), myRosterId: UI.myId, options: opts(), steps: s.steps, sourceRevision: s.sourceRevision, requireSourceRevision: true }); if (sc.replayError) continue; const ev = Sx.evaluateScenario(sc); if (ev && ev.status !== 'unavailable') rows.push({ label: s.label || 'Saved', lineup: ev.current.metrics.lineupPpg, delta: ev.delta.lineupPpg, capital: ev.current.metrics.capital.knownValue }); }
      const cur = Sx.evaluateScenario(UI.scenario); if (cur && cur.steps && cur.status !== 'unavailable') rows.push({ label: 'Current', lineup: cur.current.metrics.lineupPpg, delta: cur.delta.lineupPpg, capital: cur.current.metrics.capital.knownValue });
    } catch {}
    return rows.map(r => `<span class="inline-block mr-3">${esc(r.label)}: <span class="mono">${num(r.lineup)} PPG (${signed(r.delta, 2)})</span>, picks ${int(r.capital)}</span>`).join(' · ');
  }

  function refresh() { try { renderTradeLab(); } catch (e) { console.warn('Strategy lab unavailable', e); const b = document.getElementById('strategyLabBody'); if (b) b.innerHTML = `<p class="text-[12px] text-rose-300">Strategy lab could not render: ${esc(e.message || e)}</p>`; } }
  function setObjective(v) { UI.objective = v || ''; UI.lastOpt = null; refresh(); }
  function setPartner(v) { UI.partnerId = String(v || ''); UI.lastOpt = null; refresh(); }
  function setScenarioPartner(v) { UI.sel.partnerId = String(v || ''); UI.sel.give = new Set(); UI.sel.get = new Set(); UI.message = ''; refresh(); }
  function toggleAsset(side, key, on) { if (side !== 'give' && side !== 'get') return; if (on) UI.sel[side].add(key); else UI.sel[side].delete(key); }
  function setJobStatus(msg) { const el = document.getElementById('strategyJobStatus'); if (el) el.textContent = msg; }
  function optimize() {
    const Sx = S(); const sc = ensureScenario(); if (!Sx || !sc) return;
    const me = myTeam(); if (!me) return;
    const partner = UI.partnerId || defaultPartner(); if (!partner) return;
    if (UI.job) { UI.job.cancel(); UI.job = null; }
    collectConstraints();
    let proposed = null;
    try { const b = (typeof teamOf === 'function') ? teamOf('B') : null; if (b && String(b.rosterId) === String(partner) && typeof selectedA !== 'undefined' && typeof selectedB !== 'undefined' && (selectedA.size || selectedB.size)) proposed = { give: [...selectedA], get: [...selectedB] }; } catch {}
    const preset = (Sx.SEARCH_PRESETS && Sx.SEARCH_PRESETS[UI.searchPreset]) || { id: 'balanced', maxEvaluations: 240, deadlineMs: 350 };
    let job;
    try {
      job = Sx.createOptimizerJob({ teams: sc.teams, slots: getSlots(), league: getLeague(), myRosterId: me.rosterId, partnerRosterId: partner, objective: UI.objective || undefined, proposed: proposed || undefined, searchPreset: preset.id, options: { ...opts(), constraints: UI.constraints, searchPreset: preset.id, maxEvaluations: preset.maxEvaluations, deadlineMs: preset.deadlineMs } });
    } catch (e) { UI.message = 'Optimizer error: ' + (e.message || e); refresh(); return; }
    UI.job = job; UI.optimizing = true; UI.lastOpt = null; UI.message = '';
    refresh();
    setJobStatus('Searching with ' + preset.label + '…');
    const finish = () => {
      if (UI.job !== job) return;
      const res = job.result(); UI.optimizing = false; UI.job = null;
      if (res && res.search && res.search.cancelled) { UI.lastOpt = res; UI.message = 'Optimizer search cancelled; no partial recommendation is ranked.'; }
      else if (res) { UI.lastOpt = res; UI.lastCalc = { partnerId: partner, give: (res.proposed && res.proposed.valid ? res.proposed.give : []), get: (res.proposed && res.proposed.valid ? res.proposed.get : []) }; }
      refresh();
    };
    const tick = () => {
      if (UI.job !== job) return;
      let p;
      try { p = job.step({ maxMs: 8, maxEvaluations: 30 }); } catch (e) { UI.optimizing = false; UI.job = null; UI.message = 'Optimizer error: ' + (e.message || e); refresh(); return; }
      setJobStatus(`Searching with ${preset.label}… ${p.evaluations}/${preset.maxEvaluations} evaluated · ${p.validCandidates} legal packages${p.done ? '' : ' · UI remains responsive'}`);
      if (p.done) finish(); else setTimeout(tick, 0);
    };
    setTimeout(tick, 0);
  }
  function cancelOptimizer() { if (!UI.job) return; UI.job.cancel(); setJobStatus('Cancelling search…'); }
  function scanPartners() {
    const Sx = S(); const sc = ensureScenario(); if (!Sx || !sc) return; const me = myTeam(); if (!me) return;
    try { UI.lastPartners = Sx.partnerIntelligence({ teams: sc.teams, slots: getSlots(), league: getLeague(), myRosterId: me.rosterId, objective: UI.objective || undefined, options: { ...opts(), deadlineMs: 500, maxPartnerEvaluations: 48 } }); }
    catch (e) { UI.message = 'Partner scan error: ' + (e.message || e); UI.lastPartners = null; }
    refresh();
  }
  function getCandidate(kind, idx) {
    if (kind === 'proposed') return UI.lastOpt && UI.lastOpt.proposed && UI.lastOpt.proposed.valid ? UI.lastOpt.proposed : null;
    if (kind === 'alt') return UI.lastOpt && UI.lastOpt.alternatives ? UI.lastOpt.alternatives[idx] : null;
    if (String(kind).indexOf('partner:') === 0) {
      const parts = kind.split(':'); const p = UI.lastPartners && UI.lastPartners.partners[Number(parts[1])]; return p && p.packages ? p.packages[Number(parts[2] || 0)] : null;
    }
    return null;
  }
  function candidatePartnerId(kind, idx) {
    if (String(kind).indexOf('partner:') === 0) { const parts = kind.split(':'); const p = UI.lastPartners && UI.lastPartners.partners[Number(parts[1])]; return p ? String(p.teamId) : ''; }
    return UI.lastOpt ? String(UI.lastOpt.partnerRosterId) : '';
  }
  function loadCandidate(kind, idx) {
    const c = getCandidate(kind, idx); if (!c) return; const partnerId = candidatePartnerId(kind, idx);
    const give = (c.give || []).map(a => a.key || legacyKey(a)); const get = (c.get || []).map(a => a.key || legacyKey(a));
    // Engine keys are accepted by the shared resolver; trade page legacy keys are used by negLoad.
    const giveLegacy = (c.give || []).map(legacyKey), getLegacy = (c.get || []).map(legacyKey);
    try {
      const selB = document.getElementById('teamB');
      if (selB && partnerId && selB.value !== String(partnerId)) { selB.value = String(partnerId); selB.onchange(); }
      if (typeof negLoad === 'function') negLoad(giveLegacy, getLegacy);
      else {
        const selB2 = document.getElementById('teamB');
        if (selB2) { selB2.value = String(partnerId); if (selB2.onchange) selB2.onchange(); }
      }
      UI.message = '';
      const bar = document.getElementById('tradeBar'); if (bar) bar.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) { UI.message = 'Could not load into calculator: ' + (e.message || e); refresh(); }
  }
  function addCandidate(kind, idx) {
    const c = getCandidate(kind, idx); if (!c) return; const partnerId = candidatePartnerId(kind, idx);
    applyTrade({ partnerId, give: (c.give || []).map(a => a.key || legacyKey(a)), get: (c.get || []).map(a => a.key || legacyKey(a)), label: kind === 'proposed' ? 'Proposed offer' : 'Suggested package' });
  }
  function applyTrade(t) {
    const Sx = S(); const sc = ensureScenario(); if (!Sx || !sc) return false;
    const res = Sx.applyScenarioTrade(sc, { teamAId: UI.myId, teamBId: t.partnerId, give: t.give, get: t.get });
    if (!res.ok) { UI.message = 'Trade rejected: ' + (res.errors || []).map(e => e.message || e.code).join(' '); refresh(); return false; }
    UI.message = `Added hypothetical trade: send ${(res.trade.giveA || []).map(a => a.name).join(', ')} · receive ${(res.trade.giveB || []).map(a => a.name).join(', ')}. Real roster unchanged.`;
    UI.sel.give = new Set(); UI.sel.get = new Set();
    refresh(); return true;
  }
  function applyForm() {
    if (!UI.sel.give.size || !UI.sel.get.size) { UI.message = 'Choose at least one asset from each side.'; refresh(); return; }
    applyTrade({ partnerId: UI.sel.partnerId, give: [...UI.sel.give], get: [...UI.sel.get] });
  }
  function applyCalculatorOffer() {
    try {
      const b = (typeof teamOf === 'function') ? teamOf('B') : null;
      if (!b) { UI.message = 'Pick a trade partner in the calculator first.'; refresh(); return; }
      if (!selectedA.size || !selectedB.size) { UI.message = 'Select at least one asset on each side in the calculator first.'; refresh(); return; }
      applyTrade({ partnerId: b.rosterId, give: [...selectedA], get: [...selectedB], label: 'Calculator offer' });
    } catch (e) { UI.message = 'Could not read calculator selection: ' + (e.message || e); refresh(); }
  }
  function undo() { const Sx = S(); if (!Sx || !UI.scenario) return; const r = Sx.undoScenario(UI.scenario); UI.message = r.ok ? 'Undid the last hypothetical trade.' : 'Nothing to undo.'; refresh(); }
  function reset() { const Sx = S(); if (!Sx || !UI.scenario) return; Sx.resetScenario(UI.scenario); UI.message = 'Scenario reset to the current roster.'; UI.sel.give = new Set(); UI.sel.get = new Set(); refresh(); }
  function saveScenario() {
    const Sx = S(); if (!UI.scenario || !Sx) return; if (!UI.scenario.steps.length) { UI.message = 'Add a hypothetical trade before saving a scenario.'; refresh(); return; }
    const input = document.getElementById('scenarioName'); const label = (input && input.value.trim()) || ('Scenario ' + (UI.saved.length + 1));
    const rec = { schemaVersion: Sx.limits && Sx.limits.savedScenarioSchema || 'vault-strategy-saved-scenario-v1', label: label.slice(0, 40), steps: scenarioSteps(), sourceRevision: UI.scenario.sourceRevision, savedAt: new Date().toISOString() };
    const check = Sx.validateSavedScenario(rec, { teams: getTeams(), slots: getSlots(), league: getLeague(), options: opts() });
    if (!check.valid) { UI.message = 'Cannot save scenario: ' + check.errors.map(e => e.message || e.code).join(' '); refresh(); return; }
    UI.saved = [rec, ...UI.saved.filter(s => s.label !== label)].slice(0, 12);
    persistSaved(); UI.message = `Saved scenario "${label.slice(0, 40)}" in this browser.`; refresh();
  }
  function loadSavedScenario() {
    const Sx = S(); const sel = document.getElementById('savedScenarioSelect'); const i = sel ? Number(sel.value) : 0; const s = UI.saved[i]; if (!s || !Sx) return;
    const check = Sx.validateSavedScenario(s, { teams: getTeams(), slots: getSlots(), league: getLeague(), options: opts() });
    if (!check.valid) { UI.scenario = Sx.createScenario({ teams: getTeams(), slots: getSlots(), league: getLeague(), myRosterId: UI.myId, options: opts() }); UI.message = 'Saved scenario rejected: ' + check.errors.map(e => e.message || e.code).join(' '); refresh(); return; }
    UI.scenario = Sx.replayScenario({ teams: getTeams(), slots: getSlots(), league: getLeague(), myRosterId: UI.myId, options: opts(), steps: s.steps, sourceRevision: s.sourceRevision, requireSourceRevision: true });
    if (UI.scenario.replayError) UI.message = 'Replay failed: ' + (UI.scenario.replayError.errors || []).map(e => e.message || e.code).join(' ');
    else { UI.message = `Loaded scenario "${s.label}" from its validated source revision.`; UI.sel.give = new Set(); UI.sel.get = new Set(); }
    refresh();
  }
  function deleteSavedScenario() { const sel = document.getElementById('savedScenarioSelect'); const i = sel ? Number(sel.value) : 0; if (UI.saved[i]) { UI.message = `Deleted saved scenario "${UI.saved[i].label}".`; UI.saved.splice(i, 1); persistSaved(); refresh(); } }

  /* ---------- Shared evidence / compact assessment helpers for other pages ---------- */
  function playerEvidenceHtml(r, ctx = {}) {
    const Sx = S(); if (!Sx || !r) return '';
    try {
      const e = Sx.playerEvidence({ pid: r.pid, name: r.player || r.name, pos: r.pos, age: r.age, value: r.value, ppg: r.ppg, healthyPpg: r.healthyPpg, vorp: r.vorp, yearsExp: r.yearsExp, out: r.out, bench: r.bench, gamesLeft: r.gamesLeft, weeksLeft: r.weeksLeft, injury: r.inj, seasonHistory: r.seasonHistory, trendSeries: r.trendSeries }, {
        currentSeason: ctx.currentSeason, trendSeries: r.trendSeries, seasonHistory: r.seasonHistory, weeklyPoints: ctx.weeklyPoints, starterThreshold: ctx.starterThreshold,
        playerPool: ctx.playerPool, comparables: ctx.comparables, acquisition: ctx.acquisition, tradeStats: ctx.tradeStats
      });
      return Sx.renderPlayerEvidenceHtml(e);
    } catch (e) { return `<p class="text-[11px] text-zinc-500">Shared evidence unavailable: ${esc(e.message || e)}</p>`; }
  }
  function compareEvidenceLine(p, ctx = {}) {
    const Sx = S(); if (!Sx || !p) return '';
    try {
      const seasonHistory = {};
      for (const [yr, st] of Object.entries(p.seasons || {})) {
        if (!st) continue; const gp = ContractsNumber(st.gp), pts = ctx.score ? ctx.score(st) : null;
        if (!gp || pts == null) continue; seasonHistory[yr] = { points: +pts.toFixed(1), ppg: +(pts / gp).toFixed(2), gp };
      }
      const e = Sx.playerEvidence({ pid: p.pid, name: p.name, pos: p.pos, age: p.age, value: p.value, ppg: p.ppg, vorp: p.vorp, yearsExp: p.exp, seasonHistory, trendSeries: ctx.trendSeries }, { currentSeason: ctx.currentSeason, trendSeries: ctx.trendSeries, seasonHistory, playerPool: ctx.playerPool, comparables: ctx.comparables, acquisition: ctx.acquisition });
      const act = e.production.actual, tr = e.historicalMarket;
      const window90 = tr && tr.status === 'known' && tr.windows && tr.windows[90] && tr.windows[90].pct != null ? `${tr.windows[90].pct >= 0 ? '+' : ''}${tr.windows[90].pct.toFixed(1)}% 90d` : '90d trend unavailable';
      return `<div class="text-[11px] text-zinc-400 mt-2 leading-relaxed" data-compare-evidence="1">Shared evidence: ${esc(Sx.playerEvidenceSummary(e))}${act.status !== 'known' ? ' · completed-season actual unavailable' : ''} · ${esc(window90)}${e.production.starterQualityWeeks != null ? ' · ' + e.production.starterQualityWeeks + ' starter-quality wk' : ' · weekly consistency not loaded here'}</div>`;
    } catch (err) { return ''; }
  }
  function ContractsNumber(v) { const n = Number(v); return v != null && v !== '' && Number.isFinite(n) ? n : null; }
  function strategyGlanceHtml(team, teams, ctx = {}) {
    const Sx = S(); if (!Sx || !team || !teams || !teams.length) return '';
    try {
      const slots = ctx.slots || (ctx.league && ctx.league.roster_positions || []).filter(s => !['BN', 'IR', 'TAXI'].includes(s));
      const row = Sx.assessTeam(team, teams, { slots, league: ctx.league || {}, options: { weekly: false } });
      const ass = row.assessment, m = row.metrics;
      const label = Sx.OBJECTIVES[ass.recommendedObjective].label;
      const href = ctx.href || (V() && V().linkTo ? V().linkTo('trade.html') + '&coach=discover' : 'trade.html');
      return `<div class="mt-3 pt-3 border-t border-white/10 text-[12px] text-zinc-300" data-strategy-assessment="1"><span class="text-[11px] uppercase tracking-wider text-amber-300/80">Strategy assessment</span> <strong class="text-zinc-100">${esc(label)}</strong> <span class="text-zinc-400">· lineup #${row.leagueContext.rank} of ${row.leagueContext.teamCount} (${num(m.lineupPpg)} PPG) · reserve ${num(m.depth.reserve)} · future ${num(m.future.production)} · picks ${int(m.capital.knownValue)}${m.capital.unpricedPicks ? ' (' + m.capital.unpricedPicks + ' unpriced)' : ''}</span><p class="text-[11px] text-zinc-400 mt-1">${esc((ass.rationale || []).join(' '))} Relative to this league; separate from your selected plan; not a probability. <a class="vault-link" href="${esc(href)}">Open Strategy Lab</a></p></div>`;
    } catch (e) { return ''; }
  }
  function teamAssessmentHtml(team, teams, ctx = {}) {
    const Sx = S(); if (!Sx || !team || !teams || !teams.length) return '';
    try {
      const slots = ctx.slots || (ctx.league && ctx.league.roster_positions || []).filter(s => !['BN', 'IR', 'TAXI'].includes(s));
      const row = Sx.assessTeam(team, teams, { slots, league: ctx.league || {}, options: { weekly: false } });
      const ass = row.assessment, m = row.metrics; const label = Sx.OBJECTIVES[ass.recommendedObjective].label;
      const href = ctx.href || (V() && V().linkTo ? V().linkTo('trade.html') + '&coach=discover&coach_for=' + encodeURIComponent(team.rosterId) : 'trade.html');
      const cell = (l, v) => `<div class="rounded-lg border border-white/10 bg-black/20 p-2"><div class="text-[11px] text-zinc-500">${esc(l)}</div><div class="text-[14px] mono text-zinc-100">${v}</div></div>`;
      return `<section class="card rounded-vault p-4 mb-4" data-strategy-assessment="1" aria-label="Dynasty strategy assessment"><div class="flex flex-wrap items-start justify-between gap-3"><div><div class="text-[11px] uppercase tracking-wider text-amber-300/80">Strategy assessment · relative to this league</div><h2 class="text-[17px] font-semibold mt-1">${esc(label)} <span class="text-[12px] font-normal text-zinc-400">· lineup strength #${row.leagueContext.rank} of ${row.leagueContext.teamCount}</span></h2><p class="text-[12px] text-zinc-400 mt-1">${esc((ass.rationale || []).join(' '))}</p></div><a class="vault-btn vault-btn-muted" href="${esc(href)}">Open Strategy Lab</a></div><div class="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3 text-[12px]">${cell('Legal lineup', num(m.lineupPpg) + ' PPG')}${cell('Replacement-adjusted', num(m.replacementAdjusted))}${cell('Reserve depth', num(m.depth.reserve))}${cell('Future production', num(m.future.production))}${cell('Age (value-weighted)', num(m.age.weighted))}${cell('Known pick value', int(m.capital.knownValue) + (m.capital.unpricedPicks ? ' · ' + m.capital.unpricedPicks + ' unpriced' : ''))}${cell('Top-3 concentration', m.market.top3Share != null ? Math.round(m.market.top3Share * 100) + '%' : '—')}${cell('Needs / surplus', esc((m.needs || []).join(', ') || 'none') + ' / ' + ((m.surpluses || []).join(', ') || 'none'))}</div><p class="text-[11px] text-zinc-500 mt-2">Engine assessment is separate from the manager-selected plan and never uses win-loss record alone. Deterministic shared Vault projections; no probability is produced. Unknown ages, projections and unpriced picks stay unknown.</p></section>`;
    } catch (e) { console.warn('Strategy assessment unavailable', e); return ''; }
  }
  function draftIntelHtml(report, ctx = {}) {
    if (!report) return ''; const prod = report.production || {};
    const rounds = (prod.rounds || []).map(r => `<tr><td class="py-1">Round ${esc(r.round)}</td><td class="py-1 text-right">${r.seasonCount}</td><td class="py-1 text-right">${r.selections}</td><td class="py-1 text-right">${r.covered}${r.coverageRate != null ? ` (${Math.round(r.coverageRate * 100)}%)` : ''}</td><td class="py-1 text-right">${r.weightedPpg != null ? r.weightedPpg : '—'}</td><td class="py-1 text-right">${r.weightedUsefulWeeksPerCoveredSelection != null ? r.weightedUsefulWeeksPerCoveredSelection : '—'}</td></tr>`).join('');
    const rights = report.unresolvedRights;
    const conc = report.concentration;
    const rightsHtml = rights ? (rights.rows || []).filter(r => r.unresolved).slice(0, 12).map(r => `<li>${esc(r.name || r.key)} · ${r.status}${r.valueKnown ? '' : ' · unpriced'}${r.partialOpportunity ? ' · partial opportunity' : ''}</li>`).join('') : '';
    return `<div class="mt-4 pt-4 border-t border-white/10 text-[12px] text-zinc-300" data-draft-intelligence="1"><h3 class="text-[14px] font-semibold text-zinc-100">Draft intelligence · descriptive only</h3><p class="text-[11px] text-zinc-400 mt-1">Matched format: ${prod.matched ? `${esc(prod.totals.rows)} cohort rows across ${prod.years.length} classes (${prod.years.join(', ')}) · ${prod.totals.selections} selections · ${prod.totals.covered} covered${prod.totals.coverageRate != null ? ' (' + Math.round(prod.totals.coverageRate * 100) + '%)' : ''}` : 'no matching cohort rows'}.</p>${rounds ? `<div class="overflow-x-auto mt-2"><table class="w-full"><thead><tr class="text-[11px] text-zinc-500"><th class="text-left font-medium">Round</th><th class="text-right font-medium">Classes</th><th class="text-right font-medium">Selections</th><th class="text-right font-medium">Covered</th><th class="text-right font-medium">Weighted PPG</th><th class="text-right font-medium">Useful wks / cov. sel.</th></tr></thead><tbody>${rounds}</tbody></table></div>` : ''}${conc ? `<p class="mt-2">${esc(ctx.teamName || 'Selected team')}: ${conc.pickCount} known pick right${conc.pickCount === 1 ? '' : 's'} · known value ${int(conc.knownValue)} · ${conc.unpricedCount} unpriced · top-pick share ${conc.topPickShare != null ? Math.round(conc.topPickShare * 100) + '%' : '—'} · HHI ${conc.hhi != null ? conc.hhi : '—'}.</p>` : ''}${rights ? `<p class="mt-2">Unresolved future draft rights: ${rights.unresolvedCount} of ${rights.totalPicks} (never valued as zero).</p>${rightsHtml ? `<ul class="list-disc pl-4 mt-1 text-zinc-400">${rightsHtml}</ul>` : ''}` : ''}<details class="mt-2"><summary class="cursor-pointer text-zinc-400">Evidence support, missingness and limitations</summary><ul class="list-disc pl-4 mt-1 text-[11px] text-zinc-400">${(report.supported || []).map(x => `<li><strong>${esc(x.question)}</strong> · ${esc(x.status)}</li>`).join('')}${(report.unsupported || []).map(x => `<li class="text-zinc-500"><strong>${esc(x.question)}</strong> · ${esc(x.status.replace(/-/g, ' '))}${x.reason ? ': ' + esc(x.reason) : ''}</li>`).join('')}</ul><p class="mt-1 text-[11px] text-zinc-500">${esc((report.limitations || []).join(' '))} Sample selections are dependent within cohorts; descriptive rates are not forecasts.</p></details></div>`;
  }

  root.VaultStrategyUI = { refreshTradeLab: refresh, refresh, optimize, cancelOptimizer, scanPartners, collectConstraints, setAdvancedOpen, setObjective, setPartner, setScenarioPartner, toggleAsset, loadCandidate, addCandidate, applyForm, applyCalculatorOffer, undo, reset, saveScenario, loadSavedScenario, deleteSavedScenario, playerEvidenceHtml, compareEvidenceLine, strategyGlanceHtml, teamAssessmentHtml, draftIntelHtml, legacyKey, normKey };
})(typeof window !== 'undefined' ? window : globalThis);
