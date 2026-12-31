#!/usr/bin/env node
'use strict';
/* Atomic publication checks for generated data helpers and collector checkpoints. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const ROOT = path.join(__dirname, '..');
const { atomicWriteFileSync, atomicWriteJsonSync, atomicWriteFile, atomicWriteJson, tempPathFor } = require('./lib-atomic-write.cjs');
const crawl = require('./crawl-sleeper-trades.js');
let groups = 0;
const pass = name => { groups++; console.log('PASS ' + name); };
const tmpFiles = dir => fs.readdirSync(dir).filter(f => f.includes('.tmp-'));

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-atomic-'));
  try {
    // lib-atomic-write: replace, cleanup, validation-before-write and failure cleanup.
    const file = path.join(dir, 'nested', 'value.json');
    atomicWriteJsonSync(file, { a: 1 });
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { a: 1 });
    atomicWriteJsonSync(file, { a: 2 });
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { a: 2 });
    assert.equal(tmpFiles(path.dirname(file)).length, 0);
    assert.throws(() => atomicWriteJsonSync(file, undefined), /not JSON-serializable/);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { a: 2 }, 'failed JSON serialization leaves old file');
    assert.throws(() => atomicWriteFileSync(file, { bad: true }), /expects a string/);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { a: 2 }, 'failed type validation leaves old file');
    assert.equal(tmpFiles(path.dirname(file)).length, 0, 'failed sync write removes temp file');
    const targetDir = path.join(dir, 'target-dir');
    fs.mkdirSync(targetDir);
    assert.throws(() => atomicWriteFileSync(targetDir, 'x'));
    assert.equal(fs.existsSync(targetDir), true);
    assert.equal(tmpFiles(dir).length, 0, 'failed rename removes temp file');
    assert.match(tempPathFor(file), /\.value\.json\.tmp-\d+-[a-f0-9]{12}$/);

    const asyncFile = path.join(dir, 'nested', 'async.json');
    await atomicWriteJson(asyncFile, { b: 1 });
    await atomicWriteFile(asyncFile, 'plain', { encoding: 'utf8' });
    assert.equal(fs.readFileSync(asyncFile, 'utf8'), 'plain');
    await assert.rejects(atomicWriteJson(asyncFile, undefined), /not JSON-serializable/);
    assert.equal(fs.readFileSync(asyncFile, 'utf8'), 'plain');
    await assert.rejects(atomicWriteFile(asyncFile, { bad: true }), /expects a string/);
    assert.equal(fs.readFileSync(asyncFile, 'utf8'), 'plain');
    assert.equal(tmpFiles(path.dirname(asyncFile)).length, 0);
    pass('lib-atomic-write replaces atomically and cleans up failed temp files');

    // Collector season archives.
    const seasonsDir = path.join(dir, 'seasons');
    const seasonDoc = { season: 2031, leagues: { h: [2, 0, 1, 12] }, trades: { tx1: ['2031-01-01', 'h', ['p1'], ['p2']] }, drafts: { d1: ['2031-01-02', 'h', 12, []] } };
    crawl.writeSeason(2031, seasonDoc, seasonsDir);
    const seasonFile = path.join(seasonsDir, '2031.json.gz');
    assert.deepEqual(JSON.parse(zlib.gunzipSync(fs.readFileSync(seasonFile))), seasonDoc);
    assert.equal(tmpFiles(seasonsDir).length, 0);
    const goodBytes = fs.readFileSync(seasonFile);
    const circular = { season: 2031 }; circular.self = circular;
    assert.throws(() => crawl.writeSeason(2031, circular, seasonsDir));
    assert.deepEqual(fs.readFileSync(seasonFile), goodBytes, 'serialization failure preserves old season archive');
    assert.equal(tmpFiles(seasonsDir).length, 0);
    pass('collector season writes are atomic, fsynced and preserve previous archives on failure');

    // Collector state save.
    const stateFile = path.join(dir, 'state', 'sleeper-state.json');
    const state = { leagues: ['1'], users: [], seenLeagues: { 1: 1 }, seenUsers: {}, season: 2026 };
    crawl.save(state, stateFile);
    assert.deepEqual(JSON.parse(fs.readFileSync(stateFile, 'utf8')), state);
    assert.equal(tmpFiles(path.dirname(stateFile)).length, 0);
    pass('collector state save uses durable temp+rename and leaves no temp file');

    // Crawl stats publication: atomic replace, run history, totals deltas.
    const statsFile = path.join(dir, 'data', 'market-history', 'crawl-stats.json');
    const run = (at, calls, newRun) => ({ startedAt: at, calls, seconds: 60, stopped: '', retries: 0 });
    const state2 = { leagues: ['a', 'b'], users: ['u1', 'u2', 'u3'], seenLeagues: { 1: 1, 2: 1 }, seenUsers: { u1: 1 }, revisit: { r1: { at: '2026-01-01', week: 1 } }, ktcSeeded: '2026-01-01' };
    crawl.writeStats(state2, run('2031-01-01T00:00:00.000Z', 10), { file: statsFile, seasonsDir });
    let stats = JSON.parse(fs.readFileSync(statsFile, 'utf8'));
    assert.equal(stats.totals.trades, 1);
    assert.equal(stats.totals.leagueSeasons, 1);
    assert.equal(stats.seasons['2031'].rookieDrafts, 1);
    assert.equal(stats.runs.length, 1);
    assert.equal(stats.runs[0].newTrades, 1);
    assert.equal(stats.queue.revisits, 1);
    assert.equal(tmpFiles(path.dirname(statsFile)).length, 0);
    crawl.writeSeason(2031, { ...seasonDoc, trades: { ...seasonDoc.trades, tx2: ['2031-01-02', 'h', ['p3'], ['p4']] } }, seasonsDir);
    crawl.writeStats(state2, run('2031-01-02T00:00:00.000Z', 20), { file: statsFile, seasonsDir });
    stats = JSON.parse(fs.readFileSync(statsFile, 'utf8'));
    assert.equal(stats.totals.trades, 2);
    assert.equal(stats.runs.length, 2);
    assert.equal(stats.runs[0].at, '2031-01-02T00:00:00.000Z');
    assert.equal(stats.runs[0].newTrades, 1);
    assert.equal(stats.runs[1].at, '2031-01-01T00:00:00.000Z');
    const statsBefore = fs.readFileSync(statsFile);
    const explodingState = { ...state2, leagues: { get length() { throw new Error('boom'); } } };
    assert.throws(() => crawl.writeStats(explodingState, run('2031-01-03T00:00:00.000Z', 5), { file: statsFile, seasonsDir }), /boom/);
    assert.deepEqual(fs.readFileSync(statsFile), statsBefore, 'failed stats build preserves previous stats');
    assert.equal(tmpFiles(path.dirname(statsFile)).length, 0);
    pass('collector stats publish atomically with prepended run history and totals deltas');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log(`Atomic publication: ${groups} groups passed.`);
})().catch(err => { console.error(err); process.exit(1); });
