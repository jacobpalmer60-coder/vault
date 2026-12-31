'use strict';
/* Narrow browser-error classification for the Vault 4.6 acceptance check.
   Only browser-generated network-failure messages are eligible, and only when an
   external (cross-origin) request failure is observed on the same page. Uncaught
   application exceptions and application console errors are never ignored, even
   when their text contains CORS, net::ERR, workers.dev, status code or similar words. */

const FAILED_RESOURCE = /^Failed to load resource: (?:the server responded with a status of ([45]\d\d)(?: \([^()\r\n]{1,40}\))?|net::ERR_[A-Z0-9_]+|a network error occurred\.?|load failed\.?|the network connection was lost\.?|the request timed out\.?)$/i;
const CORS_POLICY = /^Access to \S+ at '(https?:\/\/[^'\s]+)' from origin 'https?:\/\/[^'\s]+' has been blocked by CORS policy: [^\r\n]+$/;
const CORS_ORIGIN = /^Origin (https?:\/\/[^\s/]+) is not allowed by Access-Control-Allow-Origin\. Status code: ([45]\d\d)$/;
const WEBKIT_CORS_RESOURCE = /^Failed to load resource: Origin (https?:\/\/[^\s/]+) is not allowed by Access-Control-Allow-Origin\. Status code: ([45]\d\d)$/;
const FETCH_API_LOAD = /^Fetch API cannot load (https?:\/\/[^\s]+) (?:due to access control checks|is not allowed by Access-Control-Allow-Origin)\.$/;
const XHR_LOAD = /^XMLHttpRequest cannot load (https?:\/\/[^\s]+) due to access control checks\.$/;

const DEFAULT_SETTLE_MS = 100;
const DEFAULT_MAX_IGNORED = 8;

function normalizeUrl(value) {
  try {
    const url = new URL(String(value));
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    url.hash = '';
    return url.href;
  } catch {
    return null;
  }
}

function originOf(value) {
  try {
    const url = new URL(String(value));
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.origin;
  } catch {
    return null;
  }
}

function isExternalUrl(value, localOrigin) {
  const urlOrigin = originOf(value);
  const local = originOf(localOrigin);
  return !!(urlOrigin && local && urlOrigin !== local);
}

/* Return an eligibility descriptor for a strict browser-generated network message:
   { verify(failure), message } when the message names an external failure (or a
   browser CORS failure from this local origin), or null for everything else. */
function networkCandidate(kind, rawMessage, locationUrl, localOrigin) {
  const message = String(rawMessage == null ? '' : rawMessage);
  const local = originOf(localOrigin);
  if (!local) return null;
  // WebKit can surface a blocked cross-origin fetch as either a pageerror or a console
  // error, and may prefix the CORS origin message with "Failed to load resource: ".
  // Both exact local-origin forms require a recorded external 403/network failure.
  const corsOrigin = kind === 'pageerror' || kind === 'console'
    ? message.match(CORS_ORIGIN) || message.match(WEBKIT_CORS_RESOURCE)
    : null;
  if (corsOrigin) {
    const messageOrigin = originOf(corsOrigin[1]);
    if (messageOrigin !== local) return null;
    const code = Number(corsOrigin[2]);
    return {
      message,
      verify: failure => failure && (failure.status === code || (failure.status == null && !!failure.errorText))
    };
  }
  if (kind === 'pageerror') return null;
  if (kind !== 'console') return null;

  let m = message.match(CORS_POLICY) || message.match(FETCH_API_LOAD) || message.match(XHR_LOAD);
  if (m) {
    const url = normalizeUrl(m[1]);
    if (!url || !isExternalUrl(url, localOrigin)) return null;
    return { message, verify: failure => failure && failure.url === url };
  }

  m = message.match(FAILED_RESOURCE);
  if (m) {
    const url = normalizeUrl(locationUrl);
    if (!url || !isExternalUrl(url, localOrigin)) return null;
    const code = m[1] ? Number(m[1]) : null;
    return { message, verify: failure => failure && failure.url === url && (code == null || failure.status == null || failure.status === code) };
  }
  return null;
}

/* Attach the strict collector to a Playwright page (or an EventEmitter test double).
   The errors array is live: pending network messages that cannot be verified within
   settleMs are pushed into it, so they fail acceptance instead of being suppressed. */
function attachBrowserErrorCollector(page, { origin, bucket, key, settleMs = DEFAULT_SETTLE_MS, maxIgnored = DEFAULT_MAX_IGNORED } = {}) {
  if (!page || typeof page.on !== 'function') throw new Error('attachBrowserErrorCollector requires a page with .on()');
  bucket[key] = bucket[key] || { errors: [] };
  bucket[key].errors ||= [];
  bucket[key].ignoredNetworkErrors ||= [];
  const errors = bucket[key].errors;
  const ignored = bucket[key].ignoredNetworkErrors;
  const failures = [];
  const pending = [];

  const ignore = message => { if (ignored.length < maxIgnored) ignored.push(message.slice(0, 200)); };
  const resolvePending = failure => {
    for (let i = pending.length - 1; i >= 0; i--) {
      const p = pending[i];
      if (!p.candidate.verify(failure)) continue;
      clearTimeout(p.timer);
      pending.splice(i, 1);
      ignore(p.candidate.message);
    }
  };
  const recordFailure = (url, status, errorText) => {
    if (!isExternalUrl(url, origin)) return;
    const normalized = normalizeUrl(url);
    if (!normalized) return;
    const failure = {
      url: normalized,
      origin: originOf(normalized),
      status: Number.isFinite(status) ? status : null,
      errorText: errorText ? String(errorText) : null
    };
    failures.push(failure);
    resolvePending(failure);
  };
  const handle = (kind, rawMessage, locationUrl) => {
    const message = String(rawMessage == null ? '' : rawMessage);
    const candidate = networkCandidate(kind, message, locationUrl, origin);
    if (!candidate) {
      errors.push(message.slice(0, 200));
      return;
    }
    if (failures.some(candidate.verify)) {
      ignore(message);
      return;
    }
    const entry = { candidate };
    entry.timer = setTimeout(() => {
      const index = pending.indexOf(entry);
      if (index === -1) return;
      pending.splice(index, 1);
      errors.push(message.slice(0, 200));
    }, settleMs);
    pending.push(entry);
  };

  page.on('requestfailed', request => {
    try {
      const failure = typeof request.failure === 'function' ? request.failure() : null;
      recordFailure(request.url(), null, failure && failure.errorText);
    } catch {}
  });
  page.on('response', response => {
    try {
      if (response.status() >= 400) recordFailure(response.url(), response.status(), null);
    } catch {}
  });
  page.on('pageerror', error => {
    try { handle('pageerror', error && error.message != null ? error.message : String(error)); }
    catch { handle('pageerror', String(error)); }
  });
  page.on('console', message => {
    try {
      if (message.type() !== 'error') return;
      const location = typeof message.location === 'function' ? message.location() : null;
      handle('console', message.text(), location && location.url);
    } catch {}
  });
  return errors;
}

module.exports = { attachBrowserErrorCollector, networkCandidate, isExternalUrl, normalizeUrl, DEFAULT_SETTLE_MS };
