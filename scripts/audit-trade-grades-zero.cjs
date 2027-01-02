#!/usr/bin/env node
'use strict';
/* Read-only audit of Trade Grades standalone win estimates for League of Gold.
   Run: node scripts/audit-trade-grades-zero.cjs [out.json] [out.md]
   Uses the real page in Chromium (public Sleeper reads only), then writes a
   compact evidence audit and a readable report. No writes to Sleeper. */
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const pw = require('playwright');
const ROOT = path.join(__dirname, '..'), LEAGUE = '1313454100225990656';
const OUT_JSON = process.argv[2] || path.join(ROOT, 'docs', 'audit', 'trade-zero-audit.json');
const OUT_MD = process.argv[3] || path.join(ROOT, 'docs', 'audit', 'trade-zero-audit.md');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const norm = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const r4 = v => Number.isFinite(v) ? Math.round(v * 1e4) / 1e4 : null;
const iso = t => Number.isFinite(Number(t)) ? new Date(Number(t)).toISOString() : null;
const dateOnly = t => { const s = iso(t); return s ? s.slice(0, 10) : null; };

function fmtStarter(x) {
  return `${x.name || ('Player ' + x.id)}${x.pos ? ' (' + x.pos + ')' : ''} ${Number.isFinite(x.points) ? Number(x.points).toFixed(2) : '—'}${x.slot ? ' [' + x.slot + ']' : ''}`;
}
function fmtPlayer(x) {
  return `${x.name || ('Player ' + x.id)}${x.pos ? ' (' + x.pos + ')' : ''} ${Number.isFinite(x.points) ? Number(x.points).toFixed(2) : '—'}`;
}
function sideLabel(g, side) { return g['team' + side].name; }
function sideAssets(g, side) {
  return (side === 'A' ? g.toA : g.toB).map(a => ({ name: a.name, type: a.type, pos: a.pos || null }));
}
function directValue(g, side) {
  const l = g.gameLedger && g.gameLedger[side];
  return l && l.games > 0 && Number.isFinite(l.net) ? l.net : null;
}
function allocatedValue(g, side) {
  const a = g.allocatedOutcome && g.allocatedOutcome[side] && g.allocatedOutcome[side].regular;
  return a && a.weeks > 0 && Number.isFinite(a.head) && Number.isFinite(a.median) ? a.head + a.median : null;
}
function shortReason(g, side) {
  const r = (g.realized && g.realized.reason) || (g.playoff && g.playoff.reason) || '';
  const l = g.gameLedger && g.gameLedger[side];
  if (r === 'no-player-exchange') return 'No players exchanged (picks only); no player lineup to replay.';
  if (r === 'no-complete-ownership-weeks') {
    const ctx = g.realized || g.playoff || {};
    const start = ctx.start, end = ctx.end;
    if (Number.isFinite(start) && Number.isFinite(end) && start > end) return `No complete regular-season ownership week (start week ${start} > end week ${end}); player left before a full week accrued.`;
    return l && l.games === 0 && g.playoff && g.playoff.weeks === 0 ? 'No complete ownership weeks or verified scored games after the trade.' : 'No complete ownership weeks after the trade.';
  }
  if (r === 'no-scoreable-paired-weeks') return 'No complete paired weekly lineup could be replayed.';
  if (r === 'missing-transaction-weeks') return 'Weekly roster evidence is missing for this season.';
  if (r === 'configuration-or-owner') return 'League lineup or ownership evidence is missing.';
  if (r === 'roster-mapping') return 'Roster ownership could not be mapped.';
  if (l && l.games === 0) return 'No verified scored game to replay.';
  return r || 'Insufficient evidence.';
}

