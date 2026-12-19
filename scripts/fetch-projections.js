// Fetches fantasy projections from Sleeper's (undocumented but public, CORS-enabled)
// projections API and writes data/projections.json.
//
// Each entry is keyed by Sleeper's own player_id — the same ID used in league rosters,
// so no name-matching is needed. We store raw per-category projected stats (receptions,
// yards, TDs, etc.) rather than precomputed fantasy points: every league scores
// differently (PPR vs half-PPR, TE premium, first-down bonuses...), and vault-core.js
// dot-products these against each league's *actual* `scoring_settings` from Sleeper to
// get an exact, league-accurate projection instead of assuming one generic format.
//
// Hybrid of two Sleeper endpoints, because neither alone covers everything:
//  - The per-week endpoint (weeks 1-FANTASY_WEEKS, summed) gives real opponent-by-
//    opponent projections and each player's own real bye week (gp = actual weeks
//    with a projection). But Sleeper only models real weekly production for the
//    ~470 players who matter for a given week — everyone else's weekly row is just
//    an ADP placeholder with no per-category stats at all.
//  - The season-long endpoint covers the full ~3000-player universe (every dynasty
//    stash and deep bench piece), but reports the same gp:18 placeholder for every
//    player (the week count of the season, not a real games-played figure), and its
//    season total doesn't equal the sum of its own weekly projections for reasons
//    Sleeper doesn't expose (checked directly — e.g. Christian McCaffrey's season
//    total sits ~22% below the sum of his 18 weekly projections).
//
// Weekly players also get `wk`: one character per week 1-FANTASY_WEEKS, '1' when
// Sleeper projects him to score that week, '0' for a bye or a week he's expected
// to miss (Sleeper zeroes out injured players until their projected return, e.g.
// a season-ending surgery is all 0s from then on), and `wp`: his projected PPR
// points each week (0 for those weeks). The site builds this season's lineups
// week by week from them (Vault.seasonLineupDetail), `wp` as each week's
// matchup relative to his average.
//
// Rest of season: a weekly player's stats and gp cover only the weeks still to
// play (Sleeper's current NFL week on), so his PPG follows his current role and
// health, not projections for weeks already played. Out for every week left: the
// whole season instead, so his PPG stays his rate when he plays. Preseason and
// offseason: the whole season. Runs every 3 hours (refresh-projections.yml) as
// well as nightly, since Sleeper updates projections through the week.
// So: use the real weekly sum wherever Sleeper actually provides one (real variance,
// real bye), and fall back to the season-long total for everyone else, dividing it
// by FANTASY_WEEKS - 1 rather than trusting Sleeper's placeholder gp — this league's
// regular season is 17 weeks with one bye apiece, so 16 real games is the right
// denominator regardless of which of a player's 17 real-life games falls in NFL
// week 18 (outside this league's season).
import verifyCoverage from './projection-coverage.cjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SKILL_POSITIONS = ['QB', 'RB', 'WR', 'TE'];
// Two-way players are listed by their defensive spot (Travis Hunter: position
// "DB", fantasy_positions DB/WR); keep them under their offensive position.
const skillPos = player => (SKILL_POSITIONS.includes(player?.position) ? player.position : (player?.fantasy_positions || []).find(p => SKILL_POSITIONS.includes(p)));
const DROP_PREFIXES = ['adp_', 'pos_rank_', 'rank_'];
const DROP_KEYS = new Set(['cmp_pct', 'pts_ppr', 'pts_half_ppr', 'pts_std']);
const FANTASY_WEEKS = 17;
const FALLBACK_GAMES = FANTASY_WEEKS - 1;

function currentSeason() {
  const now = new Date();
  // Jan/Feb still belongs to the prior season (playoffs); Sleeper's projections for
  // the new season are reliably up by March.
  return now.getMonth() <= 1 ? now.getFullYear() - 1 : now.getFullYear();
}

function filterStats(stats) {
  const out = {};
  for (const [k, v] of Object.entries(stats || {})) {
    if (DROP_KEYS.has(k)) continue;
    if (DROP_PREFIXES.some(p => k.startsWith(p))) continue;
    if (typeof v === 'number') out[k] = v;
  }
  return out;
}

