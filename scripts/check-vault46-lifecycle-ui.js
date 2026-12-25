#!/usr/bin/env node
'use strict';
/* Vault 4.6 asset-lifecycle branching visualization check.
   Deterministic Node check (no network, no browser). Loads asset-lifecycle.js in a vm,
   renders the stored League of Gold / Skat Pack receipt and a synthetic live-model
   fixture, and asserts branch, package, price, production, unresolved-rights,
   evidence-classification, safety and unknown-value behavior. Writes
   docs/audit/vault46/lifecycle-branching.json.
   Run: node scripts/check-vault46-lifecycle-ui.js */
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const C = require(path.join(ROOT, 'vault-contracts.js'));
const receipt = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/market-history/asset-lifecycle-gold.json'), 'utf8'));
const source = fs.readFileSync(path.join(ROOT, 'asset-lifecycle.js'), 'utf8');
const ctx = { VaultContracts: C, console };
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(source, ctx, { filename: 'asset-lifecycle.js' });
const AL = ctx.AssetLifecycle;
let passed = 0, failed = 0; const failures = [], checks = [];
function ok(cond, name) { checks.push(name); if (cond) passed++; else { failed++; failures.push(name); } }
function textOf(html) { return String(html).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(); }
const clone = () => JSON.parse(JSON.stringify(receipt));

ok(AL && typeof AL.renderBranchingHtml === 'function' && typeof AL.renderManagerBranchingHtml === 'function' && typeof AL.buildBranchGraph === 'function', 'branching renderer is exported by asset-lifecycle.js');

/* ---------- Stored Skat Pack / League of Gold receipt ---------- */
const graph = AL.buildBranchGraph(receipt);
ok(graph && graph.source === 'receipt', 'receipt graph source is receipt');
ok(graph && graph.assets.length === 5, 'receipt graph has 5 benchmark assets');
ok(graph && graph.assets.map(a => a.label).join(',') === 'Goff,Allen,Rice,Gainwell,Charbonnet', 'benchmark asset order is Goff, Allen, Rice, Gainwell, Charbonnet');
ok(graph && graph.packages.length === 3, 'receipt graph has 3 shared trade packages');
ok(graph && graph.unresolved.length === 11, 'receipt graph has 11 unresolved future picks');
ok(graph && graph.assets.reduce((n, a) => n + a.spells.length, 0) === 12, 'receipt graph has 12 ownership spells');
ok(graph && graph.packages.some(p => p.kind === 'join') && graph.packages.some(p => p.kind === 'bundle'), 'packages classify branch join and multi-asset bundle');
const html = AL.renderBranchingHtml(receipt, { open: true });
const text = textOf(html);
ok(html.includes('data-lifecycle-branching="1"') && html.includes('data-branch-source="receipt"'), 'receipt output has branching data attributes');
ok(html.includes('data-branch-counts="assets:5,spells:12,packages:3,unresolved:11"'), 'summary counts attribute matches receipt graph');
for (const label of ['Goff', 'Allen', 'Rice', 'Gainwell', 'Charbonnet']) {
  ok(html.includes(`data-branch-asset="player:${ { Goff: 3163, Allen: 13405, Rice: 10229, Gainwell: 7567, Charbonnet: 9753 }[label] }"`) && html.includes(`data-branch-label="${label}"`), `asset lane exists for ${label}`);
  ok(text.includes(label), `asset name appears for ${label}`);
}
ok((html.match(/data-branch-node=/g) || []).length === 12, '12 spell nodes are rendered');
ok((html.match(/data-branch-package=/g) || []).length === 3, '3 shared package cards are rendered');
ok((html.match(/data-branch-package="1376499959444049920" data-package-kind="join"/g) || []).length === 1, 'Goff+Allen -> Rice package is rendered as a branch join');
ok((html.match(/data-branch-package="1435045049179045888" data-package-kind="bundle"/g) || []).length === 1, 'Gainwell+Rice -> Charbonnet+picks package is rendered as a multi-asset bundle');
ok((html.match(/data-package-ref=/g) || []).length >= 7, 'spell cards reference their shared packages');
ok(html.includes('data-package-side="sent"') && html.includes('data-package-side="received"'), 'package cards render sent and received branches');
ok(text.includes('Joint package attribution: consideration is shared across the package'), 'joint package attribution note is present');
ok(/branch join \(2 sent → 1 received\)/.test(text), 'join package kind label shows 2 sent to 1 received');

