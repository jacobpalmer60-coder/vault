/* ============================================================
   TRADE COACH (Trade Calculator)
   A pop-up, one decision a screen: what you want to trade around, your plan
   for it, the best fits, then the trade itself with a live read, each change
   checked against the other manager (negJudgeFor: value plus their lineup,
   timeline, needs and trading style). Negotiate answers round by round
   (negotiation.js).

   Uses the Trade Calculator's globals (teams, slots, teamOf, selectedA/B,
   assetsFor) and negotiation.js (negJudgeFor, negContextFor, negLean,
   negNames, negKeys, negLoad, negOffer, negPreloadStyles, sumValue).
   ============================================================ */
const Coach = { option: 'best', step: 'type', shopKey: null, targetKey: null, wantPos: null, wantKind: 'starter', upKey: null, teamId: null, downKey: null, downSame: false, pos: null, results: {}, busy: false, mine: { must: [], keep: [], never: [], groups: [] }, theirs: { must: [], keep: [], never: [], groups: [] }, benchOnly: false, maxPieces: 0, picker: { open: false, q: '', pos: 'ALL' } };

// A breather between steps of a search, so the page stays responsive. A message,
// not setTimeout: browsers stretch timers to a second or more in a background tab,
// so switching tabs mid-search made it crawl (2026-10-23).
const coachTick = (() => {
  if (typeof MessageChannel === 'undefined') return () => new Promise(r => setTimeout(r, 0));
  const ch = new MessageChannel(), waiting = [];
  ch.port1.onmessage = () => { const r = waiting.shift(); if (r) r(); };
  return () => new Promise(r => { waiting.push(r); ch.port2.postMessage(0); });
})();

const coachSetPlan = mode => setTeamTimeline(coachMe().rosterId, mode);
const coachMe = () => teamOf('A'); // the calculator's left side is always your team
// How every list ranks trades (2026-10-07): Fair both ways first (within
// FAIR_PCT either way), then by how much each improves your team: the
// calculator's verdict score (improvementOf in trade.html, Vault.tradeImprovement),
// best first. Only trades that make your team better are listed (coachImproves).
// Before, the coach ranked closest to even, and before that the most in your
// favor that they'd still take.
const coachScoreMemo = new Map();
// o: a judge result (has .an) or an offer { partner, give, get }.
function coachScore(o) {
  coachCacheFor(coachMe());
  if (o.an) { const score=improvementOf(o.an,'A').score; return Number.isFinite(score)?score:-Infinity; }
  if ('score' in o) return Number.isFinite(o.score)?o.score:-Infinity;
  const id = `${o.partner.rosterId}:${negKeys(o.give).join()}>${negKeys(o.get).join()}:${Vault.planOverride[coachMe().rosterId] || ''}`;
  if (!coachScoreMemo.has(id)) {
    const score=improvementOf(coachJudged(coachMe(), o.partner, o.give, o.get).an, 'A').score;
    coachScoreMemo.set(id,Number.isFinite(score)?score:-Infinity);
  }
  const score=coachScoreMemo.get(id);
  return Number.isFinite(score)?score:-Infinity;
}
// Ranking uses the same active contextual judgment as the calculator; no retired value-credit clamp.
function coachRankScore(o) {
  coachCacheFor(coachMe());
  const imp = o.an ? improvementOf(o.an, 'A') : null;
  if (imp) return Number.isFinite(imp.score)?imp.score:-Infinity;
  const id = `rank:${o.partner.rosterId}:${negKeys(o.give).join()}>${negKeys(o.get).join()}:${Vault.planOverride[coachMe().rosterId] || ''}`;
  if (!coachScoreMemo.has(id)) {
    const i2 = improvementOf(coachJudged(coachMe(), o.partner, o.give, o.get).an, 'A');
    coachScoreMemo.set(id, Number.isFinite(i2.score)?i2.score:-Infinity);
  }
  return coachScoreMemo.get(id);
}
const coachKey = o => -coachRankScore(o); // strategic rank; eligibility remains separate
// A suggestion has to make sense for both teams (user, 2026-10-09):
// - the other manager has a reason to take it: at least a Toss-up for them;
// - it doesn't hurt either roster (roster fit not meaningfully negative, -1 or better, for either side);
// - no throw-ins: every piece is worth at least COACH_MIN_PIECE of its side's best;
// - you don't give up value (COACH_VALUE_FLOOR);
// - the price is Fair on trade value and not Unfair on KTC's calculator (coachPriceFair).
// Best trades then lists them best for you first (Good trade or better at the
// top), down to Slight edge.
const COACH_THEIR_MIN = -6, COACH_MIN_PIECE = 0.2;
// Go all-in and Fix a position may pay a premium, but not hand the other team a
// Bad trade or worse (2026-10-20: Go all-in offered Kenneth Walker out of a
// 100%-odds contender, Terrible for them). In accepted 2024-2025 in-season trades
// (VaultValues contender-sellers.js), contenders at 85%+ playoff odds gave up 5+
// points a week in 2.2% of their trades, and not for extra value (same median
// price as their other trades); Bad or worse for them in 5%, Terrible in 0.5%.
const COACH_UPGRADE_THEIR_MIN = -15;
// A price both managers would take: Fair on trade value (under FAIR_PCT off either way),
// and not Unfair on KTC's own calculator (under LOPSIDED_PCT), since most managers check
// an offer there. Go all-in may still overpay (that's its point), but not short the
// other team. Sell high, Buy low and Shop a player are exempt: their point is the gap
// between KTC and what players actually trade for, priced at market.
// History: from 2026-10-09 (user: "they'd never accept", "doesn't match KTC") this was
// Fair on KTC (under 14%). KTC's consolidation adjustment is so steep that only 25% of
// real accepted trades read Fair there (12-17% of 2-for-1s and 3-for-1s), so with the
// other team's verdict it let through 18% of trades managers actually made. This rule
// lets through 40% (2026-10-24, user's choice; VaultValues acceptance-check.js).
const coachKtcPct = (give, get) => { if(!give.length||!get.length||![...give,...get].every(x=>Number.isFinite(x?.value)&&x.value>0))return null; const k = Vault.ktcSideValues(give, get); return (k.valueB - k.valueA) / (((k.valueA + k.valueB) / 2) || 1) * 100; };
const coachTvPct = (give, get) => { const v = Vault.marketSideValues(give, get); return v.priced !== false ? (v.valueB - v.valueA) / (((v.valueA + v.valueB) / 2) || 1) * 100 : null; };
const coachPriceFair = (give, get, option, a=null,b=null) => {
  const p=coachTvPct(give,get),k=coachKtcPct(give,get);
  if(!Number.isFinite(p)||!Number.isFinite(k)||Math.abs(k)>=VAULT_CONFIG.LOPSIDED_PCT||![...give,...get].every(x=>Number.isFinite(x.value)&&x.value>0)||!give.length||!get.length)return false;
  if(Math.abs(p)<VAULT_CONFIG.FAIR_PCT)return true;
  return false; // no empirically justified premium; research-only adapters cannot loosen this
};
// Not asking for the other team's cornerstone (Vault.cornerstone: its best
// player, or a contender's top 3): managers rarely trade them at any fair price.
// Get a player (you name the target) and the price plays you start from your
// own player skip this.
const coachAsksCornerstone = (partner, get) => get.some(a => Vault.cornerstone(partner, a));
// Options that are about the price: these keep Toss-ups too.
const COACH_PRICE_PLAYS = new Set(['shop', 'sellhigh', 'buylow']);
const coachValuePct = o => { const tv = Vault.marketSideValues(o.give, o.get); return tv.priced !== false ? (tv.valueB - tv.valueA) / (((tv.valueA + tv.valueB) / 2) || 1) * 100 : null; };
// Get a player and Fix a position may pay a little over value for the player or the
// help you're after (user, 2026-10-24: "if you're wanting to fix aren't you expecting
// to pay over a little?"); the card shows how much.
// Trades with one team too when you're the buyer, getting the best piece in the deal
// (user, 2026-10-24: "The buyer doesn't set the price. Seller does").
// The other team's verdict score for the same trade (memoized like coachScore).
function coachTheirScore(o) {
  coachCacheFor(coachMe());
  const id = `them:${o.partner.rosterId}:${negKeys(o.give).join()}>${negKeys(o.get).join()}:${Vault.planOverride[coachMe().rosterId] || ''}`;
  if (!coachScoreMemo.has(id)) {
    const score=improvementOf(coachJudged(coachMe(), o.partner, o.give, o.get).an, 'B').score;
    coachScoreMemo.set(id,Number.isFinite(score)?score:-Infinity);
  }
  const score=coachScoreMemo.get(id);
  return Number.isFinite(score)?score:-Infinity;
}
// They have to come out fine too: the same verdict score from their side (their
// value, roster fit, timeline, and this season's points if they're playing to
// win now) can't be negative. The accept guess alone let through trades that
// were a Bad trade for nearly every partner (2026-10-07: Walker's contender
// handing over Kenneth Walker for picks mid-season), so a manager would say no.
// Would they take it? The market's read only (2026-10-08): inside what managers
// usually pay for every piece (marketAcceptable: each piece's middle-half price
// range), which fit 81% of real trades it never saw. Not the manager's own trade
// history (the user's call), and not their verdict score: on 27,327 real 2025
// trades only 18% left both teams "not worse", so that rule threw out most real deals.
const coachMarketOK = (give, get) => typeof marketAcceptable !== 'function' || !Market.data || Market.data.failed || marketAcceptable(league, give, get)?.level === 'acceptable';
// Same-position 1-for-1 swaps rarely happen at even value (the two players are
// usually worth different amounts), so they're skipped unless something's going
// on with one of them: hurt, or sliding (COACH_FALLING of his KTC value lost over
// the trend window, 90 days), like Justin Herbert in October 2026 (Chargers 0-4,
// down 22%). User, 2026-10-07.
const COACH_FALLING = 0.15;
const coachFalling = a => a.type === 'player' && a.trend != null && a.value - a.trend > 0 && -a.trend / (a.value - a.trend) >= COACH_FALLING;
const coachSameSpotSwap = o => o.give.length === 1 && o.get.length === 1 && (o.give[0].type === 'pick' ? o.get[0].type === 'pick' : o.give[0].pos === o.get[0].pos)
  && !Vault.injuryText(o.give[0]) && !Vault.injuryText(o.get[0]) && !coachFalling(o.give[0]) && !coachFalling(o.get[0]);

// Your team after a trade, for lineup gains.
function coachAfter(meId, partnerId, give, get) {
  const { pool } = Vault.simulateTrade(teams, slots, meId, partnerId, give, get);
  return pool.find(t => t.rosterId === meId);
}

// Your side (the "Your side" box): pieces every suggestion must include,
// pieces to keep, and whole groups (a position, or picks) never to trade.
// Must-include wins over a group toggle, and over protecting your starters.
const coachGroup = a => (a.type === 'pick' ? 'PICK' : a.pos);
const coachMust = me => Coach.mine.must.map(k => me.assets.find(a => a.key === k)).filter(Boolean);
function coachOffLimits(me) {
  const off = new Set(Coach.mine.keep);
  me.assets.forEach(a => { if (Coach.mine.never.includes(coachGroup(a))) off.add(a.key); });
  // Quick filter "Pay with: Picks and bench": none of your starters go out.
  if (Coach.benchOnly) (me.lineup || []).forEach(s => { if (s.id) off.add('p_' + s.id); });
  Coach.mine.must.forEach(k => off.delete(k));
  return off;
}
// "Must include a" (Your side) / "Must get a" (Their side): every suggestion
// sends at least one of each chosen group (a position, or a pick) and brings
// back at least one of each of theirs.
const coachGroupsOK = (give, get) => Coach.mine.groups.every(g => give.some(a => coachGroup(a) === g)) && Coach.theirs.groups.every(g => get.some(a => coachGroup(a) === g));
// Their side (the "Their side" box): pieces a trade must bring back (which
// limits it to the teams that own them), pieces you don't want, and groups
// you'll never take. Must-get wins over a group toggle.
const coachTheirMust = t => Coach.theirs.must.map(k => t.assets.find(a => a.key === k)).filter(Boolean);
const coachPartnerOK = t => !Coach.theirs.must.length || coachTheirMust(t).length > 0;
const coachTheirOff = a => !Coach.theirs.must.includes(a.key) && (Coach.theirs.keep.includes(a.key) || Coach.theirs.never.includes(coachGroup(a)));

// Packages of your pieces for `get` that `partner` would accept, best for you
// first, at most `perLead` per lead piece so the list isn't the same offer
// with different filler. Every package includes your must-include pieces and
// nothing off limits. When they'd take a package that overpays them, they add
// one of their smaller pieces (not one you ruled out) to bring it back to Fair.
function coachOffers(me, partner, get, { protect = new Set(), ceiling = null, limit = 1, perLead = 1, option = null, discovery = null } = {}) {
  if (!coachPartnerOK(partner)) return [];
  ceiling=ceiling??(option?25:VAULT_CONFIG.FAIR_PCT);
  get = [...get, ...coachTheirMust(partner).filter(a => !get.includes(a))];
  if(discovery && !get.every(a=>discovery.snapshot.valid(partner,a)))return [];
  const want = sumValue(get);
  const must = coachMust(me), mustVal = sumValue(must), mustKeys = new Set(negKeys(must)), off = coachOffLimits(me);
  if(discovery && must.some(a=>!discovery.snapshot.canSend(a)))return [];
  const pool = me.assets.filter(a => (!discovery||discovery.snapshot.canSend(a)) && !protect.has(a.key) && !off.has(a.key) && !mustKeys.has(a.key) && a.value >= want * (discovery ? 0.04 : 0.08) && a.value + mustVal <= want * 1.4)
    .sort((x, y) => (discovery?discovery.snapshot.paymentOrder(partner,x,y):0)||y.value-x.value).slice(0,14);
  const packs = must.length ? [[...must]] : [];
  pool.forEach((a, i) => {
    packs.push([...must, a]);
    pool.slice(i + 1).forEach(b => { const s = mustVal + a.value + b.value; if (s >= want * 0.7 && s <= want * 1.7) packs.push([...must, a, b]); });
  });
  if(discovery){
    const head=pool.slice(0,7);
    for(let i=0;i<head.length;i++)for(let j=i+1;j<head.length;j++)for(let k=j+1;k<head.length;k++)
      packs.push([...must,head[i],head[j],head[k]]);
    return coachDiscoveryScreen(me,partner,get,packs,discovery,limit);
  }
  // A package's edge is never closer to even than its plain value gap (Vault.
  // blendedFairness; with the factor cap at 60 a fit can't flip its sign either),
  // so one that overpays by the ceiling or more can't be taken as is. Those are
  // only graded below if they could be among the closest overpays to balance
  // back (2026-10-23, faster first search: same offers, far fewer gradings).
  const valueEdge = give => {
    const { valueA, valueB } = Vault.marketSideValues(give, get), avg = (valueA + valueB) / 2 || 1;
    return Math.sign((valueA - valueB) || 1) * (Math.abs(valueA - valueB) / avg * 100);
  };
  const deferred = [];
  let seq = 0; // each package's place in the original order, for ties
  const judge = list => list.filter(give => coachMarketOK(give, get)).flatMap(give => {
    const i = seq++, v = valueEdge(give);
    if (v >= ceiling) { deferred.push({ give, v, i }); return []; }
    return [{ give, j: coachJudged(me, partner, give, get), i }];
  });
  const offer = x => ({ partner, give: x.give, get, edge: x.j.edge, score: coachScore(x.j) });
  // Only offers the other team would take (option: the list's own check, coachTheyTake),
  // before keeping the best for you: the best-for-you ones were lowballs they'd turn
  // down, so Get a player listed nothing (2026-10-24: Josh Allen's 8 offers all -13 to
  // -24 for his team, under the -6 the list needs, with fair offers cut before the check).
  const takes = o => Number.isFinite(o.score) && (!option || coachTheyTake(o, option));
  let taken = judge(packs);
  let found = taken.filter(x => valueEdge(x.give) < ceiling).map(offer).filter(takes);
  if (found.length < limit) {
    const top = pool.slice(0, 10), triples = [];
    top.forEach((a, i) => top.slice(i + 1).forEach((b, k) => top.slice(i + k + 2).forEach(c => {
      const s = mustVal + a.value + b.value + c.value;
      if (s >= want * 0.9 && s <= want * 2.2) triples.push([...must, a, b, c]);
    })));
    const t3 = judge(triples);
    taken = taken.concat(t3);
    found = found.concat(t3.filter(x => valueEdge(x.give) < ceiling).map(offer).filter(takes));
  }
  // Balance it back: the closest overpays, each with the one piece of theirs
  // that brings it to Fair while leaving you best off.
  const closest = () => taken.filter(x => x.j.edge >= VAULT_CONFIG.FAIR_PCT).sort((x, y) => x.j.edge - y.j.edge || x.i - y.i).slice(0, 12);
  let over = closest();
  // Overpays set aside above, smallest gap first, until none left can beat the 12th.
  for (const d of deferred.sort((x, y) => x.v - y.v)) {
    if (over.length >= 12 && d.v > over[11].j.edge) break;
    taken.push({ give: d.give, j: coachJudged(me, partner, d.give, get), i: d.i });
    over = closest();
  }
  if (over.length) {
    const inGet = new Set(negKeys(get));
    const fillers = partner.assets.filter(a => !inGet.has(a.key) && !coachTheirOff(a) && a.value >= want * 0.05 && a.value <= want * 0.6)
      .sort((x, y) => y.value - x.value).slice(0, 12);
    over.forEach(x => {
      let best = null;
      fillers.forEach(fl => {
        const g2 = [...get, fl];
        const j = coachJudged(me, partner, x.give, g2);
        if (coachMarketOK(x.give, g2) && j.edge < VAULT_CONFIG.FAIR_PCT && (!best || coachKey({ edge: j.edge, an: j.an }) < coachKey(best)) && takes({ partner, give: x.give, get: g2 })) best = { partner, give: x.give, get: g2, edge: j.edge, score: coachScore(j), note: `They add ${Vault.escapeHtml(fl.name)} to even it out.` };
      });
      if (best) found.push(best);
    });
  }
  const count = new Map();
  return found.filter(o => coachGroupsOK(o.give, o.get)).sort((x, y) => coachKey(x) - coachKey(y)).filter(o => {
    const lead = ([...o.give].filter(a => !mustKeys.has(a.key)).sort((x, y) => y.value - x.value)[0] || { key: 'must' }).key;
    const n = count.get(lead) || 0;
    if (n >= perLead) return false;
    count.set(lead, n + 1);
    return true;
  }).slice(0, limit);
}

// Sell high goes to the managers who pay up first: a partner whose league trades
// show them paying PAYS_UP_AT % or more over market for a position (in PAYS_UP_MIN
// trades or more, market-data.js marketOverpay) ranks that much higher for it
// (up to PAYS_UP_MAX points), and the card says so.
const PAYS_UP_AT = 8, PAYS_UP_MIN = 2, PAYS_UP_MAX = 15;
// Best trades' candidates and their grades, kept for the same team, timeline and
// rosters (2026-10-23, "Faster Coach"): building them takes about 3 seconds and
// grading about 1.5, and a filter change or Search again doesn't change either.
// `me` is a new object whenever the league's rosters reload, which starts over.
const coachCache = { me: null, plan: null, styles: null, pool: null, judged: new Map() };
function coachCacheFor(me) {
  // The answer depends on both teams' plans, league roster composition AND
  // the other manager's observed trade style. Never reuse stale judgments
  // after the league or negotiation history changes.
  const plan=JSON.stringify(Vault.planOverride||{});
  const styles=Negotiation.styles||null;
  if(coachCache.me!==me||coachCache.plan!==plan||coachCache.styles!==styles){
    Object.assign(coachCache,{me,plan,styles,pool:null,judged:new Map()});
    coachScoreMemo.clear();
  }
  return coachCache;
}
function coachJudged(me, partner, give, get) {
  const c = coachCacheFor(me), id = `${partner.rosterId}:${negKeys(give).join()}>${negKeys(get).join()}`;
  if (!c.judged.has(id)) c.judged.set(id, negJudgeFor(me, give, partner, get, negContextFor(partner)));
  return c.judged.get(id);
}

// Every list's last check: good enough for you (price plays: anything but a
// losing trade), no value given up, not bad for them (Fix a position and Go
// all-in: COACH_UPGRADE_THEIR_MIN, as their search uses), a fair price
// (coachPriceFair), no cornerstone, no same-spot swap. coachUpgrades runs it while
// picking each target's offers (2026-10-23: it kept the first offer per target
// and only then filtered, so James Cook was dropped for a package KTC calls
// off while his third package passed everything).
// The other team's side: their verdict at least the list's minimum,
// and a fair price (coachPriceFair) where that applies. coachOffers checks it too.
function coachTheyTake(o, option) {
  const theirMin = option === 'position' || option === 'contend' ? COACH_UPGRADE_THEIR_MIN : COACH_THEIR_MIN;
  // The displayed negotiation answer and Coach's recommendation must use the
  // same manager acceptance decision. An appealing price and positive verdict
  // are not, alone, proof that the receiving manager would accept.
  const j = coachJudged(coachMe(), o.partner, o.give, o.get);
  const mine=coachScore(o),theirs=coachTheirScore(o);
  return j.accepts && Number.isFinite(mine) && Number.isFinite(theirs) && theirs >= theirMin &&
    (COACH_PRICE_PLAYS.has(option) || option === 'downtier' || coachPriceFair(o.give, o.get, option, improvementOf(j.an,'A'), improvementOf(j.an,'B')));
}

// Filler: under 2 pts a week and under 2 points of title odds (1 is within the simulation's wobble).
const COACH_FILLER_PTS = 2, COACH_FILLER_TITLE = 2, COACH_CONTENDER_PCT = 50;
let coachPays = null, coachPaysFor = null;
/* ---------- Quick filters ----------
   Above the results (2026-10-23, user picked "Steer Coach searches"): pay with
   picks and bench only (coachOffLimits), at most N pieces each way, and a
   position to get back (the Positions step's "Must get a", Coach.theirs.groups).
   Each change searches again. */
