#!/usr/bin/env node
// Decrypt and merge downloaded archives into newline-delimited JSON for offline research.
// node scripts/unpack-trade-archives.cjs <archive-folder> <output.jsonl>
'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),zlib=require('node:zlib');
const [folder,out]=process.argv.slice(2);
if(!folder||!out)throw Error('Provide archive folder and output path outside the public repository');
const key=fs.readFileSync(path.join(os.homedir(),'.vault-trade-archive','archive.key'));
if(key.length!==32)throw Error('Invalid archive key');
const seen=new Set(),rows=[];
for(const f of fs.readdirSync(folder).filter(f=>f.endsWith('.bin')).sort()){
 const b=fs.readFileSync(path.join(folder,f));
 if(b.subarray(0,4).toString()!=='VTA1')continue;
 const d=crypto.createDecipheriv('aes-256-gcm',key,b.subarray(4,16));d.setAuthTag(b.subarray(16,32));
 const obj=JSON.parse(zlib.gunzipSync(Buffer.concat([d.update(b.subarray(32)),d.final()])).toString());
 for(const r of obj.records){const id=JSON.stringify([obj.league,r.key,r.at]);if(seen.has(id))continue;seen.add(id);rows.push(JSON.stringify({schema:obj.schema,league:obj.league,...r}))}
}
fs.writeFileSync(out,rows.join('\n')+(rows.length?'\n':''),{flag:'wx',mode:0o600});
console.log('Exported '+rows.length+' distinct evaluations.');