/* Draft-day, trade-day and current prices from the receipt */
ok(text.includes('Draft-day price'), 'draft-day price labels are rendered');
for (const v of ['4,478', '2,288', '5,898', '2,832', '3,732']) ok(text.includes(v), `draft-day price ${v} is present`);
ok(text.includes('Trade-day price'), 'trade-day price labels are rendered');
for (const v of ['4,736', '2,490', '4,840', '4,174', '2,408', '3,667', '3,557']) ok(text.includes(v), `trade-day price ${v} is present`);
ok(text.includes('Current value'), 'current value labels are rendered');
for (const v of ['4,983', '1,845', '3,915', '2,323', '4,259']) ok(text.includes(v), `current value ${v} is present`);
ok(text.includes('2026-02-05') && text.includes('(dated · 2026-02-05)'), 'dated acquisition mark date is preserved');
ok(text.includes('Current holder: Allen’s Creamy Surprise') && text.includes('Current holder: Salt Factory') && text.includes('Current holder: Skat Pack'), 'current holders are preserved for all chain assets');

/* Ownership production */
ok(text.includes('Production while owned'), 'ownership production labels are rendered');
ok(text.includes('2 starts · 13 bench · 28.1 starter pts'), 'observed ownership production for Goff post-trade spell is preserved');
ok(text.includes('9 starts · 3 bench · 94.6 starter pts'), 'observed ownership production for Rice while at Skat Pack is preserved');
ok(text.includes('no observed weeks'), 'no-observed-weeks production class is explicit, not zero points');
ok(!/Production while owned unavailable 0\b/.test(text) && !/Production while owned 0 observed weeks \(unavailable\)/.test(text), 'unavailable production rows are not collapsed to zero points');

/* Unresolved rights */
ok((html.match(/data-unresolved-rights=/g) || []).length === 11, '11 unresolved right rows are rendered');
ok(html.includes('data-unresolved-rights="pick:2027-3-8"') && html.includes('pick:2027-3-8'), 'trade-received 2027 R3 pick right is tracked');
ok(html.includes('data-unresolved-rights="pick:2028-2-8"'), 'trade-received 2028 R2 pick right is tracked');
ok(text.includes('unresolved pick') && text.includes('not converted'), 'unresolved rights status and conversion state are labelled');
ok(text.includes('Value: 2,432 (dated)'), 'unresolved pick retains dated value where available');
ok(text.includes('Unresolved rights and future picks · 11'), 'unresolved rights summary count is shown');

/* Evidence classifications */
ok(/data-evidence-class="[^"]*dated[^"]*"/.test(html), 'spell evidence includes dated class');
ok(/data-evidence-class="[^"]*no-observed-weeks[^"]*"/.test(html), 'spell evidence includes no-observed-weeks class');
ok(/data-evidence-class="[^"]*component-verified[^"]*"/.test(html) && /data-evidence-class="[^"]*component-approximate[^"]*"/.test(html), 'component verified and approximate classes are represented');
ok(html.includes('data-evidence-chip="dated"') && html.includes('data-evidence-chip="known"'), 'evidence chips are rendered for dated and known marks');
ok(text.includes('2 verified / 2 approximate components'), 'component verification summary uses receipt counts');
ok(text.includes('Evidence classifications and limitations'), 'evidence classification disclosure is present');
ok(html.includes('data-branch-evidence="1"') && html.includes('data-branch-unresolved="1"'), 'progressive-disclosure details for evidence and unresolved rights are present');
ok(html.includes('role="region"') && html.includes('overflow-x:auto') && html.includes('tabindex="0"'), 'branch lanes sit in an accessible horizontal scroll region');
ok(!/undefined/.test(html) && !/NaN/.test(html), 'receipt output contains no literal undefined or NaN');
ok(!/<script/i.test(html) && !/<img/i.test(html), 'receipt output contains no raw script or image tags');

