#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),readline=require('node:readline');
const {calibrate}=require('../research/calibrate-pnd');
(async()=>{const file=process.argv[2];if(!file||!fs.existsSync(file))throw Error('Verified PND feature JSONL required');const rows=[];for await(const l of readline.createInterface({input:fs.createReadStream(file),crlfDelay:Infinity}))if(l.trim())rows.push(JSON.parse(l));console.log(JSON.stringify(calibrate(rows),null,2));})().catch(e=>{console.error(e.message);process.exitCode=1;});