const coachPiecesOK = (give, get) => !Coach.maxPieces || (give.length <= Coach.maxPieces && get.length <= Coach.maxPieces);
/* ---------- Closest deals ----------
   When a list comes up empty (2026-10-23, user picked "Closest deals when
   empty"): the offers it built that failed the read, each with why, and for
   one that's bad for the other team, the smallest of your other pieces that makes
   it at least a Toss-up for them. Up to COACH_NEAR_SHOW, fixable ones first. */
const COACH_NEAR_SHOW = 3, COACH_NEAR_LOOK = 12;
/* ---------- Panel ---------- */

// option: 'negotiate' (the trade loaded in the builder), or anything else for the
// step-by-step Coach. It picks up where you left off, so closing the pop-up costs
// nothing; Start on the rail begins again.
function openCoach(option) {
  Coach.option = option === 'negotiate' ? 'negotiate' : 'coach';
  setView('coach');
  if (option === 'discover') return coachDiscoverStart();
  renderCoach();
}
// Called when the workspace opens on your team: fresh results, back to step 1.
function coachStart() {
  Coach.results = {};
  Coach.pos = coachDefaultPos();
  Coach.targetKey = null;
  Coach.teamId = null;
  Coach.downKey = null;
  Coach.upKey = null;
  Coach.wantPos = Coach.pos;
  Coach.work = null;
  Coach.flow = null;
  Coach.shownStep = null;
  if (Coach.option !== 'negotiate') Coach.option = 'coach';
  negPreloadStyles();
  renderCoach();
}
const coachOpen = () => view === 'coach' && !document.getElementById('workspace').classList.contains('hidden');
function coachSync() {
  const neg = document.getElementById('negotiation');
  if (neg) neg.classList.toggle('hidden', !(Coach.option === 'negotiate' && Negotiation.rounds.length));
}
// Something the read depends on changed (a timeline, trade history): drop cached judgments and redraw.
function coachReset() {
  coachScoreMemo.clear();
  // Re-read each partner's current profile and their full trade analysis;
  // simply clearing the display score left a cached 'would accept' answer.
  coachCache.me=null;coachCache.plan=null;coachCache.styles=null;coachCache.pool=null;coachCache.judged.clear();
  Coach.results={};
  if(Coach.work)Coach.work.tweaks=null;
  if(coachOpen()){renderCoach();if(Coach.work)coachWorkTweaks()}
}
// From a roster row: Shop (your piece: what to do with it) or Get (their player: build it).
function coachFresh() { Coach.option = 'coach'; Coach.flow = null; Coach.work = null; }
function coachShopFor(key) { coachFresh(); setView('coach'); coachPickAny(key); }
function coachGetFor(key) { coachFresh(); coachPickPlayer(key); }

function coachDefaultPos() {
  const { posPct, needs } = Vault.positionalProfile(coachMe(), teams);
  const order = Object.keys(posPct).sort((x, y) => posPct[x] - posPct[y]);
  return (order.find(p => needs.includes(p)) || order[0] || 'rb').toUpperCase();
}

/* Vault 4.6 trading journey context (trade-context.js): Coach reads the preserved partner/assets
   when no explicit URL override exists and records partner/assets as the Coach trade changes. */
function coachJourneyStore() { try { return (typeof VaultTradeContext !== 'undefined' && VaultTradeContext) || (typeof window !== 'undefined' && window.VaultTradeContext) || null; } catch (e) { return null; } }
function coachJourneyWrite(patch) {
  const C = coachJourneyStore(); if (!C) return;
  try {
    const leagueId = (typeof Vault !== 'undefined' && Vault.getLeagueId) ? String(Vault.getLeagueId() || '') : '';
    const me = (typeof coachMe === 'function') ? coachMe() : null;
    const cur = C.read(leagueId) || {};
    const next = Object.assign({}, cur, patch, { leagueId, myTeamId: me ? String(me.rosterId) : (cur.myTeamId || '') });
    C.write(next, { leagueId });
  } catch (e) {}
}
function coachCanonicalAssets(list) {
  const C = coachJourneyStore();
  return (list || []).map(a => { const k = a && typeof a === 'object' ? (a.key || a.assetKey || '') : a; return C && C.canonicalKey ? C.canonicalKey(k) : k; }).filter(Boolean);
}
function coachPersistWork(w) {
  if (!w || !w.partner) return;
  coachJourneyWrite({ partnerId: String(w.partner.rosterId), give: coachCanonicalAssets(w.give), get: coachCanonicalAssets(w.get) });
}
function coachLoadTrade(o) {
  if (!o) return;
  const selB = document.getElementById('teamB');
  if (selB.value !== String(o.partner.rosterId)) { selB.value = String(o.partner.rosterId); selB.onchange(); }
  negLoad(negKeys(o.give), negKeys(o.get));
  coachJourneyWrite({ partnerId: String(o.partner.rosterId), give: coachCanonicalAssets(o.give), get: coachCanonicalAssets(o.get) });
}

/* ---------- Your side / Their side ---------- */