/* ---------- Escaping and unknown-value behavior ---------- */
const evil = clone();
evil.skatPack.benchmarkAssets[0].name = '<img src=x onerror=alert(1)>';
evil.skatPack.benchmarkAssets[0].spells[0].ownerName = '<script>alert(1)</script>';
evil.investmentChain.trades[0].sent[0] = '<script>alert(2)</script>';
const evilHtml = AL.renderBranchingHtml(evil, { open: true });
ok(!/<script/i.test(evilHtml) && !/<img/i.test(evilHtml), 'malicious receipt strings do not produce raw script or image tags');
ok(evilHtml.includes('&lt;script&gt;') && evilHtml.includes('&lt;img'), 'malicious receipt strings are HTML-escaped');

const unk = clone();
delete unk.skatPack.benchmarkAssets[0].spells[0].production;
for (const a of unk.skatPack.benchmarkAssets) for (const sp of a.spells) {
  const ca = unk.investmentChain.assets.find(x => x.assetKey === a.assetKey);
  if (sp.status === 'open' && sp.currentMarketValue) { sp.currentMarketValue = { status: 'unavailable', value: null }; if (ca) for (const cs of ca.spells) if (cs.status === 'open') cs.currentValue = null; }
}
const unkHtml = AL.renderBranchingHtml(unk, { open: true });
const unkText = textOf(unkHtml);
ok(unkText.includes('Current value — (current value unavailable) (unavailable)'), 'unknown current value renders as unavailable, not zero');
ok(unkText.includes('Production while owned unavailable'), 'missing production renders as unavailable, not zero');
ok(!/Current value 0\b/.test(unkText), 'unknown current value is never rendered as 0');
ok(!/undefined/.test(unkHtml) && !/NaN/.test(unkHtml), 'unknown-value output has no undefined or NaN');

const noBench = clone(); delete noBench.skatPack.benchmarkAssets; delete noBench.benchmark;
const noBenchHtml = AL.renderBranchingHtml(noBench);
const noBenchText = textOf(noBenchHtml);
ok(noBenchText.includes('Goff') && noBenchText.includes('Rice') && noBenchText.includes('Charbonnet'), 'chain-only receipt fallback still renders benchmark assets');
ok(noBenchText.includes('unavailable'), 'chain-only receipt labels missing marks unavailable');
ok(!/undefined/.test(noBenchHtml) && !/NaN/.test(noBenchHtml), 'chain-only receipt fallback has no undefined or NaN');
ok(noBenchHtml.includes('data-unresolved-rights='), 'chain-only fallback derives unresolved pick rights from trade packages');

const empty = AL.renderBranchingHtml(null);
ok(empty.includes('data-lifecycle-branching="unavailable"') && textOf(empty).includes('unavailable'), 'missing input degrades to a clear unavailable note');

