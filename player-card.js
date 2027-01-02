/* The player card (user, 2026-11-05): click a player's name anywhere and it opens over the page.
   Vault.playerLink(name) marks a name; the click is caught here. It was Player Rankings' own, and
   needs that page's whole list for its ranks, so the list is built here, the first time a card
   opens (most of it the page already loaded), and Rankings reads the same list.
   It's its own layer rather than Vault.popup, so a name inside Trade Coach or another pop-up
   opens on top, and closing it leaves what's underneath as it was. */
(function () {
  const fmtInt = Vault.fmtInt, fmtFloat = Vault.fmtFloat;
  const fmtSigned = n => Number.isFinite(n) ? Vault.signed(n, x => x.toFixed(1)) : '—';
  const ppgTone = (r, n) => r <= Math.ceil(n * 0.2) ? 'bg-emerald-400/30 text-emerald-50' : r <= Math.ceil(n * 0.4) ? 'bg-emerald-400/15 text-emerald-100'
    : r > n - Math.ceil(n * 0.2) ? 'bg-rose-500/30 text-rose-50' : r > n - Math.ceil(n * 0.4) ? 'bg-rose-500/15 text-rose-100' : 'bg-amber-400/15 text-amber-100';
  const posColor = pos => `pos-badge-${['QB','RB','WR','TE'].includes(pos) ? pos : 'default'}`;
  let isSF = true, leagueObj = null, scoringSettings = null, rosterPositions = [], teamCount = 10;
  let allRows = [], trendWindowDays = 90, loading = null;

  // Official primary/secondary brand colors, keyed by Sleeper's canonical team
  // abbreviation (also what its logo CDN uses). Public team-identity facts, not
  // scraped or copyrighted assets.
  const TEAM_COLORS = {
    ARI: ['#97233F', '#000000'], ATL: ['#A71930', '#000000'], BAL: ['#241773', '#000000'], BUF: ['#00338D', '#C60C30'],
    CAR: ['#0085CA', '#101820'], CHI: ['#0B162A', '#C83803'], CIN: ['#FB4F14', '#000000'], CLE: ['#311D00', '#FF3C00'],
    DAL: ['#003594', '#041E42'], DEN: ['#FB4F14', '#002244'], DET: ['#0076B6', '#B0B7BC'], GB: ['#203731', '#FFB612'],
    HOU: ['#03202F', '#A71930'], IND: ['#002C5F', '#A2AAAD'], JAX: ['#101820', '#D7A22A'], KC: ['#E31837', '#FFB81C'],
    LAC: ['#0080C6', '#FFC20E'], LAR: ['#003594', '#FFA300'], LV: ['#000000', '#A5ACAF'], MIA: ['#008E97', '#FC4C02'],
    MIN: ['#4F2683', '#FFC62F'], NE: ['#002244', '#C60C30'], NO: ['#D3BC8D', '#101820'], NYG: ['#0B2265', '#A71930'],
    NYJ: ['#125740', '#000000'], PHI: ['#004C54', '#A5ACAF'], PIT: ['#FFB612', '#101820'], SF: ['#AA0000', '#B3995D'],
    SEA: ['#002244', '#69BE28'], TB: ['#D50A0A', '#34302B'], TEN: ['#4B92DB', '#002244'], WAS: ['#5A1414', '#FFB612'],
    OAK: ['#000000', '#A5ACAF']
  };
  // KTC scrapes its own team codes for a handful of franchises; normalize onto
  // Sleeper's canonical abbreviations, which both TEAM_COLORS and the logo CDN use.
  const TEAM_ALIAS = { GBP: 'GB', JAC: 'JAX', KCC: 'KC', LVR: 'LV', NEP: 'NE', NOS: 'NO', SFO: 'SF', TBB: 'TB' };
  function teamMeta(team) {
    if (!team || team === 'FA') return null;
    const code = TEAM_ALIAS[team] || team;
    const colors = TEAM_COLORS[code];
    if (!colors) return null;
    return { code, primary: colors[0], secondary: colors[1], logo: `https://sleepercdn.com/images/team_logos/nfl/${code.toLowerCase()}.png` };
  }

  // Builds { norm -> [{date, value, ppg}, ...] } across every daily snapshot.
  // data/player-value-history.json is universal (every player KTC ranks, not just
  // this league's roster) and stores raw sf/oneQB/tep/tepp price fields plus raw
  // projected stats — resolved here to THIS league's real format/TEP/scoring
  // settings, same as every other value/PPG number on this page.
  function buildTrendMap(history, isSFLeague, scoring) {
    const map = new Map();
    (history.snapshots || []).forEach(snap => {
      Object.entries(snap.players || {}).forEach(([norm, entry]) => {
        if (!map.has(norm)) map.set(norm, []);
        const value = Vault.resolveHistoricalValue(entry, isSFLeague, scoring?.bonus_rec_te);
        const ppg = entry.stats ? Vault.playerSeasonPpg(entry.stats, scoring) : null;
        map.get(norm).push({ date: snap.date, value, ppg, estimated: !!snap.estimated });
      });
    });
    return map;
  }

  // Player analytics derived from the shared engine: production per 1,000 of
  // value, weekly distribution, market volatility, trajectory and scarcity. All
  // fields are additive and null when evidence is unknown; nothing is zero-filled.
  function refreshDerived(r) {
    const Sx = window.VaultStrategyCore || window.VaultStrategy;
    if (!Sx || typeof Sx.playerEvidence !== 'function' || !r || r.isPick) return;
    try {
      const ev = Sx.playerEvidence({ ...r, pid: r.pid, name: r.player, pos: r.pos, age: r.age, value: r.value, ppg: r.ppg, healthyPpg: r.healthyPpg, vorp: r.vorp, seasonHistory: r.seasonHistory, trendSeries: r.trendSeries }, {
        currentSeason: leagueObj?.season, trendSeries: r.trendSeries, seasonHistory: r.seasonHistory,
        weeklyPoints: r._weeklyPlayed || null, teamGames: r._weeklyTeamGames ?? null,
        replacementLevel: r.replacementLevel ?? null, starterThreshold: r.replacementLevel ?? (Number.isFinite(r.ppg) && Number.isFinite(r.vorp) ? r.ppg - r.vorp : null)
      });
      const price = ev.productionRelativeToPrice || {}, wk = ev.production.weekly || {}, vol = ev.historicalMarket?.volatility || {}, traj = ev.productionTrajectory || {}, ru = ev.rosterUsefulness || {};
      r.ppgPer1000 = price.status === 'known' ? price.pointsPer1000Value : null;
      r.ppgPer1000Basis = price.status === 'known' ? price.basis : null;
      r.weeklyMedian = wk.status === 'known' ? wk.median : null;
      r.weeklyFloor = wk.status === 'known' ? wk.floorQ25 : null;
      r.weeklyCeiling = wk.status === 'known' ? wk.ceilingQ90 : null;
      r.weeklySd = wk.status === 'known' ? wk.sd : null;
      r.starterQualityRate = wk.status === 'known' && wk.starterQualityRate != null ? wk.starterQualityRate : null;
      r.starterQualityWeeks = wk.status === 'known' ? wk.starterQualityWeeks : null;
      r.weeklyGames = wk.status === 'known' ? wk.games : null;
      r.weeklyAvailabilityPct = wk.status === 'known' && wk.observedAvailabilityShare != null ? Math.round(wk.observedAvailabilityShare * 1000) / 10 : null;
      r.availabilityAdjustedPpg = wk.status === 'known' ? wk.availabilityAdjustedPpg : null;
      r.trendVolatility = vol.status === 'known' ? vol.returnSdPct : null;
      r.trendMaxDrawdown = vol.status === 'known' ? vol.maxDrawdownPct : null;
      r.trendTotalPct = ev.historicalMarket?.totalPct ?? null;
      r.trajectoryDelta = traj.status === 'known' ? traj.deltaPpg : null;
      r.trajectorySlope = traj.status === 'known' ? traj.slopePpgPerSeason : null;
      r.evidence = ev;
    } catch (e) { /* additive analytics only; never block the page */ }
  }
  // Recomputes each row's windowed trend series (and the sparkline/delta/modal
  // charts derived from it) from the full trendSeries every row already
  // carries — called once on load and again whenever the window toggle
  // changes, so nothing needs re-fetching.
  function applyTrendWindow() {
    const cutoff = trendWindowDays === Infinity ? null : Date.now() - trendWindowDays * 24 * 60 * 60 * 1000;
    allRows.forEach(r => {
      const windowed = cutoff == null ? r.trendSeries : r.trendSeries.filter(pt => new Date(pt.date).getTime() >= cutoff);
      // Filtered to dates that actually resolved a finite value — a day this
      // player has projected-stat data (ppg) but no KTC price yet, or vice versa,
      // can land a null in either field.
      const values = windowed.map(pt => pt.value).filter(Number.isFinite);
      r.windowedSeries = windowed;
      r.trendValues = values;
      r.trendDelta = values.length >= 2 ? values[values.length - 1] - values[0] : null;
    });
  }

  const outTip = r => (r.bench
    ? `Projected to play ${r.gamesLeft ? `only ${r.gamesLeft} of the ${r.weeksLeft}` : `none of the ${r.weeksLeft}`} weeks left. Projected ${fmtFloat(r.healthyPpg, 1)} a game when playing`
    : `${Vault.escapeHtml(r.out)}${r.healthyPpg ? `. Projected ${fmtFloat(r.healthyPpg, 1)} a game when healthy` : ''}`);

  // Shared hover machinery for playerChart (see wireChartHover, set up once at
  // page init) — each chart registers its series + coordinate mapping here
  // under a unique id so one delegated mousemove listener can serve every
  // chart on the page, including ones inside a modal that gets re-rendered
  // from scratch each time it opens.
  let chartRegistrySeq = 0;
  const chartRegistry = new Map();

  // market: Map(date -> { value, n }) for the dots; trend: Map(date -> value) for the 30-day line.
  function playerChart(rawSeries, field = 'value', decimals = 0, market = null, trend = null) {
    // Drawn narrower on phones, so the scaled-down text stays readable (~10px, not ~6px).
    const narrow = window.innerWidth < 640, FS = narrow ? 11 : 9;
    const W = narrow ? 320 : 460, H = narrow ? 160 : 150, ML = 48, MR = 12, MT = 10, MB = narrow ? 24 : 22;
    const plotW = W - ML - MR, plotH = H - MT - MB;
    // Not every date has every field — the value backfill (KTC) covers years
    // densely, but PPG only ever gets a real number on days something actually
    // recorded it (a season boundary, or a live daily snapshot), so most
    // backfilled days have no ppg at all. Plotting a field means only the points
    // that actually HAVE it, not the raw shared date grid — a hole doesn't
    // corrupt the whole scale into NaN.
    const series = rawSeries.filter(p => Number.isFinite(p[field]));
    if (series.length < 1) return `<div class="text-[12px] text-zinc-400 py-6 text-center">Not enough data yet.</div>`;
    const vals = series.map(p => p[field]);
    const mVals = [...(market ? series.map(p => market.get(p.date)?.value) : []), ...(trend ? series.map(p => trend.get(p.date)) : [])].filter(Number.isFinite);
    const minV = Math.min(...vals, ...mVals), maxV = Math.max(...vals, ...mVals);
    const pad = (maxV - minV) * 0.1 || maxV * 0.1 || (decimals ? 1 : 100);
    const yMin = Math.max(0, minV - pad), yMax = maxV + pad;
    const x = i => ML + (series.length > 1 ? i / (series.length - 1) * plotW : 0);
    const y = v => MT + plotH - (v - yMin) / (yMax - yMin) * plotH;
    const fmt = v => v.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    const pts = series.map((p, i) => `${x(i)},${y(p[field])}`).join(' ');
    // A lone day-1 point still needs to be visible even though there's no line to
    // draw yet — a dot per point confirms tracking has actually started. An
    // estimated day (interpolated over a real data outage — see the `estimated`
    // flag buildTrendMap carries through from the snapshot) draws hollow instead
    // of filled, so the line stays continuous without passing off a guess as real.
    const trendColor = vals[vals.length - 1] >= vals[0] ? '#34d399' : '#f87171';
    const dots = series.map((p, i) => p.estimated
      ? `<circle cx="${x(i)}" cy="${y(p[field])}" r="3" fill="none" stroke="${trendColor}" stroke-width="1.25" stroke-dasharray="1.5 1.5"><title>${p.date}: estimated (data outage)</title></circle>`
      : `<circle cx="${x(i)}" cy="${y(p[field])}" r="2.5" fill="${trendColor}"><title>${p.date}</title></circle>`).join('');
    const gridLines = [0, 0.5, 1].map(f => {
      const v = yMin + (yMax - yMin) * f, yy = y(v);
      return `<line x1="${ML}" y1="${yy}" x2="${W - MR}" y2="${yy}" stroke="currentColor" class="text-white/5"/>
        <text x="${ML - 6}" y="${yy + 3}" text-anchor="end" font-size="${FS}" fill="currentColor" class="text-zinc-400">${fmt(v)}</text>`;
    }).join('');
    const dateTicks = (series.length === 1 ? [0] : [0, series.length - 1]).map(i =>
      `<text x="${x(i)}" y="${H - 6}" text-anchor="${series.length === 1 ? 'middle' : i === 0 ? 'start' : 'end'}" font-size="${FS}" fill="currentColor" class="text-zinc-400">${series[i].date}</text>`
    ).join('');
    const up = vals[vals.length - 1] >= vals[0];

    const chartId = `pc${chartRegistrySeq++}`;
    chartRegistry.set(chartId, { series, field, decimals, ML, MT, plotW, plotH, W, H, label: field === 'ppg' ? 'PPG' : market ? 'KTC' : 'Value', market });
    // Market points: one per day with completed trades (bigger with more trades), joined faintly.
    let marketLines = '';
    if (market) {
      const pts = series.map((p, i) => [i, market.get(p.date)]).filter(([, m]) => m && Number.isFinite(m.value));
      // Faint joins only between trade days within a week of each other, so a gap never reads as a trend.
      // The 30-day trend through the dots when there's enough to draw one, else faint joins between nearby dots.
      const runs = [[]];
      if (trend) series.forEach((p, i) => { const v = trend.get(p.date); if (Number.isFinite(v)) runs[runs.length - 1].push(`${x(i)},${y(v)}`); else if (runs[runs.length - 1].length) runs.push([]); });
      const trendLine = runs.filter(r => r.length > 1).map(r => `<polyline points="${r.join(' ')}" fill="none" stroke="#7dd3fc" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`).join('');
      marketLines = (trendLine || pts.slice(1).map(([i, m], k) => { const [j, prev] = pts[k]; return i - j <= 7 ? `<line x1="${x(j)}" y1="${y(prev.value)}" x2="${x(i)}" y2="${y(m.value)}" stroke="#7dd3fc" stroke-opacity="0.35" stroke-width="1.25"/>` : ''; }).join(''))
        + pts.map(([i, m]) => `<circle cx="${x(i)}" cy="${y(m.value)}" r="${Math.min(5, 2.5 + Math.log2(m.n))}" fill="#7dd3fc" stroke="#0c0d10" stroke-width="1"/>`).join('');
    }
    // A transparent rect over the whole plot area catches mousemove anywhere
    // in the chart, not just exactly on a 2.5px-radius circle.
    const hoverRect = `<rect x="${ML}" y="${MT}" width="${plotW}" height="${plotH}" fill="transparent" style="cursor:crosshair"/>`;
    const legend = market ? `<div class="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-zinc-400 mt-1"><span class="inline-flex items-center gap-1.5"><span class="w-3 h-0.5 rounded bg-zinc-300"></span>KTC value</span><span class="inline-flex items-center gap-1.5"><span class="size-2 rounded-full bg-sky-300"></span>What managers paid for him that day</span>${trend && trend.size ? '<span class="inline-flex items-center gap-1.5"><span class="w-3 h-0.5 rounded bg-sky-300"></span>Market price (what trade value used)</span>' : ''}</div>` : '';
    return `<svg viewBox="0 0 ${W} ${H}" class="w-full h-auto" data-chart-id="${chartId}">${gridLines}<polyline points="${pts}" fill="none" stroke="${market ? '#d4d4d8' : up ? '#34d399' : '#f87171'}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>${dots}${marketLines}${hoverRect}${dateTicks}</svg>${legend}`;
  }

  // One delegated listener serves every chart, including ones re-rendered
  // fresh each time the modal opens — no per-render re-wiring needed. Shows a
  // small floating tooltip plus a vertical guide line snapped to the nearest
  // real data point, so hovering anywhere near a value can be matched back to
  // the exact date something happened (a trade, a draft, a news hit).
  function wireChartHover() {
    const tooltip = document.createElement('div');
    tooltip.id = 'chartTooltip';
    tooltip.className = 'hidden fixed z-[70] pointer-events-none bg-black/90 border border-white/10 rounded-lg px-2.5 py-1.5 text-[12px] text-zinc-200 shadow-lg whitespace-nowrap';
    document.body.appendChild(tooltip);
    let guideEl = null;

    function clear() {
      tooltip.classList.add('hidden');
      if (guideEl) { guideEl.remove(); guideEl = null; }
    }

    document.addEventListener('mousemove', e => {
      const svg = e.target.closest('svg[data-chart-id]');
      if (!svg) { clear(); return; }
      const info = chartRegistry.get(svg.dataset.chartId);
      if (!info || !info.series.length) { clear(); return; }
      const rect = svg.getBoundingClientRect();
      const svgX = (e.clientX - rect.left) / rect.width * info.W;
      const { series, ML, plotW } = info;
      const frac = series.length > 1 ? Math.max(0, Math.min(1, (svgX - ML) / plotW)) : 0;
      const idx = Math.round(frac * (series.length - 1));
      const p = series[idx];
      if (!p) { clear(); return; }

      guideEl?.remove();
      const guideX = ML + (series.length > 1 ? idx / (series.length - 1) * plotW : 0);
      guideEl = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      guideEl.setAttribute('x1', guideX); guideEl.setAttribute('x2', guideX);
      guideEl.setAttribute('y1', info.MT); guideEl.setAttribute('y2', info.MT + info.plotH);
      guideEl.setAttribute('stroke', 'currentColor');
      guideEl.setAttribute('class', 'text-white/25');
      guideEl.setAttribute('stroke-dasharray', '2 2');
      svg.appendChild(guideEl);

      const fmt = v => v.toLocaleString(undefined, { minimumFractionDigits: info.decimals, maximumFractionDigits: info.decimals });
      const mv = info.market && info.market.get(p.date);
      tooltip.innerHTML = `<div class="text-zinc-400">${p.date}${p.estimated ? ' (estimated)' : ''}</div><div class="font-semibold mono">${info.label}: ${fmt(p[info.field])}</div>${mv ? `<div class="font-semibold mono text-amber-300">Market: ${fmt(mv.value)} <span class="font-normal text-zinc-400">(${mv.n} trade${mv.n === 1 ? '' : 's'})</span></div>` : ''}`;
      tooltip.classList.remove('hidden');
      // Flip to the other side of the cursor when it would run off the window.
      const tw = tooltip.offsetWidth, th = tooltip.offsetHeight;
      tooltip.style.left = `${e.clientX + 14 + tw <= innerWidth - 8 ? e.clientX + 14 : Math.max(8, e.clientX - 14 - tw)}px`;
      tooltip.style.top = `${e.clientY + 14 + th <= innerHeight - 8 ? e.clientY + 14 : Math.max(8, e.clientY - 14 - th)}px`;
    });
    document.addEventListener('mouseleave', clear);
  }
  wireChartHover();

  function renderPlayerCard(r) {
    const tm = teamMeta(r.team);
    const noHistory = `<div class="text-[12px] text-zinc-400 py-6 text-center">No price history yet for this player.</div>`;
    const valueChart = r.windowedSeries.length >= 1 ? playerChart(r.windowedSeries, 'value', 0) : noHistory;
    const ppgChart = r.windowedSeries.length >= 1 ? playerChart(r.windowedSeries, 'ppg', 1) : noHistory;

    let seasonRows = '';
    if (r.seasonHistory) {
      const seasons = Object.keys(r.seasonHistory).sort((a, b) => b - a);
      seasonRows = seasons.map(yr => {
        const s = r.seasonHistory[yr];
        return `<tr>
          <td class="py-1.5 text-zinc-400">${yr}${+yr === +leagueObj?.season ? ' so far' : ''}</td>
          <td class="py-1.5 text-right mono text-zinc-200">${fmtFloat(s.points, 1)}</td>
          <td class="py-1.5 text-right mono text-zinc-400">${fmtFloat(s.ppg, 1)}</td>
          <td class="py-1.5 text-right mono text-zinc-400">${s.gp}</td>
          <td class="py-1.5 text-right mono text-zinc-300">#${s.posRank}</td>
          <td class="py-1.5 text-right mono text-zinc-400">#${s.overallRank}</td>
        </tr>`;
      }).join('');
    }
    const historySection = seasonRows ? `
      <div class="text-[11px] text-zinc-400 uppercase tracking-wider mt-4 mb-2">Season History <span class="text-zinc-400 normal-case">— scored to your league's settings</span></div>
      <table class="w-full text-[12px]">
        <thead><tr class="text-[11px] text-zinc-400 uppercase tracking-wider">
          <th class="text-left font-medium pb-1">Season</th>
          <th class="text-right font-medium pb-1">Points</th>
          <th class="text-right font-medium pb-1">PPG</th>
          <th class="text-right font-medium pb-1">GP</th>
          <th class="text-right font-medium pb-1">${r.pos || 'Pos'} Rank</th>
          <th class="text-right font-medium pb-1">Overall</th>
        </tr></thead>
        <tbody class="divide-y divide-white/5">${seasonRows}</tbody>
      </table>` : '';

    return `
      <div class="pc-view-head" style="order:0">
        <button type="button" class="m-back pc-back-profile" data-pc-view="profile">← Profile</button>
        <span class="pc-view-title">${Vault.escapeHtml(r.player)} · Stats</span>
      </div>
      <div class="pc-head flex items-start justify-between gap-3 mb-4 pr-6 -mx-6 -mt-6 px-6 pt-6 pb-4 rounded-t-[19px]"
           style="order:1;background:${tm ? `linear-gradient(135deg, ${tm.primary}30, transparent 75%)` : 'none'}; border-bottom:1px solid ${tm ? tm.primary + '40' : 'transparent'};">
        <div class="flex items-center gap-3 min-w-0">
          <div class="relative shrink-0">
            <img src="${r.pid ? `https://sleepercdn.com/content/nfl/players/${r.pid}.jpg` : 'https://sleepercdn.com/images/v2/icons/player_default.webp'}"
                 alt="${Vault.escapeHtml(r.player)}" class="size-14 rounded-full object-cover bg-white/5 border-2"
                 style="border-color:${tm ? tm.primary : 'rgba(255,255,255,.1)'}"
                 onerror="this.onerror=null; this.src='https://sleepercdn.com/images/v2/icons/player_default.webp';"/>
            ${tm ? `<img src="${tm.logo}" alt="${Vault.escapeHtml(tm.code)}" class="absolute -bottom-1 -right-1 size-6 rounded-full bg-black object-contain ring-2 ring-black" onerror="this.remove()"/>` : ''}
          </div>
          <div class="min-w-0">
            <div class="text-[20px] font-bold text-zinc-100 truncate">${Vault.escapeHtml(r.player)}</div>
            <div class="text-[12px] text-zinc-400 mt-1">${Vault.escapeHtml(r.team) || '—'} • Age ${r.age != null ? fmtFloat(r.age, 1) : '—'}${r.yearsExp != null ? ' • ' + (r.yearsExp === 0 ? 'Rookie' : `${r.yearsExp} yr${r.yearsExp === 1 ? '' : 's'} in NFL`) : ''}</div>
          </div>
        </div>
        <span class="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium border shrink-0 mr-6 ${posColor(r.pos)}">${r.pos || '—'}</span>
      </div>
      <div class="pc-actions flex flex-wrap gap-2 mb-3" style="order:4">${cardActions(r)}</div>
      <div id="pcHolder" class="pc-holder text-[12px] text-zinc-400 mb-3 empty:hidden" style="order:3"></div>
      <div id="pcEvidence" class="pc-phone-detail mb-4 empty:hidden" style="order:21"></div>
      <div id="pcMoves" class="pc-phone-detail mb-4" style="order:20"></div>
      <div class="pc-summary-stats grid grid-cols-4 gap-2 text-center py-3 border-y border-white/10 mb-4" style="order:2">
        <div><div class="mono text-[15px] text-zinc-100">${fmtInt(r.value)}</div><div class="text-[11px] text-zinc-400 uppercase tracking-wider mt-0.5"><span data-term="value">Value</span></div></div>
        <div><div class="mono text-[15px] text-zinc-100">${r.posRank ? '#' + r.posRank + ' of ' + r.posCount : '—'}</div><div class="text-[11px] text-zinc-400 uppercase tracking-wider mt-0.5">${r.pos || 'Pos'} Rank</div></div>
        <div><div class="mono text-[15px] ${r.out ? 'text-rose-300' : r.bench ? 'text-zinc-500' : 'text-zinc-100'}"${r.out || r.bench ? ` title="${outTip(r)}"` : ''}>${r.out ? 'Out' : r.bench ? 'Bench' : fmtFloat(r.ppg, 2)}</div><div class="text-[11px] text-zinc-400 uppercase tracking-wider mt-0.5"><span data-term="projPpg">PPG</span></div></div>
        <div><div class="mono text-[15px] ${r.vorp != null && r.vorp >= 0 ? 'text-emerald-400' : r.vorp != null ? 'text-rose-400' : 'text-zinc-100'}">${fmtSigned(r.vorp)}</div><div class="text-[11px] text-zinc-400 uppercase tracking-wider mt-0.5"><span data-term="vorp">VORP</span></div></div>
      </div>
      <p class="pc-profile-note m-phone-only" style="order:5">Tap <strong>Stats</strong> for weekly results, value and PPG charts, market detail, trade history and evidence.</p>
      ${injuryHtml(r)}
      ${playoffHtml(r)}
      <div id="pcWeekly" class="pc-phone-detail mb-4" style="order:10"></div>
      <div id="pcMarket" class="pc-phone-detail mb-4" style="order:18"></div>
      <div id="pcTrades" class="pc-phone-detail mb-4 empty:hidden" style="order:19"></div>
      <div class="pc-phone-detail text-[11px] text-zinc-400 uppercase tracking-wider mb-2" style="order:13">Value Over Time${Vault.info('valueOverTime')}</div>
      <div id="pcValueChart" class="pc-phone-detail" style="order:14">${valueChart}</div>
      <div class="pc-phone-detail text-[11px] text-zinc-400 uppercase tracking-wider mt-4 mb-2" style="order:11">PPG Over Time${Vault.info('ppgOverTime')}</div>
      <div id="pcPpgChart" class="pc-phone-detail" style="order:12">${ppgChart}</div>
      <div id="pcHistory" class="pc-phone-detail" style="order:15">${historySection}</div>
    `;
  }

  // From the card, straight to what you'd do next (user, 2026-11-05).
  function cardActions(r) {
    const link = (href, text, cls = '') => `<a href="${href}" class="pc-action ${cls} inline-flex items-center min-h-[44px] text-[12px] px-3 py-1.5 rounded-lg border border-white/10 text-zinc-300 hover:text-white hover:border-white/25">${text}</a>`;
    const name = encodeURIComponent(r.norm);
    const linkTo=(page,params)=>{const u=new URL(Vault.linkTo(page),location.href);for(const [k,v] of Object.entries(params))if(v!=null&&v!=='')u.searchParams.set(k,String(v));return Vault.escapeHtml(u.href);};
    const historyParams={section:'lineage',asset_name:r.name||r.norm};
    if(r.pid)historyParams.asset='player:'+r.pid;
    return [`<button type="button" data-pc-view="stats" class="pc-action pc-action-main pc-action-stats inline-flex items-center min-h-[44px] text-[12px] px-3 py-1.5 rounded-lg border border-white/10 text-zinc-300 hover:text-white hover:border-white/25">Stats</button>`,
      r.pid ? link(`${Vault.linkTo('trade.html')}&coach=player&player=p_${r.pid}`, 'Build a trade', 'pc-action-trade') : '',
      link(`${Vault.linkTo('market.html')}&p=${name}`, 'Market information', 'pc-action-main'),
      link(linkTo('trade_grades.html',historyParams), 'Asset history', 'pc-action-main'),
      link(`${Vault.linkTo('compare.html')}&p=${name}`, 'Compare'),
      link(linkTo('trade_database.html',{q:r.name||r.norm}), 'Search trade database'),
      r.pid?link(linkTo('trade_grades.html',{q:r.name||r.norm}), 'League trade grades'):'',
      `<button type="button" data-card-watch="${Vault.escapeHtml(r.norm)}" class="inline-flex items-center min-h-[44px] text-[12px] px-3 py-1.5 rounded-lg border border-white/10 text-zinc-300 hover:text-white hover:border-white/25">${Vault.isWatched(r.norm) ? '★ Watching' : '☆ Watch'}</button>`].join('');
  }
  // His projection in each playoff week: byes and injuries show, which the season average hides.
  function playoffHtml(r) {
    if (!r.playoff?.length) return '';
    const cell = w => `<div><div class="mono text-[15px] ${w.pts == null ? 'text-zinc-500' : 'text-zinc-100'}">${w.pts == null ? 'Out' : w.pts.toFixed(1)}</div><div class="text-[11px] text-zinc-400 mt-0.5">Week ${w.week}</div></div>`;
    return `<div class="pc-phone-detail pc-playoff rounded-xl border border-white/10 bg-black/20 p-3.5 mb-4" style="order:17">
        <div class="text-[11px] text-zinc-400 uppercase tracking-wider mb-2">Playoff weeks${Vault.info('playoffWeeks')} <span class="normal-case tracking-normal text-zinc-500">· projected points</span></div>
        <div class="grid gap-2 text-center" style="grid-template-columns:repeat(${r.playoff.length},minmax(0,1fr))">${r.playoff.map(cell).join('')}</div>
      </div>`;
  }
  // What he really scored each week, in this league's scoring. Loaded with the first card.
  const weeklyLoads = new Map();
  // Who holds him in this league (user's list, 2026-11-05). Sleeper's rosters, so it works before the page's teams are built.
  function renderHolder(r) {
    const box = document.getElementById('pcHolder'), id = leagueObj?.league_id;
    if (!box || !r.pid || !id) return;
    const url = what => `https://api.sleeper.app/v1/league/${id}/${what}`;
    Promise.all([Vault.sleeperJson(url('rosters'), 5), Vault.sleeperJson(url('users'), 5)]).then(([rosters, users]) => {
      if (document.getElementById('pcHolder') !== box) return;
      const held = rosters.find(x => (x.players || []).includes(String(r.pid)));
      if (!held) { box.textContent = 'Free agent in your league'; return; }
      if (String(held.roster_id) === String(Vault.getMyTeamId(id))) { box.textContent = 'On your team'; return; }
      const u = users.find(x => x.user_id === held.owner_id);
      const url=(page,params)=>{const link=new URL(Vault.linkTo(page,id),location.href);for(const [k,v] of Object.entries(params))link.searchParams.set(k,String(v));return Vault.escapeHtml(link.href);};
      box.innerHTML = `<div class="mb-1">On ${Vault.teamLink({ rosterId: held.roster_id, teamName: Vault.teamLabel(u, held.roster_id) })}</div><div class="flex flex-wrap gap-2"><a class="vault-btn vault-btn-muted" href="${url('team-analyzer.html',{team:held.roster_id})}">Owner's roster</a><a class="vault-btn vault-btn-muted" href="${url('managers.html',{team:held.roster_id})}">Manager record</a><a class="vault-btn vault-btn-muted" href="${url('trade.html',{coach:'player',player:'p_'+r.pid,with:held.roster_id})}">Build offer</a></div>`;
    }).catch(() => {});
  }
  const loadWeekly = () => {
    const season = String(leagueObj?.season ?? '');
    if (!/^20\d{2}$/.test(season)) return Promise.resolve(null);
    if (!weeklyLoads.has(season)) {
      const task = Vault.publicDataResponse(`data/weekly/${season}.json`).then(res => (res.ok ? res.json() : null)).catch(() => null).then(file => {
        if (!file && weeklyLoads.get(season) === task) weeklyLoads.delete(season);
        return file;
      });
      weeklyLoads.set(season, task);
    }
    return weeklyLoads.get(season);
  };
  function boomBust(played, r) {
    if (played.length < 3) return '';
    const pts = played.map(w => w.pts), line = Number.isFinite(r.ppg) && Number.isFinite(r.vorp) ? r.ppg - r.vorp : null;
    const stat = (v, label) => `<div><div class="mono text-[14px] text-zinc-100">${v}</div><div class="text-[11px] text-zinc-400 mt-0.5">${label}</div></div>`;
    return `<div class="grid grid-cols-3 gap-2 text-center mt-2">${stat(Math.max(...pts).toFixed(1), 'Best')}${stat(Math.min(...pts).toFixed(1), 'Worst')}${line != null ? stat(`${pts.filter(p => p > line).length} of ${pts.length}`, Vault.term('starterLine', 'Over a starter')) : ''}</div>`;
  }
  // Shared player evidence contract (Vault 4.5): one evidence view across card pages.
  function renderEvidence(r) {
    const box = document.getElementById('pcEvidence');
    if (!box || !r || !window.VaultStrategyUI) return;
    const pool = (allRows || []).filter(x => x && x.player).map(x => ({ name: x.player, pos: x.pos, age: x.age, value: x.value, ppg: x.healthyPpg ?? x.ppg, seasonPpg: x.seasonHistory ? (Object.keys(x.seasonHistory).sort().reverse().map(k => x.seasonHistory[k] && x.seasonHistory[k].ppg).find(v => Number.isFinite(v)) ?? null) : null }));
    const threshold = r.replacementLevel ?? (Number.isFinite(r.ppg) && Number.isFinite(r.vorp) ? r.ppg - r.vorp : null);
    // When a league roster is available on the page, compute exact roster-specific
    // marginal lineup usefulness; otherwise the evidence contract marks it unavailable.
    let ownedTeam = null;
    try {
      const candidates = [];
      if (typeof teamsBuilt !== 'undefined' && Array.isArray(teamsBuilt)) candidates.push(teamsBuilt);
      if (Array.isArray(window._allTeams)) candidates.push(window._allTeams);
      if (Array.isArray(window._teams)) candidates.push(window._teams);
      if (Array.isArray(window.teamsBuilt)) candidates.push(window.teamsBuilt);
      const teams = candidates.find(a => a.length) || [];
      ownedTeam = teams.find(t => Array.isArray(t.plist) && t.plist.some(p => String(p.id) === String(r.pid))) || null;
    } catch {}
    box.innerHTML = VaultStrategyUI.playerEvidenceHtml(r, {
      currentSeason: leagueObj?.season, weeklyPoints: r._weeklyPlayed || null, teamGames: r._weeklyTeamGames ?? null,
      starterThreshold: threshold, replacementLevel: r.replacementLevel ?? null, playerPool: pool, tradeStats: r._tradeStats || null,
      roster: ownedTeam?.plist || null, slots: window._slots || null, weeks: Vault._lineupWeeks || null
    });
  }
  function renderWeekly(r) {
    const box = document.getElementById('pcWeekly');
    if (!box || !r.pid || !leagueObj) return;
    loadWeekly().then(file => {
      const pl = file?.players?.[r.pid], snaps = file?.keys.indexOf('off_snp') ?? -1;
      if (!pl || document.getElementById('pcWeekly') !== box) return;
      const last = Math.max(...Object.values(file.players).flatMap(p => Object.keys(p.w).map(Number)));
      const weeks = Array.from({ length: last }, (_, i) => {
        const week = i + 1, row = pl.w[week];
        if (!row) return { week };
        const st = {}; file.keys.forEach((k, j) => { st[k] = row[j + 3]; });
        return { week, team: row[0], opp: row[1], pts: Vault.scoreStats(st, scoringSettings), played: row[snaps + 3] > 0 || st.gp > 0 };
      });
      const played = weeks.filter(w => w.played);
      if (!played.length) return;
      r._weeklyPlayed = weeks.map(w => ({ week: w.week, pts: w.pts, played: !!w.played }));
      const teamWeeks = new Set();
      played.forEach(w => { const t = w.team; if (t && file.teams?.[t]) Object.keys(file.teams[t]).forEach(k => teamWeeks.add(k)); });
      r._weeklyTeamGames = teamWeeks.size || null;
      refreshDerived(r);
      renderEvidence(r);
      const avg = l => l.reduce((s, w) => s + w.pts, 0) / l.length, recent = played.slice(-4);
      const W = 460, H = 96, B = 16, T = 12, max = Math.max(...played.map(w => w.pts), 1), step = W / weeks.length, y = v => T + (1 - v / max) * (H - B - T);
      const bars = weeks.map((w, i) => {
        const x = i * step + step / 2, label = `<text x="${x}" y="${H - 3}" text-anchor="middle" font-size="9" fill="currentColor" class="text-zinc-500">${w.week}</text>`;
        if (!w.played) return `<g><title>Week ${w.week}: didn't play</title><rect x="${x - 3}" y="${H - B - 2}" width="6" height="2" fill="currentColor" class="text-zinc-600"/>${label}</g>`;
        const on = recent.includes(w), top = y(Math.max(w.pts, 0));
        return `<g><title>Week ${w.week}${w.opp ? ` vs ${Vault.escapeHtml(w.opp)}` : ''}: ${w.pts.toFixed(1)} points</title><rect x="${i * step}" y="0" width="${step}" height="${H}" fill="transparent"/><rect x="${x - 7}" y="${top}" width="14" height="${Math.max(1, H - B - top)}" rx="2" fill="#fbbf24" opacity="${on ? 1 : 0.45}"/>${w.pts === Math.max(...played.map(p => p.pts)) || w === played[played.length - 1] ? `<text x="${x}" y="${top - 3}" text-anchor="middle" font-size="9" fill="currentColor" class="text-zinc-300">${w.pts.toFixed(1)}</text>` : ''}${label}</g>`;
      }).join('');
      box.innerHTML = `<div class="flex items-baseline justify-between gap-3 mb-2"><div class="text-[11px] text-zinc-400 uppercase tracking-wider whitespace-nowrap shrink-0">Points by week${Vault.info('pointsByWeek')}</div><div class="text-[12px] text-zinc-400">${recent.length > 1 ? `Last ${recent.length}: <span class="mono text-zinc-200">${avg(recent).toFixed(1)}</span> · ` : ''}Season: <span class="mono text-zinc-200">${avg(played).toFixed(1)}</span> a game</div></div>
        <svg viewBox="0 0 ${W} ${H}" class="w-full h-auto" role="img" aria-label="${Vault.escapeHtml(r.player)}'s points each week this season">${bars}</svg>${boomBust(played, r)}`;
    });
  }

  // Injured or questionable: the same details as the tag's hover card (user, 2026-11-05).
  function injuryHtml(r) {
    const tag = r.inj && Vault.injuryTag(r.inj, r.inj.weeks);
    if (!tag) return '';
    return `<div class="pc-phone-detail pc-injury rounded-xl border border-white/10 bg-black/20 p-3.5 mb-4 text-[12px]" style="order:16">
        <div class="flex items-center justify-between gap-3 mb-2"><span class="text-[11px] text-zinc-400 uppercase tracking-wider">Injury</span><span class="text-[11px] px-1 py-px rounded border ${tag.cls} whitespace-nowrap">${tag.text}</span></div>
        ${Vault.injuryRows(r.inj, r.inj.weeks)}
      </div>`;
  }

  /* KTC value vs market value: what managers actually paid for him in real
     trades where he was the main piece (market-data.js), from leagues as much
     like this one as there are enough of. Shown as his KTC value scaled by the
     typical premium or discount, with the usual range. */
  // Each player's daily market line (scripts/summarize-sleeper-trades.js), loaded once.
  let dailyMarketLoading = null;
  function loadDailyMarket() {
    if (!dailyMarketLoading) {
      const qbs = Vault.tradeFormatSig(leagueObj).qbs;
      dailyMarketLoading = fetchMarketDaily(qbs, { league: leagueObj }); // last ~400 days by day, older by month, and the grade's prices (market-data.js)
    }
    return dailyMarketLoading;
  }
  const lineageCache = new Map();
  function lineageDay(ts){ return Number.isFinite(ts) ? new Date(ts).toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'}) : 'Date unavailable'; }
  function lineageTradeLink(id){
    try { const u = new URL(Vault.linkTo('trade_grades.html'), location.href); u.hash = 'trade-' + encodeURIComponent(id); return u.href; }
    catch { return Vault.linkTo('trade_grades.html') + '#trade-' + encodeURIComponent(id); }
  }
  function assetLineageHtml(moves, playerName) {
    const esc = Vault.escapeHtml;
    const spells = [];
    for (const m of moves) {
      const cur = spells[spells.length - 1];
      if (cur && cur.to == null && String(cur.teamId) === String(m.fromId)) cur.to = m.at;
      if (!cur || cur.to != null || String(cur.teamId) !== String(m.toId)) spells.push({ teamId: m.toId, team: m.to, from: m.at, to: null });
      else cur.to = m.at;
    }
    const spellHtml = spells.length ? `<div class="pl-block"><h5>Roster tenure</h5><div class="pl-spells">${spells.map(sp => {
      const days = sp.to != null ? Math.max(0, Math.round((sp.to - sp.from) / 864e5)) : null;
      return `<div class="pl-spell"><span class="pl-spell-mark" aria-hidden="true"></span><div><strong>${esc(sp.team)}</strong><span>${lineageDay(sp.from)} → ${sp.to != null ? lineageDay(sp.to) + ' · ' + days + ' day' + (days === 1 ? '' : 's') : 'latest known team'}</span></div></div>`;
    }).join('')}</div><p class="pl-note">Tenure uses only recorded completed trade events. Dates without a completed trade are not inferred.</p></div>` : '';
    const events = moves.length ? `<ol class="pl-timeline">${moves.map((m, i) => {
      const sentFrom = m.sentByFrom.join(', '), sentTo = m.sentByTo.join(', ') || 'nothing';
      return `<li class="pl-event"><div class="pl-event-when"><span class="pl-event-dot" aria-hidden="true"></span><span>${i === 0 ? 'Acquired' : 'Traded'}</span><time>${lineageDay(m.at)}</time></div><div class="pl-event-body">
        <div class="pl-event-title">${esc(m.from)} → ${esc(m.to)}</div>
        <div class="pl-team-line"><strong>${esc(m.from)}</strong><span><span class="pl-tag is-sent">Sent</span>${esc(sentFrom)}</span><span><span class="pl-tag is-received">Received</span>${esc(sentTo)}</span></div>
        <div class="pl-team-line"><strong>${esc(m.to)}</strong><span><span class="pl-tag is-sent">Sent</span>${esc(sentTo)}</span><span><span class="pl-tag is-received">Received</span>${esc(sentFrom)}</span></div>
        ${m.id ? `<a class="vault-link pl-link" href="${esc(lineageTradeLink(m.id))}">View trade details ↗</a>` : '<span class="pl-note">Trade ID unavailable in the recorded transaction.</span>'}
      </div></li>`;
    }).join('')}</ol>` : `<p class="pl-empty">No completed trades for ${esc(playerName)} are recorded in this league. Asset lineage starts when a trade is recorded; no moves are invented.</p>`;
    return `<div class="pl-lineage" aria-label="Asset lineage for ${esc(playerName)}"><div class="pl-lineage-head"><h4>Trade history &amp; asset lineage</h4><p>${moves.length} completed trade${moves.length === 1 ? '' : 's'} · chronological acquisition, tenure and departure</p></div>${spellHtml}<div class="pl-block"><h5>Chronological events</h5>${events}</div></div>`;
  }
  async function renderMoves(pid) {
    const box = document.getElementById('pcMoves');
    if (!box) return;
    if (!leagueObj?.league_id) {
      box.innerHTML = '<div class="text-[12px] text-zinc-400">Open a league to load trade history and asset lineage.</div>';
      return;
    }
    const key = String(pid) + '|' + String(leagueObj.league_id);
    if (!lineageCache.has(key)) {
      const p = (async () => {
        const [chain, db] = await Promise.all([Vault.fetchSeasonChain(leagueObj.league_id, leagueObj), Vault.fetchSleeperPlayers()]);
        const nameOf = id => { const p = db[id]; return p ? ((`${p.first_name || ''} ${p.last_name || ''}`).trim() || `Player ${id}`) : `Player ${id}`; };
        const playerName = nameOf(pid);
        const seasonMoves = await Promise.all(chain.map(async s => {
          const url = what => `https://api.sleeper.app/v1/league/${s.leagueId}/${what}`;
          const [rosters, users, ...weeks] = await Promise.all([Vault.sleeperJson(url('rosters'), 60), Vault.sleeperJson(url('users'), 60), ...Array.from({ length: 18 }, (_, i) => Vault.sleeperJson(url(`transactions/${i + 1}`), 60).catch(() => []))]);
          const team = id => Vault.teamLabel(users.find(u => u.user_id === rosters.find(x => x.roster_id === +id)?.owner_id), id);
          return weeks.flat().filter(t => t.type === 'trade' && t.status === 'complete' && (t.adds || {})[pid] != null).map(t => {
            const to = +t.adds[pid], from = +(t.drops || {})[pid];
            const playersTo = Object.entries(t.adds || {}).filter(([id, r]) => +r === to && String(id) !== String(pid)).map(([id]) => nameOf(id));
            const playersFrom = Object.entries(t.adds || {}).filter(([id, r]) => +r === from && String(id) !== String(pid)).map(([id]) => nameOf(id));
            const picks = Array.isArray(t.draft_picks) ? t.draft_picks : [];
            const pickName = pk => { try { return Vault.pickName({ season: pk.season, round: pk.round }); } catch { return `${pk.season || ''} round ${pk.round || '?'} pick`; } };
            const picksTo = picks.filter(pk => +pk.owner_id === to && +pk.previous_owner_id !== to).map(pickName);
            const picksFrom = picks.filter(pk => +pk.owner_id === from && +pk.previous_owner_id !== from).map(pickName);
            const sentByFrom = [playerName, ...playersTo, ...picksTo];
            const sentByTo = [...playersFrom, ...picksFrom];
            return { at: Number(t.created || t.status_updated), id: t.transaction_id != null ? String(t.transaction_id) : '', fromId: from, toId: to, from: team(from), to: team(to), sentByFrom, sentByTo, playerName };
          });
        }));
        return { playerName, moves: seasonMoves.flat().filter(m => Number.isFinite(m.at)).sort((a, b) => a.at - b.at) };
      })();
      lineageCache.set(key, p);
      p.catch(() => lineageCache.delete(key));
    }
    box.innerHTML = '<div class="text-[12px] text-zinc-400">Loading trade history &amp; asset lineage…</div>';
    try {
      const { moves, playerName } = await lineageCache.get(key);
      if (document.getElementById('pcMoves') !== box) return;
      box.innerHTML = assetLineageHtml(moves, playerName);
    } catch (e) {
      if (document.getElementById('pcMoves') !== box) return;
      box.innerHTML = `<div class="pl-empty"><p>${Vault.escapeHtml(Vault.loadError(e))}</p><button type="button" data-moves="${Vault.escapeHtml(pid)}" class="ds-btn ds-btn-secondary ds-btn-sm">Try again</button></div>`;
    }
  }
  document.addEventListener('click', e => { const b = e.target.closest?.('[data-moves]'); if (b) renderMoves(b.dataset.moves); });
  function renderRecentTrades(r) {
    const box = document.getElementById('pcTrades'), { like, pool } = marketPool(leagueObj, r.player);
    if (!box || !like || !pool.length) return;
    const name = a => Vault.escapeHtml(a.type === 'pick' ? Vault.pickName(a) : a.name);
    const side = (s, him) => [...s].sort((x, y) => y.value - x.value).map(a => `<span class="${a === him ? 'text-zinc-100 font-medium' : 'text-zinc-300'}">${name(a)}</span>`).join('<span class="text-zinc-600">, </span>');
    const rows = [...pool].sort((a, b) => b.t.date.localeCompare(a.t.date)).slice(0, 3).map(c => {
      const p = marketPremium(c);
      return `<div class="py-2 border-t border-white/5 flex items-start gap-3">
        <div class="min-w-0 flex-1"><div class="text-[11px] text-zinc-500">${new Date(c.t.date + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</div>
          <div class="flex text-[12px] mt-0.5 leading-relaxed"><span class="text-zinc-500 w-9 shrink-0">Got</span><span class="min-w-0">${side(c.ps, c.him)}</span></div>
          <div class="flex text-[12px] leading-relaxed"><span class="text-zinc-500 w-9 shrink-0">Sent</span><span class="min-w-0">${side(c.os, null)}</span></div></div>
        <div class="text-right shrink-0"><div class="mono text-[13px] ${Math.abs(p) < 5 ? 'text-zinc-200' : p > 0 ? 'text-emerald-300' : 'text-orange-300'}">${Math.round(Math.abs(p))}% ${p > 0 ? 'over' : 'under'}</div><div class="text-[11px] text-zinc-500">paid vs KTC</div></div>
      </div>`;
    }).join('');
    box.innerHTML = `<div class="flex items-baseline justify-between gap-3 mb-1"><div class="text-[11px] text-zinc-400 uppercase tracking-wider">Recent trades${Vault.info('recentTrades')}</div><div class="text-[12px] text-zinc-500">${pool.length} in all</div></div>${rows}`;
  }
  function renderPlayerMarket(r) {
    const box = document.getElementById('pcMarket');
    if (!box || !leagueObj || !r.value) return;
    const shell = inner => `<div class="rounded-xl border border-white/10 bg-black/20 p-3.5">
        <div class="text-[11px] text-zinc-400 uppercase tracking-wider">Market value${Vault.info('market')} <span class="normal-case tracking-normal text-zinc-500">· what managers actually pay</span></div>${inner}</div>`;
    box.innerHTML = shell('<div class="text-[12px] text-zinc-500 mt-1.5">Checking completed trades…</div>');
    loadDailyMarket().then(daily => {
      const line = daily && daily.players[r.norm], chart = document.getElementById('pcValueChart');
      if (!line || !chart || document.getElementById('pcMarket') !== box || !r.windowedSeries.length) return;
      // His market value on a trade day = that day's KTC value with what managers paid over it that day.
      const prem = new Map(), start = new Date(daily.from + 'T00:00:00Z').getTime();
      line.forEach(([day, pct, n]) => prem.set(new Date(start + day * 864e5).toISOString().slice(0, 10), { pct, n }));
      const market = new Map();
      r.windowedSeries.forEach(p => { const m = prem.get(p.date); if (m && Number.isFinite(p.value)) market.set(p.date, { value: Math.round(p.value * (1 + m.pct / 100)), n: m.n }); });
      const pct = marketTrend(daily, r.norm, r.windowedSeries.map(p => p.date)), trend = new Map();
      r.windowedSeries.forEach(p => { if (pct.has(p.date) && Number.isFinite(p.value)) trend.set(p.date, Math.round(p.value * (1 + pct.get(p.date) / 100))); });
      if (market.size || trend.size) chart.innerHTML = playerChart(r.windowedSeries, 'value', 0, market, trend);
    });
    marketLoad(leagueObj).then(() => {
      if (document.getElementById('pcMarket') !== box) return; // a different card opened meanwhile
      renderRecentTrades(r);
      // His market value (market-data.js marketPlayer): the same number as the Player Market page and "At market prices".
      const mp = marketPlayer(leagueObj, r.player, r.pos), m = mp.read;
      // How easy he is to move: trades he was in lately, next to players at his position and value.
      const liq = marketLiquidityText(marketLiquidity(r.player, r.pos, r.value, allRows.map(x => ({ name: x.player, pos: x.pos, value: x.value }))), r.pos);
      const liqLine = liq ? `<div class="text-[12px] text-zinc-400 mt-2 leading-relaxed">${liq}</div>` : '';
      if (!m) {
        const n = marketValue(leagueObj, r.player).n;
        box.innerHTML = shell(`<div class="text-[12px] text-zinc-400 mt-1.5">Not enough completed trades with ${Vault.escapeHtml(r.player)} as the main piece yet${n ? ` (${n} so far)` : ''}. This fills in as The Vault collects more.</div>${liqLine}`);
        return;
      }
      const at = v => Math.round(r.value * (1 + v / 100)).toLocaleString();
      const pct = Math.round(mp.adj), peer = Math.round(marketPeerPct(mp) ?? 0), tone = Math.abs(peer) < 3 ? 'text-zinc-300' : peer > 0 ? 'text-emerald-300' : 'text-orange-300';
      const label = marketAdjText(mp), amount = label.replace(/ (over|under)$/, '');
      const read = Math.abs(pct) < 3 ? 'right about his KTC value' : `${amount} ${pct > 0 ? 'more' : 'less'} than KTC says`;
      const fmtP = v => Number.isFinite(v) ? (v > 0 ? '+' : '') + v.toFixed(1) + '%' : '—';
      const prov = `<details class="mt-1.5 text-[11px] text-zinc-500"><summary class="cursor-pointer hover:text-zinc-300">Price provenance</summary><div class="mt-1 leading-relaxed">Reference market value = KTC value; observed acquisition cost = what acquiring managers actually sent in the completed trades behind this read; market premium = applied published grade (runtime read is diagnostic); package consolidation and roster-specific utility are separate concepts, not additions to his individual market price. Estimator: ${Vault.escapeHtml((m.estimator && m.estimator.name) || 'upper-middle median')} (${Vault.escapeHtml((m.estimator && m.estimator.version) || 'market-data-runtime-v1')}). Population: ${m.n} completed trades where he was the main piece, ${Vault.escapeHtml(String(m.dateStart || '?'))}..${Vault.escapeHtml(String(m.dateEnd || '?'))} (${Number.isFinite(m.days) ? m.days : '?'}d), ${Vault.escapeHtml(m.like || 'format unknown')}${m.formatFallback ? ' (fallback tier)' : ' (exact format tier)'}; source mix KTC ${m.sourceMix ? m.sourceMix.ktc : '?'} / Sleeper ${m.sourceMix ? m.sourceMix.sleeper : '?'}. Empirical uncertainty: p25..p75 ${fmtP(m.low)}..${fmtP(m.high)}, p10..p90 ${fmtP(m.p10)}..${fmtP(m.p90)} (observed spread, not a confidence interval). Applied published grade ${fmtP(m.publishedPremium ?? m.premium)}${Number.isFinite(m.runtimePremium) ? `; runtime comparable read ${fmtP(m.runtimePremium)} (${fmtP((m.publishedPremium ?? m.premium) - m.runtimePremium)} difference)` : ''}. Runtime and published use different pool selection, median convention, risen/suppression filters and rounding; agreement is not correctness evidence. <a class="underline hover:text-zinc-300" href="how_we_grade.html">Pricing methods</a>.</div></details>`;
      box.innerHTML = shell(`
        <div class="flex items-baseline gap-3 flex-wrap mt-1">
          <span class="num text-[30px] text-zinc-100">${at(mp.adj)}${(Math.abs(m.premium) > MARKET_ADJ_CAP ? '+' : '')}</span>
          <span class="text-[13px] ${tone} cursor-help" title="${MARKET_PEER_TIP}">${marketPeerPhrase(mp)}</span><span class="text-[13px] text-zinc-500">KTC value ${fmtInt(r.value)}</span>
        </div>
        <div class="text-[12px] text-zinc-400 mt-1 leading-relaxed">Teams getting him paid ${read}, usually ${at(m.low)} to ${at(m.high)}. The price trade value uses: the median of every completed trade he headlined in your format over the last 45 days, counted the way trade value counts extra pieces; the range is from ${m.n} of those, in leagues like yours (${m.like}).</div>${prov}${liqLine}`);
    });
  }

  // A draft pick's card (2026-10-25): its price, its rank among picks and overall, and
  // its price over time (pick-value-history, same pricing as today).
  function renderPickCard(r) {
    const chart = r.windowedSeries.length >= 1 ? playerChart(r.windowedSeries, 'value', 0) : '<div class="text-[12px] text-zinc-400 py-6 text-center">No price history yet for this pick.</div>';
    const spread = r.ktcRaw != null && r.ktcRaw !== r.value;
    return `
      <div class="flex items-start justify-between gap-3 mb-4 pr-6">
        <div class="min-w-0">
          <div class="text-[20px] font-bold text-zinc-100">${Vault.escapeHtml(r.player)}</div>
          <div class="text-[12px] text-zinc-400 mt-1">Rookie draft pick · ${isSF ? 'Superflex' : '1QB'}</div>
        </div>
        <span class="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium border shrink-0 ${posColor(r.pos)}">PICK</span>
      </div>
      <div class="grid grid-cols-3 gap-2 text-center py-3 border-y border-white/10 mb-4">
        <div><div class="mono text-[15px] text-zinc-100">${fmtInt(r.value)}</div><div class="text-[11px] text-zinc-400 uppercase tracking-wider mt-0.5"><span data-term="value">Value</span></div></div>
        <div><div class="mono text-[15px] text-zinc-100">#${r.posRank} of ${r.posCount}</div><div class="text-[11px] text-zinc-400 uppercase tracking-wider mt-0.5">Among picks</div></div>
        <div><div class="mono text-[15px] text-zinc-100">#${r.overallRank}</div><div class="text-[11px] text-zinc-400 uppercase tracking-wider mt-0.5">Overall</div></div>
      </div>
      ${spread ? `<p class="text-[12px] text-zinc-400 mb-4 leading-relaxed">KTC lists this pick at ${fmtInt(r.ktcRaw)}. The Vault prices early and late picks as the mid pick times what managers really pay for the difference (projected draft spots hold only so often), the same price the Trade Calculator uses.</p>` : ''}
      <div class="text-[11px] text-zinc-400 uppercase tracking-wider mb-2">Value Over Time</div>
      ${chart}
    `;
  }

  // The PPG chart in a player's card is the only thing that reads the projected-stats history,
  // and it's 9MB, over half of what this page loaded (user, 2026-11-04). It loads with the
  // first card opened, then fills in every player's history and redraws that card.
  let statsLoad = null, cardOpen = null;
  function loadCardStats() {
    return (statsLoad ||= Vault.publicDataResponse('data/history/player-stats.json').then(res => (res.ok ? res.json() : null)).catch(() => null).then(stats => {
      if (!stats) { statsLoad = null; return; }
      allRows.forEach(r => {
        const byIdx = stats.players?.[r.norm];
        if (!byIdx) return;
        const at = new Map(r.trendSeries.map(pt => [pt.date, pt]));
        for (const [i, st] of Object.entries(byIdx)) {
          const date = stats.dates[+i], ppg = Vault.playerSeasonPpg(st, scoringSettings), pt = at.get(date);
          if (pt) pt.ppg = ppg;
          else r.trendSeries.push({ date, value: null, ppg, estimated: false });
        }
        r.trendSeries.sort((a, b) => a.date.localeCompare(b.date));
      });
      applyTrendWindow();
      if (cardOpen) drawCard(cardOpen);
    }));
  }

  // ---- The list every card reads ----
  async function build() {
    const [ktcData, projData, valueHistory, sleeperPlayers, playerHistory, pickHistory] = await Promise.all([
      Vault.fetchKtcValues(),
      Vault.fetchProjections(),
      Vault.fetchPlayerValueHistory(isSF, scoringSettings?.bonus_rec_te),
      Vault.fetchSleeperPlayers(),
      Vault.fetchPlayerHistory(),
      Vault.fetchPickValueHistory()
    ]);

    const ppgMap = Vault.buildProjectedPpgMapByName(projData, scoringSettings);

    const trendMap = buildTrendMap(valueHistory, isSF, scoringSettings);

    // Real per-season stats are stored RAW (data/player-history.json covers
    // every dynasty-relevant player, not just this league's roster) — scored to
    // THIS league's actual settings here, once, rather than trusting a number
    // baked in for a different league. Rank needs every player's score for that
    // season to be meaningful, so it's computed across the whole file, not
    // per-row.
    const seasonScored = new Map(); // "pid-year" -> {points, gp, posRank, overallRank}
    const seasonsByYear = new Map();
    Object.entries(playerHistory.players || {}).forEach(([pid, p]) => {
      Object.entries(p.seasons || {}).forEach(([year, stats]) => {
        if (!seasonsByYear.has(year)) seasonsByYear.set(year, []);
        seasonsByYear.get(year).push({ pid, pos: p.pos, points: Vault.scoreStats(stats, scoringSettings), gp: stats.gp || 0 });
      });
    });
    seasonsByYear.forEach((rows, year) => {
      [...rows].sort((a, b) => b.points - a.points).forEach((r, i) => { r.overallRank = i + 1; });
      ['QB', 'RB', 'WR', 'TE'].forEach(pos => {
        rows.filter(r => r.pos === pos).sort((a, b) => b.points - a.points).forEach((r, i) => { r.posRank = i + 1; });
      });
      rows.forEach(r => seasonScored.set(`${r.pid}-${year}`, r));
    });

    // VORP (Value Over Replacement Player) — see Vault.computeReplacementLevels.
    // Same leaguewide lineup-fill buildLeagueTeams uses, computed independently
    // here since this page never calls buildLeagueTeams (it works off the full
    // KTC universe, not one league's rosters).
    const starterSlots = rosterPositions.filter(s => !['BN', 'IR', 'TAXI'].includes(s));
    const replacementLevels = Vault.computeReplacementLevels(ktcData, ppgMap, starterSlots, teamCount);

    const valueField = (isSF ? 'sf' : 'oneQB') + Vault.ktcTepSuffix(scoringSettings?.bonus_rec_te);
    // Injured with no game projected the rest of the way: "Out", not the points he'd
    // score healthy (user, 2026-11-04). Backups with no weekly projection aren't hurt,
    // so an injury tag has to be there too, and a coach's decision isn't an injury. Empty out of season, so nobody reads Out.
    const weeksLeft = String(projData.season) === String(leagueObj?.season)
      ? Array.from({ length: Math.max(0, 18 - (projData.fromWeek || 1)) }, (_, i) => (projData.fromWeek || 1) + i) : [];
    // A healthy player Sleeper has in at most two of the weeks left, and under half of
    // them, is a backup: his PPG is a rate for a game or two, which puts backup QBs at the
    // top of a sort (user, 2026-11-04). Half keeps starters in when few weeks are left.
    // No weekly projection at all means none of the weeks left.
    const playerRole = pid => {
      if (!weeksLeft.length) return {};
      const sp = sleeperPlayers?.[pid];
      const a = { ...Vault.injuryOf(sp), ...Vault.availOf(projData.players?.[pid], sp, undefined, weeksLeft) };
      const gamesLeft = a.avail ? weeksLeft.filter(w => Vault.availableIn(a, w)).length : 0;
      if (a.injury && a.avail && !gamesLeft && !/coach/i.test(a.injuryPart)) return { out: Vault.injuryText(a, weeksLeft) };
      if (gamesLeft > 2 || gamesLeft >= weeksLeft.length / 2 || VAULT_CONFIG.SIDELINED_STATUSES.includes(a.injury)) return {};
      return { bench: true, gamesLeft };
    };
    const rows = ktcData.players.map(p => {
      const norm = Vault.normalizeName(p.name);
      const value = p[valueField];
      const healthyPpg = ppgMap.get(norm) ?? null;
      const pid = Vault.findSleeperId(sleeperPlayers, p.name, p.pos, TEAM_ALIAS[p.team] || p.team); // NFL experience, photo and history are Sleeper's
      const { out, bench, gamesLeft } = healthyPpg == null ? {} : playerRole(pid);
      const ppg = out || bench ? null : healthyPpg;
      const vorp = Vault.vorp(ppg, p.pos, replacementLevels);
      // Full history — trendValues/trendDelta/windowedSeries (what's actually
      // displayed) get derived from this by applyTrendWindow() below, since
      // they depend on the current trend-window toggle, not just the data.
      const trendSeries = trendMap.get(norm) || [];
      const sp = sleeperPlayers?.[pid];
      const yearsExp = sp?.years_exp ?? null;
      const start = +leagueObj?.settings?.playoff_week_start || 15, playoffWeeks = weeksLeft.filter(w => w >= start && w < start + 3);
      const projected = healthyPpg != null && playoffWeeks.length ? { ppg: healthyPpg, ...Vault.availOf(projData.players?.[pid], sp, undefined, weeksLeft) } : null;
      const playoff = projected ? Vault.weekPpgs(projected, playoffWeeks).map((pts, i) => ({ week: playoffWeeks[i], pts })) : null;
      const inj = sp?.injury_status ? { name: p.name, weeks: weeksLeft, ...Vault.injuryOf(sp), ...Vault.availOf(projData.players?.[pid], sp, undefined, weeksLeft) } : null;
      const rawSeasons = pid ? playerHistory.players?.[pid]?.seasons : null;
      let seasonHistory = null;
      if (rawSeasons) {
        seasonHistory = {};
        Object.keys(rawSeasons).forEach(year => {
          const s = seasonScored.get(`${pid}-${year}`);
          if (!s) return;
          seasonHistory[year] = { points: +s.points.toFixed(1), ppg: s.gp ? +(s.points / s.gp).toFixed(2) : 0, gp: s.gp, posRank: s.posRank, overallRank: s.overallRank };
        });
        if (!Object.keys(seasonHistory).length) seasonHistory = null;
      }
      return { player: p.name, norm, inj, playoff, pos: p.pos, team: sp?.team || TEAM_ALIAS[p.team] || p.team, age: p.age, value, ppg, vorp, replacementLevel: replacementLevels[p.pos] ?? null, trendSeries, yearsExp, seasonHistory, pid, out, bench, gamesLeft, weeksLeft: weeksLeft.length, healthyPpg };
    });

    // Draft picks, ranked among the players (2026-10-25, user: "i want picks to be
    // included in rankings"): every year, round and early/mid/late KTC prices, at the
    // price the Trade Calculator uses (Vault.buildKtcPickMap: early and late are the
    // mid pick times the spread managers really pay), with that price's history.
    const tepBonus = scoringSettings?.bonus_rec_te;
    const pickYears = [...new Set((ktcData.picks || []).map(p => p.season))].sort();
    const pickMap = Vault.buildKtcPickMap(ktcData, isSF, pickYears, tepBonus);
    const ordinal = n => n + (['th', 'st', 'nd', 'rd'][n] || 'th');
    const pickRows = [...pickMap].map(([key, value]) => {
      const [season, round, tier] = key.split('-'), raw = (ktcData.picks || []).find(p => `${p.season}-${p.round}-${p.slot}` === key);
      const trendSeries = (pickHistory.snapshots || []).map(s => ({ date: s.date, value: Vault.pickValueFromRow(s.picks, +season, +round, tier, isSF, tepBonus), ppg: null, estimated: !!s.estimated })).filter(p => Number.isFinite(p.value));
      return { player: `${season} ${tier[0].toUpperCase() + tier.slice(1)} ${ordinal(+round)}`, norm: `pick-${key}`, pos: 'PICK', team: '', age: null, value, ppg: null, vorp: null, trendSeries, isPick: true, ktcRaw: raw ? raw[valueField] : null };
    });

    allRows = [...rows.filter(r => r.value != null), ...pickRows];
    [...allRows].sort((a, b) => b.value - a.value).forEach((r, i) => { r.overallRank = i + 1; });
    applyTrendWindow();

    // Position rank — computed once here rather than per-render, since it only
    // depends on the full player pool, not the current filter/search/sort state.
    const byPos = new Map();
    allRows.forEach(r => { if (!byPos.has(r.pos)) byPos.set(r.pos, []); byPos.get(r.pos).push(r); });
    byPos.forEach(list => {
      list.sort((a, b) => b.value - a.value);
      list.forEach((r, i) => { r.posRank = i + 1; r.posCount = list.length; });
      const scored = list.filter(r => r.ppg > 0).sort((a, b) => b.ppg - a.ppg);
      scored.forEach((r, i) => { r.ppgRank = i + 1; r.ppgCount = scored.length; });
    });
    // Shared player analytics for every priced row (price-relative production,
    // market volatility/appreciation, trajectory, scarcity). Weekly distribution
    // fields fill in lazily from loadDistributions().
    allRows.forEach(r => { if (!r.isPick) refreshDerived(r); });

    return allRows;
  }
  // Lazily attach observed weekly scoring distributions for rankings analysis.
  // Loaded from the same static current-season file the player card uses; rows
  // keep null distribution fields when a player has no weekly rows.
  async function loadDistributions() {
    if (!leagueObj || !allRows.length) return allRows;
    const file = await loadWeekly();
    if (!file || !file.players) return allRows;
    const keys = file.keys || [];
    allRows.forEach(r => {
      if (r.isPick || !r.pid) return;
      const pl = file.players[String(r.pid)];
      if (!pl || !pl.w) return;
      const played = [], teamWeeks = new Set();
      Object.entries(pl.w).forEach(([week, arr]) => {
        const st = {}; keys.forEach((k, i) => { const v = arr[3 + i]; if (v) st[k] = v; });
        played.push({ week: +week, pts: Vault.scoreStats(st, scoringSettings), played: true });
        if (arr[0] && file.teams?.[arr[0]]) Object.keys(file.teams[arr[0]]).forEach(k => teamWeeks.add(k));
      });
      if (!played.length) return;
      r._weeklyPlayed = played;
      r._weeklyTeamGames = teamWeeks.size || null;
      refreshDerived(r);
    });
    applyTrendWindow();
    return allRows;
  }
  function load(cfg) {
    isSF = cfg.isSF; leagueObj = cfg.league; scoringSettings = cfg.scoring; rosterPositions = cfg.positions; teamCount = cfg.teams;
    return (loading = build());
  }
  // A page that isn't Rankings: read its league the way Rankings does.
  function ensure() {
    return loading ||= Vault.sleeperJson(`https://api.sleeper.app/v1/league/${Vault.getLeagueId()}`, 5).catch(() => null).then(league => {
      const ok = league && !league.error;
      return load({ league: ok ? league : null, isSF: ok ? Vault.isSuperflex(league) : true, scoring: ok ? league.scoring_settings || {} : {}, positions: ok ? league.roster_positions || [] : [], teams: ok ? league.total_rosters || 10 : 10 });
    }).catch(e => { loading = null; throw e; });
  }

  // ---- The layer ----
  let box = null, returnTo = null, wasLocked = false, leaving = false, cardView = 'profile';
  const body = () => box.querySelector('#playerCardBody');
  const isOpen = () => !!box && !box.classList.contains('hidden');
  // Phone profile card: the production card stays stacked on desktop; on phones the
  // summary opens first and the detailed Stats view is one named tap away.
  (function injectPhoneCss() {
    if (typeof document === 'undefined' || !document.getElementById || document.getElementById('pcPhoneCss')) return;
    const st = document.createElement('style');
    st.id = 'pcPhoneCss';
    st.textContent = `
.pc-action-stats,.pc-view-head{display:none}
@media(min-width:768px){.pc-profile-note{display:none!important}}
@media(max-width:767px){
  #playerCardBody{display:flex;flex-direction:column}
  #playerCardBody[data-pc-view="profile"] .pc-phone-detail{display:none!important}
  #playerCardBody[data-pc-view="stats"] :is(.pc-head,.pc-summary-stats,#pcHolder,.pc-actions,.pc-profile-note){display:none!important}
  #playerCardBody[data-pc-view="profile"] .pc-view-head{display:none!important}
  #playerCardBody[data-pc-view="stats"] .pc-view-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px}
  .pc-view-title{font-size:13px;font-weight:650;color:var(--v-text-2);min-width:0;overflow-wrap:anywhere;text-align:right}
  #playerCardBody .pc-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-bottom:12px}
  #playerCardBody .pc-actions>*{width:100%;justify-content:center;text-align:center;min-height:46px;font-size:12.5px;line-height:1.25;white-space:normal}
  #playerCardBody .pc-actions .pc-action-stats{display:inline-flex!important;grid-column:1/-1;order:-3;min-height:52px;background:var(--v-gold);color:var(--v-gold-ink);border-color:var(--v-gold);font-weight:750;font-size:14px}
  #playerCardBody .pc-actions .pc-action-stats:hover{background:var(--v-gold-hi);color:var(--v-gold-ink)}
  #playerCardBody .pc-actions .pc-action-main{order:-2;min-height:50px;border-color:var(--v-gold-line);color:var(--v-text);background:var(--v-gold-soft);font-weight:650}
  #playerCardBody .pc-actions .pc-action-main:hover{border-color:var(--v-gold-hi);color:var(--v-text)}
  #playerCardBody .pc-actions .pc-action-trade{order:-1}
  .pc-profile-note{margin:0 0 4px;font-size:12px;line-height:1.45;color:var(--v-text-3)}
  .pc-profile-note strong{color:var(--v-text-2);font-weight:650}
  #pcHolder{margin-bottom:8px}
  #pcHolder .vault-btn{min-height:40px}
  #playerCardClose{width:44px;height:44px;top:4px;right:4px}
  #playerCardBody > .pc-head{margin-bottom:12px;padding-bottom:12px}
  #pcHolder + .pc-actions{margin-top:2px}
  .pc-back-profile{min-height:44px;margin:0}
  #playerCardBody[data-pc-view="stats"] .pc-phone-detail{margin-bottom:14px}
}`;
    document.head.appendChild(st);
  })();
  function setCardView(view, focus = true) {
    if (!box || !isOpen()) return;
    const b = body();
    if (!b || !b.querySelector('.pc-actions')) return;
    cardView = view === 'stats' ? 'stats' : 'profile';
    b.setAttribute('data-pc-view', cardView);
    const scroller = box.firstElementChild;
    if (scroller) scroller.scrollTop = 0;
    if (focus) {
      const target = cardView === 'stats' ? b.querySelector('.pc-back-profile') : b.querySelector('[data-pc-view="stats"]');
      try { target?.focus({ preventScroll: true }); } catch {}
    }
  }
  function shell() {
    box = document.createElement('div');
    box.className = 'hidden fixed inset-0 z-[65] bg-black/70 backdrop-blur-sm flex items-center justify-center sm:p-4';
    box.innerHTML = `<div class="glass max-w-lg w-full p-6 relative h-[100dvh] sm:h-auto sm:max-h-[85vh] overflow-y-auto" role="dialog" aria-modal="true" aria-label="Player card">
        <button id="playerCardClose" aria-label="Close player card" class="absolute top-3 right-3 size-8 z-10 grid place-items-center rounded-lg text-zinc-400 hover:text-white text-[20px] leading-none">×</button>
        <div id="playerCardBody"></div>
      </div>`;
    document.body.append(box);
    box.querySelector('#playerCardClose').onclick = close;
    box.addEventListener('click', e => { if (e.target === box) close(); });
    // Capture, so Esc and Tab reach this card and not Trade Coach or a pop-up under it.
    document.addEventListener('keydown', e => {
      if (!isOpen()) return;
      if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); return close(); }
      if (e.key !== 'Tab') return;
      e.stopImmediatePropagation();
      const f = [...box.querySelectorAll('button, a[href], select, input, [tabindex="0"]')].filter(x => x.offsetParent);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }, true);
  }
  // Back closes the card, and only the card: it's a full-screen page on a phone (vault-core.js calls this first).
  Vault._cardPop = () => {
    if (leaving) { leaving = false; return true; }
    if (isOpen()) { hide(); return true; }
    return false;
  };
  function hide() {
    cardOpen = null;
    box.classList.add('hidden');
    if (!wasLocked) Vault.pageLock(false);
    if (returnTo && document.contains(returnTo)) returnTo.focus({ preventScroll: true });
    returnTo = null;
  }
  function close() { if (!isOpen()) return; hide(); leaving = true; window.history.back(); }
  function show() {
    if (!box) shell();
    if (isOpen()) return;
    returnTo = document.activeElement;
    wasLocked = document.documentElement.classList.contains('overflow-hidden');
    if (!wasLocked) Vault.pageLock(true);
    box.classList.remove('hidden');
    window.history.pushState({ vaultCard: true }, '');
    box.querySelector('#playerCardClose').focus({ preventScroll: true });
  }
  function drawCard(r) {
    body().innerHTML = r.isPick ? renderPickCard(r) : renderPlayerCard(r);
    body().setAttribute('data-pc-view', r.isPick ? 'profile' : cardView);
    box.firstElementChild.scrollTop = 0;
    if (!r.isPick) { renderPlayerMarket(r); renderWeekly(r); renderHolder(r); renderEvidence(r); if (r.pid) renderMoves(r.pid); }
  }
  async function open(norm, name = '') {
    cardView = 'profile';
    show();
    const want = norm;
    cardOpen = want;
    body().innerHTML = '<div class="text-[13px] text-zinc-400 py-16 text-center">Loading the player card…</div>';
    try {
      await ensure();
    } catch {
      if (cardOpen === want) body().innerHTML = '<div class="text-[13px] text-zinc-400 py-16 text-center">The player card couldn\'t load. Try again in a moment.</div>';
      return;
    }
    if (cardOpen !== want) return; // closed, or another card opened meanwhile
    const r = allRows.find(x => x.norm === norm);
    if (!r) {
      body().innerHTML = `<div class="text-[13px] text-zinc-400 py-16 text-center">${Vault.escapeHtml(name || 'This player')} isn't in KTC's rankings, so there's no card yet.</div>`;
      return;
    }
    cardOpen = r;
    drawCard(r);
    if (!r.isPick) loadCardStats();
  }
  // The team card: the standing, the shape of the roster, and where to go next (user, 2026-11-05).
  let teamsLoad = null;
  const leagueTeams = () => (typeof teams !== 'undefined' && teams?.length && teams[0].plist ? Promise.resolve(teams)
    : (teamsLoad ||= Vault.buildLeagueTeams(Vault.getLeagueId()).then(b => b.teams).catch(e => { teamsLoad = null; throw e; })));
  function teamCardHtml(t, all) {
    const rank = all.filter(x => x.overall > t.overall).length + 1, ppg = [...all].sort((a, b) => b.opt - a.opt).indexOf(t) + 1, p = t.projected;
    const stat = (v, label) => `<div><div class="mono text-[15px] text-zinc-100">${v}</div><div class="text-[11px] text-zinc-400 uppercase tracking-wider mt-0.5">${label}</div></div>`;
    const pct = v => (v == null ? '—' : `${v > 0 && v < 1 ? '<1' : v > 99 && v < 100 ? '>99' : Math.round(v)}%`);
    const needs = Vault.positionalProfile(t, all).needs.map(x => x.toUpperCase());
    const best = [...t.plist].sort((a, b) => b.value - a.value).slice(0, 6);
    const link = (href, text) => `<a href="${href}" class="text-[12px] px-3 py-1.5 rounded-lg border border-white/10 text-zinc-300 hover:text-white hover:border-white/25">${text}</a>`;
    const rec = t.record ? `${t.record.wins}-${t.record.losses}${t.record.ties ? `-${t.record.ties}` : ''}` : '';
    return `<div class="pr-8 mb-4"><div class="text-[20px] font-bold text-zinc-100 truncate">${Vault.escapeHtml(t.teamName)}</div>
        <div class="text-[12px] text-zinc-400 mt-1">${[rec, Vault.MODE_LABEL[Vault.teamMode(t)], needs.length ? `Thin at ${needs.join(', ')}` : ''].filter(Boolean).join(' • ')}</div></div>
      <div class="flex flex-wrap gap-2 mb-4">${link(`${Vault.linkTo('team-analyzer.html')}&team=${t.rosterId}`, 'Open team')}${link(`${Vault.linkTo('managers.html')}&team=${t.rosterId}`, 'Manager record')}${link(`${Vault.linkTo('trade_grades.html')}&team=${t.rosterId}`, 'Trade grades')}${link(`${Vault.linkTo('trade.html')}&coach=team&with=${t.rosterId}`, 'Start a trade')}</div>
      <div class="grid grid-cols-4 gap-2 text-center py-3 border-y border-white/10 mb-4">${stat(`#${rank}`, Vault.term('overall', 'Value'))}${stat(t.opt ? t.opt.toFixed(1) : '—', Vault.term('lineupPpg', `Lineup #${ppg}`))}${stat(pct(p?.playoffPct ?? t.playoffPct), Vault.term('playoffs', 'Playoffs'))}${stat(pct(p?.championshipPct), Vault.term('title', 'Title'))}</div>
      <div class="text-[11px] text-zinc-400 uppercase tracking-wider mb-2">Most valuable players</div>
      <div class="space-y-1.5 text-[13px]">${best.map(a => `<div class="flex items-baseline justify-between gap-3"><span class="min-w-0 text-zinc-200">${Vault.playerLink(a.name)} <span class="text-[12px] text-zinc-500">${Vault.posMeta(a)}</span></span><span class="mono text-zinc-400">${fmtInt(a.value)}</span></div>`).join('')}</div>`;
  }
  async function openTeam(id) {
    show();
    const want = `team-${id}`;
    cardOpen = want;
    body().innerHTML = '<div class="text-[13px] text-zinc-400 py-16 text-center">Loading the team…</div>';
    try {
      const all = await leagueTeams(), t = all.find(x => String(x.rosterId) === String(id));
      if (cardOpen === want && t) { body().innerHTML = teamCardHtml(t, all); box.firstElementChild.scrollTop = 0; }
    } catch {
      if (cardOpen === want) body().innerHTML = '<div class="text-[13px] text-zinc-400 py-16 text-center">The team card couldn\'t load. Try again in a moment.</div>';
    }
  }
  document.addEventListener('click', e => {
    const b = e.target.closest?.('[data-card-watch]');
    if (b) b.textContent = Vault.toggleWatch(b.dataset.cardWatch) ? '★ Watching' : '☆ Watch';
  });
  document.addEventListener('click', e => {
    const b = e.target.closest?.('#playerCardBody [data-pc-view]');
    if (!b || !isOpen()) return;
    e.preventDefault();
    setCardView(b.dataset.pcView);
  });
  // Capture, because a name often sits in a row that does something else when clicked.
  document.addEventListener('click', e => {
    const el = e.target.closest?.('[data-player], [data-team]');
    if (!el) return;
    e.preventDefault();
    e.stopPropagation();
    if (el.dataset.team) openTeam(el.dataset.team);
    else open(Vault.normalizeName(el.dataset.player), el.dataset.player);
  }, true);

  /* Search any player or team from any page: Ctrl+K, or the nav's search button (user's list,
     2026-11-05). A result is a [data-player] or [data-team] button, so it opens the card over this. */
  let searchList = null;
  async function loadSearch() {
    if (searchList) return searchList;
    const ktc = await Vault.fetchKtcValues();
    const id = Vault.getLeagueId(), url = what => `https://api.sleeper.app/v1/league/${id}/${what}`;
    const [rosters, users] = id ? await Promise.all([Vault.sleeperJson(url('rosters'), 5), Vault.sleeperJson(url('users'), 5)]).catch(() => [[], []]) : [[], []];
    const teams = rosters.map(r => ({ team: r.roster_id, name: Vault.teamLabel(users.find(u => u.user_id === r.owner_id), r.roster_id) }));
    const sf = !leagueObj || Vault.isSuperflex(leagueObj);
    return (searchList = [...teams, ...ktc.players.map(p => ({ name: p.name, pos: p.pos, nfl: p.team, age: p.age, value: sf ? p.sf : p.oneQB }))]);
  }
  function searchRows(q) {
    const words = Vault.normalizeName(q).split(' ').filter(Boolean);
    if (!words.length) return '<div class="text-[13px] text-zinc-500 py-3">Type a player or a team.</div>';
    const hits = searchList.filter(x => { const n = Vault.normalizeName(x.name); return words.every(w => n.includes(w)); })
      .sort((a, b) => (b.team ? 1e6 : b.value || 0) - (a.team ? 1e6 : a.value || 0)).slice(0, 8);
    if (!hits.length) return '<div class="text-[13px] text-zinc-500 py-3">No player or team matches that.</div>';
    return hits.map(x => `<button type="button" ${x.team ? `data-team="${x.team}"` : `data-player="${Vault.escapeHtml(x.name)}"`} class="w-full flex items-baseline justify-between gap-3 text-left px-2 py-2.5 rounded-lg hover:bg-white/5 focus:bg-white/5 outline-none">
        <span class="text-[14px] text-zinc-100 truncate min-w-0">${Vault.escapeHtml(x.name)}</span><span class="text-[12px] text-zinc-500 whitespace-nowrap">${x.team ? 'Team' : [x.pos, x.nfl, x.age ? Math.floor(x.age) : ''].filter(Boolean).join(' · ')}</span></button>`).join('');
  }
  async function openSearch() {
    Vault.popup({ title: 'Find a player or team', html: `<input id="vaultSearch" type="search" autocomplete="off" aria-label="Player or team" placeholder="Name…" class="w-full rounded-lg bg-black/40 border border-white/10 px-3 py-2.5 mb-3 text-[16px] text-zinc-100"><div id="vaultSearchHits"></div>` });
    const input = document.getElementById('vaultSearch'), hits = document.getElementById('vaultSearchHits');
    input.focus();
    try { await loadSearch(); } catch { hits.innerHTML = `<div class="text-[13px] text-zinc-400 py-3">${Vault.escapeHtml(Vault.loadError(new TypeError()))}</div>`; return; }
    const draw = () => { hits.innerHTML = searchRows(input.value); };
    input.oninput = draw;
    input.onkeydown = e => { if (e.key === 'Enter') hits.querySelector('button')?.click(); if (e.key === 'ArrowDown') { e.preventDefault(); hits.querySelector('button')?.focus(); } };
    hits.onkeydown = e => {
      const list = [...hits.querySelectorAll('button')], i = list.indexOf(document.activeElement);
      if (e.key === 'ArrowDown' && list[i + 1]) { e.preventDefault(); list[i + 1].focus(); }
      if (e.key === 'ArrowUp') { e.preventDefault(); (list[i - 1] || input).focus(); }
    };
    draw();
  }
  document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearch(); } });
  document.addEventListener('click', e => { if (e.target.closest?.('#vnSearch')) openSearch(); });
  window.PlayerCard = { load, loadDistributions, open, outTip, dismiss() { if (box && isOpen()) hide(); }, setWindow(days) { trendWindowDays = days; applyTrendWindow(); } };
})();
