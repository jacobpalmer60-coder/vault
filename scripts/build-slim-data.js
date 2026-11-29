/* ============================================================
   BUILD SLIM DATA
   Runs in the daily Action after snapshot-value-history.js. Writes small,
   page-ready versions of two big downloads so pages stop fetching ~9 MB
   (compressed) before they can render:

   1. data/history/players-<field>.json — data/player-value-history.json
      (33 MB, every player in six price formats) split into one file per
      format (sf, oneQB, sf_tep, sf_tepp, oneQB_tep, oneQB_tepp), since a
      league only ever uses one. Stored column-wise and delta-encoded:
        { dates: [...], players: { name: [startIdx, firstValue, d1, d2, ...] } }
      where each dN is the change from the previous day and null marks a day
      the player wasn't in that snapshot. A TEP format falls back to the plain
      price on days KTC had no separate TEP number (same fallback as
      Vault.resolveHistoricalValue). Decoded by Vault.fetchPlayerValueHistory.

   2. data/history/player-stats.json — the projected stats some snapshots
      carry, kept separately since only Player Rankings reads them:
        { dates: [...], players: { name: { dateIdx: stats } } }

   3. data/sleeper-players.json — Sleeper's /players/nfl (~15 MB) cut to the
      fields the site reads: first_name, last_name, position, age, team,
      years_exp, injury_status and injury_body_part (so players out long term,
      like those on NFL injured reserve, stay out of this season's lineups).
      Every player is kept (old trades and IDP rosters still need
      names). Also keeps the site to one players/nfl call a day, which is
      what Sleeper asks of API users.
   ============================================================ */
const fs = require('fs/promises');
const path = require('path');

const DATA = path.join(__dirname, '..', 'data');
const HISTORY_DIR = path.join(DATA, 'history');
const FIELDS = [['sf', null], ['oneQB', null], ['sf_tep', 'sf'], ['sf_tepp', 'sf'], ['oneQB_tep', 'oneQB'], ['oneQB_tepp', 'oneQB']];
const SLEEPER_FIELDS = ['first_name', 'last_name', 'position', 'age', 'birth_date', 'team', 'years_exp', 'injury_status', 'injury_body_part'];
const INJURY_FIELDS = ['injury_notes', 'news_updated']; // injured players only, for the injury card

function encodeSeries(values) {
  // values: array aligned to dates, null where missing. Returns [start, first, ...deltas]
  // with nulls for gaps, or null if the player never has a value.
  const start = values.findIndex(v => v != null);
  if (start < 0) return null;
  let end = values.length - 1;
  while (values[end] == null) end--;
  const out = [start, values[start]];
  let last = values[start];
  for (let i = start + 1; i <= end; i++) {
    if (values[i] == null) { out.push(null); continue; }
    out.push(values[i] - last);
    last = values[i];
  }
  return out;
}

async function buildHistory() {
  const hist = JSON.parse(await fs.readFile(path.join(DATA, 'player-value-history.json'), 'utf8'));
  const snaps = [...(hist.snapshots || [])].sort((a, b) => (a.date < b.date ? -1 : 1));
  const dates = snaps.map(s => s.date);
  const names = new Set();
  snaps.forEach(s => Object.keys(s.players || {}).forEach(n => names.add(n)));
  await fs.mkdir(HISTORY_DIR, { recursive: true });

  for (const [field, fallback] of FIELDS) {
    const players = {};
    for (const name of names) {
      const series = snaps.map(s => {
        const e = s.players?.[name];
        if (!e) return null;
        const v = e[field] ?? (fallback ? e[fallback] : undefined);
        return Number.isFinite(v) ? Math.round(v) : null;
      });
      const enc = encodeSeries(series);
      if (enc) players[name] = enc;
    }
    const file = path.join(HISTORY_DIR, `players-${field}.json`);
    await fs.writeFile(file, JSON.stringify({ updated: new Date().toISOString(), dates, players }));
    console.log(`${path.basename(file)}: ${Object.keys(players).length} players`);
  }

  const stats = {};
  snaps.forEach((s, idx) => Object.entries(s.players || {}).forEach(([name, e]) => {
    if (!e.stats) return;
    (stats[name] ||= {})[idx] = e.stats;
  }));
  await fs.writeFile(path.join(HISTORY_DIR, 'player-stats.json'), JSON.stringify({ dates, players: stats }));
  console.log(`player-stats.json: ${Object.keys(stats).length} players`);
}

/* When a player's current listing began, for the injury card (user, 2026-11-04). Sleeper's
   injury_start_date is always empty, so this walks back through our daily snapshots. Moving
   between Out, IR and so on is the same injury, but Questionable turning into Out is new.
   A player listed since the first snapshot gets nothing: we don't know when that began. */
async function listedSince() {
  const now = new Date(), season = now.getUTCMonth() >= 2 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  const text = await fs.readFile(path.join(HISTORY_DIR, `injuries-${season}.jsonl`), 'utf8').catch(() => '');
  const days = text.split('\n').filter(Boolean).map(l => JSON.parse(l));
  const kind = s => (s === 'Questionable' ? 'Q' : 'out');
  return (id, status) => {
    let i = days.length;
    while (i > 0 && days[i - 1].s[id] && kind(days[i - 1].s[id]) === kind(status)) i--;
    if (i === 0) return null;
    return i === days.length ? now.toISOString().slice(0, 10) : days[i].date; // new today: not in the snapshots yet
  };
}

async function buildSleeperPlayers() {
  const res = await fetch('https://api.sleeper.app/v1/players/nfl');
  if (!res.ok) throw new Error('Sleeper players fetch failed: ' + res.status);
  const all = await res.json();
  const since = await listedSince();
  const slim = {};
  for (const [id, p] of Object.entries(all)) {
    const o = {};
    for (const f of SLEEPER_FIELDS) if (p[f] != null) o[f] = p[f];
    if (p.injury_status) {
      for (const f of INJURY_FIELDS) if (p[f] != null) o[f] = p[f];
      const d = since(id, p.injury_status);
      if (d) o.injury_since = d;
    }
    slim[id] = o;
  }
  await fs.writeFile(path.join(DATA, 'sleeper-players.json'), JSON.stringify(slim));
  console.log(`sleeper-players.json: ${Object.keys(slim).length} players`);
}

(async () => {
  // Sleeper player metadata is a separate daily input from KTC history.
  // A KTC outage must not prevent fresh Sleeper names and injury statuses.
  const mode = process.argv[2] || 'all';
  if (!['all', '--history-only', '--players-only'].includes(mode)) throw Error('Unknown build-slim-data mode: ' + mode);
  if (mode !== '--players-only') await buildHistory();
  if (mode !== '--history-only') await buildSleeperPlayers();
})().catch(e => { console.error(e); process.exit(1); });