/* ---------- Universal live-model path (synthetic built model) ---------- */
const t0 = Date.parse('2026-01-10T12:00:00Z'), t1 = Date.parse('2026-06-01T12:00:00Z');
const spell = (id, assetKey, name, type, owner, ownerName, acqType, acquiredAt, status, extra = {}) => Object.assign({
  spellId: id, assetKey, assetName: name, assetType: type, owner, ownerName, acquisitionType: acqType, acquiredAt, status,
  acquisitionMarketValue: acqType === 'startup-draft' ? { status: 'dated', value: 1000, date: '2026-01-09' } : { status: 'dated', value: 1200, date: '2026-05-31' },
  acquisitionValue: acqType === 'startup-draft' ? 1000 : 1200, dispositionMarketValue: null, currentMarketValue: null,
  production: { status: 'known', starts: 3, bench: 2, points: 42.5, benchPoints: 11.2 }
}, extra);
const s1 = spell('s1', 'player:1', 'Test Player', 'player', 'A', 'Alpha', 'startup-draft', t0, 'closed', { dispositionType: 'trade', dispositionMarketValue: { status: 'dated', value: 1250 } });
const s2 = spell('s2', 'player:1', 'Test Player', 'player', 'B', 'Beta', 'trade', t1, 'open', { currentMarketValue: { status: 'dated', value: 1500, date: '2026-12-01' }, displayCurrentValue: { status: 'dated', value: 1500 }, production: { status: 'partial', starts: 1, bench: 0, points: null, benchPoints: 0 } });
const s3 = spell('s3', 'pick:2027-1-B', '2027 Round 1 pick', 'pick', 'A', 'Alpha', 'trade', t1, 'open', { acquisitionMarketValue: { status: 'unavailable', value: null }, acquisitionValue: null, displayCurrentValue: { status: 'snapshot-only', value: 500 }, production: { status: 'not-applicable', starts: 0, bench: 0, points: 0 } });
const model = {
  schema: 'vault-asset-lifecycle-model-v1',
  assets: {
    'player:1': { assetKey: 'player:1', name: 'Test Player', type: 'player', currentOwner: 'B', currentSpellId: 's2', spellIds: ['s1', 's2'] },
    'pick:2027-1-B': { assetKey: 'pick:2027-1-B', name: '2027 Round 1 pick', type: 'pick', currentOwner: 'A', currentSpellId: 's3', spellIds: ['s3'] }
  },
  __spells: new Map([['s1', s1], ['s2', s2], ['s3', s3]]),
  graph: { edges: [{ from: 's1', to: 's2', eventId: 'tx:9', owner: 'B', kind: 'trade', shared: true }] },
  events: [{ id: 'tx:9', eventId: 'tx:9', kind: 'transaction', eventType: 'trade', transactionId: '9', at: t1, sides: {
    A: { sentSpells: ['s1'], sent: ['player:1'], receivedSpells: ['s3'], received: ['pick:2027-1-B'] },
    B: { sentSpells: ['s3'], sent: ['pick:2027-1-B'], receivedSpells: ['s2'], received: ['player:1'] }
  } }],
  franchises: { A: { teamName: 'Alpha', unresolvedFutureInvestments: [{ assetKey: 'pick:2027-1-B', name: '2027 Round 1 pick', spellId: 's3', currentValue: null, currentMarketValue: { status: 'unavailable', value: null }, verified: true }] }, B: { teamName: 'Beta' } },
  franchiseNames: { A: 'Alpha', B: 'Beta' },
  __investmentLedger: { bySpell: new Map([['s1', { componentId: 'inv:1', verified: true }], ['s2', { componentId: 'inv:2', verified: false }]]), byOwner: new Map([['A', [{ componentId: 'inv:1', verified: true }]]]) }
};
const modelHtml = AL.renderBranchingHtml(model, { handle: 'A', open: true });
const modelText = textOf(modelHtml);
ok(modelHtml.includes('data-branch-source="model"') && modelHtml.includes('data-lifecycle-branching="1"'), 'live model renders a branching visualization');
ok(modelHtml.includes('data-branch-asset="player:1"') && modelHtml.includes('data-branch-node="s1"') && modelHtml.includes('data-branch-node="s2"'), 'live model renders ownership spell nodes');
ok(modelHtml.includes('data-branch-asset="pick:2027-1-B"') && modelHtml.includes('data-branch-package="9"'), 'live model renders pick branch and shared package');
ok(modelText.includes('Draft-day price 1,000') && modelText.includes('Trade-day price (trade) 1,250') && modelText.includes('Current value 1,500'), 'live model shows draft-day, trade-day and current values');
ok(modelText.includes('3 starts · 2 bench · 42.5 starter pts') && modelText.includes('starter pts incomplete'), 'live model preserves production and incomplete-production text');
ok(/data-evidence-class="[^"]*partial[^"]*"/.test(modelHtml), 'live model carries the partial production evidence class');
ok(modelHtml.includes('data-unresolved-rights="pick:2027-1-B"') && modelText.includes('— (unpriced / unavailable)') && !modelText.includes('Current value 0'), 'live model unresolved rights are shown without zero valuation');
ok(modelText.includes('1 verified / 0 approximate components'), 'live model component verification summary is shown');
ok(!/undefined/.test(modelHtml) && !/NaN/.test(modelHtml), 'live model output has no undefined or NaN');
const embedded = AL.renderManagerBranchingHtml(model, 'A');
ok(embedded.startsWith('<details') && embedded.includes('data-lifecycle-branching="1"'), 'manager branching helper returns an embedded collapsible details block');

