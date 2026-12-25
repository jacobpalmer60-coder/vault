/* Daily injury statuses, kept so a "react to news" adjustment for Vault values can be
   tested one day (2026-10-19). KTC moves the day news hits; values learned from trades
   wait until people trade. To check whether nudging a value when a player's status
   changes would have helped, we need to know when statuses changed, and Sleeper's
   player list only says what they are now.

   Appends one line per day to data/history/injuries-<season>.jsonl:
     { "date": "2026-10-19", "s": { "<sleeper id>": "Out", ... } }
   QB / RB / WR / TE with any status (Questionable, Doubtful, Out, IR, PUP, Sus, ...).
   Reads the trimmed player list build-slim-data.js writes (run after it). A day
   already recorded is replaced, so re-runs are safe. The index lists available
   injury seasons so consumers never request absent historical files. */
const fs = require('fs');
const path = require('path');
const { atomicWriteFileSync, atomicWriteJsonSync } = require('./lib-atomic-write.cjs');

const ROOT = path.join(__dirname, '..');
const HISTORY = path.join(ROOT, 'data', 'history');
const players = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'sleeper-players.json'), 'utf8'));
const list = players.players || players;
const date = new Date().toISOString().slice(0, 10);
const now = new Date(), season = now.getUTCMonth() >= 2 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
const s = {};
for (const [id, p] of Object.entries(list)) {
  if (!p || !p.injury_status || !['QB', 'RB', 'WR', 'TE'].includes(p.position)) continue;
  s[id] = p.injury_status;
}
fs.mkdirSync(HISTORY, { recursive: true });
const file = path.join(HISTORY, `injuries-${season}.jsonl`);
const kept = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').filter(l => {
  if (!l) return false;
  try { const row = JSON.parse(l); return row && typeof row === 'object' && row.date && row.s && typeof row.s === 'object' && !l.startsWith(`{"date":"${date}"`); }
  catch { return false; }
}) : [];
kept.push(JSON.stringify({ date, s }));
const nextText = kept.join('\n') + '\n';
if (!s || Object.keys(s).length === 0) throw new Error('No injury statuses found; refusing to overwrite known-good injury log');
atomicWriteFileSync(file, nextText);

// Maintain an explicit index of seasons that actually exist. Consumers fetch the
// index first and never probe absent files such as injuries-2025.jsonl.
const indexFile = path.join(HISTORY, 'injuries-index.json');
let index = { schema: 'vault-injuries-index-v1', updatedAt: null, seasons: {} };
try {
  const parsed = JSON.parse(fs.readFileSync(indexFile, 'utf8'));
  if (parsed && typeof parsed === 'object' && parsed.schema === 'vault-injuries-index-v1' && parsed.seasons && typeof parsed.seasons === 'object' && !Array.isArray(parsed.seasons)) {
    index = { schema: parsed.schema, updatedAt: parsed.updatedAt || null, seasons: { ...parsed.seasons } };
  }
} catch (err) {
  // Missing or unreadable index: rebuild from the files present on disk.
}
for (const name of fs.readdirSync(HISTORY)) {
  const m = /^injuries-(\d{4})\.jsonl$/.exec(name);
  if (m && fs.statSync(path.join(HISTORY, name)).size > 0) index.seasons[m[1]] = name;
}
index.seasons[String(season)] = `injuries-${season}.jsonl`;
index.updatedAt = now.toISOString();
const sortedSeasons = Object.fromEntries(Object.entries(index.seasons).sort(([a], [b]) => Number(a) - Number(b)));
index.seasons = sortedSeasons;
atomicWriteJsonSync(indexFile, index, { space: 2 });
console.log(`injuries: ${Object.keys(s).length} players with a status on ${date} -> ${path.relative(ROOT, file)}; indexed seasons ${Object.keys(sortedSeasons).join(', ')}`);
