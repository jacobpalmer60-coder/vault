const assert = require('node:assert/strict');
const draft = require('../draft-rules.js');
const teams = [1,2,3,4].map(rosterId => ({rosterId}));
const bracket = [{p:1,w:1,l:2},{p:1,w:3,l:4}];
for (const order of [teams, [...teams].reverse()]) {
  const result = draft.build({teams:order, bracket, settings:{playoffCount:4}});
  assert.ok(result.rows.every(row => row.slot === null));
}
assert.equal(draft.orderInRound(3,0,12,'snake'),null);