/* ---------- Host page integration (static) ---------- */
const managers = fs.readFileSync(path.join(ROOT, 'managers.html'), 'utf8');
ok(managers.includes('data-lifecycle-benchmark="1"'), 'managers.html includes the benchmark mount section');
ok(managers.includes('loadBranchingBenchmark') && managers.includes('renderBranchingHtml'), 'managers.html loads the stored receipt and calls the shared branching renderer');
ok(managers.includes('data/market-history/asset-lifecycle-gold.json'), 'managers.html fetch path points at the stored public receipt');
try {
  const inline = [...managers.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  inline.forEach((s, i) => new vm.Script(s, { filename: 'managers-inline-' + i + '.js' }));
  ok(true, 'managers.html inline scripts parse');
} catch (e) { ok(false, 'managers.html inline scripts parse: ' + e.message); }
ok(source.includes('renderBranchingHtml(model, { handle: String(handle), embedded: true, assetLimit: 5 })'), 'live manager lifecycle embeds branching for the selected manager');

/* ---------- Receipt and result ---------- */
const outDir = path.join(ROOT, 'docs/audit/vault46');
fs.mkdirSync(outDir, { recursive: true });
const report = {
  schema: 'vault46-lifecycle-branching-v1', generated: new Date().toISOString(),
  receipt: { file: 'data/market-history/asset-lifecycle-gold.json', leagueName: receipt.leagueName, assets: graph.assets.map(a => ({ label: a.label, assetKey: a.assetKey, spells: a.spells.length, currentHolder: a.currentHolder })), counts: graph.counts, evidenceCounts: graph.evidenceCounts, components: graph.components, packages: graph.packages.map(p => ({ id: p.id, date: p.date, kind: p.kind, sent: p.sent.map(x => x.name), received: p.received.map(x => x.name), pickKeys: p.pickKeys })) },
  renderer: { api: 'AssetLifecycle.renderBranchingHtml(input, opts)', helpers: ['buildBranchGraph', 'renderManagerBranchingHtml'], receiptBytes: html.length, modelBytes: modelHtml.length, dataAttributes: ['data-lifecycle-branching', 'data-branch-source', 'data-branch-asset', 'data-branch-node', 'data-branch-package', 'data-package-ref', 'data-package-kind', 'data-unresolved-rights', 'data-evidence-class'] },
  host: { page: 'managers.html', mount: '#lifecycleBranchingBenchmark / #lifecycleBenchmarkBody', button: '#loadLifecycleBenchmark (loadBranchingBenchmark)', liveManagerEmbedding: 'renderManagerLifecycleHtml appends an embedded collapsible branching block for the selected manager' },
  checks: { passed, failed, failures, names: checks },
  limitations: [
    'Node vm render check only for the branching markup; browser rendering and screenshot review are covered by the Vault 4.6 browser acceptance run, not by this script.',
    'Stored League of Gold / Skat Pack is a selected benchmark case, not population evidence; live manager branching is bounded to the five most recently active assets with lifecycle spells for that manager.',
    'Trade packages are shown as shared consideration and are never split into asset-to-asset prices. Values reuse dated Vault marks in the receipt; unknown or unpriced marks stay unavailable and are not zero.'
  ]
};
fs.writeFileSync(path.join(outDir, 'lifecycle-branching.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ passed, failed, failures: failures.slice(0, 12), receiptCounts: graph.counts, receiptBytes: html.length, modelBytes: modelHtml.length }));
if (failed) process.exit(1);
