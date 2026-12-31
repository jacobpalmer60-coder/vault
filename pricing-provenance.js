/* Vault 5.0 additive pricing-provenance disclosure.
   This module changes no prices, premiums, package curves, grading weights or Vault Values.
   It separates five pricing concepts and exposes the population, sample, date window,
   fallback, estimator version and empirical uncertainty behind a market read. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.VaultPricingProvenance = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const VERSION = 'vault50-pricing-provenance-v1';
  const ESTIMATOR_VERSION = 'vault50-runtime-market-read-v1';
  const CONCEPTS = [
    { id: 'referenceMarketValue', label: 'Reference market value', definition: 'KTC listed value (the reference scale), before Vault premiums, package consolidation or roster fit.' },
    { id: 'observedAcquisitionCost', label: 'Observed acquisition cost', definition: 'What the acquiring manager actually sent in a completed trade (additive KTC side value). It is observed only in completed trades, never invented for a hypothetical proposal.' },
    { id: 'marketPremium', label: 'Market premium', definition: 'The applied per-asset percent over or under reference market value, and its value adjustment. The published grade is the applied headline where loaded; the runtime comparable median is separate diagnostic evidence.' },
    { id: 'packageConsolidationAdjustment', label: 'Package consolidation adjustment', definition: 'The difference between the official package-curve value and the additive market-premium-adjusted value. It is a side-level package effect, not an individual player price or a realized profit.' },
    { id: 'rosterSpecificUtility', label: 'Roster-specific utility', definition: 'Strategic value to this roster and format (lineup, depth, future, capital, youth). It is not a market price and is not included in Vault VBA price.' }
  ];
  const RUNTIME_VS_PUBLISHED_REASONS = [
    'Pool selection: publisher uses the same-TEP main pool when it has at least 10 comps, else all main comps; runtime uses the league-format tier ladder (narrow tiers need 10, the final QB fallback needs 5).',
    'Median convention: runtime uses upper-middle nearest-rank q=0.5; publisher uses lower-middle floor((n-1)/2).',
    'Filters: publisher suppresses a read when current KTC is >= 1.2x the pool lower-median trade-date KTC (risen filter) and when |premium| < 0.5pp; runtime has no risen filter or 0.5pp suppression.',
    'Rounding: the publisher stores grades to 0.1pp; runtime keeps the raw read.'
  ];
  const isNum = v => typeof v === 'number' && Number.isFinite(v);
  const escDefault = x => String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const round = (v, d = 2) => isNum(v) ? Math.round(v * 10 ** d) / 10 ** d : null;
  const pctText = v => isNum(v) ? (v > 0 ? '+' : '') + v.toFixed(1) + '%' : '—';

  function conceptValues(audit, ctx = {}) {
    const sides = {};
    for (const side of ['A', 'B']) {
      const listed = isNum(audit?.listed?.['value' + side]) ? audit.listed['value' + side] : null;
      const additive = isNum(audit?.additive?.['value' + side]) ? audit.additive['value' + side] : null;
      const packaged = isNum(audit?.package?.['value' + side]) ? audit.package['value' + side] : null;
      const market = isNum(audit?.market?.['value' + side]) ? audit.market['value' + side] : null;
      const premiumAdj = isNum(listed) && isNum(additive) ? additive - listed : null;
      const packageAdj = isNum(additive) && isNum(packaged) ? packaged - additive : null;
      const acquisitionRaw = ctx.acquisition && ctx.acquisition[side];
      const acquisition = isNum(acquisitionRaw) ? { value: acquisitionRaw, source: ctx.acquisitionSource || 'completed trade record' }
        : acquisitionRaw && isNum(acquisitionRaw.value) ? { value: acquisitionRaw.value, source: acquisitionRaw.source || 'completed trade record' }
        : { value: null, status: 'not-observed', note: 'Hypothetical proposal: observed acquisition cost exists only for completed trades. Comparable completed trades are listed under each asset.' };
      const utilityRaw = ctx.utility && ctx.utility[side];
      const utility = utilityRaw && typeof utilityRaw === 'object' && !Array.isArray(utilityRaw)
        ? { value: isNum(utilityRaw.value) ? utilityRaw.value : null, status: utilityRaw.status || 'reported', source: utilityRaw.source || 'strategic assessment', note: utilityRaw.note || 'Roster-specific utility is reported separately and is not a market price.' }
        : isNum(utilityRaw) ? { value: utilityRaw, status: 'reported', source: 'strategic assessment', note: 'Roster-specific utility is reported separately and is not a market price.' }
        : { value: null, status: 'not-a-price', note: 'Roster-specific utility is reported separately in Trade Calculator analysis; it is not included in market price.' };
      sides[side] = {
        referenceMarketValue: isNum(listed) ? { value: listed, basis: 'KTC listed value sum (reference scale)', priced: audit?.listed?.priced === true }
          : { value: null, status: 'not-priced', note: 'One or more assets lacks a positive KTC reference value.' },
        observedAcquisitionCost: acquisition,
        marketPremium: isNum(premiumAdj) ? {
          valueAdjustment: round(premiumAdj, 2),
          percentOfReference: listed > 0 ? round(100 * premiumAdj / listed, 3) : null,
          valueBeforePackage: additive,
          basis: 'additive market-premium-adjusted sum minus KTC listed sum'
        } : { valueAdjustment: null, status: 'not-priced', note: 'Withheld when the reference or premium-adjusted side is incomplete.' },
        packageConsolidationAdjustment: isNum(packageAdj) ? {
          valueAdjustment: round(packageAdj, 2),
          percentOfAdditive: additive > 0 ? round(100 * packageAdj / additive, 3) : null,
          officialPackageValue: packaged,
          additiveValue: additive,
          marketValueAlias: market,
          basis: 'official package-curve value minus additive market-premium-adjusted value; side-level only'
        } : { valueAdjustment: null, status: 'not-priced', note: 'Withheld when additive or official package values are missing.' },
        rosterSpecificUtility: utility
      };
    }
    return sides;
  }

  function readSummary(asset, ctx = {}) {
    const Vault = ctx.Vault;
    const key = Vault && typeof Vault.gradeKey === 'function' ? Vault.gradeKey(asset)
      : asset && asset.type === 'pick' ? (asset.season && asset.round ? `k:${asset.season}-${asset.round}` : '')
      : asset && asset.name ? 'n:' + String(asset.name).toLowerCase() : '';
    const ref = asset && isNum(asset.ktcPrice) ? asset.ktcPrice : asset && isNum(asset.value) ? asset.value : null;
    const gradeAvailable = !!(Vault && Vault._gradeMarket);
    const appliedPct = gradeAvailable ? (Vault.gradeMarketPct(asset) || 0) : null;
    let read = null, runtimeStatus = 'unavailable';
    if (ctx.marketReady && typeof ctx.marketValue === 'function' && key) {
      try {
        read = ctx.marketValue(ctx.league, key);
        if (read && read.like) runtimeStatus = 'loaded';
        else runtimeStatus = 'below-threshold';
      } catch (e) { read = null; runtimeStatus = 'unavailable'; }
    } else if (ctx.marketReady === false) runtimeStatus = 'runtime-not-loaded';
    const runtimePct = read && read.like && isNum(read.premium) ? read.premium : null;
    const population = read && read.like ? {
      description: read.populationDescription || `${read.n} completed trades in ${read.like}`,
      sampleSize: read.sampleSize ?? read.n ?? null,
      dateWindow: { start: read.dateStart || null, end: read.dateEnd || null, days: read.days ?? null },
      formatTier: read.formatTier || read.like || null,
      formatFallback: read.formatFallback === true,
      formatTierIndex: read.formatTierIndex ?? null,
      thresholdUsed: read.thresholdUsed ?? null,
      sourceMix: read.sourceMix || null,
      asOf: read.asOf || null,
      feedWindow: read.feedWindow || null
    } : null;
    const uncertainty = read && read.like ? {
      method: read.uncertainty?.method || 'empirical quantile spread of comparable-trade premiums (not a confidence interval)',
      n: read.uncertainty?.n ?? read.n ?? null,
      low: read.uncertainty?.low ?? read.low ?? null,
      high: read.uncertainty?.high ?? read.high ?? null,
      p10: read.uncertainty?.p10 ?? read.p10 ?? null,
      p90: read.uncertainty?.p90 ?? read.p90 ?? null,
      iqr: read.uncertainty?.iqr ?? null,
      min: read.uncertainty?.min ?? null,
      max: read.uncertainty?.max ?? null
    } : null;
    return {
      key,
      name: asset?.name || key || 'Unknown asset',
      type: asset?.type || (key.startsWith('k:') ? 'pick' : 'player'),
      pos: asset?.pos || (key.startsWith('k:') ? 'Pick' : null),
      referenceMarketValue: isNum(ref) ? { value: ref, basis: 'KTC listed value (reference scale)' } : { value: null, status: 'not-priced' },
      observedAcquisitionCost: ctx.observedAcquisition && ctx.observedAcquisition[key] != null
        ? { value: ctx.observedAcquisition[key].value ?? ctx.observedAcquisition[key], source: ctx.observedAcquisition[key].source || 'completed trade record' }
        : { value: null, status: 'not-observed', note: 'Observed only in completed trades; this hypothetical asset has no realized acquisition cost.' },
      marketPremium: {
        appliedPct,
        appliedValueAdjustment: isNum(ref) && isNum(appliedPct) ? round(ref * appliedPct / 100, 2) : null,
        publishedPct: gradeAvailable ? (Vault.gradeMarketPct(asset) || 0) : null,
        runtimePct: isNum(runtimePct) ? round(runtimePct, 3) : null,
        publishedVsRuntimePp: isNum(runtimePct) && gradeAvailable ? round((Vault.gradeMarketPct(asset) || 0) - runtimePct, 3) : null,
        basis: gradeAvailable ? 'applied: published grade table (data/grade-values.json); runtime read is diagnostic' : 'KTC fallback: no published grade table loaded; runtime read unavailable for official math'
      },
      packageConsolidationAdjustment: { value: null, status: 'side-level-only', note: 'Package consolidation is computed for the whole side, not assigned to one asset.' },
      rosterSpecificUtility: { value: null, status: 'not-a-price', note: 'Roster-specific utility is reported separately and is not a market price.' },
      provenance: {
        estimatorVersion: read?.estimator?.version || ESTIMATOR_VERSION,
        estimator: read?.estimator || { name: 'upper-middle median (nearest-rank q=0.5)', version: ESTIMATOR_VERSION, thresholds: { minimum: 5, narrow: 10 }, cap: 'none' },
        runtimeReadStatus: runtimeStatus,
        unavailableReason: runtimeStatus === 'below-threshold' ? (read?.unavailableReason || 'comparable pool below threshold') : runtimeStatus === 'runtime-not-loaded' ? 'Runtime comparable pool is loaded on demand in the Trade Calculator.' : null,
        population,
        uncertainty,
        publishedRule: 'Published grade table: same-TEP main pool when count>=10 else all main comps; lower-middle median; current KTC >= 1.2x pool lower-median KTC suppresses to KTC; |premium|<0.5pp suppressed; rounded 0.1pp.',
        runtimeVsPublishedReasons: RUNTIME_VS_PUBLISHED_REASONS.slice()
      }
    };
  }

  function attach(audit, ctx = {}) {
    if (!audit || typeof audit !== 'object') return audit;
    const assets = [];
    for (const side of ['A', 'B']) {
      for (const asset of (side === 'A' ? ctx.sendA : ctx.sendB) || []) assets.push({ side, asset });
    }
    const assetRows = assets.map(({ side, asset }) => ({ side, ...readSummary(asset, ctx) }));
    const compared = assetRows.filter(a => a.marketPremium.publishedPct != null && a.marketPremium.runtimePct != null);
    const provenance = {
      version: VERSION,
      estimatorVersion: ESTIMATOR_VERSION,
      generatedBy: 'pricing-provenance.js (additive; no formula or weight change)',
      concepts: CONCEPTS.slice(),
      sides: conceptValues(audit, ctx),
      assets: assetRows,
      runtimeVsPublished: {
        available: compared.length > 0,
        comparedAssets: compared.length,
        differingOver0_5Pp: compared.filter(a => Math.abs(a.marketPremium.publishedVsRuntimePp) > 0.5).length,
        differingOver1Pp: compared.filter(a => Math.abs(a.marketPremium.publishedVsRuntimePp) > 1).length,
        maxAbsDifferencePp: compared.length ? round(Math.max(...compared.map(a => Math.abs(a.marketPremium.publishedVsRuntimePp))), 2) : null,
        publishedRule: 'Publisher data/grade-values.json uses same-TEP main pool (>=10 else all main), lower-middle median, risen filter (current KTC >= 1.2x lower-median), |premium|<0.5 suppression and 0.1pp rounding.',
        explanation: 'Runtime and published files use different pools, medians, filters and rounding. Vault VBA applies the published grade where its table is loaded; the runtime comparable read is disclosed as separate diagnostic provenance. No formula, weight or official value was changed.',
        reasons: RUNTIME_VS_PUBLISHED_REASONS.slice(),
        note: 'Agreement or disagreement between these reads is not evidence that either is correct or predictive.'
      },
      note: 'Reference market value, observed acquisition cost, market premium, package consolidation and roster-specific utility answer different questions; this disclosure does not change them.'
    };
    audit.provenance = provenance;
    return audit;
  }

  function html(prov, esc) {
    if (!prov || prov.version !== VERSION) return '';
    const e = typeof esc === 'function' ? esc : escDefault;
    const money = v => isNum(v) ? Math.round(v).toLocaleString('en-US') : '—';
    const signedMoney = v => isNum(v) ? (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(Math.round(v)).toLocaleString('en-US') : '—';
    const premiumCell = c => isNum(c?.valueAdjustment) ? `${signedMoney(c.valueAdjustment)} (${pctText(c.percentOfReference)})` : '—';
    const packageCell = c => isNum(c?.valueAdjustment) ? `${signedMoney(c.valueAdjustment)} (${pctText(c.percentOfAdditive)})` : '—';
    const sideRows = ['A', 'B'].map(side => {
      const c = prov.sides?.[side] || {};
      const acq = c.observedAcquisitionCost || {}, util = c.rosterSpecificUtility || {};
      return `<tr><th scope="row" class="text-left font-normal text-zinc-300 py-1 pr-2">${side} sends</th>` +
        `<td class="text-right tabular-nums py-1 px-1">${money(c.referenceMarketValue?.value)}</td>` +
        `<td class="text-right tabular-nums py-1 px-1">${acq.value != null ? money(acq.value) : 'not observed'}</td>` +
        `<td class="text-right tabular-nums py-1 px-1">${premiumCell(c.marketPremium)}</td>` +
        `<td class="text-right tabular-nums py-1 px-1">${packageCell(c.packageConsolidationAdjustment)}</td>` +
        `<td class="text-right tabular-nums py-1 px-1">${util.value != null ? e(String(util.value)) : 'separate'}</td></tr>`;
    }).join('');
    const assetRows = (prov.assets || []).map(a => {
      const p = a.marketPremium || {}, pr = a.provenance || {}, pop = pr.population, u = pr.uncertainty;
      const estimatorLabel = `${pr.estimator?.name || 'upper-middle median'} (${pr.estimatorVersion || ''})`;
      const population = pop
        ? `${e(pop.description)} · estimator ${e(estimatorLabel)} · sample n=${e(String(pop.sampleSize))} · dates ${e(pop.dateWindow?.start || '?')}..${e(pop.dateWindow?.end || '?')} (${e(String(pop.dateWindow?.days ?? '?'))}d) · tier ${e(pop.formatTier || '?')}${pop.formatFallback ? ' (fallback tier)' : ' (exact format tier)'} · source mix KTC ${e(String(pop.sourceMix?.ktc ?? '?'))} / Sleeper ${e(String(pop.sourceMix?.sleeper ?? '?'))}`
        : `Runtime comparable read: ${e(pr.unavailableReason || pr.runtimeReadStatus || 'unavailable')} · estimator ${e(estimatorLabel)}`;
      const uncertainty = u ? `Empirical range p25..p75 ${pctText(u.low)}..${pctText(u.high)}; p10..p90 ${pctText(u.p10)}..${pctText(u.p90)}; n=${e(String(u.n))} (${e(u.method || '')})` : 'No empirical range available without a comparable pool.';
      return `<li class="mt-1"><strong>${e(a.name)}</strong> (${e(a.side)} sends, ${e(a.type)}${a.pos ? ', ' + e(a.pos) : ''}): reference KTC ${money(a.referenceMarketValue?.value)}; applied market premium ${p.appliedPct == null ? 'not loaded' : pctText(p.appliedPct)}` +
        (p.publishedPct != null && p.runtimePct != null ? `; published ${pctText(p.publishedPct)} vs runtime ${pctText(p.runtimePct)} (${pctText(p.publishedVsRuntimePp)} difference)` : '') +
        `.<br><span class="text-zinc-500">${population}<br>${uncertainty}</span></li>`;
    }).join('');
    const rvp = prov.runtimeVsPublished || {};
    const reasons = (rvp.reasons || []).map(r => `<li>${e(r)}</li>`).join('');
    return `<div data-pricing-provenance="v1" data-provenance-status="${e((prov.assets || []).some(a => a.provenance?.runtimeReadStatus === 'loaded') ? 'runtime-loaded' : 'runtime-not-loaded')}" class="mt-2 border-t border-white/10 pt-2 text-[12px] text-zinc-400">` +
      `<div class="font-medium text-zinc-200">Pricing provenance · ${e(prov.version)}</div>` +
      `<p class="mt-1 leading-relaxed">${e(prov.note || '')}</p>` +
      `<div class="mt-2 overflow-x-auto"><table class="w-full text-[11px]"><thead><tr><th class="text-left font-normal">Concept</th><th class="text-right font-normal px-1">Reference market value</th><th class="text-right font-normal px-1">Observed acquisition cost</th><th class="text-right font-normal px-1">Market premium</th><th class="text-right font-normal px-1">Package consolidation</th><th class="text-right font-normal px-1">Roster-specific utility</th></tr></thead><tbody>${sideRows}</tbody></table></div>` +
      `<details class="mt-2"><summary class="cursor-pointer text-zinc-300">Per-asset comparable population, uncertainty and published-vs-runtime provenance</summary><ul class="mt-1 pl-4 list-disc leading-relaxed">${assetRows || '<li>No priced assets.</li>'}</ul>` +
      `<p class="mt-1 text-zinc-500">Reference market value = KTC listed value. Observed acquisition cost = what managers actually sent in completed trades (not estimated for a hypothetical). Market premium = applied published grade adjustment (runtime read is diagnostic). Package consolidation = side-level official package curve minus additive premium-adjusted value. Roster-specific utility = separate strategic assessment, never a dollar price. Package adjustment is not an increase in an individual player's value.</p></details>` +
      `<details class="mt-2"><summary class="cursor-pointer text-zinc-300">Runtime versus published pricing differences</summary><p class="mt-1 leading-relaxed">${e(rvp.explanation || '')}</p><p class="mt-1 text-zinc-500">${e(rvp.publishedRule || '')}</p><ul class="mt-1 pl-4 list-disc leading-relaxed">${reasons}</ul>` +
      (rvp.comparedAssets ? `<p class="mt-1">Compared assets here: ${e(String(rvp.comparedAssets))}; differing >0.5pp: ${e(String(rvp.differingOver0_5Pp))}; >1pp: ${e(String(rvp.differingOver1Pp))}; max |difference| ${e(String(rvp.maxAbsDifferencePp ?? '—'))}pp. Agreement or disagreement is not correctness evidence.</p>` : '') +
      `</details></div>`;
  }

  return { VERSION, ESTIMATOR_VERSION, CONCEPTS, RUNTIME_VS_PUBLISHED_REASONS, conceptValues, attach, html };
});