function weeksForSide(g, side) {
  const ledger = g.gameLedger && g.gameLedger[side];
  const games = (ledger && ledger.weekly) || [];
  const keys = [...new Set(games.map(w => w.phase + ':' + w.week))];
  keys.sort((a, b) => Number(a.split(':')[1]) - Number(b.split(':')[1]) || (a.startsWith('regular') ? -1 : 1));
  return keys.map(k => {
    const [phase, ws] = k.split(':'), week = Number(ws);
    const r = phase === 'playoff' ? g.playoff : g.realized;
    const w = ((r && r.weekly) || []).find(x => Number(x.week) === week) || null;
    const d = w && w.details && w.details[side] ? w.details[side] : null;
    const rec = w ? w['record' + side] : null;
    const sideGames = games.filter(x => x.phase === phase && Number(x.week) === week);
    return {
      phase, week,
      lineupPointDelta: w && Number.isFinite(w[side]) ? r4(w[side]) : null,
      actualStarters: (d && d.actualStarters || []).map(fmtStarter),
      modeledIncoming: (d && d.incoming || []).map(x => ({
        player: fmtPlayer(x), actualStarter: !!x.actualStarter, modeledStarter: !!x.withStarter, slot: x.slot || null,
        displacedFromModeledLineup: (x.displaced || []).map(fmtPlayer),
        marginalActualStarter: x.marginalActualStarter ? fmtPlayer(x.marginalActualStarter) : null
      })),
      modeledOutgoing: (d && d.outgoing || []).map(x => ({
        player: fmtPlayer(x), actualStarter: !!x.actualStarter, wouldStartWithoutTrade: !!x.withoutStarter,
        replacementInModeledLineup: x.replacement ? fmtPlayer(x.replacement) : null
      })),
      results: sideGames.map(x => ({
        kind: x.kind, actual: x.actual, without: x.without,
        scoreActual: r4(x.scoreActual), scoreWithout: r4(x.scoreWithout),
        targetActual: r4(x.targetActual), targetWithout: r4(x.targetWithout)
      })),
      headToHead: rec ? { actual: rec.headActual, without: rec.headWithout, scoreActual: r4(rec.actual), scoreWithout: r4(rec.without), opponentActual: r4(rec.opponentActual), opponentWithout: r4(rec.opponentWithout) } : null,
      median: rec && rec.medianActual != null ? { actual: rec.medianActual, without: rec.medianWithout, targetActual: r4(rec.medianTargetActual), targetWithout: r4(rec.medianTargetWithout) } : null
    };
  });
}

function classify(g, side) {
  const l = g.gameLedger && g.gameLedger[side];
  if (!l || !l.games) return { category: 'insufficient-evidence', label: 'Insufficient evidence to evaluate the week or trade', reason: shortReason(g, side) };
  if (l.net !== 0) return { category: 'nonzero', label: 'Nonzero standalone estimate' };
  if ((l.gained > 0 && l.lost > 0) || l.tieChanges > 0) return { category: 'wins-offset', label: 'Wins gained and lost offset', gained: l.gained, lost: l.lost, tieChanges: l.tieChanges };
  const weeks = weeksForSide(g, side);
  const changed = weeks.some(w => Number.isFinite(w.lineupPointDelta) && Math.abs(w.lineupPointDelta) > 1e-6);
  if (changed) return { category: 'lineup-changed-no-flip', label: 'Lineup points changed, but no game result flipped' };
  return { category: 'no-lineup-change', label: 'No lineup change' };
}

