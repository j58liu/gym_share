// node test.js
const assert = require('node:assert');
const { ledger, rulesProblem } = require('./server.js');
const owed = (...args) => ledger(...args).reduce((sum, w) => sum + w.owes, 0);
const r = { start: '2027-01-04', end: '2027-01-17', goal: 3, penalty: 5 }; // two weeks
const early = '2026-12-25', full = ['2027-01-04', '2027-01-06', '2027-01-10'];

assert.equal(owed(early, [], '2027-01-01', r), 0);              // before term
assert.equal(owed(early, [], '2027-01-10', r), 0);              // Sunday: week still open
assert.equal(owed(early, [], '2027-01-11', r), 15);             // Monday: week one charged
assert.equal(owed(early, full, '2027-01-11', r), 0);            // Monday and Sunday both count
assert.equal(owed(early, full.slice(1), '2027-01-11', r), 5);   // one missed
assert.equal(owed(early, [...full, '2027-01-09'], '2027-01-18', r), 15); // extras do not carry over
assert.equal(owed(early, [], '2027-01-17', r), 15);             // last day: week two still open
assert.equal(owed(early, [], '2027-01-18', r), 30);             // term over
assert.equal(owed(early, [], '2027-06-01', r), 30);             // stops growing after term
assert.equal(owed('2027-01-06', [], '2027-01-18', r), 15);      // joined mid week one
assert.equal(owed('2027-01-11', [], '2027-01-18', r), 15);      // joined on a Monday
assert.deepEqual(ledger('2027-01-06', full, '2027-01-12', r).map(w => [w.count, w.free, w.when]),
  [[3, 'joined', 'past'], [0, '', 'now']]);

// Wednesday to Wednesday: part weeks at both ends are free, the full week between is charged.
const mid = { ...r, start: '2027-01-06', end: '2027-01-20' };
assert.deepEqual(ledger(early, ['2027-01-06'], '2027-02-01', mid).map(w => [w.monday, w.count, w.free, w.owes]),
  [['2027-01-04', 1, 'term', 0], ['2027-01-11', 0, '', 15], ['2027-01-18', 0, 'term', 0]]);
assert.equal(owed(early, [], '2027-01-11', { ...r, penalty: 8 }), 24); // price is adjustable

assert.equal(rulesProblem(r), '');
assert.equal(rulesProblem(mid), '');
for (const bad of [{ end: r.start }, { start: 'nope' }, { start: '2027-02-31', end: '2027-04-01' }, { end: '2030-01-01' },
  { penalty: 0 }, { penalty: 2.5 }, { penalty: '5' }, { penalty: undefined }]) assert.ok(rulesProblem({ ...r, ...bad }), JSON.stringify(bad));
console.log('ok');
