/* Vault 4.6 lightweight evidence UI helpers: player evidence, compare evidence lines,
   strategy glance, team assessment and draft intelligence rendering. Loaded by pages
   that only display evidence; it never initializes the trade optimizer or scenario UI.
   Requires VaultStrategyCore (or the full VaultStrategy facade) to already be loaded. */
(function (root) {
  'use strict';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v, d = 1) => typeof v === 'number' && Number.isFinite(v) ? v.toFixed(d) : '—';
  const int = v => typeof v === 'number' && Number.isFinite(v) ? Math.round(v).toLocaleString('en-US') : '—';
  const S = () => root.VaultStrategyCore || root.VaultStrategy || null;
  const V = () => { try { return (typeof Vault !== 'undefined' && Vault) || root.Vault || null; } catch { return root.Vault || null; } };

  /* ---------- Shared evidence / compact assessment helpers for other pages ---------- */
  function playerEvidenceHtml(r, ctx = {}) {
    const Sx = S(); if (!Sx || !r) return '';
    try {
      const e = Sx.playerEvidence({ pid: r.pid, name: r.player || r.name, pos: r.pos, age: r.age, value: r.value, ppg: r.ppg, healthyPpg: r.healthyPpg, vorp: r.vorp, yearsExp: r.yearsExp, out: r.out, bench: r.bench, gamesLeft: r.gamesLeft, weeksLeft: r.weeksLeft, injury: r.inj, seasonHistory: r.seasonHistory, trendSeries: r.trendSeries }, {
        currentSeason: ctx.currentSeason, trendSeries: r.trendSeries, seasonHistory: r.seasonHistory,
        weeklyPoints: ctx.weeklyPoints ?? r._weeklyPlayed ?? null, teamGames: ctx.teamGames ?? r._weeklyTeamGames ?? null,
        starterThreshold: ctx.starterThreshold, replacementLevel: ctx.replacementLevel ?? r.replacementLevel ?? null, starterDemand: ctx.starterDemand,
        roster: ctx.roster, slots: ctx.slots, weeks: ctx.weeks,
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
      const e = Sx.playerEvidence({ pid: p.pid, name: p.name, pos: p.pos, age: p.age, value: p.value, ppg: p.ppg, healthyPpg: p.healthyPpg, vorp: p.vorp, yearsExp: p.exp, seasonHistory, trendSeries: ctx.trendSeries }, {
        currentSeason: ctx.currentSeason, trendSeries: ctx.trendSeries, seasonHistory,
        weeklyPoints: ctx.weeklyPoints, teamGames: ctx.teamGames, starterThreshold: ctx.starterThreshold ?? ctx.replacementLevel,
        replacementLevel: ctx.replacementLevel, roster: ctx.roster, slots: ctx.slots, weeks: ctx.weeks,
        playerPool: ctx.playerPool, comparables: ctx.comparables, acquisition: ctx.acquisition
      });
      const act = e.production.actual, tr = e.historicalMarket, wk = e.production.weekly || {}, price = e.productionRelativeToPrice || {}, ru = e.rosterUsefulness || {}, vol = tr.volatility || {};
      const window90 = tr && tr.status === 'known' && tr.windows && tr.windows[90] && tr.windows[90].pct != null ? `${tr.windows[90].pct >= 0 ? '+' : ''}${tr.windows[90].pct.toFixed(1)}% 90d` : '90d trend unavailable';
      const volTxt = vol.status === 'known' ? ` · vol SD ${num(vol.returnSdPct, 1)}%` : '';
      const distTxt = wk.status === 'known' ? ` · median ${num(wk.median)} (floor ${num(wk.floorQ25)}–${num(wk.ceilingQ90)}) · ${wk.games} gp · SD ${num(wk.sd)}` : ' · weekly distribution not loaded here';
      const starterTxt = wk.status === 'known' && wk.starterQualityRate != null ? ` · starter-quality ${num(wk.starterQualityRate * 100, 0)}%` : '';
      const priceTxt = price.status === 'known' ? ` · ${num(price.pointsPer1000Value, 2)} pts/$1k (${esc(price.basis || '')})` : '';
      const usefulTxt = ru.status === 'known' ? ` · roster marginal ${num(ru.marginalLineupPpg)} PPG${ru.roleSignal === 'quality-without-marginal-starting-value' ? ' (quality, not starting value)' : ''}` : '';
      return `<div class="text-[11px] text-zinc-400 mt-2 leading-relaxed" data-compare-evidence="1">Shared evidence: ${esc(Sx.playerEvidenceSummary(e))}${act.status !== 'known' ? ' · completed-season actual unavailable' : ''} · ${esc(window90)}${distTxt}${starterTxt}${esc(volTxt)}${esc(priceTxt)}${usefulTxt}</div>`;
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
      // Player quality and roster-specific usefulness are different measurements.
      // Marginal contribution is computed with the exact legal lineup optimizer.
      let usefulnessHtml = '';
      if (typeof Sx.lineupMarginal === 'function' && Array.isArray(team.plist) && team.plist.length && slots.length) {
        const weeks = ctx.weeks || (V() && V()._lineupWeeks) || [];
        const rows = team.plist.filter(p => p && p.pos && ['QB', 'RB', 'WR', 'TE'].includes(p.pos)).map(p => {
          const lm = Sx.lineupMarginal(team.plist, p, { slots, weeks });
          const q = Number.isFinite(p.healthyPpg) ? p.healthyPpg : (Number.isFinite(p.ppg) ? p.ppg : null);
          return lm.status === 'known' ? { p, q, edge: Number.isFinite(p.vorp) ? p.vorp : null, val: Number.isFinite(p.value) ? p.value : null, marginal: lm.marginalLineupPpg } : null;
        }).filter(Boolean);
        if (rows.length) {
          const useful = rows.filter(r => r.marginal > 0.05).sort((a, b) => b.marginal - a.marginal || b.q - a.q).slice(0, 5);
          const stranded = rows.filter(r => r.marginal <= 0.05 && r.edge != null && r.edge > 1).sort((a, b) => (b.val ?? 0) - (a.val ?? 0)).slice(0, 5);
          const starterNames = useful.map(r => `${esc(r.p.name)} (+${num(r.marginal)} lineup PPG)`).join(', ') || 'none identified';
          const strandedNames = stranded.map(r => `${esc(r.p.name)} (quality edge ${num(r.edge)}${r.val != null ? ', value ' + int(r.val) : ''})`).join(', ') || 'none identified';
          usefulnessHtml = `<div class="mt-3 border-t border-white/10 pt-3 text-[12px] text-zinc-300" data-roster-usefulness="1"><p><strong class="text-zinc-100">Useful vs redundant roster assets</strong> <span class="text-zinc-500">· legal-lineup marginal contribution, separate from player quality</span></p><p class="mt-1">Top lineup contributors: ${starterNames}. Quality without current starting value: ${strandedNames}.</p><p class="text-[11px] text-zinc-500 mt-1">Removing each player from this roster and re-optimizing the legal lineup gives the marginal points. A productive player can add no starting-lineup value on a deep roster; that is roster-specific usefulness, not a quality downgrade. Unprojected players stay excluded.</p></div>`;
        }
      }
      return `<section class="card rounded-vault p-4 mb-4" data-strategy-assessment="1" aria-label="Dynasty strategy assessment"><div class="flex flex-wrap items-start justify-between gap-3"><div><div class="text-[11px] uppercase tracking-wider text-amber-300/80">Strategy assessment · relative to this league</div><h2 class="text-[17px] font-semibold mt-1">${esc(label)} <span class="text-[12px] font-normal text-zinc-400">· lineup strength #${row.leagueContext.rank} of ${row.leagueContext.teamCount}</span></h2><p class="text-[12px] text-zinc-400 mt-1">${esc((ass.rationale || []).join(' '))}</p></div><a class="vault-btn vault-btn-muted" href="${esc(href)}">Open Strategy Lab</a></div><div class="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3 text-[12px]">${cell('Legal lineup', num(m.lineupPpg) + ' PPG')}${cell('Replacement-adjusted', num(m.replacementAdjusted))}${cell('Reserve depth', num(m.depth.reserve))}${cell('Future production', num(m.future.production))}${cell('Age (value-weighted)', num(m.age.weighted))}${cell('Known pick value', int(m.capital.knownValue) + (m.capital.unpricedPicks ? ' · ' + m.capital.unpricedPicks + ' unpriced' : ''))}${cell('Top-3 concentration', m.market.top3Share != null ? Math.round(m.market.top3Share * 100) + '%' : '—')}${cell('Needs / surplus', esc((m.needs || []).join(', ') || 'none') + ' / ' + ((m.surpluses || []).join(', ') || 'none'))}</div>${usefulnessHtml}<p class="text-[11px] text-zinc-500 mt-2">Engine assessment is separate from the manager-selected plan and never uses win-loss record alone. Deterministic shared Vault projections; no probability is produced. Unknown ages, projections and unpriced picks stay unknown.</p></section>`;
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

  root.VaultStrategyEvidenceUI = { playerEvidenceHtml, compareEvidenceLine, strategyGlanceHtml, teamAssessmentHtml, draftIntelHtml };
  root.VaultStrategyUI = Object.assign(root.VaultStrategyUI || {}, root.VaultStrategyEvidenceUI);
})(typeof window !== 'undefined' ? window : globalThis);