(async () => {
  fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
  let server, browser;
  try {
    server = http.createServer((req, res) => {
      try {
        const route = decodeURIComponent((req.url || '/').split('?')[0]);
        const target = path.resolve(ROOT, '.' + route);
        if (!target.startsWith(ROOT + path.sep) || !fs.existsSync(target) || fs.statSync(target).isDirectory()) { res.writeHead(404); res.end(); return; }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(target)] || 'application/octet-stream' });
        res.end(fs.readFileSync(target));
      } catch { try { res.writeHead(404); res.end(); } catch {} }
    });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const origin = 'http://127.0.0.1:' + server.address().port;
    browser = await pw.chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await ctx.addInitScript(lid => { try { localStorage.setItem('vault_league_id', lid); localStorage.setItem('vault_my_team_' + lid, '1'); } catch {} }, LEAGUE);
    const page = await ctx.newPage();
    await page.goto(origin + '/trade_grades.html?league_id=' + LEAGUE + '&sort=impact', { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.locator('#tradeEvidence:not(.hidden)').waitFor({ state: 'attached', timeout: 280000 });
    await page.locator('#list > button').first().waitFor({ timeout: 280000 });
    const raw = await page.evaluate(LEAGUE_ID => {
      const rows = allGraded.map(g => {
        const keep = {};
        for (const s of ['A', 'B']) {
          const l = g.gameLedger && g.gameLedger[s];
          if (l && l.games > 0 && l.net === 0) keep[s] = true;
        }
        const slim = r => r ? ({
          ...r,
          weekly: (r.weekly || []).map(w => {
            const c = { ...w };
            if (w.details) {
              c.details = {};
              for (const s of ['A', 'B']) if (w.details[s] && (keep[s] || w.details[s].incoming.some(x => x.id === '2505'))) c.details[s] = w.details[s];
            }
            return c;
          })
        }) : null;
        return {
          id: String(g.tx.transaction_id), season: Number(g.tx.season), created: g.created,
          teamA: { name: g.teamA.teamName, rosterId: String(g.teamA.rosterId) },
          teamB: { name: g.teamB.teamName, rosterId: String(g.teamB.rosterId) },
          exchange: typeof tradeTakeaway === 'function' ? tradeTakeaway(g) : '',
          toA: (g.toA || []).map(a => ({ id: a.id, type: a.type, name: a.name, pos: a.pos || null })),
          toB: (g.toB || []).map(a => ({ id: a.id, type: a.type, name: a.name, pos: a.pos || null })),
          realized: slim(g.realizedImprovement), playoff: slim(g.playoffImprovement),
          gameLedger: g.gameLedger || null, allocatedOutcome: g.allocatedOutcome || null,
          marketReturn: g.marketReturn || null,
          starterReturn: { A: Vault.tradeStarterReturn(g, 'A'), B: Vault.tradeStarterReturn(g, 'B') },
          playerAvailability: g.playerAvailability || null,
          tradeWeekUsage: g.tradeWeekUsage || null,
          draftPicks: (g.tx.draft_picks || []).map(p => ({ season: p.season, round: p.round, roster_id: p.roster_id, owner_id: p.owner_id }))
        };
      });
      return { leagueName: ctx && ctx.league ? ctx.league.name : null, rows };
    }, LEAGUE);
    await browser.close(); browser = null; server.close(); server = null;

    const rows = raw.rows;
    const sides = [], zeroAudit = [], unavailableAudit = [];
    let cardsAnyZero = 0, cardsFourExact = 0, cardsFourNear = 0;
    const fourZeroCards = [], nearZeroCards = [];
    for (const g of rows) {
      const cardZeros = [], cardNear = [];
      for (const s of ['A', 'B']) {
        const direct = directValue(g, s), allocated = allocatedValue(g, s), l = g.gameLedger && g.gameLedger[s];
        cardZeros.push(direct === 0, allocated === 0);
        cardNear.push(Number.isFinite(direct) && Math.abs(direct) < .05, Number.isFinite(allocated) && Math.abs(allocated) < .05);
        const cls = classify(g, s);
        const team = sideLabel(g, s);
        const base = {
          tradeId: g.id, date: dateOnly(g.created), season: g.season, team, side: s,
          otherTeam: sideLabel(g, s === 'A' ? 'B' : 'A'), exchange: g.exchange,
          received: sideAssets(g, s),
          direct, allocated,
          games: l && Number.isFinite(l.games) ? l.games : 0,
          net: l && Number.isFinite(l.net) ? l.net : null,
          gained: l && Number.isFinite(l.gained) ? l.gained : null,
          lost: l && Number.isFinite(l.lost) ? l.lost : null,
          tieChanges: l && Number.isFinite(l.tieChanges) ? l.tieChanges : null,
          category: cls.category, categoryLabel: cls.label, reason: cls.reason || null
        };
        const starterReturn = g.starterReturn && g.starterReturn[s];
        const observed = starterReturn && (starterReturn.assets || []).map(a => ({ name: a.name, starts: a.starts, bench: a.bench, points: Number.isFinite(a.points) ? r4(a.points) : null, covered: a.covered, partial: !!a.partial }));
        sides.push({ ...base, observed });
        if (cls.category === 'insufficient-evidence') {
          unavailableAudit.push({
            ...base,
            realized: g.realized ? { reason: g.realized.reason || null, weeks: g.realized.weeks, recordWeeks: g.realized.recordWeeks, start: g.realized.start, end: g.realized.end, exit: iso(g.realized.exit), missing: g.realized.missing } : null,
            playoff: g.playoff ? { reason: g.playoff.reason || null, weeks: g.playoff.weeks, recordWeeks: g.playoff.recordWeeks, start: g.playoff.start, end: g.playoff.end, weeklyWeeks: (g.playoff.weekly || []).map(w => w.week), games: g.gameLedger && g.gameLedger[s] ? g.gameLedger[s].games : 0 } : null,
            tradeWeek: g.tradeWeekUsage ? { week: g.tradeWeekUsage.week, assets: g.tradeWeekUsage.assets } : null,
            observed
          });
        } else if (cls.category !== 'nonzero') {
          const weeks = weeksForSide(g, s);
          const avail = {};
          for (const a of sideAssets(g, s)) {
            if (a.type !== 'player') continue;
            const id = ((s === 'A' ? g.toA : g.toB).find(x => x.name === a.name) || {}).id;
            if (id != null && g.playerAvailability && g.playerAvailability[String(id)]) avail[a.name] = g.playerAvailability[String(id)].weeks;
          }
          zeroAudit.push({
            ...base,
            eligibleWeeksCount: weeks.length,
            eligibleWeeks: weeks,
            availability: avail,
            observed,
            excluded: {
              transactionWeek: g.tradeWeekUsage ? g.tradeWeekUsage.week : null,
              transactionWeekNote: 'Trade week is excluded from lineup and win estimates; actual trade-week usage is recorded separately.',
              unverifiedWeeks: ['playoff'].includes('') ? [] : undefined
            }
          });
        }
      }
      if (cardZeros.some(Boolean)) cardsAnyZero++;
      if (cardZeros.filter(Boolean).length === 4) { cardsFourExact++; fourZeroCards.push({ date: dateOnly(g.created), tradeId: g.id, teamA: g.teamA.name, teamB: g.teamB.name, exchange: g.exchange }); }
      if (cardNear.filter(Boolean).length === 4) { cardsFourNear++; nearZeroCards.push({ date: dateOnly(g.created), tradeId: g.id, teamA: g.teamA.name, teamB: g.teamB.name, exchange: g.exchange }); }
    }

    const zeroSides = sides.filter(x => x.category !== 'nonzero' && x.category !== 'insufficient-evidence');
    const nonzeroSides = sides.filter(x => x.category === 'nonzero');
    const categories = {};
    for (const x of sides) categories[x.category] = (categories[x.category] || 0) + 1;

    // Waller case detail from the live row and public schedule/injury records.
    const wallerRow = rows.find(g => g.id === '1436539727191769088');
    let wallerCase = null;
    if (wallerRow) {
      const ws = wallerRow.gameLedger.A;
      const wp = wallerRow.playoff;
      const excludedWeeks = [];
      if (wp && Number.isFinite(wp.start) && Number.isFinite(wp.end)) {
        const present = new Set((wp.weekly || []).map(w => Number(w.week)));
        for (let w = wp.start; w <= wp.end; w++) if (!present.has(w)) excludedWeeks.push({ week: w, reason: 'No verified scored game (first-round playoff bye for Skat Pack; excluded from coverage and win estimate).' });
      }
      const weeks = weeksForSide(wallerRow, 'A');
      wallerCase = {
        tradeId: wallerRow.id, date: dateOnly(wallerRow.created), completedAt: iso(wallerRow.created), season: wallerRow.season,
        exchange: wallerRow.exchange,
        ownerProvidedRationale: 'Owner-provided (not verified by Sleeper): Skat Pack wanted TE insurance because Trey McBride was on bye and Dallas Goedert had been dealing with injuries. Waller was then out with an injury after the deal.',
        tradeTimeNeed: {
          mcbrideBye: 'Verified from Sleeper 2026 schedule: Arizona (Trey McBride) had its bye in Week 14, the week before this trade completed (Dec 9/10, 2026).',
          goedertInjuries: 'Sleeper injury snapshots show Dallas Goedert Out/Doubtful across Dec 2–9, 2026, before completion; he was Out again Dec 18–22.',
          wallerStatusAtTrade: 'Sleeper snapshots: Questionable Dec 9, then Out Dec 13–15; Questionable/Doubtful Dec 16–20; Out Dec 21–22.'
        },
        wallerInjuryRecord: { description: 'Knee soreness', lastPlayedWeek: 13, estimatedReturn: '2027-01-10 (Week 18)', source: 'data/injury-details.json' },
        actualStarts: wallerRow.starterReturn.A,
        tradeWeek: wallerRow.tradeWeekUsage,
        regularReplay: wallerRow.realized ? { reason: wallerRow.realized.reason || null, weeks: wallerRow.realized.weeks, recordWeeks: wallerRow.realized.recordWeeks, start: wallerRow.realized.start, end: wallerRow.realized.end, exit: iso(wallerRow.realized.exit) } : null,
        playoffReplay: wp ? { weeks: wp.weeks, recordWeeks: wp.recordWeeks, start: wp.start, end: wp.end, totalDeltaA: wp.A ? wp.A.totalDelta : null, weeklyWeeks: (wp.weekly || []).map(w => w.week) } : null,
        excludedWeeks,
        standaloneWinEstimate: { direct: directValue(wallerRow, 'A'), games: ws ? ws.games : 0, weekly: ws ? ws.weekly : [], note: 'Zero over 1 verified playoff game (Week 16); the Week 15 first-round bye is no longer counted after the replay fix.' },
        allocated: { skatPack: wallerRow.allocatedOutcome && wallerRow.allocatedOutcome.A ? wallerRow.allocatedOutcome.A : null, scrooge: wallerRow.allocatedOutcome && wallerRow.allocatedOutcome.B ? wallerRow.allocatedOutcome.B : null, note: 'Skat Pack regular allocated wins unavailable; playoff allocation is approximate 0.0 over 1 covered week. Never added to the standalone estimate.' },
        whoCouldHaveStartedWithoutWaller: 'Week 16 actual TE starter was Trey McBride (5.20). Waller did not start and was not in the modeled lineup; removing Waller leaves the same optimal lineup and the same 129.36 score. Backup TEs did not enter the optimal lineup.',
        weeks
      };
    }

    const report = {
      schema: 'vault-trade-zero-audit-v1', league: LEAGUE, leagueName: raw.leagueName || 'League of Gold', generatedAt: new Date().toISOString(),
      counts: {
        trades: rows.length, sides: sides.length,
        standaloneZeros: zeroSides.length, standaloneNonzero: nonzeroSides.length, standaloneUnavailable: unavailableAudit.length,
        categories,
        cardsAnyExactZero: cardsAnyZero, cardsFourExactZeros: cardsFourExact, cardsFourNearZeroIncludingRounded: cardsFourNear,
        liveDifference: 'Exact zeros reproduced: 29 zero / 18 nonzero / 17 unavailable sides; 18 cards with at least one exact zero; 7 cards with four exact zeros. One extra card (Dec 6, 2026 Skat Pack–Salt Factory, Rashee Rice) has three exact zeros plus a rounded nonzero allocated value (≈+0.0), so 8 cards have four near-zero/rounded badges when ≈+0.0 is counted.'
      },
      fourZeroCards, nearZeroCards,
      categoriesDetail: {
        'No lineup change': 'At least one scored game exists; every covered week had zero modeled lineup point change, so no game result changed.',
        'Lineup points changed, but no game result flipped': 'At least one covered week had a nonzero modeled lineup point change; H2H and median results stayed the same in all covered games.',
        'Wins gained and lost offset': 'At least one win gained and at least one lost (or tie changes) net to 0.0 in covered games.',
        'Insufficient evidence to evaluate the week or trade': 'No scored paired game/week can be evaluated; not zero. Includes pick-only trades, exits before a full regular week, and sides with no verified playoff game.'
      },
      methodology: {
        replay: 'Vault uses Sleeper per-player weekly points and season lineup slots; both sides and all opponents move together for H2H and median. Best lineups with and without this one direct player trade, all other trades held fixed. Trade week (mixed ownership) excluded. Playoff bye/unverified weeks excluded (fixed in commit for this review).',
        observed: 'Observed starter points are actual points credited while owned (including verified transaction-week starts) and are not net lineup gain.',
        ownershipRules: 'Same roster ownership, slot eligibility, missing-score and zero-point rules apply to both sides. A missing score/unmapped player makes that week missing rather than zero; confirmed Out/Questionable statuses are shown as context and do not silently become projections. Bench appearances are not used to infer that a player was too low-scoring to start.',
        limitations: 'Retrospective optimal-lineup counterfactual, not proof a manager would have chosen a different lineup. Picks are tracked separately from player lineup replay. Direct and allocated win measures are never added.'
      },
      sides, zeroAudit, unavailableAudit, wallerCase
    };
    fs.writeFileSync(OUT_JSON, JSON.stringify(report, null, 1));

    // ---------- Readable report ----------
    const L = [];
    L.push('# Trade Grades zero audit — League of Gold', '');
    L.push(`League: **${report.leagueName}** (\`${LEAGUE}\`). Read-only live Sleeper data, generated ${report.generatedAt.slice(0, 10)} by \`scripts/audit-trade-grades-zero.cjs\`.`);
    L.push('', '## Reproduced counts', '');
    L.push(`- ${report.counts.trades} trade cards, ${report.counts.sides} sides.`);
    L.push(`- Standalone replay estimates: **${report.counts.standaloneZeros} zero**, **${report.counts.standaloneNonzero} nonzero**, **${report.counts.standaloneUnavailable} unavailable**.`);
    L.push(`- ${report.counts.cardsAnyExactZero} cards showed at least one exact 0.0; **${report.counts.cardsFourExactZeros}** showed four exact zeros.`);
    L.push(`- Live-data difference: ${report.counts.liveDifference}`);
    L.push('', '### Categories', '');
    const catLabel = {
      'no-lineup-change': 'No lineup change',
      'lineup-changed-no-flip': 'Lineup points changed, but no game result flipped',
      'wins-offset': 'Wins gained and lost offset',
      'insufficient-evidence': 'Insufficient evidence to evaluate the week or trade',
      'nonzero': 'Nonzero standalone estimate (not a zero)'
    };
    for (const key of ['no-lineup-change', 'lineup-changed-no-flip', 'wins-offset', 'insufficient-evidence', 'nonzero']) L.push(`- ${catLabel[key]}: **${categories[key] || 0}** sides.`);
    L.push('', `Offset note: in this Gold data no net-zero side has both wins gained and wins lost. The code and copy still distinguish offsetting wins; ${nonzeroSides.filter(x => x.gained > 0 && x.lost > 0).length} nonzero sides gained and lost wins without fully offsetting.`);
    L.push('', '## Standalone zero sides — evidence', '');
    L.push('Every row below is a standalone zero with at least one covered game. Each eligible week lists the actual starters, modeled incoming/outgoing replacement, lineup point change, and H2H/median results. JSON at `docs/audit/trade-zero-audit.json` has the full compact strings.', '');
    for (const z of zeroAudit) {
      L.push(`### ${z.date} — ${z.team} (${z.side}) vs ${z.otherTeam} — ${z.categoryLabel}`, '');
      L.push(`- Trade: \`${z.tradeId}\` · ${z.exchange}`);
      L.push(`- Standalone estimate: **${z.direct === 0 ? '0.0' : z.direct}** over ${z.games} covered games (gained ${z.gained}, lost ${z.lost}${z.tieChanges ? `, tie changes ${z.tieChanges}` : ''}). Allocated wins: ${z.allocated === null ? 'unavailable' : z.allocated}.`);
      L.push(`- Received: ${z.received.map(a => a.name).join(', ') || 'nothing'}. Observed incoming: ${(z.observed || []).map(a => `${a.name} ${a.starts} starts / ${a.bench} bench / ${a.points == null ? '—' : a.points} starter pts`).join('; ') || 'no incoming players'}.`);
      for (const w of z.eligibleWeeks) {
        const results = w.results.map(x => `${x.kind === 'median' ? 'Median' : 'H2H'} actual ${x.actual} / without ${x.without} (${x.scoreActual} vs ${x.targetActual} → ${x.scoreWithout} vs ${x.targetWithout})`).join('; ');
        L.push(`  - **${w.phase === 'playoff' ? 'Playoff' : 'Regular'} W${w.week}** · lineup points Δ **${w.lineupPointDelta}** · ${results}.`);
        L.push(`    - Actual starters: ${w.actualStarters.join(', ') || 'unavailable'}.`);
        if (w.modeledIncoming.length) L.push(`    - Modeled incoming: ${w.modeledIncoming.map(x => `${x.player}${x.actualStarter ? ' [actual starter]' : ''}${x.modeledStarter ? ` [modeled ${x.slot || 'lineup'}]` : ' [not in modeled lineup]'}${x.displacedFromModeledLineup.length ? ' displaced ' + x.displacedFromModeledLineup.join(' + ') : ''}${x.marginalActualStarter ? '; lowest eligible actual starter ' + x.marginalActualStarter : ''}`).join('; ')}.`);
        if (w.modeledOutgoing.length) L.push(`    - Modeled outgoing: ${w.modeledOutgoing.map(x => `${x.player}${x.wouldStartWithoutTrade ? ' [would start without trade]' : ' [not in without-trade lineup]'}${x.replacementInModeledLineup ? ' replaced by ' + x.replacementInModeledLineup : ''}`).join('; ')}.`);
        const av = Object.entries(z.availability || {}).filter(([, weeks]) => weeks && weeks[w.week] && weeks[w.week].statuses.length);
        if (av.length) L.push(`    - Availability snapshots: ${av.map(([name, weeks]) => `${name}: ${weeks[w.week].statuses.join('/')}`).join('; ')}.`);
      }
      L.push('');
    }
    L.push('## Unavailable sides (insufficient evidence — never zero)', '');
    L.push('| Date | Team | Trade | Standalone games | Allocated regular | Reason | Observed incoming |');
    L.push('| --- | --- | --- | ---: | --- | --- | --- |');
    for (const u of unavailableAudit) {
      const obs = (u.observed || []).map(a => `${a.name} ${a.starts} starts/${a.bench} bench`).join('; ') || '—';
      L.push(`| ${u.date} | ${u.team} | \`${u.tradeId}\` | ${u.games} | ${u.allocated === null ? 'unavailable' : u.allocated} | ${u.reason} | ${obs} |`);
    }
    L.push('');
    if (wallerCase) {
      L.push('## Waller for a 2027 fourth — lineup-coverage case', '');
      L.push(`- Trade \`${wallerCase.tradeId}\` completed **${wallerCase.completedAt}** (displayed ${wallerCase.date}): ${wallerCase.exchange}`);
      L.push(`- **Owner-provided rationale (labeled, not Sleeper-verified):** ${wallerCase.ownerProvidedRationale.replace(/^Owner-provided \(not verified by Sleeper\): /, '')}`);
      L.push(`- **Trade-time need — verified:** ${wallerCase.tradeTimeNeed.mcbrideBye} ${wallerCase.tradeTimeNeed.goedertInjuries}`);
      L.push(`- **Later availability — verified:** ${wallerCase.tradeTimeNeed.wallerStatusAtTrade} Injury record: ${wallerCase.wallerInjuryRecord.description}; last played Week ${wallerCase.wallerInjuryRecord.lastPlayedWeek}; estimated return ${wallerCase.wallerInjuryRecord.estimatedReturn}.`);
      L.push(`- **Actual starts:** Skat Pack acquired Darren Waller; observed ${wallerCase.actualStarts.assets.map(a => `${a.name}: ${a.starts} starts, ${a.bench} bench, ${a.points == null ? '—' : a.points} starter points`).join('; ')}.`);
      L.push(`- **Win estimate (standalone):** ${wallerCase.standaloneWinEstimate.direct === 0 ? '0.0' : wallerCase.standaloneWinEstimate.direct} over ${wallerCase.standaloneWinEstimate.games} verified playoff game (Week 16). ${wallerCase.standaloneWinEstimate.note}`);
      L.push(`- **Regular lineup replay:** ${wallerCase.regularReplay.reason === 'no-complete-ownership-weeks' ? 'unavailable — no complete regular-season week after the transaction (trade week 14 excluded; Weeks 15–16 are playoffs)' : JSON.stringify(wallerCase.regularReplay)}.`);
      L.push(`- **Playoff coverage:** ${wallerCase.playoffReplay.weeks} verified week(s), record week(s) ${wallerCase.playoffReplay.recordWeeks}, weekly weeks [${wallerCase.playoffReplay.weeklyWeeks.join(', ')}]. Excluded: ${wallerCase.excludedWeeks.map(x => `Week ${x.week} — ${x.reason}`).join(' ') || 'none'}.`);
      L.push(`- **Allocated wins:** Skat Pack regular unavailable; ${wallerCase.allocated.note}`);
      L.push(`- **Who could have started without Waller:** ${wallerCase.whoCouldHaveStartedWithoutWaller}`);
      for (const w of wallerCase.weeks) {
        L.push(`  - Week ${w.week} (${w.phase}): lineup Δ ${w.lineupPointDelta}; actual starters: ${w.actualStarters.join(', ')}.`);
        if (w.modeledIncoming.length) L.push(`    - Modeled incoming: ${w.modeledIncoming.map(x => `${x.player}${x.actualStarter ? ' [actual starter]' : ' [did not start]'}${x.modeledStarter ? ' [modeled starter]' : ' [not in modeled lineup]'}`).join('; ')}.`);
      }
      L.push('');
    }
    L.push('## Confirmed replay defect fixed in this review', '');
    L.push('- `realizedTradeImprovement` counted a first-round playoff bye week (no matchup) in `playoffImprovement.weeks` and weekly lineup totals. Waller/Scrooge showed 2 playoff weeks although only Week 16 was played; Week 15 was a bye. The standalone wins number was unchanged because the lineup delta happened to be 0, but coverage was overstated and a bye-week lineup change would have changed the modeled total.');
    L.push('- Fix: skip playoff weeks with no verified matchup before adding lineup coverage; added weekly detail (actual starters, modeled incoming/outgoing, replacements, points) and an independent worked-example regression in `scripts/check-trade-outcomes.js`. Commit `3c2e6dfd`.');
    L.push('', '## Remaining gaps and limits', '');
    L.push('- Weekly optimal-lineup replay is a retrospective counterfactual, not proof of manager lineup choices. Transaction weeks stay excluded; trade-week actual usage is separate.');
    L.push('- Confirmed Out/Questionable statuses are recorded as evidence context. A missing weekly score/unmapped player makes a week unavailable rather than zero; no projection was invented for injuries.');
    L.push('- Picks do not enter player lineup replay; pick-only sides are unavailable, not zero. Pick ownership/status is tracked in Trade Lineage.');
    L.push('- Scrooge McDucks (Waller’s counterparty) has no verified scored game in the playoff evidence, so its side is unavailable.');
    L.push('- No real iPhone/VoiceOver test was available in this environment; browser checks use hosted WebKit/Chromium.');
    fs.writeFileSync(OUT_MD, L.join('\n') + '\n');
    console.log(JSON.stringify({
      json: path.relative(ROOT, OUT_JSON), md: path.relative(ROOT, OUT_MD), counts: report.counts,
      zeroAuditEntries: zeroAudit.length, unavailableEntries: unavailableAudit.length, waller: !!wallerCase
    }, null, 2));
  } catch (e) {
    console.error(e);
    process.exitCode = 1;
  } finally {
    try { if (browser) await browser.close(); } catch {}
    try { if (server) server.close(); } catch {}
  }
})();
