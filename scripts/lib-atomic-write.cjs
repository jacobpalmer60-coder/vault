'use strict';
/* Atomic publication helpers for generated Vault data.
   Validation must happen BEFORE these helpers are called. A failed write or
   interrupted refresh leaves the known-good destination untouched because data
   is written to a same-directory temp file, fsynced and renamed into place. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function tempPathFor(file) {
  const dir = path.dirname(file);
  return path.join(dir, '.' + path.basename(file) + '.tmp-' + process.pid + '-' + crypto.randomBytes(6).toString('hex'));
}

// Best-effort directory metadata sync so the rename itself survives a crash.
// Some filesystems/platforms do not allow opening a directory; ignore those.
function syncDirectorySync(dir) {
  let fd = null;
  try {
    fd = fs.openSync(dir, 'r');
    fs.fsyncSync(fd);
  } catch {} finally {
    if (fd != null) { try { fs.closeSync(fd); } catch {} }
  }
}

function atomicWriteFileSync(file, data, opts = {}) {
  const dir = path.dirname(file);
  if (opts.mkdir !== false) fs.mkdirSync(dir, { recursive: true });
  const tmp = tempPathFor(file);
  let fd = null;
  try {
    const mode = opts.mode ?? 0o644;
    fd = fs.openSync(tmp, 'wx', mode);
    if (typeof data === 'string') fs.writeFileSync(fd, data, { encoding: opts.encoding || 'utf8' });
    else if (Buffer.isBuffer(data) || data instanceof Uint8Array) fs.writeFileSync(fd, data);
    else throw new TypeError('atomicWriteFileSync expects a string, Buffer or Uint8Array');
    fs.fsyncSync(fd);
    fs.closeSync(fd); fd = null;
    fs.renameSync(tmp, file);
    syncDirectorySync(dir);
  } catch (err) {
    if (fd != null) { try { fs.closeSync(fd); } catch {} }
    try { fs.unlinkSync(tmp); } catch {}
    throw err;
  }
}

function atomicWriteJsonSync(file, value, opts = {}) {
  const text = JSON.stringify(value, null, opts.space ?? 0);
  if (typeof text !== 'string') throw new TypeError('atomicWriteJsonSync value is not JSON-serializable');
  atomicWriteFileSync(file, text + (opts.trailingNewline === false ? '' : '\n'), opts);
}

async function atomicWriteFile(file, data, opts = {}) {
  const dir = path.dirname(file);
  if (opts.mkdir !== false) await fs.promises.mkdir(dir, { recursive: true });
  const tmp = tempPathFor(file);
  let handle = null;
  try {
    const mode = opts.mode ?? 0o644;
    handle = await fs.promises.open(tmp, 'wx', mode);
    const payload = typeof data === 'string' ? data : Buffer.isBuffer(data) || data instanceof Uint8Array ? data : (() => { throw new TypeError('atomicWriteFile expects a string, Buffer or Uint8Array'); })();
    await handle.writeFile(payload, typeof data === 'string' ? { encoding: opts.encoding || 'utf8' } : undefined);
    await handle.sync();
    await handle.close(); handle = null;
    await fs.promises.rename(tmp, file);
    syncDirectorySync(dir);
  } catch (err) {
    if (handle) { try { await handle.close(); } catch {} }
    try { await fs.promises.unlink(tmp); } catch {}
    throw err;
  }
}

async function atomicWriteJson(file, value, opts = {}) {
  const text = JSON.stringify(value, null, opts.space ?? 0);
  if (typeof text !== 'string') throw new TypeError('atomicWriteJson value is not JSON-serializable');
  await atomicWriteFile(file, text + (opts.trailingNewline === false ? '' : '\n'), opts);
}

module.exports = { atomicWriteFileSync, atomicWriteJsonSync, atomicWriteFile, atomicWriteJson, tempPathFor, syncDirectorySync };
