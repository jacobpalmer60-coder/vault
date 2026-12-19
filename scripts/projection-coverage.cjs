'use strict';

// A season-wide player count can pass even when every weekly endpoint is
// empty. Compare each individual week with its last published counterpart.
module.exports = function verifyCoverage(snapshot, prior, length = 17) {
  const coverage = doc => {
    const counts = Array(length).fill(0);
    for (const player of Object.values(doc.players)) {
      if (!player.wk) continue;
      if (typeof player.wk !== 'string' || player.wk.length !== length || /[^01]/.test(player.wk))
        throw Error('Invalid projected availability');
      for (let i=0; i<length; i++) counts[i] += Number(player.wk[i]);
    }
    return counts;
  };
  const next = coverage(snapshot);
  const before = prior?.season === snapshot.season ? coverage(prior) : [];
  if (before.length && snapshot.fromWeek < prior.fromWeek && snapshot.fromWeek !== 1)
    throw Error('Projection vintage regressed');
  for (const player of Object.values(snapshot.players)) {
    if (!Number.isInteger(player.stats?.gp) || player.stats.gp < 1 ||
        Object.values(player.stats).some(x=>!Number.isFinite(x)))
      throw Error('Invalid projection stats');
    if (!player.wk) continue;
    const games = mask => mask.split('1').length - 1;
    const expected = games(player.wk.slice(snapshot.fromWeek-1)) || games(player.wk);
    if (player.stats.gp !== expected) throw Error('Projection denominator disagrees with weekly availability');
  }
  for (let i=0; i<length; i++) {
    // A wide safety margin allows weekly depth and bye changes. Protect
    // even small feeds against an outright loss. Do not require full weekly
    // coverage before Sleeper starts publishing it for a new season.
    if (next[i] < (before[i] || 0) / 2)
      throw Error('Projected player coverage collapsed in week '+(i+1));
  }
  return next;
};