// Yes is the list's own test (coachTheyTake: their verdict, a Fair price on trade value,
// not Unfair on KTC) and their manager's (negJudgeFor accepts), so Work it out never
// says yes to something the list wouldn't show. Room: how much more you could ask
// before either one turns, about % of trade value (their will over what they ask, and
// the price's distance to Lopsided).
function coachWorkRead(me, w, give = w.give, get = w.get) {
  const j = coachJudged(me, w.partner, give, get), o = { partner: w.partner, give, get }, you = coachValuePct(o);
  const priced = Number.isFinite(you);
  const yes = priced && j.accepts && coachTheyTake(o, w.option);
  const receiver=improvementOf(j.an,'B');
  const roomLimit=VAULT_CONFIG.FAIR_PCT;
  const room = priced ? (yes ? Math.min(j.will - j.ask, roomLimit - you) : j.will - j.ask) : null;
  return { j, o, score: coachScore(o), yes, room, you, priced, them: improvementOf(j.an, 'B') };
}
// Among trades at the same level, the better one for you first.
const coachByScore = (x, y) => y.score - x.score;
// Good for you, then Toss-ups, then the ones that lean bad (user, 2026-11-04: selling Ja'Marr
// Chase listed two Leans bad deals first). Your score orders trades within those.
const COACH_LEVEL_ORDER = { good: 0, tossup: 1, bad: 2 };
const coachLevelRank = r => COACH_LEVEL_ORDER[Vault.verdictTier(r.score).level] ?? 1;
// Among those, 2-for-1s before 1-for-1s, anything bigger after (user, 2026-11-04). In the 2.15M
// trades of Trade Lab, 2-for-1s are the most common deal (27.8%, 1-for-1s 26.5%) and land closer:
// typically 6.3% apart against 14.4%. Which way depends on you: at an even price the side
// that got fewer pieces was ahead later only 37% of the time, though consolidating helped
// contenders win titles. So contenders send two first, rebuilders get two first, and flexible
// teams either. Selling or down-tiering, you're the one getting more, so adding a piece of your
// own to it goes last: that's paying to sell.
const coachShapeRank = (give, get, goal) => {
  const sendTwo = give.length === 2 && get.length === 1, getTwo = give.length === 1 && get.length === 2, even = give.length === 1 && get.length === 1;
  const mode = Vault.teamMode(coachMe());
  const order = goal === 'sell' || goal === 'downtier' ? [getTwo, even, sendTwo]
    : mode === 'contend' ? [sendTwo, getTwo, even]
    : mode === 'rebuild' ? [getTwo, sendTwo, even]
    : [sendTwo || getTwo, even];
  const at = order.indexOf(true);
  return at < 0 ? order.length : at;
};
// You've named who you want: what of yours would get him, so the next step isn't
// picking one of your own players blind (user, 2026-11-03). Packages their manager
// would take that aren't bad for you, ones that read fair across the sites first.
const COACH_PACKAGES_SHOW = 5;
const COACH_TWO_LOOK = 20, COACH_TWO_SHOW = 3;
const coachStarterKeys = me => new Set((me.lineup || []).filter(s => s.id).map(s => 'p_' + s.id));
async function coachWorkPackages(w, seq, me) {
  w.packages = null;
  if (coachOpen()) renderCoach();
  await coachTick();
  if (Coach.work !== w || w.seq !== seq) return;
  const offers = coachOffers(me, w.partner, w.get, { limit: COACH_PACKAGES_SHOW * 3, perLead: 2, option: 'build' });
  w.packages = offers.map(o => ({ give: o.give, get: o.get, r: coachWorkRead(me, w, o.give, o.get) })).filter(p => p.r.yes && Vault.verdictTier(p.r.score).level !== 'bad')
    .sort((x, y) => coachLevelRank(x.r) - coachLevelRank(y.r) || coachShapeRank(x.give, x.get, w.goal) - coachShapeRank(y.give, y.get, w.goal) || coachByScore(x.r, y.r)).slice(0, COACH_PACKAGES_SHOW);
}
function coachWorkUsePackage(k) {
  const w = Coach.work, p = w?.packages?.[k]; if (!p) return;
  coachPush();
  w.give = [...p.give]; w.get = [...p.get]; w.packages = null;
  coachPersistWork(w);
  renderCoach(); coachWorkTweaks();
}
async function coachWorkTweaks() {
  const w = Coach.work, me = coachMe(); if (!w) return;
  const seq = ++w.seq; w.tweaks = null; w.season = null;
  // Nothing to judge until both sides have something.
  if (!w.give.length || !w.get.length) {
    w.tweaks = { more: [], less: [], yes: [], closer: [], two: [] };
    if (w.get.length) await coachWorkPackages(w, seq, me);
    if (coachOpen()) renderCoach();
    return;
  }
  // The season first: it's a moment of simulation, and it shows before the suggestions.
  await coachTick();
  if (Coach.work !== w || w.seq !== seq) return;
  w.season = coachSeasonRead(me, w);
  if (coachOpen()) renderCoach();
  await coachTick();
  if (Coach.work !== w || w.seq !== seq) return;
  const base = coachWorkRead(me, w), off = coachOffLimits(me), inGive = new Set(negKeys(w.give)), inGet = new Set(negKeys(w.get));
  if (!base.priced || !Number.isFinite(base.you) || !Number.isFinite(base.room)) {
    w.tweaks = { more: [], less: [], yes: [], closer: [], two: [] };
    if (coachOpen()) renderCoach();
    return;
  }
  const getVal = sumValue(w.get), giveVal = sumValue(w.give);
  // Never suggest dropping a Must go piece, or the pieces this trade is about.
  const locked = new Set([...Coach.mine.must, ...w.lock]);
  const mine = me.assets.filter(a => !inGive.has(a.key) && !off.has(a.key) && a.value >= 150);
  const cands = [];
  // Ask for one more of theirs.
  w.partner.assets.filter(a => !inGet.has(a.key) && !coachTheirOff(a) && a.value >= 150 && a.value <= Math.max(1500, 0.7 * getVal)).sort((x, y) => y.value - x.value).slice(0, 14)
    .forEach(a => cands.push({ kind: 'more', text: `Ask for their ${Vault.escapeHtml(a.name)} too`, give: w.give, get: [...w.get, a] }));
  // Send less: drop one of yours (not a Must go piece), or swap one for something cheaper.
  if (w.give.length > 1) w.give.filter(a => !locked.has(a.key)).forEach(a => cands.push({ kind: 'less', text: `Keep your ${Vault.escapeHtml(a.name)}`, give: w.give.filter(x => x !== a), get: w.get }));
  w.give.filter(a => !locked.has(a.key)).forEach(g => mine.filter(a => a.value < g.value * 0.97 && a.value >= g.value * 0.35).sort((x, y) => y.value - x.value).slice(0, 5)
    .forEach(a => cands.push({ kind: 'less', text: `Send your ${Vault.escapeHtml(a.name)} instead of ${Vault.escapeHtml(g.name)}`, give: w.give.map(x => (x === g ? a : x)), get: w.get })));
  // At a no: add one of yours, swap one up, or ask for one less of theirs.
  if (!base.yes) {
    // Every piece, not just ones near the gap: extra pieces count for less, so the piece that
    // gets to yes is often much bigger than the gap (Rashee Rice, 4,410, on a gap of 1,150).
    mine.filter(a => a.value >= 300)
      .forEach(a => cands.push({ kind: 'yes', add: true, text: `Add your ${Vault.escapeHtml(a.name)}`, give: [...w.give, a], get: w.get }));
    w.give.filter(a => !locked.has(a.key)).forEach(g => mine.filter(a => a.value > g.value * 1.03 && a.value <= g.value * 1.6).sort((x, y) => x.value - y.value).slice(0, 4)
      .forEach(a => cands.push({ kind: 'yes', text: `Send your ${Vault.escapeHtml(a.name)} instead of ${Vault.escapeHtml(g.name)}`, give: w.give.map(x => (x === g ? a : x)), get: w.get })));
    if (w.get.length > 1) w.get.filter(a => !Coach.theirs.must.includes(a.key) && !w.lockGet.includes(a.key)).forEach(a => cands.push({ kind: 'yes', text: `Don't ask for ${Vault.escapeHtml(a.name)}`, give: w.give, get: w.get.filter(x => x !== a) }));
  }
  const out = [], closer = [];
  for (let k = 0; k < cands.length; k++) {
    if (k % 12 === 11) { await coachTick(); if (Coach.work !== w || w.seq !== seq) return; }
    const c = cands[k], r = coachWorkRead(me, w, c.give, c.get), badForYou = Vault.verdictTier(r.score).level === 'bad';
    // At a no, a piece that gets them closest without reaching yes is still worth showing.
    if (!r.yes && c.add && !badForYou && r.room > base.room + 1) closer.push({ ...c, r });
    if (!r.yes || badForYou || !coachPiecesOK(c.give, c.get)) continue;
    if (c.kind !== 'yes' && r.score <= base.score + 0.5) continue; // only changes that help you
    out.push({ ...c, r });
  }
  const top = kind => out.filter(c => c.kind === kind).sort((x, y) => coachLevelRank(x.r) - coachLevelRank(y.r) || coachShapeRank(x.give, x.get, w.goal) - coachShapeRank(y.give, y.get, w.goal) || coachByScore(x.r, y.r)).slice(0, 4);
  // 7. Two of your bench pieces or picks that get to yes (user, 2026-11-04), when no one piece
  // does it and leaves you ahead. Starters never, like Even it out. Each piece aims well over
  // half the gap, since extra pieces count for less. Not bad for you, and a piece shows up
  // twice at most, so it isn't one player's list.
  const two = [];
  if (!base.yes && !top('yes').some(c => coachLevelRank(c.r) === 0)) {
    const tv = Vault.marketSideValues(w.give, w.get), needVal = Math.max(-base.room, base.you - VAULT_CONFIG.FAIR_PCT + 0.5) / 100 * (tv.valueA + tv.valueB) / 2;
    // A piece that gets a yes alone doesn't need a partner: that's just paying more.
    const alone = new Set(out.filter(c => c.add).map(c => c.give[c.give.length - 1].key));
    const aim = needVal * 2.5, near = mine.filter(a => a.value >= 300 && !coachStarterKeys(me).has(a.key) && !alone.has(a.key)).sort((x, y) => Math.abs(x.value - aim) - Math.abs(y.value - aim)).slice(0, COACH_TWO_LOOK);
    if (needVal > 0) {
      let n = 0;
      for (let i = 0; i < near.length; i++) for (let j = i + 1; j < near.length; j++) {
        if (++n % 24 === 0) { await coachTick(); if (Coach.work !== w || w.seq !== seq) return; }
        const give = [...w.give, near[i], near[j]], r = coachWorkRead(me, w, give, w.get);
        if (r.yes && coachPiecesOK(give, w.get) && Vault.verdictTier(r.score).level !== 'bad') two.push({ kind: 'two', text: `Add your ${Vault.escapeHtml(near[i].name)} and ${Vault.escapeHtml(near[j].name)}`, give, get: w.get, r, pair: [near[i].key, near[j].key] });
      }
    }
  }
  const seen = new Map(), twoShown = [];
  for (const c of two.sort((x, y) => coachLevelRank(x.r) - coachLevelRank(y.r) || coachByScore(x.r, y.r))) {
    if (twoShown.length >= COACH_TWO_SHOW || c.pair.some(k => (seen.get(k) || 0) >= 2)) continue;
    c.pair.forEach(k => seen.set(k, (seen.get(k) || 0) + 1));
    twoShown.push(c);
  }
  w.tweaks = { more: top('more'), less: top('less'), yes: top('yes'), closer: closer.sort((x, y) => y.r.room - x.r.room).slice(0, 4), two: twoShown };
  if (coachOpen()) renderCoach();
}
function coachWorkApply(kind, k) {
  const w = Coach.work, c = w && w.tweaks && w.tweaks[kind][k];
  if (!c) return;
  coachPush();
  w.give = [...c.give]; w.get = [...c.get];
  coachPersistWork(w);
  renderCoach(); coachWorkTweaks();
}
function coachWorkEdit(side, key, add) {
  const w = Coach.work, me = coachMe(); if (!w) return;
  const pool = side === 'give' ? me.assets : w.partner.assets, a = pool.find(x => x.key === key);
  if (!a) return;
  coachPush();
  if (add) { if (!w[side].includes(a)) w[side] = [...w[side], a]; }
  else w[side] = w[side].filter(x => x !== a);
  coachPersistWork(w);
  renderCoach(); coachWorkTweaks();
}
// The trade as it stands, into the builder (your team as Team A).
const coachWorkToBuilder = () => { const w = Coach.work; if (w) coachLoadTrade({ partner: w.partner, give: w.give, get: w.get }); };
// Done with the Coach: the pop-up closes on the trade in the builder, and the next open starts fresh.
function coachWorkLoad() {
  coachWorkToBuilder();
  coachFresh();
  coachToTrade();
}
// Vault 4.5: hand the current Coach work-view trade to the Strategy Lab optimizer.
function coachDiscoverBetter() {
  const w = Coach.work; if (!w) return;
  const partnerId = w.partner.rosterId;
  coachWorkToBuilder(); coachFresh(); coachToTrade();
  setTimeout(() => {
    if (!window.VaultStrategyUI) return;
    VaultStrategyUI.setPartner(partnerId);
    VaultStrategyUI.optimize();
    const lab = document.getElementById('strategyLab');
    if (lab) lab.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, 80);
}
function coachWorkNegotiate(btn) {
  coachWorkToBuilder();
  Coach.option = 'negotiate';
  renderCoach();
  negOffer(btn);
}
function coachNegBack() { Coach.option = 'coach'; renderCoach(); coachWorkTweaks(); }
function coachWorkShare(btn) { coachWorkToBuilder(); shareTrade(btn); }
// The two sides, each with its add box.
function coachSlipHtml(me, w) {
  const n = v => Math.round(v).toLocaleString(), off = coachOffLimits(me), inGive = new Set(negKeys(w.give)), inGet = new Set(negKeys(w.get));
  const piece = (a, side) => `<div class="flex items-center justify-between gap-2 py-1.5 border-t border-white/[0.05] first:border-t-0">
      <span class="min-w-0 truncate text-[13px] text-zinc-100">${Vault.assetLink(a)} <span class="text-[11px] text-zinc-500">${a.type === 'pick' ? 'pick' : Vault.posMeta(a)}</span></span>
      <span class="flex items-center gap-2 shrink-0"><span class="text-[11px] mono text-zinc-500">${n(a.value)}</span><button onclick="coachWorkEdit('${side}', '${a.key}', false)" aria-label="Take ${coachEsc(a.name)} off" class="px-1 text-zinc-500 hover:text-white">×</button></span>
    </div>`;
  const addSel = (side, list, label) => `<select data-search="+ Type a player or pick…" onchange="coachWorkEdit('${side}', this.value, true)" aria-label="${label}" class="mt-2 w-full text-[12px] px-2 py-1 rounded-lg border border-white/10 text-zinc-400 bg-black/40"><option value="">${label}</option>${list.sort((x, y) => y.value - x.value).map(a => `<option value="${a.key}">${coachEsc(a.name)}${a.type === 'player' ? ` (${coachEsc(Vault.playerSearchInfo(a))})` : ''} · ${n(a.value)}</option>`).join('')}</select>`;
  const side = (word, list, key, add) => `<div class="p-3 rounded-lg bg-black/30 border border-white/5 min-w-0"><div class="text-[11px] text-zinc-400 uppercase tracking-wider mb-1 truncate">${word}</div>${list.map(a => piece(a, key)).join('') || '<div class="py-2 text-[12px] text-zinc-500">Nothing yet.</div>'}${add}</div>`;
  return `<div class="grid gap-3 sm:grid-cols-2">
      ${side(`${coachEsc(me.teamName)} sends`, w.give, 'give', addSel('give', me.assets.filter(a => !inGive.has(a.key) && !off.has(a.key) && a.value >= 100), '+ Add one of yours…'))}
      ${side(`${coachEsc(me.teamName)} gets`, w.get, 'get', addSel('get', w.partner.assets.filter(a => !inGet.has(a.key) && !coachTheirOff(a) && a.value >= 100), '+ Ask for one of theirs…'))}
    </div>`;
}
function coachWorkHtml(me) {
  const w = Coach.work, esc = Vault.escapeHtml;
  // One side still empty: what's next, and offers or hints; no read yet.
  if (!w.give.length || !w.get.length) { w.read = null; return coachBuildStartHtml(me, w); }
  const r = coachWorkRead(me, w);
  w.read = r;
  const assessment = typeof VaultTradeImpact!=='undefined' ? VaultTradeImpact.assessment(r.j.an,w.give,w.get,{fitThreshold:VAULT_CONFIG.GOOD_FIT_THRESHOLD,marketAvailable:!!Vault._gradeMarket,remainingWeeks:Vault._lineupWeeks.length||null,optimize:typeof slots!=='undefined'&&Array.isArray(slots)&&slots.length?plist=>Vault.seasonLineupDetail(plist,slots).total:undefined}) : null;
  const tier = Vault.verdictTier(r.score), pc = v => Number.isFinite(v) ? `${Math.round(Math.abs(v))}%` : '—';
  const why = !r.priced
    ? 'Unavailable — at least one asset has no usable market price. The Calculator withholds this trade grade too, so Coach does not estimate an edge.'
    : r.yes
    ? (r.room >= 2 && !(w.tweaks && !w.tweaks.more.length && !w.tweaks.less.length) ? `You likely have room to ask for about ${pc(r.room)} more value.` : 'That\'s about as far as they\'d go.')
    : (() => {
        // How far off: their will against what they ask, or the price past Fair in your favor.
        const need = Math.max(-r.room, r.you - VAULT_CONFIG.FAIR_PCT + 0.5), worry = r.j.concerns.filter(c => c.w < 0).sort((a, b) => a.w - b.w)[0];
        const reason = worry ? `: ${esc(worry.text.replace(/<[^>]+>/g, '').replace(/\.$/, ''))}` : '';
        return need > 0 ? `They'd want about ${pc(need)} more value, or less to worry about${reason}.` : `The value works, but it reads as a bad trade for their team or too lopsided on KTC's calculator${reason}.`;
      })();
  // The read pulses for a moment when the trade changes; a redraw partway through (the
  // ways to make it better arriving) carries on from the same point.
  const key = [...negKeys(w.give), '|', ...negKeys(w.get)].join(), now = Date.now();
  if (Coach.readKey !== key) { if (Coach.readKey) Coach.readAt = now; Coach.readKey = key; }
  const age = now - (Coach.readAt || 0), pulse = age < 700 ? ` coach-pulse" style="animation-delay:-${age}ms` : '';
  const tweakRows = (kind, title) => {
    const list = w.tweaks ? w.tweaks[kind] : [];
    if (!list.length) return '';
    return `<div class="mt-5"><div class="text-[12px] text-zinc-400 mb-2">${title}</div><div class="grid gap-2">${list.map((c, k) => { const t = Vault.verdictTier(c.r.score); const priced = Number.isFinite(c.r.you) && Number.isFinite(c.r.room); const payText = priced
        ? `for you <span class="font-medium ${Vault.VERDICT_TIER_TEXT[t.key]}">${t.label}</span>, ${esc(coachMe().teamName)} pays ${pc(c.r.you)} ${c.r.you >= 0 ? 'under' : 'over'} trade value${kind === 'yes' || kind === 'two' ? '' : kind === 'closer' ? `, they'd still want about ${pc(Math.max(-c.r.room, c.r.you - VAULT_CONFIG.FAIR_PCT + 0.5))} more` : `, room left ${c.r.room >= 2 ? `about ${pc(c.r.room)}` : 'about none'}`}`
        : `for you <span class="font-medium ${Vault.VERDICT_TIER_TEXT[t.key]}">${t.label}</span>, market price unavailable — at least one asset is unpriced`; return coachChoice(`coachWorkApply('${kind}', ${k})`, c.text, payText,
        '<span class="shrink-0 text-[12px] text-amber-200">Apply</span>', false); }).join('')}</div></div>`;
  };
  const advisorBriefs = typeof DynastyIntelligence !== 'undefined' && DynastyIntelligence.advisorBrief && DynastyIntelligence.renderAdvisorBriefHtml ? [me, w.partner].filter(Boolean).map(t => { try { return DynastyIntelligence.renderAdvisorBriefHtml(DynastyIntelligence.advisorBrief(t), { title: t.teamName + ' · actionable roster read' }); } catch (e) { return ''; } }).join('') : '';
  const actionReview = typeof DynastyIntelligence !== 'undefined' && DynastyIntelligence.tradeActionBrief && DynastyIntelligence.renderTradeActionComparisonHtml && r.j?.an ? (() => { try { const brief = DynastyIntelligence.advisorBrief(me); return DynastyIntelligence.renderTradeActionComparisonHtml(DynastyIntelligence.tradeActionBrief(r.j.an, 'A', { team: me, teamName: me.teamName, improvement: improvementOf(r.j.an, 'A'), give: w.give, get: w.get, brief }), { title: 'Proposed trade vs doing nothing' }); } catch (e) { return ''; } })() : '';
  const oneRows = tweakRows('yes', 'One piece that gets them to yes, best for you first');
  const noRows = oneRows + tweakRows('two', oneRows ? 'Or two pieces, keeping your starters' : 'No single piece gets them to yes. Two pieces do') || tweakRows('closer', 'No single piece gets them to yes. These get them closest');
  const tweaks = w.tweaks == null ? '<div class="text-[12px] text-zinc-500 mt-5">Looking for ways to make it better…</div>'
    : (r.yes ? tweakRows('more', 'Ask for more (they\'d still say yes)') + tweakRows('less', 'Send less (they\'d still say yes)') : noRows)
      || `<div class="text-[12px] text-zinc-500 mt-5">${r.yes ? 'No one-step change helps you and keeps them at yes: this one is as good as it gets.' : 'No single piece of yours moves them much. Try a bigger piece, or ask for less.'}</div>`;
  return `<div class="p-4 rounded-xl mb-4 ${r.yes ? 'bg-emerald-500/[0.07] border border-emerald-500/25' : 'bg-orange-500/[0.07] border border-orange-500/25'}${pulse}">
      <div class="display text-[24px] leading-tight ${r.yes ? 'text-emerald-300' : 'text-orange-300'}">${esc(w.partner.teamName)} · ${r.yes ? 'model suggests a possible yes' : 'model suggests a possible no'}</div>
      <div class="text-[13px] text-zinc-300 mt-1">${why}</div>
      <p class="text-[12px] text-zinc-400 mt-2">Estimated negotiation fit, not a confirmed response or measured acceptance probability.</p>
    </div>
    ${coachSlipHtml(me, w)}
    <div class="grid gap-3 grid-cols-2 sm:grid-cols-3 mt-4">
      <div class="min-w-0"><div class="text-[11px] text-zinc-500 truncate">For ${esc(me.teamName)}</div><div class="text-[18px] font-semibold ${Vault.VERDICT_TIER_TEXT[tier.key]}">${tier.label}</div></div>
      <div class="min-w-0"><div class="text-[11px] text-zinc-500 truncate">For ${esc(w.partner.teamName)}</div><div class="text-[18px] font-semibold ${Vault.VERDICT_TIER_TEXT[r.them.tier]}">${r.them.label}</div></div>
      <div class="min-w-0 col-span-2 sm:col-span-1"><div class="text-[11px] text-zinc-500 truncate">${esc(me.teamName)} pays</div><div class="text-[18px] font-semibold text-zinc-100">${Number.isFinite(r.you) ? (Math.abs(r.you) < 1 ? 'even' : `${pc(r.you)} ${r.you > 0 ? 'under' : 'over'}`) : 'unavailable'} <span class="text-[12px] font-normal text-zinc-500">${Number.isFinite(r.you) ? 'trade value' : '— unpriced asset'}</span></div></div>
    </div>
    ${Vault.projectedTradeProductionHtml(r.j.an,me,w.partner,slots)}
    ${actionReview}
    ${assessment?VaultTradeImpact.assessmentHtml(assessment,{compact:true}):''}
    ${typeof VaultPackagePricing!=='undefined'?VaultPackagePricing.html(VaultPackagePricing.read(Vault,w.get,w.give,{market:Vault._gradeMarket??null}),me.teamName,w.partner.teamName,esc):''}
    ${coachSeasonHtml(w.season)}
    <div class="mt-4 rounded-lg border border-white/10 p-3" style="background:rgba(251,191,36,.05)"><div class="flex flex-wrap items-center justify-between gap-2"><div class="text-[12px] text-zinc-300"><strong class="text-amber-200">Find better alternatives</strong> · bounded search, legal rosters, Pareto frontier; acceptance never assumed.</div><button type="button" onclick="coachDiscoverBetter()" class="btn-gold-solid text-[12px]">Optimize in Strategy Lab →</button></div></div>
    ${advisorBriefs}
    ${typeof DynastyIntelligence!=='undefined'?DynastyIntelligence.renderAdvisorNotesHtml({title:'Coach evidence guardrails'}):''}
    ${tweaks}`;
}

/* ---------- Target picker ---------- */

/* ---------- Render ---------- */

function coachSeasonOdds(o) {
  if (!remainingWeeks.length || typeof tradeSeasonOdds !== 'function') return null;
  const me = coachMe(), { next } = tradeSeasonOdds(me, o.partner, o.give, o.get);
  const was = seasonBase?.get(me.rosterId), now = next.get(me.rosterId);
  if (was?.championshipPct == null || now?.championshipPct == null) return null;
  return { before: was.championshipPct, after: now.championshipPct, playoffsBefore: was.playoffPct, playoffsAfter: now.playoffPct };
}
// What the trade does to your season: odds (the calculator's simulation), and who comes
// into your best lineup for whom, same position first, and points a week.
function coachSeasonRead(me, w) {
  const aft = coachAfter(me.rosterId, w.partner.rosterId, w.give, w.get), ids = l => new Set((l || []).map(s => s.id).filter(Boolean));
  const was = ids(me.lineup), now = ids(aft.lineup);
  const out = (me.lineup || []).filter(s => s.id && !now.has(s.id)), swaps = [];
  (aft.lineup || []).filter(s => s.id && !was.has(s.id)).forEach(s => {
    const i = Math.max(out.findIndex(x => x.pos === s.pos), 0), gone = out.splice(i, 1)[0];
    swaps.push(gone ? `${Vault.assetLink(s)} replaces ${Vault.assetLink(gone)}` : `${Vault.assetLink(s)} starts`);
  });
  out.forEach(s => swaps.push(`${Vault.assetLink(s)} leaves your lineup`));
  return { odds: coachSeasonOdds({ partner: w.partner, give: w.give, get: w.get }), gain: aft.opt - me.opt, swaps };
}
function coachSeasonHtml(s) {
  if (!s) return '<div class="text-[12px] text-zinc-500 mt-3">Working out what it does to your season…</div>';
  const pc = v => (v > 0 && v < 1 ? '<1' : v > 99 && v < 100 ? '>99' : Math.round(v)) + '%';
  const move = (label, a, b) => {
    const d = Math.round(b) - Math.round(a);
    return `<div class="min-w-0"><div class="text-[11px] text-zinc-500">${label}</div><div class="text-[18px] font-semibold text-zinc-100">${pc(a)} <span class="text-zinc-500" aria-hidden="true">→</span><span class="sr-only">to</span> ${pc(b)} <span class="text-[12px] font-medium ${d > 0 ? 'text-emerald-300' : d < 0 ? 'text-orange-300' : 'text-zinc-500'}">${d ? `${d > 0 ? '+' : '−'}${Math.abs(d)}` : 'no change'}</span></div></div>`;
  };
  const o = s.odds, cells = !o ? [] : [
    o.before >= 1 || o.after >= 1 ? move('Your title odds', o.before, o.after) : '',
    (o.playoffsBefore < 99.5 || o.playoffsAfter < 99.5) && (o.playoffsBefore >= 0.5 || o.playoffsAfter >= 0.5) ? move('Your playoff odds', o.playoffsBefore, o.playoffsAfter) : '',
  ].filter(Boolean);
  const pts = Math.abs(s.gain) < 0.05 ? 'no change in points a week' : `${s.gain > 0 ? '+' : '−'}${Math.abs(s.gain).toFixed(1)} pts a week`;
  return `<div class="mt-3 pt-3 border-t border-white/[0.06]">
      ${cells.length ? `<div class="grid gap-3 grid-cols-2 sm:grid-cols-3 mb-2">${cells.join('')}</div>` : ''}
      <div class="text-[12px] text-zinc-400">${s.swaps.length ? `<span class="text-zinc-200">${s.swaps.join(', ')}</span> · ${pts}` : 'Your starting lineup stays the same.'}</div>
    </div>`;
}
// Negotiate option: a prompt to offer the loaded trade. Once rounds exist
// they render below and this stays empty.
function coachNegotiateHtml() {
  if (Negotiation.rounds.length) return '';
  const ready = selectedA.size && selectedB.size;
  return `<div class="p-3 rounded-xl bg-black/30 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
      <span class="text-[12px] text-zinc-300">${ready ? `Ready: ${negNames(negAssets('A', [...selectedA]))} for ${negNames(negAssets('B', [...selectedB]))}.` : 'Add pieces to both sides of the calculator below, then offer it here.'}</span>
      ${ready ? `<button onclick="negOffer(this)" class="self-start sm:self-auto shrink-0 text-[12px] px-4 py-1.5 rounded-lg btn-gold-solid">Offer to ${Vault.escapeHtml(teamOf(negOther(negOfferingSide())).teamName)}</button>` : ''}
    </div>`;
}

// What to do with one of your own players, and with a position.
const COACH_GOALS = { upgrade: 'Upgrade', downtier: 'Down-tier', sell: 'Sell' };
const coachFlow = () => (Coach.flow ||= { step: 'what', what: null, pos: 'RB', sort: 'points', myKey: null, goal: null, posGoal: 'upgrade' });
const coachEsc = s => Vault.escapeHtml(s);
const coachPosNeed = (team, pos) => !!pos && Vault.positionalProfile(team, teams).needs.includes(String(pos).toLowerCase());
const coachChip = (on, label, onclick, extra = '') => `<button onclick="${onclick}" class="text-[12px] px-3 py-1.5 rounded-lg border transition-colors ${on ? 'bg-white/[0.08] border-white/25 text-white' : 'border-white/10 text-zinc-400 hover:text-white hover:border-white/20'}">${label}${extra}</button>`;
// One choice on a step: the whole row is the button, and clicking it moves on.
const coachChoice = (onclick, title, sub = '', right = '', arrow = true) => `<button onclick="${onclick}" class="w-full flex items-center gap-3 px-3.5 py-2.5 text-left rounded-xl border border-white/[0.08] bg-white/[0.02] hover:border-amber-400/40 hover:bg-amber-400/[0.04] focus-visible:border-amber-400/60 outline-none transition-colors">
    <span class="min-w-0 flex-1"><span class="block text-[14px] text-zinc-100">${title}</span>${sub ? `<span class="block text-[12px] text-zinc-400 mt-0.5">${sub}</span>` : ''}</span>
    ${right}${arrow ? '<span class="shrink-0 text-zinc-500" aria-hidden="true">›</span>' : ''}
  </button>`;
const coachAsk = (text, sub = '') => `<div class="mb-4"><h3 class="text-[22px] font-semibold leading-tight text-zinc-100">${text}</h3>${sub ? `<p class="text-[13px] text-zinc-400 mt-1">${sub}</p>` : ''}</div>`;

/* ---------- Steps ----------
   (User, 2026-11-04: "visually change the coach? maybe make it a pop up window? and every
   decision updates and takes to next step?") One decision a screen. Each decision saves where
   you were (coachPush), so Back undoes exactly one, trade edits included, and each fills in
   its stop on the rail. Steps: what → goal → send (a position's who) → pick → build. A
   player or team named at the start goes straight to build. */
const coachSnap = () => ({ f: { ...coachFlow(), trail: null }, work: Coach.work && { ...Coach.work } });
function coachPush() { const s = coachSnap(), f = coachFlow(); (f.trail ||= []).push(s); }
// One decision: save, change, show the next step.
function coachGo(step, change) {
  coachPush();
  const f = coachFlow();
  change?.(f);
  f.step = step;
  Coach.option = 'coach';
  renderCoach();
}
function coachRestore(i) {
  const trail = coachFlow().trail || [], s = trail[i];
  if (!s) return;
  // A list still being worked out when it was saved is worked out again.
  Coach.flow = { ...s.f, trail: trail.slice(0, i), recs: s.f.recs?.list ? s.f.recs : null, aimRun: s.f.aimRun?.list ? s.f.aimRun : null };
  // A new object, so anything still running for the trade you left stops.
  Coach.work = s.work && { ...s.work, tweaks: null, packages: null, season: null, seq: 0 };
  if (Coach.work) coachPersistWork(Coach.work);
  Coach.option = 'coach';
  renderCoach();
  if (Coach.work && Coach.flow.step === 'build') coachWorkTweaks();
}
function coachBack() { coachRestore((coachFlow().trail || []).length - 1); }
function coachRewind(step) {
  const trail = coachFlow().trail || [];
  for (let i = trail.length - 1; i >= 0; i--) if (trail[i].f.step === step) return coachRestore(i);
}
function coachFlowSet(k, v) { coachFlow()[k] = v; renderCoach(); }
// Into Build it with a starting trade.
// goal: what you're doing with your own player (upgrade, downtier, sell), for the hints.
// lock: the pieces of yours this trade is about (the player you're upgrading, down-tiering
// or selling). They and whoever you came for stay put in the suggestions; you can still take
// them off by hand. (The old rule read Coach.upKey, which nothing has set since the rebuild,
// so upgrading Jonathan Taylor could suggest sending Trey McBride instead of him.)
function coachBuildFrom(partner, give, get, goal = null, lock = give) {
  if (!partner) return;
  coachPush();
  Coach.option = 'coach';
  Coach.work = { partner, give: [...give], get: [...get], option: 'build', goal, lock: goal ? negKeys(lock) : [], lockGet: negKeys(get), tweaks: null, seq: 0 };
  coachPersistWork(Coach.work);
  coachFlow().step = 'build';
  if (!coachOpen()) setView('coach');
  renderCoach();
  coachWorkTweaks();
}
const coachOwner = key => teams.find(t => t !== coachMe() && t.assets.some(a => a.key === key));
function coachPickPlayer(key) {
  const t = coachOwner(key), a = t?.assets.find(x => x.key === key);
  if (!t) return;
  Object.assign(coachFlow(), { what: 'target', startName: a.name });
  coachBuildFrom(t, [], [a]);
}
function coachPickTeam(id) {
  const t = teams.find(x => String(x.rosterId) === String(id));
  if (!t) return;
  Object.assign(coachFlow(), { what: 'team', startName: t.teamName });
  coachBuildFrom(t, [], []);
}
function coachPickDepth(key) { const t = coachOwner(key); if (t) coachBuildFrom(t, [], [t.assets.find(a => a.key === key)]); }
// A player from the one list: another team's goes straight to building; yours asks what to
// do next (a pick can only be sold, so that's skipped).
function coachPickAny(key) {
  if (!key) return;
  const a = coachMe().assets.find(x => x.key === key);
  if (!a) return coachPickPlayer(key);
  const pick = a.type === 'pick';
  coachGo(pick ? 'pick' : 'goal', f => Object.assign(f, { what: 'player', myKey: key, startName: a.name, upKeys: [key], goal: pick ? 'sell' : null, recs: null }));
}
// Upgrade, Down-tier, Sell or Add depth.
function coachChooseGoal(k) {
  const f = coachFlow();
  if (f.what === 'player') return coachGo('pick', x => { x.goal = k; x.recs = null; });
  coachGo(k === 'depth' ? 'pick' : 'send', x => { x.posGoal = k; x.upKeys = []; x.recs = null; });
}
// At a position: which of yours. One click moves on; the next step can add more.
function coachChooseSend(key) { if (key) coachGo('pick', f => { f.upKeys = [key]; f.recs = null; }); }
function coachPickMoveTeam(id) {
  const f = coachFlow(), t = teams.find(x => String(x.rosterId) === String(id)), a = coachMe().assets.find(x => x.key === f.myKey);
  if (t && a) coachBuildFrom(t, f.goal === 'upgrade' ? coachUpAssets() : [a], [], f.goal);
}
// Upgrade (user: "select a player or players that you are wanting to upgrade"): the players of
// yours being upgraded, sent together for one better player.
// Any of them can be unticked, the first one too (user, 2026-10-27: having to select another
// option to deselect the first was annoying).
function coachUpToggle(key) {
  const f = coachFlow(), l = f.upKeys || [];
  f.upKeys = l.includes(key) ? l.filter(k => k !== key) : [...l, key];
  renderCoach();
}
const coachUpAssets = () => (coachFlow().upKeys || []).map(k => coachMe().assets.find(a => a.key === k)).filter(Boolean);
// From the position list: your selected players there for the one you picked.
function coachPickUpgrade(key) {
  const t = coachOwner(key), give = coachUpAssets();
  if (t) coachBuildFrom(t, give, [t.assets.find(a => a.key === key)], give.length ? 'upgrade' : null);
}
// Your players to tick: only the ones ticked, each with ×, and a box to add another (the
// players in `list`, e.g. your others at the position, first). It listed every player you have
// there as buttons (user, 2026-10-28: cleaner, shorter).
function coachUpPickerHtml(me, list) {
  const up = new Set(coachFlow().upKeys || []), n = v => Math.round(v).toLocaleString();
  const chips = coachUpAssets().map(a => `<span class="inline-flex items-center gap-1 text-[12px] pl-2.5 pr-1 py-1 rounded-lg border bg-amber-400/10 border-amber-400/40 text-amber-100">${coachEsc(a.name)} <span class="opacity-60">${a.type === 'pick' ? 'pick' : Vault.posMeta(a)} · ${n(a.value)}</span><button onclick="coachUpToggle('${a.key}')" aria-label="Take ${coachEsc(a.name)} off" class="px-1 text-amber-200/70 hover:text-white">×</button></span>`).join('');
  const rest = [...list, ...me.assets.filter(a => !list.includes(a)).sort((x, y) => y.value - x.value)].filter(a => a.value >= 300 && !up.has(a.key));
  return `<div class="flex flex-wrap items-center gap-1.5 mb-3"><span class="text-[12px] text-zinc-500 mr-1">Sending</span>${chips || '<span class="text-[12px] text-zinc-500">nobody yet</span>'}<select data-search="+ Add another of yours…" onchange="if (this.value) coachUpToggle(this.value)" aria-label="Add another of your players" class="text-[12px] px-2 py-1 rounded-lg border border-white/10 text-zinc-400 bg-black/40 max-w-[220px]"><option value="">+ Add another of yours…</option>${rest.map(a => `<option value="${a.key}">${coachEsc(a.name)}${a.type === 'player' ? ` (${coachEsc(Vault.playerSearchInfo(a))})` : ''} · ${n(a.value)}</option>`).join('')}</select></div>`;
}

/* ---------- Recommended fits ----------
   (2026-10-27, user: "i want the coach to recommend options for building based on who i
   select, not just list everyone".) For what you've selected (players to upgrade, one to
   down-tier or sell), every realistic target is read as a one-for-the-selection trade with
   the same read as Build it (coachWorkRead: their manager's yes/no and room, your verdict):
     upgrade   better players at those positions (more value than the best you send, a point
               a game more from the position list), within reach of what you send
     downtier  lesser players at his position (40-92% of his value): room left = the extras
               you can ask for
     sell      picks and players 24 or younger worth 50-130% of him
   Likely yeses first, best for you first; then the closest noes. Each one's Build starts it. */
const COACH_REC_CANDS = 40, COACH_REC_SHOW = 8;
/* Superflex: does this trade leave them under two QBs worth starting (KTC 3,000+)? (User,
   2026-11-04: "they wouldnt do that if they dont have many back ups right?") Measured on 630,481
   judged 2025 Superflex trades (VaultValues qb-hole.js): a contender with exactly two sold one
   in 1.0% of its trades, against 5.5% with three and 18% with four or more, and 8% of
   contenders' QB sales left them short. Rebuilders did it in 31% of theirs, and teams out of
   the race in 48%. So goal lists skip these for a contender only; for anyone else the row
   says so. A trade you name yourself isn't touched. */
const COACH_QB_START = 3000;
function coachLeavesShort(t, give, get) {
  if (!slots.includes('SUPER_FLEX')) return false;
  const start = a => a.type === 'player' && a.pos === 'QB' && a.value >= COACH_QB_START;
  const sold = get.filter(start).length, back = give.filter(start).length;
  return sold > back && t.assets.filter(start).length - sold + back < 2;
}
// Their side of a fit, for selling it: their verdict and what they'd be getting that they need.
function coachForThem(t, give, r) {
  const check = coachRealityCheck({ analysis: r.j.an, improvement: improvementOf(r.j.an, 'B'), incoming: give, outgoing: r.o.get, drops: r.j.drops });
  const benefit = check.reasons[0] || 'No clear practical benefit for their team.';
  const concern = check.concerns.length ? ' Watch: ' + check.concerns.join(' ') : '';
  return '<span class="' + Vault.VERDICT_TIER_TEXT[r.them.tier] + '">' + r.them.label + '</span> for them · ' + coachEsc(benefit + concern);
}

function coachRecSpec(me) {
  const f = coachFlow(), others = teams.filter(t => t !== me);
  // Cornerstones stay in, tagged (user, 2026-11-04: "dont hide the big boys"): you picked the
  // player, so the stars are the point of an upgrade. Goal lists skip them, because there you
  // named no one. A contender's last starting QBs sit under Left out, one click away.
  const players = filt => others.flatMap(t => t.assets.filter(a => !coachTheirOff(a) && filt(a)).map(a => ({ a, t })));
  let give, goal, cands;
  if (f.what === 'player') {
    const a = me.assets.find(x => x.key === f.myKey);
    if (!a || !f.goal) return null;
    goal = f.goal; give = goal === 'upgrade' ? coachUpAssets() : [a];
    if (!give.length) return null;
    const best = Math.max(...give.map(x => x.value)), reach = Math.max(best * 2.2, sumValue(give) * 1.3), pos = new Set(give.map(x => x.pos));
    cands = goal === 'upgrade' ? players(x => x.type === 'player' && pos.has(x.pos) && x.value > best * 1.05 && x.value <= reach).sort((x, y) => (y.a.ppg || 0) - (x.a.ppg || 0))
      : goal === 'downtier' ? players(x => x.type === 'player' && x.pos === a.pos && x.value >= a.value * 0.4 && x.value <= a.value * 0.92).sort((x, y) => y.a.value - x.a.value)
      : players(x => (x.type === 'pick' || (x.age > 0 && x.age <= 24)) && x.value >= a.value * 0.5 && x.value <= a.value * 1.3).sort((x, y) => Math.abs(x.a.value - a.value) - Math.abs(y.a.value - a.value));
  } else if (f.what === 'position' && (f.posGoal || 'upgrade') !== 'depth') {
    // The players you ticked at the position, for whichever of the three you chose.
    give = coachUpAssets(); goal = f.posGoal || 'upgrade';
    if (!give.length) return null;
    const best = Math.max(...give.map(x => x.value)), sum = sumValue(give), floor = Math.max(...give.map(x => x.ppg || 0)), reach = Math.max(best * 2.2, sum * 1.3);
    cands = goal === 'upgrade' ? players(x => x.type === 'player' && x.pos === f.pos && (x.ppg || 0) >= floor + 1 && x.value <= reach).sort((x, y) => (y.a.ppg || 0) - (x.a.ppg || 0))
      : goal === 'downtier' ? players(x => x.type === 'player' && x.pos === f.pos && x.value >= best * 0.4 && x.value <= best * 0.92).sort((x, y) => y.a.value - x.a.value)
      : players(x => (x.type === 'pick' || (x.age > 0 && x.age <= 24)) && x.value >= sum * 0.5 && x.value <= sum * 1.3).sort((x, y) => Math.abs(x.a.value - sum) - Math.abs(y.a.value - sum));
  } else return null;
  const lastQb = c => coachLeavesShort(c.t, give, [c.a]) && Vault.teamMode(c.t) === 'contend';
  const held = cands.filter(lastQb).sort((x, y) => y.a.value - x.a.value).slice(0, COACH_REC_SHOW);
  cands = cands.filter(c => !lastQb(c));
  return { key: JSON.stringify([f.what, goal, f.pos, negKeys(give)]), give, goal, cands: cands.slice(0, COACH_REC_CANDS), held };
}
async function coachRecsRun(spec) {
  const f = coachFlow(), me = coachMe(), out = [];
  f.recs = { key: spec.key, list: null };
  // Never finish inside the render that started it (a short list did, and the screen kept
  // "Checking the best fits…" over the results).
  await coachTick();
  const stale = () => coachFlow().recs?.key !== spec.key;
  if (stale()) return;
  for (let i = 0; i < spec.cands.length; i++) {
    if (i % 4 === 3) { await coachTick(); if (stale()) return; }
    const { a, t } = spec.cands[i];
    out.push({ a, t, r: coachWorkRead(me, { partner: t, give: spec.give, get: [a], option: 'build' }) });
  }
  if (stale()) return;
  // Down-tier and sell: their manager would take it but you'd be paying past Fair, so the
  // fit is real and the gap is the extras to ask for (it read "they'd want 70% more").
  out.forEach(x => { x.extras = spec.goal !== 'upgrade' && !x.r.yes && x.r.j.accepts && x.r.you <= -VAULT_CONFIG.FAIR_PCT; });
  const fit = x => x.r.yes || x.extras;
  const yes = out.filter(fit).sort(spec.goal === 'downtier' ? (x, y) => (y.r.yes ? 1 : 0) - (x.r.yes ? 1 : 0) || coachLevelRank(x.r) - coachLevelRank(y.r) || y.a.value - x.a.value : (x, y) => coachLevelRank(x.r) - coachLevelRank(y.r) || coachByScore(x.r, y.r));
  const no = out.filter(x => !fit(x)).sort((x, y) => y.r.room - x.r.room);
  // Close the gap (user, 2026-10-28): for the closest noes, the one piece of yours that gets
  // them to yes and leaves you best off (sized to what's missing on trade value), so a fit
  // that "wants 2% more" comes with what to add.
  const off = coachOffLimits(me), inGive = new Set(negKeys(spec.give));
  const pool = me.assets.filter(p => !inGive.has(p.key) && !off.has(p.key) && p.value >= 150);
  for (const x of no.slice(0, COACH_REC_SHOW)) {
    await coachTick(); if (stale()) return;
    for (const p of pool) {
      const r = coachWorkRead(me, { partner: x.t, give: [...spec.give, p], get: [x.a], option: 'build' });
      if (r.yes && coachLevelRank(r) < 2 && (!x.fix || (coachLevelRank(r) - coachLevelRank(x.fix.r) || coachByScore(r, x.fix.r)) < 0)) x.fix = { p, r };
    }
  }
  const fixed = no.filter(x => x.fix).sort((x, y) => coachLevelRank(x.fix.r) - coachLevelRank(y.fix.r) || coachByScore(x.fix.r, y.fix.r)), rest = no.filter(x => !x.fix);
  // The trade each fit would really be: with its added piece, or with the extras to ask for.
  const read = x => (x.fix && !x.r.yes ? x.fix.r : x.r), shape = x => (x.extras ? 0 : coachShapeRank(x.fix && !x.r.yes ? [...spec.give, x.fix.p] : spec.give, [x.a], spec.goal));
  const best = [...yes, ...fixed].sort((x, y) => coachLevelRank(read(x)) - coachLevelRank(read(y)) || shape(x) - shape(y));
  coachFlow().recs = { key: spec.key, list: [...best, ...rest].slice(0, COACH_REC_SHOW), yes: yes.length, fixed: fixed.length, total: out.length, give: negKeys(spec.give), goal: spec.goal };
  if (coachOpen() && coachFlow().step === 'pick') renderCoach();
}
// One from Left out: what you selected for him, to work out from there.
function coachHeldBuild(key) {
  const spec = coachRecSpec(coachMe()), x = spec?.held.find(h => h.a.key === key);
  if (x) coachBuildFrom(x.t, spec.give, [x.a], spec.goal);
}
// Build a fit: what you selected, plus its gap-closing piece if it has one, for him.
function coachRecBuild(i) {
  const rec = coachFlow().recs, x = rec && rec.list && rec.list[i], me = coachMe();
  if (!x) return;
  const give = rec.give.map(k => me.assets.find(a => a.key === k)).filter(Boolean);
  coachBuildFrom(x.t, x.fix && !x.r.yes ? [...give, x.fix.p] : give, [x.a], rec.goal, give);
}
function coachRecsHtml(me, spec) {
  const f = coachFlow(), n = v => Math.round(v).toLocaleString(), pc = v => `${Math.round(Math.abs(v))}%`;
  // Who you'd expect here but isn't, one click from trying anyway. Open when it's all there is.
  const n0 = v => Math.round(v).toLocaleString();
  const heldHtml = open => !spec.held.length ? '' : `<details class="mt-4"${open ? ' open' : ''}><summary class="cursor-pointer list-none [&::-webkit-details-marker]:hidden text-[12px] text-zinc-400 hover:text-zinc-200">Left out: contenders' last starting QBs (${spec.held.length})</summary><div class="grid gap-2 mt-2">${spec.held.map(({ a, t }) => coachChoice(`coachHeldBuild('${a.key}')`, `${coachEsc(a.name)} <span class="text-[12px] text-zinc-500">${a.pos} · ${coachEsc(t.teamName)} · ${n0(a.value)}</span>`)).join('')}</div></details>`;
  if (!spec.cands.length) {
    if (spec.held.length) return heldHtml(true);
    // Upgrading someone nobody out-scores: say that, not just "nobody fits".
    const top = spec.goal === 'upgrade' ? [...spec.give].sort((x, y) => (y.ppg || 0) - (x.ppg || 0))[0] : null;
    return `<div class="text-[12px] text-zinc-500 py-2">${top && top.ppg ? `No ${coachEsc(top.pos)} on another team scores more than ${coachEsc(top.name)} (${top.ppg.toFixed(1)} pts/game) within reach of what you'd send. ${coachEsc(top.name)} is already the upgrade.` : 'Nobody on another team fits that. Try different players.'}</div>`;
  }
  if (!f.recs || f.recs.key !== spec.key) { coachRecsRun(spec); return '<div class="text-[12px] text-zinc-400 py-2">Finding the best fits…</div>'; }
  if (!f.recs.list) return '<div class="text-[12px] text-zinc-400 py-2">Finding the best fits…</div>';
  const best = Math.max(...spec.give.map(x => x.ppg || 0));
  const rows = f.recs.list.map(({ a, t, r, extras, fix }, i) => {
    const use = fix && !r.yes ? fix.r : r, tier = Vault.verdictTier(use.score), gain = a.type === 'player' && a.ppg && best ? a.ppg - best : null;
    const status = r.yes ? `<span class="text-emerald-300">Likely yes</span>${r.room >= 2 ? ` · room for about ${pc(r.room)} more${spec.goal === 'downtier' ? ' in extras' : ''}` : ''}`
      : extras ? `<span class="text-emerald-300">They'd take it</span> · ask for about ${pc(-r.you)} more in extras`
      : fix ? `Add your <span class="text-zinc-100">${coachEsc(fix.p.name)}</span> <span class="text-zinc-500">(${n(fix.p.value)})</span> → <span class="text-emerald-300">likely yes</span>`
      : `<span class="text-orange-300">They'd want about ${pc(Math.max(-r.room, r.you - VAULT_CONFIG.FAIR_PCT + 0.5))} more</span>`;
    return coachChoice(`coachRecBuild(${i})`, `${coachEsc(a.name)} <span class="text-[12px] text-zinc-500">${a.type === 'pick' ? 'pick' : Vault.posMeta(a)} · ${coachEsc(t.teamName)} · ${n(a.value)}</span>`,
      `${status} · <span class="${Vault.VERDICT_TIER_TEXT[tier.key]}">${tier.label}</span> for you${gain != null ? ` · ${gain >= 0 ? '+' : '−'}${Math.abs(gain).toFixed(1)} pts/game` : ''}<br>${coachForThem(t, fix && !r.yes ? [...spec.give, fix.p] : spec.give, use)}${coachAsksCornerstone(t, [a]) ? ' · <span class="text-amber-200/90">their cornerstone, rarely traded</span>' : ''}`);
  }).join('');
  const word = spec.goal === 'upgrade' ? 'would likely say yes' : 'would take it';
  const summary = f.recs.yes || f.recs.fixed ? [f.recs.yes ? `${f.recs.yes} ${word}` : '', f.recs.fixed ? `${f.recs.fixed}${f.recs.yes ? ' more' : ''} with one piece added` : ''].filter(Boolean).join(', ') : 'none would say yes yet; these are the closest';
  return `<div class="text-[12px] text-zinc-400 mb-2">${summary[0].toUpperCase()}${summary.slice(1)}.</div>
    <div class="grid gap-2">${rows}</div>${heldHtml(false)}`;
}

/* ---------- One line about your team (2026-10-28, user: "cleaner and flow more easily"):
   your record, odds, thin and deep spots and timeline (a small dropdown). ---------- */
const coachRosterReadCache = new WeakMap();
function coachRosterReadHtml(me) {
  if (typeof RosterPlan === 'undefined' || !RosterPlan || typeof RosterPlan.analyze !== 'function' ||
      typeof slots === 'undefined' || !Array.isArray(slots) || !slots.length) return '';
  const cacheKey = JSON.stringify([slots, Vault._lineupWeeks, Vault.planOverride?.[me.rosterId] || '', me.projectionSeasonMatches, me.plist?.length]);
  const hit = coachRosterReadCache.get(me);
  if (hit && hit.key === cacheKey) return hit.html;
  try {
    const a = RosterPlan.analyze(me, slots);
    if (!a || a.status !== 'ok') return '';
    const val = a.value || {}, d = a.depth || {}, f = a.flex || {};
    const parts = [`${a.lineup.meanPointsPpg.toFixed(1)} pts/wk optimal lineup`];
    if (Number.isFinite(val.nonContributingValue)) parts.push(`${Math.round(val.nonContributingValue).toLocaleString('en-US')} market value with no projected lineup path`);
    if (Number.isFinite(d.meanStarterLossPpg)) parts.push(`single-starter absence -${d.meanStarterLossPpg.toFixed(1)} pts/wk`);
    if (f.slots) parts.push(`flex value +${Number(f.premiumPpg || 0).toFixed(1)} pts/wk`);
    const html = `<p class="text-[11px] text-zinc-400 mt-1" data-roster-analytics="coach">Roster model: ${coachEsc(parts.join(' · '))}.</p>`;
    coachRosterReadCache.set(me, { key: cacheKey, html });
    return html;
  } catch (e) { return ''; }
}
function coachTeamLineHtml(me) {
  const { needs, surpluses } = Vault.positionalProfile(me, teams), P = l => l.map(x => x.toUpperCase()).join(', ');
  const rec = me.record && (me.record.wins + me.record.losses) ? `${me.record.wins}-${me.record.losses}${me.record.ties ? '-' + me.record.ties : ''}` : '';
  const title = seasonBase?.get(me.rosterId)?.championshipPct, pc = v => (v < 1 && v > 0 ? '<1' : Math.round(v)) + '%';
  const odds = remainingWeeks.length && Number.isFinite(me.playoffPct) ? `${pc(me.playoffPct)} playoffs${title != null ? `, ${pc(title)} title` : ''}` : '';
  const chosen = Vault.planOverride[me.rosterId] || 'auto', auto = Vault.MODE_LABEL[autoTimeline(me)];
  const opt = (v, l) => `<option value="${v}" ${chosen === v ? 'selected' : ''}>${l}</option>`;
  const bits = [rec, odds, needs.length ? `thin at <span class="text-rose-300">${P(needs)}</span>` : '', surpluses.length ? `deep at <span class="text-emerald-300">${P(surpluses)}</span>` : ''].filter(Boolean);
  return `<div class="text-[12px] text-zinc-400 flex flex-wrap items-center gap-x-2 gap-y-1">${bits.join(' · ')}${bits.length ? ' ·' : ''}
      <label class="inline-flex items-center gap-1">Timeline <select onchange="coachSetPlan(this.value)" aria-label="Your timeline" class="bg-black/40 border border-white/10 rounded-md px-1.5 py-0.5 text-[12px] text-zinc-200">${opt('auto', `Auto (${auto})`)}${opt('contend', 'Contending')}${opt('rebuild', 'Rebuilding')}</select></label></div>`+coachRosterReadHtml(me);
}
// The rail: where you are, and each decision so far. A stop you've passed goes back to it.
const COACH_RAIL_AT = { what: 0, aims: 0, goal: 1, send: 1, pick: 2, build: 3 };
function coachRailHtml(me, neg) {
  const f = coachFlow(), w = Coach.work, at = neg ? 3 : COACH_RAIL_AT[f.step] ?? 0, trail = f.trail || [];
  const goal = f.what === 'player' ? (COACH_GOALS[f.goal] || '') : f.what === 'position' && f.posGoal ? (f.posGoal === 'depth' ? 'Add depth' : COACH_GOALS[f.posGoal]) : '';
  const sending = f.what === 'position' && f.posGoal !== 'depth' ? coachUpAssets().map(a => a.name).join(' + ') : '';
  const read = neg ? 'Negotiating' : w?.read ? (w.read.yes ? 'Likely yes' : 'Likely no') : '';
  const stops = [['Start', 'what', f.startName], ['Plan', 'goal', [goal, sending].filter(Boolean).join(' ')], ['Match', 'pick', f.what === 'team' ? '' : w?.partner.teamName], ['Trade', 'build', read]];
  return `<div class="grid grid-cols-4 gap-2 mt-3">${stops.map(([label, step, value], i) => {
    const now = i === at, shown = i <= at && value ? coachEsc(value) : '';
    const body = `<span class="block h-1 rounded-full ${now ? 'bg-amber-400' : i < at ? 'bg-amber-400/40' : 'bg-white/10'}"></span>
      <span class="block mt-1.5 text-[11px] uppercase tracking-wider ${now ? 'text-amber-200' : 'text-zinc-500'}">${label}</span>
      <span class="block min-h-[18px] text-[12px] truncate ${i === 3 && read === 'Likely yes' ? 'text-emerald-300' : i === 3 && read === 'Likely no' ? 'text-orange-300' : 'text-zinc-200'}" title="${shown}">${shown}</span>`;
    return i < at && trail.some(s => s.f.step === step) ? `<button onclick="coachRewind('${step}')" title="Back to ${label}" class="min-w-0 text-left hover:opacity-80 transition-opacity">${body}</button>` : `<div class="min-w-0"${now ? ' aria-current="step"' : ''}>${body}</div>`;
  }).join('')}</div>`;
}
function coachFootHtml(neg) {
  const f = coachFlow(), w = Coach.work, quiet = 'whitespace-nowrap text-[12px] sm:text-[13px] px-2.5 sm:px-3.5 py-2 rounded-lg border border-white/10 text-zinc-300 hover:text-white hover:border-white/20 transition-colors';
  const back = neg ? (w ? `<button onclick="coachNegBack()" class="${quiet}">← Back to the trade</button>` : '') : f.trail?.length ? `<button onclick="coachBack()" class="${quiet}">← Back</button>` : '';
  // One row on a phone too: the short words there.
  const done = !neg && f.step === 'build' && w?.give.length && w.get.length ? `<div class="flex items-center gap-1.5 sm:gap-2 ml-auto">
      <button onclick="coachWorkShare(this)" class="${quiet}">Copy<span class="hidden sm:inline"> offer</span> link</button>
      <button onclick="coachWorkLoad()" class="${quiet}"><span class="hidden sm:inline">Open in </span><span class="sm:hidden">B</span><span class="hidden sm:inline">b</span>uilder</button>
      <button onclick="coachWorkNegotiate(this)" class="whitespace-nowrap text-[12px] sm:text-[13px] px-3 sm:px-4 py-2 rounded-lg btn-gold-solid">Negotiate<span class="hidden sm:inline"> it</span></button>
    </div>` : '';
  return back || done ? `<div class="flex items-center gap-1.5 sm:gap-2 px-4 sm:px-6 py-3 border-t border-white/[0.06]">${back}${done}</div>` : '';
}

/* ---------- Step 1: one search box ----------
   Type a player (yours or theirs), a position or a team. One of yours asks Upgrade / Down-tier
   / Sell next; a position goes to its page; their player or a team goes straight to building. */
function coachWhatHtml(me) {
  const n = v => Math.round(v).toLocaleString(), others = teams.filter(t => t !== me);
  const mine = me.assets.filter(a => a.value >= 300).sort((x, y) => y.value - x.value);
  const theirs = others.flatMap(t => t.assets.filter(a => a.type === 'player' && a.value >= 300).map(a => ({ a, t }))).sort((x, y) => y.a.value - x.a.value);
  const posOpt = p => `<option value="pos:${p}">${p}: upgrade, down-tier, sell or add depth${coachPosNeed(me, p) ? ' (you\'re thin here)' : ''}</option>`;
  const teamOpt = t => { const { needs } = Vault.positionalProfile(t, teams); return `<option value="team:${t.rosterId}">${coachEsc(t.teamName)} · ${Vault.MODE_LABEL[Vault.teamMode(t)] || ''}${needs.length ? ` · thin at ${needs.map(x => x.toUpperCase()).join(', ')}` : ''}</option>`; };
  return `${coachAsk('Who or what do you want to trade around?')}
    <select data-search="Type a player, a position (RB) or a team…" onchange="coachStartFrom(this.value)" aria-label="Start from a player, a position or a team" class="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-[14px] outline-none focus:border-amber-400/40">
      <option value="">Type a player, a position (RB) or a team…</option>
      <optgroup label="Your players and picks">${mine.map(a => `<option value="${a.key}">${coachEsc(a.name)}${a.type === 'player' ? ` (${coachEsc(Vault.playerSearchInfo(a))})` : ''} · yours · ${n(a.value)}</option>`).join('')}</optgroup>
      <optgroup label="Positions">${['QB', 'RB', 'WR', 'TE'].map(posOpt).join('')}</optgroup>
      <optgroup label="Teams">${others.map(teamOpt).join('')}</optgroup>
      <optgroup label="Other teams' players">${theirs.map(({ a, t }) => `<option value="${a.key}">${coachEsc(a.name)} (${coachEsc(Vault.playerSearchInfo(a))}) · ${coachEsc(t.teamName)} · ${n(a.value)}</option>`).join('')}</optgroup>
    </select>
    <div class="text-[12px] text-zinc-500 mt-5 mb-2">Or start from a position</div>
    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">${['QB', 'RB', 'WR', 'TE'].map(p => coachChoice(`coachStartFrom('pos:${p}')`, p, coachPosNeed(me, p) ? '<span class="text-rose-300">You\'re thin here</span>' : '')).join('')}</div>
    <div class="mt-5">${coachChoice('coachDiscoverStart()', 'Discover trade opportunities', 'Search every other team for offers with a practical benefit for both sides. No player or goal required.')}</div>
    <div class="mt-2">${coachChoice("coachGo('aims')", 'Not sure? Start from a goal', 'More points, your title odds, rebuilding, selling high and more.')}</div>
    <div class="mt-6 pt-4 border-t border-white/[0.06]">${coachTeamLineHtml(me)}</div>`;
}
function coachStartFrom(v) {
  if (!v) return;
  if (v.startsWith('pos:')) { const pos = v.slice(4); return coachGo('goal', f => Object.assign(f, { what: 'position', pos, startName: pos, posGoal: null, upKeys: [], recs: null })); }
  if (v.startsWith('team:')) return coachPickTeam(v.slice(5));
  coachPickAny(v);
}

/* ---------- A goal instead of a name ----------
   (User, 2026-11-04: "what if the user doesnt know what they specifically want or the position,
   what about the other options? points, rebuilding etc".) This is the one place the Coach
   finds whole trades on its own, which it stopped doing on 2026-10-27 because a third of those
   lists failed the manager model. So every trade here has passed that model: each is read with
   coachWorkRead, the same read as the Trade step, and has to be a likely yes that isn't bad
   for you. Good for you first, then what the goal is after. One row per player, so it's a
   spread of ideas, and a row opens that trade on the Trade step to change as you like. */
const COACH_AIMS = {
  discover: { label: 'Discover opportunities', ask: 'Trade opportunities', blurb: 'A bounded search across the league for offers with practical benefits for both teams. These are ideas to review, not confirmed offers.', none: 'No offer passed both-team checks in this search. That does not mean no worthwhile trade exists.' },
  points: { label: 'Score more points', sub: 'Trades that add the most to your lineup.', ask: 'Trades that add the most points', blurb: 'Their players who would start for you, with what it could take.', none: 'No trade their manager would likely take adds a point a week or more to your lineup.' },
  title: { label: 'Win the title', sub: 'Trades that raise your title odds the most.', ask: 'Trades that raise your title odds', blurb: 'The trades that add the most points, run through the rest of the season.', none: 'No trade their manager would likely take raises your title odds.' },
  playoffs: { label: 'Make the playoffs', sub: 'Trades that raise your playoff odds the most.', ask: 'Trades that raise your playoff odds', blurb: 'The trades that add the most points, run through the rest of the season.', none: 'No trade their manager would likely take raises your playoff odds.' },
  strength: { label: 'Trade from your strength', sub: 'Your deep spots for help where you\'re thin.', ask: 'Trades from your strength', blurb: '', none: 'No team would likely take a trade like this right now.' },
  consolidate: { label: 'Turn depth into a star', sub: 'Two or more of yours for one better player.', ask: 'Trades that turn depth into a star', blurb: 'Your bench and picks for one player better than any of them.', none: 'No team would likely take several of yours for a better player right now.' },
  depth: { label: 'Add depth', sub: 'Cheap backups at your thinnest spot.' },
  future: { label: 'Build for the future', sub: 'Turn older players into picks and young players.', ask: 'Trades that build for the future', blurb: 'Your older players for picks and players 24 or younger.', none: 'No team would take a trade like this right now.' },
  younger: { label: 'Get younger, keep your points', sub: 'A younger player at the same spot.', ask: 'Trades that get younger without losing points', blurb: 'Your older players for younger ones at their position, your lineup about the same.', none: 'No trade their manager would likely take gets younger without costing you points.' },
  sellhigh: { label: 'Sell high', sub: 'Your players going for more than similar players.', ask: 'Sell high', blurb: 'Yours that go for more than similar players, sold above their KTC value.', none: 'None of your players is going for 8% or more over similar players with a deal that beats KTC value.' },
  buylow: { label: 'Buy low', sub: 'Their players going for less than similar players.', ask: 'Buy low', blurb: 'Theirs that go for less than similar players, bought below their KTC value.', none: 'No player going for 8% or more under similar players has a deal that beats KTC value.' },
  timing: { label: 'Buy before prices rise', sub: '', ask: 'Buy before prices rise', blurb: '', none: 'No trade their manager would likely take fits this right now.' },
};
const COACH_AIM_GROUPS = { now: ['Win now', ['points', 'title', 'playoffs']], shape: ['Reshape your roster', ['strength', 'consolidate', 'depth']], later: ['Build for later', ['future', 'younger']], market: ['Play the market', ['sellhigh', 'buylow', 'timing']] };
// Past where value starts sliding, by position (the age-27 cliff; QBs hold longer).
const COACH_AIM_AGE = { QB: 31, RB: 26, WR: 27, TE: 28 };
const COACH_AIM_SHOW = 8, COACH_AIM_TARGETS = 24, COACH_AIM_SELLERS = 6, COACH_AIM_ODDS = 12, COACH_AIM_MARKET = 8, COACH_AIM_KTC = 3;
// Season goals: whichever you're playing for, none once you're out of it or it's over.
function coachOddsAim(me) {
  if (me.playoffEliminated===true||me.outOfRace===true||!remainingWeeks.length || !Number.isFinite(me.playoffPct) || me.playoffPct < VAULT_CONFIG.OUT_OF_RACE_PCT) return null;
  return me.playoffPct >= COACH_CONTENDER_PCT ? 'title' : 'playoffs';
}
/* Positions that usually beat the rest of the market over the next three months from now
   (findings.json timing: KTC value, median, 2020-2026, against the median position; KTC's
   scale is relative, so most players drift down). 2+ points or it isn't shown. */
const COACH_TIMING_MIN = 2;
let coachTimingRead = null;
function coachTimingLoad() {
  if (coachTimingRead) return;
  coachTimingRead = { pos: [] };
  fetch('data/market-history/findings.json').then(r => (r.ok ? r.json() : null)).catch(() => null).then(f => {
    const rows = f?.timing?.byMonth, month = new Date().toLocaleDateString('en-US', { month: 'short' });
    if (!rows) return;
    const now = rows.map(r => ({ pos: r.pos, median: r.months.find(m => m.month === month)?.median })).filter(r => Number.isFinite(r.median));
    const mid = [...now].sort((a, b) => a.median - b.median)[(now.length - 1) >> 1]?.median ?? 0;
    coachTimingRead = { pos: now.filter(r => r.median - mid >= COACH_TIMING_MIN).map(r => ({ pos: r.pos, gain: Math.round(r.median - mid) })) };
    if (coachOpen() && coachFlow().step === 'aims') renderCoach();
  });
}
const coachTimingText = () => (coachTimingRead?.pos || []).map(p => `${p.pos}s`).join(' and ');
function coachDiscoverStart() {
  coachFresh();
  coachGo('pick', f => Object.assign(f, { what: 'aim', aim: 'discover', startName: 'Discover opportunities', aimRun: null }));
}
// Vault 4.6: the journey bar's Coach jump resumes the preserved partner/assets when valid.
// Discover and other Coach actions keep their own meaning and never get redirected here.
function coachResumeJourney() {
  const C = coachJourneyStore(); if (!C) return false;
  try {
    const leagueId = String(Vault.getLeagueId() || '');
    const ctx = C.read(leagueId);
    const me = coachMe();
    if (!ctx || !ctx.partnerId || !me || String(ctx.partnerId) === String(me.rosterId)) return false;
    const t = teams.find(x => String(x.rosterId) === String(ctx.partnerId));
    if (!t) return false;
    const same = (a, k) => a.key === k || (C.canonicalKey && C.canonicalKey(a.key) === k);
    const give = (ctx.give || []).map(k => me.assets.find(a => same(a, k))).filter(Boolean);
    const get = (ctx.get || []).map(k => t.assets.find(a => same(a, k))).filter(Boolean);
    coachFresh();
    if (give.length || get.length) coachBuildFrom(t, give, get);
    else coachPickTeam(t.rosterId);
    return true;
  } catch (e) { return false; }
}
function coachStartAim(k) {
  if (k === 'depth') {
    const pos = coachDefaultPos();
    return coachGo('pick', f => Object.assign(f, { what: 'position', pos, startName: pos, posGoal: 'depth', upKeys: [], recs: null }));
  }
  coachGo('pick', f => Object.assign(f, { what: 'aim', aim: k, startName: COACH_AIMS[k].label, aimRun: null, recs: null }));
}
// The goals, one group after another, the ones that fit your timeline first.
function coachAimsHtml(me) {
  coachTimingLoad();
  const odds = coachOddsAim(me), mode = Vault.teamMode(me);
  const order = (me.playoffEliminated===true||me.outOfRace===true) ? ['later','shape','market','now'] : mode === 'rebuild' ? ['later', 'shape', 'market', 'now'] : mode === 'contend' ? ['now', 'shape', 'market', 'later'] : ['shape', 'now', 'later', 'market'];
  const shown = k => (k === 'title' || k === 'playoffs' ? k === odds : k === 'timing' ? coachTimingRead?.pos.length > 0 : true);
  const sub = k => (k === 'timing' ? `${coachTimingText()} usually gain on other positions from here.` : COACH_AIMS[k].sub);
  return coachAsk('What are you after?') + order.map(g => {
    const [label, keys] = COACH_AIM_GROUPS[g], list = keys.filter(shown);
    return `<div class="text-[12px] text-zinc-500 mt-4 first:mt-0 mb-2">${label}</div><div class="grid sm:grid-cols-2 gap-2">${list.map(k => coachChoice(`coachStartAim('${k}')`, COACH_AIMS[k].label, sub(k))).join('')}</div>`;
  }).join('');
}
// Discover uses the Calculator context. Manager-history refreshes do not change it.
function coachDiscoverEpoch(me){
  return {me,teams,market:Vault._gradeMarket,weeks:Vault._lineupWeeks.join(','),
    plan:JSON.stringify(Vault.planOverride)};
}
function coachDiscoverIsCurrent(run,me){
  if(!run)return false;
  const next=coachDiscoverEpoch(me);
  return Object.keys(next).every(k=>next[k]===run.inputs[k]);
}
async function coachAimRun(k) {
  const me = coachMe(), others = teams.filter(t => t !== me), run = { key: k, list: null, done: 0, of: 0 };
  coachFlow().aimRun = run;
  if (k === 'discover') {
    run.inputs=coachDiscoverEpoch(me);
    run.heapStart=globalThis.performance?.memory?.usedJSHeapSize;
  }
  const current = () => coachFlow().aimRun === run && coachFlow().step === 'pick';
  const show = () => {
    if(current() && coachOpen() && (k!=='discover'||run.list||!coachFlow().discoverControlsOpen))renderCoach();
  };
  const stale = () => {
    if (!current()) return true;
    if (k === 'discover' && !coachDiscoverIsCurrent(run,coachMe())) {
      // A projection, price or objective update can arrive while awaiting a tick.
      // Invalidate the active run AND schedule a new render. Returning without
      // this left the user on Finding trades forever until another interaction.
      coachFlow().aimRun = null;
      if (coachOpen()) renderCoach();
      return true;
    }
    return false;
  };
  await coachTick();
  if (stale()) return;
  // Cornerstones stay in and the row tags them, as in Best fits (user, 2026-11-04).
  const players = filt => others.flatMap(t => t.assets.filter(a => a.type === 'player' && !coachTheirOff(a) && filt(a)).map(a => ({ a, t })));
  const gainOf = (t, give, get) => coachAfter(me.rosterId, t.rosterId, give, get).opt - me.opt;
  const beatsKtc = (give, get) => coachKtcPct(give, get) >= COACH_AIM_KTC;
  const out = [];
  // Goal suggestions must pass the existing trade checks and offer a practical partner benefit.
  const read = (t, give, get, extra = {}, also = () => true) => {
    const r = coachWorkRead(me, { partner: t, give, get, option: 'build' });
    const reality = coachRealityCheck({ analysis: r.j.an, improvement: improvementOf(r.j.an, 'B'), incoming: give, outgoing: get, drops: r.j.drops });
    const own=coachRealityCheck({analysis:{resB:r.j.an?.resA},improvement:improvementOf(r.j.an,'A'),incoming:get,outgoing:give});
    if (own.level!=='conflict' && reality.suggest && r.yes && coachLevelRank(r) < 2 && !(coachLeavesShort(t, give, get) && Vault.teamMode(t) === 'contend') && also(r)) { const x = { t, give, get, r, ...extra }; out.push(x); return x; }
    return null;
  };
  // One target at a time, so the screen can count them off.
  const each = async (list, fn) => {
    run.of = list.length;
    for (const item of list) {
      fn(item);
      run.done++; show(); await coachTick();
      if (stale()) return false;
    }
    return true;
  };
  const offers = (a, t, protect = new Set()) => coachOffers(me, t, [a], { limit: 4, perLead: 2, option: 'build', protect });
  // Who would actually add points to your legal lineup, best marginal gain first.
  // Raw PPG versus the weakest starter ignored weekly availability, byes and
  // overlapping flex slots; use the shared lineup engine instead.
  const starters = (me.lineup || []).filter(s => s.id), floor = {};
  starters.forEach(s => { if (Number.isFinite(s.ppg)) floor[s.pos] = Math.min(floor[s.pos] ?? Infinity, s.ppg); });
  const upgrades = () => {
    if (!Array.isArray(slots) || !slots.length) return players(a => a.ppg > 0 && floor[a.pos] != null && a.ppg >= floor[a.pos] + 1).sort((x, y) => (y.a.ppg - floor[y.a.pos]) - (x.a.ppg - floor[x.a.pos])).slice(0, COACH_AIM_TARGETS);
    if (me.projectionSeasonMatches === false) return [];
    const base = Vault.seasonLineupDetail(me.plist, slots).total;
    return players(a => a.type === 'player' && a.ppg > 0 && Number.isFinite(a.value) &&
        (floor[a.pos] == null || a.ppg >= floor[a.pos] + 1))
      .map(({ a, t }) => {
        const added = Vault.seasonLineupDetail([...me.plist, a], slots).total;
        return { a, t, marginalGain: Number.isFinite(base) && Number.isFinite(added) ? added - base : null };
      })
      .filter(x => Number.isFinite(x.marginalGain) && x.marginalGain >= 1)
      .sort((x, y) => y.marginalGain - x.marginalGain || y.a.value - x.a.value || String(x.a.key).localeCompare(String(y.a.key)))
      .slice(0, COACH_AIM_TARGETS);
  };
  const addPoints = ({ a, t }) => offers(a, t).forEach(o => { const gain = gainOf(t, o.give, o.get); if (gain >= 1) read(t, o.give, o.get, { lead: a.key, gain }); });
  let keep = true;
  if (k === 'discover') {
    const started = performance.now();
    const settings = coachDiscoverSettings();
    settings.needs=new Set(Vault.positionalProfile(me,teams).needs.map(p=>p.toUpperCase()));
    const snapshot = coachDiscoverySnapshot(me, others, slots, settings, Vault);
    const stats = run.stats = { teams: snapshot.peers.length, orphaned: snapshot.orphaned, targets: 0,
      candidates: 0, screened: 0, evaluated: 0, duplicates: 0, dominated: 0 };
    run.partners = snapshot.peers.length;
    const checked = new Set(), baseline = [];
    const ownMode = Vault.teamMode(me);
    const jobs = [...snapshot.peers].map(t => {
      const targets = snapshot.targets(t, ownMode);
      const pair = coachDiscoveryPairs(targets);
      stats.targets += targets.length + pair.length;
      return { t, targets: [...targets.map(({a}) => [a]), ...pair.map(p => p.get)] };
    });
    run.of = jobs.length;
    for (const {t,targets} of jobs) {
      for (const get of targets) {
        const offers = coachOffers(me,t,get,{ discovery: { snapshot, stats, checked }, limit: 5 });
        for (const o of offers) {
          const {valueA,valueB} = o.market;
          const an = computeTradeAnalysis(me,t,o.give,o.get,valueA,valueB);
          const a = improvementOf(an,'A'), b = improvementOf(an,'B');
          stats.evaluated++;
          const evidence = coachDiscoveryAssessment({analysis:an,a,b,give:o.give,get:o.get,
            marketFair:an.pndPriced,accepts:true,cutsA:0,cutsB:0});
          const prices = coachDiscoveryPriceRead(o.market,o.ktc);
          const row = {t,give:o.give,get:o.get,lead:o.get[0].key,evidence,prices,
            mutual:Math.min(a.score,b.score),scoreA:a.score,scoreB:b.score,
            measures:{a,b}, objective:ownMode, actual:true, need:o.need};
          const supported = [a,b].every(g => g.ordinal && ['improves','neutral','mixed'].includes(g.objective));
          const short = (team,incoming,outgoing,grade) => grade.mode==='contend' &&
            coachLeavesShort(team,incoming,outgoing);
          const losesDepth = (res,g) => g.mode==='contend' && res.dDepth<=-2;
          row.passed = evidence.ok && supported && !losesDepth(an.resA,a) && !losesDepth(an.resB,b) && !short(me,o.get,o.give,a) && !short(t,o.give,o.get,b);
          baseline.push({gap:Math.abs(prices.active),need:row.need,passed:row.passed});
          if(row.passed)out.push(row);
        }
        await coachTick();
        if(stale())return;
        if(!coachOpen()){coachFlow().aimRun=null;return;}
      }
      run.done++;
      run.preview=coachDiscoveryShortlist(out,4);
      show();
      await coachTick();
      if(stale())return;
      if(!coachOpen()){coachFlow().aimRun=null;return;}
    }
    const count=(key,sign)=>[...baseline].sort((a,b)=>sign*(a[key]-b[key])).slice(0,5).filter(r=>r.passed).length;
    stats.priceBaseline = count('gap',1);
    stats.needBaseline = count('need',-1);
    stats.elapsed = Math.round(performance.now()-started);
    stats.heapChange = performance.memory && run.heapStart != null ?
      performance.memory.usedJSHeapSize-run.heapStart : null;
    stats.qualified=out.length;
    stats.dominated=out.length-coachDiscoveryFrontier(out).length;
  } else if (k === 'points') keep = await each(upgrades(), addPoints);
  else if (k === 'title' || k === 'playoffs') {
    keep = await each(upgrades(), addPoints);
    if (keep) {
      // The season simulation is the slow part, so only the trades that add the most run it.
      const best = out.splice(0).sort((x, y) => coachLevelRank(x.r) - coachLevelRank(y.r) || y.gain - x.gain).filter((x, i, l) => l.findIndex(z => z.lead === x.lead) === i).slice(0, COACH_AIM_ODDS);
      run.done = 0; run.phase = 'Running the season';
      keep = await each(best, x => {
        const s = coachSeasonOdds({ partner: x.t, give: x.give, get: x.get });
        if (!s) return;
        const [was, now] = k === 'title' ? [s.before, s.after] : [s.playoffsBefore, s.playoffsAfter];
        if (now - was < 0.5) return;
        const pc = v => `${v > 0 && v < 1 ? '<1' : Math.round(v)}%`;
        out.push({ ...x, lift: now - was, note: `${k === 'title' ? 'Title' : 'Playoffs'} ${pc(was)} → ${pc(now)}` });
      });
    }
  } else if (k === 'consolidate') {
    const best = Math.max(...me.assets.filter(a => a.type === 'player').map(a => a.value)), bench = coachStarterKeys(me);
    keep = await each(players(a => a.value >= 3000 && a.value <= best * 1.3).sort((x, y) => y.a.value - x.a.value).slice(0, COACH_AIM_TARGETS), ({ a, t }) => offers(a, t, bench).forEach(o => {
      if (o.give.length >= 2 && o.get.length === 1 && Math.max(...o.give.map(x => x.value)) < a.value) read(t, o.give, o.get, { lead: a.key });
    }));
  } else if (k === 'strength') {
    const { needs, surpluses } = Vault.positionalProfile(me, teams), up = l => l.map(p => p.toUpperCase());
    const want = up(needs.length ? needs : [coachDefaultPos()]), deep = up(surpluses).filter(p => !want.includes(p));
    run.deep = deep; run.want = want;
    if (deep.length) {
      const keepOut = new Set(me.assets.filter(a => !(a.type === 'player' && deep.includes(a.pos))).map(a => a.key));
      const fits = t => deep.some(p => coachPosNeed(t, p));
      keep = await each(players(a => want.includes(a.pos) && a.ppg > 0 && a.value >= 1500).sort((x, y) => fits(y.t) - fits(x.t) || y.a.ppg - x.a.ppg).slice(0, COACH_AIM_TARGETS), ({ a, t }) => offers(a, t, keepOut).forEach(o => {
        read(t, o.give, o.get, { lead: a.key, both: o.give.some(x => coachPosNeed(t, x.pos)), gain: Math.max(0, gainOf(t, o.give, o.get)) || undefined });
      }));
    }
  } else if (k === 'future') {
    const sellers = me.assets.filter(a => a.type === 'player' && a.value >= 1000 && a.age >= COACH_AIM_AGE[a.pos]).sort((x, y) => y.value - x.value).slice(0, COACH_AIM_SELLERS);
    keep = await each(sellers, a => {
      others.flatMap(t => t.assets.filter(x => !coachTheirOff(x) && (x.type === 'pick' || (x.age > 0 && x.age <= 24)) && x.value >= a.value * 0.5 && x.value <= a.value * 1.3).map(x => ({ a: x, t })))
        .sort((x, y) => Math.abs(x.a.value - a.value) - Math.abs(y.a.value - a.value)).slice(0, 16).forEach(c => read(c.t, [a], [c.a], { lead: a.key }));
    });
  } else if (k === 'younger') {
    const olds = me.assets.filter(a => a.type === 'player' && a.value >= 1500 && a.age >= 26).sort((x, y) => y.age - x.age || y.value - x.value).slice(0, COACH_AIM_MARKET);
    keep = await each(olds, a => {
      players(x => x.pos === a.pos && x.age > 0 && x.age <= a.age - 2.5 && x.value >= a.value * 0.7 && x.value <= a.value * 1.25).sort((x, y) => (y.a.ppg || 0) - (x.a.ppg || 0)).slice(0, 12).forEach(({ a: b, t }) => {
        const gain = gainOf(t, [a], [b]);
        if (gain >= -1) read(t, [a], [b], { lead: a.key, drop: a.age - b.age, note: `${(a.age - b.age).toFixed(1)} years younger · ${Math.abs(gain) < 0.05 ? 'same points' : `${gain > 0 ? '+' : '−'}${Math.abs(gain).toFixed(1)} pts a week`}` });
      });
    });
  } else if (k === 'sellhigh' || k === 'buylow') {
    await marketLoad(league).catch(() => {});
    if (stale()) return;
    if (Market.data && !Market.data.failed) {
      const adj = a => marketPeerAdj(league, a), pc = v => `${Math.abs(Math.round(v))}%`;
      if (k === 'sellhigh') {
        const highs = me.assets.filter(a => a.value >= 1500 && adj(a) >= COACH_AIM_MARKET).sort((x, y) => adj(y) - adj(x)).slice(0, COACH_AIM_SELLERS);
        keep = await each(highs, a => {
          others.flatMap(t => t.assets.filter(x => !coachTheirOff(x) && x.value >= a.value * 0.9 && x.value <= a.value * 1.4).map(x => ({ a: x, t })))
            .sort((x, y) => Math.abs(x.a.value - a.value) - Math.abs(y.a.value - a.value)).slice(0, 16)
            .forEach(c => read(c.t, [a], [c.a], { lead: a.key, note: `${coachEsc(a.name)} goes ${pc(adj(a))} over similar players` }, () => beatsKtc([a], [c.a])));
        });
      } else {
        keep = await each(players(a => a.value >= 1500 && adj(a) <= -COACH_AIM_MARKET).sort((x, y) => adj(x.a) - adj(y.a)).slice(0, COACH_AIM_TARGETS), ({ a, t }) => offers(a, t).forEach(o => {
          read(t, o.give, o.get, { lead: a.key, note: `${coachEsc(a.name)} goes ${pc(adj(a))} under similar players` }, () => beatsKtc(o.give, o.get));
        }));
      }
    }
  } else if (k === 'timing') {
    const by = new Map((coachTimingRead?.pos || []).map(p => [p.pos, p.gain]));
    keep = await each(players(a => by.has(a.pos) && a.value >= 2000).sort((x, y) => y.a.value - x.a.value).slice(0, COACH_AIM_TARGETS), ({ a, t }) => offers(a, t).forEach(o => {
      read(t, o.give, o.get, { lead: a.key, note: `${a.pos}s usually gain about ${by.get(a.pos)}% on other positions over 3 months` });
    }));
  }
  if (!keep) return;
  const rank = (x, y) => coachLevelRank(x.r) - coachLevelRank(y.r)
    || (k === 'title' || k === 'playoffs' ? y.lift - x.lift : k === 'points' ? y.gain - x.gain : k === 'strength' ? (y.r.score + (y.both ? 3 : 0)) - (x.r.score + (x.both ? 3 : 0))
      : k === 'younger' ? y.drop * y.get[0].value - x.drop * x.get[0].value : k === 'consolidate' ? y.get[0].value - x.get[0].value : y.r.score - x.r.score);
  if (k === 'discover') { run.eligible=out.length; run.list=coachDiscoveryShortlist(out,5);
    run.stats.omitted=out.length-run.stats.dominated-run.list.length;
    run.preview=null;
    show(); return; }
  // Two teams' 2029 2nds read the same, so a sale shows once.
  const twice = new Set(['future', 'younger', 'sellhigh']), seen = new Map(), same = new Set(), list = [];
  for (const x of out.sort(rank)) {
    const n = seen.get(x.lead) || 0, id = negKeys(x.give).join() + '>' + x.get.map(a => a.name).join();
    if (list.length >= COACH_AIM_SHOW || n >= (twice.has(k) ? 2 : 1) || same.has(id)) continue;
    seen.set(x.lead, n + 1);
    same.add(id);
    list.push(x);
  }
  run.list = list;
  show();
}
function coachAimBuild(i) {
  const f = coachFlow(), x = f.aimRun?.list?.[i];
  if (f.aim === 'discover' && !coachDiscoverIsCurrent(f.aimRun,coachMe())) { f.aimRun=null; renderCoach(); return; }
  if(x && f.aim==='discover'){
    coachLoadTrade({partner:x.t,give:x.give,get:x.get});
    coachFresh();
    coachToTrade();
    return;
  }
  if (x) coachBuildFrom(x.t, x.give, x.get, f.aim === 'future' || f.aim === 'sellhigh' ? 'sell' : null);
}
async function coachHistoryOrder(){
  const run=coachFlow().aimRun;
  if(!run?.list?.length||!window.VaultComparableEvidence||run.historyBusy)return;
  if(run.historyOrder){run.historyOrder=null;run.historyStatus='Original Coach order restored.';renderCoach();return}
  run.historyBusy=true;run.historyStatus='Checking published historical samples…';renderCoach();
  try{
    const result=await VaultComparableEvidence.orderOffers(run.list,league);
    if(coachFlow().aimRun!==run)return;
    if(!result.scored.some(x=>x.supported)){run.historyStatus='Insufficient matching historical evidence; original order retained.';return}
    run.historyOrder=result.order;run.historyStatus=result.year+' '+result.format+' · '+result.sample.toLocaleString()+' sampled trades. Evidence coverage only, not outcome or acceptance probability.';
  }catch{run.historyStatus='Historical evidence unavailable, stale or too sparse; original order retained.'}
  finally{run.historyBusy=false;if(coachOpen()&&coachFlow().aimRun===run)renderCoach()}
}
// Ranking by immediate gain and outgoing prices requires both signals.
// Do not compare an unpriced offer or projections from a different season.
function coachOpportunityRow(x, gradeValue) {
  const analysis=x.r?.j?.an, before=analysis?.before?.A, after=analysis?.after?.A;
  const valid=analysis?.pndPriced!==false && before?.projectionSeasonMatches!==false &&
    after?.projectionSeasonMatches!==false && Number.isFinite(before?.opt) && Number.isFinite(after?.opt);
  const prices=valid?x.give.map(p=>gradeValue(p)):[];
  if(!prices.length || !prices.every(p=>Number.isFinite(p)&&p>0)) return {cost:null,gain:null};
  return {cost:prices.reduce((sum,p)=>sum+p,0),gain:after.opt-before.opt};
}

function coachDiscoverSettings(){
  const f=coachFlow();
  return {position:f.discoverPos||'',picks:f.discoverPicks!==false,
    protected:new Set([...Coach.mine.keep,...(f.discoverProtected||[])]),avoid:coachTheirOff};
}
function coachDiscoverConfigure(form){
  const f=coachFlow(), values=new FormData(form);
  f.discoverPos=String(values.get('position')||'');
  f.discoverPicks=values.has('picks');
  f.discoverProtected=values.getAll('protected');
  f.discoverStopped=false;
  f.aimRun=null;
  const mode=String(values.get('objective')||'auto');
  if(mode!==(Vault.planOverride[coachMe().rosterId]||'auto'))coachSetPlan(mode);
  renderCoach();
}
function coachDiscoverControls(me){
  const settings=coachDiscoverSettings(), objective=Vault.planOverride[me.rosterId]||'auto';
  const positions=[...new Set(slots.flatMap(s=>Vault.slotAllows(s)))];
  return `<details class="mb-3 border-b border-white/10 pb-2" ontoggle="if(this.isConnected)coachFlow().discoverControlsOpen=this.open" ${coachFlow().discoverControlsOpen?'open':''}><summary class="cursor-pointer text-sm">Search preferences</summary>
    <form class="grid sm:grid-cols-2 gap-3 mt-3 text-sm" onsubmit="event.preventDefault();coachDiscoverConfigure(this)">
      <label>Objective <select class="bg-black/60 rounded p-2 w-full" name="objective">
      ${Object.entries({auto:'Auto · '+Vault.MODE_LABEL[Vault.teamMode(me)],...Vault.MODE_LABEL}).map(([k,v])=>
      `<option value="${k}" ${objective===k?'selected':''}>${coachEsc(v)}</option>`).join('')}</select></label>
      <label>Receive at <select name="position" class="bg-black/60 rounded p-2 w-full">
      <option value="">Any position</option>${positions.map(pos=>`<option value="${coachEsc(pos)}" ${settings.position===pos?'selected':''}>${coachEsc(pos)}</option>`).join('')}</select></label>
      <label class="sm:col-span-2"><input type="checkbox" name="picks" ${settings.picks?'checked':''}> Include my future picks in offers</label>
      <details class="sm:col-span-2"><summary class="cursor-pointer">Protect assets · ${settings.protected.size} selected</summary>
        <div class="grid sm:grid-cols-2 gap-1 max-h-48 overflow-y-auto mt-2">
          ${me.assets.map(a=>`<label class="break-words"><input type="checkbox" name="protected" value="${coachEsc(a.key)}"
            ${settings.protected.has(a.key)?'checked':''} ${Coach.mine.keep.includes(a.key)?'disabled':''}> ${coachEsc(a.name)}</label>`).join('')}
        </div>
      </details>
      <button class="vault-btn vault-btn-muted sm:col-span-2" type="submit">Search with these preferences</button>
    </form></details>`;
}
function coachDiscoverCancel(){
  const f=coachFlow();
  f.discoverStopped=true;
  f.aimRun=null;
  renderCoach();
}
function coachAimHtml(me) {
  const f = coachFlow(), aim = COACH_AIMS[f.aim], run = f.aimRun;
  const blurb = f.aim === 'timing' ? `${coachTimingText()} usually gain on other positions over the next three months, so these are worth buying now.`
    : f.aim === 'strength' && run?.deep ? `Your ${run.deep.join(' and ')} for their ${run.want.join(' and ')}.` : aim.blurb;
  const discover=f.aim==='discover';
  const aimBrief = typeof DynastyIntelligence !== 'undefined' && DynastyIntelligence.advisorBrief && DynastyIntelligence.renderAdvisorBriefHtml ? (() => { try { return DynastyIntelligence.renderAdvisorBriefHtml(DynastyIntelligence.advisorBrief(me), { title: 'Your roster read before choosing a goal' }); } catch (e) { return ''; } })() : '';
  const head = coachAsk(aim.ask, blurb)+(discover?coachDiscoverControls(me):'')+aimBrief+coachRosterReadHtml(me);
  if(discover && f.discoverStopped)return head+'<p role="status">Search stopped.</p>';
  const progress=discover?'<button type="button" class="vault-btn vault-btn-muted mt-2" onclick="coachDiscoverCancel()">Stop search</button>':'';
  if (!run || run.key !== f.aim || (discover && !coachDiscoverIsCurrent(run,me))) {
    const pending=coachAimRun(f.aim), active=f.aimRun;
    pending.catch(error=>{
      console.error('Trade Coach search failed',error);
      if(coachFlow().aimRun!==active)return;
      active.error=true;
      if(coachOpen()&&coachFlow().step==='pick')renderCoach();
    });
    return head + '<div class="text-[12px] text-zinc-400 py-2">Finding trades…</div>'+progress;
  }
  if (run.error) return head + '<p class="text-[13px] text-amber-300">Search could not finish. No offers have been verified.</p><button onclick="coachFlow().aimRun=null;renderCoach()" class="mt-3 px-3 py-2 rounded-lg border border-white/10">Retry search</button>';
  const findings=run.stats?`<p class="text-xs text-zinc-400 mt-2">${run.stats.teams} managed teams · ${run.stats.orphaned} vacant · ${run.stats.evaluated} exact evaluations</p>`:'';
  if (!run.list) return `${head}<div class="text-[12px] text-zinc-400 py-2">${run.phase || 'Finding trades'}${run.of ? `: ${run.done} of ${run.of}` : '…'}</div>${findings}${run.preview?.length?`<p role="status">Early matches · ${run.preview.map(x=>coachEsc(x.get[0].name)).join(', ')}</p>`:''}${progress}`;
  if (!run.list.length) {
    const none = f.aim === 'future' && !me.assets.some(a => a.type === 'player' && a.value >= 1000 && a.age >= COACH_AIM_AGE[a.pos]) ? 'Your roster has no older players worth selling.'
      : f.aim === 'strength' && !run.deep?.length ? 'Your roster doesn\'t have a deep spot to trade from right now.' : aim.none;
    return `${head}<div class="text-[13px] text-zinc-400 py-2">${none} Try another goal, or start from a player or position.</div>${findings}`;
  }
  const names = l => l.map(a => coachEsc(a.name)).join(' + ');
  if(f.aim==='discover'){
    const alternativeRows=run.list.map(x=>coachOpportunityRow(x,p=>Vault.gradeValue(p)));
    const priceText=p=>p===null?'unavailable':Math.abs(p)<0.05?'even':Math.abs(p).toFixed(1)+'% favors '+(p>0?'you':'partner');
    const youText=t=>t.replace(/^Their /,'Your ').replace(/^They /,'You ');
    const sideText=lines=>lines.map(coachEsc).join(' ');
    const order=run.historyOrder||run.list.map((_,i)=>i);
    return head + `<div class="text-[13px] text-zinc-400 mb-3">${run.list.length} offers · ${coachEsc(Vault.MODE_LABEL[Vault.teamMode(me)])} ${findings}</div><div class="mb-3"><button type="button" onclick="coachHistoryOrder()" ${run.historyBusy?'disabled':''} class="vault-btn vault-btn-muted">${run.historyBusy?'Checking historical evidence…':run.historyOrder?'Restore Coach order':'Sort by historical evidence'}</button><p class="text-[12px] text-zinc-400 mt-1" role="status">${coachEsc(run.historyStatus||'Optional: compare evidence coverage without changing grades or offer eligibility.')}</p></div><div class="grid gap-3">${order.map(i=>{const x=run.list[i];
      const p=x.prices,review=x.mutual<0||[x.measures.a,x.measures.b].some(g=>g.objective==='mixed');
      const n=(value,digits=1)=>value===null?'unavailable':(value>0?'+':'')+value.toFixed(digits);
      const numbers=(label,r)=>r?`<div><strong>${label} · ${r.window}</strong><p>${n(r.starter)} starter pts/week · ${n(r.depth)} replacement depth pts · ${n(r.pickCount,0)} picks (${n(r.draft,0)} draft value)</p><p>Receive ${r.adds.join(', ')||'no players'} · Send ${r.sends.join(', ')||'no players'}</p></div>`:'';
      const alternatives=typeof VaultTradeImpact!=='undefined'?VaultTradeImpact.opportunityAlternatives(alternativeRows,i):[];
      const concern=[...(x.evidence.concernsA||[]).map(t=>'You: '+youText(t)),...(x.evidence.concernsB||[]).map(t=>'Partner: '+t)];
      const lines=typeof VaultLeagueIntelligence!=='undefined'?VaultLeagueIntelligence.evidenceLines(Negotiation.observedEvidence?.get(String(x.t.rosterId))):[];
      return `<article class="coach-discover-card card rounded-vault-sm p-4 min-w-0">
        <div class="flex flex-wrap items-center justify-between gap-2"><span class="text-[13px] font-medium text-zinc-300">${coachEsc(x.t.teamName)}</span><span class="text-[12px] ${review?'text-amber-200':'text-emerald-300'}">${review?'Review tradeoffs':'Worth exploring for both teams'}</span></div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3">
          <div class="rounded-xl bg-black/25 border border-white/5 p-3 min-w-0"><div class="text-[12px] text-zinc-400">You receive</div><div class="text-[15px] font-semibold mt-1 break-words">${names(x.get)}</div></div>
          <div class="rounded-xl bg-black/25 border border-white/5 p-3 min-w-0"><div class="text-[12px] text-zinc-400">You send</div><div class="text-[15px] font-semibold mt-1 break-words">${names(x.give)}</div></div>
        </div>
        <div class="mt-3 space-y-1.5 text-[13px] text-zinc-300"><div><strong class="text-zinc-100">For you:</strong> ${coachEsc(youText(x.evidence.a[0]))}</div><div><strong class="text-zinc-100">For them:</strong> ${coachEsc(x.evidence.b[0])}</div></div>
        ${p.disagreement?'<p class="mt-2 text-[13px] text-amber-200">Price sources disagree. Compare the values before offering.</p>':''}
        ${review?'<p class="mt-2 text-[13px] text-amber-200">At least one side has a negative grade or conflicting strategic signals.</p>':''}
        <details class="coach-offer-details mt-3 pt-2 border-t border-white/10"><summary class="cursor-pointer text-[13px] font-medium text-zinc-300 py-2">Why this trade? · grades, prices and concerns</summary>
          <div class="space-y-2 text-[13px] text-zinc-400 pb-2">
            <div>Provisional team grades: ${coachEsc(Vault.verdictTier(x.scoreA).label)} for you · ${coachEsc(Vault.verdictTier(x.scoreB).label)} for them.</div>
            <div>Vault market: ${priceText(p.active)} · KTC raw: ${priceText(p.raw)} · KTC adjusted: ${priceText(p.adjusted)}</div>
            ${numbers('You',x.evidence.numbersA)}${numbers('Partner',x.evidence.numbersB)}
            <div>You: ${sideText(x.evidence.a.map(youText))}</div><div>Partner: ${sideText(x.evidence.b)}</div>
            ${concern.length?'<div>'+sideText(concern)+'</div>':''}
            ${lines.length?'<div>'+sideText(lines)+'</div>':''}
            ${alternatives.length?`<div class="text-amber-200">Opportunity cost: offer #${order.indexOf(alternatives[0].index)+1} on this shortlist has at least as much immediate lineup gain and no greater outgoing market value, with one strictly better. Incoming asset value, future utility and willingness can differ. Compare before deciding.</div>`:''}
            <p>Holding preserves projected starters, depth and draft inventory.</p>
            ${[...x.give,...x.get].some(a=>a.type==='pick')?`<a class="vault-link" href="${coachEsc(Vault.linkTo('draft.html'))}#rookieEvidence">Compare historical rookie production</a>`:''}
            ${order.some(j=>j!==i&&run.list[j].t===x.t&&run.list[j].lead===x.lead)?'<p>A different payment for this target is also on the shortlist.</p>':''}
            <p>Draft years sent · ${x.give.filter(a=>a.type==='pick').map(a=>coachEsc(a.season)).join(', ')||'none'} · received · ${x.get.filter(a=>a.type==='pick').map(a=>coachEsc(a.season)).join(', ')||'none'}</p>
            <p>You · ${coachEsc(x.measures.a.reason||'') }<br>Partner · ${coachEsc(x.measures.b.reason||'')}</p>
            <p>${[x.measures.a,x.measures.b].some(g=>g.rosterPartial||g.windowPartial||g.assetPartial)?'Some roster or timeline evidence is partial.':'Both sides have usable roster and timeline estimates.'}</p>
          </div>
        </details>
        <button type="button" onclick="coachAimBuild(${i})" class="btn-gold-solid w-full h-11 mt-2 text-[14px]">Open in Calculator</button>
      </article>`;
    }).join('')}</div>`;
  }
  return head + `<div class="text-[12px] text-zinc-400 mb-2">${run.list.length} with a practical reason for the other team to consider.</div><div class="grid gap-2">${run.list.map((x, i) => {
    const tier = Vault.verdictTier(x.r.score), note = x.note || (x.gain ? `+${x.gain.toFixed(1)} pts a week` : '');
    return coachChoice(`coachAimBuild(${i})`, `Get ${names(x.get)} <span class="text-zinc-400">for ${names(x.give)}</span>`,
      `${coachEsc(x.t.teamName)} · <span class="text-emerald-300">Worth considering</span> · <span class="${Vault.VERDICT_TIER_TEXT[tier.key]}">${tier.label}</span> for you${note ? ` · ${note}` : ''}<br>${coachForThem(x.t, x.give, x.r)}${coachAsksCornerstone(x.t, x.get) ? ' · <span class="text-amber-200/90">their cornerstone, rarely traded</span>' : ''}`);
  }).join('')}</div>`;
}

/* ---------- Step 2: what to do with it ---------- */
function coachGoalHtml(me) {
  const f = coachFlow(), a = f.what === 'player' ? me.assets.find(x => x.key === f.myKey) : null;
  if (a) {
    const name = coachEsc(a.name);
    return coachAsk(`What's the plan for ${name}?`) + `<div class="grid gap-2">${[
      ['upgrade', 'Upgrade', `Send ${name} plus more for one better ${a.pos}.`],
      ['downtier', 'Down-tier', `Send ${name} for a lesser ${a.pos} plus more pieces.`],
      ['sell', 'Sell', `Send ${name} for picks and young players.`],
    ].map(([k, l, s]) => coachChoice(`coachChooseGoal('${k}')`, l, s)).join('')}</div>`;
  }
  const P = f.pos;
  return coachAsk(`What do you want to do at ${P}?`, coachPosNeed(me, P) ? '<span class="text-rose-300">You\'re thin here.</span>' : '') + `<div class="grid gap-2">${[
    ['upgrade', 'Upgrade', `Send one of your ${P}s plus more for a better one.`],
    ['downtier', 'Down-tier', `Send one of your ${P}s for a lesser one plus more pieces.`],
    ['sell', 'Sell', `Send one of your ${P}s for picks and young players.`],
    ['depth', 'Add depth', 'Cheap backups for bye weeks and injuries.'],
  ].map(([k, l, s]) => coachChoice(`coachChooseGoal('${k}')`, l, s)).join('')}</div>`;
}
/* ---------- A position: which of yours ---------- */
function coachSendHtml(me) {
  const f = coachFlow(), P = f.pos, n = v => Math.round(v).toLocaleString();
  const starters = (me.lineup || []).filter(s => s.id && s.pos === P);
  const weakest = starters.length ? starters.reduce((x, y) => (y.ppg < x.ppg ? y : x)) : null, weakKey = weakest && 'p_' + weakest.id;
  const isStarter = a => starters.some(s => 'p_' + s.id === a.key);
  const mine = me.assets.filter(x => x.type === 'player' && x.pos === P).sort((x, y) => (f.posGoal === 'upgrade' ? (y.key === weakKey) - (x.key === weakKey) : 0) || y.value - x.value);
  const rows = mine.map(a => coachChoice(`coachChooseSend('${a.key}')`, `${coachEsc(a.name)}${a.key === weakKey ? ' <span class="text-[12px] text-amber-200/90">weakest starter</span>' : ''}`,
    [isStarter(a) ? 'Starter' : 'Bench', a.age ? `${Math.floor(a.age)} years old` : '', a.ppg ? `${a.ppg.toFixed(1)} pts/game` : ''].filter(Boolean).join(' · '), `<span class="shrink-0 text-[12px] mono text-zinc-400">${n(a.value)}</span>`)).join('');
  const rest = me.assets.filter(a => !mine.includes(a) && a.value >= 300).sort((x, y) => y.value - x.value);
  const verb = { upgrade: 'upgrading', downtier: 'down-tiering', sell: 'selling' }[f.posGoal];
  return coachAsk(`Which ${P} are you ${verb}?`, 'You can add more on the next step.') + `<div class="grid gap-2">${rows || `<div class="text-[12px] text-zinc-500">You have no ${P} to send.</div>`}</div>
    <div class="text-[12px] text-zinc-500 mt-4 mb-2">Or send someone else</div>
    <select data-search="Type one of your players or picks…" onchange="coachChooseSend(this.value)" aria-label="Send someone else" class="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-[13px] outline-none focus:border-amber-400/40"><option value="">Type one of your players or picks…</option>${rest.map(a => `<option value="${a.key}">${coachEsc(a.name)}${a.type === 'player' ? ` (${coachEsc(Vault.playerSearchInfo(a))})` : ''} · ${n(a.value)}</option>`).join('')}</select>`;
}

/* ---------- Step 3: the match ---------- */
function coachPickHtml(me) {
  const f = coachFlow(), others = teams.filter(t => t !== me), n = v => Math.round(v).toLocaleString();
  if (f.what === 'aim') return coachAimHtml(me);
  // A team's line: timeline, needs and depth, whether it needs the position in play, and a note for the goal.
  const teamRow = (t, onclick, pos, note = '') => {
    const { needs, surpluses } = Vault.positionalProfile(t, teams), P = l => l.map(x => x.toUpperCase()).join(', ');
    const need = pos && needs.includes(pos.toLowerCase());
    return coachChoice(onclick, `${coachEsc(t.teamName)}${need ? ` <span class="text-[12px] text-emerald-300">needs ${pos}</span>` : ''}${note ? ` <span class="text-[12px] text-amber-200/80">${note}</span>` : ''}`,
      `${Vault.MODE_LABEL[Vault.teamMode(t)] || ''}${needs.length ? ` · thin at ${P(needs)}` : ''}${surpluses.length ? ` · deep at ${P(surpluses)}` : ''}`);
  };
  const playerRows = (rows, pickFn) => `<div class="grid gap-2">${rows.map(({ a, t }) => coachChoice(`${pickFn}('${a.key}')`, coachEsc(a.name),
    `${coachEsc(t.teamName)}${a.age ? ` · ${Math.floor(a.age)} years old` : ''}${a.ppg ? ` · ${a.ppg.toFixed(1)} pts/game` : ''}`, `<span class="shrink-0 text-[12px] mono text-zinc-400">${n(a.value)}</span>`)).join('') || '<div class="py-3 text-[12px] text-zinc-500">No one fits.</div>'}</div>`;
  const fold = (cls, summary, body) => `<details class="mt-4 group/${cls}"><summary class="cursor-pointer list-none [&::-webkit-details-marker]:hidden text-[12px] text-zinc-400 hover:text-zinc-200">${summary}</summary><div class="mt-2">${body}</div></details>`;

  if (f.what === 'player') {
    const a = me.assets.find(x => x.key === f.myKey);
    if (!a || !f.goal) return coachWhatHtml(me);
    const pos = a.type === 'player' ? a.pos : null;
    const ups = coachUpAssets(), upNames = ups.map(x => coachEsc(x.name)).join(' + ') || 'your players';
    const blurb = { upgrade: `Send ${upNames} plus more for one better player.`, downtier: `Send ${coachEsc(a.name)} for a lesser ${pos} plus more pieces.`, sell: `Send ${coachEsc(a.name)} for picks and young players.` }[f.goal];
    // Upgrading: the others going out too (same position shown first).
    const upPicker = f.goal === 'upgrade' ? coachUpPickerHtml(me, me.assets.filter(x => x.type === 'player' && x.pos === pos).sort((x, y) => y.value - x.value)) : '';
    // Teams that fit the goal first: upgrade, who has someone better than the best you're sending at
    // those positions; down-tier, who has a lesser one (and needs his position); sell, who needs it.
    const upPos = new Set(ups.map(x => x.pos)), best = Math.max(...ups.map(x => x.value)), upSum = sumValue(ups);
    const better = t => t.assets.filter(x => x.type === 'player' && upPos.has(x.pos) && x.value > best * 1.05 && x.value <= Math.max(best * 2.2, upSum * 1.3)).length;
    const lesser = t => t.assets.filter(x => x.type === 'player' && x.pos === pos && x.value > a.value * 0.4 && x.value <= a.value * 0.92).length;
    const fit = t => (f.goal === 'upgrade' ? better(t) : f.goal === 'downtier' ? lesser(t) + (coachPosNeed(t, pos) ? 1 : 0) : coachPosNeed(t, pos) ? 1 : 0);
    const note = t => { const k = f.goal === 'upgrade' ? better(t) : f.goal === 'downtier' ? lesser(t) : 0; return !k ? '' : `${k} ${f.goal === 'upgrade' ? 'better' : 'lesser'} ${f.goal === 'upgrade' ? [...upPos].join('/') : pos}${k > 1 ? 's' : ''}`; };
    const order = [...others].sort((x, y) => fit(y) - fit(x));
    // The best fits for what you selected, then any team yourself, folded.
    const spec = coachRecSpec(me);
    const recs = f.goal === 'upgrade' && !ups.length ? '<div class="text-[12px] text-zinc-500 py-2">Add at least one player to see the best fits.</div>' : spec ? coachRecsHtml(me, spec) : '';
    return coachAsk('Pick your best fit', blurb) + upPicker + recs + fold('teams', 'Or pick a team yourself', `<div class="grid gap-2">${order.map(t => teamRow(t, `coachPickMoveTeam('${t.rosterId}')`, pos, note(t))).join('')}</div>`);
  }
  // A position. Add depth: cheap backups who still score, nothing of yours going out yet.
  const P = f.pos, goal = f.posGoal;
  const starters = (me.lineup || []).filter(s => s.id && s.pos === P);
  const weakest = starters.length ? starters.reduce((x, y) => (y.ppg < x.ppg ? y : x)) : null;
  const weakAsset = weakest && me.assets.find(x => x.key === 'p_' + weakest.id);
  const pool = others.flatMap(t => t.assets.filter(a => a.type === 'player' && a.pos === P && a.value >= 300).map(a => ({ a, t })));
  const sortFn = f.sort === 'value' ? (x, y) => y.a.value - x.a.value : f.sort === 'young' ? (x, y) => (x.a.age || 99) - (y.a.age || 99) || y.a.value - x.a.value : (x, y) => (y.a.ppg || 0) - (x.a.ppg || 0);
  const sorts = [['points', 'Points a game'], ['value', 'Value'], ['young', 'Youngest']];
  const sortRow = `<div class="flex flex-wrap items-center gap-1.5 mb-3"><span class="text-[12px] text-zinc-500 mr-1">Sort by</span>${sorts.map(([k, l]) => coachChip((f.sort || 'points') === k, l, `coachFlowSet('sort', '${k}')`)).join('')}</div>`;
  if (goal === 'depth') {
    const cap = Math.min(3000, weakAsset ? weakAsset.value * 0.6 : 3000);
    const rows = pool.filter(({ a }) => a.value <= cap && (a.ppg || 0) > 0).sort(sortFn).slice(0, 40);
    return coachAsk(`Pick your backup ${P}`, `${P}s on other teams worth ${Math.round(cap).toLocaleString()} or less who still score.`) + sortRow + playerRows(rows, 'coachPickDepth');
  }
  const mineAtP = me.assets.filter(x => x.type === 'player' && x.pos === P).sort((x, y) => y.value - x.value);
  const ups = coachUpAssets(), names = ups.map(x => coachEsc(x.name)).join(' + ');
  const blurb = { upgrade: `Send ${names} plus more for one better ${P}.`, downtier: `Send ${names} for a lesser ${P} plus more pieces.`, sell: `Send ${names} for picks and young players.` }[goal];
  const spec = coachRecSpec(me);
  if (!spec) return coachAsk('Pick your best fit') + coachUpPickerHtml(me, mineAtP) + `<div class="text-[12px] text-zinc-500 py-1">Add at least one of yours to see the best fits.</div>`;
  // Upgrades: everyone who out-scores them, folded under the best fits.
  const floor = Math.max(...ups.map(x => x.ppg || 0)), rows = pool.filter(({ a }) => (a.ppg || 0) >= floor + 1).sort(sortFn).slice(0, 40);
  const everyone = goal !== 'upgrade' ? '' : fold('all', `Everyone who out-scores ${ups.length > 1 ? 'them' : coachEsc(ups[0].name)} (${rows.length})`, sortRow + playerRows(rows, 'coachPickUpgrade'));
  return coachAsk('Pick your best fit', blurb) + coachUpPickerHtml(me, mineAtP) + coachRecsHtml(me, spec) + everyone;
}

/* ---------- Step 3: build it ----------
   Hints, one piece at a time: while you're getting more than you give, pieces of yours
   that fill a need of theirs first, then the closest to what's missing; while you're
   giving more, pieces of theirs that fill a need of yours, then the closest. */
// gap: on trade value (Vault.tradeSideValues, the math the read uses) once both sides have
// something; at a no, at least the value their manager wants (r: coachWorkRead).
function coachHintsHtml(me, w, r = null) {
  const n = v => Math.round(v).toLocaleString();
  let gap = sumValue(w.get) - sumValue(w.give);
  if (w.give.length && w.get.length) {
    const tv = Vault.marketSideValues(w.give, w.get), avg = (tv.valueA + tv.valueB) / 2;
    if (tv.priced !== false) gap = tv.valueB - tv.valueA;
    if (r && !r.yes && tv.priced !== false && Number.isFinite(r.room) && Number.isFinite(r.you)) gap = Math.max(gap, Math.max(-r.room, r.you - VAULT_CONFIG.FAIR_PCT + 0.5) / 100 * avg);
  }
  const inGive = new Set(negKeys(w.give)), inGet = new Set(negKeys(w.get));
  // Up to three that fill a need, closest to what's missing, then the closest of the rest.
  const rank = (list, need, target) => {
    const near = l => l.filter(a => a.value >= 300).sort((x, y) => Math.abs(x.value - target) - Math.abs(y.value - target));
    const needs = near(list.filter(need)).slice(0, 3);
    return [...needs, ...near(list.filter(a => !needs.includes(a)))].slice(0, 6);
  };
  const row = (title, list, side, needOf) => !list.length ? '' : `<div class="mt-3"><div class="text-[12px] text-zinc-400 mb-1.5">${title}</div><div class="flex flex-wrap gap-1.5">${list.map(a => `<button onclick="coachWorkEdit('${side}', '${a.key}', true)" class="text-[12px] px-2.5 py-1 rounded-lg border border-white/10 text-zinc-200 hover:text-white hover:border-white/25">+ ${coachEsc(a.name)} <span class="text-zinc-500">${a.type === 'pick' ? 'pick' : Vault.posMeta(a)} · ${n(a.value)}</span>${needOf(a) ? ` <span class="text-emerald-300">${needOf(a)}</span>` : ''}</button>`).join('')}</div></div>`;
  const theyNeed = a => (a.type === 'player' && coachPosNeed(w.partner, a.pos) ? `they need ${a.pos}` : '');
  const youNeed = a => (a.type === 'player' && coachPosNeed(me, a.pos) ? `you need ${a.pos}` : '');
  let html = '';
  if (w.get.length && gap > 0) html += row(`Pieces of yours they might want (about ${n(gap)} to make up on value)`, rank(me.assets.filter(a => !inGive.has(a.key)), theyNeed, gap), 'give', theyNeed);
  // Moving one of yours with a goal: what to ask for follows it, until something of theirs is in.
  const lead = w.goal && w.give[0], pos = lead && lead.pos;
  if (lead && !w.get.length) {
    const theirs = w.partner.assets.filter(a => !inGet.has(a.key));
    // Upgrade: better than the best you're sending, at any of their positions.
    const upPos = new Set(w.give.map(a => a.pos)), best = Math.max(...w.give.map(a => a.value));
    const list = w.goal === 'upgrade' ? theirs.filter(a => a.type === 'player' && upPos.has(a.pos) && a.value > best * 1.05).sort((x, y) => x.value - y.value).slice(0, 6)
      : w.goal === 'downtier' ? theirs.filter(a => a.type === 'player' && a.pos === pos && a.value >= lead.value * 0.4 && a.value <= lead.value * 0.92).sort((x, y) => y.value - x.value).slice(0, 6)
      : rank(theirs.filter(a => a.type === 'pick' || (a.age > 0 && a.age <= 24)), () => false, lead.value);
    const title = { upgrade: `Better ${[...upPos].join('/')}s of theirs to ask for (then add what it takes)`, downtier: `Lesser ${pos}s of theirs to ask for (then ask for more pieces)`, sell: 'Their picks and young players to ask for' }[w.goal];
    html += row(title, list, 'get', youNeed) || `<div class="mt-3 text-[12px] text-zinc-500">${coachEsc(w.partner.teamName)} has no ${w.goal === 'sell' ? 'picks or young players' : w.goal === 'upgrade' ? 'better ' + [...upPos].join('/') : 'lesser ' + pos} that fits. Try another team.</div>`;
  } else if (w.give.length && gap < 0) html += row(`Pieces of theirs you could ask for (about ${n(-gap)} to make up on value)`, rank(w.partner.assets.filter(a => !inGet.has(a.key)), youNeed, -gap), 'get', youNeed);
  if (!w.give.length && !w.get.length) {
    const atNeeds = w.partner.assets.filter(a => a.type === 'player' && coachPosNeed(me, a.pos));
    html += atNeeds.length ? row('Their players at your thin spots', rank(atNeeds, () => true, 5000), 'get', youNeed)
      : row('Their most valuable players', [...w.partner.assets].filter(a => a.type === 'player').sort((x, y) => y.value - x.value).slice(0, 6), 'get', youNeed);
  }
  return html;
}
// Build it with one side still empty: what's next, then offers or hints, then the two sides.
function coachBuildStartHtml(me, w) {
  const names = list => list.map(a => coachEsc(a.name)).join(' + ');
  const ask = !w.give.length && !w.get.length ? `What do you want from ${coachEsc(w.partner.teamName)}?`
    : !w.give.length ? `What would you send for ${names(w.get)}?`
    : `What do you want back for ${names(w.give)}?`;
  return `${coachAsk(ask, w.give.length || w.get.length ? `Dealing with ${coachEsc(w.partner.teamName)}.` : '')}
    ${coachPackagesHtml(w)}
    ${coachHintsHtml(me, w)}
    <div class="mt-5">${coachSlipHtml(me, w)}</div>`;
}
function coachPackagesHtml(w) {
  if (w.give.length || !w.get.length) return '';
  const names = list => list.map(a => coachEsc(a.name)).join(' + ');
  const box = html => `<div><div class="text-[12px] text-zinc-400 mb-2">What it could take</div>${html}</div>`;
  if (!w.packages) return box('<div class="text-[12px] text-zinc-500 py-1">Finding offers they\'d take…</div>');
  if (!w.packages.length) return box(`<div class="text-[12px] text-zinc-500 py-1">No offer of yours gets a likely yes from ${coachEsc(w.partner.teamName)} without being bad for you. Try adding your own above.</div>`);
  const rows = w.packages.map((p, k) => {
    const tier = Vault.verdictTier(p.r.score), extra = p.get.filter(a => !w.get.includes(a));
    return coachChoice(`coachWorkUsePackage(${k})`, `Send ${names(p.give)}${extra.length ? ` <span class="text-zinc-400">and get ${names(extra)} too</span>` : ''}`,
      `<span class="text-emerald-300">Likely yes</span> · <span class="${Vault.VERDICT_TIER_TEXT[tier.key]}">${tier.label}</span> for you<br>${coachForThem(w.partner, p.give, p.r)}`);
  }).join('');
  return box(`<div class="grid gap-2">${rows}</div>`);
}

const COACH_STEP_ORDER = { what: 0, aims: 1, goal: 1, send: 2, pick: 3, build: 4, neg: 5 };
function renderCoach() {
  const head = document.getElementById('coachHead'), box = document.getElementById('coachBody');
  if (!head || !coachOpen()) return;
  const me = coachMe(), neg = Coach.option === 'negotiate', f = coachFlow(), step = neg ? 'neg' : f.step;
  // The body first: it works out the read the rail shows.
  const html = neg ? `<div class="text-[13px] text-zinc-400 mb-3">Offer the trade loaded in the builder. Their manager answers in their own words, and you can steer what you ask for next.</div>${coachNegotiateHtml()}`
    : step === 'build' && Coach.work ? coachWorkHtml(me) : step === 'pick' ? coachPickHtml(me) : step === 'send' ? coachSendHtml(me) : step === 'goal' ? coachGoalHtml(me) : step === 'aims' ? coachAimsHtml(me) : coachWhatHtml(me);
  head.innerHTML = `
    <div class="flex items-center justify-between gap-3">
      <div class="min-w-0 flex items-baseline gap-2.5"><h2 id="coachTitle" class="display text-[22px] leading-none gold-text">Trade Coach</h2><span class="text-[12px] text-zinc-500 truncate">${coachEsc(me.teamName)}</span></div>
      <button onclick="setView('builder')" aria-label="Close Trade Coach" class="shrink-0 size-8 -mr-1.5 rounded-lg text-[20px] leading-none text-zinc-400 hover:text-white hover:bg-white/[0.06] transition-colors">×</button>
    </div>
    ${neg && !Coach.work ? '' : coachRailHtml(me, neg)}`;
  coachSync();
  const from = Coach.shownStep, moved = from !== step;
  Coach.shownStep = step;
  box.innerHTML = `<div class="${!moved || from == null ? '' : COACH_STEP_ORDER[step] < COACH_STEP_ORDER[from] ? 'coach-prev' : 'coach-next'}">${html}</div>`;
  if(!neg&&step==='build'&&Coach.work?.give?.length&&Coach.work?.get?.length&&window.VaultComparableEvidence){
    const evidence=document.createElement('div');evidence.className='mt-4 pt-3 border-t border-white/10';box.append(evidence);
    VaultComparableEvidence.mount(evidence,Coach.work.give,Coach.work.get,league);
  }
  document.getElementById('coachFoot').innerHTML = coachFootHtml(neg);
  if (moved) {
    document.getElementById('coachScroll').scrollTop = 0;
    document.getElementById('coachPanel').focus({ preventScroll: true });
  }
}
// A search list opening low in the panel: scroll until all of it shows.
['focusin', 'input'].forEach(type => document.getElementById('coachScroll').addEventListener(type, e => {
  if (e.target.matches('.vs-input')) requestAnimationFrame(() => e.target.closest('.vs-wrap').querySelector('.vs-list:not(.hidden)')?.scrollIntoView({ block: 'nearest' }));
}));
/* Back on a phone (user, 2026-11-04). Full screen, the pop-up looks like a page, so Back undoes
   your last decision here, as ← Back does, and closes it from the first step; it left the
   calculator before. One extra history entry stands for the pop-up: put back after each step,
   and given back whenever the pop-up closes any other way. coachEntry, not history.state, says
   whether it's there, because the address sync replaces the state. */
let coachEntry = false, coachLeaving = false, coachScrollDue = false;
const coachScrollToTrade = () => document.getElementById('tradeBar').scrollIntoView({ behavior: 'smooth', block: 'start' });
// Close on the trade in the builder. The scroll waits for the history step, which would cancel it.
function coachToTrade() {
  coachScrollDue = true;
  setView('builder');
  if (!coachLeaving) { coachScrollDue = false; coachScrollToTrade(); }
}
const coachEntryAdd = () => { if (!coachEntry && !coachLeaving) { window.history.pushState({ vaultCoach: true }, ''); coachEntry = true; } };
function coachEntryDrop() {
  if (!coachEntry) return;
  coachEntry = false; coachLeaving = true;
  window.history.scrollRestoration = 'manual'; // keep the page where it is
  window.history.back();
}
addEventListener('popstate', () => {
  if (coachLeaving) {
    coachLeaving = false;
    syncTradeUrl(); // the trade loaded while the entry was on top
    if (view === 'coach') coachEntryAdd(); // opened again before it landed
    // A tick later: the browser finishes restoring the scroll position after this event.
    const scroll = view !== 'coach' && coachScrollDue;
    coachScrollDue = false;
    setTimeout(() => { history.scrollRestoration = 'auto'; if (scroll) coachScrollToTrade(); }, 0);
    return;
  }
  if (!coachEntry || view !== 'coach') return;
  coachEntry = false;
  const neg = Coach.option === 'negotiate' && Coach.work;
  if (!neg && !coachFlow().trail?.length) return setView('builder');
  coachEntryAdd();
  if (neg) coachNegBack(); else coachBack();
});

// Esc closes (an open search list closes first), and Tab stays inside the pop-up.
document.addEventListener('keydown', e => {
  if (view !== 'coach') return;
  const panel = document.getElementById('coachPanel');
  if (e.key === 'Escape') { if (!panel.querySelector('.vs-list:not(.hidden)')) setView('builder'); return; }
  if (e.key !== 'Tab') return;
  const stops = [...panel.querySelectorAll('button, input, select:not(.vs-native), summary, a[href]')].filter(el => el.offsetParent !== null);
  if (!stops.length) return;
  const first = stops[0], last = stops[stops.length - 1], at = document.activeElement;
  if (!panel.contains(at) || at === panel || (e.shiftKey && at === first)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
  else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus(); }
});

/* Practical partner benefit, not an acceptance prediction.
   Tolerances are explicit review rules, not fitted probabilities. */
function coachRealityCheck({ analysis, improvement, incoming, outgoing, drops = 0 }) {
  const unknown = { level: 'unknown', reasons: [], concerns: ['Not enough roster information to explain their benefit.'], suggest: false };
  if (!analysis || !improvement || improvement.model==='unavailable' || !incoming?.length || !outgoing?.length) return unknown;
  const res = analysis.resB;
  if (!res || !Number.isFinite(res.dOpt) || !Number.isFinite(res.dDepth) || !Number.isFinite(res.dPicks) || !Number.isFinite(improvement.ptsPerWeek)) return unknown;
  const reasons = [], concerns = [];
  // Match the existing calculator's 0.3 point explanation floor. Tiny simulation
  // changes must not manufacture a reason to trade.
  const material = 0.3;
  const mode = improvement.mode, futureFocus=improvement.focus==='future'||improvement.profile?.out===true||mode==='rebuild';
  const revised=improvement.strategicRevision==='roster-window-v2';
  if(revised&&(improvement.objective==='unknown'||improvement.objective==='mixed'||improvement.rosterCredit===null||improvement.timelineCredit===null))return {...unknown,concerns:['Roster or timeline evidence is incomplete or conflicting. Review this trade manually.']};
  const lineup = res.dOpt, depth = res.dDepth;
  if (!futureFocus&&lineup >= material) reasons.push(`Their projected starting lineup gains ${lineup.toFixed(1)} points a week.`);
  if (!futureFocus&&depth >= material) reasons.push('Their usable injury and bye-week depth improves.');
  if(futureFocus&&improvement.timelineCredit>material)reasons.push('Their future competitive-window fit improves.');
  if(!revised&&improvement.assetCredit>material)reasons.push('The assets fit their competitive window.');
  if(revised&&!futureFocus&&improvement.timelineCredit>2)reasons.push('The trade improves their competitive-window fit.');
  if(revised&&improvement.draftRosterCredit>2)reasons.push('Their draft resources improve.');
  if (mode !== 'contend' && res.dPicks > 0) reasons.push('They add draft capital for later.');
  if (mode !== 'contend' && Number.isFinite(res.dAge) && res.dAge <= -0.4) reasons.push('Their roster gets younger.');
  // For contenders, future assets can be a reason when current strength is kept.
  if (mode === 'contend' && improvement.ptsPerWeek >= -material && res.dPicks > 0) reasons.push('They add picks while keeping their projected weekly strength.');
  if (drops > 0) concerns.push(`They need ${drops} roster cut${drops === 1 ? '' : 's'}; the value of those cuts still needs review.`);
  if (lineup < -material) concerns.push(`Their projected starting lineup loses ${Math.abs(lineup).toFixed(1)} points a week.`);
  if (depth < -material) concerns.push('Their usable injury and bye-week depth gets worse.');
  const playersIn = incoming.filter(a => a.type === 'player').length;
  const playersOut = outgoing.filter(a => a.type === 'player').length;
  if (playersIn > playersOut && lineup < material && depth < material) concerns.push('The extra players do not improve their projected lineup or usable depth.');
  // Reuse the existing Coach's 2-point filler threshold as a conservative
  // REVIEW threshold. Never present it as a measured manager decision boundary.
  const harmsWinNow = !futureFocus&&mode !== 'rebuild' && Math.min(lineup,improvement.ptsPerWeek) <= -2;
  const losesReplacementDepth = !futureFocus&&mode==='contend'&&depth<=-2&&lineup<material;
  if(losesReplacementDepth) concerns.push('They lose meaningful replacement depth without improving their starters.');
  if (harmsWinNow) concerns.push('This asks a team without a rebuilding plan to give up meaningful weekly production.');
  const level = harmsWinNow||losesReplacementDepth ? 'conflict' : reasons.length ? 'explained' : 'unclear';
  return { level, reasons, concerns, suggest: level === 'explained' && drops === 0 };
}
function coachOfferNumbers(result,improvement,incoming,outgoing) {
  const finite=value=>Number.isFinite(value)?value:null;
  const positions=list=>[...new Set(list.filter(a=>a.type==='player'&&['QB','RB','WR','TE'].includes(a.pos)).map(a=>a.pos))];
  const picks=list=>list.filter(a=>a.type==='pick').length;
  return {starter:finite(result?.dOpt),depth:finite(result?.dDepth),draft:finite(result?.dPicks),
    pickCount:picks(incoming)-picks(outgoing),adds:positions(incoming),sends:positions(outgoing),
    window:improvement?.profile?.out?'eliminated':improvement?.mode==='contend'?'competing now':improvement?.mode==='rebuild'?'building for later':'flexible'};
}
// Discovery uses existing Coach offer generation and grades; this is a bounded,
 // partner-diverse target heuristic, not a new valuation or acceptance model.
function coachDiscoveryTargets(me, others, needs, mode, allowed=()=>true, cap=3) {
  const wanted=new Set((needs||[]).map(p=>String(p).toUpperCase()));
  const strategy=typeof Vault!=='undefined'&&Vault.strategicProfile&&Vault.strategicAssetPriority?Vault.strategicProfile({...me,mode}):null;
  const floor={};
  for(const p of me.lineup||[])if(p.id && Number.isFinite(p.ppg))floor[p.pos]=Math.min(floor[p.pos]??Infinity,p.ppg);
  const out=[];
  for(const t of others){
    if(String(t.rosterId)===String(me.rosterId))continue;
    const assets=t.assets.filter(a=>Number.isFinite(a.value)&&a.value>=300&&allowed(a,t));
    const rank=a=>{
      if(strategy){
        const availability=a.type==='player'?Vault.availShare(Vault._availById?.get(String(a.id))||a):null;
        const fit=Vault.strategicAssetPriority(strategy,{...a,availability},me.strategySeason).fit;
        const need=a.type==='player'&&wanted.has(a.pos)?2:0;
        const production=!strategy.out&&a.type==='player'&&Number.isFinite(a.ppg)&&a.ppg>(floor[a.pos]??Infinity)?2*strategy.current*(availability??0):0;
        return fit*3+need+production;
      }
      if(a.type==='pick')return mode==='rebuild'?2:-1;
      if(a.type!=='player')return -1;
      if(mode==='rebuild')return a.age>0&&a.age<=24?3+(wanted.has(a.pos)?1:0):0;
      return (wanted.has(a.pos)?3:0)+(Number.isFinite(a.ppg)&&a.ppg>(floor[a.pos]??Infinity)?2:0);
    };
    const candidates=assets.filter(a=>rank(a)>0).sort((a,b)=>rank(b)-rank(a)||b.value-a.value||String(a.key).localeCompare(String(b.key)));
    const chosen=[],positions=new Set();
    for(const a of candidates){const pos=a.type==='pick'?'PICK':a.pos;if(positions.has(pos))continue;positions.add(pos);chosen.push(a);if(chosen.length===cap)break;}
    if(chosen.length<cap)for(const a of candidates){if(!chosen.includes(a))chosen.push(a);if(chosen.length===cap)break;}
    for(const a of chosen)out.push({a,t});
  }
  return out;
}
function coachDiscoveryPairs(targets){
  const by=new Map();for(const x of targets){const key=String(x.t.rosterId);if(!by.has(key))by.set(key,[]);by.get(key).push(x);}
  const out=[];for(const list of by.values()){const a=list[0],b=list.slice(1).find(x=>x.a.key!==a.a.key&&(x.a.type!==a.a.type||x.a.pos!==a.a.pos)&&x.a.value>=a.a.value*.2);if(b)out.push({t:a.t,get:[a.a,b.a]});}return out;
}
function coachDiscoveryAssessment({analysis,a,b,give,get,marketFair,accepts,cutsA,cutsB}){
  const no={ok:false,a:[],b:[]};
  if(!analysis||!a||!b||!give?.length||!get?.length||!marketFair||!accepts||
    cutsA!==0||cutsB!==0||(a.score<0&&b.score<0)||![a,b].every(x=>Number.isFinite(x.score)&&x.score>=-6&&x.level!=='bad')||
    ![...give,...get].every(x=>Number.isFinite(x.value)&&x.value>0))return no;
  const sideA=coachRealityCheck({analysis:{resB:analysis.resA},improvement:a,incoming:get,outgoing:give,drops:cutsA});
  const sideB=coachRealityCheck({analysis,improvement:b,incoming:give,outgoing:get,drops:cutsB});
  return {ok:sideA.suggest&&sideB.suggest,a:sideA.reasons,b:sideB.reasons,concernsA:sideA.concerns,concernsB:sideB.concerns,
    numbersA:coachOfferNumbers(analysis.resA,a,get,give),numbersB:coachOfferNumbers(analysis.resB,b,give,get)};
}
function coachDiscoveryBaseline(rows,limit){
  const key=x=>String(x.t.rosterId)+':'+x.give.map(a=>a.key).sort().join(',')+'>'+x.get.map(a=>a.key).sort().join(',');
  const order=[...rows].sort((a,b)=>b.mutual-a.mutual||b.r.score-a.r.score||key(a).localeCompare(key(b)));
  const selected=[],partners=new Set(),seen=new Set();
  for(const firstPass of [true,false])for(const x of order){
    if(selected.length>=limit)return selected;
    if(seen.has(key(x))||(firstPass&&partners.has(x.t.rosterId)))continue;
    selected.push(x);seen.add(key(x));partners.add(x.t.rosterId);
  }
  return selected;
}
function coachDiscoveryPriceRead(market,ktc){
  const pct=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&a+b>0?200*(b-a)/(a+b):null;
  const active=market&&market.priced!==false?pct(market.valueA,market.valueB):null,raw=pct(ktc.rawA,ktc.rawB),adjusted=pct(ktc.valueA,ktc.valueB);
  const differs=(a,b)=>a!==null&&b!==null&&Math.abs(a-b)>=14;
  return {active,raw,adjusted,disagreement:differs(active,raw)||differs(active,adjusted)};
}
function coachDiscoverySnapshot(me, others, slots, settings, V) {
  const hasManager=t=>!!(t.ownerId||t.coOwners?.length);
  const peers=others.filter(hasManager);
  const owners=new Map(), rosters=new Map();
  const present=(t,a)=>a.type==='player' ? t.plist.some(p=>String(p.id)===String(a.id)) :
    a.type==='pick' && t.draftsAvailable!==false && Number.isInteger(+a.season) &&
    +a.round>0 && Number.isInteger(+a.round) && +a.original>0 &&
    t.picks.some(p=>+p.season===+a.season && +p.round===+a.round && +p.original===+a.original);
  const eligible=new Set(slots.flatMap(s=>V.slotAllows(s)));
  const key=a=>a.type==='player'?'p_'+a.id:'k_'+[a.season,a.round,a.original].map(Number).join('-');
  for(const t of [me,...others]){
    for(const a of t.assets){
      const id=key(a);
      owners.set(id,owners.has(id)?null:t.rosterId);
    }
    const depth=V.missedGameCost(t,slots);
    rosters.set(t.rosterId,{line:V.seasonLineupDetail(t.plist,slots).total, depth, added:new Map(), removed:new Map(), cover:new Map()});
  }
  const valid=(t,a)=>!!a && a.key===key(a) && owners.get(a.key)===t.rosterId && present(t,a) &&
    Number.isFinite(a.value) && a.value>0 && Number.isFinite(V.gradeValue(a)) && V.gradeValue(a)>0 &&
    (a.type==='pick' ? +a.season>=+t.strategySeason :
      a.projected!==false && Number.isFinite(a.ppg) && eligible.has(a.pos) &&
      !t.taxiIds?.has(a.id) && !t.reserveIds?.has(a.id) &&
      (!V._lineupWeeks.length || V.availShare(a)>0));
  function marginal(t,a,adding){
    if(a.type==='pick')return 0;
    const state=rosters.get(t.rosterId), cache=adding?state.added:state.removed;
    if(!cache.has(a.key)){
      const pool=adding?[...t.plist,a]:t.plist.filter(p=>String(p.id)!==String(a.id));
      const total=V.seasonLineupDetail(pool,slots).total;
      cache.set(a.key,adding?total-state.line:state.line-total);
    }
    return cache.get(a.key);
  }
  const picksLeft=(t,give,get)=>{
    const outgoing=give.filter(a=>a.type==='pick' && +a.round===1);
    return V.teamMode(t)!=='rebuild' || outgoing.every(a=>
      t.picks.filter(p=>+p.round===1 && +p.season===+a.season).length >
      outgoing.filter(p=>+p.season===+a.season).length ||
      get.some(p=>p.type==='pick' && +p.round===1 && +p.season===+a.season));
  };
  return {peers,orphaned:others.length-peers.length,valid,picksLeft,
    canSend:a=>valid(me,a) && !settings.protected.has(a.key) && (settings.picks||a.type!=='pick'),
    coverCost:(t,a)=>{
      if(a.type==='pick')return 0;
      const state=rosters.get(t.rosterId);
      if(!state.cover.has(a.key)){
        const without={...t,plist:t.plist.filter(p=>String(p.id)!==String(a.id))};
        state.cover.set(a.key,V.missedGameCost(without,slots).perSeason-state.depth.perSeason);
      }
      return state.cover.get(a.key);
    },
    paymentOrder:(t,a,b)=>{
      const mode=V.teamMode(me);
      const lossA=marginal(me,a,false),lossB=marginal(me,b,false);
      return (mode==='rebuild'?0:lossA-lossB) ||
        marginal(t,b,true)-marginal(t,a,true);
    },
    gain:(a,t=me)=>marginal(t,a,true),
    needCount:get=>get.filter(a=>settings.needs?.has(a.pos)).length,
    targets(t,mode){
      if(!hasManager(me)||me.projectionSeasonMatches===false||t.projectionSeasonMatches===false)return [];
      const available=t.assets.filter(a=>valid(t,a) && !settings.avoid(a) &&
        (!settings.position || a.pos===settings.position) &&
        (a.type==='player'||mode!=='contend'));
      const profile=V.strategicProfile(me);
      const compare=(a,b)=>{
        const points=marginal(me,b,true)-marginal(me,a,true);
        const fit=x=>V.strategicAssetPriority(profile,{...x,availability:x.type==='player'?V.availShare(x):null},me.strategySeason).fit;
        return (mode==='rebuild'?fit(b)-fit(a)||points:points||fit(b)-fit(a)) ||
          marginal(t,a,false)-marginal(t,b,false);
      };
      const sorted=available.sort(compare);
      const chosen=[], groups=new Set();
      for(const a of sorted){
        const group=a.type==='pick'?'PICK':a.pos;
        if(groups.has(group))continue;
        chosen.push(a);
        groups.add(group);
        if(chosen.length===3)break;
      }
      if(mode==='rebuild'&&!settings.position&&!chosen.some(a=>a.type==='pick')){
        const pick=sorted.find(a=>a.type==='pick');
        if(pick){if(chosen.length===3)chosen.pop();chosen.push(pick);}
      }
      if(chosen.length<3)chosen.push(...sorted.filter(a=>!chosen.includes(a)).slice(0,3-chosen.length));
      return chosen.map(a=>({a,t}));
    }
  };
}
// The same package generator serves Discover and the manual Coach flows.
// Discover screens all packages cheaply and grades only a few distinct forms.
function coachDiscoveryScreen(me,partner,get,packs,{snapshot,stats,checked},limit){
  const rows=[];
  for(const give of packs){
    stats.candidates++;
    const signature=coachDiscoveryKey({t:partner,give,get});
    if(checked.has(signature)){stats.duplicates++;continue;}
    if(new Set([...give,...get].map(a=>a.key)).size!==give.length+get.length ||
      !coachGroupsOK(give,get)||!coachPiecesOK(give,get)||
      !snapshot.picksLeft(me,give,get)||!snapshot.picksLeft(partner,get,give))continue;
    if(rosterCap && (projectedRosterCount(me,give,get)>rosterCap ||
      projectedRosterCount(partner,get,give)>rosterCap))continue;
    const market=Vault.marketSideValues(give,get),ktc=Vault.ktcSideValues(give,get);
    const price=coachDiscoveryPriceRead(market,ktc);
    if(price.active===null||price.adjusted===null||Math.abs(price.active)>=VAULT_CONFIG.FAIR_PCT||
      Math.abs(price.adjusted)>=VAULT_CONFIG.LOPSIDED_PCT)continue;
    stats.screened++;
    rows.push({give,get,market,ktc,gap:Math.abs(price.active),
      need:snapshot.needCount(get),
      partnerNeed:give.reduce((n,a)=>n+snapshot.gain(a,partner),0),
      form:give.length+':'+give.filter(a=>a.type==='pick').length});
  }
  const selected=[], forms=new Set();
  rows.sort((a,b)=>b.partnerNeed-a.partnerNeed||a.gap-b.gap);
  // Reserve one exact evaluation for the price-only comparator.
  const closest=rows.reduce((a,b)=>!a||b.gap<a.gap?b:a,null);
  if(closest)selected.push(closest);
  const safest=[...rows].sort((a,b)=>a.give.reduce((n,p)=>n+Math.max(0,snapshot.coverCost(me,p)),0)-
    b.give.reduce((n,p)=>n+Math.max(0,snapshot.coverCost(me,p)),0)||a.gap-b.gap)[0];
  if(safest&&safest!==closest&&selected.length<limit)selected.push(safest);
  for(const row of rows){
    if(selected.length>=limit)break;
    if(!selected.includes(row)&&!forms.has(row.form)){selected.push(row);forms.add(row.form);}
  }
  for(const row of rows){
    if(selected.length>=limit)break;
    if(!selected.includes(row))selected.push(row);
  }
  for(const row of selected)checked.add(coachDiscoveryKey({t:partner,...row}));
  return selected;
}
function coachDiscoveryKey(x){
  const keys=list=>list.map(a=>a.key).sort().join(',');
  return String(x.t.rosterId)+':'+keys(x.give)+'>'+keys(x.get);
}
function coachDiscoveryFrontier(rows){
  const dims=x=>[-Math.abs(x.prices.active),
    ...['A','B'].flatMap(side=>{
      const n=x.evidence['numbers'+side],g=x.measures[side.toLowerCase()];
      return [n.starter,n.depth,n.pickCount,n.draft,g.rosterCredit,g.timelineCredit,
        Number(!g.rosterPartial&&!g.windowPartial&&!g.assetPartial)];
    })];
  const values=new Map(rows.map(x=>[x,dims(x)]));
  return rows.filter(x=>!rows.some(y=>{
    if(y===x || y.t!==x.t)return false;
    const a=values.get(x),b=values.get(y);
    return a.every((v,i)=>Number.isFinite(v)&&Number.isFinite(b[i])&&b[i]>=v-1e-7) &&
      a.some((v,i)=>b[i]>v+1e-7);
  }));
}
function coachDiscoveryRank(rows,limit){
  const comparable=coachDiscoveryFrontier([...new Map(rows.map(x=>[coachDiscoveryKey(x),x])).values()]);
  const sorted=comparable.sort((a,b)=>{
    const primary=x=>x.objective==='rebuild'?x.measures.a.rosterCredit:x.evidence.numbersA.starter;
    const complete=x=>['a','b'].every(k=>!x.measures[k].rosterPartial&&!x.measures[k].windowPartial&&!x.measures[k].assetPartial);
    return Number(complete(b))-Number(complete(a)) || b.mutual-a.mutual ||
      primary(b)-primary(a)||b.evidence.numbersA.depth-a.evidence.numbersA.depth||
      Math.abs(a.prices.active)-Math.abs(b.prices.active)||coachDiscoveryKey(a).localeCompare(coachDiscoveryKey(b));
  });
  const selected=[],partners=new Set(),forms=new Set();
  const form=x=>x.give.length+':'+x.get.length+':'+x.give.filter(a=>a.type==='pick').length;
  const top=sorted[0];
  const alternative=top&&sorted.find(x=>x.t===top.t&&x.lead===top.lead&&form(x)!==form(top));
  for(const diversify of [true,false])for(const x of sorted){
    if(diversify&&alternative&&limit>=4&&selected.length===limit-1&&!selected.includes(alternative)){
      selected.push(alternative);return selected;
    }
    if(selected.length===limit)return selected;
    const shape=String(x.t.rosterId)+':'+x.lead+':'+form(x);
    if(selected.includes(x)||forms.has(shape)||(diversify&&partners.has(x.t.rosterId)))continue;
    selected.push(x);partners.add(x.t.rosterId);forms.add(shape);
  }
  return selected;
}
function coachDiscoveryShortlist(rows,limit){
  if(rows[0]?.actual)return coachDiscoveryRank(rows,limit);
  const key=x=>String(x.t.rosterId)+':'+x.give.map(a=>a.key).sort().join(',')+'>'+x.get.map(a=>a.key).sort().join(',');
  const ordered=[...rows].sort((a,b)=>b.mutual-a.mutual||b.r.score-a.r.score||key(a).localeCompare(key(b)));
  const remaining=[...new Map(ordered.map(x=>[key(x),x])).values()];
  const picked=[],partners=new Set(),assetCount=new Map();
  const assets=x=>[...new Set([...x.give,...x.get].map(a=>String(a.key)))];
  const quality=x=>x.mutual-2*assets(x).reduce((n,k)=>n+(assetCount.get(k)||0),0)-(x.prices?.disagreement?1:0);
  for(const strong of [true,false]){
    const pool=remaining.filter(x=>(x.mutual>=0)===strong);
    while(pool.length&&picked.length<limit){
      pool.sort((a,b)=>Number(partners.has(String(a.t.rosterId)))-Number(partners.has(String(b.t.rosterId)))||quality(b)-quality(a)||b.mutual-a.mutual||b.r.score-a.r.score||key(a).localeCompare(key(b)));
      const x=pool.shift();picked.push(x);partners.add(String(x.t.rosterId));
      for(const k of assets(x))assetCount.set(k,(assetCount.get(k)||0)+1);
    }
  }
  return picked;
}
if (typeof module !== 'undefined') module.exports = { coachOfferNumbers, coachRealityCheck, coachDiscoveryTargets, coachDiscoveryAssessment, coachDiscoveryShortlist, coachDiscoveryPairs, coachDiscoveryBaseline, coachDiscoveryPriceRead, coachDiscoverySnapshot, coachDiscoveryFrontier, coachDiscoveryRank };
