// Cloudflare Worker: asks Roster Audit's trade calculator for its verdict, so
// the Trade Calculator can show it without the API key being in the page. The
// key lives in the Worker's settings as the secret RA_KEY, never in this file.
//
// Takes { side_a, side_b, is_superflex, is_te_premium }. Only those fields are sent on, so this
// can't be used to reach anything else on their API. Their limit is 100 trades an
// hour per key: repeat trades are answered from memory, and when the limit is hit
// the page keeps its plain read of their values.
//
// Hardened request contract: production origin only by default, bounded JSON
// body (16 KB), strict field/asset validation, no same asset on both sides and
// no caching of upstream failures. Local browser tests can allow the known
// localhost origin by setting the Worker variable ALLOW_LOCAL_ORIGIN=1.
const PRODUCTION_ORIGIN = 'https://jacobpalmer60-coder.github.io';
const LOCAL_ORIGIN = 'http://localhost:5191';
const RA_URL = 'https://rosteraudit.com/wp-json/ra/v1/trade/calculate';
const MAX_PIECES = 15, MEMO_HOURS = 6, MEMO_SIZE = 500;
const MAX_BODY_BYTES = 16 * 1024;
const ALLOWED_KEYS = new Set(['side_a', 'side_b', 'is_superflex', 'is_te_premium']);
const memo = new Map();

const cleanAsset = a => {
  if (!a || typeof a !== 'object' || Array.isArray(a)) return null;
  const keys = Object.keys(a);
  if (a.type === 'player') {
    if (keys.length !== 2 || typeof a.id !== 'string' || !/^\d{1,20}$/.test(a.id)) return null;
    return { type: 'player', id: a.id };
  }
  if (a.type === 'pick') {
    if (keys.length !== 4) return null;
    if (!Number.isSafeInteger(a.season) || a.season < 2020 || a.season > 2100) return null;
    if (!Number.isInteger(a.round) || a.round < 1 || a.round > 5) return null;
    if (!['early', 'mid', 'late'].includes(a.slot)) return null;
    return { type: 'pick', season: a.season, round: a.round, slot: a.slot };
  }
  return null;
};
const assetKey = a => a.type === 'player' ? 'p:' + a.id : `k:${a.season}-${a.round}-${a.slot}`;
const cleanSide = side => {
  if (!Array.isArray(side) || !side.length || side.length > MAX_PIECES) return null;
  const list = side.map(cleanAsset);
  if (!list.every(Boolean)) return null;
  const keys = new Set(list.map(assetKey));
  if (keys.size !== list.length) return null; // duplicate asset on one side
  return list;
};

async function readLimitedText(request, maxBytes) {
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) return { tooLarge: true };
  if (!request.body) return { text: '' };
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        try { await reader.cancel(); } catch {}
        return { tooLarge: true };
      }
      chunks.push(value);
    }
  } catch {
    return { invalid: true };
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) };
  } catch {
    return { invalid: true };
  }
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    const allowedOrigins = [PRODUCTION_ORIGIN];
    if (env && env.ALLOW_LOCAL_ORIGIN === '1') allowedOrigins.push(LOCAL_ORIGIN);
    if (!origin || !allowedOrigins.includes(origin)) return new Response('Not allowed', { status: 403 });
    const cors = { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', Vary: 'Origin' };
    const reply = (body, status = 200, extraHeaders = {}) => new Response(JSON.stringify(body), {
      status,
      headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extraHeaders }
    });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method !== 'POST') return reply({ error: 'POST only' }, 405, { Allow: 'POST, OPTIONS' });

    const bodyResult = await readLimitedText(request, MAX_BODY_BYTES);
    if (bodyResult.tooLarge) return reply({ error: 'Request body too large' }, 413);
    if (bodyResult.invalid) return reply({ error: 'Unreadable request body' }, 400);
    if (!bodyResult.text) return reply({ error: 'Bad trade' }, 400);
    let input;
    try { input = JSON.parse(bodyResult.text); } catch { return reply({ error: 'Bad JSON' }, 400); }
    if (!input || typeof input !== 'object' || Array.isArray(input)) return reply({ error: 'Bad trade' }, 400);
    if (Object.keys(input).some(k => !ALLOWED_KEYS.has(k))) return reply({ error: 'Unexpected fields' }, 400);
    if (input.is_superflex !== undefined && typeof input.is_superflex !== 'boolean') return reply({ error: 'Bad settings' }, 400);
    if (input.is_te_premium !== undefined && typeof input.is_te_premium !== 'boolean') return reply({ error: 'Bad settings' }, 400);

    const side_a = cleanSide(input.side_a), side_b = cleanSide(input.side_b);
    if (!side_a || !side_b) return reply({ error: 'Bad trade' }, 400);
    const sideAKeys = new Set(side_a.map(assetKey));
    if (side_b.some(a => sideAKeys.has(assetKey(a)))) return reply({ error: 'Bad trade' }, 400);
    const body = JSON.stringify({ side_a, side_b, settings: { is_superflex: input.is_superflex === true, is_te_premium: input.is_te_premium === true } });

    const saved = memo.get(body);
    if (saved && Date.now() - saved.at < MEMO_HOURS * 3600000) return reply(saved.data);

    if (!env || typeof env.RA_KEY !== 'string' || !env.RA_KEY) {
      // Do not call the upstream calculator without its key or cache the failure.
      return reply({ unavailable: true, limited: false, status: 503 });
    }
    let res;
    try {
      res = await fetch(RA_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': 'TheVault/1.0 (dynasty trade calculator)', 'X-RA-Key': env.RA_KEY },
        body
      });
    } catch {
      return reply({ unavailable: true, limited: false, status: 502 });
    }
    if (!res || !res.ok) return reply({ unavailable: true, limited: res && res.status === 429, status: res ? res.status : 502 });
    let data;
    try { data = await res.json(); } catch { return reply({ unavailable: true, limited: false, status: 502 }); }
    if (!data || typeof data !== 'object') return reply({ unavailable: true, limited: false, status: 502 });
    if (memo.size >= MEMO_SIZE) {
      const now = Date.now();
      for (const [key, entry] of memo) if (now - entry.at >= MEMO_HOURS * 3600000) memo.delete(key);
      if (memo.size >= MEMO_SIZE) memo.clear();
    }
    memo.set(body, { at: Date.now(), data });
    return reply(data);
  }
};