async function main() {
  const season = currentSeason();
  const [seasonRows, ...weeks] = await Promise.all([
    fetch(`https://api.sleeper.app/projections/nfl/${season}?season_type=regular`).then(r => {
      if (!r.ok) throw new Error(`Season fetch failed: ${r.status} ${r.statusText}`);
      return r.json();
    }),
    ...Array.from({ length: FANTASY_WEEKS }, (_, i) => i + 1).map(week =>
      fetch(`https://api.sleeper.app/projections/nfl/${season}/${week}?season_type=regular`).then(r => {
        if (!r.ok) throw new Error(`Week ${week} fetch failed: ${r.status} ${r.statusText}`);
        return r.json();
      })
    )
  ]);

  // Base coverage: every skill-position player Sleeper has a season-long row for,
  // with gp overridden to the real fallback games figure (see header comment).
  const players = {};
  for (const row of seasonRows) {
    const pos = skillPos(row.player);
    if (!SKILL_POSITIONS.includes(pos)) continue;
    if (!row.player_id) continue;
    const stats = filterStats(row.stats);
    stats.gp = FALLBACK_GAMES;
    players[row.player_id] = {
      name: `${row.player.first_name || ''} ${row.player.last_name || ''}`.trim(),
      pos,
      team: row.player.team || '',
      stats
    };
  }

  // First week still to play (see header). Sleeper's state says which NFL week
  // it is; anything but the regular season of this projection year uses all weeks.
  const state = await fetch('https://api.sleeper.app/v1/state/nfl').then(r => (r.ok ? r.json() : null)).catch(() => null);
  if (!state?.season || !state.season_type ||
      (state.season_type === 'regular' && !(Number.isInteger(+state.week) && +state.week >= 1 && +state.week <= 18)))
    throw Error('Missing NFL state, refusing to change projection vintage');
  const fromWeek = state && String(state.season) === String(season) && state.season_type === 'regular' ? Math.max(1, +state.week || 1) : 1;

  // Overlay real weekly sums wherever Sleeper actually provides them, replacing
  // the season-long fallback entirely (real gp, real per-week variance) rather
  // than blending the two together.
  const weeklySums = {};
  for (const [w, rows] of weeks.entries()) {
    for (const row of rows) {
      const pos = skillPos(row.player);
      if (!SKILL_POSITIONS.includes(pos)) continue;
      if (!row.player_id) continue;
      const weekStats = filterStats(row.stats);
      // A bye or a week he's out has no stats, or only stray ones (a few kick
      // return yards, gp: 1) worth 0 fantasy points; neither counts as a game.
      const pts = row.stats || {};
      if (!Object.keys(weekStats).length || !(pts.pts_ppr > 0 || pts.pts_half_ppr > 0 || pts.pts_std > 0)) continue;
      let acc = weeklySums[row.player_id];
      if (!acc) acc = weeklySums[row.player_id] = { name: `${row.player.first_name || ''} ${row.player.last_name || ''}`.trim(), pos, team: row.player.team || '', stats: {}, ros: {}, wk: '0'.repeat(FANTASY_WEEKS), wp: new Array(FANTASY_WEEKS).fill(0) };
      if (acc.wk[w] === '1') throw Error('Duplicate projection row in week ' + (w + 1));
      weekStats.gp = 1; // Count eligible weeks even when source gp is absent or fractional.
      for (const [k, v] of Object.entries(weekStats)) {
        acc.stats[k] = (acc.stats[k] || 0) + v;
        if (w + 1 >= fromWeek) acc.ros[k] = (acc.ros[k] || 0) + v;
      }
      acc.wk = acc.wk.slice(0, w) + '1' + acc.wk.slice(w + 1);
      acc.wp[w] = Math.round((pts.pts_ppr || pts.pts_half_ppr || pts.pts_std || 0) * 10) / 10;
    }
  }
  let rosCount = 0;
  for (const [pid, p] of Object.entries(weeklySums)) {
    const { ros, ...rest } = p;
    if (ros.gp > 0) { rest.stats = ros; rosCount++; }
    players[pid] = rest;
  }

  const count = Object.keys(players).length;
  if (count < 500) {
    throw new Error(`Only got ${count} skill-position players — API shape probably changed, refusing to overwrite`);
  }
  const weeklyCount = Object.keys(weeklySums).length;

  const payload = {
    source: 'api.sleeper.app/projections (weekly sum where available, season-long fallback otherwise)',
    season,
    fromWeek,
    updated: new Date().toISOString(),
    count,
    players
  };

  const outPath = path.join(__dirname, '..', 'data', 'projections.json');
  const prior = await fs.readFile(outPath, 'utf8').then(JSON.parse).catch(error => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
  verifyCoverage(payload, prior, FANTASY_WEEKS);
  await fs.mkdir(path.dirname(outPath), { recursive: true });
  await fs.writeFile(outPath, JSON.stringify(payload));
  console.log(`Wrote ${count} players (season ${season}, rest of season from week ${fromWeek}) to ${outPath} — ${weeklyCount} from real weekly sums (${rosCount} rest of season), ${count - weeklyCount} from season-long fallback.`);
}

main().catch(e => { console.error(e); process.exit(1); });
